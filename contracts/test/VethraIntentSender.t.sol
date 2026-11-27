// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VethraIntentSender} from "../src/VethraIntentSender.sol";
import {VethraIntentMath} from "../src/VethraIntentMath.sol";
import {VethraBalanceProbe} from "../src/VethraBalanceProbe.sol";
import {
    VethraTestToken,
    VethraNoReturnToken,
    VethraFalseToken,
    VethraFeeToken,
    VethraBlockToken,
    VethraReentrantToken
} from "./VethraMocks.sol";

contract VethraIntentSenderTest is Test {
    VethraIntentSender s;
    VethraTestToken usd;
    uint256 ownerPk = 0xA11CE;
    address owner;
    address bob = address(0xB0B);
    address relayer = address(0x5E1A);

    function setUp() public {
        vm.warp(1_800_000_000);
        owner = vm.addr(ownerPk);
        s = new VethraIntentSender();
        usd = new VethraTestToken("Dollar", "USD", 6);
        usd.mint(owner, 1_000e6);
        vm.prank(owner);
        usd.approve(address(s), type(uint256).max);
    }

    function _intent(address token, address to, uint256 amount, uint256 nonce) internal view returns (VethraIntentMath.Intent memory i) {
        i = VethraIntentMath.Intent(owner, token, to, amount, nonce, block.timestamp + 1 hours, keccak256("send 25 USD to bob"));
    }

    function _sign(uint256 pk, VethraIntentMath.Intent memory i) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 ss) = vm.sign(pk, s.intentDigest(i));
        return abi.encodePacked(r, ss, v);
    }

    function _refused(uint256 bits) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(VethraIntentSender.Refused.selector, bits);
    }

    // ---------------------------------------------------------------- happy path

    function test_execute_moves_exact_amount_owner_to_recipient() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        assertEq(s.check(i, sig), 0);
        vm.expectEmit(true, true, true, true);
        emit VethraIntentSender.IntentExecuted(owner, address(usd), bob, 25e6, 1, i.textHash, VethraIntentMath.hashIntent(i), relayer, 25e6);
        vm.prank(relayer);
        s.execute(i, sig);
        assertEq(usd.balanceOf(bob), 25e6);
        assertEq(usd.balanceOf(owner), 975e6);
        assertEq(usd.balanceOf(address(s)), 0);
        assertTrue(s.nonceUsed(owner, 1));
    }

    function test_owner_can_submit_own_intent() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 1e6, 7);
        bytes memory sig = _sign(ownerPk, i);
        vm.prank(owner);
        s.execute(i, sig);
        assertEq(usd.balanceOf(bob), 1e6);
    }

    function test_no_return_token_works() public {
        VethraNoReturnToken t = new VethraNoReturnToken();
        t.mint(owner, 10e6);
        vm.prank(owner);
        t.approve(address(s), 10e6);
        VethraIntentMath.Intent memory i = _intent(address(t), bob, 4e6, 1);
        s.execute(i, _sign(ownerPk, i));
        assertEq(t.balanceOf(bob), 4e6);
    }

    // ---------------------------------------------------------------- the signature binds every field

    function test_changed_amount_fails_signature() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        i.amount = 26e6;
        vm.expectRevert(_refused(VethraIntentMath.R_BAD_SIGNATURE));
        s.execute(i, sig);
    }

    function test_changed_recipient_fails_signature() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        i.to = address(0xBAD);
        vm.expectRevert(_refused(VethraIntentMath.R_BAD_SIGNATURE));
        s.execute(i, sig);
    }

    function test_changed_text_fails_signature() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        i.textHash = keccak256("send 2500 USD to bob");
        vm.expectRevert(_refused(VethraIntentMath.R_BAD_SIGNATURE));
        s.execute(i, sig);
    }

    function test_changed_token_fails_signature() public {
        VethraTestToken other = new VethraTestToken("O", "O", 6);
        other.mint(owner, 100e6);
        vm.prank(owner);
        other.approve(address(s), type(uint256).max);
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        i.token = address(other);
        vm.expectRevert(_refused(VethraIntentMath.R_BAD_SIGNATURE));
        s.execute(i, sig);
    }

    function test_someone_else_signature_refused() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        bytes memory sg = _sign(0xBEEF, i);
        vm.expectRevert(_refused(VethraIntentMath.R_BAD_SIGNATURE));
        s.execute(i, sg);
    }

    function test_malleable_high_s_refused() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        (uint8 v, bytes32 r, bytes32 ss) = vm.sign(ownerPk, s.intentDigest(i));
        uint256 n = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141;
        bytes memory flipped = abi.encodePacked(r, bytes32(n - uint256(ss)), v == 27 ? uint8(28) : uint8(27));
        assertEq(s.check(i, flipped) & VethraIntentMath.R_BAD_SIGNATURE, VethraIntentMath.R_BAD_SIGNATURE);
    }

    function test_short_signature_refused() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        assertEq(s.check(i, hex"1234") & VethraIntentMath.R_BAD_SIGNATURE, VethraIntentMath.R_BAD_SIGNATURE);
    }

    function test_zero_owner_never_matches_garbage_signature() public view {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        i.owner = address(0);
        bytes memory junk = new bytes(65);
        assertEq(s.check(i, junk) & VethraIntentMath.R_BAD_SIGNATURE, VethraIntentMath.R_BAD_SIGNATURE);
    }

    function test_signature_does_not_replay_on_another_chain() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        vm.chainId(999);
        assertEq(s.check(i, sig) & VethraIntentMath.R_BAD_SIGNATURE, VethraIntentMath.R_BAD_SIGNATURE);
    }

    function test_signature_does_not_work_on_another_sender_contract() public {
        VethraIntentSender s2 = new VethraIntentSender();
        vm.prank(owner);
        usd.approve(address(s2), type(uint256).max);
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        vm.expectRevert(_refused(VethraIntentMath.R_BAD_SIGNATURE));
        s2.execute(i, sig);
    }

    // ---------------------------------------------------------------- nonces, deadlines

    function test_replay_refused() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        s.execute(i, sig);
        vm.expectRevert(_refused(VethraIntentMath.R_NONCE_USED));
        s.execute(i, sig);
        assertEq(usd.balanceOf(bob), 25e6);
    }

    function test_cancelled_nonce_refused() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 300);
        bytes memory sig = _sign(ownerPk, i);
        vm.prank(owner);
        s.cancelNonces(1, 1 << (300 & 0xff));
        vm.expectRevert(_refused(VethraIntentMath.R_NONCE_USED));
        s.execute(i, sig);
    }

    function test_cancel_only_touches_own_nonces() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 2);
        bytes memory sig = _sign(ownerPk, i);
        vm.prank(bob);
        s.cancelNonces(0, type(uint256).max);
        s.execute(i, sig);
        assertEq(usd.balanceOf(bob), 25e6);
    }

    function test_nonces_any_order() public {
        for (uint256 n = 10; n > 0; n--) {
            VethraIntentMath.Intent memory i = _intent(address(usd), bob, 1e6, n * 1000);
            s.execute(i, _sign(ownerPk, i));
        }
        assertEq(usd.balanceOf(bob), 10e6);
    }

    function test_expired_refused() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        vm.warp(block.timestamp + 2 hours);
        vm.expectRevert(_refused(VethraIntentMath.R_EXPIRED));
        s.execute(i, sig);
    }

    function test_window_too_long_refused() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 25e6, 1);
        i.deadline = block.timestamp + 8 days;
        bytes memory sg = _sign(ownerPk, i);
        vm.expectRevert(_refused(VethraIntentMath.R_WINDOW_TOO_LONG));
        s.execute(i, sg);
    }

    // ---------------------------------------------------------------- recipients, caps, pause

    function test_bad_recipients() public {
        address[4] memory bad = [address(0), owner, address(s), address(usd)];
        for (uint256 k; k < 4; k++) {
            VethraIntentMath.Intent memory i = _intent(address(usd), bad[k], 1e6, k);
            bytes memory sg = _sign(ownerPk, i);
            vm.expectRevert(_refused(VethraIntentMath.R_BAD_RECIPIENT));
            s.execute(i, sg);
        }
    }

    function test_zero_amount_refused() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 0, 1);
        bytes memory sg = _sign(ownerPk, i);
        vm.expectRevert(_refused(VethraIntentMath.R_ZERO_AMOUNT));
        s.execute(i, sg);
    }

    function test_allowlist() public {
        vm.prank(owner);
        s.setAllowlistOnly(true);
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 1e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        vm.expectRevert(_refused(VethraIntentMath.R_NOT_ALLOWLISTED));
        s.execute(i, sig);
        address[] memory list = new address[](1);
        list[0] = bob;
        vm.prank(owner);
        s.setRecipients(list, true);
        s.execute(i, sig);
        assertEq(usd.balanceOf(bob), 1e6);
    }

    function test_daily_cap_and_reset_at_utc_midnight() public {
        vm.prank(owner);
        s.setDailyCap(address(usd), 50e6);
        VethraIntentMath.Intent memory a = _intent(address(usd), bob, 30e6, 1);
        s.execute(a, _sign(ownerPk, a));
        assertEq(s.remainingToday(owner, address(usd)), 20e6);
        VethraIntentMath.Intent memory b = _intent(address(usd), bob, 21e6, 2);
        bytes memory sigB = _sign(ownerPk, b);
        vm.expectRevert(_refused(VethraIntentMath.R_OVER_DAILY_CAP));
        s.execute(b, sigB);
        // next UTC day
        vm.warp((block.timestamp / 1 days + 1) * 1 days);
        b.deadline = block.timestamp + 1 hours;
        s.execute(b, _sign(ownerPk, b));
        assertEq(usd.balanceOf(bob), 51e6);
    }

    function test_cap_is_per_token() public {
        VethraTestToken other = new VethraTestToken("O", "O", 6);
        other.mint(owner, 100e6);
        vm.startPrank(owner);
        other.approve(address(s), type(uint256).max);
        s.setDailyCap(address(usd), 1e6);
        vm.stopPrank();
        VethraIntentMath.Intent memory i = _intent(address(other), bob, 50e6, 1);
        s.execute(i, _sign(ownerPk, i));
        assertEq(other.balanceOf(bob), 50e6);
    }

    function test_pause_same_block() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 1e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        vm.prank(owner);
        s.setPaused(true);
        vm.expectRevert(_refused(VethraIntentMath.R_PAUSED));
        s.execute(i, sig);
        vm.prank(owner);
        s.setPaused(false);
        s.execute(i, sig);
    }

    function test_only_owner_sets_own_limits() public {
        vm.prank(bob);
        s.setDailyCap(address(usd), 1);
        assertEq(s.dailyCap(owner, address(usd)), 0);
        vm.prank(bob);
        s.setPaused(true);
        assertFalse(s.paused(owner));
    }

    function test_set_recipients_bounds() public {
        address[] memory none = new address[](0);
        vm.expectRevert(VethraIntentSender.BadArgument.selector);
        s.setRecipients(none, true);
        address[] memory zero = new address[](1);
        vm.expectRevert(VethraIntentSender.BadArgument.selector);
        s.setRecipients(zero, true);
        address[] memory many = new address[](51);
        for (uint256 k; k < 51; k++) many[k] = address(uint160(k + 1));
        vm.expectRevert(VethraIntentSender.BadArgument.selector);
        s.setRecipients(many, true);
        vm.expectRevert(VethraIntentSender.BadArgument.selector);
        s.setDailyCap(address(0), 1);
        vm.expectRevert(VethraIntentSender.BadArgument.selector);
        s.cancelNonces(0, 0);
    }

    // ---------------------------------------------------------------- hostile tokens

    function test_fee_on_transfer_refused() public {
        VethraFeeToken t = new VethraFeeToken();
        t.mint(owner, 100e6);
        vm.prank(owner);
        t.approve(address(s), type(uint256).max);
        VethraIntentMath.Intent memory i = _intent(address(t), bob, 10e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        vm.expectRevert(abi.encodeWithSelector(VethraIntentSender.FeeOnTransfer.selector, 10e6, 9.9e6));
        s.execute(i, sig);
        assertFalse(s.nonceUsed(owner, 1)); // the revert rolled the nonce back too
    }

    function test_false_returning_token_refused() public {
        VethraFalseToken t = new VethraFalseToken();
        t.mint(owner, 100e6);
        vm.prank(owner);
        t.approve(address(s), type(uint256).max);
        VethraIntentMath.Intent memory i = _intent(address(t), bob, 10e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        vm.expectRevert(VethraIntentSender.TransferFailed.selector);
        s.execute(i, sig);
    }

    function test_blocklisted_recipient_reverts() public {
        VethraBlockToken t = new VethraBlockToken();
        t.mint(owner, 100e6);
        t.setBlocked(bob, true);
        vm.prank(owner);
        t.approve(address(s), type(uint256).max);
        VethraIntentMath.Intent memory i = _intent(address(t), bob, 10e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        vm.expectRevert(VethraIntentSender.TransferFailed.selector);
        s.execute(i, sig);
    }

    function test_reentrant_token_cannot_run_intent_twice() public {
        VethraReentrantToken t = new VethraReentrantToken();
        t.mint(owner, 100e6);
        vm.prank(owner);
        t.approve(address(s), type(uint256).max);
        VethraIntentMath.Intent memory i = _intent(address(t), bob, 10e6, 1);
        bytes memory sig = _sign(ownerPk, i);
        t.arm(s, i, sig);
        s.execute(i, sig);
        assertTrue(t.attacked());
        assertEq(bytes4(t.lastError()), VethraIntentSender.Reentrancy.selector);
        assertEq(t.balanceOf(bob), 10e6);
    }

    function test_token_without_code() public view {
        VethraIntentMath.Intent memory i = _intent(address(0x1234), bob, 1, 1);
        assertEq(s.checkUnsigned(i) & VethraIntentMath.R_TOKEN_NO_CODE, VethraIntentMath.R_TOKEN_NO_CODE);
    }

    function test_low_balance_and_allowance_reported() public {
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 2_000e6, 1);
        assertEq(s.checkUnsigned(i) & VethraIntentMath.R_LOW_BALANCE, VethraIntentMath.R_LOW_BALANCE);
        vm.prank(owner);
        usd.approve(address(s), 1);
        VethraIntentMath.Intent memory j = _intent(address(usd), bob, 5e6, 1);
        assertEq(s.checkUnsigned(j), VethraIntentMath.R_LOW_ALLOWANCE);
        bytes memory sg = _sign(ownerPk, j);
        vm.expectRevert(VethraIntentSender.TransferFailed.selector);
        s.execute(j, sg);
    }

    function test_reports_many_reasons_at_once() public {
        vm.startPrank(owner);
        s.setPaused(true);
        s.setAllowlistOnly(true);
        vm.stopPrank();
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, 0, 1);
        i.deadline = block.timestamp - 1;
        uint256 r = s.check(i, hex"");
        uint256 want = VethraIntentMath.R_BAD_SIGNATURE | VethraIntentMath.R_EXPIRED | VethraIntentMath.R_ZERO_AMOUNT
            | VethraIntentMath.R_NOT_ALLOWLISTED | VethraIntentMath.R_PAUSED;
        assertEq(r, want);
    }

    function test_no_payable_entry() public {
        (bool ok,) = address(s).call{value: 1}("");
        assertFalse(ok);
    }

    // ---------------------------------------------------------------- probe (used inside eth_call only)

    function test_probe_measures_both_sides() public {
        VethraBalanceProbe p = new VethraBalanceProbe();
        usd.mint(address(p), 10e6);
        VethraBalanceProbe.Result memory r = p.probe(address(usd), bob, 4e6);
        assertTrue(r.ok);
        assertEq(r.fromBefore - r.fromAfter, 4e6);
        assertEq(r.toAfter - r.toBefore, 4e6);
    }

    function test_probe_sees_fee_and_block() public {
        VethraBalanceProbe p = new VethraBalanceProbe();
        VethraFeeToken f = new VethraFeeToken();
        f.mint(address(p), 10e6);
        VethraBalanceProbe.Result memory r = p.probe(address(f), bob, 1e6);
        assertEq(r.toAfter - r.toBefore, 0.99e6);
        VethraBlockToken b = new VethraBlockToken();
        b.mint(address(p), 10e6);
        b.setBlocked(bob, true);
        r = p.probe(address(b), bob, 1e6);
        assertFalse(r.ok);
        VethraFalseToken z = new VethraFalseToken();
        r = p.probe(address(z), bob, 1);
        assertFalse(r.ok);
    }

    // ---------------------------------------------------------------- fuzz

    function testFuzz_cap_math_never_overflows(uint256 cap, uint256 spent, uint256 amount) public pure {
        bool ok = VethraIntentMath.withinCap(cap, spent, amount);
        if (cap == 0) assertTrue(ok);
        else if (spent <= cap && amount <= cap - spent) assertTrue(ok);
        else assertFalse(ok);
    }

    function testFuzz_execute_respects_cap(uint96 cap, uint96 a, uint96 b) public {
        cap = uint96(bound(cap, 1, 1_000e6));
        a = uint96(bound(a, 1, 1_000e6));
        b = uint96(bound(b, 1, 1_000e6));
        vm.assume(uint256(a) + b <= 1_000e6);
        vm.prank(owner);
        s.setDailyCap(address(usd), cap);
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, a, 1);
        VethraIntentMath.Intent memory j = _intent(address(usd), bob, b, 2);
        try s.execute(i, _sign(ownerPk, i)) {} catch {}
        try s.execute(j, _sign(ownerPk, j)) {} catch {}
        assertLe(usd.balanceOf(bob), cap);
        assertEq(s.spentOn(owner, address(usd), block.timestamp / 1 days), usd.balanceOf(bob));
    }

    function testFuzz_any_field_change_breaks_signature(uint256 amount, uint256 nonce, address to, uint8 field) public {
        amount = bound(amount, 1, 1_000e6);
        vm.assume(to != address(0) && to != owner && to != address(s) && to != address(usd) && to != bob);
        VethraIntentMath.Intent memory i = _intent(address(usd), bob, amount, nonce);
        bytes memory sig = _sign(ownerPk, i);
        field = uint8(bound(field, 0, 3));
        if (field == 0) i.to = to;
        else if (field == 1) i.amount = amount == 1 ? 2 : amount - 1;
        else if (field == 2) i.nonce = nonce ^ 1;
        else i.deadline += 1;
        assertEq(s.check(i, sig) & VethraIntentMath.R_BAD_SIGNATURE, VethraIntentMath.R_BAD_SIGNATURE);
    }

    function testFuzz_nonce_position_unique(uint256 a, uint256 b) public pure {
        vm.assume(a != b);
        (uint256 wa, uint256 ba) = VethraIntentMath.noncePosition(a);
        (uint256 wb, uint256 bb) = VethraIntentMath.noncePosition(b);
        assertTrue(wa != wb || ba != bb);
    }
}
