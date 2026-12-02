'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ConnectGate } from '@/components/ConnectGate';
import { NotDeployed } from '@/components/NotDeployed';
import { PauseIcon, PlayIcon } from '@/components/icons';
import { RuleItem } from '@/components/RuleItem';
import { TransactionBanner } from '@/components/TransactionBanner';
import { useTransactions } from '@/components/useTransactions';
import { useVault } from '@/components/useVault';
import { useWallet } from '@/components/WalletProvider';
import { cancelRuleSteps, depositSteps, mintTestTokensSteps, setPausedSteps, withdrawSteps } from '@/lib/actions';
import { TEST_TOKENS_MINT_AMOUNT, TOKEN_SYMBOL } from '@/lib/constants';
import { deployments } from '@/lib/deployments';
import { formatTokenAmount } from '@/lib/format';
import { parseUnits } from 'viem';
import { TOKEN_DECIMALS } from '@/lib/constants';

type FundsPanel = 'closed' | 'add' | 'withdraw';
const AMOUNT_PATTERN = /^\d{1,9}(\.\d{1,6})?$/;

export default function HomePage() {
  const wallet = useWallet();
  const vault = useVault(wallet.address);
  const transactions = useTransactions();
  const [fundsPanel, setFundsPanel] = useState<FundsPanel>('closed');
  const [amountText, setAmountText] = useState('');
  const [successMessage, setSuccessMessage] = useState('Done.');

  if (!deployments.deployed) return <NotDeployed />;
  if (!wallet.ready) return <div className="skeleton skeleton--card" aria-label="Loading" />;
  if (!wallet.address || !wallet.walletClient) return <ConnectGate />;

  const walletClient = wallet.walletClient;
  const snapshot = vault.snapshot;
  const working = transactions.state.phase === 'working';
  const amountIsValid = AMOUNT_PATTERN.test(amountText) && parseUnits(amountText, TOKEN_DECIMALS) > 0n;

  async function runAndRefresh(message: string, steps: Parameters<typeof transactions.run>[0]): Promise<boolean> {
    setSuccessMessage(message);
    const succeeded = await transactions.run(steps);
    await vault.refresh();
    return succeeded;
  }

  async function submitFunds() {
    const succeeded =
      fundsPanel === 'add'
        ? await runAndRefresh('Funds added to your vault.', await depositSteps(walletClient, amountText))
        : await runAndRefresh('Funds sent back to your wallet.', withdrawSteps(walletClient, amountText));
    if (succeeded) {
      setAmountText('');
      setFundsPanel('closed');
    }
  }

  return (
    <>
      <TransactionBanner state={transactions.state} onDismiss={transactions.reset} successMessage={successMessage} />
      {vault.error ? <p className="notice notice--danger" role="alert">Could not read the network: {vault.error}</p> : null}

      {!snapshot ? (
        <div className="skeleton skeleton--card" aria-label="Loading your vault" />
      ) : (
        <>
          <section className="card card--primary" aria-label="Vault balance">
            <p className="card__label">In your vault</p>
            <p className="card__figure numeric">{formatTokenAmount(snapshot.vaultDeposit)}<small>{TOKEN_SYMBOL}</small></p>
            <div className="card__split">
              <div>
                <p className="card__label">In your wallet</p>
                <p className="numeric">{formatTokenAmount(snapshot.walletBalance)} {TOKEN_SYMBOL}</p>
              </div>
            </div>
            <div className="row" style={{ marginTop: 'var(--space-4)' }}>
              <button type="button" className="button button--on-primary" onClick={() => setFundsPanel(fundsPanel === 'add' ? 'closed' : 'add')} disabled={working}>
                Add funds
              </button>
              <button type="button" className="button button--on-primary" onClick={() => setFundsPanel(fundsPanel === 'withdraw' ? 'closed' : 'withdraw')} disabled={working || snapshot.vaultDeposit === 0n}>
                Withdraw
              </button>
            </div>
          </section>

          {fundsPanel !== 'closed' ? (
            <section className="card" aria-label={fundsPanel === 'add' ? 'Add funds' : 'Withdraw funds'}>
              <label className="field" htmlFor="funds-amount">
                <span className="field__label">{fundsPanel === 'add' ? 'Amount to add' : 'Amount to withdraw'} ({TOKEN_SYMBOL})</span>
                <input
                  id="funds-amount"
                  className="field__input numeric"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amountText}
                  onChange={(event) => setAmountText(event.target.value.trim())}
                  aria-invalid={amountText !== '' && !amountIsValid}
                  disabled={working}
                />
                {amountText !== '' && !amountIsValid ? <span className="field__error">Enter a number such as 250 or 12.5.</span> : null}
              </label>
              <div className="row">
                <button type="button" className="button" onClick={() => void submitFunds()} disabled={!amountIsValid || working}>
                  {working ? <span className="button__spinner" aria-hidden="true" /> : null}
                  {fundsPanel === 'add' ? 'Add to vault' : 'Withdraw'}
                </button>
                {fundsPanel === 'add' && snapshot.walletBalance === 0n ? (
                  <button type="button" className="button button--secondary" disabled={working} onClick={() => void runAndRefresh(`${TEST_TOKENS_MINT_AMOUNT} test dollars added to your wallet.`, mintTestTokensSteps(walletClient, TEST_TOKENS_MINT_AMOUNT))}>
                    Get {TEST_TOKENS_MINT_AMOUNT} test dollars
                  </button>
                ) : null}
              </div>
            </section>
          ) : null}

          <section className={snapshot.paused ? 'card card--danger' : 'card'} aria-label="Pause everything">
            <div className="kill">
              <div className="kill__text">
                <p className="kill__title">{snapshot.paused ? 'Everything is paused' : 'Rules are running'}</p>
                <p className="rule__meta">{snapshot.paused ? 'No rule can move money until you resume.' : 'One tap stops every rule at once.'}</p>
              </div>
              <button
                type="button"
                className={snapshot.paused ? 'button' : 'button button--danger'}
                disabled={working}
                onClick={() => void runAndRefresh(snapshot.paused ? 'Your rules are running again.' : 'Every rule is paused.', setPausedSteps(walletClient, !snapshot.paused))}
              >
                {snapshot.paused ? <PlayIcon size={18} /> : <PauseIcon size={18} />}
                {snapshot.paused ? 'Resume' : 'Pause all'}
              </button>
            </div>
          </section>

          <h2 className="page-title">Your rules</h2>
          {snapshot.rules.length === 0 ? (
            <section className="card">
              <div className="empty">
                <p className="empty__title">No rules yet</p>
                <p>Describe one in a sentence. You review exactly what it can do before anything is signed.</p>
                <p style={{ marginTop: 'var(--space-4)' }}>
                  <Link href="/new" className="button">Write your first rule</Link>
                </p>
              </div>
            </section>
          ) : (
            snapshot.rules.map((rule) => (
              <RuleItem
                key={rule.ruleId.toString()}
                rule={rule}
                ownerPaused={snapshot.paused}
                cancelling={working}
                onCancel={(ruleId) => void runAndRefresh('Rule cancelled.', cancelRuleSteps(walletClient, ruleId))}
              />
            ))
          )}
        </>
      )}
    </>
  );
}
