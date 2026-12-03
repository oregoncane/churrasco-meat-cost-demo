import { describe, expect, it } from "vitest";
import { MEATS } from "./meats";
import { countSheetCsv, historyExport, inventoryCsv, parseCsv, parseHistoryCsv, parseInventoryCsv, toCsv } from "./csv";
import { generateSampleHistory, lastFullMonth } from "./sample";
import { samplePostedInvoices } from "./sample-invoice";
import { actualUsage, defaultConfig } from "./calc";

describe("parseCsv / toCsv", () => {
  it("handles quotes, commas, newlines, BOM and CRLF", () => {
    const t = '\uFEFFa,b,c\r\n"x, y","he said ""hi""",3\r\n\r\nlast,,\r\n';
    expect(parseCsv(t)).toEqual([["a", "b", "c"], ["x, y", 'he said "hi"', "3"], ["last", "", ""]]);
  });
  it("detects semicolons", () => {
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("round-trips and neutralizes formulas", () => {
    const rows = [["a", 'q"uote', "c,d"], ["=1+1", 2, null]];
    const out = parseCsv(toCsv(rows));
    expect(out[0]).toEqual(["a", 'q"uote', "c,d"]);
    expect(out[1][0]).toBe("'=1+1");
  });
});

describe("history CSV", () => {
  const history = generateSampleHistory("2026-11");
  it("round-trips the whole sample history", () => {
    const csv = inventoryCsv(history);
    const back = parseInventoryCsv(csv);
    expect(back.errors).toEqual([]);
    expect(back.warnings).toEqual([]);
    expect(back.records).toHaveLength(12);
    const cfg = defaultConfig();
    for (const rec of history) {
      const got = back.records.find((r) => r.month === rec.month)!;
      expect(got.guests).toBe(rec.guests);
      expect(got.budget).toEqual(rec.budget);
      const a = actualUsage(cfg, rec)!;
      const b = actualUsage(cfg, got)!;
      expect(b.totals.lbs).toBeCloseTo(a.totals.lbs, 1);
      for (const m of MEATS) expect(got.inventory![m.id].end).toBeCloseTo(rec.inventory![m.id].end, 1);
    }
  });
  it("makes a count sheet with last month's ending as this month's beginning", () => {
    const prev = history[history.length - 1];
    const sheet = countSheetCsv("2026-12", prev, 69.95);
    const rows = parseCsv(sheet);
    expect(rows[0][0]).toBe("month");
    expect(rows).toHaveLength(17);
    const picanha = rows.find((r) => r[3] === "picanha")!;
    expect(picanha[0]).toBe("2026-12");
    expect(Number(picanha[6])).toBeCloseTo(prev.inventory!.picanha.end, 1);
    expect(picanha[7]).toBe("");
    expect(picanha[9]).toBe("");
  });
  it("accepts a filled-in count sheet, by meat name or id, with dollar signs and a guest count", () => {
    const csv = [
      "Month,Guests,Meat,Beginning,Purchases,Purchases Cost,Ending",
      "Mar 2026,5100,Picanha,120,400,\"$4,800.00\",100",
      "2026-03,5100,Filet Mignon,40,120,2200,30",
    ].join("\n");
    const r = parseInventoryCsv(csv);
    expect(r.errors).toEqual([]);
    expect(r.records).toHaveLength(1);
    const rec = r.records[0];
    expect(rec.month).toBe("2026-03");
    expect(rec.guests).toBe(5100);
    expect(rec.inventory!.picanha).toEqual({ begin: 120, purchases: 400, purchaseCost: 4800, end: 100 });
    expect(rec.inventory!.filet.end).toBe(30);
    expect(rec.inventory!.shrimp).toEqual({ begin: 0, purchases: 0, purchaseCost: null, end: 0 });
    expect(r.warnings.join(" ")).toMatch(/14 meats had no counts/);
  });
  it("reports bad rows without losing good ones", () => {
    const csv = ["month,guests,meat,beginning_lb,purchases_lb,ending_lb", "2026-03,5000,Picanha,10,50,5", "2026-13,5000,Picanha,10,50,5", "2026-03,5000,Unicorn,1,1,1", "2026-03,5000,Shrimp,abc,1,1", "2026-03,5000,Alcatra,-4,1,1", "2026-03,5000,Linguica,10,5,"].join("\n");
    const r = parseInventoryCsv(csv);
    expect(r.errors).toHaveLength(5);
    expect(r.errors.join("\n")).toMatch(/not a month/);
    expect(r.errors.join("\n")).toMatch(/unknown meat/);
    expect(r.errors.join("\n")).toMatch(/not a number/);
    expect(r.errors.join("\n")).toMatch(/negative/);
    expect(r.errors.join("\n")).toMatch(/beginning and an ending/);
    expect(r.records[0].inventory!.picanha.end).toBe(5);
  });
  it("rejects files without the needed columns", () => {
    expect(parseInventoryCsv("foo,bar\n1,2").errors.length).toBeGreaterThan(0);
    expect(parseInventoryCsv("").errors.length).toBeGreaterThan(0);
  });
  it("keeps a guests-only month (no counts yet)", () => {
    const r = parseInventoryCsv("month,guests,meat,beginning_lb,purchases_lb,ending_lb\n2026-05,4800,Picanha,,,");
    expect(r.records).toEqual([{ month: "2026-05", guests: 4800, rodizioPrice: 69.95, inventory: null, budget: null }]);
  });
});

describe("full history export", () => {
  it("round-trips invoices, aliases and the alert threshold, and still parses as an inventory file", () => {
    const records = generateSampleHistory("2026-11");
    const invoices = samplePostedInvoices();
    const aliases = { "house cap steak": "picanha" };
    const csv = historyExport(records, invoices, aliases, 6);
    const asInv = parseInventoryCsv(csv);
    expect(asInv.errors).toEqual([]);
    expect(asInv.records).toHaveLength(12);
    const full = parseHistoryCsv(csv);
    expect(full.errors).toEqual([]);
    expect(full.invoices).toHaveLength(3);
    expect(full.invoices.map((i) => i.invoiceNumber).sort()).toEqual(["PMC-11012", "PMC-11408", "PMC-11720"]);
    const pic = full.invoices.find((i) => i.invoiceNumber === "PMC-11720")!.lines.find((l) => l.meatId === "picanha")!;
    expect(pic.pricePerLb).toBeCloseTo(12.84, 4);
    expect(full.aliases["house cap steak"]).toBe("picanha");
    expect(full.priceAlertPct).toBe(6);
  });
});

describe("sample history", () => {
  const cfg = defaultConfig();
  const h = generateSampleHistory("2026-11");
  it("covers 12 months of 4,000-6,000 guests", () => {
    expect(h.map((r) => r.month)[0]).toBe("2025-12");
    expect(h[11].month).toBe("2026-11");
    for (const r of h) {
      expect(r.guests).toBeGreaterThanOrEqual(4000);
      expect(r.guests).toBeLessThanOrEqual(6000);
      expect(r.sample).toBe(true);
    }
  });
  it("chains each month's beginning count to the previous ending", () => {
    for (let i = 1; i < h.length; i++) for (const m of MEATS) expect(h[i].inventory![m.id].begin).toBe(h[i - 1].inventory![m.id].end);
  });
  it("never has a negative usage, and shows realistic overages", () => {
    for (const r of h) {
      const a = actualUsage(cfg, r)!;
      for (const row of a.rows) expect(row.lbs).toBeGreaterThan(0);
      expect(a.totals.costPct!).toBeGreaterThan(0.15);
      expect(a.totals.costPct!).toBeLessThan(0.3);
    }
    const total = h.map((r) => actualUsage(cfg, r)!.totals.overCount);
    expect(Math.min(...total)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...total)).toBeLessThan(12);
  });
  it("is deterministic", () => {
    expect(JSON.stringify(generateSampleHistory("2026-11"))).toBe(JSON.stringify(h));
  });
  it("finds the last full month", () => {
    expect(lastFullMonth("2026-12-03")).toBe("2026-11");
    expect(lastFullMonth("2026-01-15")).toBe("2025-12");
  });
});
