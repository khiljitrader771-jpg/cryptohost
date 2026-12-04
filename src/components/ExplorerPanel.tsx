import { useState } from 'react';
import { Blocks, Hammer, Play, RotateCcw, Search, Terminal } from 'lucide-react';
import {
  executeJsonRpc,
  formatTimestamp,
  mineBlock,
  resetSandbox,
  shortenHex,
  updateSandboxConfig,
} from '../lib/api';
import type { EvmBlock, EvmTransaction, SandboxState } from '../types/evm';
import { CopyButton } from './CopyButton';

interface ExplorerPanelProps {
  state: SandboxState;
  onStateChange: (next: SandboxState) => void;
}

const RPC_PRESETS: { method: string; label: string; makeParams: (state: SandboxState) => unknown[] }[] = [
  { method: 'eth_blockNumber', label: 'eth_blockNumber', makeParams: () => [] },
  { method: 'eth_chainId', label: 'eth_chainId', makeParams: () => [] },
  { method: 'eth_gasPrice', label: 'eth_gasPrice', makeParams: () => [] },
  { method: 'eth_accounts', label: 'eth_accounts', makeParams: () => [] },
  {
    method: 'eth_getBalance',
    label: 'eth_getBalance',
    makeParams: (s) => [s.wallets[0]?.address || '0x0000000000000000000000000000000000000000', 'latest'],
  },
  { method: 'eth_getBlockByNumber', label: 'eth_getBlockByNumber', makeParams: () => ['latest', false] },
  { method: 'evm_mine', label: 'evm_mine', makeParams: () => [] },
];

export function ExplorerPanel({ state, onStateChange }: ExplorerPanelProps) {
  const [mining, setMining] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [baseFeeInput, setBaseFeeInput] = useState(state.config.baseFeeGwei);
  const [searchTerm, setSearchTerm] = useState('');
  const [inspectedBlock, setInspectedBlock] = useState<EvmBlock | null>(null);
  const [inspectedTx, setInspectedTx] = useState<EvmTransaction | null>(null);

  // JSON-RPC Playground
  const [rpcMethod, setRpcMethod] = useState('eth_getBalance');
  const [rpcParamsText, setRpcParamsText] = useState(() =>
    JSON.stringify([state.wallets[0]?.address || '', 'latest'], null, 2)
  );
  const [rpcLoading, setRpcLoading] = useState(false);
  const [rpcOutput, setRpcOutput] = useState<string | null>(null);

  async function handleToggleAutoMine() {
    const res = await updateSandboxConfig({ autoMine: !state.config.autoMine });
    onStateChange(res.state);
  }

  async function handleUpdateBaseFee(e: React.FormEvent) {
    e.preventDefault();
    const res = await updateSandboxConfig({ baseFeeGwei: baseFeeInput });
    onStateChange(res.state);
  }

  async function handleMine() {
    setMining(true);
    try {
      const res = await mineBlock();
      onStateChange(res.state);
    } finally {
      setMining(false);
    }
  }

  async function handleReset() {
    const res = await resetSandbox();
    onStateChange(res.state);
    setConfirmReset(false);
    setInspectedBlock(null);
    setInspectedTx(null);
  }

  async function handleRunRpc() {
    setRpcLoading(true);
    try {
      const parsed = JSON.parse(rpcParamsText || '[]');
      const res = await executeJsonRpc(rpcMethod, Array.isArray(parsed) ? parsed : []);
      setRpcOutput(JSON.stringify(res, null, 2));
      if (rpcMethod === 'evm_mine' || rpcMethod === 'eth_sendTransaction') {
        const refreshed = await fetch('/api/state').then((r) => r.json());
        onStateChange(refreshed);
      }
    } catch (err) {
      setRpcOutput(
        JSON.stringify({ error: err instanceof Error ? err.message : 'Invalid JSON params' }, null, 2)
      );
    } finally {
      setRpcLoading(false);
    }
  }

  const filteredTxs = state.transactions.filter((tx) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      tx.hash.toLowerCase().includes(q) ||
      tx.from.toLowerCase().includes(q) ||
      tx.to.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8">
      {/* Sandbox Node Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
              Sandbox EVM Node & Block Explorer
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {state.config.networkName} · Chain ID {state.config.chainId} · {state.blocks.length} blocks mined
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleToggleAutoMine}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <span>Auto-Mine:</span>
              <span
                className={
                  state.config.autoMine
                    ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                    : 'font-semibold text-amber-600 dark:text-amber-400'
                }
              >
                {state.config.autoMine ? 'On' : 'Manual'}
              </span>
            </button>

            <form onSubmit={handleUpdateBaseFee} className="flex items-center gap-1.5">
              <input
                type="number"
                min="1"
                step="1"
                value={baseFeeInput}
                onChange={(e) => setBaseFeeInput(e.target.value)}
                className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Set Gwei
              </button>
            </form>

            <button
              type="button"
              disabled={mining}
              onClick={handleMine}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Hammer className="h-3.5 w-3.5" />
              {mining ? 'Mining...' : `Mine Block (${state.mempool.length} pending)`}
            </button>

            {confirmReset ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleReset}
                  className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-700 whitespace-nowrap"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Chain
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Pending Mempool (shown if items exist) */}
      {state.mempool.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/50 p-6 dark:border-amber-900/60 dark:bg-amber-950/20">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Pending Mempool ({state.mempool.length})
              </h2>
              <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                Auto-mining is disabled. Click Mine Block above to confirm these transactions on-chain.
              </p>
            </div>
          </div>
          <div className="mt-3 divide-y divide-amber-200/70 dark:divide-amber-900/50">
            {state.mempool.map((tx) => (
              <div key={tx.hash} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                <span className="font-mono text-amber-900 dark:text-amber-200">
                  {shortenHex(tx.hash, 12, 8)}
                </span>
                <span className="font-mono text-amber-800 dark:text-amber-300">
                  {shortenHex(tx.from, 6, 4)} → {shortenHex(tx.to, 6, 4)}
                </span>
                <span className="font-mono font-semibold text-amber-900 tabular-nums dark:text-amber-100">
                  {tx.valueEth} ETH
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Blocks & JSON-RPC Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Blocks Table */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Blocks className="h-4 w-4 text-slate-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                EVM Blocks
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Click row to inspect</span>
          </div>

          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-6 py-3">Height</th>
                  <th className="px-4 py-3">Block Hash</th>
                  <th className="px-4 py-3 text-right">Txs</th>
                  <th className="px-6 py-3 text-right">Gas Used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.blocks.map((blk) => (
                  <tr
                    key={blk.number}
                    onClick={() => {
                      setInspectedBlock(blk);
                      setInspectedTx(null);
                    }}
                    className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-6 py-3 font-mono text-xs font-semibold text-indigo-600 tabular-nums dark:text-indigo-400">
                      #{blk.number}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                      {shortenHex(blk.hash, 10, 8)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 tabular-nums dark:text-white">
                      {blk.txCount}
                    </td>
                    <td className="px-6 py-3 text-right font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {Number(blk.gasUsed).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* JSON-RPC 2.0 Console */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-slate-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Ethereum JSON-RPC 2.0 Console
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">POST /api/rpc</span>
          </div>

          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {RPC_PRESETS.map((preset) => (
                <button
                  key={preset.method}
                  type="button"
                  onClick={() => {
                    setRpcMethod(preset.method);
                    setRpcParamsText(JSON.stringify(preset.makeParams(state), null, 2));
                  }}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    rpcMethod === preset.method
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/40 dark:text-indigo-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Method
                </label>
                <input
                  type="text"
                  value={rpcMethod}
                  onChange={(e) => setRpcMethod(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Params (JSON Array)
                </label>
                <input
                  type="text"
                  value={rpcParamsText.replace(/\s+/g, ' ')}
                  onChange={(e) => setRpcParamsText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={rpcLoading}
                onClick={handleRunRpc}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-700 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                {rpcLoading ? 'Calling RPC...' : 'Execute RPC Call'}
              </button>
            </div>

            {rpcOutput && (
              <pre className="max-h-36 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                {rpcOutput}
              </pre>
            )}
          </div>
        </section>
      </div>

      {/* Inspector Drawer / Inline Panel */}
      {(inspectedBlock || inspectedTx) && (
        <section className="rounded-xl border border-indigo-200 bg-white p-6 dark:border-indigo-900/60 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {inspectedBlock
                ? `Block #${inspectedBlock.number} Inspector`
                : `Transaction ${shortenHex(inspectedTx?.hash || '', 12, 8)}`}
            </h3>
            <button
              type="button"
              onClick={() => {
                setInspectedBlock(null);
                setInspectedTx(null);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Close
            </button>
          </div>
          <pre className="mt-3 max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
            {JSON.stringify(inspectedBlock ?? inspectedTx, null, 2)}
          </pre>
        </section>
      )}

      {/* Full Transaction Ledger */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              On-Chain Transaction Ledger
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Click any transaction row to inspect full cryptographic receipt and raw RLP payload
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search tx hash or 0x address..."
              className="w-64 rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-6 py-3">Tx Hash</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">From</th>
                <th className="px-4 py-3">To</th>
                <th className="px-4 py-3 text-right">Value</th>
                <th className="px-4 py-3 text-right">Block</th>
                <th className="px-6 py-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTxs.map((tx) => (
                <tr
                  key={tx.hash}
                  onClick={() => {
                    setInspectedTx(tx);
                    setInspectedBlock(null);
                  }}
                  className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <td className="px-6 py-3 font-mono text-xs text-indigo-600 dark:text-indigo-400">
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <span
                        onClick={() => {
                          setInspectedTx(tx);
                          setInspectedBlock(null);
                        }}
                      >
                        {shortenHex(tx.hash, 10, 6)}
                      </span>
                      <CopyButton value={tx.hash} />
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium capitalize text-slate-800 dark:text-slate-200">
                    {tx.type.replace('_', ' ')}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                    {shortenHex(tx.from, 6, 4)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                    {shortenHex(tx.to, 6, 4)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-900 tabular-nums dark:text-white">
                    {tx.valueEth} ETH
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
                    {tx.blockNumber !== null ? `#${tx.blockNumber}` : 'Pending'}
                  </td>
                  <td className="px-6 py-3 text-right text-xs text-slate-500 tabular-nums dark:text-slate-400 whitespace-nowrap">
                    {formatTimestamp(tx.timestamp)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
