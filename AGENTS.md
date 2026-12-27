# AGENTS.md — LearnForge V1 Engineering Rules

> Mandatory operating manual for all AI coding agents working in this repository.
> Read `PROGRESS.md` and the relevant sections of `docs/BLUEPRINT.md` before proposing changes.

## 1. Core Architecture & Split
- **Web Portal (`apps/web`) = Brain:** Theory, Mermaid diagrams, Step-Through visualizations, Feynman Gate, interactive Pre/Post-tests, AI Tutor chat, Skill Map, and Progress Dashboard.
- **VS Code Extension (`apps/vscode-ext`) = Hands:** Code execution, Docker lab launches, notebooks, passive terminal capture, and Pull-on-Ask editor context.
- **Single-Container Deployment:** Fastify (`apps/server`) serves REST API (`/api/*`), WebSocket Hub (`/ws`), and static Vite build (`./public` at `/`) on a single port (`3000`).

## 2. Mandatory Session Workflow
1. **Check State First:** Read `PROGRESS.md` at session start. Work ONLY on the active unchecked phase.
2. **Plan Before Coding:** Output a concise file-level plan first. Wait for approval or ensure strict alignment with `docs/BLUEPRINT.md` before writing code.
3. **One Source of Truth:** Define ALL shared contracts (WebSocket messages, `module.yaml`, path YAML, 4 assessment kinds, API payloads) in `packages/shared` using **Zod**. Never duplicate interfaces across apps.
4. **Verify Before Done:** Run the phase's build and test gates (`pnpm -r build`, `pnpm test`, `pnpm validate:curriculum`) and verify zero errors.
5. **Handoff:** Update checkboxes and append a 3–5 bullet summary to `Session Handoff Notes` in `PROGRESS.md` when a phase is complete.

## 3. Stack Lock (V1)
- **Monorepo:** `pnpm` workspaces + TypeScript (`strict: true`, no `any` escapes unless wrapped by Zod parsing).
- **Backend:** Fastify + `@fastify/websocket` + Drizzle ORM + `better-sqlite3` (WAL mode enabled on startup).
- **Frontend:** React (Vite) + Tailwind CSS + React Flow (Skill Map) + Mermaid.js.
- **LLM Client:** `openai` SDK configured via `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL`.
- **Auth:** Single-owner username/password login (Scrypt hash in SQLite `owner_auth` + signed HTTP-only `SameSite=Lax` session cookie for Web) and static `APP_AUTH_TOKEN` (`Authorization: Bearer <token>` for VS Code WS and API clients).
- **Language Policy:** The entire application (UI chrome, modules, lessons, Feynman prompts, assessments, warmups, capstones, rubrics, and AI Tutor) follows the active app language (`id` / `en`) with **Bahasa Indonesia (`id`) as the default**. However, **proper names** (Learning Path names, Milestone names, Module names, Lesson/Material names, Lab names, Capstone names, feature names) and **technical terms** (code, identifiers, protocols, status codes, engineering terminology) ALWAYS remain in **English** globally.
- **Testing:** Vitest for unit/integration tests across `packages/shared`, `packages/validator`, `apps/server`, `apps/web`, and `apps/vscode-ext`.

## 4. Hard Bans (Anti Over-Engineering)
- **NO** PostgreSQL, Redis, RabbitMQ, Docker-in-Docker, or embedded Web IDE / Monaco Editor.
- **NO** custom Webview UI panels inside `apps/vscode-ext` (use status bar item, notifications, and command palette only).
- **NO** real-time keystroke syncing or passive background AI linting. Context retrieval MUST remain strictly **Pull-on-Ask** via WebSocket.
- **NO** precomputed progress percentages stored in SQLite. Always compute Learning Path percentages dynamically on read from `unit_progress` + YAML paths (weights: 10% Feynman, 40% Labs, 20% Post-test, 30% Capstone).
- **NO** gamification (XP, streaks, badges, leaderboards), multi-user registration, or Git-mutating Web CMS editors. *(In-app module & question editing uses the dedicated **SQLite Overlay** Curriculum Editor at `/editor` with Export `.zip`/`.json`, keeping `CURRICULUM_DIR` Git files strictly read-only.)*

## 5. Security & Token Efficiency Guardrails
- **WebSocket Resilience:** Extension connects outbound (`wss://`) with exponential backoff auto-reconnect. Server enforces a **5-second timeout** on `REQUEST_SNAPSHOT` and `TOOL_CALL` with graceful fallback when VS Code is offline.
- **Layer 1 Snapshot Budget:** Max ±25 lines around cursor/selection with line numbers + LSP `getDiagnostics` + max 50 lines from in-RAM terminal ring buffer.
- **Jupyter `.ipynb` Rule:** When `activeNotebookEditor` is active, send ONLY the active cell source and plain-text error traceback. Strip ALL base64 images and HTML outputs.
- **Layer 2 Tool Sandbox:** `get_file_outline`, `read_lines`, and `search_workspace` MUST resolve paths strictly inside `workspacePath` (block path traversal), respect `.gitignore`, and cap output at **80 lines max** per call.
- **Webhook Security:** `POST /api/webhooks/github` MUST verify `X-Hub-Signature-256` against `GITHUB_WEBHOOK_SECRET` using `crypto.timingSafeEqual` on the raw request body. Reject invalid/missing signatures with HTTP `401`.
- **Curriculum Separation:** Never modify files inside `apps/` or `packages/` when acting in Curriculum Author mode.

## 6. Code Quality Rules
- Keep functions small, modular, and readable. Avoid premature abstractions.
- Every server API route, Progress Engine calculation, Hint Ladder prompt builder, and HMAC verifier must have Vitest coverage.
- Never log secrets (`APP_AUTH_TOKEN`, `LLM_API_KEY`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_READ_TOKEN`) to stdout or SQLite.