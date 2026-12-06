import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, defineChain, formatEther, formatUnits, http, isAddress, parseAbi } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";

const ENSV2_UNIVERSAL_RESOLVER = "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe" as const;

const hederaTestnet = defineChain({
  id: 296,
  name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 8 },
  rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } },
});

const AAVE_ADDRESSES_PROVIDER = "0x012bAC54348C0E635dCAc9D5FB99f06F24136C9A" as const;
const COMPOUND_CUSDC_COMET = "0xAec1F48e02Cfb822Be958B68C7957156EB3F0b6e" as const;
const BONZO_DATA_PROVIDER = "0x121A2AFFA5f595175E60E01EAeF0deC43Cc3b024" as const;
const BONZO_LENDING_POOL = "0xf67DBe9bD1B331cA379c44b5562EAa1CE831EbC2" as const;

const AAVE_PROVIDER_ABI = parseAbi([
  "function getPool() view returns (address)",
  "function getPoolDataProvider() view returns (address)",
]);

const AAVE_DP_ABI = parseAbi([
  "function getAllReservesTokens() view returns ((string symbol, address tokenAddress)[])",
  "function getReserveTokensAddresses(address asset) view returns (address aTokenAddress, address stableDebtTokenAddress, address variableDebtTokenAddress)",
  "function getReserveConfigurationData(address asset) view returns (uint256 decimals, uint256 ltv, uint256 liquidationThreshold, uint256 liquidationBonus, uint256 reserveFactor, bool usageAsCollateralEnabled, bool borrowingEnabled, bool stableBorrowRateEnabled, bool isActive, bool isFrozen)",
  "function getReserveData(address asset) view returns (uint256 unbacked, uint256 accruedToTreasuryScaled, uint256 totalAToken, uint256 totalStableDebt, uint256 totalVariableDebt, uint256 liquidityRate, uint256 variableBorrowRate, uint256 stableBorrowRate, uint256 averageStableBorrowRate, uint256 liquidityIndex, uint256 variableBorrowIndex, uint40 lastUpdateTimestamp)",
]);

const BONZO_DP_ABI = parseAbi([
  "function getAllReservesTokens() view returns ((string symbol, address tokenAddress)[])",
  "function getReserveConfigurationData(address asset) view returns (uint256 decimals, uint256 ltv, uint256 liquidationThreshold, uint256 liquidationBonus, uint256 reserveFactor, bool usageAsCollateralEnabled, bool borrowingEnabled, bool stableBorrowRateEnabled, bool isActive, bool isFrozen)",
  "function getReserveData(address asset) view returns (uint256 availableLiquidity, uint256 totalStableDebt, uint256 totalVariableDebt, uint256 liquidityRate, uint256 variableBorrowRate, uint256 stableBorrowRate, uint256 averageStableBorrowRate, uint256 liquidityIndex, uint256 variableBorrowIndex, uint40 lastUpdateTimestamp)",
]);

const COMPOUND_ABI = parseAbi([
  "function getUtilization() view returns (uint256)",
  "function getSupplyRate(uint256 utilization) view returns (uint64)",
  "function totalSupply() view returns (uint256)",
  "function totalBorrow() view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function baseToken() view returns (address)",
  "function balanceOf(address account) view returns (uint256)",
]);

const ERC20_ABI = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
]);

const GUARDED_POOL_ABI = parseAbi([
  "function poolName() view returns (string)",
  "function apyBps() view returns (uint256)",
  "function availableLiquidity() view returns (uint256)",
  "function totalAssets() view returns (uint256)",
  "function utilizationBps() view returns (uint256)",
  "function previewRedeem(address account) view returns (uint256)",
  "function asset() view returns (address)",
]);

const AUTOPILOT_VAULT_ADDRESS = (
  process.env.NEXT_PUBLIC_AUTOPILOT_VAULT_ADDRESS ||
  "0xf1dB68F11D1E9c9Ad82c1bc52aaA7bF2fE26836B"
) as `0x${string}`;

const AUTOPILOT_VAULT_VIEW_ABI = parseAbi([
  "function previewUserPosition(address user, uint8 kind, address pool, address shareKey, address token) view returns (uint256 standbyAssets, uint256 deployedAssets, uint256 totalAssets)",
]);

export interface LiveDiscoveredPool {
  poolId: string;
  poolName: string;
  protocol: string;
  symbol: string;
  chain: string;
  address: string;
  tokenAddress: string;
  aTokenAddress?: string;
  decimals: number;
  isActive: boolean;
  isFrozen: boolean;
  stakeSupported: boolean;
  userStaked: number;
  directStaked?: number;
  autopilotDeployed?: number;
  autopilotStandby?: number;
  walletBalance: number;
  availableLiquidity: number;
  totalAssets: number;
  utilizationBps: number;
  apyBps: number;
  severity: "SAFE" | "WARNING" | "CRITICAL";
  riskAdjustedScore: number;
  reason: string;
}

function evaluatePoolHealth(
  pool: Omit<LiveDiscoveredPool, "severity" | "riskAdjustedScore" | "reason">
): LiveDiscoveredPool {
  let severity: "SAFE" | "WARNING" | "CRITICAL" = "SAFE";
  const reasons: string[] = [];

  if (pool.isFrozen || !pool.isActive) {
    severity = "CRITICAL";
    reasons.push(pool.isFrozen ? "Reserve frozen on-chain" : "Reserve inactive on-chain");
  }
  if (pool.utilizationBps > 9200) {
    severity = "CRITICAL";
    reasons.push(`Guard 4 Liquidity Crunch: utilization ${(pool.utilizationBps / 100).toFixed(1)}% > 92.0%`);
  } else if (pool.utilizationBps >= 8500) {
    severity = "WARNING";
    reasons.push(`Elevated utilization ${(pool.utilizationBps / 100).toFixed(1)}%`);
  }

  const utilPenalty = pool.utilizationBps > 8000 ? (pool.utilizationBps - 8000) / 100 : 0;
  const riskAdjustedScore =
    severity === "CRITICAL"
      ? 0
      : Number(Math.max(0, pool.apyBps / 100 - utilPenalty * 0.4).toFixed(2));

  return {
    ...pool,
    severity,
    riskAdjustedScore,
    reason: reasons.length > 0 ? reasons.join("; ") : "Healthy liquidity & utilization",
  };
}

export async function GET(req: NextRequest) {
  const callerParam = req.nextUrl.searchParams.get("caller")?.trim() || "";
  const sepoliaRpc =
    process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
  const sepoliaClient = createPublicClient({
    chain: sepolia,
    batch: { multicall: { wait: 25, batchSize: 1024 } },
    transport: http(sepoliaRpc, { batch: { wait: 20 }, timeout: 12_000 }),
  });

  // Resolve protocol identities dynamically from ENSv2, while keeping user stakes strictly
  // scoped to explicit ?caller= (connected MetaMask) so agent balances never leak to visitors.
  let hederaAccount = process.env.NEXT_PUBLIC_HEDERA_ACCOUNT_ID?.trim() || null;
  let bloxchainAccount = process.env.NEXT_PUBLIC_BLOXCHAIN_ACCOUNT?.trim() || null;
  const sepoliaAccount: `0x${string}` | null = isAddress(callerParam)
    ? (callerParam as `0x${string}`)
    : null;
  let agentSepoliaAccount: `0x${string}` | null =
    process.env.NEXT_PUBLIC_SEPOLIA_ACCOUNT && isAddress(process.env.NEXT_PUBLIC_SEPOLIA_ACCOUNT)
      ? (process.env.NEXT_PUBLIC_SEPOLIA_ACCOUNT as `0x${string}`)
      : null;

  const ensName =
    req.nextUrl.searchParams.get("ens")?.trim() ||
    process.env.NEXT_PUBLIC_AGENT_ENS_NAME?.trim() ||
    "";
  if (ensName && (!agentSepoliaAccount || !hederaAccount || !bloxchainAccount)) {
    try {
      const normalized = normalize(ensName);
      const [ensAddr, ensHedera, ensBloxchain] = await Promise.all([
        !agentSepoliaAccount
          ? sepoliaClient
              .getEnsAddress({ name: normalized, universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER })
              .catch(() => null)
          : Promise.resolve(null),
        !hederaAccount
          ? sepoliaClient
              .getEnsText({
                name: normalized,
                key: "agent.hedera_account",
                universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER,
              })
              .catch(() => null)
          : Promise.resolve(null),
        !bloxchainAccount
          ? sepoliaClient
              .getEnsText({
                name: normalized,
                key: "agent.bloxchain_account",
                universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER,
              })
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      if (!agentSepoliaAccount && ensAddr) agentSepoliaAccount = ensAddr;
      if (!hederaAccount && ensHedera) hederaAccount = ensHedera;
      if (!bloxchainAccount && ensBloxchain) bloxchainAccount = ensBloxchain;
    } catch {
      // non-fatal
    }
  }

  const hederaClient = createPublicClient({
    chain: hederaTestnet,
    transport: http("https://testnet.hashio.io/api", { timeout: 10_000 }),
  });

  const [hedRes, ethBalRes, aaveRes, compRes, bonzoRes, guardedRes] = await Promise.allSettled([
    hederaAccount
      ? fetch(`https://testnet.mirrornode.hedera.com/api/v1/accounts/${hederaAccount}`, {
          cache: "no-store",
        }).then((r) => (r.ok ? (r.json() as Promise<{ balance?: { balance?: number } }>) : null))
      : Promise.resolve(null),
    sepoliaAccount ? sepoliaClient.getBalance({ address: sepoliaAccount }) : Promise.resolve(null),
    (async () => {
      const [poolAddr, dpAddr] = await Promise.all([
        sepoliaClient.readContract({
          address: AAVE_ADDRESSES_PROVIDER,
          abi: AAVE_PROVIDER_ABI,
          functionName: "getPool",
        }),
        sepoliaClient.readContract({
          address: AAVE_ADDRESSES_PROVIDER,
          abi: AAVE_PROVIDER_ABI,
          functionName: "getPoolDataProvider",
        }),
      ]);
      const reserves = await sepoliaClient.readContract({
        address: dpAddr,
        abi: AAVE_DP_ABI,
        functionName: "getAllReservesTokens",
      });
      return Promise.all(
        reserves.map(async (r) => {
          const [cfg, d, addrs] = await Promise.all([
            sepoliaClient.readContract({
              address: dpAddr,
              abi: AAVE_DP_ABI,
              functionName: "getReserveConfigurationData",
              args: [r.tokenAddress],
            }),
            sepoliaClient.readContract({
              address: dpAddr,
              abi: AAVE_DP_ABI,
              functionName: "getReserveData",
              args: [r.tokenAddress],
            }),
            sepoliaClient.readContract({
              address: dpAddr,
              abi: AAVE_DP_ABI,
              functionName: "getReserveTokensAddresses",
              args: [r.tokenAddress],
            }),
          ]);
          const decimals = Number(cfg[0]);
          const isActive = cfg[8];
          const isFrozen = cfg[9];
          const aTokenAddress = addrs[0];
          const [cashRaw, userStakedRaw, walletTokenRaw, vaultPos] = await Promise.all([
            sepoliaClient.readContract({
              address: r.tokenAddress,
              abi: ERC20_ABI,
              functionName: "balanceOf",
              args: [aTokenAddress],
            }),
            sepoliaAccount
              ? sepoliaClient.readContract({
                  address: aTokenAddress,
                  abi: ERC20_ABI,
                  functionName: "balanceOf",
                  args: [sepoliaAccount],
                })
              : Promise.resolve(0n),
            sepoliaAccount
              ? sepoliaClient.readContract({
                  address: r.tokenAddress,
                  abi: ERC20_ABI,
                  functionName: "balanceOf",
                  args: [sepoliaAccount],
                })
              : Promise.resolve(0n),
            sepoliaAccount
              ? sepoliaClient
                  .readContract({
                    address: AUTOPILOT_VAULT_ADDRESS,
                    abi: AUTOPILOT_VAULT_VIEW_ABI,
                    functionName: "previewUserPosition",
                    args: [sepoliaAccount, 0, poolAddr, aTokenAddress, r.tokenAddress],
                  })
                  .catch(() => [0n, 0n, 0n] as const)
              : Promise.resolve([0n, 0n, 0n] as const),
          ]);
          const debtRaw = d[3] + d[4];
          const totalRaw = cashRaw + debtRaw;
          const utilizationBps = totalRaw > 0n ? Number((debtRaw * 10_000n) / totalRaw) : 0;
          const apyBps = Number((d[5] * 10_000n) / 10n ** 27n);
          const directStaked = Number(formatUnits(userStakedRaw, decimals));
          const autopilotStandby = Number(formatUnits(vaultPos[0], decimals));
          const autopilotDeployed = Number(formatUnits(vaultPos[1], decimals));

          return evaluatePoolHealth({
            poolId: `aave-v3-sepolia-${r.symbol.toLowerCase()}`,
            poolName: `Aave V3 ${r.symbol}`,
            protocol: "Aave V3",
            symbol: r.symbol,
            chain: "sepolia",
            address: poolAddr,
            tokenAddress: r.tokenAddress,
            aTokenAddress,
            decimals,
            isActive,
            isFrozen,
            stakeSupported: isActive && !isFrozen,
            userStaked: directStaked + autopilotDeployed,
            directStaked,
            autopilotDeployed,
            autopilotStandby,
            walletBalance: Number(formatUnits(walletTokenRaw, decimals)),
            availableLiquidity: Number(formatUnits(cashRaw, decimals)),
            totalAssets: Number(formatUnits(totalRaw, decimals)),
            utilizationBps,
            apyBps,
          });
        })
      );
    })(),
    (async () => {
      const [utilRaw, totalSupRaw, totalBorRaw, dec, baseToken, userBalRaw] = await Promise.all([
        sepoliaClient.readContract({
          address: COMPOUND_CUSDC_COMET,
          abi: COMPOUND_ABI,
          functionName: "getUtilization",
        }),
        sepoliaClient.readContract({
          address: COMPOUND_CUSDC_COMET,
          abi: COMPOUND_ABI,
          functionName: "totalSupply",
        }),
        sepoliaClient.readContract({
          address: COMPOUND_CUSDC_COMET,
          abi: COMPOUND_ABI,
          functionName: "totalBorrow",
        }),
        sepoliaClient.readContract({
          address: COMPOUND_CUSDC_COMET,
          abi: COMPOUND_ABI,
          functionName: "decimals",
        }),
        sepoliaClient.readContract({
          address: COMPOUND_CUSDC_COMET,
          abi: COMPOUND_ABI,
          functionName: "baseToken",
        }),
        sepoliaAccount
          ? sepoliaClient.readContract({
              address: COMPOUND_CUSDC_COMET,
              abi: COMPOUND_ABI,
              functionName: "balanceOf",
              args: [sepoliaAccount],
            })
          : Promise.resolve(0n),
      ]);
      const [supplyRate, walletBaseRaw] = await Promise.all([
        sepoliaClient.readContract({
          address: COMPOUND_CUSDC_COMET,
          abi: COMPOUND_ABI,
          functionName: "getSupplyRate",
          args: [utilRaw],
        }),
        sepoliaAccount
          ? sepoliaClient.readContract({
              address: baseToken,
              abi: ERC20_ABI,
              functionName: "balanceOf",
              args: [sepoliaAccount],
            })
          : Promise.resolve(0n),
      ]);
      const decimals = Number(dec);
      const totalAssets = Number(formatUnits(totalSupRaw, decimals));
      const totalBorrowed = Number(formatUnits(totalBorRaw, decimals));
      const availableLiquidity = Math.max(0, totalAssets - totalBorrowed);
      const utilizationBps = Math.round(Number(utilRaw) / 1e14);
      const apyBps = Math.round((Number(supplyRate) / 1e18) * 31_536_000 * 10_000);

      return [
        evaluatePoolHealth({
          poolId: "compound-v3-sepolia-usdc",
          poolName: "Compound V3 cUSDCv3",
          protocol: "Compound V3",
          symbol: "USDC",
          chain: "sepolia",
          address: COMPOUND_CUSDC_COMET,
          tokenAddress: baseToken,
          decimals,
          isActive: true,
          isFrozen: false,
          stakeSupported: false,
          userStaked: Number(formatUnits(userBalRaw, decimals)),
          walletBalance: Number(formatUnits(walletBaseRaw, decimals)),
          availableLiquidity,
          totalAssets,
          utilizationBps,
          apyBps,
        }),
      ];
    })(),
    (async () => {
      const tokens = await hederaClient.readContract({
        address: BONZO_DATA_PROVIDER,
        abi: BONZO_DP_ABI,
        functionName: "getAllReservesTokens",
      });
      return Promise.all(
        tokens.map(async (t) => {
          const [cfg, d] = await Promise.all([
            hederaClient.readContract({
              address: BONZO_DATA_PROVIDER,
              abi: BONZO_DP_ABI,
              functionName: "getReserveConfigurationData",
              args: [t.tokenAddress],
            }),
            hederaClient.readContract({
              address: BONZO_DATA_PROVIDER,
              abi: BONZO_DP_ABI,
              functionName: "getReserveData",
              args: [t.tokenAddress],
            }),
          ]);
          const decimals = Number(cfg[0]);
          const availRaw = d[0];
          const debtRaw = d[1] + d[2];
          const totalRaw = availRaw + debtRaw;
          const utilizationBps = totalRaw > 0n ? Number((debtRaw * 10_000n) / totalRaw) : 0;
          const apyBps = Number((d[3] * 10_000n) / 10n ** 27n);

          return evaluatePoolHealth({
            poolId: `bonzo-hedera-${t.symbol.toLowerCase()}`,
            poolName: `Bonzo ${t.symbol}`,
            protocol: "Bonzo Finance",
            symbol: t.symbol,
            chain: "hedera-testnet",
            address: BONZO_LENDING_POOL,
            tokenAddress: t.tokenAddress,
            decimals,
            isActive: cfg[8],
            isFrozen: cfg[9],
            stakeSupported: false,
            userStaked: 0,
            walletBalance: 0,
            availableLiquidity: Number(formatUnits(availRaw, decimals)),
            totalAssets: Number(formatUnits(totalRaw, decimals)),
            utilizationBps,
            apyBps,
          });
        })
      );
    })(),
    (async () => {
      const poolAddrs = [
        process.env.NEXT_PUBLIC_YIELD_POOL_A_ADDRESS?.trim() || "0x20F7DDB8A690593459fBB43B340ACdEc031309fE",
        process.env.NEXT_PUBLIC_YIELD_POOL_B_ADDRESS?.trim() || "0x5De5A212c3198579cF45038DF1CF77348463117A",
      ].filter((a): a is `0x${string}` => isAddress(a));
      return Promise.all(
        poolAddrs.map(async (poolAddr, idx) => {
          const [poolName, apyRaw, availRaw, totalRaw, utilRaw, assetAddr] = await Promise.all([
            sepoliaClient.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "poolName" }),
            sepoliaClient.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "apyBps" }),
            sepoliaClient.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "availableLiquidity" }),
            sepoliaClient.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "totalAssets" }),
            sepoliaClient.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "utilizationBps" }),
            sepoliaClient.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "asset" }),
          ]);
          const [symbol, dec, directRaw, walletRaw, vaultPos] = await Promise.all([
            sepoliaClient.readContract({ address: assetAddr, abi: ERC20_ABI, functionName: "symbol" }),
            sepoliaClient.readContract({ address: assetAddr, abi: ERC20_ABI, functionName: "decimals" }),
            sepoliaAccount
              ? sepoliaClient.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "previewRedeem", args: [sepoliaAccount] })
              : Promise.resolve(0n),
            sepoliaAccount
              ? sepoliaClient.readContract({ address: assetAddr, abi: ERC20_ABI, functionName: "balanceOf", args: [sepoliaAccount] })
              : Promise.resolve(0n),
            sepoliaAccount
              ? sepoliaClient
                  .readContract({
                    address: AUTOPILOT_VAULT_ADDRESS,
                    abi: AUTOPILOT_VAULT_VIEW_ABI,
                    functionName: "previewUserPosition",
                    args: [sepoliaAccount, 1, poolAddr, poolAddr, assetAddr],
                  })
                  .catch(() => [0n, 0n, 0n] as const)
              : Promise.resolve([0n, 0n, 0n] as const),
          ]);
          const decimals = Number(dec);
          const directStaked = Number(formatUnits(directRaw, decimals));
          const autopilotStandby = Number(formatUnits(vaultPos[0], decimals));
          const autopilotDeployed = Number(formatUnits(vaultPos[1], decimals));
          return evaluatePoolHealth({
            poolId: `guarded-sepolia-${idx === 0 ? "a" : "b"}-${symbol.toLowerCase()}`,
            poolName,
            protocol: "GuardedYieldPool",
            symbol,
            chain: "sepolia",
            address: poolAddr,
            tokenAddress: assetAddr,
            aTokenAddress: poolAddr,
            decimals,
            isActive: true,
            isFrozen: false,
            stakeSupported: true,
            userStaked: directStaked + autopilotDeployed,
            directStaked,
            autopilotDeployed,
            autopilotStandby,
            walletBalance: Number(formatUnits(walletRaw, decimals)),
            availableLiquidity: Number(formatUnits(availRaw, decimals)),
            totalAssets: Number(formatUnits(totalRaw, decimals)),
            utilizationBps: Number(utilRaw),
            apyBps: Number(apyRaw),
          });
        })
      );
    })(),
  ]);

  const discoveredPools: LiveDiscoveredPool[] = [
    ...(guardedRes.status === "fulfilled" ? guardedRes.value : []),
    ...(aaveRes.status === "fulfilled" ? aaveRes.value : []),
    ...(compRes.status === "fulfilled" ? compRes.value : []),
    ...(bonzoRes.status === "fulfilled" ? bonzoRes.value : []),
  ];

  const hederaHbarBalance =
    hedRes.status === "fulfilled" && typeof hedRes.value?.balance?.balance === "number"
      ? (hedRes.value.balance.balance / 100_000_000).toFixed(4)
      : null;

  const sepoliaEthBalance =
    ethBalRes.status === "fulfilled" && ethBalRes.value !== null
      ? Number(formatEther(ethBalRes.value)).toFixed(4)
      : null;

  return NextResponse.json({
    discoveredAtMs: Date.now(),
    hederaAccount,
    hederaHbarBalance,
    sepoliaAccount,
    agentSepoliaAccount,
    sepoliaEthBalance,
    bloxchainAccount,
    pools: discoveredPools,
  });
}
