import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new Error(
      "No Sepolia signer configured. Open contracts/.env and set SEPOLIA_PRIVATE_KEY for 0xFcAfd48adb2706a93519A5aA0b95b546B9fA1400."
    );
  }
  console.log("Deploying contracts with account:", deployer.address);

  const MockUSDC = await ethers.getContractFactory("MockUSDC");
  const usdc = await MockUSDC.deploy();
  await usdc.waitForDeployment();
  const usdcAddress = await usdc.getAddress();
  console.log("MockUSDC deployed at:", usdcAddress);

  const GuardedYieldPool = await ethers.getContractFactory("GuardedYieldPool");

  // Pool A: Conservative blue-chip style lending pool (6.80% APY)
  const poolA = await GuardedYieldPool.deploy(usdcAddress, "Aave-Style Safe Yield Pool", 680);
  await poolA.waitForDeployment();
  const poolAAddress = await poolA.getAddress();
  console.log("YieldPool A deployed at:", poolAAddress);

  // Pool B: Higher-yield pool (14.50% APY) used to demonstrate 50%-in-10m anomaly exit
  const poolB = await GuardedYieldPool.deploy(usdcAddress, "High-Yield Variable Pool", 1450);
  await poolB.waitForDeployment();
  const poolBAddress = await poolB.getAddress();
  console.log("YieldPool B deployed at:", poolBAddress);

  // Seed initial baseline liquidity in both pools so TVL drop % is measurable immediately
  const seedAmount = ethers.parseUnits("20000", 6);
  const approveA = await usdc.approve(poolAAddress, seedAmount);
  await approveA.wait();
  const depA = await poolA.deposit(seedAmount);
  await depA.wait();

  const approveB = await usdc.approve(poolBAddress, seedAmount);
  await approveB.wait();
  const depB = await poolB.deposit(seedAmount);
  await depB.wait();

  console.log("\n=== Deployment Summary (Sepolia) ===");
  console.log(`MOCK_USDC_ADDRESS=${usdcAddress}`);
  console.log(`YIELD_POOL_A_ADDRESS=${poolAAddress}`);
  console.log(`YIELD_POOL_B_ADDRESS=${poolBAddress}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
