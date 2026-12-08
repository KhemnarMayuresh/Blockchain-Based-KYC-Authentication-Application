const fs = require("fs");
const path = require("path");

const artifactPath = path.resolve(
  __dirname,
  "../artifacts/contracts/KYCContract.sol/KYCContract.json"
);
const targetPath = path.resolve(
  __dirname,
  "../../frontend/src/components/contracts/ContractData.js"
);

const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
const content =
  "// Deployed contract address (set REACT_APP_CONTRACT_ADDRESS or VITE_CONTRACT_ADDRESS in .env)\n" +
  'export const address = (import.meta.env && (import.meta.env.VITE_CONTRACT_ADDRESS || import.meta.env.REACT_APP_CONTRACT_ADDRESS)) || "";\n\n' +
  "// ABI generated from Enterprise 3b + Phase 3 KYCContract\n" +
  "export const abi = " +
  JSON.stringify(artifact.abi, null, "\t") +
  ";\n";

fs.writeFileSync(targetPath, content, "utf8");
console.log("Synced ABI to", targetPath);
