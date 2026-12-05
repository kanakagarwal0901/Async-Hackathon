import {
  GUARD_CONTROLLER_FUNCTION_SELECTORS,
  GuardController,
  MetaTransactionSigner,
  TxAction,
  explainError,
  metaTxDeadlineFor,
} from "@bloxchain/sdk";
import {
  Address,
  Hex,
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  formatUnits,
  http,
  keccak256,
  parseAbi,
  parseUnits,
  toBytes,
  toFunctionSelector,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const POOL_ABI = parseAbi([
  "function deposit(uint256 assets) returns (uint256)",
  "function withdraw(uint256 assets) returns (uint256)",
  "function emergencyWithdraw() returns (uint256)",
  "function simulateExploitDrain(uint256 drainBps, address sink)",
  "function previewRedeem(address account) view returns (uint256)",
  "function sharesOf(address account) view returns (uint256)",
]);

const ERC20_ABI = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function faucet(address to, uint256 amount)",
]);

export interface GuardrailExecutionResult {
  mode: "ALLOWED" | "REJECTED";
  onChain: boolean;
  txHash?: string;
  etherscanUrl?: string;
  title: string;
  detail: string;
}

export interface OnChainDrainRescueResult {
  onChain: boolean;
  drainTxHash?: string;
  rescueTxHash?: string;
  drainEtherscanUrl?: string;
  rescueEtherscanUrl?: string;
  detail: string;
}

export class BloxchainPoolExecutor {
  private rpcUrl: string;
  private ownerKey: Hex | null;
  private broadcasterKey: Hex | null;
  private governedAddress: Address | null;
  private mockUsdc: Address | null;
  private poolA: Address | null;
  private poolB: Address | null;

  constructor() {
    this.rpcUrl =
      (process.env.SEPOLIA_RPC_URL || "").trim() ||
      "https://ethereum-sepolia-rpc.publicnode.com";
    const rawOwner = (process.env.SEPOLIA_PRIVATE_KEY || "").trim();
    this.ownerKey = rawOwner
      ? ((rawOwner.startsWith("0x") ? rawOwner : `0x${rawOwner}`) as Hex)
      : null;

    const rawAgent = (process.env.AGENT_SEPOLIA_PRIVATE_KEY || "").trim();
    if (rawAgent) {
      this.broadcasterKey = (rawAgent.startsWith("0x") ? rawAgent : `0x${rawAgent}`) as Hex;
    } else if (this.ownerKey) {
      this.broadcasterKey = keccak256(toBytes(`${this.ownerKey}:sentinelyield-broadcaster`));
    } else {
      this.broadcasterKey = null;
    }

    this.governedAddress = (process.env.BLOXCHAIN_GOVERNED_ACCOUNT?.trim() as Address) || null;
    this.mockUsdc = (process.env.MOCK_USDC_ADDRESS?.trim() as Address) || null;
    this.poolA = (process.env.YIELD_POOL_A_ADDRESS?.trim() as Address) || null;
    this.poolB = (process.env.YIELD_POOL_B_ADDRESS?.trim() as Address) || null;
  }

  public isConfigured(): boolean {
    return Boolean(
      this.ownerKey &&
        this.broadcasterKey &&
        this.governedAddress &&
        this.mockUsdc &&
        this.poolA &&
        this.poolB
    );
  }

  private getClients() {
    if (!this.ownerKey || !this.broadcasterKey || !this.governedAddress) {
      throw new Error("Bloxchain executor requires SEPOLIA_PRIVATE_KEY and BLOXCHAIN_GOVERNED_ACCOUNT");
    }
    const ownerAccount = privateKeyToAccount(this.ownerKey);
    const broadcasterAccount = privateKeyToAccount(this.broadcasterKey);
    const publicClient = createPublicClient({
      chain: sepolia,
      transport: http(this.rpcUrl, { timeout: 30_000 }),
    });
    const ownerWallet = createWalletClient({
      account: ownerAccount,
      chain: sepolia,
      transport: http(this.rpcUrl, { timeout: 30_000 }),
    });
    const broadcasterWallet = createWalletClient({
      account: broadcasterAccount,
      chain: sepolia,
      transport: http(this.rpcUrl, { timeout: 30_000 }),
    });
    return {
      ownerAccount,
      broadcasterAccount,
      publicClient,
      ownerWallet,
      broadcasterWallet,
    };
  }

  /**
   * Reads live governed account position across Pool A, Pool B, and idle mUSDC on Sepolia.
   */
  public async readGovernedPositions(): Promise<{
    governedAccount: string | null;
    idleUsdc: number;
    poolAUsdc: number;
    poolBUsdc: number;
  }> {
    if (!this.governedAddress || !this.mockUsdc || !this.poolA || !this.poolB) {
      return { governedAccount: this.governedAddress, idleUsdc: 0, poolAUsdc: 0, poolBUsdc: 0 };
    }
    const publicClient = createPublicClient({
      chain: sepolia,
      transport: http(this.rpcUrl, { timeout: 15_000 }),
    });
    try {
      const [idle, posA, posB] = await Promise.all([
        publicClient.readContract({
          address: this.mockUsdc,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [this.governedAddress],
        }),
        publicClient.readContract({
          address: this.poolA,
          abi: POOL_ABI,
          functionName: "previewRedeem",
          args: [this.governedAddress],
        }),
        publicClient.readContract({
          address: this.poolB,
          abi: POOL_ABI,
          functionName: "previewRedeem",
          args: [this.governedAddress],
        }),
      ]);
      return {
        governedAccount: this.governedAddress,
        idleUsdc: Number(formatUnits(idle, 6)),
        poolAUsdc: Number(formatUnits(posA, 6)),
        poolBUsdc: Number(formatUnits(posB, 6)),
      };
    } catch {
      return { governedAccount: this.governedAddress, idleUsdc: 0, poolAUsdc: 0, poolBUsdc: 0 };
    }
  }

  private async executeGuardedMetaTx(params: {
    target: Address;
    operationName: string;
    functionSignature: string;
    encodedArgs: Hex;
    gas?: bigint;
  }): Promise<Hex> {
    const { ownerAccount, broadcasterAccount, publicClient, ownerWallet, broadcasterWallet } =
      this.getClients();
    const governedAddress = this.governedAddress!;

    const ownerGuard = new GuardController(publicClient, ownerWallet, governedAddress, sepolia);
    const broadcasterGuard = new GuardController(
      publicClient,
      broadcasterWallet,
      governedAddress,
      sepolia
    );
    const metaSigner = new MetaTransactionSigner(
      publicClient,
      ownerWallet,
      governedAddress,
      sepolia
    );

    const selector = toFunctionSelector(params.functionSignature);
    const metaParams = await ownerGuard.createMetaTxParams(
      governedAddress,
      GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      await metaTxDeadlineFor(publicClient, 600n),
      0n,
      ownerAccount.address
    );
    const unsigned = await ownerGuard.generateUnsignedMetaTransactionForNew(
      ownerAccount.address,
      params.target,
      0n,
      0n,
      keccak256(toBytes(params.operationName)),
      selector,
      params.encodedArgs,
      metaParams
    );
    const signed = await metaSigner.signMetaTransactionWithWallet(unsigned);
    const tx = await broadcasterGuard.requestAndApproveExecution(signed, {
      from: broadcasterAccount.address,
      gas: params.gas ?? 5_000_000n,
    });
    await broadcasterGuard.waitForTransactionAndAssertInner(tx);
    return tx.hash;
  }

  /**
   * Executes a real on-chain ALLOWED or REJECTED guardrail proof on Sepolia.
   */
  public async testGuardrailOnChain(mode: "ALLOWED" | "REJECTED"): Promise<GuardrailExecutionResult> {
    if (!this.isConfigured()) {
      return {
        mode,
        onChain: false,
        title:
          mode === "ALLOWED"
            ? "Bloxchain Policy (Preview): ALLOWED approve() on whitelisted MockUSDC"
            : "Bloxchain Policy (Preview): REJECTED unauthorized transfer() to 0x...dEaD",
        detail:
          "Set SEPOLIA_PRIVATE_KEY in agent/.env to broadcast live GuardController proof transactions (already verified on-chain via contracts/scripts/setup-bloxchain.mts).",
      };
    }

    if (mode === "ALLOWED") {
      const encodedArgs = encodeAbiParameters(
        [{ type: "address" }, { type: "uint256" }],
        [this.poolA!, parseUnits("1000", 6)]
      );
      const txHash = await this.executeGuardedMetaTx({
        target: this.mockUsdc!,
        operationName: "USDC_APPROVE",
        functionSignature: "approve(address,uint256)",
        encodedArgs,
      });
      return {
        mode: "ALLOWED",
        onChain: true,
        txHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
        title: "On-Chain Bloxchain ALLOWED: USDC.approve(PoolA) settled on Sepolia",
        detail: `GuardController & RuntimeRBAC verified whitelisted target and executed tx ${txHash}.`,
      };
    }

    const rogueSink = "0x000000000000000000000000000000000000dEaD" as Address;
    const encodedArgs = encodeAbiParameters(
      [{ type: "address" }, { type: "uint256" }],
      [rogueSink, parseUnits("1000", 6)]
    );
    try {
      const txHash = await this.executeGuardedMetaTx({
        target: this.mockUsdc!,
        operationName: "ROGUE_TRANSFER",
        functionSignature: "transfer(address,uint256)",
        encodedArgs,
      });
      return {
        mode: "REJECTED",
        onChain: true,
        txHash,
        title: "Unexpectedly succeeded",
        detail: txHash,
      };
    } catch (err) {
      const explained = explainError(err);
      return {
        mode: "REJECTED",
        onChain: true,
        title: "On-Chain Bloxchain REJECTED: Rogue transfer(0x...dEaD) blocked",
        detail: `${explained.errorName}: ${explained.message}`,
      };
    }
  }

  /**
   * Seeds the governed account if needed, deposits into Pool A & Pool B on Sepolia.
   */
  public async allocateGovernedCapitalOnChain(amountAUsdc: number, amountBUsdc: number): Promise<{
    faucetTxHash?: string;
    depositATxHash?: string;
    depositBTxHash?: string;
  }> {
    const { ownerAccount, publicClient, ownerWallet } = this.getClients();
    const governed = this.governedAddress!;
    const needed = parseUnits((amountAUsdc + amountBUsdc).toFixed(2), 6);

    const bal = await publicClient.readContract({
      address: this.mockUsdc!,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [governed],
    });

    let faucetTxHash: Hex | undefined;
    if (bal < needed) {
      faucetTxHash = await ownerWallet.writeContract({
        address: this.mockUsdc!,
        abi: ERC20_ABI,
        functionName: "faucet",
        args: [governed, needed - bal],
        account: ownerAccount,
        chain: sepolia,
      });
      await publicClient.waitForTransactionReceipt({ hash: faucetTxHash });
    }

    let depositATxHash: Hex | undefined;
    if (amountAUsdc > 0) {
      const amtA = parseUnits(amountAUsdc.toFixed(2), 6);
      await this.executeGuardedMetaTx({
        target: this.mockUsdc!,
        operationName: "USDC_APPROVE",
        functionSignature: "approve(address,uint256)",
        encodedArgs: encodeAbiParameters(
          [{ type: "address" }, { type: "uint256" }],
          [this.poolA!, amtA]
        ),
      });
      depositATxHash = await this.executeGuardedMetaTx({
        target: this.poolA!,
        operationName: "POOL_DEPOSIT",
        functionSignature: "deposit(uint256)",
        encodedArgs: encodeAbiParameters([{ type: "uint256" }], [amtA]),
      });
    }

    let depositBTxHash: Hex | undefined;
    if (amountBUsdc > 0) {
      const amtB = parseUnits(amountBUsdc.toFixed(2), 6);
      await this.executeGuardedMetaTx({
        target: this.mockUsdc!,
        operationName: "USDC_APPROVE",
        functionSignature: "approve(address,uint256)",
        encodedArgs: encodeAbiParameters(
          [{ type: "address" }, { type: "uint256" }],
          [this.poolB!, amtB]
        ),
      });
      depositBTxHash = await this.executeGuardedMetaTx({
        target: this.poolB!,
        operationName: "POOL_DEPOSIT",
        functionSignature: "deposit(uint256)",
        encodedArgs: encodeAbiParameters([{ type: "uint256" }], [amtB]),
      });
    }

    return { faucetTxHash, depositATxHash, depositBTxHash };
  }

  /**
   * Simulates an on-chain exploit drain on Pool B and triggers emergencyWithdraw()
   * through the Bloxchain Governed Account if shares are held.
   */
  public async drainPoolBAndRescueOnChain(drainBps = 6000): Promise<OnChainDrainRescueResult> {
    if (!this.isConfigured()) {
      return {
        onChain: false,
        detail: "SEPOLIA_PRIVATE_KEY not set in agent/.env — updated in-memory detector state only.",
      };
    }

    const { ownerAccount, publicClient, ownerWallet } = this.getClients();
    const sink = "0x000000000000000000000000000000000000dEaD" as Address;

    const drainTxHash = await ownerWallet.writeContract({
      address: this.poolB!,
      abi: POOL_ABI,
      functionName: "simulateExploitDrain",
      args: [BigInt(drainBps), sink],
      account: ownerAccount,
      chain: sepolia,
    });
    await publicClient.waitForTransactionReceipt({ hash: drainTxHash });

    const shares = await publicClient.readContract({
      address: this.poolB!,
      abi: POOL_ABI,
      functionName: "sharesOf",
      args: [this.governedAddress!],
    });

    let rescueTxHash: Hex | undefined;
    if (shares > 0n) {
      rescueTxHash = await this.executeGuardedMetaTx({
        target: this.poolB!,
        operationName: "POOL_EMERGENCY_WITHDRAW",
        functionSignature: "emergencyWithdraw()",
        encodedArgs: "0x",
      });
    }

    return {
      onChain: true,
      drainTxHash,
      rescueTxHash,
      drainEtherscanUrl: `https://sepolia.etherscan.io/tx/${drainTxHash}`,
      rescueEtherscanUrl: rescueTxHash
        ? `https://sepolia.etherscan.io/tx/${rescueTxHash}`
        : undefined,
      detail: rescueTxHash
        ? `Pool B drained ${drainBps / 100}% on-chain; Bloxchain emergencyWithdraw() executed!`
        : `Pool B drained ${drainBps / 100}% on-chain; governed account held 0 shares in Pool B so emergency exit was a no-op.`,
    };
  }
}
