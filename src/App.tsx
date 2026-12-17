import { useState } from "react";
import OrderGuide from "./OrderGuide";
import Consumption from "./Consumption";
import Plan from "./Plan";
import Inventory, { monthView } from "./Inventory";
import History from "./History";
import BudgetSection from "./Budget";
import InvoiceReceiving from "./InvoiceReceiving";
import PriceAlerts from "./PriceAlerts";
import NightlyCard from "./NightlyCard";
import PrintSheet from "./PrintSheet";
import WeighBack from "./WeighBack";
import DaypartCost from "./DaypartCost";
import ButcherYield from "./ButcherYield";
import SaladBar from "./SaladBar";
import PrepForecast from "./PrepForecast";
import PosImport from "./PosImport";
import Locations from "./Locations";
import { usePersistentState, withoutSample } from "./storage";
import { btn, btnSm } from "./ui";
import { MEATS } from "./lib/meats";
import { sortMonths } from "./lib/calc";
import { currentAlerts, meatName } from "./lib/invoice";

const LABOR = "https://oregoncane.github.io/labor-tracker-demo/";
const FOOD = "https://oregoncane.github.io/food-cost-demo/";
const CLABOR = "https://oregoncane.github.io/churrasco-labor-tracker-demo/";
const NAV = [
  ["nightly", "Nightly steak count"],
  ["order-guide", "Order guide"],
  ["consumption", "Consumption"],
  ["plan", "Monthly plan"],
  ["invoice", "Invoices"],
  ["inventory", "Inventory"],
  ["history", "History"],
  ["budget", "Budget"],
  ["price-alerts", "Price alerts"],
  ["weigh-back", "Shift weigh-back"],
  ["daypart", "Cost by daypart"],
  ["yield", "Butcher yield"],
  ["salad-bar", "Salad bar"],
  ["prep", "Prep forecast"],
  ["pos", "POS import & export"],
  ["locations", "Locations"],
] as const;

export default function App() {
  const { state, update, failed, reset } = usePersistentState();
  const sorted = sortMonths(state.records);
  const [month, setMonth] = useState(() => sorted.filter((r) => r.inventory).pop()?.month ?? sorted.pop()?.month ?? new Date().toISOString().slice(0, 7));
  const hasSample = state.records.some((r) => r.sample);
  const { previous } = monthView(state.records, month, state.config.rodizioPrice);
  const ctx = { state, update };
  const { warnings } = currentAlerts(state.invoices, state.config, state.records, state.config.priceAlertPct);
  return (

    <>
      <div className="flex min-h-screen flex-col print:hidden">
        <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5">
              <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-7 w-7" />
              <span className="text-lg font-semibold tracking-tight">Churrasco Meat Cost</span>
            </div>
            <div className="flex items-center gap-3">
              <a href="#/count" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">Nightly count</a>
              <a href={CLABOR} className="hidden text-sm font-medium text-emerald-700 hover:underline sm:inline dark:text-emerald-400">Churrasco Labor demo &rarr;</a>
              <a href={LABOR} className="hidden text-sm font-medium text-emerald-700 hover:underline lg:inline dark:text-emerald-400">Labor Tracker demo &rarr;</a>
              <a href={FOOD} className="hidden text-sm font-medium text-emerald-700 hover:underline md:inline dark:text-emerald-400">Food Cost Tracker demo &rarr;</a>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-950 dark:text-amber-300">Live demo</span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
          <section className="mb-8 sm:mb-10">
            <h1 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-5xl">Know what your rodizio meat should cost, and what it did.</h1>
            <p className="mt-4 max-w-3xl text-base text-zinc-600 sm:text-lg dark:text-zinc-400">
              An order guide and inventory tool for a Brazilian steakhouse, focused on the {MEATS.length} meats of the rodizio. Set what share of the meat each guest eats and how much in total, enter the month&apos;s guest count, and get expected pounds, cases, cost, cost per guest and meat cost % of rodizio revenue. Then count the walk-in, post a meat invoice to update purchases and prices, compare actual usage with expected, and track it against your budget month after month. On the floor, weigh back what returns on the skewers each shift, see cost per guest by cut and daypart, track butcher yield by supplier, cost the salad bar on its own, and get tomorrow&apos;s thaw list.
            </p>
            <nav aria-label="Sections" className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
              {NAV.map(([id, label]) => (
                <a key={id} href={`#${id}`} className="text-emerald-700 hover:underline dark:text-emerald-400">{label} &darr;</a>
              ))}
            </nav>
          </section>

          <div className={`mb-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${hasSample ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200" : "border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"}`}>
            <p>
              {hasSample ? (
                <><strong>Sample data.</strong> The 12 months of guests, counts, budgets and invoices below are made up for a restaurant serving about 5,000 rodizio guests a month at $69.95. Starting prices are estimates from public sources; the sample invoices have already updated some of them.</>
              ) : (
                <>You are using <strong>your own data</strong>, saved in this browser only. Prices stay as estimates until you enter your own or post an invoice.</>
              )}
              {failed ? <span className="ml-2 font-semibold text-red-700 dark:text-red-400">This browser blocked saving, so your changes will be lost when you close the page. Export the history CSV.</span> : null}
            </p>
            <div className="flex gap-2">
              {hasSample && <button className={btn} onClick={() => update(withoutSample)}>Start with my own data</button>}
              <button className={btnSm} onClick={() => { if (window.confirm("Reset prices, yields, percentages and all months back to the sample?")) reset(); }}>Reset everything to the sample</button>
            </div>
          </div>


          {warnings.length > 0 && (
            <div role="status" className="mb-8 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <strong>Price alert.</strong> {warnings.length === 1 ? "One meat is" : `${warnings.length} meats are`} up {state.config.priceAlertPct}% or more from the previous invoice or the order-guide price:{" "}
              {warnings.map((w, i) => (
                <span key={w.meatId}>{i > 0 ? ", " : ""}{meatName(w.meatId)} ({(w.pctChange * 100).toFixed(1)}%)</span>
              ))}
              . <a href="#price-alerts" className="font-semibold underline">See Price alerts</a>.
            </div>
          )}

          <NightlyCard {...ctx} />
          <PriceAlerts {...ctx} />
          <OrderGuide {...ctx} />
          <Consumption {...ctx} />
          <Plan {...ctx} />
          <InvoiceReceiving {...ctx} />
          <Inventory {...ctx} month={month} setMonth={setMonth} />
          <History {...ctx} openMonth={setMonth} />
          <BudgetSection {...ctx} month={month} setMonth={setMonth} />
          <WeighBack {...ctx} />
          <DaypartCost {...ctx} />
          <ButcherYield {...ctx} />
          <SaladBar {...ctx} />
          <PrepForecast {...ctx} />
          <PosImport {...ctx} />
          <Locations {...ctx} />
        </main>

        <footer className="border-t border-zinc-200 py-5 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          <p>Everything runs in your browser. Numbers you enter are saved only in this browser&apos;s local storage; nothing is uploaded.</p>
          <p className="mt-1">
            Also try the{" "}
            <a href={CLABOR} className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">Churrasco Labor Tracker demo</a> (same restaurant), the{" "}
            <a href={LABOR} className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">Labor Tracker demo</a> and the{" "}
            <a href={FOOD} className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">Food Cost Tracker demo</a>.
          </p>
        </footer>
      </div>
      <PrintSheet month={month} previous={previous} />
    </>
  );
}
