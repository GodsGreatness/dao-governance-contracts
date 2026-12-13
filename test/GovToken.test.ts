import { expect } from "chai";
import { ethers } from "hardhat";

describe("GovToken", function () {
  it("enforces MAX_SUPPLY cap, MINTER_ROLE access control, burning, and vote delegation checkpoints", async function () {
    const [admin, alice, bob] = await ethers.getSigners();
    const initialMint = ethers.parseEther("1000000");

    const GovToken = await ethers.getContractFactory("GovToken");
    const token = await GovToken.deploy(admin.address, alice.address, initialMint);
    await token.waitForDeployment();

    expect(await token.totalSupply()).to.equal(initialMint);
    expect(await token.balanceOf(alice.address)).to.equal(initialMint);

    // Non-minter cannot mint
    await expect(token.connect(alice).mint(bob.address, ethers.parseEther("10")))
      .to.be.revertedWithCustomError(token, "AccessControlUnauthorizedAccount");

    // Admin minting past MAX_SUPPLY reverts with SupplyCapExceeded
    const maxSupply = await token.MAX_SUPPLY();
    const excessAmount = maxSupply - initialMint + 1n;
    await expect(token.connect(admin).mint(bob.address, excessAmount))
      .to.be.revertedWithCustomError(token, "SupplyCapExceeded");

    // Delegation creates historical vote checkpoint
    expect(await token.getVotes(alice.address)).to.equal(0n);
    const delegateTx = await token.connect(alice).delegate(alice.address);
    const delegateReceipt = await delegateTx.wait();
    expect(await token.getVotes(alice.address)).to.equal(initialMint);

    // Advance one block and verify getPastVotes
    await ethers.provider.send("evm_mine", []);
    const pastVotes = await token.getPastVotes(alice.address, delegateReceipt!.blockNumber);
    expect(pastVotes).to.equal(initialMint);

    // Burning reduces both balance and totalSupply
    const burnAmount = ethers.parseEther("250000");
    await token.connect(alice).burn(burnAmount);
    expect(await token.totalSupply()).to.equal(initialMint - burnAmount);
    expect(await token.getVotes(alice.address)).to.equal(initialMint - burnAmount);
  });
});
