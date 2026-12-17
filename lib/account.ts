import type {
  PublicReportV1,
  EncryptedRunBundle,
  RunRecord,
} from '@eviroot/contracts';

type AccountLimitsRow = {
  owner_id: string;
  storage_limit_bytes: number;
  bundle_limit_bytes: number;
  version_limit: number;
  report_limit: number;
  daily_cloud_write_limit: number;
  daily_hosted_run_limit: number;
  created_at: string;
};
type AccountUsageRow = AccountLimitsRow & {
  storage_used_bytes: number;
  bundle_versions: number;
  published_reports: number;
  cloud_writes_today: number;
  hosted_runs_today: number;
};
export const DEFAULT_ACCOUNT_LIMITS = {
  storageBytes: 10 * 1024 * 1024,
  bundleBytes: 512 * 1024,
  reportBytes: 256 * 1024,
  versions: 100,
  reports: 20,
  dailyCloudWrites: 50,
  dailyHostedRuns: 2,
} as const;

export class SignInRequiredError extends Error {
  readonly code = 'AUTH_REQUIRED';

  constructor() {
    super('Sign in with Google to continue this action.');
    this.name = 'SignInRequiredError';
  }
}

export function isSignInRequiredError(
  error: unknown,
): error is SignInRequiredError {
  return (
    error instanceof SignInRequiredError ||
    (error instanceof Error &&
      'code' in error &&
      error.code === 'AUTH_REQUIRED')
  );
}

export function getGoogleSignInHref(returnTo = '/'): string {
  const safePath =
    returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/';
  return `/auth?next=${encodeURIComponent(safePath)}`;
}

export function redirectToGoogleSignIn(returnTo?: string): void {
  if (typeof window === 'undefined') return;
  const destination =
    returnTo ?? `${window.location.pathname}${window.location.search}`;
  window.location.assign(getGoogleSignInHref(destination));
}

export type CurrentUser = {
  id: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  try {
    const r = await fetch('/api/auth?action=session', { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}
export async function signInWithGoogle(returnTo = '/') {
  window.location.assign(
    '/api/auth?action=login&next=' + encodeURIComponent(returnTo),
  );
}
// Keep the original sync keys during deploys so older tabs also sign out.
const AUTH_SYNC_STORAGE_KEY = 'agent-evidence-auth-sync-v1';
const AUTH_SYNC_EVENT = 'agent-evidence-auth-sync';

function notifySignedOut(): void {
  if (typeof window === 'undefined') return;
  const detail = { type: 'signed-out', at: Date.now() } as const;
  try {
    window.localStorage.setItem(AUTH_SYNC_STORAGE_KEY, JSON.stringify(detail));
  } catch {
    // The in-page event still keeps this tab correct when storage is blocked.
  }
  window.dispatchEvent(new CustomEvent(AUTH_SYNC_EVENT, { detail }));
}

export function subscribeToSignOut(onSignedOut: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onLocalEvent = () => onSignedOut();
  const onStorage = (event: StorageEvent) => {
    if (event.key !== AUTH_SYNC_STORAGE_KEY || !event.newValue) return;
    try {
      const value = JSON.parse(event.newValue) as { type?: string };
      if (value.type === 'signed-out') onSignedOut();
    } catch {
      // Ignore unrelated or malformed storage values.
    }
  };
  window.addEventListener(AUTH_SYNC_EVENT, onLocalEvent);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(AUTH_SYNC_EVENT, onLocalEvent);
    window.removeEventListener('storage', onStorage);
  };
}

export async function signOutAccount() {
  const result = await fetch('/api/auth?action=logout', { method: 'POST' });
  if (!result.ok) throw Error('Could not sign out. Try again.');
  notifySignedOut();
}
export async function getAccountSession() {
  const user = await getCurrentUser();
  if (!user?.id) throw new SignInRequiredError();
  return { userId: user.id };
}
export async function requireSameAccount(ownerId: string) {
  if ((await getAccountSession()).userId !== ownerId)
    throw new SignInRequiredError();
}
async function storage<T>(body: object, expected?: string): Promise<T> {
  const { userId } = await getAccountSession();
  if (expected && expected !== userId) throw new SignInRequiredError();
  const res = await fetch('/api/storage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Eviroot-Owner': userId },
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new SignInRequiredError();
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => null))?.error ||
        'Account storage unavailable.',
    );
  const result = await res.json();
  await requireSameAccount(userId);
  return result;
}
export async function getAccountUsage() {
  const row = await storage<AccountUsageRow>({ action: 'usage' });
  return Object.fromEntries(
    Object.entries(row).map(([key, v]) => [
      key,
      key !== 'owner_id' && typeof v === 'string' && /^\d+$/.test(v)
        ? Number(v)
        : v,
    ]),
  ) as AccountUsageRow;
}
export async function uploadImmutableBundle(
  bundle: EncryptedRunBundle,
  run: RunRecord,
  owner?: string,
) {
  if (run.id !== bundle.runId)
    throw Error('The run does not match this encrypted bundle.');
  const { title, module, state, createdAt, updatedAt } = run;
  await storage(
    {
      action: 'save',
      bundle,
      metadata: { title, module, state, createdAt, updatedAt },
    },
    owner,
  );
}
export type CloudBundleVersion = {
  workspace_id: string;
  run_id: string;
  object_digest: string;
  object_size: number;
  created_at: string;
  title: string;
};

export function listCloudBundles() {
  return storage<CloudBundleVersion[]>({ action: 'list' });
}
export function downloadCloudBundle({
  workspace_id,
  run_id,
  object_digest,
}: Pick<CloudBundleVersion, 'workspace_id' | 'run_id' | 'object_digest'>) {
  return storage<EncryptedRunBundle>({
    action: 'download',
    workspace_id,
    run_id,
    object_digest,
  });
}
export function publishPublicReport(report: PublicReportV1) {
  return storage<string>({ action: 'publish', report });
}
export async function readPublicReport(id: string): Promise<PublicReportV1> {
  const r = await fetch('/api/storage?report=' + encodeURIComponent(id));
  if (!r.ok) throw Error('Report not found or revoked.');
  return r.json();
}
