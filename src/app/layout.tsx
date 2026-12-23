import type { Metadata, Viewport } from 'next';
import {
  IBM_Plex_Sans_Thai,
  Prompt,
  Kanit,
  Sarabun,
  Noto_Sans_Thai,
  Chakra_Petch,
  Inter,
  Montserrat,
  Playfair_Display,
} from 'next/font/google';
import './globals.css';

const ibmPlexSansThai = IBM_Plex_Sans_Thai({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex-sans-thai',
  display: 'swap',
});

const prompt = Prompt({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-prompt',
  display: 'swap',
});

const kanit = Kanit({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-kanit',
  display: 'swap',
});

const sarabun = Sarabun({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sarabun',
  display: 'swap',
});

const notoSansThai = Noto_Sans_Thai({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-noto-sans-thai',
  display: 'swap',
});

const chakraPetch = Chakra_Petch({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-chakra-petch',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-inter',
  display: 'swap',
});

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-montserrat',
  display: 'swap',
});

const playfairDisplay = Playfair_Display({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-playfair-display',
  display: 'swap',
});

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';

export const metadata: Metadata = {
  title: 'LayerMorph Studio — สตูดิโอแยกเลเยอร์ภาพ จัดเลย์เอาต์ และปรับสีเฉพาะจุด',
  description:
    'เว็บแอปพลิเคชันแยกเลเยอร์ภาพด้วย AI และเครื่องมือแมนนวล จัดเลย์เอาต์ ปรับสี/โทน/มู้ดเฉพาะเลเยอร์และเฉพาะมุม พร้อมแก้ไขข้อความภาษาไทย/อังกฤษ และส่งออก JPEG/PDF ความละเอียดสูง',
  manifest: `${BASE_PATH}/manifest.json`,
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'LayerMorph Studio',
  },
  icons: {
    icon: `${BASE_PATH}/icons/icon.svg`,
    apple: `${BASE_PATH}/icons/icon.svg`,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#14171f',
};

const fontVariables = [
  ibmPlexSansThai.variable,
  prompt.variable,
  kanit.variable,
  sarabun.variable,
  notoSansThai.variable,
  chakraPetch.variable,
  inter.variable,
  montserrat.variable,
  playfairDisplay.variable,
].join(' ');

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={`${fontVariables} dark`}>
      <body className="min-h-dvh bg-[#0e1015] text-[#f3f5f9] antialiased selection:bg-amber-500/30 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
