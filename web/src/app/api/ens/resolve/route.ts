import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";

const ENSV2_UNIVERSAL_RESOLVER_SEPOLIA =
  "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe" as const;

export async function GET(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("name")?.trim();
  if (!name) {
    return NextResponse.json({ error: "Missing ?name=<agent>.eth parameter" }, { status: 400 });
  }

  const rpcUrl =
    process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
  const client = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });

  try {
    const normalized = normalize(name);
    const [address, agentType, maxDrop, windowSec, x402Endpoint, bloxchainAccount, hederaAccount, description] =
      await Promise.all([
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
      ]);

    return NextResponse.json({
      ensName: normalized,
      resolvedAddress: address ?? null,
      universalResolver: ENSV2_UNIVERSAL_RESOLVER_SEPOLIA,
      network: "sepolia",
      resolvedLive: Boolean(address),
      records: {
        agentType: agentType ?? null,
        maxTvlDropPct: maxDrop ? Number(maxDrop) : null,
        windowSec: windowSec ? Number(windowSec) : null,
        x402Endpoint: x402Endpoint ?? null,
        bloxchainAccount: bloxchainAccount ?? null,
        hederaAccount: hederaAccount ?? null,
        description: description ?? null,
      },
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
