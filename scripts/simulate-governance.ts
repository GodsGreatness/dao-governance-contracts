import { ethers } from "hardhat";
import { mine, time } from "@nomicfoundation/hardhat-network-helpers";
import { deployGovernanceProtocol } from "./deploy";

async function main() {
  console.log("\n==========================================================");
  console.log("   SENTINEL DAO — ON-CHAIN GOVERNANCE LIFECYCLE DEMO");
  console.log("==========================================================\n");

  const [deployer, delegate, recipient] = await ethers.getSigners();
  const { token, governor, vault, badge, minDelaySeconds } = await deployGovernanceProtocol();

  // 1. Distribute governance tokens & delegate voting weight
  const delegateStake = ethers.parseEther("250000"); // 25% of supply
  await (await token.connect(deployer).transfer(delegate.address, delegateStake)).wait();
  await (await token.connect(delegate).delegate(delegate.address)).wait();

  // Fund TreasuryVault with 100 ETH
  await (await deployer.sendTransaction({ to: await vault.getAddress(), value: ethers.parseEther("100") })).wait();
  console.log(`[1] Delegated ${ethers.formatEther(delegateStake)} SGT to ${delegate.address}`);
  console.log(`[1] Funded TreasuryVault with ${ethers.formatEther(await vault.ethBalance())} ETH`);

  // 2. Build batched proposal: release 12 ETH grant + mint Soulbound Council Badge
  const grantEth = ethers.parseEther("12");
  const targets = [await vault.getAddress(), await badge.getAddress()];
  const values = [0n, 0n];
  const calldatas = [
    vault.interface.encodeFunctionData("releaseEth", [
      recipient.address,
      grantEth,
      "PIP-101: Developer Grants Program",
    ]),
    badge.interface.encodeFunctionData("issueBadge", [
      recipient.address,
      "ipfs://sentinel/badges/pip-101-fellow",
      "Core Protocol Fellow",
    ]),
  ];
  const description = "PIP-101: Award 12 ETH Research Grant + Issue Soulbound Fellow Badge";

  const proposeTx = await governor.connect(delegate).propose(targets, values, calldatas, description);
  const proposeReceipt = await proposeTx.wait();
  const proposalId = governor.interface.parseLog(proposeReceipt!.logs[0])!.args.proposalId as bigint;
  console.log(`[2] Proposed PIP-101 (proposalId=${proposalId.toString()})`);

  // 3. Advance past VotingDelay and vote For
  await mine(3);
  await (await governor.connect(delegate).castVoteWithReason(proposalId, 1, "Strong milestone plan")).wait();
  console.log("[3] Delegate cast 250,000 SGT vote FOR PIP-101");

  // 4. Advance past VotingPeriod & Queue in Timelock
  await mine(11);
  console.log("[4] Proposal State after VotingPeriod:", (await governor.state(proposalId)).toString(), "(4 = Succeeded)");
  const descriptionHash = ethers.id(description);
  await (await governor.queue(targets, values, calldatas, descriptionHash)).wait();
  console.log(`[4] Queued in GovernanceTimelock (mandatory delay: ${minDelaySeconds}s)`);

  // 5. Fast-forward Timelock delay & execute
  await time.increase(minDelaySeconds + 1);
  const balBefore = await ethers.provider.getBalance(recipient.address);
  await (await governor.execute(targets, values, calldatas, descriptionHash)).wait();
  const balAfter = await ethers.provider.getBalance(recipient.address);

  console.log(`[5] Executed PIP-101!`);
  console.log(`    - Recipient ETH delta: +${ethers.formatEther(balAfter - balBefore)} ETH`);
  console.log(`    - Remaining Vault ETH: ${ethers.formatEther(await vault.ethBalance())} ETH`);
  console.log(`    - Soulbound Badge #1 owner: ${await badge.ownerOf(1n)} (${await badge.roleTitleOf(1n)})`);
  console.log("\n==========================================================");
  console.log("   SIMULATION COMPLETE — ZERO ERRORS");
  console.log("==========================================================\n");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
