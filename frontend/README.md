# KYC Frontend (`frontend/`)

Vite 5 + React 18 + `ethers` v6 frontend for the Blockchain-Based KYC Authentication Platform, featuring a dark glassmorphism UI, client-side AES-256-GCM encryption, X25519 key wrapping, popup document previews, view-only PDF rendering, and Authority screen-photo deterrence watermarks.

## Environment Configuration
Copy `.env.example` to `.env` (or `.env.local`):
```env
REACT_APP_CONTRACT_ADDRESS=0xYourDeployedContractAddress
REACT_APP_IPFS_HOST=localhost
REACT_APP_IPFS_PORT=5001
REACT_APP_IPFS_PROTOCOL=http
REACT_APP_IPFS_GATEWAY=http://localhost:8080/ipfs/
# Optional: set to http://localhost:4000 to route IPFS via the SIWE Gateway (../server)
REACT_APP_API_BASE_URL=
```

## Available Scripts

- **Start development server** (`http://localhost:3000`):
  ```powershell
  npm start
  ```
  *(or `npm run dev`)*

- **Build for production** (`dist/`):
  ```powershell
  npm run build
  ```

- **Preview production build**:
  ```powershell
  npm run preview
  ```

## Key UI Components
- `src/components/page-components/navgiationBar.jsx` — Role-aware top navigation, MetaMask **Connect Wallet** status pill, **Governance / Issuer** link (shown only to `ISSUER_ROLE`), and **Logout**.
- `src/components/page-components/DocumentPreviewModal.jsx` — Modal popup preview for Customer, Authority, and Issuer portals (with tiled SVG watermark support for downloadable Authority previews).
- `src/components/page-components/PdfViewer.jsx` — `react-pdf` canvas viewer for `View`-only grants (`renderTextLayer={false}` & `renderAnnotationLayer={false}`, bounded `62vh` viewport, `Prev`/`Next` pagination, and canvas-baked diagonal Authority watermark).
- `src/components/page-components/selectDocumentModal.jsx` — Customer consent selector for choosing documents, `View` vs `View and Download` permissions, and consent TTL (`1`–`365` days).
- `src/components/VerifyDocumentCard.jsx` — On-chain attestation verifier with optional local-only file SHA-256 hashing.
- `src/utils/documentStatus.js` — Shared helpers (`getDocumentStatusInfo`, `formatExpirationDate`) deriving `Verified`, `In Verification Process`, `Expired`, `Revoked`, `Rejected`, and `Self-Uploaded` states.

## Key Routes & Button Actions

- **`/` — Customer Login & Sign Up**
  - **Login**: Authenticates via `customerLogin` and prompts 1 MetaMask signature (`deriveUserKeyPair`) to unlock encrypted storage.
  - **Sign up now / Create Account**: Registers username + X25519 public key via `createCustomer`.
- **`/home` — Customer Portal**
  - **My Documents -> Show / Request Verification**: Decrypts and opens the document in `DocumentPreviewModal`, or re-wraps and submits it to a registered `ISSUER_ROLE` wallet via `submitVerificationRequest`. Shows **Verification** badges (`Expired` included) and **Expires At** timestamps.
  - **All Access Request -> Approve / Reject / Close Access**: Opens `selectDocumentModal` to approve with per-document permissions and TTL, rejects requests, or revokes active consent before expiry.
  - **Add New Record -> Add Document / Update All Data / Show Documents / Hide Documents / Delete**: Encrypts files locally with AES-256-GCM, stages them in a collapsible table (with Verification & Expiration columns), removes & optionally unpins via `unpinCid` on **Delete**, and persists the encrypted index on-chain via the top-right **Update All Data** button.
- **`/authority/login` — Authority Login & KYB Application**
  - **Login / Apply**: Authenticates via `authorityLogin` or submits an application via `applyForAuthority` (requires `REGISTRAR_ROLE` approval).
- **`/authority/home` — Verified Authority Portal**
  - **View User Data -> Fetch / Show**: Fetches consent-bound wrapped documents via `getUserData`, inspects issuer verification badges, and opens previews in `DocumentPreviewModal` stamped with `Authority: <username> (<shortWallet>)`.
  - **Create New Access Request -> Submit Request**: Requests KYC access from a customer (`requestUserAccess`).
- **`/verify` — Public On-Chain Document Verifier**
  - **Choose File / Verify On-Chain**: Optionally computes local SHA-256 and queries `verifyDocumentAttestation`.
- **`/admin` — Governance & Issuer Portal (`ISSUER_ROLE` only)**
  - **Refresh / Connect MetaMask**: Reloads wallet roles (`DEFAULT_ADMIN`, `REGISTRAR`, `ISSUER`), pause state, issuer key status, queue, and authority list.
  - **Register Issuer Encryption Key**: Derives the issuer's X25519 keypair and registers the public key on-chain (`registerIssuerKey`).
  - **Unlock Issuer Key**: Derives the issuer's X25519 keypair in memory for the current session so pending encrypted documents can be decrypted (also triggered automatically by **Show** if needed).
  - **Pending Queue -> Show / Attest / Reject**: Decrypts the customer's submission for review, records an on-chain attestation with configured **Attestation Validity (Days)** (`attestDocument`), or marks it rejected (`rejectVerificationRequest`).
  - **Manual Attest / Revoke -> Attest / Revoke**: Manually attest (`attestDocument`) or revoke (`revokeAttestation`) by `(customerUsername, docHash)`.
  - **Authority Onboarding -> Approve / Revoke**: Calls `approveAuthority` or `revokeAuthority` (`REGISTRAR_ROLE`).
  - **Admin Controls -> Pause Contract / Unpause Contract / Grant**: Toggles the emergency pause (`pause` / `unpause`) or grants `REGISTRAR_ROLE`, `ISSUER_ROLE`, or `DEFAULT_ADMIN_ROLE` (`DEFAULT_ADMIN_ROLE`).
