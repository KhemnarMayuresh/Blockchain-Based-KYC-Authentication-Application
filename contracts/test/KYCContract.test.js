const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("KYCContract (Enterprise 3b + Phase 3)", function () {
  async function deployFixture() {
    const [admin, customer, authority, issuer, attacker] = await ethers.getSigners();
    const KYCContract = await ethers.getContractFactory("KYCContract");
    const kyc = await KYCContract.deploy();
    await kyc.waitForDeployment();
    return { kyc, admin, customer, authority, issuer, attacker };
  }

  it("enforces role-based authority verification before login and requests", async function () {
    const { kyc, admin, authority, attacker } = await deployFixture();

    await kyc.connect(authority).applyForAuthority("bank_a", "authPubKeyBase64", "https://bank.example/kyb");

    await expect(
      kyc.connect(authority).authorityLogin("bank_a")
    ).to.be.revertedWith("Authority is not verified");

    await expect(
      kyc.connect(attacker).approveAuthority("bank_a")
    ).to.be.reverted;

    await kyc.connect(admin).approveAuthority("bank_a");

    const [ok, addr, pubKey] = await kyc.connect(authority).authorityLogin("bank_a");
    expect(ok).to.equal(true);
    expect(addr).to.equal(authority.address);
    expect(pubKey).to.equal("authPubKeyBase64");

    await kyc.connect(admin).revokeAuthority("bank_a");
    await expect(
      kyc.connect(authority).authorityLogin("bank_a")
    ).to.be.revertedWith("Authority is not verified");
  });

  it("prevents attackers from hijacking customer data via updateCustomerData", async function () {
    const { kyc, customer, attacker } = await deployFixture();

    await kyc.connect(customer).createCustomer("alice", "custPubKeyBase64");
    await kyc.connect(customer).updateCustomerData("alice", "encryptedCustPackage");

    await expect(
      kyc.connect(attacker).updateCustomerData("alice", "maliciousCid")
    ).to.be.revertedWith("Customer wallet address is not correct");

    expect(await kyc.connect(customer).getMyData("alice")).to.equal("encryptedCustPackage");
  });

  it("isolates shared documents per request and enforces consent TTL expiry", async function () {
    const { kyc, admin, customer, authority } = await deployFixture();

    await kyc.connect(customer).createCustomer("alice", "custPubKeyBase64");
    await kyc.connect(customer).updateCustomerData("alice", "privateCustomerPackageCid");
    await kyc.connect(authority).applyForAuthority("bank_a", "authPubKeyBase64", "metadata");
    await kyc.connect(admin).approveAuthority("bank_a");

    await kyc.connect(authority).sendAccessRequest("bank_a", "alice", "KYC verification");

    await expect(
      kyc.connect(customer).approveRequest("bank_a", "alice", "wrappedBundle", 0)
    ).to.be.revertedWith("Invalid consent duration");

    await kyc.connect(customer).approveRequest("bank_a", "alice", "wrappedBundleForBankA", 60);

    const [docsAllowed, expiresAt] = await kyc.connect(authority).getUserData("bank_a", "alice");
    expect(docsAllowed).to.equal("wrappedBundleForBankA");
    expect(expiresAt).to.be.gt(0n);

    await ethers.provider.send("evm_increaseTime", [65]);
    await ethers.provider.send("evm_mine", []);

    await expect(
      kyc.connect(authority).getUserData("bank_a", "alice")
    ).to.be.revertedWith("Access consent expired");

    await kyc.connect(customer).closeAccess("bank_a", "alice");
    expect(await kyc.connect(customer).getAllMyAccessHistoryLength("alice")).to.equal(1n);
    const history = await kyc.connect(customer).getMyAccessHistoryData("alice", 0);
    expect(history.toTimestamp).to.be.gt(0n);
  });

  it("supports issuer key registration, customer verification queue, attestation, and rejection", async function () {
    const { kyc, admin, customer, issuer, attacker } = await deployFixture();

    await kyc.connect(customer).createCustomer("alice", "custPubKeyBase64");
    const issuerRole = await kyc.ISSUER_ROLE();
    await kyc.connect(admin).grantRole(issuerRole, issuer.address);

    await expect(
      kyc.connect(attacker).registerIssuerKey("fakeKey")
    ).to.be.reverted;

    await kyc.connect(issuer).registerIssuerKey("issuerPubKeyBase64");
    expect(await kyc.getIssuersLength()).to.equal(1n);
    const [issAddr, issKey] = await kyc.getIssuerAt(0);
    expect(issAddr).to.equal(issuer.address);
    expect(issKey).to.equal("issuerPubKeyBase64");

    const docHash1 = ethers.keccak256(ethers.toUtf8Bytes("pan-card-pdf"));
    const docHash2 = ethers.keccak256(ethers.toUtf8Bytes("fake-id-pdf"));

    await expect(
      kyc.connect(attacker).requestDocumentVerification(issuer.address, "alice", docHash1, "pancard", "QmWrapped1")
    ).to.be.revertedWith("Customer wallet address is not correct");

    await kyc.connect(customer).requestDocumentVerification(issuer.address, "alice", docHash1, "pancard", "QmWrapped1");
    await kyc.connect(customer).requestDocumentVerification(issuer.address, "alice", docHash2, "passport", "QmWrapped2");

    expect(await kyc.getIssuerVerificationRequestsLength(issuer.address)).to.equal(2n);
    let q0 = await kyc.getIssuerVerificationRequestAt(issuer.address, 0);
    expect(q0.customerUsername).to.equal("alice");
    expect(q0.wrappedCid).to.equal("QmWrapped1");
    expect(q0.status).to.equal(1n);

    const latestBlock = await ethers.provider.getBlock("latest");
    const expiresAt = BigInt(latestBlock.timestamp) + 86400n;

    await kyc.connect(issuer).attestDocument("alice", docHash1, "pancard", expiresAt);
    q0 = await kyc.getIssuerVerificationRequestAt(issuer.address, 0);
    expect(q0.status).to.equal(2n);
    expect(q0.wrappedCid).to.equal("");

    const attResult = await kyc.verifyDocumentAttestation("alice", docHash1);
    expect(attResult.isValid).to.equal(true);
    expect(attResult.issuer).to.equal(issuer.address);

    await kyc.connect(issuer).rejectVerificationRequest(1);
    const q1 = await kyc.getIssuerVerificationRequestAt(issuer.address, 1);
    expect(q1.status).to.equal(-1n);
    expect(q1.wrappedCid).to.equal("");

    await kyc.connect(issuer).revokeAttestation("alice", docHash1);
    const revokedResult = await kyc.verifyDocumentAttestation("alice", docHash1);
    expect(revokedResult.isValid).to.equal(false);
    expect(revokedResult.revoked).to.equal(true);
  });

  it("enforces emergency pause circuit breaker across state-changing entrypoints", async function () {
    const { kyc, admin, customer, attacker } = await deployFixture();

    await expect(kyc.connect(attacker).pause()).to.be.reverted;
    await kyc.connect(admin).pause();

    await expect(
      kyc.connect(customer).createCustomer("alice", "custKey")
    ).to.be.reverted;

    await kyc.connect(admin).unpause();
    await kyc.connect(customer).createCustomer("alice", "custKey");
  });
});
