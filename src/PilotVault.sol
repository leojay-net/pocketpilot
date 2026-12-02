// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {AbstractCallback} from "@reactive/src/base/AbstractCallback.sol";
import {IPayable} from "@reactive/src/interfaces/IPayable.sol";
import {IPilotVault} from "./IPilotVault.sol";
import {
    BASIS_POINTS_DENOMINATOR,
    MINIMUM_RECURRING_INTERVAL_SECONDS,
    MAXIMUM_RULE_DURATION_SECONDS,
    MAXIMUM_SPLIT_SHARE_BASIS_POINTS,
    SKIP_OWNER_PAUSED,
    SKIP_NOT_ACTIVE,
    SKIP_NOT_DUE,
    SKIP_INSUFFICIENT_BALANCE,
    SKIP_ALREADY_PROCESSED,
    SKIP_WRONG_KIND,
    SKIP_NOTHING_TO_SEND
} from "./PilotConstants.sol";

/// @notice Holds an owner's deposited tokens and runs the owner's rules. Rules can only move money when
/// the Reactive callback proxy delivers an order from the paired reactor, and every rule is bounded by a
/// fixed per-run amount or share, a total cap and an end date. The owner can pause everything or
/// withdraw at any time.
contract PilotVault is IPilotVault, AbstractCallback {
    using SafeERC20 for IERC20;

    error InvalidRule(string reason);
    error UnsupportedToken(address token);
    error NotRuleOwner(uint256 ruleId, address caller);
    error RuleNotActive(uint256 ruleId);
    error InsufficientDeposit(address token, uint256 requested, uint256 available);
    error ZeroAmount();

    uint256 public ruleCount;
    mapping(uint256 ruleId => Rule rule) private rules;
    mapping(address owner => mapping(address token => uint256 amount)) public deposits;
    mapping(address owner => bool paused) public paused;
    mapping(address token => bool supported) public supportedTokens;
    mapping(bytes32 processedKey => bool processed) private processedTriggers;

    constructor(IPayable callbackProxy, address reactorAddress, address[] memory tokens)
        payable
        AbstractCallback(callbackProxy, reactorAddress)
    {
        for (uint256 tokenIndex = 0; tokenIndex < tokens.length; tokenIndex++) {
            supportedTokens[tokens[tokenIndex]] = true;
        }
    }

    function deposit(address token, uint256 amount) external {
        if (!supportedTokens[token]) revert UnsupportedToken(token);
        if (amount == 0) revert ZeroAmount();
        deposits[msg.sender][token] += amount;
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        emit Deposited(msg.sender, token, amount);
    }

    function withdraw(address token, uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        uint256 available = deposits[msg.sender][token];
        if (amount > available) revert InsufficientDeposit(token, amount, available);
        deposits[msg.sender][token] = available - amount;
        IERC20(token).safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, token, amount);
    }

    function setPaused(bool shouldPause) external {
        paused[msg.sender] = shouldPause;
        emit PauseChanged(msg.sender, shouldPause);
    }

    function createRule(RuleTerms calldata terms) external returns (uint256 ruleId) {
        _validateTerms(terms);

        ruleId = ++ruleCount;
        Rule storage rule = rules[ruleId];
        rule.owner = msg.sender;
        rule.kind = terms.kind;
        rule.status = RuleStatus.Active;
        rule.token = terms.token;
        rule.recipient = terms.recipient;
        rule.watchedAccount = terms.watchedAccount;
        rule.amountPerRun = terms.amountPerRun;
        rule.shareBasisPoints = terms.shareBasisPoints;
        rule.totalCap = terms.totalCap;
        rule.intervalSeconds = terms.intervalSeconds;
        rule.nextRunAt = terms.firstRunAt;
        rule.endsAt = terms.endsAt;

        emit RuleCreated(
            ruleId,
            msg.sender,
            terms.kind,
            terms.token,
            terms.recipient,
            terms.watchedAccount,
            terms.amountPerRun,
            terms.shareBasisPoints,
            terms.totalCap,
            terms.intervalSeconds,
            terms.firstRunAt,
            terms.endsAt
        );
    }

    function cancelRule(uint256 ruleId) external {
        Rule storage rule = rules[ruleId];
        if (rule.owner != msg.sender) revert NotRuleOwner(ruleId, msg.sender);
        if (rule.status != RuleStatus.Active) revert RuleNotActive(ruleId);
        _close(ruleId, rule, CloseReason.Cancelled);
    }

    /// @notice Reactive callback for a timer rule. Anything that prevents a payment is recorded as a
    /// skip instead of a revert, so a late or repeated order never fails the callback.
    function runRecurring(address reactor, uint256 ruleId)
        external
        override
        onlyServiceProvider
        onlyCallbackSender(reactor)
    {
        Rule storage rule = rules[ruleId];
        if (rule.status != RuleStatus.Active) return _skip(ruleId, SKIP_NOT_ACTIVE);
        if (rule.kind != RuleKind.Recurring) return _skip(ruleId, SKIP_WRONG_KIND);
        if (block.timestamp >= rule.endsAt) return _close(ruleId, rule, CloseReason.Expired);
        if (block.timestamp < rule.nextRunAt) return _skip(ruleId, SKIP_NOT_DUE);
        if (paused[rule.owner]) return _skip(ruleId, SKIP_OWNER_PAUSED);

        uint64 scheduledFor = rule.nextRunAt;
        uint64 missedPeriods = uint64((block.timestamp - scheduledFor) / rule.intervalSeconds);
        rule.nextRunAt = scheduledFor + (missedPeriods + 1) * rule.intervalSeconds;

        _pay(ruleId, rule, rule.amountPerRun, bytes32(uint256(scheduledFor)));
    }

    /// @notice Reactive callback for an incoming-transfer rule. The same source log is paid at most once.
    function runSplit(address reactor, uint256 ruleId, uint256 incomingAmount, bytes32 sourceTxHash, uint256 sourceLogIndex)
        external
        override
        onlyServiceProvider
        onlyCallbackSender(reactor)
    {
        Rule storage rule = rules[ruleId];
        if (rule.status != RuleStatus.Active) return _skip(ruleId, SKIP_NOT_ACTIVE);
        if (rule.kind != RuleKind.Split) return _skip(ruleId, SKIP_WRONG_KIND);
        if (block.timestamp >= rule.endsAt) return _close(ruleId, rule, CloseReason.Expired);
        if (paused[rule.owner]) return _skip(ruleId, SKIP_OWNER_PAUSED);

        bytes32 processedKey = keccak256(abi.encode(ruleId, sourceTxHash, sourceLogIndex));
        if (processedTriggers[processedKey]) return _skip(ruleId, SKIP_ALREADY_PROCESSED);
        processedTriggers[processedKey] = true;

        uint256 share = (incomingAmount * rule.shareBasisPoints) / BASIS_POINTS_DENOMINATOR;
        _pay(ruleId, rule, share, sourceTxHash);
    }

    function coverCallbackDebt() external {
        _coverDebt();
    }

    function getRule(uint256 ruleId) external view returns (Rule memory) {
        return rules[ruleId];
    }

    function _pay(uint256 ruleId, Rule storage rule, uint256 requestedAmount, bytes32 trigger) private {
        uint256 remainingCap = rule.totalCap - rule.spent;
        uint256 amount = requestedAmount < remainingCap ? requestedAmount : remainingCap;
        if (amount == 0) return _skip(ruleId, SKIP_NOTHING_TO_SEND);

        uint256 available = deposits[rule.owner][rule.token];
        if (amount > available) return _skip(ruleId, SKIP_INSUFFICIENT_BALANCE);

        deposits[rule.owner][rule.token] = available - amount;
        rule.spent += amount;
        rule.runs += 1;
        IERC20(rule.token).safeTransfer(rule.recipient, amount);

        emit RuleExecuted(ruleId, rule.owner, rule.recipient, amount, rule.spent, rule.runs, trigger, rule.nextRunAt);

        if (rule.spent == rule.totalCap) _close(ruleId, rule, CloseReason.Exhausted);
    }

    function _skip(uint256 ruleId, bytes32 reason) private {
        emit RuleSkipped(ruleId, reason);
    }

    function _close(uint256 ruleId, Rule storage rule, CloseReason reason) private {
        rule.status = RuleStatus.Closed;
        emit RuleClosed(ruleId, reason);
    }

    function _validateTerms(RuleTerms calldata terms) private view {
        if (!supportedTokens[terms.token]) revert UnsupportedToken(terms.token);
        if (terms.recipient == address(0)) revert InvalidRule("recipient is the zero address");
        if (terms.recipient == address(this)) revert InvalidRule("recipient is the vault");
        if (terms.totalCap == 0) revert InvalidRule("total cap is zero");
        if (terms.endsAt <= block.timestamp) revert InvalidRule("end date is in the past");
        if (terms.endsAt > block.timestamp + MAXIMUM_RULE_DURATION_SECONDS) revert InvalidRule("end date is too far away");

        if (terms.kind == RuleKind.Recurring) {
            if (terms.amountPerRun == 0) revert InvalidRule("amount per run is zero");
            if (terms.amountPerRun > terms.totalCap) revert InvalidRule("amount per run exceeds the total cap");
            if (terms.intervalSeconds < MINIMUM_RECURRING_INTERVAL_SECONDS) revert InvalidRule("interval is too short");
            if (terms.firstRunAt < block.timestamp) revert InvalidRule("first run is in the past");
            if (terms.firstRunAt >= terms.endsAt) revert InvalidRule("first run is after the end date");
            if (terms.watchedAccount != address(0)) revert InvalidRule("recurring rules watch no account");
            if (terms.shareBasisPoints != 0) revert InvalidRule("recurring rules have no share");
        } else {
            if (terms.watchedAccount == address(0)) revert InvalidRule("watched account is the zero address");
            if (terms.watchedAccount == terms.recipient) revert InvalidRule("watched account is the recipient");
            if (terms.watchedAccount == address(this)) revert InvalidRule("watched account is the vault");
            if (terms.shareBasisPoints == 0 || terms.shareBasisPoints > MAXIMUM_SPLIT_SHARE_BASIS_POINTS) {
                revert InvalidRule("share must be 1 to 5000 basis points");
            }
            if (terms.amountPerRun != 0) revert InvalidRule("split rules have no fixed amount");
            if (terms.intervalSeconds != 0 || terms.firstRunAt != 0) revert InvalidRule("split rules have no schedule");
        }
    }
}
