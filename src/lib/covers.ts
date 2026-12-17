/**
 * Nightly cover (menu category) counts: food sales = sum(count × price), and meat-equivalent
 * guests = sum(count × usage factor) drive expected steak usage, oz/guest and cost/guest.
 *
 * Mix covers (rodizio, child rodizio, comp child) eat a fraction of the normal per-guest steak mix.
 * Light picanha is a fixed 9 oz cooked picanha portion (converted to raw through the picanha yield).
 * Light lamb is a fixed 9 oz cooked lamb portion; lamb is not a steak line, so those sales count in
 * food sales but the usage is outside the steak count (factor 0 toward meat-equivalent guests).
 */
import { RODIZIO_PRICE } from "./meats";

export const COVER_IDS = ["rodizio", "child", "comp", "halfPrice", "lightPicanha", "lightLamb"] as const;
export type CoverId = (typeof COVER_IDS)[number];

export type CoverKind = "mix" | "fixed";

export type CoverDef = {
  id: CoverId;
  label: string;
  kind: CoverKind;
  /** Mix covers: fraction of a full rodizio guest's steak mix. */
  defaultFactor?: number;
  /** Fixed covers: served (cooked) ounces of one meat. */
  defaultCookedOz?: number;
  defaultPrice: number;
  /** Salad bar (market table) weight: share of a full guest's salad bar cost. */
  defaultSalad: number;
  /** Steak line the cooked ounces apply to; omitted when the meat is outside the steak count. */
  lineId?: string;
  /** When true, sales count but usage is not in the steak totals or meat-equivalent guests. */
  outsideSteak?: boolean;
  hint: string;
};

/** Child rodizio is half of $69.95, rounded to cents: $34.98 (34.975 → 34.98). */
export const CHILD_RODIZIO_PRICE = Math.round((RODIZIO_PRICE / 2) * 100) / 100;

export const COVER_DEFS: CoverDef[] = [
  { id: "rodizio", label: "Rodizio", kind: "mix", defaultPrice: RODIZIO_PRICE, defaultFactor: 1, defaultSalad: 1, hint: "Full steak mix" },
  { id: "child", label: "Child rodizio", kind: "mix", defaultPrice: CHILD_RODIZIO_PRICE, defaultFactor: 0.6, defaultSalad: 0.5, hint: "60% of the steak mix" },
  { id: "comp", label: "Comp child", kind: "mix", defaultPrice: 0, defaultFactor: 0.3, defaultSalad: 0.5, hint: "No charge, 30% of the steak mix" },
  { id: "halfPrice", label: "Half-price rodizio", kind: "mix", defaultPrice: CHILD_RODIZIO_PRICE, defaultFactor: 1, defaultSalad: 1, hint: "Promo or birthday at half price; eats the full steak mix" },
  { id: "lightPicanha", label: "Light picanha", kind: "fixed", defaultPrice: 46.95, defaultCookedOz: 9, defaultSalad: 1, lineId: "picanha", hint: "9 oz cooked picanha only (raw lb via picanha yield)" },
  { id: "lightLamb", label: "Light lamb", kind: "fixed", defaultPrice: 45.95, defaultCookedOz: 9, defaultSalad: 1, outsideSteak: true, hint: "9 oz cooked lamb; sales count, usage is outside the steak count" },
];

/** `salad` is the salad bar weight (1 = a full guest), used for salad bar cost per guest. */
export type CoverSetting = { price: number; factor: number; cookedOz: number; salad: number };
export type CoverMenu = Record<CoverId, CoverSetting>;
export type CoverCounts = Partial<Record<CoverId, number>>;

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10_000) / 10_000;
const num = (x: unknown, fallback: number, lo = 0, hi = 1e6) =>
  typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fallback;

export function defaultCoverMenu(rodizioPrice = RODIZIO_PRICE): CoverMenu {
  const price = r2(Math.max(0, rodizioPrice));
  return {
    rodizio: { price, factor: 1, cookedOz: 0, salad: 1 },
    child: { price: r2(price / 2), factor: 0.6, cookedOz: 0, salad: 0.5 },
    comp: { price: 0, factor: 0.3, cookedOz: 0, salad: 0.5 },
    halfPrice: { price: r2(price / 2), factor: 1, cookedOz: 0, salad: 1 },
    lightPicanha: { price: 46.95, factor: 0, cookedOz: 9, salad: 1 },
    lightLamb: { price: 45.95, factor: 0, cookedOz: 9, salad: 1 },
  };
}

export function sanitizeCoverMenu(raw: unknown, rodizioPrice = RODIZIO_PRICE): CoverMenu {
  const d = defaultCoverMenu(rodizioPrice);
  const src = raw && typeof raw === "object" ? (raw as Record<string, Record<string, unknown>>) : {};
  const out = {} as CoverMenu;
  for (const def of COVER_DEFS) {
    const s = src[def.id] ?? {};
    const base = d[def.id];
    out[def.id] = {
      price: r2(num(s.price, base.price, 0, 1e5)),
      factor: r4(num(s.factor, base.factor, 0, 5)),
      cookedOz: r2(num(s.cookedOz, base.cookedOz, 0, 40)),
      salad: r4(num(s.salad, base.salad, 0, 5)),
    };
  }
  return out;
}

export const emptyCoverCounts = (): Record<CoverId, number> => Object.fromEntries(COVER_IDS.map((id) => [id, 0])) as Record<CoverId, number>;

export function sanitizeCoverCounts(raw: unknown): Record<CoverId, number> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const src = raw as Record<string, unknown>;
  const out = emptyCoverCounts();
  let any = false;
  for (const id of COVER_IDS) {
    const v = src[id];
    const n = typeof v === "number" && Number.isFinite(v) ? Math.round(Math.max(0, Math.min(1e6, v))) : 0;
    out[id] = n;
    if (n > 0) any = true;
  }
  return any ? out : undefined;
}

export type CoverRow = {
  id: CoverId;
  label: string;
  count: number;
  price: number;
  sales: number;
  /** Contribution to meat-equivalent guests, per cover (0 for light lamb). */
  factor: number;
  meatGuests: number;
  cookedOz?: number;
  lineId?: string;
  outsideSteak?: boolean;
  hint: string;
};

export type CoverTotals = {
  sales: number;
  headcount: number;
  meatGuests: number;
  /** Salad bar guests: covers x salad bar weight. */
  saladGuests: number;
  rows: CoverRow[];
};

/**
 * `totalOz` is the consumption setup's cooked oz per full rodizio guest. Light picanha's
 * meat-equivalent factor is cookedOz / totalOz (9 / 16 = 0.5625) so cost/guest and oz/guest
 * have a fair denominator; expected *usage* for that cover is 9 oz picanha, not 56% of the mix.
 * Light lamb's factor is 0: its usage is outside the steak count.
 */
export function coverTotals(counts: CoverCounts | undefined, menu: CoverMenu, totalOz = 16): CoverTotals {
  const rows: CoverRow[] = [];
  let sales = 0;
  let headcount = 0;
  let meatGuests = 0;
  let saladGuests = 0;
  const oz = totalOz > 0 ? totalOz : 16;
  for (const def of COVER_DEFS) {
    const s = menu[def.id];
    const count = Math.max(0, Math.round(counts?.[def.id] ?? 0));
    const price = s?.price ?? def.defaultPrice;
    const sale = r2(count * price);
    let factor = 0;
    if (def.kind === "mix") factor = s?.factor ?? def.defaultFactor ?? 0;
    else if (!def.outsideSteak) factor = (s?.cookedOz ?? def.defaultCookedOz ?? 0) / oz;
    const mg = r4(count * factor);
    sales += sale;
    headcount += count;
    meatGuests += mg;
    saladGuests += count * (s?.salad ?? def.defaultSalad);
    rows.push({
      id: def.id,
      label: def.label,
      count,
      price,
      sales: sale,
      factor,
      meatGuests: mg,
      ...(def.kind === "fixed" ? { cookedOz: s?.cookedOz ?? def.defaultCookedOz } : {}),
      ...(def.lineId ? { lineId: def.lineId } : {}),
      ...(def.outsideSteak ? { outsideSteak: true } : {}),
      hint: def.hint,
    });
  }
  return { sales: r2(sales), headcount, meatGuests: r4(meatGuests), saladGuests: r4(saladGuests), rows };
}

export const hasCovers = (c: CoverCounts | undefined): boolean => !!c && COVER_IDS.some((id) => (c[id] ?? 0) > 0);
