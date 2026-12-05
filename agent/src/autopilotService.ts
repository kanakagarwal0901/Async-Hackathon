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
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { AnomalyEvaluation, PoolSnapshot } from "./anomalyDetector.js";
import { getAutopilotVaultAddress, PROTOCOL_REGISTRIES } from "./poolDiscovery.js";

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

const AAVE_FAUCET_ABI = parseAbi([
  "function mint(address token, address to, uint256 amount) returns (uint256)",
]);

const AUTOPILOT_VAULT_ABI = parseAbi([
  "function depositETH() payable",
  "function standbyBalance(address user, address token) view returns (uint256)",
  "function previewUserPosition(address user, address pool, address token, address aToken) view returns (uint256 standbyAssets, uint256 deployedAssets, uint256 totalAssets)",
  "function guardianPullAndDeploy(address user, address token, uint256 amount, address pool, address aToken) returns (uint256)",
  "function guardianDeployStandby(address user, address token, uint256 amount, address pool, address aToken)",
  "function guardianWithdrawToUser(address user, address token, address pool, address aToken, uint256 amountOrMax, bool unwrapEth) returns (uint256)",
  "function guardianEmergencyExitPct(address user, address token, address pool, address aToken, uint256 pctBps, bool unwrapEth) returns (uint256)",
]);

export interface AutopilotTxRequest {
  step: "DEPOSIT_ETH" | "APPROVE_VAULT";
  label: string;
  to: Address;
  data: Hex;
  valueHex: Hex;
}

export interface AutopilotPlan {
  vaultAddress: Address;
  callerAddress: Address;
  requestedSymbol: string;
  resolvedSymbol: string;
  tokenAddress: Address;
  decimals: number;
  amount: number;
  mode: "NATIVE_ETH" | "ERC20";
  strategy: "DEPLOY_TO_BEST_POOL" | "HOLD_IN_SAFE_STANDBY";
  selectedPool: {
    poolId: string;
    poolName: string;
    protocol: string;
    address: string;
    aTokenAddress: string;
    apyBps: number;
    utilizationBps: number;
    rationale: string;
  } | null;
  aiSummary: string;
  txRequests: AutopilotTxRequest[];
}

export class AutopilotService {
  public getVaultAddress(): Address | null {
    return getAutopilotVaultAddress();
  }

  public isConfigured(): boolean {
    return Boolean((process.env.SEPOLIA_PRIVATE_KEY || "").trim() && this.getVaultAddress());
  }

  private getPublicClient() {
    const rpcUrl =
      process.env.SEPOLIA_RPC_URL?.trim() || "https://ethereum-sepolia-rpc.publicnode.com";
    return createPublicClient({ chain: sepolia, transport: http(rpcUrl, { timeout: 30_000 }) });
  }

  private getGuardianClients() {
    const rawKey = (process.env.SEPOLIA_PRIVATE_KEY || "").trim();
    const vaultAddress = this.getVaultAddress();
    if (!rawKey) throw new Error("SEPOLIA_PRIVATE_KEY is required in agent/.env.");
    if (!vaultAddress) throw new Error("SENTINEL_AUTOPILOT_VAULT_ADDRESS is not configured.");
    const key = (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as Hex;
    const account = privateKeyToAccount(key);
    const rpcUrl =
      process.env.SEPOLIA_RPC_URL?.trim() || "https://ethereum-sepolia-rpc.publicnode.com";
    const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl, { timeout: 30_000 }) });
    const walletClient = createWalletClient({ account, chain: sepolia, transport: http(rpcUrl, { timeout: 30_000 }) });
    return { account, vaultAddress, publicClient, walletClient };
  }

  /**
   * Resolves the best safe pool for a user-chosen token symbol (or safe standby if all pools for that token are CRITICAL).
   */
  public selectPoolForToken(
    symbolInput: string,
    pools: PoolSnapshot[],
    evaluations: AnomalyEvaluation[]
  ): {
    canonicalSymbol: string;
    tokenPool: PoolSnapshot;
    bestSafePool: PoolSnapshot | null;
    rationale: string;
  } {
    const norm = symbolInput.trim().toUpperCase();
    const targetSym = norm === "ETH" ? "WETH" : norm;
    const evalMap = new Map(evaluations.map((e) => [e.poolId, e]));

    const matching = pools.filter(
      (p) =>
        p.chain === "sepolia" &&
        p.protocol === "Aave V3" &&
        p.tokenAddress &&
        p.aTokenAddress &&
        (p.symbol || "").toUpperCase() === targetSym
    );

    if (matching.length === 0) {
      throw new Error(`No Sepolia Autopilot vault adapter found for token '${symbolInput}'.`);
    }

    const safeCandidates = matching
      .filter((p) => {
        const ev = evalMap.get(p.poolId);
        return (
          p.isActive !== false &&
          !p.isFrozen &&
          p.availableLiquidity > 0 &&
          !ev?.shouldEmergencyWithdraw &&
          !ev?.blacklisted
        );
      })
      .sort((a, b) => {
        const ea = evalMap.get(a.poolId)?.riskAdjustedScore ?? 0;
        const eb = evalMap.get(b.poolId)?.riskAdjustedScore ?? 0;
        if (eb !== ea) return eb - ea;
        return b.apyBps - a.apyBps;
      });

    const bestSafePool = safeCandidates[0] ?? null;
    const tokenPool = bestSafePool ?? matching[0];
    const topEv = evalMap.get(tokenPool.poolId);
    const rationale = bestSafePool
      ? `AI selected ${bestSafePool.poolName} (${(bestSafePool.apyBps / 100).toFixed(2)}% APY, ${(bestSafePool.utilizationBps / 100).toFixed(0)}% utilized) — passed all 5 anomaly guards.`
      : `All live pools for ${targetSym} currently triggered safety guards (${topEv?.reason ?? "high risk"}). Holding securely in Protected Vault Standby until safe pool opens.`;

    return { canonicalSymbol: targetSym, tokenPool, bestSafePool, rationale };
  }

  public async prepareInvest(params: {
    callerAddress: Address;
    symbol: string;
    amount: number;
    pools: PoolSnapshot[];
    evaluations: AnomalyEvaluation[];
  }): Promise<AutopilotPlan> {
    const vaultAddress = this.getVaultAddress();
    if (!vaultAddress) throw new Error("SENTINEL_AUTOPILOT_VAULT_ADDRESS is not configured.");

    const { callerAddress, symbol, amount, pools, evaluations } = params;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Enter an investment amount greater than 0.");
    }

    const { canonicalSymbol, tokenPool, bestSafePool, rationale } = this.selectPoolForToken(
      symbol,
      pools,
      evaluations
    );
    const publicClient = this.getPublicClient();
    const tokenAddress = tokenPool.tokenAddress as Address;
    const decimals = tokenPool.decimals ?? 18;
    const rawAmount = parseUnits(amount.toString(), decimals);

    const [erc20Bal, erc20Allowance, nativeEthBal] = await Promise.all([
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
        args: [callerAddress, vaultAddress],
      }),
      publicClient.getBalance({ address: callerAddress }),
    ]);

    const reqUpper = symbol.trim().toUpperCase();
    const useNativeEth =
      reqUpper === "ETH" || (canonicalSymbol === "WETH" && erc20Bal < rawAmount && nativeEthBal >= rawAmount);

    const txRequests: AutopilotTxRequest[] = [];
    let mode: "NATIVE_ETH" | "ERC20" = "ERC20";

    if (useNativeEth) {
      if (nativeEthBal < rawAmount) {
        const haveEth = Number(formatUnits(nativeEthBal, 18)).toFixed(4);
        throw new Error(`Insufficient ETH in MetaMask (have ${haveEth} ETH, need ${amount} ETH).`);
      }
      mode = "NATIVE_ETH";
      txRequests.push({
        step: "DEPOSIT_ETH",
        label: `Deposit ${amount} ETH into SentinelYield AI Autopilot`,
        to: vaultAddress,
        data: encodeFunctionData({
          abi: AUTOPILOT_VAULT_ABI,
          functionName: "depositETH",
        }),
        valueHex: toHex(rawAmount),
      });
    } else {
      if (erc20Bal < rawAmount) {
        const have = Number(formatUnits(erc20Bal, decimals)).toFixed(4);
        throw new Error(
          `Insufficient ${canonicalSymbol} in MetaMask (have ${have} ${canonicalSymbol}, need ${amount} ${canonicalSymbol}).`
        );
      }
      mode = "ERC20";
      if (erc20Allowance < rawAmount) {
        txRequests.push({
          step: "APPROVE_VAULT",
          label: `Authorize SentinelYield Autopilot Vault for ${amount} ${canonicalSymbol}`,
          to: tokenAddress,
          data: encodeFunctionData({
            abi: ERC20_ABI,
            functionName: "approve",
            args: [vaultAddress, rawAmount],
          }),
          valueHex: "0x0",
        });
      }
    }

    return {
      vaultAddress,
      callerAddress,
      requestedSymbol: reqUpper,
      resolvedSymbol: canonicalSymbol,
      tokenAddress,
      decimals,
      amount,
      mode,
      strategy: bestSafePool ? "DEPLOY_TO_BEST_POOL" : "HOLD_IN_SAFE_STANDBY",
      selectedPool: bestSafePool
        ? {
            poolId: bestSafePool.poolId,
            poolName: bestSafePool.poolName,
            protocol: bestSafePool.protocol ?? "Aave V3",
            address: bestSafePool.address,
            aTokenAddress: bestSafePool.aTokenAddress!,
            apyBps: bestSafePool.apyBps,
            utilizationBps: bestSafePool.utilizationBps,
            rationale,
          }
        : null,
      aiSummary: rationale,
      txRequests,
    };
  }

  public async executeInvest(params: {
    callerAddress: Address;
    symbol: string;
    amount: number;
    mode?: "NATIVE_ETH" | "ERC20";
    pools: PoolSnapshot[];
    evaluations: AnomalyEvaluation[];
  }): Promise<{
    txHash?: Hex;
    etherscanUrl?: string;
    strategy: "DEPLOY_TO_BEST_POOL" | "HOLD_IN_SAFE_STANDBY";
    poolId: string;
    poolName: string;
    symbol: string;
    amount: number;
    detail: string;
  }> {
    const { account, vaultAddress, publicClient, walletClient } = this.getGuardianClients();
    const { callerAddress, symbol, amount, pools, evaluations } = params;
    const { canonicalSymbol, tokenPool, bestSafePool, rationale } = this.selectPoolForToken(
      symbol,
      pools,
      evaluations
    );
    const tokenAddress = tokenPool.tokenAddress as Address;
    const decimals = tokenPool.decimals ?? 18;
    const rawAmount = parseUnits(amount.toString(), decimals);

    const standbyNow = await publicClient.readContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_ABI,
      functionName: "standbyBalance",
      args: [callerAddress, tokenAddress],
    });

    const isNativeFlow = params.mode === "NATIVE_ETH" || (symbol.trim().toUpperCase() === "ETH" && standbyNow >= rawAmount);

    if (isNativeFlow) {
      if (!bestSafePool || !bestSafePool.aTokenAddress) {
        return {
          strategy: "HOLD_IN_SAFE_STANDBY",
          poolId: tokenPool.poolId,
          poolName: "SentinelYield Protected Standby",
          symbol: canonicalSymbol,
          amount,
          detail: rationale,
        };
      }
      const deployAmt = standbyNow >= rawAmount ? rawAmount : standbyNow;
      if (deployAmt === 0n) {
        throw new Error(`No ${canonicalSymbol} deposit found in Autopilot vault for ${callerAddress}.`);
      }
      const txHash = await walletClient.writeContract({
        address: vaultAddress,
        abi: AUTOPILOT_VAULT_ABI,
        functionName: "guardianDeployStandby",
        args: [callerAddress, tokenAddress, deployAmt, bestSafePool.address as Address, bestSafePool.aTokenAddress as Address],
        account,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      return {
        txHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
        strategy: "DEPLOY_TO_BEST_POOL",
        poolId: bestSafePool.poolId,
        poolName: bestSafePool.poolName,
        symbol: canonicalSymbol,
        amount: Number(formatUnits(deployAmt, decimals)),
        detail: `AI Autopilot deployed ${Number(formatUnits(deployAmt, decimals)).toFixed(4)} ${canonicalSymbol} into ${bestSafePool.poolName}.`,
      };
    }

    const targetPoolAddr = (bestSafePool?.address as Address | undefined) ?? zeroAddress;
    const targetATokenAddr = (bestSafePool?.aTokenAddress as Address | undefined) ?? zeroAddress;

    const txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_ABI,
      functionName: "guardianPullAndDeploy",
      args: [callerAddress, tokenAddress, rawAmount, targetPoolAddr, targetATokenAddr],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });

    return {
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      strategy: bestSafePool ? "DEPLOY_TO_BEST_POOL" : "HOLD_IN_SAFE_STANDBY",
      poolId: bestSafePool?.poolId ?? tokenPool.poolId,
      poolName: bestSafePool?.poolName ?? "SentinelYield Protected Standby",
      symbol: canonicalSymbol,
      amount,
      detail: bestSafePool
        ? `AI Autopilot allocated ${amount} ${canonicalSymbol} into ${bestSafePool.poolName}.`
        : `AI held ${amount} ${canonicalSymbol} safely in Protected Standby (no pool passed guardrails yet).`,
    };
  }

  public async withdrawFromVault(params: {
    callerAddress: Address;
    pool: PoolSnapshot;
    requestedAmount?: number | null;
    unwrapEth?: boolean;
  }): Promise<{
    withdrew: boolean;
    amountWithdrawn: number;
    txHash?: Hex;
    etherscanUrl?: string;
    detail: string;
  }> {
    const { account, vaultAddress, publicClient, walletClient } = this.getGuardianClients();
    const { callerAddress, pool, requestedAmount, unwrapEth } = params;
    if (!pool.tokenAddress || !pool.aTokenAddress) {
      return { withdrew: false, amountWithdrawn: 0, detail: "Pool token/aToken unavailable." };
    }

    const decimals = pool.decimals ?? 18;
    const pos = await publicClient.readContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_ABI,
      functionName: "previewUserPosition",
      args: [callerAddress, pool.address as Address, pool.tokenAddress as Address, pool.aTokenAddress as Address],
    });
    const totalRaw = pos[2];
    if (totalRaw === 0n) {
      return { withdrew: false, amountWithdrawn: 0, detail: `0 ${pool.symbol} in Autopilot Vault.` };
    }

    const amountOrMax =
      requestedAmount != null && Number.isFinite(requestedAmount) && requestedAmount > 0
        ? parseUnits(requestedAmount.toString(), decimals)
        : maxUint256;
    const expectedOutRaw = amountOrMax === maxUint256 || amountOrMax >= totalRaw ? totalRaw : amountOrMax;
    const expectedHuman = Number(formatUnits(expectedOutRaw, decimals));

    const doUnwrap = Boolean(unwrapEth && pool.symbol?.toUpperCase() === "WETH");
    const txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_ABI,
      functionName: "guardianWithdrawToUser",
      args: [
        callerAddress,
        pool.tokenAddress as Address,
        pool.address as Address,
        pool.aTokenAddress as Address,
        amountOrMax,
        doUnwrap,
      ],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });

    const displaySym = doUnwrap ? "ETH" : (pool.symbol ?? "TOKEN");
    return {
      withdrew: true,
      amountWithdrawn: expectedHuman,
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      detail: `AI Autopilot settled ${expectedHuman.toFixed(4)} ${displaySym} directly to ${callerAddress.slice(0, 6)}...${callerAddress.slice(-4)}.`,
    };
  }

  public async emergencyExitPct(params: {
    callerAddress: Address;
    pool: PoolSnapshot;
    withdrawPct: 50 | 100;
    reason: string;
  }): Promise<{
    withdrew: boolean;
    amountWithdrawn: number;
    txHash?: Hex;
    etherscanUrl?: string;
    detail: string;
  }> {
    const { account, vaultAddress, publicClient, walletClient } = this.getGuardianClients();
    const { callerAddress, pool, withdrawPct, reason } = params;
    if (!pool.tokenAddress || !pool.aTokenAddress) {
      return { withdrew: false, amountWithdrawn: 0, detail: "Missing pool addresses." };
    }
    const decimals = pool.decimals ?? 18;
    const pos = await publicClient.readContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_ABI,
      functionName: "previewUserPosition",
      args: [callerAddress, pool.address as Address, pool.tokenAddress as Address, pool.aTokenAddress as Address],
    });
    const deployedRaw = pos[1];
    if (deployedRaw === 0n) {
      return { withdrew: false, amountWithdrawn: 0, detail: "No deployed Autopilot balance in pool." };
    }

    const pctBps = withdrawPct === 50 ? 5000n : 10000n;
    const rescuedRaw = withdrawPct === 50 ? (deployedRaw * 5000n) / 10000n : pos[2];
    const rescuedHuman = Number(formatUnits(rescuedRaw, decimals));
    const unwrapEth = pool.symbol?.toUpperCase() === "WETH";

    const txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_ABI,
      functionName: "guardianEmergencyExitPct",
      args: [
        callerAddress,
        pool.tokenAddress as Address,
        pool.address as Address,
        pool.aTokenAddress as Address,
        pctBps,
        unwrapEth,
      ],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });

    return {
      withdrew: true,
      amountWithdrawn: rescuedHuman,
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      detail: `${reason} (${withdrawPct}%): Autopilot rescued ${rescuedHuman.toFixed(4)} ${pool.symbol} from ${pool.poolName} directly to ${callerAddress}.`,
    };
  }

  public async deployStandbyIfSafe(params: {
    callerAddress: Address;
    pool: PoolSnapshot;
  }): Promise<{ deployed: boolean; amount: number; txHash?: Hex; etherscanUrl?: string } | null> {
    if (!this.isConfigured() || !params.pool.tokenAddress || !params.pool.aTokenAddress) return null;
    const { account, vaultAddress, publicClient, walletClient } = this.getGuardianClients();
    const { callerAddress, pool } = params;
    const standbyRaw = await publicClient.readContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_ABI,
      functionName: "standbyBalance",
      args: [callerAddress, pool.tokenAddress as Address],
    });
    if (standbyRaw === 0n) return null;

    const txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_ABI,
      functionName: "guardianDeployStandby",
      args: [
        callerAddress,
        pool.tokenAddress as Address,
        standbyRaw,
        pool.address as Address,
        pool.aTokenAddress as Address,
      ],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });
    const amount = Number(formatUnits(standbyRaw, pool.decimals ?? 18));
    return {
      deployed: true,
      amount,
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
    };
  }

  public async mintSepoliaTestTokens(params: {
    callerAddress: Address;
    pool: PoolSnapshot;
    amount: number;
  }): Promise<{ txHash: Hex; etherscanUrl: string; symbol: string; amount: number }> {
    const { account, publicClient, walletClient } = this.getGuardianClients();
    const { callerAddress, pool, amount } = params;
    if (!pool.tokenAddress) throw new Error("Missing token address for faucet.");
    const decimals = pool.decimals ?? 18;
    const rawAmount = parseUnits(amount.toString(), decimals);

    const txHash = await walletClient.writeContract({
      address: PROTOCOL_REGISTRIES.aaveV3Sepolia.faucet,
      abi: AAVE_FAUCET_ABI,
      functionName: "mint",
      args: [pool.tokenAddress as Address, callerAddress, rawAmount],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });

    return {
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      symbol: pool.symbol ?? "TOKEN",
      amount,
    };
  }
}
