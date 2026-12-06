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
import { AnomalyEvaluation, PoolSnapshot, RiskPolicy } from "./anomalyDetector.js";
import { getAutopilotVaultAddress, getTreasuryAddress, PROTOCOL_REGISTRIES } from "./poolDiscovery.js";
import { optimizePortfolioSplit, PortfolioSplitPlan, SplitAllocation } from "./yieldOptimizer.js";

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function transferFrom(address from, address to, uint256 amount) returns (bool)",
]);

const AAVE_FAUCET_ABI = parseAbi([
  "function mint(address token, address to, uint256 amount) returns (uint256)",
]);

const AUTOPILOT_VAULT_V2_ABI = [
  {
    type: "function",
    name: "depositETH",
    stateMutability: "payable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "standbyBalance",
    stateMutability: "view",
    inputs: [
      { name: "user", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "previewUserPosition",
    stateMutability: "view",
    inputs: [
      { name: "user", type: "address" },
      { name: "kind", type: "uint8" },
      { name: "pool", type: "address" },
      { name: "shareKey", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [
      { name: "standbyAssets", type: "uint256" },
      { name: "deployedAssets", type: "uint256" },
      { name: "totalAssets", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "guardianPullAndSplitDeploy",
    stateMutability: "nonpayable",
    inputs: [
      { name: "user", type: "address" },
      { name: "token", type: "address" },
      { name: "totalAmount", type: "uint256" },
      {
        name: "allocs",
        type: "tuple[]",
        components: [
          { name: "kind", type: "uint8" },
          { name: "pool", type: "address" },
          { name: "shareKey", type: "address" },
          { name: "amount", type: "uint256" },
        ],
      },
    ],
    outputs: [{ name: "received", type: "uint256" }],
  },
  {
    type: "function",
    name: "guardianSplitDeployStandby",
    stateMutability: "nonpayable",
    inputs: [
      { name: "user", type: "address" },
      { name: "token", type: "address" },
      {
        name: "allocs",
        type: "tuple[]",
        components: [
          { name: "kind", type: "uint8" },
          { name: "pool", type: "address" },
          { name: "shareKey", type: "address" },
          { name: "amount", type: "uint256" },
        ],
      },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "guardianWithdrawMultiPool",
    stateMutability: "nonpayable",
    inputs: [
      { name: "user", type: "address" },
      { name: "token", type: "address" },
      {
        name: "poolRefs",
        type: "tuple[]",
        components: [
          { name: "kind", type: "uint8" },
          { name: "pool", type: "address" },
          { name: "shareKey", type: "address" },
        ],
      },
      { name: "amountOrMax", type: "uint256" },
      { name: "unwrapEth", type: "bool" },
    ],
    outputs: [{ name: "totalOut", type: "uint256" }],
  },
  {
    type: "function",
    name: "guardianEmergencyExitPct",
    stateMutability: "nonpayable",
    inputs: [
      { name: "user", type: "address" },
      { name: "token", type: "address" },
      { name: "kind", type: "uint8" },
      { name: "pool", type: "address" },
      { name: "shareKey", type: "address" },
      { name: "pctBps", type: "uint256" },
      { name: "unwrapEth", type: "bool" },
    ],
    outputs: [{ name: "rescuedOut", type: "uint256" }],
  },
] as const;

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
  strategy: "MULTI_POOL_SPLIT" | "SINGLE_POOL_OPTIMAL" | "HOLD_IN_SAFE_STANDBY";
  split: PortfolioSplitPlan;
  aiSummary: string;
  txRequests: AutopilotTxRequest[];
}

function getPoolKind(pool: PoolSnapshot): number {
  return pool.protocol === "GuardedYieldPool" ? 1 : 0;
}

function getShareKey(pool: PoolSnapshot): Address {
  if (pool.protocol === "GuardedYieldPool") return pool.address as Address;
  return (pool.aTokenAddress || pool.address) as Address;
}

function buildOnChainAllocs(
  allocations: SplitAllocation[],
  totalRaw: bigint,
  decimals: number
) {
  if (allocations.length === 0) return [];
  let sumRaw = 0n;
  return allocations.map((alloc, idx) => {
    const isLast = idx === allocations.length - 1;
    const rawAmt = isLast
      ? totalRaw - sumRaw
      : parseUnits(alloc.amount.toFixed(decimals), decimals);
    const clamped = rawAmt > 0n ? rawAmt : 0n;
    sumRaw += clamped;
    return {
      kind: alloc.poolKind === "GUARDED_SHARE" ? 1 : 0,
      pool: alloc.address as Address,
      shareKey: alloc.shareKey as Address,
      amount: clamped,
    };
  });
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
    const publicClient = createPublicClient({
      chain: sepolia,
      transport: http(rpcUrl, { timeout: 30_000 }),
    });
    const walletClient = createWalletClient({
      account,
      chain: sepolia,
      transport: http(rpcUrl, { timeout: 30_000 }),
    });
    return { account, vaultAddress, publicClient, walletClient };
  }

  public getMatchingPools(symbolInput: string, pools: PoolSnapshot[]): {
    canonicalSymbol: string;
    matching: PoolSnapshot[];
  } {
    const norm = symbolInput.trim().toUpperCase();
    const canonicalSymbol = norm === "ETH" ? "WETH" : norm;
    const matching = pools.filter(
      (p) =>
        p.chain === "sepolia" &&
        (p.protocol === "Aave V3" || p.protocol === "GuardedYieldPool") &&
        Boolean(p.tokenAddress) &&
        (p.symbol || "").toUpperCase() === canonicalSymbol
    );
    if (matching.length === 0) {
      throw new Error(`No Sepolia Autopilot vault adapter found for token '${symbolInput}'.`);
    }
    return { canonicalSymbol, matching };
  }

  public previewSplit(params: {
    symbol: string;
    amount: number;
    pools: PoolSnapshot[];
    evaluations: AnomalyEvaluation[];
    policy: RiskPolicy;
  }): PortfolioSplitPlan {
    const { canonicalSymbol, matching } = this.getMatchingPools(params.symbol, params.pools);
    return optimizePortfolioSplit({
      symbol: canonicalSymbol,
      totalAmount: params.amount,
      candidatePools: matching,
      evaluations: params.evaluations,
      policy: params.policy,
    });
  }

  public async prepareInvest(params: {
    callerAddress: Address;
    symbol: string;
    amount: number;
    pools: PoolSnapshot[];
    evaluations: AnomalyEvaluation[];
    policy: RiskPolicy;
  }): Promise<AutopilotPlan> {
    const vaultAddress = this.getVaultAddress();
    if (!vaultAddress) throw new Error("SENTINEL_AUTOPILOT_VAULT_ADDRESS is not configured.");

    const { callerAddress, symbol, amount, pools, evaluations, policy } = params;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Enter an investment amount greater than 0.");
    }

    const { canonicalSymbol, matching } = this.getMatchingPools(symbol, pools);
    const split = optimizePortfolioSplit({
      symbol: canonicalSymbol,
      totalAmount: amount,
      candidatePools: matching,
      evaluations,
      policy,
    });

    const repPool = matching[0];
    const tokenAddress = repPool.tokenAddress as Address;
    const decimals = repPool.decimals ?? 18;
    const rawAmount = parseUnits(amount.toString(), decimals);
    const publicClient = this.getPublicClient();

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
          abi: AUTOPILOT_VAULT_V2_ABI,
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
      strategy: split.strategy,
      split,
      aiSummary: split.summary,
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
    policy: RiskPolicy;
  }): Promise<{
    txHash?: Hex;
    etherscanUrl?: string;
    strategy: PortfolioSplitPlan["strategy"];
    split: PortfolioSplitPlan;
    symbol: string;
    amount: number;
    detail: string;
  }> {
    const { account, vaultAddress, publicClient, walletClient } = this.getGuardianClients();
    const { callerAddress, symbol, amount, pools, evaluations, policy } = params;
    const { canonicalSymbol, matching } = this.getMatchingPools(symbol, pools);
    const repPool = matching[0];
    const tokenAddress = repPool.tokenAddress as Address;
    const decimals = repPool.decimals ?? 18;
    const rawAmount = parseUnits(amount.toString(), decimals);

    const split = optimizePortfolioSplit({
      symbol: canonicalSymbol,
      totalAmount: amount,
      candidatePools: matching,
      evaluations,
      policy,
    });

    const standbyNow = await publicClient.readContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_V2_ABI,
      functionName: "standbyBalance",
      args: [callerAddress, tokenAddress],
    });

    const isNativeFlow =
      params.mode === "NATIVE_ETH" ||
      (symbol.trim().toUpperCase() === "ETH" && standbyNow >= rawAmount);

    if (isNativeFlow) {
      if (split.allocations.length === 0) {
        return {
          strategy: "HOLD_IN_SAFE_STANDBY",
          split,
          symbol: canonicalSymbol,
          amount,
          detail: split.summary,
        };
      }
      const deployAmt = standbyNow >= rawAmount ? rawAmount : standbyNow;
      if (deployAmt === 0n) {
        throw new Error(`No ${canonicalSymbol} deposit found in Autopilot vault for ${callerAddress}.`);
      }
      const rescaled = optimizePortfolioSplit({
        symbol: canonicalSymbol,
        totalAmount: Number(formatUnits(deployAmt, decimals)),
        candidatePools: matching,
        evaluations,
        policy,
      });
      const allocs = buildOnChainAllocs(rescaled.allocations, deployAmt, decimals);
      const txHash = await walletClient.writeContract({
        address: vaultAddress,
        abi: AUTOPILOT_VAULT_V2_ABI,
        functionName: "guardianSplitDeployStandby",
        args: [callerAddress, tokenAddress, allocs],
        account,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      return {
        txHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
        strategy: rescaled.strategy,
        split: rescaled,
        symbol: canonicalSymbol,
        amount: Number(formatUnits(deployAmt, decimals)),
        detail: rescaled.summary,
      };
    }

    const allocs = buildOnChainAllocs(split.allocations, rawAmount, decimals);
    const txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_V2_ABI,
      functionName: "guardianPullAndSplitDeploy",
      args: [callerAddress, tokenAddress, rawAmount, allocs],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });

    return {
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      strategy: split.strategy,
      split,
      symbol: canonicalSymbol,
      amount,
      detail: split.summary,
    };
  }

  public async withdrawMultiPoolForToken(params: {
    callerAddress: Address;
    poolsForSymbol: PoolSnapshot[];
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
    const { callerAddress, poolsForSymbol, requestedAmount, unwrapEth } = params;
    const validPools = poolsForSymbol.filter((p) => Boolean(p.tokenAddress));
    if (validPools.length === 0) {
      return { withdrew: false, amountWithdrawn: 0, detail: "No pools for symbol." };
    }

    const tokenAddress = validPools[0].tokenAddress as Address;
    const decimals = validPools[0].decimals ?? 18;
    const sym = validPools[0].symbol ?? "TOKEN";

    let totalVaultRaw = 0n;
    const standbyRaw = await publicClient.readContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_V2_ABI,
      functionName: "standbyBalance",
      args: [callerAddress, tokenAddress],
    });
    totalVaultRaw += standbyRaw;

    const refs = validPools.map((p) => ({
      kind: getPoolKind(p),
      pool: p.address as Address,
      shareKey: getShareKey(p),
    }));

    const positions = await Promise.all(
      refs.map((r) =>
        publicClient
          .readContract({
            address: vaultAddress,
            abi: AUTOPILOT_VAULT_V2_ABI,
            functionName: "previewUserPosition",
            args: [callerAddress, r.kind, r.pool, r.shareKey, tokenAddress],
          })
          .catch(() => [0n, 0n, 0n] as const)
      )
    );
    for (const pos of positions) {
      totalVaultRaw += pos[1];
    }

    if (totalVaultRaw === 0n) {
      return { withdrew: false, amountWithdrawn: 0, detail: `0 ${sym} held in Autopilot Vault.` };
    }

    const amountOrMax =
      requestedAmount != null && Number.isFinite(requestedAmount) && requestedAmount > 0
        ? parseUnits(requestedAmount.toString(), decimals)
        : maxUint256;
    const expectedRaw =
      amountOrMax === maxUint256 || amountOrMax >= totalVaultRaw ? totalVaultRaw : amountOrMax;
    const expectedHuman = Number(formatUnits(expectedRaw, decimals));
    const doUnwrap = Boolean(unwrapEth && sym.toUpperCase() === "WETH");

    const txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_V2_ABI,
      functionName: "guardianWithdrawMultiPool",
      args: [callerAddress, tokenAddress, refs, amountOrMax, doUnwrap],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });

    const displaySym = doUnwrap ? "ETH" : sym;
    return {
      withdrew: true,
      amountWithdrawn: expectedHuman,
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      detail: `AI Autopilot withdrew ${expectedHuman.toFixed(4)} ${displaySym} across ${validPools.length} vault pool(s) directly to ${callerAddress.slice(0, 6)}...${callerAddress.slice(-4)}.`,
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
    if (!pool.tokenAddress) return { withdrew: false, amountWithdrawn: 0, detail: "Missing token." };
    const decimals = pool.decimals ?? 18;
    const kind = getPoolKind(pool);
    const shareKey = getShareKey(pool);

    const pos = await publicClient.readContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_V2_ABI,
      functionName: "previewUserPosition",
      args: [callerAddress, kind, pool.address as Address, shareKey, pool.tokenAddress as Address],
    });
    const deployedRaw = pos[1];
    if (deployedRaw === 0n) {
      return { withdrew: false, amountWithdrawn: 0, detail: "No deployed Autopilot balance in pool." };
    }

    const pctBps = withdrawPct === 50 ? 5000n : 10000n;
    const unwrapEth = pool.symbol?.toUpperCase() === "WETH";
    const balBefore = !unwrapEth
      ? await publicClient.readContract({
          address: pool.tokenAddress as Address,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [callerAddress],
        })
      : 0n;

    const txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_V2_ABI,
      functionName: "guardianEmergencyExitPct",
      args: [
        callerAddress,
        pool.tokenAddress as Address,
        kind,
        pool.address as Address,
        shareKey,
        pctBps,
        unwrapEth,
      ],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });

    let rescuedRaw = withdrawPct === 50 ? (deployedRaw * 5000n) / 10000n : pos[2];
    if (!unwrapEth) {
      const balAfter = await publicClient.readContract({
        address: pool.tokenAddress as Address,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [callerAddress],
      });
      if (balAfter > balBefore) {
        rescuedRaw = balAfter - balBefore;
      }
    }
    const rescuedHuman = Number(formatUnits(rescuedRaw, decimals));

    return {
      withdrew: true,
      amountWithdrawn: rescuedHuman,
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      detail: `${reason} (${withdrawPct}%): Autopilot rescued ${rescuedHuman.toFixed(4)} ${pool.symbol} from ${pool.poolName} directly to ${callerAddress}.`,
    };
  }

  public async deployStandbySplitIfSafe(params: {
    callerAddress: Address;
    symbol: string;
    poolsForSymbol: PoolSnapshot[];
    evaluations: AnomalyEvaluation[];
    policy: RiskPolicy;
  }): Promise<{
    deployed: boolean;
    amount: number;
    txHash?: Hex;
    etherscanUrl?: string;
    split: PortfolioSplitPlan;
  } | null> {
    if (!this.isConfigured() || params.poolsForSymbol.length === 0) return null;
    const tokenAddress = params.poolsForSymbol[0].tokenAddress as Address | undefined;
    if (!tokenAddress) return null;

    const { account, vaultAddress, publicClient, walletClient } = this.getGuardianClients();
    const decimals = params.poolsForSymbol[0].decimals ?? 18;
    const standbyRaw = await publicClient.readContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_V2_ABI,
      functionName: "standbyBalance",
      args: [params.callerAddress, tokenAddress],
    });
    if (standbyRaw === 0n) return null;

    const standbyHuman = Number(formatUnits(standbyRaw, decimals));
    const split = optimizePortfolioSplit({
      symbol: params.symbol,
      totalAmount: standbyHuman,
      candidatePools: params.poolsForSymbol,
      evaluations: params.evaluations,
      policy: params.policy,
    });
    if (split.allocations.length === 0) return null;

    const allocs = buildOnChainAllocs(split.allocations, standbyRaw, decimals);
    const txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: AUTOPILOT_VAULT_V2_ABI,
      functionName: "guardianSplitDeployStandby",
      args: [params.callerAddress, tokenAddress, allocs],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });

    return {
      deployed: true,
      amount: standbyHuman,
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      split,
    };
  }

  public async mintSepoliaTestTokens(params: {
    callerAddress: Address;
    pool: PoolSnapshot;
    amount: number;
  }): Promise<{ txHash: Hex; etherscanUrl: string; symbol: string; amount: number; sourceAccount?: Address }> {
    const { account, publicClient, walletClient } = this.getGuardianClients();
    const { callerAddress, pool, amount } = params;
    if (!pool.tokenAddress) throw new Error("Missing token address for faucet.");
    const decimals = pool.decimals ?? 18;
    const rawAmount = parseUnits(amount.toString(), decimals);

    if (pool.protocol === "GuardedYieldPool") {
      const treasury = getTreasuryAddress() ?? account.address;
      const tokenAddr = pool.tokenAddress as Address;

      const rawTreasuryKey = (process.env.TREASURY_PRIVATE_KEY || "").trim();
      if (rawTreasuryKey) {
        const tHex = (rawTreasuryKey.startsWith("0x") ? rawTreasuryKey : `0x${rawTreasuryKey}`) as Hex;
        const tAccount = privateKeyToAccount(tHex);
        if (tAccount.address.toLowerCase() === treasury.toLowerCase()) {
          const tWallet = createWalletClient({
            account: tAccount,
            chain: sepolia,
            transport: http(process.env.SEPOLIA_RPC_URL?.trim() || "https://ethereum-sepolia-rpc.publicnode.com", {
              timeout: 30_000,
            }),
          });
          const tBal = await publicClient.readContract({
            address: tokenAddr,
            abi: ERC20_ABI,
            functionName: "balanceOf",
            args: [treasury],
          });
          if (tBal < rawAmount) {
            throw new Error(
              `Treasury (${treasury}) holds only ${Number(formatUnits(tBal, decimals)).toFixed(2)} ${pool.symbol}; cannot dispense ${amount} ${pool.symbol}.`
            );
          }
          const txHash = await tWallet.writeContract({
            address: tokenAddr,
            abi: ERC20_ABI,
            functionName: "transfer",
            args: [callerAddress, rawAmount],
            account: tAccount,
            chain: sepolia,
          });
          await publicClient.waitForTransactionReceipt({ hash: txHash });
          return {
            txHash,
            etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
            symbol: pool.symbol ?? "mUSDC",
            amount,
            sourceAccount: treasury,
          };
        }
      }

      const [tBal, allowance] = await Promise.all([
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

      if (tBal < rawAmount) {
        throw new Error(
          `Treasury (${treasury}) holds only ${Number(formatUnits(tBal, decimals)).toFixed(2)} ${pool.symbol}; cannot dispense ${amount} ${pool.symbol}.`
        );
      }

      if (treasury.toLowerCase() !== account.address.toLowerCase() && allowance < rawAmount) {
        throw new Error(
          `Treasury (${treasury}) must approve agent relayer (${account.address}) to transfer ${pool.symbol}. Connect ${treasury.slice(0, 6)}...${treasury.slice(-4)} in MetaMask and click "Authorize Treasury Faucet" once.`
        );
      }

      const txHash =
        treasury.toLowerCase() === account.address.toLowerCase()
          ? await walletClient.writeContract({
              address: tokenAddr,
              abi: ERC20_ABI,
              functionName: "transfer",
              args: [callerAddress, rawAmount],
              account,
              chain: sepolia,
            })
          : await walletClient.writeContract({
              address: tokenAddr,
              abi: ERC20_ABI,
              functionName: "transferFrom",
              args: [treasury, callerAddress, rawAmount],
              account,
              chain: sepolia,
            });
      await publicClient.waitForTransactionReceipt({ hash: txHash });

      return {
        txHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
        symbol: pool.symbol ?? "mUSDC",
        amount,
        sourceAccount: treasury,
      };
    }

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

  public async getTreasuryFaucetStatus(tokenAddress: Address, decimals = 6): Promise<{
    treasuryAddress: Address | null;
    agentSpenderAddress: Address | null;
    tokenAddress: Address;
    treasuryBalance: number;
    allowance: number;
    faucetReady: boolean;
  }> {
    const treasuryAddress = getTreasuryAddress();
    const rawKey = (process.env.SEPOLIA_PRIVATE_KEY || "").trim();
    const agentSpenderAddress = rawKey
      ? privateKeyToAccount((rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as Hex).address
      : null;

    if (!treasuryAddress) {
      return {
        treasuryAddress: null,
        agentSpenderAddress,
        tokenAddress,
        treasuryBalance: 0,
        allowance: 0,
        faucetReady: false,
      };
    }

    const publicClient = this.getPublicClient();
    const [balRaw, allowRaw] = await Promise.all([
      publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [treasuryAddress],
      }),
      !agentSpenderAddress || treasuryAddress.toLowerCase() === agentSpenderAddress.toLowerCase()
        ? Promise.resolve(maxUint256)
        : publicClient.readContract({
            address: tokenAddress,
            abi: ERC20_ABI,
            functionName: "allowance",
            args: [treasuryAddress, agentSpenderAddress],
          }),
    ]);

    const treasuryBalance = Number(formatUnits(balRaw, decimals));
    const allowance = allowRaw === maxUint256 ? Infinity : Number(formatUnits(allowRaw, decimals));
    const rawTreasuryKey = (process.env.TREASURY_PRIVATE_KEY || "").trim();
    const hasKeyForTreasury = Boolean(
      rawTreasuryKey &&
        privateKeyToAccount(
          (rawTreasuryKey.startsWith("0x") ? rawTreasuryKey : `0x${rawTreasuryKey}`) as Hex
        ).address.toLowerCase() === treasuryAddress.toLowerCase()
    );

    return {
      treasuryAddress,
      agentSpenderAddress,
      tokenAddress,
      treasuryBalance,
      allowance: Number.isFinite(allowance) ? allowance : 1e12,
      faucetReady: treasuryBalance > 0 && (hasKeyForTreasury || allowance > 0),
    };
  }

  public prepareTreasuryApproveTx(tokenAddress: Address): {
    to: Address;
    data: Hex;
    valueHex: Hex;
    treasuryAddress: Address | null;
    spenderAddress: Address;
  } {
    const { account } = this.getGuardianClients();
    return {
      to: tokenAddress,
      data: encodeFunctionData({
        abi: ERC20_ABI,
        functionName: "approve",
        args: [account.address, maxUint256],
      }),
      valueHex: "0x0",
      treasuryAddress: getTreasuryAddress(),
      spenderAddress: account.address,
    };
  }
}
