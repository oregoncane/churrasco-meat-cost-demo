/** Rank this location against sister locations on cost per guest, yield, returned meat and salad bar. */
import { useState } from "react";
import { currentLocation, rankLocations, type RankMetric } from "./lib/rodizio";
import { sampleLocations } from "./lib/sample-rodizio";
import { Badge, field, money2, pct1, Section, Segmented, Table } from "./ui";
import type { Ctx } from "./sections";

const METRICS: { value: RankMetric; label: string }[] = [
  { value: "costPerGuest", label: "Cost per guest" },
  { value: "yieldVsTarget", label: "Yield" },
  { value: "wastePct", label: "Returned meat" },
  { value: "saladPerGuest", label: "Salad bar" },
];

export default function Locations({ state, update }: Ctx) {
  const { config, rodizio } = state;
  const [metric, setMetric] = useState<RankMetric>("costPerGuest");
  const here = currentLocation(rodizio, config);
  const locs = [here, ...sampleLocations(config)];
  const ranked = rankLocations(locs, metric);
  const best = (m: RankMetric) => rankLocations(locs, m)[0]?.name;
  const pts = (n: number | null) => (n === null ? "n/a" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)} pts`);
  return (
    <Section
      id="locations"
      title="14. Location comparison"
      intro="Rank locations on consumed meat cost per weighted guest, measured yield against target, meat returned from the floor and salad bar cost per guest, over the last 28 days. This location uses your data; the other three are made-up sample locations to show the view."
      aside={<Segmented label="Rank by" value={metric} onChange={setMetric} options={METRICS} />}
    >
      <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Table
          min="820px"
          align={["l", "l", "r", "r", "r", "r", "r"]}
          head={["Rank", "Location", "Cost / guest", "Yield vs target", "Returned meat", "Salad bar / guest", "Weighted guests"]}
          rows={ranked.map((l) => [
            l.rank === null ? "n/a" : <strong>#{l.rank}</strong>,
            <span className={l.current ? "font-semibold text-emerald-700 dark:text-emerald-400" : ""}>{l.name}{l.current ? " (you)" : ""}</span>,
            <span>{l.costPerGuest === null ? "n/a" : money2(l.costPerGuest)} {best("costPerGuest") === l.name ? <Badge tone="success">best</Badge> : null}</span>,
            <span>{pts(l.yieldVsTarget)} {best("yieldVsTarget") === l.name ? <Badge tone="success">best</Badge> : null}</span>,
            <span>{pct1(l.wastePct)} {best("wastePct") === l.name ? <Badge tone="success">best</Badge> : null}</span>,
            <span>{l.saladPerGuest === null ? "n/a" : money2(l.saladPerGuest)} {best("saladPerGuest") === l.name ? <Badge tone="success">best</Badge> : null}</span>,
            Math.round(l.guests).toLocaleString("en-US"),
          ])}
        />
        <label className="mt-2 flex items-center gap-2 px-2 text-xs text-zinc-500">
          This location&apos;s name
          <input aria-label="This location's name" className={`${field} w-56`} defaultValue={rodizio.settings.locationName} onBlur={(e) => update((s) => ({ ...s, rodizio: { ...s.rodizio, settings: { ...s.rodizio.settings, locationName: e.target.value.trim().slice(0, 60) || "This restaurant" } } }))} />
          <span>(also used in the exports)</span>
        </label>
      </div>
    </Section>
  );
}
