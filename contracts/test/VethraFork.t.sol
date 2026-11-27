// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VethraIntentSender} from "../src/VethraIntentSender.sol";
import {VethraIntentMath} from "../src/VethraIntentMath.sol";
import {VethraBalanceProbe} from "../src/VethraBalanceProbe.sol";

interface IVethraForkERC20 {
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
    function decimals() external view returns (uint8);
}

interface IVethraWeth {
    function deposit() external payable;
    function approve(address, uint256) external returns (bool);
}

interface IVethraRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata p) external payable returns (uint256);
}

/// @notice Against a fork of Robinhood Chain (4663) with the real USDG:
/// forge test --match-contract Fork --fork-url <relay> --evm-version cancun
contract VethraForkTest is Test {
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address constant WETH = 0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73;
    address constant ROUTER = 0xCaf681a66D020601342297493863E78C959E5cb2;
    VethraIntentSender s;
    uint256 pk = 0xA11CE;
    address owner;
    address bob = address(0xB0B5);

    function setUp() public {
        if (block.chainid != 4663) return;
        owner = vm.addr(pk);
        s = new VethraIntentSender();
        vm.deal(owner, 2 ether);
        vm.startPrank(owner);
        IVethraWeth(WETH).deposit{value: 1 ether}();
        IVethraWeth(WETH).approve(ROUTER, 1 ether);
        uint24[3] memory fees = [uint24(100), 500, 3000];
        for (uint256 i = 0; i < 3; i++) {
            try IVethraRouter02(ROUTER).exactInputSingle(
                IVethraRouter02.ExactInputSingleParams(WETH, USDG, fees[i], owner, 0.2 ether, 1, 0)
            ) {
                break;
            } catch {}
        }
        IVethraForkERC20(USDG).approve(address(s), type(uint256).max);
        vm.stopPrank();
    }

    function _signed(uint256 amount, uint256 nonce) internal view returns (VethraIntentMath.Intent memory i, bytes memory sig) {
        i = VethraIntentMath.Intent(owner, USDG, bob, amount, nonce, block.timestamp + 1 hours, keccak256("send USDG"));
        (uint8 v, bytes32 r, bytes32 ss) = vm.sign(pk, s.intentDigest(i));
        sig = abi.encodePacked(r, ss, v);
    }

    function test_fork_owner_holds_real_usdg() public view {
        if (block.chainid != 4663) return;
        assertEq(IVethraForkERC20(USDG).decimals(), 6);
        assertGt(IVethraForkERC20(USDG).balanceOf(owner), 1e6);
    }

    function test_fork_execute_real_usdg() public {
        if (block.chainid != 4663) return;
        (VethraIntentMath.Intent memory i, bytes memory sig) = _signed(1e6, 1);
        assertEq(s.check(i, sig), 0);
        s.execute(i, sig);
        assertEq(IVethraForkERC20(USDG).balanceOf(bob), 1e6);
        assertEq(IVethraForkERC20(USDG).balanceOf(address(s)), 0);
    }

    function test_fork_cap_on_real_usdg() public {
        if (block.chainid != 4663) return;
        vm.prank(owner);
        s.setDailyCap(USDG, 1.5e6);
        (VethraIntentMath.Intent memory a, bytes memory sa) = _signed(1e6, 1);
        s.execute(a, sa);
        (VethraIntentMath.Intent memory b, bytes memory sb) = _signed(1e6, 2);
        vm.expectRevert(abi.encodeWithSelector(VethraIntentSender.Refused.selector, VethraIntentMath.R_OVER_DAILY_CAP));
        s.execute(b, sb);
    }

    function test_fork_probe_on_real_usdg() public {
        if (block.chainid != 4663) return;
        // Same trick the site uses inside eth_call: the probe's code at the owner's address.
        vm.etch(owner, address(new VethraBalanceProbe()).code);
        VethraBalanceProbe.Result memory r = VethraBalanceProbe(owner).probe(USDG, bob, 1e6);
        assertTrue(r.ok);
        assertEq(r.toAfter - r.toBefore, 1e6);
        assertEq(r.fromBefore - r.fromAfter, 1e6);
    }
}
