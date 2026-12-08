const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

function updateFrontendEnv(contractAddress) {
  const frontendDir = path.resolve(__dirname, "../../frontend");
  const candidates = [".env.local", ".env"]
    .map((name) => path.join(frontendDir, name))
    .filter((filePath) => fs.existsSync(filePath));

  if (candidates.length === 0) {
    candidates.push(path.join(frontendDir, ".env"));
  }

  const line = `REACT_APP_CONTRACT_ADDRESS=${contractAddress}`;
  for (const envPath of candidates) {
    let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
    if (/^REACT_APP_CONTRACT_ADDRESS=.*$/m.test(content)) {
      content = content.replace(/^REACT_APP_CONTRACT_ADDRESS=.*$/m, line);
    } else {
      content = `${line}\n${content}`;
    }
    fs.writeFileSync(envPath, content, "utf8");
    console.log(`Updated ${envPath} with ${line}`);
  }
}

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) {
    throw new Error(
      "No deployer account configured. Set DEPLOYER_PRIVATE_KEY in contracts/.env"
    );
  }

  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log(`Deploying KYCContract to network: ${hre.network.name}`);
  console.log(`Deployer address: ${deployer.address}`);
  console.log(`Deployer balance: ${hre.ethers.formatEther(balance)} BNB`);

  if (hre.network.name === "bscTestnet" && balance === 0n) {
    throw new Error(
      "Deployer has 0 tBNB on BSC Testnet. Fund the wallet via a BSC Testnet faucet first."
    );
  }

  const KYCContract = await hre.ethers.getContractFactory("KYCContract");
  const contract = await KYCContract.deploy();
  await contract.waitForDeployment();

  const deployedAddress = await contract.getAddress();
  const deployTx = contract.deploymentTransaction();

  console.log(`KYCContract deployed to: ${deployedAddress}`);
  if (deployTx) {
    console.log(`Deployment tx hash: ${deployTx.hash}`);
  }

  if (hre.network.name !== "hardhat") {
    updateFrontendEnv(deployedAddress);
    require("./sync-abi");
    console.log("Restart `npm start` in ../frontend so React loads the new address.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
