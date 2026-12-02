'use client';

import type { OwnedRule } from '@/lib/chain';
import { describeInterval, formatDateTime, formatTokenAmountWithSymbol, shortenAddress } from '@/lib/format';

const BASIS_POINTS_PER_PERCENT = 100;

interface RuleItemProps {
  rule: OwnedRule;
  ownerPaused: boolean;
  cancelling: boolean;
  onCancel: (ruleId: bigint) => void;
}

function ruleTitle(rule: OwnedRule): string {
  if (rule.kind === 'recurring') {
    return `Pay ${shortenAddress(rule.recipient)} ${describeInterval(rule.intervalSeconds)}`;
  }
  return `Send ${rule.shareBasisPoints / BASIS_POINTS_PER_PERCENT}% of what you receive to ${shortenAddress(rule.recipient)}`;
}

export function RuleItem({ rule, ownerPaused, cancelling, onCancel }: RuleItemProps) {
  const progressPercent = rule.totalCap === 0n ? 0 : Number((rule.spent * 100n) / rule.totalCap);
  const isActive = rule.status === 'active';
  const pillClass = !isActive ? 'status-pill status-pill--muted' : ownerPaused ? 'status-pill status-pill--danger' : 'status-pill';
  const pillText = !isActive ? 'Finished' : ownerPaused ? 'Paused' : 'Running';

  return (
    <article className="rule" aria-label={ruleTitle(rule)}>
      <div className="rule__head">
        <h3 className="rule__title">{ruleTitle(rule)}</h3>
        <span className={pillClass}>{pillText}</span>
      </div>
      <p className="rule__meta numeric">
        {formatTokenAmountWithSymbol(rule.spent)} of {formatTokenAmountWithSymbol(rule.totalCap)} used
        {rule.kind === 'recurring' && rule.amountPerRun > 0n ? ` · ${formatTokenAmountWithSymbol(rule.amountPerRun)} each time` : ''}
      </p>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent} aria-label="Cap used">
        <div className="progress__bar" style={{ width: `${progressPercent}%` }} />
      </div>
      <p className="rule__meta">
        {rule.runs} {rule.runs === 1 ? 'payment' : 'payments'} so far
        {isActive && rule.kind === 'recurring' ? ` · next ${formatDateTime(rule.nextRunAt)}` : ''}
        {isActive ? ` · ends ${formatDateTime(rule.endsAt)}` : ''}
      </p>
      {isActive ? (
        <div className="rule__actions">
          <button type="button" className="button button--ghost" onClick={() => onCancel(rule.ruleId)} disabled={cancelling}>
            Cancel rule
          </button>
        </div>
      ) : null}
    </article>
  );
}
