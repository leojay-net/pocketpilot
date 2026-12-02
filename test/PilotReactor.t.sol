// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test, Vm} from "forge-std/Test.sol";
import {IPayable} from "@reactive/src/interfaces/IPayable.sol";
import {IReactive} from "@reactive/src/interfaces/IReactive.sol";
import {AbstractPayer} from "@reactive/src/base/AbstractPayer.sol";
import {IPilotVault} from "../src/IPilotVault.sol";
import {PilotVault} from "../src/PilotVault.sol";
import {PilotReactor} from "../src/PilotReactor.sol";
import {PilotDemoToken} from "../src/PilotDemoToken.sol";
import {MockSystemContract} from "./mocks/MockSystemContract.sol";
import {
    CRON_SOURCE,
    CRON_TOPIC_ZERO,
    ERC20_TRANSFER_TOPIC_ZERO,
    RECURRING_CALLBACK_GAS_LIMIT,
    SPLIT_CALLBACK_GAS_LIMIT,
    RECURRING_RETRY_INTERVAL_SECONDS,
    MAXIMUM_RUNS_REQUESTED_PER_TICK,
    MAXIMUM_RULES_PER_WATCHED_ACCOUNT
} from "../src/PilotConstants.sol";

contract PilotReactorTest is Test {
    address internal constant SYSTEM = 0x8888888888888888888888888888888888888888;
    uint256 internal constant VAULT_CHAIN_ID = 84532;
    uint256 internal constant DEPOSIT_AMOUNT = 5_000e18;
    uint64 internal constant INTERVAL = 1 days;

    MockSystemContract internal system;
    PilotReactor internal reactor;
    PilotVault internal vault;
    PilotDemoToken internal token;

    address internal callbackProxy = makeAddr("callbackProxy");
    address internal owner = makeAddr("owner");
    address internal employer = makeAddr("employer");
    address internal landlord = makeAddr("landlord");
    address internal savings = makeAddr("savings");

    function setUp() public {
        vm.etch(SYSTEM, address(new MockSystemContract()).code);
        system = MockSystemContract(payable(SYSTEM));

        token = new PilotDemoToken();
        address[] memory supportedTokens = new address[](1);
        supportedTokens[0] = address(token);

        address expectedReactorAddress = vm.computeCreateAddress(address(this), vm.getNonce(address(this)) + 1);
        vault = new PilotVault(IPayable(payable(callbackProxy)), expectedReactorAddress, supportedTokens);
        reactor = new PilotReactor(VAULT_CHAIN_ID, address(vault), supportedTokens);
        assertEq(address(reactor), expectedReactorAddress);

        token.mint(owner, DEPOSIT_AMOUNT);
        token.mint(employer, DEPOSIT_AMOUNT);
        vm.startPrank(owner);
        token.approve(address(vault), type(uint256).max);
        vault.deposit(address(token), DEPOSIT_AMOUNT);
        vm.stopPrank();
        vm.recordLogs();
        _deliverLogs();
    }

    function _rentRule(uint256 totalCap, uint256 amountPerRun) internal view returns (IPilotVault.RuleTerms memory) {
        return IPilotVault.RuleTerms({
            kind: IPilotVault.RuleKind.Recurring,
            token: address(token),
            recipient: landlord,
            watchedAccount: address(0),
            amountPerRun: amountPerRun,
            shareBasisPoints: 0,
            totalCap: totalCap,
            intervalSeconds: INTERVAL,
            firstRunAt: uint64(block.timestamp + 1 hours),
            endsAt: uint64(block.timestamp + 90 days)
        });
    }

    function _savingsRule(uint16 shareBasisPoints, uint256 totalCap) internal view returns (IPilotVault.RuleTerms memory) {
        return IPilotVault.RuleTerms({
            kind: IPilotVault.RuleKind.Split,
            token: address(token),
            recipient: savings,
            watchedAccount: owner,
            amountPerRun: 0,
            shareBasisPoints: shareBasisPoints,
            totalCap: totalCap,
            intervalSeconds: 0,
            firstRunAt: 0,
            endsAt: uint64(block.timestamp + 90 days)
        });
    }

    function _createRule(IPilotVault.RuleTerms memory terms) internal returns (uint256 ruleId) {
        vm.prank(owner);
        ruleId = vault.createRule(terms);
        _deliverLogs();
    }

    function _isSubscribed(address source, uint256 topicZero) internal view returns (bool) {
        for (uint256 index = 0; index < system.subscriptionCount(); index++) {
            (uint256 chainId, address subscribedSource, uint256 subscribedTopic) = system.subscriptions(index);
            if (chainId == VAULT_CHAIN_ID && subscribedSource == source && subscribedTopic == topicZero) return true;
        }
        return false;
    }

    /// @dev Feeds the reactor every subscribed log emitted since the last call, the way the Reactive
    /// network does after the origin chain confirms them.
    function _deliverLogs() internal {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 index = 0; index < logs.length; index++) {
            if (!_isSubscribed(logs[index].emitter, uint256(logs[index].topics[0]))) continue;
            _react(_toLogRecord(logs[index], index));
        }
    }

    function _toLogRecord(Vm.Log memory log, uint256 logIndex) internal view returns (IReactive.LogRecord memory) {
        return IReactive.LogRecord({
            chainId: VAULT_CHAIN_ID,
            contractAddress: log.emitter,
            topic0: uint256(log.topics[0]),
            topic1: log.topics.length > 1 ? uint256(log.topics[1]) : 0,
            topic2: log.topics.length > 2 ? uint256(log.topics[2]) : 0,
            topic3: log.topics.length > 3 ? uint256(log.topics[3]) : 0,
            data: log.data,
            blockNumber: block.number,
            opCode: 0,
            blockHash: 0,
            txHash: uint256(keccak256(abi.encode("tx", block.timestamp, logIndex))),
            logIndex: logIndex
        });
    }

    function _react(IReactive.LogRecord memory record) internal {
        vm.prank(SYSTEM);
        reactor.react(record);
    }

    function _cronTick() internal {
        IReactive.LogRecord memory record;
        record.chainId = block.chainid;
        record.contractAddress = CRON_SOURCE;
        record.topic0 = CRON_TOPIC_ZERO;
        _react(record);
    }

    /// @dev Runs a requested callback as the callback proxy would; the network swaps the placeholder
    /// first argument for the reactor's address.
    function _executeCallback(uint256 callbackIndex) internal {
        MockSystemContract.RecordedCallback memory callback = system.callbackAt(callbackIndex);
        assertEq(callback.chainId, VAULT_CHAIN_ID);
        assertEq(callback.recipient, address(vault));

        bytes4 selector = bytes4(callback.payload);
        bytes memory arguments = new bytes(callback.payload.length - 4);
        for (uint256 byteIndex = 0; byteIndex < arguments.length; byteIndex++) {
            arguments[byteIndex] = callback.payload[byteIndex + 4];
        }

        vm.prank(callbackProxy);
        if (selector == IPilotVault.runRecurring.selector) {
            (, uint256 ruleId) = abi.decode(arguments, (address, uint256));
            vault.runRecurring(address(reactor), ruleId);
        } else {
            (, uint256 ruleId, uint256 incomingAmount, bytes32 sourceTxHash, uint256 sourceLogIndex) =
                abi.decode(arguments, (address, uint256, uint256, bytes32, uint256));
            vault.runSplit(address(reactor), ruleId, incomingAmount, sourceTxHash, sourceLogIndex);
        }
        _deliverLogs();
    }

    function _pay(address from, address to, uint256 amount) internal {
        vm.prank(from);
        token.transfer(to, amount);
        _deliverLogs();
    }

    function test_constructor_subscribesToVaultEventsAndTokenTransfersButNotToTheTimer() public view {
        assertTrue(_isSubscribed(address(vault), uint256(IPilotVault.RuleCreated.selector)));
        assertTrue(_isSubscribed(address(vault), uint256(IPilotVault.RuleExecuted.selector)));
        assertTrue(_isSubscribed(address(vault), uint256(IPilotVault.RuleClosed.selector)));
        assertTrue(_isSubscribed(address(token), ERC20_TRANSFER_TOPIC_ZERO));
        assertFalse(reactor.timerSubscribed());
        assertEq(system.subscriptionCount(), 4);
    }

    function test_timer_startsWithTheFirstTimerRuleAndStaysSubscribedOnlyOnce() public {
        _createRule(_rentRule(900e18, 300e18));
        assertTrue(reactor.timerSubscribed());
        assertEq(system.subscriptionCount(), 5);
        (uint256 cronChainId, address cronSource, uint256 cronTopic) = system.subscriptions(4);
        assertEq(cronChainId, block.chainid);
        assertEq(cronSource, CRON_SOURCE);
        assertEq(cronTopic, CRON_TOPIC_ZERO);

        _createRule(_rentRule(900e18, 300e18));
        assertEq(system.subscriptionCount(), 5);
        assertEq(reactor.activeRecurringRuleCount(), 2);
    }

    function test_timer_stopsWhenTheLastTimerRuleCloses() public {
        uint256 firstRuleId = _createRule(_rentRule(900e18, 300e18));
        uint256 secondRuleId = _createRule(_rentRule(900e18, 300e18));

        vm.prank(owner);
        vault.cancelRule(firstRuleId);
        _deliverLogs();
        assertTrue(reactor.timerSubscribed());
        assertEq(system.unsubscriptionCount(), 0);

        vm.prank(owner);
        vault.cancelRule(secondRuleId);
        _deliverLogs();
        assertFalse(reactor.timerSubscribed());
        assertEq(system.unsubscriptionCount(), 1);
    }

    function test_timer_neverStartsForIncomingPaymentRules() public {
        _createRule(_savingsRule(2_000, 1_000e18));
        assertFalse(reactor.timerSubscribed());
        assertEq(system.subscriptionCount(), 4);
    }

    function test_timer_aClosedRuleReportedTwiceDoesNotUnderflowTheCount() public {
        uint256 ruleId = _createRule(_rentRule(900e18, 300e18));
        vm.prank(owner);
        vault.cancelRule(ruleId);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        IReactive.LogRecord memory closedRecord = _toLogRecord(logs[logs.length - 1], 0);
        _react(closedRecord);
        _react(closedRecord);
        assertEq(reactor.activeRecurringRuleCount(), 0);
        assertEq(system.unsubscriptionCount(), 1);
    }

    function test_react_rejectsCallersOtherThanTheSystemContract() public {
        IReactive.LogRecord memory record;
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), SYSTEM));
        reactor.react(record);
    }

    function test_react_rejectsLogsFromTheWrongChainOrContract() public {
        IReactive.LogRecord memory record;
        record.chainId = 1;
        record.contractAddress = address(vault);
        record.topic0 = uint256(IPilotVault.RuleCreated.selector);
        vm.expectRevert(abi.encodeWithSelector(PilotReactor.UnexpectedLog.selector, 1, address(vault), record.topic0));
        _react(record);

        record.chainId = VAULT_CHAIN_ID;
        record.contractAddress = makeAddr("impostor");
        vm.expectRevert(
            abi.encodeWithSelector(PilotReactor.UnexpectedLog.selector, VAULT_CHAIN_ID, record.contractAddress, record.topic0)
        );
        _react(record);
    }

    function test_cron_ordersARecurringRunOnlyOnceTheRuleIsDue() public {
        uint256 ruleId = _createRule(_rentRule(900e18, 300e18));
        _cronTick();
        assertEq(system.callbackCount(), 0);

        vm.warp(block.timestamp + 1 hours);
        vm.expectEmit(true, false, false, true, address(reactor));
        emit PilotReactor.RunRequested(ruleId, IPilotVault.RuleKind.Recurring);
        _cronTick();

        assertEq(system.callbackCount(), 1);
        MockSystemContract.RecordedCallback memory callback = system.callbackAt(0);
        assertEq(callback.gasLimit, RECURRING_CALLBACK_GAS_LIMIT);
        assertEq(callback.payload, abi.encodeCall(IPilotVault.runRecurring, (address(0), ruleId)));
    }

    function test_loop_recurringRuleRunsEveryPeriodUntilItsCapAndThenStops() public {
        uint256 ruleId = _createRule(_rentRule(900e18, 300e18));
        uint256 expectedCallbacks;

        for (uint256 runIndex = 0; runIndex < 3; runIndex++) {
            vm.warp(block.timestamp + (runIndex == 0 ? 1 hours : INTERVAL));
            _cronTick();
            expectedCallbacks++;
            assertEq(system.callbackCount(), expectedCallbacks);
            _executeCallback(expectedCallbacks - 1);
            assertEq(token.balanceOf(landlord), 300e18 * (runIndex + 1));
        }

        assertEq(uint8(vault.getRule(ruleId).status), uint8(IPilotVault.RuleStatus.Closed));
        vm.warp(block.timestamp + INTERVAL);
        _cronTick();
        assertEq(system.callbackCount(), expectedCallbacks);
        assertEq(reactor.pendingRecurringCount(), 0);
    }

    function test_cron_doesNotRepeatARequestBeforeTheRetryInterval() public {
        _createRule(_rentRule(900e18, 300e18));
        vm.warp(block.timestamp + 1 hours);
        _cronTick();
        _cronTick();
        assertEq(system.callbackCount(), 1);

        vm.warp(block.timestamp + RECURRING_RETRY_INTERVAL_SECONDS);
        _cronTick();
        assertEq(system.callbackCount(), 2);
    }

    function test_cron_limitsTheRunsOrderedPerTickAndCatchesUpOnTheNext() public {
        uint256 ruleCount = MAXIMUM_RUNS_REQUESTED_PER_TICK + 3;
        for (uint256 ruleIndex = 0; ruleIndex < ruleCount; ruleIndex++) {
            _createRule(_rentRule(900e18, 100e18));
        }
        vm.warp(block.timestamp + 1 hours);

        _cronTick();
        assertEq(system.callbackCount(), MAXIMUM_RUNS_REQUESTED_PER_TICK);
        _cronTick();
        assertEq(system.callbackCount(), ruleCount);
    }

    function test_cron_aCancelledRuleIsNeverOrdered() public {
        uint256 ruleId = _createRule(_rentRule(900e18, 300e18));
        vm.prank(owner);
        vault.cancelRule(ruleId);
        _deliverLogs();

        vm.warp(block.timestamp + 1 hours);
        _cronTick();
        assertEq(system.callbackCount(), 0);
        assertEq(reactor.pendingRecurringCount(), 0);
    }

    function test_cron_anExpiredRuleIsOrderedSoTheVaultCanCloseIt() public {
        uint256 ruleId = _createRule(_rentRule(900e18, 300e18));
        vm.warp(vault.getRule(ruleId).endsAt);
        _cronTick();
        assertEq(system.callbackCount(), 1);
        _executeCallback(0);
        assertEq(uint8(vault.getRule(ruleId).status), uint8(IPilotVault.RuleStatus.Closed));
        assertEq(token.balanceOf(landlord), 0);
    }

    function test_loop_incomingPaymentSplitsAShareToSavings() public {
        uint256 ruleId = _createRule(_savingsRule(2_000, 1_000e18));

        vm.prank(employer);
        token.transfer(owner, 1_000e18);
        vm.expectEmit(true, false, false, true, address(reactor));
        emit PilotReactor.RunRequested(ruleId, IPilotVault.RuleKind.Split);
        _deliverLogs();

        assertEq(system.callbackCount(), 1);
        assertEq(system.callbackAt(0).gasLimit, SPLIT_CALLBACK_GAS_LIMIT);
        _executeCallback(0);
        assertEq(token.balanceOf(savings), 200e18);
    }

    function test_loop_aTransferToAnUnwatchedAccountOrOwnOutflowOrdersNothing() public {
        _createRule(_savingsRule(2_000, 1_000e18));
        _pay(employer, landlord, 100e18);
        assertEq(system.callbackCount(), 0);
    }

    function test_loop_theSplitOutflowItselfDoesNotRetriggerTheRule() public {
        _createRule(_savingsRule(2_000, 1_000e18));
        _pay(employer, owner, 1_000e18);
        _executeCallback(0);
        assertEq(system.callbackCount(), 1);
    }

    function test_loop_twoRulesOnTheSameAccountBothFire() public {
        uint256 firstRuleId = _createRule(_savingsRule(2_000, 1_000e18));
        uint256 secondRuleId = _createRule(_savingsRule(1_000, 1_000e18));
        _pay(employer, owner, 1_000e18);
        assertEq(system.callbackCount(), 2);
        _executeCallback(0);
        _executeCallback(1);
        assertEq(token.balanceOf(savings), 300e18);
        assertEq(vault.getRule(firstRuleId).runs, 1);
        assertEq(vault.getRule(secondRuleId).runs, 1);
    }

    function test_loop_pausingFromThePhoneStopsTheNextReaction() public {
        uint256 ruleId = _createRule(_savingsRule(2_000, 1_000e18));
        vm.prank(owner);
        vault.setPaused(true);
        _deliverLogs();

        _pay(employer, owner, 1_000e18);
        _executeCallback(0);
        assertEq(token.balanceOf(savings), 0);
        assertEq(vault.getRule(ruleId).runs, 0);
    }

    function test_loop_aClosedSplitRuleIsNotOrderedAgain() public {
        _createRule(_savingsRule(5_000, 500e18));
        _pay(employer, owner, 1_000e18);
        _executeCallback(0);
        assertEq(token.balanceOf(savings), 500e18);

        _pay(employer, owner, 1_000e18);
        assertEq(system.callbackCount(), 1);
    }

    function test_trackNewRule_rejectsMoreSplitRulesThanTheWatchedAccountLimit() public {
        for (uint256 ruleIndex = 0; ruleIndex < MAXIMUM_RULES_PER_WATCHED_ACCOUNT; ruleIndex++) {
            _createRule(_savingsRule(100, 1_000e18));
        }
        vm.prank(owner);
        vault.createRule(_savingsRule(100, 1_000e18));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        IReactive.LogRecord memory record = _toLogRecord(logs[0], 0);
        vm.expectRevert(abi.encodeWithSelector(PilotReactor.TooManyRulesForAccount.selector, owner));
        _react(record);
    }
}
