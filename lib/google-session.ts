import { randomBytes, createHash } from 'node:crypto';
import { Client } from 'pg';
export const random = () => randomBytes(32).toString('base64url');
export const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
export async function database<T>(fn: (db: Client) => Promise<T>) {
  if (!process.env.DATABASE_URL) throw new Error('Missing database');
  const db = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 6000,
    statement_timeout: 8000,
  });
  try {
    await db.connect();
    return await fn(db);
  } finally {
    await db.end().catch(() => undefined);
  }
}
export function cookie(req: Request, name: string) {
  return (
    req.headers
      .get('cookie')
      ?.split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith('__Host-' + name + '='))
      ?.slice(name.length + 8) ?? ''
  );
}
export const sessionKey = (req: Request) => cookie(req, 'eviroot');
export async function currentUser(req: Request) {
  const key = sessionKey(req);
  if (!/^[\w-]{43}$/.test(key)) return null;
  return database(
    async (db) =>
      (
        await db.query(
          'select owner_id as id, profile from public.eviroot_sessions where digest=$1 and expires_at>now()',
          [digest(key)],
        )
      ).rows[0] ?? null,
  );
}
