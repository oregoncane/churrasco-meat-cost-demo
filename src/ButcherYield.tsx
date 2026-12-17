/** Butcher yield tests by cut and supplier: raw, trim and cooked weights, yield trend and a slip alert. */
import { useState } from "react";
import { MEATS } from "./lib/meats";
import { dayLabel } from "./lib/nightly";
import { logTrim, logYield, supplierYields, yieldRows, type YieldLog } from "./lib/rodizio";
import { Badge, btnPrimary, btnSm, field, lb1, NumInput, Section, Sparkline, Table } from "./ui";
import { localToday } from "./storage";
import type { Ctx } from "./sections";

const meatName = (id: string) => MEATS.find((m) => m.id === id)?.menuName ?? id;
const pts = (n: number | null) => (n === null ? "n/a" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)} pts`);

export default function ButcherYield({ state, update }: Ctx) {
  const { config, rodizio, invoices } = state;
  const rows = yieldRows(rodizio.yields, config, rodizio.settings);
  const slipping = rows.filter((r) => r.status === "slipping");
  const bySupplier = supplierYields(rodizio.yields, config);
  const suppliers = [...new Set([...rodizio.yields.map((y) => y.supplier), ...invoices.map((i) => i.vendor)])].filter(Boolean).sort();
  const [form, setForm] = useState({ date: localToday(), supplier: suppliers[0] ?? "", meatId: "picanha", raw: "", trim: "", cooked: "" });
  const [error, setError] = useState<string | null>(null);
  const setSettings = (patch: Partial<typeof rodizio.settings>) => update((s) => ({ ...s, rodizio: { ...s.rodizio, settings: { ...s.rodizio.settings, ...patch } } }));
  const addLog = () => {
    const raw = Number(form.raw), trim = Number(form.trim || 0), cooked = Number(form.cooked);
    if (!(raw > 0) || !(cooked > 0) || !(trim >= 0)) return setError("Enter the raw weight, the trim and the cooked weight in lb.");
    if (cooked > raw) return setError("Cooked weight can't be more than the raw weight.");
    if (trim > raw) return setError("Trim can't be more than the raw weight.");
    setError(null);
    const log: YieldLog = { id: `y-${Date.now()}`, date: form.date, supplier: form.supplier.trim() || "Unknown supplier", meatId: form.meatId, rawLb: raw, trimLb: trim, cookedLb: cooked };
    update((s) => ({ ...s, rodizio: { ...s.rodizio, yields: [...s.rodizio.yields, log].sort((a, b) => a.date.localeCompare(b.date)) } }));
    setForm((f) => ({ ...f, raw: "", trim: "", cooked: "" }));
  };
  const recent = [...rodizio.yields].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  return (
    <Section
      id="yield"
      title="10. Butcher yield by cut and supplier"
      intro="Log each butcher test: raw (as received) lb, the trim that came off, and the cooked lb you could serve. Yield = cooked ÷ raw, the same yield the order guide uses for expected usage. A cut is flagged when its last three tests, overall or from any one supplier, average more than the alert threshold below target, so you can see when a supplier's picanha or the butcher's trim starts slipping."
    >
      {slipping.length > 0 && (
        <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>Yield alert.</strong>{" "}
          {slipping.map((r, i) => {
            const bad = r.suppliers.filter((x) => x.slipping);
            const ok = r.suppliers.filter((x) => !x.slipping);
            return (
              <span key={r.meatId}>
                {i > 0 ? " " : ""}
                {bad.length
                  ? bad.map((x) => `${meatName(r.meatId)} from ${x.supplier} is averaging ${x.recent.toFixed(1)}% over its last ${Math.min(3, x.tests)} tests against a ${r.target}% target (${pts(x.gapPts)}), with ${x.trim.toFixed(1)}% trim (latest ${dayLabel(x.lastDate)}).`).join(" ")
                  : `${meatName(r.meatId)} is averaging ${r.recent!.toFixed(1)}% over the last 3 tests against a ${r.target}% target (${pts(r.gapPts)}).`}
                {ok.length ? ` ${ok.map((x) => `${x.supplier}: ${x.recent.toFixed(1)}%`).join(", ")}.` : ""}
              </span>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Table
          min="980px"
          head={["Meat", "Target yield", "Last test", "Last 3 avg", "Trim (last 3)", "Trend", "Tests", "Status", ""]}
          rows={rows.filter((r) => r.logs.length > 0).map((r) => [
            <span className="font-semibold">{meatName(r.meatId)}</span>,
            `${r.target}%`,
            r.last === null ? "n/a" : `${r.last.toFixed(1)}%`,
            r.recent === null ? "n/a" : <span>{r.recent.toFixed(1)}% <span className="text-xs text-zinc-500">({pts(r.gapPts)})</span></span>,
            r.recentTrim === null ? "n/a" : `${r.recentTrim.toFixed(1)}%`,
            <Sparkline values={r.trend} label={`${meatName(r.meatId)} yield trend`} />,
            String(r.logs.length),
            r.status === "slipping" ? <Badge tone="danger">Slipping</Badge> : <Badge tone="success">On target</Badge>,
            r.recent !== null && Math.abs(r.recent - r.target) >= 0.5 ? (
              <button className={btnSm} onClick={() => update((s) => ({ ...s, config: { ...s.config, yields: { ...s.config.yields, [r.meatId]: Math.round(r.recent! * 10) / 10 } } }))}>Use {r.recent.toFixed(1)}% in the order guide</button>
            ) : "",
          ])}
        />
        <div className="flex flex-wrap items-center gap-2 px-2 pt-2 text-xs text-zinc-500">
          <label className="inline-flex items-center gap-1">Alert when the last 3 tests are more than <NumInput label="Yield alert points" value={rodizio.settings.yieldAlertPts} onChange={(v) => setSettings({ yieldAlertPts: v })} width="w-16" /> points under target.</label>
          <span>Using a measured yield changes expected usage, the plan, the nightly count and the prep forecast.</span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="mb-2 text-base font-semibold">By supplier</h3>
          <Table
            min="520px"
            head={["Meat", "Supplier", "Tests", "Raw lb", "Yield", "Trim", "vs target"]}
            rows={bySupplier.map((s) => [meatName(s.meatId), s.supplier, String(s.logs), lb1(s.rawLb), `${s.yieldPct.toFixed(1)}%`, `${s.trimPct.toFixed(1)}%`, <span className={s.vsTarget < -rodizio.settings.yieldAlertPts ? "font-semibold text-red-700 dark:text-red-400" : ""}>{pts(s.vsTarget)}</span>])}
          />
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="mb-2 text-base font-semibold">Log a butcher test</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className="block text-sm"><span className="mb-1 block text-zinc-600 dark:text-zinc-400">Date</span><input type="date" aria-label="Yield test date" className={field} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
            <label className="block text-sm"><span className="mb-1 block text-zinc-600 dark:text-zinc-400">Supplier</span><input aria-label="Yield test supplier" list="yield-suppliers" className={field} value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} /></label>
            <datalist id="yield-suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
            <label className="block text-sm"><span className="mb-1 block text-zinc-600 dark:text-zinc-400">Cut</span>
              <select aria-label="Yield test cut" className={field} value={form.meatId} onChange={(e) => setForm({ ...form, meatId: e.target.value })}>{MEATS.map((m) => <option key={m.id} value={m.id}>{m.menuName}</option>)}</select>
            </label>
            <label className="block text-sm"><span className="mb-1 block text-zinc-600 dark:text-zinc-400">Raw lb</span><input inputMode="decimal" aria-label="Yield test raw lb" className={field} value={form.raw} onChange={(e) => setForm({ ...form, raw: e.target.value })} /></label>
            <label className="block text-sm"><span className="mb-1 block text-zinc-600 dark:text-zinc-400">Trim lb</span><input inputMode="decimal" aria-label="Yield test trim lb" className={field} value={form.trim} onChange={(e) => setForm({ ...form, trim: e.target.value })} /></label>
            <label className="block text-sm"><span className="mb-1 block text-zinc-600 dark:text-zinc-400">Cooked lb</span><input inputMode="decimal" aria-label="Yield test cooked lb" className={field} value={form.cooked} onChange={(e) => setForm({ ...form, cooked: e.target.value })} /></label>
          </div>
          {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{error}</p>}
          <div className="mt-2 flex items-center gap-2">
            <button className={btnPrimary} onClick={addLog}>Add test</button>
            {Number(form.raw) > 0 && Number(form.cooked) > 0 && <span className="text-sm text-zinc-600 dark:text-zinc-400">Yield {((Number(form.cooked) / Number(form.raw)) * 100).toFixed(1)}% · target {config.yields[form.meatId]}%</span>}
          </div>
          <h4 className="mt-4 text-sm font-semibold">Recent tests</h4>
          <ul className="mt-1 divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
            {recent.map((y) => (
              <li key={y.id} className="flex items-center justify-between gap-2 py-1.5">
                <span>{dayLabel(y.date)} · {meatName(y.meatId)} · {y.supplier} <span className="text-zinc-500">· {lb1(y.rawLb)} lb raw, {(logTrim(y) * 100).toFixed(1)}% trim, {(logYield(y) * 100).toFixed(1)}% yield{y.sample ? " · sample" : ""}</span></span>
                <button className={btnSm} aria-label={`Delete ${meatName(y.meatId)} test of ${y.date}`} onClick={() => update((s) => ({ ...s, rodizio: { ...s.rodizio, yields: s.rodizio.yields.filter((x) => x.id !== y.id) } }))}>Delete</button>
              </li>
            ))}
          </ul>
          {!recent.length && <p className="text-sm text-zinc-500">No tests yet.</p>}
        </div>
      </div>
    </Section>
  );
}
