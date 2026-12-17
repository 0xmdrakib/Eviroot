# Eviroot production

Use the Google web client with origin `https://eviroot.rakibhq.xyz` and redirect URI `https://eviroot.rakibhq.xyz/api/auth?action=callback`. Set the server-only Google client ID and secret in Vercel Production. The public site URL must match the origin exactly.

Apply the ordered migrations in neon/migrations to the existing Neon Postgres project. The database connection needs permission to set the authenticated role. Historical migrations use the original Neon roles and auth schema. The application uses server-side SQL, Google OpenID Connect, and revocable seven-day sessions. No browser database credentials are required.

Deploy main through GitHub. Verify Google login, account storage, research allowance and logout before retiring a previous client.
