import { useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, CheckCircle2, Search, ShieldCheck, XCircle } from 'lucide-react';
import { ethers } from 'ethers';
import { executeTransfer, executeWithdraw, formatTimestamp, shortenHex } from '../lib/api';
import type { EvmTransaction, SandboxState } from '../types/evm';
import { CopyButton } from './CopyButton';

interface TransferWithdrawPanelProps {
  state: SandboxState;
  selectedWalletId: string;
  onSelectWallet: (id: string) => void;
  onStateChange: (next: SandboxState) => void;
}

export function TransferWithdrawPanel({
  state,
  selectedWalletId,
  onSelectWallet,
  onStateChange,
}: TransferWithdrawPanelProps) {
  const [mode, setMode] = useState<'transfer' | 'withdraw'>('transfer');
  const [toAddress, setToAddress] = useState(
    () => state.wallets.find((w) => w.id !== selectedWalletId)?.address || ''
  );
  const [amountEth, setAmountEth] = useState('1.5');
  const [gasPriceGwei, setGasPriceGwei] = useState(state.config.baseFeeGwei || '15');
  const [gasLimit, setGasLimit] = useState('21000');
  const [calldata, setCalldata] = useState('0x');
  const [deductFeeFromAmount, setDeductFeeFromAmount] = useState(false);
  const [destinationRail, setDestinationRail] = useState('Ethereum Mainnet Settlement');
  const [apiKeyId, setApiKeyId] = useState(
    () => state.apiKeys.find((k) => k.status === 'active')?.id || ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<EvmTransaction | null>(
    () => state.transactions[0] || null
  );

  // History filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'transfer' | 'withdraw' | 'faucet'>('all');

  const senderWallet = state.wallets.find((w) => w.id === selectedWalletId) || state.wallets[0];
  const activeKeys = state.apiKeys.filter((k) => k.status === 'active');

  const feePreview = useMemo(() => {
    try {
      const gLimit = BigInt(gasLimit || '21000');
      const gPriceWei = ethers.parseUnits(gasPriceGwei || '12', 'gwei');
      const gasUsedEstimate = calldata.trim().length > 2 ? (gLimit < 32000n ? gLimit : 32000n) : 21000n;
      const feeWei = gasUsedEstimate * gPriceWei;
      const amountWei = amountEth && Number(amountEth) > 0 ? ethers.parseEther(amountEth) : 0n;
      const netWei =
        mode === 'withdraw' && deductFeeFromAmount
          ? amountWei > feeWei
            ? amountWei - feeWei
            : 0n
          : amountWei;
      const debitWei = mode === 'withdraw' && deductFeeFromAmount ? amountWei : amountWei + feeWei;
      return {
        feeEth: ethers.formatEther(feeWei),
        netEth: ethers.formatEther(netWei),
        debitEth: ethers.formatEther(debitWei),
        sufficient: senderWallet ? BigInt(senderWallet.balanceWei) >= debitWei : false,
      };
    } catch {
      return { feeEth: '0.0', netEth: '0.0', debitEth: '0.0', sufficient: false };
    }
  }, [amountEth, calldata, deductFeeFromAmount, gasLimit, gasPriceGwei, mode, senderWallet]);

  function applyPercent(pct: number) {
    if (!senderWallet) return;
    try {
      const balWei = BigInt(senderWallet.balanceWei);
      const gLimit = BigInt(gasLimit || '21000');
      const gPriceWei = ethers.parseUnits(gasPriceGwei || '12', 'gwei');
      const feeWei = gLimit * gPriceWei;
      const spendable = balWei > feeWei ? balWei - feeWei : 0n;
      const portion = (spendable * BigInt(pct)) / 100n;
      setAmountEth(ethers.formatEther(portion));
    } catch {
      // Ignore invalid gas parse
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!senderWallet) return;
    setSubmitting(true);
    setError(null);
    try {
      const result =
        mode === 'transfer'
          ? await executeTransfer({
              fromAddress: senderWallet.address,
              toAddress,
              amountEth,
              gasPriceGwei,
              gasLimit,
              data: calldata,
              apiKeyId: apiKeyId || undefined,
            })
          : await executeWithdraw({
              fromAddress: senderWallet.address,
              toAddress,
              amountEth,
              gasPriceGwei,
              deductFeeFromAmount,
              destinationRail,
              apiKeyId: apiKeyId || undefined,
            });
      onStateChange(result.state);
      setLastReceipt(result.transaction);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Execution failed');
    } finally {
      setSubmitting(false);
    }
  }

  const filteredTxs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.transactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (!q) return true;
      return (
        tx.hash.toLowerCase().includes(q) ||
        tx.from.toLowerCase().includes(q) ||
        tx.to.toLowerCase().includes(q) ||
        (tx.destinationRail || '').toLowerCase().includes(q)
      );
    });
  }, [searchQuery, state.transactions, typeFilter]);

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Transfer / Withdraw Execution Form */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
                {mode === 'transfer' ? 'Transfer Ethereum (ETH)' : 'Withdraw Ethereum (ETH)'}
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {mode === 'transfer'
                  ? 'Move ETH between sandbox accounts or any EIP-55 address with custom gas and calldata'
                  : 'Settle and withdraw ETH to an external address with optional fee deduction and API signing'}
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('transfer');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'transfer'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Transfer ETH
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('withdraw');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'withdraw'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                Withdraw ETH
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  From Sandbox Wallet
                </label>
                <select
                  value={senderWallet?.id || ''}
                  onChange={(e) => onSelectWallet(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {state.wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label} — {w.balanceEth} ETH
                    </option>
                  ))}
                </select>
                {senderWallet && (
                  <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {shortenHex(senderWallet.address, 10, 8)} · Nonce {senderWallet.nonce}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  API Key Authorization (HMAC Audit)
                </label>
                <select
                  value={apiKeyId}
                  onChange={(e) => setApiKeyId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="">None (Direct Private Key Sign)</option>
                  {activeKeys.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label} ({k.permissions.join(', ')})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {apiKeyId
                    ? 'Verifies key permission & logs HMAC-SHA256 signature'
                    : 'Signed directly by wallet secp256k1 key'}
                </p>
              </div>
            </div>

            {mode === 'withdraw' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Settlement Rail
                </label>
                <select
                  value={destinationRail}
                  onChange={(e) => setDestinationRail(e.target.value)}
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {mode === 'transfer' ? 'Recipient 0x Address' : 'External Withdrawal 0x Address'}
                </label>
                <div className="flex items-center gap-2">
                  {state.wallets
                    .filter((w) => w.id !== senderWallet?.id)
                    .map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setToAddress(w.address)}
                        className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 whitespace-nowrap"
                      >
                        {w.label.split(' ')[0]}
                      </button>
                    ))}
                </div>
              </div>
              <input
                type="text"
                required
                value={toAddress}
                onChange={(e) => setToAddress(e.target.value)}
                placeholder="0x..."
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Amount (ETH)
                </label>
                <div className="flex items-center gap-2">
                  {[25, 50, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyPercent(pct)}
                      className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      {pct === 100 ? 'Max' : `${pct}%`}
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

            {/* Gas Controls */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Gas Price (Gwei)
                  </label>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    {[
                      { label: 'Std', val: '12' },
                      { label: 'Fast', val: '22' },
                      { label: 'Max', val: '40' },
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setGasPriceGwei(p.val)}
                        className="text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  step="any"
                  min="1"
                  value={gasPriceGwei}
                  onChange={(e) => setGasPriceGwei(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Gas Limit
                </label>
                <input
                  type="number"
                  min="21000"
                  step="1000"
                  value={gasLimit}
                  onChange={(e) => setGasLimit(e.target.value)}
                  disabled={mode === 'withdraw'}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums disabled:bg-slate-50 disabled:text-slate-500 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
                />
              </div>

              {mode === 'transfer' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Hex Calldata
                  </label>
                  <input
                    type="text"
                    value={calldata}
                    onChange={(e) => setCalldata(e.target.value)}
                    placeholder="0x"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              ) : (
                <div className="flex items-end pb-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={deductFeeFromAmount}
                      onChange={(e) => setDeductFeeFromAmount(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                    />
                    <span>Deduct gas from withdrawal</span>
                  </label>
                </div>
              )}
            </div>

            {/* Transaction Cost Summary */}
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center justify-between pb-2">
                <span className="text-slate-500 dark:text-slate-400">Net ETH Delivered</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums dark:text-white">
                  {feePreview.netEth} ETH
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500 dark:text-slate-400">Estimated Network Gas Fee</span>
                <span className="font-mono text-slate-700 tabular-nums dark:text-slate-300">
                  {feePreview.feeEth} ETH
                </span>
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="font-medium text-slate-700 dark:text-slate-300">Total Wallet Debit</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    feePreview.sufficient
                      ? 'text-slate-900 dark:text-white'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {feePreview.debitEth} ETH
                  {!feePreview.sufficient ? ' (Insufficient)' : ''}
                </span>
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                <XCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={submitting || !feePreview.sufficient}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {submitting
                  ? 'Signing & Broadcasting...'
                  : mode === 'transfer'
                    ? 'Sign & Execute Transfer'
                    : 'Authorize & Withdraw ETH'}
              </button>
            </div>
          </form>
        </section>

        {/* Signed EVM Receipt & Execution Trace */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Latest EVM Execution Receipt
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Cryptographic secp256k1 signature and on-chain receipt
            </p>
          </div>

          {lastReceipt ? (
            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Execution Status</span>
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    lastReceipt.status === 'confirmed'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {lastReceipt.status === 'confirmed'
                    ? `Confirmed in Block #${lastReceipt.blockNumber}`
                    : 'Pending in Mempool'}
                </span>
              </div>

              <div className="divide-y divide-slate-100 border-y border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 dark:text-slate-400">Tx Hash</span>
                  <div className="flex items-center gap-1 font-mono text-slate-900 dark:text-slate-100">
                    <span>{shortenHex(lastReceipt.hash, 10, 8)}</span>
                    <CopyButton value={lastReceipt.hash} />
                  </div>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 dark:text-slate-400">Operation Type</span>
                  <span className="font-medium capitalize text-slate-900 dark:text-white">
                    {lastReceipt.type.replace('_', ' ')}
                    {lastReceipt.destinationRail ? ` · ${lastReceipt.destinationRail}` : ''}
                  </span>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 dark:text-slate-400">From</span>
                  <div className="flex items-center gap-1 font-mono text-slate-800 dark:text-slate-200">
                    <span>{shortenHex(lastReceipt.from, 8, 6)}</span>
                    <CopyButton value={lastReceipt.from} />
                  </div>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 dark:text-slate-400">To</span>
                  <div className="flex items-center gap-1 font-mono text-slate-800 dark:text-slate-200">
                    <span>{shortenHex(lastReceipt.to, 8, 6)}</span>
                    <CopyButton value={lastReceipt.to} />
                  </div>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 dark:text-slate-400">Value Transferred</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                    {lastReceipt.valueEth} ETH
                  </span>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 dark:text-slate-400">Gas Used / Price</span>
                  <span className="font-mono text-slate-700 tabular-nums dark:text-slate-300">
                    {lastReceipt.gasUsed} · {lastReceipt.gasPriceGwei} Gwei ({lastReceipt.feeEth} ETH)
                  </span>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 dark:text-slate-400">Sender Nonce</span>
                  <span className="font-mono text-slate-700 tabular-nums dark:text-slate-300">
                    {lastReceipt.nonce}
                  </span>
                </div>
              </div>

              {lastReceipt.authorizedByApiKey && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>HMAC-SHA256 API Authorization</span>
                  </div>
                  <div className="mt-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-400 break-all">
                    Key: {lastReceipt.authorizedByApiKey}
                  </div>
                  {lastReceipt.hmacSignature && (
                    <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                      Sig: {shortenHex(lastReceipt.hmacSignature, 16, 12)}
                    </div>
                  )}
                </div>
              )}

              {lastReceipt.rawSignedTx && (
                <div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span>Raw Signed EVM Payload</span>
                    <CopyButton value={lastReceipt.rawSignedTx} label="Copy RLP" />
                  </div>
                  <pre className="mt-1 max-h-24 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-700 break-all whitespace-pre-wrap dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                    {lastReceipt.rawSignedTx}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Execute a transfer or withdrawal to inspect the signed EVM receipt.
            </div>
          )}
        </section>
      </div>

      {/* Transfer & Withdrawal Ledger */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Transfer & Withdrawal History
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Search by transaction hash, sender/recipient 0x address, or settlement rail
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by hash or 0x address..."
                className="w-60 rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(['all', 'transfer', 'withdraw', 'faucet'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    typeFilter === t
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-6 py-3">Tx Hash</th>
                <th className="px-4 py-3">Type / Rail</th>
                <th className="px-4 py-3">From</th>
                <th className="px-4 py-3">To</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Fee</th>
                <th className="px-4 py-3 text-right">Status</th>
                <th className="px-6 py-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTxs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No matching transactions found.
                  </td>
                </tr>
              ) : (
                filteredTxs.map((tx) => (
                  <tr
                    key={tx.hash}
                    onClick={() => setLastReceipt(tx)}
                    className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-6 py-3 font-mono text-xs text-indigo-600 dark:text-indigo-400">
                      {shortenHex(tx.hash, 10, 6)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-medium capitalize text-slate-900 dark:text-white">
                        {tx.type.replace('_', ' ')}
                      </span>
                      {tx.destinationRail && (
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                          {tx.destinationRail}
                        </span>
                      )}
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
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {tx.feeEth}
                    </td>
                    <td className="px-4 py-3 text-right text-xs">
                      <span
                        className={
                          tx.status === 'confirmed'
                            ? 'font-medium text-emerald-600 dark:text-emerald-400'
                            : 'font-medium text-amber-600 dark:text-amber-400'
                        }
                      >
                        {tx.status === 'confirmed' ? `Confirmed #${tx.blockNumber}` : 'Pending'}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-right text-xs text-slate-500 tabular-nums dark:text-slate-400 whitespace-nowrap">
                      {formatTimestamp(tx.timestamp)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
