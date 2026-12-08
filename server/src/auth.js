const crypto = require("crypto");
const { ethers } = require("ethers");

const NONCE_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 4 * 60 * 60 * 1000;

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");

if (!process.env.SESSION_SECRET && process.env.NODE_ENV !== "test") {
  console.warn(
    "[auth] SESSION_SECRET is not set; using an ephemeral secret for this process."
  );
}

const nonceStore = new Map();

function issueNonce(address) {
  if (!ethers.isAddress(address)) {
    throw new Error("Invalid wallet address");
  }
  const normalized = ethers.getAddress(address);
  const nonce = crypto.randomBytes(16).toString("hex");
  const issuedAt = new Date().toISOString();
  const expiresAtMs = Date.now() + NONCE_TTL_MS;

  nonceStore.set(normalized.toLowerCase(), { nonce, expiresAtMs });
  return {
    address: normalized,
    nonce,
    issuedAt,
    expirationTime: new Date(expiresAtMs).toISOString(),
  };
}

/**
 * Parse key fields from an EIP-4361 Sign-In with Ethereum message.
 */
function parseSiweMessage(message) {
  if (typeof message !== "string" || !message.includes("wants you to sign in with your Ethereum account:")) {
    throw new Error("Invalid SIWE message format");
  }

  const lines = message.split(/\r?\n/);
  const addressLine = lines[1]?.trim();
  if (!addressLine || !ethers.isAddress(addressLine)) {
    throw new Error("Missing or invalid address in SIWE message");
  }

  const nonceMatch = message.match(/^Nonce:\s*([a-zA-Z0-9]+)$/m);
  const expMatch = message.match(/^Expiration Time:\s*(.+)$/m);
  const chainMatch = message.match(/^Chain ID:\s*(\d+)$/m);

  if (!nonceMatch) {
    throw new Error("Missing nonce in SIWE message");
  }

  return {
    address: ethers.getAddress(addressLine),
    nonce: nonceMatch[1],
    expirationTime: expMatch ? expMatch[1].trim() : null,
    chainId: chainMatch ? Number(chainMatch[1]) : null,
  };
}

function verifySiweAndIssueToken(message, signature) {
  const parsed = parseSiweMessage(message);
  const key = parsed.address.toLowerCase();
  const stored = nonceStore.get(key);

  if (!stored || stored.nonce !== parsed.nonce) {
    throw new Error("Invalid or already used nonce");
  }
  if (Date.now() > stored.expiresAtMs) {
    nonceStore.delete(key);
    throw new Error("Nonce expired");
  }
  if (parsed.expirationTime && Date.now() > Date.parse(parsed.expirationTime)) {
    nonceStore.delete(key);
    throw new Error("SIWE message expired");
  }

  const recovered = ethers.verifyMessage(message, signature);
  if (ethers.getAddress(recovered) !== parsed.address) {
    throw new Error("Signature does not match SIWE address");
  }

  // Single-use nonce
  nonceStore.delete(key);

  const now = Date.now();
  const payload = {
    address: parsed.address,
    chainId: parsed.chainId,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };

  return {
    token: signToken(payload),
    address: payload.address,
    expiresAt: new Date(payload.exp).toISOString(),
  };
}

function signToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string") {
    throw new Error("Missing session token");
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    throw new Error("Malformed session token");
  }
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encoded)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error("Invalid session signature");
  }

  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  if (!payload.exp || Date.now() > payload.exp) {
    throw new Error("Session expired");
  }
  return payload;
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;
  try {
    req.user = verifyToken(token);
    next();
  } catch (err) {
    res.status(401).json({ error: "Authentication required" });
  }
}

module.exports = {
  issueNonce,
  verifySiweAndIssueToken,
  requireAuth,
};
