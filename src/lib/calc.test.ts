import { describe, expect, it } from "vitest";
import { MEATS } from "./meats";
import {
  actualUsage,
  budgetCompare,
  budgetDollars,
  cookedOzPerGuest,
  defaultConfig,
  directToMix,
  effectivePrices,
  expectedUsage,
  historySeries,
  mixFromHistory,
  mixIsValid,
  mixToDirect,
  mixTotal,
  normalizeMix,
  orderSuggestion,
  rawLbPerGuest,
  sanitizeConfig,
  sum,
  type MonthRecord,
} from "./calc";

const inv = (begin: number, purchases: number, end: number, purchaseCost: number | null = null) => ({ begin, purchases, end, purchaseCost });

describe("defaults", () => {
  it("has 16 meats whose default mix sums to exactly 100", () => {
    expect(MEATS).toHaveLength(16);
    expect(sum(MEATS.map((m) => m.mixPct))).toBe(100);
    expect(mixIsValid(defaultConfig())).toBe(true);
  });
  it("gives every meat sane price, yield and case size", () => {
    for (const m of MEATS) {
      expect(m.pricePerLb).toBeGreaterThanOrEqual(m.priceLow);
      expect(m.pricePerLb).toBeLessThanOrEqual(m.priceHigh);
      expect(m.yieldPct).toBeGreaterThan(20);
      expect(m.yieldPct).toBeLessThanOrEqual(90);
      expect(m.caseLb).toBeGreaterThan(0);
    }
  });
});

describe("consumption", () => {
  it("converts cooked oz to raw lb with yield", () => {
    expect(rawLbPerGuest(16, 100)).toBeCloseTo(1, 10);
    expect(rawLbPerGuest(16, 50)).toBeCloseTo(2, 10);
    expect(rawLbPerGuest(2, 67)).toBeCloseTo(2 / 16 / 0.67, 10);
    expect(rawLbPerGuest(5, 0)).toBe(0);
  });
  it("splits total oz by mix, and the pieces add back to the total", () => {
    const cfg = { ...defaultConfig(), totalOz: 20 };
    const oz = cookedOzPerGuest(cfg);
    expect(oz.picanha).toBeCloseTo(2.8, 10);
    expect(sum(Object.values(oz))).toBeCloseTo(20, 10);
  });
  it("still splits sensibly while the mix does not sum to 100", () => {
    const cfg = defaultConfig();
    cfg.mix.picanha = 24; // total is now 110
    expect(mixIsValid(cfg)).toBe(false);
    expect(mixTotal(cfg)).toBe(110);
    expect(sum(Object.values(cookedOzPerGuest(cfg)))).toBeCloseTo(16, 10);
  });
  it("normalizes to exactly 100.0 in tenths", () => {
    const mix = normalizeMix({ picanha: 1, filet: 1, ancho: 1 });
    expect(Math.round(sum(Object.values(mix)) * 10)).toBe(1000);
    expect(mix.picanha).toBe(33.4);
    expect(mix.filet).toBe(33.3);
    expect(mix.alcatra).toBe(0);
    expect(normalizeMix({})).toEqual(defaultConfig().mix);
  });
  it("direct entry replaces the mix and sums its own total", () => {
    const cfg = { ...defaultConfig(), mode: "direct" as const };
    cfg.directOz = Object.fromEntries(MEATS.map((m) => [m.id, 1]));
    expect(sum(Object.values(cookedOzPerGuest(cfg)))).toBe(16);
    cfg.directOz.picanha = 3;
    expect(cookedOzPerGuest(cfg).picanha).toBe(3);
  });
  it("converts between direct oz and mix without losing information", () => {
    const cfg = defaultConfig();
    const direct = mixToDirect(cfg);
    const back = directToMix({ ...cfg, mode: "direct", directOz: direct });
    expect(back.totalOz).toBeCloseTo(16, 1);
    for (const m of MEATS) expect(back.mix[m.id]).toBeCloseTo(cfg.mix[m.id], 0);
  });
});

describe("expected usage", () => {
  const cfg = defaultConfig();
  it("scales linearly with guests", () => {
    const a = expectedUsage(cfg, 1000);
    const b = expectedUsage(cfg, 5000);
    expect(b.totals.lbs).toBeCloseTo(a.totals.lbs * 5, 6);
    expect(b.totals.cost).toBeCloseTo(a.totals.cost * 5, 6);
    expect(b.totals.costPerGuest).toBeCloseTo(a.totals.costPerGuest, 8);
  });
  it("computes lbs, cases and cost for one meat by hand", () => {
    const e = expectedUsage(cfg, 5000);
    const p = e.rows.find((r) => r.id === "picanha")!;
    // 16 oz x 14% = 2.24 oz cooked per guest; / 16 = 0.14 lb; / 0.67 yield = 0.20896 lb raw per guest
    expect(p.cookedOzPerGuest).toBeCloseTo(2.24, 10);
    expect(p.rawLbPerGuest).toBeCloseTo(0.14 / 0.67, 10);
    expect(p.lbs).toBeCloseTo((0.14 / 0.67) * 5000, 6);
    expect(p.cases).toBeCloseTo(p.lbs / 20, 8);
    expect(p.cost).toBeCloseTo(p.lbs * 12, 6);
  });
  it("cost % is cost over guests x rodizio price", () => {
    const e = expectedUsage(cfg, 5000);
    expect(e.totals.revenue).toBeCloseTo(5000 * 69.95, 6);
    expect(e.totals.costPct).toBeCloseTo(e.totals.cost / (5000 * 69.95), 10);
    expect(sum(e.rows.map((r) => r.costShare))).toBeCloseTo(1, 10);
  });
  it("uses an override price basis and handles zero guests", () => {
    const e = expectedUsage(cfg, 1000, { prices: { picanha: 24 } });
    expect(e.rows.find((r) => r.id === "picanha")!.price).toBe(24);
    const z = expectedUsage(cfg, 0);
    expect(z.totals.lbs).toBe(0);
    expect(z.totals.costPct).toBeNull();
    expect(z.totals.costPerGuest).toBeGreaterThan(0);
  });
  it("more yield means fewer lbs", () => {
    const hi = { ...cfg, yields: { ...cfg.yields, picanha: 80 } };
    expect(expectedUsage(hi, 1000).rows[0].lbs).toBeLessThan(expectedUsage(cfg, 1000).rows[0].lbs);
  });
});

describe("order suggestion", () => {
  const cfg = defaultConfig();
  const exp = expectedUsage(cfg, 5000);
  it("orders up to par in whole cases", () => {
    const rows = orderSuggestion(cfg, exp, 30, {});
    const p = rows.find((r) => r.id === "picanha")!;
    expect(p.dailyLb).toBeCloseTo(exp.rows[0].lbs / 30, 8);
    expect(p.parLb).toBeCloseTo(p.dailyLb * 5, 8);
    expect(p.needLb).toBeCloseTo(p.parLb, 8);
    expect(p.cases).toBe(Math.ceil(p.parLb / 20));
    expect(p.orderLb).toBe(p.cases * 20);
    expect(p.cost).toBeCloseTo(p.orderLb * 12, 8);
  });
  it("orders nothing when on hand covers par", () => {
    const rows = orderSuggestion(cfg, exp, 30, { picanha: 9999 });
    const p = rows.find((r) => r.id === "picanha")!;
    expect(p.cases).toBe(0);
    expect(p.orderLb).toBe(0);
  });
  it("lets a typed par override the days-based par", () => {
    const rows = orderSuggestion({ ...cfg, parLb: { ...cfg.parLb, filet: 100 } }, exp, 30, { filet: 30 });
    const f = rows.find((r) => r.id === "filet")!;
    expect(f.parLb).toBe(100);
    expect(f.needLb).toBe(70);
    expect(f.cases).toBe(4); // 70 / 20 lb cases
  });
});

describe("actual usage", () => {
  const cfg = defaultConfig();
  const exp = expectedUsage(cfg, 5000);
  const base = (id: string) => exp.rows.find((r) => r.id === id)!.lbs;
  const record = (mult: Record<string, number> = {}, extra: Partial<MonthRecord> = {}): MonthRecord => {
    const inventory: MonthRecord["inventory"] = {};
    for (const m of MEATS) {
      const used = base(m.id) * (mult[m.id] ?? 1);
      inventory[m.id] = inv(100, used + 40, 140);
    }
    return { month: "2026-03", guests: 5000, rodizioPrice: 69.95, inventory, budget: null, ...extra };
  };
  it("is beginning + purchases - ending", () => {
    const a = actualUsage(cfg, record())!;
    for (const r of a.rows) expect(r.lbs).toBeCloseTo(r.expectedLbs, 6);
    const r = actualUsage(cfg, { ...record(), inventory: { ...record().inventory!, picanha: inv(50, 300, 20) } })!.rows[0];
    expect(r.lbs).toBe(330);
  });
  it("returns null without a count", () => {
    expect(actualUsage(cfg, { ...record(), inventory: null })).toBeNull();
  });
  it("reports variance in lb, $ and % and flags overages", () => {
    const a = actualUsage(cfg, record({ filet: 1.12, shrimp: 0.9, picanha: 1.03 }))!;
    const f = a.rows.find((r) => r.id === "filet")!;
    expect(f.varPct).toBeCloseTo(0.12, 8);
    expect(f.varLbs).toBeCloseTo(base("filet") * 0.12, 6);
    expect(f.varCost).toBeCloseTo(f.varLbs * 18.5, 6);
    expect(f.status).toBe("over");
    expect(a.rows.find((r) => r.id === "shrimp")!.status).toBe("under");
    expect(a.rows.find((r) => r.id === "picanha")!.status).toBe("ok");
    expect(a.totals.overCount).toBe(1);
    expect(a.totals.varCost).toBeCloseTo(sum(a.rows.map((r) => r.varCost)), 6);
  });
  it("uses the flag threshold setting", () => {
    const rec = record({ picanha: 1.03 });
    expect(actualUsage({ ...cfg, flagPct: 2 }, rec)!.rows[0].status).toBe("over");
    expect(actualUsage({ ...cfg, flagPct: 5 }, rec)!.rows[0].status).toBe("ok");
  });
  it("flags impossible counts (ending above beginning plus purchases)", () => {
    const rec = record();
    rec.inventory!.alcatra = inv(10, 0, 50);
    expect(actualUsage(cfg, rec)!.rows.find((r) => r.id === "alcatra")!.status).toBe("bad");
  });
  it("prefers the price actually paid, then the month snapshot, then today's price", () => {
    const rec = record();
    rec.inventory!.filet = inv(10, 100, 10, 2000); // $20/lb paid
    rec.prices = { filet: 19, picanha: 13 };
    const p = effectivePrices(cfg, rec);
    expect(p.filet).toBe(20);
    expect(p.picanha).toBe(13);
    expect(p.alcatra).toBe(cfg.prices.alcatra);
  });
  it("compares actual with expected at the same prices, so variance is about usage not price", () => {
    const rec = record({ filet: 1.1 });
    rec.inventory!.filet = { ...rec.inventory!.filet, purchaseCost: rec.inventory!.filet.purchases * 25 };
    const f = actualUsage(cfg, rec)!.rows.find((r) => r.id === "filet")!;
    expect(f.price).toBe(25);
    expect(f.varCost).toBeCloseTo(f.varLbs * 25, 6);
    expect(f.expectedCost).toBeCloseTo(f.expectedLbs * 25, 6);
  });
  it("derives actual oz per guest, cooked and raw", () => {
    const a = actualUsage(cfg, record())!;
    // usage equals expectation, so cooked oz/guest is the configured 16 and raw is 16 oz / weighted yield
    expect(a.totals.cookedOzPerGuest).toBeCloseTo(16, 6);
    expect(a.totals.rawOzPerGuest).toBeCloseTo(expectedUsage(cfg, 5000).totals.rawLbPerGuest * 16, 6);
    const over = actualUsage(cfg, record(Object.fromEntries(MEATS.map((m) => [m.id, 1.25]))))!;
    expect(over.totals.cookedOzPerGuest).toBeCloseTo(20, 6);
    expect(over.totals.varPct).toBeCloseTo(0.25, 8);
  });
});

describe("history", () => {
  const cfg = defaultConfig();
  const mk = (month: string, guests: number, mult: number): MonthRecord => {
    const exp = expectedUsage(cfg, guests);
    return {
      month,
      guests,
      rodizioPrice: 69.95,
      budget: null,
      inventory: Object.fromEntries(exp.rows.map((r) => [r.id, inv(0, r.lbs * mult, 0)])),
    };
  };
  it("recovers the consumption mix and oz per guest from counts", () => {
    const h = mixFromHistory(cfg, [mk("2026-01", 4000, 1.1), mk("2026-02", 5000, 1.1)])!;
    expect(h.months).toBe(2);
    expect(h.guests).toBe(9000);
    expect(h.totalOz).toBeCloseTo(17.6, 1);
    for (const m of MEATS) expect(h.mix[m.id]).toBeCloseTo(cfg.mix[m.id], 0);
    expect(Math.round(sum(Object.values(h.mix)) * 10)).toBe(1000);
  });
  it("picks up a changed mix", () => {
    const rec = mk("2026-01", 5000, 1);
    rec.inventory!.picanha.purchases *= 2;
    const h = mixFromHistory(cfg, [rec])!;
    expect(h.mix.picanha).toBeGreaterThan(cfg.mix.picanha + 5);
  });
  it("ignores months with no count and returns null with none", () => {
    expect(mixFromHistory(cfg, [{ month: "2026-01", guests: 100, rodizioPrice: 69.95, inventory: null, budget: null }])).toBeNull();
    expect(mixFromHistory(cfg, [])).toBeNull();
  });
  it("builds a series sorted by month with per-guest and percent figures", () => {
    const s = historySeries(cfg, [mk("2026-02", 5000, 1), mk("2026-01", 4000, 1)], { mode: "pct", value: 22 });
    expect(s.map((p) => p.month)).toEqual(["2026-01", "2026-02"]);
    expect(s[0].costPerGuest).toBeCloseTo(s[0].actualCost! / 4000, 8);
    expect(s[0].costPct).toBeCloseTo(s[0].actualCost! / (4000 * 69.95), 8);
    expect(s[0].budgetCost).toBeCloseTo(0.22 * 4000 * 69.95, 6);
  });
});

describe("budget", () => {
  const cfg = defaultConfig();
  it("converts the three budget forms to dollars", () => {
    expect(budgetDollars({ mode: "dollars", value: 90000 }, 350000, 5000)).toBe(90000);
    expect(budgetDollars({ mode: "pct", value: 25 }, 350000, 5000)).toBe(87500);
    expect(budgetDollars({ mode: "perGuest", value: 17 }, 350000, 5000)).toBe(85000);
  });
  it("splits the budget by expected cost share and compares to expected and actual", () => {
    const exp = expectedUsage(cfg, 5000);
    const rec: MonthRecord = {
      month: "2026-04",
      guests: 5000,
      rodizioPrice: 69.95,
      budget: { mode: "perGuest", value: 14 },
      inventory: Object.fromEntries(exp.rows.map((r) => [r.id, { begin: 0, purchases: r.lbs * 1.1, purchaseCost: null, end: 0 }])),
    };
    const c = budgetCompare(cfg, rec, null)!;
    expect(c.total.budget).toBe(70000);
    expect(sum(c.rows.map((r) => r.budget))).toBeCloseTo(70000, 6);
    expect(c.total.expected).toBeCloseTo(exp.totals.cost, 6);
    expect(c.total.actual).toBeCloseTo(exp.totals.cost * 1.1, 6);
    expect(c.total.varActual).toBeCloseTo(exp.totals.cost * 1.1 - 70000, 6);
    expect(c.rows[0].varExpected).toBeCloseTo(c.rows[0].expected - c.rows[0].budget, 8);
  });
  it("falls back to the default budget and returns null with none", () => {
    const rec: MonthRecord = { month: "2026-04", guests: 1000, rodizioPrice: 69.95, budget: null, inventory: null };
    expect(budgetCompare(cfg, rec, null)).toBeNull();
    const c = budgetCompare(cfg, rec, { mode: "pct", value: 20 })!;
    expect(c.total.budget).toBeCloseTo(0.2 * 1000 * 69.95, 6);
    expect(c.total.actual).toBeNull();
  });
});

describe("saved settings", () => {
  it("fills in missing keys and rejects junk", () => {
    const c = sanitizeConfig({ prices: { picanha: "x", filet: 21 }, totalOz: -4, mode: "weird", parLb: { picanha: -3, filet: 40 } });
    expect(c.prices.picanha).toBe(12);
    expect(c.prices.filet).toBe(21);
    expect(c.prices.shrimp).toBe(9.5);
    expect(c.totalOz).toBe(0);
    expect(c.mode).toBe("mix");
    expect(c.parLb.picanha).toBeNull();
    expect(c.parLb.filet).toBe(40);
    expect(sanitizeConfig(null)).toEqual(defaultConfig());
  });
});
