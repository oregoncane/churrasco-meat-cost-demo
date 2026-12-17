/**
 * SAMPLE nightly steak counts for a made-up churrascaria: 21 nights ending the day before `today`,
 * with the steak deliveries (sample invoices, Mon/Wed/Fri) that explain the counts. Prices are the
 * current order-guide prices, so these invoices do not trigger price alerts. Deterministic.
 *
 * Each night has a cover mix (rodizio, child rodizio, comp child, light picanha, light lamb).
 * Steak usage is built from meat-equivalent guests plus the extra raw picanha on the light picanha
 * covers. Light lamb sales are in food sales; lamb usage is outside the steak count.
 */
import { expectedUsage, type Config } from "./calc";
import { coverTotals, type CoverId } from "./covers";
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

/** Headcount by weekday (Mon first): about 1,230 a week, 5,300 a month, like the labor demo. */
const HEADCOUNT = [120, 125, 135, 150, 225, 270, 205];
/** Typical share of covers; a little noise is applied per night. */
const COVER_SHARE: Record<Exclude<CoverId, "halfPrice">, number> = { rodizio: 0.78, child: 0.10, comp: 0.03, lightPicanha: 0.06, lightLamb: 0.03 };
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

function splitCovers(headcount: number, rnd: () => number): Record<CoverId, number> {
  const ids = Object.keys(COVER_SHARE) as Exclude<CoverId, "halfPrice">[];
  const raw = ids.map((id) => COVER_SHARE[id] * (1 + (rnd() - 0.5) * 0.2));
  const total = raw.reduce((a, b) => a + b, 0);
  const counts = raw.map((s) => Math.round((s / total) * headcount));
  // Fix rounding so the covers add up to the headcount; prefer adjusting rodizio.
  let diff = headcount - counts.reduce((a, b) => a + b, 0);
  counts[0] = Math.max(0, counts[0] + diff);
  // Half-price covers are not in the sample nights (they come in through the sample POS import).
  return { ...(Object.fromEntries(ids.map((id, i) => [id, counts[i]])) as Record<Exclude<CoverId, "halfPrice">, number>), halfPrice: 0 };
}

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
  const avgHead = HEADCOUNT.reduce((a, b) => a + b, 0) / 7;
  const avgMix = coverTotals(
    { rodizio: Math.round(avgHead * COVER_SHARE.rodizio), child: Math.round(avgHead * COVER_SHARE.child), comp: Math.round(avgHead * COVER_SHARE.comp), lightPicanha: Math.round(avgHead * COVER_SHARE.lightPicanha), lightLamb: Math.round(avgHead * COVER_SHARE.lightLamb) },
    cfg.coverMenu,
    cfg.totalOz,
  );
  const sampleCfg = { ...cfg, totalOz: cfg.totalOz * 1.012 };
  const perGuest = expectedUsage(sampleCfg, 1);
  const lbPerGuest = (id: string) => {
    const members = STEAK_LINES.find((l) => l.id === id)!.meatIds;
    return members.reduce((a, m) => a + (perGuest.rows.find((r) => r.id === m)?.rawLbPerGuest ?? 0), 0);
  };
  const lightRaw = (params.picanha.yieldFrac > 0 ? 9 / 16 / params.picanha.yieldFrac : 0);
  // Opening stock: about three days of mix-guest usage (plus light picanha on the picanha line).
  let onHand: Record<string, number> = Object.fromEntries(lines.map((l) => {
    const daily = lbPerGuest(l.id) * avgMix.meatGuests + (l.id === "picanha" ? lightRaw * (avgHead * COVER_SHARE.lightPicanha) : 0);
    return [l.id, daily * (3 + rnd())];
  }));
  for (let i = 0; i <= nights - 1; i++) {
    const date = addDays(first, i + 1);
    const wd = weekdayMon0(date);
    const head = Math.round(HEADCOUNT[wd] * (1 + (rnd() - 0.5) * 0.12));
    const covers = splitCovers(head, rnd);
    const totals = coverTotals(covers, cfg.coverMenu, cfg.totalOz);
    const received: Record<string, number> = {};
    const extra: Record<string, number> = {};
    for (const l of lines) {
      const e = receivedLbs(existing, l, null, date);
      if (e > 0) extra[l.id] = e;
    }
    if (i > 0 && DELIVERY_DAYS.includes(wd)) {
      const next = DELIVERY_DAYS.map((d) => (d - wd + 7) % 7 || 7).sort((a, b) => a - b)[0];
      for (const l of lines) {
        const daily = lbPerGuest(l.id) * avgMix.meatGuests + (l.id === "picanha" ? lightRaw * (avgHead * COVER_SHARE.lightPicanha) : 0);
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
    // Mix covers drive the steak mix; light picanha adds raw picanha on top. Light lamb is not in the walk-in steak count.
    const mixGuests = (covers.rodizio ?? 0) * (cfg.coverMenu.rodizio.factor) + (covers.child ?? 0) * cfg.coverMenu.child.factor + (covers.comp ?? 0) * cfg.coverMenu.comp.factor;
    for (const l of lines) {
      let used = lbPerGuest(l.id) * mixGuests * (BIAS[l.id] ?? 1) * (1 + (rnd() - 0.5) * 0.05);
      if (l.id === "picanha") used += lightRaw * (covers.lightPicanha ?? 0) * (1 + (rnd() - 0.5) * 0.05);
      let end = onHand[l.id] + (received[l.id] ?? 0) + (extra[l.id] ?? 0) - used;
      if (end < 1) end = 1 + rnd() * 3;
      end = Math.round(end * 10) / 10;
      lbs[l.id] = end;
    }
    onHand = lbs;
    counts.push({ date, lbs, manual: {}, foodSales: totals.sales, guests: Math.round(totals.meatGuests * 10) / 10, covers, sample: true });
  }
  return { counts, invoices: invoices.filter((inv) => inv.lines.length) };
}
