import { NextResponse } from "next/server";
import { createPublicClient, defineChain, formatEther, formatUnits, http, parseAbi } from "viem";
import { sepolia } from "viem/chains";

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

const ERC20_ABI = parseAbi(["function balanceOf(address account) view returns (uint256)"]);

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
  if (pool.utilizationBps >= 9500) {
    severity = "CRITICAL";
    reasons.push(`Utilization spike ${(pool.utilizationBps / 100).toFixed(1)}% >= 95.0%`);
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

export async function GET() {
  const hederaAccount = process.env.NEXT_PUBLIC_HEDERA_ACCOUNT_ID || "0.0.11073932";
  const sepoliaAccount =
    (process.env.NEXT_PUBLIC_SEPOLIA_ACCOUNT as `0x${string}`) ||
    "0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400";
  const sepoliaRpc =
    process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
  const bloxchainAccount =
    process.env.NEXT_PUBLIC_BLOXCHAIN_ACCOUNT || "0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11";

  const sepoliaClient = createPublicClient({
    chain: sepolia,
    transport: http(sepoliaRpc, { timeout: 12_000 }),
  });
  const hederaClient = createPublicClient({
    chain: hederaTestnet,
    transport: http("https://testnet.hashio.io/api", { timeout: 10_000 }),
  });

  const [hedRes, ethBalRes, aaveRes, compRes, bonzoRes] = await Promise.allSettled([
    fetch(`https://testnet.mirrornode.hedera.com/api/v1/accounts/${hederaAccount}`, {
      cache: "no-store",
    }).then((r) => (r.ok ? (r.json() as Promise<{ balance?: { balance?: number } }>) : null)),
    sepoliaClient.getBalance({ address: sepoliaAccount }),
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
          const [cashRaw, userStakedRaw] = await Promise.all([
            sepoliaClient.readContract({
              address: r.tokenAddress,
              abi: ERC20_ABI,
              functionName: "balanceOf",
              args: [aTokenAddress],
            }),
            sepoliaClient.readContract({
              address: aTokenAddress,
              abi: ERC20_ABI,
              functionName: "balanceOf",
              args: [sepoliaAccount],
            }),
          ]);
          const debtRaw = d[3] + d[4];
          const totalRaw = cashRaw + debtRaw;
          const utilizationBps = totalRaw > 0n ? Number((debtRaw * 10_000n) / totalRaw) : 0;
          const apyBps = Number((d[5] * 10_000n) / 10n ** 27n);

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
            userStaked: Number(formatUnits(userStakedRaw, decimals)),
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
        sepoliaClient.readContract({
          address: COMPOUND_CUSDC_COMET,
          abi: COMPOUND_ABI,
          functionName: "balanceOf",
          args: [sepoliaAccount],
        }),
      ]);
      const supplyRate = await sepoliaClient.readContract({
        address: COMPOUND_CUSDC_COMET,
        abi: COMPOUND_ABI,
        functionName: "getSupplyRate",
        args: [utilRaw],
      });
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
            availableLiquidity: Number(formatUnits(availRaw, decimals)),
            totalAssets: Number(formatUnits(totalRaw, decimals)),
            utilizationBps,
            apyBps,
          });
        })
      );
    })(),
  ]);

  const discoveredPools: LiveDiscoveredPool[] = [
    ...(aaveRes.status === "fulfilled" ? aaveRes.value : []),
    ...(compRes.status === "fulfilled" ? compRes.value : []),
    ...(bonzoRes.status === "fulfilled" ? bonzoRes.value : []),
  ];

  const hederaHbarBalance =
    hedRes.status === "fulfilled" && typeof hedRes.value?.balance?.balance === "number"
      ? (hedRes.value.balance.balance / 100_000_000).toFixed(4)
      : null;

  const sepoliaEthBalance =
    ethBalRes.status === "fulfilled" ? Number(formatEther(ethBalRes.value)).toFixed(4) : null;

  return NextResponse.json({
    discoveredAtMs: Date.now(),
    hederaAccount,
    hederaHbarBalance,
    sepoliaAccount,
    sepoliaEthBalance,
    bloxchainAccount,
    pools: discoveredPools,
  });
}
