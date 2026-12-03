/** Pure calculations for the churrascaria meat cost guide. No React, no storage. */
import { MEATS, RODIZIO_PRICE, DEFAULT_COOKED_OZ, defaultMix } from "./meats";
import { defaultCoverMenu, sanitizeCoverMenu, type CoverMenu } from "./covers";

export const OZ_PER_LB = 16;

export type ConsumptionMode = "mix" | "direct";
export type BudgetMode = "pct" | "dollars" | "perGuest";
export type Budget = { mode: BudgetMode; value: number };

export type Config = {
  /** $/lb as purchased, by meat id. */
  prices: Record<string, number>;
  /** Edible cooked weight per as-purchased lb, in percent. */
  yields: Record<string, number>;
  /** Typical case weight in lb. */
  caseLbs: Record<string, number>;
  /** Share of total meat per guest, in percent (should sum to 100). */
  mix: Record<string, number>;
  /** Total cooked oz per guest (used with `mix`). */
  totalOz: number;
  /** "mix" = total oz x mix %; "direct" = the oz per guest typed per meat. */
  mode: ConsumptionMode;
  directOz: Record<string, number>;
  rodizioPrice: number;
  /** Days of usage to hold (par level) when suggesting an order. */
  parDays: number;
  /** Optional par in lb per meat, overriding the days-based par. */
  parLb: Record<string, number | null>;
  /** Flag actual vs expected when it differs by more than this many percent. */
  flagPct: number;
  /** Warn when an invoice $/lb is at least this many percent above the previous price. */
  priceAlertPct: number;
  /** Nightly cover (menu category) prices and usage factors. */
  coverMenu: CoverMenu;
};

export type MonthInventory = Record<string, { begin: number; purchases: number; purchaseCost: number | null; end: number }>;

export type MonthRecord = {
  /** "YYYY-MM" */
  month: string;
  guests: number;
  rodizioPrice: number;
  inventory: MonthInventory | null;
  budget: Budget | null;
  /** Price snapshot in $/lb used when the month has no purchase dollars. */
  prices?: Record<string, number>;
  sample?: boolean;
};

export const round = (n: number, d = 2) => {
  const f = 10 ** d;
  return Math.round((n + Number.EPSILON) * f) / f;
};
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const num = (x: unknown, fallback = 0) => (typeof x === "number" && Number.isFinite(x) ? x : fallback);

export function defaultConfig(): Config {
  return {
    prices: Object.fromEntries(MEATS.map((m) => [m.id, m.pricePerLb])),
    yields: Object.fromEntries(MEATS.map((m) => [m.id, m.yieldPct])),
    caseLbs: Object.fromEntries(MEATS.map((m) => [m.id, m.caseLb])),
    mix: defaultMix(),
    totalOz: DEFAULT_COOKED_OZ,
    mode: "mix",
    directOz: Object.fromEntries(MEATS.map((m) => [m.id, round((DEFAULT_COOKED_OZ * m.mixPct) / 100, 2)])),
    rodizioPrice: RODIZIO_PRICE,
    parDays: 5,
    parLb: Object.fromEntries(MEATS.map((m) => [m.id, null])),
    flagPct: 5,
    priceAlertPct: 5,
    coverMenu: defaultCoverMenu(),
  };
}

/** Fill any missing keys (older saved data) and drop junk. */
export function sanitizeConfig(raw: unknown): Config {
  const d = defaultConfig();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<Config>;
  const pick = (src: Record<string, unknown> | undefined, base: Record<string, number>, min = 0) =>
    Object.fromEntries(Object.keys(base).map((k) => [k, Math.max(min, num(src?.[k], base[k]))]));
  return {
    prices: pick(r.prices, d.prices),
    yields: pick(r.yields, d.yields, 1),
    caseLbs: pick(r.caseLbs, d.caseLbs, 1),
    mix: pick(r.mix, d.mix),
    totalOz: Math.max(0, num(r.totalOz, d.totalOz)),
    mode: r.mode === "direct" ? "direct" : "mix",
    directOz: pick(r.directOz, d.directOz),
    rodizioPrice: Math.max(0, num(r.rodizioPrice, d.rodizioPrice)),
    parDays: Math.max(0, num(r.parDays, d.parDays)),
    parLb: Object.fromEntries(
      MEATS.map((m) => {
        const v = r.parLb?.[m.id];
        return [m.id, typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null];
      }),
    ),
    flagPct: Math.max(0, num(r.flagPct, d.flagPct)),
    priceAlertPct: Math.max(0, num(r.priceAlertPct, d.priceAlertPct)),
    coverMenu: sanitizeCoverMenu(r.coverMenu, Math.max(0, num(r.rodizioPrice, d.rodizioPrice))),
  };
}

/* ---------- consumption ---------- */

export const mixTotal = (cfg: Config) => round(sum(MEATS.map((m) => num(cfg.mix[m.id]))), 4);
export const mixIsValid = (cfg: Config) => Math.abs(mixTotal(cfg) - 100) < 0.05;

/** Scale the mix so it sums to exactly 100.0 (one decimal), keeping the proportions. */
export function normalizeMix(mix: Record<string, number>): Record<string, number> {
  const ids = MEATS.map((m) => m.id);
  const total = sum(ids.map((id) => Math.max(0, num(mix[id]))));
  if (total <= 0) return defaultMix();
  const raw = ids.map((id) => (Math.max(0, num(mix[id])) / total) * 1000);
  const floors = raw.map(Math.floor);
  let left = 1000 - sum(floors);
  const order = raw.map((v, i) => ({ i, rem: v - Math.floor(v) })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const o of order) {
    if (left <= 0) break;
    floors[o.i] += 1;
    left -= 1;
  }
  return Object.fromEntries(ids.map((id, i) => [id, floors[i] / 10]));
}

/** Cooked oz per guest for one meat. `mix` mode uses the normalized mix so results stay sensible while typing. */
export function cookedOzPerGuest(cfg: Config): Record<string, number> {
  if (cfg.mode === "direct") return Object.fromEntries(MEATS.map((m) => [m.id, Math.max(0, num(cfg.directOz[m.id]))]));
  const total = sum(MEATS.map((m) => Math.max(0, num(cfg.mix[m.id]))));
  return Object.fromEntries(MEATS.map((m) => [m.id, total > 0 ? (cfg.totalOz * Math.max(0, num(cfg.mix[m.id]))) / total : 0]));
}

export const totalCookedOz = (cfg: Config) => sum(Object.values(cookedOzPerGuest(cfg)));

/** Raw (as-purchased) lb per guest for one meat: cooked oz / 16 / yield. */
export function rawLbPerGuest(cookedOz: number, yieldPct: number) {
  return yieldPct > 0 ? cookedOz / OZ_PER_LB / (yieldPct / 100) : 0;
}

/** Switch modes without losing the numbers: copy the current oz per meat into the direct entries, or derive the mix from them. */
export function directToMix(cfg: Config): Pick<Config, "mix" | "totalOz"> {
  const oz = MEATS.map((m) => Math.max(0, num(cfg.directOz[m.id])));
  const total = sum(oz);
  if (total <= 0) return { mix: cfg.mix, totalOz: cfg.totalOz };
  return { mix: normalizeMix(Object.fromEntries(MEATS.map((m, i) => [m.id, oz[i]]))), totalOz: round(total, 1) };
}
export function mixToDirect(cfg: Config): Record<string, number> {
  const oz = cookedOzPerGuest({ ...cfg, mode: "mix" });
  return Object.fromEntries(MEATS.map((m) => [m.id, round(oz[m.id], 2)]));
}

/* ---------- expected usage ---------- */

export type ExpectedRow = {
  id: string;
  cookedOzPerGuest: number;
  rawLbPerGuest: number;
  lbs: number;
  cases: number;
  price: number;
  cost: number;
  costPerGuest: number;
  costShare: number;
};
export type ExpectedTotals = {
  guests: number;
  lbs: number;
  cost: number;
  revenue: number;
  costPerGuest: number;
  costPct: number | null;
  rawLbPerGuest: number;
  cookedOzPerGuest: number;
};
export type Expected = { rows: ExpectedRow[]; totals: ExpectedTotals };

/** Expected usage for a month. `prices` overrides cfg.prices (a month's own price basis). */
export function expectedUsage(cfg: Config, guests: number, opts: { prices?: Record<string, number>; rodizioPrice?: number } = {}): Expected {
  const g = Math.max(0, num(guests));
  const oz = cookedOzPerGuest(cfg);
  const rows: ExpectedRow[] = MEATS.map((m) => {
    const price = opts.prices?.[m.id] ?? cfg.prices[m.id];
    const rawPer = rawLbPerGuest(oz[m.id], cfg.yields[m.id]);
    const lbs = rawPer * g;
    const cost = lbs * price;
    return {
      id: m.id,
      cookedOzPerGuest: oz[m.id],
      rawLbPerGuest: rawPer,
      lbs,
      cases: cfg.caseLbs[m.id] > 0 ? lbs / cfg.caseLbs[m.id] : 0,
      price,
      cost,
      costPerGuest: rawPer * price,
      costShare: 0,
    };
  });
  const cost = sum(rows.map((r) => r.cost));
  for (const r of rows) r.costShare = cost > 0 ? r.cost / cost : 0;
  const revenue = g * (opts.rodizioPrice ?? cfg.rodizioPrice);
  return {
    rows,
    totals: {
      guests: g,
      lbs: sum(rows.map((r) => r.lbs)),
      cost,
      revenue,
      costPerGuest: g > 0 ? cost / g : sum(rows.map((r) => r.costPerGuest)),
      costPct: revenue > 0 ? cost / revenue : null,
      rawLbPerGuest: sum(rows.map((r) => r.rawLbPerGuest)),
      cookedOzPerGuest: sum(rows.map((r) => r.cookedOzPerGuest)),
    },
  };
}

/* ---------- order suggestion ---------- */

export type OrderRow = {
  id: string;
  dailyLb: number;
  parLb: number;
  onHand: number;
  needLb: number;
  cases: number;
  orderLb: number;
  cost: number;
};

export const daysInMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Order up to par: par = days of usage (or a typed lb), need = par - on hand, rounded up to whole cases. */
export function orderSuggestion(cfg: Config, expected: Expected, days: number, onHand: Record<string, number>): OrderRow[] {
  return expected.rows.map((r) => {
    const dailyLb = days > 0 ? r.lbs / days : 0;
    const override = cfg.parLb[r.id];
    const parLb = override !== null && override !== undefined ? override : dailyLb * cfg.parDays;
    const have = Math.max(0, num(onHand[r.id]));
    const needLb = Math.max(0, parLb - have);
    const caseLb = cfg.caseLbs[r.id] || 1;
    const cases = needLb > 0.0001 ? Math.ceil(needLb / caseLb - 1e-9) : 0;
    const orderLb = cases * caseLb;
    return { id: r.id, dailyLb, parLb, onHand: have, needLb, cases, orderLb, cost: orderLb * r.price };
  });
}

/* ---------- actual usage ---------- */

export type ActualRow = {
  id: string;
  begin: number;
  purchases: number;
  end: number;
  /** begin + purchases - end */
  lbs: number;
  price: number;
  cost: number;
  expectedLbs: number;
  expectedCost: number;
  varLbs: number;
  varCost: number;
  /** variance as a fraction of expected, or null when nothing was expected */
  varPct: number | null;
  status: "over" | "under" | "ok" | "bad";
  /** Cooked-equivalent oz per guest (actual lb x yield x 16 / guests). */
  cookedOzPerGuest: number;
  rawOzPerGuest: number;
};
export type ActualTotals = {
  lbs: number;
  cost: number;
  expectedLbs: number;
  expectedCost: number;
  varLbs: number;
  varCost: number;
  varPct: number | null;
  costPerGuest: number;
  costPct: number | null;
  cookedOzPerGuest: number;
  rawOzPerGuest: number;
  overCount: number;
};
export type Actual = { rows: ActualRow[]; totals: ActualTotals };

/** $/lb for a month: dollars paid / lb bought when both are given, else the month's snapshot, else the current price. */
export function effectivePrices(cfg: Config, rec: MonthRecord): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of MEATS) {
    const inv = rec.inventory?.[m.id];
    if (inv && inv.purchases > 0 && inv.purchaseCost !== null && inv.purchaseCost > 0) out[m.id] = inv.purchaseCost / inv.purchases;
    else out[m.id] = rec.prices?.[m.id] ?? cfg.prices[m.id];
  }
  return out;
}

export function actualUsage(cfg: Config, rec: MonthRecord): Actual | null {
  if (!rec.inventory) return null;
  const prices = effectivePrices(cfg, rec);
  const exp = expectedUsage(cfg, rec.guests, { prices, rodizioPrice: rec.rodizioPrice });
  const g = Math.max(0, rec.guests);
  const rows: ActualRow[] = exp.rows.map((e) => {
    const inv = rec.inventory![e.id] ?? { begin: 0, purchases: 0, purchaseCost: null, end: 0 };
    const lbs = inv.begin + inv.purchases - inv.end;
    const price = prices[e.id];
    const varLbs = lbs - e.lbs;
    const varPct = e.lbs > 0 ? varLbs / e.lbs : null;
    let status: ActualRow["status"] = "ok";
    if (lbs < -0.0001) status = "bad";
    else if (varPct !== null && Math.abs(varPct) * 100 > cfg.flagPct && Math.abs(varLbs) >= 2) status = varLbs > 0 ? "over" : "under";
    return {
      id: e.id,
      begin: inv.begin,
      purchases: inv.purchases,
      end: inv.end,
      lbs,
      price,
      cost: lbs * price,
      expectedLbs: e.lbs,
      expectedCost: e.cost,
      varLbs,
      varCost: (lbs - e.lbs) * price,
      varPct,
      status,
      cookedOzPerGuest: g > 0 ? (Math.max(0, lbs) * (cfg.yields[e.id] / 100) * OZ_PER_LB) / g : 0,
      rawOzPerGuest: g > 0 ? (Math.max(0, lbs) * OZ_PER_LB) / g : 0,
    };
  });
  const lbs = sum(rows.map((r) => r.lbs));
  const cost = sum(rows.map((r) => r.cost));
  const expectedLbs = sum(rows.map((r) => r.expectedLbs));
  const expectedCost = sum(rows.map((r) => r.expectedCost));
  const revenue = g * rec.rodizioPrice;
  return {
    rows,
    totals: {
      lbs,
      cost,
      expectedLbs,
      expectedCost,
      varLbs: lbs - expectedLbs,
      varCost: cost - expectedCost,
      varPct: expectedCost > 0 ? (cost - expectedCost) / expectedCost : null,
      costPerGuest: g > 0 ? cost / g : 0,
      costPct: revenue > 0 ? cost / revenue : null,
      cookedOzPerGuest: sum(rows.map((r) => r.cookedOzPerGuest)),
      rawOzPerGuest: sum(rows.map((r) => r.rawOzPerGuest)),
      overCount: rows.filter((r) => r.status === "over").length,
    },
  };
}

/* ---------- history ---------- */

export const sortMonths = (recs: MonthRecord[]) => [...recs].sort((a, b) => a.month.localeCompare(b.month));
export const isMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const monthLabel = (month: string, long = false) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: long ? "long" : "short", year: "numeric", timeZone: "UTC" });
};
export const addMonths = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export type HistoryPoint = {
  month: string;
  guests: number;
  revenue: number;
  expectedCost: number;
  actualCost: number | null;
  costPerGuest: number | null;
  costPct: number | null;
  budgetCost: number | null;
  budgetPct: number | null;
  cookedOzPerGuest: number | null;
};

export function historySeries(cfg: Config, recs: MonthRecord[], defaultBudget: Budget | null): HistoryPoint[] {
  return sortMonths(recs).map((rec) => {
    const prices = effectivePrices(cfg, rec);
    const exp = expectedUsage(cfg, rec.guests, { prices, rodizioPrice: rec.rodizioPrice });
    const act = actualUsage(cfg, rec);
    const revenue = rec.guests * rec.rodizioPrice;
    const b = budgetFor(rec, defaultBudget);
    const budgetCost = b ? budgetDollars(b, revenue, rec.guests) : null;
    return {
      month: rec.month,
      guests: rec.guests,
      revenue,
      expectedCost: exp.totals.cost,
      actualCost: act ? act.totals.cost : null,
      costPerGuest: act ? act.totals.costPerGuest : null,
      costPct: act ? act.totals.costPct : null,
      budgetCost,
      budgetPct: budgetCost !== null && revenue > 0 ? budgetCost / revenue : null,
      cookedOzPerGuest: act ? act.totals.cookedOzPerGuest : null,
    };
  });
}

/** The cooked-equivalent consumption mix actually seen in history (months with a count), rounded to 0.1% summing to 100. */
export function mixFromHistory(cfg: Config, recs: MonthRecord[]): { mix: Record<string, number>; totalOz: number; months: number; guests: number } | null {
  const used = recs.filter((r) => r.inventory && r.guests > 0);
  if (!used.length) return null;
  const cooked: Record<string, number> = Object.fromEntries(MEATS.map((m) => [m.id, 0]));
  let guests = 0;
  for (const r of used) {
    guests += r.guests;
    for (const m of MEATS) {
      const inv = r.inventory![m.id];
      if (!inv) continue;
      cooked[m.id] += Math.max(0, inv.begin + inv.purchases - inv.end) * (cfg.yields[m.id] / 100) * OZ_PER_LB;
    }
  }
  const total = sum(Object.values(cooked));
  if (total <= 0 || guests <= 0) return null;
  return { mix: normalizeMix(cooked), totalOz: round(total / guests, 1), months: used.length, guests };
}

/* ---------- budget ---------- */

export const budgetFor = (rec: MonthRecord, fallback: Budget | null): Budget | null => rec.budget ?? fallback;

export function budgetDollars(b: Budget, revenue: number, guests: number): number {
  if (b.mode === "dollars") return Math.max(0, b.value);
  if (b.mode === "pct") return (Math.max(0, b.value) / 100) * revenue;
  return Math.max(0, b.value) * guests;
}

export type BudgetRow = { id: string | "total"; budget: number; expected: number; actual: number | null; varExpected: number; varActual: number | null };

/** Budget vs expected vs actual per meat and in total. The total budget is split by each meat's share of expected cost. */
export function budgetCompare(cfg: Config, rec: MonthRecord, defaultBudget: Budget | null): { rows: BudgetRow[]; total: BudgetRow; budget: Budget | null } | null {
  const b = budgetFor(rec, defaultBudget);
  if (!b) return null;
  const prices = effectivePrices(cfg, rec);
  const exp = expectedUsage(cfg, rec.guests, { prices, rodizioPrice: rec.rodizioPrice });
  const act = actualUsage(cfg, rec);
  const totalBudget = budgetDollars(b, rec.guests * rec.rodizioPrice, rec.guests);
  const rows: BudgetRow[] = exp.rows.map((e) => {
    const budget = totalBudget * e.costShare;
    const actual = act ? act.rows.find((r) => r.id === e.id)!.cost : null;
    return { id: e.id, budget, expected: e.cost, actual, varExpected: e.cost - budget, varActual: actual === null ? null : actual - budget };
  });
  const aTotal = act ? act.totals.cost : null;
  return {
    rows,
    budget: b,
    total: { id: "total", budget: totalBudget, expected: exp.totals.cost, actual: aTotal, varExpected: exp.totals.cost - totalBudget, varActual: aTotal === null ? null : aTotal - totalBudget },
  };
}
