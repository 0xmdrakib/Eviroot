import type { Metadata } from 'next';
import { APP_DESCRIPTION, APP_NAME, PRODUCTION_SITE_URL } from '@/lib/brand';
import './globals.css';

const socialImage = {
  url: '/og.png',
  width: 1200,
  height: 630,
  alt: `${APP_NAME} — The evidence workspace for AI agents.`,
};

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }, { url: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || PRODUCTION_SITE_URL),
  openGraph: {
    type: 'website',
    title: APP_NAME,
    siteName: APP_NAME,
    description: APP_DESCRIPTION,
    images: [socialImage],
  },
  twitter: {
    card: 'summary_large_image',
    title: APP_NAME,
    description: APP_DESCRIPTION,
    images: [socialImage],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
