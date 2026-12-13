import { expect } from "chai";
import { ethers } from "hardhat";

describe("CouncilBadgeNFT", function () {
  it("mints badges via ISSUER_ROLE, blocks soulbound transfers, and supports revocation", async function () {
    const [admin, alice, bob] = await ethers.getSigners();
    const Badge = await ethers.getContractFactory("CouncilBadgeNFT");
    const badge = await Badge.deploy(admin.address);
    await badge.waitForDeployment();

    // Non-issuer cannot mint
    await expect(badge.connect(alice).issueBadge(alice.address, "ipfs://badge/1", "Delegate"))
      .to.be.revertedWithCustomError(badge, "AccessControlUnauthorizedAccount");

    // Mint soulbound badge #1 to Alice
    await expect(badge.connect(admin).issueBadge(alice.address, "ipfs://sentinel/council/1", "Lead Security Reviewer"))
      .to.emit(badge, "BadgeIssued")
      .withArgs(1n, alice.address, "Lead Security Reviewer", "ipfs://sentinel/council/1");

    expect(await badge.ownerOf(1n)).to.equal(alice.address);
    expect(await badge.roleTitleOf(1n)).to.equal("Lead Security Reviewer");
    expect(await badge.totalIssued()).to.equal(1n);

    // Peer-to-peer transfer is blocked while soulboundEnabled is true
    await expect(badge.connect(alice).transferFrom(alice.address, bob.address, 1n))
      .to.be.revertedWithCustomError(badge, "SoulboundTransferBlocked");

    // Revoking (burning) succeeds while soulbound
    await expect(badge.connect(admin).revokeBadge(1n))
      .to.emit(badge, "BadgeRevoked")
      .withArgs(1n, alice.address);

    // Mint badge #2, disable soulbound mode, and verify transfer works
    await badge.connect(admin).issueBadge(alice.address, "ipfs://sentinel/council/2", "Treasury Steward");
    await badge.connect(admin).setSoulboundEnabled(false);
    await badge.connect(alice).transferFrom(alice.address, bob.address, 2n);
    expect(await badge.ownerOf(2n)).to.equal(bob.address);
  });
});
