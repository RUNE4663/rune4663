// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC20/ERC20Upgradeable.sol";
import {ERC20BurnableUpgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC20/extensions/ERC20BurnableUpgradeable.sol";

/// @title RuneMirrorToken — fixed-supply mirror of a verified Bitcoin Rune; no mint, metadata frozen at init
contract RuneMirrorToken is ERC20BurnableUpgradeable {
    uint256 public artifactId;
    string public runeId;
    uint8 private _decimals;

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        string calldata name_,
        string calldata symbol_,
        uint8 decimals_,
        uint256 supply,
        uint256 artifactId_,
        string calldata runeId_,
        address holder
    ) external initializer {
        __ERC20_init(name_, symbol_);
        _decimals = decimals_;
        artifactId = artifactId_;
        runeId = runeId_;
        _mint(holder, supply);
    }

    function decimals() public view override returns (uint8) {
        return _decimals;
    }
}
