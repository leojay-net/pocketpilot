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

## Verified incoming-payment loop (2026-12-03)

A split rule (20% of anything the deployer receives, sent to `0x000000000000000000000000000000000000bEEF`, cap 50 PDD)
was created, then 100 PDD was minted to the deployer. The reactor ordered the split with no further transaction.

| Step | Block | Transaction |
|---|---|---|
| RuleCreated (rule 2) | 66661347 or earlier | `0xc5603a59d56eba23ad71eb984c1464a5e8e9843ece7524ce7edf91efec2a7e40` |
| Incoming payment (mint of 100 PDD) | 66661361 (timestamp 1796254141) | `0x1bfbd0deb75be8302ca5eb7cd22ab317263d5dceb6b808e5ee2c3c3f79333ac5` |
| RuleExecuted, 20 PDD to the savings address | 66661367 (timestamp 1796254142) | `0x3a68a295c27d500934551360c980e6227c2c925e808ef15a50e64aabe0b074d9` |

Block timestamps differ by 1 second. The callback payload carries the incoming payment's transaction hash
as its trigger, which is what the app shows as the reason for the payment.

## Timer accuracy (measured from block timestamps)

Scheduled times came from the rule (first run plus a multiple of 120 s); executed times are the block timestamps of the
three `RuleExecuted` transactions above.

| Run | Scheduled (UTC, 2026-12-03) | Executed | Late by |
|---|---|---|---|
| 1 | 00:18:06 | 00:19:15 | 69 s |
| 2 | 00:20:06 | 00:21:04 | 58 s |
| 3 | 00:22:06 | 00:22:56 | 50 s |

Timer rules can therefore be late by up to about one timer period (roughly two minutes), because the Cron100 event
fires about every 100 blocks of the Reactive network. Incoming-payment rules do not wait for a timer and reacted in 1 second.
