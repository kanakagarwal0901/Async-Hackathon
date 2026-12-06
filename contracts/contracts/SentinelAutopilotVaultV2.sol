// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IWETH9V2 is IERC20 {
    function deposit() external payable;
    function withdraw(uint256 wad) external;
}

interface IAaveV3PoolV2 {
    function supply(address asset, uint256 amount, address onBehalfOf, uint16 referralCode) external;
    function withdraw(address asset, uint256 amount, address to) external returns (uint256);
}

interface IGuardedYieldPoolV2 {
    function deposit(uint256 assets) external returns (uint256 shares);
    function withdraw(uint256 assets) external returns (uint256 sharesBurned);
    function emergencyWithdraw() external returns (uint256 rescuedAssets);
    function previewRedeem(address account) external view returns (uint256);
    function availableLiquidity() external view returns (uint256);
}

/**
 * @title SentinelAutopilotVaultV2
 * @notice Multi-pool non-custodial AI Autopilot vault for SentinelYield.
 *         Supports single-confirmation ETH / ERC-20 deposits, atomic multi-pool
 *         yield-maximizing split deployments across Aave V3 and GuardedYieldPools,
 *         autonomous rebalancing, 50%/100% emergency exits strictly back to `user`,
 *         and trustless self-withdrawals.
 */
contract SentinelAutopilotVaultV2 is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum PoolKind {
        AAVE_V3,
        GUARDED_SHARE
    }

    struct PoolAlloc {
        PoolKind kind;
        address pool;
        address shareKey; // aToken for AAVE_V3, pool itself for GUARDED_SHARE
        uint256 amount;
    }

    struct PoolRef {
        PoolKind kind;
        address pool;
        address shareKey;
    }

    address public owner;
    address public guardian;
    IWETH9V2 public immutable weth;

    mapping(address => bool) public whitelistedPools;
    mapping(address => mapping(address => uint256)) public standbyBalance;
    mapping(address => mapping(address => mapping(address => uint256))) public poolShares;
    mapping(address => mapping(address => uint256)) public totalPoolShares;

    event GuardianUpdated(address indexed previousGuardian, address indexed newGuardian);
    event PoolWhitelistUpdated(address indexed pool, bool allowed);
    event AutopilotDeposited(address indexed user, address indexed token, uint256 amount);
    event AutopilotDeployed(
        address indexed user,
        address indexed pool,
        address indexed token,
        address shareKey,
        uint256 assets,
        uint256 sharesMinted
    );
    event AutopilotWithdrawn(
        address indexed user,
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
    error AllocationExceedsDeposit();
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

    constructor(address _guardian, address _weth, address[] memory _initialPools) {
        if (_guardian == address(0) || _weth == address(0)) revert ZeroAddress();
        owner = msg.sender;
        guardian = _guardian;
        weth = IWETH9V2(_weth);
        for (uint256 i = 0; i < _initialPools.length; i++) {
            if (_initialPools[i] != address(0)) {
                whitelistedPools[_initialPools[i]] = true;
                emit PoolWhitelistUpdated(_initialPools[i], true);
            }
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

    function depositETH() external payable nonReentrant {
        if (msg.value == 0) revert ZeroAmount();
        weth.deposit{value: msg.value}();
        standbyBalance[msg.sender][address(weth)] += msg.value;
        emit AutopilotDeposited(msg.sender, address(weth), msg.value);
    }

    /**
     * @notice Pulls pre-approved ERC-20 tokens once and splits across optimal pools atomically.
     */
    function guardianPullAndSplitDeploy(
        address user,
        address token,
        uint256 totalAmount,
        PoolAlloc[] calldata allocs
    ) external onlyGuardian nonReentrant returns (uint256 received) {
        if (user == address(0) || token == address(0)) revert ZeroAddress();
        if (totalAmount == 0) revert ZeroAmount();

        uint256 balBefore = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(user, address(this), totalAmount);
        received = IERC20(token).balanceOf(address(this)) - balBefore;
        if (received == 0) revert ZeroAmount();

        emit AutopilotDeposited(user, token, received);

        uint256 allocated = 0;
        for (uint256 i = 0; i < allocs.length; i++) {
            if (allocs[i].amount == 0) continue;
            allocated += allocs[i].amount;
            if (allocated > received) revert AllocationExceedsDeposit();
            _supplyToPool(
                user,
                allocs[i].kind,
                allocs[i].pool,
                token,
                allocs[i].shareKey,
                allocs[i].amount
            );
        }

        if (received > allocated) {
            standbyBalance[user][token] += (received - allocated);
        }
    }

    /**
     * @notice Splits standby vault balance across multiple pools atomically.
     */
    function guardianSplitDeployStandby(
        address user,
        address token,
        PoolAlloc[] calldata allocs
    ) external onlyGuardian nonReentrant {
        if (user == address(0) || token == address(0)) revert ZeroAddress();
        uint256 totalNeeded = 0;
        for (uint256 i = 0; i < allocs.length; i++) {
            totalNeeded += allocs[i].amount;
        }
        if (totalNeeded == 0) revert ZeroAmount();
        if (standbyBalance[user][token] < totalNeeded) revert InsufficientStandbyBalance();

        standbyBalance[user][token] -= totalNeeded;
        for (uint256 i = 0; i < allocs.length; i++) {
            if (allocs[i].amount == 0) continue;
            _supplyToPool(
                user,
                allocs[i].kind,
                allocs[i].pool,
                token,
                allocs[i].shareKey,
                allocs[i].amount
            );
        }
    }

    /**
     * @notice Withdraws up to `amountOrMax` across standby + all referenced pools strictly back to `user`.
     */
    function guardianWithdrawMultiPool(
        address user,
        address token,
        PoolRef[] calldata poolRefs,
        uint256 amountOrMax,
        bool unwrapEth
    ) external onlyGuardian nonReentrant returns (uint256 totalOut) {
        totalOut = _withdrawMultiPool(user, token, poolRefs, amountOrMax, unwrapEth, true);
    }

    /**
     * @notice Guardian emergency exit (`pctBps` = 5000 or 10000) from a single flagged pool strictly back to `user`.
     */
    function guardianEmergencyExitPct(
        address user,
        address token,
        PoolKind kind,
        address pool,
        address shareKey,
        uint256 pctBps,
        bool unwrapEth
    ) external onlyGuardian nonReentrant returns (uint256 rescuedOut) {
        if (pctBps == 0 || pctBps > 10_000) revert InvalidBps();
        (, uint256 deployedAssets, uint256 totalAssets) = previewUserPosition(
            user,
            kind,
            pool,
            shareKey,
            token
        );
        if (totalAssets == 0) return 0;

        uint256 target = pctBps >= 10_000 ? type(uint256).max : (deployedAssets * pctBps) / 10_000;
        if (target == 0) target = totalAssets;

        PoolRef[] memory refs = new PoolRef[](1);
        refs[0] = PoolRef({kind: kind, pool: pool, shareKey: shareKey});
        rescuedOut = _withdrawMultiPoolMem(user, token, refs, target, unwrapEth, true);
    }

    /**
     * @notice Trustless self-withdraw escape hatch for user directly from MetaMask.
     */
    function userWithdrawMultiPool(
        address token,
        PoolRef[] calldata poolRefs,
        uint256 amountOrMax,
        bool unwrapEth
    ) external nonReentrant returns (uint256 totalOut) {
        totalOut = _withdrawMultiPool(msg.sender, token, poolRefs, amountOrMax, unwrapEth, false);
    }

    function previewUserPosition(
        address user,
        PoolKind kind,
        address pool,
        address shareKey,
        address token
    ) public view returns (uint256 standbyAssets, uint256 deployedAssets, uint256 totalAssets) {
        standbyAssets = standbyBalance[user][token];
        if (pool != address(0)) {
            address key = shareKey == address(0) ? pool : shareKey;
            uint256 uShares = poolShares[user][pool][key];
            uint256 tShares = totalPoolShares[pool][key];
            if (uShares > 0 && tShares > 0) {
                uint256 vaultUnderlying = _getVaultPoolUnderlying(kind, pool, key);
                deployedAssets = (uShares * vaultUnderlying) / tShares;
            }
        }
        totalAssets = standbyAssets + deployedAssets;
    }

    function _getVaultPoolUnderlying(
        PoolKind kind,
        address pool,
        address shareKey
    ) internal view returns (uint256) {
        if (kind == PoolKind.AAVE_V3) {
            return IERC20(shareKey).balanceOf(address(this));
        }
        return IGuardedYieldPoolV2(pool).previewRedeem(address(this));
    }

    function _supplyToPool(
        address user,
        PoolKind kind,
        address pool,
        address token,
        address shareKey,
        uint256 amount
    ) internal {
        if (!whitelistedPools[pool]) revert PoolNotWhitelisted();
        address key = kind == PoolKind.AAVE_V3 ? shareKey : pool;
        if (key == address(0)) revert ZeroAddress();

        uint256 beforeBal = _getVaultPoolUnderlying(kind, pool, key);
        IERC20(token).forceApprove(pool, amount);
        if (kind == PoolKind.AAVE_V3) {
            IAaveV3PoolV2(pool).supply(token, amount, address(this), 0);
        } else {
            IGuardedYieldPoolV2(pool).deposit(amount);
        }
        IERC20(token).forceApprove(pool, 0);
        uint256 afterBal = _getVaultPoolUnderlying(kind, pool, key);

        uint256 mintedAssets = afterBal > beforeBal ? afterBal - beforeBal : amount;
        uint256 tShares = totalPoolShares[pool][key];
        uint256 sharesToMint = (tShares == 0 || beforeBal == 0)
            ? mintedAssets
            : (mintedAssets * tShares) / beforeBal;
        if (sharesToMint == 0) sharesToMint = mintedAssets;

        poolShares[user][pool][key] += sharesToMint;
        totalPoolShares[pool][key] = tShares + sharesToMint;

        emit AutopilotDeployed(user, pool, token, key, amount, sharesToMint);
    }

    function _withdrawSinglePool(
        address user,
        address token,
        PoolRef memory ref,
        uint256 remaining,
        address recipient
    ) internal returns (uint256 pulled) {
        if (remaining == 0 || ref.pool == address(0)) return 0;

        address key = ref.kind == PoolKind.AAVE_V3 ? ref.shareKey : ref.pool;
        if (key == address(0)) return 0;

        uint256 uShares = poolShares[user][ref.pool][key];
        uint256 tShares = totalPoolShares[ref.pool][key];
        if (uShares == 0 || tShares == 0) return 0;

        uint256 vaultUnderlying = _getVaultPoolUnderlying(ref.kind, ref.pool, key);
        uint256 userAssets = (uShares * vaultUnderlying) / tShares;
        if (userAssets == 0) return 0;

        uint256 sharesToBurn = uShares;
        uint256 assetsToPull = userAssets;
        if (remaining != type(uint256).max && remaining < userAssets) {
            sharesToBurn = (remaining * tShares + vaultUnderlying - 1) / vaultUnderlying;
            if (sharesToBurn > uShares) sharesToBurn = uShares;
            assetsToPull = (sharesToBurn * vaultUnderlying) / tShares;
        }

        poolShares[user][ref.pool][key] = uShares - sharesToBurn;
        totalPoolShares[ref.pool][key] = tShares - sharesToBurn;

        if (ref.kind == PoolKind.AAVE_V3) {
            pulled = IAaveV3PoolV2(ref.pool).withdraw(token, assetsToPull, recipient);
        } else {
            uint256 balBefore = IERC20(token).balanceOf(address(this));
            if (assetsToPull <= IGuardedYieldPoolV2(ref.pool).availableLiquidity()) {
                IGuardedYieldPoolV2(ref.pool).withdraw(assetsToPull);
            } else {
                IGuardedYieldPoolV2(ref.pool).emergencyWithdraw();
            }
            pulled = IERC20(token).balanceOf(address(this)) - balBefore;
            if (recipient != address(this) && pulled > 0) {
                IERC20(token).safeTransfer(recipient, pulled);
            }
        }
    }

    function _withdrawMultiPool(
        address user,
        address token,
        PoolRef[] calldata poolRefs,
        uint256 amountOrMax,
        bool unwrapEth,
        bool byGuardian
    ) internal returns (uint256) {
        PoolRef[] memory refs = new PoolRef[](poolRefs.length);
        for (uint256 i = 0; i < poolRefs.length; i++) {
            refs[i] = poolRefs[i];
        }
        return _withdrawMultiPoolMem(user, token, refs, amountOrMax, unwrapEth, byGuardian);
    }

    function _withdrawMultiPoolMem(
        address user,
        address token,
        PoolRef[] memory poolRefs,
        uint256 amountOrMax,
        bool unwrapEth,
        bool byGuardian
    ) internal returns (uint256 totalOut) {
        if (user == address(0) || token == address(0)) revert ZeroAddress();
        if (amountOrMax == 0) revert ZeroAmount();

        uint256 remaining = amountOrMax;
        uint256 vaultCashOut = 0;

        uint256 sBal = standbyBalance[user][token];
        if (sBal > 0) {
            uint256 takeStandby = (remaining == type(uint256).max || remaining >= sBal)
                ? sBal
                : remaining;
            standbyBalance[user][token] = sBal - takeStandby;
            vaultCashOut += takeStandby;
            totalOut += takeStandby;
            if (remaining != type(uint256).max) {
                remaining -= takeStandby;
            }
        }

        bool doUnwrap = unwrapEth && token == address(weth);
        address recipient = doUnwrap ? address(this) : user;
        for (uint256 i = 0; i < poolRefs.length && remaining > 0; i++) {
            uint256 pulled = _withdrawSinglePool(user, token, poolRefs[i], remaining, recipient);
            if (remaining != type(uint256).max) {
                remaining = pulled >= remaining ? 0 : remaining - pulled;
            }
            totalOut += pulled;
            if (doUnwrap) {
                vaultCashOut += pulled;
            }
        }

        if (totalOut == 0) return 0;

        if (doUnwrap && vaultCashOut > 0) {
            weth.withdraw(vaultCashOut);
            (bool ok, ) = payable(user).call{value: vaultCashOut}("");
            if (!ok) revert EthTransferFailed();
        } else if (vaultCashOut > 0) {
            IERC20(token).safeTransfer(user, vaultCashOut);
        }

        emit AutopilotWithdrawn(user, token, totalOut, doUnwrap, byGuardian);
    }
}
