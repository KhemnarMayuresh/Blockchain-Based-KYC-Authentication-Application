import React from "react";
import { Col, Container, Row } from "react-bootstrap";
import VerifyDocumentCard from "../../components/VerifyDocumentCard";
import { DocumentIcon, LockOutlineIcon, ShieldCheckIcon } from "../../components/Icons";

function VerifyDocument(props) {
  return (
    <Container>
      <Row className="auth-split-row justify-content-between g-4">
        <Col lg={6}>
          <h1 className="gradient-hero-title">
            Verify<br />
            Document<br />
            Attestation
          </h1>
          <p className="hero-subtitle">
            Check on-chain whether an accredited issuer has attested a customer&apos;s document hash.
          </p>
          <div className="hero-features">
            <div className="hero-feature-item">
              <span className="hero-feature-icon"><LockOutlineIcon size={16} /></span>
              <span>Client-Side Privacy<br />(Local Hash)</span>
            </div>
            <div className="hero-feature-item">
              <span className="hero-feature-icon"><ShieldCheckIcon size={16} /></span>
              <span>On-Chain<br />Validation</span>
            </div>
            <div className="hero-feature-item">
              <span className="hero-feature-icon"><DocumentIcon size={16} /></span>
              <span>Tamper-Proof<br />Attestation</span>
            </div>
          </div>
          <p className="text-muted mt-4" style={{ fontSize: "0.85rem" }}>
            Files selected for hashing stay locally in your browser and are never uploaded.
          </p>
        </Col>

        <Col lg={5}>
          <div className="glass-card-wrap">
            <VerifyDocumentCard setLoading={props.setLoading} embedded={false} />
          </div>
        </Col>
      </Row>
    </Container>
  );
}

export default VerifyDocument;
