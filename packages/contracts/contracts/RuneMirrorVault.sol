// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {RuneMirrorToken} from "./RuneMirrorToken.sol";
import {RuneOriginRegistry} from "./RuneOriginRegistry.sol";

/// @title RuneMirrorVault — mirror deposit/withdraw with reserve ledger, burn-on-return and reconciliation receipts
contract RuneMirrorVault is UUPSUpgradeable, AccessControlUpgradeable, PausableUpgradeable, ReentrancyGuardTransient {
    using SafeERC20 for IERC20;

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    uint64 public constant RETURN_TIMEOUT = 3 days;

    enum ReturnStatus { None, Pending, Fulfilled, Cancelled }

    struct ReturnRequest {
        address holder;
        address token;
        uint128 amount;
        uint64 createdAt;
        ReturnStatus status;
        bytes32 btcTxid;
    }

    struct Ledger {
        uint256 inventory;
        uint256 pending;
        uint256 burned;
        uint256 released;
        uint256 btcReserve;
        uint64 btcHeight;
    }

    RuneOriginRegistry public registry;
    mapping(address => Ledger) public ledgers;
    mapping(bytes32 => bool) public depositSeen;
    mapping(uint256 => ReturnRequest) public returns_;
    uint256 public returnCount;

    event InventoryFunded(address indexed token, address indexed from, uint256 amount);
    event DepositReleased(address indexed token, address indexed to, uint256 amount, bytes32 indexed btcTxid, uint32 vout);
    event ReturnRequested(uint256 indexed id, address indexed token, address indexed holder, uint256 amount, string btcAddress);
    event ReturnFulfilled(uint256 indexed id, bytes32 btcTxid, uint256 burned);
    event ReturnCancelled(uint256 indexed id);
    event ReserveAttested(address indexed token, uint256 btcReserve, uint64 btcHeight, uint256 circulating, int256 delta);

    error InvalidInput();
    error Duplicate();
    error BadStatus();
    error Insufficient();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address admin, address operator, RuneOriginRegistry registry_) external initializer {
        if (admin == address(0) || operator == address(0) || address(registry_) == address(0)) revert InvalidInput();
        __AccessControl_init();
        __Pausable_init();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(UPGRADER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
        _grantRole(OPERATOR_ROLE, operator);
        registry = registry_;
    }

    /// Mirror tokens parked here back Bitcoin-side deposits 1:1.
    function fundInventory(address token, uint256 amount) external whenNotPaused nonReentrant {
        if (amount == 0) revert InvalidInput();
        _requireMirror(token);
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        ledgers[token].inventory += amount;
        emit InventoryFunded(token, msg.sender, amount);
    }

    function releaseDeposit(address token, address to, uint256 amount, bytes32 btcTxid, uint32 vout) external onlyRole(OPERATOR_ROLE) whenNotPaused nonReentrant {
        bytes32 key = keccak256(abi.encode(btcTxid, vout));
        if (depositSeen[key]) revert Duplicate();
        if (to == address(0) || amount == 0 || btcTxid == bytes32(0)) revert InvalidInput();
        Ledger storage l = ledgers[token];
        if (l.inventory < amount) revert Insufficient();
        depositSeen[key] = true;
        l.inventory -= amount;
        l.released += amount;
        IERC20(token).safeTransfer(to, amount);
        emit DepositReleased(token, to, amount, btcTxid, vout);
    }

    function requestReturn(address token, uint256 amount, string calldata btcAddress) external whenNotPaused nonReentrant returns (uint256 id) {
        if (amount == 0 || amount > type(uint128).max || bytes(btcAddress).length < 14 || bytes(btcAddress).length > 90) revert InvalidInput();
        _requireMirror(token);
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        ledgers[token].pending += amount;
        id = ++returnCount;
        returns_[id] = ReturnRequest(msg.sender, token, uint128(amount), uint64(block.timestamp), ReturnStatus.Pending, bytes32(0));
        emit ReturnRequested(id, token, msg.sender, amount, btcAddress);
    }

    /// Operator posts the Bitcoin payout txid; the mirror amount is burned.
    function fulfillReturn(uint256 id, bytes32 btcTxid) external onlyRole(OPERATOR_ROLE) nonReentrant {
        ReturnRequest storage r = returns_[id];
        if (r.status != ReturnStatus.Pending || btcTxid == bytes32(0)) revert BadStatus();
        r.status = ReturnStatus.Fulfilled;
        r.btcTxid = btcTxid;
        Ledger storage l = ledgers[r.token];
        l.pending -= r.amount;
        l.burned += r.amount;
        RuneMirrorToken(r.token).burn(r.amount);
        emit ReturnFulfilled(id, btcTxid, r.amount);
        if (IERC20(r.token).totalSupply() == 0) registry.markReturned(RuneMirrorToken(r.token).artifactId());
    }

    /// Holder takes tokens back if the payout did not land within RETURN_TIMEOUT.
    function cancelReturn(uint256 id) external nonReentrant {
        ReturnRequest storage r = returns_[id];
        if (r.status != ReturnStatus.Pending || r.holder != msg.sender || block.timestamp < r.createdAt + RETURN_TIMEOUT) revert BadStatus();
        r.status = ReturnStatus.Cancelled;
        ledgers[r.token].pending -= r.amount;
        IERC20(r.token).safeTransfer(msg.sender, r.amount);
        emit ReturnCancelled(id);
    }

    function attestReserve(address token, uint256 btcReserve, uint64 btcHeight) external onlyRole(OPERATOR_ROLE) {
        Ledger storage l = ledgers[token];
        if (btcHeight <= l.btcHeight) revert InvalidInput();
        l.btcReserve = btcReserve;
        l.btcHeight = btcHeight;
        uint256 circ = circulating(token);
        emit ReserveAttested(token, btcReserve, btcHeight, circ, int256(btcReserve) - int256(circ));
    }

    /// Mirror units outside the vault's inventory and pending queue.
    function circulating(address token) public view returns (uint256) {
        Ledger storage l = ledgers[token];
        return IERC20(token).totalSupply() - l.inventory - l.pending;
    }

    function pause() external onlyRole(PAUSER_ROLE) { _pause(); }
    function unpause() external onlyRole(PAUSER_ROLE) { _unpause(); }

    function _requireMirror(address token) private view {
        uint256 id = RuneMirrorToken(token).artifactId();
        if (registry.artifact(id).token != token) revert InvalidInput();
    }

    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
