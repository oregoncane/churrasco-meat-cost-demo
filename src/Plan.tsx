import { useMemo, useState } from "react";
import { MEATS } from "./lib/meats";
import { addMonths, daysInMonth, expectedUsage, monthLabel, orderSuggestion, sortMonths, sum } from "./lib/calc";
import { btnSm, field, lb0, lb1, Metric, money0, money2, NumInput, pct1, Section, Table } from "./ui";
import type { Ctx } from "./sections";
import { toCsv } from "./lib/csv";
import { download } from "./ui";

export default function Plan({ state, update }: Ctx) {
  const { config, records } = state;
  const sorted = sortMonths(records);
  const last = sorted[sorted.length - 1];
  const [month, setMonth] = useState(() => (last ? addMonths(last.month, 1) : addMonths(new Date().toISOString().slice(0, 7), 1)));
  const recent = sorted.filter((r) => r.guests > 0).slice(-3);
  const defaultGuests = recent.length ? Math.round(sum(recent.map((r) => r.guests)) / recent.length / 10) * 10 : 5000;
  const [guests, setGuests] = useState(defaultGuests);
  const [onHandEdit, setOnHandEdit] = useState<Record<string, number>>({});
  // On hand defaults to the latest ending count in history.
  const latest = [...sorted].reverse().find((r) => r.inventory);
  const onHand = useMemo(() => Object.fromEntries(MEATS.map((m) => [m.id, onHandEdit[m.id] ?? latest?.inventory?.[m.id]?.end ?? 0])), [onHandEdit, latest]);
  const days = daysInMonth(month);
  const exp = expectedUsage(config, guests);
  const orders = orderSuggestion(config, exp, days, onHand);
  const t = exp.totals;
  const orderCost = sum(orders.map((o) => o.cost));
  const setCfg = (patch: Partial<typeof config>) => update((s) => ({ ...s, config: { ...s.config, ...patch } }));
  const exportOrder = () =>
    download(
      `order-suggestion-${month}.csv`,
      toCsv([
        ["meat", "order_guide_name", "imps", "expected_lb", "expected_cases", "on_hand_lb", "par_lb", "order_cases", "order_lb", "order_cost"],
        ...MEATS.map((m, i) => [m.menuName, m.orderGuideName, m.imps, exp.rows[i].lbs.toFixed(1), exp.rows[i].cases.toFixed(2), orders[i].onHand, orders[i].parLb.toFixed(1), orders[i].cases, orders[i].orderLb, orders[i].cost.toFixed(2)]),
      ]),
    );
  return (
    <Section
      id="plan"
      title="3. Monthly guest count: expected usage and ordering"
      intro="Enter the month's expected rodizio guests. You get the pounds and cases of each meat you should use, what it costs, and an order suggestion that brings your on-hand up to par."
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Month</span>
          <input type="month" className={field} value={month} onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && setMonth(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Rodizio guests</span>
          <NumInput label="Expected rodizio guests for the month" value={guests} onChange={(v) => setGuests(Math.round(v))} className={field} width="w-full" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Rodizio price</span>
          <NumInput label="Rodizio price" value={config.rodizioPrice} onChange={(v) => setCfg({ rodizioPrice: v })} className={field} width="w-full" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Par: days of usage to hold</span>
          <NumInput label="Par days of usage" value={config.parDays} onChange={(v) => setCfg({ parDays: v })} className={field} width="w-full" />
        </label>
        <div className="flex items-end">
          <button className={btnSm} onClick={() => setGuests(defaultGuests)}>Use the last 3 months&apos; average ({defaultGuests.toLocaleString()})</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Metric label="Expected meat cost" value={money0(t.cost)} detail={`${monthLabel(month)}, ${days} days`} />
        <Metric label="Cost per guest" value={money2(t.costPerGuest)} detail={`${t.rawLbPerGuest.toFixed(2)} lb raw per guest`} />
        <Metric label="Meat cost % of rodizio revenue" value={pct1(t.costPct)} detail={`${money0(t.revenue)} at ${money2(config.rodizioPrice)}`} />
        <Metric label="Meat to buy" value={`${lb0(t.lbs)} lb`} detail={`${(t.lbs / days).toFixed(0)} lb per day`} />
        <Metric label="Order suggestion" value={money0(orderCost)} detail={`${sum(orders.map((o) => o.cases))} cases to reach par`} />
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            On hand starts from {latest ? <>the ending count for {monthLabel(latest.month)}</> : "zero (no counts yet)"}. Type today&apos;s count to see what to order.
          </p>
          <div className="flex gap-2">
            <button className={btnSm} onClick={() => setOnHandEdit({})}>Use latest count</button>
            <button className={btnSm} onClick={exportOrder}>Download order CSV</button>
          </div>
        </div>
        <Table
          min="1040px"
          head={["Meat", "Expected lb", "Cases", "Cost", "$ / guest", "Share of cost", "On hand lb (edit)", "Par lb", "Order cases", "Order lb", "Order $"]}
          rows={MEATS.map((m, i) => {
            const e = exp.rows[i];
            const o = orders[i];
            return [
              <span className="font-semibold">{m.menuName}</span>,
              lb1(e.lbs),
              e.cases.toFixed(1),
              money0(e.cost),
              money2(e.costPerGuest),
              <div className="flex items-center justify-end gap-2">
                <span>{(e.costShare * 100).toFixed(1)}%</span>
                <span className="h-2 w-16 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-800"><span className="block h-full bg-emerald-600" style={{ width: `${Math.min(100, e.costShare * 400)}%` }} /></span>
              </div>,
              <NumInput label={`${m.menuName} on hand lb`} value={onHand[m.id]} onChange={(v) => setOnHandEdit((x) => ({ ...x, [m.id]: v }))} width="w-20" />,
              <NumInput label={`${m.menuName} par lb`} value={Math.round(o.parLb * 10) / 10} onChange={(v) => setCfg({ parLb: { ...config.parLb, [m.id]: v } })} width="w-20" />,
              <strong>{o.cases}</strong>,
              lb0(o.orderLb),
              money0(o.cost),
            ];
          })}
          foot={["Total", lb1(t.lbs), exp.rows.reduce((a, r) => a + r.cases, 0).toFixed(1), money0(t.cost), money2(t.costPerGuest), "100%", lb0(sum(Object.values(onHand))), lb0(sum(orders.map((o) => o.parLb))), String(sum(orders.map((o) => o.cases))), lb0(sum(orders.map((o) => o.orderLb))), money0(orderCost)]}
        />
        <div className="flex items-center gap-2 px-2 pt-2 text-xs text-zinc-500">
          <button className={btnSm} onClick={() => setCfg({ parLb: Object.fromEntries(MEATS.map((m) => [m.id, null])) })}>Clear typed pars</button>
          <span>Par defaults to {config.parDays} days of the expected daily usage. Typing a par locks that meat. Orders round up to whole cases.</span>
        </div>
      </div>
    </Section>
  );
}
