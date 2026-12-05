import * as dotenv from "dotenv";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address,
  Hex,
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  namehash,
  parseAbi,
  parseEther,
  toBytes,
  zeroAddress,
  zeroHash,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, "../.env") });
dotenv.config({ path: resolve(__dirname, "../../agent/.env") });

const ENSV2_ETH_REGISTRAR = "0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3" as Address;
const ENSV2_UNIVERSAL_RESOLVER = "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe" as Address;
const SEPOLIA_CIRCLE_USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as Address;
const SEPOLIA_WETH9 = "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14" as Address;
const UNISWAP_V3_ROUTER02 = "0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E" as Address;

const ETH_REGISTRAR_ABI = parseAbi([
  "function isAvailable(string label) view returns (bool)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer)",
]);

const ERC20_ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

const SWAP_ROUTER_ABI = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) payable returns (uint256 amountOut)",
]);

const RESOLVER_ABI = parseAbi([
  "function setAddr(bytes32 node, address a)",
  "function setText(bytes32 node, string key, string value)",
]);

async function main() {
  const rawKey = (process.env.SEPOLIA_PRIVATE_KEY || "").trim();
  if (!rawKey) throw new Error("SEPOLIA_PRIVATE_KEY missing from env");
  const key = (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as Hex;
  const account = privateKeyToAccount(key);
  const rpcUrl = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";

  const publicClient = createPublicClient({
    chain: sepolia,
    transport: http(rpcUrl, { timeout: 30_000 }),
  });
  const walletClient = createWalletClient({
    account,
    chain: sepolia,
    transport: http(rpcUrl, { timeout: 30_000 }),
  });

  const label = (process.env.ENS_LABEL || "sentinelyield").trim().toLowerCase();
  const fullName = `${label}.eth`;
  const node = namehash(fullName);
  const durationSec = 31_536_000n; // 1 year

  console.log(`Owner: ${account.address} | ENSv2 Name: ${fullName} | Node: ${node}`);

  const available = await publicClient.readContract({
    address: ENSV2_ETH_REGISTRAR,
    abi: ETH_REGISTRAR_ABI,
    functionName: "isAvailable",
    args: [label],
  });
  if (!available) {
    console.log(`${fullName} is already registered on ENSv2! Checking UniversalResolver...`);
    const resolved = await publicClient.getEnsAddress({
      name: fullName,
      universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER,
    });
    console.log(`Resolved ${fullName} -> ${resolved}`);
    return;
  }

  // 1. Deploy SentinelEnsResolver
  const artifact = JSON.parse(
    readFileSync(
      resolve(__dirname, "../artifacts/contracts/SentinelEnsResolver.sol/SentinelEnsResolver.json"),
      "utf8"
    )
  );
  console.log("Deploying SentinelEnsResolver...");
  const deployHash = await walletClient.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode as Hex,
    args: [account.address],
    account,
    chain: sepolia,
  });
  const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  const resolverAddr = deployReceipt.contractAddress!;
  console.log(`SentinelEnsResolver deployed at ${resolverAddr} (tx: ${deployHash})`);

  // 2. Write ENSIP-25/26 policy records onto SentinelEnsResolver
  const bloxchainAcc =
    process.env.BLOXCHAIN_GOVERNED_ACCOUNT || "0xbB3c688E93CcDEEDA9Ce7cA0a2c907Ef05eD1B11";
  const hederaAcc = process.env.HEDERA_ACCOUNT_ID || "0.0.11073932";
  const x402Url = process.env.X402_PUBLIC_URL || "https://sentinelyield.vercel.app/api/x402/protect";

  console.log("Setting ENSv2 addr & policy text records on SentinelEnsResolver...");
  const setAddrHash = await walletClient.writeContract({
    address: resolverAddr,
    abi: RESOLVER_ABI,
    functionName: "setAddr",
    args: [node, account.address],
    account,
    chain: sepolia,
  });
  await publicClient.waitForTransactionReceipt({ hash: setAddrHash });

  const textEntries: Array<[string, string]> = [
    ["agent.type", "autonomous-pool-discovery-and-anomaly-defense"],
    ["policy.max_tvl_drop_pct", "50"],
    ["policy.window_sec", "600"],
    ["agent.bloxchain_account", bloxchainAcc],
    ["agent.hedera_account", hederaAcc],
    ["agent.x402_endpoint", x402Url],
    [
      "description",
      "SentinelYield: Real-time on-chain multi-protocol pool selector & anomaly defense agent.",
    ],
  ];

  for (const [k, v] of textEntries) {
    const tx = await walletClient.writeContract({
      address: resolverAddr,
      abi: RESOLVER_ABI,
      functionName: "setText",
      args: [node, k, v],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: tx });
    console.log(`  setText(${k}) -> tx ${tx}`);
  }

  // 3. Ensure Circle USDC balance on Sepolia for ENSv2 fee
  const [basePrice, premium] = await publicClient.readContract({
    address: ENSV2_ETH_REGISTRAR,
    abi: ETH_REGISTRAR_ABI,
    functionName: "getRegisterPrice",
    args: [label, durationSec, SEPOLIA_CIRCLE_USDC],
  });
  const totalPrice = basePrice + premium;
  console.log(`ENSv2 1y price for ${fullName}: ${totalPrice.toString()} raw Circle USDC`);

  let usdcBal = await publicClient.readContract({
    address: SEPOLIA_CIRCLE_USDC,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [account.address],
  });

  if (usdcBal < totalPrice + 1_000_000n) {
    console.log("Swapping 0.001 Sepolia ETH -> Circle USDC via Uniswap V3...");
    const swapHash = await walletClient.writeContract({
      address: UNISWAP_V3_ROUTER02,
      abi: SWAP_ROUTER_ABI,
      functionName: "exactInputSingle",
      args: [
        {
          tokenIn: SEPOLIA_WETH9,
          tokenOut: SEPOLIA_CIRCLE_USDC,
          fee: 500,
          recipient: account.address,
          amountIn: parseEther("0.001"),
          amountOutMinimum: totalPrice + 1_000_000n,
          sqrtPriceLimitX96: 0n,
        },
      ],
      value: parseEther("0.001"),
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: swapHash });
    usdcBal = await publicClient.readContract({
      address: SEPOLIA_CIRCLE_USDC,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [account.address],
    });
    console.log(`Swap complete (${swapHash}). New Circle USDC balance: ${usdcBal.toString()}`);
  }

  // 4. Commit
  const secret = keccak256(toBytes(`sentinelyield-${account.address}-${Date.now()}`));
  const commitment = await publicClient.readContract({
    address: ENSV2_ETH_REGISTRAR,
    abi: ETH_REGISTRAR_ABI,
    functionName: "makeCommitment",
    args: [label, account.address, secret, zeroAddress, resolverAddr, durationSec, zeroHash],
  });

  const allowance = await publicClient.readContract({
    address: SEPOLIA_CIRCLE_USDC,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: [account.address, ENSV2_ETH_REGISTRAR],
  });
  if (allowance < totalPrice + 2_000_000n) {
    const appTx = await walletClient.writeContract({
      address: SEPOLIA_CIRCLE_USDC,
      abi: ERC20_ABI,
      functionName: "approve",
      args: [ENSV2_ETH_REGISTRAR, totalPrice + 5_000_000n],
      account,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: appTx });
    console.log(`Approved ETHRegistrar USDC spend: ${appTx}`);
  }

  const commitTx = await walletClient.writeContract({
    address: ENSV2_ETH_REGISTRAR,
    abi: ETH_REGISTRAR_ABI,
    functionName: "commit",
    args: [commitment],
    account,
    chain: sepolia,
  });
  await publicClient.waitForTransactionReceipt({ hash: commitTx });
  console.log(`Commit mined (${commitTx}). Waiting 65s for MIN_COMMITMENT_AGE...`);
  await new Promise((r) => setTimeout(r, 65_000));

  // 5. Register on ENSv2 ETHRegistrar
  const regTx = await walletClient.writeContract({
    address: ENSV2_ETH_REGISTRAR,
    abi: ETH_REGISTRAR_ABI,
    functionName: "register",
    args: [
      label,
      account.address,
      secret,
      zeroAddress,
      resolverAddr,
      durationSec,
      SEPOLIA_CIRCLE_USDC,
      zeroHash,
    ],
    account,
    chain: sepolia,
  });
  await publicClient.waitForTransactionReceipt({ hash: regTx });
  console.log(`REGISTERED ${fullName} on Sepolia ENSv2! Tx: https://sepolia.etherscan.io/tx/${regTx}`);

  // 6. Verify live UniversalResolver resolution
  const [resolvedAddr, maxDropText, windowText, bloxText] = await Promise.all([
    publicClient.getEnsAddress({
      name: fullName,
      universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER,
    }),
    publicClient.getEnsText({
      name: fullName,
      key: "policy.max_tvl_drop_pct",
      universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER,
    }),
    publicClient.getEnsText({
      name: fullName,
      key: "policy.window_sec",
      universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER,
    }),
    publicClient.getEnsText({
      name: fullName,
      key: "agent.bloxchain_account",
      universalResolverAddress: ENSV2_UNIVERSAL_RESOLVER,
    }),
  ]);
  console.log("LIVE ENSv2 UNIVERSAL RESOLVER VERIFICATION:", {
    fullName,
    resolvedAddr,
    maxDropText,
    windowText,
    bloxText,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
