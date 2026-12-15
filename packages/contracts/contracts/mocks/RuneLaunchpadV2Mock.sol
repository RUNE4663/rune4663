// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {RuneLaunchpad} from "../RuneLaunchpad.sol";

/// Upgrade-path test double: appends behaviour without touching storage layout.
contract RuneLaunchpadV2Mock is RuneLaunchpad {
    function version() external pure returns (string memory) {
        return "2";
    }
}
