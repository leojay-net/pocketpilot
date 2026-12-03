/**
 * Records the demo picture against the deployed app. Each narration paragraph is held for exactly its audio
 * duration (demo/build/timings.json). The phone shows the live app; the panel shows events read back from the chain.
 *
 * Usage: EVM_DEPLOYER_PRIVATE_KEY=... node demo/record.mjs
 * Set REHEARSE=1 to skip the two incoming payments, so no reactor funds are spent.
 */
import { chromium } from '../web/node_modules/@playwright/test/index.mjs';
import { createPublicClient, createWalletClient, http, parseEther, parseUnits } from '../web/node_modules/viem/_esm/index.js';
import { privateKeyToAccount, privateKeyToAddress } from '../web/node_modules/viem/_esm/accounts/index.js';
import { baseSepolia } from '../web/node_modules/viem/_esm/chains/index.js';
import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildStagePage } from './stage.mjs';
import { BASE_READ_URL, LASNA_URL, SELECTORS, blockTimestamp, formatUtcTime, rpcCall, shortHash, waitForReactorOrder, waitForVaultOutcome } from './chain-evidence.mjs';

const LIVE_APP_URL = 'https://pocketpilot-kappa.vercel.app';
const VIEWPORT = { width: 1280, height: 720 };
const BUILD_DIRECTORY = resolve(import.meta.dirname, 'build');
const FONT_DIRECTORY_URL = pathToFileURL(resolve(import.meta.dirname, '../web/node_modules/@fontsource')).href;
const deployments = JSON.parse(readFileSync(resolve(import.meta.dirname, '../web/src/lib/deployments.json'), 'utf8'));
const timings = JSON.parse(readFileSync(resolve(BUILD_DIRECTORY, 'timings.json'), 'utf8'));
const REHEARSE = process.env.REHEARSE === '1';

const MILLISECONDS_PER_SECOND = 1000;
const GAS_FUNDING_ETHER = '0.00005';
const DEPOSIT_TOKENS = '300';
const INCOMING_PAYMENT_TOKENS = '100';
const SAVINGS_ADDRESS = '0x000000000000000000000000000000000000bEEF';
const RULE_SENTENCE = `Send 20% of whatever I receive to my savings ${SAVINGS_ADDRESS}, up to 50`;
const TIMER_DEMO_RULE_ID = 1;
const TYPING_DELAY_MILLISECONDS = 24;
const UI_TIMEOUT_MILLISECONDS = 60_000;
const CHAIN_WAIT_MILLISECONDS = 60_000;
const SETTLE_MILLISECONDS = 600;
const TIMER_STATE_SELECTOR = '0x9f2a80dd';
const OPENING_CARD_SEGMENTS = 3;
const CLOSING_SEGMENT = 9;
const CLOSING_SCENE = 3;
const FIRST_APP_SEGMENT = 3;

const funderKey = process.env.EVM_DEPLOYER_PRIVATE_KEY;
if (!funderKey || !/^0x[0-9a-fA-F]{64}$/.test(funderKey)) throw new Error('EVM_DEPLOYER_PRIVATE_KEY must be set');
const funder = privateKeyToAccount(funderKey);
const funderWallet = createWalletClient({ account: funder, chain: baseSepolia, transport: http('https://sepolia.base.org') });
const reader = createPublicClient({ chain: baseSepolia, transport: http('https://sepolia.base.org') });

const mintAbi = [{ type: 'function', name: 'mint', stateMutability: 'nonpayable', inputs: [{ name: 'recipient', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [] }];
const segmentMilliseconds = (index) => timings[index].seconds * MILLISECONDS_PER_SECOND;
const waitUntil = (page, deadline) => page.waitForTimeout(Math.max(0, deadline - Date.now()));

async function sendIncomingPayment(recipient) {
  const hash = await funderWallet.writeContract({ address: deployments.token, abi: mintAbi, functionName: 'mint', args: [recipient, parseUnits(INCOMING_PAYMENT_TOKENS, 18)] });
  const receipt = await reader.waitForTransactionReceipt({ hash });
  const timestamp = await blockTimestamp(BASE_READ_URL, `0x${receipt.blockNumber.toString(16)}`);
  return { hash, blockNumber: Number(receipt.blockNumber), timestamp };
}

async function showPaymentLoop(page, recipient, savingsLabel) {
  const payment = await sendIncomingPayment(recipient);
  await page.evaluate((row) => window.panelRow(row), {
    title: 'A payment arrives', network: 'base', detail: `${INCOMING_PAYMENT_TOKENS} PDD lands in my wallet`, hash: shortHash(payment.hash), time: formatUtcTime(payment.timestamp),
  });
  const order = await waitForReactorOrder(deployments.reactor, payment.timestamp, CHAIN_WAIT_MILLISECONDS);
  await page.evaluate((row) => window.panelRow(row), {
    title: 'The reactor orders the split', network: 'lasna', detail: 'Reactive Network saw the transfer and ordered the vault', hash: shortHash(order.log.transactionHash), time: formatUtcTime(order.timestamp),
  });
  const outcome = await waitForVaultOutcome(deployments.vault, payment.blockNumber, ['executed', 'skipped'], CHAIN_WAIT_MILLISECONDS);
  const skipped = outcome.name === 'skipped';
  const latency = outcome.timestamp - payment.timestamp;
  await page.evaluate((row) => window.panelRow(row), {
    title: skipped ? 'The vault refuses to pay' : 'The vault pays savings',
    network: 'base',
    detail: skipped ? 'The rule is paused, so nothing moves' : `20 PDD to ${savingsLabel}`,
    hash: shortHash(outcome.log.transactionHash), time: formatUtcTime(outcome.timestamp), skipped,
  });
  await page.evaluate((text) => window.panelNote(text), `From the payment to the vault's decision: ${latency} second${latency === 1 ? '' : 's'}, by block timestamps.`);
}

async function showTimerEvidence(page) {
  const logs = await rpcCall(BASE_READ_URL, 'eth_getLogs', [{ address: deployments.vault, fromBlock: `0x${deployments.vaultDeployBlock.toString(16)}`, toBlock: 'latest' }]);
  const ruleTopic = `0x${TIMER_DEMO_RULE_ID.toString(16).padStart(64, '0')}`;
  const ruleLogs = logs.filter((log) => log.topics[1] === ruleTopic && [SELECTORS.executed, SELECTORS.closed].includes(log.topics[0]));
  let paymentNumber = 0;
  for (const log of ruleLogs) {
    const timestamp = await blockTimestamp(BASE_READ_URL, log.blockNumber);
    const isPayment = log.topics[0] === SELECTORS.executed;
    if (isPayment) paymentNumber += 1;
    await page.evaluate((row) => window.panelRow(row), {
      title: isPayment ? `Timer payment ${paymentNumber}: 5 PDD` : 'The rule closes itself at its cap',
      network: 'base', detail: isPayment ? 'Executed by the Reactive callback' : '10 PDD reached, nothing left to send',
      hash: shortHash(log.transactionHash), time: formatUtcTime(timestamp),
    });
  }
  const timerState = await rpcCall(LASNA_URL, 'eth_call', [{ to: deployments.reactor, data: TIMER_STATE_SELECTOR }, 'latest']);
  const timerOn = BigInt(timerState) === 1n;
  await page.evaluate((text) => window.panelNote(text), `Reactor timer right now (read from Lasna): ${timerOn ? 'on' : 'off'}. It only runs while a timer rule exists.`);
}

async function showPauseTransaction(page, frame) {
  const href = await frame.getByRole('link', { name: /View transaction/ }).getAttribute('href');
  const hash = href.split('/tx/')[1];
  const receipt = await rpcCall(BASE_READ_URL, 'eth_getTransactionReceipt', [hash]);
  const timestamp = await blockTimestamp(BASE_READ_URL, receipt.blockNumber);
  await page.evaluate((row) => window.panelRow(row), {
    title: 'I press Pause all', network: 'base', detail: 'One transaction stops every rule', hash: shortHash(hash), time: formatUtcTime(timestamp),
  });
}

async function showContractsPanel(page) {
  await page.evaluate(() => window.panelReset('Live on two networks', 'Everything in this panel is read from the chain.'));
  await page.evaluate((row) => window.panelRow(row), { title: 'PilotVault', network: 'base', detail: 'Holds the funds and enforces every cap', hash: shortHash(deployments.vault), time: 'Base Sepolia' });
  await page.evaluate((row) => window.panelRow(row), { title: 'PilotReactor', network: 'lasna', detail: 'Watches the chain and orders each payment', hash: shortHash(deployments.reactor), time: 'Reactive Lasna' });
}

async function appFrame(page) {
  const handle = await page.waitForSelector('#app');
  const frame = await handle.contentFrame();
  if (!frame) throw new Error('The app frame did not load');
  return frame;
}

async function prepareWalletBehindCards(page) {
  const frame = await appFrame(page);
  await frame.getByRole('button', { name: 'Try with a demo wallet' }).click({ timeout: UI_TIMEOUT_MILLISECONDS });
  const demoKey = await frame.evaluate(() => window.localStorage.getItem('pocketpilot.demo-wallet-key'));
  const demoAddress = privateKeyToAddress(demoKey);
  const fundingHash = await funderWallet.sendTransaction({ to: demoAddress, value: parseEther(GAS_FUNDING_ETHER) });
  await reader.waitForTransactionReceipt({ hash: fundingHash });
  await frame.getByText('In your vault').waitFor({ timeout: UI_TIMEOUT_MILLISECONDS });
  await frame.getByRole('button', { name: 'Add funds' }).click();
  await frame.getByRole('button', { name: /Get 1000 test dollars/ }).click();
  await frame.getByText('1000 test dollars added to your wallet.').waitFor({ timeout: UI_TIMEOUT_MILLISECONDS });
  await frame.evaluate(() => window.location.reload());
  await frame.waitForLoadState('domcontentloaded');
  await frame.getByText('In your vault').waitFor({ timeout: UI_TIMEOUT_MILLISECONDS });
  return demoAddress;
}

async function runAppSegment(page, segmentIndex, segmentEndsAt, context) {
  const frame = await appFrame(page);
  const duration = segmentMilliseconds(segmentIndex);
  switch (segmentIndex) {
    case 3:
      await page.waitForTimeout(duration * 0.12);
      await frame.getByRole('button', { name: 'Add funds' }).click();
      await frame.getByLabel(/Amount to add/).pressSequentially(DEPOSIT_TOKENS, { delay: 90 });
      await frame.getByRole('button', { name: 'Add to vault' }).click();
      await frame.getByText('Funds added to your vault.').waitFor({ timeout: UI_TIMEOUT_MILLISECONDS });
      break;
    case 4:
      await frame.getByRole('link', { name: 'New rule', exact: true }).click();
      await frame.locator('#instruction').pressSequentially(RULE_SENTENCE, { delay: TYPING_DELAY_MILLISECONDS });
      await frame.getByRole('button', { name: 'Write my rule' }).click();
      await frame.getByText('When your wallet receives PDD').waitFor({ timeout: UI_TIMEOUT_MILLISECONDS });
      await page.waitForTimeout(SETTLE_MILLISECONDS * 3);
      await frame.evaluate(() => window.scrollTo({ top: 260, behavior: 'smooth' }));
      await page.waitForTimeout(SETTLE_MILLISECONDS * 4);
      await frame.getByRole('button', { name: 'Sign and start' }).click();
      await frame.getByText('Your rule is live').waitFor({ timeout: UI_TIMEOUT_MILLISECONDS });
      break;
    case 5:
      await page.evaluate(() => window.panelReset('Incoming payment rule, live', 'Every row below was read back from the chain just now.'));
      if (!REHEARSE) await showPaymentLoop(page, context.demoAddress, '0x0000…bEEF');
      break;
    case 6:
      await frame.getByRole('link', { name: 'See activity' }).click();
      if (!REHEARSE) await frame.getByText(/paid\s+0x0000/).waitFor({ timeout: UI_TIMEOUT_MILLISECONDS });
      break;
    case 7:
      await page.evaluate(() => window.panelReset('Timer rule, run earlier', 'Rule 1: pay 5 PDD every 2 minutes, never more than 10 PDD.'));
      await frame.getByRole('link', { name: 'Home', exact: true }).click();
      await showTimerEvidence(page);
      break;
    case 8:
      await page.evaluate(() => window.panelReset('Pause, then another payment', 'The reactor still reacts. The vault refuses.'));
      await frame.getByRole('button', { name: 'Pause all' }).click();
      await frame.getByText('Every rule is paused.').waitFor({ timeout: UI_TIMEOUT_MILLISECONDS });
      await showPauseTransaction(page, frame);
      if (!REHEARSE) await showPaymentLoop(page, context.demoAddress, '0x0000…bEEF');
      await frame.getByRole('link', { name: 'Activity', exact: true }).click();
      if (!REHEARSE) await frame.getByText(/did not pay/).first().waitFor({ timeout: UI_TIMEOUT_MILLISECONDS });
      break;
    default:
      break;
  }
}

mkdirSync(BUILD_DIRECTORY, { recursive: true });
writeFileSync(resolve(BUILD_DIRECTORY, 'stage.html'), buildStagePage(FONT_DIRECTORY_URL, LIVE_APP_URL, LIVE_APP_URL.replace('https://', '')));

const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: VIEWPORT, recordVideo: { dir: BUILD_DIRECTORY, size: VIEWPORT } });
const page = await context.newPage();
const recordingStartedAt = Date.now();

await page.goto(pathToFileURL(resolve(BUILD_DIRECTORY, 'stage.html')).href);
await page.evaluate(() => document.fonts.ready);
const narrationStartedAt = Date.now();
const startOffsetSeconds = (narrationStartedAt - recordingStartedAt) / MILLISECONDS_PER_SECOND;

const walletPreparation = prepareWalletBehindCards(page);
walletPreparation.catch((error) => console.error('wallet preparation failed', error));
const sharedContext = { demoAddress: null };

let narrationElapsed = 0;
for (let segmentIndex = 0; segmentIndex < timings.length; segmentIndex += 1) {
  narrationElapsed += segmentMilliseconds(segmentIndex);
  const segmentEndsAt = narrationStartedAt + narrationElapsed;
  await page.evaluate((text) => window.setCaption(text), timings[segmentIndex].text);

  if (segmentIndex < OPENING_CARD_SEGMENTS) {
    await page.evaluate((scene) => window.playScene(scene), segmentIndex);
  } else if (segmentIndex === FIRST_APP_SEGMENT) {
    sharedContext.demoAddress = await walletPreparation;
    await page.evaluate(() => window.playScene(null));
    await showContractsPanel(page);
  }
  if (segmentIndex === CLOSING_SEGMENT) {
    await page.evaluate((scene) => window.playScene(scene), CLOSING_SCENE);
  } else if (segmentIndex >= FIRST_APP_SEGMENT) {
    await runAppSegment(page, segmentIndex, segmentEndsAt, sharedContext);
  }

  const remaining = segmentEndsAt - Date.now();
  if (remaining < 0) console.warn(`segment ${segmentIndex + 1} overran its narration by ${(-remaining / MILLISECONDS_PER_SECOND).toFixed(1)}s`);
  await page.waitForTimeout(Math.max(0, remaining));
}

const videoPath = await page.video().path();
await context.close();
await browser.close();
renameSync(videoPath, resolve(BUILD_DIRECTORY, 'screen.webm'));
writeFileSync(resolve(BUILD_DIRECTORY, 'screen.json'), JSON.stringify({ startOffsetSeconds }));
console.log(`recorded, narration starts at ${startOffsetSeconds.toFixed(2)}s`);
