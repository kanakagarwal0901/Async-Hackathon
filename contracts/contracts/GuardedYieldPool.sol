// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title GuardedYieldPool
 * @notice Share-based lending/yield pool supporting proportional returns, utilization metrics,
 *         emergency liquidity rescue, and a testnet-only drain simulation hook for demonstrating
 *         SentinelYield's 50%-in-10-min exploit defense.
 */
contract GuardedYieldPool is ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public immutable asset;
    string public poolName;
    uint256 public apyBps; // e.g., 650 = 6.50% APY, 1450 = 14.50% APY
    address public immutable owner;

    uint256 public totalShares;
    uint256 public borrowedAssets;
    uint256 public lastYieldTimestamp;

    mapping(address => uint256) public sharesOf;

    event Deposited(address indexed account, uint256 assets, uint256 shares, uint256 poolTvlAfter);
    event Withdrawn(address indexed account, uint256 assets, uint256 shares, uint256 poolTvlAfter);
    event EmergencyWithdrawal(
        address indexed account,
        uint256 requestedAssets,
        uint256 rescuedAssets,
        uint256 sharesBurned,
        uint256 poolTvlAfter
    );
    event YieldAccrued(uint256 yieldAdded, uint256 poolTvlAfter);
    event PoolDrainedSimulated(address indexed actor, uint256 drainedAmount, uint256 poolTvlAfter);
    event SimulatedDebtCleared(address indexed actor, uint256 clearedAmount);

    error ZeroAmount();
    error ZeroAddress();
    error Unauthorized();
    error InsufficientShares();
    error InsufficientPoolLiquidity();
    error InvalidBps();

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    constructor(address _asset, string memory _poolName, uint256 _apyBps) {
        asset = IERC20(_asset);
        poolName = _poolName;
        apyBps = _apyBps;
        owner = msg.sender;
        lastYieldTimestamp = block.timestamp;
    }

    /**
     * @notice Available liquid token balance currently held in the pool contract.
     */
    function availableLiquidity() public view returns (uint256) {
        return asset.balanceOf(address(this));
    }

    /**
     * @notice Total pool assets (liquid + borrowed).
     */
    function totalAssets() public view returns (uint256) {
        return availableLiquidity() + borrowedAssets;
    }

    /**
     * @notice Utilization in basis points (0 - 10000).
     */
    function utilizationBps() public view returns (uint256) {
        uint256 total = totalAssets();
        if (total == 0) return 0;
        return (borrowedAssets * 10_000) / total;
    }

    /**
     * @notice Preview how many assets a user's shares currently represent.
     */
    function previewRedeem(address account) public view returns (uint256) {
        uint256 userShares = sharesOf[account];
        if (userShares == 0 || totalShares == 0) return 0;
        return (userShares * totalAssets()) / totalShares;
    }

    /**
     * @notice Deposit assets into the pool and credit shares to `msg.sender`.
     */
    function deposit(uint256 assets) external nonReentrant returns (uint256 shares) {
        return _depositFor(msg.sender, assets, msg.sender);
    }

    /**
     * @notice Deposit assets into the pool and credit shares to `receiver`.
     */
    function depositFor(uint256 assets, address receiver) external nonReentrant returns (uint256 shares) {
        if (receiver == address(0)) revert ZeroAddress();
        return _depositFor(msg.sender, assets, receiver);
    }

    function _depositFor(
        address payer,
        uint256 assets,
        address receiver
    ) internal returns (uint256 shares) {
        if (assets == 0) revert ZeroAmount();

        uint256 currentTotalAssets = totalAssets();
        if (totalShares == 0 || currentTotalAssets == 0) {
            shares = assets;
        } else {
            shares = (assets * totalShares) / currentTotalAssets;
        }
        if (shares == 0) revert ZeroAmount();

        asset.safeTransferFrom(payer, address(this), assets);
        totalShares += shares;
        sharesOf[receiver] += shares;

        emit Deposited(receiver, assets, shares, availableLiquidity());
    }

    /**
     * @notice Withdraw a specific asset amount from the pool.
     */
    function withdraw(uint256 assets) external nonReentrant returns (uint256 sharesBurned) {
        if (assets == 0) revert ZeroAmount();
        uint256 currentTotalAssets = totalAssets();
        if (currentTotalAssets == 0 || totalShares == 0) revert InsufficientShares();

        sharesBurned = (assets * totalShares + currentTotalAssets - 1) / currentTotalAssets;
        if (sharesOf[msg.sender] < sharesBurned) revert InsufficientShares();
        if (availableLiquidity() < assets) revert InsufficientPoolLiquidity();

        sharesOf[msg.sender] -= sharesBurned;
        totalShares -= sharesBurned;
        asset.safeTransfer(msg.sender, assets);

        emit Withdrawn(msg.sender, assets, sharesBurned, availableLiquidity());
    }

    /**
     * @notice Emergency rescue withdrawal: burns caller's shares and pulls up to all
     *         available liquidity so an exploit-defense agent can exit partial liquidity
     *         immediately without reverting during a bank run or staged drain.
     */
    function emergencyWithdraw() external nonReentrant returns (uint256 rescuedAssets) {
        uint256 userShares = sharesOf[msg.sender];
        if (userShares == 0) revert InsufficientShares();

        uint256 entitledAssets = previewRedeem(msg.sender);
        uint256 liquid = availableLiquidity();
        rescuedAssets = entitledAssets <= liquid ? entitledAssets : liquid;

        sharesOf[msg.sender] = 0;
        totalShares -= userShares;

        if (rescuedAssets > 0) {
            asset.safeTransfer(msg.sender, rescuedAssets);
        }

        emit EmergencyWithdrawal(msg.sender, entitledAssets, rescuedAssets, userShares, availableLiquidity());
    }

    /**
     * @notice Credits real test tokens into the pool to realize yield for LPs.
     */
    function injectYield(uint256 yieldAmount) external nonReentrant {
        if (yieldAmount == 0) revert ZeroAmount();
        asset.safeTransferFrom(msg.sender, address(this), yieldAmount);
        lastYieldTimestamp = block.timestamp;
        emit YieldAccrued(yieldAmount, availableLiquidity());
    }

    /**
     * @notice TESTNET DEMO ONLY: Simulates an active flash-borrow exploit / bank-run drain removing
     *         `drainBps` (e.g., 6000 = 60%) of available liquidity to `sink` while recording the
     *         unsettled borrow claim in `borrowedAssets`. This lets first-mover protection bots
     *         rescue 100% of a protected user's deposited principal while remaining pool cash exists,
     *         before passive LPs lose everything when liquidity hits zero.
     */
    function simulateExploitDrain(uint256 drainBps, address sink) external nonReentrant {
        if (drainBps == 0 || drainBps > 9500) revert InvalidBps();
        uint256 liquid = availableLiquidity();
        if (liquid == 0) revert InsufficientPoolLiquidity();

        uint256 drainAmount = (liquid * drainBps) / 10_000;
        if (drainAmount == 0) revert ZeroAmount();

        borrowedAssets += drainAmount;
        asset.safeTransfer(sink, drainAmount);
        emit PoolDrainedSimulated(msg.sender, drainAmount, availableLiquidity());
    }

    /**
     * @notice TESTNET DEMO ONLY: Resets simulated exploit `borrowedAssets` back to 0 for repeat demos.
     */
    function clearSimulatedDebt() external onlyOwner nonReentrant {
        uint256 prev = borrowedAssets;
        borrowedAssets = 0;
        emit SimulatedDebtCleared(msg.sender, prev);
    }
}
