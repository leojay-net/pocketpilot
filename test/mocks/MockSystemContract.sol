// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {ISystemContract} from "@reactive/src/interfaces/ISystemContract.sol";

/// @notice Stand-in for the Reactive system contract. It records subscriptions and callback requests
/// so tests can assert on them and replay them against the vault.
contract MockSystemContract {
    struct RecordedSubscription {
        uint256 chainId;
        address source;
        uint256 topicZero;
    }

    struct RecordedCallback {
        uint256 chainId;
        address recipient;
        uint64 gasLimit;
        bytes payload;
    }

    RecordedSubscription[] public subscriptions;
    RecordedSubscription[] public unsubscriptions;
    RecordedCallback[] public callbacks;

    function subscribe(uint256 chainId, address source, uint256 topicZero, uint256, uint256, uint256) external {
        subscriptions.push(RecordedSubscription(chainId, source, topicZero));
    }

    function unsubscribe(uint256 chainId, address source, uint256 topicZero, uint256, uint256, uint256) external {
        unsubscriptions.push(RecordedSubscription(chainId, source, topicZero));
    }

    function unsubscriptionCount() external view returns (uint256) {
        return unsubscriptions.length;
    }

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 memory configuration) external {
        callbacks.push(
            RecordedCallback(configuration.chainId, configuration.recipient, configuration.gasLimit, configuration.payload)
        );
    }

    function debt(address) external pure returns (uint256) {
        return 0;
    }

    function subscriptionCount() external view returns (uint256) {
        return subscriptions.length;
    }

    function callbackCount() external view returns (uint256) {
        return callbacks.length;
    }

    function callbackAt(uint256 index) external view returns (RecordedCallback memory) {
        return callbacks[index];
    }

    receive() external payable {}
}
