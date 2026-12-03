# Deployments

Current deployment (2026-12-03). Every hash below was read back from the chain.

Base Sepolia (84532):

| Contract | Address |
|---|---|
| PilotVault | `0x2D5AF8979ed78989f73b0cB1461C173683d3272A` |
| PilotDemoToken (PDD) | `0xF15c8e90AD157f0a74A184fa9eF4619339DA6024` |
| Callback proxy (Reactive) | `0x476F44b11F5C942c58f4c8E3d0300E5710743585` |

Reactive Lasna (5318007):

| Contract | Address |
|---|---|
| PilotReactor | `0x30e42C34a2A2b9800AC4A1813CF65EDC8aA2c65d` |

Deployment transactions: token `0x26843b4eaf82c4a6fba83b7d6e889c669a4c33f7a6a0e71f02987999266e3b4c`,
vault `0xa1d225c76706eb6937684e3d847213be87b1310aea5e71cc01ab52304ecaf400` (block 66666603),
reactor `0xd06ca836e0b3048a3c32e71bdd16dabd2893972f213490e557158dc62ea8f680`.

## Timer rule: origin event, reaction, callback

Rule 1 pays 5 PDD every 120 seconds, capped at 10 PDD. No transaction from the owner was sent after creating it.

| Step | Network | Block | Timestamp | Transaction |
|---|---|---|---|---|
| Rule created (origin event) | Base Sepolia | 66666723 | 1796255213 | `0x8c9c35263e1e0cfd0ef39759e42a8bea2c88a9cf88416ed28a25f470b483a4eb` |
| Reactor orders payment 1 | Lasna | 9812101 | 1796255399 | `0x70ee924d92744aef8bfed86bb446b5a96f4bf62ce009411b4a82c4d9e71e8031` |
| Payment 1 executed (callback) | Base Sepolia | 66667665 | 1796255401 | `0x31629f0ed0babe6e2e3587420fe2900958207bb79d0380c0414900e1a2791158` |
| Reactor orders payment 2 | Lasna | 9812201 | 1796255507 | `0x891acc418d7397765aaae367e7af691a4870dd5d02acfef29caf2568ae521f45` |
| Payment 2 executed, rule closed at its cap | Base Sepolia | 66668204 | 1796255509 | `0x4d76853a9cc88c286a96224218fb2b3010b04b3d82125d6785d2b723182aa1b1` |

The reactor ordered each payment 2 seconds before it executed. The schedule was set when the rule was created, so
the gap between payments (108 seconds) reflects the timer tick, not the reaction.

## Incoming-payment rule: origin event, reaction, callback

Rule 2 sends 20% of anything its owner receives to a savings address. The test script created the rule from a
plain-English sentence in the app, then minted 100 PDD to the owner.

| Step | Network | Block | Timestamp | Transaction |
|---|---|---|---|---|
| Rule created (origin event) | Base Sepolia | 66669954 | 1796255859 | `0x6ab3e420b66b4409ab76b2d0d406696d89eb95deb5e52ca1eeaa830f1da7b8ff` |
| Incoming payment (origin event) | Base Sepolia | 66669965 | 1796255861 | `0x27bb6c0d1b77ae6064f302dce68ce1d34bce7f7b2e9cbf2332abdeb5be874f75` |
| Reactor orders the split | Lasna | 9812526 | 1796255861 | `0x9c88070904dce1002ae932ad23e14f40f2c18363752b6608d41d44ffffce1484` |
| 20 PDD sent to savings (callback) | Base Sepolia | 66669970 | 1796255862 | `0x49e8fdb156edf8acea864ee63a1af20b2ea13f6e4137afa21b2d6497838b78a0` |

From the incoming payment to the savings transfer: 1 second by block timestamps. The callback payload carries the
incoming payment's transaction hash, which is the reason the app shows in the Activity feed.

## Timer cost and why the timer is on demand

- Reactive timer events work on Lasna under Omni. Each tick is billed to the subscribing contract whether or not it
  acts.
- Always-on timer measurements: the 10-block timer drained about 0.17 lREACT in the first minutes of an idle reactor,
  and the 100-block timer cost about 0.0165 lREACT per tick (an idle reactor fell from 0.15 to 0.003 lREACT in about
  25 minutes with no rules due).
- The reactor therefore subscribes to the 100-block timer only while a timer rule exists and unsubscribes when the last
  one closes. After the timer rule above closed, `timerSubscribed()` read `false` and the reactor balance stayed at
  0.541189500000000000 lREACT across four reads over about two minutes.
- Cost of the timer rule above: the reactor balance went from 0.688704200000000000 to 0.541189500000000000 lREACT,
  about 0.074 lREACT per payment, including the timer ticks.

## Superseded deployments

Two earlier deployments were replaced and are not referenced by the app: the first used the 10-block timer, the second
an always-on 100-block timer. Both ran out of lREACT as described above.

## RPC notes

`https://sepolia.base.org` limits `eth_getLogs` to 200 blocks. The app reads through
`https://base-sepolia.gateway.tenderly.co` first and `https://base-sepolia-rpc.publicnode.com` second.
