# Restocking Feature — Design

**Date:** 2026-12-08
**Status:** Awaiting approval

## Intent & why

Give factory operators a budget-driven way to decide what to restock. They set
an available budget; the app recommends which forecasted items to replenish
(covering the biggest demand shortfalls first) without exceeding that budget;
they submit the result as an order that then shows up alongside existing orders.

## Goals

- New **Restocking** tab with a budget slider.
- Budget-aware recommendations drawn from the demand forecast, filling the
  largest demand gaps first.
- A **Place Order** button that submits the recommended basket as an order.
- Submitted orders appear in the **Orders** tab under a new **Submitted Orders**
  section, each showing its delivery lead time.

## Non-goals / anti-goals

- No real supplier integration, payment, or inventory decrement.
- Not touching the 250 historical orders or their table.
- No authentication/authorization changes.
- Not building a backend order-persistence API (explicitly deferred — see Approaches).

## Constraints found in the codebase

- **Demand forecast has no cost data**, and only 1 of 9 demand SKUs exists in
  inventory — so budget math needs a new price source.
- **No backend write path for orders** — `orders.json` is read-only, loaded once
  into memory; there is no POST endpoint.
- App conventions: Composition API, cross-view state via composables
  (`useFilters`), i18n via `useI18n` with `t()` keys and `currencySymbol`,
  routes registered in `main.js`, nav in `App.vue`.

## Approaches (decided with the user)

1. **Persistence — Frontend state + localStorage** *(chosen)*. A
   `useSubmittedOrders` composable holds a `ref` persisted to localStorage; both
   Restocking and Orders read it. No backend work; survives reload.
   *Rejected:* backend POST endpoint (resets on restart, more code).
2. **Recommendation — Fill biggest demand gaps first** *(chosen)*. For each
   forecast item, `gap = max(forecasted_demand − current_demand, 0)`; candidate
   cost = `gap × unit_cost`. Sort candidates by gap descending; greedily add each
   whole item whose cost fits the remaining budget until budget is exhausted.
   *Rejected:* trend-first, highest-forecast-first.
3. **Pricing — Add unit costs to demand data** *(chosen)*. Add `unit_cost` to
   each entry in `demand_forecasts.json` and to the `DemandForecast` Pydantic
   model. *Rejected:* hardcoded frontend cost map.

## The build

### Backend (minimal)
- `server/data/demand_forecasts.json`: add a realistic `unit_cost` to each of the
  9 items.
- `server/main.py`: add `unit_cost: float` to the `DemandForecast` model.
- No new endpoints. `/api/demand` now returns the cost.

### Frontend
- **`composables/useSubmittedOrders.js`** (new): module-level `ref` of submitted
  orders, hydrated from and written to `localStorage` (key `submitted-orders`).
  Exposes `submittedOrders` and `addSubmittedOrder(order)`.
- **`views/Restocking.vue`** (new):
  - Loads `/api/demand` via `api.getDemandForecasts()`.
  - Budget slider (range input) — 0 to a sensible max (e.g. total cost to fully
    close every gap, rounded up), default mid-range; shows the chosen amount.
  - Computed recommendation list using the greedy gap-fill algorithm; shows per
    item: name, SKU, gap qty, unit cost, line total; and a running
    total / budget-used / remaining summary.
  - **Place Order** button → builds an order object and calls
    `addSubmittedOrder`; shows a brief confirmation and resets selection.
- **`views/Orders.vue`**: add a **Submitted Orders** card (above the existing
  All Orders table) rendered from `submittedOrders`; shows order number, items,
  status, order date, expected delivery, **lead time (days)**, total value.
  Hidden when empty.
- **`main.js`**: register `/restocking` route.
- **`App.vue`**: add "Restocking" nav link.
- **`locales/en.js` & `ja.js`**: add `restocking.*` and `orders.submitted.*` keys
  (to respect the existing i18n pattern).

### Submitted-order shape
```
{ order_number: "RST-2025-NNNN", customer: "Internal Restock",
  items: [{ sku, name, quantity, unit_price }],
  status: "Submitted", order_date: <now>,
  expected_delivery: <now + lead_time_days>,
  lead_time_days: <n>, total_value: <sum> }
```

## Calls I'm making (not yours to decide, flag if wrong)

- **Lead time:** flat **14 days** standard restock lead time; expected delivery =
  order date + 14 days. Shown as "14 days" plus the date. (Easy to vary per item
  later.)
- **Order numbering:** `RST-2025-NNNN`, sequential per browser (based on stored
  count).
- **Slider granularity:** step of $500; max = cost to fully close all gaps,
  rounded up to the nearest $1,000.
- **Design system:** reuse existing `.card`, `.stat-card`, badge, and table
  styles so Restocking looks native. "Submitted" badge uses the info (blue) style.
- **Unit costs** added to demand data will be plausible per-item values
  (e.g. motor > gasket), deterministic, not random.

## Left to the builder

- Exact per-item `unit_cost` values and the resulting slider max.
- Precise copy for labels/confirmation and the i18n keys.
- Empty/edge states (budget too low for any item → "increase budget" message).
