/** Main-page entry to the nightly steak count: the latest night at a glance and links to both pages. */
import { Section, btnPrimary, btn, Metric, money0, money2, pct1 } from "./ui";
import { buildNightSnapshot, dayLabel, nightUrl, sortCounts, summarizeNight } from "./lib/nightly";
import type { Ctx } from "./sections";

export default function NightlyCard({ state }: Pick<Ctx, "state">) {
  const { nightly, invoices, config, records, defaultBudget } = state;
  const last = sortCounts(nightly.counts).pop() ?? null;
  const rec = last ? records.find((r) => r.month === last.date.slice(0, 7)) : undefined;
  const snap = last ? buildNightSnapshot(nightly.counts, invoices, config, { date: last.date, includeRibs: nightly.includeRibs, budget: rec?.budget ?? defaultBudget }) : null;
  const sum = snap ? summarizeNight(snap) : null;
  const mtd = sum?.periods.find((p) => p.id === "mtd");
  const hasSample = nightly.counts.some((c) => c.sample);
  const base = import.meta.env.BASE_URL;
  return (
    <Section
      id="nightly"
      title="Nightly steak count"
      intro="Close the night in a minute: count the steaks (picanha, filet mignon, beef ancho, fraldinha and top sirloin butt, which covers alcatra, carne com alho and parmesan beef), add food sales and guests, and get the daily steak cost, week to date and month to date. Deliveries come from the invoices you posted that day."
      aside={
        <div className="flex flex-wrap gap-2">
          <a href="#/count" className={btnPrimary}>Count tonight</a>
          {snap && <a href={nightUrl(base, snap).slice(base.length)} className={btn}>Latest summary</a>}
        </div>
      }
    >
      {sum && last ? (
        <div>
          <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
            Latest night: <strong>{dayLabel(last.date)}</strong>{last.sample ? " (sample)" : ""}. {hasSample ? "The three weeks of nightly counts are sample data tied to the sample invoices and prices." : ""}
          </p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Metric label="Steak cost" value={money0(sum.totals.cost)} detail={`Expected ${money0(sum.totals.expCost)}`} />
            <Metric label="% of food sales" value={pct1(sum.totals.costPct)} detail={`${money2(sum.totals.costPerGuest ?? 0)} per guest`} />
            <Metric label="Week to date" value={pct1(sum.periods[0].costPct)} detail={`${money0(sum.periods[0].cost)} of ${money0(sum.periods[0].sales)} sales`} />
            <Metric label="Month to date" value={pct1(mtd?.costPct ?? null)} detail={mtd?.budgetPct != null ? `Budget ${pct1(mtd.budgetPct)}` : `${money0(mtd?.cost ?? 0)} so far`} />
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">No nightly counts yet. Tap Count tonight to start.</p>
      )}
    </Section>
  );
}
