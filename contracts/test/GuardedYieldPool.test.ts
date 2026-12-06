import { expect } from "chai";
import { ethers } from "hardhat";

describe("GuardedYieldPool", function () {
  it("allocates deposits, accrues yield, and rescues liquidity during a >50% simulated drain", async function () {
    const [deployer, lpUser, attackerSink] = await ethers.getSigners();

    const MockUSDC = await ethers.getContractFactory("MockUSDC");
    const usdc = await MockUSDC.deploy();

    const GuardedYieldPool = await ethers.getContractFactory("GuardedYieldPool");
    const pool = await GuardedYieldPool.deploy(await usdc.getAddress(), "Sentinel Alpha Pool", 1250);

    const depositAmount = ethers.parseUnits("10000", 6);
    await usdc.faucet(lpUser.address, depositAmount);
    await usdc.connect(lpUser).approve(await pool.getAddress(), depositAmount);
    await pool.connect(lpUser).deposit(depositAmount);

    expect(await pool.availableLiquidity()).to.equal(depositAmount);
    expect(await pool.previewRedeem(lpUser.address)).to.equal(depositAmount);

    // Inject 1,000 mUSDC yield -> LP balance grows to 11,000 mUSDC
    const yieldAmount = ethers.parseUnits("1000", 6);
    await usdc.connect(deployer).approve(await pool.getAddress(), yieldAmount);
    await pool.connect(deployer).injectYield(yieldAmount);
    expect(await pool.previewRedeem(lpUser.address)).to.equal(ethers.parseUnits("11000", 6));

    // Simulate 60% exploit drain (leaving 4,400 mUSDC available)
    await pool.simulateExploitDrain(6000, attackerSink.address);
    const remainingLiquid = await pool.availableLiquidity();
    expect(remainingLiquid).to.equal(ethers.parseUnits("4400", 6));

    // Agent calls emergencyWithdraw() and rescues all remaining available liquidity without reverting
    const balBefore = await usdc.balanceOf(lpUser.address);
    await pool.connect(lpUser).emergencyWithdraw();
    const balAfter = await usdc.balanceOf(lpUser.address);

    expect(balAfter - balBefore).to.equal(ethers.parseUnits("4400", 6));
    expect(await pool.sharesOf(lpUser.address)).to.equal(0n);
  });

  it("rescues 100% of a user deposit (108 mUSDC) when pool still holds remaining liquidity after -60% drain", async function () {
    const [deployer, seedTreasury, protectedUser, attackerSink] = await ethers.getSigners();

    const MockUSDC = await ethers.getContractFactory("MockUSDC");
    const usdc = await MockUSDC.deploy();

    const GuardedYieldPool = await ethers.getContractFactory("GuardedYieldPool");
    const pool = await GuardedYieldPool.deploy(await usdc.getAddress(), "Safe Pool A", 680);

    // Seed 2,500 mUSDC TVL credited to treasury
    const seedAmt = ethers.parseUnits("2500", 6);
    await usdc.connect(deployer).approve(await pool.getAddress(), seedAmt);
    await pool.connect(deployer).depositFor(seedAmt, seedTreasury.address);

    // Protected user invests 108 mUSDC
    const userAmt = ethers.parseUnits("108", 6);
    await usdc.faucet(protectedUser.address, userAmt);
    await usdc.connect(protectedUser).approve(await pool.getAddress(), userAmt);
    await pool.connect(protectedUser).deposit(userAmt);

    // Pool suffers -60% liquidity drain (leaving 1,043.20 mUSDC liquid + utilization 60%)
    await pool.simulateExploitDrain(6000, attackerSink.address);
    expect(await pool.availableLiquidity()).to.equal(ethers.parseUnits("1043.2", 6));

    // Early-exiting rescue withdraws 100% (all 108 mUSDC) cleanly while cash remains
    const balBefore = await usdc.balanceOf(protectedUser.address);
    await pool.connect(protectedUser).emergencyWithdraw();
    const balAfter = await usdc.balanceOf(protectedUser.address);

    expect(balAfter - balBefore).to.equal(userAmt);
  });
});
