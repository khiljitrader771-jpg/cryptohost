import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ethers } from 'ethers';
import type {
  ApiKeyRecord,
  ApiPermission,
  EvmBlock,
  EvmTransaction,
  NetworkProfile,
  SandboxState,
  SandboxWallet,
  TxType,
} from '../types/evm.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STATE_FILE = path.join(DATA_DIR, 'evm-sandbox.json');
const BLOCK_GAS_LIMIT = 30_000_000n;

function formatEthTrimmed(wei: bigint): string {
  const raw = ethers.formatEther(wei);
  const [whole, frac = ''] = raw.split('.');
  const trimmedFrac = frac.slice(0, 6).replace(/0+$/, '');
  return trimmedFrac.length > 0 ? `${whole}.${trimmedFrac}` : `${whole}.0`;
}

function generateApiKeyToken(): string {
  return `nv_pk_${crypto.randomBytes(18).toString('hex')}`;
}

function generateSecretKeyToken(): string {
  return `nv_sk_${crypto.randomBytes(28).toString('hex')}`;
}

function maskSecret(secret: string): string {
  return `${secret.slice(0, 10)}••••••••${secret.slice(-6)}`;
}

function makeBlockHash(blockNumber: number, parentHash: string, txHashes: string[]): string {
  return ethers.keccak256(
    ethers.toUtf8Bytes(`${blockNumber}:${parentHash}:${txHashes.join(',')}:${Date.now()}`)
  );
}

export class EvmSandboxEngine {
  private state: SandboxState;

  constructor() {
    this.state = this.loadOrInitializeState();
  }

  private loadOrInitializeState(): SandboxState {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const raw = fs.readFileSync(STATE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as SandboxState;
        if (parsed && Array.isArray(parsed.wallets) && Array.isArray(parsed.blocks)) {
          if (parsed.config && parsed.config.chainId === 31337) {
            parsed.config.chainId = 1;
            parsed.config.networkName = 'NodeVault Ethereum EVM (Chain 1)';
            if (Array.isArray(parsed.apiKeys)) {
              for (const k of parsed.apiKeys) {
                if ((k.network as string) === 'local-31337') {
                  k.network = 'local-1';
                }
              }
            }
            this.persist(parsed);
          }
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh genesis state if file is unreadable
    }
    const fresh = this.createGenesisState();
    this.persist(fresh);
    return fresh;
  }

  private createGenesisState(): SandboxState {
    const now = new Date().toISOString();

    const treasuryWallet = ethers.Wallet.createRandom();
    const devWallet = ethers.Wallet.createRandom();
    const settlementWallet = ethers.Wallet.createRandom();

    const treasuryWei = ethers.parseEther('100');
    const devWei = ethers.parseEther('25');
    const settlementWei = ethers.parseEther('5');

    const wallets: SandboxWallet[] = [
      {
        id: crypto.randomUUID(),
        label: 'Treasury Reserve Vault',
        address: treasuryWallet.address,
        privateKey: treasuryWallet.privateKey,
        balanceWei: treasuryWei.toString(),
        balanceEth: formatEthTrimmed(treasuryWei),
        nonce: 1,
        role: 'treasury',
        createdAt: now,
      },
      {
        id: crypto.randomUUID(),
        label: 'Primary Developer Wallet',
        address: devWallet.address,
        privateKey: devWallet.privateKey,
        balanceWei: devWei.toString(),
        balanceEth: formatEthTrimmed(devWei),
        nonce: 0,
        role: 'sandbox',
        createdAt: now,
      },
      {
        id: crypto.randomUUID(),
        label: 'Custody Settlement Test',
        address: settlementWallet.address,
        privateKey: settlementWallet.privateKey,
        balanceWei: settlementWei.toString(),
        balanceEth: formatEthTrimmed(settlementWei),
        nonce: 0,
        role: 'custom',
        createdAt: now,
      },
    ];

    const defaultSecret = generateSecretKeyToken();
    const defaultApiKey = generateApiKeyToken();

    const apiKeys: ApiKeyRecord[] = [
      {
        id: crypto.randomUUID(),
        label: 'Default EVM Sandbox Key',
        apiKey: defaultApiKey,
        secretKey: defaultSecret,
        secretPreview: maskSecret(defaultSecret),
        permissions: ['read', 'transfer', 'withdraw', 'faucet'],
        network: 'local-1',
        status: 'active',
        createdAt: now,
        lastUsedAt: null,
        requestCount: 0,
      },
    ];

    const genesisHash = ethers.keccak256(ethers.toUtf8Bytes('nodevault-evm-genesis-1'));
    const genesisBlock: EvmBlock = {
      number: 0,
      hash: genesisHash,
      parentHash: ethers.ZeroHash,
      timestamp: now,
      gasUsed: '0',
      gasLimit: BLOCK_GAS_LIMIT.toString(),
      baseFeeGwei: '12',
      miner: treasuryWallet.address,
      txCount: 0,
      txHashes: [],
    };

    const seedValue = ethers.parseEther('2.5');
    const seedGasPriceGwei = '15';
    const seedGasUsed = 21000n;
    const seedFeeWei = seedGasUsed * ethers.parseUnits(seedGasPriceGwei, 'gwei');
    const seedTxHash = ethers.keccak256(
      ethers.toUtf8Bytes(`genesis-transfer:${treasuryWallet.address}:${devWallet.address}:${now}`)
    );

    const block1Hash = makeBlockHash(1, genesisHash, [seedTxHash]);
    const block1: EvmBlock = {
      number: 1,
      hash: block1Hash,
      parentHash: genesisHash,
      timestamp: now,
      gasUsed: seedGasUsed.toString(),
      gasLimit: BLOCK_GAS_LIMIT.toString(),
      baseFeeGwei: '12',
      miner: treasuryWallet.address,
      txCount: 1,
      txHashes: [seedTxHash],
    };

    const seedTx: EvmTransaction = {
      hash: seedTxHash,
      type: 'transfer',
      from: treasuryWallet.address,
      to: devWallet.address,
      valueWei: seedValue.toString(),
      valueEth: formatEthTrimmed(seedValue),
      gasLimit: '21000',
      gasUsed: '21000',
      gasPriceGwei: seedGasPriceGwei,
      feeWei: seedFeeWei.toString(),
      feeEth: formatEthTrimmed(seedFeeWei),
      netAmountEth: formatEthTrimmed(seedValue),
      nonce: 0,
      data: '0x',
      status: 'confirmed',
      blockNumber: 1,
      blockHash: block1Hash,
      timestamp: now,
    };

    return {
      config: {
        chainId: 1,
        networkName: 'NodeVault Ethereum EVM (Chain 1)',
        autoMine: true,
        baseFeeGwei: '12',
      },
      wallets,
      apiKeys,
      blocks: [block1, genesisBlock],
      transactions: [seedTx],
      mempool: [],
    };
  }

  private persist(nextState?: SandboxState): void {
    const target = nextState ?? this.state;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(target, null, 2), 'utf-8');
  }

  public getState(): SandboxState {
    return this.state;
  }

  public resetSandbox(): SandboxState {
    this.state = this.createGenesisState();
    this.persist();
    return this.state;
  }

  public updateConfig(patch: {
    autoMine?: boolean;
    baseFeeGwei?: string;
    networkName?: string;
  }): SandboxState {
    if (typeof patch.autoMine === 'boolean') {
      this.state.config.autoMine = patch.autoMine;
    }
    if (patch.baseFeeGwei !== undefined) {
      const parsed = Number(patch.baseFeeGwei);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error('Base fee must be a positive Gwei number.');
      }
      this.state.config.baseFeeGwei = String(parsed);
    }
    if (patch.networkName && patch.networkName.trim().length > 0) {
      this.state.config.networkName = patch.networkName.trim();
    }
    this.persist();
    return this.state;
  }

  // --- API Keys & Secret Keys ---

  public createApiKey(input: {
    label: string;
    network: NetworkProfile;
    permissions: ApiPermission[];
  }): ApiKeyRecord {
    const label = input.label?.trim();
    if (!label) {
      throw new Error('API key label is required.');
    }
    const permissions: ApiPermission[] =
      Array.isArray(input.permissions) && input.permissions.length > 0
        ? input.permissions
        : ['read', 'transfer', 'withdraw'];

    const secretKey = generateSecretKeyToken();
    const record: ApiKeyRecord = {
      id: crypto.randomUUID(),
      label,
      apiKey: generateApiKeyToken(),
      secretKey,
      secretPreview: maskSecret(secretKey),
      permissions,
      network: input.network || 'local-1',
      status: 'active',
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      requestCount: 0,
    };

    this.state.apiKeys.unshift(record);
    this.persist();
    return record;
  }

  public rotateSecretKey(id: string): ApiKeyRecord {
    const key = this.state.apiKeys.find((k) => k.id === id);
    if (!key) {
      throw new Error('API key not found.');
    }
    const nextSecret = generateSecretKeyToken();
    key.secretKey = nextSecret;
    key.secretPreview = maskSecret(nextSecret);
    this.persist();
    return key;
  }

  public toggleRevokeApiKey(id: string): ApiKeyRecord {
    const key = this.state.apiKeys.find((k) => k.id === id);
    if (!key) {
      throw new Error('API key not found.');
    }
    key.status = key.status === 'active' ? 'revoked' : 'active';
    this.persist();
    return key;
  }

  public deleteApiKey(id: string): void {
    const idx = this.state.apiKeys.findIndex((k) => k.id === id);
    if (idx === -1) {
      throw new Error('API key not found.');
    }
    this.state.apiKeys.splice(idx, 1);
    this.persist();
  }

  public verifyHmacRequest(params: {
    apiKeyHeader: string;
    timestampHeader: string;
    signatureHeader: string;
    method: string;
    path: string;
    rawBody: string;
    requiredPermission: ApiPermission;
  }): ApiKeyRecord {
    const key = this.state.apiKeys.find((k) => k.apiKey === params.apiKeyHeader);
    if (!key) {
      throw new Error('Invalid X-API-Key credential.');
    }
    if (key.status !== 'active') {
      throw new Error('API key is revoked.');
    }
    if (!key.permissions.includes(params.requiredPermission)) {
      throw new Error(`API key lacks required '${params.requiredPermission}' permission.`);
    }

    const ts = Number(params.timestampHeader);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60 * 1000) {
      throw new Error('X-API-Timestamp expired or invalid (must be within 5 minutes).');
    }

    const payload = `${params.timestampHeader}.${params.method.toUpperCase()}.${params.path}.${params.rawBody}`;
    const expectedSig = crypto.createHmac('sha256', key.secretKey).update(payload).digest('hex');

    const actualBuf = Buffer.from(params.signatureHeader || '', 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');

    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      throw new Error('HMAC-SHA256 signature verification failed.');
    }

    key.lastUsedAt = new Date().toISOString();
    key.requestCount += 1;
    this.persist();
    return key;
  }

  public computeHmacSignature(secretKey: string, payload: string): string {
    return crypto.createHmac('sha256', secretKey).update(payload).digest('hex');
  }

  // --- Wallets & Balances ---

  public createWallet(input: { label: string; initialEth?: string }): SandboxWallet {
    const label = input.label?.trim() || `Sandbox Wallet #${this.state.wallets.length + 1}`;
    const ethWallet = ethers.Wallet.createRandom();
    let initialWei = 0n;
    if (input.initialEth && Number(input.initialEth) > 0) {
      initialWei = ethers.parseEther(input.initialEth);
    }

    const wallet: SandboxWallet = {
      id: crypto.randomUUID(),
      label,
      address: ethWallet.address,
      privateKey: ethWallet.privateKey,
      balanceWei: initialWei.toString(),
      balanceEth: formatEthTrimmed(initialWei),
      nonce: 0,
      role: 'custom',
      createdAt: new Date().toISOString(),
    };

    this.state.wallets.push(wallet);
    this.persist();
    return wallet;
  }

  public getWalletByAddress(address: string): SandboxWallet | undefined {
    try {
      const normalized = ethers.getAddress(address);
      return this.state.wallets.find((w) => ethers.getAddress(w.address) === normalized);
    } catch {
      return undefined;
    }
  }

  public getBalanceWei(address: string): bigint {
    const wallet = this.getWalletByAddress(address);
    if (wallet) {
      return BigInt(wallet.balanceWei);
    }
    // Sum inbound value for tracked external addresses
    let extWei = 0n;
    try {
      const normalized = ethers.getAddress(address);
      for (const tx of this.state.transactions) {
        if (tx.status === 'confirmed' && ethers.getAddress(tx.to) === normalized) {
          extWei += BigInt(tx.valueWei);
        }
      }
    } catch {
      return 0n;
    }
    return extWei;
  }

  public faucetEth(input: { address: string; amountEth: string; apiKeyId?: string }): EvmTransaction {
    let targetAddress: string;
    try {
      targetAddress = ethers.getAddress(input.address);
    } catch {
      throw new Error('Invalid Ethereum address.');
    }

    const wallet = this.getWalletByAddress(targetAddress);
    if (!wallet) {
      throw new Error('Faucet can only credit existing sandbox wallets.');
    }

    const amountNum = Number(input.amountEth);
    if (!Number.isFinite(amountNum) || amountNum <= 0 || amountNum > 1000) {
      throw new Error('Faucet amount must be between 0 and 1000 ETH.');
    }

    const valueWei = ethers.parseEther(input.amountEth);
    const nextBalance = BigInt(wallet.balanceWei) + valueWei;
    wallet.balanceWei = nextBalance.toString();
    wallet.balanceEth = formatEthTrimmed(nextBalance);

    const now = new Date().toISOString();
    const txHash = ethers.keccak256(
      ethers.toUtf8Bytes(`faucet:${targetAddress}:${valueWei.toString()}:${now}:${crypto.randomUUID()}`)
    );

    let apiKeyUsed: string | undefined;
    if (input.apiKeyId) {
      const key = this.state.apiKeys.find((k) => k.id === input.apiKeyId && k.status === 'active');
      if (key) {
        key.lastUsedAt = now;
        key.requestCount += 1;
        apiKeyUsed = key.apiKey;
      }
    }

    const tx: EvmTransaction = {
      hash: txHash,
      type: 'faucet',
      from: '0x0000000000000000000000000000000000000000',
      to: targetAddress,
      valueWei: valueWei.toString(),
      valueEth: formatEthTrimmed(valueWei),
      gasLimit: '21000',
      gasUsed: '21000',
      gasPriceGwei: '0',
      feeWei: '0',
      feeEth: '0.0',
      netAmountEth: formatEthTrimmed(valueWei),
      nonce: 0,
      data: '0x',
      status: 'pending',
      blockNumber: null,
      blockHash: null,
      timestamp: now,
      authorizedByApiKey: apiKeyUsed,
    };

    this.state.mempool.unshift(tx);
    this.state.transactions.unshift(tx);

    if (this.state.config.autoMine) {
      this.minePendingBlock();
    } else {
      this.persist();
    }

    return tx;
  }

  // --- EVM Transfer & Withdraw Execution ---

  public async executeTransfer(input: {
    fromAddress: string;
    toAddress: string;
    amountEth: string;
    gasPriceGwei?: string;
    gasLimit?: string;
    data?: string;
    apiKeyId?: string;
  }): Promise<EvmTransaction> {
    return this.executeOnChainMove({
      mode: 'transfer',
      fromAddress: input.fromAddress,
      toAddress: input.toAddress,
      amountEth: input.amountEth,
      gasPriceGwei: input.gasPriceGwei,
      gasLimit: input.gasLimit,
      data: input.data,
      apiKeyId: input.apiKeyId,
    });
  }

  public async executeWithdraw(input: {
    fromAddress: string;
    toAddress: string;
    amountEth: string;
    gasPriceGwei?: string;
    deductFeeFromAmount?: boolean;
    destinationRail?: string;
    apiKeyId?: string;
  }): Promise<EvmTransaction> {
    return this.executeOnChainMove({
      mode: 'withdraw',
      fromAddress: input.fromAddress,
      toAddress: input.toAddress,
      amountEth: input.amountEth,
      gasPriceGwei: input.gasPriceGwei,
      deductFeeFromAmount: Boolean(input.deductFeeFromAmount),
      destinationRail: input.destinationRail || 'Ethereum Mainnet Settlement',
      apiKeyId: input.apiKeyId,
    });
  }

  private async executeOnChainMove(params: {
    mode: 'transfer' | 'withdraw';
    fromAddress: string;
    toAddress: string;
    amountEth: string;
    gasPriceGwei?: string;
    gasLimit?: string;
    data?: string;
    deductFeeFromAmount?: boolean;
    destinationRail?: string;
    apiKeyId?: string;
  }): Promise<EvmTransaction> {
    let fromChecksum: string;
    let toChecksum: string;

    try {
      fromChecksum = ethers.getAddress(params.fromAddress);
    } catch {
      throw new Error('Invalid sender Ethereum address.');
    }

    try {
      toChecksum = ethers.getAddress(params.toAddress);
    } catch {
      throw new Error('Invalid recipient/destination Ethereum address (must be 0x + 40 hex chars).');
    }

    if (params.mode === 'transfer' && fromChecksum === toChecksum) {
      throw new Error('Sender and recipient addresses cannot be identical.');
    }

    const sender = this.getWalletByAddress(fromChecksum);
    if (!sender) {
      throw new Error('Sender wallet does not exist in this EVM sandbox.');
    }

    let requestedWei: bigint;
    try {
      requestedWei = ethers.parseEther(params.amountEth);
    } catch {
      throw new Error('Invalid ETH amount format.');
    }

    if (requestedWei <= 0n) {
      throw new Error('ETH amount must be greater than zero.');
    }

    const cleanData = params.data?.trim() || '0x';
    if (!/^0x([0-9a-fA-F]{2})*$/.test(cleanData)) {
      throw new Error('Calldata must be valid even-length hex starting with 0x.');
    }

    const baseGasLimit = cleanData.length > 2 ? 45000n : 21000n;
    const gasLimit = params.gasLimit ? BigInt(params.gasLimit) : baseGasLimit;
    if (gasLimit < 21000n || gasLimit > BLOCK_GAS_LIMIT) {
      throw new Error('Gas limit must be between 21,000 and 30,000,000.');
    }

    const gasPriceGwei = params.gasPriceGwei?.trim() || this.state.config.baseFeeGwei || '15';
    const gasPriceWei = ethers.parseUnits(gasPriceGwei, 'gwei');
    if (gasPriceWei < 0n) {
      throw new Error('Gas price cannot be negative.');
    }

    const gasUsed = cleanData.length > 2 ? (gasLimit < 32000n ? gasLimit : 32000n) : 21000n;
    const feeWei = gasUsed * gasPriceWei;

    let netValueWei = requestedWei;
    let totalDebitWei = requestedWei + feeWei;

    if (params.mode === 'withdraw' && params.deductFeeFromAmount) {
      if (requestedWei <= feeWei) {
        throw new Error('Withdrawal amount must exceed the gas fee when deducting fee from amount.');
      }
      netValueWei = requestedWei - feeWei;
      totalDebitWei = requestedWei;
    }

    const senderBalanceWei = BigInt(sender.balanceWei);
    if (senderBalanceWei < totalDebitWei) {
      throw new Error(
        `Insufficient ETH balance. Required ${formatEthTrimmed(totalDebitWei)} ETH (incl. gas), available ${sender.balanceEth} ETH.`
      );
    }

    // Sign an authentic secp256k1 Ethereum transaction using ethers.Wallet
    const signer = new ethers.Wallet(sender.privateKey);
    const txPayload = {
      to: toChecksum,
      value: netValueWei,
      nonce: sender.nonce,
      gasLimit,
      gasPrice: gasPriceWei,
      data: cleanData,
      chainId: this.state.config.chainId,
    };

    const rawSignedTx = await signer.signTransaction(txPayload);
    const parsedSigned = ethers.Transaction.from(rawSignedTx);
    const txHash = parsedSigned.hash || ethers.keccak256(rawSignedTx);

    // Optional API Key + Secret HMAC audit signature
    let authorizedByApiKey: string | undefined;
    let hmacSignature: string | undefined;
    const now = new Date().toISOString();

    if (params.apiKeyId) {
      const key = this.state.apiKeys.find((k) => k.id === params.apiKeyId);
      if (!key) {
        throw new Error('Selected API Key does not exist.');
      }
      if (key.status !== 'active') {
        throw new Error('Selected API Key has been revoked.');
      }
      const reqPerm: ApiPermission = params.mode === 'withdraw' ? 'withdraw' : 'transfer';
      if (!key.permissions.includes(reqPerm)) {
        throw new Error(`API Key '${key.label}' lacks '${reqPerm}' permission.`);
      }
      key.lastUsedAt = now;
      key.requestCount += 1;
      authorizedByApiKey = key.apiKey;
      hmacSignature = this.computeHmacSignature(
        key.secretKey,
        `${txHash}:${fromChecksum}:${toChecksum}:${netValueWei.toString()}`
      );
    }

    // Apply state transition
    const nextSenderBal = senderBalanceWei - totalDebitWei;
    sender.balanceWei = nextSenderBal.toString();
    sender.balanceEth = formatEthTrimmed(nextSenderBal);
    sender.nonce += 1;

    const recipientWallet = this.getWalletByAddress(toChecksum);
    if (recipientWallet) {
      const nextRecBal = BigInt(recipientWallet.balanceWei) + netValueWei;
      recipientWallet.balanceWei = nextRecBal.toString();
      recipientWallet.balanceEth = formatEthTrimmed(nextRecBal);
    }

    const txType: TxType =
      params.mode === 'withdraw'
        ? 'withdraw'
        : cleanData.length > 2
          ? 'contract_call'
          : 'transfer';

    const txRecord: EvmTransaction = {
      hash: txHash,
      type: txType,
      from: fromChecksum,
      to: toChecksum,
      valueWei: netValueWei.toString(),
      valueEth: formatEthTrimmed(netValueWei),
      gasLimit: gasLimit.toString(),
      gasUsed: gasUsed.toString(),
      gasPriceGwei,
      feeWei: feeWei.toString(),
      feeEth: formatEthTrimmed(feeWei),
      netAmountEth: formatEthTrimmed(netValueWei),
      nonce: txPayload.nonce,
      data: cleanData,
      rawSignedTx,
      status: 'pending',
      blockNumber: null,
      blockHash: null,
      timestamp: now,
      destinationRail: params.mode === 'withdraw' ? params.destinationRail : undefined,
      authorizedByApiKey,
      hmacSignature,
    };

    this.state.mempool.unshift(txRecord);
    this.state.transactions.unshift(txRecord);

    if (this.state.config.autoMine) {
      this.minePendingBlock();
    } else {
      this.persist();
    }

    return txRecord;
  }

  public minePendingBlock(): EvmBlock {
    const latestBlock = this.state.blocks[0];
    const nextNumber = latestBlock ? latestBlock.number + 1 : 0;
    const parentHash = latestBlock ? latestBlock.hash : ethers.ZeroHash;
    const now = new Date().toISOString();

    const pendingTxs = [...this.state.mempool];
    const txHashes = pendingTxs.map((t) => t.hash);
    const blockHash = makeBlockHash(nextNumber, parentHash, txHashes);

    let totalGasUsed = 0n;
    for (const ptx of pendingTxs) {
      ptx.status = 'confirmed';
      ptx.blockNumber = nextNumber;
      ptx.blockHash = blockHash;
      totalGasUsed += BigInt(ptx.gasUsed);
    }

    const miner = this.state.wallets[0]?.address || ethers.ZeroAddress;
    const newBlock: EvmBlock = {
      number: nextNumber,
      hash: blockHash,
      parentHash,
      timestamp: now,
      gasUsed: totalGasUsed.toString(),
      gasLimit: BLOCK_GAS_LIMIT.toString(),
      baseFeeGwei: this.state.config.baseFeeGwei,
      miner,
      txCount: pendingTxs.length,
      txHashes,
    };

    this.state.mempool = [];
    this.state.blocks.unshift(newBlock);
    this.persist();
    return newBlock;
  }

  // --- JSON-RPC 2.0 Handler ---

  public async handleJsonRpc(body: {
    jsonrpc?: string;
    id?: string | number | null;
    method: string;
    params?: unknown[];
  }): Promise<{ jsonrpc: '2.0'; id: string | number | null; result?: unknown; error?: { code: number; message: string } }> {
    const id = body.id ?? 1;
    const method = body.method;
    const params = Array.isArray(body.params) ? body.params : [];

    try {
      switch (method) {
        case 'eth_chainId':
          return { jsonrpc: '2.0', id, result: `0x${this.state.config.chainId.toString(16)}` };
        case 'net_version':
          return { jsonrpc: '2.0', id, result: String(this.state.config.chainId) };
        case 'eth_blockNumber': {
          const latest = this.state.blocks[0]?.number ?? 0;
          return { jsonrpc: '2.0', id, result: `0x${latest.toString(16)}` };
        }
        case 'eth_gasPrice': {
          const wei = ethers.parseUnits(this.state.config.baseFeeGwei || '12', 'gwei');
          return { jsonrpc: '2.0', id, result: `0x${wei.toString(16)}` };
        }
        case 'eth_accounts':
          return { jsonrpc: '2.0', id, result: this.state.wallets.map((w) => w.address) };
        case 'eth_getBalance': {
          const addr = String(params[0] || '');
          const balWei = this.getBalanceWei(addr);
          return { jsonrpc: '2.0', id, result: `0x${balWei.toString(16)}` };
        }
        case 'eth_getTransactionCount': {
          const addr = String(params[0] || '');
          const wallet = this.getWalletByAddress(addr);
          return { jsonrpc: '2.0', id, result: `0x${(wallet?.nonce ?? 0).toString(16)}` };
        }
        case 'eth_getBlockByNumber': {
          const tag = String(params[0] || 'latest');
          const block =
            tag === 'latest'
              ? this.state.blocks[0]
              : this.state.blocks.find((b) => b.number === parseInt(tag, tag.startsWith('0x') ? 16 : 10));
          return { jsonrpc: '2.0', id, result: block ?? null };
        }
        case 'eth_getTransactionByHash': {
          const hash = String(params[0] || '');
          const tx = this.state.transactions.find((t) => t.hash.toLowerCase() === hash.toLowerCase());
          return { jsonrpc: '2.0', id, result: tx ?? null };
        }
        case 'eth_getTransactionReceipt': {
          const hash = String(params[0] || '');
          const tx = this.state.transactions.find((t) => t.hash.toLowerCase() === hash.toLowerCase());
          if (!tx || tx.status === 'pending') {
            return { jsonrpc: '2.0', id, result: null };
          }
          return {
            jsonrpc: '2.0',
            id,
            result: {
              transactionHash: tx.hash,
              blockHash: tx.blockHash,
              blockNumber: tx.blockNumber !== null ? `0x${tx.blockNumber.toString(16)}` : null,
              from: tx.from,
              to: tx.to,
              gasUsed: `0x${BigInt(tx.gasUsed).toString(16)}`,
              effectiveGasPrice: `0x${ethers.parseUnits(tx.gasPriceGwei, 'gwei').toString(16)}`,
              status: tx.status === 'confirmed' ? '0x1' : '0x0',
            },
          };
        }
        case 'eth_sendTransaction': {
          const txObj = (params[0] || {}) as {
            from?: string;
            to?: string;
            value?: string;
            data?: string;
            gas?: string;
          };
          if (!txObj.from || !txObj.to) {
            throw new Error('eth_sendTransaction requires from and to fields.');
          }
          const valueWei = txObj.value
            ? txObj.value.startsWith('0x')
              ? BigInt(txObj.value)
              : BigInt(txObj.value)
            : 0n;
          const amountEth = ethers.formatEther(valueWei);
          const created = await this.executeTransfer({
            fromAddress: txObj.from,
            toAddress: txObj.to,
            amountEth,
            data: txObj.data || '0x',
            gasLimit: txObj.gas ? String(BigInt(txObj.gas)) : undefined,
          });
          return { jsonrpc: '2.0', id, result: created.hash };
        }
        case 'evm_mine': {
          const mined = this.minePendingBlock();
          return { jsonrpc: '2.0', id, result: `0x${mined.number.toString(16)}` };
        }
        default:
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Method ${method} not supported in sandbox` },
          };
      }
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32000,
          message: err instanceof Error ? err.message : 'EVM JSON-RPC execution error',
        },
      };
    }
  }
}
