const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.REACT_APP_API_BASE_URL ||
  '';

const TOKEN_STORAGE_KEY = 'kyc_siwe_session';

export function isGatewayEnabled() {
  return Boolean(API_BASE_URL && API_BASE_URL.trim() !== '');
}

export function getApiBaseUrl() {
  return API_BASE_URL.replace(/\/$/, '');
}

export function getStoredGatewaySession(expectedAddress = null) {
  try {
    const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed.token || !parsed.expiresAt) return null;
    if (Date.now() >= Date.parse(parsed.expiresAt)) {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      return null;
    }
    if (expectedAddress && parsed.address?.toLowerCase() !== expectedAddress.toLowerCase()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearGatewaySession() {
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
}

/**
 * Establish a SIWE (EIP-4361) Bearer session with the authenticated storage gateway.
 */
export async function authenticateWithGateway(signer, walletAddress, chainId = 97) {
  if (!isGatewayEnabled()) return null;

  const existing = getStoredGatewaySession(walletAddress);
  if (existing) return existing;

  const base = getApiBaseUrl();
  const nonceResp = await fetch(`${base}/api/auth/nonce?address=${encodeURIComponent(walletAddress)}`);
  if (!nonceResp.ok) {
    throw new Error('Failed to request authentication nonce from gateway.');
  }
  const { address, nonce, issuedAt, expirationTime } = await nonceResp.json();

  const message = [
    `${window.location.host} wants you to sign in with your Ethereum account:`,
    address,
    '',
    'Authenticate with the KYC Storage Gateway',
    '',
    `URI: ${window.location.origin}`,
    'Version: 1',
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    `Expiration Time: ${expirationTime}`,
  ].join('\n');

  const signature = await signer.signMessage(message);

  const verifyResp = await fetch(`${base}/api/auth/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, signature }),
  });
  if (!verifyResp.ok) {
    const errBody = await verifyResp.json().catch(() => ({}));
    throw new Error(errBody.error || 'SIWE verification failed.');
  }

  const session = await verifyResp.json();
  sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(session));
  return session;
}
