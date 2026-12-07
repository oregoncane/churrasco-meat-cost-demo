/** Editable cover (menu category) prices and usage factors, used on the main page and the count page. */
import { COVER_DEFS, type CoverId, type CoverMenu } from "./lib/covers";
import type { Config } from "./lib/calc";
import { field } from "./ui";

const money2 = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function CoverMenuEditor({ config, onChange, compact }: { config: Config; onChange: (menu: CoverMenu, rodizioPrice?: number) => void; compact?: boolean }) {
  const menu = config.coverMenu;
  const set = (id: CoverId, patch: Partial<CoverMenu[CoverId]>) => {
    const next = { ...menu, [id]: { ...menu[id], ...patch } };
    onChange(next, id === "rodizio" && patch.price != null ? patch.price : undefined);
  };
  const num = (s: string, fallback: number) => {
    const n = Number(s.replace(/[$,\s]/g, ""));
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  return (
    <div>
      {!compact && <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">These prices and usage factors are the defaults for the nightly count. Child rodizio defaults to half the rodizio price, rounded to cents ($34.98 when rodizio is $69.95). Light picanha&apos;s 9 oz is a cooked (served) portion, converted to raw lb through the picanha yield. Light lamb sales count in food sales; lamb usage is outside the steak count. Half-price rodizio (birthday or promo) pays half but eats the full mix, so it counts as a full guest for meat. The salad bar column weights each cover for salad bar cost per guest (100% = a full guest).</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="text-left text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              <th className="py-1 pr-2">Category</th>
              <th className="py-1 pr-2 text-right">Price</th>
              <th className="py-1 pr-2 text-right">Usage</th>
              {!compact && <th className="py-1 text-right">Salad bar</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {COVER_DEFS.map((d) => {
              const s = menu[d.id];
              return (
                <tr key={d.id}>
                  <td className="py-2 pr-2">
                    <div className="font-medium">{d.label}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">{d.hint}</div>
                  </td>
                  <td className="py-2 pr-2 text-right">
                    <label>
                      <span className="sr-only">{d.label} price</span>
                      <input
                        inputMode="decimal"
                        aria-label={`${d.label} price`}
                        className={`${field} w-24 text-right tabular-nums`}
                        defaultValue={s.price.toFixed(2)}
                        key={`${d.id}-p-${s.price}`}
                        onBlur={(e) => set(d.id, { price: Math.round(num(e.target.value, s.price) * 100) / 100 })}
                      />
                    </label>
                  </td>
                  <td className="py-2 text-right">
                    {d.kind === "mix" ? (
                      <label className="inline-flex items-center gap-1">
                        <input
                          inputMode="decimal"
                          aria-label={`${d.label} usage percent`}
                          className={`${field} w-20 text-right tabular-nums`}
                          defaultValue={(s.factor * 100).toFixed(0)}
                          key={`${d.id}-f-${s.factor}`}
                          onBlur={(e) => set(d.id, { factor: Math.round(num(e.target.value, s.factor * 100) * 10) / 1000 })}
                        />
                        <span className="text-xs text-zinc-500">%</span>
                      </label>
                    ) : (
                      <label className="inline-flex items-center gap-1">
                        <input
                          inputMode="decimal"
                          aria-label={`${d.label} cooked ounces`}
                          className={`${field} w-20 text-right tabular-nums`}
                          defaultValue={String(s.cookedOz)}
                          key={`${d.id}-o-${s.cookedOz}`}
                          onBlur={(e) => set(d.id, { cookedOz: Math.round(num(e.target.value, s.cookedOz) * 10) / 10 })}
                        />
                        <span className="text-xs text-zinc-500">oz</span>
                      </label>
                    )}
                  </td>
                  {!compact && (
                    <td className="py-2 text-right">
                      <label className="inline-flex items-center gap-1">
                        <input
                          inputMode="decimal"
                          aria-label={`${d.label} salad bar weight percent`}
                          className={`${field} w-20 text-right tabular-nums`}
                          defaultValue={(s.salad * 100).toFixed(0)}
                          key={`${d.id}-s-${s.salad}`}
                          onBlur={(e) => set(d.id, { salad: Math.round(num(e.target.value, s.salad * 100) * 10) / 1000 })}
                        />
                        <span className="text-xs text-zinc-500">%</span>
                      </label>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">A full rodizio is {money2(menu.rodizio.price)} and 100% of the steak mix. Child rodizio is {money2(menu.child.price)} and {Math.round(menu.child.factor * 100)}% usage. Comp child is free at {Math.round(menu.comp.factor * 100)}% usage. Half-price rodizio is {money2(menu.halfPrice.price)} at {Math.round(menu.halfPrice.factor * 100)}% usage.</p>
    </div>
  );
}
