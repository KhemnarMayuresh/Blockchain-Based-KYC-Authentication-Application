import React, { useContext, useEffect, useState } from "react";
import { Row, Col, Container, Button, Badge, Tab, Tabs, Table, Form } from 'react-bootstrap';
import { toast } from "react-toastify";

import DocumentPreviewModal from "../../components/page-components/DocumentPreviewModal";
import { Navigate, useNavigate } from "react-router-dom";
import { LoginContext } from "../LoginContext";
import { fetchIpfsJson } from "../../components/ipfs";
import { decryptFileEnvelopeToBlobUrl, decryptJsonFromBox } from '../../components/Encryption/file';
import { extractWeb3Error, sendContractTx } from '../../components/web3Connect';
import { ClockHistoryIcon, DashboardIcon, DocumentIcon, KeyIcon, PlusIcon, RequestAccessIcon } from '../../components/Icons';

const AuthorityHomePage = (props) => {
    const navigate = useNavigate();
    const [isDocumentDownloadable, setIsDocumentDownloadable] = useState(false);
    const [showDocumentURL, setShowDocumentURL] = useState("");
    const [previewMeta, setPreviewMeta] = useState({ title: "", subtitle: "" });
    const [accessExpiresAt, setAccessExpiresAt] = useState(null);
    const [attestations, setAttestations] = useState({});
    const [documentsData, setDocumentsData] = useState([]);
    const [selectedNavigation, setSelectedNavigation] = useState("dashboard");
    const [loginData] = useContext(LoginContext);
    const [allPendingRequestCount, setAllPendingRequestCount] = useState(0);
    const [allAccessAllowedCount, setAllAccessAllowedCount] = useState(0);
    const [allAccessRequestSelectedTab, setAllAccessRequestSelectedTab] = useState("requested");
    const [allRequestData, setAllRequestData] = useState([]);
    const [allowedAccessUserList, setAllowedAccessUserList] = useState([]);

    useEffect(() => {
        if (!loginData.isConnected || !loginData.KYCContract || !loginData.username || !loginData.keyPair) {
            navigate('/authority/login', { replace: true });
            return;
        }
        getAllRequests();
    }, []);

    const getAllRequests = async () => {
        props.setLoading(true);
        try {
            const length = Number(await loginData.KYCContract.getAllMyAuthoritiesRequestsLength(loginData.username));
            const allRequests = [];
            const allowedAccessUsers = [];
            let pendingRequestCount = 0;
            let accessAllowedCount = 0;
            for (let i = 0; i < length; i++) {
                const CustomerName = await loginData.KYCContract.getAllMyAuthoritiesRequestsData(loginData.username, i);
                const result = await loginData.KYCContract.getAllRequestsData(loginData.username, CustomerName);
                const status = Number(result.status);
                if (status === 1) pendingRequestCount++;
                else if (status === 2) {
                    accessAllowedCount++;
                    allowedAccessUsers.push(CustomerName);
                }
                allRequests.push({
                    customerName: CustomerName,
                    info: result.info,
                    status,
                    timestamp: Number(result.timestamp),
                });
            }
            setAllPendingRequestCount(pendingRequestCount);
            setAllAccessAllowedCount(accessAllowedCount);
            setAllRequestData(allRequests);
            setAllowedAccessUserList(Array.from(new Set(allowedAccessUsers)));
        } catch (err) {
            toast.error(extractWeb3Error(err, "Failed to load authority requests"));
        } finally {
            props.setLoading(false);
        }
    };

    const getUserData = async (event) => {
        event.preventDefault();
        props.setLoading(true);
        const customerName = event.target.name.value;
        if (!loginData.isConnected || !loginData.KYCContract || !loginData.keyPair) {
            toast.error("Please connect MetaMask first");
            props.setLoading(false);
            return;
        }
        try {
            const result = await loginData.KYCContract.getUserData(loginData.username, customerName);
            const shareCid = result.documentsAllowed || result[0];
            const expiresAt = Number(result.expiresAt || result[1]);
            if (shareCid) {
                const envelope = await fetchIpfsJson(shareCid);
                const decryptedShare = decryptJsonFromBox(envelope, loginData.keyPair);
                const sharedDocs = decryptedShare.documents || [];
                setDocumentsData(sharedDocs);
                setAccessExpiresAt(expiresAt);

                const attMap = {};
                for (const doc of sharedDocs) {
                    if (doc.docHash) {
                        try {
                            const att = await loginData.KYCContract.verifyDocumentAttestation(customerName, doc.docHash);
                            attMap[doc.docHash] = {
                                isValid: att.isValid,
                                issuer: att.issuer,
                                revoked: att.revoked,
                            };
                        } catch (e) {
                            console.warn("Attestation lookup failed:", e);
                        }
                    }
                }
                setAttestations(attMap);
                toast.success("Encrypted shared data decrypted successfully!");
            } else {
                toast.error("No shared documents found");
            }
        } catch (err) {
            setDocumentsData([]);
            setAccessExpiresAt(null);
            toast.error(extractWeb3Error(err, "Error while fetching customer data"));
        } finally {
            props.setLoading(false);
        }
    };

    const closeDocumentPreview = () => {
        if (showDocumentURL && showDocumentURL.startsWith('blob:')) {
            URL.revokeObjectURL(showDocumentURL);
        }
        setShowDocumentURL("");
        setPreviewMeta({ title: "", subtitle: "" });
    };

    const showDocument = async (data) => {
        props.setLoading(true);
        try {
            if (showDocumentURL && showDocumentURL.startsWith('blob:')) {
                URL.revokeObjectURL(showDocumentURL);
            }
            const envelope = await fetchIpfsJson(data.ipfsCid);
            const blobUrl = await decryptFileEnvelopeToBlobUrl(envelope, data.dekBase64, data.fileType);
            setPreviewMeta({
                title: `${data.documentType} Preview`,
                subtitle: `Name: ${data.nameOnDocument} | ID: ${data.documentId} | Access: ${data.accessType}`,
            });
            setShowDocumentURL(blobUrl);
            setIsDocumentDownloadable(data.accessType !== "View");
        } catch (err) {
            toast.error(extractWeb3Error(err, "Failed to decrypt document"));
        } finally {
            props.setLoading(false);
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        props.setLoading(true);
        const formData = {
            name: event.target.name.value.trim(),
            info: event.target.info.value.trim(),
        };
        if (!loginData.isConnected || !loginData.KYCContract) {
            toast.error("Please connect MetaMask first");
            props.setLoading(false);
            return;
        }
        try {
            const receipt = await sendContractTx(
                loginData.KYCContract,
                'sendAccessRequest',
                [loginData.username, formData.name, formData.info]
            );
            if (receipt) {
                getAllRequests();
                toast.success("Request sent successfully!");
            } else {
                toast.error("Error while sending Request");
            }
        } catch (err) {
            toast.error(extractWeb3Error(err, "Error while sending Request"));
        } finally {
            props.setLoading(false);
        }
    };

    if (!loginData.isConnected || !loginData.username) {
        return <Navigate to="/authority/login" replace />;
    }

    const authorityWatermark = loginData.username
        ? `Authority: ${loginData.username}${loginData.walletAddress ? ` (${loginData.walletAddress.slice(0, 6)}...${loginData.walletAddress.slice(-4)})` : ""}`
        : "";

    return (
        <Container className="py-2">
            <DocumentPreviewModal
                show={showDocumentURL !== ""}
                onHide={closeDocumentPreview}
                url={showDocumentURL}
                title={previewMeta.title}
                subtitle={previewMeta.subtitle}
                isDownloadable={isDocumentDownloadable}
                watermarkText={authorityWatermark}
            />
            <Row className="g-4" style={{ minHeight: "calc(100vh - 210px)" }}>
                <Col lg={3}>
                    <div className="kyc-sidebar">
                        <div className="kyc-sidebar-title">Authority Menu</div>
                        <Button className={`kyc-menu-btn ${selectedNavigation === "dashboard" ? "active" : ""}`} onClick={() => setSelectedNavigation("dashboard")}>
                            <DashboardIcon size={18} />
                            <span>Dashboard</span>
                        </Button>
                        <Button className={`kyc-menu-btn ${selectedNavigation === "viewuserdata" ? "active" : ""}`} onClick={() => setSelectedNavigation("viewuserdata")}>
                            <DocumentIcon size={18} />
                            <span>View User Data</span>
                        </Button>
                        <Button className={`kyc-menu-btn ${selectedNavigation === "allaccessrequest" ? "active" : ""}`} onClick={() => setSelectedNavigation("allaccessrequest")}>
                            <RequestAccessIcon size={18} />
                            <span>All Access Request</span>
                        </Button>
                        <Button className={`kyc-menu-btn ${selectedNavigation === "createnewaccessrequest" ? "active" : ""}`} onClick={() => setSelectedNavigation("createnewaccessrequest")}>
                            <PlusIcon size={18} />
                            <span>Create New Access Request</span>
                        </Button>
                    </div>
                </Col>
                <Col lg={9}>
                    <div className="homepage-pageData">
                        {selectedNavigation === "dashboard" && (
                            <>
                                <div className="mb-4">
                                    <h1 className="gradient-hero-title mb-2" style={{ fontSize: "2.6rem" }}>Welcome to KYC!</h1>
                                    <p className="text-muted mb-0" style={{ fontSize: "1.05rem" }}>
                                        Verified Authority Portal for consent-bound KYC verification.
                                    </p>
                                </div>
                                <Row className="g-4 mt-1">
                                    <Col md={6}>
                                        <button type="button" className="kpi-card" onClick={() => { setSelectedNavigation("allaccessrequest"); setAllAccessRequestSelectedTab("approved"); }}>
                                            <div className="kpi-card-header">
                                                <span className="kpi-icon-box"><KeyIcon size={18} /></span>
                                                <span>Access Records Allowed</span>
                                            </div>
                                            <div className="kpi-ring">{allAccessAllowedCount}</div>
                                        </button>
                                    </Col>
                                    <Col md={6}>
                                        <button type="button" className="kpi-card" onClick={() => { setSelectedNavigation("allaccessrequest"); setAllAccessRequestSelectedTab("requested"); }}>
                                            <div className="kpi-card-header">
                                                <span className="kpi-icon-box"><ClockHistoryIcon size={18} /></span>
                                                <span>Pending Requests</span>
                                            </div>
                                            <div className="kpi-ring">{allPendingRequestCount}</div>
                                        </button>
                                    </Col>
                                </Row>
                            </>
                        )}

                        {selectedNavigation === "viewuserdata" && (
                            <div className="glass-panel">
                                <div className="page-heading mb-3">
                                    <h2>View User Data</h2>
                                </div>
                                <div className="p-3 rounded border mb-3" style={{ background: "rgba(10, 20, 42, 0.68)", borderColor: "rgba(99, 155, 255, 0.24)" }}>
                                    <Form className="deal-form" onSubmit={getUserData}>
                                        <Row className="align-items-center">
                                            <Col md="5">
                                                <Form.Label>Customer Username</Form.Label>
                                                <div className="text-muted" style={{ fontSize: "0.85rem" }}>Customers with active consent</div>
                                            </Col>
                                            <Col md="5">
                                                <Form.Select name="username" id="name">
                                                    {allowedAccessUserList.map((data) => (
                                                        <option key={data} value={data}>{data}</option>
                                                    ))}
                                                </Form.Select>
                                            </Col>
                                            <Col md="2">
                                                <Button className="btn-glow-primary w-100" type="submit">Fetch</Button>
                                            </Col>
                                        </Row>
                                    </Form>
                                </div>

                                {accessExpiresAt && (
                                    <div className="mb-2 text-muted">
                                        <strong>Consent Expires:</strong> {new Date(accessExpiresAt * 1000).toLocaleString()}
                                    </div>
                                )}
                                {documentsData.length > 0 && (
                                    <Table striped bordered hover responsive>
                                        <thead>
                                            <tr>
                                                <th>#</th>
                                                <th>Document Type</th>
                                                <th>Name on Document</th>
                                                <th>Document ID</th>
                                                <th>Access Type</th>
                                                <th>Issuer Verification</th>
                                                <th>Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {documentsData.map((data, key) => {
                                                const att = data.docHash ? attestations[data.docHash] : null;
                                                return (
                                                    <tr key={key}>
                                                        <td>{key + 1}</td>
                                                        <td>{data.documentType}</td>
                                                        <td style={{ wordBreak: "break-all" }}>{data.nameOnDocument}</td>
                                                        <td>{data.documentId}</td>
                                                        <td>{data.accessType}</td>
                                                        <td>
                                                            {att && att.isValid ? (
                                                                <Badge bg="success">Verified ({att.issuer.slice(0, 8)}...)</Badge>
                                                            ) : att && att.revoked ? (
                                                                <Badge bg="danger">Revoked</Badge>
                                                            ) : (
                                                                <Badge bg="warning" text="dark">Unverified</Badge>
                                                            )}
                                                        </td>
                                                        <td>
                                                            <Button size="sm" variant="secondary" onClick={() => showDocument(data)}>Show</Button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </Table>
                                )}
                            </div>
                        )}

                        {selectedNavigation === "allaccessrequest" && (
                            <div className="glass-panel">
                                <div className="page-heading mb-3">
                                    <h2>All Access Requests</h2>
                                </div>
                                <Tabs id="AllAccessRequestTab" className="mb-3"
                                    activeKey={allAccessRequestSelectedTab}
                                    onSelect={(k) => setAllAccessRequestSelectedTab(k)}>
                                    {[
                                        { key: "requested", title: "Requested", status: 1 },
                                        { key: "approved", title: "Approved", status: 2 },
                                        { key: "rejected", title: "Rejected", status: -1 },
                                        { key: "closed", title: "Closed", status: 3 },
                                    ].map((tab) => (
                                        <Tab key={tab.key} eventKey={tab.key} title={tab.title}>
                                            <Table striped bordered hover responsive>
                                                <thead>
                                                    <tr>
                                                        <th>#</th>
                                                        <th>Customer Name</th>
                                                        <th>Info</th>
                                                        <th>Status</th>
                                                        <th>Timestamp</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {allRequestData.filter((d) => d.status === tab.status).map((data, key) => (
                                                        <tr key={data.customerName}>
                                                            <td>{key + 1}</td>
                                                            <td>{data.customerName}</td>
                                                            <td>{data.info}</td>
                                                            <td>{tab.title}</td>
                                                            <td>{new Date(data.timestamp * 1000).toLocaleString()}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </Table>
                                        </Tab>
                                    ))}
                                </Tabs>
                            </div>
                        )}

                        {selectedNavigation === "createnewaccessrequest" && (
                            <div className="glass-panel">
                                <div className="page-heading mb-3">
                                    <h2>Create New Access Request</h2>
                                    <span>Make sure the customer username is correct</span>
                                </div>
                                <div className="p-3 rounded border" style={{ background: "rgba(10, 20, 42, 0.68)", borderColor: "rgba(99, 155, 255, 0.24)" }}>
                                    <Form className="deal-form" onSubmit={handleSubmit}>
                                        <Row className="mb-3">
                                            <Col md="6">
                                                <Form.Label>Username</Form.Label><span className="color-red">*</span><br />
                                                <Form.Text className="text-muted">Customer username on this platform</Form.Text>
                                            </Col>
                                            <Col md="6">
                                                <Form.Control type="text" id="name" placeholder="Customer username" required />
                                            </Col>
                                        </Row>
                                        <Row className="mb-3">
                                            <Col md="6">
                                                <Form.Label>Info</Form.Label><br />
                                                <Form.Text className="text-muted">Max 50 characters</Form.Text>
                                            </Col>
                                            <Col md="6">
                                                <Form.Control type="text" id="info" placeholder="Reason for access" required maxLength="50" />
                                            </Col>
                                        </Row>
                                        <div className="text-align-center">
                                            <Button className="btn-glow-primary" type="submit">Submit Request</Button>
                                        </div>
                                    </Form>
                                </div>
                            </div>
                        )}
                    </div>
                </Col>
            </Row>
        </Container>
    );
};

export default AuthorityHomePage;
