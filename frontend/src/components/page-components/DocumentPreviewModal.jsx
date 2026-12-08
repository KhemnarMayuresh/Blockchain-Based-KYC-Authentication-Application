import React, { useMemo } from "react";
import { Button, Modal } from "react-bootstrap";
import PdfViewer from "./PdfViewer";

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildWatermarkSvgUrl(text) {
  if (!text) {
    return "";
  }
  const safeText = escapeXml(text);
  const tileWidth = Math.max(320, text.length * 11 + 80);
  const tileHeight = 200;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${tileWidth}" height="${tileHeight}">
    <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle"
      transform="rotate(-28 ${tileWidth / 2} ${tileHeight / 2})"
      font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="700"
      fill="rgba(15, 23, 42, 0.24)" stroke="rgba(255, 255, 255, 0.35)" stroke-width="0.8">
      ${safeText}
    </text>
  </svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

function DocumentPreviewModal({
  show,
  onHide,
  url,
  title = "Document Preview",
  subtitle = "",
  isDownloadable = true,
  watermarkText = "",
}) {
  const watermarkBg = useMemo(() => buildWatermarkSvgUrl(watermarkText), [watermarkText]);

  return (
    <Modal show={show} onHide={onHide} size="xl" centered className="kyc-modal">
      <Modal.Header
        closeButton
        closeVariant="white"
        style={{ borderBottom: "1px solid rgba(165, 198, 255, 0.2)" }}
      >
        <div>
          <Modal.Title className="fs-5 fw-semibold text-white">{title}</Modal.Title>
          {subtitle && (
            <div className="text-muted" style={{ fontSize: "0.85rem" }}>
              {subtitle}
            </div>
          )}
        </div>
      </Modal.Header>
      <Modal.Body style={{ padding: "1.25rem" }}>
        {url ? (
          isDownloadable ? (
            <div style={{ position: "relative", borderRadius: "10px", overflow: "hidden" }}>
              <embed
                src={url}
                width="100%"
                height="620px"
                style={{
                  display: "block",
                  borderRadius: "10px",
                  border: "1px solid rgba(56, 189, 248, 0.3)",
                  background: "#070f22",
                }}
              />
              {watermarkBg && (
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    inset: 0,
                    pointerEvents: "none",
                    userSelect: "none",
                    zIndex: 10,
                    backgroundImage: watermarkBg,
                    backgroundRepeat: "repeat",
                  }}
                />
              )}
            </div>
          ) : (
            <PdfViewer pdf={url} watermarkText={watermarkText} />
          )
        ) : null}
      </Modal.Body>
      <Modal.Footer style={{ borderTop: "1px solid rgba(165, 198, 255, 0.2)" }}>
        <Button variant="secondary" size="sm" onClick={onHide}>
          Close
        </Button>
      </Modal.Footer>
    </Modal>
  );
}

export default DocumentPreviewModal;
