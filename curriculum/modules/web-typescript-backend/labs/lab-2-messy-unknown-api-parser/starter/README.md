# Case 2 (Messy Reality): Narrowing Untrusted unknown Union Payloads

Implement `parsePaymentEvent(raw)` in `parser.mjs` handling discriminated union payloads:
- `{ method: "card", amount: number, last4: string (4 digits) }` -> `{ ok: true, summary: "CARD ****<last4>: <amount>" }`
- `{ method: "bank_transfer", amount: number, bankCode: string (non-empty) }` -> `{ ok: true, summary: "BANK <bankCode>: <amount>" }`
- Anything else (null, string, negative/NaN amount, unknown method, invalid last4) -> `{ ok: false, error: "<reason>" }` without throwing!
