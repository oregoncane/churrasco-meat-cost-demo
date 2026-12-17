/**
 * SAMPLE floor data for the made-up churrascaria: lunch and dinner weigh-backs for the sample nights (the
 * nightly cover counts are split into lunch and dinner), ten weeks of butcher yield tests from two suppliers,
 * salad bar weeks, and three made-up sister locations for the comparison. Deterministic. Nothing here is real.
 */
import { expectedUsage, type Config } from "./calc";
import { COVER_IDS, coverTotals, emptyCoverCounts, type CoverId } from "./covers";
import { MEATS } from "./meats";
import { addDays, mondayOf, weekdayMon0, type NightCount } from "./nightly";
import { defaultRodizioSettings, emptySalad, SALAD_CATEGORIES, shiftId, sortShifts, type LocationStats, type RodizioState, type SaladWeek, type ShiftLog, type YieldLog } from "./rodizio";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Over-portioning in the sample (filet and lamb chops run hot), same spirit as the monthly sample. */
const BIAS: Record<string, number> = { picanha: 1.04, filet: 1.08, ancho: 1.01, lambchops: 1.06, shrimp: 1.05 };
/** Extra share of what is pulled that comes back to the kitchen. */
const RETURN_EXTRA: Record<string, number> = { filet: 0.03, lambchops: 0.04, shrimp: 0.02, beefribs: 0.02, frango: -0.02, linguica: -0.02 };

export function sampleShifts(nights: NightCount[], cfg: Config): ShiftLog[] {
  const rnd = mulberry32(20261206);
  const per = expectedUsage(cfg, 1).rows;
  const out: ShiftLog[] = [];
  for (const n of [...nights].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!n.covers) continue;
    const weekend = weekdayMon0(n.date) >= 5;
    const lunchShare = (weekend ? 0.4 : 0.3) * (1 + (rnd() - 0.5) * 0.1);
    const lunch = emptyCoverCounts();
    const dinner = emptyCoverCounts();
    for (const id of COVER_IDS) {
      const total = n.covers[id] ?? 0;
      lunch[id] = Math.round(total * lunchShare);
      dinner[id] = total - lunch[id];
    }
    for (const [daypart, covers] of [["lunch", lunch], ["dinner", dinner]] as const) {
      const mixGuests = (["rodizio", "child", "comp", "halfPrice"] as CoverId[]).reduce((a, id) => a + (covers[id] ?? 0) * cfg.coverMenu[id].factor, 0);
      const pulled: Record<string, number> = {};
      const returned: Record<string, number> = {};
      const baseReturn = (daypart === "lunch" ? 0.11 : 0.07) - (weekend ? 0.01 : 0);
      // Weekday lunch eats lighter, weekend dinner heavier.
      const appetite = daypart === "lunch" ? (weekend ? 1.0 : 0.94) : weekend ? 1.05 : 1.0;
      for (const m of MEATS) {
        const row = per.find((r) => r.id === m.id)!;
        let eaten = row.rawLbPerGuest * mixGuests * appetite * (BIAS[m.id] ?? 1) * (1 + (rnd() - 0.5) * 0.08);
        const y = cfg.yields[m.id] / 100;
        if (m.id === "picanha") eaten += ((cfg.coverMenu.lightPicanha.cookedOz / 16) / y) * (covers.lightPicanha ?? 0);
        if (m.id === "leglamb") eaten += ((cfg.coverMenu.lightLamb.cookedOz / 16) / y) * (covers.lightLamb ?? 0);
        const rr = Math.max(0.02, baseReturn + (RETURN_EXTRA[m.id] ?? 0) + (rnd() - 0.5) * 0.03);
        const p = eaten / (1 - rr);
        pulled[m.id] = r1(p);
        returned[m.id] = r1((pulled[m.id] - eaten) * y);
      }
      out.push({ id: shiftId(n.date, daypart), date: n.date, daypart, covers, pulled, returned, sample: true });
    }
  }
  return sortShifts(out);
}

const YIELD_CUTS: { id: string; trim: number; rawLb: number }[] = [
  { id: "picanha", trim: 0.12, rawLb: 80 },
  { id: "filet", trim: 0.2, rawLb: 40 },
  { id: "ancho", trim: 0.14, rawLb: 40 },
  { id: "fraldinha", trim: 0.1, rawLb: 40 },
  { id: "alcatra", trim: 0.12, rawLb: 96 },
  { id: "beefribs", trim: 0.08, rawLb: 60 },
  { id: "leglamb", trim: 0.18, rawLb: 40 },
  { id: "lambchops", trim: 0.1, rawLb: 20 },
];
export const SAMPLE_SUPPLIERS = ["Pampas Meat Company", "Lone Star Provisions"];

/** Ten weekly butcher tests. Pampas picanha slips for the last three weeks (fat cap left on, more trim). */
export function sampleYields(today: string, cfg: Config): YieldLog[] {
  const rnd = mulberry32(20261207);
  const out: YieldLog[] = [];
  const lastMonday = mondayOf(addDays(today, -1));
  for (let w = 9; w >= 0; w--) {
    const date = addDays(lastMonday, -7 * w);
    for (const c of YIELD_CUTS) {
      const suppliers = ["picanha", "filet", "ancho"].includes(c.id) && w % 2 === 0 ? SAMPLE_SUPPLIERS : [SAMPLE_SUPPLIERS[0]];
      for (const supplier of suppliers) {
        const alt = supplier !== SAMPLE_SUPPLIERS[0];
        const slip = c.id === "picanha" && !alt && w <= 2 ? 0.05 + (2 - w) * 0.01 : 0;
        const rawLb = r1(c.rawLb * (0.9 + rnd() * 0.2) * (alt ? 0.5 : 1));
        const target = cfg.yields[c.id] / 100;
        const y = target - slip + (alt ? 0.012 : 0) + (rnd() - 0.5) * 0.025;
        const trim = c.trim + slip * 0.9 + (rnd() - 0.5) * 0.02;
        out.push({ id: `sample-y-${date}-${c.id}-${alt ? "b" : "a"}`, date, supplier, meatId: c.id, rawLb, trimLb: r1(rawLb * trim), cookedLb: r1(rawLb * y), sample: true });
      }
    }
  }
  return out;
}

const SALAD_SPLIT: Record<string, number> = { produce: 0.34, cheese: 0.26, hot: 0.2, bread: 0.12, other: 0.08 };

/** Salad bar weeks for the weeks the sample shifts cover. The latest week runs over target (cheese price jump). */
export function sampleSalad(shifts: ShiftLog[], cfg: Config): SaladWeek[] {
  const rnd = mulberry32(20261208);
  if (!shifts.length) return [];
  const sorted = sortShifts(shifts);
  const out: SaladWeek[] = [];
  let begin = 1650;
  const last = mondayOf(sorted[sorted.length - 1].date);
  for (let ws = mondayOf(sorted[0].date); ws <= last; ws = addDays(ws, 7)) {
    const end = addDays(ws, 6);
    const guests = sorted.filter((s) => s.date >= ws && s.date <= end && s.covers).reduce((a, s) => a + coverTotals(s.covers, cfg.coverMenu, cfg.totalOz).saladGuests, 0);
    if (guests <= 0) continue;
    const isLast = ws === last;
    const perGuest = (isLast ? 3.68 : 3.22) * (1 + (rnd() - 0.5) * 0.06);
    const cost = guests * perGuest;
    const endInv = Math.round(1500 + rnd() * 400);
    const purchases = Math.max(0, cost - begin + endInv);
    const p = emptySalad();
    for (const c of SALAD_CATEGORIES) p[c.id] = Math.round(purchases * (SALAD_SPLIT[c.id] + (isLast && c.id === "cheese" ? 0.06 : 0) - (isLast && c.id === "produce" ? 0.06 : 0)));
    out.push({ weekStart: ws, purchases: p, beginInv: begin, endInv, sample: true });
    begin = endInv;
  }
  return out;
}

export function sampleRodizio(today: string, cfg: Config, nights: NightCount[]): RodizioState {
  const shifts = sampleShifts(nights.filter((n) => n.sample), cfg);
  return { shifts, yields: sampleYields(today, cfg), salad: sampleSalad(shifts, cfg), settings: defaultRodizioSettings(), posAliases: {} };
}

/** Made-up sister locations, scaled to this demo's expected cost per guest so the ranking reads sensibly. */
export function sampleLocations(cfg: Config): LocationStats[] {
  const exp = expectedUsage(cfg, 1).totals.costPerGuest;
  return [
    { name: "Riverside (sample)", costPerGuest: exp * 0.97, yieldVsTarget: 0.8, wastePct: 0.061, saladPerGuest: 3.05, guests: 6120, sample: true },
    { name: "Uptown (sample)", costPerGuest: exp * 1.09, yieldVsTarget: -2.6, wastePct: 0.112, saladPerGuest: 3.71, guests: 4380, sample: true },
    { name: "Airport Blvd (sample)", costPerGuest: exp * 1.02, yieldVsTarget: -0.9, wastePct: 0.084, saladPerGuest: 3.29, guests: 3950, sample: true },
  ];
}
