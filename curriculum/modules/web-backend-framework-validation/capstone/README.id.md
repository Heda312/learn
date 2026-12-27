# Mini Capstone: Layered Task Manager REST API with Schema Validation & Global Errors

Bangun REST API Task Manager dengan struktur folder bersih:
- `errors/appError.mjs` — class `AppError` & global error formatter `formatErrorResponse(err)`.
- `schemas/taskSchema.mjs` — validator skema untuk create/update body & list query (membuang field tak dikenal).
- `services/taskService.mjs` — class OOP `TaskService` murni (TANPA import HTTP).
- `controllers/taskController.mjs` — controller HTTP yang mendelegasikan ke `TaskService`.
- `app.mjs` — mengekspor `createTaskManagerApp()` mengembalikan `http.Server` yang menghubungkan route (`GET /tasks`, `POST /tasks`, `GET /tasks/:id`, `PATCH /tasks/:id`, `DELETE /tasks/:id`) dan global error handling.
