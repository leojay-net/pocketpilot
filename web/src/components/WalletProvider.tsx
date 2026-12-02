'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createWalletClient, custom, http, type Address, type WalletClient } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { baseSepolia } from '@/lib/chain';
import {
  BASE_SEPOLIA_CHAIN_ID,
  BASE_SEPOLIA_EXPLORER_URL,
  BASE_SEPOLIA_RPC_URL,
  DEMO_WALLET_STORAGE_KEY,
  WALLET_KIND_STORAGE_KEY,
  WALLET_SWITCH_CHAIN_UNRECOGNISED_CODE,
} from '@/lib/constants';

export type WalletKind = 'injected' | 'demo';

interface Eip1193Provider {
  request(request: { method: string; params?: unknown[] }): Promise<unknown>;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

interface WalletContextValue {
  ready: boolean;
  kind: WalletKind | null;
  address: Address | null;
  walletClient: WalletClient | null;
  connecting: boolean;
  error: string | null;
  hasInjectedWallet: boolean;
  connectInjected: () => Promise<void>;
  startDemoWallet: () => void;
  disconnect: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

function hexChainId(chainId: number): string {
  return `0x${chainId.toString(16)}`;
}

async function ensureBaseSepolia(provider: Eip1193Provider): Promise<void> {
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hexChainId(BASE_SEPOLIA_CHAIN_ID) }] });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code !== WALLET_SWITCH_CHAIN_UNRECOGNISED_CODE) throw error;
    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId: hexChainId(BASE_SEPOLIA_CHAIN_ID),
          chainName: 'Base Sepolia',
          nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
          rpcUrls: [BASE_SEPOLIA_RPC_URL],
          blockExplorerUrls: [BASE_SEPOLIA_EXPLORER_URL],
        },
      ],
    });
  }
}

function loadOrCreateDemoKey(): `0x${string}` {
  const stored = window.localStorage.getItem(DEMO_WALLET_STORAGE_KEY);
  if (stored && /^0x[0-9a-fA-F]{64}$/.test(stored)) return stored as `0x${string}`;
  const created = generatePrivateKey();
  window.localStorage.setItem(DEMO_WALLET_STORAGE_KEY, created);
  return created;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [kind, setKind] = useState<WalletKind | null>(null);
  const [address, setAddress] = useState<Address | null>(null);
  const [walletClient, setWalletClient] = useState<WalletClient | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasInjectedWallet, setHasInjectedWallet] = useState(false);

  const activateDemoWallet = useCallback(() => {
    const account = privateKeyToAccount(loadOrCreateDemoKey());
    setWalletClient(createWalletClient({ account, chain: baseSepolia, transport: http() }));
    setAddress(account.address);
    setKind('demo');
    setError(null);
    window.localStorage.setItem(WALLET_KIND_STORAGE_KEY, 'demo');
  }, []);

  const connectInjected = useCallback(async () => {
    const provider = window.ethereum;
    if (!provider) {
      setError('No wallet found in this browser. Open Pocketpilot inside your wallet app, or use the demo wallet.');
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as Address[];
      const firstAccount = accounts[0];
      if (!firstAccount) throw new Error('The wallet did not share an account.');
      await ensureBaseSepolia(provider);
      setWalletClient(createWalletClient({ account: firstAccount, chain: baseSepolia, transport: custom(provider) }));
      setAddress(firstAccount);
      setKind('injected');
      window.localStorage.setItem(WALLET_KIND_STORAGE_KEY, 'injected');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The wallet connection was cancelled.');
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnect = useCallback(() => {
    setWalletClient(null);
    setAddress(null);
    setKind(null);
    window.localStorage.removeItem(WALLET_KIND_STORAGE_KEY);
  }, []);

  useEffect(() => {
    setHasInjectedWallet(Boolean(window.ethereum));
    const remembered = window.localStorage.getItem(WALLET_KIND_STORAGE_KEY);
    if (remembered === 'demo') activateDemoWallet();
    if (remembered === 'injected') void connectInjected();
    setReady(true);
  }, [activateDemoWallet, connectInjected]);

  const value = useMemo<WalletContextValue>(
    () => ({ ready, kind, address, walletClient, connecting, error, hasInjectedWallet, connectInjected, startDemoWallet: activateDemoWallet, disconnect }),
    [ready, kind, address, walletClient, connecting, error, hasInjectedWallet, connectInjected, activateDemoWallet, disconnect],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletContextValue {
  const context = useContext(WalletContext);
  if (!context) throw new Error('useWallet must be used inside WalletProvider');
  return context;
}
