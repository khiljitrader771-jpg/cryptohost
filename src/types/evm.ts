export type ApiPermission = 'read' | 'transfer' | 'withdraw' | 'faucet';

export type NetworkProfile = 'local-1' | 'mainnet-fork' | 'sepolia-fork';

export interface ApiKeyRecord {
  id: string;
  label: string;
  apiKey: string;
  secretKey: string;
  secretPreview: string;
  permissions: ApiPermission[];
  network: NetworkProfile;
  status: 'active' | 'revoked';
  createdAt: string;
  lastUsedAt: string | null;
  requestCount: number;
}

export interface SandboxWallet {
  id: string;
  label: string;
  address: string;
  privateKey: string;
  balanceWei: string;
  balanceEth: string;
  nonce: number;
  role: 'treasury' | 'sandbox' | 'custom';
  createdAt: string;
}

export type TxType = 'transfer' | 'withdraw' | 'faucet' | 'contract_call';

export interface EvmTransaction {
  hash: string;
  type: TxType;
  from: string;
  to: string;
  valueWei: string;
  valueEth: string;
  gasLimit: string;
  gasUsed: string;
  gasPriceGwei: string;
  feeWei: string;
  feeEth: string;
  netAmountEth: string;
  nonce: number;
  data: string;
  rawSignedTx?: string;
  status: 'confirmed' | 'pending' | 'failed';
  blockNumber: number | null;
  blockHash: string | null;
  timestamp: string;
  destinationRail?: string;
  authorizedByApiKey?: string;
  hmacSignature?: string;
}

export interface EvmBlock {
  number: number;
  hash: string;
  parentHash: string;
  timestamp: string;
  gasUsed: string;
  gasLimit: string;
  baseFeeGwei: string;
  miner: string;
  txCount: number;
  txHashes: string[];
}

export interface SandboxConfig {
  chainId: number;
  networkName: string;
  autoMine: boolean;
  baseFeeGwei: string;
}

export interface SandboxState {
  config: SandboxConfig;
  wallets: SandboxWallet[];
  apiKeys: ApiKeyRecord[];
  blocks: EvmBlock[];
  transactions: EvmTransaction[];
  mempool: EvmTransaction[];
}
