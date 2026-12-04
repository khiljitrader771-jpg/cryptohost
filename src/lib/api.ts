import type { ApiPermission, NetworkProfile, SandboxState } from '../types/evm';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export async function fetchSandboxState(): Promise<SandboxState> {
  return requestJson<SandboxState>('/api/state');
}

export async function createApiKey(payload: {
  label: string;
  network: NetworkProfile;
  permissions: ApiPermission[];
}) {
  return requestJson<{ key: SandboxState['apiKeys'][0]; state: SandboxState }>('/api/keys', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function rotateSecretKey(id: string) {
  return requestJson<{ key: SandboxState['apiKeys'][0]; state: SandboxState }>(`/api/keys/${id}/rotate`, {
    method: 'POST',
  });
}

export async function toggleRevokeApiKey(id: string) {
  return requestJson<{ key: SandboxState['apiKeys'][0]; state: SandboxState }>(`/api/keys/${id}/revoke`, {
    method: 'POST',
  });
}

export async function deleteApiKey(id: string) {
  return requestJson<{ state: SandboxState }>(`/api/keys/${id}`, {
    method: 'DELETE',
  });
}

export async function createSandboxWallet(payload: { label: string; initialEth?: string }) {
  return requestJson<{ wallet: SandboxState['wallets'][0]; state: SandboxState }>('/api/wallets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function faucetEth(payload: { address: string; amountEth: string; apiKeyId?: string }) {
  return requestJson<{ transaction: SandboxState['transactions'][0]; state: SandboxState }>(
    '/api/wallets/faucet',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function executeTransfer(payload: {
  fromAddress: string;
  toAddress: string;
  amountEth: string;
  gasPriceGwei?: string;
  gasLimit?: string;
  data?: string;
  apiKeyId?: string;
}) {
  return requestJson<{ transaction: SandboxState['transactions'][0]; state: SandboxState }>(
    '/api/evm/transfer',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function executeWithdraw(payload: {
  fromAddress: string;
  toAddress: string;
  amountEth: string;
  gasPriceGwei?: string;
  deductFeeFromAmount?: boolean;
  destinationRail?: string;
  apiKeyId?: string;
}) {
  return requestJson<{ transaction: SandboxState['transactions'][0]; state: SandboxState }>(
    '/api/evm/withdraw',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function mineBlock() {
  return requestJson<{ block: SandboxState['blocks'][0]; state: SandboxState }>('/api/evm/mine', {
    method: 'POST',
  });
}

export async function updateSandboxConfig(payload: {
  autoMine?: boolean;
  baseFeeGwei?: string;
  networkName?: string;
}) {
  return requestJson<{ state: SandboxState }>('/api/evm/config', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function resetSandbox() {
  return requestJson<{ state: SandboxState }>('/api/evm/reset', {
    method: 'POST',
  });
}

export async function executeJsonRpc(method: string, params: unknown[]) {
  return requestJson<{ jsonrpc: string; id: number; result?: unknown; error?: { code: number; message: string } }>(
    '/api/rpc',
    {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
    }
  );
}

export async function signHmacSha256Hex(secretKey: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secretKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function executeSignedV1Request(params: {
  endpoint: '/api/v1/balance' | '/api/v1/transfer' | '/api/v1/withdraw';
  apiKey: string;
  secretKey: string;
  body: Record<string, unknown>;
}) {
  const timestamp = String(Date.now());
  const rawBody = JSON.stringify(params.body);
  // Server express req.path inside /api/v1/* is the full path '/api/v1/...'
  const signingPayload = `${timestamp}.POST.${params.endpoint}.${rawBody}`;
  const signature = await signHmacSha256Hex(params.secretKey, signingPayload);

  const res = await fetch(params.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': params.apiKey,
      'X-API-Timestamp': timestamp,
      'X-API-Signature': signature,
    },
    body: rawBody,
  });

  const data = await res.json();
  return {
    status: res.status,
    ok: res.ok,
    timestamp,
    signature,
    signingPayload,
    data,
  };
}

export function shortenHex(value: string, head = 6, tail = 4): string {
  if (!value || value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
