/**
 * End-of-night steak inventory: the nightly count, usage math, daily steak cost, week/month to date,
 * and the shareable summary snapshot. Pure: no React, no DOM, no storage.
 *
 * Steaks only. The count has six lines:
 *  - Picanha, Filet mignon, Beef ancho (ribeye), Fraldinha
 *  - Top sirloin butt: ONE line for Alcatra + Carne com alho + Parmesan beef. All three are cut from
 *    the same top sirloin butt (IMPS 184), and the garlic and parmesan beef are seasoned in house from it,
 *    so there is only one stock to count and one price to pay.
 *  - Beef ribs: optional, off by default (it is a rib, not a steak, and 38% yield skews steak totals).
 *
 * Usage for a night = last count + received (invoices dated in between + manual add) - tonight's count.
 */
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";
import { cookedOzPerGuest, rawLbPerGuest, OZ_PER_LB, type Budget, type Config } from "./calc";
import { MEATS } from "./meats";
import type { PostedInvoice } from "./invoice";
import { COVER_DEFS, COVER_IDS, coverTotals, hasCovers, sanitizeCoverCounts, type CoverCounts, type CoverId, type CoverRow } from "./covers";

/* ------------------------------------------------------------------ dates */

const DAY = 86_400_000;
const isIso = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
const utc = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const iso = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
};
export const addDays = (d: string, n: number) => iso(utc(d) + n * DAY);
export const diffDays = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);
/** Monday = 0. */
export const weekdayMon0 = (d: string) => (new Date(utc(d)).getUTCDay() + 6) % 7;
export const mondayOf = (d: string) => addDays(d, -weekdayMon0(d));
export const monthStart = (d: string) => d.slice(0, 7) + "-01";
export const daysInMonthOf = (d: string) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();
export const dayLabel = (d: string) => new Date(utc(d)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
export const longDayLabel = (d: string) => new Date(utc(d)).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r1 = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10_000) / 10_000;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/* ------------------------------------------------------------------ lines */

export type SteakLine = { id: string; label: string; sub?: string; meatIds: string[]; optional?: boolean };

export const STEAK_LINES: SteakLine[] = [
  { id: "picanha", label: "Picanha", sub: "Sirloin cap", meatIds: ["picanha"] },
  { id: "filet", label: "Filet mignon", sub: "Tenderloin", meatIds: ["filet"] },
  { id: "ancho", label: "Beef ancho", sub: "Ribeye", meatIds: ["ancho"] },
  { id: "fraldinha", label: "Fraldinha", sub: "Bottom sirloin flap", meatIds: ["fraldinha"] },
  { id: "sirloin", label: "Top sirloin butt", sub: "Alcatra + carne com alho + parmesan beef", meatIds: ["alcatra", "garlic", "parmbeef"] },
  { id: "beefribs", label: "Beef ribs", sub: "Optional, not a steak", meatIds: ["beefribs"], optional: true },
];
export const activeLines = (includeRibs: boolean) => STEAK_LINES.filter((l) => !l.optional || includeRibs);
export const LINE_IDS = STEAK_LINES.map((l) => l.id);

export type LineParams = {
  /** $/lb as purchased (the first meat's price, i.e. alcatra for the top sirloin butt). */
  price: number;
  /** Cooked edible weight per as-purchased lb, 0-1. */
  yieldFrac: number;
  /** Expected as-purchased lb per guest. */
  expLbPerGuest: number;
  /** Expected cooked oz per guest (from the consumption setup). */
  expOzPerGuest: number;
  /** Expected cost per guest at each member meat's own price. */
  expCostPerGuest: number;
};

/** Per-line expected usage per guest and price, from the consumption setup. */
export function lineParams(cfg: Config): Record<string, LineParams> {
  const oz = cookedOzPerGuest(cfg);
  const out: Record<string, LineParams> = {};
  for (const l of STEAK_LINES) {
    const ids = l.meatIds.filter((id) => MEATS.some((m) => m.id === id));
    const expLb = sum(ids.map((id) => rawLbPerGuest(oz[id], cfg.yields[id])));
    const expOz = sum(ids.map((id) => oz[id]));
    const expCost = sum(ids.map((id) => rawLbPerGuest(oz[id], cfg.yields[id]) * cfg.prices[id]));
    const fallback = (cfg.yields[ids[0]] ?? 65) / 100;
    out[l.id] = {
      price: cfg.prices[ids[0]],
      yieldFrac: expLb > 0 ? expOz / OZ_PER_LB / expLb : fallback,
      expLbPerGuest: expLb,
      expOzPerGuest: expOz,
      expCostPerGuest: expCost,
    };
  }
  return out;
}

/* -------------------------------------------------------------- count entry */

export type CountEntry = { state?: "raw" | "cooked"; pcs?: number; avg?: number; typed?: number };

/** Turn what was typed into as-purchased lb. Cooked weight is converted back through the yield. */
export function entryToLb(e: CountEntry, yieldFrac: number): number {
  const typed = e.pcs != null && e.avg != null ? e.pcs * e.avg : e.typed ?? 0;
  const lb = e.state === "cooked" && yieldFrac > 0 ? typed / yieldFrac : typed;
  return r2(Math.max(0, Number.isFinite(lb) ? lb : 0));
}

export type NightCount = {
  /** YYYY-MM-DD, the business date of the close. */
  date: string;
  /** Counted as-purchased lb by line id. */
  lbs: Record<string, number>;
  /** Manual add to received, by line id. */
  manual: Record<string, number>;
  /** How each row was typed, so it can be edited again. */
  entry?: Record<string, CountEntry>;
  foodSales: number;
  /** Meat-equivalent guests when `covers` is set; otherwise the typed guest count (legacy nights). */
  guests: number;
  /** Cover counts by menu category. Absent on nights saved before covers existed. */
  covers?: Record<CoverId, number>;
  sample?: boolean;
};

export type NightlyState = { counts: NightCount[]; includeRibs: boolean };
export const emptyNightly = (): NightlyState => ({ counts: [], includeRibs: false });

export const sortCounts = (c: NightCount[]) => [...c].sort((a, b) => a.date.localeCompare(b.date));
export const countOn = (counts: NightCount[], date: string) => counts.find((c) => c.date === date) ?? null;
export const lastCountBefore = (counts: NightCount[], date: string) => sortCounts(counts).filter((c) => c.date < date).pop() ?? null;

/** Sales, headcount and meat-equivalent guests for a night: from covers when present, else the stored totals. */
export function nightSales(c: NightCount, cfg: Config) {
  if (hasCovers(c.covers)) return coverTotals(c.covers, cfg.coverMenu, cfg.totalOz);
  return { sales: c.foodSales, headcount: c.guests, meatGuests: c.guests, saladGuests: c.guests, rows: [] as CoverRow[] };
}

/**
 * Expected cooked oz, raw lb and $ for one steak line from tonight's covers.
 * Mix covers scale the consumption setup; light picanha adds its cooked ounces to picanha only
 * (raw lb = cooked oz / 16 / picanha yield). Light lamb does not add steak usage.
 */
export function expectedFromCovers(lineId: string, covers: CoverCounts, cfg: Config): { oz: number; lb: number; cost: number } {
  const p = lineParams(cfg)[lineId];
  if (!p) return { oz: 0, lb: 0, cost: 0 };
  let oz = 0, lb = 0, cost = 0;
  const menu = cfg.coverMenu;
  for (const def of COVER_DEFS) {
    const n = covers[def.id] ?? 0;
    if (n <= 0) continue;
    if (def.kind === "mix") {
      const f = menu[def.id]?.factor ?? def.defaultFactor ?? 0;
      oz += n * f * p.expOzPerGuest;
      lb += n * f * p.expLbPerGuest;
      cost += n * f * p.expCostPerGuest;
    } else if (def.lineId === lineId) {
      const cooked = menu[def.id]?.cookedOz ?? def.defaultCookedOz ?? 0;
      const raw = p.yieldFrac > 0 ? cooked / OZ_PER_LB / p.yieldFrac : 0;
      oz += n * cooked;
      lb += n * raw;
      cost += n * raw * p.price;
    }
  }
  return { oz, lb, cost };
}



/** Pounds received on invoices dated after `fromExclusive` through `toInclusive`, for one steak line. */
export function receivedLbs(invoices: PostedInvoice[], line: SteakLine, fromExclusive: string | null, toInclusive: string): number {
  let total = 0;
  for (const inv of invoices) {
    if (inv.invoiceDate > toInclusive) continue;
    if (fromExclusive !== null && inv.invoiceDate <= fromExclusive) continue;
    // Without a previous count, only the day itself counts as "received today".
    if (fromExclusive === null && inv.invoiceDate !== toInclusive) continue;
    for (const l of inv.lines) if (line.meatIds.includes(l.meatId)) total += l.lbs;
  }
  return r2(total);
}

/* ------------------------------------------------------------ night detail */

export type SnapLine = {
  id: string;
  label: string;
  sub?: string;
  price: number;
  yieldPct: number;
  expLbPerGuest: number;
  expOz: number;
  expCostPerGuest: number;
  /** Last count before tonight (null when there is none or the line was not counted). */
  prev: number | null;
  received: number;
  manual: number;
  /** Tonight's count (null when the line was not counted). */
  tonight: number | null;
};

export type DayPoint = { d: string; lbs: number; cost: number; exp: number; guests: number; sales: number; headcount?: number; est?: boolean };

export type BudgetInfo = { mode: Budget["mode"]; value: number; share: number; daysInMonth: number };

export type NightSnapshot = {
  v: 1;
  restaurant: string;
  date: string;
  sample?: boolean;
  includeRibs: boolean;
  flagPct: number;
  lines: SnapLine[];
  guests: number;
  foodSales: number;
  /** Headcount (sum of covers). Absent on older links; then it equals `guests`. */
  headcount?: number;
  /** Cover mix frozen into the link. Absent on older links that only had guests and food sales. */
  covers?: CoverRow[];
  /** Date of the previous count, or null for the first count. */
  prevDate: string | null;
  /** Days between the previous count and tonight (1 = normal). */
  spanDays: number;
  /** Daily points before tonight, back to the start of the current week and month. */
  days: DayPoint[];
  budget?: BudgetInfo;
  notes?: string;
};

/** Every line's usage for one counted night, from counts + invoices. `span` > 1 means days were skipped. */
export function nightDetail(counts: NightCount[], invoices: PostedInvoice[], cfg: Config, includeRibs: boolean, date: string) {
  const night = countOn(counts, date);
  if (!night) return null;
  const prev = lastCountBefore(counts, date);
  const params = lineParams(cfg);
  const span = prev ? diffDays(prev.date, date) : 1;
  const lines: SnapLine[] = activeLines(includeRibs).map((l) => {
    const p = params[l.id];
    const received = receivedLbs(invoices, l, prev?.date ?? null, date);
    const prevLb = prev && prev.lbs[l.id] != null ? prev.lbs[l.id] : null;
    return {
      id: l.id,
      label: l.label,
      ...(l.sub ? { sub: l.sub } : {}),
      price: r4(p.price),
      yieldPct: r2(p.yieldFrac * 100),
      expLbPerGuest: r4(p.expLbPerGuest),
      expOz: r4(p.expOzPerGuest),
      expCostPerGuest: r4(p.expCostPerGuest),
      prev: prevLb,
      received,
      manual: night.manual[l.id] ?? 0,
      tonight: night.lbs[l.id] ?? null,
    };
  });
  const sales = nightSales(night, cfg);
  if (hasCovers(night.covers) && sales.meatGuests > 0) {
    for (const l of lines) {
      const e = expectedFromCovers(l.id, night.covers!, cfg);
      l.expOz = r4(e.oz / sales.meatGuests);
      l.expLbPerGuest = r4(e.lb / sales.meatGuests);
      l.expCostPerGuest = r4(e.cost / sales.meatGuests);
    }
  }
  return { night, prev, span, lines, sales: sales.sales, guests: sales.meatGuests, headcount: sales.headcount, covers: sales.rows };
}

/** One day's figures from a night's lines: used lb (per day), cost, expected cost. Lines with a missing count or an impossible one (more left than was available) are skipped. */
export function dayFigures(lines: SnapLine[], guests: number, span: number) {
  let lbs = 0;
  let cost = 0;
  let exp = 0;
  for (const l of lines) {
    if (l.prev === null || l.tonight === null) continue;
    const used = (l.prev + l.received + l.manual - l.tonight) / Math.max(1, span);
    if (used < -0.05) continue; // more left than was ever there: a miscount, left out rather than netted against the others
    lbs += used;
    cost += used * l.price;
    exp += l.expCostPerGuest * guests;
  }
  return { lbs: r2(lbs), cost: r2(cost), exp: r2(exp) };
}

/**
 * Daily steak cost for every day between the first and last count. A gap between two counts (a missed
 * night) is spread evenly over the days in it; those days are marked `est` and borrow the guests and
 * sales of the night that was counted.
 */
export function dailySeries(counts: NightCount[], invoices: PostedInvoice[], cfg: Config, includeRibs: boolean): DayPoint[] {
  const out: DayPoint[] = [];
  for (const c of sortCounts(counts)) {
    const d = nightDetail(counts, invoices, cfg, includeRibs, c.date);
    if (!d || !d.prev) continue;
    const f = dayFigures(d.lines, d.guests, d.span);
    for (let i = d.span - 1; i >= 0; i--) {
      out.push({ d: addDays(c.date, -i), lbs: f.lbs, cost: f.cost, exp: f.exp, guests: d.guests, sales: d.sales, ...(d.headcount !== d.guests ? { headcount: d.headcount } : {}), ...(d.span > 1 ? { est: true } : {}) });
    }
  }
  return out;
}

/** Share of the whole meat budget that the steaks represent, from expected cost. */
export function steakShare(cfg: Config, includeRibs: boolean): number {
  const oz = cookedOzPerGuest(cfg);
  const cost = (id: string) => rawLbPerGuest(oz[id], cfg.yields[id]) * cfg.prices[id];
  const all = sum(MEATS.map((m) => cost(m.id)));
  const ids = new Set(activeLines(includeRibs).flatMap((l) => l.meatIds));
  return all > 0 ? sum([...ids].map(cost)) / all : 0;
}

/** Build the snapshot behind the summary page. Returns null when there is no count for `date`. */
export function buildNightSnapshot(
  counts: NightCount[],
  invoices: PostedInvoice[],
  cfg: Config,
  opts: { date: string; includeRibs: boolean; restaurant?: string; budget?: Budget | null; notes?: string },
): NightSnapshot | null {
  const d = nightDetail(counts, invoices, cfg, opts.includeRibs, opts.date);
  if (!d) return null;
  const from = addDays(opts.date, -1);
  const floor = [mondayOf(opts.date), monthStart(opts.date)].sort()[0];
  const days = dailySeries(counts, invoices, cfg, opts.includeRibs).filter((p) => p.d >= floor && p.d <= from);
  return {
    v: 1,
    restaurant: opts.restaurant ?? "Sample Churrascaria",
    date: opts.date,
    ...(d.night.sample ? { sample: true } : {}),
    includeRibs: opts.includeRibs,
    flagPct: cfg.flagPct,
    lines: d.lines,
    guests: d.guests,
    foodSales: d.sales,
    ...(d.headcount !== d.guests ? { headcount: d.headcount } : {}),
    ...(hasCovers(d.night.covers) ? { covers: d.covers } : {}),
    prevDate: d.prev?.date ?? null,
    spanDays: d.span,
    days,
    ...(opts.budget ? { budget: { mode: opts.budget.mode, value: opts.budget.value, share: r4(steakShare(cfg, opts.includeRibs)), daysInMonth: daysInMonthOf(opts.date) } } : {}),
    ...(opts.notes ? { notes: opts.notes } : {}),
  };
}

/* ------------------------------------------------------------------ summary */

export type Tone = "success" | "warning" | "danger";
export type FlagKind = "ok" | "over" | "under" | "check" | "nocount" | "noguests";
export type LineRow = {
  id: string;
  label: string;
  sub?: string;
  prev: number | null;
  received: number;
  manual: number;
  tonight: number | null;
  /** lb used in total since the last count (null when a count is missing). */
  used: number | null;
  /** lb used per day (used / span). */
  usedPerDay: number | null;
  cost: number | null;
  expCost: number;
  /** Cooked-equivalent oz per guest actually used, and expected (consumption setup). */
  usedOz: number | null;
  expOz: number;
  varPct: number | null;
  flag: { kind: FlagKind; tone: Tone; text: string };
};
export type PeriodStats = {
  id: "wtd" | "mtd";
  label: string;
  /** Calendar days elapsed in the period through tonight. */
  daysElapsed: number;
  /** Days that have a usage figure, and how many of those are estimated (spread over a gap). */
  daysCovered: number;
  daysEstimated: number;
  cost: number;
  expCost: number;
  sales: number;
  guests: number;
  headcount: number;
  lbs: number;
  costPct: number | null;
  expCostPct: number | null;
  costPerGuest: number | null;
  expCostPerGuest: number | null;
  lbsPerGuest: number | null;
  budget: number | null;
  budgetPct: number | null;
  varBudget: number | null;
  trend: DayPoint[];
};
export type NightSummary = {
  snapshot: NightSnapshot;
  rows: LineRow[];
  totals: {
    cost: number;
    expCost: number;
    varAmt: number;
    varPct: number | null;
    costPct: number | null;
    costPerGuest: number | null;
    expCostPerGuest: number | null;
    lbs: number;
    lbsPerGuest: number | null;
    missing: number;
  };
  gap: { days: number; since: string } | null;
  periods: PeriodStats[];
  narrative: string;
};

const money0 = (n: number) => (n < 0 ? "-" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
const money2 = (n: number) => (n < 0 ? "-" : "") + "$" + Math.abs(n).toFixed(2);
const pct1 = (f: number) => (f * 100).toFixed(1) + "%";
const formatNum = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n >= 20 ? 0 : 1 });

export function lineRows(s: NightSnapshot): LineRow[] {
  const span = Math.max(1, s.spanDays);
  return s.lines.map((l) => {
    const known = l.prev !== null && l.tonight !== null;
    const used = known ? r2(l.prev! + l.received + l.manual - l.tonight!) : null;
    const perDay = used === null ? null : used / span;
    const yieldFrac = l.yieldPct / 100;
    const usedOz = perDay !== null && s.guests > 0 ? (perDay * OZ_PER_LB * yieldFrac) / s.guests : null;
    const varPct = usedOz !== null && l.expOz > 0 ? usedOz / l.expOz - 1 : null;
    let flag: LineRow["flag"];
    if (!known) flag = { kind: "nocount", tone: "warning", text: l.tonight === null ? "Not counted" : "No last count" };
    else if (perDay! < -0.05) flag = { kind: "check", tone: "danger", text: "Check count" };
    else if (s.guests <= 0) flag = { kind: "noguests", tone: "warning", text: "No guests" };
    else if (varPct! > s.flagPct / 100) flag = { kind: "over", tone: varPct! > (s.flagPct * 2) / 100 ? "danger" : "warning", text: "Over" };
    else if (varPct! < -s.flagPct / 100) flag = { kind: "under", tone: "warning", text: "Under" };
    else flag = { kind: "ok", tone: "success", text: "On target" };
    return {
      id: l.id,
      label: l.label,
      ...(l.sub ? { sub: l.sub } : {}),
      prev: l.prev,
      received: l.received,
      manual: l.manual,
      tonight: l.tonight,
      used,
      usedPerDay: perDay === null ? null : r2(perDay),
      cost: perDay === null ? null : r2(perDay * l.price),
      expCost: r2(l.expCostPerGuest * s.guests),
      usedOz,
      expOz: l.expOz,
      varPct,
      flag,
    };
  });
}

function period(s: NightSnapshot, today: DayPoint | null, id: "wtd" | "mtd"): PeriodStats {
  const start = id === "wtd" ? mondayOf(s.date) : monthStart(s.date);
  const pts = [...s.days, ...(today ? [today] : [])].filter((p) => p.d >= start && p.d <= s.date);
  const cost = sum(pts.map((p) => p.cost));
  const exp = sum(pts.map((p) => p.exp));
  const sales = sum(pts.map((p) => p.sales));
  const guests = sum(pts.map((p) => p.guests));
  const headcount = sum(pts.map((p) => p.headcount ?? p.guests));
  const lbs = sum(pts.map((p) => p.lbs));
  const elapsed = diffDays(start, s.date) + 1;
  let budget: number | null = null;
  if (s.budget) {
    const b = s.budget;
    budget = b.mode === "pct" ? (b.value / 100) * sales * b.share : b.mode === "perGuest" ? b.value * guests * b.share : b.value * b.share * (elapsed / b.daysInMonth);
  }
  return {
    id,
    label: id === "wtd" ? "Week to date" : "Month to date",
    daysElapsed: elapsed,
    daysCovered: pts.length,
    daysEstimated: pts.filter((p) => p.est).length,
    cost: r2(cost),
    expCost: r2(exp),
    sales: r2(sales),
    guests,
    headcount,
    lbs: r1(lbs),
    costPct: sales > 0 ? cost / sales : null,
    expCostPct: sales > 0 ? exp / sales : null,
    costPerGuest: guests > 0 ? cost / guests : null,
    expCostPerGuest: guests > 0 ? exp / guests : null,
    lbsPerGuest: guests > 0 ? lbs / guests : null,
    budget: budget === null ? null : r2(budget),
    budgetPct: budget !== null && sales > 0 ? budget / sales : null,
    varBudget: budget === null ? null : r2(cost - budget),
    trend: pts.slice(-14),
  };
}

export function summarizeNight(s: NightSnapshot): NightSummary {
  const rows = lineRows(s);
  const known = rows.filter((r) => r.cost !== null && r.flag.kind !== "check");
  const cost = sum(known.map((r) => r.cost!));
  const expCost = sum(known.map((r) => r.expCost));
  const lbs = sum(known.map((r) => r.usedPerDay!));
  const totals = {
    cost: r2(cost),
    expCost: r2(expCost),
    varAmt: r2(cost - expCost),
    varPct: expCost > 0 ? cost / expCost - 1 : null,
    costPct: s.foodSales > 0 ? cost / s.foodSales : null,
    costPerGuest: s.guests > 0 ? cost / s.guests : null,
    expCostPerGuest: s.guests > 0 ? expCost / s.guests : null,
    lbs: r1(lbs),
    lbsPerGuest: s.guests > 0 ? lbs / s.guests : null,
    missing: rows.length - known.length,
  };
  const today: DayPoint | null = known.length ? { d: s.date, lbs: r2(lbs), cost: r2(cost), exp: r2(expCost), guests: s.guests, sales: s.foodSales, ...(s.headcount != null && s.headcount !== s.guests ? { headcount: s.headcount } : {}), ...(s.spanDays > 1 ? { est: true } : {}) } : null;
  // Days spread over a gap before tonight are already in `days` (dailySeries emits them with the counted night).
  const periods = (["wtd", "mtd"] as const).map((id) => period(s, today, id));
  const gap = s.spanDays > 1 && s.prevDate ? { days: s.spanDays, since: s.prevDate } : null;
  const summary: NightSummary = { snapshot: s, rows, totals, gap, periods, narrative: "" };
  summary.narrative = nightNarrative(summary);
  return summary;
}

export function nightNarrative(s: NightSummary): string {
  const t = s.totals;
  const snap = s.snapshot;
  const parts: string[] = [];
  if (s.rows.every((r) => r.cost === null)) {
    return `${longDayLabel(snap.date)}: ${snap.prevDate ? "no steak line has both a last count and a count tonight" : "this is the first count, so usage starts with the next night's count"}.`;
  }
  const dir = t.varPct === null ? "" : Math.abs(t.varPct) < 0.005 ? "right on" : t.varPct > 0 ? `${pct1(t.varPct)} over` : `${pct1(-t.varPct)} under`;
  const guestBit = snap.covers?.length
    ? `${formatNum(snap.guests)} meat-equivalent guests (${(snap.headcount ?? snap.guests).toLocaleString("en-US")} covers)`
    : `${snap.guests.toLocaleString("en-US")} guests`;
  const salesBit = t.costPct !== null ? `, ${pct1(t.costPct)} of ${money0(snap.foodSales)} food sales, ${money2(t.costPerGuest ?? 0)} a guest` : "";
  parts.push(`Steaks cost ${money0(t.cost)} on ${guestBit}${salesBit}${dir ? `, ${dir} the ${money0(t.expCost)} expected` : ""}.`);
  const off = s.rows.filter((r) => r.flag.kind === "over" || r.flag.kind === "under" || r.flag.kind === "check");
  if (off.length) parts.push(`${off.map((r) => `${r.label} ${r.flag.kind === "check" ? "needs a recount" : r.flag.kind} (${r.varPct === null ? "" : (r.varPct > 0 ? "+" : "") + pct1(r.varPct)})`).join(", ")}.`);
  else parts.push("Every steak is within the flag range.");
  if (s.gap) parts.push(`The last count was ${dayLabel(s.gap.since)}, so usage is spread over ${s.gap.days} days.`);
  for (const p of s.periods) {
    if (p.costPct === null) continue;
    parts.push(`${p.label}: ${money0(p.cost)} (${pct1(p.costPct)} of sales${p.budgetPct !== null ? `, budget ${pct1(p.budgetPct)}` : ""}).`);
  }
  return parts.join(" ");
}

/* ------------------------------------------------------------------ sharing */

export const NIGHT_ROUTE = "#/night/";
export const encodeNight = (s: NightSnapshot) => compressToEncodedURIComponent(JSON.stringify(s));
export function decodeNight(encoded: string): NightSnapshot | null {
  try {
    const json = decompressFromEncodedURIComponent(encoded);
    return json ? sanitizeNight(JSON.parse(json)) : null;
  } catch {
    return null;
  }
}
export const nightUrl = (base: string, s: NightSnapshot) => `${base.replace(/#.*$/, "")}${NIGHT_ROUTE}${encodeNight(s)}`;
export const nightFromHash = (hash: string): string | null => (hash.startsWith(NIGHT_ROUTE) ? hash.slice(NIGHT_ROUTE.length) : null);

const str = (x: unknown, max = 80) => (typeof x === "string" ? x.slice(0, max) : "");
const numb = (x: unknown, lo = -1e9, hi = 1e9) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : null);

function sanitizeSnapCovers(raw: unknown): CoverRow[] {
  if (!Array.isArray(raw)) return [];
  const out: CoverRow[] = [];
  for (const c of raw.slice(0, 8)) {
    const r = (c ?? {}) as Record<string, unknown>;
    const id = str(r.id, 20) as CoverId;
    if (!(COVER_IDS as readonly string[]).includes(id)) continue;
    const count = numb(r.count, 0, 1e6);
    const price = numb(r.price, 0, 1e5);
    const sales = numb(r.sales, 0, 1e8);
    const factor = numb(r.factor, 0, 5);
    if (count === null || price === null || sales === null || factor === null) continue;
    const def = COVER_DEFS.find((d) => d.id === id);
    out.push({
      id,
      label: str(r.label, 40) || def?.label || id,
      count: Math.round(count),
      price,
      sales,
      factor,
      meatGuests: numb(r.meatGuests, 0, 1e6) ?? r4(count * factor),
      hint: str(r.hint, 120) || def?.hint || "",
      ...(numb(r.cookedOz, 0, 40) !== null ? { cookedOz: numb(r.cookedOz, 0, 40)! } : {}),
      ...(str(r.lineId, 20) ? { lineId: str(r.lineId, 20) } : {}),
      ...(r.outsideSteak === true ? { outsideSteak: true } : {}),
    });
  }
  return out;
}

/** Links are untrusted input: validate everything, cap strings and lists. */
export function sanitizeNight(raw: unknown): NightSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1 || !isIso(o.date)) return null;
  const lines: SnapLine[] = [];
  for (const l of (Array.isArray(o.lines) ? o.lines : []).slice(0, 12)) {
    const r = (l ?? {}) as Record<string, unknown>;
    const id = str(r.id, 20);
    const price = numb(r.price, 0, 1000);
    const yieldPct = numb(r.yieldPct, 1, 100);
    const expLb = numb(r.expLbPerGuest, 0, 10);
    const expOz = numb(r.expOz, 0, 100);
    const expCost = numb(r.expCostPerGuest, 0, 1000);
    if (!id || price === null || yieldPct === null || expLb === null || expOz === null || expCost === null) continue;
    lines.push({
      id,
      label: str(r.label, 40) || id,
      ...(r.sub ? { sub: str(r.sub, 60) } : {}),
      price,
      yieldPct,
      expLbPerGuest: expLb,
      expOz,
      expCostPerGuest: expCost,
      prev: r.prev === null ? null : numb(r.prev, -1e5, 1e5),
      received: numb(r.received, 0, 1e5) ?? 0,
      manual: numb(r.manual, 0, 1e5) ?? 0,
      tonight: r.tonight === null ? null : numb(r.tonight, 0, 1e5),
    });
  }
  if (!lines.length) return null;
  const days: DayPoint[] = [];
  for (const p of (Array.isArray(o.days) ? o.days : []).slice(0, 62)) {
    const r = (p ?? {}) as Record<string, unknown>;
    const lbs = numb(r.lbs);
    const cost = numb(r.cost);
    const exp = numb(r.exp);
    const guests = numb(r.guests, 0, 1e6);
    const sales = numb(r.sales, 0, 1e8);
    if (!isIso(r.d) || lbs === null || cost === null || exp === null || guests === null || sales === null) continue;
    days.push({ d: r.d, lbs, cost, exp, guests, sales, ...(numb(r.headcount, 0, 1e6) !== null && numb(r.headcount, 0, 1e6) !== guests ? { headcount: numb(r.headcount, 0, 1e6)! } : {}), ...(r.est ? { est: true } : {}) });
  }
  const b = o.budget as Record<string, unknown> | undefined;
  const mode = b?.mode === "pct" || b?.mode === "dollars" || b?.mode === "perGuest" ? b.mode : null;
  const bv = numb(b?.value, 0, 1e8);
  const share = numb(b?.share, 0, 1);
  const dim = numb(b?.daysInMonth, 28, 31);
  return {
    v: 1,
    restaurant: str(o.restaurant, 80) || "Restaurant",
    date: o.date,
    ...(o.sample === true ? { sample: true } : {}),
    includeRibs: o.includeRibs === true,
    flagPct: numb(o.flagPct, 0, 100) ?? 5,
    lines,
    guests: numb(o.guests, 0, 1e6) ?? 0,
    foodSales: numb(o.foodSales, 0, 1e8) ?? 0,
    ...(numb(o.headcount, 0, 1e6) !== null ? { headcount: Math.round(numb(o.headcount, 0, 1e6)!) } : {}),
    ...((covers) => (covers.length ? { covers } : {}))(sanitizeSnapCovers(o.covers)),
    prevDate: isIso(o.prevDate) ? o.prevDate : null,
    spanDays: Math.round(numb(o.spanDays, 1, 366) ?? 1),
    days,
    ...(mode && bv !== null && share !== null && dim !== null ? { budget: { mode, value: bv, share, daysInMonth: Math.round(dim) } } : {}),
    ...(typeof o.notes === "string" && o.notes ? { notes: o.notes.slice(0, 2000) } : {}),
  };
}

/* ------------------------------------------------------- sanitize / export */

export function sanitizeNightly(raw: unknown): NightlyState {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const counts: NightCount[] = [];
  for (const c of (Array.isArray(o.counts) ? o.counts : []).slice(0, 800)) {
    const r = (c ?? {}) as Record<string, unknown>;
    if (!isIso(r.date)) continue;
    const pick = (src: unknown) => {
      const out: Record<string, number> = {};
      if (src && typeof src === "object") for (const id of LINE_IDS) {
        const v = numb((src as Record<string, unknown>)[id], 0, 1e5);
        if (v !== null) out[id] = v;
      }
      return out;
    };
    const entry: Record<string, CountEntry> = {};
    if (r.entry && typeof r.entry === "object") for (const id of LINE_IDS) {
      const e = (r.entry as Record<string, unknown>)[id] as Record<string, unknown> | undefined;
      if (!e) continue;
      entry[id] = {
        ...(e.state === "cooked" ? { state: "cooked" as const } : {}),
        ...(numb(e.pcs, 0, 1e5) !== null ? { pcs: numb(e.pcs, 0, 1e5)! } : {}),
        ...(numb(e.avg, 0, 1e3) !== null ? { avg: numb(e.avg, 0, 1e3)! } : {}),
        ...(numb(e.typed, 0, 1e5) !== null ? { typed: numb(e.typed, 0, 1e5)! } : {}),
      };
    }
    const lbs = pick(r.lbs);
    if (!Object.keys(lbs).length) continue;
    const covers = sanitizeCoverCounts(r.covers);
    counts.push({ date: r.date, lbs, manual: pick(r.manual), ...(Object.keys(entry).length ? { entry } : {}), foodSales: numb(r.foodSales, 0, 1e8) ?? 0, guests: Math.round((numb(r.guests, 0, 1e6) ?? 0) * 10) / 10, ...(covers ? { covers } : {}), ...(r.sample === true ? { sample: true } : {}) });
  }
  const seen = new Map(counts.map((c) => [c.date, c]));
  return { counts: sortCounts([...seen.values()]), includeRibs: o.includeRibs === true };
}

export const NIGHTLY_EXPORT_HEADER = ["date", "line_id", "line", "counted_lb", "manual_received_lb", "food_sales", "guests", "include_ribs", "sample", ...COVER_IDS];

/** Rows for the "# nightly" section of the history CSV: one row per steak line per night. */
export function nightlyRows(n: NightlyState): (string | number)[][] {
  const rows: (string | number)[][] = [NIGHTLY_EXPORT_HEADER];
  for (const c of sortCounts(n.counts)) {
    for (const l of STEAK_LINES) {
      if (c.lbs[l.id] == null) continue;
      rows.push([c.date, l.id, l.label, c.lbs[l.id], c.manual[l.id] ?? 0, c.foodSales, c.guests, n.includeRibs ? "yes" : "no", c.sample ? "sample" : "", ...COVER_IDS.map((id) => c.covers?.[id] ?? "")]);
    }
  }
  return rows;
}

export function parseNightlyRows(table: string[][]): NightlyState | null {
  if (table.length < 2) return null;
  const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const idx = (n: string) => header.indexOf(n);
  if (idx("date") < 0 || idx("line_id") < 0 || idx("counted_lb") < 0) return null;
  const colOf = (id: CoverId) => {
    const snake = id.replace(/[A-Z]/g, (m) => "_" + m.toLowerCase());
    const i = idx(id.toLowerCase());
    return i >= 0 ? i : idx(snake);
  };
  const byDate = new Map<string, { lbs: Record<string, number>; manual: Record<string, number>; foodSales: number; guests: number; sample: boolean; covers: Record<CoverId, number> }>();
  let includeRibs = false;
  for (const cells of table.slice(1)) {
    const date = cells[idx("date")]?.trim();
    const id = cells[idx("line_id")]?.trim();
    const lb = Number(cells[idx("counted_lb")]);
    if (!isIso(date) || !LINE_IDS.includes(id) || !Number.isFinite(lb) || lb < 0) continue;
    const n = byDate.get(date) ?? { lbs: {}, manual: {}, foodSales: 0, guests: 0, sample: false, covers: {} as Record<CoverId, number> };
    n.lbs[id] = lb;
    const m = Number(cells[idx("manual_received_lb")]);
    if (Number.isFinite(m) && m > 0) n.manual[id] = m;
    const fs = Number(cells[idx("food_sales")]);
    const g = Number(cells[idx("guests")]);
    if (Number.isFinite(fs) && fs >= 0) n.foodSales = fs;
    if (Number.isFinite(g) && g >= 0) n.guests = Math.round(g * 10) / 10;
    if ((cells[idx("sample")] ?? "").trim().toLowerCase() === "sample") n.sample = true;
    if ((cells[idx("include_ribs")] ?? "").trim().toLowerCase() === "yes") includeRibs = true;
    for (const cid of COVER_IDS) {
      const i = colOf(cid);
      if (i < 0) continue;
      const v = Number(cells[i]);
      if (Number.isFinite(v) && v >= 0) n.covers[cid] = Math.round(v);
    }
    byDate.set(date, n);
  }
  const counts = sortCounts([...byDate.entries()].map(([date, n]) => {
    const covers = sanitizeCoverCounts(n.covers);
    return { date, lbs: n.lbs, manual: n.manual, foodSales: n.foodSales, guests: n.guests, ...(covers ? { covers } : {}), ...(n.sample ? { sample: true } : {}) };
  }));
  return counts.length ? { counts, includeRibs } : null;
}

/** Merge imported nights over existing ones (same date is replaced). */
export const mergeNightly = (existing: NightlyState, incoming: NightlyState): NightlyState => ({
  includeRibs: existing.includeRibs || incoming.includeRibs,
  counts: sortCounts([...existing.counts.filter((c) => !incoming.counts.some((i) => i.date === c.date)), ...incoming.counts]),
});
