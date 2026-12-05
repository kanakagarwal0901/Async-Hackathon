import * as dotenv from "dotenv";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BasicFactory,
  GuardConfigActionType,
  GUARD_CONTROLLER_FUNCTION_SELECTORS,
  GUARD_CONTROLLER_OPERATION_TYPES,
  GuardController,
  MetaTransactionSigner,
  type OfficialAddressesFile,
  ROLES,
  RoleConfigActionType,
  RUNTIME_RBAC_FUNCTION_SELECTORS,
  RUNTIME_RBAC_OPERATION_TYPES,
  RuntimeRBAC,
  TxAction,
  basicFactorySendGasLimit,
  createBitmapFromActions,
  encodeAddFunctionToRole,
  encodeAddTargetToWhitelist,
  encodeRegisterFunction,
  explainError,
  getOfficialAddress,
  getOfficialBasicMint,
  guardConfigBatchExecutionParams,
  metaTxDeadlineFor,
  resolveOfficialNetwork,
  roleConfigBatchExecutionParams,
} from "@bloxchain/sdk";
import {
  Address,
  Hex,
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  http,
  keccak256,
  parseEther,
  parseUnits,
  toBytes,
  toFunctionSelector,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

async function main() {
  const rpcUrl =
    (process.env.SEPOLIA_RPC_URL || "").trim() ||
    "https://ethereum-sepolia-rpc.publicnode.com";
  const rawPrivateKey = (process.env.SEPOLIA_PRIVATE_KEY || "").trim();
  const ownerKey = (
    rawPrivateKey ? (rawPrivateKey.startsWith("0x") ? rawPrivateKey : `0x${rawPrivateKey}`) : ""
  ) as Hex;
  const poolA = process.env.YIELD_POOL_A_ADDRESS as Address | undefined;
  const poolB = process.env.YIELD_POOL_B_ADDRESS as Address | undefined;
  const mockUsdc = process.env.MOCK_USDC_ADDRESS as Address | undefined;

  if (!ownerKey) {
    throw new Error("Missing SEPOLIA_PRIVATE_KEY in contracts/.env");
  }
  if (!poolA || !poolB || !mockUsdc) {
    throw new Error(
      "Missing MOCK_USDC_ADDRESS, YIELD_POOL_A_ADDRESS, or YIELD_POOL_B_ADDRESS in contracts/.env"
    );
  }

  const officialPath = resolve(
    __dirname,
    "../node_modules/@bloxchain/contracts/official-deployed-addresses.json"
  );
  const official = JSON.parse(readFileSync(officialPath, "utf8")) as OfficialAddressesFile;

  const ownerAccount = privateKeyToAccount(ownerKey);
  const rawAgentKey = (process.env.AGENT_SEPOLIA_PRIVATE_KEY || "").trim();
  const broadcasterKey = (
    rawAgentKey
      ? rawAgentKey.startsWith("0x")
        ? rawAgentKey
        : `0x${rawAgentKey}`
      : keccak256(toBytes(`${ownerKey}:sentinelyield-broadcaster`))
  ) as Hex;
  const broadcasterAccount = privateKeyToAccount(broadcasterKey);
  const recoveryAccount = privateKeyToAccount(
    keccak256(toBytes(`${ownerKey}:sentinelyield-recovery`))
  );

  const publicClient = createPublicClient({
    chain: sepolia,
    transport: http(rpcUrl, { timeout: 30_000 }),
  });
  const ownerWalletClient = createWalletClient({
    account: ownerAccount,
    chain: sepolia,
    transport: http(rpcUrl, { timeout: 30_000 }),
  });
  const broadcasterWalletClient = createWalletClient({
    account: broadcasterAccount,
    chain: sepolia,
    transport: http(rpcUrl, { timeout: 30_000 }),
  });

  console.log("Owner (OWNER_ROLE):", ownerAccount.address);
  console.log("Broadcaster (BROADCASTER_ROLE):", broadcasterAccount.address);
  console.log("Recovery (RECOVERY_ROLE):", recoveryAccount.address);

  const broadcasterBalance = await publicClient.getBalance({ address: broadcasterAccount.address });
  if (broadcasterBalance < parseEther("0.002")) {
    console.log("Funding broadcaster wallet with 0.005 Sepolia ETH...");
    const fundHash = await ownerWalletClient.sendTransaction({
      to: broadcasterAccount.address,
      value: parseEther("0.005"),
    });
    await publicClient.waitForTransactionReceipt({ hash: fundHash });
    console.log("Broadcaster funded:", fundHash);
  }

  const network = resolveOfficialNetwork(official, sepolia.id);
  const { factory: factoryAddress } = getOfficialBasicMint(network);
  const guardDefsAddress = getOfficialAddress(network, "GuardControllerDefinitions");
  const rbacDefsAddress = getOfficialAddress(network, "RuntimeRBACDefinitions");

  const factory = new BasicFactory(
    publicClient,
    ownerWalletClient,
    factoryAddress,
    sepolia,
    basicFactorySendGasLimit(network)
  );

  // 1. Predict and mint/reuse deterministic BasicAccount
  const index = 0n;
  const governedAddress = await factory.predictClone({
    deployer: ownerAccount.address,
    initialOwner: ownerAccount.address,
    index,
  });

  const existingCode = await publicClient.getCode({ address: governedAddress });
  if (!existingCode || existingCode === "0x") {
    console.log("Minting official BasicAccount on Sepolia via BasicFactory:", factoryAddress);
    const mintTx = await factory.cloneBloxDeterministic(
      {
        initialOwner: ownerAccount.address,
        broadcaster: broadcasterAccount.address,
        recovery: recoveryAccount.address,
        timeLockPeriodSec: 86_400n,
        index,
      },
      { from: ownerAccount.address, simulationMode: "warn" }
    );
    await mintTx.wait();
    console.log("Minted BasicAccount:", governedAddress, "tx:", mintTx.hash);
  } else {
    console.log("Reusing existing BasicAccount:", governedAddress);
  }

  const ownerGuard = new GuardController(publicClient, ownerWalletClient, governedAddress, sepolia);
  const broadcasterGuard = new GuardController(
    publicClient,
    broadcasterWalletClient,
    governedAddress,
    sepolia
  );
  const ownerRbac = new RuntimeRBAC(publicClient, ownerWalletClient, governedAddress, sepolia);
  const broadcasterRbac = new RuntimeRBAC(
    publicClient,
    broadcasterWalletClient,
    governedAddress,
    sepolia
  );
  const metaSigner = new MetaTransactionSigner(
    publicClient,
    ownerWalletClient,
    governedAddress,
    sepolia
  );

  const depositSelector = toFunctionSelector("deposit(uint256)");
  const withdrawSelector = toFunctionSelector("withdraw(uint256)");
  const emergencySelector = toFunctionSelector("emergencyWithdraw()");
  const approveSelector = toFunctionSelector("approve(address,uint256)");

  // 2. Register missing function schemas + whitelist targets in small batches (<=4 actions each)
  const supported = new Set(
    (await ownerGuard.getSupportedFunctions(ownerAccount.address)).map((s) => s.toLowerCase())
  );

  const registerSpecs = [
    { sig: "deposit(uint256)", op: "POOL_DEPOSIT", sel: depositSelector },
    { sig: "withdraw(uint256)", op: "POOL_WITHDRAW", sel: withdrawSelector },
    { sig: "emergencyWithdraw()", op: "POOL_EMERGENCY_WITHDRAW", sel: emergencySelector },
    { sig: "approve(address,uint256)", op: "USDC_APPROVE", sel: approveSelector },
  ];

  const guardActions = [];
  for (const item of registerSpecs) {
    if (!supported.has(item.sel.toLowerCase())) {
      guardActions.push({
        actionType: GuardConfigActionType.REGISTER_FUNCTION,
        data: encodeRegisterFunction(publicClient, guardDefsAddress, item.sig, item.op, [
          TxAction.SIGN_META_REQUEST_AND_APPROVE,
          TxAction.EXECUTE_META_REQUEST_AND_APPROVE,
        ]),
      });
    }
  }

  const whitelistPairs: Array<{ sel: Hex; target: Address }> = [
    { sel: depositSelector, target: poolA },
    { sel: depositSelector, target: poolB },
    { sel: withdrawSelector, target: poolA },
    { sel: withdrawSelector, target: poolB },
    { sel: emergencySelector, target: poolA },
    { sel: emergencySelector, target: poolB },
    { sel: approveSelector, target: mockUsdc },
  ];

  for (const pair of whitelistPairs) {
    let existingTargets: string[] = [];
    if (supported.has(pair.sel.toLowerCase())) {
      try {
        existingTargets = (
          await ownerGuard.getFunctionWhitelistTargets(pair.sel, ownerAccount.address)
        ).map((a) => a.toLowerCase());
      } catch {
        existingTargets = [];
      }
    }
    if (!existingTargets.includes(pair.target.toLowerCase())) {
      guardActions.push({
        actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
        data: encodeAddTargetToWhitelist(publicClient, guardDefsAddress, pair.sel, pair.target),
      });
    }
  }

  for (const [idx, batch] of chunk(guardActions, 4).entries()) {
    const batchParams = guardConfigBatchExecutionParams(publicClient, guardDefsAddress, batch);
    const metaParams = await ownerGuard.createMetaTxParams(
      governedAddress,
      GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      await metaTxDeadlineFor(publicClient, 600n),
      0n,
      ownerAccount.address
    );
    const unsigned = await ownerGuard.generateUnsignedMetaTransactionForNew(
      ownerAccount.address,
      governedAddress,
      0n,
      0n,
      GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH,
      GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
      batchParams,
      metaParams
    );
    const signed = await metaSigner.signMetaTransactionWithWallet(unsigned);
    const tx = await broadcasterGuard.guardConfigBatchRequestAndApprove(signed, {
      from: broadcasterAccount.address,
      gas: 20_000_000n,
    });
    await broadcasterGuard.waitForTransactionAndAssertInner(tx);
    console.log(`GuardController batch ${idx + 1} (${batch.length} actions) tx:`, tx.hash);
  }

  // 3. Grant OWNER_ROLE (SIGN) & BROADCASTER_ROLE (EXECUTE) on registered selectors
  // Note: @bloxchain/sdk v2.0.2 ROLES constants are double-hex-encoded (66 bytes),
  // so derive the canonical 32-byte keccak256 hashes directly.
  const ownerRoleHash = keccak256(toBytes("OWNER_ROLE"));
  const broadcasterRoleHash = keccak256(toBytes("BROADCASTER_ROLE"));
  const ownerBitmap = createBitmapFromActions([TxAction.SIGN_META_REQUEST_AND_APPROVE]);
  const broadcasterBitmap = createBitmapFromActions([TxAction.EXECUTE_META_REQUEST_AND_APPROVE]);
  const selectors = [depositSelector, withdrawSelector, emergencySelector, approveSelector];

  const ownerPerms = new Set(
    (await ownerRbac.getActiveRolePermissions(ownerRoleHash, ownerAccount.address)).map((p) =>
      p.functionSelector.toLowerCase()
    )
  );
  const broadcasterPerms = new Set(
    (await ownerRbac.getActiveRolePermissions(broadcasterRoleHash, ownerAccount.address)).map((p) =>
      p.functionSelector.toLowerCase()
    )
  );

  const rbacActions = [
    ...selectors
      .filter((sel) => !ownerPerms.has(sel.toLowerCase()))
      .map((sel) => ({
        actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
        data: encodeAddFunctionToRole(publicClient, rbacDefsAddress, ownerRoleHash, {
          functionSelector: sel,
          grantedActionsBitmap: ownerBitmap,
        }),
      })),
    ...selectors
      .filter((sel) => !broadcasterPerms.has(sel.toLowerCase()))
      .map((sel) => ({
        actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
        data: encodeAddFunctionToRole(publicClient, rbacDefsAddress, broadcasterRoleHash, {
          functionSelector: sel,
          grantedActionsBitmap: broadcasterBitmap,
        }),
      })),
  ];

  for (const [idx, batch] of chunk(rbacActions, 4).entries()) {
    const rbacBatchParams = roleConfigBatchExecutionParams(publicClient, rbacDefsAddress, batch);
    const rbacMetaParams = await ownerRbac.createMetaTxParams(
      governedAddress,
      RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_META_SELECTOR,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      await metaTxDeadlineFor(publicClient, 600n),
      0n,
      ownerAccount.address
    );
    const rbacUnsigned = await ownerRbac.generateUnsignedMetaTransactionForNew(
      ownerAccount.address,
      governedAddress,
      0n,
      0n,
      RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH,
      RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
      rbacBatchParams,
      rbacMetaParams
    );
    const rbacSigned = await metaSigner.signMetaTransactionWithWallet(rbacUnsigned);
    const rbacTx = await broadcasterRbac.roleConfigBatchRequestAndApprove(rbacSigned, {
      from: broadcasterAccount.address,
      gas: 20_000_000n,
    });
    await broadcasterRbac.waitForTransactionAndAssertInner(rbacTx);
    console.log(`RuntimeRBAC batch ${idx + 1} (${batch.length} actions) tx:`, rbacTx.hash);
  }

  // 4. Demonstrate ALLOWED on-chain action: approve MockUSDC -> Pool A via GuardController
  const approveExecParams = encodeAbiParameters(
    [{ type: "address" }, { type: "uint256" }],
    [poolA, parseUnits("1000", 6)]
  );
  const allowMetaParams = await ownerGuard.createMetaTxParams(
    governedAddress,
    GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
    TxAction.SIGN_META_REQUEST_AND_APPROVE,
    await metaTxDeadlineFor(publicClient, 600n),
    0n,
    ownerAccount.address
  );
  const allowUnsigned = await ownerGuard.generateUnsignedMetaTransactionForNew(
    ownerAccount.address,
    mockUsdc,
    0n,
    0n,
    keccak256(toBytes("USDC_APPROVE")),
    approveSelector,
    approveExecParams,
    allowMetaParams
  );
  const allowSigned = await metaSigner.signMetaTransactionWithWallet(allowUnsigned);
  const allowTx = await broadcasterGuard.requestAndApproveExecution(allowSigned, {
    from: broadcasterAccount.address,
    gas: 5_000_000n,
  });
  await broadcasterGuard.waitForTransactionAndAssertInner(allowTx);
  console.log("[ALLOWED] Whitelisted USDC approve(PoolA) succeeded on-chain! Tx:", allowTx.hash);

  // 5. Demonstrate REJECTED on-chain action: unwhitelisted ERC20 transfer to rogue sink
  const rogueSink = "0x000000000000000000000000000000000000dEaD" as Address;
  const rogueSelector = toFunctionSelector("transfer(address,uint256)");
  const rogueExecParams = encodeAbiParameters(
    [{ type: "address" }, { type: "uint256" }],
    [rogueSink, parseUnits("1000", 6)]
  );
  try {
    const rejectMetaParams = await ownerGuard.createMetaTxParams(
      governedAddress,
      GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      await metaTxDeadlineFor(publicClient, 600n),
      0n,
      ownerAccount.address
    );
    const rejectUnsigned = await ownerGuard.generateUnsignedMetaTransactionForNew(
      ownerAccount.address,
      mockUsdc,
      0n,
      0n,
      keccak256(toBytes("ROGUE_TRANSFER")),
      rogueSelector,
      rogueExecParams,
      rejectMetaParams
    );
    const rejectSigned = await metaSigner.signMetaTransactionWithWallet(rejectUnsigned);
    const rejectTx = await broadcasterGuard.requestAndApproveExecution(rejectSigned, {
      from: broadcasterAccount.address,
      gas: 5_000_000n,
    });
    await broadcasterGuard.waitForTransactionAndAssertInner(rejectTx);
    console.error("Unexpected success on rogue action!");
  } catch (err) {
    const explained = explainError(err);
    console.log(
      "[REJECTED] On-chain GuardController blocked rogue transfer:",
      `${explained.errorName}: ${explained.message}`
    );
  }

  console.log("\nBLOXCHAIN_GOVERNED_ACCOUNT=" + governedAddress);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
