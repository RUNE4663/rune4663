// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {EIP712Upgradeable} from "@openzeppelin/contracts-upgradeable/utils/cryptography/EIP712Upgradeable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title RunePQVault — hybrid vault: ECDSA owner + ML-DSA authorization (checked by a named verifier) + ML-KEM recovery payload
contract RunePQVault is UUPSUpgradeable, AccessControlUpgradeable, PausableUpgradeable, ReentrancyGuardTransient, EIP712Upgradeable {
    using SafeERC20 for IERC20;

    bytes32 public constant VERIFIER_ROLE = keccak256("VERIFIER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    bytes32 public constant WITHDRAW_TYPEHASH = keccak256("Withdraw(address owner,address token,uint256 amount,address to,uint256 nonce,uint256 deadline,bytes32 pqKeyHash)");
    bytes32 public constant RECOVER_TYPEHASH = keccak256("Recover(uint256 accountId,address newOwner,uint256 nonce,uint256 deadline,bytes32 pqKeyHash)");
    uint64 public constant RECOVERY_DELAY = 2 days;

    struct Account {
        address owner;
        bytes32 pqKeyHash;
        bytes32 recoveryHash;
        uint64 nonce;
        address pendingOwner;
        uint64 recoveryReadyAt;
    }

    uint256 public accountCount;
    mapping(uint256 => Account) public accounts;
    mapping(address => uint256) public accountOf;
    mapping(uint256 => mapping(address => uint256)) public balances;

    event KeyRegistered(uint256 indexed accountId, address indexed owner, bytes32 pqKeyHash, bytes32 recoveryHash, bytes encryptedRecovery);
    event Deposited(uint256 indexed accountId, address indexed token, uint256 amount);
    event Withdrawn(uint256 indexed accountId, address indexed token, uint256 amount, address to, uint256 nonce);
    event RecoveryStarted(uint256 indexed accountId, address indexed newOwner, uint64 readyAt);
    event RecoveryCancelled(uint256 indexed accountId);
    event RecoveryFinalized(uint256 indexed accountId, address indexed oldOwner, address indexed newOwner);

    error InvalidInput();
    error NoAccount();
    error Expired();
    error BadAttestation();
    error Insufficient();
    error NotReady();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address admin, address verifier) external initializer {
        if (admin == address(0) || verifier == address(0)) revert InvalidInput();
        __AccessControl_init();
        __Pausable_init();
        __EIP712_init("RUNE4663 PQ Vault", "1");
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(UPGRADER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
        _grantRole(VERIFIER_ROLE, verifier);
    }

    /// Registers or rotates the ML-DSA key hash and stores the ML-KEM sealed recovery payload in the log.
    function registerKey(bytes32 pqKeyHash, bytes calldata encryptedRecovery) external whenNotPaused returns (uint256 id) {
        if (pqKeyHash == bytes32(0) || encryptedRecovery.length == 0 || encryptedRecovery.length > 4096) revert InvalidInput();
        id = accountOf[msg.sender];
        if (id == 0) {
            id = ++accountCount;
            accountOf[msg.sender] = id;
            accounts[id].owner = msg.sender;
        }
        Account storage a = accounts[id];
        a.pqKeyHash = pqKeyHash;
        a.recoveryHash = keccak256(encryptedRecovery);
        emit KeyRegistered(id, msg.sender, pqKeyHash, a.recoveryHash, encryptedRecovery);
    }

    /// Assets migrate one deposit at a time; nothing forces a full move in one transaction.
    function deposit(address token, uint256 amount) external payable whenNotPaused nonReentrant {
        uint256 id = accountOf[msg.sender];
        if (id == 0) revert NoAccount();
        if (token == address(0)) {
            if (msg.value == 0 || amount != msg.value) revert InvalidInput();
        } else {
            if (msg.value != 0 || amount == 0) revert InvalidInput();
            uint256 before = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
            amount = IERC20(token).balanceOf(address(this)) - before;
        }
        balances[id][token] += amount;
        emit Deposited(id, token, amount);
    }

    function withdraw(address token, uint256 amount, address to, uint256 deadline, bytes calldata attestation) external whenNotPaused nonReentrant {
        uint256 id = accountOf[msg.sender];
        if (id == 0) revert NoAccount();
        if (block.timestamp > deadline) revert Expired();
        if (to == address(0) || amount == 0) revert InvalidInput();
        Account storage a = accounts[id];
        uint256 nonce = a.nonce;
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(WITHDRAW_TYPEHASH, msg.sender, token, amount, to, nonce, deadline, a.pqKeyHash)));
        if (!hasRole(VERIFIER_ROLE, ECDSA.recover(digest, attestation))) revert BadAttestation();
        if (balances[id][token] < amount) revert Insufficient();
        a.nonce = uint64(nonce + 1);
        balances[id][token] -= amount;
        emit Withdrawn(id, token, amount, to, nonce);
        if (token == address(0)) {
            (bool ok, ) = to.call{value: amount}("");
            require(ok);
        } else {
            IERC20(token).safeTransfer(to, amount);
        }
    }

    /// Lost ECDSA key: an ML-DSA-signed recovery (attested by the verifier) starts a timelocked owner change.
    function startRecovery(uint256 id, address newOwner, uint256 deadline, bytes calldata attestation) external whenNotPaused {
        Account storage a = accounts[id];
        if (a.owner == address(0)) revert NoAccount();
        if (block.timestamp > deadline) revert Expired();
        if (newOwner == address(0) || accountOf[newOwner] != 0) revert InvalidInput();
        uint256 nonce = a.nonce;
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(RECOVER_TYPEHASH, id, newOwner, nonce, deadline, a.pqKeyHash)));
        if (!hasRole(VERIFIER_ROLE, ECDSA.recover(digest, attestation))) revert BadAttestation();
        a.nonce = uint64(nonce + 1);
        a.pendingOwner = newOwner;
        a.recoveryReadyAt = uint64(block.timestamp + RECOVERY_DELAY);
        emit RecoveryStarted(id, newOwner, a.recoveryReadyAt);
    }

    function cancelRecovery() external {
        uint256 id = accountOf[msg.sender];
        if (id == 0 || accounts[id].pendingOwner == address(0)) revert NotReady();
        accounts[id].pendingOwner = address(0);
        accounts[id].recoveryReadyAt = 0;
        emit RecoveryCancelled(id);
    }

    function finalizeRecovery(uint256 id) external {
        Account storage a = accounts[id];
        if (a.pendingOwner == address(0) || block.timestamp < a.recoveryReadyAt) revert NotReady();
        if (accountOf[a.pendingOwner] != 0) revert InvalidInput();
        address old = a.owner;
        delete accountOf[old];
        a.owner = a.pendingOwner;
        accountOf[a.owner] = id;
        a.pendingOwner = address(0);
        a.recoveryReadyAt = 0;
        emit RecoveryFinalized(id, old, a.owner);
    }

    function pause() external onlyRole(PAUSER_ROLE) { _pause(); }
    function unpause() external onlyRole(PAUSER_ROLE) { _unpause(); }

    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
