/**
 * Derives display metadata for a document's on-chain attestation and request status.
 * @param {object|null|undefined} att On-chain attestation record.
 * @param {number|undefined} reqStatus Verification request status (1 = pending, 2 = verified, -1 = rejected).
 */
export function getDocumentStatusInfo(att, reqStatus) {
    const isExpired = Boolean(
        att && !att.revoked && !att.isValid && (att.issuedAt > 0 || (att.expiresAt > 0 && Date.now() / 1000 > att.expiresAt))
    );

    if (att && att.isValid) {
        return {
            bg: "success",
            label: `Verified by ${att.issuer.slice(0, 8)}...`,
            isExpired: false,
            isVerified: true,
        };
    }
    if (att && att.revoked) {
        return { bg: "danger", label: "Revoked", isExpired: false, isVerified: false };
    }
    if (reqStatus === 1) {
        return {
            bg: "warning",
            text: "dark",
            label: "In Verification Process",
            isExpired,
            isVerified: false,
        };
    }
    if (isExpired) {
        return { bg: "danger", label: "Expired", isExpired: true, isVerified: false };
    }
    if (reqStatus === -1) {
        return { bg: "danger", label: "Rejected", isExpired: false, isVerified: false };
    }
    return { bg: "secondary", label: "Self-Uploaded", isExpired: false, isVerified: false };
}

/**
 * Formats an attestation's expiration timestamp for table display.
 * @param {object|null|undefined} att On-chain attestation record.
 */
export function formatExpirationDate(att) {
    if (!att) {
        return { text: "-", isExpired: false };
    }
    if (att.expiresAt > 0) {
        const isExpired = !att.revoked && !att.isValid;
        return {
            text: new Date(att.expiresAt * 1000).toLocaleString(),
            isExpired,
        };
    }
    if (att.issuedAt > 0) {
        return { text: "No Expiry", isExpired: false };
    }
    return { text: "-", isExpired: false };
}
