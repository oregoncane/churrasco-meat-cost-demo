/**
 * POS covers import and accounting export.
 *
 * Import: a sales export from Toast, Aloha or any POS, as CSV. Two shapes are read:
 *  - Long (item level), e.g. Toast "Item Selection Details" or an Aloha PMIX by day: one row per item sold,
 *    with a date, an item name and a quantity, and optionally a service / daypart, a time and net sales.
 *  - Wide (one row per shift): date, daypart and one column per cover category (rodizio, child, comp,
 *    half_price, light_picanha, light_lamb).
 * Item names are matched to cover categories by keyword (child, comp, half, light picanha, light lamb, rodizio)
 * or by a saved alias; anything else needs a match or is ignored (drinks, desserts, add-ons).
 *
 * Export: CSV files to bring the numbers into MarginEdge, Restaurant365 or a spreadsheet. The column names are
 * plain and stable; map them once in the import template of the accounting system.
 */
import { parseCsv, toCsv } from "./csv";
import { COVER_DEFS, COVER_IDS, emptyCoverCounts, type CoverId } from "./covers";
import { MEATS } from "./meats";
import type { Config } from "./calc";
import { addDays } from "./nightly";
import { dayType, saladRows, shiftId, shiftTotals, sortShifts, type Daypart, type RodizioState, type ShiftLog } from "./rodizio";

export type PosRow = { date: string; daypart: Daypart; item: string; qty: number; sales: number | null; daypartGuessed: boolean };
export type PosItem = { name: string; qty: number; guess: CoverId | "ignore" | null };
export type PosParse = {
  format: "long" | "wide" | null;
  rows: PosRow[];
  items: PosItem[];
  /** Wide files: covers by shift id. */
  wide: Map<string, { date: string; daypart: Daypart; covers: Record<CoverId, number> }>;
  errors: string[];
  warnings: string[];
};

const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Header aliases, normalized (lowercase, punctuation as spaces). First match wins. */
export const POS_COLUMNS = {
  date: ["business date", "date of business", "dob", "order date", "opened", "sent date", "date", "day"],
  daypart: ["service", "daypart", "day part", "meal period", "period", "shift"],
  time: ["time", "order time", "opened time", "check opened"],
  item: ["menu item", "item name", "item", "menu item name", "product", "description"],
  qty: ["qty", "quantity", "qty sold", "quantity sold", "item qty", "count", "covers", "guests"],
  sales: ["net sales", "net price", "net amount", "sales", "gross sales", "amount"],
  void: ["void", "void ", "voided", "is void"],
} as const;

function findCol(header: string[], names: readonly string[]): number {
  for (const n of names) {
    const i = header.indexOf(n);
    if (i >= 0) return i;
  }
  return -1;
}

/** "2026-12-05", "12/5/2026", "12/05/26", "12/05/26 6:32 PM", "2026-12-05T18:32" -> date and hour. */
export function parsePosDate(s: string): { date: string; hour: number | null } | null {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  let y: number, mo: number, d: number, hour: number | null = null;
  if (m) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (m[4] != null) hour = Number(m[4]);
  } else {
    m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?)?/);
    if (!m) return null;
    [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y < 100) y += 2000;
    if (m[4] != null) {
      hour = Number(m[4]) % 12;
      const ap = m[6]?.toLowerCase();
      if (ap === "pm") hour += 12;
      else if (!ap) hour = Number(m[4]);
    }
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const date = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  if (Number.isNaN(Date.parse(date + "T00:00:00Z"))) return null;
  return { date, hour };
}

export const daypartFromText = (s: string): Daypart | null => {
  const t = s.toLowerCase();
  if (/lunch|almo[cç]o|brunch|day ?time/.test(t)) return "lunch";
  if (/dinner|jantar|supper|evening|night/.test(t)) return "dinner";
  return null;
};

/** Default keyword match from a POS item name to a cover category. */
export function guessCover(item: string): CoverId | null {
  const t = item.toLowerCase();
  if (/\bcomp/.test(t)) return "comp";
  if (/half|1\/2|meia|birthday|bday/.test(t)) return "halfPrice";
  if (/child|kid|crian[cç]a|infantil/.test(t)) return "child";
  if (/light/.test(t) && /picanha/.test(t)) return "lightPicanha";
  if (/picanha plate|picanha only/.test(t)) return "lightPicanha";
  if (/light/.test(t) && /lamb|cordeiro/.test(t)) return "lightLamb";
  if (/rod[ií]zio|churrasco|full (meat|experience)|gaucho experience/.test(t)) return "rodizio";
  return null;
}

const WIDE_ALIASES: Record<CoverId, string[]> = {
  rodizio: ["rodizio", "full rodizio", "adult rodizio"],
  child: ["child", "child rodizio", "kids", "kid rodizio"],
  comp: ["comp", "comp child", "comps"],
  halfPrice: ["half price", "halfprice", "half price rodizio"],
  lightPicanha: ["light picanha", "lightpicanha"],
  lightLamb: ["light lamb", "lightlamb"],
};

const toNum = (s: string | undefined) => {
  if (s == null) return NaN;
  const t = s.trim().replace(/[$,\s]/g, "");
  if (/^\(.*\)$/.test(t)) return -Number(t.slice(1, -1));
  return t === "" ? NaN : Number(t);
};

export function parsePosCsv(text: string, aliases: Record<string, CoverId | "ignore"> = {}): PosParse {
  const out: PosParse = { format: null, rows: [], items: [], wide: new Map(), errors: [], warnings: [] };
  const table = parseCsv(text).filter((r) => r.some((c) => c.trim() !== ""));
  if (table.length < 2) {
    out.errors.push("The file has no rows.");
    return out;
  }
  const header = table[0].map(norm);
  const cDate = findCol(header, POS_COLUMNS.date);
  if (cDate < 0) {
    out.errors.push(`No date column. Expected one of: ${POS_COLUMNS.date.join(", ")}.`);
    return out;
  }
  const cDaypart = findCol(header, POS_COLUMNS.daypart);
  const cTime = findCol(header, POS_COLUMNS.time);
  const wideCols = Object.fromEntries(COVER_IDS.map((id) => [id, findCol(header, WIDE_ALIASES[id])])) as Record<CoverId, number>;
  const cItem = findCol(header, POS_COLUMNS.item);
  const cQty = findCol(header, POS_COLUMNS.qty);
  const isWide = cItem < 0 && wideCols.rodizio >= 0;
  if (!isWide && (cItem < 0 || cQty < 0)) {
    out.errors.push("Could not find an item and a quantity column, or cover columns (rodizio, child, comp, half_price, light_picanha, light_lamb).");
    return out;
  }
  out.format = isWide ? "wide" : "long";
  const cSales = findCol(header, POS_COLUMNS.sales);
  const cVoid = findCol(header, POS_COLUMNS.void);
  let guessedDaypart = 0;
  const itemQty = new Map<string, { name: string; qty: number }>();
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const d = parsePosDate(cells[cDate] ?? "");
    if (!d) {
      out.errors.push(`Row ${line}: "${cells[cDate] ?? ""}" is not a date.`);
      return;
    }
    let daypart = cDaypart >= 0 ? daypartFromText(cells[cDaypart] ?? "") : null;
    let hour = d.hour;
    if (hour === null && cTime >= 0) {
      const tm = (cells[cTime] ?? "").match(/(\d{1,2}):(\d{2})\s*([AaPp][Mm])?/);
      if (tm) {
        const ap = tm[3]?.toLowerCase();
        hour = ap ? (Number(tm[1]) % 12) + (ap === "pm" ? 12 : 0) : Number(tm[1]);
      }
    }
    let guessed = false;
    if (!daypart && hour !== null) daypart = hour < 16 ? "lunch" : "dinner";
    if (!daypart) {
      daypart = "dinner";
      guessed = true;
      guessedDaypart++;
    }
    if (isWide) {
      const key = shiftId(d.date, daypart);
      const cur = out.wide.get(key) ?? { date: d.date, daypart, covers: emptyCoverCounts() };
      for (const id of COVER_IDS) {
        const c = wideCols[id];
        if (c < 0) continue;
        const n = toNum(cells[c]);
        if (Number.isFinite(n) && n >= 0) cur.covers[id] += Math.round(n);
      }
      out.wide.set(key, cur);
      return;
    }
    if (cVoid >= 0 && /^(true|yes|y|1|void)$/i.test((cells[cVoid] ?? "").trim())) return;
    const item = (cells[cItem] ?? "").trim();
    const qty = toNum(cells[cQty]);
    if (!item || !Number.isFinite(qty)) {
      out.warnings.push(`Row ${line}: skipped (no item or quantity).`);
      return;
    }
    const sales = cSales >= 0 ? toNum(cells[cSales]) : NaN;
    out.rows.push({ date: d.date, daypart, item, qty, sales: Number.isFinite(sales) ? sales : null, daypartGuessed: guessed });
    const k = item.toLowerCase();
    const it = itemQty.get(k) ?? { name: item, qty: 0 };
    it.qty += qty;
    itemQty.set(k, it);
  });
  out.items = [...itemQty.entries()].map(([k, v]) => ({ name: v.name, qty: v.qty, guess: aliases[k] ?? guessCover(v.name) })).sort((a, b) => b.qty - a.qty);
  if (guessedDaypart) out.warnings.push(`${guessedDaypart} ${guessedDaypart === 1 ? "row has" : "rows have"} no service, daypart or time; counted as dinner.`);
  if (out.errors.length > 20) out.errors = [...out.errors.slice(0, 20), `${out.errors.length - 20} more rows could not be read.`];
  return out;
}

/** Covers by shift from a parsed file and the item matches (item name lowercase -> cover id or "ignore"). */
export function posCovers(p: PosParse, matches: Record<string, CoverId | "ignore" | null>): { date: string; daypart: Daypart; covers: Record<CoverId, number> }[] {
  if (p.format === "wide") return [...p.wide.values()];
  const by = new Map<string, { date: string; daypart: Daypart; covers: Record<CoverId, number> }>();
  for (const r of p.rows) {
    const m = matches[r.item.toLowerCase()];
    if (!m || m === "ignore") continue;
    const key = shiftId(r.date, r.daypart);
    const cur = by.get(key) ?? { date: r.date, daypart: r.daypart, covers: emptyCoverCounts() };
    cur.covers[m] = Math.max(0, cur.covers[m] + Math.round(r.qty));
    by.set(key, cur);
  }
  return [...by.values()];
}

/** Put imported covers on the matching shifts (same date and daypart): covers are replaced, weigh-backs kept. */
export function mergePosCovers(shifts: ShiftLog[], incoming: { date: string; daypart: Daypart; covers: Record<CoverId, number> }[]): ShiftLog[] {
  const map = new Map(shifts.map((s) => [s.id, s]));
  for (const c of incoming) {
    const id = shiftId(c.date, c.daypart);
    const cur = map.get(id);
    if (cur) {
      // The covers are now yours, so the shift is no longer removed with the sample data.
      const { sample: _sample, ...rest } = cur;
      map.set(id, { ...rest, covers: c.covers });
    } else map.set(id, { id, date: c.date, daypart: c.daypart, covers: c.covers, pulled: {}, returned: {} });
  }
  return sortShifts([...map.values()]);
}

/** A small Toast-style file for the demo ("Load sample POS export"). */
export function samplePosCsv(date: string): string {
  const rows: (string | number)[][] = [["Order Date", "Service", "Menu Item", "Menu Group", "Qty", "Net Price", "Void?"]];
  const add = (time: string, service: string, item: string, group: string, qty: number, price: number) => rows.push([`${date.slice(5, 7)}/${date.slice(8)}/${date.slice(2, 4)} ${time}`, service, item, group, qty, (qty * price).toFixed(2), "false"]);
  add("11:42 AM", "Lunch", "Full Rodizio", "Churrasco", 48, 69.95);
  add("12:10 PM", "Lunch", "Child Rodizio (6-12)", "Churrasco", 7, 34.98);
  add("12:15 PM", "Lunch", "Comp Kid Under 5", "Churrasco", 3, 0);
  add("12:20 PM", "Lunch", "Half-Price Birthday Rodizio", "Promos", 4, 34.98);
  add("12:31 PM", "Lunch", "Light Picanha Plate", "Light Plates", 6, 46.95);
  add("12:40 PM", "Lunch", "Light Lamb Plate", "Light Plates", 2, 45.95);
  add("12:41 PM", "Lunch", "Caipirinha", "Bar", 19, 13);
  add("12:55 PM", "Lunch", "Papaya Cream", "Dessert", 9, 10);
  add("1:05 PM", "Lunch", "Full Rodizio", "Churrasco", 1, 69.95);
  rows.push([`${date.slice(5, 7)}/${date.slice(8)}/${date.slice(2, 4)} 1:06 PM`, "Lunch", "Full Rodizio", "Churrasco", 1, "69.95", "true"]);
  return toCsv(rows);
}

export const POS_TEMPLATE_WIDE = toCsv([["date", "daypart", "rodizio", "child", "comp", "half_price", "light_picanha", "light_lamb"], ["2026-12-05", "lunch", 52, 6, 2, 3, 5, 2], ["2026-12-05", "dinner", 160, 22, 6, 4, 9, 4]]);

/* ------------------------------------------------------------------ export */

export const SHIFT_EXPORT_HEADER = ["date", "location", "daypart", "day_type", "meat_id", "meat", "order_guide_name", "pulled_lb", "returned_cooked_lb", "returned_lb", "consumed_lb", "price_per_lb", "consumed_cost", "returned_cost", "covers", "weighted_guests", "cost_per_guest"];

/** One row per shift and meat with a weigh-back. */
export function shiftDetailCsv(r: RodizioState, cfg: Config): string {
  const rows: (string | number)[][] = [SHIFT_EXPORT_HEADER];
  for (const s of sortShifts(r.shifts)) {
    const { rows: meat, totals } = shiftTotals(s, cfg);
    for (const m of meat) {
      if (m.pulledLb <= 0) continue;
      const def = MEATS.find((x) => x.id === m.id)!;
      rows.push([s.date, r.settings.locationName, s.daypart, dayType(s.date), m.id, def.menuName, def.orderGuideName, m.pulledLb.toFixed(2), m.returnedCookedLb.toFixed(2), m.returnedLb.toFixed(2), m.consumedLb.toFixed(2), m.price.toFixed(4), m.consumedCost.toFixed(2), m.returnedCost.toFixed(2), totals.headcount, totals.guests.toFixed(2), m.costPerGuest === null ? "" : m.costPerGuest.toFixed(4)]);
    }
  }
  return toCsv(rows);
}

export const SUMMARY_EXPORT_HEADER = ["date", "location", "cost_center", "account", "description", "amount", "covers", "weighted_guests", "cost_per_guest"];

/**
 * Daily cost summary, one row per day and cost center: rodizio meat (consumed), returned meat, and salad bar
 * (weekly, dated the Sunday the week ends). For a MarginEdge / R365 journal or "other cost" import, map
 * `account` to your GL account and `amount` to the debit.
 */
export function dailySummaryCsv(r: RodizioState, cfg: Config): string {
  const rows: (string | number)[][] = [SUMMARY_EXPORT_HEADER];
  const byDate = new Map<string, { consumed: number; returned: number; covers: number; guests: number; sales: number }>();
  for (const s of sortShifts(r.shifts)) {
    const t = shiftTotals(s, cfg).totals;
    if (!t.hasWeighBack) continue;
    const d = byDate.get(s.date) ?? { consumed: 0, returned: 0, covers: 0, guests: 0, sales: 0 };
    d.consumed += t.consumedCost;
    d.returned += t.returnedCost;
    d.covers += t.headcount;
    d.guests += t.guests;
    byDate.set(s.date, d);
  }
  const loc = r.settings.locationName;
  for (const [date, d] of byDate) {
    rows.push([date, loc, "Rodizio meat", "Food Cost - Meat", "Meat consumed (pulled - returned)", d.consumed.toFixed(2), d.covers, d.guests.toFixed(2), d.guests > 0 ? (d.consumed / d.guests).toFixed(4) : ""]);
    if (d.returned > 0) rows.push([date, loc, "Rodizio meat", "Food Cost - Meat Waste", "Meat returned from the floor", d.returned.toFixed(2), d.covers, d.guests.toFixed(2), ""]);
  }
  for (const w of saladRows(r.salad, r.shifts, cfg, r.settings)) {
    rows.push([addDays(w.weekStart, 6), loc, "Salad bar", "Food Cost - Salad Bar", `Salad bar week of ${w.weekStart}`, w.cost.toFixed(2), w.headcount, w.guests.toFixed(2), w.costPerGuest === null ? "" : w.costPerGuest.toFixed(4)]);
  }
  const body = rows.slice(1).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return toCsv([rows[0], ...body]);
}

/** Labels for the cover categories, for the import match pickers. */
export const COVER_OPTIONS = [...COVER_DEFS.map((d) => ({ value: d.id as CoverId | "ignore", label: d.label })), { value: "ignore" as const, label: "Not a cover (ignore)" }];
