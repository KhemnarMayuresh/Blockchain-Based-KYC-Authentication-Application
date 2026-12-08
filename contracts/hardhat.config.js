require("@nomicfoundation/hardhat-chai-matchers");
require("dotenv").config();

const BSC_TESTNET_RPC_URL =
  process.env.BSC_TESTNET_RPC_URL ||
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545";

const BSC_TESTNET_CHAIN_ID = process.env.BSC_TESTNET_CHAIN_ID
  ? Number(process.env.BSC_TESTNET_CHAIN_ID)
  : 97;

const DEPLOYER_PRIVATE_KEY = process.env.DEPLOYER_PRIVATE_KEY
  ? [process.env.DEPLOYER_PRIVATE_KEY.startsWith("0x")
      ? process.env.DEPLOYER_PRIVATE_KEY
      : `0x${process.env.DEPLOYER_PRIVATE_KEY}`]
  : [];

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.20",
    settings: {
      optimizer: {
        enabled: true,
        runs: 1,
      },
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    bscTestnet: {
      url: BSC_TESTNET_RPC_URL,
      chainId: BSC_TESTNET_CHAIN_ID,
      accounts: DEPLOYER_PRIVATE_KEY,
    },
  },
};
