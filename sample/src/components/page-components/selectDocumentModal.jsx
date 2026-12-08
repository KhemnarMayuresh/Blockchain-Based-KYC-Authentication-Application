import React, { useEffect, useState } from "react";
import { Badge, Button, Form, Modal, Row, Table } from "react-bootstrap";
import { toast } from "react-toastify";

function SelectDocumentModal(props) {
  const [selectedDocs, setSelectedDocs] = useState({});
  const [accessTypes, setAccessTypes] = useState({});
  const [durationDays, setDurationDays] = useState(30);

  useEffect(() => {
    if (props.modalshow) {
      const defaults = {};
      (props.documentsdata || []).forEach((doc) => {
        defaults[doc.documentType] = "View";
      });
      setSelectedDocs({});
      setAccessTypes(defaults);
      setDurationDays(30);
    }
  }, [props.modalshow, props.documentsdata]);

  const toggleDoc = (docType) => {
    setSelectedDocs((prev) => ({ ...prev, [docType]: !prev[docType] }));
  };

  const setAccessType = (docType, type) => {
    setAccessTypes((prev) => ({ ...prev, [docType]: type }));
  };

  const createAccessSelection = () => {
    const selectedItems = (props.documentsdata || [])
      .filter((doc) => selectedDocs[doc.documentType])
      .map((doc) => ({
        documentType: doc.documentType,
        accessType: accessTypes[doc.documentType] || "View",
      }));

    if (selectedItems.length === 0) {
      toast.error("Please select documents first");
      return;
    }

    const durationSeconds = Number(durationDays) * 24 * 60 * 60;
    props.approverequest(props.accessrequestdata, selectedItems, durationSeconds);
    props.onhide();
  };

  const authInfo = props.authorityinfo;

  return (
    <Modal show={props.modalshow} onHide={props.onhide} className="popup-lg kyc-modal" centered>
      <Modal.Body style={{ padding: '0px' }}>
        <div className="popup-box">
          <div className="closed">
            <button
              type="button"
              style={{ border: 'none', background: 'transparent', color: '#cbd5e1' }}
              onClick={props.onhide}
            >
              <span style={{ fontSize: '25px' }}>×</span>
            </button>
          </div>

          <div className="popup-data">
            <div className="popup-header">
              <h3>Select Documents &amp; Consent TTL</h3>
            </div>
            <div className="popup-body">
              {authInfo && (
                <div className="mb-3 p-2 border rounded" style={{ fontSize: '13px', background: 'rgba(8, 17, 36, 0.72)', borderColor: 'rgba(99, 155, 255, 0.25)' }}>
                  <div>
                    <strong>Authority:</strong> {props.accessrequestdata?.authorityName}{' '}
                    {authInfo.isVerified ? (
                      <Badge bg="success">Verified Authority</Badge>
                    ) : (
                      <Badge bg="warning" text="dark">Unverified</Badge>
                    )}
                  </div>
                  <div style={{ wordBreak: 'break-all' }}><strong>Wallet:</strong> {authInfo.userWalletAddress}</div>
                  <div style={{ wordBreak: 'break-all' }}><strong>Metadata:</strong> {authInfo.metadataURI}</div>
                </div>
              )}
              <Row>
                <p>Select only the documents to wrap &amp; share with this authority's public key:</p>
                <Table striped bordered hover>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Document Type</th>
                      <th>Select</th>
                      <th>Access type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(props.documentsdata || []).map((data, key) => (
                      <tr key={data.documentType || key}>
                        <td>{key + 1}</td>
                        <td>{data.documentType}</td>
                        <td className="text-align-center">
                          <input
                            type="checkbox"
                            checked={!!selectedDocs[data.documentType]}
                            onChange={() => toggleDoc(data.documentType)}
                          />
                        </td>
                        <td>
                          <label>
                            <input
                              type="radio"
                              name={`accessType-${key}`}
                              value="View"
                              checked={(accessTypes[data.documentType] || "View") === "View"}
                              onChange={() => setAccessType(data.documentType, "View")}
                            />{" "}
                            View
                          </label>{" "}
                          &ensp;
                          <label>
                            <input
                              type="radio"
                              name={`accessType-${key}`}
                              value="Download"
                              checked={accessTypes[data.documentType] === "Download"}
                              onChange={() => setAccessType(data.documentType, "Download")}
                            />{" "}
                            Download
                          </label>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>

                <Form.Group className="mb-3">
                  <Form.Label><strong>Access Expiry (TTL)</strong></Form.Label>
                  <Form.Select
                    value={durationDays}
                    onChange={(e) => setDurationDays(Number(e.target.value))}
                  >
                    <option value={1}>1 Day</option>
                    <option value={7}>7 Days</option>
                    <option value={30}>30 Days</option>
                    <option value={90}>90 Days</option>
                    <option value={365}>365 Days</option>
                  </Form.Select>
                </Form.Group>

                <Button className="btn-glow-primary" onClick={createAccessSelection}>Approve &amp; Share Encrypted</Button>
              </Row>
            </div>
            <div className="footer-popup">
              <p>Only selected documents and their AES keys will be wrapped for this authority's public key.</p>
            </div>
          </div>
        </div>
      </Modal.Body>
    </Modal>
  );
}

export default SelectDocumentModal;
