const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { issueNonce, verifySiweAndIssueToken, requireAuth } = require("./auth");

const CID_REGEX = /^[a-zA-Z0-9]{46,100}$/;

function createApp({
  ipfsApiUrl = process.env.IPFS_API_URL || "http://127.0.0.1:5001",
  ipfsGatewayUrl = process.env.IPFS_GATEWAY_URL || "http://127.0.0.1:8080/ipfs",
  allowedOrigins = (process.env.ALLOWED_ORIGINS || "http://localhost:3000,http://127.0.0.1:3000").split(","),
  fetchImpl = global.fetch,
} = {}) {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes("*")) {
          cb(null, true);
        } else {
          cb(new Error("CORS origin not allowed"));
        }
      },
    })
  );
  app.use(express.json({ limit: "10mb" }));
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: 120,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  app.get("/api/health", async (_req, res) => {
    let ipfsConnected = false;
    try {
      const resp = await fetchImpl(`${ipfsApiUrl}/api/v0/id`, { method: "POST" });
      ipfsConnected = resp.ok;
    } catch {
      ipfsConnected = false;
    }
    res.json({ status: "ok", ipfsConnected });
  });

  app.get("/api/auth/nonce", (req, res) => {
    try {
      const result = issueNonce(req.query.address);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/auth/verify", (req, res) => {
    try {
      const { message, signature } = req.body || {};
      const session = verifySiweAndIssueToken(message, signature);
      res.json(session);
    } catch (err) {
      res.status(401).json({ error: err.message || "SIWE verification failed" });
    }
  });

  app.get("/api/auth/session", requireAuth, (req, res) => {
    res.json({
      authenticated: true,
      address: req.user.address,
      chainId: req.user.chainId,
      expiresAt: new Date(req.user.exp).toISOString(),
    });
  });

  app.post("/api/ipfs/upload-json", requireAuth, async (req, res) => {
    try {
      if (req.body === undefined || req.body === null) {
        return res.status(400).json({ error: "JSON body required" });
      }
      const form = new FormData();
      const jsonBlob = new Blob([JSON.stringify(req.body)], {
        type: "application/json",
      });
      form.append("file", jsonBlob, "payload.json");

      const ipfsResp = await fetchImpl(`${ipfsApiUrl}/api/v0/add?pin=true`, {
        method: "POST",
        body: form,
      });
      if (!ipfsResp.ok) {
        const text = await ipfsResp.text();
        return res.status(502).json({ error: `IPFS upload failed (${ipfsResp.status}): ${text}` });
      }
      const data = await ipfsResp.json();
      res.json({ cid: data.Hash, size: data.Size });
    } catch (err) {
      res.status(502).json({ error: err.message || "IPFS upload error" });
    }
  });

  app.get("/api/ipfs/:cid", async (req, res) => {
    const { cid } = req.params;
    if (!CID_REGEX.test(cid)) {
      return res.status(400).json({ error: "Invalid IPFS CID" });
    }
    try {
      const ipfsResp = await fetchImpl(`${ipfsGatewayUrl}/${cid}`);
      if (!ipfsResp.ok) {
        return res.status(ipfsResp.status).json({ error: "Failed to fetch CID from IPFS" });
      }
      const text = await ipfsResp.text();
      res.type("application/json").send(text);
    } catch (err) {
      res.status(502).json({ error: "IPFS gateway unreachable" });
    }
  });

  app.delete("/api/ipfs/:cid", requireAuth, async (req, res) => {
    const { cid } = req.params;
    if (!CID_REGEX.test(cid)) {
      return res.status(400).json({ error: "Invalid IPFS CID" });
    }
    try {
      const unpinResp = await fetchImpl(
        `${ipfsApiUrl}/api/v0/pin/rm?arg=${encodeURIComponent(cid)}`,
        { method: "POST" }
      );
      if (!unpinResp.ok) {
        return res.status(502).json({ error: "Failed to unpin CID" });
      }
      res.json({ unpinned: cid, requestedBy: req.user.address });
    } catch (err) {
      res.status(502).json({ error: "IPFS node unreachable" });
    }
  });

  return app;
}

module.exports = { createApp };
