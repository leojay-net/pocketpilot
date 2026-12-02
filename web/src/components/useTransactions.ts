'use client';

import { useCallback, useState } from 'react';
import type { Hex } from 'viem';
import type { TransactionStep } from '@/lib/actions';
import { publicClient } from '@/lib/chain';
import { TRANSACTION_CONFIRMATIONS } from '@/lib/constants';

export type TransactionPhase = 'idle' | 'working' | 'done' | 'failed';

export interface TransactionState {
  phase: TransactionPhase;
  label: string | null;
  lastHash: Hex | null;
  error: string | null;
}

const IDLE_STATE: TransactionState = { phase: 'idle', label: null, lastHash: null, error: null };

function readableError(error: unknown): string {
  if (error && typeof error === 'object' && 'shortMessage' in error && typeof error.shortMessage === 'string') return error.shortMessage;
  return error instanceof Error ? error.message : 'The transaction failed.';
}

export function useTransactions() {
  const [state, setState] = useState<TransactionState>(IDLE_STATE);

  const run = useCallback(async (steps: TransactionStep[]): Promise<boolean> => {
    let lastHash: Hex | null = null;
    try {
      for (const step of steps) {
        setState({ phase: 'working', label: step.label, lastHash, error: null });
        lastHash = await step.send();
        const receipt = await publicClient.waitForTransactionReceipt({ hash: lastHash, confirmations: TRANSACTION_CONFIRMATIONS });
        if (receipt.status !== 'success') throw new Error(`${step.label} was rejected by the network (${lastHash}).`);
      }
      setState({ phase: 'done', label: null, lastHash, error: null });
      return true;
    } catch (error) {
      setState({ phase: 'failed', label: null, lastHash, error: readableError(error) });
      return false;
    }
  }, []);

  const reset = useCallback(() => setState(IDLE_STATE), []);
  return { state, run, reset };
}
