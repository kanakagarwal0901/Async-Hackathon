// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract MockWETH9 is ERC20 {
    constructor() ERC20("Wrapped Ether", "WETH") {}

    function deposit() external payable {
        _mint(msg.sender, msg.value);
    }

    function withdraw(uint256 wad) external {
        _burn(msg.sender, wad);
        (bool ok, ) = payable(msg.sender).call{value: wad}("");
        require(ok, "ETH transfer failed");
    }
}

contract MockAToken is ERC20 {
    address public immutable pool;

    constructor(string memory name_, string memory symbol_, address _pool) ERC20(name_, symbol_) {
        pool = _pool;
    }

    function mint(address to, uint256 amount) external {
        require(msg.sender == pool, "only pool");
        _mint(to, amount);
    }

    function burn(address from, uint256 amount) external {
        require(msg.sender == pool, "only pool");
        _burn(from, amount);
    }
}

contract MockAaveV3Pool {
    mapping(address => MockAToken) public aTokens;

    function registerAsset(address asset, string memory aName, string memory aSymbol) external returns (address) {
        MockAToken a = new MockAToken(aName, aSymbol, address(this));
        aTokens[asset] = a;
        return address(a);
    }

    function supply(address asset, uint256 amount, address onBehalfOf, uint16) external {
        IERC20(asset).transferFrom(msg.sender, address(this), amount);
        aTokens[asset].mint(onBehalfOf, amount);
    }

    function withdraw(address asset, uint256 amount, address to) external returns (uint256) {
        aTokens[asset].burn(msg.sender, amount);
        IERC20(asset).transfer(to, amount);
        return amount;
    }

    function accrueYield(address asset, address vault, uint256 yieldAmount) external {
        aTokens[asset].mint(vault, yieldAmount);
    }
}
