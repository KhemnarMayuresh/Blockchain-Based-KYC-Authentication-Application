# KYCContract (Hardhat)

Smart contract suite for `KYCContract.sol` (Solidity `0.8.20`, OpenZeppelin Contracts `5.x` `AccessControl` & `Pausable`) deployed on **BNB Smart Chain Testnet** (`Chain ID: 97`).

## Setup
1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Configure `DEPLOYER_PRIVATE_KEY` (and optional custom `BSC_TESTNET_RPC_URL` / `BSC_TESTNET_CHAIN_ID`) in `.env`.

## Commands
- Compile contract:
  ```powershell
  npm run compile
  ```
- Run Hardhat unit tests (`test/KYCContract.test.js`):
  ```powershell
  npm test
  ```
- Deploy to local Hardhat network:
  ```powershell
  npm run deploy:local
  ```
- Deploy to BSC Testnet (and automatically write `REACT_APP_CONTRACT_ADDRESS` to `../frontend/.env` / `.env.local` and sync the ABI to `../frontend/src/components/contracts/ContractData.js`):
  ```powershell
  npm run deploy:bsc-testnet
  ```

## Contract Roles & Key Functions

| Role | Access Control | Key Functions Used by the Portals |
| :--- | :--- | :--- |
| **Customer** | `msg.sender` owns registered username | `createCustomer`, `customerLogin`, `updateCustomerData`, `approveAccessRequest`, `rejectAccessRequest`, `closeAccessRequest`, `submitVerificationRequest` |
| **Authority** | `msg.sender` + Registrar-verified status | `applyForAuthority`, `authorityLogin`, `requestUserAccess`, `getUserData` (enforces non-closed & non-expired consent TTL) |
| **Issuer** | `ISSUER_ROLE` | `registerIssuerKey` (**Register Issuer Encryption Key**), `attestDocument` (**Attest**), `rejectVerificationRequest` (**Reject**), `revokeAttestation` (**Revoke**) |
| **Registrar** | `REGISTRAR_ROLE` | `approveAuthority` (**Approve**), `revokeAuthority` (**Revoke**) |
| **Admin** | `DEFAULT_ADMIN_ROLE` | `pause` / `unpause` (**Pause / Unpause Contract**), `grantRole` (**Grant**) |
| **Public** | View / read-only | `verifyDocumentAttestation(customerUsername, docHash)`, `getIssuerEncryptionKey`, `getAllIssuersLength` |
