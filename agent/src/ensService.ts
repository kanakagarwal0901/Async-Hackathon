import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";

// Canonical ENSv2 UniversalResolverV2 proxy on Ethereum Mainnet & Sepolia
export const ENSV2_UNIVERSAL_RESOLVER_SEPOLIA =
  "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe" as const;

export interface ResolvedAgentIdentity {
  ensName: string;
  resolvedAddress: string | null;
  universalResolver: string;
  network: "sepolia";
  records: {
    agentType: string | null;
    maxTvlDropPct: number | null;
    windowSec: number | null;
    x402Endpoint: string | null;
    bloxchainAccount: string | null;
    hederaAccount: string | null;
    description: string | null;
    a2aEndpoint: string | null;
    mcpEndpoint: string | null;
    registry: string | null;
    paymentAssets: string | null;
    operatedAccounts: string | null;
  };
  resolvedLive: boolean;
  error?: string;
}

/**
 * Resolves an ENSv2 agent identity & its ENSIP-25/26 policy text records live on Sepolia
 * via UniversalResolverV2 (zero hard-coded fallback addresses for resolution).
 */
export async function resolveAgentEnsOnSepolia(
  ensName: string,
  rpcUrl = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com"
): Promise<ResolvedAgentIdentity> {
  const client = createPublicClient({
    chain: sepolia,
    transport: http(rpcUrl, { batch: { wait: 25 }, timeout: 15_000 }),
  });

  const emptyRecords = {
    agentType: null,
    maxTvlDropPct: null,
    windowSec: null,
    x402Endpoint: null,
    bloxchainAccount: null,
    hederaAccount: null,
    description: null,
    a2aEndpoint: null,
    mcpEndpoint: null,
    registry: null,
    paymentAssets: null,
    operatedAccounts: null,
  };

  try {
    const normalized = normalize(ensName.trim());

    const [
      resolvedAddress,
      agentType,
      maxTvlDropPctRaw,
      windowSecRaw,
      x402Endpoint,
      bloxchainAccount,
      hederaAccount,
      description,
      a2aEndpoint,
      mcpEndpoint,
      registry,
      paymentAssets,
      operatedAccounts,
    ] = await Promise.all([
      client.getEnsAddress({
        name: normalized,
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "agent.type",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "policy.max_tvl_drop_pct",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "policy.window_sec",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "agent.x402_endpoint",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "agent.bloxchain_account",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "agent.hedera_account",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "description",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "agent.a2a",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "agent.mcp",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "agent.registry",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "agent.payment_assets",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
      client.getEnsText({
        name: normalized,
        key: "agent.operated_accounts",
        universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      }),
    ]);

    const parsedDrop = maxTvlDropPctRaw ? Number(maxTvlDropPctRaw) : null;
    const parsedWindow = windowSecRaw ? Number(windowSecRaw) : null;

    return {
      ensName: normalized,
      resolvedAddress: resolvedAddress ?? null,
      universalResolver: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      network: "sepolia",
      records: {
        agentType: agentType ?? null,
        maxTvlDropPct: Number.isFinite(parsedDrop) ? parsedDrop : null,
        windowSec: Number.isFinite(parsedWindow) ? parsedWindow : null,
        x402Endpoint: x402Endpoint ?? null,
        bloxchainAccount: bloxchainAccount ?? null,
        hederaAccount: hederaAccount ?? null,
        description: description ?? null,
        a2aEndpoint: a2aEndpoint ?? null,
        mcpEndpoint: mcpEndpoint ?? null,
        registry: registry ?? null,
        paymentAssets: paymentAssets ?? null,
        operatedAccounts: operatedAccounts ?? null,
      },
      resolvedLive: Boolean(resolvedAddress),
    };
  } catch (err) {
    return {
      ensName,
      resolvedAddress: null,
      universalResolver: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      network: "sepolia",
      records: emptyRecords,
      resolvedLive: false,
      error: err instanceof Error ? err.message : "Failed to resolve ENS name on Sepolia",
    };
  }
}
