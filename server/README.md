# KYC SIWE + IPFS Gateway (`server/`)

Optional Express API gateway providing **Sign-In with Ethereum (EIP-4361)** authentication and an authenticated proxy to IPFS (`5001` API / `8080` Gateway) with rate limiting (`120 req/min`), Helmet security headers, CORS filtering, and GDPR CID unpinning.

## When Is It Used?
- **Disabled by default:** When `REACT_APP_API_BASE_URL` in `../frontend/.env` is empty, the frontend connects directly to local IPFS (`localhost:5001` / `localhost:8080`) without calling this server.
- **Enabled:** When `REACT_APP_API_BASE_URL=http://localhost:4000` is set in `../frontend/.env`, pressing **Login** on Customer or Authority portals authenticates with `/api/auth/nonce` + `/api/auth/verify` (`siweClient.js`) and routes `uploadJSON`, `fetchIpfsJson`, and `unpinCid` (`ipfs.js`, e.g., when clicking **Delete** in **Add New Record**) through this server.

## Environment Variables (`server/.env`)
Copy `.env.example` to `.env` if customizing defaults:
```env
PORT=4000
IPFS_API_URL=http://127.0.0.1:5001
IPFS_GATEWAY_URL=http://127.0.0.1:8080/ipfs
ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
SESSION_SECRET=replace-with-long-random-secret
```

## Endpoints
- `GET /api/health` — Server status & IPFS node reachability
- `GET /api/auth/nonce?address=0x...` — Issue single-use EIP-4361 nonce (5-minute TTL)
- `POST /api/auth/verify` — Verify SIWE signature & issue 4-hour HMAC Bearer token
- `GET /api/auth/session` — Validate current Bearer token (`Authorization: Bearer <token>`)
- `POST /api/ipfs/upload-json` — Authenticated JSON upload + pin to IPFS
- `GET /api/ipfs/:cid` — Fetch validated CID from IPFS gateway
- `DELETE /api/ipfs/:cid` — Authenticated unpin of CID from IPFS (GDPR erasure / crypto-shredding)

## Setup & Commands
1. Optional environment file:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Install & run tests (`node:test`):
   ```powershell
   npm install
   npm test
   ```
3. Start server (make sure IPFS is running first):
   ```powershell
   npm start
   ```
   *(Or run both IPFS and this server via `docker compose up -d --build` from the repository root.)*
