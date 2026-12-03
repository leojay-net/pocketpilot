<p align="center">
  <img src="assets/banner.png" alt="Pocketpilot" width="100%" />
</p>

# Pocketpilot

Say what your money should do, in a sentence. Pocketpilot turns it into a rule, shows you exactly what that rule can do, and Reactive Network keeps it running with no server and no bot. The money sits in a vault you control, every rule has a hard cap and an end date, and one button pauses everything.

Live app: https://pocketpilot-kappa.vercel.app (open it on a phone, then use the demo wallet or an injected wallet on Base Sepolia).

Built for the Reactive Omni buildathon, track "Set It and Forget It".

## What it does

You pick one of two kinds of rule, by typing or speaking a sentence:

- **Timer rule.** "Pay Ada 5 every 2 minutes, never more than 50 in total."
- **Incoming-payment rule.** "Send 20% of whatever I receive to my savings, up to 500."

Then:

1. An AI model (Vultr Serverless Inference) turns the sentence into a structured rule. Its output is validated against a strict schema before anything else happens.
2. The app builds a plain-English rule card from the contract terms that will be signed, not from the model's wording, so a wrong or manipulated model reply cannot show you one thing and sign another.
3. A dry run shows what the rule would have done. Timer rules are played forward to their cap. Incoming-payment rules are replayed against your real recent incoming transfers.
4. You sign. The vault enforces a fixed amount or share per run, a total cap and an end date. The owner can pause every rule at once, cancel any rule, and withdraw at any time.
5. From then on the reactor on Reactive Network watches the chain and orders each payment. Every payment, skip and close appears in the Activity screen with its reason and links to the transactions.

## Architecture

```
Base Sepolia                         Reactive Lasna                      Base Sepolia
PilotVault  --RuleCreated----------> PilotReactor                        PilotVault
PilotVault  --RuleExecuted/Closed--> (mirrors rules, ticks the timer  -> runRecurring / runSplit
Token       --Transfer-------------> only while a timer rule exists)      (via the Reactive callback proxy)
```

- `src/PilotVault.sol` holds deposits and runs rules. Payments only happen inside `runRecurring` and `runSplit`, which only the Reactive callback proxy can call on behalf of the paired reactor. A rule that cannot pay (paused, short of funds, not yet due) is recorded as a skip instead of reverting. The same incoming payment is paid at most once.
- `src/PilotReactor.sol` is the reactive contract. It subscribes to the vault's rule events and the token's transfers, orders incoming-payment splits as the transfers arrive, and orders timer payments when a rule falls due. It subscribes to the Reactive timer only while a timer rule exists, because every timer tick is billed to the reactor (see `docs/DEPLOYMENTS.md`).
- `web/` is a mobile-first web app (installable as a PWA) in Next.js. Wallet options are an injected wallet or a testnet-only demo wallet kept in the browser.

## Live deployment and evidence

Contracts, and the transaction hashes for the full loop (origin event on Base Sepolia, reaction on Lasna, callback on Base Sepolia), are in [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md). Measured results:

- Incoming-payment rule: 1 second from the incoming payment to the savings transfer, by block timestamps.
- Timer rule: the reactor ordered each payment 2 seconds before it executed. Timer rules can be late by up to about one timer period (roughly two minutes), because the Reactive timer fires about every 100 blocks.
- Reactor cost: an idle reactor with no timer rule spends nothing. A timer rule cost about 0.074 lREACT per payment, including timer ticks.

## Run it

Requirements: Foundry, Node 24, pnpm.

```sh
sh tools/install-libs.sh      # pinned Solidity dependencies
forge test                    # 41 contract tests

cd web
pnpm install
pnpm test                     # 20 tests on the rule logic
pnpm build
```

The app needs `VULTR_INFERENCE_API_KEY` in the server environment for the rule writer (see `web/.env.example`). Run it with `pnpm start`.

The browser test exercises the live deployment: it creates a demo wallet, funds it, writes a rule from a sentence through the model, signs it, receives a payment and checks the receipt. It needs `EVM_DEPLOYER_PRIVATE_KEY` (see `.env.example`) to fund the demo wallet:

```sh
cd web && pnpm e2e
```

To run the same test against the deployed app, set `E2E_BASE_URL=https://pocketpilot-kappa.vercel.app`; this passed in 26 seconds on 2026-12-03.

To deploy your own copy: fund the deployer with Base Sepolia ETH and Lasna lREACT, then run `tools/deploy.sh`. It precomputes the vault and reactor addresses so each contract trusts the other, and checks every deployment against its prediction.

## Demo video

The narrated demo (2 minutes 21 seconds) was recorded against the live app with the scripts in `demo/`: the voice-over comes from `demo/pitch.txt`, and `demo/record.mjs` drives the real app with a funded demo wallet and reads each transaction in the side panel back from the chain.

## Honest limits

- Testnet only, unaudited. The demo token is open to mint and has no value.
- The reactor, the callback proxy and the Reactive timer are third-party infrastructure. A timer rule is only as punctual as the timer tick.
- The reactor must hold lREACT to pay for its reactions. If it runs dry, rules stop until it is topped up (`coverDebt` and a plain transfer to the reactor).
- The demo wallet stores a testnet private key in the browser's local storage. It is for trying the app, not for real funds.
- Only the vault's token list set at deploy time is supported (one demo token here).
- The rule writer is a language model. That is why the app never trusts its wording and shows a card built from the signed terms.

## Prior work and disclosure

Everything in this repository was written during the buildathon. The idea of an on-chain mandate that bounds what an agent may spend comes from an earlier project by the same author (Selvedge, on Solana); no code is shared. Pocketpilot is intended to become an agent pack inside Pocket Node, the author's phone agent platform; that platform is closed source and nothing from it is included here.

Dependencies are pinned: `reactive-lib-omni` at commit `3ade0dcf1d27e67e5783ef807e73a1b9e0c0cce8`, OpenZeppelin Contracts v5.7.0, forge-std v1.17.0; the web app's packages are pinned to exact versions in `web/package.json` with `web/pnpm-lock.yaml`.

## Licence

MIT
