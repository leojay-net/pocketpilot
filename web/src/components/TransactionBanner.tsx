'use client';

import type { TransactionState } from './useTransactions';
import { BASE_SEPOLIA_EXPLORER_URL } from '@/lib/constants';
import { CheckIcon, ExternalIcon } from './icons';

interface TransactionBannerProps {
  state: TransactionState;
  onDismiss: () => void;
  successMessage: string;
}

export function TransactionBanner({ state, onDismiss, successMessage }: TransactionBannerProps) {
  if (state.phase === 'idle') return null;

  if (state.phase === 'working') {
    return (
      <p className="notice notice--primary row" role="status">
        <span className="button__spinner" aria-hidden="true" />
        {state.label}. Confirm in your wallet if asked.
      </p>
    );
  }

  if (state.phase === 'failed') {
    return (
      <div className="notice notice--danger" role="alert">
        <p>{state.error}</p>
        <button type="button" className="button button--ghost" onClick={onDismiss}>Dismiss</button>
      </div>
    );
  }

  return (
    <div className="notice notice--primary" role="status">
      <p className="row"><CheckIcon size={18} /> {successMessage}</p>
      {state.lastHash ? (
        <a className="row" href={`${BASE_SEPOLIA_EXPLORER_URL}/tx/${state.lastHash}`} target="_blank" rel="noreferrer">
          View transaction <ExternalIcon size={16} />
        </a>
      ) : null}
    </div>
  );
}
