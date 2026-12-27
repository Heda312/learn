# Lab 0 (Under The Hood): Build a Chainable Zod-Style Validator

Understand how Zod works internally by building `z` in `miniZod.mjs`:
- `z.string()` with optional `.min(n)` and `.max(n)`
- `z.number()` with optional `.int()` and `.min(n)`
- `z.enum(values)`
- `z.object(shape)` — validates each key in `shape`, **strips unknown keys**, and returns `{ success: true, data }` or `{ success: false, issues: [{ path, message }] }` via `.safeParse(input)`.
