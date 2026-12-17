import { afterEach, expect, it, vi } from 'vitest';
import auth, { safeNext } from '../api/auth';
import { verifyUser } from '../lib/server-auth';
import { cookie } from '../lib/google-session';
const site = 'https://eviroot.rakibhq.xyz';
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('rejects a bearer token without a server session', async () => {
  await expect(
    verifyUser(
      new Request(site, { headers: { authorization: 'Bearer old-token' } }),
    ),
  ).rejects.toMatchObject({ status: 401 });
});
it.each([
  '//evil.example',
  '/\\evil.example',
  '/x/..//evil.example',
  'https://evil.example',
  '/api/auth',
])('blocks redirect %s', (s) => expect(safeNext(s)).toBe('/'));
it('binds PKCE to a temporary host cookie and declines a mismatched state before exchanging the code', async () => {
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', site);
  vi.stubEnv('GOOGLE_CLIENT_ID', 'fixture');
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'fixture-key');
  const r = await auth.fetch(
    new Request(site + '/api/auth?action=login&next=%2Fsettings'),
  );
  const url = new URL(r.headers.get('location')!);
  expect(url.origin).toBe('https://accounts.google.com');
  expect(url.searchParams.get('redirect_uri')).toBe(
    site + '/api/auth?action=callback',
  );
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('nonce')).toBeTruthy();
  const c = r.headers.get('set-cookie')!;
  expect(c).toContain('Secure; HttpOnly; SameSite=Lax');
  const req = new Request(
    site + '/api/auth?action=callback&state=wrong&code=test',
    { headers: { cookie: c.split(';')[0] } },
  );
  expect(cookie(req, 'flow')).toContain('.');
  vi.stubGlobal('fetch', vi.fn());
  expect((await auth.fetch(req)).headers.get('location')).toBe(
    site + '/auth?error=google',
  );
  expect(fetch).not.toHaveBeenCalled();
});
