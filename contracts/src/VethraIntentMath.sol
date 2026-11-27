// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title VethraIntentMath
/// @notice Pure helpers for VethraIntentSender: EIP-712 hashing of a send intent, the UTC day index, the daily cap test,
///         the nonce bitmap position, the deadline window and the reason bits. Internal library (inlined), no state.
library VethraIntentMath {
    /// @dev One signed send: `owner` lets the contract move `amount` of `token` from the owner to `to`, once (nonce),
    ///      before `deadline`. `textHash` is keccak256 of the request the owner typed, so a receipt links the transfer to
    ///      the words that asked for it.
    struct Intent {
        address owner;
        address token;
        address to;
        uint256 amount;
        uint256 nonce;
        uint256 deadline;
        bytes32 textHash;
    }

    bytes32 internal constant INTENT_TYPEHASH =
        keccak256("Intent(address owner,address token,address to,uint256 amount,uint256 nonce,uint256 deadline,bytes32 textHash)");
    bytes32 internal constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    /// @dev An intent may not be valid for longer than this from the moment it is checked (limits the life of a leaked signature).
    uint256 internal constant MAX_WINDOW = 7 days;

    // Reason bits. A zero word means the intent can run now.
    uint256 internal constant R_BAD_SIGNATURE = 1 << 0; // signature does not recover to the owner
    uint256 internal constant R_EXPIRED = 1 << 1; // deadline passed
    uint256 internal constant R_WINDOW_TOO_LONG = 1 << 2; // deadline further than MAX_WINDOW away
    uint256 internal constant R_NONCE_USED = 1 << 3; // nonce already used or cancelled
    uint256 internal constant R_ZERO_AMOUNT = 1 << 4; // nothing to send
    uint256 internal constant R_BAD_RECIPIENT = 1 << 5; // zero address, the owner itself, this contract or the token itself
    uint256 internal constant R_NOT_ALLOWLISTED = 1 << 6; // owner uses an allowlist and `to` is not on it
    uint256 internal constant R_OVER_DAILY_CAP = 1 << 7; // owner's daily cap for this token would be exceeded
    uint256 internal constant R_PAUSED = 1 << 8; // owner paused all intents
    uint256 internal constant R_TOKEN_NO_CODE = 1 << 9; // token address has no code
    uint256 internal constant R_LOW_BALANCE = 1 << 10; // owner holds less than amount (read at check time)
    uint256 internal constant R_LOW_ALLOWANCE = 1 << 11; // owner approved less than amount to this contract

    function hashIntent(Intent memory i) internal pure returns (bytes32) {
        return keccak256(abi.encode(INTENT_TYPEHASH, i.owner, i.token, i.to, i.amount, i.nonce, i.deadline, i.textHash));
    }

    function domainSeparator(string memory name, string memory version, uint256 chainId, address verifying)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256(bytes(name)), keccak256(bytes(version)), chainId, verifying));
    }

    function digest(bytes32 domain, bytes32 structHash) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domain, structHash));
    }

    /// @dev Calendar day in UTC (block time / 86400). Caps reset at 00:00 UTC.
    function dayOf(uint256 timestamp) internal pure returns (uint256) {
        return timestamp / 1 days;
    }

    /// @dev True when `spent + amount` stays within `cap`. A cap of zero means "no cap set". Never overflows.
    function withinCap(uint256 cap, uint256 spent, uint256 amount) internal pure returns (bool) {
        if (cap == 0) return true;
        if (spent > cap) return false;
        return amount <= cap - spent;
    }

    /// @dev Nonce bitmap position: word index and bit inside it (256 nonces per word, any order).
    function noncePosition(uint256 nonce) internal pure returns (uint256 word, uint256 bit) {
        word = nonce >> 8;
        bit = 1 << (nonce & 0xff);
    }

    /// @dev Deadline must be in the future and not further than MAX_WINDOW from `nowTs`.
    function deadlineBits(uint256 deadline, uint256 nowTs) internal pure returns (uint256 bits) {
        if (deadline < nowTs) bits |= R_EXPIRED;
        else if (deadline - nowTs > MAX_WINDOW) bits |= R_WINDOW_TOO_LONG;
    }

    /// @dev secp256k1n / 2: signatures with a higher s are malleable copies and are refused.
    uint256 internal constant HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;

    /// @dev Recovers the signer of a 65-byte (r, s, v) signature; address(0) for any malformed or malleable input.
    function recover(bytes32 hash, bytes memory sig) internal pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly ("memory-safe") {
            r := mload(add(sig, 0x20))
            s := mload(add(sig, 0x40))
            v := byte(0, mload(add(sig, 0x60)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        if (uint256(s) > HALF_N || uint256(s) == 0 || uint256(r) == 0) return address(0);
        return ecrecover(hash, v, r, s);
    }
}
