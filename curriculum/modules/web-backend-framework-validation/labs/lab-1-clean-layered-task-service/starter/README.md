# Case 1 (Clean Build): Layered Routes, Controllers & Services

Implement clean separation across 3 files:
1. `errors.mjs`: Export `AppError` (`code`, `message`, `statusCode`, `details`).
2. `taskService.mjs`: Export `TaskService` class (pure business logic, ZERO HTTP imports!):
   - `create({ title, priority = "medium" })` -> enforces unique title (`409` `AppError` if duplicate), returns task `{ id, title, priority, status: "todo" }`.
   - `list({ status } = {})` -> returns filtered copy.
   - `updateStatus(id, nextStatus)` -> throws `404` if missing, throws `409` if transitioning `"done"` -> `"todo"`.
3. `taskController.mjs`: Export `createTaskController(service)` returning `{ create, list, updateStatus }` HTTP adapters.
