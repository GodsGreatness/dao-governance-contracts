# Sentinel DAO Governance Contracts (`dao-governance-contracts`)

[![Smart Contracts CI — Compile, Test, Gas & Coverage](https://github.com/GodsGreatness/dao-governance-contracts/actions/workflows/ci.yml/badge.svg)](https://github.com/GodsGreatness/dao-governance-contracts/actions/workflows/ci.yml)
![Solidity 0.8.28](https://img.shields.io/badge/Solidity-0.8.28-363636?logo=solidity)
![OpenZeppelin v5](https://img.shields.io/badge/OpenZeppelin-v5.1-4E5EE4)
![Hardhat](https://img.shields.io/badge/Hardhat-2.28-FFF100?logo=ethereum)

A production-grade **On-Chain DAO Governance, Timelock Treasury Vault & Soulbound Credential Protocol** written in **Solidity `0.8.28`** using **OpenZeppelin Contracts v5** and **Hardhat**, featuring flash-loan snapshot resistance, reentrancy exploit verification, gas profiling, and Solidity code coverage.

---

## Protocol Architecture

```text
dao-governance-contracts/
├── contracts/
│   ├── GovToken.sol             # ERC-20 + ERC20Permit + ERC20Votes (10M MAX_SUPPLY cap)
│   ├── GovernanceTimelock.sol   # TimelockController enforcing mandatory execution delay
│   ├── DaoGovernor.sol          # GovernorVotes + QuorumFraction (10%) + TimelockControl
│   ├── TreasuryVault.sol        # DAO-owned vault (ReentrancyGuard, Pausable, 25% payout cap)
│   ├── CouncilBadgeNFT.sol      # Soulbound-by-default ERC-721 governance credential NFT
│   └── mocks/ReentrantAttacker.sol
├── test/                        # Security, exploit & full DAO lifecycle Mocha/Chai tests
├── scripts/
│   ├── deploy.ts                # Full protocol deploy + admin role renunciation
│   └── simulate-governance.ts   # End-to-end live governance simulation CLI
├── docs/
│   ├── architecture.md          # Contract & proposal state-machine diagrams
│   └── security.md              # Threat model & exploit mitigation matrix
└── .github/workflows/ci.yml     # Automated compile, test, gas, coverage & simulation CI
```

See [docs/architecture.md](docs/architecture.md) and [docs/security.md](docs/security.md) for Mermaid diagrams and the security threat matrix.

---

## Measured Gas Benchmarks (`Solidity 0.8.28`, Optimizer `runs=200`)

Measured directly from `npm run gas`:

| Contract | Method / Deployment | Avg Gas |
| :--- | :--- | :---: |
| `GovToken` | Deployment | `2,168,831` |
| `GovernanceTimelock` | Deployment | `1,558,892` |
| `DaoGovernor` | Deployment | `3,950,166` |
| `TreasuryVault` | Deployment | `778,193` |
| `CouncilBadgeNFT` | Deployment | `1,704,804` |
| `GovToken` | `delegate()` | `95,684` |
| `DaoGovernor` | `propose()` | `78,562` |
| `DaoGovernor` | `castVote()` | `78,236` |
| `DaoGovernor` | `queue()` | `148,211` |
| `DaoGovernor` | `execute()` | `154,743` |
| `TreasuryVault` | `releaseEth()` | `41,798` |
| `CouncilBadgeNFT` | `issueBadge()` | `133,054` |

## Code Coverage (`solidity-coverage`)

Measured from `npm run coverage`:

| File | Statements | Branches | Functions | Lines |
| :--- | :---: | :---: | :---: | :---: |
| `GovernanceTimelock.sol` | **100.00%** | **100.00%** | **100.00%** | **100.00%** |
| `CouncilBadgeNFT.sol` | **89.47%** | 66.67% | 77.78% | **91.67%** |
| `TreasuryVault.sol` | **88.46%** | 50.00% | 87.50% | 75.68% |
| `GovToken.sol` | **83.33%** | 50.00% | 75.00% | 73.33% |
| `DaoGovernor.sol` | **80.00%** | **100.00%** | 81.82% | 80.00% |
| **All Contracts** | **86.76%** | 52.56% | **82.86%** | **80.65%** |

---

## Quick Start

```bash
npm install

# Compile contracts & generate TypeChain typings
npm run compile

# Run full unit & exploit test suite (7/7 tests)
npm run test

# Generate gas consumption table
npm run gas

# Run solidity-coverage analysis
npm run coverage

# Execute live end-to-end DAO proposal & execution simulation
npm run simulate
```

---

## Security Highlights Tested

1. **Flash-Loan Voting Resistance**: `DaoGovernanceLifecycle.test.ts` acquires `400,000 SGT` *after* the proposal snapshot block locks and verifies voting weight on that proposal remains strictly `0`.
2. **Reentrancy Exploit Protection**: `TreasuryVault.test.ts` executes a live attack using `ReentrantAttacker.sol` attempting a recursive callback on `releaseEth()`, verifying `ReentrancyGuard` blocks the re-entrant drain.
3. **Timelock & Decentralization**: Premature execution before `minDelay` reverts; post-deploy script renounces `DEFAULT_ADMIN_ROLE` so only DAO votes control `TreasuryVault` and `CouncilBadgeNFT`.
4. **Soulbound Credential Integrity**: `CouncilBadgeNFT` blocks peer-to-peer transfers (`SoulboundTransferBlocked`) while preserving DAO minting and revocation.

---

## License

MIT License — see [LICENSE](LICENSE).
