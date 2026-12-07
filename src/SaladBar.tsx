/** The salad bar (market table) as its own cost center: weekly cost and cost per weighted guest. */
import { addDays, mondayOf } from "./lib/nightly";
import { emptySalad, SALAD_CATEGORIES, saladRows, weekLabel, type SaladCategory, type SaladWeek } from "./lib/rodizio";
import { Badge, btn, btnSm, Chart, field, Metric, money0, money2, NumInput, Section, Table } from "./ui";
import { localToday } from "./storage";
import type { Ctx } from "./sections";

export default function SaladBar({ state, update }: Ctx) {
  const { config, rodizio } = state;
  const rows = saladRows(rodizio.salad, rodizio.shifts, config, rodizio.settings);
  const weeks = [...rodizio.salad].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const last = rows[rows.length - 1];
  const prior = rows.slice(-5, -1);
  const priorGuests = prior.reduce((a, r) => a + r.guests, 0);
  const priorAvg = priorGuests > 0 ? prior.reduce((a, r) => a + r.cost, 0) / priorGuests : null;
  const target = rodizio.settings.saladTarget;
  const setWeek = (ws: string, f: (w: SaladWeek) => SaladWeek) => update((s) => ({ ...s, rodizio: { ...s.rodizio, salad: s.rodizio.salad.map((w) => (w.weekStart === ws ? f(w) : w)) } }));
  const addWeek = () => {
    const next = weeks.length ? addDays(weeks[weeks.length - 1].weekStart, 7) : mondayOf(localToday());
    const begin = weeks.length ? weeks[weeks.length - 1].endInv : 0;
    update((s) => ({ ...s, rodizio: { ...s.rodizio, salad: [...s.rodizio.salad, { weekStart: next, purchases: emptySalad(), beginInv: begin, endInv: 0 }] } }));
  };
  return (
    <Section
      id="salad-bar"
      title="11. Salad bar cost center"
      intro="The salad bar (market table, hot sides and pão de queijo) tracked on its own, so it doesn't hide inside the meat number. Weekly cost = beginning inventory + purchases − ending inventory. Guests come from the shift covers that week, weighted by each cover's salad bar weight (children and comps count for less)."
      aside={<button className={btn} onClick={addWeek}>Add a week</button>}
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label={last ? `Salad bar per guest, ${weekLabel(last.weekStart).replace("Wk of ", "week of ")}` : "Salad bar per guest"} value={last?.costPerGuest == null ? "n/a" : money2(last.costPerGuest)} tone={last?.costPerGuest == null ? undefined : last.overTarget ? "danger" : "success"} detail={`Target ${money2(target)}${last ? ` · ${last.days} days of covers` : ""}`} />
        <Metric label="Prior 4 weeks" value={priorAvg === null ? "n/a" : money2(priorAvg)} detail="Per weighted guest" />
        <Metric label="Latest week cost" value={last ? money0(last.cost) : "n/a"} detail={last ? `${money0(last.purchases)} purchases` : undefined} />
        <Metric label="Weighted guests" value={last ? last.guests.toLocaleString("en-US", { maximumFractionDigits: 0 }) : "n/a"} detail={last ? `${last.headcount.toLocaleString("en-US")} covers` : undefined} />
      </div>
      <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Table
          min="1100px"
          head={["Week", "Days", "Covers", "Weighted", "Begin inv", ...SALAD_CATEGORIES.map((c) => <span title={c.label}>{c.short}</span>), "End inv", "Cost", "$ / guest", ""]}
          rows={rows.map((r) => {
            const w = weeks.find((x) => x.weekStart === r.weekStart)!;
            const setP = (id: SaladCategory, v: number) => setWeek(r.weekStart, (x) => ({ ...x, purchases: { ...x.purchases, [id]: v } }));
            return [
              <span className="font-semibold">{weekLabel(r.weekStart)}{r.sample ? <span className="ml-1 text-xs font-normal text-zinc-500">sample</span> : null}</span>,
              String(r.days),
              r.headcount.toLocaleString("en-US"),
              r.guests.toLocaleString("en-US", { maximumFractionDigits: 0 }),
              <NumInput label={`${r.weekStart} salad bar beginning inventory`} value={w.beginInv} onChange={(v) => setWeek(r.weekStart, (x) => ({ ...x, beginInv: v }))} width="w-[4.5rem]" />,
              ...SALAD_CATEGORIES.map((c) => <NumInput key={c.id} label={`${r.weekStart} salad bar ${c.label} purchases`} value={w.purchases[c.id]} onChange={(v) => setP(c.id, v)} width="w-[4.5rem]" />),
              <NumInput label={`${r.weekStart} salad bar ending inventory`} value={w.endInv} onChange={(v) => setWeek(r.weekStart, (x) => ({ ...x, endInv: v }))} width="w-[4.5rem]" />,
              money0(r.cost),
              r.costPerGuest === null ? "n/a" : r.overTarget ? <Badge tone="danger">{money2(r.costPerGuest)}</Badge> : money2(r.costPerGuest),
              <button className={btnSm} aria-label={`Delete salad bar ${weekLabel(r.weekStart)}`} onClick={() => update((s) => ({ ...s, rodizio: { ...s.rodizio, salad: s.rodizio.salad.filter((x) => x.weekStart !== r.weekStart) } }))}>Delete</button>,
            ];
          })}
        />
        <div className="flex flex-wrap items-center gap-2 px-2 pt-2 text-xs text-zinc-500">
          <label className="inline-flex items-center gap-1">Target $ per weighted guest <NumInput label="Salad bar target per guest" value={target} onChange={(v) => update((s) => ({ ...s, rodizio: { ...s.rodizio, settings: { ...s.rodizio.settings, saladTarget: v } } }))} width="w-20" className={field} /></label>
          <span>Purchases: produce; cheese &amp; charcuterie; hot sides (feijoada, rice, potatoes); pão de queijo &amp; bread; dressings, oils &amp; other. Flagged when more than {rodizio.settings.overTargetPct}% over target. A week with fewer than 7 days of covers is a partial week.</span>
        </div>
      </div>
      {rows.length > 1 && <Chart title="Salad bar cost per weighted guest" labels={rows.map((r) => weekLabel(r.weekStart).replace("Wk of ", ""))} values={rows.map((r) => r.costPerGuest)} refValues={rows.map(() => target)} refLabel="Target" format={(n) => "$" + n.toFixed(2)} />}
    </Section>
  );
}
