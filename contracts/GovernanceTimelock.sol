// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

/**
 * @title GovernanceTimelock
 * @notice Enforces a mandatory execution delay (`minDelay`) between proposal approval
 *         in [DaoGovernor] and on-chain execution against [TreasuryVault] or [CouncilBadgeNFT].
 *         This delay window gives token holders and monitors time to inspect queued actions.
 */
contract GovernanceTimelock is TimelockController {
    /**
     * @param minDelay Minimum waiting period in seconds before a queued proposal executes.
     * @param proposers Addresses allowed to schedule operations (the DaoGovernor contract).
     * @param executors Addresses allowed to execute matured operations (address(0) = anyone).
     * @param admin Optional initial admin for post-deploy wiring; should renounce after setup.
     */
    constructor(
        uint256 minDelay,
        address[] memory proposers,
        address[] memory executors,
        address admin
    ) TimelockController(minDelay, proposers, executors, admin) {}
}
