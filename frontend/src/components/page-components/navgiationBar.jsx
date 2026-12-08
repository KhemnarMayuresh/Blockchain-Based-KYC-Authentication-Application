import React, { useContext, useEffect, useState } from "react";
import { Navbar, Nav, Container } from 'react-bootstrap';
import { Link, useNavigate, useLocation } from "react-router-dom";
import { LoginContext } from "../../pages/LoginContext";
import { checkIsIssuerSilently, connectMetaMask, getWalletProvider } from "../web3Connect";
import { clearGatewaySession } from "../siweClient";
import { ArrowLeftIcon, BrandShieldIcon, MetaMaskIcon, PowerIcon, UserIcon } from "../Icons";

function shortenAddress(addr) {
    if (!addr || addr.length < 10) return addr || '0x...';
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

const Menubar = () => {
    const [loginData, setLoginData] = useContext(LoginContext);
    const [isIssuer, setIsIssuer] = useState(false);
    const [detectedAddress, setDetectedAddress] = useState('');
    const navigate = useNavigate();
    const location = useLocation();

    const isLoggedIn = Boolean(loginData.isConnected && loginData.username !== "");
    const isPublicOrAuthPage =
        location.pathname === "/" ||
        location.pathname === "/authority/login" ||
        location.pathname === "/verify";

    useEffect(() => {
        let mounted = true;
        const refreshStatus = async () => {
            const issuer = await checkIsIssuerSilently();
            if (mounted) setIsIssuer(issuer);

            try {
                const provider = getWalletProvider();
                if (provider && typeof provider.request === 'function') {
                    const accounts = await provider.request({ method: 'eth_accounts' });
                    if (mounted) {
                        setDetectedAddress(accounts?.[0] || '');
                    }
                }
            } catch {
                if (mounted) setDetectedAddress('');
            }
        };

        refreshStatus();

        const provider = getWalletProvider();
        if (provider && typeof provider.on === 'function') {
            provider.on('accountsChanged', refreshStatus);
            provider.on('chainChanged', refreshStatus);
        }

        return () => {
            mounted = false;
            if (provider && typeof provider.removeListener === 'function') {
                provider.removeListener('accountsChanged', refreshStatus);
                provider.removeListener('chainChanged', refreshStatus);
            }
        };
    }, [loginData.walletAddress, location.pathname]);

    const handleConnectPill = async () => {
        const connection = await connectMetaMask();
        if (connection) {
            setLoginData((prev) => ({ ...prev, ...connection }));
            setDetectedAddress(connection.walletAddress);
            const issuer = await checkIsIssuerSilently();
            setIsIssuer(issuer);
        }
    };

    const displayWallet = loginData.walletAddress || detectedAddress;

    return (
        <Navbar collapseOnSelect variant="dark" expand="lg" className="kyc-navbar">
            <Container>
                <Navbar.Brand
                    as={Link}
                    to={isLoggedIn ? (loginData.role === 'authority' ? '/authority/home' : '/home') : '/'}
                    className="kyc-brand"
                >
                    <BrandShieldIcon size={30} />
                    <span>KYC Authentication</span>
                </Navbar.Brand>
                <Navbar.Toggle aria-controls="basic-navbar-nav" />
                <Navbar.Collapse id="basic-navbar-nav" className="justify-content-end">
                    <Nav className="align-items-center gap-3">
                        {!isLoggedIn && isPublicOrAuthPage && (
                            <>
                                <Nav.Link
                                    as={Link}
                                    to="/"
                                    className={`kyc-nav-link ${location.pathname === '/' ? 'active-tab' : ''}`}
                                >
                                    Customer
                                </Nav.Link>
                                <Nav.Link
                                    as={Link}
                                    to="/authority/login"
                                    className={`kyc-nav-link ${location.pathname === '/authority/login' ? 'active-tab' : ''}`}
                                >
                                    Authority
                                </Nav.Link>
                                <Nav.Link
                                    as={Link}
                                    to="/verify"
                                    className={`kyc-nav-link ${location.pathname === '/verify' ? 'active-tab' : ''}`}
                                >
                                    Verify Document
                                </Nav.Link>
                                {isIssuer && (
                                    <Nav.Link
                                        as={Link}
                                        to="/admin"
                                        className={`kyc-nav-link ${location.pathname === '/admin' ? 'active-tab' : ''}`}
                                    >
                                        Governance / Issuer
                                    </Nav.Link>
                                )}
                                <button
                                    type="button"
                                    className="kyc-wallet-pill border"
                                    onClick={handleConnectPill}
                                    title={displayWallet || 'Connect MetaMask'}
                                >
                                    <MetaMaskIcon size={20} />
                                    <span className="text-start">
                                        <span className="d-block fw-semibold">
                                            {displayWallet ? 'Wallet Connected' : 'Connect Wallet'}
                                        </span>
                                        <span className="d-block wallet-addr">
                                            {displayWallet ? shortenAddress(displayWallet) : '0x...'}
                                        </span>
                                    </span>
                                </button>
                            </>
                        )}
                        {!isLoggedIn && !isPublicOrAuthPage && (
                            <Link to="/" className="kyc-pill-btn">
                                <ArrowLeftIcon size={15} />
                                <span>Back to Login</span>
                            </Link>
                        )}
                        {isLoggedIn && (
                            <button
                                type="button"
                                className="kyc-pill-btn logout-pill"
                                onClick={() => {
                                    const targetRoute = loginData.role === 'authority' ? '/authority/login' : '/';
                                    clearGatewaySession();
                                    setLoginData({
                                        walletAddress: "",
                                        isConnected: false,
                                        username: "",
                                        role: "",
                                        chainId: 97,
                                        provider: null,
                                        signer: null,
                                        KYCContract: null,
                                        keyPair: null,
                                        publicKeyBase64: ""
                                    });
                                    navigate(targetRoute);
                                }}
                            >
                                <UserIcon size={15} />
                                <span>Logout ({loginData.username})</span>
                                <PowerIcon size={14} className="text-danger" />
                            </button>
                        )}
                    </Nav>
                </Navbar.Collapse>
            </Container>
        </Navbar>
    );
};

export default Menubar;
