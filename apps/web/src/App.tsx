import { useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';

import { useAccounts, useConfig, useCreateAccount, useSummary, useWatchlist } from './api/hooks';
import { AccountCard } from './components/AccountCard';
import { AccountForm } from './components/AccountForm';
import { PortfolioHistory } from './components/PortfolioHistory';
import { PortfolioSummary } from './components/PortfolioSummary';
import { PriceBoard } from './components/PriceBoard';
import { ThemeToggle } from './components/ThemeToggle';
import { Button, Spinner } from './components/ui';
import { WatchlistEditor } from './components/WatchlistEditor';
import { WatchlistPerformance } from './components/WatchlistPerformance';
import { uniqueHoldings } from './lib/holdings';
import { HoldingsBreakdown } from './components/HoldingsBreakdown';

const HistoryIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-5 w-5"
    aria-hidden="true"
  >
    <path d="M15.5 2A1.5 1.5 0 0014 3.5v13a1.5 1.5 0 001.5 1.5h1a1.5 1.5 0 001.5-1.5v-13A1.5 1.5 0 0016.5 2h-1zM9.5 6A1.5 1.5 0 008 7.5v9A1.5 1.5 0 009.5 18h1a1.5 1.5 0 001.5-1.5v-9A1.5 1.5 0 0010.5 6h-1zM3.5 10A1.5 1.5 0 002 11.5v5A1.5 1.5 0 003.5 18h1A1.5 1.5 0 006 16.5v-5A1.5 1.5 0 004.5 10h-1z" />
  </svg>
);

const PerformanceIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-5 w-5"
    aria-hidden="true"
  >
    <path
      fillRule="evenodd"
      d="M12.577 4.878a.75.75 0 01.919-.53l4.78 1.281a.75.75 0 01.531.919l-1.281 4.78a.75.75 0 01-1.449-.387l.81-3.022a19.407 19.407 0 00-5.594 5.203.75.75 0 01-1.139.093L7 10.06l-4.72 4.72a.75.75 0 01-1.06-1.061l5.25-5.25a.75.75 0 011.06 0l3.074 3.073a20.923 20.923 0 015.545-4.931l-3.042-.815a.75.75 0 01-.53-.919z"
      clipRule="evenodd"
    />
  </svg>
);

const navLinkClass =
  'inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 sm:px-2.5';

const AppHeader = () => (
  <header className="mb-4 flex items-center justify-between gap-2 border-b border-slate-200 pb-4 dark:border-slate-800">
    <div className="flex min-w-0 items-center gap-2.5">
      <Link to="/" className="flex min-w-0 items-center gap-2 sm:gap-2.5" aria-label="Home">
        <img src="/favicon.svg" alt="" className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
        <h1 className="truncate text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
          MyHoldings
        </h1>
      </Link>
    </div>
    <div className="flex shrink-0 items-center gap-1 sm:gap-2">
      <Link to="/performance" className={navLinkClass} aria-label="Watchlist Performance">
        <PerformanceIcon />
        <span className="hidden sm:inline">Performance</span>
      </Link>
      <Link to="/history" className={navLinkClass} aria-label="Portfolio History">
        <HistoryIcon />
        <span className="hidden sm:inline">History</span>
      </Link>
      <ThemeToggle />
    </div>
  </header>
);

const AppFooter = () => (
  <footer className="mt-auto pt-8 text-center text-xs text-slate-500 dark:text-slate-400">
    <p className="mb-1 text-xs text-slate-500 dark:text-slate-600">MyHoldings</p>
    <a
      href="https://github.com/Anubisss/my-holdings"
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 rounded transition-colors hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 dark:hover:text-slate-100"
    >
      <svg
        viewBox="0 0 16 16"
        width="16"
        height="16"
        fill="currentColor"
        aria-hidden="true"
        className="h-6 w-6"
      >
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
      </svg>
    </a>
  </footer>
);

const HomePage = () => {
  const accounts = useAccounts();
  const watchlist = useWatchlist();
  const summary = useSummary();
  const config = useConfig();
  const createAccount = useCreateAccount();
  const [isCreating, setIsCreating] = useState(false);
  const [isEditingWatchlist, setIsEditingWatchlist] = useState(false);

  const configData = config.data!;
  const accountsData = accounts.data!;
  const holdings = uniqueHoldings(accountsData);
  const watchlistItems = watchlist.data ?? [];

  return (
    <>
      {summary.data ? <PortfolioSummary summary={summary.data} config={configData} /> : null}

      <PriceBoard
        title="Watchlist"
        items={watchlistItems}
        config={configData}
        useQuoteCurrency
        emptyLabel="No watchlist items yet. Use Edit to add tickers to watch."
        action={
          <Button variant="secondary" onClick={() => setIsEditingWatchlist(true)}>
            Edit
          </Button>
        }
      />

      {holdings.length > 0 ? (
        <PriceBoard title="Holding Prices" items={holdings} config={configData} />
      ) : null}

      {summary.data ? <HoldingsBreakdown summary={summary.data} config={configData} /> : null}

      <main className="flex flex-col gap-4">
        {accountsData.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No accounts yet. Create your first account to get started.
            </p>
            <p className="mt-4">
              <Button onClick={() => setIsCreating(true)}>+ New account</Button>
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Accounts
              </h2>
              <Button onClick={() => setIsCreating(true)}>+ New account</Button>
            </div>
            {accountsData.map((account) => (
              <AccountCard key={account.id} account={account} config={configData} />
            ))}
          </>
        )}
      </main>

      {isCreating ? (
        <AccountForm
          title="New account"
          submitLabel="Create"
          isPending={createAccount.isPending}
          errorMessage={createAccount.error?.message}
          onClose={() => setIsCreating(false)}
          onSubmit={(name) => createAccount.mutate(name, { onSuccess: () => setIsCreating(false) })}
        />
      ) : null}

      {isEditingWatchlist ? (
        <WatchlistEditor items={watchlistItems} onClose={() => setIsEditingWatchlist(false)} />
      ) : null}
    </>
  );
};

const HistoryPage = () => {
  const config = useConfig();
  return config.data ? <PortfolioHistory config={config.data} /> : null;
};

const PerformancePage = () => {
  const config = useConfig();
  return config.data ? <WatchlistPerformance config={config.data} /> : null;
};

export const App = () => {
  const config = useConfig();
  const accounts = useAccounts();

  const isInitialLoading = config.isLoading || accounts.isLoading;
  const loadError = config.error ?? accounts.error;

  if (isInitialLoading || loadError || !config.data || !accounts.data) {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 pb-16 pt-6">
        <AppHeader />
        <div className="flex flex-1 items-center justify-center">
          {loadError ? (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              Failed to load: {loadError.message}
            </p>
          ) : (
            <Spinner label="Loading your portfolio..." />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 pb-16 pt-6">
      <AppHeader />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/performance" element={<PerformancePage />} />
      </Routes>
      <AppFooter />
    </div>
  );
};
