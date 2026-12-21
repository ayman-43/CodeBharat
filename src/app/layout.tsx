import './globals.css';
import { AppLayout } from '@/components/app-layout';
import { Toaster } from '@/components/ui/toaster';
import { FirebaseProvider } from '@/lib/firebase-provider';
import { Unbounded, Hind, Hind_Madurai, Hind_Guntur, Hind_Siliguri } from 'next/font/google';

// Self-hosted at build time: no request to Google before the page can paint.
// Only Latin + Devanagari are preloaded; the Tamil/Telugu/Bengali files load when those letters appear.
const unbounded = Unbounded({ subsets: ['latin'], weight: ['700', '800', '900'], variable: '--font-unbounded', display: 'swap' });
const hind = Hind({ subsets: ['latin', 'devanagari'], weight: ['400', '500', '600', '700'], variable: '--font-hind', display: 'swap' });
const tamil = Hind_Madurai({ subsets: ['tamil'], weight: ['500', '700'], variable: '--font-tamil', display: 'swap', preload: false });
const telugu = Hind_Guntur({ subsets: ['telugu'], weight: ['500', '700'], variable: '--font-telugu', display: 'swap', preload: false });
const bengali = Hind_Siliguri({ subsets: ['bengali'], weight: ['500', '700'], variable: '--font-bengali', display: 'swap', preload: false });
const fontVars = [unbounded, hind, tamil, telugu, bengali].map((f) => f.variable).join(' ');

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={fontVars}>
      <head>
        <title>CodeBharat</title>
        <meta name="description" content="AI career guide for Indian students. Ask in English, Hindi or Hinglish and get answers in your language. Drag skill stickers to discover careers, compare IITs/NITs with real Reddit reviews, learn free on NPTEL & eBooks, find nearby libraries, and practise voice mock interviews." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#FFC21A" />
      </head>
      <body className="font-body antialiased bg-paper text-ink" suppressHydrationWarning>
        <FirebaseProvider>
          <AppLayout>{children}</AppLayout>
          <Toaster />
        </FirebaseProvider>
      </body>
    </html>
  );
}
