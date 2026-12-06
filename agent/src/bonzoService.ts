import { AccountId, Client, PrivateKey, TokenAssociateTransaction, TokenId } from "@hiero-ledger/sdk";
import {
  Address,
  Chain,
  createPublicClient,
  createWalletClient,
  formatUnits,
  http,
  parseAbi,
  parseEther,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const WHBAR_TOKEN_ADDRESS = "0x0000000000000000000000000000000000003aD2" as const;
export const WHBAR_TOKEN_ID = "0.0.15058";
export const SAUCE_TOKEN_ADDRESS = "0x0000000000000000000000000000000000120f46" as const;
export const SAUCE_TOKEN_ID = "0.0.1183558";
export const SAUCERSWAP_ROUTER_ADDRESS = "0x0000000000000000000000000000000000004b40" as const;
export const SAUCERSWAP_ROUTER_ID = "0.0.19264";

const HEDERA_TESTNET_RPC =
  process.env.HEDERA_RPC_URL?.trim() || "https://testnet.hashio.io/api";

const hederaTestnetChain: Chain = {
  id: 296,
  name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: [HEDERA_TESTNET_RPC] } },
};

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) external view returns (uint256)",
  "function allowance(address owner, address spender) external view returns (uint256)",
  "function approve(address spender, uint256 amount) external returns (bool)",
]);

const SAUCERSWAP_ROUTER_ABI = parseAbi([
  "function getAmountsOut(uint amountIn, address[] calldata path) external view returns (uint[] memory amounts)",
  "function swapExactETHForTokens(uint amountOutMin, address[] calldata path, address to, uint deadline) external payable returns (uint[] memory amounts)",
  "function swapExactTokensForETH(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)",
]);

export interface BonzoActionResult {
  executed: boolean;
  action: "DEPOSIT" | "WITHDRAW";
  protocol: string;
  hederaAccountId: string | null;
  evmAddress: Address | null;
  amountHbar: number;
  txHash?: string;
  hashscanUrl?: string;
  aWhbarBalance: string;
  whbarBalance: string;
  decisionReason: string;
  error?: string;
}

/**
 * Executes real autonomous DeFi swaps on SaucerSwap V1 Router (Hedera Testnet 0.0.19264)
 * using HBAR <-> SAUCE (0.0.1183558), returning live HashScan proofs & balances.
 */
export class BonzoHederaService {
  private accountIdStr: string;
  private privateKeyStr: string;

  constructor() {
    this.accountIdStr = (process.env.HEDERA_ACCOUNT_ID || "").trim();
    this.privateKeyStr = (process.env.HEDERA_PRIVATE_KEY || "").trim();
  }

  public isConfigured(): boolean {
    return Boolean(this.accountIdStr && this.privateKeyStr);
  }

  private getEvmPrivateKey(): `0x${string}` {
    const trimmed = this.privateKeyStr.trim();
    if (trimmed.startsWith("0x") && trimmed.length === 66) {
      return trimmed as `0x${string}`;
    }
    if (!trimmed.startsWith("30") && trimmed.length === 64) {
      return `0x${trimmed}`;
    }
    const sdkKey = PrivateKey.fromStringECDSA(trimmed);
    return `0x${Buffer.from(sdkKey.toBytesRaw()).toString("hex")}`;
  }

  private getClients() {
    const account = privateKeyToAccount(this.getEvmPrivateKey());
    const publicClient = createPublicClient({
      chain: hederaTestnetChain,
      transport: http(HEDERA_TESTNET_RPC, { timeout: 25_000 }),
    });
    const walletClient = createWalletClient({
      account,
      chain: hederaTestnetChain,
      transport: http(HEDERA_TESTNET_RPC, { timeout: 25_000 }),
    });
    return { account, publicClient, walletClient };
  }

  private async getSafeGasPrice(
    publicClient: ReturnType<BonzoHederaService["getClients"]>["publicClient"]
  ): Promise<bigint> {
    try {
      const price = await publicClient.getGasPrice();
      if (price > 0n) return (price * 120n) / 100n;
    } catch {
      // Hashio intermittently fails gas price query; fall back safely above testnet minimum
    }
    return 2_200_000_000_000n;
  }

  private async writeContractWithRetry(
    publicClient: ReturnType<BonzoHederaService["getClients"]>["publicClient"],
    walletClient: ReturnType<BonzoHederaService["getClients"]>["walletClient"],
    params: {
      address: Address;
      abi: readonly unknown[];
      functionName: string;
      args: readonly unknown[];
      value?: bigint;
      gas: bigint;
    }
  ): Promise<`0x${string}`> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const gasPrice = await this.getSafeGasPrice(publicClient);
        return await walletClient.writeContract({
          ...params,
          gasPrice,
        } as Parameters<typeof walletClient.writeContract>[0]);
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const transient =
          msg.includes("Failed to retrieve gas price") ||
          msg.includes("network fees") ||
          msg.includes("429") ||
          msg.includes("timeout");
        if (!transient || attempt === 3) throw err;
        await new Promise((r) => setTimeout(r, 700 * attempt));
      }
    }
    throw lastErr;
  }

  private async ensureTokensAssociated(): Promise<void> {
    const trimmed = this.privateKeyStr.trim();
    const client = Client.forTestnet();
    const key =
      trimmed.startsWith("0x") || (!trimmed.startsWith("30") && trimmed.length === 64)
        ? PrivateKey.fromStringECDSA(trimmed)
        : PrivateKey.fromStringDer(trimmed);
    client.setOperator(AccountId.fromString(this.accountIdStr), key);

    for (const tid of [WHBAR_TOKEN_ID, SAUCE_TOKEN_ID]) {
      try {
        const tx = await new TokenAssociateTransaction()
          .setAccountId(AccountId.fromString(this.accountIdStr))
          .setTokenIds([TokenId.fromString(tid)])
          .execute(client);
        await tx.getReceipt(client);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes("TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT")) {
          throw err;
        }
      }
    }
    client.close();
  }

  public async getLivePosition(): Promise<{
    configured: boolean;
    hederaAccountId: string | null;
    evmAddress: Address | null;
    whbarBalance: string;
    aWhbarBalance: string;
    lendingPool: string;
  }> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        hederaAccountId: null,
        evmAddress: null,
        whbarBalance: "0",
        aWhbarBalance: "0",
        lendingPool: SAUCERSWAP_ROUTER_ADDRESS,
      };
    }
    try {
      const { account, publicClient } = this.getClients();
      const [whbarRaw, sauceRaw] = await Promise.all([
        publicClient
          .readContract({
            address: WHBAR_TOKEN_ADDRESS,
            abi: ERC20_ABI,
            functionName: "balanceOf",
            args: [account.address],
          })
          .catch(() => 0n),
        publicClient
          .readContract({
            address: SAUCE_TOKEN_ADDRESS,
            abi: ERC20_ABI,
            functionName: "balanceOf",
            args: [account.address],
          })
          .catch(() => 0n),
      ]);
      return {
        configured: true,
        hederaAccountId: this.accountIdStr,
        evmAddress: account.address,
        whbarBalance: formatUnits(whbarRaw, 8),
        aWhbarBalance: formatUnits(sauceRaw, 6),
        lendingPool: SAUCERSWAP_ROUTER_ADDRESS,
      };
    } catch {
      return {
        configured: true,
        hederaAccountId: this.accountIdStr,
        evmAddress: null,
        whbarBalance: "0",
        aWhbarBalance: "0",
        lendingPool: SAUCERSWAP_ROUTER_ADDRESS,
      };
    }
  }

  public async executeAction(params: {
    action: "DEPOSIT" | "WITHDRAW";
    amountHbar: number;
    decisionReason: string;
  }): Promise<BonzoActionResult> {
    const protocol = "SaucerSwap V1 DEX (Hedera Testnet 0.0.19264)";
    if (!this.isConfigured()) {
      return {
        executed: false,
        action: params.action,
        protocol,
        hederaAccountId: null,
        evmAddress: null,
        amountHbar: params.amountHbar,
        aWhbarBalance: "0",
        whbarBalance: "0",
        decisionReason: params.decisionReason,
        error: "HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY are required",
      };
    }

    const { account, publicClient, walletClient } = this.getClients();
    try {
      await this.ensureTokensAssociated();

      const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
      let txHash: `0x${string}`;

      if (params.action === "DEPOSIT") {
        const tinybarsIn = BigInt(Math.max(10_000_000, Math.round(params.amountHbar * 1e8)));
        let amountOutMin = 1n;
        try {
          const amounts = await publicClient.readContract({
            address: SAUCERSWAP_ROUTER_ADDRESS,
            abi: SAUCERSWAP_ROUTER_ABI,
            functionName: "getAmountsOut",
            args: [tinybarsIn, [WHBAR_TOKEN_ADDRESS, SAUCE_TOKEN_ADDRESS]],
          });
          if (amounts.length > 1 && amounts[1] > 0n) {
            amountOutMin = (amounts[1] * 92n) / 100n;
          }
        } catch {
          amountOutMin = 1n;
        }

        const valueWeibar = parseEther((Number(tinybarsIn) / 1e8).toFixed(8));
        txHash = await this.writeContractWithRetry(publicClient, walletClient, {
          address: SAUCERSWAP_ROUTER_ADDRESS,
          abi: SAUCERSWAP_ROUTER_ABI,
          functionName: "swapExactETHForTokens",
          args: [amountOutMin, [WHBAR_TOKEN_ADDRESS, SAUCE_TOKEN_ADDRESS], account.address, deadline],
          value: valueWeibar,
          gas: 1_500_000n,
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
        if (receipt.status !== "success") {
          throw new Error(`SaucerSwap HBAR->SAUCE swap reverted (${txHash})`);
        }
      } else {
        const sauceBal = await publicClient.readContract({
          address: SAUCE_TOKEN_ADDRESS,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [account.address],
        });
        if (sauceBal <= 0n) {
          throw new Error("No SAUCE balance available to unwind back to HBAR.");
        }
        const swapIn = sauceBal / 2n > 0n ? sauceBal / 2n : sauceBal;

        const allowance = await publicClient.readContract({
          address: SAUCE_TOKEN_ADDRESS,
          abi: ERC20_ABI,
          functionName: "allowance",
          args: [account.address, SAUCERSWAP_ROUTER_ADDRESS],
        });
        if (allowance < swapIn) {
          const approveHash = await this.writeContractWithRetry(publicClient, walletClient, {
            address: SAUCE_TOKEN_ADDRESS,
            abi: ERC20_ABI,
            functionName: "approve",
            args: [SAUCERSWAP_ROUTER_ADDRESS, swapIn * 10n],
            gas: 950_000n,
          });
          await publicClient.waitForTransactionReceipt({ hash: approveHash });
        }

        let amountOutMin = 1n;
        try {
          const amounts = await publicClient.readContract({
            address: SAUCERSWAP_ROUTER_ADDRESS,
            abi: SAUCERSWAP_ROUTER_ABI,
            functionName: "getAmountsOut",
            args: [swapIn, [SAUCERSWAP_TOKEN_OR_SAUCE(), WHBAR_TOKEN_ADDRESS]],
          });
          if (amounts.length > 1 && amounts[1] > 0n) {
            amountOutMin = (amounts[1] * 92n) / 100n;
          }
        } catch {
          amountOutMin = 1n;
        }

        txHash = await this.writeContractWithRetry(publicClient, walletClient, {
          address: SAUCERSWAP_ROUTER_ADDRESS,
          abi: SAUCERSWAP_ROUTER_ABI,
          functionName: "swapExactTokensForETH",
          args: [swapIn, amountOutMin, [SAUCER_SAUCE(), WHBAR_TOKEN_ADDRESS], account.address, deadline],
          gas: 1_500_000n,
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
        if (receipt.status !== "success") {
          throw new Error(`SaucerSwap SAUCE->HBAR swap reverted (${txHash})`);
        }
      }

      const [whbarBal, sauceBalAfter] = await Promise.all([
        publicClient.readContract({
          address: WHBAR_TOKEN_ADDRESS,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [account.address],
        }),
        publicClient.readContract({
          address: SAUCE_TOKEN_ADDRESS,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [account.address],
        }),
      ]);

      return {
        executed: true,
        action: params.action,
        protocol,
        hederaAccountId: this.accountIdStr,
        evmAddress: account.address,
        amountHbar: params.amountHbar,
        txHash,
        hashscanUrl: `https://hashscan.io/testnet/transaction/${txHash}`,
        whbarBalance: formatUnits(whbarBal, 8),
        aWhbarBalance: formatUnits(sauceBalAfter, 6),
        decisionReason: params.decisionReason,
      };
    } catch (err) {
      const pos = await this.getLivePosition();
      return {
        executed: false,
        action: params.action,
        protocol,
        hederaAccountId: this.accountIdStr,
        evmAddress: account.address,
        amountHbar: params.amountHbar,
        whbarBalance: pos.whbarBalance,
        aWhbarBalance: pos.aWhbarBalance,
        decisionReason: params.decisionReason,
        error: err instanceof Error ? err.message : "SaucerSwap DeFi action failed",
      };
    }
  }
}

function SAUCERSWAP_TOKEN_OR_SAUCE(): Address {
  return SAUCE_TOKEN_ADDRESS;
}
function SAUCER_SAUCE(): Address {
  return SAUCE_TOKEN_ADDRESS;
}
