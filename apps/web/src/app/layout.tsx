import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { QueryProvider } from '@/components/providers/query-provider';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Copiloto SG-SST | Operaciones & Auditoría',
  description:
    'Panel administrativo SG-SST multi-tenant para PyMEs y consultores en Colombia (Resolución 0312). Evidencias de campo por WhatsApp, actas legales PDF y firma OTP.',
};

export const viewport: Viewport = {
  themeColor: '#f4f8fa',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es-CO" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-[100dvh] font-sans antialiased">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
