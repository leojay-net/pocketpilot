// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AbstractReactive} from "@reactive/src/base/AbstractReactive.sol";
import {ISystemContract} from "@reactive/src/interfaces/ISystemContract.sol";
import {IPilotVault} from "./IPilotVault.sol";
import {
    RECURRING_CALLBACK_GAS_LIMIT,
    SPLIT_CALLBACK_GAS_LIMIT,
    RECURRING_RETRY_INTERVAL_SECONDS,
    MAXIMUM_RULES_SCANNED_PER_TICK,
    MAXIMUM_RUNS_REQUESTED_PER_TICK,
    MAXIMUM_RULES_PER_WATCHED_ACCOUNT,
    ERC20_TRANSFER_TOPIC_ZERO,
    CRON_TOPIC_ZERO,
    CRON_SOURCE
} from "./PilotConstants.sol";

/// @notice Reactive contract that runs Pocketpilot rules without any server. It mirrors the rules created
/// on the vault, orders a payment when a timer rule falls due, and orders a split when a watched account
/// receives a supported token.
contract PilotReactor is AbstractReactive {
    struct TrackedRule {
        IPilotVault.RuleKind kind;
        address token;
        address watchedAccount;
        uint64 nextRunAt;
        uint64 endsAt;
        uint64 lastRequestedAt;
        bool known;
        bool closed;
    }

    error UnexpectedLog(uint256 chainId, address source, uint256 topicZero);
    error TooManyRulesForAccount(address watchedAccount);

    event RunRequested(uint256 indexed ruleId, IPilotVault.RuleKind kind);

    uint256 public immutable VAULT_CHAIN_ID;
    address public immutable VAULT;

    mapping(uint256 ruleId => TrackedRule tracked) public trackedRules;
    mapping(address watchedAccount => uint256[] ruleIds) private rulesByWatchedAccount;
    uint256[] private recurringRuleIds;
    uint256 private scanCursor;
    uint256 public activeRecurringRuleCount;
    bool public timerSubscribed;

    constructor(uint256 vaultChainId, address vaultAddress, address[] memory supportedTokens) payable {
        VAULT_CHAIN_ID = vaultChainId;
        VAULT = vaultAddress;

        _subscribe(VAULT, uint256(IPilotVault.RuleCreated.selector));
        _subscribe(VAULT, uint256(IPilotVault.RuleExecuted.selector));
        _subscribe(VAULT, uint256(IPilotVault.RuleClosed.selector));
        for (uint256 tokenIndex = 0; tokenIndex < supportedTokens.length; tokenIndex++) {
            _subscribe(supportedTokens[tokenIndex], ERC20_TRANSFER_TOPIC_ZERO);
        }
    }

    function react(LogRecord calldata log) external override onlySystem {
        if (log.contractAddress == CRON_SOURCE && log.topic0 == CRON_TOPIC_ZERO) {
            _requestDueRecurringRuns();
            return;
        }
        if (log.chainId != VAULT_CHAIN_ID) revert UnexpectedLog(log.chainId, log.contractAddress, log.topic0);

        if (log.contractAddress == VAULT) {
            _reactToVault(log);
        } else if (log.topic0 == ERC20_TRANSFER_TOPIC_ZERO) {
            _reactToTransfer(log);
        } else {
            revert UnexpectedLog(log.chainId, log.contractAddress, log.topic0);
        }
    }

    function coverDebt() external {
        _coverDebt();
    }

    function pendingRecurringCount() external view returns (uint256) {
        return recurringRuleIds.length;
    }

    function _reactToVault(LogRecord calldata log) private {
        if (log.topic0 == uint256(IPilotVault.RuleCreated.selector)) {
            _trackNewRule(log);
        } else if (log.topic0 == uint256(IPilotVault.RuleExecuted.selector)) {
            _recordExecution(log);
        } else if (log.topic0 == uint256(IPilotVault.RuleClosed.selector)) {
            _markClosed(log.topic1);
        } else {
            revert UnexpectedLog(log.chainId, log.contractAddress, log.topic0);
        }
    }

    function _trackNewRule(LogRecord calldata log) private {
        (
            uint8 kindValue,
            address token,
            ,
            address watchedAccount,
            ,
            ,
            ,
            ,
            uint64 firstRunAt,
            uint64 endsAt
        ) = abi.decode(log.data, (uint8, address, address, address, uint256, uint16, uint256, uint64, uint64, uint64));

        uint256 ruleId = log.topic1;
        IPilotVault.RuleKind kind = IPilotVault.RuleKind(kindValue);
        trackedRules[ruleId] = TrackedRule({
            kind: kind,
            token: token,
            watchedAccount: watchedAccount,
            nextRunAt: firstRunAt,
            endsAt: endsAt,
            lastRequestedAt: 0,
            known: true,
            closed: false
        });

        if (kind == IPilotVault.RuleKind.Recurring) {
            recurringRuleIds.push(ruleId);
            activeRecurringRuleCount++;
            _startTimer();
        } else {
            uint256[] storage watchedRules = rulesByWatchedAccount[watchedAccount];
            if (watchedRules.length >= MAXIMUM_RULES_PER_WATCHED_ACCOUNT) revert TooManyRulesForAccount(watchedAccount);
            watchedRules.push(ruleId);
        }
    }

    function _markClosed(uint256 ruleId) private {
        TrackedRule storage tracked = trackedRules[ruleId];
        if (!tracked.known || tracked.closed) return;
        tracked.closed = true;
        if (tracked.kind == IPilotVault.RuleKind.Recurring) {
            activeRecurringRuleCount--;
            if (activeRecurringRuleCount == 0) _stopTimer();
        }
    }

    /// @dev Every timer tick is billed to this contract, so the timer runs only while a timer rule exists.
    function _startTimer() private {
        if (timerSubscribed) return;
        timerSubscribed = true;
        SYSTEM.subscribe(block.chainid, CRON_SOURCE, CRON_TOPIC_ZERO, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    function _stopTimer() private {
        if (!timerSubscribed) return;
        timerSubscribed = false;
        SYSTEM.unsubscribe(block.chainid, CRON_SOURCE, CRON_TOPIC_ZERO, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    function _recordExecution(LogRecord calldata log) private {
        (,,,,, uint64 nextRunAt) = abi.decode(log.data, (address, uint256, uint256, uint32, bytes32, uint64));
        trackedRules[log.topic1].nextRunAt = nextRunAt;
    }

    function _reactToTransfer(LogRecord calldata log) private {
        address receiver = address(uint160(log.topic2));
        uint256[] storage watchedRules = rulesByWatchedAccount[receiver];
        uint256 incomingAmount = abi.decode(log.data, (uint256));

        for (uint256 ruleIndex = 0; ruleIndex < watchedRules.length; ruleIndex++) {
            uint256 ruleId = watchedRules[ruleIndex];
            TrackedRule storage tracked = trackedRules[ruleId];
            if (tracked.closed || tracked.token != log.contractAddress) continue;

            bytes memory payload = abi.encodeCall(
                IPilotVault.runSplit, (address(0), ruleId, incomingAmount, bytes32(log.txHash), log.logIndex)
            );
            _requestVaultCallback(payload, SPLIT_CALLBACK_GAS_LIMIT);
            emit RunRequested(ruleId, IPilotVault.RuleKind.Split);
        }
    }

    function _requestDueRecurringRuns() private {
        uint256 scanned;
        uint256 requested;
        uint256 length = recurringRuleIds.length;
        uint256 index = scanCursor;

        while (length > 0 && scanned < MAXIMUM_RULES_SCANNED_PER_TICK && requested < MAXIMUM_RUNS_REQUESTED_PER_TICK) {
            if (index >= length) index = 0;
            uint256 ruleId = recurringRuleIds[index];
            TrackedRule storage tracked = trackedRules[ruleId];
            scanned++;

            if (tracked.closed) {
                recurringRuleIds[index] = recurringRuleIds[length - 1];
                recurringRuleIds.pop();
                length--;
                continue;
            }

            if (_isRunDue(tracked)) {
                tracked.lastRequestedAt = uint64(block.timestamp);
                bytes memory payload = abi.encodeCall(IPilotVault.runRecurring, (address(0), ruleId));
                _requestVaultCallback(payload, RECURRING_CALLBACK_GAS_LIMIT);
                emit RunRequested(ruleId, IPilotVault.RuleKind.Recurring);
                requested++;
            }
            index++;
        }
        scanCursor = index;
    }

    function _isRunDue(TrackedRule storage tracked) private view returns (bool) {
        bool scheduleReached = block.timestamp >= tracked.nextRunAt || block.timestamp >= tracked.endsAt;
        if (!scheduleReached) return false;
        bool neverRequested = tracked.lastRequestedAt == 0;
        bool retryDue = block.timestamp >= tracked.lastRequestedAt + RECURRING_RETRY_INTERVAL_SECONDS;
        return neverRequested || retryDue;
    }

    function _subscribe(address source, uint256 topicZero) private {
        SYSTEM.subscribe(VAULT_CHAIN_ID, source, topicZero, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    function _requestVaultCallback(bytes memory payload, uint64 gasLimit) private {
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: VAULT_CHAIN_ID, recipient: VAULT, gasLimit: gasLimit, payload: payload
            })
        );
    }
}
