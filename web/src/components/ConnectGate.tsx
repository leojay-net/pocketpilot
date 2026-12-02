'use client';

import { useWallet } from './WalletProvider';
import { LogoMark } from './Logo';

export function ConnectGate() {
  const wallet = useWallet();
  return (
    <section className="card" aria-labelledby="connect-title">
      <div className="empty">
        <div className="empty__art"><LogoMark size={48} /></div>
        <h1 className="empty__title" id="connect-title">Set rules once. Pocketpilot keeps them running.</h1>
        <p>Your money stays in a vault you control. Rules can only move it within the limits you sign, and one button pauses everything.</p>
      </div>
      {wallet.error ? <p className="notice notice--danger" role="alert">{wallet.error}</p> : null}
      <div className="stack">
        <button type="button" className="button button--block" onClick={() => void wallet.connectInjected()} disabled={wallet.connecting}>
          {wallet.connecting ? <span className="button__spinner" aria-hidden="true" /> : null}
          {wallet.connecting ? 'Connecting' : 'Connect wallet'}
        </button>
        <button type="button" className="button button--secondary button--block" onClick={wallet.startDemoWallet}>
          Try with a demo wallet
        </button>
        <p className="field__hint">The demo wallet lives in this browser only and holds testnet funds with no value.</p>
      </div>
    </section>
  );
}
