import { createHash } from 'node:crypto';
import { SignJWT, jwtVerify, createRemoteJWKSet } from 'jose';
import {
  database,
  digest,
  random,
  cookie,
  currentUser,
  sessionKey,
} from '../lib/google-session.ts';
import { assertTrustedOrigin } from '../lib/server-auth.ts';
import { PRODUCTION_SITE_URL } from '../lib/brand.ts';
const keys = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);
const headers = () =>
  new Headers({
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
  });
function setCookie(h: Headers, name: string, value: string, age: number) {
  h.append(
    'Set-Cookie',
    '__Host-' +
      name +
      '=' +
      value +
      '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' +
      age,
  );
}
function redirect(h: Headers, url: string) {
  h.set('Location', url);
  return new Response(null, { status: 303, headers: h });
}
export function safeNext(value: string | null) {
  if (
    !value?.startsWith('/') ||
    value.startsWith('//') ||
    [...value].some((c) => c.charCodeAt(0) < 32 || c === '\\')
  )
    return '/';
  const u = new URL(value, PRODUCTION_SITE_URL);
  return u.origin === PRODUCTION_SITE_URL &&
    !u.pathname.startsWith('//') &&
    !u.pathname.startsWith('/api/')
    ? u.pathname + u.search
    : '/';
}
async function handle(req: Request) {
  const h = headers(),
    url = new URL(req.url),
    q = url.searchParams,
    action = q.get('action');
  const reply = (data: unknown, status = 200) =>
    Response.json(data, { headers: h, status });
  if (action === 'session' && req.method === 'GET') {
    const user = await currentUser(req);
    return reply(user ? { ...user.profile, id: user.id } : null);
  }
  if (action === 'logout' && req.method === 'POST') {
    try {
      assertTrustedOrigin(req);
    } catch {
      return reply({ error: 'Request origin is not allowed.' }, 403);
    }
    if (sessionKey(req))
      await database((db) =>
        db.query('delete from public.eviroot_sessions where digest=$1', [
          digest(sessionKey(req)),
        ]),
      );
    setCookie(h, 'eviroot', '', 0);
    return reply({ ok: true });
  }
  const id = process.env.GOOGLE_CLIENT_ID,
    secret = process.env.GOOGLE_CLIENT_SECRET;
  const site = process.env.NEXT_PUBLIC_SITE_URL || PRODUCTION_SITE_URL;
  if (req.method !== 'GET' || url.origin !== site || !id || !secret)
    return reply({ error: 'Google login unavailable' }, 403);
  const callback = site + '/api/auth?action=callback';
  const signingKey = createHash('sha256')
    .update('eviroot:state:' + secret)
    .digest();
  if (action === 'login') {
    const state = random(),
      nonce = random(),
      verifier = random();
    const proof = await new SignJWT({
      state,
      nonce,
      verifier,
      next: safeNext(q.get('next')),
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(signingKey);
    setCookie(h, 'flow', proof, 600);
    const args = new URLSearchParams({
      client_id: id,
      redirect_uri: callback,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
    return redirect(h, 'https://accounts.google.com/o/oauth2/v2/auth?' + args);
  }
  if (action !== 'callback') return reply(null, 404);
  setCookie(h, 'flow', '', 0);
  try {
    const { payload: flow } = await jwtVerify(cookie(req, 'flow'), signingKey, {
      algorithms: ['HS256'],
      requiredClaims: ['exp', 'nonce', 'state', 'verifier'],
    });
    const code = q.get('code');
    if (
      !code ||
      flow.state !== q.get('state') ||
      typeof flow.verifier !== 'string'
    )
      throw Error();
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({
        client_id: id,
        client_secret: secret,
        code,
        code_verifier: flow.verifier,
        grant_type: 'authorization_code',
        redirect_uri: callback,
      }),
    });
    if (!res.ok) throw Error();
    const { payload: p } = await jwtVerify((await res.json()).id_token, keys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: id,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub', 'nonce'],
      maxTokenAge: '10m',
    });
    if (
      !p.sub ||
      p.nonce !== flow.nonce ||
      p.email_verified !== true ||
      typeof p.email !== 'string' ||
      (p.azp && p.azp !== id)
    )
      throw Error();
    const owner = digest('google:' + p.sub),
      token = random();
    const profile = {
      email: p.email,
      name: typeof p.name === 'string' ? p.name : null,
      avatarUrl:
        typeof p.picture === 'string' &&
        p.picture.startsWith('https://lh3.googleusercontent.com/')
          ? p.picture
          : null,
    };
    await database(async (db) => {
      await db.query('begin');
      await db.query('select public.ensure_default_account_limits($1)', [
        owner,
      ]);
      await db.query(
        'delete from public.eviroot_sessions where expires_at<=now() or digest=$1',
        [digest(sessionKey(req))],
      );
      await db.query(
        'insert into public.eviroot_sessions(digest,owner_id,profile) values($1,$2,$3)',
        [digest(token), owner, profile],
      );
      await db.query('commit');
    });
    setCookie(h, 'eviroot', token, 604800);
    return redirect(h, site + safeNext(String(flow.next)));
  } catch {
    return redirect(h, site + '/auth?error=google');
  }
}
const handler = {
  async fetch(req: Request) {
    try {
      return await handle(req);
    } catch {
      return Response.json(
        { error: 'Session unavailable' },
        { status: 503, headers: headers() },
      );
    }
  },
};
export default handler;
