# Security Model & Threat Mitigation Matrix

Sentinel DAO is designed with defense-in-depth protections against common smart-contract governance and treasury exploits.

| Attack Vector / Threat | Mitigation Mechanism | Implementation |
| :--- | :--- | :--- |
| **Flash-Loan Voting Manipulation** | Historical block-number voting checkpoints captured when a proposal exits `votingDelay`. Tokens acquired or delegated after the snapshot carry zero weight for that proposal. | `GovToken` (`ERC20Votes`) + `DaoGovernor` (`GovernorVotes`) |
| **Instant Hostile Proposal Execution** | Mandatory `minDelay` waiting window enforced by `GovernanceTimelock` between `queue()` and `execute()`, allowing stakeholders to exit or react before state changes execute. | `GovernanceTimelock` (`TimelockController`) |
| **Treasury Reentrancy Attack** | Non-reentrant lock (`nonReentrant`) + Checks-Effects-Interactions ordering (`EthDisbursed` emitted before low-level `.call{value: amount}("")`). Verified against `ReentrantAttacker.sol`. | `TreasuryVault.releaseEth` / `releaseERC20` |
| **Single-Transaction Treasury Drain** | Percentage cap (`maxSingleDisbursementBps`, default `2500` = 25%) bounds every single ETH or ERC-20 payout relative to current vault balance. | `TreasuryVault` (`ExceedsSingleDisbursementCap`) |
| **Emergency Exploit Containment** | `Pausable` circuit breaker freezes all ETH and ERC-20 withdrawals while keeping deposits and governance intact. | `TreasuryVault.pause()` / `unpause()` |
| **Privilege Persistence by Deployer** | Deployment script transfers Vault/NFT authority to `GovernanceTimelock` and renounces `DEFAULT_ADMIN_ROLE` from the deployer EOA. | `scripts/deploy.ts` |
| **Governance Credential / Vote Buying** | `CouncilBadgeNFT` overrides `_update` to revert all peer-to-peer transfers (`SoulboundTransferBlocked`) while allowing DAO issuance & revocation. | `CouncilBadgeNFT._update` |
| **Unbounded Token Inflation** | `GovToken.mint()` checks `MAX_SUPPLY` (`10,000,000 * 10^18`) and reverts with `SupplyCapExceeded` before minting. | `GovToken.mint()` |

---

## Automated Security Verification
Every CI run executes:
- **Unit & Exploit Tests** (`npm run test`): Includes active `ReentrantAttacker` fallback exploit test and post-snapshot flash-loan token transfer test.
- **Line & Branch Coverage** (`npm run coverage`): Enforces thorough branch testing across revert conditions and state transitions.
- **Gas Profiling** (`npm run gas`): Tracks deployment and execution gas costs across contract upgrades.
