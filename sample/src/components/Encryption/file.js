import { ethers } from 'ethers';
import nacl from 'tweetnacl';

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes) {
  return (
    '0x' +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Derive a deterministic X25519 keypair from a single MetaMask EIP-191 signature,
 * verify wallet ownership via verifyMessage, and optionally validate against the on-chain public key.
 */
export async function deriveUserKeyPair(signer, walletAddress, expectedPublicKeyBase64 = null) {
  const message = `KYC E2EE Key Derivation v1\nWallet: ${walletAddress.toLowerCase()}`;
  const signature = await signer.signMessage(message);
  const recovered = ethers.verifyMessage(message, signature);
  if (!recovered || recovered.toLowerCase() !== walletAddress.toLowerCase()) {
    throw new Error('Wallet signature verification failed.');
  }

  const sigBytes = new TextEncoder().encode(signature);
  const digestBuffer = await window.crypto.subtle.digest('SHA-256', sigBytes);
  const seed = new Uint8Array(digestBuffer);
  const keyPair = nacl.box.keyPair.fromSecretKey(seed);
  const publicKeyBase64 = bytesToBase64(keyPair.publicKey);

  if (expectedPublicKeyBase64 && publicKeyBase64 !== expectedPublicKeyBase64) {
    throw new Error('Encryption key mismatch with your registered account key.');
  }

  return {
    publicKey: keyPair.publicKey,
    secretKey: keyPair.secretKey,
    publicKeyBase64,
  };
}

/**
 * Compute SHA-256 digest (bytes32 hex) of plaintext document bytes for issuer attestation.
 */
export async function computeDocumentSha256(arrayBuffer) {
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', arrayBuffer);
  return bytesToHex(new Uint8Array(hashBuffer));
}

/**
 * Encrypt raw file bytes client-side using a unique random 256-bit AES-GCM key (DEK).
 */
export async function encryptFileBytes(arrayBuffer, { fileName = '', mimeType = 'application/pdf' } = {}) {
  const docHash = await computeDocumentSha256(arrayBuffer);
  const dekRaw = window.crypto.getRandomValues(new Uint8Array(32));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  const cryptoKey = await window.crypto.subtle.importKey(
    'raw',
    dekRaw,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    arrayBuffer
  );

  return {
    docHash,
    dekBase64: bytesToBase64(dekRaw),
    encryptedEnvelope: {
      v: 2,
      alg: 'AES-256-GCM',
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
      fileName,
      mimeType,
    },
  };
}

/**
 * Decrypt an AES-256-GCM encrypted file envelope back into a browser Blob URL.
 */
export async function decryptFileEnvelopeToBlobUrl(encryptedEnvelope, dekBase64, fallbackMimeType = 'application/pdf') {
  if (!encryptedEnvelope || encryptedEnvelope.alg !== 'AES-256-GCM') {
    throw new Error('Unsupported or unencrypted document envelope');
  }
  const dekRaw = base64ToBytes(dekBase64);
  const iv = base64ToBytes(encryptedEnvelope.iv);
  const ciphertext = base64ToBytes(encryptedEnvelope.ciphertext);

  const cryptoKey = await window.crypto.subtle.importKey(
    'raw',
    dekRaw,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );

  const plainBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    ciphertext
  );

  const mimeType = encryptedEnvelope.mimeType || fallbackMimeType || 'application/pdf';
  const blob = new Blob([plainBuffer], { type: mimeType });
  return URL.createObjectURL(blob);
}

/**
 * Encrypt a JSON object using X25519 + XSalsa20-Poly1305 (NaCl box) for a recipient's public key.
 */
export function encryptJsonForRecipient(payload, recipientPublicKeyBase64, senderKeyPair) {
  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const messageBytes = new TextEncoder().encode(JSON.stringify(payload));
  const recipientPubBytes = base64ToBytes(recipientPublicKeyBase64);

  const boxed = nacl.box(
    messageBytes,
    nonce,
    recipientPubBytes,
    senderKeyPair.secretKey
  );

  return {
    v: 2,
    alg: 'X25519-XSalsa20-Poly1305',
    senderPublicKey: senderKeyPair.publicKeyBase64,
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(boxed),
  };
}

/**
 * Decrypt a NaCl box JSON envelope using the recipient's secret key.
 */
export function decryptJsonFromBox(envelope, recipientKeyPair) {
  if (!envelope || envelope.alg !== 'X25519-XSalsa20-Poly1305') {
    throw new Error('Unsupported encrypted package format');
  }
  const nonce = base64ToBytes(envelope.nonce);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const senderPubBytes = base64ToBytes(envelope.senderPublicKey);

  const opened = nacl.box.open(
    ciphertext,
    nonce,
    senderPubBytes,
    recipientKeyPair.secretKey
  );
  if (!opened) {
    throw new Error('Decryption failed: invalid key or tampered payload');
  }
  return JSON.parse(new TextDecoder().decode(opened));
}
