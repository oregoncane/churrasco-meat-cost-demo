/**
 * SAMPLE data for a made-up churrascaria (about 4,000-6,000 rodizio guests a month). Nothing here is real.
 * It is generated from the default settings with a fixed seed, so the same months and counts appear every time.
 */
import { MEATS } from "./meats";
import { addMonths, daysInMonth, defaultConfig, expectedUsage, type Budget, type MonthInventory, type MonthRecord } from "./calc";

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

/** Meats that run over or under the expected usage in the sample (over-portioning, trim, waste, or short counts). */
const BIAS: Record<string, number> = {
  picanha: 1.05,
  filet: 1.09,
  ancho: 1.0,
  fraldinha: 1.0,
  alcatra: 0.99,
  garlic: 0.98,
  parmbeef: 0.99,
  beefribs: 1.0,
  porkribs: 0.97,
  linguica: 0.96,
  lombo: 0.99,
  frango: 0.99,
  coxa: 0.98,
  leglamb: 1.03,
  lambchops: 1.07,
  shrimp: 1.11,
};

/** Seasonal guest counts: slower January and summer, busy December and spring. */
const SEASON = [0.84, 0.88, 0.97, 1.02, 1.08, 0.95, 0.9, 0.93, 0.98, 1.04, 1.06, 1.14];

export const SAMPLE_BUDGET: Budget = { mode: "pct", value: 22 };

/** `lastMonth` is the most recent full month, e.g. "2026-11". */
export function generateSampleHistory(lastMonth: string, months = 12): MonthRecord[] {
  const rnd = mulberry32(20261201);
  const cfg = defaultConfig();
  const out: MonthRecord[] = [];
  let prevEnd: Record<string, number> | null = null;
  for (let i = months - 1; i >= 0; i--) {
    const month = addMonths(lastMonth, -i);
    const mi = Number(month.slice(5)) - 1;
    const days = daysInMonth(month);
    const guests = Math.round((4950 * SEASON[mi] * (1 + (rnd() - 0.5) * 0.06)) / 10) * 10;
    // Guests ate a bit more than the 16 oz default, and prices drift over the year.
    const eatsOz = 16.2 * (1 + (rnd() - 0.5) * 0.04);
    const drift = 0.97 + 0.07 * ((months - 1 - i) / (months - 1)) + (rnd() - 0.5) * 0.02;
    const prices = Object.fromEntries(MEATS.map((m) => [m.id, Math.round(cfg.prices[m.id] * drift * (1 + (rnd() - 0.5) * 0.03) * 100) / 100]));
    const scaled = { ...cfg, totalOz: eatsOz };
    const exp = expectedUsage(scaled, guests, { prices });
    const inventory: MonthInventory = {};
    const nextEnd: Record<string, number> = {};
    for (const e of exp.rows) {
      const used = e.lbs * BIAS[e.id] * (1 + (rnd() - 0.5) * 0.05);
      const daily = e.lbs / days;
      const begin: number = prevEnd ? prevEnd[e.id] : Math.round(daily * (4.5 + rnd()));
      const end = Math.round(daily * (3.5 + rnd() * 2.5));
      const purchases = Math.max(0, Math.round(used + end - begin));
      inventory[e.id] = { begin, purchases, purchaseCost: Math.round(purchases * prices[e.id] * 100) / 100, end };
      nextEnd[e.id] = end;
    }
    prevEnd = nextEnd;
    out.push({ month, guests, rodizioPrice: 69.95, inventory, budget: SAMPLE_BUDGET, prices, sample: true });
  }
  return out;
}

/** The most recent full calendar month before `today` ("YYYY-MM-DD"). */
export const lastFullMonth = (today: string) => addMonths(today.slice(0, 7), -1);
