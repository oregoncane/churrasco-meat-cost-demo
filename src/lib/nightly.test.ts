import { describe, expect, it } from "vitest";
import { defaultConfig } from "./calc";
import { historyExport, parseHistoryCsv } from "./csv";
import { sanitizeInvoice, type PostedInvoice } from "./invoice";
import {
  activeLines,
  addDays,
  buildNightSnapshot,
  dailySeries,
  decodeNight,
  encodeNight,
  entryToLb,
  lineParams,
  lineRows,
  mondayOf,
  nightFromHash,
  nightUrl,
  receivedLbs,
  sanitizeNight,
  sanitizeNightly,
  STEAK_LINES,
  steakShare,
  summarizeNight,
  expectedFromCovers,
  type NightCount,
} from "./nightly";
import { sampleNightly } from "./sample-nightly";
import { sampleState } from "../storage";
import { CHILD_RODIZIO_PRICE, coverTotals, defaultCoverMenu, sanitizeCoverMenu } from "./covers";
import { RODIZIO_PRICE } from "./meats";

const cfg = defaultConfig();
const P = lineParams(cfg);

const inv = (date: string, lines: Record<string, number>): PostedInvoice => ({
  id: `i-${date}`,
  invoiceNumber: date,
  invoiceDate: date,
  vendor: "V",
  month: date.slice(0, 7),
  postedAt: `${date}T10:00:00`,
  lines: Object.entries(lines).map(([meatId, lbs]) => ({ meatId, description: meatId, lbs, pricePerLb: cfg.prices[meatId], cost: lbs * cfg.prices[meatId], priorPrice: cfg.prices[meatId], priorSource: "invoice" as const })),
});
const count = (date: string, lbs: Record<string, number>, guests = 200, foodSales = 14000, manual: Record<string, number> = {}): NightCount => ({ date, lbs, manual, guests, foodSales });
const all = (n: number) => Object.fromEntries(STEAK_LINES.map((l) => [l.id, n]));

describe("steak lines", () => {
  it("counts garlic and parmesan beef with alcatra as one top sirloin line, and ribs only when switched on", () => {
    const sirloin = STEAK_LINES.find((l) => l.id === "sirloin")!;
    expect(sirloin.meatIds).toEqual(["alcatra", "garlic", "parmbeef"]);
    expect(activeLines(false).map((l) => l.id)).toEqual(["picanha", "filet", "ancho", "fraldinha", "sirloin"]);
    expect(activeLines(true).map((l) => l.id)).toContain("beefribs");
    // the top sirloin line expects the three meats together
    const oz = P.sirloin.expOzPerGuest;
    expect(oz).toBeCloseTo((16 * (9 + 7 + 3)) / 100, 5);
    expect(P.sirloin.yieldFrac).toBeCloseTo(0.67, 5);
    expect(P.picanha.expLbPerGuest).toBeCloseTo(((16 * 0.14) / 16 / 0.67), 5);
  });
  it("steaks are a share of the whole meat budget", () => {
    const share = steakShare(cfg, false);
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.85);
    expect(steakShare(cfg, true)).toBeGreaterThan(share);
  });
});

describe("count entry", () => {
  it("pieces x average weight, and cooked weight back to raw through the yield", () => {
    expect(entryToLb({ pcs: 6, avg: 3.5 }, 0.67)).toBe(21);
    expect(entryToLb({ typed: 20, state: "raw" }, 0.67)).toBe(20);
    expect(entryToLb({ typed: 10, state: "cooked" }, 0.5)).toBe(20);
    expect(entryToLb({ typed: -3 }, 0.67)).toBe(0);
  });
});

describe("received from invoices", () => {
  const line = STEAK_LINES.find((l) => l.id === "sirloin")!;
  const invoices = [inv("2026-11-30", { alcatra: 40 }), inv("2026-12-01", { alcatra: 24, garlic: 6, picanha: 20 }), inv("2026-12-02", { alcatra: 12 })];
  it("adds invoices dated after the last count through tonight, pooling the sirloin meats", () => {
    expect(receivedLbs(invoices, line, "2026-11-30", "2026-12-02")).toBe(42);
    expect(receivedLbs(invoices, line, "2026-12-01", "2026-12-02")).toBe(12);
  });
  it("without a last count, only invoices dated that day count", () => {
    expect(receivedLbs(invoices, line, null, "2026-12-01")).toBe(30);
  });
});

describe("usage math", () => {
  const counts = [count("2026-12-01", all(50)), count("2026-12-02", { ...all(40), picanha: 31.5 }, 200, 14000, { filet: 4 })];
  const invoices = [inv("2026-12-02", { picanha: 20, filet: 10 })];
  const snap = () => buildNightSnapshot(counts, invoices, cfg, { date: "2026-12-02", includeRibs: false })!;

  it("used = yesterday + received + manual - tonight; $ at current price", () => {
    const rows = lineRows(snap());
    const pic = rows.find((r) => r.id === "picanha")!;
    expect(pic.prev).toBe(50);
    expect(pic.received).toBe(20);
    expect(pic.used).toBe(38.5); // 50 + 20 - 31.5
    expect(pic.cost).toBeCloseTo(38.5 * cfg.prices.picanha, 2);
    const filet = rows.find((r) => r.id === "filet")!;
    expect(filet.used).toBe(24); // 50 + 10 + 4 manual - 40
    expect(filet.manual).toBe(4);
  });
  it("oz per guest is cooked-equivalent and compared with the consumption setup", () => {
    const pic = lineRows(snap()).find((r) => r.id === "picanha")!;
    expect(pic.usedOz).toBeCloseTo((38.5 * 16 * 0.67) / 200, 4);
    expect(pic.expOz).toBeCloseTo(2.24, 4);
    expect(pic.varPct).toBeCloseTo(pic.usedOz! / 2.24 - 1, 6);
  });
  it("flags over, under, on target and a count that is higher than possible", () => {
    const base = { ...snap(), guests: 200 };
    const expLb = (id: string) => P[id].expLbPerGuest * 200;
    const tonightFor = (id: string, factor: number) => 50 + 0 - expLb(id) * factor; // used = expLb * factor
    const mk = (factor: number, id = "picanha") => {
      const lines = base.lines.map((l) => ({ ...l, received: 0, manual: 0, prev: 50, tonight: l.id === id ? tonightFor(id, factor) : 40 }));
      return lineRows({ ...base, lines }).find((r) => r.id === id)!.flag;
    };
    expect(mk(1.0).kind).toBe("ok");
    expect(mk(1.04).kind).toBe("ok");
    expect(mk(1.08).kind).toBe("over");
    expect(mk(1.2)).toMatchObject({ kind: "over", tone: "danger" });
    expect(mk(0.9).kind).toBe("under");
    const lines = base.lines.map((l) => ({ ...l, received: 0, manual: 0, prev: 50, tonight: l.id === "picanha" ? 60 : 40 }));
    expect(lineRows({ ...base, lines }).find((r) => r.id === "picanha")!.flag.kind).toBe("check");
  });
  it("totals: daily cost, % of food sales, per guest, variance vs expected", () => {
    const s = summarizeNight(snap());
    const known = s.rows.filter((r) => r.cost !== null);
    expect(s.totals.cost).toBeCloseTo(known.reduce((a, r) => a + r.cost!, 0), 1);
    expect(s.totals.costPct).toBeCloseTo(s.totals.cost / 14000, 5);
    expect(s.totals.costPerGuest).toBeCloseTo(s.totals.cost / 200, 5);
    const exp = known.reduce((a, r) => a + r.expCost, 0);
    expect(s.totals.expCost).toBeCloseTo(exp, 1);
    expect(s.totals.varAmt).toBeCloseTo(s.totals.cost - s.totals.expCost, 1);
    expect(s.narrative).toContain("Steaks cost");
  });
  it("ribs only appear in the table and totals when switched on", () => {
    const off = summarizeNight(snap());
    const on = summarizeNight(buildNightSnapshot(counts, invoices, cfg, { date: "2026-12-02", includeRibs: true })!);
    expect(off.rows.some((r) => r.id === "beefribs")).toBe(false);
    expect(on.rows.some((r) => r.id === "beefribs")).toBe(true);
    expect(on.totals.cost).toBeGreaterThan(off.totals.cost);
  });
});

describe("missing days and counts", () => {
  it("the first count has no usage and says so", () => {
    const s = summarizeNight(buildNightSnapshot([count("2026-12-01", all(50))], [], cfg, { date: "2026-12-01", includeRibs: false })!);
    expect(s.rows.every((r) => r.cost === null)).toBe(true);
    expect(s.narrative).toContain("first count");
    expect(dailySeries([count("2026-12-01", all(50))], [], cfg, false)).toEqual([]);
  });
  it("a skipped night spreads usage across the days in between and marks them as estimates", () => {
    const counts = [count("2026-12-01", all(100)), count("2026-12-04", all(40), 180, 12600)];
    const invoices = [inv("2026-12-02", { picanha: 30 }), inv("2026-12-03", { picanha: 30 })];
    const snap = buildNightSnapshot(counts, invoices, cfg, { date: "2026-12-04", includeRibs: false })!;
    expect(snap.spanDays).toBe(3);
    expect(snap.prevDate).toBe("2026-12-01");
    const pic = lineRows(snap).find((r) => r.id === "picanha")!;
    expect(pic.used).toBe(120); // 100 + 60 - 40
    expect(pic.usedPerDay).toBe(40);
    expect(summarizeNight(snap).gap).toEqual({ days: 3, since: "2026-12-01" });
    const series = dailySeries(counts, invoices, cfg, false);
    expect(series.map((p) => p.d)).toEqual(["2026-12-02", "2026-12-03", "2026-12-04"]);
    expect(series.every((p) => p.est)).toBe(true);
    expect(new Set(series.map((p) => p.cost)).size).toBe(1); // evenly spread
    const total = series.reduce((a, p) => a + p.lbs, 0);
    const direct = lineRows(snap).reduce((a, r) => a + (r.used ?? 0), 0);
    expect(total).toBeCloseTo(direct, 1);
  });
  it("an impossible count (more left than was on hand) is flagged and kept out of the totals", () => {
    const counts = [count("2026-12-01", all(50)), count("2026-12-02", { ...all(40), ancho: 80 })];
    const s = summarizeNight(buildNightSnapshot(counts, [], cfg, { date: "2026-12-02", includeRibs: false })!);
    expect(s.rows.find((r) => r.id === "ancho")!.flag.kind).toBe("check");
    expect(s.totals.missing).toBe(1);
    expect(s.totals.cost).toBeCloseTo(s.rows.filter((r) => r.id !== "ancho").reduce((a, r) => a + r.cost!, 0), 1);
    expect(dailySeries(counts, [], cfg, false)[0].cost).toBeCloseTo(s.totals.cost, 1);
  });
  it("a steak that was not counted is left out and flagged, not treated as zero used", () => {
    const counts = [count("2026-12-01", all(50)), count("2026-12-02", { picanha: 40, filet: 40, ancho: 40, fraldinha: 40 } as Record<string, number>)];
    const s = summarizeNight(buildNightSnapshot(counts, [], cfg, { date: "2026-12-02", includeRibs: false })!);
    const sirloin = s.rows.find((r) => r.id === "sirloin")!;
    expect(sirloin.flag.kind).toBe("nocount");
    expect(sirloin.cost).toBeNull();
    expect(s.totals.missing).toBe(1);
  });
});

describe("week to date and month to date", () => {
  // Dec 2026: Tue Dec 1 .. Fri Dec 4. Week starts Mon Nov 30.
  const dates = ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
  const counts = dates.map((d, i) => count(d, all(100 - i * 10), 100 + i * 10, 7000 + i * 700));
  const snap = (budget?: { mode: "pct" | "dollars" | "perGuest"; value: number }) => buildNightSnapshot(counts, [], cfg, { date: "2026-12-04", includeRibs: false, budget: budget ?? null })!;

  it("the week starts on Monday and the month on the 1st", () => {
    expect(mondayOf("2026-12-04")).toBe("2026-11-30");
    expect(mondayOf("2026-11-29")).toBe("2026-11-23");
    const s = summarizeNight(snap());
    const [w, m] = s.periods;
    expect(w.daysElapsed).toBe(5);
    expect(m.daysElapsed).toBe(4);
    expect(w.daysCovered).toBe(5); // Nov 30 .. Dec 4 (the Nov 29 count is a baseline only)
    expect(m.daysCovered).toBe(4);
    expect(w.guests).toBe(110 + 120 + 130 + 140 + 150);
    expect(m.guests).toBe(120 + 130 + 140 + 150);
    expect(w.sales).toBeCloseTo(7700 + 8400 + 9100 + 9800 + 10500, 2);
  });
  it("cost, % of sales, per guest and lb per guest add up over the period", () => {
    const s = summarizeNight(snap());
    const m = s.periods[1];
    const series = dailySeries(counts, [], cfg, false).filter((p) => p.d >= "2026-12-01");
    expect(m.cost).toBeCloseTo(series.reduce((a, p) => a + p.cost, 0), 1);
    expect(m.costPct).toBeCloseTo(m.cost / m.sales, 6);
    expect(m.costPerGuest).toBeCloseTo(m.cost / m.guests, 6);
    expect(m.lbsPerGuest).toBeCloseTo(m.lbs / m.guests, 2);
    expect(m.budget).toBeNull();
  });
  it("compares with the steak share of the meat budget in each budget mode", () => {
    const share = steakShare(cfg, false);
    const pct = summarizeNight(snap({ mode: "pct", value: 22 })).periods[1];
    expect(pct.budget).toBeCloseTo(0.22 * pct.sales * share, 0);
    expect(pct.varBudget).toBeCloseTo(pct.cost - pct.budget!, 0);
    const perGuest = summarizeNight(snap({ mode: "perGuest", value: 14 })).periods[1];
    expect(perGuest.budget).toBeCloseTo(14 * perGuest.guests * share, 0);
    const dollars = summarizeNight(snap({ mode: "dollars", value: 31000 })).periods[1];
    expect(dollars.budget).toBeCloseTo(31000 * share * (4 / 31), 0);
    expect(summarizeNight(snap({ mode: "dollars", value: 31000 })).periods[0].budget).toBeCloseTo(31000 * share * (5 / 31), 0);
  });
  it("counts estimated days from a gap in the period", () => {
    const gappy = [counts[1], counts[2], counts[5]]; // Nov 30, Dec 1, Dec 4 (Dec 2-3 missing)
    const s = summarizeNight(buildNightSnapshot(gappy, [], cfg, { date: "2026-12-04", includeRibs: false })!);
    expect(s.periods[0].daysEstimated).toBe(3);
    expect(s.periods[0].daysCovered).toBe(4); // Dec 1 + the three days ending Dec 4 (Nov 30 is a baseline)
    expect(s.periods[1].daysEstimated).toBe(3);
  });
});

describe("sample nights", () => {
  const today = "2026-12-03";
  const state = sampleState(today);
  it("seeds about three weeks ending yesterday, labeled sample, with tying deliveries", () => {
    const c = state.nightly.counts;
    expect(c).toHaveLength(21);
    expect(c[c.length - 1].date).toBe("2026-12-02");
    expect(c.every((n) => n.sample)).toBe(true);
    const delivered = state.invoices.filter((i) => i.id.startsWith("sample-nightly-"));
    expect(delivered.length).toBeGreaterThanOrEqual(6);
    expect(c.every((n) => n.covers && (n.covers.rodizio ?? 0) > 0)).toBe(true);
    expect(delivered.every((i) => i.sample && sanitizeInvoice(i) !== null)).toBe(true);
    // deliveries are at the current prices, so they cannot raise a price alert
    for (const i of delivered) for (const l of i.lines) expect(l.pricePerLb).toBe(state.config.prices[l.meatId]);
  });
  it("is deterministic and shows week and month to date straight away", () => {
    expect(sampleNightly(today, state.config, [])).toEqual(sampleNightly(today, state.config, []));
    const snap = buildNightSnapshot(state.nightly.counts, state.invoices, state.config, { date: "2026-12-02", includeRibs: false, budget: state.defaultBudget })!;
    const s = summarizeNight(snap);
    expect(s.periods[0].daysCovered).toBe(3); // Mon Nov 30, Tue Dec 1, Wed Dec 2
    expect(s.periods[1].daysCovered).toBe(2);
    expect(s.periods[1].budget).not.toBeNull();
    expect(s.totals.missing).toBe(0);
  });
  it("sample usage lands near the expected usage (so most steaks read on target)", () => {
    const series = dailySeries(state.nightly.counts, state.invoices, state.config, false);
    const cost = series.reduce((a, p) => a + p.cost, 0);
    const exp = series.reduce((a, p) => a + p.exp, 0);
    expect(cost / exp).toBeGreaterThan(0.95);
    expect(cost / exp).toBeLessThan(1.12);
    const costPct = cost / series.reduce((a, p) => a + p.sales, 0);
    expect(costPct).toBeGreaterThan(0.08);
    expect(costPct).toBeLessThan(0.16);
    expect(Math.min(...state.nightly.counts.flatMap((c) => Object.values(c.lbs)))).toBeGreaterThan(0);
  });
  it("the sample's last night is the day before today, never today", () => {
    expect(state.nightly.counts.some((c) => c.date === today)).toBe(false);
    expect(addDays(today, -1)).toBe("2026-12-02");
  });
});

describe("summary link", () => {
  const state = sampleState("2026-12-03");
  const snap = { ...buildNightSnapshot(state.nightly.counts, state.invoices, state.config, { date: "2026-12-02", includeRibs: true, budget: state.defaultBudget })!, notes: "Filet ran hot; 86'd the fraldinha at 9." };
  it("round-trips through the URL hash, notes and budget included", () => {
    const url = nightUrl("https://oregoncane.github.io/churrasco-meat-cost-demo/#/count", snap);
    expect(url.startsWith("https://oregoncane.github.io/churrasco-meat-cost-demo/#/night/")).toBe(true);
    const back = decodeNight(nightFromHash(new URL(url).hash)!)!;
    expect(back).toEqual(sanitizeNight(snap));
    expect(back.notes).toBe(snap.notes);
    expect(back.budget).toEqual(snap.budget);
    expect(back.includeRibs).toBe(true);
    expect(summarizeNight(back).totals).toEqual(summarizeNight(snap).totals);
    expect(encodeNight(snap).length).toBeLessThan(3500);
  });
  it("rejects garbage and drops bad entries", () => {
    expect(decodeNight("not-a-real-link")).toBeNull();
    expect(decodeNight("")).toBeNull();
    expect(nightFromHash("#/count")).toBeNull();
    expect(sanitizeNight({ v: 2 })).toBeNull();
    expect(sanitizeNight({ ...snap, date: "tomorrow" })).toBeNull();
    const dirty = sanitizeNight({ ...snap, lines: [...snap.lines, { id: "x", price: "free" }], days: [...snap.days, { d: "nope" }], budget: { mode: "weird", value: 1 }, notes: "n".repeat(5000) })!;
    expect(dirty.lines).toHaveLength(snap.lines.length);
    expect(dirty.days).toHaveLength(snap.days.length);
    expect(dirty.budget).toBeUndefined();
    expect(dirty.notes).toHaveLength(2000);
  });
});


describe("cover mix", () => {
  it("defaults child rodizio to half of $69.95 rounded to cents, and sanitizes old settings", () => {
    expect(CHILD_RODIZIO_PRICE).toBe(34.98);
    expect(defaultCoverMenu().child.price).toBe(34.98);
    expect(defaultCoverMenu().rodizio.price).toBe(RODIZIO_PRICE);
    const custom = defaultCoverMenu(80);
    expect(custom.rodizio.price).toBe(80);
    expect(custom.child.price).toBe(40);
    const dirty = sanitizeCoverMenu({ rodizio: { price: -3, factor: 9 }, lightPicanha: { cookedOz: 99 } }, 69.95);
    expect(dirty.rodizio.price).toBe(0);
    expect(dirty.rodizio.factor).toBe(5); // capped
    expect(dirty.lightPicanha.cookedOz).toBe(40); // capped
    expect(dirty.child.price).toBe(34.98);
  });

  it("food sales are sum(count × price) and meat-equivalent guests skip light lamb", () => {
    const menu = defaultCoverMenu();
    const t = coverTotals({ rodizio: 200, child: 20, comp: 5, lightPicanha: 10, lightLamb: 8 }, menu, 16);
    expect(t.sales).toBeCloseTo(200 * 69.95 + 20 * 34.98 + 5 * 0 + 10 * 46.95 + 8 * 45.95, 2);
    expect(t.headcount).toBe(243);
    // 200 + 20*0.6 + 5*0.3 + 10*(9/16) + 8*0
    expect(t.meatGuests).toBeCloseTo(200 + 12 + 1.5 + 5.625, 4);
    expect(t.rows.find((r) => r.id === "lightLamb")!.outsideSteak).toBe(true);
    expect(t.rows.find((r) => r.id === "lightLamb")!.factor).toBe(0);
    expect(t.rows.find((r) => r.id === "lightPicanha")!.factor).toBeCloseTo(9 / 16, 6);
  });

  it("expected steak usage is the mix plus 9 oz cooked picanha, converted to raw through the yield; lamb does not add steak usage", () => {
    const covers = { rodizio: 200, child: 20, comp: 5, lightPicanha: 10, lightLamb: 8 };
    const mixGuests = 200 + 20 * 0.6 + 5 * 0.3; // 213.5
    const pic = expectedFromCovers("picanha", covers, cfg);
    expect(pic.oz).toBeCloseTo(mixGuests * P.picanha.expOzPerGuest + 10 * 9, 4);
    const rawEach = 9 / 16 / P.picanha.yieldFrac;
    expect(pic.lb).toBeCloseTo(mixGuests * P.picanha.expLbPerGuest + 10 * rawEach, 4);
    expect(pic.cost).toBeCloseTo(mixGuests * P.picanha.expCostPerGuest + 10 * rawEach * P.picanha.price, 2);
    const filet = expectedFromCovers("filet", covers, cfg);
    expect(filet.oz).toBeCloseTo(mixGuests * P.filet.expOzPerGuest, 4);
    const lambOnly = expectedFromCovers("picanha", { lightLamb: 20 }, cfg);
    expect(lambOnly.oz).toBe(0);
  });

  it("a night with covers builds expected oz per meat-equivalent guest, and old nights without covers keep the previous math", () => {
    const covers = { rodizio: 200, child: 20, comp: 5, halfPrice: 0, lightPicanha: 10, lightLamb: 8 };
    const t = coverTotals(covers, cfg.coverMenu, cfg.totalOz);
    const withCovers = [count("2026-12-01", all(80)), { ...count("2026-12-02", all(50)), covers, foodSales: t.sales, guests: t.meatGuests }];
    const snap = buildNightSnapshot(withCovers, [], cfg, { date: "2026-12-02", includeRibs: false })!;
    expect(snap.guests).toBeCloseTo(t.meatGuests, 4);
    expect(snap.foodSales).toBeCloseTo(t.sales, 2);
    expect(snap.headcount).toBe(243);
    expect(snap.covers).toHaveLength(6);
    const pic = lineRows(snap).find((r) => r.id === "picanha")!;
    const expNight = expectedFromCovers("picanha", covers, cfg);
    expect(pic.expOz).toBeCloseTo(expNight.oz / t.meatGuests, 4);
    expect(pic.expCost).toBeCloseTo(expNight.cost, 1);
    // legacy path: no covers, same counts and a flat guest number
    const legacy = buildNightSnapshot([count("2026-12-01", all(80)), count("2026-12-02", all(50))], [], cfg, { date: "2026-12-02", includeRibs: false })!;
    expect(legacy.covers).toBeUndefined();
    expect(legacy.guests).toBe(200);
    expect(lineRows(legacy).find((r) => r.id === "picanha")!.expOz).toBeCloseTo(P.picanha.expOzPerGuest, 4);
  });

  it("older summary links without covers still decode and summarize", () => {
    const snap = buildNightSnapshot([count("2026-12-01", all(50)), count("2026-12-02", all(40))], [], cfg, { date: "2026-12-02", includeRibs: false })!;
    const { covers, headcount, ...legacy } = snap;
    expect(covers).toBeUndefined();
    const encoded = encodeNight(legacy as typeof snap);
    const back = decodeNight(encoded)!;
    expect(back.covers).toBeUndefined();
    expect(back.guests).toBe(200);
    expect(back.foodSales).toBe(14000);
    expect(summarizeNight(back).totals.cost).toEqual(summarizeNight(snap).totals.cost);
  });
});

describe("export and import", () => {
  const state = sampleState("2026-12-03");
  it("nightly counts round-trip through the history CSV", () => {
    const csv = historyExport(state.records, state.invoices, state.aliases, 5, { ...state.nightly, includeRibs: true });
    expect(csv).toContain("# nightly");
    const back = parseHistoryCsv(csv);
    expect(back.nightly?.counts).toHaveLength(21);
    expect(back.nightly?.includeRibs).toBe(true);
    const a = state.nightly.counts[5];
    const b = back.nightly!.counts.find((c) => c.date === a.date)!;
    expect(b.lbs).toEqual(a.lbs);
    expect(b.guests).toBe(a.guests);
    expect(b.foodSales).toBeCloseTo(a.foodSales, 2);
    expect(b.covers).toEqual(a.covers);
    expect(b.sample).toBe(true);
    // invoices and months still import alongside
    expect(back.records.length).toBe(state.records.length);
    expect(back.invoices.length).toBe(state.invoices.length);
  });
  it("a file with no nightly section imports without one", () => {
    expect(parseHistoryCsv(historyExport(state.records, state.invoices, state.aliases, 5)).nightly).toBeNull();
  });
  it("saved state is sanitized", () => {
    const messy = sanitizeNightly({ includeRibs: "yes", counts: [{ date: "2026-12-01", lbs: { picanha: 5, bogus: 3, filet: -2 }, guests: 12.4, foodSales: "x" }, { date: "bad", lbs: { picanha: 1 } }, { date: "2026-12-02", lbs: {} }] });
    expect(messy.includeRibs).toBe(false);
    expect(messy.counts).toHaveLength(1);
    expect(messy.counts[0]).toMatchObject({ lbs: { picanha: 5 }, guests: 12.4, foodSales: 0 });
  });
});
