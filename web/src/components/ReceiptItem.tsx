import type { ReactNode } from 'react';
import { BASE_SEPOLIA_EXPLORER_URL } from '@/lib/constants';
import type { ActivityEntry, OnChainRuleKind } from '@/lib/chain';
import { formatDateTime, formatTokenAmountWithSymbol, shortenAddress } from '@/lib/format';
import { CheckIcon, CrossIcon, ExternalIcon, PauseIcon, PlayIcon, SkipIcon } from './icons';

const SKIP_REASON_TEXT: Record<string, string> = {
  OWNER_PAUSED: 'You had paused your rules.',
  NOT_ACTIVE: 'The rule was already finished.',
  NOT_DUE: 'It was not time yet.',
  INSUFFICIENT_BALANCE: 'There was not enough in your vault.',
  ALREADY_PROCESSED: 'This payment had already been handled.',
  WRONG_KIND: 'The order did not match the rule.',
  NOTHING_TO_SEND: 'Nothing was left to send under the cap.',
};

const CLOSE_REASON_TEXT: Record<string, string> = {
  '0': 'You cancelled it.',
  '1': 'It reached its cap.',
  '2': 'It reached its end date.',
};

interface ReceiptItemProps {
  entry: ActivityEntry;
  ruleKind: OnChainRuleKind | null;
}

function triggerText(entry: ActivityEntry, ruleKind: OnChainRuleKind | null): string | null {
  if (!entry.trigger) return null;
  if (ruleKind === 'split') return 'Triggered by a payment you received.';
  const scheduledSeconds = Number(BigInt(entry.trigger));
  return `Scheduled run for ${formatDateTime(scheduledSeconds)}.`;
}

export function ReceiptItem({ entry, ruleKind }: ReceiptItemProps) {
  const ruleLabel = entry.ruleId !== null ? `Rule ${entry.ruleId.toString()}` : 'All rules';
  const transactionUrl = `${BASE_SEPOLIA_EXPLORER_URL}/tx/${entry.transactionHash}`;
  const incomingUrl = entry.trigger && ruleKind === 'split' ? `${BASE_SEPOLIA_EXPLORER_URL}/tx/${entry.trigger}` : null;

  let title: ReactNode;
  let detail: string | null = null;
  let iconClass = 'receipt__icon';
  let icon = <CheckIcon size={18} />;

  switch (entry.kind) {
    case 'executed':
      title = (
        <>
          {ruleLabel} paid <span className="mono nowrap">{shortenAddress(entry.recipient ?? '0x')}</span>
        </>
      );
      detail = triggerText(entry, ruleKind);
      break;
    case 'skipped':
      title = `${ruleLabel} did not pay`;
      detail = SKIP_REASON_TEXT[entry.detail ?? ''] ?? entry.detail;
      iconClass = 'receipt__icon receipt__icon--muted';
      icon = <SkipIcon size={18} />;
      break;
    case 'closed':
      title = `${ruleLabel} finished`;
      detail = CLOSE_REASON_TEXT[entry.detail ?? ''] ?? null;
      iconClass = 'receipt__icon receipt__icon--muted';
      icon = <CrossIcon size={18} />;
      break;
    case 'paused':
      title = 'You paused every rule';
      iconClass = 'receipt__icon receipt__icon--danger';
      icon = <PauseIcon size={18} />;
      break;
    case 'resumed':
      title = 'You resumed your rules';
      icon = <PlayIcon size={18} />;
      break;
  }

  return (
    <li className="receipt">
      <span className={iconClass}>{icon}</span>
      <div>
        <p className="receipt__title">{title}</p>
        {detail ? <p className="receipt__detail">{detail}</p> : null}
        <p className="receipt__detail">
          <a href={transactionUrl} target="_blank" rel="noreferrer" className="row">
            Transaction <ExternalIcon size={14} />
          </a>
          {incomingUrl ? (
            <a href={incomingUrl} target="_blank" rel="noreferrer" className="row">
              Incoming payment <ExternalIcon size={14} />
            </a>
          ) : null}
        </p>
      </div>
      <p className="receipt__amount numeric">{entry.amount !== null ? formatTokenAmountWithSymbol(entry.amount) : ''}</p>
    </li>
  );
}
