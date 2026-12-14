import { logger } from './logger.js';
import { yahooFinance } from './quotes.js';

/**
 * Daily closing prices per ticker, fetched from Yahoo Finance's chart endpoint
 * and kept in memory only. One request per ticker covers every lookback period
 * (5D up to 5Y), so a watchlist of N tickers costs N requests per 24h.
 */

export const PERIODS = ['5d', '1m', '3m', '6m', 'ytd', '1y', '5y'] as const;
export type Period = (typeof PERIODS)[number];

/** Percent change per period; null when history is missing or too short. */
export type PeriodChanges = Record<Period, number | null>;

type Close = { time: number; close: number };

// The subset of the chart response we read (validation is off, so stay defensive).
type ChartBars = { quotes?: { date?: Date | string; close?: number | null }[] };

type CacheEntry = {
  /** Ascending by time. Null when the last fetch failed. */
  closes: Close[] | null;
  fetchedAt: number;
  expiresAt: number;
};

// 24 hours
const TTL_MS = 24 * 60 * 60_000;
// After a failed fetch, wait this long before trying the ticker again so the
// page's polling can't hammer Yahoo. 5 minutes.
const FAILURE_TTL_MS = 5 * 60_000;
// At most this many chart requests run at once. The Yahoo client queues 4 requests at a
// time and is shared with live quotes, so this leaves a slot free for them.
const MAX_CONCURRENT = 3;
// The Yahoo client sets no timeout of its own; without one a stalled request would hold a
// slot for Node's default of several minutes.
const REQUEST_TIMEOUT_MS = 20_000;

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<CacheEntry>>();

// A tiny semaphore so a cold cache sends a few requests at a time, not all at once.
let active = 0;
const waiting: (() => void)[] = [];

const withSlot = async <T>(task: () => Promise<T>): Promise<T> => {
  if (active < MAX_CONCURRENT) {
    active += 1;
  } else {
    // The finishing task hands its slot over directly, so `active` stays put.
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  try {
    return await task();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active -= 1;
  }
};

const fetchCloses = async (ticker: string): Promise<CacheEntry> => {
  const now = Date.now();
  // 5 years plus a couple of weeks, so the 5Y lookback always has a close on or
  // before its start date.
  const period1 = new Date(now);
  period1.setFullYear(period1.getFullYear() - 5);
  period1.setDate(period1.getDate() - 14);

  try {
    const result = (await withSlot(() =>
      yahooFinance.chart(
        ticker,
        { period1, interval: '1d' },
        {
          validateResult: false,
          fetchOptions: { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
        },
      ),
    )) as ChartBars;
    const closes: Close[] = [];
    for (const bar of result.quotes ?? []) {
      if (typeof bar.close === 'number' && bar.date) {
        closes.push({ time: new Date(bar.date).getTime(), close: bar.close });
      }
    }
    closes.sort((a, b) => a.time - b.time);
    logger.info({ ticker, points: closes.length }, 'Fetched price history');
    return { closes, fetchedAt: now, expiresAt: now + TTL_MS };
  } catch (error) {
    logger.error({ err: error, ticker }, 'Failed to fetch price history from Yahoo Finance');
    return { closes: null, fetchedAt: now, expiresAt: now + FAILURE_TTL_MS };
  }
};

/** Returns the cached history for a ticker, fetching it (once, even if asked concurrently) when missing or expired. */
const getEntry = async (ticker: string): Promise<CacheEntry> => {
  const cached = cache.get(ticker);
  if (cached && cached.expiresAt > Date.now()) return cached;

  const pending = inflight.get(ticker);
  if (pending) return pending;

  const promise = fetchCloses(ticker)
    .then((entry) => {
      // A failed refetch keeps serving the previous good history, if any.
      if (entry.closes === null && cached?.closes) {
        const kept = { ...cached, expiresAt: entry.expiresAt };
        cache.set(ticker, kept);
        return kept;
      }
      cache.set(ticker, entry);
      return entry;
    })
    .finally(() => inflight.delete(ticker));
  inflight.set(ticker, promise);
  return promise;
};

/**
 * Drops expired entries of tickers nobody asked for, so tickers removed from the
 * watchlist don't linger in memory. Requested tickers keep theirs: an expired
 * entry is still the fallback if the refetch fails.
 */
const pruneExpired = (requested: Set<string>): void => {
  const now = Date.now();
  for (const [ticker, entry] of cache) {
    if (entry.expiresAt <= now && !requested.has(ticker)) cache.delete(ticker);
  }
};

/** Last close at or before `time`, or null when history doesn't reach back that far. */
const closeAtOrBefore = (closes: Close[], time: number): number | null => {
  for (let i = closes.length - 1; i >= 0; i -= 1) {
    if (closes[i].time <= time) return closes[i].close;
  }
  return null;
};

/**
 * Start of each lookback window. Every period is calendar-based, which matches
 * Yahoo's ranges: 5D looks back 7 calendar days, i.e. the close 5 trading
 * sessions ago in a normal week. YTD starts from the previous year's last close.
 */
const periodStart = (period: Period, now: Date): number => {
  const d = new Date(now);
  switch (period) {
    case '5d':
      d.setDate(d.getDate() - 7);
      break;
    case '1m':
      d.setMonth(d.getMonth() - 1);
      break;
    case '3m':
      d.setMonth(d.getMonth() - 3);
      break;
    case '6m':
      d.setMonth(d.getMonth() - 6);
      break;
    case 'ytd':
      // Just before the first moment of this year: the last close of last year.
      return Date.UTC(now.getUTCFullYear(), 0, 1) - 1;
    case '1y':
      d.setFullYear(d.getFullYear() - 1);
      break;
    case '5y':
      d.setFullYear(d.getFullYear() - 5);
      break;
  }
  return d.getTime();
};

/** All periods unavailable, for tickers without history. */
export const emptyPeriodChanges = (): PeriodChanges =>
  Object.fromEntries(PERIODS.map((period) => [period, null])) as PeriodChanges;

const round2 = (value: number): number => Math.round(value * 100) / 100;

const computeChanges = (closes: Close[] | null, price: number | null): PeriodChanges => {
  const now = new Date();
  const changes = {} as PeriodChanges;
  for (const period of PERIODS) {
    const base =
      closes && price !== null ? closeAtOrBefore(closes, periodStart(period, now)) : null;
    changes[period] = base ? round2((price! / base - 1) * 100) : null;
  }
  return changes;
};

export type TickerPeriodChanges = {
  changes: PeriodChanges;
  /** When the history behind these figures was fetched (ISO), or null if never. */
  historyFetchedAt: string | null;
};

/**
 * Period % changes for each ticker, measured from the current regular-market
 * price (`prices`) against the cached daily closes. The current price comes
 * from the live quote, so the figures move with the market while the history
 * itself is fetched at most once per 24h per ticker.
 */
export const getPeriodChanges = async (
  tickers: string[],
  prices: Map<string, number | null>,
): Promise<Map<string, TickerPeriodChanges>> => {
  const unique = [...new Set(tickers.map((ticker) => ticker.toUpperCase()))];
  pruneExpired(new Set(unique));
  const entries = await Promise.all(unique.map((ticker) => getEntry(ticker)));

  const result = new Map<string, TickerPeriodChanges>();
  unique.forEach((ticker, i) => {
    const entry = entries[i];
    result.set(ticker, {
      changes: computeChanges(entry.closes, prices.get(ticker) ?? null),
      historyFetchedAt: entry.closes ? new Date(entry.fetchedAt).toISOString() : null,
    });
  });
  return result;
};

/**
 * Hard reload: expires the cached history for the given tickers so the next
 * read refetches it. The old closes are kept only as the fallback in case that
 * refetch fails; a successful fetch replaces them.
 */
export const expirePriceHistory = (tickers: string[]): void => {
  for (const ticker of tickers) {
    const entry = cache.get(ticker.toUpperCase());
    if (entry) entry.expiresAt = 0;
  }
};
