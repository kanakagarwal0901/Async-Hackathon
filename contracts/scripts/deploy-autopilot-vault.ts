import { ethers } from "hardhat";

const SEPOLIA_AAVE_V3_POOL = "0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951";
const SEPOLIA_AAVE_WETH = "0xC558DBdd856501FCd9aaF1E62eae57A9F0629a3c";

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new Error("SEPOLIA_PRIVATE_KEY is required in contracts/.env");
  }

  console.log("Deploying SentinelAutopilotVault with deployer/guardian:", deployer.address);
  const Vault = await ethers.getContractFactory("SentinelAutopilotVault");
  const vault = await Vault.deploy(deployer.address, SEPOLIA_AAVE_WETH, SEPOLIA_AAVE_V3_POOL);
  await vault.waitForDeployment();
  const vaultAddress = await vault.getAddress();

  console.log("SENTINEL_AUTOPILOT_VAULT_ADDRESS=" + vaultAddress);
  console.log("Etherscan:", `https://sepolia.etherscan.io/address/${vaultAddress}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
