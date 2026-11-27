// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {VethraIntentMath} from "./VethraIntentMath.sol";

interface IVethraERC20 {
    function balanceOf(address) external view returns (uint256);
    function allowance(address, address) external view returns (uint256);
}

/// @title VethraIntentSender
/// @notice Runs an ERC-20 transfer only when it matches what the owner signed.
///
/// The owner reads a check card, then signs an EIP-712 intent (token, recipient, amount, nonce, deadline and the hash of
/// the request text). Anyone may submit the signed intent (the owner, or an assistant holding it), but nothing in it can be
/// changed: a different token, recipient or amount recovers a different signer. The contract then moves the tokens with
/// transferFrom straight from the owner to the recipient, under limits the owner sets for itself:
///   - a daily cap per token (UTC calendar day), optional
///   - an optional recipient allowlist
///   - a pause switch that stops every pending intent in the same block
///   - nonce cancellation (256 nonces per word, any order)
///
/// Non-custodial: the contract never holds a balance. No admin, no fee, no upgrade, no payable function. Native ETH is not
/// supported in v1 (send ETH from the wallet directly). Fee-on-transfer tokens are refused: the recipient's balance must
/// grow by exactly `amount`, otherwise the whole call reverts.
contract VethraIntentSender {
    using VethraIntentMath for VethraIntentMath.Intent;

    string public constant NAME = "VethraIntentSender";
    string public constant VERSION = "1";

    bytes32 private immutable _DOMAIN;
    uint256 private immutable _CHAIN_ID;

    /// owner => token => daily cap in token units (0 = no cap set)
    mapping(address => mapping(address => uint256)) public dailyCap;
    /// owner => token => UTC day => amount sent through this contract that day
    mapping(address => mapping(address => mapping(uint256 => uint256))) public spentOn;
    /// owner => when true, only allowlisted recipients
    mapping(address => bool) public allowlistOnly;
    /// owner => recipient => allowed
    mapping(address => mapping(address => bool)) public allowed;
    /// owner => paused
    mapping(address => bool) public paused;
    /// owner => word => bitmap of used or cancelled nonces
    mapping(address => mapping(uint256 => uint256)) public nonceBitmap;

    uint256 private _lock = 1;

    event IntentExecuted(
        address indexed owner,
        address indexed token,
        address indexed to,
        uint256 amount,
        uint256 nonce,
        bytes32 textHash,
        bytes32 intentHash,
        address executor,
        uint256 spentToday
    );
    event DailyCapSet(address indexed owner, address indexed token, uint256 cap);
    event AllowlistModeSet(address indexed owner, bool on);
    event RecipientSet(address indexed owner, address indexed recipient, bool allowed);
    event PauseSet(address indexed owner, bool paused);
    event NoncesCancelled(address indexed owner, uint256 word, uint256 mask);

    error Refused(uint256 reasons);
    error TransferFailed();
    error FeeOnTransfer(uint256 expected, uint256 received);
    error Reentrancy();
    error BadArgument();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor() {
        _CHAIN_ID = block.chainid;
        _DOMAIN = VethraIntentMath.domainSeparator(NAME, VERSION, block.chainid, address(this));
    }

    // ------------------------------------------------------------------ views

    function domainSeparator() public view returns (bytes32) {
        // Recomputed if the chain id ever differs from deployment (a fork), so a signature never replays across chains.
        return block.chainid == _CHAIN_ID ? _DOMAIN : VethraIntentMath.domainSeparator(NAME, VERSION, block.chainid, address(this));
    }

    /// @notice The digest the owner's wallet signs (EIP-712 typed data).
    function intentDigest(VethraIntentMath.Intent calldata i) public view returns (bytes32) {
        return VethraIntentMath.digest(domainSeparator(), VethraIntentMath.hashIntent(i));
    }

    function nonceUsed(address owner, uint256 nonce) public view returns (bool) {
        (uint256 word, uint256 bit) = VethraIntentMath.noncePosition(nonce);
        return nonceBitmap[owner][word] & bit != 0;
    }

    /// @notice Amount still available under today's cap (type(uint256).max when no cap is set).
    function remainingToday(address owner, address token) external view returns (uint256) {
        uint256 cap = dailyCap[owner][token];
        if (cap == 0) return type(uint256).max;
        uint256 spent = spentOn[owner][token][VethraIntentMath.dayOf(block.timestamp)];
        return spent >= cap ? 0 : cap - spent;
    }

    /// @notice Every reason this intent would be refused right now, signature excluded. Zero = it would run.
    ///         The site shows this before the wallet opens; a reverting transaction leaves no log, this does not need one.
    function checkUnsigned(VethraIntentMath.Intent calldata i) public view returns (uint256 r) {
        r |= VethraIntentMath.deadlineBits(i.deadline, block.timestamp);
        if (nonceUsed(i.owner, i.nonce)) r |= VethraIntentMath.R_NONCE_USED;
        if (i.amount == 0) r |= VethraIntentMath.R_ZERO_AMOUNT;
        if (i.to == address(0) || i.to == i.owner || i.to == address(this) || i.to == i.token) r |= VethraIntentMath.R_BAD_RECIPIENT;
        if (allowlistOnly[i.owner] && !allowed[i.owner][i.to]) r |= VethraIntentMath.R_NOT_ALLOWLISTED;
        if (paused[i.owner]) r |= VethraIntentMath.R_PAUSED;
        uint256 day = VethraIntentMath.dayOf(block.timestamp);
        if (!VethraIntentMath.withinCap(dailyCap[i.owner][i.token], spentOn[i.owner][i.token][day], i.amount)) {
            r |= VethraIntentMath.R_OVER_DAILY_CAP;
        }
        if (i.token.code.length == 0) {
            r |= VethraIntentMath.R_TOKEN_NO_CODE;
        } else {
            (bool okB, uint256 bal) = _readUint(i.token, abi.encodeCall(IVethraERC20.balanceOf, (i.owner)));
            if (!okB || bal < i.amount) r |= VethraIntentMath.R_LOW_BALANCE;
            (bool okA, uint256 alw) = _readUint(i.token, abi.encodeCall(IVethraERC20.allowance, (i.owner, address(this))));
            if (!okA || alw < i.amount) r |= VethraIntentMath.R_LOW_ALLOWANCE;
        }
    }

    /// @notice checkUnsigned plus the signature test.
    function check(VethraIntentMath.Intent calldata i, bytes calldata sig) public view returns (uint256 r) {
        r = checkUnsigned(i);
        if (i.owner == address(0) || VethraIntentMath.recover(intentDigest(i), sig) != i.owner) r |= VethraIntentMath.R_BAD_SIGNATURE;
    }

    // ------------------------------------------------------------------ the send

    /// @notice Runs a signed intent. Reverts with Refused(reasons) unless every rule holds.
    function execute(VethraIntentMath.Intent calldata i, bytes calldata sig) external nonReentrant returns (bytes32 intentHash) {
        // Balance and allowance are left to the transfer itself (a token decides those); every rule of ours is checked here.
        uint256 r = check(i, sig) & ~(VethraIntentMath.R_LOW_BALANCE | VethraIntentMath.R_LOW_ALLOWANCE);
        if (r != 0) revert Refused(r);

        // Effects first.
        (uint256 word, uint256 bit) = VethraIntentMath.noncePosition(i.nonce);
        nonceBitmap[i.owner][word] |= bit;
        uint256 spent = _addSpent(i.owner, i.token, i.amount);
        intentHash = VethraIntentMath.hashIntent(i);

        // Interaction: owner -> recipient, measured.
        uint256 before = _balance(i.token, i.to);
        _transferFrom(i.token, i.owner, i.to, i.amount);
        uint256 received = _balance(i.token, i.to) - before;
        if (received != i.amount) revert FeeOnTransfer(i.amount, received);

        emit IntentExecuted(i.owner, i.token, i.to, i.amount, i.nonce, i.textHash, intentHash, msg.sender, spent);
    }

    // ------------------------------------------------------------------ the owner's own limits (msg.sender only)

    function setDailyCap(address token, uint256 cap) external {
        if (token == address(0)) revert BadArgument();
        dailyCap[msg.sender][token] = cap;
        emit DailyCapSet(msg.sender, token, cap);
    }

    function setAllowlistOnly(bool on) external {
        allowlistOnly[msg.sender] = on;
        emit AllowlistModeSet(msg.sender, on);
    }

    function setRecipients(address[] calldata recipients, bool ok) external {
        if (recipients.length == 0 || recipients.length > 50) revert BadArgument();
        for (uint256 k; k < recipients.length; ++k) {
            address to = recipients[k];
            if (to == address(0)) revert BadArgument();
            allowed[msg.sender][to] = ok;
            emit RecipientSet(msg.sender, to, ok);
        }
    }

    function setPaused(bool on) external {
        paused[msg.sender] = on;
        emit PauseSet(msg.sender, on);
    }

    /// @notice Marks nonces as used so the intents signed with them can never run.
    function cancelNonces(uint256 word, uint256 mask) external {
        if (mask == 0) revert BadArgument();
        nonceBitmap[msg.sender][word] |= mask;
        emit NoncesCancelled(msg.sender, word, mask);
    }

    // ------------------------------------------------------------------ token plumbing

    /// @dev Adds to today's (UTC) total for this owner and token; returns the new total. The day is block.timestamp / 1 days.
    function _addSpent(address owner, address token, uint256 amount) private returns (uint256 spent) {
        uint256 day = VethraIntentMath.dayOf(block.timestamp);
        spent = spentOn[owner][token][day] + amount;
        spentOn[owner][token][day] = spent;
    }

    function _readUint(address token, bytes memory data) private view returns (bool, uint256) {
        (bool ok, bytes memory ret) = token.staticcall{gas: 100_000}(data);
        if (!ok || ret.length < 32) return (false, 0);
        return (true, abi.decode(ret, (uint256)));
    }

    function _balance(address token, address who) private view returns (uint256) {
        (bool ok, uint256 v) = _readUint(token, abi.encodeCall(IVethraERC20.balanceOf, (who)));
        if (!ok) revert TransferFailed();
        return v;
    }

    /// @dev transferFrom that accepts tokens returning nothing (USDT style) and refuses a `false` return.
    function _transferFrom(address token, address from, address to, uint256 amount) private {
        (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0x23b872dd, from, to, amount));
        if (!ok || (ret.length != 0 && (ret.length < 32 || !abi.decode(ret, (bool))))) revert TransferFailed();
    }
}
