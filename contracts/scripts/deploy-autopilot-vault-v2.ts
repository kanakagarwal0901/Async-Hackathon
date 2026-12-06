import * as dotenv from "dotenv";
import { ethers } from "hardhat";

dotenv.config();

const SEPOLIA_AAVE_V3_POOL = "0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951";
const SEPOLIA_AAVE_WETH = "0xC558DBdd856501FCd9aaF1E62eae57A9F0629a3c";

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new Error("SEPOLIA_PRIVATE_KEY is required in contracts/.env");
  }

  const initialPools = [
    SEPOLIA_AAVE_V3_POOL,
    process.env.YIELD_POOL_A_ADDRESS?.trim() || "",
    process.env.YIELD_POOL_B_ADDRESS?.trim() || "",
  ].filter(Boolean);

  console.log("Deploying SentinelAutopilotVaultV2 with guardian:", deployer.address);
  console.log("Whitelisting initial pools:", initialPools);

  const VaultV2 = await ethers.getContractFactory("SentinelAutopilotVaultV2");
  const vault = await VaultV2.deploy(deployer.address, SEPOLIA_AAVE_WETH, initialPools);
  await vault.waitForDeployment();
  const vaultAddress = await vault.getAddress();

  console.log("SENTINEL_AUTOPILOT_VAULT_ADDRESS=" + vaultAddress);
  console.log("Etherscan:", `https://sepolia.etherscan.io/address/${vaultAddress}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
