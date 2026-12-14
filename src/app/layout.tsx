import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Tickmark · A close assistant for a 1998 finance team',
  description:
    'Badge in at Dalton Laserworks, a fictional printer maker, and close November 1998 with an AI accountant that shows its work and links every figure to the ledger.',
  openGraph: {
    title: 'Tickmark · Close November 1998',
    description: 'An AI accountant on a 1998 ledger. Every figure links to the rows behind it.',
    type: 'website',
  },
};

export const viewport: Viewport = { themeColor: '#2c4a3f' };

export default function RootLayout({ children }: LayoutProps<'/'>) {
  // Light ("paper") is the mode on purpose: the screen is a ledger page. No useTheme().
  return (
    <html lang="en" data-theme="light">
      <body>{children}</body>
    </html>
  );
}
