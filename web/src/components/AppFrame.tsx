'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ActivityIcon, HomeIcon, PlusIcon } from './icons';
import { Wordmark } from './Logo';
import { useWallet } from './WalletProvider';
import { shortenAddress } from '@/lib/format';

const TABS = [
  { href: '/', label: 'Home', Icon: HomeIcon },
  { href: '/new', label: 'New rule', Icon: PlusIcon },
  { href: '/activity', label: 'Activity', Icon: ActivityIcon },
] as const;

export function AppFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const wallet = useWallet();

  return (
    <>
      <main className="app-shell">
        <header className="top-bar">
          <Link href="/" aria-label="Pocketpilot home" className="brand">
            <Wordmark />
          </Link>
          {wallet.address ? (
            <button type="button" className="wallet-pill" onClick={wallet.disconnect} aria-label="Disconnect wallet">
              <span className="dot" aria-hidden="true" />
              <span className="mono">{shortenAddress(wallet.address)}</span>
            </button>
          ) : null}
        </header>
        {children}
      </main>
      <nav className="tab-bar" aria-label="Main">
        <div className="tab-bar__inner">
          {TABS.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="tab" aria-current={pathname === href ? 'page' : undefined}>
              <Icon />
              {label}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
