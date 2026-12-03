import { useCallback, useEffect, useRef, useState } from "react";
import { defaultConfig, sanitizeConfig, sortMonths, isMonth, type Budget, type Config, type MonthRecord } from "./lib/calc";
import { MEATS } from "./lib/meats";
import { generateSampleHistory, lastFullMonth, SAMPLE_BUDGET } from "./lib/sample";
import { latestPricesFromInvoices, sanitizeAliases, sanitizeInvoice, type PostedInvoice } from "./lib/invoice";
import { samplePostedInvoices } from "./lib/sample-invoice";

const KEY = "churrasco-meat-cost-demo:v1";

export type AppState = {
  config: Config;
  records: MonthRecord[];
  defaultBudget: Budget | null;
  invoices: PostedInvoice[];
  aliases: Record<string, string>;
};

export const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const sampleState = (today = localToday()): AppState => {
  const invoices = samplePostedInvoices();
  const config = defaultConfig();
  return {
    config: { ...config, prices: latestPricesFromInvoices(invoices, config.prices) },
    records: generateSampleHistory(lastFullMonth(today)),
    defaultBudget: SAMPLE_BUDGET,
    invoices,
    aliases: {},
  };
};

export const withoutSample = (s: AppState): AppState => ({
  ...s,
  records: s.records.filter((r) => !r.sample),
  invoices: s.invoices.filter((i) => !i.sample),
  defaultBudget: null,
});

const numOrNull = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);

function sanitizeRecord(r: unknown): MonthRecord | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Partial<MonthRecord>;
  if (typeof o.month !== "string" || !isMonth(o.month)) return null;
  const guests = Math.max(0, numOrNull(o.guests) ?? 0);
  const inventory = o.inventory
    ? Object.fromEntries(
        MEATS.map((m) => {
          const i = o.inventory![m.id];
          return [m.id, { begin: Math.max(0, numOrNull(i?.begin) ?? 0), purchases: Math.max(0, numOrNull(i?.purchases) ?? 0), purchaseCost: numOrNull(i?.purchaseCost), end: Math.max(0, numOrNull(i?.end) ?? 0) }];
        }),
      )
    : null;
  const b = o.budget;
  const budget = b && (b.mode === "pct" || b.mode === "dollars" || b.mode === "perGuest") && numOrNull(b.value) !== null && b.value >= 0 ? { mode: b.mode, value: b.value } : null;
  const prices = o.prices ? Object.fromEntries(MEATS.flatMap((m) => (numOrNull(o.prices![m.id]) !== null ? [[m.id, o.prices![m.id]]] : []))) : undefined;
  return { month: o.month, guests, rodizioPrice: Math.max(0, numOrNull(o.rodizioPrice) ?? 69.95), inventory, budget, prices, sample: o.sample === true };
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return sampleState();
    const p = JSON.parse(raw) as { config?: unknown; records?: unknown[]; defaultBudget?: Budget | null; invoices?: unknown; aliases?: unknown };
    const records = sortMonths((Array.isArray(p.records) ? p.records : []).map(sanitizeRecord).filter((r): r is MonthRecord => r !== null));
    const db = p.defaultBudget;
    const hadInvoicesKey = Object.prototype.hasOwnProperty.call(p, "invoices");
    const invoices = hadInvoicesKey
      ? (Array.isArray(p.invoices) ? p.invoices : []).map(sanitizeInvoice).filter((x): x is PostedInvoice => x !== null)
      : records.length > 0 && records.every((r) => r.sample)
        ? samplePostedInvoices()
        : [];
    const config = sanitizeConfig(p.config);
    const defaults = defaultConfig();
    const prices = !hadInvoicesKey && invoices.length
      ? Object.fromEntries(Object.keys(config.prices).map((id) => {
          const latest = latestPricesFromInvoices(invoices, defaults.prices)[id];
          // Only fill in the sample invoice price when the user has not already typed a different $/lb.
          const next = latest != null && config.prices[id] === defaults.prices[id] ? latest : config.prices[id];
          return [id, next];
        }))
      : config.prices;
    return {
      config: { ...config, prices },
      records,
      defaultBudget: db && (db.mode === "pct" || db.mode === "dollars" || db.mode === "perGuest") && numOrNull(db.value) !== null ? { mode: db.mode, value: db.value } : null,
      invoices,
      aliases: sanitizeAliases(p.aliases),
    };
  } catch {
    return sampleState();
  }
}

/** App state in localStorage. `failed` is true when the browser refuses to store (private mode, quota). */
export function usePersistentState() {
  const [state, setState] = useState<AppState>(loadState);
  const [failed, setFailed] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [state]);
  const update = useCallback((f: (s: AppState) => AppState) => setState(f), []);
  return { state, update, failed, reset: () => setState(sampleState()) };
}
