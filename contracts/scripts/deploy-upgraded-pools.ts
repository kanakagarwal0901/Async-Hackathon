import { ethers } from "hardhat";

const MOCK_USDC = "0xc10055138Cd1C1B3eF917Cef9B62814e2Aff4798";
const VAULT_V2 = "0xf1dB68F11D1E9c9Ad82c1bc52aaA7bF2fE26836B";
const TREASURY = "0xFAa404D8BE9Ed5644e98A14b4bBA6c432143605D";
const OLD_POOL_A = "0xdB8858C44bBdc2a0a14C94A03fd417889C570fB5";
const OLD_POOL_B = "0xf80a4E31f8fc4819b7B1dAD84A9D5b6255836b95";

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("No Sepolia signer configured.");
  console.log("Deploying upgraded GuardedYieldPools with:", deployer.address);

  const usdc = await ethers.getContractAt(
    [
      "function balanceOf(address) view returns (uint256)",
      "function approve(address,uint256) returns (bool)",
    ],
    MOCK_USDC
  );
  const bal = await usdc.balanceOf(deployer.address);
  console.log("Deployer mUSDC balance:", ethers.formatUnits(bal, 6));

  const GuardedYieldPool = await ethers.getContractFactory("GuardedYieldPool");
  const poolA = await GuardedYieldPool.deploy(MOCK_USDC, "Aave-Style Safe Yield Pool", 680);
  await poolA.waitForDeployment();
  const poolAAddr = await poolA.getAddress();
  console.log("New Pool A deployed:", poolAAddr);

  const poolB = await GuardedYieldPool.deploy(MOCK_USDC, "High-Yield Variable Pool", 1080);
  await poolB.waitForDeployment();
  const poolBAddr = await poolB.getAddress();
  console.log("New Pool B deployed:", poolBAddr);

  const seedA = ethers.parseUnits("2500", 6);
  const seedB = ethers.parseUnits("500", 6);

  await (await usdc.approve(poolAAddr, seedA)).wait();
  await (await poolA.depositFor(seedA, TREASURY)).wait();
  console.log("Seeded Pool A with 2,500 mUSDC credited to Treasury:", TREASURY);

  await (await usdc.approve(poolBAddr, seedB)).wait();
  await (await poolB.depositFor(seedB, TREASURY)).wait();
  console.log("Seeded Pool B with 500 mUSDC credited to Treasury:", TREASURY);

  const vault = await ethers.getContractAt(
    ["function setPoolWhitelist(address pool, bool allowed) external"],
    VAULT_V2
  );
  await (await vault.setPoolWhitelist(poolAAddr, true)).wait();
  await (await vault.setPoolWhitelist(poolBAddr, true)).wait();
  console.log("Whitelisted both new pools on VaultV2:", VAULT_V2);

  // Drain legacy Pool A & B residuals into Treasury
  const oldAbi = ["function simulateExploitDrain(uint256 drainBps, address sink)"];
  const oldA = await ethers.getContractAt(oldAbi, OLD_POOL_A);
  const oldB = await ethers.getContractAt(oldAbi, OLD_POOL_B);
  try {
    await (await oldA.simulateExploitDrain(9500, TREASURY)).wait();
    await (await oldA.simulateExploitDrain(9500, TREASURY)).wait();
    await (await oldB.simulateExploitDrain(9500, TREASURY)).wait();
    console.log("Swept legacy pools to Treasury:", TREASURY);
  } catch (err) {
    console.log("Legacy sweep skipped/partial:", err instanceof Error ? err.message : String(err));
  }

  console.log(`YIELD_POOL_A_ADDRESS=${poolAAddr}`);
  console.log(`YIELD_POOL_B_ADDRESS=${poolBAddr}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
