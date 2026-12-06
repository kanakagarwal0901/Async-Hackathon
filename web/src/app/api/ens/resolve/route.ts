import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";

const ENSV2_UNIVERSAL_RESOLVER_SEPOLIA =
  "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe" as const;
const ENSV2_MANAGED_RESOLVER_SEPOLIA =
  "0x6d80F2172CFdEc5730fE683860C33d26fC42e6F1" as const;

async function queryResolver(
  client: ReturnType<typeof createPublicClient>,
  normalized: string,
  universalResolverAddress: `0x${string}`
) {
  const [
    address,
    agentType,
    maxDrop,
    windowSec,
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
    client.getEnsAddress({ name: normalized, universalResolverAddress }).catch(() => null),
    client.getEnsText({ name: normalized, key: "agent.type", universalResolverAddress }).catch(() => null),
    client
      .getEnsText({ name: normalized, key: "policy.max_tvl_drop_pct", universalResolverAddress })
      .catch(() => null),
    client
      .getEnsText({ name: normalized, key: "policy.window_sec", universalResolverAddress })
      .catch(() => null),
    client
      .getEnsText({ name: normalized, key: "agent.x402_endpoint", universalResolverAddress })
      .catch(() => null),
    client
      .getEnsText({ name: normalized, key: "agent.bloxchain_account", universalResolverAddress })
      .catch(() => null),
    client
      .getEnsText({ name: normalized, key: "agent.hedera_account", universalResolverAddress })
      .catch(() => null),
    client.getEnsText({ name: normalized, key: "description", universalResolverAddress }).catch(() => null),
    client.getEnsText({ name: normalized, key: "agent.a2a", universalResolverAddress }).catch(() => null),
    client.getEnsText({ name: normalized, key: "agent.mcp", universalResolverAddress }).catch(() => null),
    client.getEnsText({ name: normalized, key: "agent.registry", universalResolverAddress }).catch(() => null),
    client
      .getEnsText({ name: normalized, key: "agent.payment_assets", universalResolverAddress })
      .catch(() => null),
    client
      .getEnsText({ name: normalized, key: "agent.operated_accounts", universalResolverAddress })
      .catch(() => null),
  ]);

  return {
    address,
    records: {
      agentType: agentType ?? null,
      maxTvlDropPct: maxDrop ? Number(maxDrop) : null,
      windowSec: windowSec ? Number(windowSec) : null,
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
  };
}

export async function GET(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("name")?.trim();
  if (!name) {
    return NextResponse.json({ error: "Missing ?name=<agent>.eth parameter" }, { status: 400 });
  }

  const rpcUrl =
    process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
  const client = createPublicClient({
    chain: sepolia,
    transport: http(rpcUrl, { batch: { wait: 25 }, timeout: 15_000 }),
  });

  try {
    const normalized = normalize(name);
    let resolverUsed: `0x${string}` = ENSV2_UNIVERSAL_RESOLVER_SEPOLIA;
    let resolved = await queryResolver(client, normalized, ENSV2_UNIVERSAL_RESOLVER_SEPOLIA);

    if (!resolved.address) {
      const alt = await queryResolver(client, normalized, ENSV2_MANAGED_RESOLVER_SEPOLIA);
      if (alt.address) {
        resolved = alt;
        resolverUsed = ENSV2_MANAGED_RESOLVER_SEPOLIA;
      }
    }

    return NextResponse.json({
      ensName: normalized,
      resolvedAddress: resolved.address ?? null,
      universalResolver: resolverUsed,
      network: "sepolia",
      resolvedLive: Boolean(resolved.address),
      records: resolved.records,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ensName: name,
        resolvedAddress: null,
        universalResolver: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
        network: "sepolia",
        resolvedLive: false,
        error: err instanceof Error ? err.message : "Resolution failed",
      },
      { status: 200 }
    );
  }
}
