/** Import covers from a POS sales export (Toast, Aloha or any CSV) and export costs for MarginEdge / R365. */
import { useRef, useState } from "react";
import type { CoverId } from "./lib/covers";
import { COVER_OPTIONS, dailySummaryCsv, mergePosCovers, parsePosCsv, POS_TEMPLATE_WIDE, posCovers, samplePosCsv, shiftDetailCsv, type PosParse } from "./lib/pos";
import { coverTotals } from "./lib/covers";
import { btn, btnPrimary, btnSm, download, field, Section, Table } from "./ui";
import { localToday } from "./storage";
import { shiftLabel } from "./WeighBack";
import type { Ctx } from "./sections";

const MAX_BYTES = 5 * 1024 * 1024;

const MAPPING: [string, string, string, string][] = [
  ["Date", "Order Date (or Business Date)", "DOB / Business Date", "date, opened, sent date"],
  ["Daypart", "Service (Lunch / Dinner)", "Day Part / Meal Period", "daypart, period, shift; or a time, before 4 pm = lunch"],
  ["Item", "Menu Item", "Item Name", "item, product, description"],
  ["Quantity", "Qty", "Quantity / Qty Sold", "count, covers, guests"],
  ["Net sales (optional)", "Net Price", "Net Sales", "net amount, sales, amount"],
  ["Void (optional)", "Void?", "Void", "voided (true / yes rows are skipped)"],
];

export default function PosImport({ state, update }: Ctx) {
  const { config, rodizio } = state;
  const input = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<(PosParse & { fileName: string }) | null>(null);
  const [matches, setMatches] = useState<Record<string, CoverId | "ignore" | null>>({});
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const read = (text: string, fileName: string) => {
    const p = parsePosCsv(text, rodizio.posAliases);
    setParsed({ ...p, fileName });
    setMatches(Object.fromEntries(p.items.map((i) => [i.name.toLowerCase(), i.guess])));
    setDone(null);
  };
  async function pick(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("That file is over 5 MB.");
    read(await file.text(), file.name);
  }
  const incoming = parsed ? posCovers(parsed, matches) : [];
  const unmatched = parsed ? parsed.items.filter((i) => !matches[i.name.toLowerCase()]) : [];
  const apply = () => {
    if (!parsed) return;
    const aliases = { ...rodizio.posAliases };
    for (const [k, v] of Object.entries(matches)) if (v) aliases[k] = v;
    update((s) => ({ ...s, rodizio: { ...s.rodizio, shifts: mergePosCovers(s.rodizio.shifts, incoming), posAliases: aliases } }));
    setDone(`Imported covers for ${incoming.length} ${incoming.length === 1 ? "shift" : "shifts"} from ${parsed.fileName}. Weigh-backs on those shifts were kept.`);
    setParsed(null);
  };
  const today = localToday();
  return (
    <Section
      id="pos"
      title="13. POS covers import and accounting export"
      intro="Bring covers in from your POS instead of typing them: export item sales (Toast Item Selection Details, an Aloha PMIX by day, or any CSV with a date, an item and a quantity) and upload it here. Rodizio, child, comp, half-price and light plates are matched by name; drinks and desserts are ignored. Covers land on the lunch or dinner shift and feed the weigh-back, daypart costs, salad bar and prep forecast. Then export the costs for MarginEdge or Restaurant365."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="text-base font-semibold">Import covers</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={btn} onClick={() => input.current?.click()}>Upload POS CSV</button>
            <input ref={input} type="file" accept=".csv,text/csv,text/plain" className="sr-only" aria-label="Upload POS CSV" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            <button className={btnSm} onClick={() => read(samplePosCsv(today), `sample-toast-export-${today}.csv`)}>Load sample POS export</button>
            <button className={btnSm} onClick={() => download("covers-by-shift-template.csv", POS_TEMPLATE_WIDE)}>Download covers template</button>
          </div>
          {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{error}</p>}
          {done && <p role="status" className="mt-2 text-sm text-emerald-700 dark:text-emerald-400">{done}</p>}
          {parsed && (
            <div className="mt-3 rounded-xl border border-zinc-200 p-3 text-sm dark:border-zinc-800" aria-live="polite">
              <p>
                <strong>{parsed.fileName}</strong>: {parsed.format === "wide" ? "covers by shift" : parsed.format === "long" ? `${parsed.rows.length} item rows, ${parsed.items.length} items` : "not read"}.{" "}
                {incoming.length ? <>Covers for {incoming.map((c) => `${shiftLabel(c)} (${coverTotals(c.covers, config.coverMenu, config.totalOz).headcount})`).join(", ")}.</> : null}
              </p>
              {parsed.format === "long" && parsed.items.length > 0 && (
                <div className="mt-2">
                  <Table
                    min="420px"
                    head={["POS item", "Qty", "Counts as"]}
                    rows={parsed.items.map((i) => [
                      i.name,
                      String(i.qty),
                      <select aria-label={`${i.name} counts as`} className={`${field} w-48`} value={matches[i.name.toLowerCase()] ?? ""} onChange={(e) => setMatches((m) => ({ ...m, [i.name.toLowerCase()]: (e.target.value || null) as CoverId | "ignore" | null }))}>
                        <option value="">Not matched (left out)</option>
                        {COVER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>,
                    ])}
                  />
                  {unmatched.length > 0 && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{unmatched.length} {unmatched.length === 1 ? "item isn't" : "items aren't"} matched to a cover category and {unmatched.length === 1 ? "is" : "are"} left out, which is right for drinks and desserts. Pick a category if one is a cover. Matches are remembered.</p>}
                </div>
              )}
              {[...parsed.errors, ...parsed.warnings].map((w, i) => <p key={i} className={`mt-1 text-xs ${i < parsed.errors.length ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}`}>{w}</p>)}
              <div className="mt-2 flex gap-2">
                <button className={btnPrimary} disabled={!incoming.length} onClick={apply}>Import covers{incoming.length ? ` for ${incoming.length} ${incoming.length === 1 ? "shift" : "shifts"}` : ""}</button>
                <button className={btnSm} onClick={() => setParsed(null)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="text-base font-semibold">Export for MarginEdge / R365</h3>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Plain CSV files with stable column names. Map them once in your accounting import (for example as a journal entry or other-cost import: <code>account</code> to your GL account, <code>amount</code> to the debit).</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={btn} onClick={() => download(`daily-food-cost-summary-${today}.csv`, dailySummaryCsv(rodizio, config))}>Daily cost summary CSV</button>
            <button className={btn} onClick={() => download(`shift-weigh-back-detail-${today}.csv`, shiftDetailCsv(rodizio, config))}>Shift detail by cut CSV</button>
          </div>
          <ul className="mt-2 list-disc pl-5 text-xs text-zinc-500 dark:text-zinc-400">
            <li><strong>Daily cost summary</strong>: date, location, cost_center, account, description, amount, covers, weighted_guests, cost_per_guest. One row per day for meat consumed and meat returned, one row per week for the salad bar.</li>
            <li><strong>Shift detail</strong>: one row per shift and cut with pulled, returned and consumed lb, $/lb, cost, covers and cost per guest.</li>
          </ul>
        </div>
      </div>
      <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <h3 className="mb-2 text-base font-semibold">Column mapping</h3>
        <Table min="720px" align={["l", "l", "l", "l"]} head={["Field", "Toast", "Aloha", "Also accepted"]} rows={MAPPING.map((r) => r.map((c) => <span>{c}</span>))} />
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Headers are matched without case or punctuation. Or skip item matching with one row per shift: <code>date, daypart, rodizio, child, comp, half_price, light_picanha, light_lamb</code> (the covers template). Names follow the standard Toast and Aloha exports; your POS setup may label them differently.</p>
      </div>
    </Section>
  );
}
