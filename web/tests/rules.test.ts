import { describe, expect, it } from 'vitest';
import { parseUnits, type Address } from 'viem';
import { parseRuleDraftJson, RuleDraftRejectedError } from '@/lib/rule-draft';
import { compileRule, RULE_KIND_RECURRING, RULE_KIND_SPLIT } from '@/lib/compile-rule';
import { dryRunRecurring, dryRunSplit } from '@/lib/dry-run';
import { describeInterval, describeTerms, formatTokenAmount } from '@/lib/format';

const tokenAddress = '0x1111111111111111111111111111111111111111' as Address;
const ownerAddress = '0x2222222222222222222222222222222222222222' as Address;
const landlordAddress = '0x3333333333333333333333333333333333333333';
const nowSeconds = 1_800_000_000;
const context = { tokenAddress, ownerAddress, nowSeconds };

const rentJson = JSON.stringify({
  kind: 'recurring',
  recipientLabel: 'Landlord',
  recipientAddress: null,
  amount: '300',
  everyCount: 1,
  period: 'day',
  totalCap: '900',
  durationDays: 30,
});

describe('parseRuleDraftJson', () => {
  it('accepts a valid recurring rule even when wrapped in prose', () => {
    const draft = parseRuleDraftJson(`Here you go: ${rentJson} Hope that helps.`);
    expect(draft.kind).toBe('recurring');
  });

  it('rejects output with no JSON', () => {
    expect(() => parseRuleDraftJson('I cannot do that')).toThrow(RuleDraftRejectedError);
  });

  it('turns an assistant refusal into a friendly rejection', () => {
    expect(() => parseRuleDraftJson('{"error":"not a payment rule"}')).toThrow(/does not look like a payment rule/);
  });

  it('rejects malformed JSON', () => {
    expect(() => parseRuleDraftJson('{"kind": "recurring",')).toThrow(RuleDraftRejectedError);
  });

  it('rejects a share above the allowed maximum', () => {
    const tooGreedy = JSON.stringify({
      kind: 'split', recipientLabel: 'Savings', recipientAddress: null, sharePercent: 90, totalCap: '10', durationDays: 5,
    });
    expect(() => parseRuleDraftJson(tooGreedy)).toThrow(/sharePercent/);
  });

  it('rejects scientific-notation and negative amounts', () => {
    expect(() => parseRuleDraftJson(rentJson.replace('"300"', '"3e30"'))).toThrow(RuleDraftRejectedError);
    expect(() => parseRuleDraftJson(rentJson.replace('"300"', '"-5"'))).toThrow(RuleDraftRejectedError);
  });

  it('rejects an invalid recipient address', () => {
    expect(() => parseRuleDraftJson(rentJson.replace('"recipientAddress":null', '"recipientAddress":"0x12"'))).toThrow(RuleDraftRejectedError);
  });
});

describe('compileRule', () => {
  const recurringDraft = parseRuleDraftJson(rentJson);

  it('asks for the recipient address when the assistant did not have one', () => {
    const result = compileRule(recurringDraft, { recipientAddress: null, totalCap: null }, context);
    expect(result.terms).toBeNull();
    expect(result.issues).toContain('recipient-address-missing');
  });

  it('rejects an invalid typed address', () => {
    const result = compileRule(recurringDraft, { recipientAddress: '0xabc', totalCap: null }, context);
    expect(result.issues).toContain('recipient-address-invalid');
  });

  it('compiles a recurring rule to exact contract terms', () => {
    const result = compileRule(recurringDraft, { recipientAddress: landlordAddress, totalCap: null }, context);
    expect(result.issues).toEqual([]);
    expect(result.terms).toMatchObject({
      kind: RULE_KIND_RECURRING,
      amountPerRun: parseUnits('300', 18),
      totalCap: parseUnits('900', 18),
      intervalSeconds: 86_400n,
      firstRunAt: BigInt(nowSeconds + 60),
      endsAt: BigInt(nowSeconds + 30 * 86_400),
      shareBasisPoints: 0,
    });
  });

  it('refuses a repeat interval shorter than the network timer can honour', () => {
    const everyMinute = parseRuleDraftJson(rentJson.replace('"period":"day"', '"period":"minute"'));
    const result = compileRule(everyMinute, { recipientAddress: landlordAddress, totalCap: null }, context);
    expect(result.issues).toContain('interval-too-short');
    expect(result.terms).toBeNull();
  });

  it('flags an amount per run above the cap', () => {
    const result = compileRule(recurringDraft, { recipientAddress: landlordAddress, totalCap: '100' }, context);
    expect(result.issues).toContain('amount-above-cap');
    expect(result.terms).toBeNull();
  });

  it('requires a cap for a recurring rule that has none', () => {
    const noCap = parseRuleDraftJson(rentJson.replace('"totalCap":"900"', '"totalCap":null'));
    expect(compileRule(noCap, { recipientAddress: landlordAddress, totalCap: null }, context).issues).toContain('total-cap-missing');
    expect(compileRule(noCap, { recipientAddress: landlordAddress, totalCap: '600' }, context).terms?.totalCap).toBe(parseUnits('600', 18));
  });

  it('compiles a split rule that watches the owner wallet', () => {
    const split = parseRuleDraftJson(JSON.stringify({
      kind: 'split', recipientLabel: 'Savings', recipientAddress: landlordAddress, sharePercent: 20, totalCap: '500', durationDays: 10,
    }));
    const result = compileRule(split, { recipientAddress: null, totalCap: null }, context);
    expect(result.terms).toMatchObject({ kind: RULE_KIND_SPLIT, watchedAccount: ownerAddress, shareBasisPoints: 2_000, amountPerRun: 0n });
  });
});

describe('dry runs', () => {
  const recurringTerms = compileRule(
    parseRuleDraftJson(rentJson),
    { recipientAddress: landlordAddress, totalCap: null },
    context,
  ).terms;

  it('plays a timer rule forward until its cap', () => {
    if (!recurringTerms) throw new Error('terms did not compile');
    const result = dryRunRecurring(recurringTerms);
    expect(result.paymentCount).toBe(3);
    expect(result.totalMoved).toBe(parseUnits('900', 18));
    expect(result.reachesCap).toBe(true);
  });

  it('never plays past the end date', () => {
    if (!recurringTerms) throw new Error('terms did not compile');
    const shortRule = { ...recurringTerms, endsAt: recurringTerms.firstRunAt + 86_400n + 1n };
    expect(dryRunRecurring(shortRule).paymentCount).toBe(2);
  });

  it('replays incoming transfers against a split rule and respects the cap', () => {
    const splitTerms = compileRule(
      parseRuleDraftJson(JSON.stringify({ kind: 'split', recipientLabel: 'Savings', recipientAddress: landlordAddress, sharePercent: 20, totalCap: '300', durationDays: 10 })),
      { recipientAddress: null, totalCap: null },
      context,
    ).terms;
    if (!splitTerms) throw new Error('terms did not compile');
    const incoming = [1_000, 1_000, 1_000].map((amount, index) => ({
      amount: parseUnits(String(amount), 18), atUnixSeconds: nowSeconds - index, transactionHash: `0xhash${index}`,
    }));
    const result = dryRunSplit(splitTerms, incoming);
    expect(result.paymentCount).toBe(2);
    expect(result.totalMoved).toBe(parseUnits('300', 18));
    expect(result.payments[1]?.amount).toBe(parseUnits('100', 18));
  });
});

describe('formatting', () => {
  it('formats amounts without trailing zeros and with separators', () => {
    expect(formatTokenAmount(parseUnits('1234.5', 18))).toBe('1,234.5');
    expect(formatTokenAmount(parseUnits('300', 18))).toBe('300');
  });

  it('describes intervals in the largest exact unit', () => {
    expect(describeInterval(86_400)).toBe('every day');
    expect(describeInterval(604_800 * 2)).toBe('every 2 weeks');
    expect(describeInterval(90)).toBe('every 90 seconds');
  });

  it('describes the terms from the contract values rather than from assistant text', () => {
    const terms = compileRule(parseRuleDraftJson(rentJson), { recipientAddress: landlordAddress, totalCap: null }, context).terms;
    if (!terms) throw new Error('terms did not compile');
    const lines = describeTerms(terms, 'Landlord');
    expect(lines[0]).toContain('300 PDD');
    expect(lines[0]).toContain('0x3333…3333');
    expect(lines[1]).toContain('900 PDD');
  });
});
