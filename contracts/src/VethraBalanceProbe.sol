// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title VethraBalanceProbe
/// @notice Never deployed. Its runtime code is placed at the sender's address inside one eth_call (a state override), so
///         token.transfer runs with the sender as msg.sender against current chain state, and the balances of both sides
///         are read before and after. That gives the check card a measured balance change (fee-on-transfer, blocked
///         addresses and reverts show up), not an assumed one. Nothing is written to the chain.
contract VethraBalanceProbe {
    struct Result {
        bool ok;
        bytes returned;
        uint256 fromBefore;
        uint256 fromAfter;
        uint256 toBefore;
        uint256 toAfter;
        uint256 gasUsed;
    }

    function probe(address token, address to, uint256 amount) external returns (Result memory res) {
        res.fromBefore = _bal(token, address(this));
        res.toBefore = _bal(token, to);
        uint256 g = gasleft();
        (res.ok, res.returned) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        res.gasUsed = g - gasleft();
        if (res.ok && res.returned.length >= 32 && !abi.decode(res.returned, (bool))) res.ok = false;
        res.fromAfter = _bal(token, address(this));
        res.toAfter = _bal(token, to);
    }

    function _bal(address token, address who) private view returns (uint256) {
        (bool ok, bytes memory ret) = token.staticcall(abi.encodeWithSelector(0x70a08231, who));
        return ok && ret.length >= 32 ? abi.decode(ret, (uint256)) : 0;
    }
}
