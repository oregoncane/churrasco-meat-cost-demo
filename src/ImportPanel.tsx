import { useRef, useState } from "react";
import { parseHistoryCsv, type HistoryFile } from "./lib/csv";
import { monthLabel, sortMonths, type MonthRecord } from "./lib/calc";
import type { PostedInvoice } from "./lib/invoice";
import type { NightlyState } from "./lib/nightly";
import { btn, btnPrimary, btnSm } from "./ui";

const MAX_BYTES = 5 * 1024 * 1024;

/** Pick a CSV, show what was read, then merge it into the history on confirmation. Runs entirely in the browser. */
export default function ImportPanel({ existing, onApply, label = "Upload counts CSV" }: { existing: MonthRecord[]; onApply: (records: MonthRecord[], extra?: { invoices?: PostedInvoice[]; aliases?: Record<string, string>; priceAlertPct?: number | null; nightly?: NightlyState | null }) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<(HistoryFile & { fileName: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    setError(null);
    setDone(null);
    setResult(null);
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("That file is over 5 MB.");
    const text = await file.text();
    setResult({ ...parseHistoryCsv(text), fileName: file.name });
  }
  const replaced = result ? result.records.filter((r) => existing.some((e) => e.month === r.month)) : [];
  return (
    <div>
      <button className={btn} onClick={() => input.current?.click()}>{label}</button>
      <input ref={input} type="file" accept=".csv,text/csv,text/plain" className="sr-only" aria-label={label} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{error}</p>}
      {done && <p role="status" className="mt-2 text-sm text-emerald-700 dark:text-emerald-400">{done}</p>}
      {result && (
        <div className="mt-3 rounded-xl border border-zinc-200 p-3 text-sm dark:border-zinc-800" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>{result.fileName}</strong>: {result.records.length} {result.records.length === 1 ? "month" : "months"} read ({sortMonths(result.records).map((r) => monthLabel(r.month)).join(", ") || "none"}).
              {result.invoices.length ? <> {result.invoices.length} {result.invoices.length === 1 ? "invoice" : "invoices"} included.</> : null}
              {result.nightly ? <> {result.nightly.counts.length} nightly steak {result.nightly.counts.length === 1 ? "count" : "counts"} included.</> : null}
              {replaced.length ? <> Replaces your existing {replaced.map((r) => monthLabel(r.month)).join(", ")}.</> : null}
            </div>
            <div className="flex gap-2">
              <button
                className={btnPrimary}
                disabled={!result.records.length && !result.invoices.length && !result.nightly}
                onClick={() => {
                  onApply(result.records, { invoices: result.invoices, aliases: result.aliases, priceAlertPct: result.priceAlertPct, nightly: result.nightly });
                  const extra = (result.invoices.length ? ` and ${result.invoices.length} ${result.invoices.length === 1 ? "invoice" : "invoices"}` : "") + (result.nightly ? ` and ${result.nightly.counts.length} nightly steak counts` : "");
                  setDone(`Imported ${result.records.length} ${result.records.length === 1 ? "month" : "months"}${extra} from ${result.fileName}.`);
                  setResult(null);
                }}
              >
                Import{result.records.length ? ` ${result.records.length} ${result.records.length === 1 ? "month" : "months"}` : ""}{result.invoices.length ? `${result.records.length ? " and" : ""} ${result.invoices.length} ${result.invoices.length === 1 ? "invoice" : "invoices"}` : ""}
              </button>
              <button className={btnSm} onClick={() => setResult(null)}>Cancel</button>
            </div>
          </div>
          {[...result.errors.slice(0, 6), ...result.warnings].map((w, i) => (
            <p key={i} className={`mt-1 text-xs ${i < Math.min(6, result.errors.length) ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}`}>{w}</p>
          ))}
          {result.errors.length > 6 && <p className="mt-1 text-xs text-red-700 dark:text-red-400">{result.errors.length - 6} more problems not shown.</p>}
        </div>
      )}
    </div>
  );
}
