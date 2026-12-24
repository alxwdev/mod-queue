import { Analytics } from '@vercel/analytics/next';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Providers } from '@/app/providers';
import { WebVitalsReporter } from '@/lib/monitoring/web-vitals-reporter';
import './globals.css';

// globals.css builds --font-sans from this variable.
const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  // A link card needs an absolute image URL. On Vercel, Next.js finds it without this line (a
  // preview gets its own URL); elsewhere `next build` and `next start` warn that it is missing.
  metadataBase: new URL('https://mod-queue.vercel.app'),
  title: 'ModQueue',
  description: 'A keyboard-first console for community moderators.',
  // Next.js adds the image of opengraph-image.png and copies these fields to the twitter:* tags.
  openGraph: {
    type: 'website',
    siteName: 'ModQueue',
    title: 'ModQueue: a keyboard-first moderation queue',
    description:
      'Work through 10,000+ reported posts with one key per decision. Optimistic actions with undo, full keyboard and screen reader support. All data is synthetic.',
  },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="bg-canvas text-fg">
        <WebVitalsReporter />
        <Providers>{children}</Providers>
        {/* Only Vercel serves the analytics script; elsewhere (local, CI) the request is a 404. */}
        {process.env.VERCEL && <Analytics />}
      </body>
    </html>
  );
}
