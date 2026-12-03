import { MEATS } from "./lib/meats";
import { currentAlerts, meatName, priceHistory } from "./lib/invoice";
import { Badge, NumInput, Section, Sparkline, Table, money2, signedMoney0, signedPct1 } from "./ui";
import type { Ctx } from "./sections";

const meatsWith = (hist: Record<string, unknown[]>) => MEATS.map((m) => m.id).filter((id) => (hist[id]?.length ?? 0) > 0);

export default function PriceAlerts({ state, update }: Ctx) {
  const { config, records, invoices } = state;
  const { warnings, notes } = currentAlerts(invoices, config, records, config.priceAlertPct);
  const hist = priceHistory(invoices);
  const setThreshold = (v: number) => update((s) => ({ ...s, config: { ...s.config, priceAlertPct: v } }));
  return (
    <Section
      id="price-alerts"
      title="Price alerts"
      intro={
        <>
          When a posted invoice raises a meat&apos;s $/lb by {config.priceAlertPct}% or more from the previous invoice (or from the order-guide price if there is no history), it is flagged here and on the order guide. Decreases are listed but not warned. The monthly impact is expected pounds for a typical month times the price difference. Change the threshold if 5% is not the right cut for your house.
        </>
      }
      aside={
        <label className="flex items-center gap-2 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">Warn at</span>
          <NumInput label="Price increase warning threshold percent" value={config.priceAlertPct} onChange={setThreshold} min={0} max={100} width="w-16" />
          <span className="text-zinc-600 dark:text-zinc-400">%</span>
        </label>
      }
    >
      {invoices.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 p-6 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
          Post an invoice to watch for price increases. You can start with the sample invoice in{" "}
          <a href="#invoice" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">Receive an invoice</a>.
        </p>
      ) : warnings.length === 0 ? (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          No meats are up {config.priceAlertPct}% or more from the previous invoice or the order-guide price.
        </p>
      ) : (
        <div className="rounded-2xl border border-amber-200 bg-white p-2 shadow-sm sm:p-3 dark:border-amber-900 dark:bg-zinc-900">
          <Table
            min="720px"
            head={["Meat", "Old $/lb", "New $/lb", "% change", "Compared to", "Monthly impact"]}
            rows={warnings.map((w) => [
              <span className="font-semibold">{meatName(w.meatId)}</span>,
              money2(w.oldPrice),
              money2(w.newPrice),
              <Badge tone="danger">{signedPct1(w.pctChange)}</Badge>,
              w.vs === "invoice" ? "Last invoice" : "Order guide",
              signedMoney0(w.monthlyImpact),
            ])}
          />
        </div>
      )}
      {notes.length > 0 && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Also down (not a warning):{" "}
          {notes.map((n, i) => (
            <span key={n.meatId}>
              {i > 0 ? " · " : ""}
              {meatName(n.meatId)} {signedPct1(n.pctChange)} ({money2(n.oldPrice)} → {money2(n.newPrice)})
            </span>
          ))}
          .
        </p>
      )}
      {Object.keys(hist).length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {meatsWith(hist).map((id) => {
            const pts = hist[id];
            const last = pts[pts.length - 1];
            const flagged = warnings.some((w) => w.meatId === id);
            return (
              <div key={id} className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 px-3 py-2 dark:border-zinc-800">
                <div>
                  <div className="text-sm font-semibold">{meatName(id)}{flagged ? <span className="ml-1"><Badge tone="danger">up</Badge></span> : null}</div>
                  <div className="text-xs text-zinc-500">{money2(last.pricePerLb)}/lb · {pts.length} {pts.length === 1 ? "invoice" : "invoices"}</div>
                </div>
                <Sparkline values={pts.map((p) => p.pricePerLb)} label={`${meatName(id)} price trend`} />
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

