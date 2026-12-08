import { ethers } from 'ethers';
import { toast } from 'react-toastify';
import { address, abi } from './contracts/ContractData';

const BSC_TESTNET_CHAIN_ID = 97;
const BSC_TESTNET_CHAIN_HEX = '0x61';
const RPC_TX_GAS_CAP = 16000000n;

/**
 * Resolve the injected EIP-1193 wallet provider, preferring MetaMask when multiple wallets are installed.
 */
export function getWalletProvider() {
  if (typeof window === 'undefined') {
    return null;
  }
  const { ethereum } = window;
  if (ethereum) {
    if (Array.isArray(ethereum.providers) && ethereum.providers.length > 0) {
      return ethereum.providers.find((provider) => provider.isMetaMask) || ethereum.providers[0];
    }
    return ethereum;
  }
  if (window.web3 && window.web3.currentProvider) {
    return window.web3.currentProvider;
  }
  return null;
}

async function getActiveChainId(provider) {
  if (provider && typeof provider.request === 'function') {
    const chainIdHex = await provider.request({ method: 'eth_chainId' });
    if (chainIdHex !== undefined && chainIdHex !== null) {
      return Number(chainIdHex);
    }
  }
  const browserProvider = new ethers.BrowserProvider(provider);
  const network = await browserProvider.getNetwork();
  return Number(network.chainId);
}

const FRIENDLY_REVERT_MESSAGES = [
  ['customer does not exist', 'Customer account not found. Please sign up first.'],
  ['customer already exists', 'This customer username is already registered. Please log in or choose another.'],
  ['customer wallet address is not correct', 'Your connected MetaMask wallet does not match this customer account.'],
  ['authority does not exist', 'Authority account not found. Please submit an application first.'],
  ['authority already exists', 'This authority username is already registered.'],
  ['authority is not verified', 'Your authority account is still pending verification by an administrator.'],
  ['authority wallet address is not correct', 'Your connected MetaMask wallet does not match this authority account.'],
  ['request already pending', 'An access request for this customer is already pending.'],
  ['request already approved', 'Access for this customer is already approved and active.'],
  ['request already processed', 'This request has already been processed.'],
  ['request is not approved', 'This request is not currently active.'],
  ["you don't have access", 'You do not have active permission to view this customer data.'],
  ['access consent expired', 'Your access permission has expired. Please send a new request.'],
  ['invalid consent duration', 'Please select a valid consent expiry duration.'],
  ['username cannot be empty', 'Please enter a valid username.'],
  ['encryption public key required', 'Could not derive your wallet encryption key. Please try reconnecting MetaMask.'],
  ['target address is not an issuer', 'Selected recipient is not a registered issuer.'],
  ['issuer encryption key not registered', 'This issuer has not registered an encryption key yet.'],
  ['verification already processed', 'This verification request has already been processed.'],
  ['document hash required', 'Please enter a valid document SHA-256 hash.'],
  ['document type required', 'Please enter a valid document type.'],
  ['expiry must be in the future', 'Attestation expiry must be in the future.'],
  ['attestation does not exist', 'No attestation record found for this document.'],
  ['attestation already revoked', 'This document attestation has already been revoked.'],
  ['enforcedpause', 'The platform is temporarily paused by an administrator.'],
  ['pausable: paused', 'The platform is temporarily paused by an administrator.'],
  ['accesscontrolunauthorizedaccount', 'Your wallet does not have permission to perform this action.'],
  ['missing role', 'Your wallet does not have permission to perform this action.'],
  ['wallet signature verification failed', 'Wallet verification failed. Please sign the MetaMask prompt with the registered wallet.'],
  ['encryption key mismatch', 'Derived encryption key does not match the registered key for this account.'],
  ['decryption failed', 'Unable to decrypt data with the current wallet key.'],
  ['gateway session required', 'Please unlock your authenticated storage session first.'],
];

/**
 * Convert technical Web3/ethers/JSON-RPC/contract errors into concise, user-readable messages.
 */
export function extractWeb3Error(err, fallback = 'Something went wrong. Please try again.') {
  console.error(fallback, err);

  const raw = [err?.shortMessage, err?.reason, err?.message, typeof err === 'string' ? err : '']
    .filter(Boolean)
    .join(' ');
  const lower = raw.toLowerCase();

  if (
    err?.code === 4001 ||
    err?.code === 'ACTION_REJECTED' ||
    lower.includes('user denied') ||
    lower.includes('user rejected')
  ) {
    return 'Transaction or signature was cancelled in MetaMask.';
  }
  if (lower.includes('insufficient funds') || lower.includes('gas required exceeds allowance')) {
    return 'Insufficient BNB (tBNB) balance in your wallet to cover gas fees.';
  }
  if (
    lower.includes('transaction gas limit too high') ||
    lower.includes('transaction underpriced') ||
    lower.includes('max fee per gas') ||
    lower.includes('replacement transaction underpriced') ||
    lower.includes('nonce too low')
  ) {
    return 'Gas fee or transaction limit error. Please check your MetaMask gas settings and try again.';
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network error') ||
    lower.includes('timeout') ||
    lower.includes('econnrefused')
  ) {
    return 'Unable to reach the blockchain or IPFS service. Please check your connection and try again.';
  }

  for (const [needle, friendly] of FRIENDLY_REVERT_MESSAGES) {
    if (lower.includes(needle)) {
      return friendly;
    }
  }

  return fallback;
}

/**
 * Connect to MetaMask on BSC Testnet (Chain ID 97) and return ethers Signer + Contract.
 */
export async function connectMetaMask({ showErrorToast = true } = {}) {
  const provider = getWalletProvider();
  if (!provider) {
    const msg = 'MetaMask wallet not found! Please make sure MetaMask is installed and enabled.';
    if (showErrorToast) toast.error(msg);
    console.error(msg);
    return null;
  }

  let accounts;
  try {
    accounts = await provider.request({ method: 'eth_requestAccounts' });
  } catch (error) {
    const msg = error?.code === 4001
      ? 'Please allow MetaMask to connect.'
      : 'Unable to connect to MetaMask. Please check your wallet and try again.';
    if (showErrorToast) toast.error(msg);
    console.error(msg, error);
    return null;
  }

  if (!accounts || accounts.length < 1) {
    const msg = 'Please unlock MetaMask wallet first!';
    if (showErrorToast) toast.error(msg);
    console.error(msg);
    return null;
  }

  let chainId = await getActiveChainId(provider);
  if (chainId !== BSC_TESTNET_CHAIN_ID && typeof provider.request === 'function') {
    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: BSC_TESTNET_CHAIN_HEX }],
      });
      chainId = await getActiveChainId(provider);
    } catch (switchError) {
      if (switchError && switchError.code === 4902) {
        try {
          await provider.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: BSC_TESTNET_CHAIN_HEX,
                chainName: 'BNB Smart Chain Testnet',
                nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
                rpcUrls: ['https://data-seed-prebsc-1-s1.bnbchain.org:8545'],
                blockExplorerUrls: ['https://testnet.bscscan.com'],
              },
            ],
          });
          chainId = await getActiveChainId(provider);
        } catch (addError) {
          console.error('Failed to add BSC Testnet:', addError);
        }
      } else {
        console.error('Failed to switch to BSC Testnet:', switchError);
      }
    }
  }

  if (chainId !== BSC_TESTNET_CHAIN_ID) {
    const msg = 'Please switch MetaMask to BNB Smart Chain Testnet (Chain ID 97).';
    if (showErrorToast) toast.error(msg);
    console.error(`${msg} Detected Chain ID: ${chainId}`);
    return null;
  }

  if (!address) {
    const msg = 'Smart contract address is not configured. Please deploy KYCContract and update your .env file.';
    if (showErrorToast) toast.error(msg);
    console.error(msg);
    return null;
  }

  const browserProvider = new ethers.BrowserProvider(provider);
  const signer = await browserProvider.getSigner();
  const KYCContract = new ethers.Contract(address, abi, signer);

  try {
    await KYCContract.getIssuersLength();
  } catch (abiErr) {
    const msg = 'The configured smart contract is outdated or incompatible. Please deploy the latest KYCContract and refresh.';
    if (showErrorToast) toast.error(msg);
    console.error(`${msg} (address: ${address})`, abiErr);
    return null;
  }

  return {
    walletAddress: accounts[0],
    isConnected: true,
    username: '',
    chainId,
    provider: browserProvider,
    signer,
    KYCContract,
  };
}

/**
 * Estimate gas via ethers v6, cap below BSC Testnet's 16,777,216 RPC cap, send tx, and wait for 1 confirmation.
 */
export async function sendContractTx(contract, methodName, args = []) {
  const fn = contract[methodName];
  if (!fn || typeof fn.estimateGas !== 'function') {
    throw new Error(`Contract method ${methodName} not found`);
  }
  const estimated = await fn.estimateGas(...args);
  const buffered = (estimated * 125n) / 100n;
  const gasLimit = buffered > RPC_TX_GAS_CAP ? RPC_TX_GAS_CAP : buffered < 21000n ? 21000n : buffered;
  const tx = await fn(...args, { gasLimit });
  return tx.wait();
}

/**
 * Silently check whether the currently connected MetaMask account holds ISSUER_ROLE.
 */
export async function checkIsIssuerSilently() {
  try {
    const provider = getWalletProvider();
    if (!provider || !address) return false;

    const accounts = await provider.request({ method: 'eth_accounts' });
    if (!accounts || accounts.length === 0) return false;

    const chainId = await getActiveChainId(provider);
    if (chainId !== BSC_TESTNET_CHAIN_ID) return false;

    const browserProvider = new ethers.BrowserProvider(provider);
    const contract = new ethers.Contract(address, abi, browserProvider);
    const issuerRole = await contract.ISSUER_ROLE();
    return Boolean(await contract.hasRole(issuerRole, accounts[0]));
  } catch {
    return false;
  }
}

/**
 * Return a read-only ethers.Contract instance using MetaMask (if on BSC Testnet) or public BSC Testnet RPC.
 */
export async function getReadOnlyContract() {
  if (!address) {
    throw new Error('Smart contract address is not configured.');
  }
  const provider = getWalletProvider();
  if (provider) {
    const chainId = await getActiveChainId(provider).catch(() => null);
    if (chainId === BSC_TESTNET_CHAIN_ID) {
      const browserProvider = new ethers.BrowserProvider(provider);
      return new ethers.Contract(address, abi, browserProvider);
    }
  }
  const rpcUrl =
    import.meta.env.VITE_BSC_TESTNET_RPC_URL ||
    import.meta.env.REACT_APP_BSC_TESTNET_RPC_URL ||
    'https://data-seed-prebsc-1-s1.bnbchain.org:8545';
  const fallbackProvider = new ethers.JsonRpcProvider(rpcUrl);
  return new ethers.Contract(address, abi, fallbackProvider);
}
