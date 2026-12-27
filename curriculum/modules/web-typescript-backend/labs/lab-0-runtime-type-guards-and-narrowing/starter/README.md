# Lab 0 (Under The Hood): Runtime Type Guards & Discriminated Result<T, E>

TypeScript types disappear at runtime! Build the runtime narrowing layer in `guards.mjs` (and matching types in `guards.d.ts`):
1. `isUser(value)` — returns `true` ONLY if `value` is a non-null plain object with non-empty string `id`, string `email` containing `@`, and `role` equal to `"admin"` or `"user"`.
2. `ok(data)` / `err(message)` — constructors returning `{ ok: true, data }` and `{ ok: false, error: message }`.
3. `parseUserResult(input)` — uses `isUser` to return `ok(user)` or `err("Invalid user payload")`.
