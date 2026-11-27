// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {VethraIntentSender} from "../src/VethraIntentSender.sol";
import {VethraIntentMath} from "../src/VethraIntentMath.sol";

/// @notice Plain ERC-20 for tests (also deployed on anvil by the E2E as a stand-in token when needed).
contract VethraTestToken {
    string public name;
    string public symbol;
    uint8 public immutable decimals;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    constructor(string memory n, string memory s, uint8 d) {
        name = n;
        symbol = s;
        decimals = d;
    }

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
        totalSupply += v;
    }

    function approve(address s, uint256 v) public virtual returns (bool) {
        allowance[msg.sender][s] = v;
        return true;
    }

    function transfer(address to, uint256 v) public virtual returns (bool) {
        _move(msg.sender, to, v);
        return true;
    }

    function transferFrom(address f, address to, uint256 v) public virtual returns (bool) {
        uint256 a = allowance[f][msg.sender];
        require(a >= v, "allowance");
        if (a != type(uint256).max) allowance[f][msg.sender] = a - v;
        _move(f, to, v);
        return true;
    }

    function _move(address f, address to, uint256 v) internal virtual {
        require(balanceOf[f] >= v, "balance");
        balanceOf[f] -= v;
        balanceOf[to] += v;
    }
}

/// @notice USDT-style: no return values.
contract VethraNoReturnToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
    }

    function approve(address s, uint256 v) external {
        allowance[msg.sender][s] = v;
    }

    function transfer(address to, uint256 v) external {
        require(balanceOf[msg.sender] >= v, "balance");
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
    }

    function transferFrom(address f, address to, uint256 v) external {
        require(allowance[f][msg.sender] >= v && balanceOf[f] >= v, "nope");
        allowance[f][msg.sender] -= v;
        balanceOf[f] -= v;
        balanceOf[to] += v;
    }
}

/// @notice Returns false instead of reverting.
contract VethraFalseToken is VethraTestToken("False", "FALSE", 6) {
    function transferFrom(address, address, uint256) public pure override returns (bool) {
        return false;
    }

    function transfer(address, uint256) public pure override returns (bool) {
        return false;
    }
}

/// @notice Takes 1 % on every move.
contract VethraFeeToken is VethraTestToken("Fee", "FEE", 6) {
    function _move(address f, address to, uint256 v) internal override {
        require(balanceOf[f] >= v, "balance");
        uint256 fee = v / 100;
        balanceOf[f] -= v;
        balanceOf[to] += v - fee;
        balanceOf[address(0xdead)] += fee;
    }
}

/// @notice Blocks transfers to one address (USDC-style blocklist).
contract VethraBlockToken is VethraTestToken("Block", "BLK", 6) {
    mapping(address => bool) public blocked;

    function setBlocked(address a, bool b) external {
        blocked[a] = b;
    }

    function _move(address f, address to, uint256 v) internal override {
        require(!blocked[to] && !blocked[f], "blocked");
        super._move(f, to, v);
    }
}

/// @notice Calls back into the sender during transferFrom, trying to run the same signed intent twice.
contract VethraReentrantToken is VethraTestToken("Re", "RE", 6) {
    VethraIntentSender public sender;
    VethraIntentMath.Intent internal intent;
    bytes internal sig;
    bool public attacked;
    bytes public lastError;

    function arm(VethraIntentSender s, VethraIntentMath.Intent memory i, bytes memory g) external {
        sender = s;
        intent = i;
        sig = g;
        attacked = false;
    }

    function transferFrom(address f, address t, uint256 v) public override returns (bool) {
        if (address(sender) != address(0) && !attacked) {
            attacked = true;
            try sender.execute(intent, sig) {}
            catch (bytes memory e) {
                lastError = e;
            }
        }
        return super.transferFrom(f, t, v);
    }
}
