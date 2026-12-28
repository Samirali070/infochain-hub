
export {};

type WalletEvents = {
  accountsChanged: string[];
  chainChanged: string;
};

interface EthereumProvider {
  request(args: {
    method: "eth_accounts" | "eth_requestAccounts";
  }): Promise<string[]>;

  request(args: {
    method: "eth_chainId";
  }): Promise<string>;

  request(args: {
    method: "eth_getBalance";
    params: [string, string];
  }): Promise<string>;

  request(args: {
    method: "personal_sign";
    params: [string, string];
  }): Promise<string>;

  request(args: {
    method: "wallet_switchEthereumChain";
    params: [{ chainId: string }];
  }): Promise<null>;

  request(args: {
    method: "wallet_addEthereumChain";
    params: [{
      chainId: string;
      chainName: string;
      nativeCurrency: {
        name: string;
        symbol: string;
        decimals: number;
      };
      rpcUrls: string[];
      blockExplorerUrls?: string[];
    }];
  }): Promise<null>;

  on<K extends keyof WalletEvents>(
    event: K,
    listener: (value: WalletEvents[K]) => void
  ): void;

  removeListener<K extends keyof WalletEvents>(
    event: K,
    listener: (value: WalletEvents[K]) => void
  ): void;
}

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }
}
