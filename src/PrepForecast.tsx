/** Prep and thaw forecast: pounds per cut to thaw and season for a day, from past covers and consumed lb per guest. */
import { useState } from "react";
import { MEATS } from "./lib/meats";
import { addDays, dayLabel, longDayLabel } from "./lib/nightly";
import { toCsv } from "./lib/csv";
import { prepForecast } from "./lib/rodizio";
import { Badge, btnSm, download, field, lb0, lb1, Metric, NumInput, Section, Table } from "./ui";
import { localToday } from "./storage";
import type { Ctx } from "./sections";

export default function PrepForecast({ state, update }: Ctx) {
  const { config, rodizio } = state;
  const [date, setDate] = useState(() => addDays(localToday(), 1));
  const f = prepForecast(rodizio.shifts, config, rodizio.settings, date);
  const lunch = f.byDaypart.find((d) => d.daypart === "lunch")!;
  const dinner = f.byDaypart.find((d) => d.daypart === "dinner")!;
  const exportSheet = () =>
    download(
      `prep-forecast-${date}.csv`,
      toCsv([
        ["date", "meat", "order_guide_name", "basis", "grams_per_guest", "forecast_lb", "suggested_lb", "cases", "thaw_days", "pull_from_freezer_by"],
        ...f.rows.map((r) => {
          const m = MEATS.find((x) => x.id === r.id)!;
          return [date, m.menuName, m.orderGuideName, r.source, Math.round(r.gramsPerGuest), r.forecastLb.toFixed(1), r.suggestedLb, r.cases.toFixed(2), r.thawDays, r.pullDate];
        }),
      ]),
    );
  return (
    <Section
      id="prep"
      title="12. Prep and thaw forecast"
      intro="How much of each cut to thaw and season for a day. Covers are the average of the same weekday over the last four weeks (lunch and dinner separately). Pounds per weighted guest come from the last 28 days of weigh-backs (what guests actually ate, not what was pulled), or from the consumption setup for cuts with no weigh-back. A buffer is added on top."
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Service date</span>
          <input type="date" aria-label="Prep forecast date" className={field} value={date} onChange={(e) => /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && setDate(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Buffer (%)</span>
          <NumInput label="Prep buffer percent" value={rodizio.settings.prepBufferPct} onChange={(v) => update((s) => ({ ...s, rodizio: { ...s.rodizio, settings: { ...s.rodizio.settings, prepBufferPct: v } } }))} className={field} width="w-24" />
        </label>
        <button className={btnSm} onClick={exportSheet}>Download prep sheet CSV</button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Forecast lunch" value={`${lunch.headcount} covers`} detail={lunch.basedOn ? `Avg of ${lunch.basedOn} past shifts` : "No history"} />
        <Metric label="Forecast dinner" value={`${dinner.headcount} covers`} detail={dinner.basedOn ? `Avg of ${dinner.basedOn} past shifts` : "No history"} />
        <Metric label="Weighted guests" value={f.guests.toLocaleString("en-US", { maximumFractionDigits: 0 })} detail={longDayLabel(date)} />
        <Metric label="Meat to have ready" value={`${lb0(f.totalLb)} lb`} detail={`Includes ${rodizio.settings.prepBufferPct}% buffer`} />
      </div>
      <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Table
          min="900px"
          head={["Meat", "Basis", "g / guest", "Forecast lb", "Thaw & season lb", "Cases", "Thaw time", "Pull from freezer by"]}
          rows={f.rows.map((r) => {
            const m = MEATS.find((x) => x.id === r.id)!;
            const late = r.pullDate < localToday();
            return [
              <span className="font-semibold">{m.menuName}</span>,
              r.source === "weigh-back" ? <Badge tone="success">Weigh-back</Badge> : <Badge tone="warning">Expected</Badge>,
              Math.round(r.gramsPerGuest).toLocaleString("en-US"),
              lb1(r.forecastLb),
              <strong>{lb0(r.suggestedLb)}</strong>,
              r.cases.toFixed(1),
              r.thawDays === 0 ? "Same day" : `${r.thawDays} ${r.thawDays === 1 ? "day" : "days"}`,
              <span className={late ? "text-amber-700 dark:text-amber-400" : ""}>{dayLabel(r.pullDate)}{late ? " (should be thawing now)" : ""}</span>,
            ];
          })}
          foot={["Total", "", "", lb1(f.rows.reduce((a, r) => a + r.forecastLb, 0)), lb0(f.totalLb), "", "", ""]}
        />
        <p className="px-2 pt-2 text-xs text-zinc-500">Thaw times assume a walk-in at 38°F: beef and lamb 2 days, pork, chicken and linguiça 1 day, shrimp the same day. To have beef and lamb thawed in time, run the forecast two days ahead. Based on {f.historyShifts} weigh-back shifts.</p>
      </div>
    </Section>
  );
}
