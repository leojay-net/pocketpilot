# Deployments

Base Sepolia (84532):

| Contract | Address |
|---|---|
| PilotVault | `0x03EfD29b5f348dd71130acA38DAffB9AA935fEc5` |
| PilotDemoToken (PDD) | `0x85e82b2bCBA70E3ff6333197F19451201C4f74DA` |

Reactive Lasna (5318007):

| Contract | Address |
|---|---|
| PilotReactor | `0xD9c0990Ed26B146eDd7C47E7f64eE1d6C62e188d` |

## Verified timer loop (2026-12-03)

A recurring rule (5 PDD every 120 s, cap 15 PDD) was created on the vault. Without any further transaction from the
owner, the reactor ordered three payments, each executed on Base Sepolia by the callback proxy:

| Event | Block | Transaction |
|---|---|---|
| RuleCreated | 66657501 | `0x08d924434a56bd3643bd05e2e8b17bbb883b7577e9195386a75032d180a2a67f` |
| RuleExecuted 1 | 66658433 | `0xbeb5d7b8eb221cd606a61f5922c17cc5b56492a9c8b05eed09789e2a9df7e0fa` |
| RuleExecuted 2 | 66658979 | `0xae5212a7d5dc0c63c5b1e5847ecf474100bcebb2b235f06c5503c774aa83ae03` |
| RuleExecuted 3 and RuleClosed (cap reached) | 66659537 | `0xd7f10e8da9251a5e3abd597c1754fe9dd4ead90cfcfca120519c662fd38c381e` |

The burn address received exactly 15 PDD.

## Findings that shaped the design

- Reactive timer events work on Lasna under Omni. The Cron10 timer billed the reactor about 0.003 lREACT per tick
  and drained an idle reactor in minutes, so the reactor uses Cron100 (about two minutes per tick).
- `https://sepolia.base.org` limits `eth_getLogs` to 200 blocks. The app reads through endpoints that allow wide
  ranges.
