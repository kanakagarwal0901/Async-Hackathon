import * as dotenv from "dotenv";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AccountCreateTransaction,
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TopicCreateTransaction,
} from "@hiero-ledger/sdk";

dotenv.config();

function parseKey(raw: string): PrivateKey {
  const trimmed = raw.trim();
  if (trimmed.startsWith("0x") || (!trimmed.startsWith("30") && trimmed.length === 64)) {
    return PrivateKey.fromStringECDSA(trimmed);
  }
  return PrivateKey.fromStringDer(trimmed);
}

async function main() {
  const operatorId = (process.env.HEDERA_ACCOUNT_ID || "0.0.11073932").trim();
  const operatorKeyRaw = (process.env.HEDERA_PRIVATE_KEY || "").trim();
  if (!operatorKeyRaw) {
    throw new Error("Missing HEDERA_PRIVATE_KEY in agent/.env");
  }

  const client = Client.forTestnet();
  client.setOperator(AccountId.fromString(operatorId), parseKey(operatorKeyRaw));
  client.setDefaultMaxTransactionFee(new Hbar(5));

  const envPath = resolve(process.cwd(), ".env");
  let envContent = readFileSync(envPath, "utf8");

  let topicId = (process.env.HEDERA_HCS_TOPIC_ID || "").trim();
  if (!topicId) {
    console.log("Creating Hedera Testnet HCS Topic for SentinelYield audit logs...");
    const topicTx = await new TopicCreateTransaction()
      .setTopicMemo("SentinelYield Autonomous Pool Guard Audit Trail")
      .execute(client);
    const topicReceipt = await topicTx.getReceipt(client);
    topicId = topicReceipt.topicId?.toString() || "";
    console.log("Created HCS Topic:", topicId, "tx:", topicTx.transactionId.toString());
    if (envContent.includes("HEDERA_HCS_TOPIC_ID=")) {
      envContent = envContent.replace(/HEDERA_HCS_TOPIC_ID=.*/g, `HEDERA_HCS_TOPIC_ID=${topicId}`);
    } else {
      envContent += `\nHEDERA_HCS_TOPIC_ID=${topicId}\n`;
    }
  } else {
    console.log("Reusing existing HCS Topic:", topicId);
  }

  let payerId = (process.env.HEDERA_CLIENT_ACCOUNT_ID || "").trim();
  if (!payerId) {
    console.log("Creating counterparty Hedera Testnet x402 Payer account (15 HBAR)...");
    const newKey = PrivateKey.generateECDSA();
    const acctTx = await new AccountCreateTransaction()
      .setKey(newKey.publicKey)
      .setInitialBalance(new Hbar(15))
      .execute(client);
    const acctReceipt = await acctTx.getReceipt(client);
    payerId = acctReceipt.accountId?.toString() || "";
    const newKeyHex = `0x${newKey.toStringRaw()}`;
    console.log("Created x402 Counterparty Account:", payerId, "tx:", acctTx.transactionId.toString());

    if (envContent.includes("HEDERA_CLIENT_ACCOUNT_ID=")) {
      envContent = envContent.replace(
        /HEDERA_CLIENT_ACCOUNT_ID=.*/g,
        `HEDERA_CLIENT_ACCOUNT_ID=${payerId}`
      );
    } else {
      envContent += `\nHEDERA_CLIENT_ACCOUNT_ID=${payerId}\n`;
    }

    if (envContent.includes("HEDERA_CLIENT_PRIVATE_KEY=")) {
      envContent = envContent.replace(
        /HEDERA_CLIENT_PRIVATE_KEY=.*/g,
        `HEDERA_CLIENT_PRIVATE_KEY=${newKeyHex}`
      );
    } else {
      envContent += `HEDERA_CLIENT_PRIVATE_KEY=${newKeyHex}\n`;
    }
  } else {
    console.log("Reusing existing x402 Counterparty Account:", payerId);
  }

  writeFileSync(envPath, envContent, "utf8");
  if (!envContent.endsWith("\n")) appendFileSync(envPath, "\n");
  console.log("Updated agent/.env cleanly (keys kept local only).");
  client.close();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
