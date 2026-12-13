import { expect } from "chai";
import { ethers } from "hardhat";

describe("TreasuryVault", function () {
  it("enforces owner access, 25% single-disbursement cap, ERC-20 release, and emergency pause", async function () {
    const [owner, recipient, stranger] = await ethers.getSigners();
    const Vault = await ethers.getContractFactory("TreasuryVault");
    const vault = await Vault.deploy(owner.address, 2500n); // 25% max per tx
    await vault.waitForDeployment();

    // Deposit 100 ETH
    await owner.sendTransaction({ to: await vault.getAddress(), value: ethers.parseEther("100") });
    expect(await vault.ethBalance()).to.equal(ethers.parseEther("100"));

    // Stranger cannot release funds
    await expect(vault.connect(stranger).releaseEth(recipient.address, ethers.parseEther("1"), "hack"))
      .to.be.revertedWithCustomError(vault, "OwnableUnauthorizedAccount");

    // Trying to release 30 ETH (> 25% cap of 100 ETH) reverts
    await expect(vault.connect(owner).releaseEth(recipient.address, ethers.parseEther("30"), "too-large"))
      .to.be.revertedWithCustomError(vault, "ExceedsSingleDisbursementCap");

    // Pausing blocks disbursements
    await vault.connect(owner).pause();
    await expect(vault.connect(owner).releaseEth(recipient.address, ethers.parseEther("10"), "paused"))
      .to.be.revertedWithCustomError(vault, "EnforcedPause");
    await vault.connect(owner).unpause();

    // Valid 20 ETH grant succeeds
    const beforeBal = await ethers.provider.getBalance(recipient.address);
    await expect(vault.connect(owner).releaseEth(recipient.address, ethers.parseEther("20"), "Audit grant"))
      .to.emit(vault, "EthDisbursed")
      .withArgs(recipient.address, ethers.parseEther("20"), "Audit grant");
    const afterBal = await ethers.provider.getBalance(recipient.address);
    expect(afterBal - beforeBal).to.equal(ethers.parseEther("20"));

    // ERC-20 vault release respects cap
    const GovToken = await ethers.getContractFactory("GovToken");
    const token = await GovToken.deploy(owner.address, await vault.getAddress(), ethers.parseEther("1000"));
    await token.waitForDeployment();

    await expect(vault.connect(owner).releaseERC20(await token.getAddress(), recipient.address, ethers.parseEther("300"), "too-high"))
      .to.be.revertedWithCustomError(vault, "ExceedsSingleDisbursementCap");

    await vault.connect(owner).releaseERC20(await token.getAddress(), recipient.address, ethers.parseEther("200"), "Token grant");
    expect(await token.balanceOf(recipient.address)).to.equal(ethers.parseEther("200"));
  });

  it("blocks recursive re-entrancy attacks via ReentrancyGuard", async function () {
    const [owner] = await ethers.getSigners();
    const Vault = await ethers.getContractFactory("TreasuryVault");
    const vault = await Vault.deploy(owner.address, 2500n);
    await vault.waitForDeployment();

    // Fund vault with 40 ETH (cap per tx = 10 ETH)
    await vault.depositEth({ value: ethers.parseEther("40") });

    const Attacker = await ethers.getContractFactory("ReentrantAttacker");
    const attacker = await Attacker.deploy(await vault.getAddress());
    await attacker.waitForDeployment();

    // Transfer ownership temporarily to attacker harness so releaseEth enters attacker.receive()
    await vault.transferOwnership(await attacker.getAddress());

    await attacker.triggerAttack(ethers.parseEther("5"));

    // Only the initial 5 ETH escaped; recursive reentrant call was blocked!
    expect(await attacker.attackCount()).to.equal(1n);
    expect(await attacker.reentrancySucceeded()).to.equal(false);
    expect(await vault.ethBalance()).to.equal(ethers.parseEther("35"));
  });
});
