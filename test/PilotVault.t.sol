// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {IPayable} from "@reactive/src/interfaces/IPayable.sol";
import {AbstractPayer} from "@reactive/src/base/AbstractPayer.sol";
import {AbstractCallback} from "@reactive/src/base/AbstractCallback.sol";
import {IPilotVault} from "../src/IPilotVault.sol";
import {PilotVault} from "../src/PilotVault.sol";
import {PilotDemoToken} from "../src/PilotDemoToken.sol";
import {
    SKIP_OWNER_PAUSED,
    SKIP_NOT_DUE,
    SKIP_INSUFFICIENT_BALANCE,
    SKIP_ALREADY_PROCESSED,
    SKIP_WRONG_KIND
} from "../src/PilotConstants.sol";

contract PilotVaultTest is Test {
    PilotVault internal vault;
    PilotDemoToken internal token;

    address internal callbackProxy = makeAddr("callbackProxy");
    address internal reactor = makeAddr("reactor");
    address internal owner = makeAddr("owner");
    address internal landlord = makeAddr("landlord");
    address internal savings = makeAddr("savings");
    address internal employer = makeAddr("employer");
    address internal stranger = makeAddr("stranger");

    uint256 internal constant DEPOSIT_AMOUNT = 1_000e18;
    uint256 internal constant RENT_PER_RUN = 300e18;
    uint256 internal constant RENT_CAP = 900e18;
    uint64 internal constant RENT_INTERVAL = 1 days;

    function setUp() public {
        token = new PilotDemoToken();
        address[] memory supportedTokens = new address[](1);
        supportedTokens[0] = address(token);
        vault = new PilotVault(IPayable(payable(callbackProxy)), reactor, supportedTokens);

        token.mint(owner, DEPOSIT_AMOUNT * 2);
        vm.startPrank(owner);
        token.approve(address(vault), type(uint256).max);
        vault.deposit(address(token), DEPOSIT_AMOUNT);
        vm.stopPrank();
    }

    function _rentTerms() internal view returns (IPilotVault.RuleTerms memory) {
        return IPilotVault.RuleTerms({
            kind: IPilotVault.RuleKind.Recurring,
            token: address(token),
            recipient: landlord,
            watchedAccount: address(0),
            amountPerRun: RENT_PER_RUN,
            shareBasisPoints: 0,
            totalCap: RENT_CAP,
            intervalSeconds: RENT_INTERVAL,
            firstRunAt: uint64(block.timestamp + 1 hours),
            endsAt: uint64(block.timestamp + 30 days)
        });
    }

    function _savingsTerms() internal view returns (IPilotVault.RuleTerms memory) {
        return IPilotVault.RuleTerms({
            kind: IPilotVault.RuleKind.Split,
            token: address(token),
            recipient: savings,
            watchedAccount: owner,
            amountPerRun: 0,
            shareBasisPoints: 2_000,
            totalCap: 500e18,
            intervalSeconds: 0,
            firstRunAt: 0,
            endsAt: uint64(block.timestamp + 30 days)
        });
    }

    function _createRule(IPilotVault.RuleTerms memory terms) internal returns (uint256 ruleId) {
        vm.prank(owner);
        ruleId = vault.createRule(terms);
    }

    function _runRecurring(uint256 ruleId) internal {
        vm.prank(callbackProxy);
        vault.runRecurring(reactor, ruleId);
    }

    function _runSplit(uint256 ruleId, uint256 incomingAmount, bytes32 sourceTxHash, uint256 logIndex) internal {
        vm.prank(callbackProxy);
        vault.runSplit(reactor, ruleId, incomingAmount, sourceTxHash, logIndex);
    }

    function test_deposit_andWithdraw_trackTheOwnersBalance() public {
        assertEq(vault.deposits(owner, address(token)), DEPOSIT_AMOUNT);
        vm.prank(owner);
        vault.withdraw(address(token), 400e18);
        assertEq(vault.deposits(owner, address(token)), 600e18);
        assertEq(token.balanceOf(owner), DEPOSIT_AMOUNT + 400e18);
    }

    function test_deposit_revertsForUnsupportedTokenAndZeroAmount() public {
        address unsupported = makeAddr("unsupported");
        vm.expectRevert(abi.encodeWithSelector(PilotVault.UnsupportedToken.selector, unsupported));
        vm.prank(owner);
        vault.deposit(unsupported, 1);

        vm.expectRevert(PilotVault.ZeroAmount.selector);
        vm.prank(owner);
        vault.deposit(address(token), 0);
    }

    function test_withdraw_revertsAboveTheDeposit() public {
        vm.expectRevert(
            abi.encodeWithSelector(PilotVault.InsufficientDeposit.selector, address(token), DEPOSIT_AMOUNT + 1, DEPOSIT_AMOUNT)
        );
        vm.prank(owner);
        vault.withdraw(address(token), DEPOSIT_AMOUNT + 1);
    }

    function test_createRule_recordsTheTermsAndEmitsThem() public {
        IPilotVault.RuleTerms memory terms = _rentTerms();
        vm.expectEmit(true, true, false, true, address(vault));
        emit IPilotVault.RuleCreated(
            1,
            owner,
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
        uint256 ruleId = _createRule(terms);

        IPilotVault.Rule memory rule = vault.getRule(ruleId);
        assertEq(rule.owner, owner);
        assertEq(rule.recipient, landlord);
        assertEq(rule.nextRunAt, terms.firstRunAt);
        assertEq(uint8(rule.status), uint8(IPilotVault.RuleStatus.Active));
    }

    function test_createRule_rejectsInvalidRecurringTerms() public {
        IPilotVault.RuleTerms memory terms = _rentTerms();

        terms.recipient = address(0);
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "recipient is the zero address"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _rentTerms();
        terms.recipient = address(vault);
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "recipient is the vault"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _rentTerms();
        terms.totalCap = 0;
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "total cap is zero"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _rentTerms();
        terms.amountPerRun = RENT_CAP + 1;
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "amount per run exceeds the total cap"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _rentTerms();
        terms.intervalSeconds = 1;
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "interval is too short"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _rentTerms();
        terms.endsAt = uint64(block.timestamp);
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "end date is in the past"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _rentTerms();
        terms.endsAt = uint64(block.timestamp + 731 days);
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "end date is too far away"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _rentTerms();
        terms.firstRunAt = terms.endsAt;
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "first run is after the end date"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _rentTerms();
        terms.token = makeAddr("otherToken");
        vm.expectRevert(abi.encodeWithSelector(PilotVault.UnsupportedToken.selector, terms.token));
        vm.prank(owner);
        vault.createRule(terms);
    }

    function test_createRule_rejectsInvalidSplitTerms() public {
        IPilotVault.RuleTerms memory terms = _savingsTerms();
        terms.shareBasisPoints = 5_001;
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "share must be 1 to 5000 basis points"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _savingsTerms();
        terms.watchedAccount = savings;
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "watched account is the recipient"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _savingsTerms();
        terms.watchedAccount = address(vault);
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "watched account is the vault"));
        vm.prank(owner);
        vault.createRule(terms);

        terms = _savingsTerms();
        terms.amountPerRun = 1;
        vm.expectRevert(abi.encodeWithSelector(PilotVault.InvalidRule.selector, "split rules have no fixed amount"));
        vm.prank(owner);
        vault.createRule(terms);
    }

    function test_runRecurring_paysOnScheduleAndAdvancesTheNextRun() public {
        uint256 ruleId = _createRule(_rentTerms());
        uint64 firstRunAt = vault.getRule(ruleId).nextRunAt;
        vm.warp(firstRunAt);

        vm.expectEmit(true, true, false, true, address(vault));
        emit IPilotVault.RuleExecuted(
            ruleId, owner, landlord, RENT_PER_RUN, RENT_PER_RUN, 1, bytes32(uint256(firstRunAt)), firstRunAt + RENT_INTERVAL
        );
        _runRecurring(ruleId);

        assertEq(token.balanceOf(landlord), RENT_PER_RUN);
        assertEq(vault.deposits(owner, address(token)), DEPOSIT_AMOUNT - RENT_PER_RUN);
        assertEq(vault.getRule(ruleId).nextRunAt, firstRunAt + RENT_INTERVAL);
    }

    function test_runRecurring_skipsWhenNotDueYet() public {
        uint256 ruleId = _createRule(_rentTerms());
        vm.expectEmit(true, false, false, true, address(vault));
        emit IPilotVault.RuleSkipped(ruleId, SKIP_NOT_DUE);
        _runRecurring(ruleId);
        assertEq(token.balanceOf(landlord), 0);
    }

    function test_runRecurring_paysOnlyOnceForMissedPeriods() public {
        uint256 ruleId = _createRule(_rentTerms());
        uint64 firstRunAt = vault.getRule(ruleId).nextRunAt;
        vm.warp(firstRunAt + 3 * RENT_INTERVAL + 5);
        _runRecurring(ruleId);
        assertEq(token.balanceOf(landlord), RENT_PER_RUN);
        assertEq(vault.getRule(ruleId).nextRunAt, firstRunAt + 4 * RENT_INTERVAL);
    }

    function test_runRecurring_stopsAtTheTotalCapAndClosesTheRule() public {
        uint256 ruleId = _createRule(_rentTerms());
        uint64 firstRunAt = vault.getRule(ruleId).nextRunAt;
        for (uint256 runIndex = 0; runIndex < 3; runIndex++) {
            vm.warp(firstRunAt + runIndex * RENT_INTERVAL);
            _runRecurring(ruleId);
        }
        assertEq(token.balanceOf(landlord), RENT_CAP);
        assertEq(uint8(vault.getRule(ruleId).status), uint8(IPilotVault.RuleStatus.Closed));

        vm.warp(firstRunAt + 3 * RENT_INTERVAL);
        _runRecurring(ruleId);
        assertEq(token.balanceOf(landlord), RENT_CAP);
    }

    function test_runRecurring_neverPaysMoreThanTheRemainingCap() public {
        IPilotVault.RuleTerms memory terms = _rentTerms();
        terms.totalCap = 400e18;
        uint256 ruleId = _createRule(terms);
        uint64 firstRunAt = vault.getRule(ruleId).nextRunAt;
        vm.warp(firstRunAt);
        _runRecurring(ruleId);
        vm.warp(firstRunAt + RENT_INTERVAL);
        _runRecurring(ruleId);
        assertEq(token.balanceOf(landlord), 400e18);
    }

    function test_runRecurring_skipsWhenTheDepositIsTooSmall() public {
        uint256 ruleId = _createRule(_rentTerms());
        vm.prank(owner);
        vault.withdraw(address(token), DEPOSIT_AMOUNT - 100e18);
        vm.warp(vault.getRule(ruleId).nextRunAt);

        vm.expectEmit(true, false, false, true, address(vault));
        emit IPilotVault.RuleSkipped(ruleId, SKIP_INSUFFICIENT_BALANCE);
        _runRecurring(ruleId);
        assertEq(token.balanceOf(landlord), 0);
    }

    function test_runRecurring_expiresTheRuleAfterItsEndDate() public {
        uint256 ruleId = _createRule(_rentTerms());
        vm.warp(vault.getRule(ruleId).endsAt);
        vm.expectEmit(true, false, false, true, address(vault));
        emit IPilotVault.RuleClosed(ruleId, IPilotVault.CloseReason.Expired);
        _runRecurring(ruleId);
        assertEq(token.balanceOf(landlord), 0);
    }

    function test_pause_blocksEveryRuleUntilResumed() public {
        uint256 rentRuleId = _createRule(_rentTerms());
        uint256 savingsRuleId = _createRule(_savingsTerms());
        vm.prank(owner);
        vault.setPaused(true);

        vm.warp(vault.getRule(rentRuleId).nextRunAt);
        vm.expectEmit(true, false, false, true, address(vault));
        emit IPilotVault.RuleSkipped(rentRuleId, SKIP_OWNER_PAUSED);
        _runRecurring(rentRuleId);

        vm.expectEmit(true, false, false, true, address(vault));
        emit IPilotVault.RuleSkipped(savingsRuleId, SKIP_OWNER_PAUSED);
        _runSplit(savingsRuleId, 1_000e18, bytes32(uint256(1)), 0);
        assertEq(token.balanceOf(landlord) + token.balanceOf(savings), 0);

        vm.prank(owner);
        vault.setPaused(false);
        _runRecurring(rentRuleId);
        assertEq(token.balanceOf(landlord), RENT_PER_RUN);
    }

    function test_runSplit_sendsTheConfiguredShareOfTheIncomingAmount() public {
        uint256 ruleId = _createRule(_savingsTerms());
        bytes32 sourceTxHash = keccak256("salary");

        vm.expectEmit(true, true, false, true, address(vault));
        emit IPilotVault.RuleExecuted(ruleId, owner, savings, 200e18, 200e18, 1, sourceTxHash, 0);
        _runSplit(ruleId, 1_000e18, sourceTxHash, 4);

        assertEq(token.balanceOf(savings), 200e18);
    }

    function test_runSplit_paysTheSameSourceLogOnlyOnce() public {
        uint256 ruleId = _createRule(_savingsTerms());
        bytes32 sourceTxHash = keccak256("salary");
        _runSplit(ruleId, 1_000e18, sourceTxHash, 4);

        vm.expectEmit(true, false, false, true, address(vault));
        emit IPilotVault.RuleSkipped(ruleId, SKIP_ALREADY_PROCESSED);
        _runSplit(ruleId, 1_000e18, sourceTxHash, 4);
        assertEq(token.balanceOf(savings), 200e18);

        _runSplit(ruleId, 1_000e18, sourceTxHash, 5);
        assertEq(token.balanceOf(savings), 400e18);
    }

    function test_runSplit_closesTheRuleWhenTheCapIsReached() public {
        uint256 ruleId = _createRule(_savingsTerms());
        _runSplit(ruleId, 1_000e18, keccak256("first"), 0);
        _runSplit(ruleId, 1_000e18, keccak256("second"), 0);
        _runSplit(ruleId, 1_000e18, keccak256("third"), 0);
        assertEq(token.balanceOf(savings), 500e18);
        assertEq(uint8(vault.getRule(ruleId).status), uint8(IPilotVault.RuleStatus.Closed));
    }

    function test_run_skipsWhenTheRuleKindDoesNotMatch() public {
        uint256 rentRuleId = _createRule(_rentTerms());
        vm.expectEmit(true, false, false, true, address(vault));
        emit IPilotVault.RuleSkipped(rentRuleId, SKIP_WRONG_KIND);
        _runSplit(rentRuleId, 1_000e18, bytes32(uint256(2)), 0);
    }

    function test_cancelRule_closesItAndLeavesTheDepositWithdrawable() public {
        uint256 ruleId = _createRule(_rentTerms());
        vm.expectEmit(true, false, false, true, address(vault));
        emit IPilotVault.RuleClosed(ruleId, IPilotVault.CloseReason.Cancelled);
        vm.prank(owner);
        vault.cancelRule(ruleId);

        vm.warp(vault.getRule(ruleId).nextRunAt + 1);
        _runRecurring(ruleId);
        assertEq(token.balanceOf(landlord), 0);
        assertEq(vault.deposits(owner, address(token)), DEPOSIT_AMOUNT);
    }

    function test_cancelRule_revertsForNonOwnersAndClosedRules() public {
        uint256 ruleId = _createRule(_rentTerms());
        vm.expectRevert(abi.encodeWithSelector(PilotVault.NotRuleOwner.selector, ruleId, stranger));
        vm.prank(stranger);
        vault.cancelRule(ruleId);

        vm.prank(owner);
        vault.cancelRule(ruleId);
        vm.expectRevert(abi.encodeWithSelector(PilotVault.RuleNotActive.selector, ruleId));
        vm.prank(owner);
        vault.cancelRule(ruleId);
    }

    function test_callbacks_rejectCallersThatAreNotTheProxyOrTheReactor() public {
        uint256 ruleId = _createRule(_rentTerms());
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, stranger, callbackProxy));
        vm.prank(stranger);
        vault.runRecurring(reactor, ruleId);

        vm.expectRevert(abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, stranger, reactor));
        vm.prank(callbackProxy);
        vault.runRecurring(stranger, ruleId);

        vm.expectRevert(abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, stranger, reactor));
        vm.prank(callbackProxy);
        vault.runSplit(stranger, ruleId, 1, bytes32(0), 0);
    }
}
