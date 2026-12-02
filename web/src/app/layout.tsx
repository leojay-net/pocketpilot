import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { AppFrame } from '@/components/AppFrame';
import { ServiceWorkerRegistration } from '@/components/ServiceWorkerRegistration';
import { WalletProvider } from '@/components/WalletProvider';

export const metadata: Metadata = {
  title: 'Pocketpilot',
  description: 'Say what your money should do. Reactive Network keeps doing it, within limits you sign.',
  applicationName: 'Pocketpilot',
  icons: { icon: '/icon.svg', apple: '/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  themeColor: '#0f766e',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <WalletProvider>
          <AppFrame>{children}</AppFrame>
        </WalletProvider>
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
