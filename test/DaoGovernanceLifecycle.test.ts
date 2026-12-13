import { expect } from "chai";
import { ethers } from "hardhat";
import { mine, time } from "@nomicfoundation/hardhat-network-helpers";

describe("DAO Governance End-to-End Lifecycle", function () {
  const VOTING_DELAY = 2n; // blocks
  const VOTING_PERIOD = 10n; // blocks
  const PROPOSAL_THRESHOLD = ethers.parseEther("10000");
  const QUORUM_PERCENT = 10n; // 10%
  const TIMELOCK_DELAY = 3600; // 1 hour in seconds

  async function deployFullProtocol() {
    const [deployer, voterA, voterB, grantRecipient, attacker] = await ethers.getSigners();

    // 1. Deploy GovToken (1,000,000 SGT initial supply to voterA, plus distribute some to voterB)
    const GovToken = await ethers.getContractFactory("GovToken");
    const token = await GovToken.deploy(deployer.address, deployer.address, ethers.parseEther("1000000"));
    await token.waitForDeployment();

    await token.transfer(voterA.address, ethers.parseEther("600000"));
    await token.transfer(voterB.address, ethers.parseEther("400000"));

    // Voters delegate voting power to themselves BEFORE proposals are created
    await token.connect(voterA).delegate(voterA.address);
    await token.connect(voterB).delegate(voterB.address);
    await mine(1);

    // 2. Deploy GovernanceTimelock
    const Timelock = await ethers.getContractFactory("GovernanceTimelock");
    const timelock = await Timelock.deploy(TIMELOCK_DELAY, [], [], deployer.address);
    await timelock.waitForDeployment();

    // 3. Deploy DaoGovernor
    const Governor = await ethers.getContractFactory("DaoGovernor");
    const governor = await Governor.deploy(
      await token.getAddress(),
      await timelock.getAddress(),
      VOTING_DELAY,
      VOTING_PERIOD,
      PROPOSAL_THRESHOLD,
      QUORUM_PERCENT
    );
    await governor.waitForDeployment();

    // 4. Wire Timelock roles and renounce deployer admin role for full decentralization
    const PROPOSER_ROLE = await timelock.PROPOSER_ROLE();
    const EXECUTOR_ROLE = await timelock.EXECUTOR_ROLE();
    const DEFAULT_ADMIN_ROLE = await timelock.DEFAULT_ADMIN_ROLE();

    await timelock.grantRole(PROPOSER_ROLE, await governor.getAddress());
    await timelock.grantRole(EXECUTOR_ROLE, ethers.ZeroAddress); // anyone can execute after delay
    await timelock.renounceRole(DEFAULT_ADMIN_ROLE, deployer.address);

    // 5. Deploy TreasuryVault owned by Timelock and fund with 100 ETH
    const Vault = await ethers.getContractFactory("TreasuryVault");
    const vault = await Vault.deploy(await timelock.getAddress(), 2500n); // max 25% per tx
    await vault.waitForDeployment();
    await deployer.sendTransaction({ to: await vault.getAddress(), value: ethers.parseEther("100") });

    // 6. Deploy CouncilBadgeNFT governed by Timelock
    const Badge = await ethers.getContractFactory("CouncilBadgeNFT");
    const badge = await Badge.deploy(await timelock.getAddress());
    await badge.waitForDeployment();

    return { deployer, voterA, voterB, grantRecipient, attacker, token, timelock, governor, vault, badge };
  }

  it("executes a full Treasury grant proposal through Governor + Timelock while blocking premature execution", async function () {
    const { voterA, grantRecipient, governor, vault } = await deployFullProtocol();

    const grantAmount = ethers.parseEther("15");
    const grantReason = "Core Protocol Audit & Monitoring Infrastructure";
    const calldata = vault.interface.encodeFunctionData("releaseEth", [
      grantRecipient.address,
      grantAmount,
      grantReason,
    ]);
    const description = "PIP-1: Fund Core Protocol Security Audit (15 ETH)";
    const descriptionHash = ethers.id(description);

    // 1. Propose
    const proposeTx = await governor.connect(voterA).propose(
      [await vault.getAddress()],
      [0n],
      [calldata],
      description
    );
    const proposeReceipt = await proposeTx.wait();
    const proposalCreatedLog = proposeReceipt!.logs
      .map((l) => {
        try {
          return governor.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((p) => p?.name === "ProposalCreated");
    const proposalId = proposalCreatedLog!.args.proposalId as bigint;

    expect(await governor.state(proposalId)).to.equal(0n); // Pending

    // 2. Advance past VotingDelay
    await mine(Number(VOTING_DELAY) + 1);
    expect(await governor.state(proposalId)).to.equal(1n); // Active

    // 3. Cast vote (1 = For)
    await governor.connect(voterA).castVoteWithReason(proposalId, 1, "Essential security investment");

    // 4. Advance past VotingPeriod
    await mine(Number(VOTING_PERIOD) + 1);
    expect(await governor.state(proposalId)).to.equal(4n); // Succeeded

    // 5. Queue in Timelock
    await governor.queue([await vault.getAddress()], [0n], [calldata], descriptionHash);
    expect(await governor.state(proposalId)).to.equal(5n); // Queued

    // Premature execution must revert before TIMELOCK_DELAY elapses
    await expect(
      governor.execute([await vault.getAddress()], [0n], [calldata], descriptionHash)
    ).to.be.reverted;

    // 6. Fast-forward Timelock delay & execute
    await time.increase(TIMELOCK_DELAY + 1);
    const balBefore = await ethers.provider.getBalance(grantRecipient.address);

    await expect(
      governor.execute([await vault.getAddress()], [0n], [calldata], descriptionHash)
    )
      .to.emit(vault, "EthDisbursed")
      .withArgs(grantRecipient.address, grantAmount, grantReason);

    const balAfter = await ethers.provider.getBalance(grantRecipient.address);
    expect(balAfter - balBefore).to.equal(grantAmount);
    expect(await governor.state(proposalId)).to.equal(7n); // Executed
  });

  it("defeats flash-loan style voting attacks using snapshot block checkpoints", async function () {
    const { voterA, voterB, attacker, token, governor, vault, grantRecipient } = await deployFullProtocol();

    const calldata = vault.interface.encodeFunctionData("releaseEth", [
      grantRecipient.address,
      ethers.parseEther("5"),
      "Ecosystem tooling",
    ]);
    const description = "PIP-2: Ecosystem Tooling Grant";

    const tx = await governor.connect(voterA).propose([await vault.getAddress()], [0n], [calldata], description);
    const receipt = await tx.wait();
    const proposalId = governor.interface.parseLog(receipt!.logs[0])!.args.proposalId as bigint;

    // Advance past VotingDelay so proposal becomes Active and snapshotBlock is locked
    await mine(Number(VOTING_DELAY) + 1);
    expect(await governor.state(proposalId)).to.equal(1n); // Active

    // Attacker flash-borrows 400,000 tokens from voterB AFTER proposal snapshot block
    await token.connect(voterB).transfer(attacker.address, ethers.parseEther("400000"));
    await token.connect(attacker).delegate(attacker.address);
    await mine(1);

    // Snapshot voting weight for attacker on this proposal MUST be zero!
    const snapshotBlock = await governor.proposalSnapshot(proposalId);
    expect(await token.getPastVotes(attacker.address, snapshotBlock)).to.equal(0n);

    // Even if attacker votes Against (0), their vote adds 0 weight
    await governor.connect(attacker).castVote(proposalId, 0);
    const [againstVotes] = await governor.proposalVotes(proposalId);
    expect(againstVotes).to.equal(0n);
  });

  it("allows DAO governance to issue Soulbound Council Badges and marks rejected proposals Defeated", async function () {
    const { voterA, voterB, grantRecipient, governor, badge, vault } = await deployFullProtocol();

    // Proposal A (Passes): Issue soulbound CouncilBadgeNFT via Timelock
    const badgeCalldata = badge.interface.encodeFunctionData("issueBadge", [
      grantRecipient.address,
      "ipfs://sentinel/council/delegate-01",
      "Elected Governance Steward",
    ]);
    const passDesc = "PIP-3: Issue Council Badge to Grant Steward";
    const txPass = await governor.connect(voterA).propose([await badge.getAddress()], [0n], [badgeCalldata], passDesc);
    const recPass = await txPass.wait();
    const passId = governor.interface.parseLog(recPass!.logs[0])!.args.proposalId as bigint;

    // Proposal B (Defeated): Majority Against
    const failCalldata = vault.interface.encodeFunctionData("releaseEth", [
      grantRecipient.address,
      ethers.parseEther("5"),
      "Rejected grant",
    ]);
    const failDesc = "PIP-4: Unapproved Expense";
    const txFail = await governor.connect(voterB).propose([await vault.getAddress()], [0n], [failCalldata], failDesc);
    const recFail = await txFail.wait();
    const failId = governor.interface.parseLog(recFail!.logs[0])!.args.proposalId as bigint;

    await mine(Number(VOTING_DELAY) + 1);
    await governor.connect(voterA).castVote(passId, 1); // 600k For
    await governor.connect(voterA).castVote(failId, 0); // 600k Against
    await governor.connect(voterB).castVote(failId, 1); // 400k For

    await mine(Number(VOTING_PERIOD) + 1);
    expect(await governor.state(passId)).to.equal(4n); // Succeeded
    expect(await governor.state(failId)).to.equal(3n); // Defeated

    // Execute passing badge proposal
    await governor.queue([await badge.getAddress()], [0n], [badgeCalldata], ethers.id(passDesc));
    await time.increase(TIMELOCK_DELAY + 1);
    await governor.execute([await badge.getAddress()], [0n], [badgeCalldata], ethers.id(passDesc));

    expect(await badge.ownerOf(1n)).to.equal(grantRecipient.address);
    expect(await badge.roleTitleOf(1n)).to.equal("Elected Governance Steward");
  });
});
