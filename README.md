# Blockchain-Based KYC Authentication Application

An enterprise, privacy-preserving **Know Your Customer (KYC)** platform built with **Solidity (`KYCContract`)**, **Hardhat**, **React 18 (Vite)**, **ethers v6 / MetaMask**, **IPFS**, and an optional **SIWE (EIP-4361) + Authenticated IPFS Storage Gateway**.

Instead of storing sensitive identity documents or plaintext passwords on-chain, the platform encrypts every KYC file client-side with **AES-256-GCM**, wraps decryption keys per recipient using deterministic **X25519 (NaCl box)** wallet keys, enforces **time-bound consent (TTL)** on-chain, manages **issuer verification queues**, stamps **authority watermarks** onto previewed documents, and verifies **issuer-signed document attestations**.

---

## Architecture Overview

```text
+-------------------------------------------------------------------+
|               Customer / Authority / Issuer Browser               |
|                  (React 18 + Vite + MetaMask)                     |
|  1. Single EIP-191 signature -> deterministic X25519 keypair      |
|  2. Local AES-256-GCM encryption & per-recipient NaCl wrapping    |
+-------+-------------------------+-------------------------+-------+
        |                         |                         |
        | 2a. SIWE Auth & Proxy   | 2b. Direct IPFS         | 3. Encrypted CIDs,
        | (if API URL :4000 set)  | (default local mode)    |    Consent TTL,
        v                         |                         |    Verification Queue &
+-------------------------------+ |                         |    SHA-256 Attestations
| Express SIWE + IPFS Gateway   | |                         v
|          (server/)            | |         +-------------------------------+
|  EIP-4361 auth, rate limit,   | |         |          KYCContract          |
|  GDPR unpin (DELETE /:cid)    | |         |  BNB Smart Chain Testnet (97) |
+---------------+---------------+ |         +-------------------------------+
                |                 |
                v                 v
+-------------------------------------------------------------------+
|                   IPFS Node / Gateway (Kubo)                      |
|               API :5001  |  Gateway :8080/ipfs/                   |
+-------------------------------------------------------------------+
```

### Core Security, Privacy & UI Features
- **Wallet-Based Auth (1 MetaMask Signature, No On-Chain Passwords):** Users, authorities, and issuers authenticate via `msg.sender` and a single EIP-191 signature (`KYC-Encryption-Key-Derivation-v1`) that derives their deterministic X25519 keypair in browser memory.
- **Per-Document Client-Side Encryption:** Every uploaded document is hashed (`SHA-256`) and encrypted locally with a unique random 256-bit **AES-256-GCM** key before leaving the browser.
- **Selective Per-Recipient Key Wrapping:** Customers store their encrypted document index for themselves. When approving an authority or requesting issuer verification, only the selected document(s) and AES DEKs are wrapped for the recipient's on-chain X25519 public key (`nacl.box`).
- **Popup Document Preview & Anti-Photo Watermark:**
  - All portals preview decrypted documents in a centered modal (`DocumentPreviewModal`).
  - When an Authority opens a customer's document, the preview is stamped with a diagonal tiled **Authority watermark** (`Authority: <username> (<shortWallet>)`)—baked directly into the PDF `<canvas>` bitmap for `"View"`-only grants and overlaid via SVG tiles for `"View and Download"` grants—to deter screen-photography leaks.
  - View-only PDF previews (`PdfViewer`) disable `react-pdf` text/annotation layers so content cannot be selected/copied and stays neatly bounded with `Prev` / `Next` pagination.
- **Attestation Lifecycle & Expiration Tracking:** Both **My Documents** and **Add New Record** display each document's **Verification** status (`Verified`, `In Verification Process`, `Expired`, `Revoked`, `Rejected`, `Self-Uploaded`) and on-chain **Expires At** timestamp, helping customers decide whether to delete & re-upload a renewed document or request re-verification.
- **Consent Expiration (TTL) & Revocation:** Customers grant authority access for `1` to `365` days with per-document `View` vs `View and Download` permissions. `getUserData` blocks expired or revoked grants on-chain, and every grant/closure is recorded in `accessHistory`.
- **SIWE Gateway & GDPR Crypto-Shredding (`server/`):** Optional Express API providing EIP-4361 Sign-In with Ethereum Bearer tokens, rate-limited IPFS uploads/reads, and `DELETE /api/ipfs/:cid` unpinning.

---

## Repository Structure

```text
KYC Application/
├── README.md                  # Full platform guide & button action reference
├── docker-compose.yml         # Containerized IPFS (Kubo) + SIWE/IPFS Gateway stack
├── contracts/                 # Hardhat project (Solidity 0.8.20, OpenZeppelin 5.x)
│   ├── contracts/KYCContract.sol
│   ├── scripts/deploy.js      # Deploys contract & updates frontend/.env + ContractData ABI
│   ├── scripts/sync-abi.js    # Syncs compiled ABI to frontend/src/components/contracts/ContractData.js
│   ├── test/KYCContract.test.js
│   ├── hardhat.config.js
│   └── package.json
├── server/                    # Authenticated SIWE + IPFS Storage Gateway (Node/Express)
│   ├── src/
│   │   ├── app.js             # Express API (/api/auth/*, /api/ipfs/*, /api/health)
│   │   ├── auth.js            # EIP-4361 SIWE verification & HMAC session tokens
│   │   └── index.js
│   ├── test/server.test.js    # Automated SIWE + proxy tests (node:test)
│   ├── Dockerfile
│   └── package.json
└── frontend/                  # Vite + React 18 + ethers v6 frontend
    ├── index.html
    ├── vite.config.js
    ├── src/
    │   ├── assets/                        # Brand logo, blockchain backdrop & SVG icons
    │   ├── components/
    │   │   ├── Encryption/file.js         # Web Crypto AES-256-GCM + TweetNaCl X25519
    │   │   ├── contracts/ContractData.js  # Contract address & ABI
    │   │   ├── ipfs.js                    # Native fetch IPFS / SIWE Gateway client
    │   │   ├── siweClient.js              # EIP-4361 gateway session client
    │   │   ├── web3Connect.js             # ethers v6 MetaMask connect & gas-capped tx sender
    │   │   ├── VerifyDocumentCard.jsx     # Reusable public attestation verifier
    │   │   └── page-components/           # navgiationBar.jsx, DocumentPreviewModal.jsx,
    │   │                                  # PdfViewer.jsx, selectDocumentModal.jsx, footer.jsx
    │   ├── utils/documentStatus.js        # Verification badge & expiration formatting helpers
    │   └── pages/
    │       ├── login.jsx                  # Customer login & sign up (/)
    │       ├── verify/                    # Public Document Attestation Verifier (/verify)
    │       ├── customer/                  # Customer dashboard, upload & consent portal (/home)
    │       ├── authority/                 # Authority application, login & watermarked viewer
    │       └── admin/                     # Issuer-gated Governance & Issuer Portal (/admin)
    └── package.json
```

---

## Users & Roles

| Role | Route(s) | Capabilities & Responsibilities |
| :--- | :--- | :--- |
| **Customer** | `/`, `/home` | Register with username + X25519 public key; upload & AES-GCM encrypt documents; track verification status & expiration dates; submit documents to a registered Issuer for verification; approve/reject authority requests with per-document `View` / `View and Download` permissions and TTL (`1`–`365` days); close active access; audit access history. |
| **Authority** *(Bank / Verifier)* | `/authority/login`, `/authority/home` | Apply with KYB metadata and X25519 public key; wait for Registrar approval; request customer KYC access; decrypt approved documents before TTL expiry with screen-photo deterrence watermark; inspect issuer verification badges. |
| **Public Verifier** | `/verify` | Verify whether an accredited issuer has attested `(customerUsername, docHash)` on-chain (with optional local-only SHA-256 file hashing). |
| **Issuer** (`ISSUER_ROLE`) | `/admin` *(Issuer-only)* | Register Issuer X25519 public key on-chain or unlock key in session; filter verification requests by Customer / Document Type / Status; **Show** decrypted previews; **Attest** or **Reject** submitted documents; manually attest or **Revoke** attestations. Navbar link and `/admin` controls are visible **only** to wallets holding `ISSUER_ROLE`. |
| **Registrar** (`REGISTRAR_ROLE`) | `/admin` *(Issuer-gated)* | **Approve** or **Revoke** Authority KYB applications (`approveAuthority` / `revokeAuthority`). |
| **Admin** (`DEFAULT_ADMIN_ROLE`) | `/admin` *(Issuer-gated)* | Emergency **Pause Contract** / **Unpause Contract** circuit breaker and **Grant** role delegation (`REGISTRAR_ROLE`, `ISSUER_ROLE`, `DEFAULT_ADMIN_ROLE`). |

---

## Portal Guide & Button Actions Reference

### 1. Top Navigation Bar & Login Pages (`/`, `/authority/login`)

| Control / Button | Location | Action Performed |
| :--- | :--- | :--- |
| **Customer** / **Authority** / **Verify Document** / **Governance / Issuer** | Top Navbar | Switches between public portals. **Governance / Issuer** (`/admin`) renders only when the connected wallet holds `ISSUER_ROLE` on `KYCContract`. |
| **Connect Wallet** / **Wallet Connected** | Top Navbar *(top-right)* | Connects MetaMask via `BrowserProvider`, verifies/switches to BNB Smart Chain Testnet (`Chain ID: 97`), and displays the shortened wallet address. |
| **Login** | `/` & `/authority/login` | Calls `customerLogin` or `authorityLogin`, prompts for 1 MetaMask signature to derive the deterministic X25519 keypair, optionally completes SIWE login (`server/`), and redirects to `/home` or `/authority/home`. |
| **Sign up now** / **Apply now** | `/` & `/authority/login` | Toggles between Login mode and Registration/Application mode (`createCustomer` for customers; `applyForAuthority` with KYB metadata for authorities). |
| **Logout (\<username\>)** | Top Navbar *(authenticated)* | Clears the SIWE gateway session and in-memory keys/login context, returning to the role's login page. |
| **Back to Login** | Top Navbar (`/admin` when logged out) | Returns to `/`. |

---

### 2. Customer Portal (`/home`)

| Section / Button | Action Performed |
| :--- | :--- |
| **Dashboard KPI Cards** (**My Documents**, **Pending Requests**, **Access Allowed**) | Displays live counts and navigates directly to **My Documents** or the **Requested** / **Approved** tabs of **All Access Request**. |
| **My Documents -> Show** | Fetches the encrypted file envelope from IPFS, decrypts it locally using the customer's AES-256-GCM DEK, and opens it inside `DocumentPreviewModal`. |
| **My Documents -> Request Verification** | Prompts to select/confirm a registered `ISSUER_ROLE` wallet address, wraps the document payload & DEK specifically for the issuer's on-chain X25519 public key (`nacl.box`), uploads the wrapped JSON to IPFS, and calls `submitVerificationRequest(username, docHash, docType, issuerAddress, wrappedCid)`. Disabled/hidden when the document is already verified or currently `In Verification Process`. |
| **My Documents -> Verification & Expires At columns** | Displays the on-chain status (`Verified by ...`, `In Verification Process`, `Expired`, `Revoked`, `Rejected`, or `Self-Uploaded`) alongside the formatted `Expires At` timestamp so expired documents can be re-verified or replaced. |
| **All Access Request -> Approve** *(Requested tab)* | Opens the **Select Documents & Consent TTL** modal (`selectDocumentModal.jsx`), where the customer selects which documents to share, sets per-document access (`View` or `View and Download`), and picks consent validity (`1`–`365` days). Clicking **Approve Access** wraps only the selected documents for the authority's X25519 key and calls `approveAccessRequest`. |
| **All Access Request -> Reject** *(Requested tab)* | Calls `rejectAccessRequest(authorityName)` on-chain to decline the request. |
| **All Access Request -> Close Access** *(Approved tab & Access History tab)* | Calls `closeAccessRequest(authorityName)` to immediately terminate an active grant on-chain and record `toTimestamp` in access history. |
| **Add New Record -> Add Document** *(form submit)* | Hashes the selected file (`SHA-256`), encrypts file bytes locally with a fresh random 256-bit AES-GCM key, uploads the encrypted envelope to IPFS, and stages the document entry in the local list. |
| **Add New Record -> Show Documents / Hide Documents** | Expands or collapses the **Saved / Staged Documents** table showing **Verification** status, **Expires At** date (`Expired` indicator if past), IPFS CID, and SHA-256 hash. |
| **Add New Record -> Delete** | Removes the document from the staged list and calls `unpinCid` via the SIWE gateway (when enabled). Remember to click **Update All Data** afterwards to persist changes on-chain. |
| **Add New Record -> Update All Data** *(top-right beside heading)* | Encrypts the full customer document index for the customer's own X25519 public key, uploads the index JSON to IPFS, and saves the index CID on-chain via `updateCustomerData`. |

---

### 3. Authority Portal (`/authority/home`)

| Section / Button | Action Performed |
| :--- | :--- |
| **Dashboard KPI Cards** (**Access Records Allowed**, **Pending Requests**) | Opens **All Access Request** directly on the **Approved** or **Requested** tab. |
| **View User Data -> Fetch** | Calls `KYCContract.getUserData(customerUsername, authorityUsername)` (reverts if consent was closed or TTL expired), decrypts the customer-wrapped documents using the authority's X25519 keypair, checks on-chain issuer attestation badges (`Verified`, `Revoked`, `Unverified`), and displays the consent expiration time. |
| **View User Data -> Show** | Decrypts the selected document and opens `DocumentPreviewModal` stamped with the diagonal **Authority watermark** (`Authority: <username> (<shortWallet>)`). Uses `PdfViewer` (`Prev` / `Next`, canvas-baked watermark, text/annotation layers disabled) for `View` grants, and `<embed>` with a tiled SVG watermark overlay for `View and Download` grants. |
| **All Access Request** *(Requested / Approved / Rejected / Closed tabs)* | Displays requests sent by the authority and their timestamps/statuses. |
| **Create New Access Request -> Submit Request** | Calls `requestUserAccess(customerUsername, authorityUsername, info)` on-chain to ask a customer for KYC access. |

---

### 4. Public Document Verifier (`/verify`)

| Control / Button | Action Performed |
| :--- | :--- |
| **Choose File (Optional)** | Computes the local `SHA-256` (`bytes32`) hash of a file in browser memory without uploading it anywhere, auto-filling the **Document SHA-256 Hash** field. |
| **Verify On-Chain** | Calls read-only `KYCContract.verifyDocumentAttestation(customerUsername, docHash)` and displays whether the attestation is `Valid`, `Revoked`, or `Not Attested / Expired`, along with `Issuer`, `Document Type`, `Issued At`, and `Expires At`. |

---

### 5. Governance & Issuer Portal (`/admin` — Requires `ISSUER_ROLE`)

Header bar shows live role badges (`DEFAULT_ADMIN`, `REGISTRAR`, `ISSUER`, `ACTIVE`/`PAUSED`), **Refresh** (reloads on-chain roles, pause state, issuer key status, verification queue, and authority onboarding list), and **Connect MetaMask** (if disconnected).

#### Tab: Document Attestations -> Pending Verifications (`ISSUER_ROLE`)

| Button / Control | Action Performed |
| :--- | :--- |
| **Register Issuer Encryption Key** *(shown when no key is registered on-chain)* | Prompts MetaMask to sign the key-derivation message, generates the issuer's deterministic X25519 keypair, and registers the public key on-chain via `KYCContract.registerIssuerKey(publicKeyBase64)` so customers can submit encrypted documents to this issuer. |
| **Unlock Issuer Key** *(shown when an issuer key exists on-chain, but isn't unlocked in the current browser session)* | Prompts MetaMask for a single signature (`deriveUserKeyPair`) to re-derive and hold the issuer's X25519 private key in browser memory so encrypted customer documents in the queue can be decrypted and previewed. *(Also triggered automatically if you click **Show** before manually unlocking.)* |
| **Filters & Attestation Validity (Days)** | Filters the queue by **Customer Username**, **Document Type**, and **Status** (`Pending`, `Verified`, `Rejected`, `All`), and sets how many days (default `365`) new attestations remain valid. |
| **Show** *(row action on Pending items)* | Unwraps `reqItem.wrappedCid` from IPFS using the unlocked issuer X25519 keypair, decrypts the document bytes with AES-256-GCM, and opens it in `DocumentPreviewModal`. |
| **Attest** *(row action on Pending items)* | Calls `KYCContract.attestDocument(customerUsername, docHash, docType, expiresAt)` using the configured **Attestation Validity (Days)** and marks the queue item verified on-chain. |
| **Reject** *(row action on Pending items)* | Calls `KYCContract.rejectVerificationRequest(index)` to mark the customer's submission rejected. |
| **Manual Attest / Revoke -> Attest / Revoke** *(collapsible panel)* | Directly issues (`attestDocument`) or revokes (`revokeAttestation`) an on-chain attestation for any `(Customer Username, Document SHA-256 Hash)` pair. |

#### Tab: Document Attestations -> Verify Document
- Embeds `VerifyDocumentCard` so issuers can look up any `(Customer Username, Document SHA-256 Hash)` attestation status on-chain.

#### Tab: Authority Onboarding (`REGISTRAR_ROLE`)

| Button | Action Performed |
| :--- | :--- |
| **Approve** | Calls `KYCContract.approveAuthority(username)` to activate a pending/revoked authority application. |
| **Revoke** | Calls `KYCContract.revokeAuthority(username)` to revoke an authority's verified status. |

#### Tab: Admin Controls (`DEFAULT_ADMIN_ROLE`)

| Button | Action Performed |
| :--- | :--- |
| **Pause Contract** / **Unpause Contract** | Triggers `KYCContract.pause()` or `unpause()` as an emergency circuit breaker. |
| **Assign Role -> Grant** | Calls `KYCContract.grantRole(roleBytes32, targetAddress)` to delegate `REGISTRAR_ROLE`, `ISSUER_ROLE`, or `DEFAULT_ADMIN_ROLE` to another address or Safe multi-sig wallet. |

---

## Running Locally

### Prerequisites
- **Node.js** (tested on Node v24.x) and **npm**
- **MetaMask** browser extension configured for **BNB Smart Chain Testnet** (`Chain ID: 97` / `0x61`) with test BNB (`tBNB`)
- **Docker Desktop** (for IPFS / Gateway) or **IPFS Desktop**

---

### Step 1: Start IPFS (and Optional SIWE Gateway)

**Option A — Docker Compose (IPFS + SIWE Gateway API):**
```powershell
cd "d:\Z Drive\Project\KYC Application"
docker compose up -d --build
```

**Option B — Standalone IPFS Container (Direct browser -> IPFS):**
```powershell
docker run -d --name ipfs_node -p 4001:4001 -p 5001:5001 -p 8080:8080 ipfs/kubo:latest
docker exec ipfs_node ipfs config --json API.HTTPHeaders.Access-Control-Allow-Origin '[\"http://localhost:3000\", \"http://127.0.0.1:3000\"]'
docker exec ipfs_node ipfs config --json API.HTTPHeaders.Access-Control-Allow-Methods '[\"PUT\", \"POST\", \"GET\"]'
docker restart ipfs_node
```

To run the gateway server directly without Docker:
```powershell
cd "d:\Z Drive\Project\KYC Application\server"
npm install
npm test
npm start
```

> **When is `server/` used?**
> - When `REACT_APP_API_BASE_URL` in `frontend/.env` is **empty** (default), the frontend talks **directly** to your local IPFS node (`localhost:5001` / `localhost:8080`) and login uses **1 MetaMask signature**.
> - When `REACT_APP_API_BASE_URL=http://localhost:4000` is set, `frontend/` uses `siweClient.js` to sign an EIP-4361 SIWE message on login (cached for 4 hours in `sessionStorage`) and routes all IPFS uploads, reads, and GDPR unpin (`DELETE`) calls through `server/`.

---

### Step 2: Compile, Test & Deploy Smart Contract (`contracts/`)

```powershell
cd "d:\Z Drive\Project\KYC Application\contracts"
npm install
Copy-Item .env.example .env
```

Edit `contracts\.env`:
```env
BSC_TESTNET_RPC_URL=https://data-seed-prebsc-1-s1.bnbchain.org:8545
BSC_TESTNET_CHAIN_ID=97
DEPLOYER_PRIVATE_KEY=your_testnet_deployer_private_key
```

Run tests and deploy:
```powershell
npm test
npm run deploy:bsc-testnet
```

> `deploy:bsc-testnet` automatically writes `REACT_APP_CONTRACT_ADDRESS` to `frontend/.env` (or `frontend/.env.local`) and syncs the ABI to `frontend/src/components/contracts/ContractData.js`.

---

### Step 3: Start the React Frontend (`frontend/`)

```powershell
cd "d:\Z Drive\Project\KYC Application\frontend"
npm install
```

Check `frontend/.env` (see `frontend/.env.example`):
```env
REACT_APP_CONTRACT_ADDRESS=0xYourDeployedContractAddress
REACT_APP_IPFS_HOST=localhost
REACT_APP_IPFS_PORT=5001
REACT_APP_IPFS_PROTOCOL=http
REACT_APP_IPFS_GATEWAY=http://localhost:8080/ipfs/
# Optional: set to http://localhost:4000 when using the SIWE + IPFS Gateway server
REACT_APP_API_BASE_URL=
```

Start the Vite dev server:
```powershell
npm start
```
Open [http://localhost:3000](http://localhost:3000).

Build for production:
```powershell
npm run build
```

---

## Troubleshooting

- **`The configured smart contract is outdated or incompatible`:**
  Redeploy from `contracts/` (`npm run deploy:bsc-testnet`) so `frontend/.env` points to the latest `KYCContract`, then restart `npm start` in `frontend/`.
- **IPFS upload or preview fails:**
  Ensure IPFS is running on ports `5001` & `8080` (with CORS configured for `http://localhost:3000` if connecting directly, or set `REACT_APP_API_BASE_URL=http://localhost:4000` when using `server/`).
- **Cannot decrypt a pending document in Governance / Issuer Portal:**
  Click **Unlock Issuer Key** (or **Register Issuer Encryption Key** if not yet registered on-chain) using the exact `ISSUER_ROLE` MetaMask wallet that the customer submitted the request to.
- **Hardhat `edr.win32-x64-msvc.node` blocked on Windows:**
  `contracts/package.json` uses pure-JS `hardhat@2.19.5` so tests and deployments run cleanly under Windows Application Control policies.
