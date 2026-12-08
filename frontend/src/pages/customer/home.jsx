import React, { useContext, useEffect, useState } from "react";
import { Row, Col, Container, Button, Badge, Table, Tabs, Tab, Form } from 'react-bootstrap';
import { toast } from "react-toastify";

import { fetchIpfsJson, uploadJSON } from "../../components/ipfs";
import SelectDocumentModal from "../../components/page-components/selectDocumentModal";
import DocumentPreviewModal from "../../components/page-components/DocumentPreviewModal";
import { Navigate, useNavigate } from "react-router-dom";
import { LoginContext } from "../LoginContext";
import { decryptFileEnvelopeToBlobUrl, decryptJsonFromBox, encryptJsonForRecipient } from '../../components/Encryption/file';
import { extractWeb3Error, sendContractTx } from '../../components/web3Connect';
import AddNewRecord from "./addnewrecord";
import { getDocumentStatusInfo, formatExpirationDate } from "../../utils/documentStatus";
import { ClockHistoryIcon, DashboardIcon, DocumentIcon, KeyIcon, PlusIcon, RequestAccessIcon } from "../../components/Icons";

const Home = (props) => {
    const navigate = useNavigate();
    const [loginData] = useContext(LoginContext);

    const [documentsData, setDocumentsData] = useState([]);
    const [showDocumentURL, setShowDocumentURL] = useState("");
    const [previewMeta, setPreviewMeta] = useState({ title: "", subtitle: "" });
    const [selectedNavigation, setSelectedNavigation] = useState("dashboard");
    const [allPendingRequestCount, setAllPendingRequestCount] = useState(0);
    const [allAccessAllowedCount, setAllAccessAllowedCount] = useState(0);
    const [allAccessRequestSelectedTab, setAllAccessRequestSelectedTab] = useState("requested");
    const [allRequestData, setAllRequestData] = useState([]);
    const [accessRequestData, setAccessRequestData] = useState({});
    const [authorityInfo, setAuthorityInfo] = useState(null);
    const [attestations, setAttestations] = useState({});
    const [verificationStatuses, setVerificationStatuses] = useState({});
    const [issuers, setIssuers] = useState([]);
    const [selectedIssuerAddress, setSelectedIssuerAddress] = useState("");
    const [allAccessHistoryData, setAllAccessHistoryData] = useState([]);
    const [modalShow, setModalShow] = useState(false);

    useEffect(() => {
        if (!loginData.isConnected || !loginData.KYCContract || !loginData.username || !loginData.keyPair) {
            navigate('/', { replace: true });
            return;
        }
        getAllRequests();
        getAccessHistory();
        getMyData();
        loadIssuers();

        return () => {
            setDocumentsData([]);
        };
    }, []);

    const loadVerificationStatuses = async (issuerList) => {
        try {
            const statusMap = {};
            for (const iss of issuerList) {
                const qLen = Number(await loginData.KYCContract.getIssuerVerificationRequestsLength(iss.issuerAddress));
                for (let i = 0; i < qLen; i++) {
                    const req = await loginData.KYCContract.getIssuerVerificationRequestAt(iss.issuerAddress, i);
                    if (req.customerUsername === loginData.username && req.docHash) {
                        statusMap[req.docHash.toLowerCase()] = Number(req.status);
                    }
                }
            }
            setVerificationStatuses(statusMap);
        } catch (err) {
            console.warn("Could not load verification request statuses:", err);
        }
    };

    const loadIssuers = async () => {
        try {
            const count = Number(await loginData.KYCContract.getIssuersLength());
            const list = [];
            for (let i = 0; i < count; i++) {
                const [issuerAddress, encryptionPublicKey] = await loginData.KYCContract.getIssuerAt(i);
                if (encryptionPublicKey) {
                    list.push({ issuerAddress, encryptionPublicKey });
                }
            }
            setIssuers(list);
            if (list.length > 0) {
                setSelectedIssuerAddress(list[0].issuerAddress);
                await loadVerificationStatuses(list);
            }
        } catch (err) {
            console.warn("Could not load issuers:", err);
        }
    };

    const getMyData = async () => {
        props.setLoading(true);
        try {
            const packageCid = await loginData.KYCContract.getMyData(loginData.username);
            if (packageCid) {
                const envelope = await fetchIpfsJson(packageCid);
                const objectData = decryptJsonFromBox(envelope, loginData.keyPair);
                setDocumentsData(objectData);

                const attMap = {};
                for (const doc of objectData) {
                    if (doc.docHash) {
                        try {
                            const att = await loginData.KYCContract.verifyDocumentAttestation(loginData.username, doc.docHash);
                            attMap[doc.docHash] = {
                                isValid: att.isValid,
                                issuer: att.issuer,
                                docType: att.docType,
                                issuedAt: Number(att.issuedAt),
                                expiresAt: Number(att.expiresAt),
                                revoked: att.revoked,
                            };
                        } catch (e) {
                            console.warn("Attestation check failed:", e);
                        }
                    }
                }
                setAttestations(attMap);
            }
        } catch (err) {
            toast.error(extractWeb3Error(err, "Failed to load encrypted documents"));
        } finally {
            props.setLoading(false);
        }
    };

    const requestDocumentVerification = async (doc) => {
        const issuer = issuers.find((item) => item.issuerAddress === selectedIssuerAddress);
        if (!issuer) {
            toast.error("No registered issuer available. Ask an issuer to register their key in Governance.");
            return;
        }
        if (!doc.docHash || !doc.ipfsCid || !doc.dekBase64) {
            toast.error("Document metadata is incomplete. Please re-upload the document.");
            return;
        }

        props.setLoading(true);
        try {
            const wrappedForIssuer = encryptJsonForRecipient(
                { customerUsername: loginData.username, ...doc },
                issuer.encryptionPublicKey,
                loginData.keyPair
            );
            const wrappedCid = await uploadJSON(wrappedForIssuer);

            await sendContractTx(
                loginData.KYCContract,
                'requestDocumentVerification',
                [issuer.issuerAddress, loginData.username, doc.docHash, doc.documentType, wrappedCid]
            );
            setVerificationStatuses((prev) => ({
                ...prev,
                [doc.docHash.toLowerCase()]: 1,
            }));
            toast.success(`Submitted '${doc.documentType}' to issuer for verification.`);
        } catch (err) {
            toast.error(extractWeb3Error(err, "Failed to submit document for verification"));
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

    const showDocument = async (doc) => {
        props.setLoading(true);
        try {
            if (showDocumentURL && showDocumentURL.startsWith('blob:')) {
                URL.revokeObjectURL(showDocumentURL);
            }
            const envelope = await fetchIpfsJson(doc.ipfsCid);
            const blobUrl = await decryptFileEnvelopeToBlobUrl(envelope, doc.dekBase64, doc.fileType);
            setPreviewMeta({
                title: `${doc.documentType} Preview`,
                subtitle: `Name: ${doc.nameOnDocument} | ID: ${doc.documentId}`,
            });
            setShowDocumentURL(blobUrl);
        } catch (err) {
            toast.error(extractWeb3Error(err, "Failed to decrypt document"));
        } finally {
            props.setLoading(false);
        }
    };

    const openApproveModal = async (data) => {
        props.setLoading(true);
        try {
            const info = await loginData.KYCContract.getAuthorityInfo(data.authorityName);
            setAuthorityInfo({
                userWalletAddress: info.userWalletAddress,
                encryptionPublicKey: info.encryptionPublicKey,
                metadataURI: info.metadataURI,
                isVerified: info.isVerified,
                registeredAt: Number(info.registeredAt),
            });
            setAccessRequestData(data);
            setModalShow(true);
        } catch (err) {
            toast.error(extractWeb3Error(err, "Failed to load authority info"));
        } finally {
            props.setLoading(false);
        }
    };

    const getAllRequests = async () => {
        props.setLoading(true);
        try {
            const length = Number(await loginData.KYCContract.getAllMyCustomersRequestsLength(loginData.username));
            const allRequests = [];
            let pendingRequestCount = 0;
            let accessAllowedCount = 0;
            for (let i = 0; i < length; i++) {
                const AuthorityName = await loginData.KYCContract.getAllMyCustomersRequestsData(loginData.username, i);
                const result = await loginData.KYCContract.getAllRequestsData(AuthorityName, loginData.username);
                const status = Number(result.status);
                if (status === 1) pendingRequestCount++;
                else if (status === 2) accessAllowedCount++;

                allRequests.push({
                    authorityName: AuthorityName,
                    info: result.info,
                    status,
                    timestamp: Number(result.timestamp),
                    expiresAt: Number(result.expiresAt),
                });
            }
            setAllPendingRequestCount(pendingRequestCount);
            setAllAccessAllowedCount(accessAllowedCount);
            setAllRequestData(allRequests);
        } catch (err) {
            toast.error(extractWeb3Error(err, "Failed to load requests"));
        } finally {
            props.setLoading(false);
        }
    };

    const getAccessHistory = async () => {
        props.setLoading(true);
        try {
            const length = Number(await loginData.KYCContract.getAllMyAccessHistoryLength(loginData.username));
            const allAccessHistory = [];
            for (let i = 0; i < length; i++) {
                const result = await loginData.KYCContract.getMyAccessHistoryData(loginData.username, i);
                allAccessHistory.push({
                    authorityName: result.fromUsername,
                    info: result.info,
                    fromTimestamp: Number(result.fromTimestamp),
                    toTimestamp: Number(result.toTimestamp),
                    expiresAt: Number(result.expiresAt),
                });
            }
            setAllAccessHistoryData(allAccessHistory);
        } catch (err) {
            toast.error(extractWeb3Error(err, "Failed to load access history"));
        } finally {
            props.setLoading(false);
        }
    };

    const approveRequest = async (data, selectedItems, durationSeconds) => {
        props.setLoading(true);
        try {
            const info = authorityInfo || await loginData.KYCContract.getAuthorityInfo(data.authorityName);
            if (!info.encryptionPublicKey) {
                throw new Error("Authority has no public encryption key registered");
            }

            const accessLookup = {};
            selectedItems.forEach((item) => {
                accessLookup[item.documentType] = item.accessType;
            });

            const sharedDocuments = documentsData
                .filter((doc) => accessLookup[doc.documentType])
                .map((doc) => ({
                    ...doc,
                    accessType: accessLookup[doc.documentType],
                }));

            const wrappedShare = encryptJsonForRecipient(
                { customerUsername: loginData.username, documents: sharedDocuments },
                info.encryptionPublicKey,
                loginData.keyPair
            );
            const shareCid = await uploadJSON(wrappedShare);

            const receipt = await sendContractTx(
                loginData.KYCContract,
                'approveRequest',
                [data.authorityName, loginData.username, shareCid, durationSeconds]
            );
            if (receipt) {
                toast.success("Request approved & encrypted share package sent!");
                getAllRequests();
                getAccessHistory();
            } else {
                toast.error("Error while approving Request");
            }
        } catch (err) {
            toast.error(extractWeb3Error(err, "Error while approving Request"));
        } finally {
            props.setLoading(false);
        }
    };

    const rejectRequest = async (data) => {
        props.setLoading(true);
        try {
            const receipt = await sendContractTx(
                loginData.KYCContract,
                'rejectRequest',
                [data.authorityName, loginData.username]
            );
            if (receipt) {
                getAllRequests();
                getAccessHistory();
                toast.success("Request rejected successfully!");
            } else {
                toast.error("Error while rejecting Request");
            }
        } catch (err) {
            toast.error(extractWeb3Error(err, "Error while rejecting Request"));
        } finally {
            props.setLoading(false);
        }
    };

    const closeRequest = async (data) => {
        props.setLoading(true);
        try {
            const receipt = await sendContractTx(
                loginData.KYCContract,
                'closeAccess',
                [data.authorityName, loginData.username]
            );
            if (receipt) {
                getAllRequests();
                getAccessHistory();
                toast.success("Access closed successfully!");
            } else {
                toast.error("Unable to close access. Please try again.");
            }
        } catch (err) {
            toast.error(extractWeb3Error(err, "Error while closing access"));
        } finally {
            props.setLoading(false);
        }
    };

    if (!loginData.isConnected || !loginData.username) {
        return <Navigate to="/" replace />;
    }

    return (
        <Container className="py-2">
            <SelectDocumentModal
                modalshow={modalShow}
                onhide={() => setModalShow(false)}
                documentsdata={documentsData}
                accessrequestdata={accessRequestData}
                authorityinfo={authorityInfo}
                approverequest={approveRequest}
            />
            <DocumentPreviewModal
                show={showDocumentURL !== ""}
                onHide={closeDocumentPreview}
                url={showDocumentURL}
                title={previewMeta.title}
                subtitle={previewMeta.subtitle}
                isDownloadable={true}
            />
            <Row className="g-4" style={{ minHeight: "calc(100vh - 210px)" }}>
                <Col lg={3}>
                    <div className="kyc-sidebar">
                        <div className="kyc-sidebar-title">Customer Menu</div>
                        <Button className={`kyc-menu-btn ${selectedNavigation === "dashboard" ? "active" : ""}`} onClick={() => setSelectedNavigation("dashboard")}>
                            <DashboardIcon size={18} />
                            <span>Dashboard</span>
                        </Button>
                        <Button className={`kyc-menu-btn ${selectedNavigation === "mydocuments" ? "active" : ""}`} onClick={() => setSelectedNavigation("mydocuments")}>
                            <DocumentIcon size={18} />
                            <span>My Documents</span>
                        </Button>
                        <Button className={`kyc-menu-btn ${selectedNavigation === "allaccessrequest" ? "active" : ""}`} onClick={() => setSelectedNavigation("allaccessrequest")}>
                            <RequestAccessIcon size={18} />
                            <span>All Access Request</span>
                        </Button>
                        <Button className={`kyc-menu-btn ${selectedNavigation === "accesshistory" ? "active" : ""}`} onClick={() => setSelectedNavigation("accesshistory")}>
                            <ClockHistoryIcon size={18} />
                            <span>Access History</span>
                        </Button>
                        <Button className={`kyc-menu-btn ${selectedNavigation === "addnewrecord" ? "active" : ""}`} onClick={() => setSelectedNavigation("addnewrecord")}>
                            <PlusIcon size={18} />
                            <span>Add New Record</span>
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
                                        Enterprise privacy-preserving KYC authentication on blockchain.
                                    </p>
                                </div>
                                <Row className="g-4 mt-1">
                                    <Col md={4}>
                                        <button type="button" className="kpi-card" onClick={() => setSelectedNavigation("mydocuments")}>
                                            <div className="kpi-card-header">
                                                <span className="kpi-icon-box"><DocumentIcon size={18} /></span>
                                                <span>My Documents</span>
                                            </div>
                                            <div className="kpi-ring">{documentsData.length}</div>
                                        </button>
                                    </Col>
                                    <Col md={4}>
                                        <button type="button" className="kpi-card" onClick={() => { setSelectedNavigation("allaccessrequest"); setAllAccessRequestSelectedTab("requested"); }}>
                                            <div className="kpi-card-header">
                                                <span className="kpi-icon-box"><ClockHistoryIcon size={18} /></span>
                                                <span>Pending Requests</span>
                                            </div>
                                            <div className="kpi-ring">{allPendingRequestCount}</div>
                                        </button>
                                    </Col>
                                    <Col md={4}>
                                        <button type="button" className="kpi-card" onClick={() => { setSelectedNavigation("allaccessrequest"); setAllAccessRequestSelectedTab("approved"); }}>
                                            <div className="kpi-card-header">
                                                <span className="kpi-icon-box"><KeyIcon size={18} /></span>
                                                <span>Access Allowed</span>
                                            </div>
                                            <div className="kpi-ring">{allAccessAllowedCount}</div>
                                        </button>
                                    </Col>
                                </Row>
                            </>
                        )}

                        {selectedNavigation === "mydocuments" && (
                            <div className="glass-panel">
                                <div className="page-heading mb-3">
                                    <h2>My Documents</h2>
                                    <span>All your encrypted KYC documents</span>
                                </div>
                                {documentsData.length > 0 && (
                                    <Row className="mb-3 align-items-center">
                                        <Col md={4}><strong>Issuer for Verification:</strong></Col>
                                        <Col md={8}>
                                            {issuers.length > 0 ? (
                                                <Form.Select
                                                    value={selectedIssuerAddress}
                                                    onChange={(e) => setSelectedIssuerAddress(e.target.value)}
                                                >
                                                    {issuers.map((iss) => (
                                                        <option key={iss.issuerAddress} value={iss.issuerAddress}>
                                                            {iss.issuerAddress}
                                                        </option>
                                                    ))}
                                                </Form.Select>
                                            ) : (
                                                <span className="text-muted">No issuer encryption keys registered yet.</span>
                                            )}
                                        </Col>
                                    </Row>
                                )}
                                <Row>
                                    <Col>
                                        {documentsData.length > 0 ? (
                                            <Table striped bordered hover responsive>
                                                <thead>
                                                    <tr>
                                                        <th>#</th>
                                                        <th>Document Type</th>
                                                        <th>Name on Document</th>
                                                        <th>Document ID</th>
                                                        <th>Verification</th>
                                                        <th>Expires At</th>
                                                        <th>Document SHA-256</th>
                                                        <th>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {documentsData.map((data, key) => {
                                                        const att = data.docHash ? attestations[data.docHash] : null;
                                                        const reqStatus = data.docHash ? verificationStatuses[data.docHash.toLowerCase()] : undefined;
                                                        const statusInfo = getDocumentStatusInfo(att, reqStatus);
                                                        const expiry = formatExpirationDate(att);
                                                        return (
                                                            <tr key={key}>
                                                                <td>{key + 1}</td>
                                                                <td>{data.documentType}</td>
                                                                <td style={{ wordBreak: "break-all" }}>{data.nameOnDocument}</td>
                                                                <td>{data.documentId}</td>
                                                                <td>
                                                                    <Badge bg={statusInfo.bg} text={statusInfo.text}>{statusInfo.label}</Badge>
                                                                </td>
                                                                <td>
                                                                    <span className={expiry.isExpired ? "text-danger fw-semibold" : ""}>
                                                                        {expiry.text}
                                                                    </span>
                                                                    {expiry.isExpired && (
                                                                        <div className="text-warning small">Expired</div>
                                                                    )}
                                                                </td>
                                                                <td style={{ wordBreak: "break-all", fontSize: "12px" }}>{data.docHash || data.ipfsCid}</td>
                                                                <td className="d-flex gap-1 flex-wrap align-items-center">
                                                                    <Button size="sm" variant="secondary" onClick={() => showDocument(data)}>Show</Button>
                                                                    {att && att.isValid ? null : reqStatus === 1 ? (
                                                                        <Badge bg="info" text="dark" className="py-2 px-2">

                                                                        </Badge>
                                                                    ) : issuers.length > 0 && (
                                                                        <Button size="sm" variant="primary" onClick={() => requestDocumentVerification(data)}>
                                                                            Request Verification
                                                                        </Button>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </Table>
                                        ) : <span className="color-red">No data found</span>}
                                    </Col>
                                </Row>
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
                                    <Tab eventKey="requested" title="Requested">
                                        <Table striped bordered hover responsive>
                                            <thead>
                                                <tr>
                                                    <th>#</th>
                                                    <th>Authority Name</th>
                                                    <th>Info</th>
                                                    <th>Status</th>
                                                    <th>Timestamp</th>
                                                    <th>Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {allRequestData.filter((d) => d.status === 1).map((data, key) => (
                                                    <tr key={data.authorityName}>
                                                        <td>{key + 1}</td>
                                                        <td>{data.authorityName}</td>
                                                        <td>{data.info}</td>
                                                        <td>Requested</td>
                                                        <td>{new Date(data.timestamp * 1000).toLocaleString()}</td>
                                                        <td className="d-flex gap-2">
                                                            <Button size="sm" variant="success" onClick={() => openApproveModal(data)}>Approve</Button>
                                                            <Button size="sm" variant="danger" onClick={() => rejectRequest(data)}>Reject</Button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </Table>
                                    </Tab>
                                    <Tab eventKey="approved" title="Approved">
                                        <Table striped bordered hover responsive>
                                            <thead>
                                                <tr>
                                                    <th>#</th>
                                                    <th>Authority Name</th>
                                                    <th>Info</th>
                                                    <th>Expires At</th>
                                                    <th>Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {allRequestData.filter((d) => d.status === 2).map((data, key) => (
                                                    <tr key={data.authorityName}>
                                                        <td>{key + 1}</td>
                                                        <td>{data.authorityName}</td>
                                                        <td>{data.info}</td>
                                                        <td>{data.expiresAt ? new Date(data.expiresAt * 1000).toLocaleString() : "-"}</td>
                                                        <td>
                                                            <Button size="sm" variant="danger" onClick={() => closeRequest(data)}>Close Access</Button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </Table>
                                    </Tab>
                                    <Tab eventKey="rejected" title="Rejected">
                                        <Table striped bordered hover responsive>
                                            <thead>
                                                <tr>
                                                    <th>#</th>
                                                    <th>Authority Name</th>
                                                    <th>Info</th>
                                                    <th>Timestamp</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {allRequestData.filter((d) => d.status === -1).map((data, key) => (
                                                    <tr key={data.authorityName}>
                                                        <td>{key + 1}</td>
                                                        <td>{data.authorityName}</td>
                                                        <td>{data.info}</td>
                                                        <td>{new Date(data.timestamp * 1000).toLocaleString()}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </Table>
                                    </Tab>
                                    <Tab eventKey="closed" title="Closed">
                                        <Table striped bordered hover responsive>
                                            <thead>
                                                <tr>
                                                    <th>#</th>
                                                    <th>Authority Name</th>
                                                    <th>Info</th>
                                                    <th>Timestamp</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {allRequestData.filter((d) => d.status === 3).map((data, key) => (
                                                    <tr key={data.authorityName}>
                                                        <td>{key + 1}</td>
                                                        <td>{data.authorityName}</td>
                                                        <td>{data.info}</td>
                                                        <td>{new Date(data.timestamp * 1000).toLocaleString()}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </Table>
                                    </Tab>
                                </Tabs>
                            </div>
                        )}

                        {selectedNavigation === "accesshistory" && (
                            <div className="glass-panel">
                                <div className="page-heading mb-3">
                                    <h2>Access History</h2>
                                    <span>Audit trail of authorities granted access and consent duration.</span>
                                </div>
                                {allAccessHistoryData.length > 0 ? (
                                    <Table striped bordered hover responsive>
                                        <thead>
                                            <tr>
                                                <th>#</th>
                                                <th>Authority Name</th>
                                                <th>Info</th>
                                                <th>From</th>
                                                <th>Expires At</th>
                                                <th>Closed At</th>
                                                <th>Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {allAccessHistoryData.map((data, key) => (
                                                <tr key={key}>
                                                    <td>{key + 1}</td>
                                                    <td>{data.authorityName}</td>
                                                    <td>{data.info}</td>
                                                    <td>{new Date(data.fromTimestamp * 1000).toLocaleString()}</td>
                                                    <td>{data.expiresAt ? new Date(data.expiresAt * 1000).toLocaleString() : "-"}</td>
                                                    <td>{data.toTimestamp === 0 ? "-" : new Date(data.toTimestamp * 1000).toLocaleString()}</td>
                                                    <td>
                                                        {data.toTimestamp === 0 && (
                                                            <Button variant="danger" size="sm" onClick={() => closeRequest(data)}>Close Access</Button>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </Table>
                                ) : <span className="color-red">No data found</span>}
                            </div>
                        )}

                        {selectedNavigation === "addnewrecord" && (
                            <AddNewRecord
                                documentsData={documentsData}
                                setDocumentsData={setDocumentsData}
                                attestations={attestations}
                                verificationStatuses={verificationStatuses}
                                setLoading={props.setLoading}
                                loading={props.loading}
                            />
                        )}
                    </div>
                </Col>
            </Row>
        </Container>
    );
};

export default Home;
