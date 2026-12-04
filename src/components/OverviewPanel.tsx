import { useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, Droplets, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { ethers } from 'ethers';
import { executeTransfer, executeWithdraw, faucetEth, formatTimestamp, shortenHex } from '../lib/api';
import type { EvmTransaction, SandboxState } from '../types/evm';
import { CopyButton } from './CopyButton';

interface OverviewPanelProps {
  state: SandboxState;
  selectedWalletId: string;
  onSelectWallet: (id: string) => void;
  onStateChange: (next: SandboxState) => void;
  onNavigate: (tab: 'overview' | 'transfer' | 'keys' | 'explorer' | 'wallets') => void;
}

export function OverviewPanel({
  state,
  selectedWalletId,
  onSelectWallet,
  onStateChange,
  onNavigate,
}: OverviewPanelProps) {
  const [actionMode, setActionMode] = useState<'transfer' | 'withdraw'>('transfer');
  const [toAddress, setToAddress] = useState(
    () => state.wallets.find((w) => w.id !== selectedWalletId)?.address || ''
  );
  const [amountEth, setAmountEth] = useState('1.0');
  const [rail, setRail] = useState('Ethereum Mainnet Settlement');
  const [selectedKeyId, setSelectedKeyId] = useState(
    () => state.apiKeys.find((k) => k.status === 'active')?.id || ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [faucetLoadingId, setFaucetLoadingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string; tx?: EvmTransaction } | null>(
    null
  );
  const [revealedSecretId, setRevealedSecretId] = useState<string | null>(null);

  const selectedWallet = state.wallets.find((w) => w.id === selectedWalletId) || state.wallets[0];
  const latestBlock = state.blocks[0];
  const activeKeys = state.apiKeys.filter((k) => k.status === 'active');

  const totalWei = state.wallets.reduce((acc, w) => acc + BigInt(w.balanceWei), 0n);
  const totalEthFormatted = Number(ethers.formatEther(totalWei)).toLocaleString(undefined, {
    maximumFractionDigits: 4,
  });

  async function handleQuickSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedWallet) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const result =
        actionMode === 'transfer'
          ? await executeTransfer({
              fromAddress: selectedWallet.address,
              toAddress,
              amountEth,
              gasPriceGwei: state.config.baseFeeGwei,
              apiKeyId: selectedKeyId || undefined,
            })
          : await executeWithdraw({
              fromAddress: selectedWallet.address,
              toAddress,
              amountEth,
              gasPriceGwei: state.config.baseFeeGwei,
              destinationRail: rail,
              apiKeyId: selectedKeyId || undefined,
            });
      onStateChange(result.state);
      setFeedback({
        type: 'success',
        message:
          actionMode === 'transfer'
            ? `Transferred ${result.transaction.valueEth} ETH`
            : `Withdrew ${result.transaction.valueEth} ETH via ${rail}`,
        tx: result.transaction,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Transaction failed',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickFaucet(address: string, walletId: string) {
    setFaucetLoadingId(walletId);
    setFeedback(null);
    try {
      const res = await faucetEth({ address, amountEth: '10', apiKeyId: selectedKeyId || undefined });
      onStateChange(res.state);
      setFeedback({
        type: 'success',
        message: 'Airdropped 10.0 ETH from sandbox faucet.',
        tx: res.transaction,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Faucet failed',
      });
    } finally {
      setFaucetLoadingId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Metric Strip */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Selected Wallet Balance
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {selectedWallet ? selectedWallet.balanceEth : '0.0'}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">ETH</span>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">{selectedWallet?.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Nonce {selectedWallet?.nonce ?? 0}</span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Sandbox Liquidity
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {totalEthFormatted}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">ETH</span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{state.wallets.length} sandbox accounts</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">Chain {state.config.chainId}</span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            EVM Block Height
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white">
              #{latestBlock?.number ?? 0}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {state.config.baseFeeGwei} Gwei base
            </span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{state.config.autoMine ? 'Auto-mining enabled' : 'Manual mining'}</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{state.mempool.length} pending</span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            API & Secret Credentials
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {activeKeys.length}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">active keys</span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span>HMAC-SHA256</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{state.transactions.length} total txs</span>
          </div>
        </div>
      </section>

      {/* Main Split: Quick Transfer/Withdraw & Key/Wallet Panel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Quick Transfer & Withdraw */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Ethereum Transfer & Withdraw
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Sign and broadcast secp256k1 EVM transactions on Chain {state.config.chainId}
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setActionMode('transfer')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  actionMode === 'transfer'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Transfer
              </button>
              <button
                type="button"
                onClick={() => setActionMode('withdraw')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  actionMode === 'withdraw'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                Withdraw
              </button>
            </div>
          </div>

          <form onSubmit={handleQuickSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Source Sandbox Wallet
                </label>
                <select
                  value={selectedWallet?.id || ''}
                  onChange={(e) => onSelectWallet(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {state.wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label} ({w.balanceEth} ETH)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Authorize with API Key
                </label>
                <select
                  value={selectedKeyId}
                  onChange={(e) => setSelectedKeyId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="">Direct Wallet Signature (No API Key)</option>
                  {activeKeys.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label} ({shortenHex(k.apiKey, 9, 4)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {actionMode === 'withdraw' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Withdrawal Settlement Rail
                </label>
                <select
                  value={rail}
                  onChange={(e) => setRail(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="Ethereum Mainnet Settlement">Ethereum Mainnet Settlement</option>
                  <option value="Sepolia Testnet Bridge">Sepolia Testnet Bridge</option>
                  <option value="External Custody (L1)">External Custody (L1)</option>
                  <option value="Direct On-Chain Withdrawal">Direct On-Chain Withdrawal</option>
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {actionMode === 'transfer' ? 'Recipient Ethereum Address' : 'External Withdrawal Address'}
                </label>
                <div className="flex items-center gap-2">
                  {state.wallets
                    .filter((w) => w.id !== selectedWallet?.id)
                    .slice(0, 2)
                    .map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setToAddress(w.address)}
                        className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 whitespace-nowrap"
                      >
                        Use {w.label.split(' ')[0]}
                      </button>
                    ))}
                </div>
              </div>
              <input
                type="text"
                required
                value={toAddress}
                onChange={(e) => setToAddress(e.target.value)}
                placeholder="0x742d35Cc6634C0532925a3b844Bc454e4438f44e"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Amount (ETH)
                  </label>
                  <div className="flex items-center gap-2 text-xs">
                    {['0.5', '2.0', '5.0'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAmountEth(preset)}
                        className="font-mono text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  step="any"
                  min="0.000001"
                  required
                  value={amountEth}
                  onChange={(e) => setAmountEth(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-col justify-end">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span>Estimated Gas Fee</span>
                    <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {(21000 * Number(state.config.baseFeeGwei) * 1e-9).toFixed(6)} ETH
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span>Available Balance</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                      {selectedWallet?.balanceEth} ETH
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  feedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-medium">
                  <span>{feedback.message}</span>
                  {feedback.tx && (
                    <span className="font-mono">Tx {shortenHex(feedback.tx.hash, 8, 6)}</span>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('transfer')}
                className="text-xs font-medium text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-white"
              >
                Open advanced gas & calldata controls
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {submitting
                  ? 'Executing on EVM...'
                  : actionMode === 'transfer'
                    ? 'Send ETH Transfer'
                    : 'Confirm ETH Withdrawal'}
              </button>
            </div>
          </form>
        </section>

        {/* Right Column: API Key Summary & Wallets */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-6">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Active API & Secret Keys
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('keys')}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 whitespace-nowrap"
                >
                  Manage Keys
                </button>
              </div>
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {state.apiKeys.slice(0, 2).map((key) => {
                  const isRevealed = revealedSecretId === key.id;
                  return (
                    <div key={key.id} className="py-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <KeyRound className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate text-sm font-medium text-slate-900 dark:text-white">
                            {key.label}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            key.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {key.status === 'active' ? 'Active' : 'Revoked'}
                        </span>
                      </div>

                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-500 dark:text-slate-400">API Key</span>
                          <div className="flex items-center gap-1">
                            <code className="font-mono text-slate-800 dark:text-slate-200">
                              {shortenHex(key.apiKey, 12, 6)}
                            </code>
                            <CopyButton value={key.apiKey} />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-500 dark:text-slate-400">Secret Key</span>
                          <div className="flex items-center gap-1">
                            <code className="font-mono text-slate-800 dark:text-slate-200">
                              {isRevealed ? shortenHex(key.secretKey, 12, 6) : key.secretPreview}
                            </code>
                            <button
                              type="button"
                              onClick={() => setRevealedSecretId(isRevealed ? null : key.id)}
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                              title={isRevealed ? 'Hide secret' : 'Reveal secret'}
                            >
                              {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                            <CopyButton value={key.secretKey} />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Sandbox EVM Wallets
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('wallets')}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 whitespace-nowrap"
                >
                  All Wallets
                </button>
              </div>
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {state.wallets.slice(0, 3).map((wallet) => (
                  <div key={wallet.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-white">
                        {wallet.label}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                        <span>{shortenHex(wallet.address, 8, 6)}</span>
                        <CopyButton value={wallet.address} />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                        {wallet.balanceEth} ETH
                      </span>
                      <button
                        type="button"
                        disabled={faucetLoadingId === wallet.id}
                        onClick={() => handleQuickFaucet(wallet.address, wallet.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                        title="Mint +10 test ETH"
                      >
                        <Droplets className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                        +10
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Recent Transactions Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recent EVM Transactions
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Latest transfers, withdrawals, and faucet credits executed in the sandbox
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('explorer')}
            className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 whitespace-nowrap"
          >
            View Explorer
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-6 py-3">Tx Hash</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">From / To</th>
                <th className="px-4 py-3 text-right">Amount (ETH)</th>
                <th className="px-4 py-3 text-right">Gas Fee</th>
                <th className="px-4 py-3 text-right">Block</th>
                <th className="px-6 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.transactions.slice(0, 6).map((tx) => (
                <tr
                  key={tx.hash}
                  className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <td className="px-6 py-3 font-mono text-xs text-slate-800 dark:text-slate-200">
                    <div className="flex items-center gap-1">
                      <span>{shortenHex(tx.hash, 10, 6)}</span>
                      <CopyButton value={tx.hash} />
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium capitalize text-slate-700 dark:text-slate-300">
                    {tx.type.replace('_', ' ')}
                    {tx.destinationRail ? (
                      <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        {tx.destinationRail}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                    <span>{shortenHex(tx.from, 6, 4)}</span>
                    <span className="mx-1.5 text-slate-400">→</span>
                    <span>{shortenHex(tx.to, 6, 4)}</span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-900 tabular-nums dark:text-white">
                    {tx.valueEth} ETH
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {tx.feeEth}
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
