import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { ethers } from 'ethers';
import { EvmSandboxEngine } from './src/server/evmEngine.ts';
import type { ApiPermission } from './src/types/evm.ts';

const PORT = 3000;
const engine = new EvmSandboxEngine();

const app = express();

app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBodyString?: string }).rawBodyString = buf.toString('utf8');
    },
  })
);

function handleError(res: Response, err: unknown, status = 400): void {
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  res.status(status).json({ error: message });
}

// --- Full Sandbox State ---
app.get('/api/state', (_req, res) => {
  res.json(engine.getState());
});

// --- API Key & Secret Key Management ---
app.post('/api/keys', (req, res) => {
  try {
    const key = engine.createApiKey(req.body);
    res.status(201).json({ key, state: engine.getState() });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/keys/:id/rotate', (req, res) => {
  try {
    const key = engine.rotateSecretKey(req.params.id);
    res.json({ key, state: engine.getState() });
  } catch (err) {
    handleError(res, err, 404);
  }
});

app.post('/api/keys/:id/revoke', (req, res) => {
  try {
    const key = engine.toggleRevokeApiKey(req.params.id);
    res.json({ key, state: engine.getState() });
  } catch (err) {
    handleError(res, err, 404);
  }
});

app.delete('/api/keys/:id', (req, res) => {
  try {
    engine.deleteApiKey(req.params.id);
    res.json({ state: engine.getState() });
  } catch (err) {
    handleError(res, err, 404);
  }
});

// --- Sandbox EVM Wallets & Faucet ---
app.post('/api/wallets', (req, res) => {
  try {
    const wallet = engine.createWallet(req.body);
    res.status(201).json({ wallet, state: engine.getState() });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/wallets/faucet', (req, res) => {
  try {
    const transaction = engine.faucetEth(req.body);
    res.json({ transaction, state: engine.getState() });
  } catch (err) {
    handleError(res, err);
  }
});

// --- Ethereum Transfer & Withdraw Execution ---
app.post('/api/evm/transfer', async (req, res) => {
  try {
    const transaction = await engine.executeTransfer(req.body);
    res.json({ transaction, state: engine.getState() });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/evm/withdraw', async (req, res) => {
  try {
    const transaction = await engine.executeWithdraw(req.body);
    res.json({ transaction, state: engine.getState() });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/evm/mine', (_req, res) => {
  try {
    const block = engine.minePendingBlock();
    res.json({ block, state: engine.getState() });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/evm/config', (req, res) => {
  try {
    const state = engine.updateConfig(req.body);
    res.json({ state });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/evm/reset', (_req, res) => {
  const state = engine.resetSandbox();
  res.json({ state });
});

// --- Standard Ethereum JSON-RPC 2.0 Sandbox Endpoint ---
app.post('/api/rpc', async (req, res) => {
  const result = await engine.handleJsonRpc(req.body || {});
  res.json(result);
});

// --- HMAC-SHA256 Authenticated Developer API v1 ---
function authenticateHmac(req: Request, permission: ApiPermission) {
  const apiKeyHeader = String(req.header('x-api-key') || '');
  const timestampHeader = String(req.header('x-api-timestamp') || '');
  const signatureHeader = String(req.header('x-api-signature') || '');
  const rawBody = (req as Request & { rawBodyString?: string }).rawBodyString ?? '';

  return engine.verifyHmacRequest({
    apiKeyHeader,
    timestampHeader,
    signatureHeader,
    method: req.method,
    path: req.path,
    rawBody,
    requiredPermission: permission,
  });
}

app.post('/api/v1/balance', (req, res) => {
  try {
    const key = authenticateHmac(req, 'read');
    const address = String(req.body?.address || '');
    const checksum = ethers.getAddress(address);
    const wei = engine.getBalanceWei(checksum);
    res.json({
      verifiedBy: key.label,
      address: checksum,
      balanceWei: wei.toString(),
      balanceEth: ethers.formatEther(wei),
      chainId: engine.getState().config.chainId,
    });
  } catch (err) {
    handleError(res, err, 401);
  }
});

app.post('/api/v1/transfer', async (req, res) => {
  try {
    const key = authenticateHmac(req, 'transfer');
    const transaction = await engine.executeTransfer({
      ...req.body,
      apiKeyId: key.id,
    });
    res.json({
      verifiedBy: key.label,
      transaction,
      state: engine.getState(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Request failed';
    const isAuthErr =
      msg.includes('X-API-') || msg.includes('HMAC') || msg.includes('revoked') || msg.includes('permission');
    handleError(res, err, isAuthErr ? 401 : 400);
  }
});

app.post('/api/v1/withdraw', async (req, res) => {
  try {
    const key = authenticateHmac(req, 'withdraw');
    const transaction = await engine.executeWithdraw({
      ...req.body,
      apiKeyId: key.id,
    });
    res.json({
      verifiedBy: key.label,
      transaction,
      state: engine.getState(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Request failed';
    const isAuthErr =
      msg.includes('X-API-') || msg.includes('HMAC') || msg.includes('revoked') || msg.includes('permission');
    handleError(res, err, isAuthErr ? 401 : 400);
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NodeVault EVM Sandbox server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
