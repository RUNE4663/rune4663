// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ERC721Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC721/ERC721Upgradeable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {RuneMirrorToken} from "./RuneMirrorToken.sol";
import {RuneOriginRegistry} from "./RuneOriginRegistry.sol";

/// @title RuneEditions — burn-to-mint editions with Bitcoin-block randomness and a 0%-fee listing book
contract RuneEditions is UUPSUpgradeable, AccessControlUpgradeable, ERC721Upgradeable, PausableUpgradeable, ReentrancyGuardTransient {
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    struct Collection {
        uint128 burnPerMint;
        uint32 maxEditions;
        uint32 minted;
        bool active;
    }

    struct Edition {
        uint256 artifactId;
        uint64 seedHeight;
        uint32 serial;
    }

    RuneOriginRegistry public registry;
    mapping(uint256 => Collection) public collections;
    mapping(uint256 => Edition) public editions;
    mapping(uint64 => bytes32) public btcBlockHash;
    mapping(uint256 => uint256) public listingPrice;
    uint64 public latestBtcHeight;
    uint256 public nextTokenId;
    string private _base;

    event CollectionConfigured(uint256 indexed artifactId, uint128 burnPerMint, uint32 maxEditions);
    event EditionMinted(uint256 indexed tokenId, uint256 indexed artifactId, address indexed minter, uint32 serial, uint64 seedHeight, uint256 burned);
    event BtcBlockPosted(uint64 indexed height, bytes32 blockHash);
    event Listed(uint256 indexed tokenId, address indexed seller, uint256 price);
    event Unlisted(uint256 indexed tokenId);
    event Sold(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price);

    error InvalidInput();
    error NotCreator();
    error SoldOut();
    error NotListed();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address admin, address operator, RuneOriginRegistry registry_, string calldata baseURI) external initializer {
        if (admin == address(0) || operator == address(0) || address(registry_) == address(0)) revert InvalidInput();
        __AccessControl_init();
        __Pausable_init();
        __ERC721_init("RUNE4663 Artifact Editions", "R4663ED");
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(UPGRADER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
        _grantRole(OPERATOR_ROLE, operator);
        registry = registry_;
        _base = baseURI;
        nextTokenId = 1;
    }

    function configure(uint256 artifactId, uint128 burnPerMint, uint32 maxEditions) external {
        RuneOriginRegistry.Artifact memory a = registry.artifact(artifactId);
        if (a.creator != msg.sender) revert NotCreator();
        if (a.token == address(0) || burnPerMint == 0 || maxEditions == 0 || maxEditions < collections[artifactId].minted) revert InvalidInput();
        Collection storage c = collections[artifactId];
        c.burnPerMint = burnPerMint;
        c.maxEditions = maxEditions;
        c.active = true;
        emit CollectionConfigured(artifactId, burnPerMint, maxEditions);
    }

    /// Burns mirror tokens (needs allowance); traits resolve from the next Bitcoin block hash posted after mint.
    function mint(uint256 artifactId) external whenNotPaused nonReentrant returns (uint256 tokenId) {
        Collection storage c = collections[artifactId];
        if (!c.active) revert InvalidInput();
        if (c.minted >= c.maxEditions) revert SoldOut();
        address token = registry.artifact(artifactId).token;
        RuneMirrorToken(token).burnFrom(msg.sender, c.burnPerMint);
        c.minted += 1;
        tokenId = nextTokenId++;
        uint64 seedHeight = latestBtcHeight + 1;
        editions[tokenId] = Edition(artifactId, seedHeight, c.minted);
        _safeMint(msg.sender, tokenId);
        emit EditionMinted(tokenId, artifactId, msg.sender, c.minted, seedHeight, c.burnPerMint);
    }

    function postBtcBlock(uint64 height, bytes32 blockHash) external onlyRole(OPERATOR_ROLE) {
        if (height <= latestBtcHeight || blockHash == bytes32(0)) revert InvalidInput();
        latestBtcHeight = height;
        btcBlockHash[height] = blockHash;
        emit BtcBlockPosted(height, blockHash);
    }

    /// Zero until the seed block is posted.
    function seedOf(uint256 tokenId) public view returns (bytes32) {
        bytes32 h = btcBlockHash[editions[tokenId].seedHeight];
        return h == bytes32(0) ? bytes32(0) : keccak256(abi.encode(h, tokenId));
    }

    function list(uint256 tokenId, uint256 price) external whenNotPaused {
        if (ownerOf(tokenId) != msg.sender || price == 0) revert InvalidInput();
        listingPrice[tokenId] = price;
        emit Listed(tokenId, msg.sender, price);
    }

    function unlist(uint256 tokenId) external {
        if (ownerOf(tokenId) != msg.sender) revert InvalidInput();
        delete listingPrice[tokenId];
        emit Unlisted(tokenId);
    }

    function buy(uint256 tokenId) external payable whenNotPaused nonReentrant {
        uint256 price = listingPrice[tokenId];
        if (price == 0) revert NotListed();
        if (msg.value != price) revert InvalidInput();
        address seller = ownerOf(tokenId);
        delete listingPrice[tokenId];
        _transfer(seller, msg.sender, tokenId);
        emit Sold(tokenId, seller, msg.sender, price);
        (bool ok, ) = seller.call{value: price}("");
        require(ok);
    }

    /// Pause stops mints, listings and sales; unlisting and plain transfers stay open.
    function pause() external onlyRole(PAUSER_ROLE) { _pause(); }
    function unpause() external onlyRole(PAUSER_ROLE) { _unpause(); }

    function setBaseURI(string calldata baseURI) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _base = baseURI;
    }

    function supportsInterface(bytes4 id) public view override(AccessControlUpgradeable, ERC721Upgradeable) returns (bool) {
        return super.supportsInterface(id);
    }

    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = super._update(to, tokenId, auth);
        if (listingPrice[tokenId] != 0) {
            delete listingPrice[tokenId];
            emit Unlisted(tokenId);
        }
    }

    function _baseURI() internal view override returns (string memory) {
        return _base;
    }

    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
