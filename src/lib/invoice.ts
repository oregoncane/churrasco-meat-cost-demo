/** Invoice matching, unit conversion, posting and price-alert logic. No React. */
import { MEATS } from "./meats";
import { expectedUsage, isMonth, sortMonths, type Config, type MonthInventory, type MonthRecord } from "./calc";
import { parseCsv } from "./csv";

export type InvoiceLine = {
  description: string;
  itemCode?: string | null;
  pack?: string | null;
  quantity: number;
  unit?: string | null;
  catchWeightLb?: number | null;
  pricePerLb?: number | null;
  unitPrice?: number | null;
  extended?: number | null;
};

export type ParsedInvoice = {
  vendor: string;
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
  lines: InvoiceLine[];
};

export type PostedInvoiceLine = {
  meatId: string;
  description: string;
  lbs: number;
  pricePerLb: number;
  cost: number;
  priorPrice: number;
  priorSource: "invoice" | "order-guide";
};

export type PostedInvoice = {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  vendor: string;
  month: string;
  postedAt: string;
  sample?: boolean;
  lines: PostedInvoiceLine[];
};

export type PricePoint = {
  date: string;
  vendor: string;
  invoiceNumber: string;
  invoiceId: string;
  meatId: string;
  pricePerLb: number;
};

export type PriceAlert = {
  meatId: string;
  oldPrice: number;
  newPrice: number;
  pctChange: number;
  monthlyImpact: number;
  invoiceId: string;
  invoiceNumber: string;
  date: string;
  vendor: string;
  direction: "up" | "down";
  vs: "invoice" | "order-guide";
};

export type MatchMethod = "imps" | "name" | "alias" | "manual" | "none";

export type ReviewLine = InvoiceLine & {
  key: string;
  meatId: string | null;
  method: MatchMethod;
  lbs: number | null;
  pricePerLb: number | null;
  cost: number | null;
  basis?: string;
  issue?: string;
};

export const DEFAULT_PRICE_ALERT_PCT = 5;

export const aliasKey = (description: string) => description.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();

export const monthFromDate = (iso: string | null | undefined, fallback: string) =>
  iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && isMonth(iso.slice(0, 7)) ? iso.slice(0, 7) : fallback;

export const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
export const round2 = (n: number) => Math.round(n * 100) / 100;

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/* ------------------------------------------------------------------ units */

type UnitKind = "weight" | "count" | "container";
const UNIT_TABLE: Record<string, { kind: UnitKind; factor: number }> = {
  lb: { kind: "weight", factor: 1 },
  lbs: { kind: "weight", factor: 1 },
  "#": { kind: "weight", factor: 1 },
  pound: { kind: "weight", factor: 1 },
  pounds: { kind: "weight", factor: 1 },
  oz: { kind: "weight", factor: 1 / 16 },
  ounce: { kind: "weight", factor: 1 / 16 },
  ounces: { kind: "weight", factor: 1 / 16 },
  kg: { kind: "weight", factor: 2.2046226 },
  g: { kind: "weight", factor: 0.0022046226 },
  each: { kind: "count", factor: 1 },
  ea: { kind: "count", factor: 1 },
  ct: { kind: "count", factor: 1 },
  pc: { kind: "count", factor: 1 },
  pcs: { kind: "count", factor: 1 },
  case: { kind: "container", factor: 1 },
  cs: { kind: "container", factor: 1 },
  bag: { kind: "container", factor: 1 },
  box: { kind: "container", factor: 1 },
  pack: { kind: "container", factor: 1 },
  pk: { kind: "container", factor: 1 },
  tub: { kind: "container", factor: 1 },
};

const cleanUnit = (raw?: string | null) => (raw ?? "").trim().toLowerCase().replace(/\.$/, "");
export const unitInfo = (raw?: string | null) => {
  const key = cleanUnit(raw);
  const def = UNIT_TABLE[key];
  return def ? { ...def, name: key } : null;
};

export function convertToLb(quantity: number, from: string): number | null {
  const a = unitInfo(from);
  if (!a || a.kind !== "weight") return null;
  return quantity * a.factor;
}

/* ------------------------------------------------------------------ packs */

export type ParsedPack = { count: number; size: number; unit: string; total: number };

const UNIT_ALT = "(?:#|(?:lbs?|pounds?|oz|ounces?|kg|g)(?![a-z]))";
const MULTI_PACK = new RegExp(`(\\d+)\\s*(?:/|x|×)\\s*(\\d+(?:\\.\\d+)?)\\s*(${UNIT_ALT})`, "i");
const SINGLE_PACK = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT_ALT})`, "i");

/** Parse a pack size: "10# case" -> 10 lb, "2/10 lb" -> 20 lb, "5/2 lb" -> 10 lb. */
export function parsePack(text?: string | null): ParsedPack | null {
  if (!text) return null;
  const multi = MULTI_PACK.exec(text);
  if (multi) {
    const count = Number(multi[1]);
    const size = Number(multi[2]);
    if (count > 0 && size > 0) return { count, size, unit: multi[3].toLowerCase(), total: count * size };
  }
  const single = SINGLE_PACK.exec(text);
  if (single) {
    const size = Number(single[1]);
    if (size > 0) return { count: 1, size, unit: single[2].toLowerCase(), total: size };
  }
  return null;
}

export type LbsResult = { ok: true; lbs: number; basis: string } | { ok: false; reason: string };

/** Convert a line to pounds: catch weight first, then a weight unit, then pack size, then the order-guide case weight. */
export function lineLbs(line: InvoiceLine, caseLb: number): LbsResult {
  if (line.catchWeightLb != null && line.catchWeightLb > 0) {
    return { ok: true, lbs: round4(line.catchWeightLb), basis: `catch weight ${round4(line.catchWeightLb)} lb` };
  }
  const unit = unitInfo(line.unit);
  if (unit?.kind === "weight") {
    const lbs = convertToLb(line.quantity, unit.name);
    if (lbs == null || lbs < 0) return { ok: false, reason: `Unit "${line.unit}" cannot be converted to lb` };
    return { ok: true, lbs: round4(lbs), basis: `${line.quantity} ${unit.name}` };
  }
  const pack = parsePack(line.pack) ?? parsePack(line.description);
  if (pack) {
    const per = convertToLb(pack.total, pack.unit);
    if (per == null || per <= 0) return { ok: false, reason: `Pack "${line.pack || line.description}" cannot be converted to lb` };
    const lbs = line.quantity * per;
    const packLabel = pack.count > 1 ? `${pack.count}/${pack.size} ${pack.unit}` : `${pack.size} ${pack.unit}`;
    return { ok: true, lbs: round4(lbs), basis: `${line.quantity} × ${packLabel} = ${round4(lbs)} lb` };
  }
  if (unit?.kind === "container" || !line.unit) {
    if (!(caseLb > 0)) return { ok: false, reason: "No catch weight or pack size, and no case weight is set." };
    const lbs = line.quantity * caseLb;
    return { ok: true, lbs: round4(lbs), basis: `${line.quantity} case × ${caseLb} lb (order guide) = ${round4(lbs)} lb` };
  }
  return { ok: false, reason: "No catch weight or pack size. Enter the pounds received manually." };
}

export type PriceResult = { ok: true; pricePerLb: number; cost: number } | { ok: false; reason: string };

/** $/lb from the $/lb column, or extended ÷ lbs, or unit price converted into $/lb. */
export function linePrice(line: InvoiceLine, lbs: number): PriceResult {
  if (!(lbs > 0)) return { ok: false, reason: "Pounds must be greater than zero to get a price per lb." };
  if (line.pricePerLb != null && line.pricePerLb >= 0) {
    const price = line.pricePerLb;
    const cost = line.extended != null && line.extended >= 0 ? line.extended : round2(price * lbs);
    return { ok: true, pricePerLb: round4(price), cost: round2(cost) };
  }
  if (line.extended != null && line.extended >= 0) {
    return { ok: true, pricePerLb: round4(line.extended / lbs), cost: round2(line.extended) };
  }
  if (line.unitPrice != null && line.unitPrice >= 0) {
    const unit = unitInfo(line.unit);
    if (unit?.kind === "weight") {
      const perLb = convertToLb(1, unit.name);
      if (perLb == null || perLb <= 0) return { ok: false, reason: "Unit price cannot be converted to $/lb." };
      const price = line.unitPrice / perLb;
      return { ok: true, pricePerLb: round4(price), cost: round2(price * lbs) };
    }
    const ext = line.unitPrice * line.quantity;
    return { ok: true, pricePerLb: round4(ext / lbs), cost: round2(ext) };
  }
  return { ok: false, reason: "Need a $/lb, an extended price, or a unit price." };
}

/* --------------------------------------------------------------- matching */

const STOP = new Set([
  "case", "cs", "bag", "box", "tub", "pack", "pk", "lb", "lbs", "oz", "ct", "fresh", "grade", "usda", "choice",
  "prime", "select", "the", "and", "of", "in", "for", "with", "bnl", "bnls", "boneless", "bone", "in", "vac",
  "pack", "fat", "on", "off", "trimmed", "item", "namp", "imps", "frozen", "chilled", "avg", "avgwt", "style",
  "type", "pc", "pcs", "white", "raw", "iqf", "tail", "pnd", "pd",
]);

const stem = (w: string) => {
  if (w.length > 4 && w.endsWith("oes")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
};

export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const raw of fold(text).replace(/[^a-z]+/g, " ").split(" ")) {
    if (raw.length < 2 || STOP.has(raw)) continue;
    const s = stem(raw);
    if (STOP.has(s) || s.length < 2) continue;
    out.push(s);
  }
  return out;
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i < dp.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 4 || b.length < 4) return 0;
  const ratio = 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  return ratio >= 0.8 ? ratio * 0.95 : 0;
}

export function normalizeImps(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Pull IMPS-like codes (184D, 112A, 416A) out of free text. */
export function extractImpsCodes(text: string): string[] {
  const out: string[] = [];
  const re = /\b(\d{3,4}\s*-?\s*[A-Z]?)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const n = normalizeImps(m[1]);
    if (n.length >= 3 && n.length <= 5) out.push(n);
  }
  return out;
}

const IMPS_INDEX: Record<string, string[]> = {};
for (const m of MEATS) {
  if (!m.imps) continue;
  const n = normalizeImps(m.imps);
  (IMPS_INDEX[n] ??= []).push(m.id);
}

const SHARED_184 = new Set(["alcatra", "garlic", "parmbeef"]);

function disambiguate(ids: string[], text: string): string | null {
  if (ids.length === 1) return ids[0];
  const t = fold(text);
  if (ids.includes("garlic") && /garlic|alho|ajo/.test(t)) return "garlic";
  if (ids.includes("parmbeef") && /parm|parmesan|queijo/.test(t)) return "parmbeef";
  if (ids.includes("alcatra") && /alcatra/.test(t)) return "alcatra";
  if (ids.every((id) => SHARED_184.has(id)) && ids.includes("alcatra")) return "alcatra";
  return null;
}

function codesOnLine(itemCode?: string | null, description?: string): string[] {
  const out: string[] = [];
  if (itemCode) {
    out.push(normalizeImps(itemCode));
    out.push(...extractImpsCodes(itemCode));
  }
  if (description) out.push(...extractImpsCodes(description));
  return [...new Set(out.filter(Boolean))];
}

export type MatchResult = { meatId: string | null; method: MatchMethod; confidence: number };

const MATCH_THRESHOLD = 0.7;

const KEYWORDS: Record<string, string> = {
  picanha: "picanha coulotte cap",
  filet: "filet tenderloin psmo",
  ancho: "ancho ribeye",
  fraldinha: "fraldinha flap flank",
  alcatra: "alcatra butt",
  garlic: "garlic alho",
  parmbeef: "parmesan parm",
  beefribs: "plate short ribs costela",
  porkribs: "spareribs pork st louis",
  linguica: "linguica calabresa calabrese sausage",
  lombo: "lombo loin pork",
  frango: "frango bacon thigh breast",
  coxa: "coxa drumstick",
  leglamb: "leg lamb perna cordeiro",
  lambchops: "rack chops costela cordeiro lamb",
  shrimp: "shrimp prawn",
};

function partCoverage(hay: string[], needle: string[]): number {
  if (!needle.length || !hay.length) return 0;
  let sum = 0;
  for (const t of needle) sum += Math.max(0, ...hay.map((d) => tokenSimilarity(t, d)));
  return sum / needle.length;
}

function nameScore(description: string, meatId: string): number {
  const meat = MEATS.find((m) => m.id === meatId)!;
  const hay = tokenize(description);
  if (!hay.length) return 0;
  const parts = [tokenize(meat.menuName), tokenize(meat.english), tokenize(meat.orderGuideName), tokenize(KEYWORDS[meatId] ?? "")];
  const bestPart = Math.max(...parts.map((p) => partCoverage(hay, p)));
  const keywords = tokenize(KEYWORDS[meatId] ?? "");
  const keyScore = partCoverage(hay, keywords);
  return Math.max(bestPart, keyScore);
}

/** Match a line to a menu meat: saved alias, then IMPS / item code, then order-guide or menu name. */
export function matchMeat(line: InvoiceLine, aliases: Record<string, string> = {}): MatchResult {
  const remembered = aliases[aliasKey(line.description)];
  if (remembered && MEATS.some((m) => m.id === remembered)) return { meatId: remembered, confidence: 1, method: "alias" };

  const codes = codesOnLine(line.itemCode, line.description).sort((a, b) => b.length - a.length);
  for (const code of codes) {
    const ids = IMPS_INDEX[code];
    if (!ids) continue;
    const text = `${line.itemCode ?? ""} ${line.description}`;
    const id = disambiguate(ids, text);
    if (id) return { meatId: id, confidence: 1, method: "imps" };
  }

  let best: { id: string; score: number } | null = null;
  let second = 0;
  for (const m of MEATS) {
    const score = nameScore(line.description, m.id);
    if (!best || score > best.score) {
      second = best?.score ?? 0;
      best = { id: m.id, score };
    } else if (score > second) second = score;
  }
  if (best && best.score >= MATCH_THRESHOLD && best.score - second >= 0.05) {
    return { meatId: best.id, confidence: Math.min(1, best.score), method: "name" };
  }
  return { meatId: null, confidence: best?.score ?? 0, method: "none" };
}

export function applyMeat(line: ReviewLine, meatId: string | null, method: MatchMethod, caseLb: number): ReviewLine {
  if (!meatId || !MEATS.some((m) => m.id === meatId)) {
    return { ...line, meatId: null, method: "none", lbs: null, pricePerLb: null, cost: null, basis: undefined, issue: "No meat matched" };
  }
  const lbsR = lineLbs(line, caseLb);
  if (!lbsR.ok) {
    return { ...line, meatId, method, lbs: null, pricePerLb: null, cost: null, basis: undefined, issue: lbsR.reason };
  }
  const priceR = linePrice(line, lbsR.lbs);
  if (!priceR.ok) {
    return { ...line, meatId, method, lbs: lbsR.lbs, pricePerLb: null, cost: null, basis: lbsR.basis, issue: priceR.reason };
  }
  return { ...line, meatId, method, lbs: lbsR.lbs, pricePerLb: priceR.pricePerLb, cost: priceR.cost, basis: lbsR.basis, issue: undefined };
}

export function buildReview(lines: InvoiceLine[], caseLbs: Record<string, number>, aliases: Record<string, string> = {}): ReviewLine[] {
  return lines.map((l, i) => {
    const base: ReviewLine = { ...l, key: `line-${i}`, meatId: null, method: "none", lbs: null, pricePerLb: null, cost: null, issue: "No meat matched" };
    const m = matchMeat(l, aliases);
    if (!m.meatId) return base;
    return applyMeat(base, m.meatId, m.method, caseLbs[m.meatId] ?? MEATS.find((x) => x.id === m.meatId)!.caseLb);
  });
}

export const lineIsPostable = (l: ReviewLine) =>
  !!l.meatId && l.lbs != null && l.pricePerLb != null && l.cost != null && l.lbs >= 0 && l.pricePerLb >= 0 && l.cost >= 0 && !l.issue;

export const lineTotal = (l: InvoiceLine) => l.extended ?? (l.pricePerLb != null && l.catchWeightLb ? round2(l.pricePerLb * l.catchWeightLb) : l.unitPrice != null ? round2(l.quantity * l.unitPrice) : l.pricePerLb != null && l.quantity ? round2(l.pricePerLb * (l.catchWeightLb ?? (unitInfo(l.unit)?.kind === "weight" ? convertToLb(l.quantity, l.unit!) ?? l.quantity : 0))) : 0);

/* -------------------------------------------------------- price & posting */

export function meatTotals(lines: { meatId: string; lbs: number; pricePerLb: number; cost?: number }[]): Record<string, { lbs: number; cost: number; pricePerLb: number }> {
  const acc: Record<string, { lbs: number; cost: number }> = {};
  for (const l of lines) {
    const cost = l.cost ?? l.lbs * l.pricePerLb;
    const a = acc[l.meatId] ?? { lbs: 0, cost: 0 };
    a.lbs += l.lbs;
    a.cost += cost;
    acc[l.meatId] = a;
  }
  return Object.fromEntries(Object.entries(acc).map(([id, a]) => [id, { lbs: a.lbs, cost: a.cost, pricePerLb: a.lbs > 0 ? a.cost / a.lbs : 0 }]));
}

export function priceHistory(invoices: PostedInvoice[]): Record<string, PricePoint[]> {
  const byMeat: Record<string, PricePoint[]> = {};
  const sorted = [...invoices].sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate) || a.postedAt.localeCompare(b.postedAt) || a.id.localeCompare(b.id));
  for (const inv of sorted) {
    const totals = meatTotals(inv.lines);
    for (const [meatId, t] of Object.entries(totals)) {
      (byMeat[meatId] ??= []).push({
        date: inv.invoiceDate,
        vendor: inv.vendor,
        invoiceNumber: inv.invoiceNumber,
        invoiceId: inv.id,
        meatId,
        pricePerLb: t.pricePerLb,
      });
    }
  }
  return byMeat;
}

/** Last invoice price for a meat, or the order-guide price when there is no history. */
export function priorPrice(
  meatId: string,
  invoices: PostedInvoice[],
  orderGuidePrice: number,
  before?: { date: string | null; id?: string },
): { price: number; vs: "invoice" | "order-guide" } {
  const hist = (priceHistory(invoices)[meatId] ?? []).filter((p) => {
    if (!before?.date) return true;
    if (p.date < before.date) return true;
    if (p.date > before.date) return false;
    if (before.id) return p.invoiceId < before.id;
    return false;
  });
  const last = hist[hist.length - 1];
  if (last) return { price: last.pricePerLb, vs: "invoice" };
  return { price: orderGuidePrice, vs: "order-guide" };
}

export function priceChangePct(oldPrice: number, newPrice: number): number | null {
  return oldPrice > 0 ? (newPrice - oldPrice) / oldPrice : null;
}

/** Warn when the increase is at least the threshold (default 5%). Decreases never warn. */
export function isPriceWarning(pctChange: number | null, thresholdPct: number): boolean {
  return pctChange != null && pctChange > 0 && pctChange * 100 + 1e-9 >= thresholdPct;
}

export function typicalGuests(records: MonthRecord[], month?: string | null): number {
  if (month) {
    const rec = records.find((r) => r.month === month);
    if (rec && rec.guests > 0) return rec.guests;
  }
  const last = sortMonths(records).filter((r) => r.guests > 0).pop();
  return last?.guests ?? 5000;
}

export function monthlyImpact(cfg: Config, records: MonthRecord[], meatId: string, deltaPerLb: number, month?: string | null): number {
  const guests = typicalGuests(records, month);
  const exp = expectedUsage(cfg, guests);
  const row = exp.rows.find((r) => r.id === meatId);
  return row ? row.lbs * deltaPerLb : 0;
}

function alertFrom(meatId: string, oldPrice: number, newPrice: number, vs: "invoice" | "order-guide", inv: { id: string; invoiceNumber: string; invoiceDate: string; vendor: string }, cfg: Config, records: MonthRecord[]): PriceAlert | null {
  const pct = priceChangePct(oldPrice, newPrice);
  if (pct == null || Math.abs(pct) < 0.0005) return null;
  return {
    meatId,
    oldPrice,
    newPrice,
    pctChange: pct,
    monthlyImpact: monthlyImpact(cfg, records, meatId, newPrice - oldPrice, inv.invoiceDate.slice(0, 7)),
    invoiceId: inv.id,
    invoiceNumber: inv.invoiceNumber,
    date: inv.invoiceDate,
    vendor: inv.vendor,
    direction: pct > 0 ? "up" : "down",
    vs,
  };
}

/** Alerts for the invoice being reviewed (before post). */
export function reviewAlerts(
  postable: ReviewLine[],
  invoices: PostedInvoice[],
  cfg: Config,
  records: MonthRecord[],
  thresholdPct: number,
  invoice: { invoiceDate?: string | null; invoiceNumber?: string | null; vendor?: string },
): { warnings: PriceAlert[]; notes: PriceAlert[] } {
  const totals = meatTotals(postable.filter(lineIsPostable).map((l) => ({ meatId: l.meatId!, lbs: l.lbs!, pricePerLb: l.pricePerLb!, cost: l.cost ?? undefined })));
  const stub = { id: "review", invoiceNumber: invoice.invoiceNumber ?? "pending", invoiceDate: invoice.invoiceDate ?? "1970-01-01", vendor: invoice.vendor ?? "" };
  const warnings: PriceAlert[] = [];
  const notes: PriceAlert[] = [];
  for (const [meatId, t] of Object.entries(totals)) {
    const prior = priorPrice(meatId, invoices, cfg.prices[meatId], { date: invoice.invoiceDate ?? null });
    const a = alertFrom(meatId, prior.price, t.pricePerLb, prior.vs, stub, cfg, records);
    if (!a) continue;
    if (a.direction === "up" && isPriceWarning(a.pctChange, thresholdPct)) warnings.push(a);
    else if (a.direction === "down") notes.push(a);
  }
  return { warnings, notes };
}

/** Current alerts from the latest posted invoice for each meat. */
export function currentAlerts(invoices: PostedInvoice[], cfg: Config, records: MonthRecord[], thresholdPct: number): { warnings: PriceAlert[]; notes: PriceAlert[] } {
  const warnings: PriceAlert[] = [];
  const notes: PriceAlert[] = [];
  const latest = new Map<string, { inv: PostedInvoice; line: PostedInvoiceLine }>();
  const sorted = [...invoices].sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate) || a.postedAt.localeCompare(b.postedAt) || a.id.localeCompare(b.id));
  for (const inv of sorted) {
    const totals = meatTotals(inv.lines);
    for (const line of inv.lines) {
      const t = totals[line.meatId];
      latest.set(line.meatId, { inv, line: { ...line, pricePerLb: t?.pricePerLb ?? line.pricePerLb, priorPrice: line.priorPrice, priorSource: line.priorSource } });
    }
  }
  // After grouping, priorPrice on an individual line may be from that line only; use stored prior from any line of the latest invoice for that meat (they share a prior).
  for (const [meatId, { inv, line }] of latest) {
    const a = alertFrom(meatId, line.priorPrice, line.pricePerLb, line.priorSource, inv, cfg, records);
    if (!a) continue;
    if (a.direction === "up" && isPriceWarning(a.pctChange, thresholdPct)) warnings.push(a);
    else if (a.direction === "down") notes.push(a);
  }
  warnings.sort((a, b) => b.pctChange - a.pctChange);
  notes.sort((a, b) => a.pctChange - b.pctChange);
  return { warnings, notes };
}

export function addPurchasesToRecords(
  records: MonthRecord[],
  month: string,
  additions: Record<string, { lbs: number; cost: number }>,
  rodizioPrice: number,
): MonthRecord[] {
  const found = records.find((r) => r.month === month);
  const previous = sortMonths(records).filter((r) => r.month < month).pop() ?? null;
  const hadInventory = !!found?.inventory;
  const baseInv: MonthInventory = Object.fromEntries(
    MEATS.map((m) => {
      const existing = found?.inventory?.[m.id];
      if (existing) return [m.id, { ...existing }];
      const begin = previous?.inventory?.[m.id]?.end ?? 0;
      return [m.id, { begin, purchases: 0, purchaseCost: null, end: begin }];
    }),
  );
  for (const [id, add] of Object.entries(additions)) {
    if (!baseInv[id]) continue;
    const row = baseInv[id];
    row.purchases = round4(row.purchases + add.lbs);
    row.purchaseCost = round2((row.purchaseCost ?? 0) + add.cost);
    if (!hadInventory) row.end = round4(row.begin + row.purchases);
  }
  const next: MonthRecord = {
    month,
    guests: found?.guests ?? 0,
    rodizioPrice: found?.rodizioPrice ?? rodizioPrice,
    inventory: baseInv,
    budget: found?.budget ?? null,
    prices: found?.prices,
  };
  return sortMonths([...records.filter((r) => r.month !== month), next]);
}

export type Postable = { meatId: string; description: string; lbs: number; pricePerLb: number; cost: number; method?: MatchMethod };

export function applyInvoice(
  input: { config: Config; records: MonthRecord[]; invoices: PostedInvoice[]; aliases: Record<string, string> },
  invoice: ParsedInvoice,
  lines: Postable[],
  postedAt: string,
  opts: { sample?: boolean; id?: string } = {},
): { config: Config; records: MonthRecord[]; invoices: PostedInvoice[]; aliases: Record<string, string> } {
  const postable = lines.filter((l) => l.meatId && l.lbs >= 0 && l.pricePerLb >= 0);
  const totals = meatTotals(postable);
  const month = monthFromDate(invoice.invoiceDate, postedAt.slice(0, 7));
  const id = opts.id ?? `inv-${postedAt.replace(/[^\d]/g, "").slice(0, 14)}-${(invoice.invoiceNumber ?? "x").replace(/[^A-Za-z0-9-]/g, "")}-${Math.random().toString(36).slice(2, 7)}`;
  const postedLines: PostedInvoiceLine[] = postable.map((l) => {
    const prior = priorPrice(l.meatId, input.invoices, input.config.prices[l.meatId], { date: invoice.invoiceDate ?? null });
    return {
      meatId: l.meatId,
      description: l.description,
      lbs: l.lbs,
      pricePerLb: totals[l.meatId]?.pricePerLb ?? l.pricePerLb,
      cost: l.cost,
      priorPrice: prior.price,
      priorSource: prior.vs,
    };
  });
  const posted: PostedInvoice = {
    id,
    invoiceNumber: invoice.invoiceNumber ?? "unnumbered",
    invoiceDate: invoice.invoiceDate ?? postedAt.slice(0, 10),
    vendor: invoice.vendor || "Unknown vendor",
    month,
    postedAt,
    sample: opts.sample || undefined,
    lines: postedLines,
  };
  const prices = { ...input.config.prices };
  for (const [meatId, t] of Object.entries(totals)) prices[meatId] = round4(t.pricePerLb);
  const aliases = { ...input.aliases };
  for (const l of postable) {
    const k = aliasKey(l.description);
    if (k) aliases[k] = l.meatId;
  }
  return {
    config: { ...input.config, prices },
    records: addPurchasesToRecords(input.records, month, totals, input.config.rodizioPrice),
    invoices: [...input.invoices, posted],
    aliases,
  };
}

export function latestPricesFromInvoices(invoices: PostedInvoice[], base: Record<string, number>): Record<string, number> {
  const prices = { ...base };
  const hist = priceHistory(invoices);
  for (const [id, pts] of Object.entries(hist)) {
    const last = pts[pts.length - 1];
    if (last) prices[id] = round4(last.pricePerLb);
  }
  return prices;
}

export const meatName = (id: string) => MEATS.find((m) => m.id === id)?.menuName ?? id;

export function describePriceChange(name: string, oldPrice: number, newPrice: number): string {
  const c = priceChangePct(oldPrice, newPrice);
  if (c == null) return `${name}: first price recorded`;
  const rounded = Math.round(Math.abs(c) * 1000) / 10;
  if (rounded === 0) return `${name} unchanged`;
  const label = Number.isInteger(rounded) ? String(Math.round(rounded)) : rounded.toFixed(1);
  return `${name} ${c > 0 ? "up" : "down"} ${label}%`;
}

/* -------------------------------------------------------------------- CSV */

export const INVOICE_FIELDS = [
  { key: "invoiceNumber", label: "Invoice #", required: false, aliases: ["invoice_number", "invoice_no", "invoice", "invoice_#", "inv", "inv_no", "number"] },
  { key: "invoiceDate", label: "Date", required: false, aliases: ["invoice_date", "date", "inv_date"] },
  { key: "vendor", label: "Vendor", required: false, aliases: ["vendor", "supplier", "distributor"] },
  { key: "description", label: "Item description", required: true, aliases: ["description", "item", "item_description", "product", "desc", "item_name"] },
  { key: "itemCode", label: "Item / IMPS code", required: false, aliases: ["item_code", "item_imps", "imps", "imps_code", "namp", "namp_code", "code", "product_code", "sku"] },
  { key: "pack", label: "Pack", required: false, aliases: ["pack", "pack_size", "size"] },
  { key: "quantity", label: "Quantity", required: true, aliases: ["quantity", "qty", "ordered", "units"] },
  { key: "unit", label: "Unit (case/lb/each)", required: false, aliases: ["unit", "uom", "um"] },
  { key: "catchWeight", label: "Catch weight lbs", required: false, aliases: ["catch_weight_lb", "catch_weight_lbs", "catch_weight", "catch_lbs", "net_weight", "net_lb", "net_wt", "weight_lb"] },
  { key: "pricePerLb", label: "$/lb", required: false, aliases: ["price_per_lb", "price/lb", "$/lb", "cost_per_lb", "unit_cost_lb", "dollars_per_lb"] },
  { key: "unitPrice", label: "Unit price", required: false, aliases: ["unit_price", "unit_cost"] },
  { key: "extended", label: "Extended price", required: false, aliases: ["extended", "ext", "extended_price", "line_total", "amount", "total"] },
] as const;

export type InvoiceFieldKey = (typeof INVOICE_FIELDS)[number]["key"];

export const CSV_TEMPLATE_HEADER = "invoice_number,invoice_date,vendor,description,item_code,pack,quantity,unit,catch_weight_lb,price_per_lb,extended";

export const CSV_TEMPLATE = `${CSV_TEMPLATE_HEADER}
PMC-11847,2026-12-02,Pampas Meat Company,BEEF TOP SIRLOIN CAP (COULOTTE) CHOICE FAT-ON,184D,2/10 lb,3,case,61.2,12.90,789.48
PMC-11847,2026-12-02,Pampas Meat Company,BEEF RIBEYE ROLL LIP-ON BNL CHOICE,112A,2/10 lb,2,case,41.8,19.15,800.47
PMC-11847,2026-12-02,Pampas Meat Company,CHICKEN DRUMSTICK GRADE A,,40 lb,1,case,,1.20,48.00
`;

const normHeader = (s: string) => {
  const t = s.trim().toLowerCase();
  const compact = t.replace(/\s+/g, "");
  if (/^(\$\/lb|price\/lb|cost\/lb|priceperlb|costperlb|dollarsperlb)$/.test(compact)) return "price_per_lb";
  return t.replace(/[%$]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
};

export function autoMapping(headers: string[]): Record<InvoiceFieldKey, string | null> {
  const used = new Set<number>();
  const mapping = {} as Record<InvoiceFieldKey, string | null>;
  const normalized = headers.map(normHeader);
  for (const f of INVOICE_FIELDS) {
    const idx = normalized.findIndex((h, i) => !used.has(i) && (f.aliases as readonly string[]).includes(h));
    if (idx >= 0) {
      used.add(idx);
      mapping[f.key] = headers[idx];
    } else mapping[f.key] = null;
  }
  return mapping;
}

const num = (v: string | undefined): number | null => {
  if (v === undefined) return null;
  const cleaned = v.replace(/[$,\s]/g, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};

export const toIsoDate = (v: string | undefined): string | null => {
  if (!v) return null;
  const t = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  const m2 = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(t);
  if (m2) return `${m2[3]}-${m2[1].padStart(2, "0")}-${m2[2].padStart(2, "0")}`;
  return null;
};

export type InvoiceCsvResult =
  | { ok: true; needsMapping: false; invoice: ParsedInvoice; warnings: string[]; headers: string[]; mapping: Record<InvoiceFieldKey, string | null>; missingRequired: string[] }
  | { ok: false; needsMapping: true; error: string; headers: string[]; mapping: Record<InvoiceFieldKey, string | null>; missingRequired: string[] }
  | { ok: false; needsMapping: false; error: string };

function missingRequiredOf(mapping: Record<InvoiceFieldKey, string | null>): string[] {
  const missing: string[] = [];
  for (const f of INVOICE_FIELDS) if (f.required && !mapping[f.key]) missing.push(f.label);
  if (!mapping.pricePerLb && !mapping.unitPrice && !mapping.extended) missing.push("$/lb or extended price");
  return missing;
}

/** Parse an invoice CSV. Pass a mapping (field → header name) to override auto-detected columns. */
export function parseInvoiceCsv(text: string, mappingOverride?: Partial<Record<InvoiceFieldKey, string | null>>): InvoiceCsvResult {
  const rows = parseCsv(text);
  if (rows.length < 2) return { ok: false, needsMapping: false, error: "The CSV needs a header row and at least one line." };
  const headers = rows[0].map((h) => h.trim());
  const mapping = { ...autoMapping(headers), ...mappingOverride };
  const missingRequired = missingRequiredOf(mapping);
  if (missingRequired.length) {
    return {
      ok: false,
      needsMapping: true,
      error: `I couldn't find a column for: ${missingRequired.join(", ")}. Pick them below.`,
      headers,
      mapping,
      missingRequired,
    };
  }
  const col: Partial<Record<InvoiceFieldKey, number>> = {};
  for (const f of INVOICE_FIELDS) {
    const h = mapping[f.key];
    if (!h) continue;
    const idx = headers.findIndex((x) => x === h);
    if (idx >= 0) col[f.key] = idx;
  }
  const warnings: string[] = [];
  const lines: InvoiceLine[] = [];
  let vendor = "";
  let invoiceNumber: string | null = null;
  let invoiceDate: string | null = null;
  rows.slice(1).forEach((r, i) => {
    const get = (f: InvoiceFieldKey) => (col[f] !== undefined ? r[col[f]!]?.trim() : undefined);
    if (!vendor && get("vendor")) vendor = get("vendor")!;
    if (!invoiceNumber && get("invoiceNumber")) invoiceNumber = get("invoiceNumber")!;
    if (!invoiceDate) invoiceDate = toIsoDate(get("invoiceDate"));
    const description = get("description") ?? "";
    const quantity = num(get("quantity"));
    if (!description || quantity === null || quantity < 0) {
      warnings.push(`Row ${i + 2} skipped: needs a description and quantity.`);
      return;
    }
    const pricePerLb = num(get("pricePerLb"));
    const unitPrice = num(get("unitPrice"));
    const extended = num(get("extended"));
    if (pricePerLb === null && unitPrice === null && extended === null) {
      warnings.push(`Row ${i + 2} skipped: needs a $/lb, unit price or extended price.`);
      return;
    }
    lines.push({
      description,
      itemCode: get("itemCode") || null,
      pack: get("pack") || null,
      quantity,
      unit: get("unit") || null,
      catchWeightLb: num(get("catchWeight")),
      pricePerLb,
      unitPrice,
      extended,
    });
  });
  if (lines.length === 0) return { ok: false, needsMapping: false, error: "No valid lines found in the CSV." };
  return {
    ok: true,
    needsMapping: false,
    invoice: { vendor: vendor || "Unknown vendor", invoiceNumber, invoiceDate, lines },
    warnings,
    headers,
    mapping,
    missingRequired: [],
  };
}

const nOrNull = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);

export function sanitizeInvoice(raw: unknown): PostedInvoice | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<PostedInvoice>;
  if (typeof o.id !== "string" || !o.id) return null;
  const date = typeof o.invoiceDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.invoiceDate) ? o.invoiceDate : null;
  if (!date) return null;
  const lines = Array.isArray(o.lines)
    ? o.lines.flatMap((l) => {
        if (!l || typeof l !== "object") return [];
        const meatId = typeof l.meatId === "string" && MEATS.some((m) => m.id === l.meatId) ? l.meatId : null;
        const lbs = nOrNull(l.lbs);
        const price = nOrNull(l.pricePerLb);
        const cost = nOrNull(l.cost);
        const prior = nOrNull(l.priorPrice);
        if (!meatId || lbs == null || price == null || cost == null) return [];
        return [
          {
            meatId,
            description: typeof l.description === "string" ? l.description : "",
            lbs,
            pricePerLb: price,
            cost,
            priorPrice: prior ?? price,
            priorSource: l.priorSource === "invoice" ? "invoice" as const : "order-guide" as const,
          },
        ];
      })
    : [];
  if (!lines.length) return null;
  return {
    id: o.id,
    invoiceNumber: typeof o.invoiceNumber === "string" && o.invoiceNumber ? o.invoiceNumber : "unnumbered",
    invoiceDate: date,
    vendor: typeof o.vendor === "string" && o.vendor ? o.vendor : "Unknown vendor",
    month: typeof o.month === "string" && isMonth(o.month) ? o.month : date.slice(0, 7),
    postedAt: typeof o.postedAt === "string" ? o.postedAt : `${date}T12:00:00`,
    sample: o.sample === true || undefined,
    lines,
  };
}

export function sanitizeAliases(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && MEATS.some((m) => m.id === v) && k.trim()) out[aliasKey(k)] = v;
  }
  return out;
}
