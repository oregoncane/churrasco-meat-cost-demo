import { describe, expect, it } from "vitest";
import { MEATS } from "./meats";
import { defaultConfig, expectedUsage } from "./calc";
import { generateSampleHistory } from "./sample";
import { SAMPLE_INVOICE, samplePostedInvoices } from "./sample-invoice";
import {
  CSV_TEMPLATE,
  addPurchasesToRecords,
  aliasKey,
  applyInvoice,
  applyMeat,
  autoMapping,
  buildReview,
  currentAlerts,
  extractImpsCodes,
  isPriceWarning,
  latestPricesFromInvoices,
  lineIsPostable,
  lineLbs,
  linePrice,
  matchMeat,
  meatTotals,
  monthFromDate,
  parseInvoiceCsv,
  parsePack,
  priorPrice,
  priceChangePct,
  reviewAlerts,
} from "./invoice";

const caseLbs = Object.fromEntries(MEATS.map((m) => [m.id, m.caseLb]));
const cfg = defaultConfig();

describe("matching", () => {
  it("matches picanha by IMPS 184D, not the 184 top sirloin", () => {
    const m = matchMeat({ description: "BEEF TOP SIRLOIN CAP (COULOTTE) CHOICE FAT-ON", itemCode: "184D", quantity: 1 });
    expect(m.meatId).toBe("picanha");
    expect(m.method).toBe("imps");
  });
  it("matches 184 to alcatra unless the description says garlic or parmesan", () => {
    expect(matchMeat({ description: "BEEF TOP SIRLOIN BUTT BNL CHOICE", itemCode: "184", quantity: 1 }).meatId).toBe("alcatra");
    expect(matchMeat({ description: "GARLIC TOP SIRLOIN BUTT", itemCode: "184", quantity: 1 }).meatId).toBe("garlic");
    expect(matchMeat({ description: "PARMESAN CRUSTED TOP SIRLOIN", itemCode: "184", quantity: 1 }).meatId).toBe("parmbeef");
  });
  it("extracts IMPS codes from free text and prefers the longer one", () => {
    expect(extractImpsCodes("NAMP 184D CHOICE")).toEqual(["184D"]);
    expect(extractImpsCodes("item 112-A")).toEqual(["112A"]);
  });
  it("matches by order guide or menu name when there is no code", () => {
    expect(matchMeat({ description: "Ribeye Roll Lip-On Boneless Choice", quantity: 1 }).meatId).toBe("ancho");
    expect(matchMeat({ description: "Linguiça Calabresa smoked", quantity: 1 }).meatId).toBe("linguica");
  });
  it("uses a saved alias before names or codes", () => {
    const m = matchMeat({ description: "HOUSE CAP STEAK", itemCode: "999", quantity: 1 }, { [aliasKey("HOUSE CAP STEAK")]: "picanha" });
    expect(m.meatId).toBe("picanha");
    expect(m.method).toBe("alias");
  });
  it("leaves unmatched lines unmatched", () => {
    const m = matchMeat({ description: "HICKORY WOOD CHUNKS 40 LB BAG", quantity: 1, unitPrice: 28 });
    expect(m.meatId).toBeNull();
    expect(m.method).toBe("none");
  });
  it("auto-matches every meat line on the sample invoice, and leaves the wood unmatched", () => {
    const review = buildReview(SAMPLE_INVOICE.lines, caseLbs);
    const byDesc = Object.fromEntries(review.map((r) => [r.description, r]));
    expect(byDesc["BEEF TOP SIRLOIN CAP (COULOTTE) CHOICE FAT-ON"].meatId).toBe("picanha");
    expect(byDesc["BEEF RIBEYE ROLL LIP-ON BNL CHOICE"].meatId).toBe("ancho");
    expect(byDesc["BEEF TENDERLOIN PSMO PEELED CHOICE"].meatId).toBe("filet");
    expect(byDesc["BEEF BOTTOM SIRLOIN FLAP BNL"].meatId).toBe("fraldinha");
    expect(byDesc["BEEF TOP SIRLOIN BUTT BNL CHOICE"].meatId).toBe("alcatra");
    expect(byDesc["BEEF SHORT PLATE SHORT RIBS TRIMMED"].meatId).toBe("beefribs");
    expect(byDesc["PORK SPARERIBS ST LOUIS STYLE"].meatId).toBe("porkribs");
    expect(byDesc["LINGUICA CALABRESA SMOKED 10#"].meatId).toBe("linguica");
    expect(byDesc["CHICKEN DRUMSTICK GRADE A 40#"].meatId).toBe("coxa");
    expect(byDesc["SHRIMP WHITE P&D TAIL-ON 21/25 IQF"].meatId).toBe("shrimp");
    expect(byDesc["HICKORY WOOD CHUNKS 40 LB BAG"].meatId).toBeNull();
    expect(review.filter(lineIsPostable)).toHaveLength(10);
  });
});

describe("conversion", () => {
  it("parses pack sizes", () => {
    expect(parsePack("2/10 lb")).toEqual({ count: 2, size: 10, unit: "lb", total: 20 });
    expect(parsePack("5/2 lb")).toEqual({ count: 5, size: 2, unit: "lb", total: 10 });
    expect(parsePack("40#")).toEqual({ count: 1, size: 40, unit: "#", total: 40 });
  });
  it("prefers catch weight over pack or case size", () => {
    const r = lineLbs({ description: "ribs", pack: "30 lb", quantity: 2, unit: "case", catchWeightLb: 58 }, 30);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.lbs).toBe(58);
  });
  it("converts cases with a pack size when there is no catch weight", () => {
    const r = lineLbs({ description: "flap 20 lb case", pack: "20 lb", quantity: 2, unit: "case" }, 20);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lbs).toBe(40);
      expect(r.basis).toMatch(/20/);
    }
  });
  it("falls back to the order-guide case weight", () => {
    const r = lineLbs({ description: "picanha", quantity: 3, unit: "case" }, 20);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.lbs).toBe(60);
  });
  it("treats a pound quantity as pounds", () => {
    const r = lineLbs({ description: "filet", quantity: 20.4, unit: "lb" }, 20);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.lbs).toBe(20.4);
  });
  it("gets $/lb from the column, from extended, or from a case unit price", () => {
    expect(linePrice({ description: "x", quantity: 1, pricePerLb: 12.9 }, 61.2)).toEqual({ ok: true, pricePerLb: 12.9, cost: 789.48 });
    const fromExt = linePrice({ description: "x", quantity: 2, unit: "case", extended: 449.5 }, 58);
    expect(fromExt.ok).toBe(true);
    if (fromExt.ok) expect(fromExt.pricePerLb).toBeCloseTo(449.5 / 58, 4);
    const fromCase = linePrice({ description: "x", quantity: 2, unit: "case", unitPrice: 62 }, 20);
    expect(fromCase.ok).toBe(true);
    if (fromCase.ok) {
      expect(fromCase.cost).toBe(124);
      expect(fromCase.pricePerLb).toBeCloseTo(6.2, 4);
    }
  });
});

describe("posting", () => {
  it("takes a weighted average when the same meat is on more than one line", () => {
    const t = meatTotals([
      { meatId: "picanha", lbs: 20, pricePerLb: 12, cost: 240 },
      { meatId: "picanha", lbs: 10, pricePerLb: 15, cost: 150 },
    ]);
    expect(t.picanha.lbs).toBe(30);
    expect(t.picanha.cost).toBe(390);
    expect(t.picanha.pricePerLb).toBeCloseTo(13, 6);
  });
  it("adds pounds and cost to that month's purchases and updates the $/lb", () => {
    const records = generateSampleHistory("2026-11").map((r) => ({ ...r, sample: undefined }));
    const nov = records.find((r) => r.month === "2026-11")!;
    const before = nov.inventory!.picanha.purchases;
    const beforeCost = nov.inventory!.picanha.purchaseCost ?? 0;
    const posted = applyInvoice(
      { config: cfg, records, invoices: [], aliases: {} },
      { vendor: "Pampas Meat Company", invoiceNumber: "T-1", invoiceDate: "2026-11-20", lines: [] },
      [{ meatId: "picanha", description: "picanha", lbs: 50, pricePerLb: 13, cost: 650 }],
      "2026-11-20T12:00:00",
      { id: "t-1" },
    );
    const after = posted.records.find((r) => r.month === "2026-11")!;
    expect(after.inventory!.picanha.purchases).toBeCloseTo(before + 50, 4);
    expect(after.inventory!.picanha.purchaseCost).toBeCloseTo(beforeCost + 650, 2);
    expect(after.inventory!.picanha.end).toBe(nov.inventory!.picanha.end); // existing count is left alone
    expect(posted.config.prices.picanha).toBe(13);
    expect(posted.invoices).toHaveLength(1);
    expect(posted.aliases[aliasKey("picanha")]).toBe("picanha");
  });
  it("opens a new month with beginning from the previous ending, without inventing usage", () => {
    const records = generateSampleHistory("2026-11");
    const novEnd = records.find((r) => r.month === "2026-11")!.inventory!.ancho.end;
    const posted = addPurchasesToRecords(records, "2026-12", { ancho: { lbs: 41.8, cost: 800.47 } }, 69.95);
    const dec = posted.find((r) => r.month === "2026-12")!;
    expect(dec.inventory!.ancho.begin).toBe(novEnd);
    expect(dec.inventory!.ancho.purchases).toBeCloseTo(41.8, 4);
    expect(dec.inventory!.ancho.end).toBeCloseTo(novEnd + 41.8, 4);
  });
  it("remembers a manual match as an alias for the next invoice", () => {
    const line = { description: "HOUSE CAP STEAK", quantity: 10, unit: "lb", pricePerLb: 12 } as const;
    const review = buildReview([line], caseLbs);
    expect(review[0].meatId).toBeNull();
    const assigned = applyMeat(review[0], "picanha", "manual", 20);
    const posted = applyInvoice({ config: cfg, records: [], invoices: [], aliases: {} }, { vendor: "X", invoiceNumber: "2", invoiceDate: "2026-12-01", lines: [line] }, [{ meatId: assigned.meatId!, description: line.description, lbs: assigned.lbs!, pricePerLb: assigned.pricePerLb!, cost: assigned.cost! }], "2026-12-01T12:00:00", { id: "t-2" });
    expect(matchMeat(line, posted.aliases).meatId).toBe("picanha");
    expect(matchMeat(line, posted.aliases).method).toBe("alias");
  });
});

describe("price threshold", () => {
  it("warns at 5% and above, not at 4.9%, and never warns on a decrease", () => {
    expect(isPriceWarning(priceChangePct(12, 12.6), 5)).toBe(true); // +5%
    expect(isPriceWarning(priceChangePct(12, 12.84), 5)).toBe(true);
    expect(isPriceWarning(priceChangePct(12, 12.588), 5)).toBe(false); // +4.9%
    expect(isPriceWarning(priceChangePct(12, 11), 5)).toBe(false);
    expect(isPriceWarning(0, 5)).toBe(false);
  });
  it("compares to the previous invoice when there is history, otherwise to the order-guide price", () => {
    const invoices = samplePostedInvoices();
    expect(priorPrice("picanha", invoices, 12).price).toBeCloseTo(12.84, 4);
    expect(priorPrice("picanha", invoices, 12).vs).toBe("invoice");
    expect(priorPrice("leglamb", invoices, 11.5).price).toBe(11.5);
    expect(priorPrice("leglamb", invoices, 11.5).vs).toBe("order-guide");
    expect(priorPrice("picanha", invoices, 12, { date: "2026-10-16" }).price).toBeCloseTo(11.85, 4);
  });
  it("flags the sample November picanha (up 7%) and not the linguica decrease", () => {
    const invoices = samplePostedInvoices();
    const { warnings, notes } = currentAlerts(invoices, cfg, generateSampleHistory("2026-11"), 5);
    expect(warnings.map((w) => w.meatId)).toContain("picanha");
    const pic = warnings.find((w) => w.meatId === "picanha")!;
    expect(pic.oldPrice).toBeCloseTo(12, 4);
    expect(pic.newPrice).toBeCloseTo(12.84, 4);
    expect(pic.pctChange).toBeCloseTo(0.07, 4);
    expect(pic.monthlyImpact).toBeGreaterThan(0);
    const exp = expectedUsage(cfg, 5000);
    // impact uses typical guests from the records (November ~5,000)
    expect(pic.monthlyImpact).toBeGreaterThan(exp.rows.find((r) => r.id === "picanha")!.lbs * 0.5);
    expect(warnings.map((w) => w.meatId)).not.toContain("linguica");
    expect(notes.map((n) => n.meatId)).toContain("linguica");
  });
  it("warns on the loadable sample invoice for picanha and ribeye against posted history", () => {
    const invoices = samplePostedInvoices();
    const prices = latestPricesFromInvoices(invoices, cfg.prices);
    const review = buildReview(SAMPLE_INVOICE.lines, caseLbs);
    const { warnings, notes } = reviewAlerts(review, invoices, { ...cfg, prices }, generateSampleHistory("2026-11"), 5, SAMPLE_INVOICE);
    expect(warnings.map((w) => w.meatId).sort()).toEqual(["ancho", "picanha"]);
    const pic = warnings.find((w) => w.meatId === "picanha")!;
    expect(pic.oldPrice).toBeCloseTo(12.84, 4);
    expect(pic.newPrice).toBeCloseTo(13.55, 4);
    expect(pic.pctChange).toBeGreaterThan(0.05);
    expect(notes.map((n) => n.meatId)).toContain("filet");
  });
  it("respects an edited threshold", () => {
    const invoices = samplePostedInvoices();
    const at8 = currentAlerts(invoices, cfg, generateSampleHistory("2026-11"), 8);
    expect(at8.warnings.map((w) => w.meatId)).not.toContain("picanha"); // 7% is below 8
  });
});

describe("invoice CSV", () => {
  it("parses the template and maps common header aliases", () => {
    const r = parseInvoiceCsv(CSV_TEMPLATE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.invoice.vendor).toBe("Pampas Meat Company");
    expect(r.invoice.invoiceNumber).toBe("PMC-11847");
    expect(r.invoice.invoiceDate).toBe("2026-12-02");
    expect(r.invoice.lines).toHaveLength(3);
    expect(r.invoice.lines[0].itemCode).toBe("184D");
    expect(r.invoice.lines[0].catchWeightLb).toBe(61.2);
    expect(r.invoice.lines[0].pricePerLb).toBe(12.9);
  });
  it("asks for a column mapping when required headers are missing", () => {
    const csv = "Product Title,How Many,Net Wt,Line Amt\nCoulotte,3,61.2,789.48\n";
    const r = parseInvoiceCsv(csv);
    expect(r.ok).toBe(false);
    if (r.ok || !r.needsMapping) throw new Error("expected needsMapping");
    expect(r.missingRequired).toContain("Item description");
    expect(r.missingRequired.some((m) => /quantity/i.test(m) || /extended/i.test(m) || /\$\/lb/.test(m))).toBe(true);
    const mapped = parseInvoiceCsv(csv, { description: "Product Title", quantity: "How Many", catchWeight: "Net Wt", extended: "Line Amt" });
    expect(mapped.ok).toBe(true);
    if (!mapped.ok) return;
    expect(mapped.invoice.lines[0].description).toBe("Coulotte");
    expect(mapped.invoice.lines[0].catchWeightLb).toBe(61.2);
    expect(mapped.invoice.lines[0].extended).toBe(789.48);
  });
  it("auto-maps Vendor and Invoice # aliases", () => {
    const map = autoMapping(["Vendor", "Invoice #", "Date", "Item Description", "IMPS", "Qty", "Unit", "$/lb"]);
    expect(map.vendor).toBe("Vendor");
    expect(map.invoiceNumber).toBe("Invoice #");
    expect(map.description).toBe("Item Description");
    expect(map.itemCode).toBe("IMPS");
    expect(map.quantity).toBe("Qty");
    expect(map.pricePerLb).toBe("$/lb");
  });
});

describe("dates", () => {
  it("turns an invoice date into a month", () => {
    expect(monthFromDate("2026-12-02", "2026-01")).toBe("2026-12");
    expect(monthFromDate(null, "2026-01")).toBe("2026-01");
  });
});
