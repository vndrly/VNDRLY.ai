// AskV read-only market data tools — external stock/commodity quotes.
// Available to all signed-in portal roles (including field employees).

import type { SessionPayload } from "../lib/session";
import { err } from "./data-tools-helpers";
import { fetchEnergyTicker } from "../lib/market-data/energy-ticker";
import {
  fetchAlphaVantageStockQuote,
  fetchAlphaVantageWtiCrude,
  isAlphaVantageConfigured,
} from "../lib/market-data/alpha-vantage";
import {
  fetchFinnhubStockQuote,
  isFinnhubConfigured,
} from "../lib/market-data/finnhub";
import {
  fetchMassiveStockQuote,
  isMassiveConfigured,
} from "../lib/market-data/massive";

import { MARKET_DATA_TOOL_NAMES } from "./tool-names";
export { MARKET_DATA_TOOL_NAMES } from "./tool-names";

export type MarketDataToolName = (typeof MARKET_DATA_TOOL_NAMES)[number];

export function isMarketDataTool(name: string): name is MarketDataToolName {
  return (MARKET_DATA_TOOL_NAMES as readonly string[]).includes(name);
}

function requireSignedIn(session: SessionPayload): string | null {
  if (!session.userId) return err("Must be signed in.");
  return null;
}

async function getStockQuote(args: Record<string, unknown>, session: SessionPayload): Promise<string> {
  const gate = requireSignedIn(session);
  if (gate) return gate;

  const raw = args.symbol;
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return err("symbol is required (e.g. 'XOM' for Exxon Mobil).");
  }

  const errors: string[] = [];

  if (isFinnhubConfigured()) {
    try {
      const quote = await fetchFinnhubStockQuote(raw);
      return JSON.stringify({
        ...quote,
        note: "US equities via Finnhub. Use ticker symbols like XOM, CVX, COP — not company names.",
      });
    } catch (e) {
      errors.push(`Finnhub: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (isMassiveConfigured()) {
    try {
      const quote = await fetchMassiveStockQuote(raw);
      return JSON.stringify({
        ...quote,
        note: "US equity quote via Massive Stocks Starter; data is delayed by approximately 15 minutes.",
      });
    } catch (e) {
      errors.push(`Massive: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (isAlphaVantageConfigured()) {
    try {
      const quote = await fetchAlphaVantageStockQuote(raw);
      return JSON.stringify({
        ...quote,
        note: "End-of-day US quote via Alpha Vantage (free tier). For intraday prices configure FINNHUB_API_KEY.",
      });
    } catch (e) {
      errors.push(`Alpha Vantage: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (!isFinnhubConfigured() && !isMassiveConfigured() && !isAlphaVantageConfigured()) {
    return err(
      "Market data is not configured. Set MASSIVE_API_KEY, FINNHUB_API_KEY, or ALPHA_VANTAGE_API_KEY in the server environment.",
    );
  }

  return err(errors.join(" ") || "Unable to fetch stock quote.");
}

async function getCrudeOilPrice(args: Record<string, unknown>, session: SessionPayload): Promise<string> {
  const gate = requireSignedIn(session);
  if (gate) return gate;

  const intervalRaw = typeof args.interval === "string" ? args.interval : "daily";
  const interval =
    intervalRaw === "weekly" || intervalRaw === "monthly" ? intervalRaw : "daily";

  if (interval === "daily") {
    try {
      const quote = (await fetchEnergyTicker()).quotes.find(quote => quote.symbol === "WTI");
      if (quote?.price != null && Number.isFinite(quote.price)) {
        return JSON.stringify({ provider: "eia", commodity: "WTI", unit: "USD per barrel", interval,
          asOfDate: quote.asOf, price: quote.price, source: "EIA daily spot",
          note: "Latest published WTI light sweet crude daily spot price. State the observation date; this is not a live futures quote." });
      }
    } catch { /* Use the existing alternate provider if the ticker feed is unavailable. */ }
  }
  if (!isAlphaVantageConfigured()) return err(interval === "daily"
    ? "The EIA WTI price feed is temporarily unavailable. No alternate crude-price provider is configured."
    : "Weekly/monthly crude price snapshots require the Alpha Vantage provider; the daily EIA price is available with interval daily.");
  try {
    const quote = await fetchAlphaVantageWtiCrude(interval);
    return JSON.stringify({
      ...quote,
      note:
        "WTI (West Texas Intermediate, light sweet crude, Cushing OK) from EIA via Alpha Vantage. Free tier is daily/weekly/monthly — not a live futures tick.",
    });
  } catch (e) {
    return err(e instanceof Error ? e.message : String(e));
  }
}

export async function runMarketDataTool(
  name: MarketDataToolName,
  args: Record<string, unknown>,
  session: SessionPayload,
): Promise<string> {
  switch (name) {
    case "get_stock_quote":
      return getStockQuote(args, session);
    case "get_crude_oil_price":
      return getCrudeOilPrice(args, session);
  }
}
