import { MEATS } from "./lib/meats";
import { budgetCompare, budgetFor, historySeries, monthLabel, sortMonths, type Budget, type BudgetMode } from "./lib/calc";
import { monthView } from "./Inventory";
import { Badge, field, Metric, money0, money2, NumInput, pct1, Section, Segmented, signedMoney0, signedPct1, Table, toneText } from "./ui";
import type { Ctx } from "./sections";
import { addMonths, isMonth } from "./lib/calc";
import { btn } from "./ui";

type Props = Ctx & { month: string; setMonth: (m: string) => void };

const UNIT: Record<BudgetMode, string> = { pct: "% of rodizio revenue", dollars: "$ for the month", perGuest: "$ per guest" };

export default function BudgetSection({ state, update, month, setMonth }: Props) {
  const { config, records, defaultBudget } = state;
  const { rec, saved } = monthView(records, month, config.rodizioPrice);
  const own = rec.budget;
  const effective = budgetFor(rec, defaultBudget);
  const cmp = budgetCompare(config, rec, defaultBudget);
  const series = historySeries(config, sortMonths(records), defaultBudget).filter((p) => p.budgetCost !== null);
  const setBudget = (b: Budget | null) =>
    update((s) => {
      const base = monthView(s.records, month, s.config.rodizioPrice).rec;
      return { ...s, records: sortMonths([...s.records.filter((r) => r.month !== month), { ...base, budget: b, sample: base.sample }]) };
    });
  const mode: BudgetMode = effective?.mode ?? "pct";
  const value = effective?.value ?? 0;
  const t = cmp?.total;
  const toneFor = (v: number | null): "danger" | "success" | undefined => (v === null ? undefined : v > 0 ? "danger" : "success");
  const monthRevenue = rec.guests * rec.rodizioPrice;
  return (
    <Section
      id="budget"
      title="6. Budget vs expected vs actual"
      intro="Enter your meat budget for a month as dollars, a percent of rodizio revenue, or dollars per guest. See it against what the guest count says you should spend (expected) and what the inventory says you spent (actual), per meat and in total."
    >
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Month</span>
          <div className="flex gap-1">
            <button className={btn} aria-label="Previous budget month" onClick={() => setMonth(addMonths(month, -1))}>&larr;</button>
            <input type="month" aria-label="Budget month" className={`${field} w-44`} value={month} onChange={(e) => isMonth(e.target.value) && setMonth(e.target.value)} />
            <button className={btn} aria-label="Next budget month" onClick={() => setMonth(addMonths(month, 1))}>&rarr;</button>
          </div>
        </div>
        <div>
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Budget as</span>
          <Segmented<BudgetMode> label="Budget type" value={mode} onChange={(m) => setBudget({ mode: m, value: m === "pct" ? 22 : m === "perGuest" ? 15 : 75000 })} options={[{ value: "pct", label: "% of revenue" }, { value: "perGuest", label: "$ per guest" }, { value: "dollars", label: "$ for month" }]} />
        </div>
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">{UNIT[mode]}</span>
          <NumInput label={`Budget ${UNIT[mode]}`} value={value} onChange={(v) => setBudget({ mode, value: v })} className={field} width="w-32" />
        </label>
        <div className="text-sm text-zinc-600 dark:text-zinc-400">
          {t ? <>= <strong>{money0(t.budget)}</strong> for {monthLabel(month)}{mode !== "pct" && monthRevenue > 0 ? ` (${pct1(t.budget / monthRevenue)} of revenue)` : ""}</> : "Enter a guest count for this month to price the budget."}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={btn} disabled={!own} onClick={() => update((s) => ({ ...s, defaultBudget: own }))}>Use as default for months without one</button>
          <button className={btn} disabled={!own} onClick={() => setBudget(null)}>Clear this month&apos;s budget</button>
        </div>
      </div>
      {!own && effective ? <p className="-mt-2 text-xs text-zinc-500">Using the default budget ({effective.mode === "pct" ? `${effective.value}% of revenue` : effective.mode === "perGuest" ? `${money2(effective.value)} per guest` : `${money0(effective.value)} a month`}). Change a number above to set one for this month only.{!saved ? " This month has no guest count yet." : ""}</p> : null}

      {!cmp || !t ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">Set a budget and a guest count for this month to compare.</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Metric label="Budget" value={money0(t.budget)} detail={pct1(monthRevenue > 0 ? t.budget / monthRevenue : null) + " of revenue"} />
            <Metric label="Expected (from guest count)" value={money0(t.expected)} detail={`${signedMoney0(t.varExpected)} vs budget`} tone={toneFor(t.varExpected)} />
            <Metric label="Actual (from inventory)" value={t.actual === null ? "no count" : money0(t.actual)} detail={t.varActual === null ? "enter counts in section 4" : `${signedMoney0(t.varActual)} vs budget (${signedPct1(t.budget > 0 ? t.varActual / t.budget : null)})`} tone={toneFor(t.varActual)} />
            <Metric label="Status" value={t.actual === null ? (t.varExpected > 0 ? "Budget too low" : "Budget covers expected") : t.varActual! > 0 ? "Over budget" : "Within budget"} detail={t.actual === null ? "expected vs budget" : "actual vs budget"} tone={toneFor(t.actual === null ? t.varExpected : t.varActual)} />
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <Table
              min="860px"
              head={["Meat", "Budget", "Expected", "Actual", "Expected - budget", "Actual - budget", ""]}
              rows={MEATS.map((m, i) => {
                const r = cmp.rows[i];
                return [
                  <span className="font-semibold">{m.menuName}</span>,
                  money0(r.budget),
                  money0(r.expected),
                  r.actual === null ? "-" : money0(r.actual),
                  <span className={toneText[r.varExpected > 0 ? "danger" : "success"]}>{signedMoney0(r.varExpected)}</span>,
                  r.varActual === null ? "-" : <span className={toneText[r.varActual > 0 ? "danger" : "success"]}>{signedMoney0(r.varActual)}</span>,
                  r.varActual !== null && r.budget > 0 && r.varActual / r.budget > 0.05 ? <Badge tone="danger">Over</Badge> : null,
                ];
              })}
              foot={["Total", money0(t.budget), money0(t.expected), t.actual === null ? "-" : money0(t.actual), signedMoney0(t.varExpected), t.varActual === null ? "-" : signedMoney0(t.varActual), ""]}
            />
            <p className="px-2 pt-2 text-xs text-zinc-500">The monthly budget is split across meats by each meat&apos;s share of expected cost, so a meat is over when it costs more than its share of the budget. Prices: what you paid when purchases $ were entered, otherwise the order guide price.</p>
          </div>
        </>
      )}

      {series.length > 0 && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="px-2 pt-1 text-sm font-semibold">All months with a budget</h3>
          <Table
            min="760px"
            head={["Month", "Budget", "Expected", "Actual", "Actual - budget", "Budget %", "Actual %"]}
            rows={[...series].reverse().map((p) => [
              <button className="font-semibold hover:underline" onClick={() => setMonth(p.month)}>{monthLabel(p.month)}</button>,
              money0(p.budgetCost!),
              money0(p.expectedCost),
              p.actualCost === null ? "-" : money0(p.actualCost),
              p.actualCost === null ? "-" : <span className={toneText[p.actualCost - p.budgetCost! > 0 ? "danger" : "success"]}>{signedMoney0(p.actualCost - p.budgetCost!)}</span>,
              pct1(p.budgetPct),
              pct1(p.costPct),
            ])}
            foot={(() => {
              const withActual = series.filter((p) => p.actualCost !== null);
              const b = series.reduce((a, p) => a + p.budgetCost!, 0);
              const bw = withActual.reduce((a, p) => a + p.budgetCost!, 0);
              const a = withActual.reduce((x, p) => x + p.actualCost!, 0);
              return ["Total", money0(b), money0(series.reduce((x, p) => x + p.expectedCost, 0)), money0(a), signedMoney0(a - bw), "", ""];
            })()}
          />
          <p className="px-2 pt-1 text-xs text-zinc-500">Totals compare actual with the budget of the months that have a count.</p>
        </div>
      )}
    </Section>
  );
}
