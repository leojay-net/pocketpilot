'use client';

import Link from 'next/link';
import { ConnectGate } from '@/components/ConnectGate';
import { ExternalIcon } from '@/components/icons';
import { NotDeployed } from '@/components/NotDeployed';
import { ReceiptItem } from '@/components/ReceiptItem';
import { useVault } from '@/components/useVault';
import { useWallet } from '@/components/WalletProvider';
import { LASNA_EXPLORER_URL } from '@/lib/constants';
import { deployments } from '@/lib/deployments';

export default function ActivityPage() {
  const wallet = useWallet();
  const vault = useVault(wallet.address);

  if (!deployments.deployed) return <NotDeployed />;
  if (!wallet.ready) return <div className="skeleton skeleton--card" aria-label="Loading" />;
  if (!wallet.address) return <ConnectGate />;

  const ruleKindById = new Map(vault.snapshot?.rules.map((rule) => [rule.ruleId.toString(), rule.kind]) ?? []);

  return (
    <>
      <h1 className="page-title">Activity</h1>
      <p className="page-lede">Every automatic action, with the reason it happened.</p>
      {vault.error ? <p className="notice notice--danger" role="alert">Could not read the network: {vault.error}</p> : null}

      {!vault.snapshot ? (
        <div className="skeleton skeleton--card" aria-label="Loading activity" />
      ) : vault.activity.length === 0 ? (
        <section className="card">
          <div className="empty">
            <p className="empty__title">Nothing has happened yet</p>
            <p>When a rule fires, or is skipped, it shows up here with its reason.</p>
            <p style={{ marginTop: 'var(--space-4)' }}><Link href="/new" className="button">Write a rule</Link></p>
          </div>
        </section>
      ) : (
        <section className="card" aria-label="Receipts">
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {vault.activity.map((entry) => (
              <ReceiptItem key={entry.key} entry={entry} ruleKind={entry.ruleId !== null ? (ruleKindById.get(entry.ruleId.toString()) ?? null) : null} />
            ))}
          </ul>
        </section>
      )}

      <p className="field__hint">
        These actions were ordered by the Pocketpilot reactor on Reactive Network.{' '}
        <a href={`${LASNA_EXPLORER_URL}/address/${deployments.reactor}`} target="_blank" rel="noreferrer" className="row" style={{ display: 'inline-flex' }}>
          View the reactor <ExternalIcon size={14} />
        </a>
      </p>
    </>
  );
}
