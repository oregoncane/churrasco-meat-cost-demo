import { useState } from "react";
import { MEATS } from "./lib/meats";
import {
  CSV_TEMPLATE,
  INVOICE_FIELDS,
  applyInvoice,
  applyMeat,
  buildReview,
  describePriceChange,
  lineIsPostable,
  lineTotal,
  meatName,
  parseInvoiceCsv,
  reviewAlerts,
  type InvoiceCsvResult,
  type ParsedInvoice,
  type ReviewLine,
} from "./lib/invoice";
import { SAMPLE_INVOICE, SAMPLE_INVOICE_META } from "./lib/sample-invoice";
import { Badge, btn, btnPrimary, card, field, money2 } from "./ui";
import type { Ctx } from "./sections";

type Loaded = { invoice: ParsedInvoice; source: "sample" | "csv"; fileName?: string };
type MapPending = Extract<InvoiceCsvResult, { needsMapping: true }> & { text: string; fileName: string };

const displayTotal = (l: ParsedInvoice["lines"][number]) => {
  const t = lineTotal(l);
  return Number.isFinite(t) && t > 0 ? t : 0;
};

export default function InvoiceReceiving({ state, update }: Ctx) {
  const { config, records, invoices, aliases } = state;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [review, setReview] = useState<ReviewLine[]>([]);
  const [notice, setNotice] = useState<{ tone: "info" | "error" | "ok"; text: string } | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [mapping, setMapping] = useState<MapPending | null>(null);

  const load = (l: Loaded, warnings: string[] = []) => {
    setLoaded(l);
    setReview(buildReview(l.invoice.lines, config.caseLbs, aliases));
    setMapping(null);
    setNotice(warnings.length ? { tone: "info", text: warnings.join(" ") } : null);
  };

  const clear = () => {
    setLoaded(null);
    setReview([]);
    setNotice(null);
    setMapping(null);
    setFileKey((k) => k + 1);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const name = file.name.toLowerCase();
    if (file.type.startsWith("image/") || file.type === "application/pdf" || /\.(png|jpe?g|webp|gif|heic|pdf)$/.test(name)) {
      setNotice({
        tone: "info",
        text: "Reading photos and PDFs of invoices is a feature of the full product. This demo has no image or PDF reading, and nothing was uploaded. Try the sample invoice or a CSV instead.",
      });
      setFileKey((k) => k + 1);
      return;
    }
    if (file.type === "text/csv" || /\.(csv|txt)$/.test(name)) {
      if (file.size > 1_000_000) {
        setNotice({ tone: "error", text: "That file is too large for the demo (1 MB max)." });
        return;
      }
      const text = await file.text();
      const result = parseInvoiceCsv(text);
      if (!result.ok && result.needsMapping) {
        setLoaded(null);
        setReview([]);
        setMapping({ ...result, text, fileName: file.name });
        setNotice({ tone: "info", text: result.error });
        return;
      }
      if (!result.ok) {
        setNotice({ tone: "error", text: result.error });
        return;
      }
      load({ invoice: result.invoice, source: "csv", fileName: file.name }, result.warnings);
      return;
    }
    setNotice({ tone: "error", text: "Unsupported file type. Upload a CSV, or use the sample invoice." });
    setFileKey((k) => k + 1);
  };

  const applyMapping = () => {
    if (!mapping) return;
    const result = parseInvoiceCsv(mapping.text, mapping.mapping);
    if (!result.ok && result.needsMapping) {
      setMapping({ ...result, text: mapping.text, fileName: mapping.fileName });
      setNotice({ tone: "info", text: result.error });
      return;
    }
    if (!result.ok) {
      setNotice({ tone: "error", text: result.error });
      return;
    }
    load({ invoice: result.invoice, source: "csv", fileName: mapping.fileName }, result.warnings);
  };

  const setMatch = (idx: number, meatId: string) => {
    setReview((rows) =>
      rows.map((r, i) =>
        i === idx ? applyMeat(r, meatId || null, "manual", meatId ? config.caseLbs[meatId] : 0) : r,
      ),
    );
  };

  const setNumber = (idx: number, key: "lbs" | "pricePerLb", raw: string) => {
    const n = raw === "" ? null : Number(raw);
    const okNum = n !== null && Number.isFinite(n) && n >= 0;
    setReview((rows) =>
      rows.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, [key]: okNum ? n : null, method: "manual" as const };
        const lbs = key === "lbs" ? (okNum ? n : null) : next.lbs;
        const price = key === "pricePerLb" ? (okNum ? n : null) : next.pricePerLb;
        const cost = lbs != null && price != null ? Math.round(lbs * price * 100) / 100 : null;
        const good = next.meatId && lbs != null && price != null;
        return { ...next, lbs, pricePerLb: price, cost, issue: good ? undefined : next.meatId ? "Enter pounds and $/lb" : next.issue };
      }),
    );
  };

  const postable = review.filter(lineIsPostable);
  const skipped = review.length - postable.length;
  const invoice = loaded?.invoice;
  const alerts = invoice ? reviewAlerts(postable, invoices, config, records, config.priceAlertPct, invoice) : { warnings: [], notes: [] };
  const already = invoice?.invoiceNumber && invoices.some((i) => i.invoiceNumber === invoice.invoiceNumber);
  const total = invoice ? invoice.lines.reduce((s, l) => s + displayTotal(l), 0) : 0;
  const extras = loaded?.source === "sample" ? SAMPLE_INVOICE_META : null;

  const post = () => {
    if (!loaded || postable.length === 0) return;
    const month = (loaded.invoice.invoiceDate ?? "").slice(0, 7);
    update((s) => ({
      ...s,
      ...applyInvoice(
        s,
        loaded.invoice,
        postable.map((l) => ({ meatId: l.meatId!, description: l.description, lbs: l.lbs!, pricePerLb: l.pricePerLb!, cost: l.cost!, method: l.method })),
        new Date().toISOString(),
        { sample: loaded.source === "sample" },
      ),
    }));
    const n = postable.length;
    setNotice({
      tone: "ok",
      text: `Posted ${n} ${n === 1 ? "line" : "lines"} from ${loaded.invoice.vendor}${loaded.invoice.invoiceNumber ? ` (${loaded.invoice.invoiceNumber})` : ""}. Pounds were added to ${month || "this month"}'s purchases and each meat's $/lb was updated to the invoice price.`,
    });
    setLoaded(null);
    setReview([]);
    setMapping(null);
    setFileKey((k) => k + 1);
  };

  const logged = [...invoices].sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.postedAt.localeCompare(a.postedAt));

  return (
    <section id="invoice" aria-labelledby="inv-recv-h" className="mb-12 scroll-mt-16 space-y-4">
      <div>
        <h2 id="inv-recv-h" className="text-2xl font-bold tracking-tight sm:text-3xl">4. Receive an invoice</h2>
        <p className="mt-2 max-w-3xl text-sm text-zinc-600 sm:text-base dark:text-zinc-400">
          Load a meat purveyor invoice, check how each line was matched, and post it. Pounds are added to that month&apos;s purchases (so actual usage = beginning + purchases − ending picks them up) and each meat&apos;s $/lb is updated to the invoice price. A line that is not recognized can be matched by hand; that choice is remembered next time.
        </p>
      </div>

      {notice && !loaded && !mapping && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`rounded-xl p-3 text-sm ${
            notice.tone === "error"
              ? "bg-red-50 text-red-900 dark:bg-red-950/50 dark:text-red-200"
              : notice.tone === "ok"
                ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
                : "bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200"
          }`}
        >
          {notice.text}
          {notice.tone === "info" && /photos and PDFs/.test(notice.text) && (
            <button className="ml-2 font-semibold underline" onClick={() => load({ invoice: SAMPLE_INVOICE, source: "sample" })}>Use the sample invoice</button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button className={btnPrimary} onClick={() => load({ invoice: SAMPLE_INVOICE, source: "sample" })}>Load sample invoice</button>
        <label className={`${btn} cursor-pointer`}>
          Upload CSV
          <input key={`csv-${fileKey}`} type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
        <label className={`${btn} cursor-pointer`}>
          Upload photo or PDF
          <input key={`img-${fileKey}`} type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
        <a
          className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          href={`data:text/csv;charset=utf-8,${encodeURIComponent(CSV_TEMPLATE)}`}
          download="meat-invoice-template.csv"
        >
          Download CSV template
        </a>
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">Files are read in your browser. Nothing is uploaded or stored on a server. The sample invoice is labeled sample and is not a real bill.</p>

      {notice && (loaded || mapping) && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`rounded-xl p-3 text-sm ${
            notice.tone === "error" ? "bg-red-50 text-red-900 dark:bg-red-950/50 dark:text-red-200" : "bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200"
          }`}
        >
          {notice.text}
        </div>
      )}

      {mapping && (
        <div className={`${card} space-y-3`}>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Column mapping</h3>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            I couldn&apos;t recognize every required column in <strong>{mapping.fileName}</strong>. Match them to the headers in the file, then continue.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {INVOICE_FIELDS.map((f) => (
              <label key={f.key} className="flex items-center justify-between gap-2 text-sm">
                <span>{f.label}{f.required || f.key === "pricePerLb" || f.key === "extended" ? " *" : ""}</span>
                <select
                  className={`${field} max-w-52`}
                  aria-label={`Column for ${f.label}`}
                  value={mapping.mapping[f.key] ?? ""}
                  onChange={(e) =>
                    setMapping((m) => (m ? { ...m, mapping: { ...m.mapping, [f.key]: e.target.value === "" ? null : e.target.value } } : m))
                  }
                >
                  <option value="">— none —</option>
                  {mapping.headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <p className="text-xs text-zinc-500">Need at least an item description, a quantity, and a $/lb or extended price. Catch weight, pack, unit and IMPS code are optional but help matching and conversion.</p>
          <div className="flex gap-2">
            <button className={btnPrimary} onClick={applyMapping}>Continue</button>
            <button className={btn} onClick={clear}>Cancel</button>
          </div>
        </div>
      )}

      {invoice && (
        <div className="space-y-6">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              1. Invoice {loaded?.source === "csv" ? `(from ${loaded.fileName})` : "(sample)"}
            </h3>
            <div className="mt-2 rounded-xl border border-zinc-300 bg-zinc-50 p-4 text-sm dark:border-zinc-700 dark:bg-zinc-950">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-base font-bold">{invoice.vendor}</div>
                  {extras && <div className="text-zinc-500 dark:text-zinc-400">{extras.supplierAddress}</div>}
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold tracking-widest text-zinc-400">INVOICE</div>
                  {extras && <div className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">{extras.sampleLabel}</div>}
                  <div># {invoice.invoiceNumber ?? "n/a"}</div>
                  <div className="text-zinc-500 dark:text-zinc-400">{invoice.invoiceDate ?? "date not given"}</div>
                </div>
              </div>
              {extras && <div className="mt-2 text-zinc-500 dark:text-zinc-400">Bill to: {extras.billTo} · Terms: {extras.terms}</div>}
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[36rem] text-left">
                  <thead className="border-b border-zinc-300 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                    <tr>
                      <th className="py-1.5 pr-3 font-medium">Item</th>
                      <th className="py-1.5 pr-3 font-medium">IMPS / code</th>
                      <th className="py-1.5 pr-3 text-right font-medium">Qty</th>
                      <th className="py-1.5 pr-3 font-medium">Unit</th>
                      <th className="py-1.5 pr-3 text-right font-medium">Catch lb</th>
                      <th className="py-1.5 pr-3 text-right font-medium">$/lb</th>
                      <th className="py-1.5 text-right font-medium">Extended</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {invoice.lines.map((l, i) => (
                      <tr key={i}>
                        <td className="py-1.5 pr-3">
                          {l.description}
                          {l.pack && <span className="text-zinc-500 dark:text-zinc-400"> · {l.pack}</span>}
                        </td>
                        <td className="py-1.5 pr-3 font-mono text-xs">{l.itemCode ?? ""}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{l.quantity}</td>
                        <td className="py-1.5 pr-3 text-zinc-500">{l.unit ?? ""}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{l.catchWeightLb ?? ""}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{l.pricePerLb != null ? money2(l.pricePerLb) : ""}</td>
                        <td className="py-1.5 text-right tabular-nums">{displayTotal(l) ? money2(displayTotal(l)) : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-zinc-300 font-semibold dark:border-zinc-700">
                      <td colSpan={6} className="py-2 pr-3 text-right">Total</td>
                      <td className="py-2 text-right tabular-nums">{money2(total)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">2. Review matches</h3>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Each line is matched by IMPS code, order-guide name, or a saved alias, and cases are converted to pounds (catch weight first, then pack size, then the order-guide case weight). Change a match or the converted numbers if something is off. Lines without a match are skipped.
            </p>

            {alerts.warnings.length > 0 && (
              <div role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-200">
                <strong>Price increase warning.</strong> {alerts.warnings.length === 1 ? "This item is" : "These items are"} up {config.priceAlertPct}% or more from the previous invoice or the order-guide price:
                <ul className="mt-2 space-y-1">
                  {alerts.warnings.map((w) => (
                    <li key={w.meatId}>
                      {describePriceChange(meatName(w.meatId), w.oldPrice, w.newPrice)} ({money2(w.oldPrice)} → {money2(w.newPrice)}
                      {w.vs === "invoice" ? ", vs last invoice" : ", vs order guide"}). About {money2(w.monthlyImpact)} more per month at expected usage.
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {alerts.notes.length > 0 && (
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                Also down: {alerts.notes.map((n, i) => (
                  <span key={n.meatId}>{i > 0 ? " · " : ""}{describePriceChange(meatName(n.meatId), n.oldPrice, n.newPrice)}</span>
                ))}
                . Decreases are noted, not warned.
              </p>
            )}
            {already && (
              <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">Invoice {invoice.invoiceNumber} is already in the log. Posting again will add these pounds a second time.</p>
            )}

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[56rem] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Invoice item</th>
                    <th className="py-2 pr-3 font-medium">Matched meat</th>
                    <th className="py-2 pr-3 font-medium">Lb received</th>
                    <th className="py-2 pr-3 font-medium">$/lb</th>
                    <th className="py-2 pr-3 font-medium">Vs. current</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {review.map((r, i) => {
                    const unmatched = !r.meatId;
                    const ok = lineIsPostable(r);
                    const current = r.meatId ? config.prices[r.meatId] : null;
                    const warn = alerts.warnings.some((w) => w.meatId === r.meatId);
                    const note = alerts.notes.some((w) => w.meatId === r.meatId);
                    const pct = current && r.pricePerLb != null && current > 0 ? (r.pricePerLb - current) / current : null;
                    return (
                      <tr key={r.key} className={unmatched || !ok ? "bg-amber-50/70 dark:bg-amber-950/20" : warn ? "bg-amber-50/40 dark:bg-amber-950/10" : ""}>
                        <td className="py-2 pr-3 align-top">
                          <div className="font-medium">{r.description}</div>
                          {r.basis && <div className="text-xs text-zinc-500 dark:text-zinc-400">{r.basis}</div>}
                          {r.itemCode && <div className="font-mono text-xs text-zinc-500">{r.itemCode}</div>}
                        </td>
                        <td className="py-2 pr-3 align-top">
                          <select className={field} aria-label={`Meat for ${r.description}`} value={r.meatId ?? ""} onChange={(e) => setMatch(i, e.target.value)}>
                            <option value="">No match (skip)</option>
                            {MEATS.map((m) => (
                              <option key={m.id} value={m.id}>{m.menuName}{m.imps ? ` · ${m.imps}` : ""}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 pr-3 align-top">
                          <div className="flex items-center gap-1.5">
                            <input className={`${field} w-24`} type="number" min="0" step="any" inputMode="decimal" aria-label={`Pounds received for ${r.description}`} disabled={!r.meatId} value={r.lbs ?? ""} onChange={(e) => setNumber(i, "lbs", e.target.value)} />
                            <span className="text-zinc-500">lb</span>
                          </div>
                        </td>
                        <td className="py-2 pr-3 align-top">
                          <div className="flex items-center gap-1.5">
                            <span className="text-zinc-500">$</span>
                            <input className={`${field} w-24`} type="number" min="0" step="any" inputMode="decimal" aria-label={`Price per lb for ${r.description}`} disabled={!r.meatId} value={r.pricePerLb ?? ""} onChange={(e) => setNumber(i, "pricePerLb", e.target.value)} />
                            <span className="text-zinc-500">/lb</span>
                          </div>
                        </td>
                        <td className="py-2 pr-3 align-top">
                          {r.meatId && current != null ? (
                            <div>
                              <div className="text-xs text-zinc-500">was {money2(current)}</div>
                              {pct != null && Math.abs(pct) >= 0.005 ? (
                                <span className="mt-0.5 inline-block">
                                  <Badge tone={pct > 0 ? (warn ? "danger" : "warning") : "success"}>{pct > 0 ? "up" : "down"} {Math.round(Math.abs(pct) * 1000) / 10}%</Badge>
                                </span>
                              ) : null}
                            </div>
                          ) : "—"}
                        </td>
                        <td className="py-2 align-top">
                          {ok ? (
                            <Badge tone={warn ? "danger" : note ? "success" : "success"}>{r.method === "manual" ? "Edited" : r.method === "alias" ? "Alias" : r.method === "imps" ? "IMPS" : "Matched"}</Badge>
                          ) : (
                            <Badge tone="warning">{unmatched ? "Needs a match" : "Needs attention"}</Badge>
                          )}
                          {r.issue && !unmatched && <div className="mt-1 max-w-[14rem] text-xs text-amber-700 dark:text-amber-400">{r.issue}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button className={btnPrimary} disabled={postable.length === 0} onClick={post}>
                Post invoice ({postable.length} {postable.length === 1 ? "line" : "lines"})
              </button>
              <button className={btn} onClick={clear}>Cancel</button>
              {skipped > 0 && (
                <span className="text-sm text-amber-700 dark:text-amber-400">
                  {skipped} {skipped === 1 ? "line needs" : "lines need"} a match and will be skipped.
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {logged.length > 0 && !loaded && (
        <div className={card}>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Posted invoices</h3>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">These stay in this browser and are included in the history CSV export.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Date</th>
                  <th className="py-1.5 pr-3 font-medium">Vendor</th>
                  <th className="py-1.5 pr-3 font-medium">Invoice #</th>
                  <th className="py-1.5 pr-3 font-medium">Meats</th>
                  <th className="py-1.5 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {logged.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-1.5 pr-3 tabular-nums">{inv.invoiceDate}{inv.sample ? <span className="ml-1 text-xs text-amber-800 dark:text-amber-300">sample</span> : null}</td>
                    <td className="py-1.5 pr-3">{inv.vendor}</td>
                    <td className="py-1.5 pr-3 font-mono text-xs">{inv.invoiceNumber}</td>
                    <td className="py-1.5 pr-3 text-xs text-zinc-600 dark:text-zinc-400">{[...new Set(inv.lines.map((l) => meatName(l.meatId)))].join(", ")}</td>
                    <td className="py-1.5 text-right tabular-nums">{money2(inv.lines.reduce((s, l) => s + l.cost, 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
