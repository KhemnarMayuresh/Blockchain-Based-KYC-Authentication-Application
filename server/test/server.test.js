const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { ethers } = require("ethers");
const { createApp } = require("../src/app");

describe("KYC Gateway Server (SIWE + IPFS Proxy)", () => {
  let server;
  let baseUrl;

  before(async () => {
    const mockFetch = async (url) => {
      if (url.includes("/api/v0/id")) {
        return new Response(JSON.stringify({ ID: "mock-peer" }), { status: 200 });
      }
      if (url.includes("/api/v0/add")) {
        return new Response(
          JSON.stringify({ Hash: "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG", Size: "42" }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v0/pin/rm")) {
        return new Response(JSON.stringify({ Pins: ["QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG"] }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const app = createApp({ fetchImpl: mockFetch });
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(() => {
    server.close();
  });

  it("rejects unauthenticated access to protected endpoints", async () => {
    const res = await fetch(`${baseUrl}/api/auth/session`);
    assert.equal(res.status, 401);

    const up = await fetch(`${baseUrl}/api/ipfs/upload-json`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ test: 1 }),
    });
    assert.equal(up.status, 401);
  });

  it("completes EIP-4361 SIWE flow, blocks replay, and proxies IPFS upload/unpin", async () => {
    const wallet = ethers.Wallet.createRandom();

    const nonceRes = await fetch(`${baseUrl}/api/auth/nonce?address=${wallet.address}`);
    assert.equal(nonceRes.status, 200);
    const { nonce, issuedAt, expirationTime } = await nonceRes.json();

    const message = [
      `localhost:3000 wants you to sign in with your Ethereum account:`,
      wallet.address,
      ``,
      `Sign in to KYC Authentication Platform`,
      ``,
      `URI: http://localhost:3000`,
      `Version: 1`,
      `Chain ID: 97`,
      `Nonce: ${nonce}`,
      `Issued At: ${issuedAt}`,
      `Expiration Time: ${expirationTime}`,
    ].join("\n");

    const signature = await wallet.signMessage(message);

    const verifyRes = await fetch(`${baseUrl}/api/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, signature }),
    });
    assert.equal(verifyRes.status, 200);
    const { token, address } = await verifyRes.json();
    assert.equal(address, wallet.address);
    assert.ok(token);

    // Nonce cannot be replayed
    const replayRes = await fetch(`${baseUrl}/api/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, signature }),
    });
    assert.equal(replayRes.status, 401);

    // Authenticated upload succeeds
    const uploadRes = await fetch(`${baseUrl}/api/ipfs/upload-json`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ encrypted: true }),
    });
    assert.equal(uploadRes.status, 200);
    const { cid } = await uploadRes.json();
    assert.equal(cid, "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG");

    // Invalid CID is rejected
    const badCidRes = await fetch(`${baseUrl}/api/ipfs/not-a-valid-cid`);
    assert.equal(badCidRes.status, 400);

    // Authenticated unpin succeeds
    const delRes = await fetch(`${baseUrl}/api/ipfs/${cid}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(delRes.status, 200);
  });
});
