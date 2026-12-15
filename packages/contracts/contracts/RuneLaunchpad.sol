// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {RuneOriginRegistry} from "./RuneOriginRegistry.sol";
import {RuneMirrorToken} from "./RuneMirrorToken.sol";

interface IRuneBlindBatch {
    function open(uint256 artifactId, uint64 commitEnd, uint64 revealEnd, uint96 walletCap, bool requirePass) external;
}

interface IRuneRewardSink {
    function fund(uint256 artifactId) external payable;
}

/// @title RuneLaunchpad — ETH bonding-curve markets for verified Runes; RUNE4663 takes a 0% platform fee
contract RuneLaunchpad is UUPSUpgradeable, AccessControlUpgradeable, PausableUpgradeable, ReentrancyGuardTransient {
    using SafeERC20 for IERC20;

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    uint256 public constant PLATFORM_FEE_BPS = 0;
    uint16 public constant MAX_CHARTER_FEE_BPS = 100;
    uint32 public constant MAX_ANTI_SNIPE_SECONDS = 600;
    uint256 public constant MAX_DEV_BUY_BPS = 1000;
    uint256 public constant MAX_SUPPLY_UNITS = 1e36;

    /// Market Charter, locked at launch.
    struct Charter {
        uint16 feeBps;
        uint16 rewardShareBps;
        uint32 antiSnipeSeconds;
        uint96 antiSnipeMaxEth;
        bool native;
        uint32 batchSeconds;
        bool batchRequirePass;
    }

    struct Market {
        address creator;
        address token;
        uint16 feeBps;
        uint16 rewardShareBps;
        uint32 antiSnipeEnds;
        uint96 antiSnipeMaxEth;
        bool native;
        bool flowing;
        bool batchPending;
        uint32 tradingOpensAt;
        uint128 virtualEth;
        uint128 realEth;
        uint256 tokenReserve;
        uint256 supply;
        uint256 creatorClaimable;
        uint256 rewardsAccrued;
    }

    RuneOriginRegistry public registry;
    address public tokenImplementation;
    IRuneRewardSink public rewardSink;
    uint128 public virtualEth;

    mapping(uint256 => Market) public markets;
    mapping(address => uint256) public artifactOfToken;
    mapping(uint256 => mapping(address => uint256)) public antiSnipeSpent;
    mapping(uint256 => mapping(address => uint256)) public nativeBalance;
    uint256 public nativeReturnCount;
    IRuneBlindBatch public blindBatch;

    event MarketLaunched(uint256 indexed artifactId, address indexed token, address indexed creator, Charter charter, uint256 supply, uint256 virtualEth);
    event Trade(uint256 indexed artifactId, address indexed trader, bool isBuy, uint256 ethAmount, uint256 tokenAmount, uint256 fee, uint256 ethReserve, uint256 tokenReserve);
    event CreatorFeesClaimed(uint256 indexed artifactId, address indexed creator, uint256 amount);
    event RewardsSwept(uint256 indexed artifactId, uint256 amount);
    event NativeReturnRequested(uint256 indexed requestId, uint256 indexed artifactId, address indexed holder, uint256 amount, string btcAddress);
    event NativeReturnFulfilled(uint256 indexed requestId, bytes32 btcTxid);
    event VirtualEthUpdated(uint256 virtualEth);

    error InvalidInput();
    error NotCreator();
    error MarketExists();
    error NoMarket();
    error Slippage();
    error AntiSnipeLimit();
    error DevBuyTooLarge();
    error Insufficient();
    error TradingNotOpen();
    error NotBatch();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address admin, RuneOriginRegistry registry_, address tokenImpl, uint128 virtualEth_) external initializer {
        if (admin == address(0) || address(registry_) == address(0) || tokenImpl == address(0) || virtualEth_ == 0) revert InvalidInput();
        __AccessControl_init();
        __Pausable_init();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(UPGRADER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
        _grantRole(OPERATOR_ROLE, admin);
        registry = registry_;
        tokenImplementation = tokenImpl;
        virtualEth = virtualEth_;
    }

    function launch(uint256 artifactId, Charter calldata c, uint256 minTokensOut) external payable whenNotPaused nonReentrant returns (address token) {
        RuneOriginRegistry.Artifact memory a = registry.artifact(artifactId);
        if (a.creator != msg.sender) revert NotCreator();
        if (markets[artifactId].supply != 0) revert MarketExists();
        if (c.feeBps > MAX_CHARTER_FEE_BPS || c.rewardShareBps > 10_000 || c.antiSnipeSeconds > MAX_ANTI_SNIPE_SECONDS) revert InvalidInput();
        if (c.antiSnipeSeconds != 0 && c.antiSnipeMaxEth == 0) revert InvalidInput();
        if (c.batchSeconds != 0 && (c.native || c.batchSeconds < 300 || c.batchSeconds > 3 days || c.antiSnipeMaxEth == 0 || msg.value != 0 || address(blindBatch) == address(0))) revert InvalidInput();
        uint256 supply = uint256(a.supply) * 10 ** a.divisibility;
        if (supply > MAX_SUPPLY_UNITS) revert InvalidInput();

        token = c.native ? address(this) : Clones.clone(tokenImplementation);

        Market storage m = markets[artifactId];
        m.creator = msg.sender;
        m.token = token;
        m.feeBps = c.feeBps;
        m.rewardShareBps = c.rewardShareBps;
        m.tradingOpensAt = uint32(block.timestamp + c.batchSeconds);
        m.antiSnipeEnds = uint32(block.timestamp + c.batchSeconds + c.antiSnipeSeconds);
        m.batchPending = c.batchSeconds != 0;
        m.antiSnipeMaxEth = c.antiSnipeMaxEth;
        m.native = c.native;
        m.virtualEth = virtualEth;
        m.tokenReserve = supply;
        m.supply = supply;

        if (!c.native) {
            artifactOfToken[token] = artifactId;
            string memory runeId = string.concat(Strings.toString(a.runeBlock), ":", Strings.toString(a.runeTx));
            RuneMirrorToken(token).initialize(a.runeName, a.symbol, a.divisibility, supply, artifactId, runeId, address(this));
        }
        registry.markOpen(artifactId, token);
        emit MarketLaunched(artifactId, token, msg.sender, c, supply, virtualEth);
        if (c.batchSeconds != 0) {
            uint64 commitEnd = uint64(block.timestamp + (uint256(c.batchSeconds) * 2) / 3);
            blindBatch.open(artifactId, commitEnd, uint64(m.tradingOpensAt), c.antiSnipeMaxEth, c.batchRequirePass);
        }

        if (msg.value > 0) {
            uint256 out = _buy(artifactId, msg.sender, msg.value, minTokensOut, false);
            if (out * 10_000 > supply * MAX_DEV_BUY_BPS) revert DevBuyTooLarge();
        }
    }

    function buy(uint256 artifactId, uint256 minTokensOut) external payable whenNotPaused nonReentrant returns (uint256) {
        return _buy(artifactId, msg.sender, msg.value, minTokensOut, true);
    }

    /// Blind Batch settlement: one buy for every revealed commitment, so every participant clears at one price.
    function batchBuy(uint256 artifactId) external payable nonReentrant returns (uint256 out) {
        Market storage m = markets[artifactId];
        if (msg.sender != address(blindBatch)) revert NotBatch();
        if (!m.batchPending || block.timestamp < m.tradingOpensAt) revert TradingNotOpen();
        m.batchPending = false;
        if (msg.value > 0) out = _buy(artifactId, msg.sender, msg.value, 0, false);
    }

    function sell(uint256 artifactId, uint256 tokenAmount, uint256 minEthOut) external whenNotPaused nonReentrant returns (uint256 ethOut) {
        Market storage m = markets[artifactId];
        if (m.supply == 0) revert NoMarket();
        if (tokenAmount == 0) revert InvalidInput();
        (uint256 gross, uint256 fee) = _quoteSell(m, tokenAmount);
        ethOut = gross - fee;
        if (ethOut < minEthOut || ethOut == 0) revert Slippage();
        if (gross > m.realEth) revert Insufficient();

        if (m.native) {
            if (nativeBalance[artifactId][msg.sender] < tokenAmount) revert Insufficient();
            nativeBalance[artifactId][msg.sender] -= tokenAmount;
        } else {
            IERC20(m.token).safeTransferFrom(msg.sender, address(this), tokenAmount);
        }
        m.realEth -= uint128(gross);
        m.tokenReserve += tokenAmount;
        _splitFee(m, fee);
        emit Trade(artifactId, msg.sender, false, ethOut, tokenAmount, fee, uint256(m.virtualEth) + m.realEth, m.tokenReserve);
        (bool ok, ) = msg.sender.call{value: ethOut}("");
        require(ok);
    }

    function quoteBuy(uint256 artifactId, uint256 ethIn) external view returns (uint256 tokensOut, uint256 fee) {
        Market storage m = markets[artifactId];
        if (m.supply == 0) revert NoMarket();
        return _quoteBuy(m, ethIn);
    }

    function quoteSell(uint256 artifactId, uint256 tokenAmount) external view returns (uint256 ethOut, uint256 fee) {
        Market storage m = markets[artifactId];
        if (m.supply == 0) revert NoMarket();
        (uint256 gross, uint256 f) = _quoteSell(m, tokenAmount);
        return (gross - f, f);
    }

    function claimCreatorFees(uint256 artifactId) external nonReentrant {
        Market storage m = markets[artifactId];
        if (m.creator != msg.sender) revert NotCreator();
        uint256 amount = m.creatorClaimable;
        if (amount == 0) revert Insufficient();
        m.creatorClaimable = 0;
        emit CreatorFeesClaimed(artifactId, msg.sender, amount);
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok);
    }

    /// Anyone can push accrued holder rewards into the reward-round contract.
    function sweepRewards(uint256 artifactId) external nonReentrant {
        Market storage m = markets[artifactId];
        uint256 amount = m.rewardsAccrued;
        if (amount == 0 || address(rewardSink) == address(0)) revert Insufficient();
        m.rewardsAccrued = 0;
        emit RewardsSwept(artifactId, amount);
        rewardSink.fund{value: amount}(artifactId);
    }

    /// Native Mode: holder asks for delivery of the Rune on Bitcoin; ledger balance leaves circulation.
    function requestNativeReturn(uint256 artifactId, uint256 amount, string calldata btcAddress) external whenNotPaused returns (uint256 id) {
        Market storage m = markets[artifactId];
        if (!m.native || amount == 0 || bytes(btcAddress).length < 14 || bytes(btcAddress).length > 90) revert InvalidInput();
        if (nativeBalance[artifactId][msg.sender] < amount) revert Insufficient();
        nativeBalance[artifactId][msg.sender] -= amount;
        m.supply -= amount;
        id = ++nativeReturnCount;
        emit NativeReturnRequested(id, artifactId, msg.sender, amount, btcAddress);
    }

    function fulfillNativeReturn(uint256 requestId, bytes32 btcTxid) external onlyRole(OPERATOR_ROLE) {
        if (requestId == 0 || requestId > nativeReturnCount || btcTxid == bytes32(0)) revert InvalidInput();
        emit NativeReturnFulfilled(requestId, btcTxid);
    }

    function setRewardSink(IRuneRewardSink sink) external onlyRole(DEFAULT_ADMIN_ROLE) {
        rewardSink = sink;
    }

    function setBlindBatch(IRuneBlindBatch batch) external onlyRole(DEFAULT_ADMIN_ROLE) {
        blindBatch = batch;
    }

    function setVirtualEth(uint128 v) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (v == 0) revert InvalidInput();
        virtualEth = v;
        emit VirtualEthUpdated(v);
    }

    function pause() external onlyRole(PAUSER_ROLE) { _pause(); }
    function unpause() external onlyRole(PAUSER_ROLE) { _unpause(); }

    function _buy(uint256 id, address buyer, uint256 ethIn, uint256 minOut, bool capped) private returns (uint256 out) {
        Market storage m = markets[id];
        if (m.supply == 0) revert NoMarket();
        if (ethIn == 0) revert InvalidInput();
        if (capped && (m.batchPending || block.timestamp < m.tradingOpensAt)) revert TradingNotOpen();
        if (capped && block.timestamp < m.antiSnipeEnds) {
            uint256 spent = antiSnipeSpent[id][buyer] + ethIn;
            if (spent > m.antiSnipeMaxEth) revert AntiSnipeLimit();
            antiSnipeSpent[id][buyer] = spent;
        }
        uint256 fee;
        (out, fee) = _quoteBuy(m, ethIn);
        if (out < minOut || out == 0) revert Slippage();
        m.realEth += uint128(ethIn - fee);
        m.tokenReserve -= out;
        _splitFee(m, fee);
        if (m.native) {
            nativeBalance[id][buyer] += out;
        } else {
            IERC20(m.token).safeTransfer(buyer, out);
        }
        if (!m.flowing) {
            m.flowing = true;
            registry.markFlowing(id);
        }
        emit Trade(id, buyer, true, ethIn, out, fee, uint256(m.virtualEth) + m.realEth, m.tokenReserve);
    }

    function _quoteBuy(Market storage m, uint256 ethIn) private view returns (uint256 out, uint256 fee) {
        fee = (ethIn * m.feeBps) / 10_000;
        uint256 net = ethIn - fee;
        uint256 e = uint256(m.virtualEth) + m.realEth;
        out = Math.mulDiv(m.tokenReserve, net, e + net);
    }

    function _quoteSell(Market storage m, uint256 tokenAmount) private view returns (uint256 gross, uint256 fee) {
        uint256 e = uint256(m.virtualEth) + m.realEth;
        gross = Math.mulDiv(e, tokenAmount, m.tokenReserve + tokenAmount);
        fee = (gross * m.feeBps) / 10_000;
    }

    function _splitFee(Market storage m, uint256 fee) private {
        if (fee == 0) return;
        uint256 toRewards = (fee * m.rewardShareBps) / 10_000;
        m.rewardsAccrued += toRewards;
        m.creatorClaimable += fee - toRewards;
    }

    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
