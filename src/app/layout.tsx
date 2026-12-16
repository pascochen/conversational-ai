import type { Metadata, Viewport } from 'next';
import { Golos_Text } from 'next/font/google';
import './globals.css';

// The menu bar's face, per Tabular UI's typography page.
const golos = Golos_Text({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-golos', display: 'swap' });

export const metadata: Metadata = {
  // Absolute URLs for the share image: LinkedIn and X ignore relative ones.
  metadataBase: new URL('https://conversationalagent.app'),
  title: 'Rochester Life · An AI claims assistant on a 1998 claims desk',
  description:
    'Sit down at the claims desk of Rochester Life, a fictional auto and home insurer, the week after a 1998 ice storm. Take first notice of loss, check coverage and work the queue with an AI assistant that shows its work.',
  openGraph: {
    title: 'Rochester Life · Ice storm week, 1998',
    description: 'An AI claims assistant on a 1998 claims desk. Every fact links to the file behind it.',
    type: 'website',
    url: '/',
    siteName: 'Rochester Life',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#2c4a3f' };

export default function RootLayout({ children }: LayoutProps<'/'>) {
  // Light ("paper") is the mode on purpose: the screen is a claim form. No useTheme().
  return (
    <html lang="en" data-theme="light" className={golos.variable}>
      <body>{children}</body>
    </html>
  );
}
