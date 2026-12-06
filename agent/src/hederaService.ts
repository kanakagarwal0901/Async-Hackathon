import {
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
  TransferTransaction,
} from "@hiero-ledger/sdk";

export interface LedgerEntry {
  id: string;
  timestamp: string;
  kind: "REVENUE_X402_FEE" | "COST_X402_ORACLE" | "COST_LLM_INFERENCE" | "HCS_AUDIT";
  amountHbar: number;
  description: string;
  txId?: string;
  hashscanUrl?: string;
  status: "SETTLED_ONCHAIN" | "RECORDED_LOCAL";
}

export interface AgentProfitabilitySummary {
  hederaAccountId: string;
  hcsTopicId: string | null;
  liveHbarBalance: string | null;
  totalRevenueHbar: number;
  totalCostHbar: number;
  netProfitHbar: number;
  isProfitable: boolean;
  entries: LedgerEntry[];
}

const MIRROR_NODE_BASE = "https://testnet.mirrornode.hedera.com/api/v1";

/**
 * Hedera Testnet service handling:
 * 1. Live Mirror Node account balance queries for the configured Hedera account
 * 2. HCS immutable audit trail for deposits, anomalies & emergency withdrawals
 * 3. x402 fee & cost tracking for the "Most Profitable Agent" P&L ledger
 */
export class HederaAgentService {
  private accountIdStr: string;
  private privateKeyStr: string;
  private hcsTopicId: string | null;
  private entries: LedgerEntry[] = [];

  constructor() {
    this.accountIdStr = (process.env.HEDERA_ACCOUNT_ID || "").trim();
    this.privateKeyStr = (process.env.HEDERA_PRIVATE_KEY || "").trim();
    this.hcsTopicId = process.env.HEDERA_HCS_TOPIC_ID?.trim() || null;
  }

  private getClient(): Client | null {
    if (!this.privateKeyStr || !this.accountIdStr) return null;
    const trimmed = this.privateKeyStr.trim();
    const client = Client.forTestnet();
    const key =
      trimmed.startsWith("0x") || (!trimmed.startsWith("30") && trimmed.length === 64)
        ? PrivateKey.fromStringECDSA(trimmed)
        : PrivateKey.fromStringDer(trimmed);
    client.setOperator(AccountId.fromString(this.accountIdStr), key);
    client.setDefaultMaxTransactionFee(new Hbar(2));
    return client;
  }

  /**
   * Queries live HBAR balance from the public Hedera Testnet Mirror Node.
   */
  public async fetchLiveBalance(): Promise<string | null> {
    if (!this.accountIdStr) return null;
    try {
      const res = await fetch(`${MIRROR_NODE_BASE}/accounts/${this.accountIdStr}`);
      if (!res.ok) return null;
      const data = (await res.json()) as { balance?: { balance?: number } };
      const tinybars = data?.balance?.balance;
      if (typeof tinybars !== "number") return null;
      return (tinybars / 100_000_000).toFixed(4);
    } catch {
      return null;
    }
  }

  /**
   * Ensures an HCS topic exists on Hedera Testnet when operator key is configured.
   */
  public async ensureHcsTopic(): Promise<string | null> {
    if (this.hcsTopicId) return this.hcsTopicId;
    const client = this.getClient();
    if (!client) return null;

    const tx = await new TopicCreateTransaction()
      .setTopicMemo("SentinelYield Autonomous Pool Guard Audit Log")
      .execute(client);
    const receipt = await tx.getReceipt(client);
    this.hcsTopicId = receipt.topicId ? receipt.topicId.toString() : null;
    return this.hcsTopicId;
  }

  /**
   * Submits an immutable JSON audit event to Hedera Consensus Service (HCS).
   */
  public async logAuditEvent(eventType: string, payload: Record<string, unknown>): Promise<LedgerEntry> {
    const entryBase = {
      id: `audit-${Date.now()}`,
      timestamp: new Date().toISOString(),
      kind: "HCS_AUDIT" as const,
      amountHbar: -0.0001,
      description: `HCS Audit: ${eventType}`,
    };

    const client = this.getClient();
    if (!client) {
      const localEntry: LedgerEntry = {
        ...entryBase,
        status: "RECORDED_LOCAL",
      };
      this.entries.unshift(localEntry);
      return localEntry;
    }

    try {
      const topicId = await this.ensureHcsTopic();
      if (!topicId) throw new Error("Unable to initialize HCS topic");

      const message = JSON.stringify({
        app: "SentinelYield",
        eventType,
        timestamp: entryBase.timestamp,
        ...payload,
      });

      const tx = await new TopicMessageSubmitTransaction({
        topicId,
        message,
      }).execute(client);
      await tx.getReceipt(client);
      const txId = tx.transactionId.toString();

      const settled: LedgerEntry = {
        ...entryBase,
        txId,
        hashscanUrl: `https://hashscan.io/testnet/transaction/${txId}`,
        status: "SETTLED_ONCHAIN",
      };
      this.entries.unshift(settled);
      return settled;
    } catch (err) {
      const fallback: LedgerEntry = {
        ...entryBase,
        description: `HCS Audit (${eventType}) fallback: ${err instanceof Error ? err.message : "error"}`,
        status: "RECORDED_LOCAL",
      };
      this.entries.unshift(fallback);
      return fallback;
    }
  }

  /**
   * Records x402 revenue or risk-telemetry/inference cost for the live P&L ledger.
   */
  public recordEconomicEvent(params: {
    kind: "REVENUE_X402_FEE" | "COST_X402_ORACLE" | "COST_LLM_INFERENCE";
    amountHbar: number;
    description: string;
    txId?: string;
  }): LedgerEntry {
    const signedAmount =
      params.kind === "REVENUE_X402_FEE" ? Math.abs(params.amountHbar) : -Math.abs(params.amountHbar);

    const entry: LedgerEntry = {
      id: `econ-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      kind: params.kind,
      amountHbar: signedAmount,
      description: params.description,
      txId: params.txId,
      hashscanUrl: params.txId
        ? `https://hashscan.io/testnet/transaction/${params.txId}`
        : undefined,
      status: params.txId ? "SETTLED_ONCHAIN" : "RECORDED_LOCAL",
    };

    this.entries.unshift(entry);
    return entry;
  }

  /**
   * Executes a real outbound on-chain HBAR transfer from the agent's own Hedera account
   * to pay for oracle/telemetry compute inputs, making both earn and spend HashScan-verifiable.
   */
  public async payOnChainComputeCost(
    amountHbar: number,
    description: string,
    recipientAccountId = (process.env.HEDERA_ORACLE_ACCOUNT_ID || "0.0.98").trim()
  ): Promise<LedgerEntry> {
    const client = this.getClient();
    const cost = Math.abs(amountHbar);
    if (!client) {
      return this.recordEconomicEvent({
        kind: "COST_X402_ORACLE",
        amountHbar: cost,
        description,
      });
    }

    try {
      const tinybars = Math.max(100_000, Math.round(cost * 100_000_000));
      const tx = await new TransferTransaction()
        .addHbarTransfer(AccountId.fromString(this.accountIdStr), Hbar.fromTinybars(-tinybars))
        .addHbarTransfer(AccountId.fromString(recipientAccountId), Hbar.fromTinybars(tinybars))
        .setTransactionMemo("SentinelYield telemetry/oracle compute cost")
        .execute(client);

      const receipt = await tx.getReceipt(client);
      if (receipt.status.toString() !== "SUCCESS") {
        throw new Error(`Compute spend status: ${receipt.status.toString()}`);
      }

      const txId = tx.transactionId.toString();
      return this.recordEconomicEvent({
        kind: "COST_X402_ORACLE",
        amountHbar: cost,
        description: `${description} -> ${recipientAccountId}`,
        txId,
      });
    } catch (err) {
      return this.recordEconomicEvent({
        kind: "COST_X402_ORACLE",
        amountHbar: cost,
        description: `${description} (${err instanceof Error ? err.message : "fallback"})`,
      });
    } finally {
      client.close();
    }
  }

  public async fetchHistoricalTopicAudits(): Promise<LedgerEntry[]> {
    if (!this.hcsTopicId) return [];
    try {
      const res = await fetch(
        `${MIRROR_NODE_BASE}/topics/${this.hcsTopicId}/messages?limit=8&order=desc`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (!res.ok) return [];
      const data = (await res.json()) as {
        messages?: Array<{
          consensus_timestamp: string;
          message: string;
          sequence_number: number;
          payer_account_id: string;
        }>;
      };
      return (data.messages ?? []).map((m) => {
        let eventType = `HCS #${m.sequence_number}`;
        try {
          const decoded = JSON.parse(Buffer.from(m.message, "base64").toString("utf8")) as {
            eventType?: string;
          };
          if (decoded.eventType) eventType = decoded.eventType;
        } catch {
          // non-JSON memo
        }
        return {
          id: `hcs-seq-${m.sequence_number}`,
          timestamp: new Date(Number(m.consensus_timestamp.split(".")[0]) * 1000).toISOString(),
          kind: "HCS_AUDIT",
          amountHbar: -0.0001,
          description: `HCS Audit (#${m.sequence_number}): ${eventType}`,
          txId: m.consensus_timestamp,
          hashscanUrl: `https://hashscan.io/testnet/topic/${this.hcsTopicId}`,
          status: "SETTLED_ONCHAIN",
        };
      });
    } catch {
      return [];
    }
  }

  public async getProfitabilitySummary(): Promise<AgentProfitabilitySummary> {
    const liveHbarBalance = await this.fetchLiveBalance();

    const entries =
      this.entries.length > 0 ? this.entries : await this.fetchHistoricalTopicAudits();

    let totalRevenueHbar = 0;
    let totalCostHbar = 0;
    for (const e of entries) {
      if (e.amountHbar >= 0) totalRevenueHbar += e.amountHbar;
      else totalCostHbar += Math.abs(e.amountHbar);
    }

    const netProfitHbar = Number((totalRevenueHbar - totalCostHbar).toFixed(4));
    return {
      hederaAccountId: this.accountIdStr,
      hcsTopicId: this.hcsTopicId,
      liveHbarBalance,
      totalRevenueHbar: Number(totalRevenueHbar.toFixed(4)),
      totalCostHbar: Number(totalCostHbar.toFixed(4)),
      netProfitHbar,
      isProfitable: netProfitHbar > 0,
      entries: entries.slice(0, 50),
    };
  }
}
