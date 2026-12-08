import { getApiBaseUrl, getStoredGatewaySession, isGatewayEnabled } from './siweClient';

const IPFS_HOST = import.meta.env.VITE_IPFS_HOST || import.meta.env.REACT_APP_IPFS_HOST || 'localhost';
const IPFS_PORT = import.meta.env.VITE_IPFS_PORT || import.meta.env.REACT_APP_IPFS_PORT || '5001';
const IPFS_PROTOCOL = import.meta.env.VITE_IPFS_PROTOCOL || import.meta.env.REACT_APP_IPFS_PROTOCOL || 'http';

export const IPFS_GATEWAY_URL =
  import.meta.env.VITE_IPFS_GATEWAY ||
  import.meta.env.REACT_APP_IPFS_GATEWAY ||
  'http://localhost:8080/ipfs/';

const DIRECT_IPFS_API = `${IPFS_PROTOCOL}://${IPFS_HOST}:${IPFS_PORT}`;

export async function uploadJSON(jsonObj) {
  if (isGatewayEnabled()) {
    const session = getStoredGatewaySession();
    if (!session?.token) {
      throw new Error('Gateway session required. Please unlock your storage session first.');
    }
    const resp = await fetch(`${getApiBaseUrl()}/api/ipfs/upload-json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify(jsonObj),
    });
    if (!resp.ok) {
      const errBody = await resp.json().catch(() => ({}));
      throw new Error(errBody.error || `Gateway IPFS upload failed (${resp.status})`);
    }
    const data = await resp.json();
    return data.cid;
  }

  const formData = new FormData();
  const blob = new Blob([JSON.stringify(jsonObj)], { type: 'application/json' });
  formData.append('file', blob, 'payload.json');

  const response = await fetch(`${DIRECT_IPFS_API}/api/v0/add?pin=true`, {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    throw new Error(`IPFS upload failed (${response.status})`);
  }
  const result = await response.json();
  return result.Hash;
}

export async function fetchIpfsJson(cid) {
  const url = isGatewayEnabled()
    ? `${getApiBaseUrl()}/api/ipfs/${encodeURIComponent(cid)}`
    : `${IPFS_GATEWAY_URL}${cid}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch IPFS CID ${cid} (${response.status})`);
  }
  return response.json();
}

export async function unpinCid(cid) {
  if (isGatewayEnabled()) {
    const session = getStoredGatewaySession();
    if (!session?.token) {
      throw new Error('Gateway session required to unpin data.');
    }
    const resp = await fetch(`${getApiBaseUrl()}/api/ipfs/${encodeURIComponent(cid)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${session.token}` },
    });
    if (!resp.ok) {
      throw new Error(`Gateway unpin failed (${resp.status})`);
    }
    return resp.json();
  }

  const resp = await fetch(`${DIRECT_IPFS_API}/api/v0/pin/rm?arg=${encodeURIComponent(cid)}`, {
    method: 'POST',
  });
  if (!resp.ok) {
    throw new Error(`IPFS unpin failed (${resp.status})`);
  }
  return resp.json();
}
