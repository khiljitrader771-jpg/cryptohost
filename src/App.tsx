import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Blocks,
  Droplets,
  KeyRound,
  LayoutDashboard,
  Menu,
  Moon,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { ApiKeysPanel } from './components/ApiKeysPanel';
import { ExplorerPanel } from './components/ExplorerPanel';
import { OverviewPanel } from './components/OverviewPanel';
import { TransferWithdrawPanel } from './components/TransferWithdrawPanel';
import { WalletsPanel } from './components/WalletsPanel';
import { faucetEth, fetchSandboxState, shortenHex } from './lib/api';
import type { SandboxState } from './types/evm';

type TabId = 'overview' | 'transfer' | 'keys' | 'wallets' | 'explorer';

const NAV_ITEMS: { id: TabId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'transfer', label: 'Transfer & Withdraw', icon: ArrowLeftRight },
  { id: 'keys', label: 'API & Secret Keys', icon: KeyRound },
  { id: 'wallets', label: 'Sandbox Wallets', icon: Wallet },
  { id: 'explorer', label: 'EVM Explorer', icon: Blocks },
];

export default function App() {
  const [state, setState] = useState<SandboxState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [selectedWalletId, setSelectedWalletId] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('nodevault_theme') === 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('nodevault_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('nodevault_theme', 'light');
    }
  }, [darkMode]);

  async function loadInitialState() {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchSandboxState();
      setState(data);
      if (data.wallets.length > 0) {
        setSelectedWalletId((prev) =>
          prev && data.wallets.some((w) => w.id === prev) ? prev : data.wallets[0].id
        );
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to EVM Sandbox server');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInitialState();
  }, []);

  const selectedWallet =
    state?.wallets.find((w) => w.id === selectedWalletId) || state?.wallets[0] || null;

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  async function handleHeaderFaucet() {
    if (!selectedWallet) return;
    setFaucetBusy(true);
    try {
      const res = await faucetEth({ address: selectedWallet.address, amountEth: '10' });
      setState(res.state);
    } finally {
      setFaucetBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:translate-x-0 dark:border-slate-800 dark:bg-slate-900 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-6 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setActiveTab('overview');
              setMobileMenuOpen(false);
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white"
          >
            NodeVault
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-6 py-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div className="font-medium text-slate-700 dark:text-slate-300">
            Ethereum EVM Sandbox
          </div>
          <div className="mt-1 font-mono tabular-nums">
            Chain {state?.config.chainId ?? 1} · Block #{state?.blocks[0]?.number ?? 0}
          </div>
        </div>
      </aside>

      {/* Main Viewport */}
      <div className="lg:pl-64">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 truncate text-sm">
              <span className="hidden text-slate-400 sm:inline dark:text-slate-500">EVM Sandbox</span>
              <span className="hidden text-slate-300 sm:inline dark:text-slate-700">/</span>
              <span className="font-semibold text-slate-900 truncate dark:text-white">
                {activeNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {selectedWallet && (
              <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs md:flex dark:border-slate-800 dark:bg-slate-950">
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {shortenHex(selectedWallet.address, 6, 4)}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                  {selectedWallet.balanceEth} ETH
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle color theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              disabled={faucetBusy || !selectedWallet}
              onClick={handleHeaderFaucet}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Droplets className="h-3.5 w-3.5" />
              <span>{faucetBusy ? 'Minting...' : '+10 ETH Faucet'}</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {loading ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                  />
                ))}
              </div>
              <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            </div>
          ) : loadError || !state ? (
            <div className="rounded-xl border border-rose-200 bg-white p-8 text-center dark:border-rose-900/60 dark:bg-slate-900">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Failed to load EVM Sandbox state
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{loadError}</p>
              <button
                type="button"
                onClick={loadInitialState}
                className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Retry Connection
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewPanel
                  state={state}
                  selectedWalletId={selectedWalletId}
                  onSelectWallet={setSelectedWalletId}
                  onStateChange={setState}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'transfer' && (
                <TransferWithdrawPanel
                  state={state}
                  selectedWalletId={selectedWalletId}
                  onSelectWallet={setSelectedWalletId}
                  onStateChange={setState}
                />
              )}
              {activeTab === 'keys' && <ApiKeysPanel state={state} onStateChange={setState} />}
              {activeTab === 'wallets' && (
                <WalletsPanel
                  state={state}
                  selectedWalletId={selectedWalletId}
                  onSelectWallet={setSelectedWalletId}
                  onStateChange={setState}
                />
              )}
              {activeTab === 'explorer' && (
                <ExplorerPanel state={state} onStateChange={setState} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
