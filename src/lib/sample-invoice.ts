import type { ParsedInvoice, PostedInvoice } from "./invoice";
import { meatTotals } from "./invoice";

/** A fictional purveyor invoice, labeled as sample, covering several of the 16 rodizio meats. */
export const SAMPLE_INVOICE_META = {
  supplierAddress: "2400 Packinghouse Rd, Dallas, TX 75212",
  billTo: "Sample Churrascaria",
  terms: "Net 14",
  sampleLabel: "SAMPLE — not a real invoice",
};

export const SAMPLE_INVOICE: ParsedInvoice = {
  vendor: "Pampas Meat Company",
  invoiceNumber: "PMC-11847",
  invoiceDate: "2026-12-02",
  lines: [
    { description: "BEEF TOP SIRLOIN CAP (COULOTTE) CHOICE FAT-ON", itemCode: "184D", pack: "2/10 lb", quantity: 3, unit: "case", catchWeightLb: 61.2, pricePerLb: 13.55, extended: 829.26 },
    { description: "BEEF RIBEYE ROLL LIP-ON BNL CHOICE", itemCode: "112A", pack: "2/10 lb", quantity: 2, unit: "case", catchWeightLb: 41.8, pricePerLb: 19.15, extended: 800.47 },
    { description: "BEEF TENDERLOIN PSMO PEELED CHOICE", itemCode: "189A", quantity: 20.4, unit: "lb", pricePerLb: 18.45, extended: 376.38 },
    { description: "BEEF BOTTOM SIRLOIN FLAP BNL", itemCode: "185A", pack: "20 lb", quantity: 1, unit: "case", pricePerLb: 8.25, extended: 165.0 },
    { description: "BEEF TOP SIRLOIN BUTT BNL CHOICE", itemCode: "184", pack: "2/12 lb", quantity: 2, unit: "case", catchWeightLb: 47.6, pricePerLb: 5.6, extended: 266.56 },
    { description: "BEEF SHORT PLATE SHORT RIBS TRIMMED", itemCode: "123A", quantity: 2, unit: "case", catchWeightLb: 58.0, extended: 449.5 },
    { description: "PORK SPARERIBS ST LOUIS STYLE", itemCode: "416A", pack: "35 lb", quantity: 1, unit: "case", catchWeightLb: 34.8, pricePerLb: 2.5, extended: 87.0 },
    { description: "LINGUICA CALABRESA SMOKED 10#", pack: "10 lb", quantity: 2, unit: "case", pricePerLb: 6.2, extended: 124.0 },
    { description: "CHICKEN DRUMSTICK GRADE A 40#", pack: "40 lb", quantity: 1, unit: "case", pricePerLb: 1.2, extended: 48.0 },
    { description: "SHRIMP WHITE P&D TAIL-ON 21/25 IQF", pack: "5/2 lb", quantity: 2, unit: "case", pricePerLb: 9.8, extended: 196.0 },
    { description: "HICKORY WOOD CHUNKS 40 LB BAG", pack: "40 lb", quantity: 1, unit: "bag", unitPrice: 28, extended: 28 },
  ],
};

type SeedLine = { meatId: string; description: string; lbs: number; pricePerLb: number };

function seedInvoice(
  id: string,
  invoiceNumber: string,
  invoiceDate: string,
  vendor: string,
  lines: SeedLine[],
  prior: Record<string, { price: number; vs: "invoice" | "order-guide" }>,
): PostedInvoice {
  const totals = meatTotals(lines.map((l) => ({ meatId: l.meatId, lbs: l.lbs, pricePerLb: l.pricePerLb, cost: Math.round(l.lbs * l.pricePerLb * 100) / 100 })));
  return {
    id,
    invoiceNumber,
    invoiceDate,
    vendor,
    month: invoiceDate.slice(0, 7),
    postedAt: `${invoiceDate}T15:00:00`,
    sample: true,
    lines: lines.map((l) => ({
      meatId: l.meatId,
      description: l.description,
      lbs: l.lbs,
      pricePerLb: totals[l.meatId].pricePerLb,
      cost: Math.round(l.lbs * l.pricePerLb * 100) / 100,
      priorPrice: prior[l.meatId]?.price ?? l.pricePerLb,
      priorSource: prior[l.meatId]?.vs ?? "order-guide",
    })),
  };
}

const V = "Pampas Meat Company";

const L = {
  picanha: "BEEF TOP SIRLOIN CAP (COULOTTE) CHOICE FAT-ON",
  ancho: "BEEF RIBEYE ROLL LIP-ON BNL CHOICE",
  filet: "BEEF TENDERLOIN PSMO PEELED CHOICE",
  fraldinha: "BEEF BOTTOM SIRLOIN FLAP BNL",
  alcatra: "BEEF TOP SIRLOIN BUTT BNL CHOICE",
  beefribs: "BEEF SHORT PLATE SHORT RIBS TRIMMED",
  porkribs: "PORK SPARERIBS ST LOUIS STYLE",
  linguica: "LINGUICA CALABRESA SMOKED 10#",
  coxa: "CHICKEN DRUMSTICK GRADE A 40#",
  shrimp: "SHRIMP WHITE P&D TAIL-ON 21/25 IQF",
};

/**
 * Three already-posted sample invoices (Sep–Nov 2026). Pounds are a portion of that month's
 * purchases already in the sample inventory — they are a log for price history, not added again.
 * November picanha is up 7% from October, so the 5% warning shows on the dashboard.
 */
export function samplePostedInvoices(): PostedInvoice[] {
  const sep = seedInvoice(
    "sample-pmc-11012",
    "PMC-11012",
    "2026-09-18",
    V,
    [
      { meatId: "picanha", description: L.picanha, lbs: 240, pricePerLb: 11.85 },
      { meatId: "ancho", description: L.ancho, lbs: 120, pricePerLb: 17.6 },
      { meatId: "filet", description: L.filet, lbs: 80, pricePerLb: 18.4 },
      { meatId: "fraldinha", description: L.fraldinha, lbs: 140, pricePerLb: 8.2 },
      { meatId: "alcatra", description: L.alcatra, lbs: 180, pricePerLb: 5.45 },
      { meatId: "beefribs", description: L.beefribs, lbs: 160, pricePerLb: 7.7 },
      { meatId: "linguica", description: L.linguica, lbs: 60, pricePerLb: 6.45 },
      { meatId: "shrimp", description: L.shrimp, lbs: 40, pricePerLb: 9.4 },
    ],
    {
      picanha: { price: 12, vs: "order-guide" },
      ancho: { price: 17.75, vs: "order-guide" },
      filet: { price: 18.5, vs: "order-guide" },
      fraldinha: { price: 8.25, vs: "order-guide" },
      alcatra: { price: 5.5, vs: "order-guide" },
      beefribs: { price: 7.75, vs: "order-guide" },
      linguica: { price: 6.5, vs: "order-guide" },
      shrimp: { price: 9.5, vs: "order-guide" },
    },
  );
  const oct = seedInvoice(
    "sample-pmc-11408",
    "PMC-11408",
    "2026-10-16",
    V,
    [
      { meatId: "picanha", description: L.picanha, lbs: 250, pricePerLb: 12.0 },
      { meatId: "ancho", description: L.ancho, lbs: 125, pricePerLb: 17.7 },
      { meatId: "filet", description: L.filet, lbs: 85, pricePerLb: 18.5 },
      { meatId: "fraldinha", description: L.fraldinha, lbs: 145, pricePerLb: 8.25 },
      { meatId: "alcatra", description: L.alcatra, lbs: 190, pricePerLb: 5.5 },
      { meatId: "beefribs", description: L.beefribs, lbs: 165, pricePerLb: 7.75 },
      { meatId: "porkribs", description: L.porkribs, lbs: 90, pricePerLb: 2.55 },
      { meatId: "linguica", description: L.linguica, lbs: 60, pricePerLb: 6.5 },
      { meatId: "coxa", description: L.coxa, lbs: 80, pricePerLb: 1.22 },
      { meatId: "shrimp", description: L.shrimp, lbs: 42, pricePerLb: 9.45 },
    ],
    {
      picanha: { price: 11.85, vs: "invoice" },
      ancho: { price: 17.6, vs: "invoice" },
      filet: { price: 18.4, vs: "invoice" },
      fraldinha: { price: 8.2, vs: "invoice" },
      alcatra: { price: 5.45, vs: "invoice" },
      beefribs: { price: 7.7, vs: "invoice" },
      porkribs: { price: 2.6, vs: "order-guide" },
      linguica: { price: 6.45, vs: "invoice" },
      coxa: { price: 1.25, vs: "order-guide" },
      shrimp: { price: 9.4, vs: "invoice" },
    },
  );
  const nov = seedInvoice(
    "sample-pmc-11720",
    "PMC-11720",
    "2026-11-13",
    V,
    [
      { meatId: "picanha", description: L.picanha, lbs: 255, pricePerLb: 12.84 },
      { meatId: "ancho", description: L.ancho, lbs: 130, pricePerLb: 17.8 },
      { meatId: "filet", description: L.filet, lbs: 88, pricePerLb: 18.55 },
      { meatId: "fraldinha", description: L.fraldinha, lbs: 150, pricePerLb: 8.3 },
      { meatId: "alcatra", description: L.alcatra, lbs: 185, pricePerLb: 5.52 },
      { meatId: "beefribs", description: L.beefribs, lbs: 170, pricePerLb: 7.8 },
      { meatId: "porkribs", description: L.porkribs, lbs: 95, pricePerLb: 2.48 },
      { meatId: "linguica", description: L.linguica, lbs: 65, pricePerLb: 6.2 },
      { meatId: "coxa", description: L.coxa, lbs: 85, pricePerLb: 1.2 },
      { meatId: "shrimp", description: L.shrimp, lbs: 44, pricePerLb: 9.55 },
    ],
    {
      picanha: { price: 12.0, vs: "invoice" },
      ancho: { price: 17.7, vs: "invoice" },
      filet: { price: 18.5, vs: "invoice" },
      fraldinha: { price: 8.25, vs: "invoice" },
      alcatra: { price: 5.5, vs: "invoice" },
      beefribs: { price: 7.75, vs: "invoice" },
      porkribs: { price: 2.55, vs: "invoice" },
      linguica: { price: 6.5, vs: "invoice" },
      coxa: { price: 1.22, vs: "invoice" },
      shrimp: { price: 9.45, vs: "invoice" },
    },
  );
  return [sep, oct, nov];
}
