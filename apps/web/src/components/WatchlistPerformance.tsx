import { Link } from 'react-router-dom';

import { useRefreshWatchlistPerformance, useWatchlistPerformance } from '../api/hooks';
import { formatQuoteMoney, signColorClass } from '../lib/format';
import {
  PERFORMANCE_PERIODS,
  type AppConfig,
  type PerformancePeriod,
  type WatchlistPerformanceItem,
} from '../types';
import { dash } from './placeholders';
import { Button, Spinner } from './ui';

const PERIOD_LABELS: Record<PerformancePeriod, string> = {
  '5d': '5D',
  '1m': '1M',
  '3m': '3M',
  '6m': '6M',
  ytd: 'YTD',
  '1y': '1Y',
  '5y': '5Y',
};

/** Fewer decimals as the move gets bigger: 2 under 10%, 1 under 100%, none above. */
const formatPercent = (value: number): string => {
  const decimalsFor = (abs: number): number => (abs < 10 ? 2 : abs < 100 ? 1 : 0);
  let decimals = decimalsFor(Math.abs(value));
  // Rounding can carry a value into the next band (9.996 -> 10.00, 99.96 -> 100.0);
  // use that band's precision instead.
  const rounded = Math.abs(Number(value.toFixed(decimals)));
  decimals = Math.min(decimals, decimalsFor(rounded));
  // Anything that rounds to zero is shown as an unsigned 0 (never "-0.00%").
  if (Number(value.toFixed(decimals)) === 0) return `${(0).toFixed(decimals)}%`;
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}%`;
};

const Percent = ({ value }: { value: number | null }) =>
  value === null ? (
    dash
  ) : (
    <span className={`font-medium tabular-nums ${signColorClass(value)}`}>
      {formatPercent(value)}
    </span>
  );

/** "3h ago" style age of the oldest cached history, for the header note. */
const formatAge = (iso: string): string => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m ago`;
};

// The table uses border-separate (not border-collapse) so borders travel with the sticky
// header row and name column; collapsed borders would scroll away underneath them.
// Alignment and z-index are kept out of the base classes: two conflicting utilities on
// one element (text-left + text-right, z-20 + z-30) resolve by stylesheet order, not by
// class order, so each cell gets exactly one of each.
const headBase =
  'sticky top-0 border-b border-slate-200 bg-white px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400';
const bodyBase =
  'whitespace-nowrap border-t border-slate-100 px-3 py-2 text-sm dark:border-slate-800';
// Header cells sit above the body as it scrolls up under them.
const headCell = `${headBase} z-20 text-right`;
const bodyCell = `${bodyBase} text-right`;
// The name column is left-aligned and stays put while the figures scroll sideways.
const stickyCol =
  'sticky left-0 border-r border-r-slate-200 bg-white text-left dark:border-r-slate-800 dark:bg-slate-900';

const Row = ({ item, config }: { item: WatchlistPerformanceItem; config: AppConfig }) => {
  const { quote } = item;
  const name = item.displayName ?? item.ticker;

  return (
    // The first row needs no top border: the header already draws one.
    <tr className="[&:first-child>td]:border-t-0">
      <td className={`${bodyBase} ${stickyCol} z-10`}>
        <div className="flex items-center gap-1">
          {item.pinned ? (
            <span aria-label="Pinned" title="Pinned" className="text-amber-500 dark:text-amber-400">
              ★
            </span>
          ) : null}
          <span className="font-semibold text-slate-900 dark:text-slate-100">{name}</span>
        </div>
        {item.displayName && item.displayName !== item.ticker ? (
          <div className="text-xs text-slate-400 dark:text-slate-500">{item.ticker}</div>
        ) : null}
      </td>
      {quote.valid ? (
        <>
          <td
            className={`${bodyCell} font-semibold tabular-nums text-slate-900 dark:text-slate-100`}
          >
            {formatQuoteMoney(quote.price, quote.currency, config) ?? dash}
          </td>
          <td className={bodyCell}>
            <Percent value={quote.dayChangePercent} />
          </td>
          {PERFORMANCE_PERIODS.map((period) => (
            <td key={period} className={bodyCell}>
              <Percent value={item.changes[period]} />
            </td>
          ))}
        </>
      ) : (
        <td
          colSpan={PERFORMANCE_PERIODS.length + 2}
          className={`${bodyBase} font-semibold text-red-600 dark:text-red-400`}
        >
          Invalid ticker
        </td>
      )}
    </tr>
  );
};

export const WatchlistPerformance = ({ config }: { config: AppConfig }) => {
  const performance = useWatchlistPerformance();
  const refresh = useRefreshWatchlistPerformance();

  const items = performance.data ?? [];
  const fetchedTimes = items
    .map((item) => item.historyFetchedAt)
    .filter((value): value is string => value !== null)
    .sort();
  const oldestFetch = fetchedTimes[0] ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link
          to="/"
          className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          aria-label="Back to portfolio"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M17 10a.75.75 0 01-.75.75H5.612l4.158 3.96a.75.75 0 11-1.04 1.08l-5.5-5.25a.75.75 0 010-1.08l5.5-5.25a.75.75 0 111.04 1.08L5.612 9.25H16.25A.75.75 0 0117 10z"
              clipRule="evenodd"
            />
          </svg>
          Back
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Watchlist Performance
            </h2>
            {oldestFetch ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                History cached {formatAge(oldestFetch)} · valid for 24h
              </p>
            ) : null}
          </div>
          <Button
            variant="secondary"
            onClick={() => refresh.mutate()}
            disabled={refresh.isPending || items.length === 0}
          >
            {refresh.isPending ? 'Reloading…' : 'Reload history'}
          </Button>
        </div>
      </div>

      {refresh.error ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          Reload failed: {refresh.error.message}
        </p>
      ) : null}

      {performance.isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner label="Loading price history..." />
        </div>
      ) : performance.error ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          Failed to load: {performance.error.message}
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-400 dark:text-slate-500">
          No watchlist items yet. Add tickers to your watchlist on the home page.
        </p>
      ) : (
        // Scrolls both ways, capped at the screen height, so the header can stick to its top.
        // Focusable so it can be scrolled with the keyboard (Chrome allows that by default,
        // Safari doesn't).
        <div
          tabIndex={0}
          role="region"
          aria-label="Watchlist performance table"
          className="max-h-[calc(100dvh-2rem)] overflow-auto rounded-xl bg-white shadow-md ring-1 ring-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-slate-900 dark:ring-slate-800 dark:focus-visible:ring-indigo-400"
        >
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr>
                <th className={`${headBase} ${stickyCol} z-30`}>Name</th>
                <th className={headCell}>Price</th>
                <th className={headCell}>1D</th>
                {PERFORMANCE_PERIODS.map((period) => (
                  <th key={period} className={headCell}>
                    {PERIOD_LABELS[period]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <Row key={item.id} item={item} config={config} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
