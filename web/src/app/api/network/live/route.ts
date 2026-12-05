import { NextResponse } from "next/server";
import { createPublicClient, defineChain, formatEther, formatUnits, http, parseAbi } from "viem";
import { sepolia } from "viem/chains";

const hederaTestnet = defineChain({
  id: 296,
  name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 8 },
  rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } },
});

const BONZO_DATA_PROVIDER = "0x121A2AFFA5f595175E60E01EAeF0deC43Cc3b024" as const;
const BONZO_ABI = parseAbi([
  "function getAllReservesTokens() view returns ((string symbol, address tokenAddress)[])",
  "function getReserveData(address asset) view returns (uint256 availableLiquidity, uint256 totalStableDebt, uint256 totalVariableDebt, uint256 liquidityRate, uint256 variableBorrowRate, uint256 stableBorrowRate, uint256 averageStableBorrowRate, uint256 liquidityIndex, uint256 variableBorrowIndex, uint40 lastUpdateTimestamp)",
]);

const POOL_ABI = parseAbi([
  "function poolName() view returns (string)",
  "function apyBps() view returns (uint256)",
  "function availableLiquidity() view returns (uint256)",
  "function utilizationBps() view returns (uint256)",
]);

export async function GET() {
  const hederaAccount = process.env.NEXT_PUBLIC_HEDERA_ACCOUNT_ID || "0.0.11073932";
  const sepoliaAccount =
    (process.env.NEXT_PUBLIC_SEPOLIA_ACCOUNT as `0x${string}`) ||
    "0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400";
  const sepoliaRpc =
    process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";

  const poolA = process.env.NEXT_PUBLIC_POOL_A_ADDRESS as `0x${string}` | undefined;
  const poolB = process.env.NEXT_PUBLIC_POOL_B_ADDRESS as `0x${string}` | undefined;
  const bloxchainAccount = process.env.NEXT_PUBLIC_BLOXCHAIN_ACCOUNT || null;

  let hederaHbarBalance: string | null = null;
  let sepoliaEthBalance: string | null = null;
  const sepoliaPools: Array<{
    poolId: string;
    poolName: string;
    address: string;
    apyBps: number;
    availableLiquidity: number;
    utilizationBps: number;
  }> = [];
  const bonzoMarkets: Array<{
    symbol: string;
    tokenAddress: string;
    supplyApyPct: number;
    utilizationPct: number;
  }> = [];

  try {
    const res = await fetch(
      `https://testnet.mirrornode.hedera.com/api/v1/accounts/${hederaAccount}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const json = (await res.json()) as { balance?: { balance?: number } };
      if (typeof json?.balance?.balance === "number") {
        hederaHbarBalance = (json.balance.balance / 100_000_000).toFixed(4);
      }
    }
  } catch {
    // non-fatal
  }

  try {
    const sepoliaClient = createPublicClient({ chain: sepolia, transport: http(sepoliaRpc) });
    const wei = await sepoliaClient.getBalance({ address: sepoliaAccount });
    sepoliaEthBalance = Number(formatEther(wei)).toFixed(4);

    if (poolA && poolB) {
      for (const [poolId, addr] of [
        ["sepolia-pool-a", poolA],
        ["sepolia-pool-b", poolB],
      ] as const) {
        const [poolName, apyBps, avail, util] = await Promise.all([
          sepoliaClient.readContract({ address: addr, abi: POOL_ABI, functionName: "poolName" }),
          sepoliaClient.readContract({ address: addr, abi: POOL_ABI, functionName: "apyBps" }),
          sepoliaClient.readContract({
            address: addr,
            abi: POOL_ABI,
            functionName: "availableLiquidity",
          }),
          sepoliaClient.readContract({
            address: addr,
            abi: POOL_ABI,
            functionName: "utilizationBps",
          }),
        ]);
        sepoliaPools.push({
          poolId,
          poolName,
          address: addr,
          apyBps: Number(apyBps),
          availableLiquidity: Number(formatUnits(avail, 6)),
          utilizationBps: Number(util),
        });
      }
    }
  } catch {
    // non-fatal
  }

  try {
    const hederaClient = createPublicClient({
      chain: hederaTestnet,
      transport: http("https://testnet.hashio.io/api", { timeout: 6000 }),
    });
    const tokens = await hederaClient.readContract({
      address: BONZO_DATA_PROVIDER,
      abi: BONZO_ABI,
      functionName: "getAllReservesTokens",
    });

    for (const token of tokens.slice(0, 4)) {
      const d = await hederaClient.readContract({
        address: BONZO_DATA_PROVIDER,
        abi: BONZO_ABI,
        functionName: "getReserveData",
        args: [token.tokenAddress],
      });
      const available = d[0];
      const totalDebt = d[1] + d[2];
      const total = available + totalDebt;
      const utilizationPct = total > 0n ? Number((totalDebt * 10_000n) / total) / 100 : 0;
      const supplyApyPct = Number((d[3] * 10_000n) / 10n ** 27n) / 100;
      bonzoMarkets.push({
        symbol: token.symbol,
        tokenAddress: token.tokenAddress,
        supplyApyPct: Number(supplyApyPct.toFixed(2)),
        utilizationPct: Number(utilizationPct.toFixed(2)),
      });
    }
  } catch {
    // non-fatal
  }

  return NextResponse.json({
    hederaAccount,
    hederaHbarBalance,
    sepoliaAccount,
    sepoliaEthBalance,
    bloxchainAccount,
    sepoliaPools,
    bonzoMarkets,
    fetchedAt: new Date().toISOString(),
  });
}
