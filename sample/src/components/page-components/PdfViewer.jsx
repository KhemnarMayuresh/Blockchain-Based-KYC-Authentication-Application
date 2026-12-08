import React, { useEffect, useRef, useState } from "react";
import { Button } from "react-bootstrap";
import { Document, Page, pdfjs } from "react-pdf";
import "./PdfViewer.css";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

function drawWatermarkOnCanvas(canvas, text) {
  if (!canvas || !text) {
    return;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }

  ctx.save();
  const fontSize = Math.max(16, Math.round(canvas.width / 26));
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const metrics = ctx.measureText(text);
  const stepX = Math.max(metrics.width + fontSize * 3, canvas.width * 0.48);
  const stepY = Math.max(fontSize * 5.5, canvas.height * 0.22);
  const diagonal = Math.hypot(canvas.width, canvas.height);

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((-30 * Math.PI) / 180);

  for (let y = -diagonal; y <= diagonal; y += stepY) {
    const rowOffset = Math.round(y / stepY) % 2 === 0 ? 0 : stepX / 2;
    for (let x = -diagonal; x <= diagonal; x += stepX) {
      ctx.lineWidth = Math.max(2, Math.round(fontSize / 10));
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.strokeText(text, x + rowOffset, y);
      ctx.fillStyle = "rgba(15, 23, 42, 0.26)";
      ctx.fillText(text, x + rowOffset, y);
    }
  }
  ctx.restore();
}

const PdfViewer = ({ pdf, watermarkText = "" }) => {
  const [numPages, setNumPages] = useState(null);
  const [pageNumber, setPageNumber] = useState(1);
  const canvasRef = useRef(null);

  useEffect(() => {
    setPageNumber(1);
    setNumPages(null);
  }, [pdf]);

  const onDocumentLoadSuccess = ({ numPages: totalPages }) => {
    setNumPages(totalPages);
    setPageNumber(1);
  };

  const handlePageRenderSuccess = () => {
    drawWatermarkOnCanvas(canvasRef.current, watermarkText);
  };

  const nextPage = () => {
    if (numPages && pageNumber < numPages) {
      setPageNumber((p) => p + 1);
    }
  };

  const prevPage = () => {
    if (pageNumber > 1) {
      setPageNumber((p) => p - 1);
    }
  };

  return (
    <div className="pdf-view-box">
      <div className="controls d-flex justify-content-center align-items-center gap-3">
        <Button
          variant="outline-info"
          size="sm"
          type="button"
          onClick={prevPage}
          disabled={pageNumber <= 1}
        >
          Prev
        </Button>
        <span className="text-light small fw-semibold">
          Page {pageNumber} of {numPages || "-"}
        </span>
        <Button
          variant="outline-info"
          size="sm"
          type="button"
          onClick={nextPage}
          disabled={!numPages || pageNumber >= numPages}
        >
          Next
        </Button>
      </div>

      <div className="pdf-canvas-scroll">
        <Document
          file={pdf}
          onLoadSuccess={onDocumentLoadSuccess}
          onContextMenu={(e) => e.preventDefault()}
          className="pdf-container"
        >
          <Page
            key={`${pageNumber}-${watermarkText}`}
            pageNumber={pageNumber}
            canvasRef={canvasRef}
            renderTextLayer={false}
            renderAnnotationLayer={false}
            onRenderSuccess={handlePageRenderSuccess}
          />
        </Document>
      </div>
    </div>
  );
};

export default PdfViewer;
