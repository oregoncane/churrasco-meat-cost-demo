# Churrasco Meat Cost: Live Demo

Interactive demo of a food cost, inventory and ordering guide for a Brazilian steakhouse (churrascaria), focused on the 16 meats of the rodizio.

**Live demo:** https://oregoncane.github.io/churrasco-meat-cost-demo/

Companion demos: [Labor Tracker](https://oregoncane.github.io/labor-tracker-demo/) and [Food Cost Tracker](https://oregoncane.github.io/food-cost-demo/).

All starting data is **sample data** for a made-up restaurant (about 5,000 rodizio guests a month at $69.95), and all prices are **estimates** from public sources, not invoices. Everything runs in your browser. Numbers you enter are saved only in your browser's localStorage; nothing is uploaded.

## What it does

1. **Order guide**: for each menu meat, the name a broadline or meat purveyor uses, the IMPS/NAMP number, pack and case, grade, an editable $/lb, yield % and case weight.
2. **Consumption**: the % of total meat each rodizio guest eats per cut (must sum to 100%) and total cooked oz per guest, or oz per guest typed directly. Yield turns cooked ounces into raw pounds per guest.
3. **Monthly plan**: enter the month's guest count to get expected pounds, cases, cost, cost per guest, meat cost % of rodizio revenue, and an order suggestion (par days or typed par, minus on hand, rounded up to cases).
4. **Monthly inventory**: download a count sheet (CSV or printable), upload the filled sheet or type counts; actual usage = beginning + purchases - ending; variance in lb, $ and % against expected with overage flags and actual oz per guest.
5. **History**: months stored in localStorage; charts of guests, cost per guest and meat cost %; update the % defaults from the mix guests actually ate; export and import history as CSV.
6. **Budget vs actual**: budget as $, % of revenue or $ per guest, compared with expected and actual, per meat and in total.

The research behind the names, IMPS numbers, yields and prices (with sources) is in [`docs/order-guide-research.md`](docs/order-guide-research.md).

## CSV format

The count sheet, the history export and the import all use one long format, one row per month and meat:

`month, guests, rodizio_price, meat_id, meat, order_guide_name, beginning_lb, purchases_lb, purchases_cost, ending_lb, budget_type, budget_value`

`month` is `YYYY-MM`. Meats can be matched by `meat_id` or name. `purchases_cost` is optional (when given, the month is priced at what you paid). `budget_type` is `pct`, `dollars` or `perGuest`.

## Run locally

```bash
npm install
npm run dev
npm test        # calculations, CSV round trips and UI smoke tests
```

Built with Vite, React, TypeScript, and Tailwind CSS. Deploy with `./scripts/deploy.sh`, which builds and publishes `dist/` to the `gh-pages` branch that GitHub Pages serves.
