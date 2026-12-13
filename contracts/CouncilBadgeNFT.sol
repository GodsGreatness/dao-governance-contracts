// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title CouncilBadgeNFT
 * @notice Soulbound-by-default ERC-721 credential NFT issued by DAO governance proposals
 *         to recognize core contributors, security reviewers, or elected council delegates.
 *         Peer-to-peer transfers are blocked while `soulboundEnabled` is true; minting and revocation remain permitted.
 */
contract CouncilBadgeNFT is ERC721, ERC721URIStorage, AccessControl {
    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");

    uint256 private _nextTokenId = 1;
    bool public soulboundEnabled = true;

    mapping(uint256 tokenId => string) private _roleTitles;

    error ZeroAddress();
    error SoulboundTransferBlocked();

    event BadgeIssued(uint256 indexed tokenId, address indexed recipient, string roleTitle, string metadataUri);
    event BadgeRevoked(uint256 indexed tokenId, address indexed previousHolder);
    event SoulboundModeUpdated(bool enabled);

    constructor(address initialAdmin) ERC721("Sentinel Council Badge", "SCB") {
        if (initialAdmin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(ISSUER_ROLE, initialAdmin);
    }

    function issueBadge(address to, string calldata metadataUri, string calldata roleTitle)
        external
        onlyRole(ISSUER_ROLE)
        returns (uint256 tokenId)
    {
        if (to == address(0)) revert ZeroAddress();
        tokenId = _nextTokenId++;
        _safeMint(to, tokenId);
        _setTokenURI(tokenId, metadataUri);
        _roleTitles[tokenId] = roleTitle;
        emit BadgeIssued(tokenId, to, roleTitle, metadataUri);
    }

    function revokeBadge(uint256 tokenId) external onlyRole(ISSUER_ROLE) {
        address holder = ownerOf(tokenId);
        delete _roleTitles[tokenId];
        _burn(tokenId);
        emit BadgeRevoked(tokenId, holder);
    }

    function setSoulboundEnabled(bool enabled) external onlyRole(DEFAULT_ADMIN_ROLE) {
        soulboundEnabled = enabled;
        emit SoulboundModeUpdated(enabled);
    }

    function roleTitleOf(uint256 tokenId) external view returns (string memory) {
        _requireOwned(tokenId);
        return _roleTitles[tokenId];
    }

    function totalIssued() external view returns (uint256) {
        return _nextTokenId - 1;
    }

    function _update(address to, uint256 tokenId, address auth)
        internal
        override(ERC721)
        returns (address previousOwner)
    {
        address from = _ownerOf(tokenId);
        // Allow minting (from == 0) and burning/revocation (to == 0); block transfers when soulbound
        if (soulboundEnabled && from != address(0) && to != address(0)) {
            revert SoulboundTransferBlocked();
        }
        return super._update(to, tokenId, auth);
    }

    function tokenURI(uint256 tokenId) public view override(ERC721, ERC721URIStorage) returns (string memory) {
        return super.tokenURI(tokenId);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, ERC721URIStorage, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
