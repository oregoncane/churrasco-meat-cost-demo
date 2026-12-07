import { describe, expect, it } from "vitest";
import { defaultConfig, expectedUsage } from "./calc";
import { coverTotals, emptyCoverCounts } from "./covers";
import { sampleNightly } from "./sample-nightly";
import { samplePostedInvoices } from "./sample-invoice";
import { sampleLocations, sampleRodizio } from "./sample-rodizio";
import {
  currentLocation,
  dayType,
  daypartStats,
  defaultRodizioSettings,
  expectedByMeat,
  groupOf,
  prepForecast,
  rankLocations,
  saladRows,
  sanitizeRodizio,
  shiftTotals,
  supplierYields,
  weighBackGuests,
  withoutSampleRodizio,
  yieldRows,
  type ShiftLog,
  type YieldLog,
} from "./rodizio";

const cfg = defaultConfig();
const settings = defaultRodizioSettings();
const covers = (c: Partial<ReturnType<typeof emptyCoverCounts>>) => ({ ...emptyCoverCounts(), ...c });
const shift = (date: string, daypart: "lunch" | "dinner", c: Partial<ReturnType<typeof emptyCoverCounts>>, pulled: Record<string, number> = {}, returned: Record<string, number> = {}): ShiftLog => ({ id: `${date}-${daypart}`, date, daypart, covers: covers(c), pulled, returned });

describe("cover weighting", () => {
  it("weights kids, comps and half-price covers for meat and for the salad bar, and the weights are configurable", () => {
    const c = covers({ rodizio: 100, child: 10, comp: 10, halfPrice: 10 });
    const t = coverTotals(c, cfg.coverMenu, cfg.totalOz);
    expect(t.headcount).toBe(130);
    expect(t.meatGuests).toBeCloseTo(100 + 6 + 3 + 10, 4);
    expect(t.saladGuests).toBeCloseTo(100 + 5 + 5 + 10, 4);
    expect(t.sales).toBeCloseTo(100 * 69.95 + 10 * 34.98 + 10 * 34.98, 2);
    const menu = { ...cfg.coverMenu, child: { ...cfg.coverMenu.child, factor: 0.5, salad: 0.25 } };
    const t2 = coverTotals(c, menu, cfg.totalOz);
    expect(t2.meatGuests).toBeCloseTo(100 + 5 + 3 + 10, 4);
    expect(t2.saladGuests).toBeCloseTo(100 + 2.5 + 5 + 10, 4);
  });

  it("counts light lamb plates toward weigh-back guests (leg of lamb is on the skewers)", () => {
    const g = weighBackGuests(covers({ rodizio: 10, lightLamb: 16 }), cfg);
    expect(g.guests).toBeCloseTo(10 + 16 * (9 / 16), 4);
    expect(g.headcount).toBe(26);
  });
});

describe("shift weigh-back", () => {
  it("consumed = pulled - returned (cooked lb back through the yield), and cost per guest uses consumed", () => {
    // picanha yield 67%: 1.34 lb cooked returned = 2 lb as purchased
    const s = shift("2026-12-04", "dinner", { rodizio: 20 }, { picanha: 10 }, { picanha: 1.34 });
    const { rows, totals } = shiftTotals(s, cfg);
    const p = rows.find((r) => r.id === "picanha")!;
    expect(p.returnedLb).toBeCloseTo(2, 6);
    expect(p.consumedLb).toBeCloseTo(8, 6);
    expect(p.consumedCost).toBeCloseTo(8 * cfg.prices.picanha, 6);
    expect(totals.costPerGuest).toBeCloseTo((8 * cfg.prices.picanha) / 20, 6);
    expect(totals.pulledCostPerGuest).toBeCloseTo((10 * cfg.prices.picanha) / 20, 6);
    expect(totals.returnPct).toBeCloseTo(0.2, 6);
  });

  it("caps returned at what was pulled and handles a shift without covers", () => {
    const s = shift("2026-12-04", "lunch", {}, { filet: 2 }, { filet: 5 });
    const { rows, totals } = shiftTotals(s, cfg);
    expect(rows.find((r) => r.id === "filet")!.consumedLb).toBe(0);
    expect(totals.costPerGuest).toBeNull();
  });

  it("expected cost follows the cover mix: light picanha adds picanha, child covers scale the mix", () => {
    const base = expectedUsage(cfg, 1).rows.find((r) => r.id === "picanha")!;
    const e = expectedByMeat(covers({ rodizio: 10, child: 10, lightPicanha: 4 }), cfg);
    const light = (9 / 16 / 0.67) * 4;
    expect(e.picanha.lb).toBeCloseTo(base.rawLbPerGuest * 16 + light, 6);
    expect(e.filet.lb).toBeCloseTo(expectedUsage(cfg, 1).rows.find((r) => r.id === "filet")!.rawLbPerGuest * 16, 6);
  });
});

describe("dayparts and targets", () => {
  it("Saturday and Sunday are the weekend", () => {
    expect(dayType("2026-12-04")).toBe("weekday");
    expect(dayType("2026-12-05")).toBe("weekend");
    expect(dayType("2026-12-06")).toBe("weekend");
    expect(groupOf("2026-12-05", "lunch")).toBe("lunch-weekend");
  });

  it("groups shifts, compares with the target, and flags what is over", () => {
    const per = expectedUsage(cfg, 1).rows;
    const pulledAt = (f: number) => Object.fromEntries(per.map((r) => [r.id, Math.round(r.rawLbPerGuest * 100 * f * 100) / 100]));
    const shifts = [shift("2026-12-03", "lunch", { rodizio: 100 }, pulledAt(1)), shift("2026-12-05", "dinner", { rodizio: 100 }, pulledAt(1.2))];
    const d = daypartStats(shifts, cfg, settings);
    const wl = d.groups.find((g) => g.id === "lunch-weekday")!;
    const wd = d.groups.find((g) => g.id === "dinner-weekend")!;
    expect(wl.costPerGuest).toBeCloseTo(expectedUsage(cfg, 1).totals.costPerGuest, 1);
    expect(wl.overTarget).toBe(false);
    expect(wd.overTarget).toBe(true);
    expect(wd.vsTarget!).toBeCloseTo(0.2, 2);
    expect(d.alerts.some((a) => a.startsWith("Weekend dinner"))).toBe(true);
    // a typed target per full guest scales every target
    const typed = daypartStats(shifts, cfg, { ...settings, targetCostPerGuest: expectedUsage(cfg, 1).totals.costPerGuest * 1.25 });
    expect(typed.groups.find((g) => g.id === "dinner-weekend")!.overTarget).toBe(false);
  });
});

describe("butcher yield", () => {
  const log = (date: string, meatId: string, supplier: string, raw: number, trim: number, cooked: number): YieldLog => ({ id: `${date}${meatId}${supplier}`, date, supplier, meatId, rawLb: raw, trimLb: trim, cookedLb: cooked });
  it("flags a cut whose last three tests slip under target and compares suppliers", () => {
    const logs = [
      log("2026-11-02", "picanha", "A", 100, 12, 67),
      log("2026-11-09", "picanha", "A", 100, 17, 62),
      log("2026-11-16", "picanha", "A", 100, 18, 61),
      log("2026-11-23", "picanha", "A", 100, 18, 62),
      log("2026-11-16", "filet", "B", 50, 10, 31),
    ];
    const rows = yieldRows(logs, cfg, settings);
    const pic = rows.find((r) => r.meatId === "picanha")!;
    expect(pic.recent).toBeCloseTo(61.67, 1);
    expect(pic.status).toBe("slipping");
    expect(pic.trend).toEqual([67, 62, 61, 62]);
    expect(rows.find((r) => r.meatId === "filet")!.status).toBe("ok");
    expect(rows.find((r) => r.meatId === "ancho")!.status).toBe("nodata");
    const sup = supplierYields(logs, cfg);
    expect(sup.find((s) => s.meatId === "picanha")!.yieldPct).toBeCloseTo(63, 4);
    expect(sup.find((s) => s.meatId === "picanha")!.trimPct).toBeCloseTo(16.25, 4);
  });
});

describe("butcher yield by supplier", () => {
  it("flags one supplier slipping even when the blended average looks fine", () => {
    const mk = (date: string, supplier: string, cooked: number): YieldLog => ({ id: date + supplier, date, supplier, meatId: "picanha", rawLb: 100, trimLb: 12, cookedLb: cooked });
    const logs = [mk("2026-11-16", "B", 70), mk("2026-11-16", "A", 62), mk("2026-11-23", "B", 70), mk("2026-11-23", "A", 62), mk("2026-11-30", "B", 70), mk("2026-11-30", "A", 62)];
    const pic = yieldRows(logs, cfg, settings).find((r) => r.meatId === "picanha")!;
    expect(pic.gapPts! > -3).toBe(true);
    expect(pic.status).toBe("slipping");
    expect(pic.suppliers.find((x) => x.supplier === "A")!.slipping).toBe(true);
    expect(pic.suppliers.find((x) => x.supplier === "B")!.slipping).toBe(false);
  });
});

describe("salad bar", () => {
  it("cost = begin + purchases - end, per weighted guest that week", () => {
    const shifts = [shift("2026-11-30", "dinner", { rodizio: 100, child: 20 }), shift("2026-12-07", "dinner", { rodizio: 999 })];
    const rows = saladRows([{ weekStart: "2026-11-30", purchases: { produce: 200, cheese: 100, hot: 50, bread: 30, other: 20 }, beginInv: 300, endInv: 250 }], shifts, cfg, settings);
    expect(rows[0].cost).toBe(450);
    expect(rows[0].guests).toBeCloseTo(110, 6);
    expect(rows[0].costPerGuest).toBeCloseTo(450 / 110, 6);
    expect(rows[0].overTarget).toBe(true);
  });
});

describe("prep forecast", () => {
  it("averages the same weekday, uses consumed lb per guest, and adds the buffer", () => {
    // Mondays 2026-11-23 and 2026-11-30, plus a busy Saturday that must not count
    const shifts = [
      shift("2026-11-23", "dinner", { rodizio: 100 }, { picanha: 30 }, { picanha: 6.7 }),
      shift("2026-11-30", "dinner", { rodizio: 120 }, { picanha: 30 }, { picanha: 0 }),
      shift("2026-12-05", "dinner", { rodizio: 300 }, { picanha: 80 }, {}),
    ];
    const f = prepForecast(shifts, cfg, { ...settings, prepBufferPct: 10 }, "2026-12-07");
    const dinner = f.byDaypart.find((d) => d.daypart === "dinner")!;
    expect(dinner.headcount).toBe(110);
    expect(dinner.basedOn).toBe(2);
    const pic = f.rows.find((r) => r.id === "picanha")!;
    const lbPerGuest = (20 + 30 + 80) / (100 + 120 + 300);
    expect(pic.source).toBe("weigh-back");
    expect(pic.lbPerGuest).toBeCloseTo(lbPerGuest, 6);
    expect(pic.suggestedLb).toBe(Math.ceil(lbPerGuest * 110 * 1.1));
    expect(pic.pullDate).toBe("2026-12-05");
    const shrimp = f.rows.find((r) => r.id === "shrimp")!;
    expect(shrimp.source).toBe("expected");
    expect(shrimp.pullDate).toBe("2026-12-07");
  });
});

describe("state, sample and locations", () => {
  it("sanitizes saved data and drops junk", () => {
    const r = sanitizeRodizio({
      shifts: [{ date: "2026-12-01", daypart: "lunch", pulled: { picanha: 5, nope: 3 }, returned: { picanha: -1 } }, { date: "bad", daypart: "lunch" }, { date: "2026-12-01", daypart: "brunch" }],
      yields: [{ date: "2026-12-01", meatId: "picanha", rawLb: 10, trimLb: 11, cookedLb: 5 }, { date: "2026-12-01", meatId: "picanha", rawLb: 10, trimLb: 1, cookedLb: 6.5, supplier: "X" }],
      salad: [{ weekStart: "2026-12-02", purchases: { produce: 10 } }],
      settings: { targetCostPerGuest: 15, overTargetPct: "x" },
      posAliases: { "Kids Meal": "child", Wine: "ignore", Bad: "dessert" },
    });
    expect(r.shifts).toHaveLength(1);
    expect(r.shifts[0].pulled).toEqual({ picanha: 5 });
    expect(r.shifts[0].returned).toEqual({});
    expect(r.yields).toHaveLength(1);
    expect(r.salad[0].weekStart).toBe("2026-11-30");
    expect(r.settings.targetCostPerGuest).toBe(15);
    expect(r.settings.overTargetPct).toBe(5);
    expect(r.posAliases).toEqual({ "kids meal": "child", wine: "ignore" });
    expect(sanitizeRodizio(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });

  it("builds deterministic sample data tied to the sample nights, and removes it", () => {
    const n = sampleNightly("2026-12-06", cfg, samplePostedInvoices());
    const a = sampleRodizio("2026-12-06", cfg, n.counts);
    expect(sampleRodizio("2026-12-06", cfg, n.counts)).toEqual(a);
    expect(a.shifts).toHaveLength(n.counts.length * 2);
    // lunch + dinner covers add up to the nightly covers
    const night = n.counts[5];
    const both = a.shifts.filter((s) => s.date === night.date);
    expect(both.reduce((x, s) => x + (s.covers?.rodizio ?? 0), 0)).toBe(night.covers!.rodizio);
    expect(yieldRows(a.yields, cfg, settings).find((r) => r.meatId === "picanha")!.status).toBe("slipping");
    expect(saladRows(a.salad, a.shifts, cfg, settings).pop()!.overTarget).toBe(true);
    const cleared = withoutSampleRodizio(a);
    expect(cleared.shifts.length + cleared.yields.length + cleared.salad.length).toBe(0);
  });

  it("ranks locations: lower cost, waste and salad bar is better, higher yield is better", () => {
    const n = sampleNightly("2026-12-06", cfg, samplePostedInvoices());
    const here = currentLocation(sampleRodizio("2026-12-06", cfg, n.counts), cfg);
    expect(here.costPerGuest).toBeGreaterThan(10);
    expect(here.wastePct).toBeGreaterThan(0);
    const locs = [here, ...sampleLocations(cfg)];
    const byYield = rankLocations(locs, "yieldVsTarget");
    expect(byYield[0].name).toBe("Riverside (sample)");
    const byWaste = rankLocations(locs, "wastePct");
    expect(byWaste[0].wastePct).toBe(Math.min(...locs.map((l) => l.wastePct!)));
    expect(byWaste.map((l) => l.rank)).toEqual([1, 2, 3, 4]);
  });
});
