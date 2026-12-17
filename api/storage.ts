import { z } from 'zod';
import { database, digest } from '../lib/google-session.ts';
import {
  assertTrustedOrigin,
  assertJsonRequest,
  verifyUser,
} from '../lib/server-auth.ts';
import { readBoundedText } from '../lib/bounded-body.ts';
import { envelope } from '../lib/envelope.ts';
const run = z.string().min(1).max(160);
const hash = z.string().regex(/^[0-9a-f]{64}$/);
const reportId = z.string().regex(/^report_[a-f0-9]{32}$/);
const report = z.strictObject({
  format: z.literal('aesreport/v1'),
  reportId,
  runId: run,
  createdAt: z.iso.datetime(),
  title: z.string().min(1).max(240),
  summary: z.string(),
  redactions: z.array(z.string()),
  claims: z.array(
    z.strictObject({
      text: z.string(),
      status: z.enum(['supported', 'disputed', 'unresolved']),
      citations: z.array(
        z.strictObject({
          title: z.string(),
          url: z.url({ protocol: /^https?$/ }),
          publisher: z.string(),
        }),
      ),
    }),
  ),
});
const input = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('usage') }),
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({
    action: z.literal('download'),
    workspace_id: z.uuid(),
    object_digest: hash,
    run_id: run,
  }),
  z.strictObject({ action: z.literal('publish'), report }),
  z.strictObject({
    action: z.literal('save'),
    bundle: envelope,
    metadata: z.strictObject({
      title: z.string().min(1).max(240),
      module: z.enum(['recorder', 'memory', 'jury']),
      state: z.string().max(32),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime(),
    }),
  }),
]);
function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
async function handle(req: Request) {
  if (req.method === 'GET') {
    const id = reportId.safeParse(new URL(req.url).searchParams.get('report'));
    if (!id.success) return reply(null, 404);
    const row = await database(
      async (db) =>
        (
          await db.query(
            'select report_json from public.published_reports where id=$1 and revoked_at is null',
            [id.data],
          )
        ).rows[0],
    );
    return row ? reply(row.report_json) : reply(null, 404);
  }
  if (req.method !== 'POST') return reply(null, 405);
  assertTrustedOrigin(req);
  assertJsonRequest(req);
  const { userId: o } = await verifyUser(req);
  if (req.headers.get('x-eviroot-owner') !== o) return reply(null, 401);
  const raw = await readBoundedText(
    req.body,
    530000,
    AbortSignal.timeout(10000),
  );
  const op = input.parse(JSON.parse(raw));
  return database(async (db) => {
    await db.query('begin');
    try {
      await db.query("select set_config('eviroot.owner',$1,true)", [o]);
      await db.query('set local role authenticated');
      let data: unknown = true;
      switch (op.action) {
        case 'usage':
          data = (
            await db.query(
              'select * from public.my_account_usage where owner_id=$1',
              [o],
            )
          ).rows[0];
          break;
        case 'list':
          data = (
            await db.query(
              'select b.workspace_id,b.run_id,b.object_digest,b.object_size::int,b.created_at,m.title from public.bundle_versions b join public.run_metadata m using(owner_id,workspace_id,run_id) where b.owner_id=$1 order by b.created_at desc limit 100',
              [o],
            )
          ).rows;
          break;
        case 'download':
          data = (
            await db.query(
              'select bundle_data from public.bundle_versions where owner_id=$1 and workspace_id=$2 and run_id=$3 and object_digest=$4',
              [o, op.workspace_id, op.run_id, op.object_digest],
            )
          ).rows[0]?.bundle_data;
          break;
        case 'publish': {
          const r = op.report;
          await db.query(
            'insert into public.published_reports(owner_id,id,run_id,title,object_digest,report_json) values($1,$2,$3,$4,$5,$6)',
            [o, r.reportId, r.runId, r.title, digest(JSON.stringify(r)), r],
          );
          data = r.reportId;
          break;
        }
        case 'save': {
          const b = op.bundle,
            m = op.metadata;
          await db.query(
            'select pg_advisory_xact_lock(hashtextextended($1,0))',
            [o],
          );
          if (
            (
              await db.query(
                'select 1 from public.bundle_versions where owner_id=$1 and run_id=$2 and object_digest=$3',
                [o, b.runId, b.payload.digest],
              )
            ).rowCount
          )
            break;
          const workspace =
            (
              await db.query(
                'select id from public.workspaces where owner_id=$1 order by created_at limit 1',
                [o],
              )
            ).rows[0] ??
            (
              await db.query(
                "insert into public.workspaces(owner_id,name,key_fingerprint,recovery_confirmed_at) values($1,'Personal evidence workspace',$2,now()) returning id",
                [o, digest(b.wrappedKey.ciphertext)],
              )
            ).rows[0];
          const ids = [o, workspace.id, b.runId];
          if (
            !(
              await db.query(
                'select 1 from public.run_metadata where owner_id=$1 and workspace_id=$2 and run_id=$3',
                ids,
              )
            ).rowCount
          )
            await db.query(
              'insert into public.run_metadata(owner_id,workspace_id,run_id,module,state,title,created_at,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8)',
              [...ids, m.module, m.state, m.title, m.createdAt, m.updatedAt],
            );
          await db.query(
            'insert into public.bundle_versions(owner_id,workspace_id,run_id,object_path,object_digest,format,bundle_data) values($1,$2,$3,$4,$5,$6,$7)',
            [
              ...ids,
              ids.join('/') + '/' + b.payload.digest + '.eviroot-run',
              b.payload.digest,
              b.format,
              b,
            ],
          );
          break;
        }
      }
      await db.query('commit');
      return data === undefined ? reply(null, 404) : reply(data);
    } catch (e) {
      await db.query('rollback');
      throw e;
    }
  });
}
const handler = {
  async fetch(req: Request) {
    try {
      return await handle(req);
    } catch (e) {
      if (e instanceof SyntaxError || e instanceof z.ZodError)
        return reply(null, 400);
      if (
        e instanceof Error &&
        'status' in e &&
        [401, 403, 413, 415].includes(Number(e.status))
      )
        return reply(null, Number(e.status));
      if (e instanceof Error && 'code' in e && e.code === 'P0001')
        return reply({ error: e.message }, 429);
      return reply(null, 503);
    }
  },
};
export default handler;
