# Restocking Feature — Implementation Plan

**Spec:** `docs/superpowers/specs/2026-12-08-restocking-design.md` (approved)
**Execution:** Native — I build all tasks in this session, then verify in-browser.

## Task 1 — Backend: add prices to demand data
- `server/data/demand_forecasts.json`: add a plausible `unit_cost` (float) to each of the 9 items (motor > controller/power supply > bearing/valve > widget/sensor > gasket/filter).
- `server/main.py`: add `unit_cost: float` to the `DemandForecast` model.
- Restart backend; verify `GET /api/demand` returns `unit_cost`.

## Task 2 — Shared submitted-orders store
- Create `client/src/composables/useSubmittedOrders.js`: module-level `ref([])` hydrated from `localStorage['submitted-orders']`; exports `submittedOrders` and `addSubmittedOrder(order)` (pushes + persists). Next order number derived from stored count → `RST-2025-NNNN`.

## Task 3 — Restocking view
- Create `client/src/views/Restocking.vue`:
  - `onMounted` → `api.getDemandForecasts()`.
  - Budget slider: range `0 → max` (max = Σ(gap×cost) rounded up to nearest $1,000), step $500, default ~50%.
  - Recommendation (computed): `gap = max(forecasted − current, 0)`; sort by gap desc; greedily add whole items whose `gap×unit_cost` fits remaining budget.
  - Table of recommended items (name, SKU, gap qty, unit cost, line total) + summary (budget / used / remaining / item count).
  - Empty state when budget covers nothing.
  - **Place Order** button → build order object (`status:"Submitted"`, `lead_time_days:14`, `expected_delivery = now+14d`, items, total) → `addSubmittedOrder()` → confirmation + reset.

## Task 4 — Wire route + nav
- `client/src/main.js`: import `Restocking`, add `{ path:'/restocking', component: Restocking }`.
- `client/src/App.vue`: add "Restocking" nav link in existing nav list.

## Task 5 — Submitted Orders section in Orders
- `client/src/views/Orders.vue`: import `useSubmittedOrders`; render a **Submitted Orders** card above the All Orders table from `submittedOrders` (order #, items, status badge [info/blue], order date, expected delivery, **lead time days**, total). Hidden when empty.

## Task 6 — i18n keys
- `client/src/locales/en.js` & `ja.js`: add `restocking.*` and `orders.submitted.*` keys used above (EN real copy, JA translated).

## Task 7 — Verify end-to-end (in browser)
- Both servers running. Open Restocking: slide budget → recommendations update. Place Order → confirmation. Switch to Orders → Submitted Orders section shows the order with 14-day lead time. Reload page → order persists.

**My calls (from approved spec):** flat 14-day lead time; `RST-2025-NNNN` numbering; $500 step; max rounded to $1,000; reuse existing `.card`/table/badge styles; deterministic per-item unit costs.
