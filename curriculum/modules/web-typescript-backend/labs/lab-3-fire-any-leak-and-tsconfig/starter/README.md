# Case 3 (Production Fire): Implicit any Leak & Loose tsconfig.json

Fix BOTH `tsconfig.json` and `service.mjs`:
1. In `tsconfig.json`: enable `"strict": true` and `"noUncheckedIndexedAccess": true`.
2. In `service.mjs`: fix `formatInvoice(invoice)` so missing `customer.name` or empty `items` never throws `TypeError`, and return `{ ok: false, error }` for invalid invoices or `{ ok: true, label, total }` for valid ones.
