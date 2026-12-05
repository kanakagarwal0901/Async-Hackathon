import {
  Address,
  Hex,
  createPublicClient,
  createWalletClient,
  formatUnits,
  http,
  maxUint256,
  parseAbi,
  parseUnits,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { PoolSnapshot } from "./anomalyDetector.js";
import { PROTOCOL_REGISTRIES } from "./poolDiscovery.js";

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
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
   * Stakes real testnet assets into the dynamically selected Aave V3 Sepolia pool.
   */
  public async stakeInPoolOnChain(
    pool: PoolSnapshot,
    humanAmount = 500
  ): Promise<StakeExecutionResult> {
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
   * Executes a real on-chain withdraw() on Aave V3 Sepolia to exit a staked position.
   */
  public async withdrawFromPoolOnChain(
    pool: PoolSnapshot,
    reason = "Monitor-triggered exit"
  ): Promise<WithdrawExecutionResult> {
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

    const amountHuman = Number(formatUnits(stakedBalRaw, decimals));
    const withdrawTxHash = await walletClient.writeContract({
      address: pool.address as Address,
      abi: AAVE_POOL_ABI,
      functionName: "withdraw",
      args: [pool.tokenAddress as Address, maxUint256, account.address],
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
      detail: `${reason}: Withdrew ${amountHuman.toFixed(4)} ${pool.symbol} from live ${pool.poolName}.`,
    };
  }
}
