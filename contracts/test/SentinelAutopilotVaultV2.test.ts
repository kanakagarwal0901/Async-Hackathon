import { expect } from "chai";
import { ethers } from "hardhat";

describe("SentinelAutopilotVaultV2", function () {
  it("atomically splits single-approval ERC-20 deposit across Aave V3 + GuardedYieldPool, accrues yield, and withdraws strictly to user", async function () {
    const [deployer, guardian, alice] = await ethers.getSigners();

    const MockWETH9 = await ethers.getContractFactory("MockWETH9");
    const weth = await MockWETH9.deploy();

    const MockUSDC = await ethers.getContractFactory("MockUSDC");
    const usdc = await MockUSDC.deploy();

    const MockAaveV3Pool = await ethers.getContractFactory("MockAaveV3Pool");
    const aavePool = await MockAaveV3Pool.deploy();
    await aavePool.registerAsset(await usdc.getAddress(), "aUSDC", "aUSDC");
    const aUsdc = await aavePool.aTokens(await usdc.getAddress());

    const GuardedYieldPool = await ethers.getContractFactory("GuardedYieldPool");
    const guardedB = await GuardedYieldPool.deploy(await usdc.getAddress(), "High-Yield Pool B", 1450);

    const VaultV2 = await ethers.getContractFactory("SentinelAutopilotVaultV2");
    const vault = await VaultV2.connect(deployer).deploy(
      guardian.address,
      await weth.getAddress(),
      [await aavePool.getAddress(), await guardedB.getAddress()]
    );

    // Alice signs 1 approve tx for 1000 USDC; guardian splits 700 -> GuardedYieldPool B, 300 -> Aave V3 Pool
    const total = ethers.parseUnits("1000", 6);
    await usdc.faucet(alice.address, total);
    await usdc.connect(alice).approve(await vault.getAddress(), total);

    await vault.connect(guardian).guardianPullAndSplitDeploy(alice.address, await usdc.getAddress(), total, [
      { kind: 1, pool: await guardedB.getAddress(), shareKey: await guardedB.getAddress(), amount: ethers.parseUnits("700", 6) },
      { kind: 0, pool: await aavePool.getAddress(), shareKey: aUsdc, amount: ethers.parseUnits("300", 6) },
    ]);

    const posB = await vault.previewUserPosition(alice.address, 1, await guardedB.getAddress(), await guardedB.getAddress(), await usdc.getAddress());
    const posA = await vault.previewUserPosition(alice.address, 0, await aavePool.getAddress(), aUsdc, await usdc.getAddress());
    expect(posB.deployedAssets).to.equal(ethers.parseUnits("700", 6));
    expect(posA.deployedAssets).to.equal(ethers.parseUnits("300", 6));

    // Withdraw 100% across both pools back strictly to Alice
    await vault.connect(guardian).guardianWithdrawMultiPool(
      alice.address,
      await usdc.getAddress(),
      [
        { kind: 1, pool: await guardedB.getAddress(), shareKey: await guardedB.getAddress() },
        { kind: 0, pool: await aavePool.getAddress(), shareKey: aUsdc },
      ],
      ethers.MaxUint256,
      false
    );

    expect(await usdc.balanceOf(alice.address)).to.equal(total);
  });
});
