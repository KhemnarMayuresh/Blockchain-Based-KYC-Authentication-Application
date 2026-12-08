import React, { useState } from "react";
import { Badge, Button, Col, Form, Row } from "react-bootstrap";
import { toast } from "react-toastify";
import { computeDocumentSha256 } from "./Encryption/file";
import { extractWeb3Error, getReadOnlyContract } from "./web3Connect";
import { KeyIcon, ShieldCheckIcon, UserIcon } from "./Icons";

function VerifyDocumentCard({ contract = null, setLoading = () => {}, embedded = true }) {
  const [customerUsername, setCustomerUsername] = useState("");
  const [docHash, setDocHash] = useState("");
  const [lookupResult, setLookupResult] = useState(null);

  const handleComputeFileHash = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const sha256Hex = await computeDocumentSha256(buffer);
      setDocHash(sha256Hex);
      toast.info("Computed document SHA-256 hash locally.");
    } catch {
      toast.error("Could not read file to compute hash.");
    }
  };

  const handleVerify = async (event) => {
    event.preventDefault();
    if (!customerUsername.trim() || !docHash.trim()) {
      toast.error("Please enter both customer username and document SHA-256 hash.");
      return;
    }

    setLoading(true);
    try {
      const targetContract = contract || (await getReadOnlyContract());
      const res = await targetContract.verifyDocumentAttestation(
        customerUsername.trim(),
        docHash.trim()
      );
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      toast.error(extractWeb3Error(err, "Unable to verify document attestation."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={embedded ? "glass-panel" : "glass-card"}>
      {!embedded && <h2 className="fw-bold text-white mb-3">Attestation Search</h2>}
      <Form onSubmit={handleVerify}>
        <Row className="g-3">
          <Col md={12}>
            <Form.Label>Customer Username</Form.Label>
            <div className="kyc-input-wrapper">
              <span className="kyc-input-icon"><UserIcon size={16} /></span>
              <Form.Control
                className="kyc-input-with-icon"
                type="text"
                value={customerUsername}
                onChange={(e) => setCustomerUsername(e.target.value)}
                placeholder="e.g., alice"
                required
              />
            </div>
          </Col>
          <Col md={12}>
            <Form.Label>Document SHA-256 Hash (bytes32)</Form.Label>
            <div className="kyc-input-wrapper">
              <span className="kyc-input-icon"><KeyIcon size={16} /></span>
              <Form.Control
                className="kyc-input-with-icon"
                type="text"
                value={docHash}
                onChange={(e) => setDocHash(e.target.value)}
                placeholder="0x..."
                required
              />
            </div>
          </Col>
          <Col md={12}>
            <Form.Label>Or Select Document File to Compute SHA-256 Locally (Optional)</Form.Label>
            <Form.Control type="file" onChange={handleComputeFileHash} />
          </Col>
          <Col md={12} className="mt-3">
            <Button type="submit" variant="primary" className="btn-glow-primary w-100 d-flex align-items-center justify-content-center gap-2">
              <span>Verify On-Chain</span>
              <ShieldCheckIcon size={18} />
            </Button>
          </Col>
        </Row>
      </Form>

      {lookupResult && (
        <div className="mt-4 p-3 rounded border" style={{ background: "rgba(7, 15, 34, 0.78)", borderColor: "rgba(56, 189, 248, 0.35)" }}>
          <strong>On-Chain Attestation Status:</strong>{" "}
          {lookupResult.isValid ? (
            <Badge bg="success">Valid</Badge>
          ) : lookupResult.revoked ? (
            <Badge bg="danger">Revoked</Badge>
          ) : (
            <Badge bg="secondary">Not Attested / Expired</Badge>
          )}
          <div className="mt-2" style={{ fontSize: "0.88rem" }}>
            <div style={{ wordBreak: "break-all" }}><strong>Issuer:</strong> {lookupResult.issuer}</div>
            <div><strong>Document Type:</strong> {lookupResult.docType || "-"}</div>
            <div>
              <strong>Issued At:</strong>{" "}
              {Number(lookupResult.issuedAt) > 0
                ? new Date(Number(lookupResult.issuedAt) * 1000).toLocaleString()
                : "-"}
            </div>
            <div>
              <strong>Expires At:</strong>{" "}
              {Number(lookupResult.expiresAt) > 0
                ? new Date(Number(lookupResult.expiresAt) * 1000).toLocaleString()
                : "-"}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default VerifyDocumentCard;
