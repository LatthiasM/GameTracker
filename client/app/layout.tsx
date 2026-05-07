import type { Metadata } from 'next';
import { Space_Grotesk } from 'next/font/google';
import './globals.css';
import NavBar from './NavBar';
import EasterEggOverlay from './EasterEggOverlay';
import NavigationProgress from './NavigationProgress';
import { ToastProvider } from '@/components/ToastProvider';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  display: 'swap',
  weight: ['300', '400', '500', '600', '700'],
});

export const metadata: Metadata = {
  title: 'Gametracker — Ta bibliothèque de jeux',
  description: 'Suis, note et explore ta collection de jeux vidéo.',
};

// Script inline exécuté avant hydration pour éviter le flash de thème
const themeScript = `(function(){try{var t=localStorage.getItem('gt_theme');if(t&&t!=='slate')document.documentElement.setAttribute('data-theme',t)}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        {/* Anti-FOUC: applique le thème avant que React ne peigne quoi que ce soit */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${spaceGrotesk.className} bg-slate-900 text-white antialiased`}>
        <ToastProvider>
          <NavigationProgress />
          <NavBar />
          <EasterEggOverlay />
          <main>{children}</main>
        </ToastProvider>
      </body>
    </html>
  );
}
