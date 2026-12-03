/**
 * SAMPLE nightly steak counts for a made-up churrascaria: 21 nights ending the day before `today`,
 * with the steak deliveries (sample invoices, Mon/Wed/Fri) that explain the counts. Prices are the
 * current order-guide prices, so these invoices do not trigger price alerts. Deterministic.
 */
import { expectedUsage, type Config } from "./calc";
import { addDays, lineParams, receivedLbs, weekdayMon0, STEAK_LINES, type NightCount } from "./nightly";
import type { PostedInvoice } from "./invoice";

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

/** Guests by weekday (Mon first): about 1,230 a week, 5,300 a month, like the labor demo. */
const GUESTS = [120, 125, 135, 150, 225, 270, 205];
/** Sample over/under-portioning: filet and picanha run a little hot. */
const BIAS: Record<string, number> = { picanha: 1.05, filet: 1.09, ancho: 1.01, fraldinha: 1.0, sirloin: 0.985, beefribs: 1.0 };
const DELIVERY_DAYS = [0, 2, 4];
const DESC: Record<string, string> = {
  picanha: "BEEF TOP SIRLOIN CAP (COULOTTE) CHOICE FAT-ON",
  filet: "BEEF TENDERLOIN PSMO PEELED CHOICE",
  ancho: "BEEF RIBEYE ROLL LIP-ON BNL CHOICE",
  fraldinha: "BEEF BOTTOM SIRLOIN FLAP BNL",
  sirloin: "BEEF TOP SIRLOIN BUTT BNL CHOICE",
  beefribs: "BEEF SHORT PLATE SHORT RIBS TRIMMED",
};
const MEAT_FOR_LINE: Record<string, string> = { picanha: "picanha", filet: "filet", ancho: "ancho", fraldinha: "fraldinha", sirloin: "alcatra", beefribs: "beefribs" };

/**
 * `existing` are the invoices already in the demo (the monthly sample invoices): any steak lbs they
 * post inside the window are counted as delivered that night, so the counts tie to every invoice.
 */
export function sampleNightly(today: string, cfg: Config, existing: PostedInvoice[] = [], nights = 21): { counts: NightCount[]; invoices: PostedInvoice[] } {
  const rnd = mulberry32(20261203);
  const params = lineParams(cfg);
  const lines = STEAK_LINES; // ribs are counted too, so the toggle has data
  const first = addDays(today, -nights - 1); // the last sample night is yesterday
  const counts: NightCount[] = [];
  const invoices: PostedInvoice[] = [];
  // Opening stock: about three days of usage.
  const avgGuests = GUESTS.reduce((a, b) => a + b, 0) / 7;
  let onHand: Record<string, number> = Object.fromEntries(lines.map((l) => [l.id, params[l.id].expLbPerGuest * avgGuests * (3 + rnd())]));
  const sampleCfg = { ...cfg, totalOz: cfg.totalOz * 1.012 };
  const perGuest = expectedUsage(sampleCfg, 1);
  const lbPerGuest = (id: string) => {
    // Expected as-purchased lb per guest for a steak line, from the sample's slightly hungrier guests.
    const members = STEAK_LINES.find((l) => l.id === id)!.meatIds;
    return members.reduce((a, m) => a + (perGuest.rows.find((r) => r.id === m)?.rawLbPerGuest ?? 0), 0);
  };
  for (let i = 0; i <= nights - 1; i++) {
    const date = addDays(first, i + 1);
    const wd = weekdayMon0(date);
    const guests = Math.round(GUESTS[wd] * (1 + (rnd() - 0.5) * 0.12));
    const foodSales = Math.round(guests * cfg.rodizioPrice * (0.985 + (rnd() - 0.5) * 0.02) * 100) / 100;
    const received: Record<string, number> = {};
    const extra: Record<string, number> = {};
    for (const l of lines) {
      const e = receivedLbs(existing, l, null, date);
      if (e > 0) extra[l.id] = e;
    }
    if (i > 0 && DELIVERY_DAYS.includes(wd)) {
      // Order up to about four days of usage, in whole cases with a little catch-weight variation.
      const next = DELIVERY_DAYS.map((d) => (d - wd + 7) % 7 || 7).sort((a, b) => a - b)[0];
      for (const l of lines) {
        const daily = lbPerGuest(l.id) * avgGuests;
        const need = daily * (next + 1) - onHand[l.id] - (extra[l.id] ?? 0);
        const caseLb = cfg.caseLbs[l.meatIds[0]];
        if (need > caseLb * 0.3) received[l.id] = Math.round(Math.ceil(need / caseLb) * caseLb * (0.97 + rnd() * 0.06) * 10) / 10;
      }
      const price = (id: string) => cfg.prices[MEAT_FOR_LINE[id]];
      const mmdd = date.slice(5).replace("-", "");
      invoices.push({
        id: `sample-nightly-${date}`,
        invoiceNumber: `PMC-S${mmdd}`,
        invoiceDate: date,
        vendor: "Pampas Meat Company",
        month: date.slice(0, 7),
        postedAt: `${date}T10:30:00`,
        sample: true,
        lines: lines.filter((l) => received[l.id]).map((l) => ({
          meatId: MEAT_FOR_LINE[l.id],
          description: DESC[l.id],
          lbs: received[l.id],
          pricePerLb: price(l.id),
          cost: Math.round(received[l.id] * price(l.id) * 100) / 100,
          priorPrice: price(l.id),
          priorSource: "invoice" as const,
        })),
      });
    }
    const lbs: Record<string, number> = {};
    for (const l of lines) {
      const used = lbPerGuest(l.id) * guests * (BIAS[l.id] ?? 1) * (1 + (rnd() - 0.5) * 0.05);
      let end = onHand[l.id] + (received[l.id] ?? 0) + (extra[l.id] ?? 0) - used;
      if (end < 1) end = 1 + rnd() * 3;
      end = Math.round(end * 10) / 10;
      lbs[l.id] = end;
    }
    onHand = lbs;
    counts.push({ date, lbs, manual: {}, foodSales, guests, sample: true });
  }
  return { counts, invoices: invoices.filter((inv) => inv.lines.length) };
}
