// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

/// @title RuneUpgradeTimelock — holds admin and upgrade rights on every RUNE4663 proxy; each change waits out minDelay in public
/// Not a proxy on purpose: the contract that delays upgrades must not be upgradeable itself.
contract RuneUpgradeTimelock is TimelockController {
    constructor(uint256 minDelay, address[] memory proposers, address[] memory executors)
        TimelockController(minDelay, proposers, executors, address(0))
    {}
}
