import { it, expect, vi, afterEach } from 'vitest';
import { generateKeyPair, SignJWT } from 'jose';
import { digest } from '../lib/google-session';
import auth from '../api/auth';
import { verifyUser } from '../lib/server-auth';
const db = vi.hoisted(() => ({ query: vi.fn() }));
const keys = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('jose', async (orig) => ({
  ...(await orig<typeof import('jose')>()),
  createRemoteJWKSet: () => keys.get,
}));
vi.mock('pg', () => ({
  Client: class {
    query = db.query;
    async connect() {}
    async end() {}
  },
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
const site = 'https://eviroot.rakibhq.xyz';
it.each(['ok', 'bad-nonce', 'bad-audience', 'unverified'])(
  'handles signed Google identity %s',
  async (mode) => {
    vi.stubEnv('DATABASE_URL', 'test');
    vi.stubEnv('GOOGLE_CLIENT_ID', 'fixture-client');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'fixture-secret');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', site);
    const r = await auth.fetch(
      new Request(site + '/api/auth?action=login&next=%2Fsettings'),
    );
    const params = new URL(r.headers.get('location')!).searchParams;
    const pair = await generateKeyPair('RS256');
    keys.get.mockResolvedValue(pair.publicKey);
    const token = await new SignJWT({
      nonce: mode === 'bad-nonce' ? 'wrong' : params.get('nonce'),
      email_verified: mode !== 'unverified',
      email: 'test@example.com',
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuedAt()
      .setExpirationTime('5m')
      .setSubject('0123')
      .setIssuer('https://accounts.google.com')
      .setAudience(mode === 'bad-audience' ? 'other' : 'fixture-client')
      .sign(pair.privateKey);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ id_token: token })),
    );
    const result = await auth.fetch(
      new Request(
        site + '/api/auth?action=callback&code=x&state=' + params.get('state'),
        { headers: { cookie: r.headers.get('set-cookie')!.split(';')[0] } },
      ),
    );
    if (mode !== 'ok') {
      expect(result.headers.get('location')).toBe(site + '/auth?error=google');
      expect(db.query).not.toHaveBeenCalled();
      return;
    }
    expect(result.headers.get('location')).toBe(site + '/settings');
    const cookie = result.headers
      .getSetCookie()
      .find((c) => c.startsWith('__Host-eviroot='))!
      .split(';')[0];
    const owner = digest('google:0123'),
      hash = digest(cookie.split('=')[1]);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('insert into public.eviroot_sessions'),
      [hash, owner, expect.objectContaining({ email: 'test@example.com' })],
    );
    db.query.mockResolvedValue({ rows: [{ id: owner }] });
    await expect(
      verifyUser(
        new Request(site, {
          headers: { cookie, 'x-eviroot-owner': 'another' },
        }),
      ),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      verifyUser(
        new Request(site, { headers: { cookie, 'x-eviroot-owner': owner } }),
      ),
    ).resolves.toEqual({ userId: owner });
    const denied = await auth.fetch(
      new Request(site + '/api/auth?action=logout', {
        method: 'POST',
        headers: { cookie, origin: 'https://example.org' },
      }),
    );
    expect(denied.status).toBe(403);
    expect(denied.headers.has('set-cookie')).toBe(false);
    const out = await auth.fetch(
      new Request(site + '/api/auth?action=logout', {
        method: 'POST',
        headers: { cookie, origin: site },
      }),
    );
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(db.query).toHaveBeenLastCalledWith(
      'delete from public.eviroot_sessions where digest=$1',
      [hash],
    );
  },
);
