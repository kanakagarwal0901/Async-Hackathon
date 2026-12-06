import {
  Address,
  Hex,
  createPublicClient,
  defineChain,
  formatEther,
  formatUnits,
  http,
  isAddress,
  parseAbi,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { PoolSnapshot } from "./anomalyDetector.js";

/**
 * Protocol-level on-chain registries (NO individual pool addresses in .env).
 * Every pool & reserve is discovered dynamically at runtime from these on-chain factories/providers.
 */
export const PROTOCOL_REGISTRIES = {
  aaveV3Sepolia: {
    addressesProvider: "0x012bAC54348C0E635dCAc9D5FB99f06F24136C9A" as Address,
    wethGateway: "0x387d311e47e80b498169e6fb51d3193167d89F7D" as Address,
    faucet: "0xC959483DBa39aa9E78757139af0e9a2EDEb3f42D" as Address,
  },
  compoundV3Sepolia: {
    cUsdcComet: "0xAec1F48e02Cfb822Be958B68C7957156EB3F0b6e" as Address,
  },
  bonzoHederaTestnet: {
    dataProvider: "0x121A2AFFA5f595175E60E01EAeF0deC43Cc3b024" as Address,
    lendingPool: "0xf67DBe9bD1B331cA379c44b5562EAa1CE831EbC2" as Address,
    wethGateway: "0x16197Ef10F26De77C9873d075f8774BdEc20A75d" as Address,
  },
  guardedPoolsSepolia: {
    poolA: (process.env.YIELD_POOL_A_ADDRESS?.trim() || "0x20F7DDB8A690593459fBB43B340ACdEc031309fE") as Address,
    poolB: (process.env.YIELD_POOL_B_ADDRESS?.trim() || "0x5De5A212c3198579cF45038DF1CF77348463117A") as Address,
  },
} as const;

export const hederaTestnetChain = defineChain({
  id: 296,
  name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 8 },
  rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } },
});

const AAVE_PROVIDER_ABI = parseAbi([
  "function getPool() view returns (address)",
  "function getPoolDataProvider() view returns (address)",
  "function getPriceOracle() view returns (address)",
]);

const AAVE_ORACLE_ABI = parseAbi([
  "function getAssetsPrices(address[] assets) view returns (uint256[])",
]);

const AAVE_DATA_PROVIDER_ABI = parseAbi([
  "function getAllReservesTokens() view returns ((string symbol, address tokenAddress)[])",
  "function getReserveTokensAddresses(address asset) view returns (address aTokenAddress, address stableDebtTokenAddress, address variableDebtTokenAddress)",
  "function getReserveConfigurationData(address asset) view returns (uint256 decimals, uint256 ltv, uint256 liquidationThreshold, uint256 liquidationBonus, uint256 reserveFactor, bool usageAsCollateralEnabled, bool borrowingEnabled, bool stableBorrowRateEnabled, bool isActive, bool isFrozen)",
  "function getReserveData(address asset) view returns (uint256 unbacked, uint256 accruedToTreasuryScaled, uint256 totalAToken, uint256 totalStableDebt, uint256 totalVariableDebt, uint256 liquidityRate, uint256 variableBorrowRate, uint256 stableBorrowRate, uint256 averageStableBorrowRate, uint256 liquidityIndex, uint256 variableBorrowIndex, uint40 lastUpdateTimestamp)",
]);

const BONZO_DATA_PROVIDER_ABI = parseAbi([
  "function getAllReservesTokens() view returns ((string symbol, address tokenAddress)[])",
  "function getReserveConfigurationData(address asset) view returns (uint256 decimals, uint256 ltv, uint256 liquidationThreshold, uint256 liquidationBonus, uint256 reserveFactor, bool usageAsCollateralEnabled, bool borrowingEnabled, bool stableBorrowRateEnabled, bool isActive, bool isFrozen)",
  "function getReserveData(address asset) view returns (uint256 availableLiquidity, uint256 totalStableDebt, uint256 totalVariableDebt, uint256 liquidityRate, uint256 variableBorrowRate, uint256 stableBorrowRate, uint256 averageStableBorrowRate, uint256 liquidityIndex, uint256 variableBorrowIndex, uint40 lastUpdateTimestamp)",
]);

const COMPOUND_COMET_ABI = parseAbi([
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

const AUTOPILOT_VAULT_VIEW_ABI = parseAbi([
  "function previewUserPosition(address user, uint8 kind, address pool, address shareKey, address token) view returns (uint256 standbyAssets, uint256 deployedAssets, uint256 totalAssets)",
]);

export function getAutopilotVaultAddress(): Address | null {
  const raw = (process.env.SENTINEL_AUTOPILOT_VAULT_ADDRESS || "").trim();
  if (raw && /^0x[0-9a-fA-F]{40}$/.test(raw)) return raw as Address;
  return "0xf1dB68F11D1E9c9Ad82c1bc52aaA7bF2fE26836B" as Address;
}

export interface DiscoveryResult {
  discoveredAtMs: number;
  callerAddress: string | null;
  agentSepoliaAddress: string | null;
  agentSepoliaEthBalance: string | null;
  agentHederaAccountId: string | null;
  agentHederaHbarBalance: string | null;
  aavePoolAddress: Address | null;
  autopilotVaultAddress: Address | null;
  protocols: Array<{
    name: string;
    chain: string;
    registry: string;
    poolCount: number;
    live: boolean;
    error?: string;
  }>;
  pools: PoolSnapshot[];
}

export function getAgentSepoliaAddress(): Address | null {
  const raw = (process.env.SEPOLIA_PRIVATE_KEY || "").trim();
  if (!raw) return null;
  const hex = (raw.startsWith("0x") ? raw : `0x${raw}`) as Hex;
  try {
    return privateKeyToAccount(hex).address;
  } catch {
    return null;
  }
}

export function getTreasuryAddress(): Address | null {
  const raw = (process.env.TREASURY_ADDRESS || "").trim();
  if (raw && isAddress(raw)) return raw as Address;
  return getAgentSepoliaAddress();
}

function createSepoliaBatchClient(sepoliaRpcUrl: string) {
  return createPublicClient({
    chain: sepolia,
    batch: { multicall: { wait: 25, batchSize: 1024 } },
    transport: http(sepoliaRpcUrl, { batch: { wait: 20 }, timeout: 10_000 }),
  });
}

async function safePreviewUserPosition(
  client: ReturnType<typeof createSepoliaBatchClient>,
  vaultAddr: Address,
  args: readonly [Address, number, Address, Address, Address]
): Promise<readonly [bigint, bigint, bigint]> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await client.readContract({
        address: vaultAddr,
        abi: AUTOPILOT_VAULT_VIEW_ABI,
        functionName: "previewUserPosition",
        args,
      });
    } catch {
      if (attempt === 1) await new Promise((r) => setTimeout(r, 200));
    }
  }
  return [0n, 0n, 0n] as const;
}

async function discoverAaveV3Sepolia(
  client: ReturnType<typeof createSepoliaBatchClient>,
  agentAddress: Address | null
): Promise<{
  poolAddress: Address;
  pools: PoolSnapshot[];
}> {

  const [poolAddress, dataProviderAddress, oracleAddress, blockNumberRaw] = await Promise.all([
    client.readContract({
      address: PROTOCOL_REGISTRIES.aaveV3Sepolia.addressesProvider,
      abi: AAVE_PROVIDER_ABI,
      functionName: "getPool",
    }),
    client.readContract({
      address: PROTOCOL_REGISTRIES.aaveV3Sepolia.addressesProvider,
      abi: AAVE_PROVIDER_ABI,
      functionName: "getPoolDataProvider",
    }),
    client.readContract({
      address: PROTOCOL_REGISTRIES.aaveV3Sepolia.addressesProvider,
      abi: AAVE_PROVIDER_ABI,
      functionName: "getPriceOracle",
    }),
    client.getBlockNumber(),
  ]);

  const reserves = await client.readContract({
    address: dataProviderAddress,
    abi: AAVE_DATA_PROVIDER_ABI,
    functionName: "getAllReservesTokens",
  });

  const oraclePricesRaw = await client
    .readContract({
      address: oracleAddress,
      abi: AAVE_ORACLE_ABI,
      functionName: "getAssetsPrices",
      args: [reserves.map((r) => r.tokenAddress)],
    })
    .catch(() => [] as bigint[]);

  const now = Date.now();
  const blockNumber = Number(blockNumberRaw);
  const pools = await Promise.all(
    reserves.map(async (reserve, idx): Promise<PoolSnapshot> => {
      const [cfg, data, tokenAddrs] = await Promise.all([
        client.readContract({
          address: dataProviderAddress,
          abi: AAVE_DATA_PROVIDER_ABI,
          functionName: "getReserveConfigurationData",
          args: [reserve.tokenAddress],
        }),
        client.readContract({
          address: dataProviderAddress,
          abi: AAVE_DATA_PROVIDER_ABI,
          functionName: "getReserveData",
          args: [reserve.tokenAddress],
        }),
        client.readContract({
          address: dataProviderAddress,
          abi: AAVE_DATA_PROVIDER_ABI,
          functionName: "getReserveTokensAddresses",
          args: [reserve.tokenAddress],
        }),
      ]);

      const decimals = Number(cfg[0]);
      const isActive = cfg[8];
      const isFrozen = cfg[9];
      const aTokenAddress = tokenAddrs[0];

      const vaultAddr = getAutopilotVaultAddress();
      // Read real on-chain liquid cash sitting in the aToken contract, plus wallet's staked aToken, autopilot vault position & wallet ERC20 balances
      const [cashRaw, userATokenBal, walletTokenBal, vaultPos] = await Promise.all([
        client.readContract({
          address: reserve.tokenAddress,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [aTokenAddress],
        }),
        agentAddress
          ? client.readContract({
              address: aTokenAddress,
              abi: ERC20_ABI,
              functionName: "balanceOf",
              args: [agentAddress],
            })
          : Promise.resolve(0n),
        agentAddress
          ? client.readContract({
              address: reserve.tokenAddress,
              abi: ERC20_ABI,
              functionName: "balanceOf",
              args: [agentAddress],
            })
          : Promise.resolve(0n),
        agentAddress && vaultAddr
          ? safePreviewUserPosition(client, vaultAddr, [
              agentAddress,
              0,
              poolAddress,
              aTokenAddress,
              reserve.tokenAddress,
            ])
          : Promise.resolve([0n, 0n, 0n] as const),
      ]);

      const totalDebtRaw = data[3] + data[4];
      const totalSupplyRaw = cashRaw + totalDebtRaw;
      const utilizationBps =
        totalSupplyRaw > 0n ? Number((totalDebtRaw * 10_000n) / totalSupplyRaw) : 0;
      const apyBps = Number((data[5] * 10_000n) / 10n ** 27n);

      const availableLiquidity = Number(formatUnits(cashRaw, decimals));
      const totalAssets = Number(formatUnits(totalSupplyRaw, decimals));
      const directStaked = Number(formatUnits(userATokenBal, decimals));
      const autopilotStandby = Number(formatUnits(vaultPos[0], decimals));
      const autopilotDeployed = Number(formatUnits(vaultPos[1], decimals));
      const userStaked = directStaked + autopilotDeployed;
      const walletBalance = Number(formatUnits(walletTokenBal, decimals));
      const rawOracle = oraclePricesRaw[idx];
      const oraclePriceUsd =
        typeof rawOracle === "bigint" && rawOracle > 0n
          ? Number(formatUnits(rawOracle, 8))
          : undefined;
      const sharePrice = Number(formatUnits(data[9], 27));

      return {
        poolId: `aave-v3-sepolia-${reserve.symbol.toLowerCase()}`,
        poolName: `Aave V3 ${reserve.symbol}`,
        protocol: "Aave V3",
        symbol: reserve.symbol,
        chain: "sepolia",
        address: poolAddress,
        tokenAddress: reserve.tokenAddress,
        aTokenAddress,
        decimals,
        isActive,
        isFrozen,
        stakeSupported: isActive && !isFrozen,
        stakerAddress: agentAddress,
        userStaked,
        directStaked,
        autopilotDeployed,
        autopilotStandby,
        walletBalance,
        timestampMs: now,
        blockNumber,
        availableLiquidity,
        totalAssets,
        utilizationBps,
        apyBps,
        oraclePriceUsd,
        sharePrice,
      };
    })
  );

  return { poolAddress, pools };
}

async function discoverCompoundV3Sepolia(
  client: ReturnType<typeof createSepoliaBatchClient>,
  agentAddress: Address | null
): Promise<PoolSnapshot[]> {

  const comet = PROTOCOL_REGISTRIES.compoundV3Sepolia.cUsdcComet;
  const [utilRaw, totalSupRaw, totalBorRaw, dec, baseToken, userBalRaw] = await Promise.all([
    client.readContract({ address: comet, abi: COMPOUND_COMET_ABI, functionName: "getUtilization" }),
    client.readContract({ address: comet, abi: COMPOUND_COMET_ABI, functionName: "totalSupply" }),
    client.readContract({ address: comet, abi: COMPOUND_COMET_ABI, functionName: "totalBorrow" }),
    client.readContract({ address: comet, abi: COMPOUND_COMET_ABI, functionName: "decimals" }),
    client.readContract({ address: comet, abi: COMPOUND_COMET_ABI, functionName: "baseToken" }),
    agentAddress
      ? client.readContract({
          address: comet,
          abi: COMPOUND_COMET_ABI,
          functionName: "balanceOf",
          args: [agentAddress],
        })
      : Promise.resolve(0n),
  ]);

  const [supplyRatePerSec, walletBaseBalRaw] = await Promise.all([
    client.readContract({
      address: comet,
      abi: COMPOUND_COMET_ABI,
      functionName: "getSupplyRate",
      args: [utilRaw],
    }),
    agentAddress
      ? client.readContract({
          address: baseToken,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [agentAddress],
        })
      : Promise.resolve(0n),
  ]);

  const decimals = Number(dec);
  const totalAssets = Number(formatUnits(totalSupRaw, decimals));
  const totalBorrowed = Number(formatUnits(totalBorRaw, decimals));
  const availableLiquidity = Math.max(0, totalAssets - totalBorrowed);
  const utilizationBps = Math.round(Number(utilRaw) / 1e14); // 1e18 = 100% = 10000 bps
  const secondsPerYear = 31_536_000;
  const apyBps = Math.round((Number(supplyRatePerSec) / 1e18) * secondsPerYear * 10_000);

  return [
    {
      poolId: "compound-v3-sepolia-usdc",
      poolName: "Compound V3 cUSDCv3",
      protocol: "Compound V3",
      symbol: "USDC",
      chain: "sepolia",
      address: comet,
      tokenAddress: baseToken,
      decimals,
      isActive: true,
      isFrozen: false,
      stakeSupported: false,
      stakerAddress: agentAddress,
      userStaked: Number(formatUnits(userBalRaw, decimals)),
      walletBalance: Number(formatUnits(walletBaseBalRaw, decimals)),
      timestampMs: Date.now(),
      availableLiquidity,
      totalAssets,
      utilizationBps,
      apyBps,
    },
  ];
}

async function discoverBonzoHederaTestnet(): Promise<PoolSnapshot[]> {
  const client = createPublicClient({
    chain: hederaTestnetChain,
    transport: http(process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api", {
      batch: { wait: 25 },
      timeout: 6_000,
    }),
  });

  const tokens = await client.readContract({
    address: PROTOCOL_REGISTRIES.bonzoHederaTestnet.dataProvider,
    abi: BONZO_DATA_PROVIDER_ABI,
    functionName: "getAllReservesTokens",
  });

  const now = Date.now();
  const pools = await Promise.all(
    tokens.map(async (token): Promise<PoolSnapshot> => {
      const [cfg, d] = await Promise.all([
        client.readContract({
          address: PROTOCOL_REGISTRIES.bonzoHederaTestnet.dataProvider,
          abi: BONZO_DATA_PROVIDER_ABI,
          functionName: "getReserveConfigurationData",
          args: [token.tokenAddress],
        }),
        client.readContract({
          address: PROTOCOL_REGISTRIES.bonzoHederaTestnet.dataProvider,
          abi: BONZO_DATA_PROVIDER_ABI,
          functionName: "getReserveData",
          args: [token.tokenAddress],
        }),
      ]);

      const decimals = Number(cfg[0]);
      const isActive = cfg[8];
      const isFrozen = cfg[9];
      const availRaw = d[0];
      const debtRaw = d[1] + d[2];
      const totalRaw = availRaw + debtRaw;
      const utilizationBps = totalRaw > 0n ? Number((debtRaw * 10_000n) / totalRaw) : 0;
      const apyBps = Number((d[3] * 10_000n) / 10n ** 27n);

      return {
        poolId: `bonzo-hedera-${token.symbol.toLowerCase()}`,
        poolName: `Bonzo ${token.symbol}`,
        protocol: "Bonzo Finance",
        symbol: token.symbol,
        chain: "hedera-testnet",
        address: PROTOCOL_REGISTRIES.bonzoHederaTestnet.lendingPool,
        tokenAddress: token.tokenAddress,
        decimals,
        isActive,
        isFrozen,
        stakeSupported: false,
        userStaked: 0,
        timestampMs: now,
        availableLiquidity: Number(formatUnits(availRaw, decimals)),
        totalAssets: Number(formatUnits(totalRaw, decimals)),
        utilizationBps,
        apyBps,
      };
    })
  );

  return pools;
}

async function discoverGuardedYieldPoolsSepolia(
  client: ReturnType<typeof createSepoliaBatchClient>,
  agentAddress: Address | null
): Promise<PoolSnapshot[]> {

  const poolAddrs = [
    process.env.YIELD_POOL_A_ADDRESS?.trim() || PROTOCOL_REGISTRIES.guardedPoolsSepolia.poolA,
    process.env.YIELD_POOL_B_ADDRESS?.trim() || PROTOCOL_REGISTRIES.guardedPoolsSepolia.poolB,
  ].filter((a): a is Address => /^0x[0-9a-fA-F]{40}$/.test(a));

  if (poolAddrs.length === 0) return [];

  const vaultAddr = getAutopilotVaultAddress();
  const [blockNumberRaw] = await Promise.all([client.getBlockNumber()]);
  const blockNumber = Number(blockNumberRaw);
  const now = Date.now();

  const pools = await Promise.all(
    poolAddrs.map(async (poolAddr, idx): Promise<PoolSnapshot> => {
      const [poolName, apyRaw, availRaw, totalRaw, utilRaw, assetAddr] = await Promise.all([
        client.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "poolName" }),
        client.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "apyBps" }),
        client.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "availableLiquidity" }),
        client.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "totalAssets" }),
        client.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "utilizationBps" }),
        client.readContract({ address: poolAddr, abi: GUARDED_POOL_ABI, functionName: "asset" }),
      ]);

      const [symbol, dec, directBalRaw, walletBalRaw, vaultPos] = await Promise.all([
        client.readContract({ address: assetAddr, abi: ERC20_ABI, functionName: "symbol" }),
        client.readContract({ address: assetAddr, abi: ERC20_ABI, functionName: "decimals" }),
        agentAddress
          ? client.readContract({
              address: poolAddr,
              abi: GUARDED_POOL_ABI,
              functionName: "previewRedeem",
              args: [agentAddress],
            })
          : Promise.resolve(0n),
        agentAddress
          ? client.readContract({
              address: assetAddr,
              abi: ERC20_ABI,
              functionName: "balanceOf",
              args: [agentAddress],
            })
          : Promise.resolve(0n),
        agentAddress && vaultAddr
          ? safePreviewUserPosition(client, vaultAddr, [
              agentAddress,
              1,
              poolAddr,
              poolAddr,
              assetAddr,
            ])
          : Promise.resolve([0n, 0n, 0n] as const),
      ]);

      const decimals = Number(dec);
      const directStaked = Number(formatUnits(directBalRaw, decimals));
      const autopilotStandby = Number(formatUnits(vaultPos[0], decimals));
      const autopilotDeployed = Number(formatUnits(vaultPos[1], decimals));

      return {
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
        stakerAddress: agentAddress,
        userStaked: directStaked + autopilotDeployed,
        directStaked,
        autopilotDeployed,
        autopilotStandby,
        walletBalance: Number(formatUnits(walletBalRaw, decimals)),
        timestampMs: now,
        blockNumber,
        availableLiquidity: Number(formatUnits(availRaw, decimals)),
        totalAssets: Number(formatUnits(totalRaw, decimals)),
        utilizationBps: Number(utilRaw),
        apyBps: Number(apyRaw),
      };
    })
  );

  return pools;
}

/**
 * Dynamically discovers every deployed yield reserve across Aave V3 Sepolia,
 * Compound V3 Sepolia, GuardedYieldPool Sepolia, and Bonzo Finance Hedera Testnet.
 */
export async function discoverAllOnChainPools(
  callerAddress?: Address | null
): Promise<DiscoveryResult> {
  const sepoliaRpcUrl =
    process.env.SEPOLIA_RPC_URL?.trim() || "https://ethereum-sepolia-rpc.publicnode.com";
  const agentSepoliaAddress = getAgentSepoliaAddress();
  // Keep user-connected callerAddress strictly separate from the backend operator wallet.
  // When no MetaMask wallet is connected (callerAddress is null/undefined), user balances
  // and userStaked positions must be 0 rather than leaking the agent deployer's holdings.
  const targetCaller = callerAddress ?? null;
  const agentHederaAccountId = process.env.HEDERA_ACCOUNT_ID?.trim() || null;

  const sepoliaClient = createSepoliaBatchClient(sepoliaRpcUrl);

  const [aaveRes, compRes, bonzoRes, guardedRes, ethBalRes, hbarBalRes] = await Promise.allSettled([
    discoverAaveV3Sepolia(sepoliaClient, targetCaller),
    discoverCompoundV3Sepolia(sepoliaClient, targetCaller),
    discoverBonzoHederaTestnet(),
    discoverGuardedYieldPoolsSepolia(sepoliaClient, targetCaller),
    agentSepoliaAddress ? sepoliaClient.getBalance({ address: agentSepoliaAddress }) : Promise.resolve(null),
    agentHederaAccountId
      ? fetch(`https://testnet.mirrornode.hedera.com/api/v1/accounts/${agentHederaAccountId}`, {
          signal: AbortSignal.timeout(8000),
        }).then((r) => (r.ok ? (r.json() as Promise<{ balance?: { balance?: number } }>) : null))
      : Promise.resolve(null),
  ]);

  const protocols: DiscoveryResult["protocols"] = [];
  const pools: PoolSnapshot[] = [];
  let aavePoolAddress: Address | null = null;

  if (guardedRes.status === "fulfilled" && guardedRes.value.length > 0) {
    pools.push(...guardedRes.value);
    protocols.push({
      name: "GuardedYieldPool",
      chain: "sepolia",
      registry: PROTOCOL_REGISTRIES.guardedPoolsSepolia.poolA,
      poolCount: guardedRes.value.length,
      live: true,
    });
  }

  if (aaveRes.status === "fulfilled") {
    aavePoolAddress = aaveRes.value.poolAddress;
    pools.push(...aaveRes.value.pools);
    protocols.push({
      name: "Aave V3",
      chain: "sepolia",
      registry: PROTOCOL_REGISTRIES.aaveV3Sepolia.addressesProvider,
      poolCount: aaveRes.value.pools.length,
      live: true,
    });
  } else {
    protocols.push({
      name: "Aave V3",
      chain: "sepolia",
      registry: PROTOCOL_REGISTRIES.aaveV3Sepolia.addressesProvider,
      poolCount: 0,
      live: false,
      error: aaveRes.reason instanceof Error ? aaveRes.reason.message : String(aaveRes.reason),
    });
  }

  if (compRes.status === "fulfilled") {
    pools.push(...compRes.value);
    protocols.push({
      name: "Compound V3",
      chain: "sepolia",
      registry: PROTOCOL_REGISTRIES.compoundV3Sepolia.cUsdcComet,
      poolCount: compRes.value.length,
      live: true,
    });
  } else {
    protocols.push({
      name: "Compound V3",
      chain: "sepolia",
      registry: PROTOCOL_REGISTRIES.compoundV3Sepolia.cUsdcComet,
      poolCount: 0,
      live: false,
      error: compRes.reason instanceof Error ? compRes.reason.message : String(compRes.reason),
    });
  }

  if (bonzoRes.status === "fulfilled") {
    pools.push(...bonzoRes.value);
    protocols.push({
      name: "Bonzo Finance",
      chain: "hedera-testnet",
      registry: PROTOCOL_REGISTRIES.bonzoHederaTestnet.dataProvider,
      poolCount: bonzoRes.value.length,
      live: true,
    });
  } else {
    protocols.push({
      name: "Bonzo Finance",
      chain: "hedera-testnet",
      registry: PROTOCOL_REGISTRIES.bonzoHederaTestnet.dataProvider,
      poolCount: 0,
      live: false,
      error: bonzoRes.reason instanceof Error ? bonzoRes.reason.message : String(bonzoRes.reason),
    });
  }

  const agentSepoliaEthBalance =
    ethBalRes.status === "fulfilled" && ethBalRes.value !== null
      ? Number(formatEther(ethBalRes.value)).toFixed(4)
      : null;

  const hbarTinybars =
    hbarBalRes.status === "fulfilled" ? hbarBalRes.value?.balance?.balance : undefined;
  const agentHederaHbarBalance =
    typeof hbarTinybars === "number" ? (hbarTinybars / 100_000_000).toFixed(4) : null;

  return {
    discoveredAtMs: Date.now(),
    callerAddress: targetCaller,
    agentSepoliaAddress,
    agentSepoliaEthBalance,
    agentHederaAccountId,
    agentHederaHbarBalance,
    aavePoolAddress,
    autopilotVaultAddress: getAutopilotVaultAddress(),
    protocols,
    pools,
  };
}
