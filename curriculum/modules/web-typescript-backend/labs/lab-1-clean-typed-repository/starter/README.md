# Case 1 (Clean Build): Generic OOP InMemoryRepository<T>

Leverage your OOP skills! Implement `InMemoryRepository` in `repository.mjs` (plus `types.ts` with `Entity`, `CreateInput<T> = Omit<T, "id">`, `UpdateInput<T> = Partial<Omit<T, "id">>`):
- `create(input)` -> assigns a unique string `id`, stores a shallow copy, returns the stored entity.
- `findById(id)` -> returns a shallow copy or `null`.
- `update(id, patch)` -> merges defined fields from `patch` (ignoring any `id` in `patch`), returns updated entity or `null` if not found.
- `delete(id)` -> returns `true` if deleted, `false` otherwise.
- `list()` -> returns a fresh array of all entities.
