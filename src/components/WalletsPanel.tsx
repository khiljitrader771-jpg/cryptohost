import { useState } from 'react';
import { Check, Droplets, Eye, EyeOff, Plus, Wallet } from 'lucide-react';
import { createSandboxWallet, faucetEth, shortenHex } from '../lib/api';
import type { SandboxState } from '../types/evm';
import { CopyButton } from './CopyButton';

interface WalletsPanelProps {
  state: SandboxState;
  selectedWalletId: string;
  onSelectWallet: (id: string) => void;
  onStateChange: (next: SandboxState) => void;
}

export function WalletsPanel({
  state,
  selectedWalletId,
  onSelectWallet,
  onStateChange,
}: WalletsPanelProps) {
  const [label, setLabel] = useState('');
  const [initialEth, setInitialEth] = useState('10');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealedPk, setRevealedPk] = useState<Record<string, boolean>>({});
  const [faucetTarget, setFaucetTarget] = useState<string | null>(null);
  const [faucetCustomAmount, setFaucetCustomAmount] = useState<Record<string, string>>({});

  async function handleCreateWallet(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) {
      setError('Enter a wallet label.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await createSandboxWallet({ label: label.trim(), initialEth });
      onStateChange(res.state);
      onSelectWallet(res.wallet.id);
      setLabel('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create wallet');
    } finally {
      setCreating(false);
    }
  }

  async function handleFaucet(address: string, amountEth: string, walletId: string) {
    setFaucetTarget(walletId);
    setError(null);
    try {
      const res = await faucetEth({ address, amountEth });
      onStateChange(res.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Faucet minting failed');
    } finally {
      setFaucetTarget(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Create Wallet Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
          <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
            Sandbox EVM Wallets & ETH Faucet
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Generate secp256k1 Ethereum keypairs with EIP-55 checksummed addresses and instant test ETH funding
          </p>
        </div>

        <form onSubmit={handleCreateWallet} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-6">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Account Label
            </label>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Liquidity Pool Staging Wallet"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Initial Sandbox ETH
            </label>
            <input
              type="number"
              step="any"
              min="0"
              value={initialEth}
              onChange={(e) => setInitialEth(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-end sm:col-span-3">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              {creating ? 'Generating...' : 'Create EVM Wallet'}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}
      </section>

      {/* Wallets Table / Directory */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Active EVM Accounts ({state.wallets.length})
          </h2>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {state.wallets.map((w) => {
            const isSelected = w.id === selectedWalletId;
            const pkVisible = Boolean(revealedPk[w.id]);
            const customAmt = faucetCustomAmount[w.id] ?? '25';
            const isFaucetBusy = faucetTarget === w.id;

            return (
              <div
                key={w.id}
                className="flex flex-col gap-4 p-6 transition-colors hover:bg-slate-50/70 lg:flex-row lg:items-center lg:justify-between dark:hover:bg-slate-800/30"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <Wallet className="h-4 w-4 text-slate-400" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {w.label}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {w.role} · Nonce {w.nonce}
                    </span>
                    {isSelected ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                        <Check className="h-3.5 w-3.5" />
                        Active Sender
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectWallet(w.id)}
                        className="text-xs font-medium text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
                      >
                        Set Active
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500 dark:text-slate-400">Address:</span>
                      <code className="font-mono text-slate-800 dark:text-slate-200">{w.address}</code>
                      <CopyButton value={w.address} />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500 dark:text-slate-400">Private Key:</span>
                      <code className="font-mono text-slate-700 dark:text-slate-300">
                        {pkVisible ? w.privateKey : shortenHex(w.privateKey, 10, 6).replace('...', '••••••••')}
                      </code>
                      <button
                        type="button"
                        onClick={() => setRevealedPk((prev) => ({ ...prev, [w.id]: !prev[w.id] }))}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        title={pkVisible ? 'Hide private key' : 'Reveal private key'}
                      >
                        {pkVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                      <CopyButton value={w.privateKey} />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 lg:shrink-0">
                  <div className="text-left lg:text-right">
                    <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-white">
                      {w.balanceEth} ETH
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {w.balanceWei} wei
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {['5', '10', '50'].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        disabled={isFaucetBusy}
                        onClick={() => handleFaucet(w.address, amt, w.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Droplets className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                        +{amt}
                      </button>
                    ))}
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0.1"
                        max="1000"
                        step="any"
                        value={customAmt}
                        onChange={(e) =>
                          setFaucetCustomAmount((prev) => ({ ...prev, [w.id]: e.target.value }))
                        }
                        className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        disabled={isFaucetBusy}
                        onClick={() => handleFaucet(w.address, customAmt, w.id)}
                        className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-700 whitespace-nowrap"
                      >
                        Mint
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
