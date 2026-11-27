// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VethraIntentSender} from "../src/VethraIntentSender.sol";
import {VethraIntentMath} from "../src/VethraIntentMath.sol";
import {VethraTestToken} from "./VethraMocks.sol";

/// @notice Random owners sign, cap, pause, cancel and execute; a ghost ledger tracks what the rules allow.
contract VethraIntentActor is Test {
    VethraIntentSender public s;
    VethraTestToken public t;
    uint256[3] public pks = [uint256(0xA1), 0xA2, 0xA3];
    address[3] public recipients = [address(0xB1), address(0xB2), address(0xB3)];
    mapping(bytes32 => bool) public ran;
    uint256 public ghostSent;
    uint256 public overCap; // executions that went over a cap (must stay 0)
    uint256 public replays; // executions of an already-run intent (must stay 0)
    uint256 public pausedRuns; // executions while paused (must stay 0)

    constructor(VethraIntentSender s_, VethraTestToken t_) {
        s = s_;
        t = t_;
        for (uint256 k; k < 3; k++) {
            address o = vm.addr(pks[k]);
            t.mint(o, 1e30);
            vm.prank(o);
            t.approve(address(s), type(uint256).max);
        }
    }

    function setCap(uint8 who, uint96 cap) external {
        vm.prank(vm.addr(pks[who % 3]));
        s.setDailyCap(address(t), cap);
    }

    function pause(uint8 who, bool on) external {
        vm.prank(vm.addr(pks[who % 3]));
        s.setPaused(on);
    }

    function cancel(uint8 who, uint8 nonce) external {
        vm.prank(vm.addr(pks[who % 3]));
        s.cancelNonces(0, 1 << nonce);
    }

    function warp(uint32 dt) external {
        vm.warp(block.timestamp + (dt % 2 days));
    }

    function exec(uint8 who, uint8 to, uint96 amount, uint8 nonce) external {
        address o = vm.addr(pks[who % 3]);
        amount = uint96(bound(amount, 1, 1e24));
        VethraIntentMath.Intent memory i = VethraIntentMath.Intent(o, address(t), recipients[to % 3], amount, nonce, block.timestamp + 1 hours, keccak256("x"));
        (uint8 v, bytes32 r, bytes32 ss) = vm.sign(pks[who % 3], s.intentDigest(i));
        bytes32 key = keccak256(abi.encode(o, nonce));
        uint256 day = block.timestamp / 1 days;
        uint256 cap = s.dailyCap(o, address(t));
        uint256 spent = s.spentOn(o, address(t), day);
        bool wasPaused = s.paused(o);
        try s.execute(i, abi.encodePacked(r, ss, v)) {
            ghostSent += amount;
            if (ran[key]) replays++;
            ran[key] = true;
            if (cap != 0 && spent + amount > cap) overCap++;
            if (wasPaused) pausedRuns++;
        } catch {}
    }
}

contract VethraIntentSenderInvariantTest is Test {
    VethraIntentSender s;
    VethraTestToken t;
    VethraIntentActor actor;

    function setUp() public {
        vm.warp(1_800_000_000);
        s = new VethraIntentSender();
        t = new VethraTestToken("D", "D", 6);
        actor = new VethraIntentActor(s, t);
        targetContract(address(actor));
    }

    function invariant_contract_never_holds_tokens() public view {
        assertEq(t.balanceOf(address(s)), 0);
    }

    function invariant_recipients_got_exactly_what_ran() public view {
        uint256 got = t.balanceOf(address(0xB1)) + t.balanceOf(address(0xB2)) + t.balanceOf(address(0xB3));
        assertEq(got, actor.ghostSent());
    }

    function invariant_no_replay() public view {
        assertEq(actor.replays(), 0);
    }

    function invariant_caps_hold() public view {
        assertEq(actor.overCap(), 0);
    }

    function invariant_pause_holds() public view {
        assertEq(actor.pausedRuns(), 0);
    }
}
