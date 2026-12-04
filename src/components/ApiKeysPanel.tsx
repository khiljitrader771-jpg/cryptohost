import { useEffect, useState } from 'react';
import {
  Ban,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  createApiKey,
  deleteApiKey,
  executeSignedV1Request,
  formatTimestamp,
  rotateSecretKey,
  shortenHex,
  signHmacSha256Hex,
  toggleRevokeApiKey,
} from '../lib/api';
import type { ApiKeyRecord, ApiPermission, NetworkProfile, SandboxState } from '../types/evm';
import { CopyButton } from './CopyButton';

interface ApiKeysPanelProps {
  state: SandboxState;
  onStateChange: (next: SandboxState) => void;
}

const ALL_PERMISSIONS: { id: ApiPermission; label: string; desc: string }[] = [
  { id: 'read', label: 'Read', desc: 'Query ETH balances & receipts' },
  { id: 'transfer', label: 'Transfer', desc: 'Execute on-chain ETH transfers' },
  { id: 'withdraw', label: 'Withdraw', desc: 'Authorize external ETH withdrawals' },
  { id: 'faucet', label: 'Faucet', desc: 'Mint test ETH to sandbox wallets' },
];

export function ApiKeysPanel({ state, onStateChange }: ApiKeysPanelProps) {
  const [label, setLabel] = useState('');
  const [network, setNetwork] = useState<NetworkProfile>('local-1');
  const [permissions, setPermissions] = useState<ApiPermission[]>(['read', 'transfer', 'withdraw']);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newlyCreated, setNewlyCreated] = useState<ApiKeyRecord | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Live HMAC-SHA256 Tester State
  const [testKeyId, setTestKeyId] = useState(() => state.apiKeys[0]?.id || '');
  const [testEndpoint, setTestEndpoint] = useState<
    '/api/v1/balance' | '/api/v1/transfer' | '/api/v1/withdraw'
  >('/api/v1/balance');
  const [testBodyText, setTestBodyText] = useState(() =>
    JSON.stringify({ address: state.wallets[0]?.address || '' }, null, 2)
  );
  const [computedSig, setComputedSig] = useState<{
    timestamp: string;
    signature: string;
    payload: string;
  } | null>(null);
  const [testLoading, setTestLoading] = useState(false);
  const [testResponse, setTestResponse] = useState<{
    status: number;
    ok: boolean;
    data: unknown;
  } | null>(null);

  const selectedTestKey = state.apiKeys.find((k) => k.id === testKeyId) || state.apiKeys[0];

  useEffect(() => {
    if (testEndpoint === '/api/v1/balance') {
      setTestBodyText(JSON.stringify({ address: state.wallets[0]?.address || '' }, null, 2));
    } else if (testEndpoint === '/api/v1/transfer') {
      setTestBodyText(
        JSON.stringify(
          {
            fromAddress: state.wallets[0]?.address || '',
            toAddress: state.wallets[1]?.address || state.wallets[0]?.address || '',
            amountEth: '0.25',
            gasPriceGwei: state.config.baseFeeGwei,
          },
          null,
          2
        )
      );
    } else {
      setTestBodyText(
        JSON.stringify(
          {
            fromAddress: state.wallets[0]?.address || '',
            toAddress: state.wallets[2]?.address || state.wallets[1]?.address || '',
            amountEth: '0.5',
            destinationRail: 'Ethereum Mainnet Settlement',
            deductFeeFromAmount: false,
          },
          null,
          2
        )
      );
    }
  }, [testEndpoint, state.wallets, state.config.baseFeeGwei]);

  useEffect(() => {
    let active = true;
    async function computePreview() {
      if (!selectedTestKey) return;
      try {
        const parsed = JSON.parse(testBodyText);
        const compact = JSON.stringify(parsed);
        const ts = String(Date.now());
        const payload = `${ts}.POST.${testEndpoint}.${compact}`;
        const sig = await signHmacSha256Hex(selectedTestKey.secretKey, payload);
        if (active) {
          setComputedSig({ timestamp: ts, signature: sig, payload });
        }
      } catch {
        if (active) setComputedSig(null);
      }
    }
    computePreview();
    return () => {
      active = false;
    };
  }, [selectedTestKey, testBodyText, testEndpoint]);

  function togglePermission(perm: ApiPermission) {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  }

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) {
      setError('Provide a descriptive label for this API key.');
      return;
    }
    if (permissions.length === 0) {
      setError('Select at least one permission scope.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await createApiKey({ label: label.trim(), network, permissions });
      onStateChange(res.state);
      setNewlyCreated(res.key);
      setTestKeyId(res.key.id);
      setLabel('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create API key');
    } finally {
      setCreating(false);
    }
  }

  async function handleRotate(id: string) {
    setBusyId(id);
    try {
      const res = await rotateSecretKey(id);
      onStateChange(res.state);
      setNewlyCreated(res.key);
      setRevealedIds((prev) => ({ ...prev, [id]: true }));
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleRevoke(id: string) {
    setBusyId(id);
    try {
      const res = await toggleRevokeApiKey(id);
      onStateChange(res.state);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    try {
      const res = await deleteApiKey(id);
      onStateChange(res.state);
      if (newlyCreated?.id === id) setNewlyCreated(null);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunSignedTest() {
    if (!selectedTestKey) return;
    setTestLoading(true);
    setTestResponse(null);
    try {
      const parsedBody = JSON.parse(testBodyText) as Record<string, unknown>;
      const res = await executeSignedV1Request({
        endpoint: testEndpoint,
        apiKey: selectedTestKey.apiKey,
        secretKey: selectedTestKey.secretKey,
        body: parsedBody,
      });
      setTestResponse({ status: res.status, ok: res.ok, data: res.data });
      if (res.ok && res.data?.state) {
        onStateChange(res.data.state as SandboxState);
      }
    } catch (err) {
      setTestResponse({
        status: 400,
        ok: false,
        data: { error: err instanceof Error ? err.message : 'Invalid JSON body' },
      });
    } finally {
      setTestLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Create API Key + Secret Key Section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
              Create API Key & Secret Key
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Generate cryptographic HMAC-SHA256 credentials for sandbox EVM execution
            </p>
          </div>

          <form onSubmit={handleCreateKey} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Key Label
              </label>
              <input
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Treasury Settlement Service"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Target EVM Network Profile
              </label>
              <select
                value={network}
                onChange={(e) => setNetwork(e.target.value as NetworkProfile)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="local-1">Ethereum Mainnet Sandbox (Chain 1)</option>
                <option value="mainnet-fork">Ethereum Mainnet Fork (Sandbox)</option>
                <option value="sepolia-fork">Sepolia Testnet Fork (Sandbox)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Permission Scopes
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2.5">
                {ALL_PERMISSIONS.map((perm) => {
                  const active = permissions.includes(perm.id);
                  return (
                    <label
                      key={perm.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors ${
                        active
                          ? 'border-indigo-600 bg-indigo-50/50 dark:border-indigo-500 dark:bg-indigo-950/30'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => togglePermission(perm.id)}
                        className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                      />
                      <div>
                        <div className="font-medium text-slate-900 dark:text-white">{perm.label}</div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {perm.desc}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={creating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              {creating ? 'Generating Credentials...' : 'Generate API & Secret Key'}
            </button>
          </form>

          {newlyCreated && (
            <div className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  Credentials Issued: {newlyCreated.label}
                </span>
              </div>
              <div className="mt-3 space-y-2 text-xs">
                <div>
                  <span className="block text-[11px] text-emerald-700 dark:text-emerald-400">
                    API Key (Public Identifier)
                  </span>
                  <div className="mt-1 flex items-center justify-between gap-2 rounded border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-slate-900 dark:border-emerald-900 dark:bg-slate-950 dark:text-slate-100">
                    <span className="truncate">{newlyCreated.apiKey}</span>
                    <CopyButton value={newlyCreated.apiKey} />
                  </div>
                </div>
                <div>
                  <span className="block text-[11px] text-emerald-700 dark:text-emerald-400">
                    Secret Key (HMAC-SHA256 Signing Secret)
                  </span>
                  <div className="mt-1 flex items-center justify-between gap-2 rounded border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-slate-900 dark:border-emerald-900 dark:bg-slate-950 dark:text-slate-100">
                    <span className="truncate">{newlyCreated.secretKey}</span>
                    <CopyButton value={newlyCreated.secretKey} />
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Live HMAC-SHA256 API Playground */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Signed API Request Tester (HMAC-SHA256)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Sign HTTP payloads with your API Key & Secret Key and verify against the live server
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Credential Pair
                </label>
                <select
                  value={selectedTestKey?.id || ''}
                  onChange={(e) => setTestKeyId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {state.apiKeys.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label} ({k.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Signed Endpoint
                </label>
                <select
                  value={testEndpoint}
                  onChange={(e) =>
                    setTestEndpoint(
                      e.target.value as '/api/v1/balance' | '/api/v1/transfer' | '/api/v1/withdraw'
                    )
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="/api/v1/balance">POST /api/v1/balance</option>
                  <option value="/api/v1/transfer">POST /api/v1/transfer</option>
                  <option value="/api/v1/withdraw">POST /api/v1/withdraw</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                JSON Request Body
              </label>
              <textarea
                rows={5}
                value={testBodyText}
                onChange={(e) => setTestBodyText(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {computedSig && selectedTestKey && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span>Computed Request Headers</span>
                  <CopyButton
                    label="Copy cURL"
                    value={`curl -X POST ${window.location.origin}${testEndpoint} \\\n  -H "Content-Type: application/json" \\\n  -H "X-API-Key: ${selectedTestKey.apiKey}" \\\n  -H "X-API-Timestamp: ${computedSig.timestamp}" \\\n  -H "X-API-Signature: ${computedSig.signature}" \\\n  -d '${JSON.stringify(JSON.parse(testBodyText))}'`}
                  />
                </div>
                <div className="mt-2 space-y-1 font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                  <div>X-API-Key: {selectedTestKey.apiKey}</div>
                  <div>X-API-Timestamp: {computedSig.timestamp}</div>
                  <div>X-API-Signature: {computedSig.signature}</div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Signature = HMAC-SHA256(secretKey, timestamp.method.path.body)
              </span>
              <button
                type="button"
                disabled={testLoading || !selectedTestKey}
                onClick={handleRunSignedTest}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-700 whitespace-nowrap shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
                {testLoading ? 'Verifying & Executing...' : 'Send Signed Request'}
              </button>
            </div>

            {testResponse && (
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Server Response</span>
                  <span
                    className={`font-mono font-semibold ${
                      testResponse.ok
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    HTTP {testResponse.status}
                  </span>
                </div>
                <pre className="mt-1.5 max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                  {JSON.stringify(testResponse.data, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Credentials Inventory Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Issued API Keys & Secret Keys
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Reveal secrets for local testing, rotate compromised secret keys, or revoke access
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-6 py-3">Label / Network</th>
                <th className="px-4 py-3">API Key</th>
                <th className="px-4 py-3">Secret Key</th>
                <th className="px-4 py-3">Permissions</th>
                <th className="px-4 py-3 text-right">Requests</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.apiKeys.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No API keys created yet. Generate your first API key and secret key above.
                  </td>
                </tr>
              ) : (
                state.apiKeys.map((k) => {
                  const revealed = Boolean(revealedIds[k.id]);
                  const isBusy = busyId === k.id;
                  return (
                    <tr
                      key={k.id}
                      className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                          <KeyRound className="h-3.5 w-3.5 text-slate-400" />
                          <span>{k.label}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {k.network} · Created {formatTimestamp(k.createdAt)}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-mono text-xs text-slate-800 dark:text-slate-200">
                        <div className="flex items-center gap-1">
                          <span>{shortenHex(k.apiKey, 12, 6)}</span>
                          <CopyButton value={k.apiKey} />
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-mono text-xs text-slate-800 dark:text-slate-200">
                        <div className="flex items-center gap-1">
                          <span>{revealed ? shortenHex(k.secretKey, 12, 6) : k.secretPreview}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedIds((prev) => ({ ...prev, [k.id]: !prev[k.id] }))
                            }
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                            title={revealed ? 'Hide secret key' : 'Reveal secret key'}
                          >
                            {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                          <CopyButton value={k.secretKey} />
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                        {k.permissions.join(' · ')}
                      </td>

                      <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
                        {k.requestCount}
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        {k.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Revoked
                          </span>
                        )}
                      </td>

                      <td className="px-6 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRotate(k.id)}
                            title="Rotate Secret Key"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Rotate
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleRevoke(k.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Ban className="h-3 w-3" />
                            {k.status === 'active' ? 'Revoke' : 'Restore'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(k.id)}
                            title="Delete key"
                            className="inline-flex items-center rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
