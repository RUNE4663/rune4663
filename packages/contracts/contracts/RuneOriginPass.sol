// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";

interface IOriginPassVerifier {
    function verifyProof(uint256[2] calldata a, uint256[2][2] calldata b, uint256[2] calldata c, uint256[4] calldata pub) external view returns (bool);
}

/// @title RuneOriginPass — snapshot Merkle roots + nullifiers; holders prove eligibility with Groth16, no address mapping stored
contract RuneOriginPass is UUPSUpgradeable, AccessControlUpgradeable {
    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");
    bytes32 public constant CONSUMER_ROLE = keccak256("CONSUMER_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    uint256 internal constant FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617;

    struct Proof {
        uint256 root;
        uint256 nullifierHash;
        uint256[2] a;
        uint256[2][2] b;
        uint256[2] c;
    }

    IOriginPassVerifier public verifier;
    uint256 public currentRoot;
    uint256 public issuedCount;
    mapping(uint256 => uint64) public rootPublishedAt;
    mapping(uint256 => bool) public nullifierUsed;

    event RootPublished(uint256 indexed root, uint256 issuedCount, string ruleSummary);
    event PassUsed(uint256 indexed nullifierHash, uint256 indexed scope, address indexed signal);

    error UnknownRoot();
    error NullifierUsed();
    error InvalidProof();
    error InvalidInput();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address admin, address issuer, IOriginPassVerifier verifier_) external initializer {
        if (admin == address(0) || issuer == address(0) || address(verifier_) == address(0)) revert InvalidInput();
        __AccessControl_init();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(UPGRADER_ROLE, admin);
        _grantRole(ISSUER_ROLE, issuer);
        verifier = verifier_;
    }

    function publishRoot(uint256 root, uint256 count, string calldata ruleSummary) external onlyRole(ISSUER_ROLE) {
        if (root == 0 || root >= FIELD) revert InvalidInput();
        currentRoot = root;
        issuedCount = count;
        rootPublishedAt[root] = uint64(block.timestamp);
        emit RootPublished(root, count, ruleSummary);
    }

    function scopeOf(address consumer, uint256 context) public pure returns (uint256) {
        return uint256(keccak256(abi.encode(consumer, context))) % FIELD;
    }

    function signalOf(address account) public pure returns (uint256) {
        return uint256(keccak256(abi.encode(account))) % FIELD;
    }

    /// Consumers (Blind Batch) burn a nullifier for their scope; the proof is bound to `account`.
    function consume(Proof calldata p, uint256 context, address account) external onlyRole(CONSUMER_ROLE) {
        _use(p, scopeOf(msg.sender, context), account);
    }

    /// Direct claim: proves eligibility for the global scope from the caller's wallet.
    function claim(Proof calldata p) external {
        _use(p, scopeOf(address(this), 0), msg.sender);
    }

    function setVerifier(IOriginPassVerifier v) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (address(v) == address(0)) revert InvalidInput();
        verifier = v;
    }

    function _use(Proof calldata p, uint256 scope, address account) private {
        if (rootPublishedAt[p.root] == 0) revert UnknownRoot();
        if (nullifierUsed[p.nullifierHash]) revert NullifierUsed();
        uint256[4] memory pub = [p.root, p.nullifierHash, scope, signalOf(account)];
        if (!verifier.verifyProof(p.a, p.b, p.c, pub)) revert InvalidProof();
        nullifierUsed[p.nullifierHash] = true;
        emit PassUsed(p.nullifierHash, scope, account);
    }

    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
