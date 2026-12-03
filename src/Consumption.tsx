import { MEATS, DEFAULT_COOKED_OZ } from "./lib/meats";
import { cookedOzPerGuest, directToMix, expectedUsage, mixIsValid, mixToDirect, mixTotal, normalizeMix, rawLbPerGuest, sum, type ConsumptionMode } from "./lib/calc";
import { Badge, btnSm, field, lb1, money2, NumInput, Section, Segmented, Table } from "./ui";
import type { Ctx } from "./sections";

export default function Consumption({ state, update }: Ctx) {
  const { config } = state;
  const oz = cookedOzPerGuest(config);
  const exp = expectedUsage(config, 1);
  const valid = mixIsValid(config);
  const total = mixTotal(config);
  const setCfg = (patch: Partial<typeof config>) => update((s) => ({ ...s, config: { ...s.config, ...patch } }));
  const switchMode = (mode: ConsumptionMode) => {
    if (mode === config.mode) return;
    if (mode === "direct") setCfg({ mode, directOz: mixToDirect(config) });
    else setCfg({ mode, ...directToMix(config) });
  };
  return (
    <Section
      id="consumption"
      title="2. What each rodizio guest eats"
      intro={
        <>
          Set what share of the meat a guest eats is each cut (the shares must add up to 100%) and how many cooked ounces a guest eats in total. Yield turns that into raw pounds to buy per guest. Or switch to typing ounces per guest for each meat.
        </>
      }
      aside={<Segmented label="Entry mode" value={config.mode} onChange={switchMode} options={[{ value: "mix", label: "% of total" }, { value: "direct", label: "Oz per guest" }]} />}
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
          <Table
            min="760px"
            head={["Meat", config.mode === "mix" ? "% of total meat" : "Cooked oz / guest", config.mode === "mix" ? "Cooked oz / guest" : "% of total", "Yield", "Raw lb / guest", "Raw oz / guest", "Cost / guest"]}
            rows={MEATS.map((m, i) => {
              const e = exp.rows[i];
              const share = sum(Object.values(oz)) > 0 ? (oz[m.id] / sum(Object.values(oz))) * 100 : 0;
              return [
                <span className="font-semibold">{m.menuName}</span>,
                config.mode === "mix" ? (
                  <NumInput label={`${m.menuName} percent of total meat`} value={config.mix[m.id]} onChange={(v) => setCfg({ mix: { ...config.mix, [m.id]: v } })} max={100} width="w-20" />
                ) : (
                  <NumInput label={`${m.menuName} cooked ounces per guest`} value={config.directOz[m.id]} onChange={(v) => setCfg({ directOz: { ...config.directOz, [m.id]: v } })} width="w-20" />
                ),
                config.mode === "mix" ? oz[m.id].toFixed(2) : share.toFixed(1) + "%",
                config.yields[m.id] + "%",
                rawLbPerGuest(oz[m.id], config.yields[m.id]).toFixed(3),
                (rawLbPerGuest(oz[m.id], config.yields[m.id]) * 16).toFixed(2),
                money2(e.costPerGuest),
              ];
            })}
            foot={[
              "Total",
              config.mode === "mix" ? <span>{total.toFixed(1)}% {valid ? <Badge tone="success">adds to 100</Badge> : <Badge tone="danger">must be 100</Badge>}</span> : sum(Object.values(oz)).toFixed(2),
              config.mode === "mix" ? sum(Object.values(oz)).toFixed(2) : "100%",
              "",
              exp.totals.rawLbPerGuest.toFixed(3),
              (exp.totals.rawLbPerGuest * 16).toFixed(2),
              money2(exp.totals.costPerGuest),
            ]}
          />
          {config.mode === "mix" && !valid ? (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
              The shares add up to {total.toFixed(1)}%, not 100%. The results below scale them to 100% until you fix it.
              <button className={btnSm} onClick={() => setCfg({ mix: normalizeMix(config.mix) })}>Scale to 100%</button>
            </div>
          ) : null}
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <label className="block text-sm font-semibold" htmlFor="total-oz">Total cooked oz per guest</label>
            <div className="mt-2 flex items-center gap-2">
              {config.mode === "mix" ? (
                <NumInput label="Total cooked ounces per guest" value={config.totalOz} onChange={(v) => setCfg({ totalOz: v })} width="w-24" className={`${field} text-right`} />
              ) : (
                <span className="w-24 rounded-lg border border-zinc-200 px-3 py-2 text-right text-sm tabular-nums dark:border-zinc-700" aria-label="Total cooked ounces per guest">{sum(Object.values(oz)).toFixed(1)}</span>
              )}
              <span className="text-sm text-zinc-600 dark:text-zinc-400">oz = {((config.mode === "mix" ? config.totalOz : sum(Object.values(oz))) / 16).toFixed(2)} lb</span>
            </div>
            {config.mode === "direct" ? <p className="mt-1 text-xs text-zinc-500">In oz-per-guest mode the total is the sum of the rows.</p> : null}
            <button className={`${btnSm} mt-2`} disabled={config.mode !== "mix"} onClick={() => setCfg({ totalOz: DEFAULT_COOKED_OZ })}>Reset to {DEFAULT_COOKED_OZ} oz</button>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h3 className="font-semibold">How much do guests really eat?</h3>
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">
              The common claim of 1 to 1.5 lb of cooked meat per rodizio guest is on the high side for an average guest. The sources found point to about <strong>12 to 16 oz</strong> for an average guest and 18 to 22 oz for a hearty one. A Brazilian rodizio cost study measured 0.70 kg raw, 0.47 kg cooked (about 16.5 oz) per person. The default here is {DEFAULT_COOKED_OZ} oz. Your monthly counts will show your real number.
            </p>
          </div>
        </div>
      </div>
    </Section>
  );
}
