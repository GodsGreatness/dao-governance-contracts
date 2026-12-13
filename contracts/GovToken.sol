// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {ERC20Votes} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Nonces} from "@openzeppelin/contracts/utils/Nonces.sol";

/**
 * @title GovToken
 * @notice ERC-20 governance token with historical voting-power snapshots (ERC20Votes),
 *         gasless signature delegation (ERC20Permit), burn support, and a hard immutable cap.
 */
contract GovToken is ERC20, ERC20Burnable, ERC20Permit, ERC20Votes, AccessControl {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    uint256 public constant MAX_SUPPLY = 10_000_000 * 10 ** 18;

    error SupplyCapExceeded(uint256 requested, uint256 available);
    error ZeroAddress();

    constructor(address initialAdmin, address initialHolder, uint256 initialMint)
        ERC20("Sentinel Governance Token", "SGT")
        ERC20Permit("Sentinel Governance Token")
    {
        if (initialAdmin == address(0) || initialHolder == address(0)) {
            revert ZeroAddress();
        }
        if (initialMint > MAX_SUPPLY) {
            revert SupplyCapExceeded(initialMint, MAX_SUPPLY);
        }

        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(MINTER_ROLE, initialAdmin);

        if (initialMint > 0) {
            _mint(initialHolder, initialMint);
        }
    }

    /**
     * @notice Mints additional governance tokens up to [MAX_SUPPLY].
     */
    function mint(address to, uint256 amount) external onlyRole(MINTER_ROLE) {
        if (to == address(0)) revert ZeroAddress();
        uint256 available = MAX_SUPPLY - totalSupply();
        if (amount > available) {
            revert SupplyCapExceeded(amount, available);
        }
        _mint(to, amount);
    }

    // Required OpenZeppelin v5 overrides for ERC20Votes & ERC20Permit

    function _update(address from, address to, uint256 value) internal override(ERC20, ERC20Votes) {
        super._update(from, to, value);
    }

    function nonces(address owner) public view override(ERC20Permit, Nonces) returns (uint256) {
        return super.nonces(owner);
    }
}
