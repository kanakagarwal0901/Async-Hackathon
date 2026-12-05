import { expect } from "chai";
import { ethers } from "hardhat";

describe("SentinelAutopilotVault", function () {
  it("handles 1-popup ETH deposit, 1-popup ERC20 approval -> AI deploy, rebalance, 50% rescue, and strict user-only withdrawals", async function () {
    const [deployer, guardian, alice, stranger] = await ethers.getSigners();

    const MockWETH9 = await ethers.getContractFactory("MockWETH9");
    const weth = await MockWETH9.deploy();

    const MockUSDC = await ethers.getContractFactory("MockUSDC");
    const usdc = await MockUSDC.deploy();

    const MockAaveV3Pool = await ethers.getContractFactory("MockAaveV3Pool");
    const pool1 = await MockAaveV3Pool.deploy();
    const pool2 = await MockAaveV3Pool.deploy();

    await pool1.registerAsset(await usdc.getAddress(), "aUSDC1", "aUSDC1");
    await pool1.registerAsset(await weth.getAddress(), "aWETH1", "aWETH1");
    await pool2.registerAsset(await usdc.getAddress(), "aUSDC2", "aUSDC2");

    const aUsdc1 = await pool1.aTokens(await usdc.getAddress());
    const aWeth1 = await pool1.aTokens(await weth.getAddress());
    const aUsdc2 = await pool2.aTokens(await usdc.getAddress());

    const Vault = await ethers.getContractFactory("SentinelAutopilotVault");
    const vault = await Vault.connect(deployer).deploy(
      guardian.address,
      await weth.getAddress(),
      await pool1.getAddress()
    );
    await vault.connect(deployer).setPoolWhitelist(await pool2.getAddress(), true);

    // 1. Alice deposits 1 ETH (1 tx total), guardian deploys to pool1
    const ethAmt = ethers.parseEther("1.0");
    await vault.connect(alice).depositETH({ value: ethAmt });
    await vault.connect(guardian).guardianDeployStandby(
      alice.address,
      await weth.getAddress(),
      ethAmt,
      await pool1.getAddress(),
      aWeth1
    );
    const ethPos = await vault.previewUserPosition(alice.address, await pool1.getAddress(), await weth.getAddress(), aWeth1);
    expect(ethPos.deployedAssets).to.equal(ethAmt);

    // 2. Alice signs ONCE (ERC20.approve) for 1000 USDC -> guardian pulls & supplies to pool1
    const depUsdc = ethers.parseUnits("1000", 6);
    await usdc.faucet(alice.address, depUsdc);
    await usdc.connect(alice).approve(await vault.getAddress(), depUsdc);
    await vault.connect(guardian).guardianPullAndDeploy(
      alice.address,
      await usdc.getAddress(),
      depUsdc,
      await pool1.getAddress(),
      aUsdc1
    );

    // Simulate +200 USDC accrued interest in pool1
    await usdc.faucet(await pool1.getAddress(), ethers.parseUnits("200", 6));
    await pool1.accrueYield(await usdc.getAddress(), await vault.getAddress(), ethers.parseUnits("200", 6));

    const usdcPos = await vault.previewUserPosition(alice.address, await pool1.getAddress(), await usdc.getAddress(), aUsdc1);
    expect(usdcPos.deployedAssets).to.equal(ethers.parseUnits("1200", 6));

    // 3. Guardian rebalances 100% from pool1 -> pool2 (zero user popups)
    await vault.connect(guardian).guardianRebalance(
      alice.address,
      await pool1.getAddress(),
      await usdc.getAddress(),
      aUsdc1,
      await pool2.getAddress(),
      aUsdc2,
      10_000
    );
    const afterRebal = await vault.previewUserPosition(alice.address, await pool2.getAddress(), await usdc.getAddress(), aUsdc2);
    expect(afterRebal.deployedAssets).to.equal(ethers.parseUnits("1200", 6));

    // 4. Tier 1 Guard triggers 50% emergency exit -> strictly to Alice!
    const aliceBalBefore = await usdc.balanceOf(alice.address);
    await vault.connect(guardian).guardianEmergencyExitPct(
      alice.address,
      await usdc.getAddress(),
      await pool2.getAddress(),
      aUsdc2,
      5_000,
      false
    );
    const aliceBalAfter = await usdc.balanceOf(alice.address);
    expect(aliceBalAfter - aliceBalBefore).to.equal(ethers.parseUnits("600", 6));

    // 5. Stranger cannot hijack or withdraw Alice's remaining 600 USDC
    await expect(
      vault.connect(stranger).userWithdraw(
        await usdc.getAddress(),
        await pool2.getAddress(),
        aUsdc2,
        ethers.MaxUint256,
        false
      )
    ).not.to.changeTokenBalance(usdc, stranger, 1n);

    // 6. Alice can trustlessly self-withdraw remaining 600 USDC anytime
    await vault.connect(alice).userWithdraw(
      await usdc.getAddress(),
      await pool2.getAddress(),
      aUsdc2,
      ethers.MaxUint256,
      false
    );
    expect(await usdc.balanceOf(alice.address)).to.equal(ethers.parseUnits("1200", 6));
  });
});
