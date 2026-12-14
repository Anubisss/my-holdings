import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

import { db } from '../db/client.js';
import { watchlist, type WatchlistRow } from '../db/schema.js';
import { notFound } from '../lib/errors.js';
import { pruneOrphanNote } from '../lib/notes.js';
import { expirePriceHistory, emptyPeriodChanges, getPeriodChanges } from '../lib/price-history.js';
import { getQuotes } from '../lib/quotes.js';
import { createWatchlistItemSchema, idParamSchema, updateWatchlistItemSchema } from '../schemas.js';
import { toWatchlistItemDto } from '../serialize.js';

// Items sort by display name (falling back to the ticker), but pinned items
// always come first.
const sortKey = (row: WatchlistRow): string => (row.displayName ?? row.ticker).toLowerCase();

const orderWatchlist = (rows: WatchlistRow[]): WatchlistRow[] =>
  [...rows].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return sortKey(a).localeCompare(sortKey(b));
  });

/**
 * Watchlist items with their quote plus % change over each lookback period
 * (5D … 5Y). History comes from an in-memory cache (24h); the current price
 * comes from the regular quote cache.
 */
const buildPerformance = async () => {
  const rows = orderWatchlist(db.select().from(watchlist).all());
  const tickers = rows.map((row) => row.ticker.toUpperCase());
  const quotes = await getQuotes(tickers);
  const prices = new Map(tickers.map((ticker) => [ticker, quotes.get(ticker)?.price ?? null]));
  // Only valid tickers are worth a history request; Yahoo has nothing for the rest.
  const changes = await getPeriodChanges(
    tickers.filter((ticker) => quotes.get(ticker)?.valid),
    prices,
  );

  return rows.map((row) => {
    const ticker = row.ticker.toUpperCase();
    return {
      ...toWatchlistItemDto(row, quotes.get(ticker)),
      ...(changes.get(ticker) ?? { changes: emptyPeriodChanges(), historyFetchedAt: null }),
    };
  });
};

export const registerWatchlistRoutes = (app: FastifyInstance): void => {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get('/api/watchlist/performance', async () => buildPerformance());

  // Hard reload: expire the cached history for every watchlist ticker and fetch it again
  // (the old history is only kept as a fallback if Yahoo fails).
  typed.post('/api/watchlist/performance/refresh', async (request) => {
    const tickers = db
      .select({ ticker: watchlist.ticker })
      .from(watchlist)
      .all()
      .map((row) => row.ticker);
    expirePriceHistory(tickers);
    request.log.info({ count: tickers.length }, 'Expired watchlist price history cache');
    return buildPerformance();
  });

  typed.get('/api/watchlist', async () => {
    const rows = orderWatchlist(db.select().from(watchlist).all());
    const quotes = await getQuotes(rows.map((row) => row.ticker));

    return rows.map((row) => toWatchlistItemDto(row, quotes.get(row.ticker.toUpperCase())));
  });

  typed.post(
    '/api/watchlist',
    { schema: { body: createWatchlistItemSchema } },
    async (request, reply) => {
      const id = randomUUID();
      const timestamp = new Date().toISOString();
      db.insert(watchlist)
        .values({
          id,
          ticker: request.body.ticker,
          displayName: request.body.displayName ?? null,
          pinned: request.body.pinned ?? false,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .run();

      request.log.info({ watchlistId: id, ticker: request.body.ticker }, 'Created watchlist item');

      const created = db.select().from(watchlist).where(eq(watchlist.id, id)).get();

      reply.code(201);
      if (!created) return null;

      const quotes = await getQuotes([created.ticker]);

      return toWatchlistItemDto(created, quotes.get(created.ticker.toUpperCase()));
    },
  );

  typed.patch(
    '/api/watchlist/:id',
    { schema: { params: idParamSchema, body: updateWatchlistItemSchema } },
    async (request) => {
      const existing = db.select().from(watchlist).where(eq(watchlist.id, request.params.id)).get();
      if (!existing) throw notFound('Watchlist item not found');

      db.update(watchlist)
        .set({
          ticker: request.body.ticker,
          displayName: request.body.displayName ?? null,
          pinned: request.body.pinned ?? false,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(watchlist.id, request.params.id))
        .run();

      request.log.info(
        { watchlistId: request.params.id, ticker: request.body.ticker },
        'Updated watchlist item',
      );

      if (existing.ticker !== request.body.ticker) pruneOrphanNote(existing.ticker);

      const updated = db.select().from(watchlist).where(eq(watchlist.id, request.params.id)).get();
      if (!updated) return null;

      const quotes = await getQuotes([updated.ticker]);

      return toWatchlistItemDto(updated, quotes.get(updated.ticker.toUpperCase()));
    },
  );

  typed.delete(
    '/api/watchlist/:id',
    { schema: { params: idParamSchema } },
    async (request, reply) => {
      const existing = db.select().from(watchlist).where(eq(watchlist.id, request.params.id)).get();
      if (!existing) throw notFound('Watchlist item not found');

      db.delete(watchlist).where(eq(watchlist.id, request.params.id)).run();

      request.log.info({ watchlistId: request.params.id }, 'Deleted watchlist item');

      pruneOrphanNote(existing.ticker);

      reply.code(204);
      return null;
    },
  );
};
