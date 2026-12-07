/** Consumed meat cost per weighted guest by cut and daypart, against a target, with over-target alerts. */
import { useState } from "react";
import { MEATS } from "./lib/meats";
import { dayLabel } from "./lib/nightly";
import { dailyCostPerGuest, daypartStats, latestShiftDate, shiftsInWindow } from "./lib/rodizio";
import { btnSm, Chart, field, Metric, money2, NumInput, pct1, Section, Segmented, signedPct1, Table } from "./ui";
import type { Ctx } from "./sections";

export default function DaypartCost({ state, update }: Ctx) {
  const { config, rodizio } = state;
  const [days, setDays] = useState<"7" | "14" | "28">("14");
  const end = latestShiftDate(rodizio.shifts);
  const list = end ? shiftsInWindow(rodizio.shifts, end, Number(days)) : [];
  const { groups, all, target, alerts } = daypartStats(list, config, rodizio.settings);
  const tol = 1 + rodizio.settings.overTargetPct / 100;
  const daily = end ? dailyCostPerGuest(list, config) : [];
  const setSettings = (patch: Partial<typeof rodizio.settings>) => update((s) => ({ ...s, rodizio: { ...s.rodizio, settings: { ...s.rodizio.settings, ...patch } } }));
  const cell = (v: number | null, t: number | null) =>
    v === null ? <span className="text-zinc-400">n/a</span> : <span className={t !== null && v > t * tol ? "font-semibold text-red-700 dark:text-red-400" : ""}>{money2(v)}</span>;
  return (
    <Section
      id="daypart"
      title="9. Cost per guest by cut and daypart"
      intro="Consumed meat cost per weighted guest from the weigh-backs, split into weekday and weekend lunch and dinner (Saturday and Sunday are the weekend). The target is what your consumption setup expects for the covers you actually served, or your own target per full rodizio guest. Anything more than the tolerance over target is flagged."
      aside={<Segmented label="Window" value={days} onChange={setDays} options={[{ value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "28", label: "28 days" }]} />}
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Target $ per full rodizio guest</span>
          <NumInput label="Target meat cost per full rodizio guest" value={Math.round(target.perRodizioGuest * 100) / 100} onChange={(v) => setSettings({ targetCostPerGuest: v })} className={field} width="w-32" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Flag when over target by (%)</span>
          <NumInput label="Over target tolerance percent" value={rodizio.settings.overTargetPct} onChange={(v) => setSettings({ overTargetPct: v })} className={field} width="w-24" />
        </label>
        {target.typed ? <button className={btnSm} onClick={() => setSettings({ targetCostPerGuest: null })}>Use expected ({money2(target.expectedPerRodizioGuest)})</button> : <span className="pb-2 text-xs text-zinc-500">Using the consumption setup&apos;s expected cost ({money2(target.expectedPerRodizioGuest)} per full guest).</span>}
      </div>

      {alerts.length > 0 && (
        <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>Over target{end ? `, ${days} days to ${dayLabel(end)}` : ""}.</strong>
          <ul className="mt-1 list-disc pl-5">{alerts.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {groups.map((g) => (
          <Metric key={g.id} label={g.label} value={g.costPerGuest === null ? "n/a" : money2(g.costPerGuest)} tone={g.costPerGuest === null ? undefined : g.overTarget ? "danger" : "success"} detail={g.target === null ? "No shifts" : `Target ${money2(g.target)} (${signedPct1(g.vsTarget)}) · ${g.shifts} shifts · ${pct1(g.returnPct)} returned`} />
        ))}
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Table
          min="980px"
          head={["Meat", "Target / guest", "All shifts", ...groups.map((g) => g.label)]}
          rows={MEATS.map((m) => [
            <span className="font-semibold">{m.menuName}</span>,
            all.targetByMeat[m.id] === null ? "n/a" : money2(all.targetByMeat[m.id]!),
            cell(all.byMeat[m.id], all.targetByMeat[m.id]),
            ...groups.map((g) => cell(g.byMeat[m.id], g.targetByMeat[m.id])),
          ])}
          foot={["Total", all.target === null ? "n/a" : money2(all.target), cell(all.costPerGuest, all.target), ...groups.map((g) => cell(g.costPerGuest, g.target))]}
        />
        <p className="px-2 pt-2 text-xs text-zinc-500">Red = more than {rodizio.settings.overTargetPct}% over that column&apos;s target. Per-cut targets follow the cover mix (light picanha plates raise the picanha target, light lamb plates the leg of lamb target).</p>
      </div>

      {daily.length > 1 && (
        <Chart
          title="Consumed meat cost per weighted guest, by day"
          labels={daily.map((d) => dayLabel(d.date).replace(/^\w+, /, ""))}
          values={daily.map((d) => d.costPerGuest)}
          refValues={daily.map(() => all.target)}
          refLabel="Target"
          format={(n) => "$" + n.toFixed(2)}
          kind="line"
          min0={false}
        />
      )}
    </Section>
  );
}
