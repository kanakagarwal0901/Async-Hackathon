// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title SentinelEnsResolver
 * @notice Minimal ENSIP-10 & EIP-137 compatible resolver for SentinelYield ENSv2 Sepolia identity.
 * Supports both direct addr(bytes32)/text(bytes32,string) and ENSIP-10 resolve(bytes,bytes).
 */
contract SentinelEnsResolver {
    address public immutable owner;

    mapping(bytes32 => address) private _addrs;
    mapping(bytes32 => mapping(string => string)) private _texts;

    event AddrChanged(bytes32 indexed node, address a);
    event TextChanged(bytes32 indexed node, string indexed indexedKey, string key, string value);

    modifier onlyOwner() {
        require(msg.sender == owner, "Not resolver owner");
        _;
    }

    constructor(address _owner) {
        owner = _owner;
    }

    function setAddr(bytes32 node, address a) external onlyOwner {
        _addrs[node] = a;
        emit AddrChanged(node, a);
    }

    function setText(bytes32 node, string calldata key, string calldata value) external onlyOwner {
        _texts[node][key] = value;
        emit TextChanged(node, key, key, value);
    }

    function addr(bytes32 node) public view returns (address) {
        return _addrs[node];
    }

    function addr(bytes32 node, uint256 coinType) public view returns (bytes memory) {
        if (coinType == 60 && _addrs[node] != address(0)) {
            return abi.encodePacked(_addrs[node]);
        }
        return "";
    }

    function text(bytes32 node, string calldata key) public view returns (string memory) {
        return _texts[node][key];
    }

    function resolve(bytes calldata, bytes calldata data) external view returns (bytes memory) {
        (bool ok, bytes memory result) = address(this).staticcall(data);
        require(ok, "Resolve dispatch failed");
        return result;
    }

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return
            interfaceId == 0x01ffc9a7 || // ERC-165
            interfaceId == 0x3b3b57de || // EIP-137 addr(bytes32)
            interfaceId == 0xf1cb7e06 || // ENSIP-9 addr(bytes32,uint256)
            interfaceId == 0x59d1d43c || // ENSIP-5 text(bytes32,string)
            interfaceId == 0x9061b923;   // ENSIP-10 resolve(bytes,bytes)
    }
}
