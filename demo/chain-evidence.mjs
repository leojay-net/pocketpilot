import { keccak256, toHex } from '../web/node_modules/viem/_esm/index.js';

export const BASE_READ_URL = 'https://base-sepolia.gateway.tenderly.co';
export const LASNA_URL = 'https://lasna-rpc.rnk.dev/';
const POLL_INTERVAL_MILLISECONDS = 1500;
const LASNA_LOOKBACK_BLOCKS = 4000;

const eventSelector = (signature) => keccak256(toHex(signature));
export const SELECTORS = {
  executed: eventSelector('RuleExecuted(uint256,address,address,uint256,uint256,uint32,bytes32,uint64)'),
  skipped: eventSelector('RuleSkipped(uint256,bytes32)'),
  closed: eventSelector('RuleClosed(uint256,uint8)'),
  runRequested: eventSelector('RunRequested(uint256,uint8)'),
};

const BASE_FALLBACK_URL = 'https://base-sepolia-rpc.publicnode.com';
const RPC_ATTEMPTS = 4;
const RPC_RETRY_DELAY_MILLISECONDS = 900;

async function singleRpcCall(url, method, params) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body = await response.json();
  if (body.error) throw new Error(`${method} on ${url} failed: ${JSON.stringify(body.error)}`);
  return body.result;
}

export async function rpcCall(url, method, params) {
  const candidateUrls = url === BASE_READ_URL ? [BASE_READ_URL, BASE_FALLBACK_URL] : [url];
  let lastError;
  for (let attempt = 0; attempt < RPC_ATTEMPTS; attempt += 1) {
    for (const candidateUrl of candidateUrls) {
      try {
        return await singleRpcCall(candidateUrl, method, params);
      } catch (error) {
        lastError = error;
      }
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, RPC_RETRY_DELAY_MILLISECONDS));
  }
  throw lastError;
}

export async function blockTimestamp(url, blockNumberHex) {
  const block = await rpcCall(url, 'eth_getBlockByNumber', [blockNumberHex, false]);
  return Number.parseInt(block.timestamp, 16);
}

export function formatUtcTime(unixSeconds) {
  return new Date(unixSeconds * 1000).toISOString().slice(11, 19) + ' UTC';
}

export const shortHash = (hash) => `${hash.slice(0, 10)}…${hash.slice(-6)}`;

async function pollFor(description, deadlineMilliseconds, findOnce) {
  const deadline = Date.now() + deadlineMilliseconds;
  while (Date.now() < deadline) {
    const found = await findOnce();
    if (found) return found;
    await new Promise((resolveWait) => setTimeout(resolveWait, POLL_INTERVAL_MILLISECONDS));
  }
  throw new Error(`Timed out waiting for ${description}`);
}

export function waitForVaultOutcome(vaultAddress, fromBlock, selectorNames, deadlineMilliseconds) {
  const wanted = selectorNames.map((name) => SELECTORS[name]);
  return pollFor('a vault outcome event', deadlineMilliseconds, async () => {
    const logs = await rpcCall(BASE_READ_URL, 'eth_getLogs', [{ address: vaultAddress, fromBlock: `0x${fromBlock.toString(16)}`, toBlock: 'latest' }]);
    const match = logs.find((log) => wanted.includes(log.topics[0]));
    if (!match) return null;
    return { name: Object.keys(SELECTORS).find((key) => SELECTORS[key] === match.topics[0]), log: match, timestamp: await blockTimestamp(BASE_READ_URL, match.blockNumber) };
  });
}

export function waitForReactorOrder(reactorAddress, notBeforeTimestamp, deadlineMilliseconds) {
  return pollFor('the reactor order on Lasna', deadlineMilliseconds, async () => {
    const head = Number.parseInt(await rpcCall(LASNA_URL, 'eth_blockNumber', []), 16);
    const logs = await rpcCall(LASNA_URL, 'eth_getLogs', [{ address: reactorAddress, fromBlock: `0x${(head - LASNA_LOOKBACK_BLOCKS).toString(16)}`, toBlock: 'latest', topics: [SELECTORS.runRequested] }]);
    for (const log of logs.reverse()) {
      const timestamp = await blockTimestamp(LASNA_URL, log.blockNumber);
      if (timestamp >= notBeforeTimestamp - 2) return { log, timestamp };
    }
    return null;
  });
}
