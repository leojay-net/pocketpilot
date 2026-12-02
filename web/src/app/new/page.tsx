'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { isAddress, type Address } from 'viem';
import { ConnectGate } from '@/components/ConnectGate';
import { MicIcon } from '@/components/icons';
import { NotDeployed } from '@/components/NotDeployed';
import { TransactionBanner } from '@/components/TransactionBanner';
import { useSpeechInput } from '@/components/useSpeechInput';
import { useTransactions } from '@/components/useTransactions';
import { useVault } from '@/components/useVault';
import { useWallet } from '@/components/WalletProvider';
import { createRuleSteps } from '@/lib/actions';
import { readRecentIncomingTransfers } from '@/lib/chain';
import { compileRule, RULE_KIND_RECURRING, type CompileIssue, type RuleTermsInput } from '@/lib/compile-rule';
import { MAXIMUM_PROMPT_LENGTH, TOKEN_SYMBOL } from '@/lib/constants';
import { deployments } from '@/lib/deployments';
import { dryRunRecurring, dryRunSplit, type DryRunResult, type IncomingTransfer } from '@/lib/dry-run';
import { describeTerms, formatDateTime, formatTokenAmountWithSymbol } from '@/lib/format';
import type { RuleDraft } from '@/lib/rule-draft';

const EXAMPLE_INSTRUCTIONS = [
  'Pay Ada 5 every 2 minutes, never more than 50 in total',
  'Send 20% of whatever I receive to my savings, up to 500',
  'Pay my landlord 300 every week for 3 months, max 3600',
];
const AMOUNT_PATTERN = /^\d{1,12}(\.\d{1,6})?$/;
const RECENT_PAYMENTS_SHOWN_IN_NOTE = 'last day or so';

const ISSUE_MESSAGES: Record<CompileIssue, string> = {
  'interval-too-short': 'The network checks timers about every two minutes, so a rule cannot repeat more often than that.',
  'recipient-address-missing': 'Paste the address this rule should pay.',
  'recipient-address-invalid': 'That is not a valid 0x address.',
  'total-cap-missing': 'Set the most this rule may ever move.',
  'amount-above-cap': 'The cap must be at least one payment.',
};

type Stage = 'compose' | 'parsing' | 'review';

export default function NewRulePage() {
  const wallet = useWallet();
  const vault = useVault(wallet.address);
  const transactions = useTransactions();
  const [stage, setStage] = useState<Stage>('compose');
  const [instruction, setInstruction] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [draft, setDraft] = useState<RuleDraft | null>(null);
  const [addressText, setAddressText] = useState('');
  const [capText, setCapText] = useState('');
  const [recentIncoming, setRecentIncoming] = useState<IncomingTransfer[] | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);
  const [created, setCreated] = useState(false);
  const speech = useSpeechInput((transcript) => setInstruction(transcript.slice(0, MAXIMUM_PROMPT_LENGTH)));

  const compiled = useMemo(() => {
    if (!draft || !wallet.address || !deployments.deployed) return null;
    return compileRule(
      draft,
      { recipientAddress: addressText || null, totalCap: capText || null },
      { tokenAddress: deployments.token as Address, ownerAddress: wallet.address, nowSeconds: Math.floor(Date.now() / 1000) },
    );
  }, [draft, wallet.address, addressText, capText]);

  if (!deployments.deployed) return <NotDeployed />;
  if (!wallet.ready) return <div className="skeleton skeleton--card" aria-label="Loading" />;
  if (!wallet.address || !wallet.walletClient) return <ConnectGate />;
  const walletClient = wallet.walletClient;
  const ownerAddress = wallet.address;

  async function writeRule() {
    setParseError(null);
    setStage('parsing');
    try {
      const response = await fetch('/api/parse-rule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction }),
      });
      const body = (await response.json()) as { draft?: RuleDraft; error?: string };
      if (!response.ok || !body.draft) {
        setParseError(body.error ?? 'The rule writer could not read that. Try rephrasing.');
        setStage('compose');
        return;
      }
      setDraft(body.draft);
      setAddressText(body.draft.recipientAddress ?? '');
      setCapText(body.draft.totalCap ?? '');
      setRecentIncoming(null);
      setStage('review');
      if (body.draft.kind === 'split') {
        setReplayLoading(true);
        readRecentIncomingTransfers(ownerAddress)
          .then((incoming) => setRecentIncoming(incoming))
          .catch(() => setRecentIncoming(null))
          .finally(() => setReplayLoading(false));
      }
    } catch (cause) {
      setParseError(cause instanceof Error ? `Could not reach the rule writer: ${cause.message}` : 'Could not reach the rule writer.');
      setStage('compose');
    }
  }

  const terms: RuleTermsInput | null = compiled?.terms ?? null;
  const dryRun: DryRunResult | null = (() => {
    if (!terms) return null;
    if (terms.kind === RULE_KIND_RECURRING) return dryRunRecurring(terms);
    return dryRunSplit(terms, recentIncoming ?? []);
  })();
  const vaultDeposit = vault.snapshot?.vaultDeposit ?? null;
  const underfunded = terms !== null && vaultDeposit !== null && vaultDeposit < terms.totalCap;
  const working = transactions.state.phase === 'working';

  async function startRule() {
    if (!terms) return;
    const succeeded = await transactions.run(createRuleSteps(walletClient, terms));
    if (succeeded) setCreated(true);
  }

  if (created) {
    return (
      <section className="card">
        <div className="empty">
          <p className="empty__title">Your rule is live</p>
          <p>Reactive Network now watches for it. You will see each payment, and why it happened, under Activity.</p>
          <p className="row" style={{ justifyContent: 'center', marginTop: 'var(--space-4)' }}>
            <Link href="/" className="button">Back to home</Link>
            <Link href="/activity" className="button button--secondary">See activity</Link>
          </p>
        </div>
      </section>
    );
  }

  if (stage !== 'review' || !draft) {
    return (
      <>
        <h1 className="page-title">What should your money do?</h1>
        <p className="page-lede">Say it in a sentence. You will see exactly what it can do before you sign anything.</p>
        {parseError ? <p className="notice notice--danger" role="alert">{parseError}</p> : null}
        <label className="field" htmlFor="instruction">
          <span className="field__label">Your instruction</span>
          <textarea
            id="instruction"
            className="field__input field__input--area"
            value={instruction}
            maxLength={MAXIMUM_PROMPT_LENGTH}
            onChange={(event) => setInstruction(event.target.value)}
            disabled={stage === 'parsing'}
          />
          <span className="field__hint">{instruction.length} of {MAXIMUM_PROMPT_LENGTH} characters</span>
        </label>
        <div className="chips" aria-label="Examples">
          {EXAMPLE_INSTRUCTIONS.map((example) => (
            <button key={example} type="button" className="chip" onClick={() => setInstruction(example)} disabled={stage === 'parsing'}>
              {example}
            </button>
          ))}
        </div>
        <div className="row">
          <button type="button" className="button" style={{ flex: 1 }} onClick={() => void writeRule()} disabled={instruction.trim().length < 3 || stage === 'parsing'}>
            {stage === 'parsing' ? <span className="button__spinner" aria-hidden="true" /> : null}
            {stage === 'parsing' ? 'Writing your rule' : 'Write my rule'}
          </button>
          {speech.supported ? (
            <button type="button" className="icon-button" onClick={speech.toggle} aria-pressed={speech.listening} aria-label={speech.listening ? 'Stop listening' : 'Speak your instruction'}>
              <MicIcon />
            </button>
          ) : null}
        </div>
      </>
    );
  }

  const issues = compiled?.issues ?? [];
  const showAddressError = issues.includes('recipient-address-missing') || issues.includes('recipient-address-invalid');
  const addressLooksInvalid = addressText !== '' && !isAddress(addressText, { strict: false });
  const capLooksInvalid = capText !== '' && !AMOUNT_PATTERN.test(capText);

  return (
    <>
      <h1 className="page-title">Review your rule</h1>
      <p className="page-lede">This is what the contract will enforce, written from the signed terms.</p>
      <TransactionBanner state={transactions.state} onDismiss={transactions.reset} successMessage="Rule created." />

      {issues.includes('interval-too-short') ? <p className="notice notice--danger" role="alert">{ISSUE_MESSAGES['interval-too-short']}</p> : null}

      {draft.recipientAddress === null || draft.totalCap === null || showAddressError || issues.includes('total-cap-missing') || issues.includes('amount-above-cap') ? (
        <section className="card" aria-label="Missing details">
          {draft.recipientAddress === null ? (
            <label className="field" htmlFor="recipient-address">
              <span className="field__label">Address for {draft.recipientLabel}</span>
              <input id="recipient-address" className="field__input mono" value={addressText} onChange={(event) => setAddressText(event.target.value.trim())} placeholder="0x" autoComplete="off" aria-invalid={addressLooksInvalid} />
              {showAddressError || addressLooksInvalid ? <span className="field__error">{ISSUE_MESSAGES[addressLooksInvalid ? 'recipient-address-invalid' : 'recipient-address-missing']}</span> : null}
            </label>
          ) : null}
          {draft.totalCap === null || issues.includes('amount-above-cap') ? (
            <label className="field" htmlFor="total-cap">
              <span className="field__label">Most this rule may ever move ({TOKEN_SYMBOL})</span>
              <input id="total-cap" className="field__input numeric" inputMode="decimal" value={capText} onChange={(event) => setCapText(event.target.value.trim())} aria-invalid={capLooksInvalid} autoComplete="off" />
              {issues.includes('total-cap-missing') || issues.includes('amount-above-cap') || capLooksInvalid ? (
                <span className="field__error">{ISSUE_MESSAGES[issues.includes('amount-above-cap') ? 'amount-above-cap' : 'total-cap-missing']}</span>
              ) : null}
            </label>
          ) : null}
        </section>
      ) : null}

      {terms ? (
        <>
          <section className="rule-card" aria-label="What this rule will do">
            <h2 className="rule__title">{draft.kind === 'recurring' ? 'Timer rule' : 'Incoming payment rule'}</h2>
            <ul className="rule-card__lines">
              {describeTerms(terms, draft.recipientLabel).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="rule-card__note">It can never move more than the cap, and you can pause or cancel it at any time.</p>
          </section>

          <section className="card dry-run" aria-label="Dry run">
            <h2 className="rule__title">If it had run already</h2>
            {replayLoading ? (
              <div className="skeleton" style={{ height: 48, marginTop: 'var(--space-3)' }} aria-label="Replaying recent activity" />
            ) : dryRun && dryRun.paymentCount > 0 ? (
              <>
                <p className="rule__meta numeric" style={{ marginTop: 'var(--space-2)' }}>
                  {draft.kind === 'split' ? `Replaying your incoming payments from the ${RECENT_PAYMENTS_SHOWN_IN_NOTE}: ` : 'Over its lifetime: '}
                  {dryRun.paymentCount} {dryRun.paymentCount === 1 ? 'payment' : 'payments'}, {formatTokenAmountWithSymbol(dryRun.totalMoved)} in total.
                </p>
                <ul className="dry-run__list">
                  {dryRun.payments.map((payment) => (
                    <li key={`${payment.atUnixSeconds}-${payment.reference}`} className="dry-run__item numeric">
                      <span>{formatDateTime(payment.atUnixSeconds)}</span>
                      <span>{formatTokenAmountWithSymbol(payment.amount)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="rule__meta" style={{ marginTop: 'var(--space-2)' }}>
                No recent incoming {TOKEN_SYMBOL} payments to replay, so there is nothing to show yet. The rule will act on the next one.
              </p>
            )}
          </section>

          {underfunded && vaultDeposit !== null ? (
            <p className="notice" role="status">
              Your vault holds {formatTokenAmountWithSymbol(vaultDeposit)}, less than this rule's cap of {formatTokenAmountWithSymbol(terms.totalCap)}. It will skip a payment whenever the vault runs short. Add funds on Home.
            </p>
          ) : null}
        </>
      ) : null}

      <div className="row">
        <button type="button" className="button button--secondary" onClick={() => { setStage('compose'); setDraft(null); transactions.reset(); }} disabled={working}>
          Edit
        </button>
        <button type="button" className="button" style={{ flex: 1 }} onClick={() => void startRule()} disabled={!terms || working}>
          {working ? <span className="button__spinner" aria-hidden="true" /> : null}
          Sign and start
        </button>
      </div>
    </>
  );
}
