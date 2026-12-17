import { currentUser } from './google-session.ts';
export async function verifyUser(request: Request) {
  const user = await currentUser(request);
  if (
    !user ||
    !/^([a-f0-9]{64})$/.test(user.id) ||
    request.headers.get('x-eviroot-owner') !== user.id
  )
    throw Object.assign(Error('Sign in is required.'), { status: 401 });
  return { userId: user.id };
}

export function assertTrustedOrigin(request: Request): void {
  const origin = request.headers.get('origin');
  if (!origin)
    throw Object.assign(new Error('Request origin is required.'), {
      status: 403,
    });
  const normalizeOrigin = (value: string | undefined): string | undefined => {
    if (!value) return undefined;
    try {
      return new URL(value).origin;
    } catch {
      return undefined;
    }
  };
  const allowed = new Set(
    [
      normalizeOrigin(process.env.NEXT_PUBLIC_SITE_URL),
      process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : undefined,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
      process.env.NODE_ENV !== 'production'
        ? 'http://localhost:3000'
        : undefined,
    ].filter(Boolean),
  );
  if (!allowed.has(normalizeOrigin(origin)))
    throw Object.assign(new Error('Request origin is not allowed.'), {
      status: 403,
    });
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site')
    throw Object.assign(new Error('Cross-site request is not allowed.'), {
      status: 403,
    });
}

export function assertJsonRequest(request: Request): void {
  const contentType = request.headers
    .get('content-type')
    ?.split(';', 1)[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== 'application/json')
    throw Object.assign(new Error('Content-Type must be application/json.'), {
      status: 415,
    });
}
