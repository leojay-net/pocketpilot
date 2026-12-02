// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Open-mint token for the testnet demo. Anyone can mint to themselves, capped per call.
contract PilotDemoToken is ERC20 {
    error MintAmountTooLarge(uint256 requested, uint256 maximum);

    uint256 public constant MAXIMUM_MINT_PER_CALL = 10_000e18;

    constructor() ERC20("Pilot Demo Dollar", "PDD") {}

    function mint(address recipient, uint256 amount) external {
        if (amount > MAXIMUM_MINT_PER_CALL) revert MintAmountTooLarge(amount, MAXIMUM_MINT_PER_CALL);
        _mint(recipient, amount);
    }
}
