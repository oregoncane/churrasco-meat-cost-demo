# Churrasco Meat Cost: Live Demo

Interactive demo of a food cost, inventory and ordering guide for a Brazilian steakhouse (churrascaria), focused on the 16 meats of the rodizio.

**Live demo:** https://oregoncane.github.io/churrasco-meat-cost-demo/

Companion demos: [Churrasco Labor Tracker](https://oregoncane.github.io/churrasco-labor-tracker-demo/) (same restaurant), [Labor Tracker](https://oregoncane.github.io/labor-tracker-demo/) and [Food Cost Tracker](https://oregoncane.github.io/food-cost-demo/).

All starting data is **sample data** for a made-up restaurant (about 5,000 rodizio guests a month at $69.95), and all prices are **estimates** from public sources, not invoices. Everything runs in your browser. Numbers you enter are saved only in your browser's localStorage; nothing is uploaded.

## What it does

1. **Order guide**: for each menu meat, the name a broadline or meat purveyor uses, the IMPS/NAMP number, pack and case, grade, an editable $/lb, yield % and case weight.
2. **Consumption**: the % of total meat each rodizio guest eats per cut (must sum to 100%) and total cooked oz per guest, or oz per guest typed directly. Yield turns cooked ounces into raw pounds per guest.
3. **Monthly plan**: enter the month's guest count to get expected pounds, cases, cost, cost per guest, meat cost % of rodizio revenue, and an order suggestion (par days or typed par, minus on hand, rounded up to cases).
4. **Receive an invoice**: load a sample meat purveyor invoice or upload a CSV (template included; if the columns aren't recognized you can map them). Lines are matched by IMPS code, order-guide name or a saved alias; cases convert to pounds from catch weight, pack size or the order-guide case weight. Review, then post: pounds are added to that month's purchases and each meat's $/lb is updated (a weighted average if the same meat is on more than one line). The invoice is logged and included in the history export. Photos and PDFs are not read in this demo — that is a feature of the full product.
5. **Price alerts**: when a posted invoice raises a meat's $/lb by 5% or more (threshold is editable) from the previous invoice, or from the order-guide price if there is no history, a warning appears in the review step, on the order guide and in a Price alerts list with the monthly $ impact at expected usage. Decreases are noted, not warned. Each meat also has a price-history table and sparkline.
6. **Monthly inventory**: download a count sheet (CSV or printable), upload the filled sheet or type counts; actual usage = beginning + purchases - ending; variance in lb, $ and % against expected with overage flags and actual oz per guest. Posted invoices feed the purchases column.
7. **History**: months stored in localStorage; charts of guests, cost per guest and meat cost %; price history from invoices; update the % defaults from the mix guests actually ate; export and import history as CSV (including invoices and aliases).
8. **Budget vs actual**: budget as $, % of revenue or $ per guest, compared with expected and actual, per meat and in total.

9. **Nightly steak count** (`#/count`): an end-of-night count built for a phone. One row per steak (picanha, filet mignon, beef ancho, fraldinha and top sirloin butt) with a big lb box, or pieces × average weight, raw or cooked weight, a "same as last" button, yesterday's count for reference and deliveries received that day pulled from posted invoices (plus a manual add). Enter **covers by menu category** (not a single food-sales box), tap **Save the night**.
   - **Covers:** rodizio at $69.95 (100% of the steak mix), child rodizio at half that price rounded to cents ($34.98) and 60% usage, comp child at $0 and 30% usage, light picanha at $46.95 and 9 oz cooked picanha only (converted to raw lb through the picanha yield), and light lamb at $45.95 and 9 oz cooked lamb. Food sales = sum(count × price). Meat-equivalent guests = sum(count × usage factor), used for expected usage, oz/guest and cost/guest. Light lamb sales count in food sales; lamb usage is outside the steak count (leg of lamb and lamb chops are not a steak line). Prices and usage factors are editable in **Cover prices & usage** on the main page and from the count page; these are the defaults.
   - **Top sirloin butt** is one line covering alcatra, carne com alho and parmesan beef, which are all cut from the same butt and are posted to alcatra on the invoices. Its expected use is the three together. Beef ribs are an optional switch (off by default: not a steak, and the 38% yield skews steak totals).
   - Used lb = last count + received + manual − tonight, priced at the current $/lb. Oz per guest is cooked weight (used lb × yield ÷ meat-equivalent guests) against expected usage built from the cover mix, flagged beyond ±5%. A missing night is spread evenly over the days since the last count and marked as an estimate; a steak with no count, or more left than was on hand, is flagged and left out of the totals.
10. **Daily steak summary** (`#/night/<data>`): opens after saving. Shows the cover mix (counts and sales per category), a per-steak table, daily steak cost, % of food sales, cost per guest and variance vs expected, then week to date (weeks start Monday) and month to date with lb per guest, the steaks' share of the meat budget and a daily trend. The whole summary is encoded in the link (lz-string), so **Copy link**, **Share** and **Print / Save as PDF** work on static hosting. Manager notes travel in the link too. Older links that only had a guest count and food sales still open.

Nightly counts are stored in localStorage and included in the history export/import (`# nightly` section). The demo ships with three weeks of **sample** nights tied to the sample invoices and prices; "Remove sample data" clears them.

The research behind the names, IMPS numbers, yields and prices (with sources) is in [`docs/order-guide-research.md`](docs/order-guide-research.md).

## CSV format

The count sheet, the history export and the import all use one long format, one row per month and meat:

`month, guests, rodizio_price, meat_id, meat, order_guide_name, beginning_lb, purchases_lb, purchases_cost, ending_lb, budget_type, budget_value`

`month` is `YYYY-MM`. Meats can be matched by `meat_id` or name. `purchases_cost` is optional (when given, the month is priced at what you paid). `budget_type` is `pct`, `dollars` or `perGuest`. The history export also appends `# invoices`, `# aliases`, `# nightly` and `# settings` sections so posted invoices and the price-alert threshold round-trip.

## Run locally

```bash
npm install
npm run dev
npm test        # calculations, CSV round trips and UI smoke tests
```

Built with Vite, React, TypeScript, and Tailwind CSS. Deploy with `./scripts/deploy.sh`, which builds and publishes `dist/` to the `gh-pages` branch that GitHub Pages serves.
