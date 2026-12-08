import React, { useContext, useEffect, useState } from "react";
import { Row, Col, Container, Button, Table, Dropdown, DropdownButton, Form, Tooltip, Badge, Collapse } from 'react-bootstrap';
import { getDocumentStatusInfo, formatExpirationDate } from "../../utils/documentStatus";
import { toast } from "react-toastify";

import { uploadJSON, unpinCid } from "../../components/ipfs";

import { LoginContext } from "../LoginContext";
import { encryptFileBytes, encryptJsonForRecipient } from '../../components/Encryption/file';
import { extractWeb3Error, sendContractTx } from '../../components/web3Connect';

const AddNewRecord = (props) => {

    const [selectedDocumentTypeText, setSelectedDocumentTypeText] = useState(false);
    const [fileDataBuffer, setFileDataBuffer] = useState(null);
    const [isDocsOpen, setIsDocsOpen] = useState(false);
    const [loginData, setLoginData] = useContext(LoginContext);

    useEffect(() => {

    }, [])

    //to update document type selected
    //whether it adhar, pan, etc
    const documentTypeUpadated = (e) => {
        // console.log(e.target.value);
        if (e.target.value == "other")
            setSelectedDocumentTypeText(true);
        else if (selectedDocumentTypeText)
            setSelectedDocumentTypeText(false);
    }

    //convert image to base64 string
    function handleFileSelect(evt) {
        // console.log(evt);
        if (evt.target.files[0]) {
            evt.preventDefault();
            // console.log(URL.createObjectURL(evt.target.files[0]));

            const reader = new FileReader();
            reader.readAsArrayBuffer(evt.target.files[0])
            reader.addEventListener("load", () => {
                setFileDataBuffer(reader.result)
            })
        }
    }

    const ipfsUploadCall = async () => {
        const selectedFile = document.getElementById('documentFile')?.files?.[0];
        const { docHash, dekBase64, encryptedEnvelope } = await encryptFileBytes(fileDataBuffer, {
            fileName: selectedFile?.name || 'document.pdf',
            mimeType: selectedFile?.type || 'application/pdf',
        });
        const ipfsCid = await uploadJSON(encryptedEnvelope);
        return { ipfsCid, dekBase64, docHash };
    }

    const handleSubmit = async (event) => {
        event.preventDefault();
        props.setLoading(true);
        const docTypeValue = event.target.documentType.value == "other"
            ? event.target.documentTypeText.value
            : event.target.documentType.value;
        const alreadyExist = props.documentsData.some(element => element.documentType === docTypeValue);
        if (alreadyExist) {
            console.log("Please select unique document type");
            toast.error("Please select unique document type");
            props.setLoading(false);
            return;
        }
        if (!fileDataBuffer) {
            toast.error("Please select a valid document file");
            props.setLoading(false);
            return;
        }

        try {
            const { ipfsCid, dekBase64, docHash } = await ipfsUploadCall();
            var formData = {
                "nameOnDocument": event.target.nameOnDocument.value,
                "documentId": event.target.documentId.value,
                "documentType": docTypeValue,
                "fileName": event.target.documentFile.files[0].name,
                "fileType": event.target.documentFile.files[0].type,
                "ipfsCid": ipfsCid,
                "dekBase64": dekBase64,
                "docHash": docHash
            }
            var _allDocumentsData = [...props.documentsData];
            _allDocumentsData.push(formData);
            props.setDocumentsData(_allDocumentsData);
            toast.success("Document encrypted & staged. Click 'Update All Data' to save on-chain.");
        } catch (err) {
            toast.error(extractWeb3Error(err, "Failed to encrypt or upload document"));
            console.error(err);
        } finally {
            props.setLoading(false);
        }
    }

    const saveAllObjectData = async () => {
        if (!loginData.isConnected || !loginData.KYCContract || !loginData.keyPair) {
            toast.error("Please connect metamask and derive your encryption key first");
            return;
        }
        props.setLoading(true);
        try {
            const encryptedPackage = encryptJsonForRecipient(
                props.documentsData,
                loginData.keyPair.publicKeyBase64,
                loginData.keyPair
            );
            const packageCid = await uploadJSON(encryptedPackage);
            const receipt = await sendContractTx(
                loginData.KYCContract,
                'updateCustomerData',
                [loginData.username, packageCid]
            );
            if (receipt) {
                toast.success("All encrypted data updated on-chain!");
            } else {
                toast.error("Error while updating Data");
            }
        } catch (err) {
            toast.error(extractWeb3Error(err, "Error while updating Data"));
            console.log(err.message);
        } finally {
            props.setLoading(false);
        }
    }

    const deleteObject = async (key) => {
        props.setLoading(true);
        try {
            const target = props.documentsData[key];
            if (target?.ipfsCid) {
                await unpinCid(target.ipfsCid).catch(() => {});
            }
            const arr = [...props.documentsData];
            arr.splice(key, 1);
            props.setDocumentsData(arr);
        } finally {
            props.setLoading(false);
        }
    }

    const attestations = props.attestations || {};
    const verificationStatuses = props.verificationStatuses || {};

    return (<div className="glass-panel">
        <div className="d-flex justify-content-between align-items-start flex-wrap gap-3 mb-3">
            <div className="page-heading mb-0">
                <h2>Add New Record</h2>
                <span>Encrypt documents locally with AES-256-GCM before storing on IPFS</span>
            </div>
            <Button className="btn-glow-primary" onClick={() => saveAllObjectData()}>Update All Data</Button>
        </div>
        {props.documentsData.length > 0 ?
            <div className="mb-4 rounded border" style={{ background: "rgba(10, 22, 46, 0.55)", borderColor: "rgba(99, 155, 255, 0.24)" }}>
                <div
                    className="d-flex justify-content-between align-items-center p-3"
                    style={{ cursor: "pointer" }}
                    onClick={() => setIsDocsOpen((prev) => !prev)}
                >
                    <div>
                        <strong className="text-white">Saved / Staged Documents ({props.documentsData.length})</strong>
                        <div className="text-muted small">
                            Check verification and expiration dates to delete &amp; re-upload or request re-verification
                        </div>
                    </div>
                    <Button
                        size="sm"
                        variant="outline-info"
                        type="button"
                        aria-expanded={isDocsOpen}
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsDocsOpen((prev) => !prev);
                        }}
                    >
                        {isDocsOpen ? "Hide Documents" : "Show Documents"}
                    </Button>
                </div>
                <Collapse in={isDocsOpen}>
                    <div className="px-3 pb-3">
                        <Table striped bordered hover responsive className="mb-0">
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Document Type</th>
                                    <th>Name on Document</th>
                                    <th>Document ID</th>
                                    <th>Verification</th>
                                    <th>Expires At</th>
                                    <th>IPFS CID (Encrypted)</th>
                                    <th>Document SHA-256 Hash</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {props.documentsData.map((data, key) => {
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
                                            <td style={{ wordBreak: "break-all" }}>{data.ipfsCid}</td>
                                            <td style={{ wordBreak: "break-all", fontSize: "12px" }}>{data.docHash}</td>
                                            <td>
                                                <Button variant="danger" size="sm" onClick={() => deleteObject(key)}>Delete</Button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </Table>
                    </div>
                </Collapse>
            </div>
            : <p className="text-muted">No documents staged yet.</p>}

        <div className="p-3 rounded border" style={{ background: "rgba(10, 20, 42, 0.68)", borderColor: "rgba(99, 155, 255, 0.24)" }}>
            <h4 className="text-white mb-3">Add Document</h4>

            <Form className="deal-form" onSubmit={handleSubmit}>

                <Row>
                    <Col md="6">
                        <Form.Group className="mb-3" controlId="formDocumentType">
                            <Form.Label>Select Document Type</Form.Label><span className="color-red">*</span>
                            <br /><Form.Text className="text-muted">Must be unique for each document</Form.Text>
                        </Form.Group>
                    </Col>
                    <Col md="6">
                        <Form.Group className="mb-3" controlId="formDocumentType">
                            <Form.Select id="documentType" onChange={documentTypeUpadated} required>
                                <option value=''>-</option>
                                <option value='adhar'>Adhar (UID)</option>
                                <option value='pancard'>Pan Card</option>
                                <option value='drivinglicense'>Driving License</option>
                                <option value='voterid'>Voter Id</option>
                                <option value='passport'>Passport</option>
                                <option value='other'>Other</option>
                            </Form.Select>
                            {selectedDocumentTypeText ?
                                <Form.Control type="text" id="documentTypeText" className="mt-2" placeholder="Enter custom document type" required /> :
                                <></>
                            }
                        </Form.Group>
                    </Col>
                </Row>

                <Row>
                    <Col md="6">
                        <Form.Group className="mb-3" controlId="formNameOnDocument">
                            <Form.Label>Your Name</Form.Label><span className="color-red">*</span><br />
                            <Form.Text className="text-muted">As written on document</Form.Text>
                        </Form.Group>
                    </Col>
                    <Col md="6">
                        <Form.Group className="mb-3" controlId="formNameOnDocument">
                            <Form.Control type="text" id="nameOnDocument" placeholder="Full name" required />
                        </Form.Group>
                    </Col>
                </Row>
                <Row>
                    <Col md="6">
                        <Form.Group className="mb-3" controlId="formDocumentId">
                            <Form.Label>Document ID</Form.Label><span className="color-red">*</span>
                        </Form.Group>
                    </Col>
                    <Col md="6">
                        <Form.Group className="mb-3" controlId="formDocumentId">
                            <Form.Control type="text" id="documentId" placeholder="Document number" required />
                        </Form.Group>
                    </Col>
                </Row>
                <Row>
                    <Col>
                        <Form.Group className="mb-3" controlId="formDocumentFile">
                            <Form.Label>PDF Document</Form.Label><span className="color-red">*</span>
                            <Form.Control type="file" id="documentFile"
                                onChange={handleFileSelect}
                                accept=".pdf"
                                required />
                        </Form.Group>
                    </Col>
                </Row>

                <Row className="mt-2">
                    <Col className="text-align-center">
                        <Button className="btn-glow-primary" type="submit">Encrypt &amp; Add Document</Button>
                    </Col>
                </Row>
            </Form>
        </div>

    </div>)
}

export default AddNewRecord;