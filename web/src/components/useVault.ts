'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Address } from 'viem';
import { readActivity, readVaultSnapshot, type ActivityEntry, type VaultSnapshot } from '@/lib/chain';
import { BALANCE_REFRESH_INTERVAL_MILLISECONDS } from '@/lib/constants';
import { deployments } from '@/lib/deployments';

interface VaultData {
  snapshot: VaultSnapshot | null;
  activity: ActivityEntry[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useVault(ownerAddress: Address | null): VaultData {
  const [snapshot, setSnapshot] = useState<VaultSnapshot | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!ownerAddress || !deployments.deployed) return;
    try {
      const nextSnapshot = await readVaultSnapshot(ownerAddress);
      const nextActivity = await readActivity(
        ownerAddress,
        nextSnapshot.rules.map((rule) => rule.ruleId),
      );
      setSnapshot(nextSnapshot);
      setActivity(nextActivity);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read the vault.');
    } finally {
      setLoading(false);
    }
  }, [ownerAddress]);

  useEffect(() => {
    if (!ownerAddress) {
      setSnapshot(null);
      setActivity([]);
      return;
    }
    setLoading(true);
    void refresh();
    const intervalHandle = window.setInterval(() => void refresh(), BALANCE_REFRESH_INTERVAL_MILLISECONDS);
    return () => window.clearInterval(intervalHandle);
  }, [ownerAddress, refresh]);

  return { snapshot, activity, loading, error, refresh };
}
