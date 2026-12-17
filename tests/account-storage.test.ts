import { afterEach, expect, it, vi } from 'vitest';
import {
  listCloudBundles,
  uploadImmutableBundle,
  downloadCloudBundle,
} from '../lib/account';
import storage from '../api/storage';
const site = 'https://eviroot.rakibhq.xyz';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('requires a signed in owner for private data even with a forged owner header', async () => {
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', site);
  const req = new Request(site + '/api/storage', {
    method: 'POST',
    headers: {
      origin: site,
      'content-type': 'application/json',
      'x-eviroot-owner': 'a'.repeat(64),
    },
    body: '{"action":"list"}',
  });
  expect((await storage.fetch(req)).status).toBe(401);
});
it('stops a save before sending data for a different account', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ id: 'other' })),
  );
  await expect(
    uploadImmutableBundle({ runId: 'x' } as any, { id: 'x' } as any, 'owner'),
  ).rejects.toThrow('Sign in');
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('discards storage results after an account change', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: 'one' }))
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json({ id: 'two' })),
  );
  await expect(listCloudBundles()).rejects.toThrow('Sign in');
});
it('never sends a download without login', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(null)),
  );
  await expect(
    downloadCloudBundle({ workspace_id: 'x', run_id: 'x', object_digest: 'x' }),
  ).rejects.toThrow('Sign in');
  expect(fetch).toHaveBeenCalledTimes(1);
});
