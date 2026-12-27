# Case 1 (Clean Build): Immutable ES6+ Order & Inventory Data Pipeline

Implement `buildSalesReport(orders, { minTotal = 0, currency = "USD" } = {})` in `transformer.mjs`:
- Filter only orders where `status === "paid"` and computed order total (`qty * unitPrice`) is `>= minTotal`.
- Never mutate the input `orders` array or any nested order object.
- Return `{ currency, totalRevenue, paidCount, byCategory, topOrderId }`:
  - `byCategory`: object mapping each `category` to its summed revenue.
  - `topOrderId`: `id` of the highest-total qualifying order, or `null` if none qualify.
