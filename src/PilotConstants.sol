// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

uint256 constant BASIS_POINTS_DENOMINATOR = 10_000;

uint64 constant MINIMUM_RECURRING_INTERVAL_SECONDS = 30;
uint64 constant MAXIMUM_RULE_DURATION_SECONDS = 730 days;
uint16 constant MAXIMUM_SPLIT_SHARE_BASIS_POINTS = 5_000;
uint256 constant MAXIMUM_RULES_PER_WATCHED_ACCOUNT = 8;

uint64 constant RECURRING_CALLBACK_GAS_LIMIT = 300_000;
uint64 constant SPLIT_CALLBACK_GAS_LIMIT = 300_000;

uint64 constant RECURRING_RETRY_INTERVAL_SECONDS = 60;
uint256 constant MAXIMUM_RULES_SCANNED_PER_TICK = 20;
uint256 constant MAXIMUM_RUNS_REQUESTED_PER_TICK = 5;

bytes32 constant SKIP_OWNER_PAUSED = "OWNER_PAUSED";
bytes32 constant SKIP_NOT_ACTIVE = "NOT_ACTIVE";
bytes32 constant SKIP_NOT_DUE = "NOT_DUE";
bytes32 constant SKIP_INSUFFICIENT_BALANCE = "INSUFFICIENT_BALANCE";
bytes32 constant SKIP_ALREADY_PROCESSED = "ALREADY_PROCESSED";
bytes32 constant SKIP_WRONG_KIND = "WRONG_KIND";
bytes32 constant SKIP_NOTHING_TO_SEND = "NOTHING_TO_SEND";

// Topic 0 of ERC-20 Transfer(address,address,uint256).
uint256 constant ERC20_TRANSFER_TOPIC_ZERO = 0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef;
// Topic 0 of the Cron10 event the Reactive system emits roughly every ten seconds.
uint256 constant CRON_TOPIC_ZERO = 0x04463f7c1651e6b9774d7f85c85bb94654e3c46ca79b0c16fb16d4183307b687;
// The source address Reactive documents for its Cron events.
address constant CRON_SOURCE = 0x0000000000000000000000000000000000fffFfF;
