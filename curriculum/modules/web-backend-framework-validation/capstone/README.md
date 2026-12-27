# Mini Capstone: Layered Task Manager REST API with Schema Validation & Global Errors

Build a cleanly structured Task Manager REST API split into proper folders:
- `errors/appError.mjs` — `AppError` class & `formatErrorResponse(err)` global error formatter.
- `schemas/taskSchema.mjs` — schema validators for create/update body & list query (stripping unknown fields).
- `services/taskService.mjs` — pure OOP `TaskService` class (NO HTTP imports).
- `controllers/taskController.mjs` — HTTP controller delegating to `TaskService`.
- `app.mjs` — exports `createTaskManagerApp()` returning an `http.Server` wiring routes (`GET /tasks`, `POST /tasks`, `GET /tasks/:id`, `PATCH /tasks/:id`, `DELETE /tasks/:id`) and global error handling.
