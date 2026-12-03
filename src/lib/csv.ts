import { nightlyRows, parseNightlyRows, type NightlyState } from "./nightly";
/** CSV reading/writing and the monthly inventory / history file format. */
import { MEATS } from "./meats";
import { addMonths, isMonth, sortMonths, type Budget, type BudgetMode, type MonthInventory, type MonthRecord } from "./calc";
import type { PostedInvoice } from "./invoice";
import { sanitizeAliases, sanitizeInvoice } from "./invoice";

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  // Pick the delimiter from the header line.
  const head = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ";" : head.includes("\t") && !head.includes(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

const esc = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote anything that could break the row, and neutralize spreadsheet formulas.
  const safe = /^[=+@]/.test(s) ? "'" + s : s;
  return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCsv = (rows: (string | number | null | undefined)[][]) => rows.map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";

export const INVENTORY_HEADER = [
  "month",
  "guests",
  "rodizio_price",
  "meat_id",
  "meat",
  "order_guide_name",
  "beginning_lb",
  "purchases_lb",
  "purchases_cost",
  "ending_lb",
  "budget_type",
  "budget_value",
];

const n = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? "" : Math.round(x * 10 ** d) / 10 ** d);

/**
 * Long format, one row per month and meat. The same file is the monthly count sheet (blank counts), the history export
 * and the history import, so they round-trip.
 */
export function inventoryCsv(records: MonthRecord[]): string {
  const rows: (string | number | null)[][] = [INVENTORY_HEADER];
  for (const rec of sortMonths(records)) {
    for (const m of MEATS) {
      const inv = rec.inventory?.[m.id];
      rows.push([
        rec.month,
        rec.guests || "",
        rec.rodizioPrice,
        m.id,
        m.menuName,
        m.orderGuideName,
        inv ? n(inv.begin) : "",
        inv ? n(inv.purchases) : "",
        inv ? n(inv.purchaseCost) : "",
        inv ? n(inv.end) : "",
        rec.budget?.mode ?? "",
        rec.budget ? n(rec.budget.value, 4) : "",
      ]);
    }
  }
  return toCsv(rows);
}

/** A blank count sheet for one month, with the beginning count filled from the previous month's ending count. */
export function countSheetCsv(month: string, previous: MonthRecord | null, rodizioPrice: number): string {
  const rec: MonthRecord = {
    month,
    guests: 0,
    rodizioPrice,
    budget: null,
    inventory: Object.fromEntries(
      MEATS.map((m) => {
        const prev = previous?.inventory?.[m.id];
        return [m.id, { begin: prev ? prev.end : 0, purchases: 0, purchaseCost: null, end: 0 }];
      }),
    ),
  };
  // Blank the counts the user has to fill in, keep the beginning counts.
  const csv = inventoryCsv([rec]).split(/\r\n/);
  const out = csv.map((line, i) => {
    if (i === 0 || !line) return line;
    const cells = parseCsv(line)[0];
    cells[7] = "";
    cells[8] = "";
    cells[9] = "";
    if (!previous?.inventory) cells[6] = "";
    return toCsv([cells]).trimEnd();
  });
  return out.join("\r\n");
}

export type ImportResult = { records: MonthRecord[]; errors: string[]; warnings: string[]; rowCount: number };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const HEADER_ALIASES: Record<string, string[]> = {
  month: ["month", "period", "date"],
  guests: ["guests", "guestcount", "covers", "rodizioguests"],
  rodizio_price: ["rodizioprice", "price", "rodizio"],
  meat_id: ["meatid", "id"],
  meat: ["meat", "item", "menuname", "name"],
  order_guide_name: ["orderguidename"],
  beginning_lb: ["beginninglb", "beginning", "begin", "beginninginventory", "open", "start"],
  purchases_lb: ["purchaseslb", "purchases", "purchased", "received", "in"],
  purchases_cost: ["purchasescost", "purchasecost", "purchasesdollars", "cost", "spend"],
  ending_lb: ["endinglb", "ending", "end", "endinginventory", "close", "count"],
  budget_type: ["budgettype", "budgetmode"],
  budget_value: ["budgetvalue", "budget"],
};

function toMonth(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}`;
  m = /^(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return `${m[2]}-${m[1].padStart(2, "0")}`;
  const d = Date.parse(`${t} 1`);
  if (/^[A-Za-z]{3,9}\.? \d{4}$/.test(t) && Number.isFinite(d)) {
    const dt = new Date(d);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  }
  return null;
}
const toNum = (s: string | undefined): number | null => {
  if (s === undefined) return null;
  const t = s.replace(/[$,\s]/g, "");
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : NaN;
};

const meatLookup = (() => {
  const map = new Map<string, string>();
  for (const m of MEATS) {
    map.set(norm(m.id), m.id);
    map.set(norm(m.menuName), m.id);
    map.set(norm(m.english), m.id);
    map.set(norm(m.orderGuideName), m.id);
  }
  return map;
})();

export function parseInventoryCsv(text: string): ImportResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const table = parseCsv(text);
  if (table.length < 2) return { records: [], errors: ["The file has no data rows."], warnings, rowCount: 0 };
  const header = table[0].map(norm);
  const col: Record<string, number> = {};
  for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
    const i = header.findIndex((h) => aliases.includes(h));
    if (i >= 0) col[key] = i;
  }
  for (const need of ["month", "ending_lb"]) if (col[need] === undefined) errors.push(`Missing a "${need}" column.`);
  if (col.meat_id === undefined && col.meat === undefined) errors.push('Missing a "meat" or "meat_id" column.');
  if (errors.length) return { records: [], errors, warnings, rowCount: 0 };

  type Acc = { guests: number; price: number | null; inv: MonthInventory; budget: Budget | null; seen: number };
  const months = new Map<string, Acc>();
  let rowCount = 0;
  for (let r = 1; r < table.length; r++) {
    const cells = table[r];
    const first = (cells[0] ?? "").trim();
    if (first.startsWith("#") || /^(invoice_id|alias|price_alert_pct)$/i.test(first)) break;
    const get = (k: string) => (col[k] === undefined ? undefined : cells[col[k]]?.trim());
    const line = r + 1;
    const month = toMonth(get("month") ?? "");
    if (!month || !isMonth(month)) {
      errors.push(`Line ${line}: "${get("month") ?? ""}" is not a month (use YYYY-MM).`);
      continue;
    }
    const idRaw = get("meat_id") || get("meat") || "";
    const id = meatLookup.get(norm(idRaw)) ?? meatLookup.get(norm(get("meat") ?? ""));
    if (!id) {
      errors.push(`Line ${line}: unknown meat "${idRaw}".`);
      continue;
    }
    const acc = months.get(month) ?? { guests: 0, price: null, inv: {}, budget: null, seen: 0 };
    months.set(month, acc);
    const guests = toNum(get("guests"));
    if (guests !== null && !Number.isNaN(guests) && guests > 0) acc.guests = Math.max(acc.guests, Math.round(guests));
    const price = toNum(get("rodizio_price"));
    if (price !== null && !Number.isNaN(price) && price > 0) acc.price = price;
    const bt = (get("budget_type") ?? "").trim();
    const bv = toNum(get("budget_value"));
    if (bt && bv !== null && !Number.isNaN(bv) && bv >= 0) {
      const mode: BudgetMode | null = /^pct|percent|%/i.test(bt) ? "pct" : /guest/i.test(bt) ? "perGuest" : /dollar|\$|usd/i.test(bt) ? "dollars" : null;
      if (mode) acc.budget = { mode, value: bv };
    }
    const begin = toNum(get("beginning_lb"));
    const purchases = toNum(get("purchases_lb"));
    const cost = toNum(get("purchases_cost"));
    const end = toNum(get("ending_lb"));
    if ([begin, purchases, cost, end].some((v) => v !== null && Number.isNaN(v))) {
      errors.push(`Line ${line}: a count or cost is not a number.`);
      continue;
    }
    if ([begin, purchases, end].some((v) => v !== null && v < 0)) {
      errors.push(`Line ${line}: counts cannot be negative.`);
      continue;
    }
    if (end === null && begin === null && purchases === null) continue; // blank sheet row
    if (end === null || begin === null) {
      errors.push(`Line ${line}: ${MEATS.find((m) => m.id === id)!.menuName} needs both a beginning and an ending count.`);
      continue;
    }
    acc.inv[id] = { begin, purchases: purchases ?? 0, purchaseCost: cost !== null && cost > 0 ? cost : null, end };
    acc.seen++;
    rowCount++;
  }
  const records: MonthRecord[] = [];
  for (const [month, acc] of months) {
    const have = Object.keys(acc.inv).length;
    if (acc.guests <= 0 && have === 0) {
      warnings.push(`${month}: no guest count and no counts, skipped.`);
      continue;
    }
    if (acc.guests <= 0) warnings.push(`${month}: no guest count, so expected usage cannot be calculated. Enter the guests and save again.`);
    if (have > 0 && have < MEATS.length) {
      for (const m of MEATS) if (!acc.inv[m.id]) acc.inv[m.id] = { begin: 0, purchases: 0, purchaseCost: null, end: 0 };
      warnings.push(`${month}: ${MEATS.length - have} meats had no counts and were set to zero.`);
    }
    records.push({
      month,
      guests: acc.guests,
      rodizioPrice: acc.price ?? 69.95,
      inventory: have > 0 ? acc.inv : null,
      budget: acc.budget,
    });
  }
  return { records: sortMonths(records), errors, warnings, rowCount };
}


export const INVOICE_EXPORT_HEADER = [
  "invoice_id",
  "invoice_number",
  "invoice_date",
  "vendor",
  "meat_id",
  "meat",
  "description",
  "lbs",
  "price_per_lb",
  "cost",
  "prior_price",
  "prior_source",
  "sample",
];

export const ALIAS_EXPORT_HEADER = ["alias", "meat_id"];

export type HistoryFile = ImportResult & {
  nightly: NightlyState | null;
  invoices: PostedInvoice[];
  aliases: Record<string, string>;
  priceAlertPct: number | null;
};

/** Full history file: inventory table, then optional # invoices, # aliases and # settings sections. */
export function historyExport(
  records: MonthRecord[],
  invoices: PostedInvoice[] = [],
  aliases: Record<string, string> = {},
  priceAlertPct: number | null = null,
  nightly: NightlyState | null = null,
): string {
  const parts = [inventoryCsv(records).trimEnd()];
  if (invoices.length) {
    const rows: (string | number | null)[][] = [INVOICE_EXPORT_HEADER];
    for (const inv of invoices) {
      for (const l of inv.lines) {
        const meat = MEATS.find((m) => m.id === l.meatId);
        rows.push([
          inv.id,
          inv.invoiceNumber,
          inv.invoiceDate,
          inv.vendor,
          l.meatId,
          meat?.menuName ?? l.meatId,
          l.description,
          n(l.lbs, 4),
          n(l.pricePerLb, 4),
          n(l.cost),
          n(l.priorPrice, 4),
          l.priorSource,
          inv.sample ? "sample" : "",
        ]);
      }
    }
    parts.push("", "# invoices", toCsv(rows).trimEnd());
  }
  const aliasEntries = Object.entries(aliases);
  if (aliasEntries.length) {
    parts.push("", "# aliases", toCsv([ALIAS_EXPORT_HEADER, ...aliasEntries]).trimEnd());
  }
  if (nightly && nightly.counts.length) {
    parts.push("", "# nightly", toCsv(nightlyRows(nightly)).trimEnd());
  }
  if (priceAlertPct != null) {
    parts.push("", "# settings", toCsv([["price_alert_pct"], [n(priceAlertPct, 4)]]).trimEnd());
  }
  return parts.join("\r\n") + "\r\n";
}

function sectionRows(table: string[][], name: string): string[][] {
  const start = table.findIndex((r) => /^#\s*/.test((r[0] ?? "").trim()) && (r[0] ?? "").toLowerCase().includes(name));
  if (start < 0) return [];
  const out: string[][] = [];
  for (let i = start + 1; i < table.length; i++) {
    const first = (table[i][0] ?? "").trim();
    if (first.startsWith("#")) break;
    out.push(table[i]);
  }
  return out;
}

export function parseHistoryCsv(text: string): HistoryFile {
  const base = parseInventoryCsv(text);
  const table = parseCsv(text);
  const invRows = sectionRows(table, "invoice");
  const invoices: PostedInvoice[] = [];
  if (invRows.length >= 2) {
    const header = invRows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
    const idx = (name: string) => header.indexOf(name);
    const groups = new Map<string, PostedInvoice>();
    for (const cells of invRows.slice(1)) {
      const get = (name: string) => {
        const i = idx(name);
        return i >= 0 ? cells[i] : "";
      };
      const raw = {
        id: get("invoice_id"),
        invoiceNumber: get("invoice_number"),
        invoiceDate: get("invoice_date"),
        vendor: get("vendor"),
        month: get("invoice_date")?.slice(0, 7),
        postedAt: `${get("invoice_date")}T12:00:00`,
        sample: get("sample").toLowerCase() === "sample",
        lines: [
          {
            meatId: get("meat_id") || get("meat"),
            description: get("description"),
            lbs: toNum(get("lbs")),
            pricePerLb: toNum(get("price_per_lb")),
            cost: toNum(get("cost")),
            priorPrice: toNum(get("prior_price")),
            priorSource: get("prior_source") === "invoice" ? "invoice" : "order-guide",
          },
        ],
      };
      const key = raw.id || `${raw.invoiceNumber}:${raw.invoiceDate}`;
      const existing = groups.get(key);
      if (existing) existing.lines.push(raw.lines[0] as PostedInvoice["lines"][number]);
      else groups.set(key, raw as unknown as PostedInvoice);
    }
    for (const g of groups.values()) {
      const ok = sanitizeInvoice(g);
      if (ok) invoices.push(ok);
    }
  }
  const aliasRows = sectionRows(table, "alias");
  let aliases: Record<string, string> = {};
  if (aliasRows.length >= 2) {
    const header = aliasRows[0].map((h) => h.trim().toLowerCase());
    const ai = header.indexOf("alias");
    const mi = header.indexOf("meat_id") >= 0 ? header.indexOf("meat_id") : header.indexOf("meat");
    const raw: Record<string, string> = {};
    for (const cells of aliasRows.slice(1)) {
      const a = (ai >= 0 ? cells[ai] : "")?.trim();
      const m = (mi >= 0 ? cells[mi] : "")?.trim();
      if (a && m) raw[a] = m;
    }
    aliases = sanitizeAliases(raw);
  }
  const settings = sectionRows(table, "setting");
  let priceAlertPct: number | null = null;
  if (settings.length >= 2 && settings[0][0]?.trim().toLowerCase() === "price_alert_pct") {
    const v = toNum(settings[1][0]);
    if (v != null && !Number.isNaN(v) && v >= 0) priceAlertPct = v;
  }
  const nightlyTable = sectionRows(table, "nightly");
  const nightly = nightlyTable.length >= 2 ? parseNightlyRows(nightlyTable) : null;
  return { ...base, nightly, invoices, aliases, priceAlertPct };
}

/** Next month after the latest record, for the count-sheet default. */
export const nextMonthAfter = (recs: MonthRecord[], fallback: string) => (recs.length ? addMonths(sortMonths(recs)[recs.length - 1].month, 1) : fallback);
