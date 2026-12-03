import { MEATS } from "./lib/meats";
import { actualUsage, addMonths, isMonth, monthLabel, sortMonths, type MonthInventory, type MonthRecord } from "./lib/calc";
import { countSheetCsv } from "./lib/csv";
import { Badge, btn, btnSm, cellInput, download, field, lb1, Metric, money0, money2, NumInput, pct1, Section, signedLb, signedMoney0, signedPct1, Table, type Tone } from "./ui";
import ImportPanel from "./ImportPanel";
import type { Ctx } from "./sections";

type Props = Ctx & { month: string; setMonth: (m: string) => void };

/** The record for a month, or an unsaved blank whose beginning counts come from the previous month's ending counts. */
export function monthView(records: MonthRecord[], month: string, rodizioPrice: number): { rec: MonthRecord; saved: boolean; previous: MonthRecord | null; grid: MonthInventory } {
  const found = records.find((r) => r.month === month);
  const previous = sortMonths(records).filter((r) => r.month < month).pop() ?? null;
  const grid: MonthInventory = Object.fromEntries(MEATS.map((m) => [m.id, { begin: previous?.inventory?.[m.id]?.end ?? 0, purchases: 0, purchaseCost: null, end: 0 }]));
  if (found) return { rec: found, saved: true, previous, grid };
  return { rec: { month, guests: 0, rodizioPrice, inventory: null, budget: null }, saved: false, previous, grid };
}

export const statusTone = (s: string): Tone => (s === "over" || s === "bad" ? "danger" : s === "under" ? "warning" : "success");
export const statusText = (s: string) => (s === "over" ? "Over" : s === "under" ? "Under" : s === "bad" ? "Check count" : "OK");

export default function Inventory({ state, update, month, setMonth }: Props) {
  const { config, records } = state;
  const { rec, saved, previous, grid } = monthView(records, month, config.rodizioPrice);
  const act = rec.inventory ? actualUsage(config, rec) : null;
  const upsert = (patch: (r: MonthRecord) => MonthRecord) =>
    update((s) => {
      const base = monthView(s.records, month, s.config.rodizioPrice).rec;
      const next = { ...patch(base), sample: undefined };
      return { ...s, records: sortMonths([...s.records.filter((r) => r.month !== month), next]) };
    });
  const setInv = (id: string, key: "begin" | "purchases" | "purchaseCost" | "end", v: number | null) =>
    upsert((r) => ({ ...r, inventory: { ...(r.inventory ?? grid), [id]: { ...(r.inventory?.[id] ?? { begin: 0, purchases: 0, purchaseCost: null, end: 0 }), [key]: v } } }));
  const hasCounts = !!rec.inventory;
  const importRecords = (incoming: MonthRecord[]) =>
    update((s) => ({ ...s, records: sortMonths([...s.records.filter((r) => !incoming.some((i) => i.month === r.month)), ...incoming]) }));
  const previousForSheet = previous?.inventory ? previous : null;
  const rows = act?.rows ?? [];
  const t = act?.totals;
  return (
    <Section
      id="inventory"
      title="5. Monthly inventory and actual usage"
      intro="Count the meat at the start and end of the month. Actual usage is beginning + purchases - ending. Compare it with what the guest count says you should have used. Download a count sheet (CSV or print it), fill it in, and upload it, or type the counts below."
    >
      <div className={`flex flex-wrap items-end gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900`}>
        <div>
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Month</span>
          <div className="flex gap-1">
            <button className={btn} aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>&larr;</button>
            <input type="month" aria-label="Inventory month" className={`${field} w-44`} value={month} onChange={(e) => isMonth(e.target.value) && setMonth(e.target.value)} />
            <button className={btn} aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}>&rarr;</button>
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Rodizio guests this month</span>
          <NumInput label="Rodizio guests this month" value={rec.guests} onChange={(v) => upsert((r) => ({ ...r, guests: Math.round(v) }))} className={field} width="w-36" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Rodizio price</span>
          <NumInput label="Rodizio price this month" value={rec.rodizioPrice} onChange={(v) => upsert((r) => ({ ...r, rodizioPrice: v }))} className={field} width="w-28" />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className={btn} onClick={() => download(`meat-count-sheet-${month}.csv`, countSheetCsv(month, previousForSheet, config.rodizioPrice))}>Download count sheet (CSV)</button>
          <button className={btn} onClick={() => window.print()}>Print count sheet</button>
        </div>
      </div>
      <p className="-mt-2 text-xs text-zinc-500">
        {saved ? (rec.sample ? <>This month is <strong>sample data</strong>; edit anything and it becomes yours.</> : "Saved in this browser as you type.") : "Not saved yet. Enter a guest count or any count to save this month."}{" "}
        {previous ? `Beginning counts start from ${monthLabel(previous.month)}'s ending counts.` : ""}
      </p>

      <ImportPanel existing={records} onApply={importRecords} />

      {t && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Metric label="Actual usage" value={`${Math.round(t.lbs).toLocaleString()} lb`} detail={`expected ${Math.round(t.expectedLbs).toLocaleString()} lb`} />
          <Metric label="Actual meat cost" value={money0(t.cost)} detail={`expected ${money0(t.expectedCost)}`} />
          <Metric label="Over / under expected" value={signedMoney0(t.varCost)} detail={signedPct1(t.varPct)} tone={t.varPct !== null && t.varPct * 100 > config.flagPct ? "danger" : "success"} />
          <Metric label="Actual cost per guest" value={money2(t.costPerGuest)} detail={`${pct1(t.costPct)} of rodizio revenue`} />
          <Metric label="Actual oz per guest" value={`${t.cookedOzPerGuest.toFixed(1)} oz`} detail={`cooked; ${t.rawOzPerGuest.toFixed(1)} oz raw. Default ${config.mode === "mix" ? config.totalOz : "-"} oz`} />
        </div>
      )}
      {t && t.overCount > 0 && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <strong>{t.overCount} {t.overCount === 1 ? "meat is" : "meats are"} more than {config.flagPct}% over expected:</strong>{" "}
          {rows.filter((r) => r.status === "over").map((r) => `${MEATS.find((m) => m.id === r.id)!.menuName} (${signedPct1(r.varPct)}, ${signedMoney0(r.varCost)})`).join("; ")}.
          Common causes: over-portioning, extra trim, waste, spoilage, theft, or a miscount.
        </div>
      )}

      <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Table
          min="1280px"
          head={["Meat", "Beginning lb", "Purchases lb", "Purchases $ (optional)", "Ending lb", "Actual lb", "Expected lb", "Var lb", "Var $", "Var %", "Status", "Cooked oz / guest", "Raw oz / guest"]}
          rows={MEATS.map((m, i) => {
            const inv = (rec.inventory ?? grid)[m.id];
            const r = rows[i];
            return [
              <span className="font-semibold">{m.menuName}</span>,
              <NumInput label={`${m.menuName} beginning lb`} value={inv.begin} onChange={(v) => setInv(m.id, "begin", v)} width="w-20" />,
              <NumInput label={`${m.menuName} purchases lb`} value={inv.purchases} onChange={(v) => setInv(m.id, "purchases", v)} width="w-20" />,
              <input
                inputMode="decimal"
                aria-label={`${m.menuName} purchases dollars`}
                placeholder={money2(inv.purchases * config.prices[m.id]).replace("$", "est ")}
                className={`${cellInput} w-28`}
                defaultValue={inv.purchaseCost ?? ""}
                key={`${month}-${m.id}-${inv.purchaseCost ?? "x"}`}
                onBlur={(e) => {
                  const t = e.target.value.replace(/[$,\s]/g, "");
                  const n = Number(t);
                  setInv(m.id, "purchaseCost", t !== "" && Number.isFinite(n) && n > 0 ? n : null);
                }}
              />,
              <NumInput label={`${m.menuName} ending lb`} value={inv.end} onChange={(v) => setInv(m.id, "end", v)} width="w-20" />,
              r ? lb1(r.lbs) : "-",
              r ? lb1(r.expectedLbs) : "-",
              r ? signedLb(r.varLbs) : "-",
              r ? signedMoney0(r.varCost) : "-",
              r ? signedPct1(r.varPct) : "-",
              r ? <Badge tone={statusTone(r.status)}>{statusText(r.status)}</Badge> : "-",
              r ? r.cookedOzPerGuest.toFixed(2) : "-",
              r ? r.rawOzPerGuest.toFixed(2) : "-",
            ];
          })}
          foot={
            t
              ? ["Total", lb1(rows.reduce((a, r) => a + r.begin, 0)), lb1(rows.reduce((a, r) => a + r.purchases, 0)), "", lb1(rows.reduce((a, r) => a + r.end, 0)), lb1(t.lbs), lb1(t.expectedLbs), signedLb(t.varLbs), signedMoney0(t.varCost), signedPct1(t.varPct), "", t.cookedOzPerGuest.toFixed(2), t.rawOzPerGuest.toFixed(2)]
              : undefined
          }
        />
        <p className="px-2 pt-2 text-xs text-zinc-500">
          Dollars are priced at what you paid when you enter purchases $ (dollars / lb bought), otherwise at the {hasCounts ? "month's" : "current"} price from the order guide. Expected uses the same prices, so the variance is about pounds used, not price. A meat is flagged when it is more than {config.flagPct}% off (and at least 2 lb).
          <label className="ml-2 inline-flex items-center gap-1">Flag at <NumInput label="Flag threshold percent" value={config.flagPct} onChange={(v) => update((s) => ({ ...s, config: { ...s.config, flagPct: v } }))} width="w-14" className={`${cellInput} py-0.5`} />%</label>
          <button className={`${btnSm} ml-2`} onClick={() => update((s) => ({ ...s, records: s.records.filter((r) => r.month !== month) }))} disabled={!saved}>Delete this month</button>
        </p>
      </div>
    </Section>
  );
}
