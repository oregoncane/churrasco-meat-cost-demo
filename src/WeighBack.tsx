/** Shift weigh-back: meat pulled to the grill, minus meat returned from the floor, is what guests ate. */
import { useState } from "react";
import { MEATS } from "./lib/meats";
import { COVER_DEFS, emptyCoverCounts, type CoverId } from "./lib/covers";
import { dayLabel } from "./lib/nightly";
import { hasWeighBack, shiftId, shiftTotals, sortShifts, type Daypart, type ShiftLog } from "./lib/rodizio";
import { Badge, btn, btnSm, field, lb1, Metric, money0, money2, NumInput, pct1, Section, Segmented, Table } from "./ui";
import { localToday, type AppState } from "./storage";
import type { Ctx } from "./sections";

export const shiftLabel = (s: Pick<ShiftLog, "date" | "daypart">) => `${dayLabel(s.date)} · ${s.daypart === "lunch" ? "Lunch" : "Dinner"}`;

export function updateShift(update: Ctx["update"], id: string, f: (s: ShiftLog) => ShiftLog) {
  update((st: AppState) => ({ ...st, rodizio: { ...st.rodizio, shifts: st.rodizio.shifts.map((x) => (x.id === id ? f(x) : x)) } }));
}

export default function WeighBack({ state, update }: Ctx) {
  const { config, rodizio } = state;
  const shifts = sortShifts(rodizio.shifts);
  const latest = [...shifts].reverse().find(hasWeighBack) ?? shifts[shifts.length - 1];
  const [picked, setPicked] = useState<string | null>(null);
  const current = shifts.find((s) => s.id === picked) ?? latest ?? null;
  const [newDate, setNewDate] = useState(localToday());
  const [newPart, setNewPart] = useState<Daypart>("dinner");
  const add = () => {
    const id = shiftId(newDate, newPart);
    if (!rodizio.shifts.some((s) => s.id === id)) {
      update((st) => ({ ...st, rodizio: { ...st.rodizio, shifts: sortShifts([...st.rodizio.shifts, { id, date: newDate, daypart: newPart, covers: emptyCoverCounts(), pulled: {}, returned: {} }]) } }));
    }
    setPicked(id);
  };
  const t = current ? shiftTotals(current, config) : null;
  const setMeat = (key: "pulled" | "returned", meatId: string, v: number) =>
    current && updateShift(update, current.id, (s) => {
      const next = { ...s[key] };
      if (v > 0) next[meatId] = v;
      else delete next[meatId];
      return { ...s, [key]: next };
    });
  const setCover = (id: CoverId, v: number) => current && updateShift(update, current.id, (s) => ({ ...s, covers: { ...(s.covers ?? emptyCoverCounts()), [id]: Math.round(v) } }));
  return (
    <Section
      id="weigh-back"
      title="8. Shift weigh-back: pulled, returned, consumed"
      intro="Weigh the meat that goes out to the grill each shift (raw, as-purchased lb), and weigh what comes back to the kitchen on the skewers (cooked lb). Returned meat is turned back into as-purchased lb through the cut's yield, so consumed = pulled − returned, and cost per guest is based on what guests actually ate. Guests are weighted by the cover mix: child, comp, half-price and light plates count for what they eat."
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Shift</span>
          <select aria-label="Shift" className={field} value={current?.id ?? ""} onChange={(e) => setPicked(e.target.value)}>
            {[...shifts].reverse().map((s) => (
              <option key={s.id} value={s.id}>{shiftLabel(s)}{s.sample ? " (sample)" : ""}{hasWeighBack(s) ? "" : " · no weigh-back yet"}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">New shift</span>
          <input type="date" aria-label="New shift date" className={field} value={newDate} onChange={(e) => /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && setNewDate(e.target.value)} />
        </label>
        <Segmented label="New shift daypart" value={newPart} onChange={setNewPart} options={[{ value: "lunch", label: "Lunch" }, { value: "dinner", label: "Dinner" }]} />
        <button className={btn} onClick={add}>Add or open shift</button>
      </div>

      {current && t ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Metric label="Cost per guest (consumed)" value={t.totals.costPerGuest === null ? "n/a" : money2(t.totals.costPerGuest)} detail={t.totals.pulledCostPerGuest === null ? "Enter covers" : `${money2(t.totals.pulledCostPerGuest)} on meat pulled · expected ${money2(t.totals.guests > 0 ? t.totals.expectedCost / t.totals.guests : 0)}`} />
            <Metric label="Returned from the floor" value={pct1(t.totals.returnPct)} detail={`${lb1(t.totals.returnedLb)} lb as purchased · ${money0(t.totals.returnedCost)}`} tone={t.totals.returnPct !== null && t.totals.returnPct > 0.1 ? "warning" : undefined} />
            <Metric label="Weighted guests" value={t.totals.guests.toLocaleString("en-US", { maximumFractionDigits: 1 })} detail={`${t.totals.headcount} covers · ${money0(t.totals.sales)} food sales`} />
            <Metric label="Unweighted cost per head" value={t.totals.costPerHead === null ? "n/a" : money2(t.totals.costPerHead)} detail="Consumed $ ÷ every cover, for comparison" />
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h3 className="mb-2 text-base font-semibold">Covers this shift {current.sample ? <Badge tone="warning">sample</Badge> : null}</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {COVER_DEFS.map((d) => (
                <label key={d.id} className="block text-sm">
                  <span className="mb-1 block text-zinc-600 dark:text-zinc-400">{d.label}</span>
                  <NumInput label={`${d.label} covers this shift`} value={current.covers?.[d.id] ?? 0} onChange={(v) => setCover(d.id, v)} className={field} width="w-full" />
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Covers can also come from the POS (section 13). Each category&apos;s usage and salad bar weight is set with the cover menu in the nightly steak count section.</p>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <Table
              min="1080px"
              head={["Meat", "$ / lb", "Pulled lb (raw)", "Returned lb (cooked)", "Returned lb (raw)", "Consumed lb", "Consumed $", "g / guest", "$ / guest", "Returned"]}
              rows={MEATS.map((m, i) => {
                const r = t.rows[i];
                return [
                  <span className="font-semibold">{m.menuName}</span>,
                  money2(r.price),
                  <NumInput label={`${m.menuName} pulled lb`} value={r.pulledLb} onChange={(v) => setMeat("pulled", m.id, v)} width="w-20" />,
                  <NumInput label={`${m.menuName} returned cooked lb`} value={r.returnedCookedLb} onChange={(v) => setMeat("returned", m.id, v)} width="w-20" />,
                  lb1(r.returnedLb),
                  lb1(r.consumedLb),
                  money0(r.consumedCost),
                  r.gramsPerGuest === null ? "n/a" : Math.round(r.gramsPerGuest).toLocaleString("en-US"),
                  r.costPerGuest === null ? "n/a" : money2(r.costPerGuest),
                  r.returnPct === null ? "" : <span className={r.returnPct > 0.12 ? "font-semibold text-amber-700 dark:text-amber-400" : ""}>{pct1(r.returnPct)}</span>,
                ];
              })}
              foot={["Total", "", lb1(t.totals.pulledLb), "", lb1(t.totals.returnedLb), lb1(t.totals.consumedLb), money0(t.totals.consumedCost), t.totals.guests > 0 ? Math.round((t.totals.consumedLb * 453.592) / t.totals.guests).toLocaleString("en-US") : "n/a", t.totals.costPerGuest === null ? "n/a" : money2(t.totals.costPerGuest), pct1(t.totals.returnPct)]}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-2 text-xs text-zinc-500">
              <span>Returned raw lb = cooked lb ÷ the cut&apos;s yield from the order guide, capped at what was pulled. Priced at the order guide $/lb.</span>
              <button className={btnSm} onClick={() => { if (window.confirm(`Delete ${shiftLabel(current)}?`)) { update((st) => ({ ...st, rodizio: { ...st.rodizio, shifts: st.rodizio.shifts.filter((s) => s.id !== current.id) } })); setPicked(null); } }}>Delete this shift</button>
            </div>
          </div>
        </>
      ) : (
        <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">No shifts yet. Add tonight&apos;s shift above, or import covers from the POS.</p>
      )}
    </Section>
  );
}
