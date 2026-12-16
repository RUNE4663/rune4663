// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {RuneOriginPass} from "./RuneOriginPass.sol";

interface IRuneLaunchpadBatch {
    function batchBuy(uint256 artifactId) external payable returns (uint256);
    function markets(uint256 artifactId) external view returns (
        address creator, address token, uint16 feeBps, uint16 rewardShareBps, uint32 antiSnipeEnds, uint96 antiSnipeMaxEth,
        bool native, bool flowing, bool batchPending, uint32 tradingOpensAt, uint128 virtualEth, uint128 realEth,
        uint256 tokenReserve, uint256 supply, uint256 creatorClaimable, uint256 rewardsAccrued
    );
}

/// @title RuneBlindBatch — sealed commitments, one clearing price, wallet cap, refunds and claims
contract RuneBlindBatch is UUPSUpgradeable, AccessControlUpgradeable, PausableUpgradeable, ReentrancyGuardTransient {
    using SafeERC20 for IERC20;

    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    struct Batch {
        uint64 commitEnd;
        uint64 revealEnd;
        uint96 walletCap;
        bool requirePass;
        bool settled;
        uint32 participants;
        uint32 revealedCount;
        uint256 totalDeposits;
        uint256 totalRevealed;
        uint256 tokensOut;
    }

    struct Entry {
        bytes32 commitment;
        uint128 deposit;
        uint128 revealed;
        bool claimed;
    }

    IRuneLaunchpadBatch public launchpad;
    RuneOriginPass public originPass;
    mapping(uint256 => Batch) public batches;
    mapping(uint256 => mapping(address => Entry)) public entries;

    event BatchOpened(uint256 indexed artifactId, uint64 commitEnd, uint64 revealEnd, uint96 walletCap, bool requirePass);
    event Committed(uint256 indexed artifactId, address indexed account, bytes32 commitment, uint256 deposit);
    event Revealed(uint256 indexed artifactId, address indexed account, uint256 amount);
    event Settled(uint256 indexed artifactId, uint256 totalRevealed, uint256 tokensOut, uint256 clearingPriceE18);
    event Claimed(uint256 indexed artifactId, address indexed account, uint256 tokens, uint256 refund);

    error InvalidInput();
    error WrongPhase();
    error AlreadyCommitted();
    error BadReveal();
    error NotLaunchpad();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address admin, IRuneLaunchpadBatch launchpad_, RuneOriginPass pass_) external initializer {
        if (admin == address(0) || address(launchpad_) == address(0) || address(pass_) == address(0)) revert InvalidInput();
        __AccessControl_init();
        __Pausable_init();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(UPGRADER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
        launchpad = launchpad_;
        originPass = pass_;
    }

    function open(uint256 artifactId, uint64 commitEnd, uint64 revealEnd, uint96 walletCap, bool requirePass) external {
        if (msg.sender != address(launchpad)) revert NotLaunchpad();
        if (batches[artifactId].revealEnd != 0 || commitEnd <= block.timestamp || revealEnd <= commitEnd || walletCap == 0) revert InvalidInput();
        batches[artifactId] = Batch(commitEnd, revealEnd, walletCap, requirePass, false, 0, 0, 0, 0, 0);
        emit BatchOpened(artifactId, commitEnd, revealEnd, walletCap, requirePass);
    }

    /// commitment = keccak256(abi.encode(artifactId, account, amount, salt)); deposit may exceed amount to mask it.
    function commit(uint256 artifactId, bytes32 commitment, RuneOriginPass.Proof calldata pass) external payable whenNotPaused nonReentrant {
        Batch storage b = batches[artifactId];
        if (b.revealEnd == 0 || block.timestamp >= b.commitEnd) revert WrongPhase();
        Entry storage e = entries[artifactId][msg.sender];
        if (e.deposit != 0) revert AlreadyCommitted();
        if (msg.value == 0 || msg.value > type(uint128).max || commitment == bytes32(0)) revert InvalidInput();
        e.commitment = commitment;
        e.deposit = uint128(msg.value);
        b.participants += 1;
        b.totalDeposits += msg.value;
        emit Committed(artifactId, msg.sender, commitment, msg.value);
        if (b.requirePass) originPass.consume(pass, artifactId, msg.sender);
    }

    function reveal(uint256 artifactId, uint256 amount, bytes32 salt) external {
        Batch storage b = batches[artifactId];
        if (block.timestamp < b.commitEnd || block.timestamp >= b.revealEnd) revert WrongPhase();
        Entry storage e = entries[artifactId][msg.sender];
        if (e.revealed != 0 || e.deposit == 0) revert BadReveal();
        if (keccak256(abi.encode(artifactId, msg.sender, amount, salt)) != e.commitment) revert BadReveal();
        if (amount == 0 || amount > e.deposit || amount > b.walletCap) revert BadReveal();
        e.revealed = uint128(amount);
        b.revealedCount += 1;
        b.totalRevealed += amount;
        emit Revealed(artifactId, msg.sender, amount);
    }

    /// Permissionless: executes the single clearing buy once the reveal window closes.
    function settle(uint256 artifactId) external nonReentrant {
        Batch storage b = batches[artifactId];
        if (b.revealEnd == 0 || b.settled || block.timestamp < b.revealEnd) revert WrongPhase();
        b.settled = true;
        uint256 out = launchpad.batchBuy{value: b.totalRevealed}(artifactId);
        b.tokensOut = out;
        uint256 price = out == 0 ? 0 : Math.mulDiv(b.totalRevealed, 1e18, out);
        emit Settled(artifactId, b.totalRevealed, out, price);
    }

    function claim(uint256 artifactId) external nonReentrant {
        Batch storage b = batches[artifactId];
        if (!b.settled) revert WrongPhase();
        Entry storage e = entries[artifactId][msg.sender];
        if (e.deposit == 0 || e.claimed) revert InvalidInput();
        e.claimed = true;
        uint256 tokens = b.totalRevealed == 0 ? 0 : Math.mulDiv(b.tokensOut, e.revealed, b.totalRevealed);
        uint256 refund = uint256(e.deposit) - e.revealed;
        emit Claimed(artifactId, msg.sender, tokens, refund);
        if (tokens > 0) {
            (, address token, , , , , , , , , , , , , , ) = launchpad.markets(artifactId);
            IERC20(token).safeTransfer(msg.sender, tokens);
        }
        if (refund > 0) {
            (bool ok, ) = msg.sender.call{value: refund}("");
            require(ok);
        }
    }

    /// Pause stops new commitments only; reveal, settle, claim and refunds stay open.
    function pause() external onlyRole(PAUSER_ROLE) { _pause(); }
    function unpause() external onlyRole(PAUSER_ROLE) { _unpause(); }

    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
