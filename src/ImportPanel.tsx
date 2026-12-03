import { useRef, useState } from "react";
import { parseInventoryCsv, type ImportResult } from "./lib/csv";
import { monthLabel, sortMonths, type MonthRecord } from "./lib/calc";
import { btn, btnPrimary, btnSm } from "./ui";

const MAX_BYTES = 5 * 1024 * 1024;

/** Pick a CSV, show what was read, then merge it into the history on confirmation. Runs entirely in the browser. */
export default function ImportPanel({ existing, onApply, label = "Upload counts CSV" }: { existing: MonthRecord[]; onApply: (records: MonthRecord[]) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<(ImportResult & { fileName: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    setError(null);
    setDone(null);
    setResult(null);
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("That file is over 5 MB.");
    const text = await file.text();
    setResult({ ...parseInventoryCsv(text), fileName: file.name });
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
              {replaced.length ? <> Replaces your existing {replaced.map((r) => monthLabel(r.month)).join(", ")}.</> : null}
            </div>
            <div className="flex gap-2">
              <button
                className={btnPrimary}
                disabled={!result.records.length}
                onClick={() => {
                  onApply(result.records);
                  setDone(`Imported ${result.records.length} ${result.records.length === 1 ? "month" : "months"} from ${result.fileName}.`);
                  setResult(null);
                }}
              >
                Import {result.records.length} {result.records.length === 1 ? "month" : "months"}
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
