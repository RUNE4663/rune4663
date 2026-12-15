// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/// @title RuneRewardRounds — holder reward pools funded by Market Charter fees, paid in Merkle-claim rounds
contract RuneRewardRounds is UUPSUpgradeable, AccessControlUpgradeable, ReentrancyGuardTransient {
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    struct Round {
        uint256 artifactId;
        bytes32 merkleRoot;
        uint128 total;
        uint128 claimed;
        uint64 snapshotBlock;
        uint64 claimDeadline;
        uint32 minHoldSeconds;
        uint32 holders;
        uint128 capPerHolder;
        uint128 minPayout;
        bool closed;
    }

    mapping(uint256 => uint256) public pool;
    mapping(uint256 => Round) public rounds;
    mapping(uint256 => mapping(address => bool)) public claimedBy;
    uint256 public roundCount;

    event Funded(uint256 indexed artifactId, address indexed from, uint256 amount);
    event RoundPosted(uint256 indexed roundId, uint256 indexed artifactId, bytes32 merkleRoot, uint256 total, uint32 holders, uint64 snapshotBlock, uint32 minHoldSeconds, uint128 capPerHolder, uint128 minPayout, uint64 claimDeadline);
    event RewardClaimed(uint256 indexed roundId, address indexed account, uint256 amount);
    event RoundClosed(uint256 indexed roundId, uint256 returned);

    error InvalidInput();
    error NotClaimable();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address admin, address operator) external initializer {
        if (admin == address(0) || operator == address(0)) revert InvalidInput();
        __AccessControl_init();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(UPGRADER_ROLE, admin);
        _grantRole(OPERATOR_ROLE, operator);
    }

    function fund(uint256 artifactId) external payable {
        if (msg.value == 0) revert InvalidInput();
        pool[artifactId] += msg.value;
        emit Funded(artifactId, msg.sender, msg.value);
    }

    /// Distribution is computed off-chain by the indexer from holding durations and is reproducible from public events.
    function postRound(Round calldata r) external onlyRole(OPERATOR_ROLE) returns (uint256 id) {
        if (r.merkleRoot == bytes32(0) || r.total == 0 || r.total > pool[r.artifactId] || r.claimDeadline <= block.timestamp || r.claimed != 0 || r.closed) revert InvalidInput();
        if (r.holders == 0 || (r.capPerHolder != 0 && uint256(r.capPerHolder) * r.holders < r.total)) revert InvalidInput();
        pool[r.artifactId] -= r.total;
        id = ++roundCount;
        rounds[id] = r;
        emit RoundPosted(id, r.artifactId, r.merkleRoot, r.total, r.holders, r.snapshotBlock, r.minHoldSeconds, r.capPerHolder, r.minPayout, r.claimDeadline);
    }

    function claim(uint256 roundId, uint256 amount, bytes32[] calldata proof) external nonReentrant {
        Round storage r = rounds[roundId];
        if (r.closed || block.timestamp > r.claimDeadline || claimedBy[roundId][msg.sender]) revert NotClaimable();
        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(msg.sender, amount))));
        if (!MerkleProof.verifyCalldata(proof, r.merkleRoot, leaf)) revert NotClaimable();
        if (r.claimed + amount > r.total) revert NotClaimable();
        claimedBy[roundId][msg.sender] = true;
        r.claimed += uint128(amount);
        emit RewardClaimed(roundId, msg.sender, amount);
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok);
    }

    /// After the deadline, anyone returns unclaimed rewards to the market pool.
    function closeRound(uint256 roundId) external {
        Round storage r = rounds[roundId];
        if (r.total == 0 || r.closed || block.timestamp <= r.claimDeadline) revert NotClaimable();
        r.closed = true;
        uint256 back = r.total - r.claimed;
        pool[r.artifactId] += back;
        emit RoundClosed(roundId, back);
    }

    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
