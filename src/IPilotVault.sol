// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

interface IPilotVault {
    enum RuleKind {
        Recurring,
        Split
    }

    enum RuleStatus {
        None,
        Active,
        Closed
    }

    enum CloseReason {
        Cancelled,
        Exhausted,
        Expired
    }

    struct RuleTerms {
        RuleKind kind;
        address token;
        address recipient;
        address watchedAccount;
        uint256 amountPerRun;
        uint16 shareBasisPoints;
        uint256 totalCap;
        uint64 intervalSeconds;
        uint64 firstRunAt;
        uint64 endsAt;
    }

    struct Rule {
        address owner;
        RuleKind kind;
        RuleStatus status;
        address token;
        address recipient;
        address watchedAccount;
        uint256 amountPerRun;
        uint16 shareBasisPoints;
        uint256 totalCap;
        uint256 spent;
        uint64 intervalSeconds;
        uint64 nextRunAt;
        uint64 endsAt;
        uint32 runs;
    }

    event Deposited(address indexed owner, address indexed token, uint256 amount);
    event Withdrawn(address indexed owner, address indexed token, uint256 amount);
    event PauseChanged(address indexed owner, bool paused);

    event RuleCreated(
        uint256 indexed ruleId,
        address indexed owner,
        RuleKind kind,
        address token,
        address recipient,
        address watchedAccount,
        uint256 amountPerRun,
        uint16 shareBasisPoints,
        uint256 totalCap,
        uint64 intervalSeconds,
        uint64 firstRunAt,
        uint64 endsAt
    );

    event RuleExecuted(
        uint256 indexed ruleId,
        address indexed owner,
        address recipient,
        uint256 amount,
        uint256 totalSpent,
        uint32 runNumber,
        bytes32 trigger,
        uint64 nextRunAt
    );

    event RuleSkipped(uint256 indexed ruleId, bytes32 reason);
    event RuleClosed(uint256 indexed ruleId, CloseReason reason);

    function runRecurring(address reactor, uint256 ruleId) external;

    function runSplit(address reactor, uint256 ruleId, uint256 incomingAmount, bytes32 sourceTxHash, uint256 sourceLogIndex)
        external;
}
