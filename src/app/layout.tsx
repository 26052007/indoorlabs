import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Doto, Hanken_Grotesk, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { RegisterSW } from '@/components/RegisterSW';

const display = Bricolage_Grotesque({ subsets: ['latin'], weight: ['700', '800'], variable: '--font-display', display: 'swap' });
const body = Hanken_Grotesk({ subsets: ['latin'], variable: '--font-body', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-mono', display: 'swap' });
const lcd = Doto({ subsets: ['latin'], weight: ['800'], variable: '--font-lcd', display: 'swap' });

export const metadata: Metadata = {
  manifest: '/manifest.webmanifest',
  icons: { apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'INDOORLABS', statusBarStyle: 'black-translucent' },
  title: 'INDOORLABS — 8086 virtual lab',
  description: 'Run every 8086 microprocessor lab experiment in your browser, on a laptop or a phone. Developed at IIIT Allahabad.',
};

export const viewport: Viewport = {
  themeColor: '#0D0D0D',
  width: 'device-width',
  initialScale: 1,
  // Stops iOS zooming into the editor on focus; pinch zoom still works.
  maximumScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable} ${lcd.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-body">{children}
        <RegisterSW />
      </body>
    </html>
  );
}
