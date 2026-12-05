// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IWETH9 is IERC20 {
    function deposit() external payable;
    function withdraw(uint256 wad) external;
}

interface IAaveV3Pool {
    function supply(address asset, uint256 amount, address onBehalfOf, uint16 referralCode) external;
    function withdraw(address asset, uint256 amount, address to) external returns (uint256);
}

/**
 * @title SentinelAutopilotVault
 * @notice Non-custodial-to-strangers AI Autopilot vault for SentinelYield.
 *         Users deposit ETH or approve an ERC-20 token ONCE. The AI guardian can
 *         deploy, rebalance between whitelisted lending pools, and execute emergency
 *         withdrawals (50% / 100%) strictly back to the owning `user` address.
 *         Users can also self-withdraw trustlessly at any time via `userWithdraw()`.
 */
contract SentinelAutopilotVault is ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public owner;
    address public guardian;
    IWETH9 public immutable weth;

    mapping(address => bool) public whitelistedPools;

    // Idle standby funds held safely inside vault per user & token (e.g. while waiting for safe <92% util pool)
    mapping(address => mapping(address => uint256)) public standbyBalance;

    // user => pool => aToken => proportional shares
    mapping(address => mapping(address => mapping(address => uint256))) public poolShares;
    // pool => aToken => total proportional shares across all users
    mapping(address => mapping(address => uint256)) public totalPoolShares;

    event GuardianUpdated(address indexed previousGuardian, address indexed newGuardian);
    event PoolWhitelistUpdated(address indexed pool, bool allowed);
    event AutopilotDeposited(address indexed user, address indexed token, uint256 amount);
    event AutopilotDeployed(
        address indexed user,
        address indexed pool,
        address indexed token,
        address aToken,
        uint256 assets,
        uint256 sharesMinted
    );
    event AutopilotRebalanced(
        address indexed user,
        address indexed fromPool,
        address indexed toPool,
        address token,
        uint256 assetsMoved
    );
    event AutopilotWithdrawn(
        address indexed user,
        address indexed pool,
        address indexed token,
        uint256 assetsReturned,
        bool unwrappedEth,
        bool triggeredByGuardian
    );

    error Unauthorized();
    error ZeroAddress();
    error ZeroAmount();
    error PoolNotWhitelisted();
    error InvalidBps();
    error InsufficientStandbyBalance();
    error EthTransferFailed();
    error EthOnlyViaDepositOrUnwrap();

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier onlyGuardian() {
        if (msg.sender != guardian && msg.sender != owner) revert Unauthorized();
        _;
    }

    constructor(address _guardian, address _weth, address _initialPool) {
        if (_guardian == address(0) || _weth == address(0)) revert ZeroAddress();
        owner = msg.sender;
        guardian = _guardian;
        weth = IWETH9(_weth);
        if (_initialPool != address(0)) {
            whitelistedPools[_initialPool] = true;
            emit PoolWhitelistUpdated(_initialPool, true);
        }
    }

    receive() external payable {
        if (msg.sender != address(weth)) revert EthOnlyViaDepositOrUnwrap();
    }

    function setGuardian(address newGuardian) external onlyOwner {
        if (newGuardian == address(0)) revert ZeroAddress();
        emit GuardianUpdated(guardian, newGuardian);
        guardian = newGuardian;
    }

    function setPoolWhitelist(address pool, bool allowed) external onlyOwner {
        if (pool == address(0)) revert ZeroAddress();
        whitelistedPools[pool] = allowed;
        emit PoolWhitelistUpdated(pool, allowed);
    }

    /**
     * @notice Single-popup native ETH deposit into AI Autopilot standby (wrapped to WETH),
     *         ready for immediate AI deployment into the safest yield pool.
     */
    function depositETH() external payable nonReentrant {
        if (msg.value == 0) revert ZeroAmount();
        weth.deposit{value: msg.value}();
        standbyBalance[msg.sender][address(weth)] += msg.value;
        emit AutopilotDeposited(msg.sender, address(weth), msg.value);
    }

    /**
     * @notice Pulls user's pre-approved ERC-20 funds and either deploys straight into a whitelisted
     *         healthy yield pool (`pool != address(0)`) or holds safely in `standbyBalance`.
     */
    function guardianPullAndDeploy(
        address user,
        address token,
        uint256 amount,
        address pool,
        address aToken
    ) external onlyGuardian nonReentrant returns (uint256 received) {
        if (user == address(0) || token == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();

        uint256 balBefore = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(user, address(this), amount);
        received = IERC20(token).balanceOf(address(this)) - balBefore;
        if (received == 0) revert ZeroAmount();

        emit AutopilotDeposited(user, token, received);

        if (pool == address(0)) {
            standbyBalance[user][token] += received;
        } else {
            _supplyToPool(user, pool, token, aToken, received);
        }
    }

    /**
     * @notice Deploys standby balance held inside the vault into a whitelisted yield pool.
     */
    function guardianDeployStandby(
        address user,
        address token,
        uint256 amount,
        address pool,
        address aToken
    ) external onlyGuardian nonReentrant {
        if (user == address(0) || token == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (standbyBalance[user][token] < amount) revert InsufficientStandbyBalance();

        standbyBalance[user][token] -= amount;
        _supplyToPool(user, pool, token, aToken, amount);
    }

    /**
     * @notice Moves `shareBps` (1..10000) of a user's pool position to another whitelisted pool,
     *         or back into safe vault standby (`toPool == address(0)`).
     */
    function guardianRebalance(
        address user,
        address fromPool,
        address token,
        address fromAToken,
        address toPool,
        address toAToken,
        uint256 shareBps
    ) external onlyGuardian nonReentrant returns (uint256 assetsMoved) {
        if (user == address(0) || fromPool == address(0) || token == address(0) || fromAToken == address(0)) {
            revert ZeroAddress();
        }
        if (shareBps == 0 || shareBps > 10_000) revert InvalidBps();

        uint256 uShares = poolShares[user][fromPool][fromAToken];
        uint256 tShares = totalPoolShares[fromPool][fromAToken];
        if (uShares == 0 || tShares == 0) return 0;

        uint256 sharesToBurn = shareBps >= 10_000 ? uShares : (uShares * shareBps) / 10_000;
        if (sharesToBurn == 0) return 0;

        uint256 poolATokenBal = IERC20(fromAToken).balanceOf(address(this));
        uint256 assetsToPull = (sharesToBurn * poolATokenBal) / tShares;
        if (assetsToPull == 0) return 0;

        poolShares[user][fromPool][fromAToken] = uShares - sharesToBurn;
        totalPoolShares[fromPool][fromAToken] = tShares - sharesToBurn;

        assetsMoved = IAaveV3Pool(fromPool).withdraw(token, assetsToPull, address(this));
        if (toPool == address(0)) {
            standbyBalance[user][token] += assetsMoved;
        } else {
            _supplyToPool(user, toPool, token, toAToken, assetsMoved);
        }

        emit AutopilotRebalanced(user, fromPool, toPool, token, assetsMoved);
    }

    /**
     * @notice Guardian withdraws up to `amountOrMax` (`type(uint256).max` for all) from user's
     *         standby + pool position strictly back to `user`.
     */
    function guardianWithdrawToUser(
        address user,
        address token,
        address pool,
        address aToken,
        uint256 amountOrMax,
        bool unwrapEth
    ) external onlyGuardian nonReentrant returns (uint256 assetsReturned) {
        assetsReturned = _withdrawToUser(user, token, pool, aToken, amountOrMax, unwrapEth, true);
    }

    /**
     * @notice Guardian emergency or caution partial/full rescue (`pctBps` = 5000 for 50% or 10000 for 100%)
     *         sending funds strictly back to `user`.
     */
    function guardianEmergencyExitPct(
        address user,
        address token,
        address pool,
        address aToken,
        uint256 pctBps,
        bool unwrapEth
    ) external onlyGuardian nonReentrant returns (uint256 assetsReturned) {
        if (pctBps == 0 || pctBps > 10_000) revert InvalidBps();
        (, uint256 deployedAssets, uint256 totalAssets) = previewUserPosition(user, pool, token, aToken);
        if (totalAssets == 0) return 0;
        uint256 target = pctBps >= 10_000 ? type(uint256).max : (deployedAssets * pctBps) / 10_000;
        if (target == 0) target = totalAssets;
        assetsReturned = _withdrawToUser(user, token, pool, aToken, target, unwrapEth, true);
    }

    /**
     * @notice Trustless self-withdrawal escape hatch: caller can ALWAYS pull their own funds
     *         without waiting for the guardian.
     */
    function userWithdraw(
        address token,
        address pool,
        address aToken,
        uint256 amountOrMax,
        bool unwrapEth
    ) external nonReentrant returns (uint256 assetsReturned) {
        assetsReturned = _withdrawToUser(msg.sender, token, pool, aToken, amountOrMax, unwrapEth, false);
    }

    /**
     * @notice Live view of a user's standby + Aave-deployed (principal + accrued interest) assets.
     */
    function previewUserPosition(
        address user,
        address pool,
        address token,
        address aToken
    ) public view returns (uint256 standbyAssets, uint256 deployedAssets, uint256 totalAssets) {
        standbyAssets = standbyBalance[user][token];
        if (pool != address(0) && aToken != address(0)) {
            uint256 uShares = poolShares[user][pool][aToken];
            uint256 tShares = totalPoolShares[pool][aToken];
            if (uShares > 0 && tShares > 0) {
                uint256 vaultATokenBal = IERC20(aToken).balanceOf(address(this));
                deployedAssets = (uShares * vaultATokenBal) / tShares;
            }
        }
        totalAssets = standbyAssets + deployedAssets;
    }

    function _supplyToPool(
        address user,
        address pool,
        address token,
        address aToken,
        uint256 amount
    ) internal {
        if (!whitelistedPools[pool]) revert PoolNotWhitelisted();
        if (aToken == address(0)) revert ZeroAddress();

        uint256 aBalBefore = IERC20(aToken).balanceOf(address(this));
        IERC20(token).forceApprove(pool, amount);
        IAaveV3Pool(pool).supply(token, amount, address(this), 0);
        IERC20(token).forceApprove(pool, 0);
        uint256 aBalAfter = IERC20(aToken).balanceOf(address(this));

        uint256 mintedAssets = aBalAfter - aBalBefore;
        uint256 tShares = totalPoolShares[pool][aToken];
        uint256 sharesToMint = (tShares == 0 || aBalBefore == 0)
            ? mintedAssets
            : (mintedAssets * tShares) / aBalBefore;
        if (sharesToMint == 0) sharesToMint = mintedAssets;

        poolShares[user][pool][aToken] += sharesToMint;
        totalPoolShares[pool][aToken] = tShares + sharesToMint;

        emit AutopilotDeployed(user, pool, token, aToken, amount, sharesToMint);
    }

    function _withdrawFromPool(
        address user,
        address pool,
        address token,
        address aToken,
        uint256 remaining,
        address recipient
    ) internal returns (uint256 poolOut) {
        if (remaining == 0 || pool == address(0) || aToken == address(0)) return 0;

        uint256 uShares = poolShares[user][pool][aToken];
        uint256 tShares = totalPoolShares[pool][aToken];
        if (uShares == 0 || tShares == 0) return 0;

        uint256 vaultATokenBal = IERC20(aToken).balanceOf(address(this));
        uint256 userPoolAssets = (uShares * vaultATokenBal) / tShares;
        if (userPoolAssets == 0) return 0;

        uint256 sharesToBurn;
        uint256 assetsToPull;
        if (remaining == type(uint256).max || remaining >= userPoolAssets) {
            sharesToBurn = uShares;
            assetsToPull = userPoolAssets;
        } else {
            sharesToBurn = (remaining * tShares + vaultATokenBal - 1) / vaultATokenBal;
            if (sharesToBurn > uShares) sharesToBurn = uShares;
            assetsToPull = (sharesToBurn * vaultATokenBal) / tShares;
        }

        poolShares[user][pool][aToken] = uShares - sharesToBurn;
        totalPoolShares[pool][aToken] = tShares - sharesToBurn;

        poolOut = IAaveV3Pool(pool).withdraw(token, assetsToPull, recipient);
    }

    function _withdrawToUser(
        address user,
        address token,
        address pool,
        address aToken,
        uint256 amountOrMax,
        bool unwrapEth,
        bool byGuardian
    ) internal returns (uint256 totalOut) {
        if (user == address(0) || token == address(0)) revert ZeroAddress();
        if (amountOrMax == 0) revert ZeroAmount();

        uint256 remaining = amountOrMax;
        uint256 standbyOut = 0;

        uint256 sBal = standbyBalance[user][token];
        if (sBal > 0) {
            standbyOut = (remaining == type(uint256).max || remaining >= sBal) ? sBal : remaining;
            standbyBalance[user][token] = sBal - standbyOut;
            if (remaining != type(uint256).max) {
                remaining -= standbyOut;
            }
        }

        bool doUnwrap = unwrapEth && token == address(weth);
        uint256 poolOut = _withdrawFromPool(
            user,
            pool,
            token,
            aToken,
            remaining,
            doUnwrap ? address(this) : user
        );

        totalOut = standbyOut + poolOut;
        if (totalOut == 0) return 0;

        if (doUnwrap) {
            weth.withdraw(totalOut);
            (bool ok, ) = payable(user).call{value: totalOut}("");
            if (!ok) revert EthTransferFailed();
        } else if (standbyOut > 0) {
            IERC20(token).safeTransfer(user, standbyOut);
        }

        emit AutopilotWithdrawn(user, pool, token, totalOut, unwrapEth, byGuardian);
    }
}
