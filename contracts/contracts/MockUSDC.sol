// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title MockUSDC
 * @notice 6-decimal test stablecoin with an open testnet faucet for SentinelYield demo pools.
 */
contract MockUSDC is ERC20 {
    uint8 private constant DECIMALS = 6;

    constructor() ERC20("Mock USDC (SentinelYield)", "mUSDC") {
        _mint(msg.sender, 1_000_000 * 10 ** DECIMALS);
    }

    function decimals() public pure override returns (uint8) {
        return DECIMALS;
    }

    /**
     * @notice Permissionless testnet faucet so judges and users can test deposits.
     */
    function faucet(address to, uint256 amount) external {
        require(amount <= 100_000 * 10 ** DECIMALS, "Max 100k mUSDC per faucet call");
        _mint(to, amount);
    }
}
