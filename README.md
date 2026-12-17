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

11. **Shift weigh-back** (section 8): for each lunch or dinner shift, the raw (as-purchased) lb of every meat pulled to the grill and the cooked lb that came back to the kitchen on the skewers. Returned meat is turned back into as-purchased lb through the cut's yield (capped at what was pulled), so **consumed = pulled − returned**, and cost per guest is based on what guests actually ate. Also shows cost on meat pulled, % and $ returned, grams per guest by cut, and an unweighted cost per head for comparison. Covers per shift can be typed or imported from the POS.
12. **Cost per guest by cut and daypart** (section 9): consumed cost per weighted guest for weekday lunch, weekday dinner, weekend lunch and weekend dinner (Saturday and Sunday are the weekend), per cut and in total, over 7, 14 or 28 days. The target is what the consumption setup expects for the covers actually served (light picanha plates raise the picanha target, light lamb plates the leg of lamb target), or a typed target per full rodizio guest that scales every cut. Anything more than the tolerance (5% by default) over target is flagged and listed, with a daily trend against the target line.
13. **Butcher yield by cut and supplier** (section 10): log raw, trim and cooked lb per test, cut, supplier and date. Yield % (cooked ÷ raw, the same definition as the order-guide yield) and trim % by cut, a trend sparkline, and a per-supplier comparison. A cut is flagged when its last three tests, overall or from any one supplier, average more than 3 points (editable) under target. One click puts a measured yield into the order guide, which flows into expected usage, the plan, the nightly count and the prep forecast.
14. **Salad bar cost center** (section 11): weekly beginning inventory + purchases (produce; cheese & charcuterie; hot sides; pão de queijo & bread; other) − ending inventory, per weighted salad bar guest from that week's shift covers, against a target ($3.40 by default) with a weekly chart.
15. **Prep and thaw forecast** (section 12): for a service date (tomorrow by default), lunch and dinner covers are the average of the same weekday over the last four weeks; lb per weighted guest per cut comes from the last 28 days of weigh-backs (consumed, not pulled), or from the consumption setup when a cut has no weigh-back. Adds a buffer (10% by default) and shows lb to thaw and season, cases, thaw time (beef and lamb 2 days, pork, chicken and linguiça 1 day, shrimp same day) and the date to pull it from the freezer. Prep sheet CSV.
16. **POS covers import and accounting export** (section 13): see the CSV formats below.
17. **Location comparison** (section 14): ranks this location against three made-up sample locations on consumed meat cost per weighted guest, measured yield vs target, returned meat % and salad bar cost per guest (last 28 days).

**Cover weighting.** The cover menu (in the nightly steak count section) already weighted child rodizio (60% of the steak mix) and comp child (30%) and light plates; it now also has **half-price rodizio** (birthday or promo: half the price, the full steak mix) and a **salad bar weight** per category (100% = a full guest; child and comp 50% by default). All weights are editable. Weighted guests are used for every cost per guest; the weigh-back also counts light lamb plates at 9 / 16 oz because leg of lamb is on the skewers.

The shift weigh-backs, yield tests, salad bar weeks and their settings are saved in localStorage with everything else. The sample has lunch and dinner weigh-backs for every sample night (the nightly covers split into lunch and dinner), ten weeks of yield tests from two suppliers (one supplier's picanha slipping for the last three weeks), and salad bar weeks (the latest one over target). "Start with my own data" clears them too.

Nightly counts are stored in localStorage and included in the history export/import (`# nightly` section). The demo ships with three weeks of **sample** nights tied to the sample invoices and prices; "Remove sample data" clears them.

The research behind the names, IMPS numbers, yields and prices (with sources) is in [`docs/order-guide-research.md`](docs/order-guide-research.md).

## CSV format

The count sheet, the history export and the import all use one long format, one row per month and meat:

`month, guests, rodizio_price, meat_id, meat, order_guide_name, beginning_lb, purchases_lb, purchases_cost, ending_lb, budget_type, budget_value`

`month` is `YYYY-MM`. Meats can be matched by `meat_id` or name. `purchases_cost` is optional (when given, the month is priced at what you paid). `budget_type` is `pct`, `dollars` or `perGuest`. The history export also appends `# invoices`, `# aliases`, `# nightly` and `# settings` sections so posted invoices and the price-alert threshold round-trip.

### POS covers import (Toast, Aloha or any CSV)

Two shapes are read. **Item level** (Toast *Item Selection Details*, an Aloha *PMIX* by day, or any export with one row per item sold):

| Field | Toast | Aloha | Also accepted |
| --- | --- | --- | --- |
| Date | Order Date (or Business Date) | DOB / Business Date | date, opened, sent date |
| Daypart | Service (Lunch / Dinner) | Day Part / Meal Period | daypart, period, shift; or a time, before 4 pm = lunch |
| Item | Menu Item | Item Name | item, product, description |
| Quantity | Qty | Quantity / Qty Sold | count, covers, guests |
| Net sales (optional) | Net Price | Net Sales | net amount, sales, amount |
| Void (optional) | Void? | Void | voided (true / yes rows are skipped) |

Headers are matched without case or punctuation. Item names are matched to cover categories by keyword (rodizio / churrasco, child / kid, comp, half / birthday, light picanha, light lamb); anything else (drinks, desserts) is left out unless you pick a category, and your picks are remembered. Dates can be `YYYY-MM-DD`, `M/D/YYYY` or `M/D/YY h:mm AM`. With no daypart or time, rows count as dinner (with a warning). These are the standard Toast and Aloha column names; a POS set up differently may label them otherwise.

**One row per shift** (the covers template): `date, daypart, rodizio, child, comp, half_price, light_picanha, light_lamb`.

Imported covers replace the covers on the matching shift (same date and daypart) and keep its weigh-back; new shifts are added.

### Exports for MarginEdge / Restaurant365

- **Daily cost summary**: `date, location, cost_center, account, description, amount, covers, weighted_guests, cost_per_guest`. One row per day for meat consumed (`Food Cost - Meat`) and meat returned (`Food Cost - Meat Waste`), one row per week for the salad bar (`Food Cost - Salad Bar`, dated the Sunday the week ends). Map `account` to your GL account and `amount` to the debit in a journal-entry or other-cost import.
- **Shift detail by cut**: `date, location, daypart, day_type, meat_id, meat, order_guide_name, pulled_lb, returned_cooked_lb, returned_lb, consumed_lb, price_per_lb, consumed_cost, returned_cost, covers, weighted_guests, cost_per_guest`.

These are plain CSVs with stable column names, not a vendor-certified import format; map them once in the accounting system's import template.

## Run locally

```bash
npm install
npm run dev
npm test        # calculations, CSV round trips, POS import/export and UI smoke tests
```

Built with Vite, React, TypeScript, and Tailwind CSS. Deploy with `./scripts/deploy.sh`, which builds and publishes `dist/` to the `gh-pages` branch that GitHub Pages serves.
