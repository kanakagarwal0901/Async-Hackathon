import {
  Address,
  Hex,
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  formatUnits,
  http,
  maxUint256,
  parseAbi,
  parseUnits,
  toHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { PoolSnapshot } from "./anomalyDetector.js";
import { getTreasuryAddress, PROTOCOL_REGISTRIES } from "./poolDiscovery.js";

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transferFrom(address from, address to, uint256 amount) returns (bool)",
]);

const AAVE_FAUCET_ABI = parseAbi([
  "function mint(address token, address to, uint256 amount) returns (uint256)",
]);

const AAVE_POOL_ABI = parseAbi([
  "function supply(address asset, uint256 amount, address onBehalfOf, uint16 referralCode)",
  "function withdraw(address asset, uint256 amount, address to) returns (uint256)",
]);

const WETH_GATEWAY_ABI = parseAbi([
  "function depositETH(address pool, address onBehalfOf, uint16 referralCode) payable",
]);

const GUARDED_POOL_ABI = parseAbi([
  "function deposit(uint256 assets) returns (uint256 shares)",
  "function depositFor(uint256 assets, address receiver) returns (uint256 shares)",
  "function withdraw(uint256 assets) returns (uint256 sharesBurned)",
  "function emergencyWithdraw() returns (uint256 rescuedAssets)",
  "function previewRedeem(address account) view returns (uint256)",
  "function availableLiquidity() view returns (uint256)",
  "function borrowedAssets() view returns (uint256)",
  "function simulateExploitDrain(uint256 drainBps, address sink)",
  "function clearSimulatedDebt()",
]);

const MOCK_USDC_ABI = parseAbi([
  "function faucet(address to, uint256 amount)",
]);

export interface StakeExecutionResult {
  onChain: boolean;
  poolId: string;
  poolName: string;
  protocol: string;
  symbol: string;
  amountStaked: number;
  updatedStakedBalance: number;
  faucetTxHash?: Hex;
  approveTxHash?: Hex;
  supplyTxHash?: Hex;
  etherscanUrl?: string;
  detail: string;
}

export interface CallerTxRequest {
  step: "FAUCET" | "APPROVE" | "SUPPLY" | "ENABLE_AUTO_EXIT" | "WITHDRAW";
  label: string;
  to: Address;
  data: Hex;
  valueHex: Hex;
}

export interface WithdrawExecutionResult {
  onChain: boolean;
  withdrew: boolean;
  poolId: string;
  poolName: string;
  symbol: string;
  amountWithdrawn: number;
  withdrawTxHash?: Hex;
  etherscanUrl?: string;
  detail: string;
}

export class RealPoolStaker {
  private getSigner() {
    const rawKey = (process.env.SEPOLIA_PRIVATE_KEY || "").trim();
    if (!rawKey) {
      throw new Error("SEPOLIA_PRIVATE_KEY is required in agent/.env to stake or withdraw on-chain.");
    }
    const key = (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as Hex;
    const account = privateKeyToAccount(key);
    const rpcUrl =
      process.env.SEPOLIA_RPC_URL?.trim() || "https://ethereum-sepolia-rpc.publicnode.com";
    const publicClient = createPublicClient({
      chain: sepolia,
      transport: http(rpcUrl, { timeout: 30_000 }),
    });
    const walletClient = createWalletClient({
      account,
      chain: sepolia,
      transport: http(rpcUrl, { timeout: 30_000 }),
    });
    return { account, publicClient, walletClient };
  }

  public isConfigured(): boolean {
    return Boolean((process.env.SEPOLIA_PRIVATE_KEY || "").trim());
  }

  /**
   * Stakes real testnet assets into the dynamically selected Sepolia pool (Aave V3 or GuardedYieldPool).
   */
  public async stakeInPoolOnChain(
    pool: PoolSnapshot,
    humanAmount = 500
  ): Promise<StakeExecutionResult> {
    if (pool.protocol === "GuardedYieldPool" && pool.tokenAddress) {
      const { account, publicClient, walletClient } = this.getSigner();
      const decimals = pool.decimals ?? 6;
      const poolAddress = pool.address as Address;
      const tokenAddress = pool.tokenAddress as Address;
      const rawAmount = parseUnits(humanAmount.toString(), decimals);

      const walletBal = await publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [account.address],
      });
      let faucetTxHash: Hex | undefined;
      if (walletBal < rawAmount) {
        const shortfall = rawAmount - walletBal;
        faucetTxHash = await walletClient.writeContract({
          address: tokenAddress,
          abi: MOCK_USDC_ABI,
          functionName: "faucet",
          args: [account.address, shortfall],
          account,
          chain: sepolia,
        });
        await publicClient.waitForTransactionReceipt({ hash: faucetTxHash });
      }
      const allowance = await publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [account.address, poolAddress],
      });
      let approveTxHash: Hex | undefined;
      if (allowance < rawAmount) {
        approveTxHash = await walletClient.writeContract({
          address: tokenAddress,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [poolAddress, rawAmount],
          account,
          chain: sepolia,
        });
        await publicClient.waitForTransactionReceipt({ hash: approveTxHash });
      }
      const supplyTxHash = await walletClient.writeContract({
        address: poolAddress,
        abi: GUARDED_POOL_ABI,
        functionName: "deposit",
        args: [rawAmount],
        account,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: supplyTxHash });
      const newRedeem = await publicClient.readContract({
        address: poolAddress,
        abi: GUARDED_POOL_ABI,
        functionName: "previewRedeem",
        args: [account.address],
      });
      return {
        onChain: true,
        poolId: pool.poolId,
        poolName: pool.poolName,
        protocol: pool.protocol,
        symbol: pool.symbol ?? "mUSDC",
        amountStaked: humanAmount,
        updatedStakedBalance: Number(formatUnits(newRedeem, decimals)),
        faucetTxHash,
        approveTxHash,
        supplyTxHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${supplyTxHash}`,
        detail: `Deposited ${humanAmount} ${pool.symbol} into ${pool.poolName} on Sepolia.`,
      };
    }

    if (pool.protocol !== "Aave V3" || !pool.tokenAddress || !pool.aTokenAddress) {
      throw new Error(
        `Pool ${pool.poolName} is on ${pool.protocol ?? pool.chain} and requires manual bridge/gas funding.`
      );
    }

    const { account, publicClient, walletClient } = this.getSigner();
    const decimals = pool.decimals ?? 18;
    const poolAddress = pool.address as Address;
    const tokenAddress = pool.tokenAddress as Address;
    const aTokenAddress = pool.aTokenAddress as Address;

    // For WETH, use real Sepolia ETH via WrappedTokenGatewayV3 if a small ETH amount is requested
    if (pool.symbol === "WETH" && humanAmount <= 0.05) {
      const weiAmount = parseUnits(humanAmount.toString(), 18);
      const supplyTxHash = await walletClient.writeContract({
        address: PROTOCOL_REGISTRIES.aaveV3Sepolia.wethGateway,
        abi: WETH_GATEWAY_ABI,
        functionName: "depositETH",
        args: [poolAddress, account.address, 0],
        value: weiAmount,
        account,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: supplyTxHash });
      const newBal = await publicClient.readContract({
        address: aTokenAddress,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [account.address],
      });
      return {
        onChain: true,
        poolId: pool.poolId,
        poolName: pool.poolName,
        protocol: pool.protocol,
        symbol: pool.symbol,
        amountStaked: humanAmount,
        updatedStakedBalance: Number(formatUnits(newBal, decimals)),
        supplyTxHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${supplyTxHash}`,
        detail: `Deposited ${humanAmount} ETH into live ${pool.poolName} via WrappedTokenGatewayV3.`,
      };
    }

    const rawAmount = parseUnits(humanAmount.toString(), decimals);
    const walletBal = await publicClient.readContract({
      address: tokenAddress,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [account.address],
    });

    let faucetTxHash: Hex | undefined;
    if (walletBal < rawAmount) {
      const shortfall = rawAmount - walletBal;
      faucetTxHash = await walletClient.writeContract({
        address: PROTOCOL_REGISTRIES.aaveV3Sepolia.faucet,
        abi: AAVE_FAUCET_ABI,
        functionName: "mint",
        args: [tokenAddress, account.address, shortfall],
        account,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: faucetTxHash });
    }

    const allowance = await publicClient.readContract({
      address: tokenAddress,
      abi: ERC20_ABI,
      functionName: "allowance",
      args: [account.address, poolAddress],
    });

    let approveTxHash: Hex | undefined;
    if (allowance < rawAmount) {
      approveTxHash = await walletClient.writeContract({
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [poolAddress, rawAmount],
        account,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: approveTxHash });
    }

    const supplyTxHash = await walletClient.writeContract({
      address: poolAddress,
      abi: AAVE_POOL_ABI,
      functionName: "supply",
      args: [tokenAddress, rawAmount, account.address, 0],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: supplyTxHash });

    const newATokenBal = await publicClient.readContract({
      address: aTokenAddress,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [account.address],
    });

    return {
      onChain: true,
      poolId: pool.poolId,
      poolName: pool.poolName,
      protocol: pool.protocol,
      symbol: pool.symbol ?? "TOKEN",
      amountStaked: humanAmount,
      updatedStakedBalance: Number(formatUnits(newATokenBal, decimals)),
      faucetTxHash,
      approveTxHash,
      supplyTxHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${supplyTxHash}`,
      detail: `Staked ${humanAmount} ${pool.symbol} into live ${pool.poolName} on Sepolia (Pool.supply).`,
    };
  }

  /**
   * Executes a real on-chain withdraw() on Aave V3 or GuardedYieldPool (partial 50%, exact amount, or full 100%).
   */
  public async withdrawFromPoolOnChain(
    pool: PoolSnapshot,
    reason = "Monitor-triggered exit",
    withdrawPct: 50 | 100 = 100,
    exactAssetAmount?: number
  ): Promise<WithdrawExecutionResult> {
    if (pool.protocol === "GuardedYieldPool") {
      const { account, publicClient, walletClient } = this.getSigner();
      const decimals = pool.decimals ?? 6;
      const poolAddress = pool.address as Address;
      const [redeemableRaw, availRaw] = await Promise.all([
        publicClient.readContract({
          address: poolAddress,
          abi: GUARDED_POOL_ABI,
          functionName: "previewRedeem",
          args: [account.address],
        }),
        publicClient.readContract({
          address: poolAddress,
          abi: GUARDED_POOL_ABI,
          functionName: "availableLiquidity",
        }),
      ]);
      if (redeemableRaw === 0n) {
        return {
          onChain: true,
          withdrew: false,
          poolId: pool.poolId,
          poolName: pool.poolName,
          symbol: pool.symbol ?? "mUSDC",
          amountWithdrawn: 0,
          detail: `Held 0 shares in ${pool.poolName}; nothing to withdraw.`,
        };
      }
      const hasExact =
        exactAssetAmount !== undefined &&
        Number.isFinite(exactAssetAmount) &&
        exactAssetAmount > 0;
      const requestedRaw = hasExact
        ? parseUnits(exactAssetAmount.toFixed(decimals), decimals)
        : 0n;
      const isPartialExact = hasExact && requestedRaw > 0n && requestedRaw < redeemableRaw;
      const targetRaw = isPartialExact
        ? requestedRaw
        : withdrawPct >= 100
          ? redeemableRaw
          : (redeemableRaw * BigInt(withdrawPct)) / 100n;
      const canNormalWithdraw =
        targetRaw > 0n && targetRaw <= availRaw && (isPartialExact || withdrawPct < 100);
      const expectedRaw = targetRaw <= availRaw ? targetRaw : availRaw;
      const expectedHuman = Number(formatUnits(expectedRaw, decimals));
      const withdrawTxHash = canNormalWithdraw
        ? await walletClient.writeContract({
            address: poolAddress,
            abi: GUARDED_POOL_ABI,
            functionName: "withdraw",
            args: [targetRaw],
            account,
            chain: sepolia,
          })
        : await walletClient.writeContract({
            address: poolAddress,
            abi: GUARDED_POOL_ABI,
            functionName: "emergencyWithdraw",
            account,
            chain: sepolia,
          });
      await publicClient.waitForTransactionReceipt({ hash: withdrawTxHash });
      return {
        onChain: true,
        withdrew: true,
        poolId: pool.poolId,
        poolName: pool.poolName,
        symbol: pool.symbol ?? "mUSDC",
        amountWithdrawn: expectedHuman,
        withdrawTxHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${withdrawTxHash}`,
        detail: `${reason}${isPartialExact ? "" : ` (${withdrawPct}%)`}: Withdrew ${expectedHuman.toFixed(4)} ${pool.symbol} from live ${pool.poolName}.`,
      };
    }

    if (pool.protocol !== "Aave V3" || !pool.tokenAddress || !pool.aTokenAddress) {
      return {
        onChain: false,
        withdrew: false,
        poolId: pool.poolId,
        poolName: pool.poolName,
        symbol: pool.symbol ?? "",
        amountWithdrawn: 0,
        detail: `No on-chain withdraw adapter active for ${pool.protocol ?? pool.chain}.`,
      };
    }

    const { account, publicClient, walletClient } = this.getSigner();
    const decimals = pool.decimals ?? 18;
    const stakedBalRaw = await publicClient.readContract({
      address: pool.aTokenAddress as Address,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [account.address],
    });

    if (stakedBalRaw === 0n) {
      return {
        onChain: true,
        withdrew: false,
        poolId: pool.poolId,
        poolName: pool.poolName,
        symbol: pool.symbol ?? "",
        amountWithdrawn: 0,
        detail: `Held 0 ${pool.symbol} aTokens in ${pool.poolName}; nothing to withdraw.`,
      };
    }

    const hasExact =
      exactAssetAmount !== undefined &&
      Number.isFinite(exactAssetAmount) &&
      exactAssetAmount > 0;
    const requestedRaw = hasExact
      ? parseUnits(exactAssetAmount.toFixed(decimals), decimals)
      : 0n;
    const isPartialExact = hasExact && requestedRaw > 0n && requestedRaw < stakedBalRaw;
    const rawTarget = isPartialExact
      ? requestedRaw
      : withdrawPct >= 100
        ? maxUint256
        : (stakedBalRaw * BigInt(withdrawPct)) / 100n;
    const expectedHuman = isPartialExact
      ? Number(formatUnits(requestedRaw, decimals))
      : withdrawPct >= 100
        ? Number(formatUnits(stakedBalRaw, decimals))
        : Number(formatUnits(rawTarget, decimals));

    const withdrawTxHash = await walletClient.writeContract({
      address: pool.address as Address,
      abi: AAVE_POOL_ABI,
      functionName: "withdraw",
      args: [pool.tokenAddress as Address, rawTarget, account.address],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: withdrawTxHash });

    return {
      onChain: true,
      withdrew: true,
      poolId: pool.poolId,
      poolName: pool.poolName,
      symbol: pool.symbol ?? "",
      amountWithdrawn: expectedHuman,
      withdrawTxHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${withdrawTxHash}`,
      detail: `${reason} (${withdrawPct}%): Withdrew ${expectedHuman.toFixed(4)} ${pool.symbol} from live ${pool.poolName}.`,
    };
  }

  public getRelayerAddress(): Address | null {
    const rawKey = (process.env.SEPOLIA_PRIVATE_KEY || "").trim();
    if (!rawKey) return null;
    try {
      const key = (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as Hex;
      return privateKeyToAccount(key).address;
    } catch {
      return null;
    }
  }

  private getPublicClient() {
    const rpcUrl =
      process.env.SEPOLIA_RPC_URL?.trim() || "https://ethereum-sepolia-rpc.publicnode.com";
    return createPublicClient({ chain: sepolia, transport: http(rpcUrl, { timeout: 20_000 }) });
  }

  /**
   * Builds unsigned Sepolia transactions so ANY calling user wallet (MetaMask / EOA)
   * can mint testnet reserve tokens if short, approve Pool, stake directly, and optionally
   * grant autonomous emergency-exit allowance to the agent monitor relayer.
   */
  public async prepareStakeForCaller(
    pool: PoolSnapshot,
    callerAddress: Address,
    humanAmount = 250,
    enableAutoExitGuard = true
  ): Promise<{
    chainId: number;
    callerAddress: Address;
    relayerAddress: Address | null;
    poolId: string;
    poolName: string;
    symbol: string;
    amountStaked: number;
    txRequests: CallerTxRequest[];
  }> {
    if (pool.protocol !== "Aave V3" || !pool.tokenAddress || !pool.aTokenAddress) {
      throw new Error(
        `Pool ${pool.poolName} (${pool.protocol ?? pool.chain}) does not support Sepolia direct staking.`
      );
    }

    const publicClient = this.getPublicClient();
    const decimals = pool.decimals ?? 18;
    const poolAddress = pool.address as Address;
    const tokenAddress = pool.tokenAddress as Address;
    const aTokenAddress = pool.aTokenAddress as Address;
    const relayerAddress = this.getRelayerAddress();
    const txRequests: CallerTxRequest[] = [];

    if (pool.symbol === "WETH" && humanAmount <= 0.05) {
      const weiAmount = parseUnits(humanAmount.toString(), 18);
      txRequests.push({
        step: "SUPPLY",
        label: `Deposit ${humanAmount} ETH into ${pool.poolName} for ${callerAddress}`,
        to: PROTOCOL_REGISTRIES.aaveV3Sepolia.wethGateway,
        data: encodeFunctionData({
          abi: WETH_GATEWAY_ABI,
          functionName: "depositETH",
          args: [poolAddress, callerAddress, 0],
        }),
        valueHex: toHex(weiAmount),
      });
    } else {
      const rawAmount = parseUnits(humanAmount.toString(), decimals);
      const [walletBal, allowance] = await Promise.all([
        publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [callerAddress],
        }),
        publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_ABI,
          functionName: "allowance",
          args: [callerAddress, poolAddress],
        }),
      ]);

      if (walletBal < rawAmount) {
        const shortfall = rawAmount - walletBal;
        txRequests.push({
          step: "FAUCET",
          label: `Mint testnet ${pool.symbol} from Aave Faucet to ${callerAddress.slice(0, 6)}...${callerAddress.slice(-4)}`,
          to: PROTOCOL_REGISTRIES.aaveV3Sepolia.faucet,
          data: encodeFunctionData({
            abi: AAVE_FAUCET_ABI,
            functionName: "mint",
            args: [tokenAddress, callerAddress, shortfall],
          }),
          valueHex: "0x0",
        });
      }

      if (allowance < rawAmount) {
        txRequests.push({
          step: "APPROVE",
          label: `Approve Aave V3 Pool to spend ${humanAmount} ${pool.symbol}`,
          to: tokenAddress,
          data: encodeFunctionData({
            abi: ERC20_ABI,
            functionName: "approve",
            args: [poolAddress, rawAmount],
          }),
          valueHex: "0x0",
        });
      }

      txRequests.push({
        step: "SUPPLY",
        label: `Supply ${humanAmount} ${pool.symbol} to ${pool.poolName} as ${callerAddress.slice(0, 6)}...${callerAddress.slice(-4)}`,
        to: poolAddress,
        data: encodeFunctionData({
          abi: AAVE_POOL_ABI,
          functionName: "supply",
          args: [tokenAddress, rawAmount, callerAddress, 0],
        }),
        valueHex: "0x0",
      });
    }

    if (enableAutoExitGuard && relayerAddress) {
      const aAllowance = await publicClient.readContract({
        address: aTokenAddress,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [callerAddress, relayerAddress],
      });
      if (aAllowance === 0n) {
        txRequests.push({
          step: "ENABLE_AUTO_EXIT",
          label: `Authorize SentinelYield monitor (${relayerAddress.slice(0, 6)}...${relayerAddress.slice(-4)}) for emergency aToken exit`,
          to: aTokenAddress,
          data: encodeFunctionData({
            abi: ERC20_ABI,
            functionName: "approve",
            args: [relayerAddress, maxUint256],
          }),
          valueHex: "0x0",
        });
      }
    }

    return {
      chainId: sepolia.id,
      callerAddress,
      relayerAddress,
      poolId: pool.poolId,
      poolName: pool.poolName,
      symbol: pool.symbol ?? "TOKEN",
      amountStaked: humanAmount,
      txRequests,
    };
  }

  /**
   * Builds unsigned Sepolia withdraw/emergencyWithdraw calldata so ANY calling user wallet
   * can exit direct positions on Aave V3 or GuardedYieldPool on-chain.
   */
  public async prepareWithdrawForCaller(
    pool: PoolSnapshot,
    callerAddress: Address,
    requestedAmount?: number
  ): Promise<{
    chainId: number;
    callerAddress: Address;
    poolId: string;
    poolName: string;
    symbol: string;
    stakedAmount: number;
    txRequest: CallerTxRequest | null;
  }> {
    const publicClient = this.getPublicClient();
    const decimals = pool.decimals ?? 18;

    if (pool.protocol === "GuardedYieldPool") {
      const poolAddress = pool.address as Address;
      const [redeemableRaw, availRaw] = await Promise.all([
        publicClient.readContract({
          address: poolAddress,
          abi: GUARDED_POOL_ABI,
          functionName: "previewRedeem",
          args: [callerAddress],
        }),
        publicClient.readContract({
          address: poolAddress,
          abi: GUARDED_POOL_ABI,
          functionName: "availableLiquidity",
        }),
      ]);
      const stakedAmount = Number(formatUnits(redeemableRaw, decimals));
      if (redeemableRaw === 0n) {
        return {
          chainId: sepolia.id,
          callerAddress,
          poolId: pool.poolId,
          poolName: pool.poolName,
          symbol: pool.symbol ?? "mUSDC",
          stakedAmount: 0,
          txRequest: null,
        };
      }
      const hasExact =
        requestedAmount !== undefined &&
        Number.isFinite(requestedAmount) &&
        requestedAmount > 0;
      const reqRaw = hasExact ? parseUnits(requestedAmount.toFixed(decimals), decimals) : 0n;
      const isPartial = hasExact && reqRaw > 0n && reqRaw < redeemableRaw && reqRaw <= availRaw;
      const payoutRaw = isPartial ? reqRaw : redeemableRaw <= availRaw ? redeemableRaw : availRaw;
      const payoutHuman = Number(formatUnits(payoutRaw, decimals));

      return {
        chainId: sepolia.id,
        callerAddress,
        poolId: pool.poolId,
        poolName: pool.poolName,
        symbol: pool.symbol ?? "mUSDC",
        stakedAmount: payoutHuman,
        txRequest: {
          step: "WITHDRAW",
          label: `Withdraw ${payoutHuman.toFixed(4)} ${pool.symbol} from ${pool.poolName} to ${callerAddress.slice(0, 6)}...${callerAddress.slice(-4)}`,
          to: poolAddress,
          data: isPartial
            ? encodeFunctionData({
                abi: GUARDED_POOL_ABI,
                functionName: "withdraw",
                args: [reqRaw],
              })
            : encodeFunctionData({
                abi: GUARDED_POOL_ABI,
                functionName: "emergencyWithdraw",
              }),
          valueHex: "0x0",
        },
      };
    }

    if (pool.protocol !== "Aave V3" || !pool.tokenAddress || !pool.aTokenAddress) {
      throw new Error(`Withdraw preparation unsupported for ${pool.protocol ?? pool.chain}.`);
    }
    const bal = await publicClient.readContract({
      address: pool.aTokenAddress as Address,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [callerAddress],
    });
    const stakedAmount = Number(formatUnits(bal, decimals));
    if (bal === 0n) {
      return {
        chainId: sepolia.id,
        callerAddress,
        poolId: pool.poolId,
        poolName: pool.poolName,
        symbol: pool.symbol ?? "",
        stakedAmount: 0,
        txRequest: null,
      };
    }
    const hasExact =
      requestedAmount !== undefined &&
      Number.isFinite(requestedAmount) &&
      requestedAmount > 0;
    const reqRaw = hasExact ? parseUnits(requestedAmount.toFixed(decimals), decimals) : 0n;
    const isPartial = hasExact && reqRaw > 0n && reqRaw < bal;
    const withdrawHuman = isPartial ? Number(formatUnits(reqRaw, decimals)) : stakedAmount;

    return {
      chainId: sepolia.id,
      callerAddress,
      poolId: pool.poolId,
      poolName: pool.poolName,
      symbol: pool.symbol ?? "",
      stakedAmount: withdrawHuman,
      txRequest: {
        step: "WITHDRAW",
        label: `Withdraw ${withdrawHuman.toFixed(4)} ${pool.symbol} from ${pool.poolName} to ${callerAddress.slice(0, 6)}...${callerAddress.slice(-4)}`,
        to: pool.address as Address,
        data: encodeFunctionData({
          abi: AAVE_POOL_ABI,
          functionName: "withdraw",
          args: [pool.tokenAddress as Address, isPartial ? reqRaw : maxUint256, callerAddress],
        }),
        valueHex: "0x0",
      },
    };
  }

  /**
   * Autonomous emergency exit for an external caller who approved aToken allowance to the agent relayer.
   * Pulls aTokens via transferFrom and calls Pool.withdraw(..., to = callerAddress).
   */
  public async rescueDelegatedCallerPosition(
    pool: PoolSnapshot,
    callerAddress: Address,
    reason = "Monitor-triggered emergency exit",
    withdrawPct: 50 | 100 = 100,
    exactAssetAmount?: number
  ): Promise<WithdrawExecutionResult> {
    const { account, publicClient, walletClient } = this.getSigner();
    if (callerAddress.toLowerCase() === account.address.toLowerCase()) {
      return this.withdrawFromPoolOnChain(pool, reason, withdrawPct, exactAssetAmount);
    }
    if (pool.protocol !== "Aave V3" || !pool.tokenAddress || !pool.aTokenAddress) {
      return {
        onChain: false,
        withdrew: false,
        poolId: pool.poolId,
        poolName: pool.poolName,
        symbol: pool.symbol ?? "",
        amountWithdrawn: 0,
        detail: `No delegated withdraw adapter for ${pool.protocol ?? pool.chain}.`,
      };
    }

    const decimals = pool.decimals ?? 18;
    const aToken = pool.aTokenAddress as Address;
    const [bal, allowance] = await Promise.all([
      publicClient.readContract({
        address: aToken,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [callerAddress],
      }),
      publicClient.readContract({
        address: aToken,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [callerAddress, account.address],
      }),
    ]);

    const pullAmount = withdrawPct >= 100 ? bal : (bal * BigInt(withdrawPct)) / 100n;
    if (bal === 0n || pullAmount === 0n || allowance < pullAmount) {
      return {
        onChain: true,
        withdrew: false,
        poolId: pool.poolId,
        poolName: pool.poolName,
        symbol: pool.symbol ?? "",
        amountWithdrawn: 0,
        detail:
          bal === 0n
            ? `Caller ${callerAddress} holds 0 staked ${pool.symbol}.`
            : `Caller ${callerAddress} has not enabled autonomous aToken auto-exit allowance yet; alert emitted for manual MetaMask exit.`,
      };
    }

    const transferTx = await walletClient.writeContract({
      address: aToken,
      abi: ERC20_ABI,
      functionName: "transferFrom",
      args: [callerAddress, account.address, pullAmount],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: transferTx });

    const amountHuman = Number(formatUnits(pullAmount, decimals));
    const withdrawTxHash = await walletClient.writeContract({
      address: pool.address as Address,
      abi: AAVE_POOL_ABI,
      functionName: "withdraw",
      args: [
        pool.tokenAddress as Address,
        withdrawPct >= 100 ? maxUint256 : pullAmount,
        callerAddress,
      ],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: withdrawTxHash });

    return {
      onChain: true,
      withdrew: true,
      poolId: pool.poolId,
      poolName: pool.poolName,
      symbol: pool.symbol ?? "",
      amountWithdrawn: amountHuman,
      withdrawTxHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${withdrawTxHash}`,
      detail: `${reason} (${withdrawPct}%): Autonomously rescued ${amountHuman.toFixed(4)} ${pool.symbol} from ${pool.poolName} directly back to caller ${callerAddress}.`,
    };
  }

  /**
   * Executes GuardedYieldPool.simulateExploitDrain(drainBps, treasuryOrSigner) live on Sepolia so judges can
   * witness genuine on-chain TVL collapse triggering Tier 1/2/3 auto-withdrawal.
   */
  public async triggerDemoExploitDrain(
    pool: PoolSnapshot,
    drainBps = 6000
  ): Promise<{
    txHash: Hex;
    etherscanUrl: string;
    drainSink: Address;
    liquidityBefore: number;
    liquidityAfter: number;
    drainedAmount: number;
  }> {
    if (pool.protocol !== "GuardedYieldPool") {
      throw new Error("Live exploit drain test is only supported on GuardedYieldPool testnet contracts.");
    }
    const { account, publicClient, walletClient } = this.getSigner();
    const decimals = pool.decimals ?? 6;
    const poolAddress = pool.address as Address;
    const drainSink = getTreasuryAddress() ?? account.address;

    const beforeRaw = await publicClient.readContract({
      address: poolAddress,
      abi: GUARDED_POOL_ABI,
      functionName: "availableLiquidity",
    });

    const clampedBps = BigInt(Math.max(100, Math.min(9500, Math.round(drainBps))));
    const txHash = await walletClient.writeContract({
      address: poolAddress,
      abi: GUARDED_POOL_ABI,
      functionName: "simulateExploitDrain",
      args: [clampedBps, drainSink],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });

    const afterRaw = await publicClient.readContract({
      address: poolAddress,
      abi: GUARDED_POOL_ABI,
      functionName: "availableLiquidity",
    });

    const liquidityBefore = Number(formatUnits(beforeRaw, decimals));
    const liquidityAfter = Number(formatUnits(afterRaw, decimals));
    return {
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      drainSink,
      liquidityBefore,
      liquidityAfter,
      drainedAmount: Math.max(0, liquidityBefore - liquidityAfter),
    };
  }

  public async clearSimulatedDebt(pool: PoolSnapshot): Promise<Hex | null> {
    if (pool.protocol !== "GuardedYieldPool") return null;
    try {
      const { account, publicClient, walletClient } = this.getSigner();
      const txHash = await walletClient.writeContract({
        address: pool.address as Address,
        abi: GUARDED_POOL_ABI,
        functionName: "clearSimulatedDebt",
        account,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      return txHash;
    } catch {
      return null;
    }
  }

  /**
   * Automatically restores simulated exploit-drained funds from the configured Treasury
   * back into `GuardedYieldPool` (reading on-chain `borrowedAssets()` so even without
   * a client-passed amount, the exact drained total returns from Treasury to the pool)
   * and resets simulated debt back to 0.
   */
  public async restoreDemoPoolLiquidity(
    pool: PoolSnapshot,
    humanAmount?: number
  ): Promise<{
    txHash?: Hex;
    etherscanUrl?: string;
    restoredAmount: number;
    sourceTreasury: Address;
  } | null> {
    if (pool.protocol !== "GuardedYieldPool" || !pool.tokenAddress) {
      return null;
    }
    const { account, publicClient, walletClient } = this.getSigner();
    const decimals = pool.decimals ?? 6;
    const tokenAddr = pool.tokenAddress as Address;
    const poolAddr = pool.address as Address;
    const treasury = getTreasuryAddress() ?? account.address;

    let borrowedRaw = 0n;
    try {
      borrowedRaw = await publicClient.readContract({
        address: poolAddr,
        abi: GUARDED_POOL_ABI,
        functionName: "borrowedAssets",
      });
    } catch {
      borrowedRaw = 0n;
    }

    const reqRaw =
      humanAmount !== undefined && Number.isFinite(humanAmount) && humanAmount > 0
        ? parseUnits(humanAmount.toFixed(decimals), decimals)
        : 0n;
    const rawToRestore = borrowedRaw > reqRaw ? borrowedRaw : reqRaw;

    if (borrowedRaw > 0n) {
      const clearHash = await walletClient.writeContract({
        address: poolAddr,
        abi: GUARDED_POOL_ABI,
        functionName: "clearSimulatedDebt",
        account,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: clearHash });
    }

    if (rawToRestore === 0n) {
      return { restoredAmount: 0, sourceTreasury: treasury };
    }

    const [tBal, tAllow] = await Promise.all([
      publicClient.readContract({
        address: tokenAddr,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [treasury],
      }),
      treasury.toLowerCase() === account.address.toLowerCase()
        ? Promise.resolve(maxUint256)
        : publicClient.readContract({
            address: tokenAddr,
            abi: ERC20_ABI,
            functionName: "allowance",
            args: [treasury, account.address],
          }),
    ]);

    if (tBal < rawToRestore) {
      const needH = Number(formatUnits(rawToRestore, decimals)).toFixed(2);
      const haveH = Number(formatUnits(tBal, decimals)).toFixed(2);
      throw new Error(
        `Treasury (${treasury}) holds only ${haveH} ${pool.symbol}, cannot restore ${needH} ${pool.symbol}.`
      );
    }

    if (treasury.toLowerCase() !== account.address.toLowerCase()) {
      if (tAllow < rawToRestore) {
        throw new Error(
          `Treasury (${treasury}) must approve agent relayer (${account.address}) to return mUSDC during pool restore.`
        );
      }
      const pullHash = await walletClient.writeContract({
        address: tokenAddr,
        abi: ERC20_ABI,
        functionName: "transferFrom",
        args: [treasury, account.address, rawToRestore],
        account,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: pullHash });
    }

    const poolAllow = await publicClient.readContract({
      address: tokenAddr,
      abi: ERC20_ABI,
      functionName: "allowance",
      args: [account.address, poolAddr],
    });
    if (poolAllow < rawToRestore) {
      const appHash = await walletClient.writeContract({
        address: tokenAddr,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [poolAddr, maxUint256],
        account,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: appHash });
    }

    const txHash = await walletClient.writeContract({
      address: poolAddr,
      abi: GUARDED_POOL_ABI,
      functionName: "depositFor",
      args: [rawToRestore, treasury],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });

    return {
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      restoredAmount: Number(formatUnits(rawToRestore, decimals)),
      sourceTreasury: treasury,
    };
  }
}
