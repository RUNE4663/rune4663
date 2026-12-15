// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";

/// @title RuneOriginRegistry — Origin Passport, Artifact States and ETH relay escrow for RUNE4663
contract RuneOriginRegistry is UUPSUpgradeable, AccessControlUpgradeable, PausableUpgradeable, ReentrancyGuardTransient {
    bytes32 public constant ATTESTOR_ROLE = keccak256("ATTESTOR_ROLE");
    bytes32 public constant LIFECYCLE_ROLE = keccak256("LIFECYCLE_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    enum State { Draft, Anchored, Verified, Open, Flowing, Returned }

    struct Artifact {
        address creator;
        State state;
        uint8 divisibility;
        uint64 runeBlock;
        uint32 runeTx;
        uint64 updatedAt;
        uint128 supply;
        address token;
        bytes32 etchTxid;
        bytes32 receipt;
        string runeName;
        string symbol;
        string metadataURI;
    }

    struct Relay {
        address payer;
        uint96 amount;
        uint64 deadline;
        bool settled;
    }

    uint256 public artifactCount;
    mapping(uint256 => Artifact) private _artifacts;
    mapping(bytes32 => uint256) public artifactByName;
    mapping(uint256 => Relay) public relays;
    address public relayTreasury;

    event ArtifactDrafted(uint256 indexed id, address indexed creator, string runeName, string symbol, uint8 divisibility, uint128 supply, string metadataURI);
    event StateChanged(uint256 indexed id, State from, State to, bytes32 receipt, bytes32 data);
    event RelayRequested(uint256 indexed id, address indexed payer, uint256 amount, uint64 deadline);
    event RelaySettled(uint256 indexed id, bool fulfilled, uint256 amount);

    error InvalidInput();
    error NameTaken();
    error NotCreator();
    error BadState(State current);
    error RelayUnavailable();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address admin, address attestor, address treasury) external initializer {
        if (admin == address(0) || attestor == address(0) || treasury == address(0)) revert InvalidInput();
        __AccessControl_init();
        __Pausable_init();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(UPGRADER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
        _grantRole(ATTESTOR_ROLE, attestor);
        relayTreasury = treasury;
    }

    function artifact(uint256 id) external view returns (Artifact memory) {
        return _artifacts[id];
    }

    /// Normalized key: Rune names are A–Z only, spacers excluded by the caller.
    function nameKey(string calldata runeName) public pure returns (bytes32) {
        return keccak256(bytes(runeName));
    }

    function createDraft(
        string calldata runeName,
        string calldata symbol,
        uint8 divisibility,
        uint128 supply,
        string calldata metadataURI
    ) external whenNotPaused returns (uint256 id) {
        bytes memory n = bytes(runeName);
        if (n.length == 0 || n.length > 28 || bytes(symbol).length == 0 || bytes(symbol).length > 16) revert InvalidInput();
        if (divisibility > 18 || supply == 0 || bytes(metadataURI).length > 256) revert InvalidInput();
        for (uint256 i; i < n.length; ++i) {
            if (n[i] < 0x41 || n[i] > 0x5A) revert InvalidInput();
        }
        bytes32 key = keccak256(n);
        if (artifactByName[key] != 0) revert NameTaken();
        id = ++artifactCount;
        artifactByName[key] = id;
        Artifact storage a = _artifacts[id];
        a.creator = msg.sender;
        a.divisibility = divisibility;
        a.supply = supply;
        a.runeName = runeName;
        a.symbol = symbol;
        a.metadataURI = metadataURI;
        a.updatedAt = uint64(block.timestamp);
        a.receipt = keccak256(abi.encode(block.chainid, id, State.Draft, msg.sender));
        emit ArtifactDrafted(id, msg.sender, runeName, symbol, divisibility, supply, metadataURI);
        emit StateChanged(id, State.Draft, State.Draft, a.receipt, bytes32(0));
    }

    /// Creator links the Bitcoin etching (reveal) transaction.
    function anchor(uint256 id, bytes32 etchTxid) external whenNotPaused {
        Artifact storage a = _artifacts[id];
        if (a.creator != msg.sender) revert NotCreator();
        if (a.state != State.Draft) revert BadState(a.state);
        if (etchTxid == bytes32(0)) revert InvalidInput();
        a.etchTxid = etchTxid;
        _move(id, State.Anchored, etchTxid);
    }

    /// Attestor confirms the runestone after the confirmation target on Bitcoin.
    function verify(uint256 id, uint64 runeBlock, uint32 runeTx) external onlyRole(ATTESTOR_ROLE) {
        Artifact storage a = _artifacts[id];
        if (a.state != State.Anchored) revert BadState(a.state);
        if (runeBlock == 0) revert InvalidInput();
        a.runeBlock = runeBlock;
        a.runeTx = runeTx;
        _move(id, State.Verified, bytes32((uint256(runeBlock) << 32) | runeTx));
    }

    function markOpen(uint256 id, address token) external onlyRole(LIFECYCLE_ROLE) {
        Artifact storage a = _artifacts[id];
        if (a.state != State.Verified) revert BadState(a.state);
        a.token = token;
        _move(id, State.Open, bytes32(uint256(uint160(token))));
    }

    function markFlowing(uint256 id) external onlyRole(LIFECYCLE_ROLE) {
        if (_artifacts[id].state != State.Open) revert BadState(_artifacts[id].state);
        _move(id, State.Flowing, bytes32(0));
    }

    function markReturned(uint256 id) external onlyRole(LIFECYCLE_ROLE) {
        State s = _artifacts[id].state;
        if (s != State.Flowing && s != State.Open) revert BadState(s);
        _move(id, State.Returned, bytes32(0));
    }

    /// Creator escrows ETH for an external etching relay; refundable after the deadline.
    function requestRelay(uint256 id, uint64 deadline) external payable whenNotPaused {
        Artifact storage a = _artifacts[id];
        if (a.creator != msg.sender) revert NotCreator();
        if (a.state != State.Draft) revert BadState(a.state);
        if (msg.value == 0 || msg.value > type(uint96).max || deadline <= block.timestamp || deadline > block.timestamp + 7 days) revert InvalidInput();
        if (relays[id].amount != 0 && !relays[id].settled) revert RelayUnavailable();
        relays[id] = Relay(msg.sender, uint96(msg.value), deadline, false);
        emit RelayRequested(id, msg.sender, msg.value, deadline);
    }

    /// Attestor posts the etching txid it broadcast; escrow pays the relay treasury.
    function fulfillRelay(uint256 id, bytes32 etchTxid) external onlyRole(ATTESTOR_ROLE) nonReentrant {
        Relay storage r = relays[id];
        Artifact storage a = _artifacts[id];
        if (r.amount == 0 || r.settled || block.timestamp > r.deadline) revert RelayUnavailable();
        if (a.state != State.Draft || etchTxid == bytes32(0)) revert BadState(a.state);
        r.settled = true;
        a.etchTxid = etchTxid;
        _move(id, State.Anchored, etchTxid);
        emit RelaySettled(id, true, r.amount);
        (bool ok, ) = relayTreasury.call{value: r.amount}("");
        require(ok);
    }

    function refundRelay(uint256 id) external nonReentrant {
        Relay storage r = relays[id];
        if (r.amount == 0 || r.settled || block.timestamp <= r.deadline || r.payer != msg.sender) revert RelayUnavailable();
        r.settled = true;
        emit RelaySettled(id, false, r.amount);
        (bool ok, ) = msg.sender.call{value: r.amount}("");
        require(ok);
    }

    function setRelayTreasury(address treasury) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (treasury == address(0)) revert InvalidInput();
        relayTreasury = treasury;
    }

    function pause() external onlyRole(PAUSER_ROLE) { _pause(); }
    function unpause() external onlyRole(PAUSER_ROLE) { _unpause(); }

    function _move(uint256 id, State to, bytes32 data) private {
        Artifact storage a = _artifacts[id];
        State from = a.state;
        a.state = to;
        a.updatedAt = uint64(block.timestamp);
        a.receipt = keccak256(abi.encode(a.receipt, id, to, data, block.number));
        emit StateChanged(id, from, to, a.receipt, data);
    }

    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
