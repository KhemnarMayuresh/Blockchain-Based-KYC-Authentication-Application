// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";

/// @title Enterprise KYC Contract with Role-Based Governance, Consent TTL, Verification Queue & Attestations
/// @author Mayuresh Khemnar
/// @notice Stores encrypted document references, enforces consent TTL, manages issuer verification queues, and verifies attestations.
/// @custom:security-contact mayuresh.tas@gmail.com
contract KYCContract is AccessControl, Pausable {

    bytes32 public constant REGISTRAR_ROLE = keccak256("REGISTRAR_ROLE");
    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");

    uint256 public constant MAX_CONSENT_DURATION = 365 days;

    struct Customer {
        string documentPackageHash;
        string encryptionPublicKey;
        address userWalletAddress;
    }

    mapping(string => Customer) private allCustomers;

    struct Authority {
        address userWalletAddress;
        string encryptionPublicKey;
        string metadataURI;
        bool isVerified;
        uint256 registeredAt;
    }

    mapping(string => Authority) private allAuthorities;
    string[] private authorityUsernames;

    struct Request {
        uint256 timestamp;
        uint256 expiresAt;
        string documentsAllowed;
        string info;
        int8 status;
    }

    // Authority => Customer => Request Data
    mapping(string => mapping(string => Request)) private allRequestsData;

    // Customer => array of authority usernames
    mapping(string => string[]) private allCustomersRequest;
    mapping(string => mapping(string => bool)) private allCustomersRequestPresent;

    // Authority => array of customer usernames
    mapping(string => string[]) private allAuthoritiesRequest;
    mapping(string => mapping(string => bool)) private allAuthoritiesRequestPresent;

    struct History {
        string fromUsername;
        uint256 fromTimestamp;
        uint256 toTimestamp;
        uint256 expiresAt;
        string info;
        string documentsAllowed;
    }

    mapping(string => History[]) private accessHistory;

    struct Attestation {
        address issuer;
        string docType;
        uint256 issuedAt;
        uint256 expiresAt;
        bool revoked;
    }

    // Customer username => SHA-256 document hash => Attestation
    mapping(string => mapping(bytes32 => Attestation)) private documentAttestations;

    // Issuer encryption key registry & document verification queue
    mapping(address => string) private issuerEncryptionKeys;
    address[] private issuerAddresses;
    mapping(address => bool) private issuerRegistered;

    struct VerificationRequest {
        string customerUsername;
        bytes32 docHash;
        string docType;
        string wrappedCid;
        uint256 requestedAt;
        int8 status;
    }

    mapping(address => VerificationRequest[]) private issuerVerificationQueue;

    int8 constant REQUEST_SEND = 1;
    int8 constant REQUEST_APPROVED = 2;
    int8 constant REQUEST_REJECTED = -1;
    int8 constant REQUEST_CLOSED = 3;

    int8 constant VERIFICATION_PENDING = 1;
    int8 constant VERIFICATION_APPROVED = 2;
    int8 constant VERIFICATION_REJECTED = -1;

    /****************************************************
     ********************* Events ***********************
     ****************************************************/
    event CustomerAdded(
        string username,
        address userWalletAddress,
        string encryptionPublicKey
    );

    event CustomerUpdated(
        string username,
        string documentPackageHash,
        address userWalletAddress
    );

    event CustomerKeyUpdated(
        string username,
        string encryptionPublicKey
    );

    event AuthorityApplied(
        string username,
        address userWalletAddress,
        string metadataURI
    );

    event AuthorityVerified(
        string username,
        address verifiedBy
    );

    event AuthorityRevoked(
        string username,
        address revokedBy
    );

    event AuthorityKeyUpdated(
        string username,
        string encryptionPublicKey
    );

    event RequestAdded(
        string fromUsername,
        string toUsername,
        uint256 timestamp,
        string info,
        int8 status
    );

    event RequestStatusChanged(
        string fromUsername,
        string toUsername,
        uint256 timestamp,
        uint256 expiresAt,
        string documentsAllowed,
        string info,
        int8 status
    );

    event IssuerKeyRegistered(
        address indexed issuer,
        string encryptionPublicKey
    );

    event VerificationRequested(
        address indexed issuer,
        string customerUsername,
        bytes32 indexed docHash,
        string docType,
        uint256 requestIndex
    );

    event VerificationRejected(
        address indexed issuer,
        string customerUsername,
        bytes32 indexed docHash,
        uint256 requestIndex
    );

    event DocumentAttested(
        string customerUsername,
        bytes32 indexed docHash,
        string docType,
        address indexed issuer,
        uint256 expiresAt
    );

    event AttestationRevoked(
        string customerUsername,
        bytes32 indexed docHash,
        address indexed revokedBy
    );

    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(REGISTRAR_ROLE, msg.sender);
        _grantRole(ISSUER_ROLE, msg.sender);
    }

    /****************************************************
     ********************* Modifiers ********************
     ****************************************************/
    function _requireCustomerExist(string memory _username) private view {
        require(
            allCustomers[_username].userWalletAddress != address(0),
            "Customer does not exist"
        );
    }

    function _requireValidCustomer(string memory _username) private view {
        require(
            allCustomers[_username].userWalletAddress == msg.sender,
            "Customer wallet address is not correct"
        );
    }

    function _requireAuthorityExist(string memory _username) private view {
        require(
            allAuthorities[_username].userWalletAddress != address(0),
            "Authority does not exist"
        );
    }

    function _requireValidAuthority(string memory _username) private view {
        require(
            allAuthorities[_username].userWalletAddress == msg.sender,
            "Authority wallet address is not correct"
        );
    }

    function _requireVerifiedAuthority(string memory _username) private view {
        require(
            allAuthorities[_username].isVerified,
            "Authority is not verified"
        );
    }

    modifier customerExist(string memory _username) {
        _requireCustomerExist(_username);
        _;
    }

    modifier validCustomer(string memory _username) {
        _requireValidCustomer(_username);
        _;
    }

    modifier authorityExist(string memory _username) {
        _requireAuthorityExist(_username);
        _;
    }

    modifier validAuthorities(string memory _username) {
        _requireValidAuthority(_username);
        _;
    }

    modifier verifiedAuthority(string memory _username) {
        _requireVerifiedAuthority(_username);
        _;
    }

    /****************************************************
     ****************** Admin Controls ******************
     ****************************************************/
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    /****************************************************
     ****************** Helper Functions ****************
     ****************************************************/
    function compareStrings(string memory a, string memory b) private pure returns (bool) {
        return (keccak256(abi.encodePacked(a)) == keccak256(abi.encodePacked(b)));
    }

    function updateHistoryData(
        string memory _fromAuthority,
        string memory _toUsername
    ) private {
        uint256 len = accessHistory[_toUsername].length;
        require(len > 0, "No access history found");

        bool found = false;
        for (uint256 i = len; i > 0; ) {
            unchecked {
                --i;
            }
            if (
                compareStrings(accessHistory[_toUsername][i].fromUsername, _fromAuthority) &&
                accessHistory[_toUsername][i].toTimestamp == 0
            ) {
                accessHistory[_toUsername][i].toTimestamp = block.timestamp;
                found = true;
                break;
            }
        }
        require(found, "Active access record not found");
    }

    /****************************************************
     ******************* Customer APIs ******************
     ****************************************************/
    function createCustomer(
        string calldata _username,
        string calldata _encryptionPublicKey
    ) external whenNotPaused {
        require(bytes(_username).length > 0, "Username cannot be empty");
        require(bytes(_encryptionPublicKey).length > 0, "Encryption public key required");
        require(
            allCustomers[_username].userWalletAddress == address(0),
            "Customer already exists"
        );

        allCustomers[_username].userWalletAddress = msg.sender;
        allCustomers[_username].encryptionPublicKey = _encryptionPublicKey;

        emit CustomerAdded(_username, msg.sender, _encryptionPublicKey);
    }

    function updateCustomerEncryptionKey(
        string calldata _username,
        string calldata _encryptionPublicKey
    ) external customerExist(_username) validCustomer(_username) whenNotPaused {
        require(bytes(_encryptionPublicKey).length > 0, "Encryption public key required");
        allCustomers[_username].encryptionPublicKey = _encryptionPublicKey;
        emit CustomerKeyUpdated(_username, _encryptionPublicKey);
    }

    function updateCustomerData(
        string calldata _username,
        string calldata _documentPackageHash
    ) external customerExist(_username) validCustomer(_username) whenNotPaused {
        allCustomers[_username].documentPackageHash = _documentPackageHash;

        emit CustomerUpdated(_username, _documentPackageHash, msg.sender);
    }

    function customerLogin(
        string calldata _username
    ) external view customerExist(_username) validCustomer(_username) returns (bool, address, string memory) {
        return (
            true,
            allCustomers[_username].userWalletAddress,
            allCustomers[_username].encryptionPublicKey
        );
    }

    function getMyData(
        string calldata _toUsername
    ) external view customerExist(_toUsername) validCustomer(_toUsername) returns (string memory) {
        return allCustomers[_toUsername].documentPackageHash;
    }

    /****************************************************
     ****************** Authority APIs ******************
     ****************************************************/
    function applyForAuthority(
        string calldata _username,
        string calldata _encryptionPublicKey,
        string calldata _metadataURI
    ) external whenNotPaused {
        require(bytes(_username).length > 0, "Username cannot be empty");
        require(bytes(_encryptionPublicKey).length > 0, "Encryption public key required");
        require(
            allAuthorities[_username].userWalletAddress == address(0),
            "Authority already exists"
        );

        allAuthorities[_username] = Authority({
            userWalletAddress: msg.sender,
            encryptionPublicKey: _encryptionPublicKey,
            metadataURI: _metadataURI,
            isVerified: false,
            registeredAt: block.timestamp
        });
        authorityUsernames.push(_username);

        emit AuthorityApplied(_username, msg.sender, _metadataURI);
    }

    function approveAuthority(
        string calldata _username
    ) external onlyRole(REGISTRAR_ROLE) authorityExist(_username) whenNotPaused {
        require(!allAuthorities[_username].isVerified, "Authority already verified");
        allAuthorities[_username].isVerified = true;
        emit AuthorityVerified(_username, msg.sender);
    }

    function revokeAuthority(
        string calldata _username
    ) external onlyRole(REGISTRAR_ROLE) authorityExist(_username) whenNotPaused {
        require(allAuthorities[_username].isVerified, "Authority is not verified");
        allAuthorities[_username].isVerified = false;
        emit AuthorityRevoked(_username, msg.sender);
    }

    function updateAuthorityEncryptionKey(
        string calldata _username,
        string calldata _encryptionPublicKey
    ) external authorityExist(_username) validAuthorities(_username) whenNotPaused {
        require(bytes(_encryptionPublicKey).length > 0, "Encryption public key required");
        allAuthorities[_username].encryptionPublicKey = _encryptionPublicKey;
        emit AuthorityKeyUpdated(_username, _encryptionPublicKey);
    }

    function authorityLogin(
        string calldata _username
    ) external view authorityExist(_username) validAuthorities(_username) verifiedAuthority(_username) returns (bool, address, string memory) {
        return (
            true,
            allAuthorities[_username].userWalletAddress,
            allAuthorities[_username].encryptionPublicKey
        );
    }

    function getAuthorityInfo(
        string calldata _username
    ) external view authorityExist(_username) returns (
        address userWalletAddress,
        string memory encryptionPublicKey,
        string memory metadataURI,
        bool isVerified,
        uint256 registeredAt
    ) {
        Authority storage auth = allAuthorities[_username];
        return (
            auth.userWalletAddress,
            auth.encryptionPublicKey,
            auth.metadataURI,
            auth.isVerified,
            auth.registeredAt
        );
    }

    function getAllAuthoritiesLength() external view returns (uint256) {
        return authorityUsernames.length;
    }

    function getAuthorityUsernameAt(uint256 i) external view returns (string memory) {
        return authorityUsernames[i];
    }

    /****************************************************
     *************** Access Request APIs ****************
     ****************************************************/
    function sendAccessRequest(
        string calldata _fromAuthority,
        string calldata _toUsername,
        string calldata _info
    ) external authorityExist(_fromAuthority) validAuthorities(_fromAuthority) verifiedAuthority(_fromAuthority) customerExist(_toUsername) whenNotPaused {
        Request storage req = allRequestsData[_fromAuthority][_toUsername];
        require(req.status != REQUEST_SEND, "Request already pending");
        require(
            req.status != REQUEST_APPROVED || block.timestamp > req.expiresAt,
            "Request already approved and active"
        );

        req.timestamp = block.timestamp;
        req.expiresAt = 0;
        req.documentsAllowed = "";
        req.info = _info;
        req.status = REQUEST_SEND;

        if (!allCustomersRequestPresent[_fromAuthority][_toUsername]) {
            allCustomersRequest[_toUsername].push(_fromAuthority);
            allCustomersRequestPresent[_fromAuthority][_toUsername] = true;
        }
        if (!allAuthoritiesRequestPresent[_fromAuthority][_toUsername]) {
            allAuthoritiesRequest[_fromAuthority].push(_toUsername);
            allAuthoritiesRequestPresent[_fromAuthority][_toUsername] = true;
        }

        emit RequestAdded(_fromAuthority, _toUsername, req.timestamp, _info, REQUEST_SEND);
    }

    function getAllMyCustomersRequestsLength(
        string calldata _username
    ) external view customerExist(_username) validCustomer(_username) returns (uint256) {
        return allCustomersRequest[_username].length;
    }

    function getAllMyCustomersRequestsData(
        string calldata _username,
        uint256 i
    ) external view customerExist(_username) validCustomer(_username) returns (string memory) {
        return allCustomersRequest[_username][i];
    }

    function getAllMyAuthoritiesRequestsLength(
        string calldata _fromAuthority
    ) external view authorityExist(_fromAuthority) validAuthorities(_fromAuthority) returns (uint256) {
        return allAuthoritiesRequest[_fromAuthority].length;
    }

    function getAllMyAuthoritiesRequestsData(
        string calldata _fromAuthority,
        uint256 i
    ) external view authorityExist(_fromAuthority) validAuthorities(_fromAuthority) returns (string memory) {
        return allAuthoritiesRequest[_fromAuthority][i];
    }

    function approveRequest(
        string calldata _fromAuthority,
        string calldata _toUsername,
        string calldata _documentsAllowed,
        uint256 _durationSeconds
    ) external customerExist(_toUsername) validCustomer(_toUsername) authorityExist(_fromAuthority) verifiedAuthority(_fromAuthority) whenNotPaused {
        require(
            _durationSeconds > 0 && _durationSeconds <= MAX_CONSENT_DURATION,
            "Invalid consent duration"
        );
        Request storage req = allRequestsData[_fromAuthority][_toUsername];
        require(req.status == REQUEST_SEND, "Request already processed");

        uint256 expiresAt = block.timestamp + _durationSeconds;
        req.status = REQUEST_APPROVED;
        req.expiresAt = expiresAt;
        req.documentsAllowed = _documentsAllowed;

        accessHistory[_toUsername].push(
            History({
                fromUsername: _fromAuthority,
                fromTimestamp: block.timestamp,
                toTimestamp: 0,
                expiresAt: expiresAt,
                info: req.info,
                documentsAllowed: _documentsAllowed
            })
        );

        emit RequestStatusChanged(
            _fromAuthority,
            _toUsername,
            req.timestamp,
            expiresAt,
            _documentsAllowed,
            req.info,
            REQUEST_APPROVED
        );
    }

    function rejectRequest(
        string calldata _fromAuthority,
        string calldata _toUsername
    ) external customerExist(_toUsername) validCustomer(_toUsername) authorityExist(_fromAuthority) whenNotPaused {
        Request storage req = allRequestsData[_fromAuthority][_toUsername];
        require(req.status == REQUEST_SEND, "Request already processed");

        req.status = REQUEST_REJECTED;

        emit RequestStatusChanged(
            _fromAuthority,
            _toUsername,
            req.timestamp,
            req.expiresAt,
            req.documentsAllowed,
            req.info,
            REQUEST_REJECTED
        );
    }

    function closeAccess(
        string calldata _fromAuthority,
        string calldata _toUsername
    ) external customerExist(_toUsername) validCustomer(_toUsername) authorityExist(_fromAuthority) whenNotPaused {
        Request storage req = allRequestsData[_fromAuthority][_toUsername];
        require(req.status == REQUEST_APPROVED, "Request is not approved");

        req.status = REQUEST_CLOSED;
        req.documentsAllowed = "";

        updateHistoryData(_fromAuthority, _toUsername);

        emit RequestStatusChanged(
            _fromAuthority,
            _toUsername,
            req.timestamp,
            req.expiresAt,
            "",
            req.info,
            REQUEST_CLOSED
        );
    }

    function getAllRequestsData(
        string calldata _fromAuthority,
        string calldata _toUsername
    ) external view customerExist(_toUsername) authorityExist(_fromAuthority) returns (Request memory) {
        require(
            allCustomers[_toUsername].userWalletAddress == msg.sender ||
            allAuthorities[_fromAuthority].userWalletAddress == msg.sender,
            "You can't access this request details"
        );

        return allRequestsData[_fromAuthority][_toUsername];
    }

    function getAllMyAccessHistoryLength(
        string calldata _username
    ) external view customerExist(_username) validCustomer(_username) returns (uint256) {
        return accessHistory[_username].length;
    }

    function getMyAccessHistoryData(
        string calldata _username,
        uint256 i
    ) external view customerExist(_username) validCustomer(_username) returns (History memory) {
        return accessHistory[_username][i];
    }

    function getUserData(
        string calldata _fromAuthority,
        string calldata _toUsername
    ) external view authorityExist(_fromAuthority) validAuthorities(_fromAuthority) verifiedAuthority(_fromAuthority) customerExist(_toUsername) returns (string memory documentsAllowed, uint256 expiresAt) {
        Request storage req = allRequestsData[_fromAuthority][_toUsername];
        require(req.status == REQUEST_APPROVED, "You don't have access!");
        require(block.timestamp <= req.expiresAt, "Access consent expired");

        return (req.documentsAllowed, req.expiresAt);
    }

    /****************************************************
     ******* Issuer Key Registry & Verification Queue ***
     ****************************************************/
    function registerIssuerKey(
        string calldata _encryptionPublicKey
    ) external onlyRole(ISSUER_ROLE) whenNotPaused {
        require(bytes(_encryptionPublicKey).length > 0, "Encryption public key required");
        issuerEncryptionKeys[msg.sender] = _encryptionPublicKey;
        if (!issuerRegistered[msg.sender]) {
            issuerRegistered[msg.sender] = true;
            issuerAddresses.push(msg.sender);
        }
        emit IssuerKeyRegistered(msg.sender, _encryptionPublicKey);
    }

    function getIssuersLength() external view returns (uint256) {
        return issuerAddresses.length;
    }

    function getIssuerAt(uint256 i) external view returns (address issuerAddress, string memory encryptionPublicKey) {
        address addr = issuerAddresses[i];
        return (addr, issuerEncryptionKeys[addr]);
    }

    function getIssuerEncryptionKey(address _issuer) external view returns (string memory) {
        return issuerEncryptionKeys[_issuer];
    }

    function requestDocumentVerification(
        address _issuer,
        string calldata _customerUsername,
        bytes32 _docHash,
        string calldata _docType,
        string calldata _wrappedCid
    ) external customerExist(_customerUsername) validCustomer(_customerUsername) whenNotPaused {
        require(hasRole(ISSUER_ROLE, _issuer), "Target address is not an issuer");
        require(bytes(issuerEncryptionKeys[_issuer]).length > 0, "Issuer encryption key not registered");
        require(_docHash != bytes32(0), "Document hash required");
        require(bytes(_docType).length > 0, "Document type required");
        require(bytes(_wrappedCid).length > 0, "Wrapped document CID required");

        uint256 idx = issuerVerificationQueue[_issuer].length;
        issuerVerificationQueue[_issuer].push(
            VerificationRequest({
                customerUsername: _customerUsername,
                docHash: _docHash,
                docType: _docType,
                wrappedCid: _wrappedCid,
                requestedAt: block.timestamp,
                status: VERIFICATION_PENDING
            })
        );

        emit VerificationRequested(_issuer, _customerUsername, _docHash, _docType, idx);
    }

    function getIssuerVerificationRequestsLength(address _issuer) external view returns (uint256) {
        return issuerVerificationQueue[_issuer].length;
    }

    function getIssuerVerificationRequestAt(
        address _issuer,
        uint256 i
    ) external view returns (VerificationRequest memory) {
        return issuerVerificationQueue[_issuer][i];
    }

    function rejectVerificationRequest(
        uint256 _index
    ) external onlyRole(ISSUER_ROLE) whenNotPaused {
        require(_index < issuerVerificationQueue[msg.sender].length, "Invalid verification index");
        VerificationRequest storage req = issuerVerificationQueue[msg.sender][_index];
        require(req.status == VERIFICATION_PENDING, "Verification already processed");

        req.status = VERIFICATION_REJECTED;
        req.wrappedCid = "";

        emit VerificationRejected(msg.sender, req.customerUsername, req.docHash, _index);
    }

    /****************************************************
     ************* Document Attestation APIs ************
     ****************************************************/
    function attestDocument(
        string calldata _customerUsername,
        bytes32 _docHash,
        string calldata _docType,
        uint256 _expiresAt
    ) external onlyRole(ISSUER_ROLE) customerExist(_customerUsername) whenNotPaused {
        require(_docHash != bytes32(0), "Document hash required");
        require(bytes(_docType).length > 0, "Document type required");
        require(_expiresAt > block.timestamp, "Expiry must be in the future");

        documentAttestations[_customerUsername][_docHash] = Attestation({
            issuer: msg.sender,
            docType: _docType,
            issuedAt: block.timestamp,
            expiresAt: _expiresAt,
            revoked: false
        });

        VerificationRequest[] storage queue = issuerVerificationQueue[msg.sender];
        for (uint256 i = 0; i < queue.length; i++) {
            if (
                queue[i].status == VERIFICATION_PENDING &&
                queue[i].docHash == _docHash &&
                compareStrings(queue[i].customerUsername, _customerUsername)
            ) {
                queue[i].status = VERIFICATION_APPROVED;
                queue[i].wrappedCid = "";
            }
        }

        emit DocumentAttested(_customerUsername, _docHash, _docType, msg.sender, _expiresAt);
    }

    function revokeAttestation(
        string calldata _customerUsername,
        bytes32 _docHash
    ) external onlyRole(ISSUER_ROLE) customerExist(_customerUsername) whenNotPaused {
        Attestation storage att = documentAttestations[_customerUsername][_docHash];
        require(att.issuedAt != 0, "Attestation does not exist");
        require(!att.revoked, "Attestation already revoked");

        att.revoked = true;

        emit AttestationRevoked(_customerUsername, _docHash, msg.sender);
    }

    function verifyDocumentAttestation(
        string calldata _customerUsername,
        bytes32 _docHash
    ) external view customerExist(_customerUsername) returns (
        bool isValid,
        address issuer,
        string memory docType,
        uint256 issuedAt,
        uint256 expiresAt,
        bool revoked
    ) {
        Attestation storage att = documentAttestations[_customerUsername][_docHash];
        bool valid = (att.issuedAt != 0 && !att.revoked && block.timestamp <= att.expiresAt);
        return (
            valid,
            att.issuer,
            att.docType,
            att.issuedAt,
            att.expiresAt,
            att.revoked
        );
    }
}
