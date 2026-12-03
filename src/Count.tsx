/** Page 1: the end-of-night steak count. Built for a phone at close: big inputs, one Save button. */
import { useMemo, useState } from "react";
import { usePersistentState, localToday, persistNow, type AppState } from "./storage";
import { btn, btnPrimary, btnSm, card, field } from "./ui";
import {
  activeLines,
  buildNightSnapshot,
  countOn,
  dayLabel,
  diffDays,
  entryToLb,
  lastCountBefore,
  lineParams,
  longDayLabel,
  nightSales,
  nightUrl,
  receivedLbs,
  sortCounts,
  type CountEntry,
  type NightCount,
} from "./lib/nightly";
import { COVER_DEFS, COVER_IDS, coverTotals, hasCovers, type CoverId } from "./lib/covers";
import CoverMenuEditor from "./CoverMenuEditor";

const lb1 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
const big = "h-14 w-full rounded-xl border border-zinc-300 bg-white px-3 text-right text-2xl font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-emerald-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100";
const mid = "h-12 w-full rounded-lg border border-zinc-300 bg-white px-3 text-right text-lg tabular-nums focus-visible:outline-2 focus-visible:outline-emerald-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100";

type Row = { mode: "lbs" | "pcs"; state: "raw" | "cooked"; lbs: string; pcs: string; avg: string; manual: string };
const blank = (): Row => ({ mode: "lbs", state: "raw", lbs: "", pcs: "", avg: "", manual: "" });
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/[,$\s]/g, "")));
const valid = (s: string) => {
  const n = num(s);
  return n !== null && Number.isFinite(n) && n >= 0;
};

function rowToEntry(r: Row): CountEntry | null {
  if (r.mode === "pcs") return valid(r.pcs) && valid(r.avg) ? { state: r.state, pcs: num(r.pcs)!, avg: num(r.avg)! } : null;
  return valid(r.lbs) ? { state: r.state, typed: num(r.lbs)! } : null;
}

function coversFrom(c: NightCount | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!c?.covers) return out;
  for (const id of COVER_IDS) if (c.covers[id] != null) out[id] = String(c.covers[id]);
  return out;
}

function rowsFromCount(c: NightCount | null): Record<string, Row> {
  const out: Record<string, Row> = {};
  if (!c) return out;
  for (const id of Object.keys(c.lbs)) {
    const e = c.entry?.[id];
    out[id] = {
      mode: e?.pcs != null ? "pcs" : "lbs",
      state: e?.state === "cooked" ? "cooked" : "raw",
      lbs: e?.typed != null ? String(e.typed) : e?.pcs != null ? "" : String(c.lbs[id]),
      pcs: e?.pcs != null ? String(e.pcs) : "",
      avg: e?.avg != null ? String(e.avg) : "",
      manual: c.manual[id] ? String(c.manual[id]) : "",
    };
  }
  return out;
}

export default function CountPage() {
  const { state, update } = usePersistentState();
  const [date, setDate] = useState(localToday());
  const existing = countOn(state.nightly.counts, date);
  // Re-read the form whenever the date changes (an existing night loads for editing).
  const [formDate, setFormDate] = useState(date);
  const [rows, setRows] = useState<Record<string, Row>>(() => rowsFromCount(existing));
  const [covers, setCovers] = useState<Record<string, string>>(() => coversFrom(existing));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (formDate !== date) {
    setFormDate(date);
    setRows(rowsFromCount(existing));
    setCovers(coversFrom(existing));
    setError(null);
  }

  const { config, invoices, nightly } = state;
  const lines = activeLines(nightly.includeRibs);
  const params = useMemo(() => lineParams(config), [config]);
  const prev = lastCountBefore(nightly.counts, date);
  const span = prev ? diffDays(prev.date, date) : 0;
  const row = (id: string) => rows[id] ?? blank();
  const setRow = (id: string, patch: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...(r[id] ?? blank()), ...patch } }));
  const hasSample = state.nightly.counts.some((c) => c.sample);
  const recent = sortCounts(nightly.counts).slice(-7).reverse();

  const countedLb = (id: string) => {
    const e = rowToEntry(row(id));
    return e ? entryToLb(e, params[id].yieldFrac) : null;
  };
  const received = (id: string) => receivedLbs(invoices, lines.find((l) => l.id === id)!, prev?.date ?? null, date);
  const manualOf = (id: string) => (valid(row(id).manual) ? num(row(id).manual)! : 0);

  const save = () => {
    const missing = lines.filter((l) => countedLb(l.id) === null).map((l) => l.label);
    if (missing.length) return setError(`Enter a count for ${missing.join(", ")}. Use 0 if there is none left.`);
    const coverCounts = Object.fromEntries(COVER_IDS.map((id) => [id, valid(covers[id] ?? "") ? Math.round(num(covers[id])!) : 0])) as Record<CoverId, number>;
    const totals = coverTotals(coverCounts, state.config.coverMenu, state.config.totalOz);
    if (totals.headcount <= 0) return setError("Enter tonight's covers (rodizio, child, light plates…). Use 0 if a category had none.");
    const lbs: Record<string, number> = { ...(existing?.lbs ?? {}) };
    const entry: Record<string, CountEntry> = { ...(existing?.entry ?? {}) };
    const manual: Record<string, number> = { ...(existing?.manual ?? {}) };
    for (const l of lines) {
      lbs[l.id] = countedLb(l.id)!;
      entry[l.id] = rowToEntry(row(l.id))!;
      if (manualOf(l.id) > 0) manual[l.id] = manualOf(l.id);
      else delete manual[l.id];
    }
    const night: NightCount = { date, lbs, manual, entry, foodSales: totals.sales, guests: Math.round(totals.meatGuests * 10) / 10, covers: coverCounts };
    const next: AppState = { ...state, nightly: { ...nightly, counts: sortCounts([...nightly.counts.filter((c) => c.date !== date), night]) } };
    persistNow(next);
    update(() => next);
    const rec = next.records.find((r) => r.month === date.slice(0, 7));
    const snap = buildNightSnapshot(next.nightly.counts, next.invoices, next.config, { date, includeRibs: next.nightly.includeRibs, budget: rec?.budget ?? next.defaultBudget });
    if (snap) window.location.hash = nightUrl("", snap).slice(1);
  };

  const viewSummary = (d: string) => {
    const rec = state.records.find((r) => r.month === d.slice(0, 7));
    const snap = buildNightSnapshot(nightly.counts, invoices, config, { date: d, includeRibs: nightly.includeRibs, budget: rec?.budget ?? state.defaultBudget });
    if (snap) window.location.hash = nightUrl("", snap).slice(1);
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <a href={import.meta.env.BASE_URL} className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400">&larr; Churrasco Meat Cost</a>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-950 dark:text-amber-300">Live demo</span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6 pb-28">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Tonight&apos;s steak count</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Count what is left in the walk-in, enter tonight&apos;s covers, and save. Food sales and meat-equivalent guests are calculated from the mix. You get the daily steak cost, then week and month to date.</p>
        </div>

        {hasSample && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <strong>Sample data.</strong> The nights before today are made up (3 weeks of counts and steak deliveries) so the week and month summaries have something to show. Your count is saved in this browser only.
          </p>
        )}

        <div className={`${card} flex flex-wrap items-end justify-between gap-3`}>
          <label className="text-sm">
            <span className="mb-1 block text-zinc-600 dark:text-zinc-400">Night of</span>
            <input type="date" className={`${field} h-12 w-auto text-base`} value={date} max={localToday()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
          <div className="text-right text-sm text-zinc-600 dark:text-zinc-400">
            {existing ? <span className="font-medium text-emerald-700 dark:text-emerald-400">Saved for {dayLabel(date)}. Saving again replaces it.</span> : <span>{longDayLabel(date)}</span>}
          </div>
        </div>

        {!prev ? (
          <p role="status" className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm dark:border-zinc-800 dark:bg-zinc-900">This is the first count. Usage starts with the next night&apos;s count.</p>
        ) : span > 1 ? (
          <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            The last count was <strong>{dayLabel(prev.date)}</strong>, {span} days ago. Usage will be spread evenly over those {span} days and marked as an estimate.
          </p>
        ) : null}

        <ul className="space-y-3" aria-label="Steaks to count">
          {lines.map((l) => {
            const r = row(l.id);
            const lbNow = countedLb(l.id);
            const rec = received(l.id);
            const man = manualOf(l.id);
            const last = prev?.lbs[l.id] ?? null;
            const used = lbNow !== null && last !== null ? last + rec + man - lbNow : null;
            return (
              <li key={l.id} className={card}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold leading-tight">{l.label}</h2>
                    {l.sub && <p className="text-xs text-zinc-500 dark:text-zinc-400">{l.sub}</p>}
                  </div>
                  <div className="text-right text-xs text-zinc-600 dark:text-zinc-400">
                    <div>Last count <strong className="tabular-nums text-zinc-900 dark:text-zinc-100">{last === null ? "none" : `${lb1(last)} lb`}</strong>{prev ? ` (${dayLabel(prev.date)})` : ""}</div>
                    <div>Received <strong className="tabular-nums text-zinc-900 dark:text-zinc-100">{lb1(rec)} lb</strong> from invoices</div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-[1fr_auto] items-end gap-3">
                  {r.mode === "lbs" ? (
                    <label className="block">
                      <span className="sr-only">{l.label} pounds</span>
                      <input inputMode="decimal" aria-label={`${l.label} count in lb`} placeholder={last === null ? "lb" : `${lb1(last)}`} className={big} value={r.lbs} onChange={(e) => setRow(l.id, { lbs: e.target.value })} />
                    </label>
                  ) : (
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <input inputMode="decimal" aria-label={`${l.label} pieces`} placeholder="pieces" className={mid} value={r.pcs} onChange={(e) => setRow(l.id, { pcs: e.target.value })} />
                      <span className="text-zinc-500">&times;</span>
                      <input inputMode="decimal" aria-label={`${l.label} average lb per piece`} placeholder="avg lb" className={mid} value={r.avg} onChange={(e) => setRow(l.id, { avg: e.target.value })} />
                    </div>
                  )}
                  <span className="pb-3 text-lg font-medium text-zinc-500">lb</span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <button type="button" className={btnSm} onClick={() => setRow(l.id, { mode: r.mode === "lbs" ? "pcs" : "lbs" })}>{r.mode === "lbs" ? "Use pieces × avg lb" : "Use total lb"}</button>
                  <select aria-label={`${l.label} weight basis`} className={`${field} w-auto py-1 text-xs`} value={r.state} onChange={(e) => setRow(l.id, { state: e.target.value as "raw" | "cooked" })}>
                    <option value="raw">Raw (as purchased)</option>
                    <option value="cooked">Cooked / sliced</option>
                  </select>
                  {last !== null && <button type="button" className={btnSm} onClick={() => setRow(l.id, { mode: "lbs", lbs: String(last), state: "raw" })}>Same as last</button>}
                  <label className="ml-auto flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                    Add received
                    <input inputMode="decimal" aria-label={`${l.label} manual received lb`} placeholder="0" className="h-9 w-20 rounded-md border border-zinc-300 bg-white px-2 text-right text-sm tabular-nums dark:border-zinc-700 dark:bg-zinc-800" value={r.manual} onChange={(e) => setRow(l.id, { manual: e.target.value })} />
                    lb
                  </label>
                </div>
                {r.state === "cooked" && lbNow !== null && <p className="mt-1 text-xs text-zinc-500">Cooked weight counted as {lb1(lbNow)} lb raw at {Math.round(params[l.id].yieldFrac * 100)}% yield.</p>}
                {used !== null && (
                  <p className={`mt-2 text-sm tabular-nums ${used < -0.05 ? "font-medium text-red-700 dark:text-red-400" : "text-zinc-600 dark:text-zinc-400"}`}>
                    {used < -0.05 ? `Count is ${lb1(-used)} lb more than last count plus received. Recount or add a delivery.` : `Used so far: ${lb1(used)} lb${span > 1 ? ` over ${span} days` : ""}`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>

        <div className={card}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-lg font-semibold">Tonight&apos;s covers</h2>
            <button type="button" className={btnSm} onClick={() => setSettingsOpen((o) => !o)} aria-expanded={settingsOpen}>{settingsOpen ? "Hide prices & usage" : "Edit prices & usage"}</button>
          </div>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Food sales = covers × price. Meat-equivalent guests (for expected usage, oz/guest and cost/guest) = covers × usage factor. Light lamb sales count; lamb usage is outside the steak count.</p>
          {existing && !hasCovers(existing.covers) && (
            <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">This night was saved as {existing.guests} guests and ${existing.foodSales.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} food sales. Enter tonight&apos;s covers to replace those totals.</p>
          )}
          {settingsOpen && (
            <div className="mt-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
              <CoverMenuEditor compact config={config} onChange={(menu, rodizioPrice) => update((st) => ({ ...st, config: { ...st.config, coverMenu: menu, ...(rodizioPrice != null ? { rodizioPrice } : {}) } }))} />
            </div>
          )}
          <ul className="mt-3 space-y-2" aria-label="Cover counts">
            {COVER_DEFS.map((d) => {
              const price = config.coverMenu[d.id].price;
              const n = valid(covers[d.id] ?? "") ? Math.round(num(covers[d.id])!) : null;
              const sale = n !== null ? n * price : null;
              return (
                <li key={d.id} className="grid grid-cols-[1fr_6.5rem_auto] items-center gap-2">
                  <div>
                    <div className="font-medium leading-tight">{d.label}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">${price.toFixed(2)} · {d.hint}</div>
                  </div>
                  <input inputMode="numeric" aria-label={`${d.label} covers`} placeholder="0" className={mid} value={covers[d.id] ?? ""} onChange={(e) => setCovers((c) => ({ ...c, [d.id]: e.target.value }))} />
                  <span className="w-20 text-right text-sm tabular-nums text-zinc-600 dark:text-zinc-400">{sale === null ? "—" : "$" + sale.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </li>
              );
            })}
          </ul>
          {(() => {
            const coverCounts = Object.fromEntries(COVER_IDS.map((id) => [id, valid(covers[id] ?? "") ? Math.round(num(covers[id])!) : 0])) as Record<CoverId, number>;
            const t = coverTotals(coverCounts, config.coverMenu, config.totalOz);
            return (
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-zinc-200 pt-3 text-center dark:border-zinc-700">
                <div><div className="text-xs uppercase tracking-wide text-zinc-500">Food sales</div><div className="text-lg font-semibold tabular-nums">${t.sales.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div></div>
                <div><div className="text-xs uppercase tracking-wide text-zinc-500">Covers</div><div className="text-lg font-semibold tabular-nums">{t.headcount.toLocaleString("en-US")}</div></div>
                <div><div className="text-xs uppercase tracking-wide text-zinc-500">Meat-eq. guests</div><div className="text-lg font-semibold tabular-nums">{t.meatGuests.toLocaleString("en-US", { maximumFractionDigits: 1 })}</div></div>
              </div>
            );
          })()}
        </div>

        <label className="flex items-start gap-3 rounded-2xl border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          <input type="checkbox" className="mt-0.5 h-5 w-5 accent-emerald-600" checked={nightly.includeRibs} onChange={(e) => update((s) => ({ ...s, nightly: { ...s.nightly, includeRibs: e.target.checked } }))} />
          <span>
            <span className="font-medium">Also count beef ribs</span>
            <span className="block text-zinc-600 dark:text-zinc-400">Off by default: ribs are not a steak, and their 38% yield swings the steak cost. When on, ribs join the table and totals.</span>
          </span>
        </label>

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

        {recent.length > 0 && (
          <div className={card}>
            <h2 className="text-base font-semibold">Recent nights</h2>
            <ul className="mt-2 divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
              {recent.map((c) => (
                <li key={c.date} className="flex items-center justify-between gap-2 py-2">
                  <span>{dayLabel(c.date)} <span className="text-zinc-500">· {hasCovers(c.covers) ? `${nightSales(c, config).headcount} covers` : `${c.guests} guests`}{c.sample ? " · sample" : ""}</span></span>
                  <span className="flex gap-2">
                    <button className={btnSm} onClick={() => setDate(c.date)}>Edit</button>
                    <button className={btnSm} onClick={() => viewSummary(c.date)}>Summary</button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
        <div className="mx-auto flex max-w-2xl gap-3">
          <button className={`${btnPrimary} h-14 flex-1 text-lg`} onClick={save}>{existing ? "Save changes & see summary" : "Save the night"}</button>
          <a className={`${btn} h-14`} href={import.meta.env.BASE_URL}>Cancel</a>
        </div>
      </div>
    </div>
  );
}
