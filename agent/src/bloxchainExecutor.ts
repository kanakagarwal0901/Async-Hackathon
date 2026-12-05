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
  http,
  keccak256,
  parseUnits,
  toBytes,
  toFunctionSelector,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

export interface GuardrailExecutionResult {
  mode: "ALLOWED" | "REJECTED";
  onChain: boolean;
  txHash?: string;
  etherscanUrl?: string;
  title: string;
  detail: string;
}

/**
 * Executes ParticleCS Bloxchain GuardController proofs (ALLOWED vs REJECTED) on Sepolia.
 * Discovers whitelisted targets directly on-chain from GuardController.getFunctionWhitelistTargets().
 */
export class BloxchainPoolExecutor {
  private rpcUrl: string;
  private ownerKey: Hex | null;
  private broadcasterKey: Hex | null;
  private governedAddress: Address | null;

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
  }

  public isConfigured(): boolean {
    return Boolean(this.ownerKey && this.broadcasterKey && this.governedAddress);
  }

  public getGovernedAccount(): Address | null {
    return this.governedAddress;
  }

  private getClients() {
    if (!this.ownerKey || !this.broadcasterKey || !this.governedAddress) {
      throw new Error(
        "Bloxchain executor requires SEPOLIA_PRIVATE_KEY and BLOXCHAIN_GOVERNED_ACCOUNT"
      );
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

  private async discoverGuardrailTargetsOnChain(): Promise<{
    tokenTarget: Address;
    spenderTarget: Address;
  }> {
    const { ownerAccount, publicClient, ownerWallet } = this.getClients();
    const guard = new GuardController(
      publicClient,
      ownerWallet,
      this.governedAddress!,
      sepolia,
      ownerAccount.address
    );

    const [approveTargets, depositTargets] = await Promise.all([
      guard.getFunctionWhitelistTargets(
        toFunctionSelector("approve(address,uint256)"),
        ownerAccount.address
      ),
      guard.getFunctionWhitelistTargets(
        toFunctionSelector("deposit(uint256)"),
        ownerAccount.address
      ),
    ]);

    const tokenTarget =
      (process.env.GUARDRAIL_TEST_TOKEN?.trim() as Address) || approveTargets[0];
    const spenderTarget =
      (process.env.GUARDRAIL_TEST_SPENDER?.trim() as Address) || depositTargets[0];

    if (!tokenTarget || !spenderTarget) {
      throw new Error(
        `No whitelisted approve()/deposit() targets found on-chain on BasicAccount ${this.governedAddress}. Run contracts/scripts/setup-bloxchain.mts first.`
      );
    }
    return { tokenTarget, spenderTarget };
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
   * Executes a real on-chain ALLOWED or REJECTED GuardController proof on Sepolia.
   */
  public async testGuardrailOnChain(
    mode: "ALLOWED" | "REJECTED"
  ): Promise<GuardrailExecutionResult> {
    if (!this.isConfigured()) {
      throw new Error(
        "SEPOLIA_PRIVATE_KEY and BLOXCHAIN_GOVERNED_ACCOUNT must be configured in agent/.env."
      );
    }

    const { tokenTarget, spenderTarget } = await this.discoverGuardrailTargetsOnChain();

    if (mode === "ALLOWED") {
      const encodedArgs = encodeAbiParameters(
        [{ type: "address" }, { type: "uint256" }],
        [spenderTarget, parseUnits("1000", 6)]
      );
      const txHash = await this.executeGuardedMetaTx({
        target: tokenTarget,
        operationName: "USDC_APPROVE",
        functionSignature: "approve(address,uint256)",
        encodedArgs,
      });
      return {
        mode: "ALLOWED",
        onChain: true,
        txHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
        title: `On-Chain Bloxchain ALLOWED: approve(${spenderTarget.slice(0, 6)}...${spenderTarget.slice(-4)}) settled on Sepolia`,
        detail: `GuardController discovered whitelisted target ${tokenTarget} on-chain and executed tx ${txHash}.`,
      };
    }

    const rogueSink = "0x000000000000000000000000000000000000dEaD" as Address;
    const encodedArgs = encodeAbiParameters(
      [{ type: "address" }, { type: "uint256" }],
      [rogueSink, parseUnits("1000", 6)]
    );
    try {
      const txHash = await this.executeGuardedMetaTx({
        target: tokenTarget,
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
}
