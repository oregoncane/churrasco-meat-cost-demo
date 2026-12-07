/**
 * Floor-level rodizio cost control, on top of the order guide, consumption setup and cover menu:
 *  - Shift weigh-back: meat pulled to the grill minus meat returned from the floor = meat consumed.
 *  - Cost per (weighted) guest by cut and by daypart (lunch/dinner x weekday/weekend) against a target.
 *  - Butcher yield logs by cut and supplier (raw, trim, cooked), with a slip alert against the target yield.
 *  - Salad bar (market table) as its own cost center.
 *  - Prep / thaw forecast for a day from past covers and consumed lb per guest.
 *  - Location comparison.
 * Pure: no React, no DOM, no storage.
 *
 * Weights: pulled lb is as-purchased (raw, trimmed and skewered) weight from the walk-in. Returned meat comes
 * back cooked, so it is weighed cooked and turned back into as-purchased lb through the cut's yield
 * (order guide yield %). Consumed lb = pulled - returned (as-purchased).
 */
import { expectedUsage, OZ_PER_LB, sum, type Config } from "./calc";
import { MEATS } from "./meats";
import { COVER_DEFS, COVER_IDS, coverTotals, sanitizeCoverCounts, type CoverId } from "./covers";
import { addDays, diffDays, mondayOf, weekdayMon0 } from "./nightly";

export const GRAMS_PER_LB = 453.592;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const numb = (x: unknown, lo = 0, hi = 1e6): number | null => (typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : null);
const isIso = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
const str = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const MEAT_IDS = MEATS.map((m) => m.id);

/* ------------------------------------------------------------------ dayparts */

export type Daypart = "lunch" | "dinner";
export const DAYPARTS: Daypart[] = ["lunch", "dinner"];
export type DayType = "weekday" | "weekend";
/** Saturday and Sunday are the weekend. */
export const dayType = (date: string): DayType => (weekdayMon0(date) >= 5 ? "weekend" : "weekday");
export type DaypartGroup = `${Daypart}-${DayType}`;
export const DAYPART_GROUPS: { id: DaypartGroup; label: string }[] = [
  { id: "lunch-weekday", label: "Weekday lunch" },
  { id: "dinner-weekday", label: "Weekday dinner" },
  { id: "lunch-weekend", label: "Weekend lunch" },
  { id: "dinner-weekend", label: "Weekend dinner" },
];
export const groupOf = (date: string, daypart: Daypart): DaypartGroup => `${daypart}-${dayType(date)}`;

/* ------------------------------------------------------------------ state */

export type ShiftLog = {
  /** `${date}-${daypart}` */
  id: string;
  date: string;
  daypart: Daypart;
  /** Covers by menu category for this shift (typed, or imported from the POS). */
  covers?: Record<CoverId, number>;
  /** As-purchased lb pulled to the grill, by meat id. */
  pulled: Record<string, number>;
  /** Cooked lb weighed back from the floor, by meat id. */
  returned: Record<string, number>;
  sample?: boolean;
};

export type YieldLog = {
  id: string;
  date: string;
  supplier: string;
  meatId: string;
  /** As received (as-purchased) lb. */
  rawLb: number;
  /** Fat, silver skin, bone and other trim removed by the butcher. */
  trimLb: number;
  /** Cooked, servable lb from that raw weight (test cook or full batch). */
  cookedLb: number;
  sample?: boolean;
};

export const SALAD_CATEGORIES = [
  { id: "produce", label: "Produce", short: "Produce" },
  { id: "cheese", label: "Cheese & charcuterie", short: "Cheese" },
  { id: "hot", label: "Hot sides (feijoada, rice, potatoes)", short: "Hot sides" },
  { id: "bread", label: "Pão de queijo & bread", short: "Bread" },
  { id: "other", label: "Dressings, oils & other", short: "Other" },
] as const;
export type SaladCategory = (typeof SALAD_CATEGORIES)[number]["id"];

export type SaladWeek = {
  /** Monday, YYYY-MM-DD. */
  weekStart: string;
  purchases: Record<SaladCategory, number>;
  /** Salad bar inventory value at the start and end of the week, $. */
  beginInv: number;
  endInv: number;
  sample?: boolean;
};

export type RodizioSettings = {
  /** Target meat cost per weighted guest; null = the expected cost per guest from the consumption setup. */
  targetCostPerGuest: number | null;
  /** Flag a daypart or cut when it is this many percent over target. */
  overTargetPct: number;
  /** Alert when a cut's recent yield is this many points under the target yield. */
  yieldAlertPts: number;
  /** Salad bar cost per weighted guest target. */
  saladTarget: number;
  /** Extra prep on top of the forecast, percent. */
  prepBufferPct: number;
  /** Name of this location in the comparison. */
  locationName: string;
};

export type RodizioState = {
  shifts: ShiftLog[];
  yields: YieldLog[];
  salad: SaladWeek[];
  settings: RodizioSettings;
  /** POS item name (lowercase) -> cover id, or "ignore". */
  posAliases: Record<string, CoverId | "ignore">;
};

export const defaultRodizioSettings = (): RodizioSettings => ({
  targetCostPerGuest: null,
  overTargetPct: 5,
  yieldAlertPts: 3,
  saladTarget: 3.4,
  prepBufferPct: 10,
  locationName: "This restaurant",
});

export const emptyRodizio = (): RodizioState => ({ shifts: [], yields: [], salad: [], settings: defaultRodizioSettings(), posAliases: {} });

export const shiftId = (date: string, daypart: Daypart) => `${date}-${daypart}`;
export const sortShifts = (s: ShiftLog[]) => [...s].sort((a, b) => a.date.localeCompare(b.date) || DAYPARTS.indexOf(a.daypart) - DAYPARTS.indexOf(b.daypart));
export const emptySalad = (): Record<SaladCategory, number> => Object.fromEntries(SALAD_CATEGORIES.map((c) => [c.id, 0])) as Record<SaladCategory, number>;

/* ------------------------------------------------------------------ sanitize */

function pickMeats(src: unknown, max = 1e4): Record<string, number> {
  const out: Record<string, number> = {};
  if (src && typeof src === "object") for (const id of MEAT_IDS) {
    const v = numb((src as Record<string, unknown>)[id], 0, max);
    if (v !== null && v > 0) out[id] = v;
  }
  return out;
}

export function sanitizeRodizio(raw: unknown): RodizioState {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const shifts = new Map<string, ShiftLog>();
  for (const x of (Array.isArray(o.shifts) ? o.shifts : []).slice(0, 2000)) {
    const r = (x ?? {}) as Record<string, unknown>;
    if (!isIso(r.date) || (r.daypart !== "lunch" && r.daypart !== "dinner")) continue;
    const covers = sanitizeCoverCounts(r.covers);
    const s: ShiftLog = { id: shiftId(r.date, r.daypart), date: r.date, daypart: r.daypart, ...(covers ? { covers } : {}), pulled: pickMeats(r.pulled), returned: pickMeats(r.returned), ...(r.sample === true ? { sample: true } : {}) };
    shifts.set(s.id, s);
  }
  const yields: YieldLog[] = [];
  for (const x of (Array.isArray(o.yields) ? o.yields : []).slice(0, 2000)) {
    const r = (x ?? {}) as Record<string, unknown>;
    const raw = numb(r.rawLb, 0.01, 1e4);
    const trim = numb(r.trimLb, 0, 1e4);
    const cooked = numb(r.cookedLb, 0, 1e4);
    if (!isIso(r.date) || !MEAT_IDS.includes(r.meatId as string) || raw === null || trim === null || cooked === null || trim > raw || cooked > raw) continue;
    yields.push({ id: str(r.id, 60) || `y-${r.date}-${r.meatId}-${yields.length}`, date: r.date, supplier: str(r.supplier, 60) || "Unknown supplier", meatId: r.meatId as string, rawLb: raw, trimLb: trim, cookedLb: cooked, ...(r.sample === true ? { sample: true } : {}) });
  }
  const salad = new Map<string, SaladWeek>();
  for (const x of (Array.isArray(o.salad) ? o.salad : []).slice(0, 520)) {
    const r = (x ?? {}) as Record<string, unknown>;
    if (!isIso(r.weekStart)) continue;
    const p = (r.purchases ?? {}) as Record<string, unknown>;
    const purchases = emptySalad();
    for (const c of SALAD_CATEGORIES) purchases[c.id] = numb(p[c.id], 0, 1e6) ?? 0;
    const ws = mondayOf(r.weekStart);
    salad.set(ws, { weekStart: ws, purchases, beginInv: numb(r.beginInv, 0, 1e6) ?? 0, endInv: numb(r.endInv, 0, 1e6) ?? 0, ...(r.sample === true ? { sample: true } : {}) });
  }
  const s = (o.settings ?? {}) as Record<string, unknown>;
  const d = defaultRodizioSettings();
  const settings: RodizioSettings = {
    targetCostPerGuest: s.targetCostPerGuest === null || s.targetCostPerGuest === undefined ? null : numb(s.targetCostPerGuest, 0, 1000) ?? null,
    overTargetPct: numb(s.overTargetPct, 0, 100) ?? d.overTargetPct,
    yieldAlertPts: numb(s.yieldAlertPts, 0, 50) ?? d.yieldAlertPts,
    saladTarget: numb(s.saladTarget, 0, 1000) ?? d.saladTarget,
    prepBufferPct: numb(s.prepBufferPct, 0, 100) ?? d.prepBufferPct,
    locationName: str(s.locationName, 60) || d.locationName,
  };
  const posAliases: Record<string, CoverId | "ignore"> = {};
  if (o.posAliases && typeof o.posAliases === "object") for (const [k, v] of Object.entries(o.posAliases as Record<string, unknown>).slice(0, 500)) {
    if (typeof v === "string" && (v === "ignore" || (COVER_IDS as readonly string[]).includes(v))) posAliases[k.trim().toLowerCase().slice(0, 120)] = v as CoverId | "ignore";
  }
  return { shifts: sortShifts([...shifts.values()]), yields: yields.sort((a, b) => a.date.localeCompare(b.date)), salad: [...salad.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)), settings, posAliases };
}

export const withoutSampleRodizio = (r: RodizioState): RodizioState => ({
  ...r,
  shifts: r.shifts.filter((s) => !s.sample),
  yields: r.yields.filter((y) => !y.sample),
  salad: r.salad.filter((w) => !w.sample),
});

/* ------------------------------------------------------------------ weigh-back */

export type ShiftMeatRow = {
  id: string;
  pulledLb: number;
  returnedCookedLb: number;
  /** Returned, as-purchased lb (cooked / yield), capped at pulled. */
  returnedLb: number;
  consumedLb: number;
  price: number;
  pulledCost: number;
  returnedCost: number;
  consumedCost: number;
  /** Consumed cost per weighted (meat-equivalent) guest. */
  costPerGuest: number | null;
  /** Consumed as-purchased grams per weighted guest. */
  gramsPerGuest: number | null;
  returnPct: number | null;
};

export type ShiftTotals = {
  headcount: number;
  /** Weighted guests (cover usage factors, see weighBackGuests). */
  guests: number;
  sales: number;
  /** Expected cost for this cover mix from the consumption setup. */
  expectedCost: number;
  pulledLb: number;
  returnedLb: number;
  consumedLb: number;
  pulledCost: number;
  returnedCost: number;
  consumedCost: number;
  /** Consumed cost / weighted guests. */
  costPerGuest: number | null;
  /** Pulled cost / weighted guests (what you would see without the weigh-back). */
  pulledCostPerGuest: number | null;
  /** Consumed cost / headcount, no weighting (to show the skew). */
  costPerHead: number | null;
  returnPct: number | null;
  hasWeighBack: boolean;
};

export const hasWeighBack = (s: ShiftLog) => Object.keys(s.pulled).length > 0;

/**
 * Weighted guests for the weigh-back, which covers all 16 meats: the cover usage factors (child, comp,
 * half-price, light picanha = cooked oz / total oz), plus light lamb at its cooked oz / total oz, because
 * leg of lamb is on the skewers even though it is outside the steak count.
 */
export function weighBackGuests(covers: Partial<Record<CoverId, number>> | undefined, cfg: Config): { headcount: number; guests: number; sales: number } {
  const t = coverTotals(covers, cfg.coverMenu, cfg.totalOz);
  const oz = cfg.totalOz > 0 ? cfg.totalOz : 16;
  return { headcount: t.headcount, sales: t.sales, guests: t.meatGuests + (covers?.lightLamb ?? 0) * (cfg.coverMenu.lightLamb.cookedOz / oz) };
}

/** Expected as-purchased lb and $ per meat for a cover mix: mix covers x the consumption setup, light plates as fixed portions. */
export function expectedByMeat(covers: Partial<Record<CoverId, number>> | undefined, cfg: Config): Record<string, { lb: number; cost: number }> {
  const per = expectedUsage(cfg, 1).rows;
  let mixGuests = 0;
  for (const def of COVER_DEFS) if (def.kind === "mix") mixGuests += (covers?.[def.id] ?? 0) * (cfg.coverMenu[def.id]?.factor ?? def.defaultFactor ?? 0);
  const out: Record<string, { lb: number; cost: number }> = {};
  for (const r of per) out[r.id] = { lb: r.rawLbPerGuest * mixGuests, cost: r.rawLbPerGuest * mixGuests * r.price };
  const add = (meatId: string, count: number, cookedOz: number) => {
    const y = (cfg.yields[meatId] ?? 100) / 100;
    const lb = y > 0 ? (cookedOz / OZ_PER_LB / y) * count : 0;
    out[meatId].lb += lb;
    out[meatId].cost += lb * (cfg.prices[meatId] ?? 0);
  };
  add("picanha", covers?.lightPicanha ?? 0, cfg.coverMenu.lightPicanha.cookedOz);
  add("leglamb", covers?.lightLamb ?? 0, cfg.coverMenu.lightLamb.cookedOz);
  return out;
}

export function shiftMeatRows(s: ShiftLog, cfg: Config, guests: number): ShiftMeatRow[] {
  return MEATS.map((m) => {
    const pulledLb = s.pulled[m.id] ?? 0;
    const returnedCookedLb = s.returned[m.id] ?? 0;
    const y = (cfg.yields[m.id] ?? 100) / 100;
    const returnedLb = Math.min(pulledLb, y > 0 ? returnedCookedLb / y : 0);
    const consumedLb = Math.max(0, pulledLb - returnedLb);
    const price = cfg.prices[m.id] ?? 0;
    return {
      id: m.id,
      pulledLb,
      returnedCookedLb,
      returnedLb,
      consumedLb,
      price,
      pulledCost: pulledLb * price,
      returnedCost: returnedLb * price,
      consumedCost: consumedLb * price,
      costPerGuest: guests > 0 ? (consumedLb * price) / guests : null,
      gramsPerGuest: guests > 0 ? (consumedLb * GRAMS_PER_LB) / guests : null,
      returnPct: pulledLb > 0 ? returnedLb / pulledLb : null,
    };
  });
}

export function shiftTotals(s: ShiftLog, cfg: Config): { rows: ShiftMeatRow[]; totals: ShiftTotals } {
  const c = weighBackGuests(s.covers, cfg);
  const rows = shiftMeatRows(s, cfg, c.guests);
  const t = (k: keyof ShiftMeatRow) => sum(rows.map((r) => (r[k] as number) ?? 0));
  const consumedCost = t("consumedCost");
  const pulledCost = t("pulledCost");
  const pulledLb = t("pulledLb");
  const returnedLb = t("returnedLb");
  const expectedCost = sum(Object.values(expectedByMeat(s.covers, cfg)).map((e) => e.cost));
  return {
    rows,
    totals: {
      headcount: c.headcount,
      guests: c.guests,
      sales: c.sales,
      expectedCost,
      pulledLb,
      returnedLb,
      consumedLb: t("consumedLb"),
      pulledCost,
      returnedCost: t("returnedCost"),
      consumedCost,
      costPerGuest: c.guests > 0 ? consumedCost / c.guests : null,
      pulledCostPerGuest: c.guests > 0 ? pulledCost / c.guests : null,
      costPerHead: c.headcount > 0 ? consumedCost / c.headcount : null,
      returnPct: pulledLb > 0 ? returnedLb / pulledLb : null,
      hasWeighBack: hasWeighBack(s),
    },
  };
}

/** Shifts with a weigh-back and covers, on or before `end`, within the last `days` days. */
export function shiftsInWindow(shifts: ShiftLog[], end: string, days: number): ShiftLog[] {
  const start = addDays(end, -(days - 1));
  return sortShifts(shifts).filter((s) => s.date >= start && s.date <= end && hasWeighBack(s) && s.covers);
}

export const latestShiftDate = (shifts: ShiftLog[]) => sortShifts(shifts.filter(hasWeighBack)).pop()?.date ?? null;

/* -------------------------------------------------------- targets / dayparts */

/**
 * Target scale. Without a typed target, the target is what the consumption setup expects for the covers
 * actually served (so a lunch heavy in light picanha plates is not flagged for its picanha). A typed target
 * is per full rodizio guest; it scales the expected cost of every cut by typed / expected.
 */
export function costTargets(cfg: Config, settings: RodizioSettings): { perRodizioGuest: number; expectedPerRodizioGuest: number; scale: number; typed: boolean } {
  const expected = expectedUsage(cfg, 1).totals.costPerGuest;
  const total = settings.targetCostPerGuest ?? expected;
  return { perRodizioGuest: total, expectedPerRodizioGuest: expected, scale: expected > 0 ? total / expected : 1, typed: settings.targetCostPerGuest !== null };
}

export type GroupStats = {
  id: DaypartGroup | "all";
  label: string;
  shifts: number;
  headcount: number;
  guests: number;
  consumedCost: number;
  pulledCost: number;
  costPerGuest: number | null;
  costPerHead: number | null;
  returnPct: number | null;
  /** Target cost per weighted guest for this cover mix. */
  target: number | null;
  /** Consumed cost per weighted guest by meat id. */
  byMeat: Record<string, number | null>;
  targetByMeat: Record<string, number | null>;
  overTarget: boolean;
  vsTarget: number | null;
};

export function daypartStats(shifts: ShiftLog[], cfg: Config, settings: RodizioSettings): { groups: GroupStats[]; all: GroupStats; target: ReturnType<typeof costTargets>; alerts: string[] } {
  const target = costTargets(cfg, settings);
  const tol = 1 + settings.overTargetPct / 100;
  const build = (id: DaypartGroup | "all", label: string, list: ShiftLog[]): GroupStats => {
    let headcount = 0, guests = 0, consumedCost = 0, pulledCost = 0, pulledLb = 0, returnedLb = 0;
    const meatCost: Record<string, number> = Object.fromEntries(MEAT_IDS.map((m) => [m, 0]));
    const expCost: Record<string, number> = Object.fromEntries(MEAT_IDS.map((m) => [m, 0]));
    for (const s of list) {
      const { rows, totals } = shiftTotals(s, cfg);
      headcount += totals.headcount;
      guests += totals.guests;
      consumedCost += totals.consumedCost;
      pulledCost += totals.pulledCost;
      pulledLb += totals.pulledLb;
      returnedLb += totals.returnedLb;
      for (const r of rows) meatCost[r.id] += r.consumedCost;
      const e = expectedByMeat(s.covers, cfg);
      for (const m of MEAT_IDS) expCost[m] += e[m].cost * target.scale;
    }
    const cpg = guests > 0 ? consumedCost / guests : null;
    const tgt = guests > 0 ? sum(Object.values(expCost)) / guests : null;
    return {
      id,
      label,
      shifts: list.length,
      headcount,
      guests,
      consumedCost,
      pulledCost,
      costPerGuest: cpg,
      costPerHead: headcount > 0 ? consumedCost / headcount : null,
      returnPct: pulledLb > 0 ? returnedLb / pulledLb : null,
      target: tgt,
      byMeat: Object.fromEntries(MEAT_IDS.map((m) => [m, guests > 0 ? meatCost[m] / guests : null])),
      targetByMeat: Object.fromEntries(MEAT_IDS.map((m) => [m, guests > 0 ? expCost[m] / guests : null])),
      overTarget: cpg !== null && tgt !== null && cpg > tgt * tol,
      vsTarget: cpg !== null && tgt ? cpg / tgt - 1 : null,
    };
  };
  const groups = DAYPART_GROUPS.map((g) => build(g.id, g.label, shifts.filter((s) => groupOf(s.date, s.daypart) === g.id)));
  const all = build("all", "All shifts", shifts);
  const alerts: string[] = [];
  for (const g of groups) {
    if (g.overTarget && g.vsTarget !== null && g.target !== null) alerts.push(`${g.label} is ${(g.vsTarget * 100).toFixed(1)}% over target: $${g.costPerGuest!.toFixed(2)} vs $${g.target.toFixed(2)} per weighted guest.`);
  }
  for (const m of MEATS) {
    const v = all.byMeat[m.id];
    const t = all.targetByMeat[m.id];
    if (v !== null && t !== null && t > 0.05 && v > t * tol && (v - t) * all.guests >= 25) alerts.push(`${m.menuName} runs ${((v / t - 1) * 100).toFixed(0)}% over target ($${v.toFixed(2)} vs $${t.toFixed(2)} per guest).`);
  }
  return { groups, all, target, alerts };
}

/** Daily consumed cost per weighted guest (lunch + dinner), for the trend chart. */
export function dailyCostPerGuest(shifts: ShiftLog[], cfg: Config): { date: string; costPerGuest: number | null; guests: number; cost: number }[] {
  const byDate = new Map<string, { guests: number; cost: number }>();
  for (const s of sortShifts(shifts)) {
    if (!hasWeighBack(s)) continue;
    const t = shiftTotals(s, cfg).totals;
    const d = byDate.get(s.date) ?? { guests: 0, cost: 0 };
    d.guests += t.guests;
    d.cost += t.consumedCost;
    byDate.set(s.date, d);
  }
  return [...byDate.entries()].map(([date, d]) => ({ date, guests: d.guests, cost: d.cost, costPerGuest: d.guests > 0 ? d.cost / d.guests : null }));
}

/* ------------------------------------------------------------------ yield */

export const logYield = (y: YieldLog) => (y.rawLb > 0 ? y.cookedLb / y.rawLb : 0);
export const logTrim = (y: YieldLog) => (y.rawLb > 0 ? y.trimLb / y.rawLb : 0);

export type YieldRow = {
  meatId: string;
  target: number;
  logs: YieldLog[];
  last: number | null;
  /** Average of the last three logs (weighted by raw lb). */
  recent: number | null;
  recentTrim: number | null;
  trend: number[];
  status: "ok" | "slipping" | "nodata";
  /** recent - target, in percentage points. */
  gapPts: number | null;
  /** The same, per supplier (each supplier's last three tests). */
  suppliers: { supplier: string; tests: number; recent: number; trim: number; gapPts: number; slipping: boolean; lastDate: string }[];
};

export function weightedYield(logs: YieldLog[]): { yieldPct: number | null; trimPct: number | null } {
  const raw = sum(logs.map((l) => l.rawLb));
  if (raw <= 0) return { yieldPct: null, trimPct: null };
  return { yieldPct: (sum(logs.map((l) => l.cookedLb)) / raw) * 100, trimPct: (sum(logs.map((l) => l.trimLb)) / raw) * 100 };
}

export function yieldRows(logs: YieldLog[], cfg: Config, settings: RodizioSettings): YieldRow[] {
  return MEATS.map((m) => {
    const mine = logs.filter((l) => l.meatId === m.id).sort((a, b) => a.date.localeCompare(b.date));
    const target = cfg.yields[m.id];
    const recentLogs = mine.slice(-3);
    const w = weightedYield(recentLogs);
    const last = mine.length ? logYield(mine[mine.length - 1]) * 100 : null;
    const gap = w.yieldPct === null ? null : w.yieldPct - target;
    const suppliers = [...new Set(mine.map((l) => l.supplier))].map((supplier) => {
      const theirs = mine.filter((l) => l.supplier === supplier);
      const sw = weightedYield(theirs.slice(-3));
      const g = (sw.yieldPct ?? 0) - target;
      return { supplier, tests: theirs.length, recent: sw.yieldPct ?? 0, trim: sw.trimPct ?? 0, gapPts: g, slipping: g < -settings.yieldAlertPts, lastDate: theirs[theirs.length - 1].date };
    });
    const slipping = (gap !== null && gap < -settings.yieldAlertPts) || suppliers.some((x) => x.slipping);
    return {
      meatId: m.id,
      target,
      logs: mine,
      last,
      recent: w.yieldPct,
      recentTrim: w.trimPct,
      trend: mine.map((l) => logYield(l) * 100),
      status: gap === null ? "nodata" : slipping ? "slipping" : "ok",
      gapPts: gap,
      suppliers,
    };
  });
}

export type SupplierYield = { supplier: string; meatId: string; logs: number; rawLb: number; yieldPct: number; trimPct: number; vsTarget: number };

export function supplierYields(logs: YieldLog[], cfg: Config): SupplierYield[] {
  const groups = new Map<string, YieldLog[]>();
  for (const l of logs) {
    const k = `${l.meatId}\u0000${l.supplier}`;
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  const out: SupplierYield[] = [];
  for (const [k, list] of groups) {
    const [meatId, supplier] = k.split("\u0000");
    const w = weightedYield(list);
    out.push({ supplier, meatId, logs: list.length, rawLb: sum(list.map((l) => l.rawLb)), yieldPct: w.yieldPct ?? 0, trimPct: w.trimPct ?? 0, vsTarget: (w.yieldPct ?? 0) - cfg.yields[meatId] });
  }
  const order = (id: string) => MEAT_IDS.indexOf(id);
  return out.sort((a, b) => order(a.meatId) - order(b.meatId) || b.yieldPct - a.yieldPct);
}

/* ------------------------------------------------------------------ salad bar */

export type SaladRow = {
  weekStart: string;
  purchases: number;
  cost: number;
  headcount: number;
  /** Covers x salad bar weight. */
  guests: number;
  days: number;
  costPerGuest: number | null;
  costPerHead: number | null;
  overTarget: boolean;
  sample?: boolean;
};

/** Salad bar cost = begin inventory + purchases - end inventory. Guests come from the shift covers in that week. */
export function saladRows(weeks: SaladWeek[], shifts: ShiftLog[], cfg: Config, settings: RodizioSettings): SaladRow[] {
  return [...weeks].sort((a, b) => a.weekStart.localeCompare(b.weekStart)).map((w) => {
    const end = addDays(w.weekStart, 6);
    const inWeek = shifts.filter((s) => s.date >= w.weekStart && s.date <= end && s.covers);
    let headcount = 0, guests = 0;
    for (const s of inWeek) {
      const t = coverTotals(s.covers, cfg.coverMenu, cfg.totalOz);
      headcount += t.headcount;
      guests += t.saladGuests;
    }
    const purchases = sum(Object.values(w.purchases));
    const cost = Math.max(0, w.beginInv + purchases - w.endInv);
    const cpg = guests > 0 ? cost / guests : null;
    return {
      weekStart: w.weekStart,
      purchases,
      cost,
      headcount,
      guests,
      days: new Set(inWeek.map((s) => s.date)).size,
      costPerGuest: cpg,
      costPerHead: headcount > 0 ? cost / headcount : null,
      overTarget: cpg !== null && cpg > settings.saladTarget * (1 + settings.overTargetPct / 100),
      ...(w.sample ? { sample: true } : {}),
    };
  });
}

/* ------------------------------------------------------------------ prep / thaw */

/** Days to thaw in the walk-in before the day of service. */
export function thawDays(meatId: string): number {
  if (meatId === "shrimp") return 0;
  if (["frango", "coxa", "linguica", "lombo", "porkribs"].includes(meatId)) return 1;
  return 2;
}

export type PrepRow = {
  id: string;
  /** Consumed as-purchased lb per weighted guest the forecast uses. */
  lbPerGuest: number;
  gramsPerGuest: number;
  source: "weigh-back" | "expected";
  forecastLb: number;
  suggestedLb: number;
  cases: number;
  thawDays: number;
  /** Date to pull it from the freezer to the walk-in. */
  pullDate: string;
};

export type PrepForecast = {
  date: string;
  byDaypart: { daypart: Daypart; headcount: number; guests: number; basedOn: number; covers: Record<CoverId, number> }[];
  guests: number;
  headcount: number;
  rows: PrepRow[];
  totalLb: number;
  historyShifts: number;
};

/**
 * Forecast covers for `date` from the last `weeks` same-weekday shifts (per daypart), falling back to the
 * average of all shifts with covers. Lb per weighted guest per cut comes from the weigh-back (consumed) of the
 * last 28 days before `date`, or from the consumption setup when there is no weigh-back for a cut.
 */
export function prepForecast(shifts: ShiftLog[], cfg: Config, settings: RodizioSettings, date: string, weeks = 4): PrepForecast {
  const wd = weekdayMon0(date);
  const past = sortShifts(shifts).filter((s) => s.date < date && s.covers);
  const byDaypart = DAYPARTS.map((dp) => {
    const same = past.filter((s) => s.daypart === dp && weekdayMon0(s.date) === wd).slice(-weeks);
    const basis = same.length ? same : past.filter((s) => s.daypart === dp).slice(-14);
    const covers = Object.fromEntries(COVER_IDS.map((id) => [id, basis.length ? Math.round(sum(basis.map((s) => s.covers?.[id] ?? 0)) / basis.length) : 0])) as Record<CoverId, number>;
    const t = coverTotals(covers, cfg.coverMenu, cfg.totalOz);
    return { daypart: dp, headcount: t.headcount, guests: t.meatGuests, basedOn: basis.length, covers };
  });
  const guests = sum(byDaypart.map((d) => d.guests));
  const recent = shiftsInWindow(shifts.filter((s) => s.date < date), addDays(date, -1), 28);
  const consumed: Record<string, number> = Object.fromEntries(MEAT_IDS.map((m) => [m, 0]));
  const withData: Record<string, boolean> = {};
  let histGuests = 0;
  for (const s of recent) {
    const { rows, totals } = shiftTotals(s, cfg);
    histGuests += totals.guests;
    for (const r of rows) {
      consumed[r.id] += r.consumedLb;
      if (r.pulledLb > 0) withData[r.id] = true;
    }
  }
  const exp = expectedUsage(cfg, 1);
  const buffer = 1 + settings.prepBufferPct / 100;
  const rows: PrepRow[] = MEATS.map((m) => {
    const useWb = withData[m.id] && histGuests > 0;
    const lbPerGuest = useWb ? consumed[m.id] / histGuests : exp.rows.find((r) => r.id === m.id)!.rawLbPerGuest;
    const forecastLb = lbPerGuest * guests;
    const suggestedLb = Math.ceil(forecastLb * buffer);
    const td = thawDays(m.id);
    return {
      id: m.id,
      lbPerGuest,
      gramsPerGuest: lbPerGuest * GRAMS_PER_LB,
      source: useWb ? "weigh-back" : "expected",
      forecastLb,
      suggestedLb,
      cases: cfg.caseLbs[m.id] > 0 ? suggestedLb / cfg.caseLbs[m.id] : 0,
      thawDays: td,
      pullDate: addDays(date, -td),
    };
  });
  return { date, byDaypart, guests, headcount: sum(byDaypart.map((d) => d.headcount)), rows, totalLb: sum(rows.map((r) => r.suggestedLb)), historyShifts: recent.length };
}

/* ------------------------------------------------------------------ locations */

export type LocationStats = {
  name: string;
  /** Consumed meat cost per weighted guest. */
  costPerGuest: number | null;
  /** Average measured yield minus target, points (positive is better). */
  yieldVsTarget: number | null;
  /** Returned (as-purchased) lb / pulled lb. */
  wastePct: number | null;
  saladPerGuest: number | null;
  guests: number;
  sample?: boolean;
  current?: boolean;
};

/** This location's figures over the last `days` days of data. */
export function currentLocation(state: RodizioState, cfg: Config, days = 28): LocationStats {
  const end = latestShiftDate(state.shifts);
  const list = end ? shiftsInWindow(state.shifts, end, days) : [];
  const all = daypartStats(list, cfg, state.settings).all;
  const start = end ? addDays(end, -(days - 1)) : "";
  const ylogs = state.yields.filter((y) => !end || y.date >= addDays(start, -28));
  const gaps = MEATS.flatMap((m) => {
    const mine = ylogs.filter((l) => l.meatId === m.id);
    const w = weightedYield(mine);
    return w.yieldPct === null ? [] : [w.yieldPct - cfg.yields[m.id]];
  });
  const salad = saladRows(state.salad.filter((w) => !end || (w.weekStart >= mondayOf(start) && w.weekStart <= end)), state.shifts, cfg, state.settings);
  const sg = sum(salad.map((s) => s.guests));
  return {
    name: state.settings.locationName,
    costPerGuest: all.costPerGuest,
    yieldVsTarget: gaps.length ? sum(gaps) / gaps.length : null,
    wastePct: all.returnPct,
    saladPerGuest: sg > 0 ? sum(salad.map((s) => s.cost)) / sg : null,
    guests: all.guests,
    current: true,
  };
}

export type RankMetric = "costPerGuest" | "yieldVsTarget" | "wastePct" | "saladPerGuest";
/** Lower is better except yield. */
export function rankLocations(locs: LocationStats[], metric: RankMetric): (LocationStats & { rank: number | null })[] {
  const better = (a: number, b: number) => (metric === "yieldVsTarget" ? b - a : a - b);
  const valued = locs.filter((l) => l[metric] !== null).sort((a, b) => better(a[metric]!, b[metric]!));
  return [...valued.map((l, i) => ({ ...l, rank: i + 1 })), ...locs.filter((l) => l[metric] === null).map((l) => ({ ...l, rank: null }))];
}

/* ------------------------------------------------------------------ helpers */

export const weekLabel = (weekStart: string) => {
  const [y, m, d] = weekStart.split("-").map(Number);
  return "Wk of " + new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
};
export const spanDays = (a: string, b: string) => diffDays(a, b) + 1;
export const round2 = r2;
export const cookedOzToLb = (oz: number) => oz / OZ_PER_LB;
