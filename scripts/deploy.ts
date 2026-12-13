import { ethers } from "hardhat";

export async function deployGovernanceProtocol() {
  const [deployer] = await ethers.getSigners();
  const initialMint = ethers.parseEther("1000000"); // 1,000,000 SGT

  // 1. Deploy GovToken
  const GovToken = await ethers.getContractFactory("GovToken");
  const token = await GovToken.deploy(deployer.address, deployer.address, initialMint);
  await token.waitForDeployment();

  // 2. Deploy GovernanceTimelock (minDelay = 1 hour for local showcase; 48h typical in mainnet prod)
  const minDelaySeconds = 3600;
  const Timelock = await ethers.getContractFactory("GovernanceTimelock");
  const timelock = await Timelock.deploy(minDelaySeconds, [], [], deployer.address);
  await timelock.waitForDeployment();

  // 3. Deploy DaoGovernor (votingDelay=2 blocks, votingPeriod=10 blocks, threshold=10k SGT, quorum=10%)
  const Governor = await ethers.getContractFactory("DaoGovernor");
  const governor = await Governor.deploy(
    await token.getAddress(),
    await timelock.getAddress(),
    2n,
    10n,
    ethers.parseEther("10000"),
    10n
  );
  await governor.waitForDeployment();

  // 4. Configure Timelock roles & renounce deployer admin role
  const PROPOSER_ROLE = await timelock.PROPOSER_ROLE();
  const EXECUTOR_ROLE = await timelock.EXECUTOR_ROLE();
  const DEFAULT_ADMIN_ROLE = await timelock.DEFAULT_ADMIN_ROLE();

  await (await timelock.grantRole(PROPOSER_ROLE, await governor.getAddress())).wait();
  await (await timelock.grantRole(EXECUTOR_ROLE, ethers.ZeroAddress)).wait();
  await (await timelock.renounceRole(DEFAULT_ADMIN_ROLE, deployer.address)).wait();

  // 5. Deploy TreasuryVault owned by Timelock (max 25% disbursement cap per proposal)
  const Vault = await ethers.getContractFactory("TreasuryVault");
  const vault = await Vault.deploy(await timelock.getAddress(), 2500n);
  await vault.waitForDeployment();

  // 6. Deploy CouncilBadgeNFT governed by Timelock
  const Badge = await ethers.getContractFactory("CouncilBadgeNFT");
  const badge = await Badge.deploy(await timelock.getAddress());
  await badge.waitForDeployment();

  return { deployer, token, timelock, governor, vault, badge, minDelaySeconds };
}

async function main() {
  const { deployer, token, timelock, governor, vault, badge, minDelaySeconds } =
    await deployGovernanceProtocol();

  console.log("=== Sentinel DAO Governance Protocol Deployed ===");
  console.log("Deployer:            ", deployer.address);
  console.log("GovToken (SGT):      ", await token.getAddress());
  console.log("GovernanceTimelock:  ", await timelock.getAddress(), `(minDelay=${minDelaySeconds}s)`);
  console.log("DaoGovernor:         ", await governor.getAddress());
  console.log("TreasuryVault:       ", await vault.getAddress(), "(owner=Timelock, cap=25%)");
  console.log("CouncilBadgeNFT:     ", await badge.getAddress(), "(ISSUER_ROLE=Timelock, soulbound=true)");
  console.log("Deployer still Timelock Admin?:", await timelock.hasRole(await timelock.DEFAULT_ADMIN_ROLE(), deployer.address));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
