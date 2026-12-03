/**
 * Page 2: the one-page daily steak cost summary. Everything on it comes from the snapshot in the URL
 * hash (#/night/<lz-string>), so a copied link rebuilds the page on any device. Same pattern as the
 * shift summary in the labor demos.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { dayLabel, encodeNight, longDayLabel, NIGHT_ROUTE, summarizeNight, type DayPoint, type NightSnapshot, type PeriodStats, type Tone } from "./lib/nightly";
import { btn, btnPrimary, card as baseCard, toneBadge, toneText } from "./ui";

const money0 = (n: number) => (n < 0 ? "-" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
const money2 = (n: number) => (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signedMoney0 = (n: number) => (n > 0 ? "+" : n < 0 ? "-" : "±") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
const pct1 = (f: number | null) => (f === null ? "n/a" : (f * 100).toFixed(1) + "%");
const signedPct1 = (f: number | null) => (f === null ? "n/a" : (f > 0 ? "+" : f < 0 ? "-" : "") + Math.abs(f * 100).toFixed(1) + "%");
const lb1 = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const oz1 = (n: number | null) => (n === null ? "—" : n.toFixed(1));

const card = `${baseCard} print:break-inside-avoid print:rounded-none print:border-zinc-300 print:p-3 print:shadow-none`;

function Kpi({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: Tone }) {
  return (
    <div className={card}>
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone ? toneText[tone] : ""}`}>{value}</div>
      {detail && <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{detail}</div>}
    </div>
  );
}

/** Daily steak cost % of food sales, last two weeks, with the budget line when there is one. */
function Trend({ days, budgetPct, label }: { days: DayPoint[]; budgetPct: number | null; label: string }) {
  const pts = days.filter((d) => d.sales > 0);
  if (pts.length < 2) return null;
  const vals = pts.map((d) => d.cost / d.sales);
  const exp = pts.map((d) => d.exp / d.sales);
  const max = Math.max(...vals, ...exp, budgetPct ?? 0) * 1.15 || 1;
  const W = 300;
  const H = 70;
  const slot = W / pts.length;
  const bw = Math.min(14, slot * 0.6);
  const y = (v: number) => H - 14 - (H - 24) * (v / max);
  return (
    <figure className="mt-3">
      <figcaption className="text-xs text-zinc-500 dark:text-zinc-400">{label}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label={`${label}: ` + pts.map((d, i) => `${dayLabel(d.d)} ${pct1(vals[i])}`).join(", ")}>
        {pts.map((d, i) => {
          const cx = slot * (i + 0.5);
          const over = vals[i] > exp[i] * 1.05;
          return (
            <g key={d.d}>
              <rect x={cx - bw / 2} y={y(vals[i])} width={bw} height={H - 14 - y(vals[i])} rx="2" className={d.est ? (over ? "fill-amber-300" : "fill-emerald-300") : over ? "fill-amber-500" : "fill-emerald-600"}>
                <title>{`${dayLabel(d.d)}${d.est ? " (estimated)" : ""}: ${pct1(vals[i])} of food sales, ${money0(d.cost)}`}</title>
              </rect>
              {(i === 0 || i === pts.length - 1 || pts.length <= 8) && <text x={cx} y={H - 3} textAnchor="middle" fontSize="7" className="fill-zinc-500">{d.d.slice(8)}</text>}
            </g>
          );
        })}
        <polyline points={exp.map((v, i) => `${slot * (i + 0.5)},${y(v)}`).join(" ")} fill="none" stroke="#71717a" strokeWidth="1" strokeDasharray="3 2" />
        {budgetPct !== null && <line x1="0" x2={W} y1={y(budgetPct)} y2={y(budgetPct)} stroke="#2563eb" strokeWidth="1" strokeDasharray="5 3" />}
      </svg>
      <div className="flex flex-wrap gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
        <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-emerald-600" />Actual</span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-amber-500" />Over expected</span>
        <span>- - Expected</span>
        {budgetPct !== null && <span className="text-blue-600">- - Budget</span>}
      </div>
    </figure>
  );
}

function PeriodCard({ p }: { p: PeriodStats }) {
  const over = p.varBudget !== null && p.varBudget > 0;
  const costTone: Tone | undefined = p.varBudget === null ? (p.costPct !== null && p.expCostPct !== null ? (p.costPct <= p.expCostPct * 1.05 ? "success" : "warning") : undefined) : over ? (p.budget && p.varBudget > p.budget * 0.05 ? "danger" : "warning") : "success";
  const row = "flex items-baseline justify-between gap-3 py-1";
  return (
    <div className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold">{p.label}</h3>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">{p.daysCovered} of {p.daysElapsed} days{p.daysEstimated ? ` · ${p.daysEstimated} estimated` : ""}</span>
      </div>
      <div className="mt-2 text-2xl font-semibold tabular-nums">{money0(p.cost)} <span className={`text-base ${costTone ? toneText[costTone] : ""}`}>{pct1(p.costPct)}</span></div>
      <div className="text-xs text-zinc-500 dark:text-zinc-400">steak cost · % of {money0(p.sales)} food sales</div>
      <div className="mt-3 divide-y divide-zinc-100 text-sm tabular-nums dark:divide-zinc-800">
        <div className={row}><span>Expected</span><span>{money0(p.expCost)} · {pct1(p.expCostPct)}</span></div>
        <div className={row}><span>Cost per guest</span><span>{p.costPerGuest === null ? "n/a" : money2(p.costPerGuest)} <span className="text-zinc-500">(exp {p.expCostPerGuest === null ? "n/a" : money2(p.expCostPerGuest)})</span></span></div>
        <div className={row}><span>Lb per guest</span><span>{p.lbsPerGuest === null ? "n/a" : p.lbsPerGuest.toFixed(2)} <span className="text-zinc-500">({p.guests.toLocaleString("en-US", { maximumFractionDigits: 1 })} meat-eq. guests{p.headcount && p.headcount !== p.guests ? ` · ${p.headcount.toLocaleString("en-US")} covers` : ""}, {Math.round(p.lbs).toLocaleString("en-US")} lb)</span></span></div>
        {p.budget !== null ? (
          <>
            <div className={row}><span>Steak budget to date</span><span>{money0(p.budget)} · {pct1(p.budgetPct)}</span></div>
            <div className={`${row} font-medium`}><span>Vs budget</span><span className={costTone ? toneText[costTone] : ""}>{signedMoney0(p.varBudget!)} {over ? "over" : "under"}</span></div>
          </>
        ) : (
          <div className={`${row} text-zinc-500`}><span>Budget</span><span>none set</span></div>
        )}
      </div>
      <Trend days={p.trend} budgetPct={p.budgetPct} label={`Daily steak cost % of food sales, last ${Math.min(14, p.trend.length)} days`} />
    </div>
  );
}

export default function NightSummaryPage({ snapshot, backHref }: { snapshot: NightSnapshot | null; backHref: string }) {
  const [notes, setNotes] = useState(snapshot?.notes ?? "");
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const s = useMemo(() => (snapshot ? summarizeNight(snapshot) : null), [snapshot]);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const currentUrl = () => {
    if (!snapshot) return window.location.href;
    const snap = { ...snapshot, ...(notes.trim() ? { notes: notes.trim() } : { notes: undefined }) };
    return `${window.location.href.replace(/#.*$/, "")}${NIGHT_ROUTE}${encodeNight(snap)}`;
  };
  useEffect(() => {
    if (!snapshot) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => history.replaceState(null, "", currentUrl()), 400);
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);
  useEffect(() => {
    if (snapshot) document.title = `Steak cost · ${snapshot.restaurant} · ${dayLabel(snapshot.date)}`;
  }, [snapshot]);

  const copy = async () => {
    const url = currentUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied("Link copied");
    } catch {
      window.prompt("Copy this link:", url);
    }
    window.setTimeout(() => setCopied(null), 2500);
  };
  const share = async () => {
    try {
      await navigator.share({ title: document.title, text: s?.narrative.slice(0, 180), url: currentUrl() });
    } catch {
      /* cancelled */
    }
  };

  if (!s || !snapshot) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">This summary link is incomplete</h1>
        <p className="mt-3 text-zinc-600 dark:text-zinc-400">The link may have been cut off when it was copied. Ask for it again, or save the night again from the count page.</p>
        <a href={`${backHref}#/count`} className={`${btnPrimary} mt-6`}>Nightly steak count</a>
      </main>
    );
  }
  const t = s.totals;
  const costTone: Tone | undefined = t.varPct === null ? undefined : t.varPct <= snapshot.flagPct / 100 ? "success" : t.varPct <= (snapshot.flagPct * 2) / 100 ? "warning" : "danger";
  const th = "px-2 py-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400 print:px-1";
  const td = "px-2 py-2 text-right tabular-nums print:px-1 print:py-1";

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 print:bg-white print:text-black">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 print:hidden">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex gap-4 text-sm font-medium">
            <a href={`${backHref}#/count`} className="text-emerald-700 hover:underline dark:text-emerald-400">&larr; Nightly count</a>
            <a href={backHref} className="text-emerald-700 hover:underline dark:text-emerald-400">Meat cost demo</a>
          </div>
          <div className="flex items-center gap-2">
            {copied && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{copied}</span>}
            <button className={btnPrimary} onClick={copy}>Copy link</button>
            {canShare && <button className={btn} onClick={share}>Share</button>}
            <button className={btn} onClick={() => window.print()}>Print / Save as PDF</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6 print:max-w-none print:space-y-2 print:p-0">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-emerald-700 dark:text-emerald-400 print:text-emerald-800">Daily steak cost</div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl print:text-2xl">{snapshot.restaurant}</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400 print:text-zinc-700">
            {longDayLabel(snapshot.date)} · {snapshot.covers?.length
              ? `${(snapshot.headcount ?? snapshot.guests).toLocaleString("en-US")} covers (${snapshot.guests.toLocaleString("en-US", { maximumFractionDigits: 1 })} meat-equivalent guests)`
              : `${snapshot.guests.toLocaleString("en-US")} guests`} · {money0(snapshot.foodSales)} food sales
            {snapshot.sample && <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${toneBadge.warning}`}>Sample data</span>}
          </p>
        </div>

        <section className={`${card} border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30 print:bg-white`} aria-label="Summary">
          <p className="text-sm leading-relaxed sm:text-base print:text-sm">{s.narrative}</p>
        </section>

        {s.gap && (
          <p role="status" className={`rounded-xl border px-4 py-2 text-sm print:border-zinc-300 ${toneBadge.warning}`}>
            <strong>Estimate.</strong> The last count was {dayLabel(s.gap.since)}, {s.gap.days} days before this one. Usage is spread evenly over those {s.gap.days} days, and the days in between borrow tonight&apos;s guests and sales.
          </p>
        )}
        {t.missing > 0 && (
          <p role="status" className={`rounded-xl border px-4 py-2 text-sm print:border-zinc-300 ${toneBadge.warning}`}>
            {t.missing} {t.missing === 1 ? "steak is" : "steaks are"} left out of the totals: no last count, no count tonight, or more left than was on hand (recount it).
          </p>
        )}

        {snapshot.covers && snapshot.covers.length > 0 && (
          <section id="ns-covers" className={card} aria-labelledby="ns-covers-h">
            <h2 id="ns-covers-h" className="text-base font-semibold">Cover mix</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Food sales = covers × price. Expected steak usage is built from this mix. Meat-equivalent guests drive oz/guest and cost/guest. Light lamb is in sales only.</p>
            <div className="mt-2 overflow-x-auto print:overflow-visible">
              <table className="w-full text-sm print:text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                    <th className="py-2 pr-2 text-left">Category</th>
                    <th className="px-2 py-2 text-right">Covers</th>
                    <th className="px-2 py-2 text-right">Price</th>
                    <th className="px-2 py-2 text-right">Sales</th>
                    <th className="px-2 py-2 text-left">Usage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {snapshot.covers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 pr-2 font-medium">{c.label}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{c.count.toLocaleString("en-US")}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{money2(c.price)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{money2(c.sales)}</td>
                      <td className="px-2 py-2 text-left text-xs text-zinc-600 dark:text-zinc-400">{c.outsideSteak ? `${c.cookedOz ?? 9} oz lamb, not in the steak count` : c.cookedOz ? `${c.cookedOz} oz cooked picanha` : `${Math.round(c.factor * 100)}% of the steak mix`}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-zinc-300 font-semibold dark:border-zinc-600">
                    <td className="py-2 pr-2">Total</td>
                    <td className="px-2 py-2 text-right tabular-nums">{(snapshot.headcount ?? snapshot.covers.reduce((a, c) => a + c.count, 0)).toLocaleString("en-US")}</td>
                    <td />
                    <td className="px-2 py-2 text-right tabular-nums">{money2(snapshot.foodSales)}</td>
                    <td className="px-2 py-2 text-left font-normal text-xs">{snapshot.guests.toLocaleString("en-US", { maximumFractionDigits: 1 })} meat-equivalent guests</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        )}

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4 print:gap-2" aria-label="Key numbers">
          <Kpi label="Steak cost" value={money0(t.cost)} detail={`Expected ${money0(t.expCost)} · ${signedPct1(t.varPct)}`} tone={costTone} />
          <Kpi label="% of food sales" value={pct1(t.costPct)} detail={snapshot.foodSales > 0 ? `Expected ${pct1(t.expCost / snapshot.foodSales)}` : undefined} tone={costTone} />
          <Kpi label="Cost per guest" value={t.costPerGuest === null ? "n/a" : money2(t.costPerGuest)} detail={(t.expCostPerGuest === null ? "" : `Expected ${money2(t.expCostPerGuest)}`) + (snapshot.covers?.length ? " · meat-eq. guest" : "")} tone={costTone} />
          <Kpi label="Variance vs expected" value={signedMoney0(t.varAmt)} detail={`${Math.round(t.lbs).toLocaleString("en-US")} lb used${t.lbsPerGuest === null ? "" : ` · ${t.lbsPerGuest.toFixed(2)} lb/guest`}`} tone={costTone} />
        </section>

        <section className={card} aria-labelledby="ns-table">
          <h2 id="ns-table" className="text-base font-semibold">Steak by steak</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Used = last count + received − tonight. $ at current $/lb. Oz per guest is cooked weight (used lb × yield ÷ meat-equivalent guests) against expected usage built from tonight&apos;s cover mix; flagged beyond ±{snapshot.flagPct}%.</p>
          <div className="mt-2 overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[44rem] text-sm print:min-w-0 print:text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-700">
                  <th className={`${th} text-left`}>Steak</th>
                  <th className={`${th} text-right`}>Last</th>
                  <th className={`${th} text-right`}>Received</th>
                  <th className={`${th} text-right`}>Tonight</th>
                  <th className={`${th} text-right`}>Used lb</th>
                  <th className={`${th} text-right`}>$ used</th>
                  <th className={`${th} text-right`}>Oz / guest</th>
                  <th className={`${th} text-right`}>Expected</th>
                  <th className={`${th} text-right`}>Var</th>
                  <th className={`${th} hidden text-left sm:table-cell print:table-cell`}>Flag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {s.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-2 py-2 text-left print:px-1 print:py-1">
                      <div className="font-medium">{r.label}</div>
                      {r.sub && <div className="text-xs text-zinc-500 dark:text-zinc-400">{r.sub}</div>}
                      <span className={`mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold sm:hidden print:hidden ${toneBadge[r.flag.tone]}`}>{r.flag.text}</span>
                    </td>
                    <td className={td}>{lb1(r.prev)}</td>
                    <td className={td}>{lb1(r.received + r.manual)}{r.manual > 0 && <span className="text-xs text-zinc-500"> (+{lb1(r.manual)} manual)</span>}</td>
                    <td className={td}>{lb1(r.tonight)}</td>
                    <td className={`${td} font-medium`}>{lb1(r.used)}{s.snapshot.spanDays > 1 && r.used !== null ? <span className="block text-xs font-normal text-zinc-500">{lb1(r.usedPerDay)}/day</span> : null}</td>
                    <td className={`${td} font-medium`}>{r.cost === null ? "—" : money2(r.cost)}</td>
                    <td className={td}>{oz1(r.usedOz)}</td>
                    <td className={td}>{oz1(r.expOz)}</td>
                    <td className={`${td} ${r.varPct !== null ? toneText[r.flag.tone] : ""}`}>{signedPct1(r.varPct)}</td>
                    <td className="hidden px-2 py-2 text-left sm:table-cell print:table-cell print:px-1 print:py-1"><span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${toneBadge[r.flag.tone]}`}>{r.flag.text}</span></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-zinc-300 font-semibold dark:border-zinc-600">
                  <td className="px-2 py-2 text-left print:px-1">Total steaks</td>
                  <td className={td} colSpan={3} />
                  <td className={td}>{lb1(t.lbs)}</td>
                  <td className={td}>{money2(t.cost)}</td>
                  <td className={td}>{oz1(s.rows.reduce((a, r) => a + (r.usedOz === null || r.flag.kind === "check" ? 0 : r.usedOz), 0))}</td>
                  <td className={td}>{oz1(s.rows.reduce((a, r) => a + (r.usedOz === null || r.flag.kind === "check" ? 0 : r.expOz), 0))}</td>
                  <td className={`${td} ${costTone ? toneText[costTone] : ""}`}>{signedPct1(t.varPct)}</td>
                  <td className="hidden sm:table-cell print:table-cell" />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{!snapshot.includeRibs ? "Beef ribs are not counted (optional; switch it on from the count page). The top sirloin butt line covers alcatra, carne com alho and parmesan beef together. " : ""}{snapshot.covers?.some((c) => c.outsideSteak && c.count > 0) ? "Light lamb sales are in food sales; lamb usage is outside the steak count (leg of lamb and lamb chops are not a steak line)." : ""}</p>
        </section>

        <section aria-labelledby="ns-periods" className="space-y-3 print:break-inside-avoid">
          <h2 id="ns-periods" className="text-base font-semibold">Week to date &amp; month to date</h2>
          <div className="grid gap-3 md:grid-cols-2 print:grid-cols-2 print:gap-2">
            {s.periods.map((p) => <PeriodCard key={p.id} p={p} />)}
          </div>
          {snapshot.budget && <p className="text-xs text-zinc-500 dark:text-zinc-400">Steak budget = steaks&apos; {Math.round(snapshot.budget.share * 100)}% share of expected meat cost × the meat budget ({snapshot.budget.mode === "pct" ? `${snapshot.budget.value}% of sales` : snapshot.budget.mode === "perGuest" ? `${money2(snapshot.budget.value)} per guest` : `${money0(snapshot.budget.value)} a month, prorated by day`}).</p>}
        </section>

        <section className={`${card} ${notes.trim() ? "" : "print:hidden"}`} aria-labelledby="ns-notes">
          <h2 id="ns-notes" className="text-base font-semibold">Manager notes</h2>
          <textarea
            aria-labelledby="ns-notes"
            className="mt-2 min-h-24 w-full rounded-lg border border-zinc-300 bg-white p-3 text-sm dark:border-zinc-700 dark:bg-zinc-800 print:hidden"
            placeholder="Over-portioned filet, short on picanha delivery, a big party..."
            value={notes}
            maxLength={2000}
            onChange={(e) => setNotes(e.target.value)}
          />
          <p className="hidden whitespace-pre-wrap text-sm print:block">{notes.trim() || "—"}</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 print:hidden">Notes are saved into the link, so copy or share it after you type.</p>
        </section>

        <footer className="pb-6 text-center text-xs text-zinc-500 dark:text-zinc-400 print:pb-0">
          {snapshot.sample ? "Sample data from an interactive demo. " : ""}This page was built from the link itself; nothing is stored on a server.
        </footer>
      </main>
    </div>
  );
}
