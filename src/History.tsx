import { useState } from "react";
import { MEATS } from "./lib/meats";
import { historySeries, mixFromHistory, monthLabel, sortMonths, type MonthRecord } from "./lib/calc";
import { historyExport } from "./lib/csv";
import { priceHistory } from "./lib/invoice";
import { btn, btnSm, Chart, download, money0, money2, pct1, Section, signedMoney0, Sparkline, Table } from "./ui";
import ImportPanel from "./ImportPanel";
import { mergeNightly } from "./lib/nightly";
import { withoutSample } from "./storage";
import type { Ctx } from "./sections";

type Props = Ctx & { openMonth: (m: string) => void };

export default function History({ state, update, openMonth }: Props) {
  const { config, records, defaultBudget } = state;
  const sorted = sortMonths(records);
  const series = historySeries(config, sorted, defaultBudget);
  const hasSample = records.some((r) => r.sample);
  const [window, setWindow] = useState<number>(0); // 0 = all
  const counted = sorted.filter((r) => r.inventory);
  const used = window ? counted.slice(-window) : counted;
  const fromHistory = mixFromHistory(config, used);
  const [applied, setApplied] = useState<string | null>(null);
  const hist = priceHistory(state.invoices);
  const labels = series.map((p) => monthLabel(p.month).replace(" 20", " '"));
  const importRecords = (incoming: MonthRecord[], extra?: { invoices?: import("./lib/invoice").PostedInvoice[]; aliases?: Record<string, string>; priceAlertPct?: number | null; nightly?: import("./lib/nightly").NightlyState | null }) =>
    update((s) => ({
      ...s,
      records: sortMonths([...s.records.filter((r) => !incoming.some((i) => i.month === r.month)), ...incoming]),
      invoices: extra?.invoices?.length ? [...s.invoices.filter((inv) => !extra.invoices!.some((i) => i.id === inv.id)), ...extra.invoices] : s.invoices,
      aliases: extra?.aliases ? { ...s.aliases, ...extra.aliases } : s.aliases,
      config: extra?.priceAlertPct != null ? { ...s.config, priceAlertPct: extra.priceAlertPct } : s.config,
      nightly: extra?.nightly ? mergeNightly(s.nightly, extra.nightly) : s.nightly,
    }));
  return (
    <Section
      id="history"
      title="6. History"
      intro="Every month you enter is stored in this browser (localStorage). Nothing is uploaded. Use the history to see guests, cost per guest and meat cost %, to update your consumption defaults from what guests actually ate, and to export or import your months, posted invoices and aliases as a CSV."
      aside={
        <div className="flex flex-wrap gap-2">
          <button className={btn} onClick={() => download("meat-cost-history.csv", historyExport(sorted, state.invoices, state.aliases, state.config.priceAlertPct, state.nightly))} disabled={!sorted.length}>Export history CSV</button>
          {hasSample && (
            <button className={btn} onClick={() => update(withoutSample)}>Remove sample months</button>
          )}
        </div>
      }
    >
      {hasSample && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Months marked <strong>sample</strong> are made up. Remove them to start with your own, or keep them while you try things out.
        </p>
      )}

      {series.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">No months yet. Enter a month above or import a CSV.</div>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Chart title="Guests by month" labels={labels} values={series.map((p) => p.guests)} format={(n) => Math.round(n).toLocaleString()} />
            <Chart title="Actual meat cost per guest" kind="line" labels={labels} values={series.map((p) => p.costPerGuest)} format={(n) => money2(n)} min0={false} />
            <Chart title="Meat cost % of rodizio revenue" kind="line" labels={labels} values={series.map((p) => (p.costPct === null ? null : p.costPct * 100))} refValues={series.map((p) => (p.budgetPct === null ? null : p.budgetPct * 100))} refLabel="budget" format={(n) => n.toFixed(1) + "%"} min0={false} />
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <Table
              min="980px"
              head={["Month", "Guests", "Revenue", "Expected cost", "Actual cost", "Actual vs expected", "$ / guest", "Meat cost %", "Cooked oz / guest", ""]}
              rows={[...series].reverse().map((p) => {
                const rec = records.find((r) => r.month === p.month)!;
                const v = p.actualCost === null ? null : p.actualCost - p.expectedCost;
                return [
                  <span className="font-semibold">{monthLabel(p.month)} {rec.sample ? <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800 dark:bg-amber-950 dark:text-amber-300">sample</span> : null}</span>,
                  p.guests.toLocaleString(),
                  money0(p.revenue),
                  money0(p.expectedCost),
                  p.actualCost === null ? <span className="text-zinc-400">no count</span> : money0(p.actualCost),
                  v === null ? "-" : <span className={v > 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}>{signedMoney0(v)}</span>,
                  p.costPerGuest === null ? "-" : money2(p.costPerGuest),
                  pct1(p.costPct),
                  p.cookedOzPerGuest === null ? "-" : p.cookedOzPerGuest.toFixed(1),
                  <div className="flex justify-end gap-1">
                    <button className={btnSm} onClick={() => { openMonth(p.month); document.getElementById("inventory")?.scrollIntoView({ behavior: "smooth" }); }}>Open</button>
                  </div>,
                ];
              })}
            />
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">Update my % defaults from history</h3>
              <label className="flex items-center gap-2 text-sm">
                Use
                <select className="rounded-lg border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-800" value={window} onChange={(e) => setWindow(Number(e.target.value))} aria-label="Months of history to use">
                  <option value={0}>all {counted.length} counted months</option>
                  {[3, 6, 12].filter((n) => n < counted.length).map((n) => (
                    <option key={n} value={n}>last {n} counted months</option>
                  ))}
                </select>
              </label>
            </div>
            {!fromHistory ? (
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Enter at least one month of counts to see the mix your guests actually ate.</p>
            ) : (
              <>
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                  From {fromHistory.months} {fromHistory.months === 1 ? "month" : "months"} and {fromHistory.guests.toLocaleString()} guests, guests ate about <strong>{fromHistory.totalOz.toFixed(1)} cooked oz</strong> each (your current default is {config.mode === "mix" ? config.totalOz : "the direct entries"} oz). Actual usage is converted to cooked weight with each meat&apos;s yield.
                </p>
                <div className="mt-3 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  {MEATS.map((m) => {
                    const cur = config.mix[m.id];
                    const nxt = fromHistory.mix[m.id];
                    return (
                      <div key={m.id} className="flex justify-between border-b border-zinc-100 py-1 dark:border-zinc-800">
                        <span>{m.menuName}</span>
                        <span className="tabular-nums">{cur.toFixed(1)}% <span className="text-zinc-400">&rarr;</span> <strong>{nxt.toFixed(1)}%</strong></span>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    className={btn}
                    onClick={() => {
                      update((s) => ({ ...s, config: { ...s.config, mode: "mix", mix: fromHistory.mix, totalOz: fromHistory.totalOz } }));
                      setApplied(`Defaults updated from ${fromHistory.months} months of counts: ${fromHistory.totalOz.toFixed(1)} oz per guest and a new % mix.`);
                    }}
                  >
                    Use these % and {fromHistory.totalOz.toFixed(1)} oz as my defaults
                  </button>
                  {applied && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{applied}</span>}
                </div>
              </>
            )}
          </div>


          {Object.keys(hist).length > 0 && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <h3 className="text-lg font-semibold">Price history</h3>
              <p className="mb-3 mt-1 text-sm text-zinc-600 dark:text-zinc-400">$/lb from posted invoices, per meat. The sparkline is the trend across those invoices.</p>
              <div className="space-y-4">
                {MEATS.filter((m) => hist[m.id]?.length).map((m) => {
                  const pts = hist[m.id];
                  return (
                    <details key={m.id} className="rounded-xl border border-zinc-200 px-3 py-2 dark:border-zinc-800">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                        <span className="font-medium">{m.menuName}</span>
                        <span className="flex items-center gap-3 text-sm text-zinc-600 dark:text-zinc-400">
                          <Sparkline values={pts.map((p) => p.pricePerLb)} label={`${m.menuName} price trend`} width={96} height={22} />
                          <span className="tabular-nums">{money2(pts[pts.length - 1].pricePerLb)}/lb</span>
                        </span>
                      </summary>
                      <table className="mt-2 w-full text-sm">
                        <thead className="text-xs uppercase tracking-wide text-zinc-500">
                          <tr>
                            <th className="py-1 pr-3 text-left font-medium">Date</th>
                            <th className="py-1 pr-3 text-left font-medium">Vendor</th>
                            <th className="py-1 pr-3 text-left font-medium">Invoice #</th>
                            <th className="py-1 text-right font-medium">$/lb</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                          {[...pts].reverse().map((pt) => (
                            <tr key={pt.invoiceId}>
                              <td className="py-1 pr-3 tabular-nums">{pt.date}</td>
                              <td className="py-1 pr-3">{pt.vendor}</td>
                              <td className="py-1 pr-3 font-mono text-xs">{pt.invoiceNumber}</td>
                              <td className="py-1 text-right tabular-nums">{money2(pt.pricePerLb)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </details>
                  );
                })}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <h3 className="text-lg font-semibold">Import history</h3>
            <p className="mb-3 mt-1 text-sm text-zinc-600 dark:text-zinc-400">Use a file you exported here, or a filled-in count sheet. Months in the file replace the same months in your history.</p>
            <ImportPanel existing={records} onApply={importRecords} label="Import history CSV" />
          </div>
        </>
      )}
    </Section>
  );
}
