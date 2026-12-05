import * as dotenv from "dotenv";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BasicFactory,
  GuardConfigActionType,
  GUARD_CONTROLLER_FUNCTION_SELECTORS,
  GUARD_CONTROLLER_OPERATION_TYPES,
  GuardController,
  MetaTransactionSigner,
  type OfficialAddressesFile,
  TxAction,
  basicFactorySendGasLimit,
  encodeAddTargetToWhitelist,
  encodeRegisterFunction,
  explainError,
  getOfficialAddress,
  getOfficialBasicMint,
  guardConfigBatchExecutionParams,
  metaTxDeadlineFor,
  resolveOfficialNetwork,
} from "@bloxchain/sdk";
import {
  Address,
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

dotenv.config();

async function main() {
  const rpcUrl =
    process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
  const rawPrivateKey = (process.env.SEPOLIA_PRIVATE_KEY || "").trim();
  const privateKey = (
    rawPrivateKey ? (rawPrivateKey.startsWith("0x") ? rawPrivateKey : `0x${rawPrivateKey}`) : ""
  ) as `0x${string}`;
  const poolA = process.env.YIELD_POOL_A_ADDRESS as Address | undefined;
  const poolB = process.env.YIELD_POOL_B_ADDRESS as Address | undefined;
  const mockUsdc = process.env.MOCK_USDC_ADDRESS as Address | undefined;

  if (!privateKey) {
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

  const account = privateKeyToAccount(privateKey);
  const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: sepolia, transport: http(rpcUrl) });

  const network = resolveOfficialNetwork(official, sepolia.id);
  const { factory: factoryAddress } = getOfficialBasicMint(network);
  const guardDefsAddress = getOfficialAddress(network, "GuardControllerDefinitions");

  const factory = new BasicFactory(
    publicClient,
    walletClient,
    factoryAddress,
    sepolia,
    basicFactorySendGasLimit(network)
  );

  // 1. Predict and mint/reuse deterministic BasicAccount (Bloxchain Governed Account)
  const index = 0n;
  const governedAddress = await factory.predictClone({
    deployer: account.address,
    initialOwner: account.address,
    index,
  });

  const existingCode = await publicClient.getCode({ address: governedAddress });
  if (!existingCode || existingCode === "0x") {
    console.log("Minting official BasicAccount on Sepolia via BasicFactory:", factoryAddress);
    const mintTx = await factory.cloneBloxDeterministic(
      {
        initialOwner: account.address,
        broadcaster: account.address,
        recovery: account.address,
        timeLockPeriodSec: 86_400n,
        index,
      },
      { from: account.address }
    );
    await mintTx.wait();
    console.log("Minted BasicAccount:", governedAddress, "tx:", mintTx.hash);
  } else {
    console.log("Reusing existing BasicAccount:", governedAddress);
  }

  const guard = new GuardController(publicClient, walletClient, governedAddress, sepolia);
  const metaSigner = new MetaTransactionSigner(publicClient, walletClient, governedAddress, sepolia);

  // 2. Register Pool deposit/withdraw/emergencyWithdraw & ERC20 approve selectors + whitelist targets
  const depositSelector = toFunctionSelector("deposit(uint256)");
  const withdrawSelector = toFunctionSelector("withdraw(uint256)");
  const emergencySelector = toFunctionSelector("emergencyWithdraw()");
  const approveSelector = toFunctionSelector("approve(address,uint256)");

  const batchParams = guardConfigBatchExecutionParams(publicClient, guardDefsAddress, [
    {
      actionType: GuardConfigActionType.REGISTER_FUNCTION,
      data: encodeRegisterFunction(
        publicClient,
        guardDefsAddress,
        "deposit(uint256)",
        "POOL_DEPOSIT",
        [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE]
      ),
    },
    {
      actionType: GuardConfigActionType.REGISTER_FUNCTION,
      data: encodeRegisterFunction(
        publicClient,
        guardDefsAddress,
        "withdraw(uint256)",
        "POOL_WITHDRAW",
        [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE]
      ),
    },
    {
      actionType: GuardConfigActionType.REGISTER_FUNCTION,
      data: encodeRegisterFunction(
        publicClient,
        guardDefsAddress,
        "emergencyWithdraw()",
        "POOL_EMERGENCY_WITHDRAW",
        [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE]
      ),
    },
    {
      actionType: GuardConfigActionType.REGISTER_FUNCTION,
      data: encodeRegisterFunction(
        publicClient,
        guardDefsAddress,
        "approve(address,uint256)",
        "USDC_APPROVE",
        [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE]
      ),
    },
    {
      actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
      data: encodeAddTargetToWhitelist(publicClient, guardDefsAddress, depositSelector, poolA),
    },
    {
      actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
      data: encodeAddTargetToWhitelist(publicClient, guardDefsAddress, depositSelector, poolB),
    },
    {
      actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
      data: encodeAddTargetToWhitelist(publicClient, guardDefsAddress, withdrawSelector, poolA),
    },
    {
      actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
      data: encodeAddTargetToWhitelist(publicClient, guardDefsAddress, withdrawSelector, poolB),
    },
    {
      actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
      data: encodeAddTargetToWhitelist(publicClient, guardDefsAddress, emergencySelector, poolA),
    },
    {
      actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
      data: encodeAddTargetToWhitelist(publicClient, guardDefsAddress, emergencySelector, poolB),
    },
    {
      actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
      data: encodeAddTargetToWhitelist(publicClient, guardDefsAddress, approveSelector, mockUsdc),
    },
  ]);

  const deadline = await metaTxDeadlineFor(publicClient, 600n);
  const configMetaParams = await guard.createMetaTxParams(
    governedAddress,
    GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR,
    TxAction.SIGN_META_REQUEST_AND_APPROVE,
    deadline,
    0n,
    account.address
  );
  const configUnsigned = await guard.generateUnsignedMetaTransactionForNew(
    account.address,
    governedAddress,
    0n,
    3_000_000n,
    GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH,
    GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
    batchParams,
    configMetaParams
  );
  const configSigned = await metaSigner.signMetaTransactionWithWallet(configUnsigned);
  const configTx = await guard.guardConfigBatchRequestAndApprove(configSigned, {
    from: account.address,
  });
  await guard.waitForTransactionAndAssertInner(configTx);
  console.log("Configured GuardController whitelist & schemas. Tx:", configTx.hash);

  // 3. Demonstrate ALLOWED on-chain action: approve MockUSDC -> Pool A via GuardController
  const approveExecParams = encodeAbiParameters(
    [{ type: "address" }, { type: "uint256" }],
    [poolA, parseUnits("1000", 6)]
  );
  const allowMetaParams = await guard.createMetaTxParams(
    governedAddress,
    GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
    TxAction.SIGN_META_REQUEST_AND_APPROVE,
    await metaTxDeadlineFor(publicClient, 600n),
    0n,
    account.address
  );
  const allowUnsigned = await guard.generateUnsignedMetaTransactionForNew(
    account.address,
    mockUsdc,
    0n,
    500_000n,
    keccak256(toBytes("USDC_APPROVE")),
    approveSelector,
    approveExecParams,
    allowMetaParams
  );
  const allowSigned = await metaSigner.signMetaTransactionWithWallet(allowUnsigned);
  const allowTx = await guard.requestAndApproveExecution(allowSigned, { from: account.address });
  await guard.waitForTransactionAndAssertInner(allowTx);
  console.log("[ALLOWED] Whitelisted USDC approve(PoolA) succeeded on-chain! Tx:", allowTx.hash);

  // 4. Demonstrate REJECTED on-chain action: unwhitelisted ERC20 transfer to rogue sink
  const rogueSink = "0x000000000000000000000000000000000000dEaD" as Address;
  const rogueSelector = toFunctionSelector("transfer(address,uint256)");
  const rogueExecParams = encodeAbiParameters(
    [{ type: "address" }, { type: "uint256" }],
    [rogueSink, parseUnits("1000", 6)]
  );
  try {
    const rejectMetaParams = await guard.createMetaTxParams(
      governedAddress,
      GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      await metaTxDeadlineFor(publicClient, 600n),
      0n,
      account.address
    );
    const rejectUnsigned = await guard.generateUnsignedMetaTransactionForNew(
      account.address,
      mockUsdc,
      0n,
      500_000n,
      keccak256(toBytes("ROGUE_TRANSFER")),
      rogueSelector,
      rogueExecParams,
      rejectMetaParams
    );
    const rejectSigned = await metaSigner.signMetaTransactionWithWallet(rejectUnsigned);
    const rejectTx = await guard.requestAndApproveExecution(rejectSigned, {
      from: account.address,
    });
    await guard.waitForTransactionAndAssertInner(rejectTx);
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
