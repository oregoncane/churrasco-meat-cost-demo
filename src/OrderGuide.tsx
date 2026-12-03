import { MEATS } from "./lib/meats";
import { defaultConfig } from "./lib/calc";
import { toCsv } from "./lib/csv";
import { currentAlerts, priceHistory } from "./lib/invoice";
import { Badge, btnSm, cellInput, download, money2, NumInput, Section, Sparkline, Table } from "./ui";
import type { Ctx } from "./sections";

export default function OrderGuide({ state, update }: Ctx) {
  const { config, invoices, records } = state;
  const { warnings } = currentAlerts(invoices, config, records, config.priceAlertPct);
  const hist = priceHistory(invoices);
  const warnBy = Object.fromEntries(warnings.map((w) => [w.meatId, w]));
  const set = (key: "prices" | "yields" | "caseLbs", id: string, v: number) => update((s) => ({ ...s, config: { ...s.config, [key]: { ...s.config[key], [id]: v } } }));
  const reset = () =>
    update((s) => {
      const d = defaultConfig();
      return { ...s, config: { ...s.config, prices: d.prices, yields: d.yields, caseLbs: d.caseLbs } };
    });
  const exportCsv = () =>
    download(
      "churrascaria-order-guide.csv",
      toCsv([
        ["menu_name", "order_guide_name", "imps", "pack", "grade", "price_per_lb", "yield_pct", "case_lb", "alternatives"],
        ...MEATS.map((m) => [m.menuName, m.orderGuideName, m.imps, m.pack, m.grade, config.prices[m.id], config.yields[m.id], config.caseLbs[m.id], m.alternatives]),
      ]),
    );
  return (
    <Section
      id="order-guide"
      title="1. Order guide"
      intro={
        <>
          What a broadline or meat purveyor calls each rodizio meat, with the IMPS/NAMP number where one applies. <strong>Prices start as estimates</strong> from public USDA wholesale reports (FOB plant) and online listings. Post an invoice to update $/lb, or type your own. A badge appears when the latest invoice is up {config.priceAlertPct}% or more. Yield is the edible cooked weight you can serve per pound you buy, after trim, bone and cooking loss.
        </>
      }
      aside={
        <div className="flex gap-2">
          <button className={btnSm} onClick={exportCsv}>Download CSV</button>
          <button className={btnSm} onClick={reset}>Reset prices and yields</button>
        </div>
      }
    >
      <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <Table
          min="1100px"
          align={["l", "l", "l", "l", "l", "r", "r", "r"]}
          head={["Menu name", "Order guide name", "IMPS", "Pack", "Grade", "$/lb (edit)", "Yield % (edit)", "Case lb (edit)"]}
          rows={MEATS.map((m) => [
            <div>
              <div className="font-semibold">{m.menuName}</div>
              <div className="text-xs font-normal text-zinc-500">{m.english}</div>
            </div>,
            <details>
              <summary className="cursor-pointer">{m.orderGuideName}</summary>
              <div className="mt-1 max-w-sm text-xs text-zinc-600 dark:text-zinc-400">
                <p><strong>Alternatives:</strong> {m.alternatives}</p>
                <p className="mt-1"><strong>Price basis:</strong> {m.priceBasis}</p>
              </div>
            </details>,
            m.imps ? <span className="font-mono font-semibold">{m.imps}</span> : <span className="text-zinc-400">none</span>,
            <span className="text-xs">{m.pack}</span>,
            <span className="text-xs">{m.grade}</span>,
            <div>
              <NumInput label={`${m.menuName} price per lb`} value={config.prices[m.id]} onChange={(v) => set("prices", m.id, v)} className={cellInput} width="w-24" />
              <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-zinc-500">
                <span>est. {money2(m.priceLow)}&ndash;{money2(m.priceHigh)}</span>
                {warnBy[m.id] ? <Badge tone="danger">up {((warnBy[m.id].pctChange) * 100).toFixed(1)}%</Badge> : null}
                {hist[m.id]?.length ? <Sparkline values={hist[m.id].map((p) => p.pricePerLb)} label={`${m.menuName} price trend`} width={56} height={18} /> : null}
              </div>
            </div>,
            <div>
              <NumInput label={`${m.menuName} yield percent`} value={config.yields[m.id]} onChange={(v) => set("yields", m.id, v)} min={1} max={100} width="w-20" />
              <div className="mt-0.5 text-[11px] text-zinc-500">default {m.yieldPct}%</div>
            </div>,
            <NumInput label={`${m.menuName} case weight lb`} value={config.caseLbs[m.id]} onChange={(v) => set("caseLbs", m.id, v)} min={1} width="w-20" />,
          ])}
        />
      </div>
      <p className="text-xs text-zinc-500">
        Picanha has no USDA price print, so its estimate is the least certain; ask your rep for the 184D price. Case weights are typical and vary by distributor and brand. Full sources and notes are in the repo&apos;s research doc.
      </p>
    </Section>
  );
}
