import React, { useEffect, useState, useContext } from "react";
import { Button, Form, Container, Row, Col } from "react-bootstrap";
import { toast } from 'react-toastify';
import { connectMetaMask, extractWeb3Error, getWalletProvider, sendContractTx } from '../../components/web3Connect';
import { deriveUserKeyPair } from '../../components/Encryption/file';
import { authenticateWithGateway, isGatewayEnabled } from '../../components/siweClient';
import { LockIcon, LockOutlineIcon, MetaMaskIcon, ShieldCheckIcon, UserIcon, WalletIcon } from '../../components/Icons';

import { useNavigate } from "react-router-dom";
import { LoginContext } from '../LoginContext';

function AuthorityLogin(props) {
  const [loginData, setLoginData] = useContext(LoginContext);
  const [username, setUsername] = useState('');
  const [metadataURI, setMetadataURI] = useState('');
  const [pageType, setPageType] = useState(0); // 0 for login, 1 for apply

  const navigate = useNavigate();

  useEffect(() => {
    const provider = getWalletProvider();
    const handleChainChanged = () => window.location.reload();
    const handleAccountsChanged = () => connect();

    if (provider && typeof provider.on === 'function') {
      provider.on('chainChanged', handleChainChanged);
      provider.on('accountsChanged', handleAccountsChanged);
    }
    connect();
    return () => {
      if (provider && typeof provider.removeListener === 'function') {
        provider.removeListener('chainChanged', handleChainChanged);
        provider.removeListener('accountsChanged', handleAccountsChanged);
      }
    };
  }, []);

  async function connect() {
    const connection = await connectMetaMask();
    if (connection) {
      setLoginData((prev) => ({ ...prev, ...connection }));
    }
    return connection;
  }

  const handleSubmit = async (event) => {
    props.setLoading(true);
    event.preventDefault();
    const enteredUsername = event.target.username.value.trim();

    try {
      const activeLogin = loginData.KYCContract ? loginData : await connect();
      if (!activeLogin || !activeLogin.KYCContract) {
        return;
      }

      if (pageType === 0) {
        try {
          const result = await activeLogin.KYCContract.authorityLogin(enteredUsername);
          if (result[0]) {
            const keyPair = await deriveUserKeyPair(activeLogin.signer, activeLogin.walletAddress, result[2]);
            if (isGatewayEnabled()) {
              await authenticateWithGateway(activeLogin.signer, activeLogin.walletAddress, activeLogin.chainId);
            }
            setLoginData({
              ...activeLogin,
              username: enteredUsername,
              role: 'authority',
              keyPair,
              publicKeyBase64: keyPair.publicKeyBase64
            });
            navigate('/authority/home');
          }
        } catch (err) {
          toast.error(extractWeb3Error(err, "Login failed"));
        }
      } else {
        try {
          const keyPair = await deriveUserKeyPair(activeLogin.signer, activeLogin.walletAddress);
          const orgMeta = metadataURI.trim() || 'Self-submitted authority application';
          const receipt = await sendContractTx(
            activeLogin.KYCContract,
            'applyForAuthority',
            [enteredUsername, keyPair.publicKeyBase64, orgMeta]
          );
          if (receipt) {
            toast.success("Authority application submitted! A Registrar must approve it before login.");
            setPageType(0);
          } else {
            toast.error("Error while submitting application");
          }
        } catch (err) {
          toast.error(extractWeb3Error(err, "Error while submitting application"));
        }
      }
    } finally {
      props.setLoading(false);
    }
  };

  return (
    <Container>
      <Row className="auth-split-row justify-content-between g-4">
        <Col lg={6}>
          <h1 className="gradient-hero-title">
            Secure<br />
            Enterprise<br />
            Identity Verify
          </h1>
          <p className="hero-subtitle">
            Onboarding &amp; consent-bound KYC verification for trusted organizations.
          </p>
          <div className="hero-features">
            <div className="hero-feature-item">
              <span className="hero-feature-icon"><LockOutlineIcon size={16} /></span>
              <span>Verified KYB<br />Onboarding</span>
            </div>
            <div className="hero-feature-item">
              <span className="hero-feature-icon"><ShieldCheckIcon size={16} /></span>
              <span>Consent-Bound<br />View</span>
            </div>
            <div className="hero-feature-item">
              <span className="hero-feature-icon"><WalletIcon size={16} /></span>
              <span>MetaMask<br />Authenticated</span>
            </div>
          </div>
        </Col>

        <Col lg={5}>
          <div className="glass-card-wrap">
          <div className="glass-card">
            <h2 className="fw-bold text-white mb-1">{pageType === 0 ? "Authority Login" : "Authority Sign Up"}</h2>
            <p className="text-muted mb-4" style={{ fontSize: "0.92rem" }}>
              Ensure your MetaMask wallet is connected.
            </p>

            <Form onSubmit={handleSubmit}>
              <Form.Group className="mb-3" controlId="username">
                <Form.Label>Username</Form.Label>
                <div className="kyc-input-wrapper">
                  <span className="kyc-input-icon"><UserIcon size={16} /></span>
                  <Form.Control
                    className="kyc-input-with-icon"
                    type="text"
                    id="username"
                    placeholder="Enter Username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                  />
                </div>
                <div className="kyc-wallet-helper">
                  <span style={{ color: "#fbbf24", marginTop: "1px" }}><LockIcon size={14} /></span>
                  <span>Authenticated securely via your connected MetaMask wallet.</span>
                </div>
              </Form.Group>

              {pageType === 1 && (
                <Form.Group className="mb-3" controlId="metadataURI">
                  <Form.Label>Organization / KYB Metadata URL</Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="e.g. https://bank.example/kyb or Registration ID"
                    value={metadataURI}
                    onChange={(e) => setMetadataURI(e.target.value)}
                    required
                  />
                </Form.Group>
              )}

              <Button variant="primary" type="submit" disabled={props.loading} className="btn-glow-primary w-100 mt-2 d-flex align-items-center justify-content-between">
                <span style={{ width: 18 }} />
                <span className="d-inline-flex align-items-center gap-2">
                  <span>{pageType === 0 ? "Login" : "Sign Up"}</span>
                  <MetaMaskIcon size={18} />
                </span>
                <WalletIcon size={18} />
              </Button>

              <div className="text-center mt-4" style={{ fontSize: "0.9rem" }}>
                {pageType === 0 ? (
                  <span className="text-muted">
                    Not an Authority?{' '}
                    <a href="#apply" className="text-info text-decoration-none fw-semibold" onClick={(e) => { e.preventDefault(); setPageType(1); }}>
                      Sign up now
                    </a>
                  </span>
                ) : (
                  <span className="text-muted">
                    Already an Authority?{' '}
                    <a href="#login" className="text-info text-decoration-none fw-semibold" onClick={(e) => { e.preventDefault(); setPageType(0); }}>
                      Login now
                    </a>
                  </span>
                )}
              </div>
            </Form>
          </div>
          </div>
        </Col>
      </Row>
    </Container>
  );
}

export default AuthorityLogin;
