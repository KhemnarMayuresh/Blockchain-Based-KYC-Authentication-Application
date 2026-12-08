import React from "react";
import { Container } from 'react-bootstrap';
import { ShieldCheckIcon } from "../Icons";

const Footer = () => {
    return (
        <Container>
            <div className="kyc-footer-inner">
                <div>Copyright {new Date().getFullYear()}&copy; All Rights Reserved</div>
                <div className="kyc-footer-badge">
                    <ShieldCheckIcon size={16} />
                    <span>Secure with ERC &amp; AES</span>
                </div>
            </div>
        </Container>
    );
};

export default Footer;
