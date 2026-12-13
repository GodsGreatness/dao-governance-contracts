// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface ITreasuryVault {
    function releaseEth(address payable recipient, uint256 amount, string calldata reason) external;
}

/**
 * @title ReentrantAttacker
 * @notice Security test harness attempting a recursive re-entrancy exploit against [TreasuryVault].
 */
contract ReentrantAttacker {
    ITreasuryVault public immutable vault;
    uint256 public attackCount;
    bool public reentrancySucceeded;

    constructor(address vaultAddress) {
        vault = ITreasuryVault(vaultAddress);
    }

    function triggerAttack(uint256 amount) external {
        vault.releaseEth(payable(address(this)), amount, "initial-call");
    }

    receive() external payable {
        if (attackCount < 1) {
            attackCount++;
            try vault.releaseEth(payable(address(this)), msg.value, "reentrant-call") {
                reentrancySucceeded = true;
            } catch {
                reentrancySucceeded = false;
            }
        }
    }
}
