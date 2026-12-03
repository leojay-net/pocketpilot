import { expect, test } from '@playwright/test';
import { createWalletClient, createPublicClient, http, parseEther, parseUnits, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { baseSepolia } from 'viem/chains';
import { demoTokenAbi } from '../src/lib/abi';
import { BASE_SEPOLIA_RPC_URL, DEMO_WALLET_STORAGE_KEY, TOKEN_DECIMALS } from '../src/lib/constants';
import { deployments } from '../src/lib/deployments';
import { privateKeyToAddress } from 'viem/accounts';

const GAS_FUNDING_ETHER = '0.0001';
const SAVINGS_ADDRESS: Address = '0x000000000000000000000000000000000000bEEF';
const INCOMING_PAYMENT_TOKENS = '100';
const EXPECTED_SPLIT_TOKENS = '20';

function requireFundingKey(): Hex {
  const key = process.env.EVM_DEPLOYER_PRIVATE_KEY;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error('EVM_DEPLOYER_PRIVATE_KEY must be set to fund the demo wallet');
  return key as Hex;
}

test('a person writes a rule in plain English and an incoming payment triggers it', async ({ page }) => {
  if (!deployments.deployed) throw new Error('deployments.json has no live deployment');
  const funder = privateKeyToAccount(requireFundingKey());
  const walletClient = createWalletClient({ account: funder, chain: baseSepolia, transport: http(BASE_SEPOLIA_RPC_URL) });
  const publicClient = createPublicClient({ chain: baseSepolia, transport: http(BASE_SEPOLIA_RPC_URL) });

  await page.goto('/');
  await page.getByRole('button', { name: 'Try with a demo wallet' }).click();
  const demoKey = await page.evaluate((storageKey) => window.localStorage.getItem(storageKey), DEMO_WALLET_STORAGE_KEY);
  expect(demoKey).toMatch(/^0x[0-9a-fA-F]{64}$/);
  const demoAddress = privateKeyToAddress(demoKey as Hex);

  const fundingHash = await walletClient.sendTransaction({ to: demoAddress, value: parseEther(GAS_FUNDING_ETHER) });
  await publicClient.waitForTransactionReceipt({ hash: fundingHash });

  await expect(page.getByText('In your vault')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Add funds' }).click();
  await page.getByRole('button', { name: /Get 1000 test dollars/ }).click();
  await expect(page.getByText('1000 test dollars added to your wallet.')).toBeVisible({ timeout: 60_000 });

  await page.getByLabel(/Amount to add/).fill('300');
  await page.getByRole('button', { name: 'Add to vault' }).click();
  await expect(page.getByText('Funds added to your vault.')).toBeVisible({ timeout: 90_000 });

  await page.getByRole('link', { name: 'New rule' }).click();
  await page.locator('#instruction').fill(`Send 20% of whatever I receive to my savings ${SAVINGS_ADDRESS}, up to 50`);
  await page.getByRole('button', { name: 'Write my rule' }).click();
  await expect(page.getByText('When your wallet receives PDD, send 20% of it')).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Sign and start' }).click();
  await expect(page.getByText('Your rule is live')).toBeVisible({ timeout: 90_000 });

  const incomingHash = await walletClient.writeContract({
    address: deployments.token as Address,
    abi: demoTokenAbi,
    functionName: 'mint',
    args: [demoAddress, parseUnits(INCOMING_PAYMENT_TOKENS, TOKEN_DECIMALS)],
  });
  await publicClient.waitForTransactionReceipt({ hash: incomingHash });

  await page.getByRole('link', { name: 'See activity' }).click();
  await expect(page.getByText(/paid\s+0x0000/)).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(`${EXPECTED_SPLIT_TOKENS} PDD`)).toBeVisible();
  await expect(page.getByText(/Triggered by a payment you received/)).toBeVisible();
  await page.screenshot({ path: 'test-results/activity.png' });
});
