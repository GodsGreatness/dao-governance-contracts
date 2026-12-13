# Protocol Architecture — Sentinel DAO Governance

Sentinel DAO implements an end-to-end decentralized governance and treasury protocol composed of five interacting smart contracts built on **OpenZeppelin Contracts v5** and **Solidity 0.8.28**.

---

## Contract Interaction Diagram

```mermaid
flowchart TB
    VOTER["Token Holders & Delegates"] -->|1. delegate() / castVote()| GOV["DaoGovernor\n(Governor + Votes + QuorumFraction + TimelockControl)"]
    TOKEN["GovToken (SGT)\n(ERC20Votes + ERC20Permit + 10M Cap)"] -->|Historical Vote Checkpoints| GOV
    GOV -->|2. queue() with minDelay| TL["GovernanceTimelock\n(TimelockController)"]
    TL -->|3. releaseEth / releaseERC20\n(onlyOwner)| VAULT["TreasuryVault\n(Ownable + ReentrancyGuard + Pausable + 25% Cap)"]
    TL -->|3. issueBadge / revokeBadge\n(ISSUER_ROLE)| BADGE["CouncilBadgeNFT (SCB)\n(Soulbound ERC721 + URIStorage)"]
```

---

## Proposal Lifecycle & Timelock State Machine

```mermaid
stateDiagram-v2
    [*] --> Pending: propose(targets, values, calldatas, desc)
    Pending --> Active: votingDelay elapsed\n(snapshot block fixed)
    Active --> Defeated: votingPeriod ends &\nAgainst >= For OR < quorum
    Active --> Succeeded: votingPeriod ends &\nFor > Against AND >= 10% quorum
    Succeeded --> Queued: queue() schedules in GovernanceTimelock
    Queued --> Executed: minDelay elapsed & execute() called
    Queued --> Canceled: cancel() before execution
```

---

## Decentralization & Role Separation

At deployment (`scripts/deploy.ts`):
1. `DaoGovernor` receives `PROPOSER_ROLE` on `GovernanceTimelock`.
2. `EXECUTOR_ROLE` on `GovernanceTimelock` is opened to `address(0)` so any participant can trigger matured proposals after `minDelay`.
3. The deployer **renounces `DEFAULT_ADMIN_ROLE`** on `GovernanceTimelock` — removing centralized backdoor control.
4. `TreasuryVault` sets `owner = GovernanceTimelock`.
5. `CouncilBadgeNFT` grants `DEFAULT_ADMIN_ROLE` and `ISSUER_ROLE` exclusively to `GovernanceTimelock`.
