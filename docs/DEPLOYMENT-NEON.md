# Neon and Vercel deployment

Eviroot uses the Vercel project connected to `0xmdrakib/Eviroot` and its existing Neon database and Auth configuration.

## Neon

For a fresh environment, apply the ordered SQL files in `neon/migrations/`, enable Neon Auth and the Data API, and configure the Google provider. Keep the applied migration names and existing project, branch, and database identifiers during a rebrand. For a domain move, add the new hostname to Neon Auth's trusted domains and keep the current Google OAuth client and Neon callback.

## Vercel

Configure the existing Vercel project using the keys in `.env.example`, with `NEXT_PUBLIC_SITE_URL` set to `https://eviroot.rakibhq.xyz` in production.

Deploy from GitHub. Verify the new hostname, Google sign-in, and access to an existing encrypted bundle. Once the new hostname is ready, redirect the previous hostname while preserving links to published reports.
