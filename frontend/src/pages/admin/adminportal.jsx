import React, { useEffect, useState } from "react";
import { Alert, Badge, Button, Col, Container, Form, Row, Tab, Table, Tabs } from "react-bootstrap";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { connectMetaMask, extractWeb3Error, getWalletProvider, sendContractTx } from "../../components/web3Connect";
import { decryptFileEnvelopeToBlobUrl, decryptJsonFromBox, deriveUserKeyPair } from "../../components/Encryption/file";
import { fetchIpfsJson } from "../../components/ipfs";
import VerifyDocumentCard from "../../components/VerifyDocumentCard";
import DocumentPreviewModal from "../../components/page-components/DocumentPreviewModal";

function AdminPortal(props) {
  const [conn, setConn] = useState(null);
  const [roles, setRoles] = useState({ admin: false, registrar: false, issuer: false });
  const [isPaused, setIsPaused] = useState(false);
  const [authorities, setAuthorities] = useState([]);

  // 3b Issuer key & verification queue state
  const [registeredIssuerPubKey, setRegisteredIssuerPubKey] = useState("");
  const [issuerKeyPair, setIssuerKeyPair] = useState(null);
  const [verificationQueue, setVerificationQueue] = useState([]);
  const [filterCustomer, setFilterCustomer] = useState("ALL");
  const [filterDocType, setFilterDocType] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState("1"); // 1 = Pending
  const [previewDoc, setPreviewDoc] = useState(null);

  // Manual attestation / revocation form state
  const [customerUsername, setCustomerUsername] = useState("");
  const [docHash, setDocHash] = useState("");
  const [docType, setDocType] = useState("pancard");
  const [validityDays, setValidityDays] = useState(365);

  // Role grant form state
  const [roleTargetAddr, setRoleTargetAddr] = useState("");
  const [selectedRoleName, setSelectedRoleName] = useState("REGISTRAR_ROLE");

  const loadPortalState = async () => {
    props.setLoading(true);
    try {
      const connection = await connectMetaMask();
      if (!connection) return;
      setConn(connection);

      const { KYCContract, walletAddress } = connection;
      const [adminRole, regRole, issRole, pausedState] = await Promise.all([
        KYCContract.DEFAULT_ADMIN_ROLE(),
        KYCContract.REGISTRAR_ROLE(),
        KYCContract.ISSUER_ROLE(),
        KYCContract.paused(),
      ]);

      const [isAdmin, isRegistrar, isIssuer] = await Promise.all([
        KYCContract.hasRole(adminRole, walletAddress),
        KYCContract.hasRole(regRole, walletAddress),
        KYCContract.hasRole(issRole, walletAddress),
      ]);

      setRoles({ admin: isAdmin, registrar: isRegistrar, issuer: isIssuer });
      setIsPaused(pausedState);

      if (!isIssuer) {
        setAuthorities([]);
        setVerificationQueue([]);
        return;
      }

      const authCount = Number(await KYCContract.getAllAuthoritiesLength());
      const authList = [];
      for (let i = 0; i < authCount; i++) {
        const uname = await KYCContract.getAuthorityUsernameAt(i);
        const info = await KYCContract.getAuthorityInfo(uname);
        authList.push({
          username: uname,
          userWalletAddress: info.userWalletAddress,
          metadataURI: info.metadataURI,
          isVerified: info.isVerified,
          registeredAt: Number(info.registeredAt),
        });
      }
      setAuthorities(authList);

      const issKey = await KYCContract.getIssuerEncryptionKey(walletAddress);
      setRegisteredIssuerPubKey(issKey || "");

      const qLen = Number(await KYCContract.getIssuerVerificationRequestsLength(walletAddress));
      const qList = [];
      for (let i = 0; i < qLen; i++) {
        const req = await KYCContract.getIssuerVerificationRequestAt(walletAddress, i);
        qList.push({
          index: i,
          customerUsername: req.customerUsername,
          docHash: req.docHash,
          docType: req.docType,
          wrappedCid: req.wrappedCid,
          requestedAt: Number(req.requestedAt),
          status: Number(req.status),
        });
      }
      setVerificationQueue(qList);
    } catch (err) {
      toast.error(extractWeb3Error(err, "Failed to load Governance Portal"));
    } finally {
      props.setLoading(false);
    }
  };

  useEffect(() => {
    loadPortalState();

    const provider = getWalletProvider();
    if (provider && typeof provider.on === "function") {
      provider.on("accountsChanged", loadPortalState);
    }
    return () => {
      if (provider && typeof provider.removeListener === "function") {
        provider.removeListener("accountsChanged", loadPortalState);
      }
    };
  }, []);

  const ensureIssuerKeyPair = async () => {
    if (issuerKeyPair) return issuerKeyPair;
    if (!conn) throw new Error("Connect MetaMask first");
    const kp = await deriveUserKeyPair(
      conn.signer,
      conn.walletAddress,
      registeredIssuerPubKey || null
    );
    setIssuerKeyPair(kp);
    return kp;
  };

  const handleRegisterIssuerKey = async () => {
    if (!conn) return;
    props.setLoading(true);
    try {
      const kp = await deriveUserKeyPair(conn.signer, conn.walletAddress);
      await sendContractTx(conn.KYCContract, "registerIssuerKey", [kp.publicKeyBase64]);
      setIssuerKeyPair(kp);
      toast.success("Issuer encryption key registered on-chain!");
      await loadPortalState();
    } catch (err) {
      toast.error(extractWeb3Error(err, "Failed to register issuer encryption key"));
    } finally {
      props.setLoading(false);
    }
  };

  const closePreview = () => {
    if (previewDoc?.blobUrl && previewDoc.blobUrl.startsWith("blob:")) {
      URL.revokeObjectURL(previewDoc.blobUrl);
    }
    setPreviewDoc(null);
  };

  const handleShowPendingDoc = async (reqItem) => {
    if (!reqItem.wrappedCid) {
      toast.error("Document preview is no longer available for already-processed items.");
      return;
    }
    props.setLoading(true);
    try {
      const kp = await ensureIssuerKeyPair();
      const boxEnvelope = await fetchIpfsJson(reqItem.wrappedCid);
      const docPayload = decryptJsonFromBox(boxEnvelope, kp);
      const fileEnvelope = await fetchIpfsJson(docPayload.ipfsCid);
      const blobUrl = await decryptFileEnvelopeToBlobUrl(
        fileEnvelope,
        docPayload.dekBase64,
        docPayload.fileType
      );
      closePreview();
      setPreviewDoc({
        ...docPayload,
        blobUrl,
        queueIndex: reqItem.index,
      });
    } catch (err) {
      toast.error(extractWeb3Error(err, "Failed to decrypt submitted document"));
    } finally {
      props.setLoading(false);
    }
  };

  const handleAttestFromQueue = async (reqItem) => {
    if (!conn) return;
    props.setLoading(true);
    try {
      const expiresAt = Math.floor(Date.now() / 1000) + Number(validityDays) * 86400;
      await sendContractTx(conn.KYCContract, "attestDocument", [
        reqItem.customerUsername,
        reqItem.docHash,
        reqItem.docType,
        expiresAt,
      ]);
      toast.success(`Attested '${reqItem.docType}' for '${reqItem.customerUsername}'.`);
      closePreview();
      await loadPortalState();
    } catch (err) {
      toast.error(extractWeb3Error(err, "Attestation failed"));
    } finally {
      props.setLoading(false);
    }
  };

  const handleRejectFromQueue = async (reqItem) => {
    if (!conn) return;
    props.setLoading(true);
    try {
      await sendContractTx(conn.KYCContract, "rejectVerificationRequest", [reqItem.index]);
      toast.info(`Rejected '${reqItem.docType}' for '${reqItem.customerUsername}'.`);
      closePreview();
      await loadPortalState();
    } catch (err) {
      toast.error(extractWeb3Error(err, "Rejection failed"));
    } finally {
      props.setLoading(false);
    }
  };

  const handleApproveAuthority = async (username) => {
    if (!conn) return;
    props.setLoading(true);
    try {
      await sendContractTx(conn.KYCContract, "approveAuthority", [username]);
      toast.success(`Authority '${username}' verified!`);
      await loadPortalState();
    } catch (err) {
      toast.error(extractWeb3Error(err, "Failed to verify authority"));
    } finally {
      props.setLoading(false);
    }
  };

  const handleRevokeAuthority = async (username) => {
    if (!conn) return;
    props.setLoading(true);
    try {
      await sendContractTx(conn.KYCContract, "revokeAuthority", [username]);
      toast.success(`Authority '${username}' revoked.`);
      await loadPortalState();
    } catch (err) {
      toast.error(extractWeb3Error(err, "Failed to revoke authority"));
    } finally {
      props.setLoading(false);
    }
  };

  const handleAttestDocument = async (e) => {
    e.preventDefault();
    if (!conn) return;
    props.setLoading(true);
    try {
      const expiresAt = Math.floor(Date.now() / 1000) + Number(validityDays) * 86400;
      await sendContractTx(conn.KYCContract, "attestDocument", [
        customerUsername.trim(),
        docHash.trim(),
        docType.trim(),
        expiresAt,
      ]);
      toast.success("Document attestation recorded on-chain!");
      await loadPortalState();
    } catch (err) {
      toast.error(extractWeb3Error(err, "Attestation failed"));
    } finally {
      props.setLoading(false);
    }
  };

  const handleRevokeAttestation = async () => {
    if (!conn || !customerUsername.trim() || !docHash.trim()) return;
    props.setLoading(true);
    try {
      await sendContractTx(conn.KYCContract, "revokeAttestation", [
        customerUsername.trim(),
        docHash.trim(),
      ]);
      toast.success("Attestation revoked.");
    } catch (err) {
      toast.error(extractWeb3Error(err, "Revoke failed"));
    } finally {
      props.setLoading(false);
    }
  };

  const handleTogglePause = async () => {
    if (!conn) return;
    props.setLoading(true);
    try {
      if (isPaused) {
        await sendContractTx(conn.KYCContract, "unpause");
        toast.success("Contract unpaused.");
      } else {
        await sendContractTx(conn.KYCContract, "pause");
        toast.success("Contract paused.");
      }
      await loadPortalState();
    } catch (err) {
      toast.error(extractWeb3Error(err, "Pause toggle failed"));
    } finally {
      props.setLoading(false);
    }
  };

  const handleGrantRole = async (e) => {
    e.preventDefault();
    if (!conn) return;
    props.setLoading(true);
    try {
      const roleBytes = await conn.KYCContract[selectedRoleName]();
      await sendContractTx(conn.KYCContract, "grantRole", [
        roleBytes,
        roleTargetAddr.trim(),
      ]);
      toast.success(`Granted ${selectedRoleName} to ${roleTargetAddr.trim()}`);
      setRoleTargetAddr("");
    } catch (err) {
      toast.error(extractWeb3Error(err, "Grant role failed"));
    } finally {
      props.setLoading(false);
    }
  };

  const uniqueCustomers = Array.from(new Set(verificationQueue.map((q) => q.customerUsername)));
  const uniqueDocTypes = Array.from(new Set(verificationQueue.map((q) => q.docType)));
  const filteredQueue = verificationQueue.filter((item) => {
    if (filterCustomer !== "ALL" && item.customerUsername !== filterCustomer) return false;
    if (filterDocType !== "ALL" && item.docType !== filterDocType) return false;
    if (filterStatus !== "ALL" && String(item.status) !== filterStatus) return false;
    return true;
  });

  return (
    <Container className="py-3">
      <DocumentPreviewModal
        show={Boolean(previewDoc)}
        onHide={closePreview}
        url={previewDoc?.blobUrl || ""}
        title={previewDoc ? `${previewDoc.documentType} Preview` : "Document Preview"}
        subtitle={
          previewDoc
            ? `Customer: ${previewDoc.customerUsername || "-"} | Name: ${previewDoc.nameOnDocument} | ID: ${previewDoc.documentId}`
            : ""
        }
        isDownloadable={true}
      />
      <Row className="mb-3">
        <Col>
          <h2 className="fw-bold text-white mb-2">Governance &amp; Issuer Portal</h2>
          {conn ? (
            <div className="d-flex flex-wrap gap-2 align-items-center">
              <span><strong>Wallet:</strong> <span className="text-light">{conn.walletAddress}</span></span>
              {roles.issuer && (
                <>
                  <Badge bg={roles.admin ? "primary" : "secondary"}>DEFAULT_ADMIN: {roles.admin ? "Yes" : "No"}</Badge>
                  <Badge bg={roles.registrar ? "success" : "secondary"}>REGISTRAR: {roles.registrar ? "Yes" : "No"}</Badge>
                  <Badge bg="info">ISSUER: Yes</Badge>
                  <Badge bg={isPaused ? "danger" : "success"}>{isPaused ? "PAUSED" : "ACTIVE"}</Badge>
                </>
              )}
              <Button size="sm" className="kyc-pill-btn" onClick={loadPortalState}>Refresh</Button>
            </div>
          ) : (
            <Button className="btn-glow-primary" onClick={loadPortalState}>Connect MetaMask</Button>
          )}
        </Col>
      </Row>

      {!conn || !roles.issuer ? (
        <Alert variant="warning" style={{ background: "rgba(30, 41, 59, 0.85)", borderColor: "rgba(251, 191, 36, 0.45)", color: "#fef3c7" }}>
          <Alert.Heading>Restricted Access</Alert.Heading>
          <p className="mb-3">
            Admin and Issuer controls are only visible to wallets holding the <code>ISSUER_ROLE</code>.
          </p>
          <Button as={Link} to="/" variant="dark" size="sm">Return to Login</Button>
        </Alert>
      ) : (
        <Tabs defaultActiveKey="attestations" className="mb-3 kyc-pill-tabs">
          <Tab eventKey="attestations" title="Document Attestations">
            <Tabs defaultActiveKey="queue" className="mb-0">
              <Tab eventKey="queue" title="Pending Verifications (ISSUER_ROLE)">
                <div className="glass-panel">
                <div className="p-3 rounded border mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2" style={{ background: "rgba(18, 34, 66, 0.68)", borderColor: "rgba(99, 155, 255, 0.25)" }}>
                  <div>
                    <strong>Issuer Encryption Key:</strong>{" "}
                    {registeredIssuerPubKey ? (
                      <Badge bg="success">Registered On-Chain</Badge>
                    ) : (
                      <Badge bg="warning" text="dark">Not Registered Yet</Badge>
                    )}
                  </div>
                  <div className="d-flex gap-2">
                    {!registeredIssuerPubKey && (
                      <Button size="sm" variant="primary" onClick={handleRegisterIssuerKey}>
                        Register Issuer Encryption Key
                      </Button>
                    )}
                    {registeredIssuerPubKey && !issuerKeyPair && (
                      <Button size="sm" variant="outline-primary" onClick={() => ensureIssuerKeyPair().catch((e) => toast.error(extractWeb3Error(e)))}>
                        Unlock Issuer Key
                      </Button>
                    )}
                  </div>
                </div>

                <Row className="g-2 mb-3">
                  <Col md={3}>
                    <Form.Label>Customer Username</Form.Label>
                    <Form.Select value={filterCustomer} onChange={(e) => setFilterCustomer(e.target.value)}>
                      <option value="ALL">All Customers</option>
                      {uniqueCustomers.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </Form.Select>
                  </Col>
                  <Col md={3}>
                    <Form.Label>Document Type</Form.Label>
                    <Form.Select value={filterDocType} onChange={(e) => setFilterDocType(e.target.value)}>
                      <option value="ALL">All Document Types</option>
                      {uniqueDocTypes.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </Form.Select>
                  </Col>
                  <Col md={3}>
                    <Form.Label>Status</Form.Label>
                    <Form.Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                      <option value="1">Pending</option>
                      <option value="2">Verified</option>
                      <option value="-1">Rejected</option>
                      <option value="ALL">All</option>
                    </Form.Select>
                  </Col>
                  <Col md={3}>
                    <Form.Label>Attestation Validity (Days)</Form.Label>
                    <Form.Control
                      type="number"
                      min={1}
                      value={validityDays}
                      onChange={(e) => setValidityDays(e.target.value)}
                    />
                  </Col>
                </Row>

                <Table striped bordered hover responsive>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Customer</th>
                      <th>Document Type</th>
                      <th>Document SHA-256 Hash</th>
                      <th>Submitted</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredQueue.length === 0 ? (
                      <tr><td colSpan={7} className="text-center">No matching verification requests</td></tr>
                    ) : (
                      filteredQueue.map((item) => (
                        <tr key={item.index}>
                          <td>{item.index + 1}</td>
                          <td>{item.customerUsername}</td>
                          <td>{item.docType}</td>
                          <td style={{ wordBreak: "break-all", fontSize: "12px" }}>{item.docHash}</td>
                          <td>{new Date(item.requestedAt * 1000).toLocaleString()}</td>
                          <td>
                            {item.status === 1 ? (
                              <Badge bg="warning" text="dark">Pending</Badge>
                            ) : item.status === 2 ? (
                              <Badge bg="success">Verified</Badge>
                            ) : (
                              <Badge bg="danger">Rejected</Badge>
                            )}
                          </td>
                          <td className="d-flex gap-1 flex-wrap">
                            {item.status === 1 && (
                              <>
                                <Button size="sm" variant="secondary" onClick={() => handleShowPendingDoc(item)}>
                                  Show
                                </Button>
                                <Button size="sm" variant="success" onClick={() => handleAttestFromQueue(item)}>
                                  Attest
                                </Button>
                                <Button size="sm" variant="danger" onClick={() => handleRejectFromQueue(item)}>
                                  Reject
                                </Button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </Table>

                <details className="mt-3">
                  <summary className="mb-2 text-info" style={{ cursor: "pointer" }}>
                    <strong>Manual Attest / Revoke by Customer &amp; Hash</strong>
                  </summary>
                  <Form onSubmit={handleAttestDocument} className="p-3 border rounded" style={{ background: "rgba(10, 20, 42, 0.68)", borderColor: "rgba(99, 155, 255, 0.25)" }}>
                    <Row className="g-3">
                      <Col md={4}>
                        <Form.Label>Customer Username</Form.Label>
                        <Form.Control
                          type="text"
                          value={customerUsername}
                          onChange={(e) => setCustomerUsername(e.target.value)}
                          placeholder="e.g. alice"
                          required
                        />
                      </Col>
                      <Col md={8}>
                        <Form.Label>Document SHA-256 Hash (bytes32)</Form.Label>
                        <Form.Control
                          type="text"
                          value={docHash}
                          onChange={(e) => setDocHash(e.target.value)}
                          placeholder="0x..."
                          required
                        />
                      </Col>
                      <Col md={4}>
                        <Form.Label>Document Type</Form.Label>
                        <Form.Control
                          type="text"
                          value={docType}
                          onChange={(e) => setDocType(e.target.value)}
                          required
                        />
                      </Col>
                      <Col md={4}>
                        <Form.Label>Validity (Days)</Form.Label>
                        <Form.Control
                          type="number"
                          min={1}
                          value={validityDays}
                          onChange={(e) => setValidityDays(e.target.value)}
                          required
                        />
                      </Col>
                      <Col md={4} className="d-flex align-items-end gap-2">
                        <Button type="submit" variant="primary" disabled={!roles.issuer}>Attest</Button>
                        <Button type="button" variant="outline-danger" disabled={!roles.issuer} onClick={handleRevokeAttestation}>Revoke</Button>
                      </Col>
                    </Row>
                  </Form>
                </details>
                </div>
              </Tab>

              <Tab eventKey="verify" title="Verify Document">
                <VerifyDocumentCard contract={conn.KYCContract} setLoading={props.setLoading} />
              </Tab>
            </Tabs>
          </Tab>

          <Tab eventKey="authorities" title="Authority Onboarding (REGISTRAR_ROLE)">
            <div className="glass-panel">
            <Table striped bordered hover responsive>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Authority Username</th>
                  <th>Wallet Address</th>
                  <th>KYB Metadata</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {authorities.length === 0 ? (
                  <tr><td colSpan={6} className="text-center">No authorities applied yet</td></tr>
                ) : (
                  authorities.map((auth, idx) => (
                    <tr key={auth.username}>
                      <td>{idx + 1}</td>
                      <td>{auth.username}</td>
                      <td style={{ wordBreak: "break-all" }}>{auth.userWalletAddress}</td>
                      <td style={{ wordBreak: "break-all" }}>{auth.metadataURI}</td>
                      <td>
                        {auth.isVerified ? (
                          <Badge bg="success">Verified</Badge>
                        ) : (
                          <Badge bg="warning" text="dark">Pending / Revoked</Badge>
                        )}
                      </td>
                      <td>
                        {auth.isVerified ? (
                          <Button size="sm" variant="danger" disabled={!roles.registrar} onClick={() => handleRevokeAuthority(auth.username)}>
                            Revoke
                          </Button>
                        ) : (
                          <Button size="sm" variant="success" disabled={!roles.registrar} onClick={() => handleApproveAuthority(auth.username)}>
                            Approve
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
            </div>
          </Tab>

          <Tab eventKey="admin" title="Admin Controls (DEFAULT_ADMIN_ROLE)">
            <div className="glass-panel">
            <div className="p-3 border rounded mb-3" style={{ background: "rgba(10, 20, 42, 0.68)", borderColor: "rgba(99, 155, 255, 0.25)" }}>
              <h5>Emergency Circuit Breaker</h5>
              <Button
                variant={isPaused ? "success" : "danger"}
                disabled={!roles.admin}
                onClick={handleTogglePause}
              >
                {isPaused ? "Unpause Contract" : "Pause Contract"}
              </Button>
            </div>

            <Form onSubmit={handleGrantRole} className="p-3 border rounded" style={{ background: "rgba(10, 20, 42, 0.68)", borderColor: "rgba(99, 155, 255, 0.25)" }}>
              <h5>Assign Role (e.g., to Multi-Sig / Issuer)</h5>
              <Row className="g-3">
                <Col md={4}>
                  <Form.Select value={selectedRoleName} onChange={(e) => setSelectedRoleName(e.target.value)}>
                    <option value="REGISTRAR_ROLE">REGISTRAR_ROLE</option>
                    <option value="ISSUER_ROLE">ISSUER_ROLE</option>
                    <option value="DEFAULT_ADMIN_ROLE">DEFAULT_ADMIN_ROLE</option>
                  </Form.Select>
                </Col>
                <Col md={6}>
                  <Form.Control
                    type="text"
                    placeholder="0x... wallet or Safe multi-sig address"
                    value={roleTargetAddr}
                    onChange={(e) => setRoleTargetAddr(e.target.value)}
                    required
                  />
                </Col>
                <Col md={2}>
                  <Button type="submit" className="btn-glow-primary w-100" disabled={!roles.admin}>Grant</Button>
                </Col>
              </Row>
            </Form>
            </div>
          </Tab>
        </Tabs>
      )}
    </Container>
  );
}

export default AdminPortal;
