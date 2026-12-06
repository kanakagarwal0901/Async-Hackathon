import "dotenv/config";
import { createPublicClient, createWalletClient, http, namehash, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const RESOLVER_ADDRESS = "0xf9dab2582ca57d82fce69ca7a7bd285fffad27cf" as const;
const ENS_NAME = "sentinelyield.eth";

const RESOLVER_ABI = parseAbi([
  "function setText(bytes32 node, string key, string value) external",
  "function text(bytes32 node, string key) external view returns (string)",
]);

const AGENT_BASE_URL = (process.env.AGENT_PUBLIC_URL?.trim() || "http://localhost:4020").replace(
  /\/+$/,
  ""
);

const DESIRED_RECORDS: Array<[string, string]> = [
  ["agent.a2a", `${AGENT_BASE_URL}/.well-known/agent.json`],
  ["agent.mcp", `${AGENT_BASE_URL}/api/mcp`],
  ["agent.x402_endpoint", `${AGENT_BASE_URL}/api/x402/protect`],
  [
    "agent.registry",
    "hedera:testnet:hcs/0.0.11750161,eip155:11155111:0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11",
  ],
  ["agent.payment_assets", "HBAR (hedera:testnet:0.0.11073932), mUSDC (eip155:11155111)"],
  [
    "agent.operated_accounts",
    "eip155:11155111:0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11,hedera:testnet:0.0.11073932,eip155:11155111:0xFAa404D8BE9Ed5644e98A14b4bBA6c432143605D",
  ],
];

async function main() {
  const rawKey = process.env.SEPOLIA_PRIVATE_KEY?.trim();
  if (!rawKey) throw new Error("Missing SEPOLIA_PRIVATE_KEY in contracts/.env");

  const pk = (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as `0x${string}`;
  const account = privateKeyToAccount(pk);
  const rpcUrl = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";

  const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: sepolia, transport: http(rpcUrl) });
  const node = namehash(ENS_NAME);

  console.log(`Updating ENSv2 records for ${ENS_NAME} (${node}) using ${account.address}...`);

  for (const [key, desired] of DESIRED_RECORDS) {
    const current = await publicClient
      .readContract({
        address: RESOLVER_ADDRESS,
        abi: RESOLVER_ABI,
        functionName: "text",
        args: [node, key],
      })
      .catch(() => "");

    if (current === desired) {
      console.log(`  [skip] ${key} already matches`);
      continue;
    }

    const hash = await walletClient.writeContract({
      address: RESOLVER_ADDRESS,
      abi: RESOLVER_ABI,
      functionName: "setText",
      args: [node, key, desired],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    console.log(`  [ok] ${key} -> ${desired} (tx=${hash}, status=${receipt.status})`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
