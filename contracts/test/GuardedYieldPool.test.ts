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
});
