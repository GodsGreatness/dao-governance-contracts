// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title TreasuryVault
 * @notice DAO-owned treasury holding ETH and ERC-20 reserves with defense-in-depth protections:
 *         - Ownership assigned to [GovernanceTimelock] so only voted & delayed proposals release funds
 *         - [ReentrancyGuard] against malicious recipient fallbacks
 *         - Per-transaction disbursement cap (`maxSingleDisbursementBps`, default 25%)
 *         - Emergency [Pausable] circuit breaker
 */
contract TreasuryVault is Ownable, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_BPS = 10_000;
    uint256 public maxSingleDisbursementBps;

    error ZeroAddress();
    error ZeroAmount();
    error InvalidBps(uint256 bps);
    error InsufficientVaultBalance(uint256 requested, uint256 available);
    error ExceedsSingleDisbursementCap(uint256 requested, uint256 maxAllowed);
    error EthTransferFailed(address recipient, uint256 amount);

    event EthDeposited(address indexed sender, uint256 amount);
    event EthDisbursed(address indexed recipient, uint256 amount, string reason);
    event TokenDisbursed(address indexed token, address indexed recipient, uint256 amount, string reason);
    event DisbursementCapUpdated(uint256 previousBps, uint256 newBps);

    constructor(address initialOwner, uint256 initialCapBps) Ownable(initialOwner) {
        if (initialCapBps == 0 || initialCapBps > MAX_BPS) {
            revert InvalidBps(initialCapBps);
        }
        maxSingleDisbursementBps = initialCapBps;
    }

    receive() external payable {
        if (msg.value > 0) {
            emit EthDeposited(msg.sender, msg.value);
        }
    }

    function depositEth() external payable {
        if (msg.value == 0) revert ZeroAmount();
        emit EthDeposited(msg.sender, msg.value);
    }

    /**
     * @notice Releases ETH to [recipient], bounded by `maxSingleDisbursementBps` of current balance.
     */
    function releaseEth(address payable recipient, uint256 amount, string calldata reason)
        external
        onlyOwner
        whenNotPaused
        nonReentrant
    {
        if (recipient == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();

        uint256 balance = address(this).balance;
        if (amount > balance) {
            revert InsufficientVaultBalance(amount, balance);
        }

        uint256 capAllowed = (balance * maxSingleDisbursementBps) / MAX_BPS;
        if (amount > capAllowed) {
            revert ExceedsSingleDisbursementCap(amount, capAllowed);
        }

        emit EthDisbursed(recipient, amount, reason);

        (bool success,) = recipient.call{value: amount}("");
        if (!success) {
            revert EthTransferFailed(recipient, amount);
        }
    }

    /**
     * @notice Releases ERC-20 tokens to [recipient], bounded by `maxSingleDisbursementBps`.
     */
    function releaseERC20(IERC20 token, address recipient, uint256 amount, string calldata reason)
        external
        onlyOwner
        whenNotPaused
        nonReentrant
    {
        if (address(token) == address(0) || recipient == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();

        uint256 balance = token.balanceOf(address(this));
        if (amount > balance) {
            revert InsufficientVaultBalance(amount, balance);
        }

        uint256 capAllowed = (balance * maxSingleDisbursementBps) / MAX_BPS;
        if (amount > capAllowed) {
            revert ExceedsSingleDisbursementCap(amount, capAllowed);
        }

        emit TokenDisbursed(address(token), recipient, amount, reason);
        token.safeTransfer(recipient, amount);
    }

    function setMaxSingleDisbursementBps(uint256 newBps) external onlyOwner {
        if (newBps == 0 || newBps > MAX_BPS) {
            revert InvalidBps(newBps);
        }
        uint256 previous = maxSingleDisbursementBps;
        maxSingleDisbursementBps = newBps;
        emit DisbursementCapUpdated(previous, newBps);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function ethBalance() external view returns (uint256) {
        return address(this).balance;
    }
}
