// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

// REVIEW PROTOTYPE ONLY. Not deployed, not audited, no signer integration.
// An isolated account owns its own collateral and GMX positions. This never grants access to the owner's EOA.
interface IScopedToken {
    function approve(address spender, uint256 amount) external returns (bool);
}
interface IScopedRouter {
    struct Addresses {
        address receiver; address cancellationReceiver; address callbackContract; address uiFeeReceiver;
        address market; address initialCollateralToken; address[] swapPath;
    }
    struct Numbers {
        uint256 sizeDeltaUsd; uint256 initialCollateralDeltaAmount; uint256 triggerPrice;
        uint256 acceptablePrice; uint256 executionFee; uint256 callbackGasLimit;
        uint256 minOutputAmount; uint256 validFromTime;
    }
    struct Order {
        Addresses addresses; Numbers numbers; uint8 orderType; uint8 decreasePositionSwapType;
        bool isLong; bool shouldUnwrapNativeToken; bool autoCancel; bytes32 referralCode; bytes32[] dataList;
    }
    function multicall(bytes[] calldata calls) external payable returns (bytes[] memory);
    function sendWnt(address receiver,uint256 amount) external payable;
    function sendTokens(address token,address receiver,uint256 amount) external payable;
    function createOrder(Order calldata order) external payable returns (bytes32);
}

contract ScopedGmxAccount {
    address public constant ROUTER = address(bytes20(hex"3fb6d5429612588510341ea60aacc282db264295"));
    address public constant VAULT = address(bytes20(hex"1b8ac606de71686fd2a1aedecb6e0efba28909a2"));
    address public constant SPENDER = address(bytes20(hex"72f13a44c8ba16a678cad549f17bc9e06d2b8bd2"));
    address public constant COLLATERAL = address(bytes20(hex"3253a335e7bffb4790aa4c25c4250d206e9b9773"));
    address public constant BTC = address(bytes20(hex"3a83246bddd60c4e71c91c10d9a66fd64399bbcf"));
    address public constant ETH = address(bytes20(hex"b6fc4c9eb02c35a134044526c62bb15014ac0bcc"));
    address public immutable owner;
    address public immutable delegate;
    address public immutable market;
    bool public immutable isLong;
    uint256 public immutable collateralAmount;
    uint256 public immutable sizeUsd;
    uint256 public immutable entryBound;
    uint256 public immutable stopPrice;
    uint256 public immutable stopBound;
    uint256 public immutable feePerOrder;
    uint256 public immutable expiresAt;
    bool public revoked;
    bool public consumed;
    bool private locked;
    event ScopeRevoked();
    event BatchRequested(bytes32 entryKey,bytes32 stopKey);
    error Forbidden();
    error InvalidScope();
    error Failed();
    modifier ownerOnly(){if(msg.sender!=owner)revert Forbidden();_;}
    modifier nonReentrant(){if(locked)revert Forbidden();locked=true;_;locked=false;}

    constructor(address delegate_,address market_,bool long_,uint256 amount_,uint256 size_,
        uint256 entryBound_,uint256 stopPrice_,uint256 stopBound_,uint256 fee_,uint256 expires_) {
        if(block.chainid!=421614||delegate_==address(0)||delegate_==msg.sender||
            (market_!=BTC&&market_!=ETH)||amount_==0||amount_>100e6||
            size_<amount_*1e24||size_>amount_*10e24||
            entryBound_==0||stopPrice_==0||stopBound_==0||stopPrice_>type(uint256).max/105||stopBound_>type(uint256).max/100||
            (long_?(stopPrice_>=entryBound_||stopBound_>stopPrice_||stopBound_*100<stopPrice_*95):(stopPrice_<=entryBound_||stopBound_<stopPrice_||stopBound_*100>stopPrice_*105))||
            fee_==0||fee_>0.01 ether||expires_<=block.timestamp||expires_>block.timestamp+24 hours)revert InvalidScope();
        owner=msg.sender;delegate=delegate_;market=market_;isLong=long_;
        collateralAmount=amount_;sizeUsd=size_;entryBound=entryBound_;stopPrice=stopPrice_;stopBound=stopBound_;
        feePerOrder=fee_;expiresAt=expires_;
    }
    receive() external payable {}
    function revoke() external ownerOnly {revoked=true;emit ScopeRevoked();}
    function order(bool stop) private view returns(IScopedRouter.Order memory){
        return IScopedRouter.Order(
            IScopedRouter.Addresses(address(this),address(this),address(0),address(0),market,COLLATERAL,new address[](0)),
            IScopedRouter.Numbers(sizeUsd,0,stop?stopPrice:0,stop?stopBound:entryBound,feePerOrder,0,0,0),
            stop?6:2,0,isLong,false,stop,bytes32(0),new bytes32[](0)
        );
    }
    // No caller-supplied target, calldata, receiver, amount, fee, leverage, market or price.
    // Exactly one market-entry + linked stop request. Success is NOT execution or verified protection.
    function requestEntry() external nonReentrant returns(bytes32 entryKey,bytes32 stopKey){
        if(block.chainid!=421614||msg.sender!=delegate||revoked||consumed||block.timestamp>=expiresAt)revert Forbidden();
        consumed=true;
        IScopedToken token=IScopedToken(COLLATERAL);
        if(!token.approve(SPENDER,0)||!token.approve(SPENDER,collateralAmount))revert Failed();
        bytes[] memory calls=new bytes[](5);
        calls[0]=abi.encodeCall(IScopedRouter.sendWnt,(VAULT,feePerOrder));
        calls[1]=abi.encodeCall(IScopedRouter.sendTokens,(COLLATERAL,VAULT,collateralAmount));
        calls[2]=abi.encodeCall(IScopedRouter.createOrder,(order(false)));
        calls[3]=abi.encodeCall(IScopedRouter.sendWnt,(VAULT,feePerOrder));
        calls[4]=abi.encodeCall(IScopedRouter.createOrder,(order(true)));
        bytes[] memory results=IScopedRouter(ROUTER).multicall{value:feePerOrder*2}(calls);
        if(!token.approve(SPENDER,0)||results.length!=5)revert Failed();
        entryKey=abi.decode(results[2],(bytes32));stopKey=abi.decode(results[4],(bytes32));
        if(entryKey==bytes32(0)||stopKey==bytes32(0)||entryKey==stopKey)revert Failed();
        emit BatchRequested(entryKey,stopKey);
    }
    // Explicit owner-only management/recovery. Permanently revokes new delegated entries.
    // GMX feature flags still apply. It cannot guarantee withdrawal of open/pending positions.
    function ownerRecover(address target,uint256 value,bytes calldata data) external ownerOnly nonReentrant returns(bytes memory){
        revoked=true;emit ScopeRevoked();
        (bool ok,bytes memory response)=target.call{value:value}(data);if(!ok)revert Failed();return response;
    }
}
