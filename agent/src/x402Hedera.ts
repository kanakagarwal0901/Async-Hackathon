import { x402Client, x402HTTPClient } from "@x402/core/client";
import { x402Facilitator } from "@x402/core/facilitator";
import type { PaymentPayload, PaymentRequired, PaymentRequirements } from "@x402/core/types";
import {
  HBAR_ASSET_ID,
  HEDERA_TESTNET_CAIP2,
  PrivateKey,
  createClientHederaSigner,
  createHederaClient,
  createHederaPreflightTransfer,
  createHederaSignAndSubmitTransaction,
  createHederaVerifyPayerSignature,
  toFacilitatorHederaSigner,
} from "@x402/hedera";
import { ExactHederaScheme as ExactHederaClientScheme } from "@x402/hedera/exact/client";
import { ExactHederaScheme as ExactHederaFacilitatorScheme } from "@x402/hedera/exact/facilitator";

function parseHederaKey(raw: string): PrivateKey {
  const trimmed = raw.trim();
  return trimmed.startsWith("0x")
    ? PrivateKey.fromStringECDSA(trimmed)
    : PrivateKey.fromStringDer(trimmed);
}

/**
 * Real @x402/core + @x402/hedera facilitator & client helper for Hedera Testnet.
 * Supports self-hosted Hedera Testnet settlement (per Hedera Hackathon rules)
 * using ExactHederaScheme with live Mirror Node signature + balance verification.
 */
export class HederaX402Engine {
  private accountId: string;
  private privateKeyStr: string;
  private facilitator: x402Facilitator | null = null;

  constructor() {
    this.accountId = (process.env.HEDERA_ACCOUNT_ID || "0.0.11073932").trim();
    this.privateKeyStr = (process.env.HEDERA_PRIVATE_KEY || "").trim();
  }

  public isConfigured(): boolean {
    return Boolean(this.accountId && this.privateKeyStr);
  }

  public getPaymentRequirements(amountTinybar = "1000000"): PaymentRequirements {
    return {
      scheme: "exact",
      network: HEDERA_TESTNET_CAIP2,
      asset: HBAR_ASSET_ID,
      amount: amountTinybar,
      payTo: this.accountId,
      maxTimeoutSeconds: 60,
      extra: {
        feePayer: this.accountId,
      },
    };
  }

  public getPaymentRequiredResponse(resourceUrl: string, amountTinybar = "1000000"): PaymentRequired {
    return {
      x402Version: 2,
      error: "Payment required for SentinelYield autonomous pool protection scan",
      resource: {
        url: resourceUrl,
        description: "SentinelYield x402 pool telemetry & emergency protection scan",
        mimeType: "application/json",
      },
      accepts: [this.getPaymentRequirements(amountTinybar)],
    };
  }

  private getFacilitator(): x402Facilitator {
    if (this.facilitator) return this.facilitator;
    if (!this.privateKeyStr) {
      throw new Error("Missing HEDERA_PRIVATE_KEY in agent/.env");
    }

    const key = parseHederaKey(this.privateKeyStr);
    const signer = toFacilitatorHederaSigner({
      getAddresses: () => [this.accountId],
      verifyPayerSignature: createHederaVerifyPayerSignature(),
      preflightTransfer: createHederaPreflightTransfer(),
      signAndSubmitTransaction: createHederaSignAndSubmitTransaction(
        () => createHederaClient(HEDERA_TESTNET_CAIP2),
        key
      ),
    });

    this.facilitator = new x402Facilitator().register(
      HEDERA_TESTNET_CAIP2,
      new ExactHederaFacilitatorScheme(signer, { aliasPolicy: "allow" })
    );
    return this.facilitator;
  }

  /**
   * Builds a genuine x402 PaymentPayload signed by the Hedera Testnet client key.
   */
  public async createClientPaymentHeader(paymentRequired: PaymentRequired): Promise<{
    headers: Record<string, string>;
    payload: PaymentPayload;
  }> {
    if (!this.privateKeyStr) {
      throw new Error("Missing HEDERA_PRIVATE_KEY in agent/.env");
    }
    const key = parseHederaKey(this.privateKeyStr);
    const clientSigner = createClientHederaSigner(this.accountId, key, {
      network: HEDERA_TESTNET_CAIP2,
    });
    const client = new x402Client().register("hedera:*", new ExactHederaClientScheme(clientSigner));
    const httpClient = new x402HTTPClient(client);
    const payload = await httpClient.createPaymentPayload(paymentRequired);
    const headers = httpClient.encodePaymentSignatureHeader(payload);
    return { headers, payload };
  }

  /**
   * Verifies and settles an x402 PaymentPayload on Hedera Testnet via @x402/hedera.
   */
  public async verifyAndSettleHeader(rawHeader: string, amountTinybar = "1000000") {
    const facilitator = this.getFacilitator();
    const decoded = JSON.parse(Buffer.from(rawHeader, "base64").toString("utf8")) as PaymentPayload;
    const requirements = this.getPaymentRequirements(amountTinybar);

    const verifyRes = await facilitator.verify(decoded, requirements);
    if (!verifyRes.isValid) {
      throw new Error(`x402 verify failed: ${verifyRes.invalidReason ?? "invalid payment"}`);
    }

    const settleRes = await facilitator.settle(decoded, requirements);
    if (!settleRes.success) {
      throw new Error(`x402 settle failed: ${settleRes.errorReason ?? "settlement failed"}`);
    }

    return {
      verifyRes,
      settleRes,
      transactionId: settleRes.transaction,
      hashscanUrl: settleRes.transaction
        ? `https://hashscan.io/testnet/transaction/${settleRes.transaction}`
        : undefined,
    };
  }
}
