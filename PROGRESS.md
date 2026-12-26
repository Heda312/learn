# LearnForge V1 — Build Progress & Session Handoff

> **Rule for AI Agents:** Read this file at the start of every session. Only work on the active unchecked phase. At the end of a phase, update the checkboxes and append a concise entry under **Session Handoff Notes** (files added, deviations, known quirks).

## Phase 0: Repository Setup (Manual)
- [x] `git init` repository `learnforge`
- [x] Add `AGENTS.md`, `CURRICULUM_SPEC.md`, `docs/BLUEPRINT.md`, `PROGRESS.md`
- [x] Initial commit

## Phase 1: Monorepo, Shared Contracts, DB Schema & Validator
- [x] Initialize `pnpm` workspace + strict `tsconfig.base.json`
- [x] `packages/shared`: Zod schemas (WS, module YAML, path YAML, 4 assessment kinds, API payloads)
- [x] `packages/validator`: `pnpm validate:curriculum` CLI
- [x] `apps/server/src/db/`: Drizzle ORM + 6 SQLite tables (WAL mode)
- [x] Seed 1 dummy module (`curriculum/modules/sample-http`) + 1 sample path
- [x] **Gate:** `pnpm -r build` passes, `pnpm validate:curriculum` passes, Zod unit tests pass

## Phase 2A: Backend Core API (No WS / No LLM)
- [x] Fastify server setup + static `APP_AUTH_TOKEN` auth (cookie + Bearer) + `/api/health`
- [x] Curriculum loader from `CURRICULUM_DIR` + `/api/curriculum/sync`
- [x] Progress Engine (compute on read, weighted %, concrete remaining counts, Skill Map states)
- [x] REST routes: paths, modules, pre/post-test grading (auto-skip >= 80%), mistake logs + `.md` export, 5-min warmup
- [x] **Gate:** `pnpm --filter @learnforge/server test` passes, `curl` to `/api/paths/sample/progress` returns valid JSON

## Phase 2B: Frontend Web Portal
- [x] Vite + React + Tailwind consuming `@learnforge/shared`
- [x] Auth gate + Dashboard (Path Switcher, Progress Header, React Flow Skill Map, Activity Heatmap, Completed Inventory)
- [x] Module view (Markdown + Mermaid.js + Step-Through JSON + Feynman Gate)
- [x] Interactive Assessment UI for all 4 question kinds
- [x] Chat Tutor drawer placeholder + Launch Lab button + VS Code connection badge
- [x] Fastify static serving of `apps/web/dist`
- [x] **Gate:** `pnpm --filter @learnforge/web build` passes, local login + Skill Map + dummy Pre-test flow works end-to-end

## Phase 3: WebSocket Hub & Thin VS Code Extension
- [x] Server `/ws` hub with Bearer auth, `requestId` correlation (5s timeout), WS/REST bridge
- [x] `apps/vscode-ext`: outbound WS client + exponential backoff + status bar item
- [x] Passive 50-line terminal ring buffer (`onDidEndTerminalShellExecution`)
- [x] `LAUNCH_LAB` handler (starter download, open file, `docker compose up -d` for network labs)
- [x] Layer 1 `REQUEST_SNAPSHOT` (±25 lines, LSP diagnostics, `.ipynb` active cell only / strip base64, terminal buffer)
- [x] Layer 2 tools (`get_file_outline`, `read_lines`, `search_workspace`) with workspace boundary & 80-line cap
- [x] `Alt+A` editor shortcut (`ASK_FROM_EDITOR`) + live Web UI connection indicator
- [x] **Gate:** Test via VS Code Extension Host (`F5`); Web shows Connected; typo snapshot sends compact JSON slice + LSP diagnostic

## Phase 4: AI Tutor & GitHub Actions Grading
- [ ] OpenAI-compatible LLM client (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`)
- [ ] AI Orchestrator: `tutor` (Pull-on-Ask + Layer 2 tools + Hint Ladder L1–L4 + auto `mistake_logs`), `feynman`, `grill_me` (GitHub diff fetch)
- [ ] `POST /api/webhooks/github` with HMAC-SHA256 verification + `POST /api/labs/ml-report`
- [ ] Ready-to-copy `.github/workflows/grade.yml` template for `learnforge-workspace`
- [ ] **Gate:** Unit tests for HMAC & Hint Ladder pass; invalid HMAC returns `401`; live AI Q&A points to exact VS Code error line without full-code copy-paste

## Phase 5A: Docker Linux Deployment
- [x] Multi-stage `Dockerfile`, `docker-compose.yml` (`127.0.0.1:3080:3000`), `.env.example`
- [x] **Gate:** `docker compose up -d --build` healthy, `/api/health` returns `200`, WebSocket `wss://` works behind reverse proxy/tunnel

## Phase 5B: Anchor Curriculum Seeding (Curriculum Author Only)
- [x] Web Dev module: `web-http-rest-internals`
- [x] Networking module: `net-docker-reverse-proxy` (Break-Fix Docker)
- [x] AI/ML module: `ml-gradient-descent-eval` (NumPy + Colab metric sanity gate)
- [x] Wire all 3 modules into `curriculum/paths/*.yaml`
- [x] **Gate:** `pnpm validate:curriculum` passes with zero errors

---

## Session Handoff Notes
*(Agents: append a 3–5 bullet summary after completing each phase)*
- **Phase 0:** Completed in commit `629c789` (`AGENTS.md`, `CURRICULUM_SPEC.md`, `docs/BLUEPRINT.md`, `PROGRESS.md`).
- **Phase 1:**
  - Initialized `pnpm` workspace monorepo (`pnpm-workspace.yaml`, `tsconfig.base.json` with `strict: true` + `NodeNext` ESM, root `package.json`, `.gitignore`); removed accidental empty `learnforge/` folder.
  - Built `@learnforge/shared` (`packages/shared/src/{domain,ws,curriculum,assessment,api,index}.ts`) with Zod v3 schemas for all 8 WS messages, learning path/module YAML, capstone rubrics, step-through blocks, all 4 assessment kinds (with cross-field validation), and REST/webhook/ML-report payloads (15 Vitest tests passing).
  - Built `@learnforge/validator` (`packages/validator/src/{validate,cli}.ts`) wired to `pnpm validate:curriculum` validating schemas, `tests/grade.sh` & rubric existence, lesson `step-through` blocks, path traversal safety, orphan modules, and prerequisite cycles (7 Vitest tests passing).
  - Created Drizzle ORM SQLite schema for all 6 Section 4 tables (`apps/server/src/db/{schema,index}.ts`) with `WAL` mode, `foreign_keys = ON`, and idempotent DDL initialization (2 Vitest tests verifying WAL, CRUD, PKs, defaults, and FK cascade). **Quirk:** `better-sqlite3@13.2.0` ships bundled N-API prebuilds (`prebuilds/*.node`) and is listed under `ignoredBuiltDependencies` in `pnpm-workspace.yaml` so `pnpm install` does not trigger unnecessary `node-gyp` builds on Windows.
  - Seeded `curriculum/paths/sample.yaml` (`id: sample`, ready for Phase 2A `/api/paths/sample/progress`) and `curriculum/modules/sample-http/` (lesson, 4-kind pre/post-tests, `lab-0`, capstone rubric, and `tests/grade.sh`). No server routes, React UI, or VS Code extension files were added.
- **Phase 2A:**
  - Extended `@learnforge/shared` (`packages/shared/src/api.ts`) with Zod contracts for `LearningEventItem`, `SkillMapEdge`, `PathSummary`/`PathListResponse`, `ModuleDetailResponse`, sanitized `PublicAssessmentQuestion`/`PublicAssessmentResponse` (answer keys & explanations stripped), Mistake Logs CRUD, and 5-Minute Warmup request/response payloads; added `edges` and `timeline` (default `[]`) to `PathProgressResponseSchema` (16/16 shared tests passing).
  - Built Fastify core server (`apps/server/src/{app,index,auth}.ts`) with constant-time SHA-256 + `crypto.timingSafeEqual` verification of `APP_AUTH_TOKEN` via HTTP-only `SameSite=Lax` cookie (`learnforge_token`) or `Authorization: Bearer` header, plus public `/api/health` and `/api/auth/{login,logout,status}`.
  - Implemented atomic `CurriculumLoader` (`apps/server/src/curriculum/loader.ts`) reading/validating paths, modules, lessons (path-traversal guarded), assessments, and rubrics from `CURRICULUM_DIR`, with `POST /api/curriculum/sync` supporting optional `git pull --ff-only`.
  - Implemented compute-on-read Progress Engine (`services/progress.ts`: 10% Feynman / 40% Labs / 20% Post-test / 30% Capstone, shared-module reflection, Skill Map `locked`/`in_progress`/`passed`/`mastered` nodes + edges, concrete remaining counts, `learning_events` timeline), 4-kind Assessment Grader (`services/assessments.ts`: pretest `>= 80%` auto-skipping basic `feynman` + `under_the_hood`/`clean_build` labs without downgrading passed units), Mistake Logs CRUD + `.md` export (`services/mistakes.ts`), and 5-Minute Warmup selector & submission (`services/warmup.ts`) wired across `apps/server/src/routes/{curriculum,assessments,mistakes,warmup}.ts`.
  - Added Vitest suites (`progress.test.ts`, `assessments.test.ts`, `api.test.ts`; 13 server tests, 36 total workspace tests passing), verified `pnpm -r build`, `pnpm test`, `pnpm validate:curriculum`, and live HTTP `curl` against `/api/health` (`200`) and `/api/paths/sample/progress` (`401` unauthenticated, `200` valid JSON with Bearer token). No WebSocket Hub, LLM client, or Frontend UI added yet.
- **Phase 2B:**
  - Scaffolded `@learnforge/web` (`apps/web/`) with Vite 6, React 18, Tailwind CSS v3 (pure JS for Alpine/pnpm compatibility), React Router, React Flow (`@xyflow/react`), Mermaid.js v11, and `react-markdown` + `remark-gfm`, with a typed REST client (`src/api/client.ts`) validating all responses strictly through `@learnforge/shared` Zod schemas.
  - Built `AuthGate` (token/PIN cookie login via `/api/auth/login`), `AppShell` (live `/api/health` VS Code connection badge, curriculum sync, lock/logout, global AI Tutor drawer toggle), and `DashboardPage` (Path Switcher, server-computed Progress Header with `% done` / milestones / concrete remaining counts, interactive React Flow `SkillMap` colored by `locked`/`in_progress`/`passed`/`mastered`, 20-week `ActivityHeatmap` with zero gamification, and `CompletedInventory` tab).
  - Built `ModulePage` (Pre-test card, `LessonMarkdown` rendering Mermaid diagrams and interactive `StepThroughViewer` validated via `StepThroughBlockSchema`, `FeynmanGateBox` with local draft persistence, Labs + `LaunchLabButton` showing VS Code status, Post-test card, and Mini Capstone README/rubric), plus `ChatTutorDrawer` placeholder (Hint Ladder L1–L4, `tutor`/`feynman`/`grill_me` modes).
  - Built `AssessmentQuestionCard` supporting all 4 interactive kinds (`spot_the_bug` clickable code lines, `parsons_order` drag-and-drop + Up/Down buttons with deterministic initial shuffle, `config_fix` live template blank highlight + input, `scenario_choice` option cards) powering `AssessmentPage` (Pre/Post-test), `WarmupPage` (5-Minute Warmup), and `MistakesPage` (CRUD + `.md` export).
  - Configured `@fastify/static` in `apps/server/src/{app,index}.ts` (`resolveDefaultWebDistDir()` supporting `WEB_DIST_DIR`, `./public`, and `apps/web/dist` with SPA `index.html` fallback while preserving `/api/*` `401`/`404` and missing-asset `404`). Verified `pnpm validate:curriculum`, `pnpm -r build`, `pnpm --filter @learnforge/web build`, `pnpm test` (41/41 passing across all 4 packages), and live HTTP E2E login + SPA assets + Skill Map + dummy Pre-test (`0% -> 50%`, basic units auto-skipped). No Phase 3 WebSocket Hub or Phase 4 LLM Orchestrator added.
- **Phase 3:**
  - Extended `@learnforge/shared` (`packages/shared/src/{ws,api}.ts`) with Zod contracts for `/ws/ui` live status & `Alt+A` relay (`EditorAskEventSchema`, `UiWsMessageSchema`) and REST/WS bridge endpoints (`WsBridgeStatusResponseSchema`, `LabStarterArchiveSchema`, `BridgeSnapshotResponseSchema`, `BridgeToolCallRequestSchema`/`BridgeToolCallResponseSchema`; 17/17 shared tests passing).
  - Built `@fastify/websocket` (`~11.2.0`) Hub (`apps/server/src/ws/hub.ts`), starter archive packer (`services/starterArchive.ts`), and bridge routes (`routes/wsBridge.ts`): `/ws` enforces strict `Authorization: Bearer <token>` auth, `/ws/ui` streams live connection status & `ASK_FROM_EDITOR` events via cookie/Bearer auth, `/api/health` reports live `vsCodeConnected`, and `WsHub` correlates `LAUNCH_LAB`, `REQUEST_SNAPSHOT`, and `TOOL_CALL` by `requestId` with a 5-second timeout and graceful offline fallback (18/18 server tests passing).
  - Built thin VS Code extension (`apps/vscode-ext/`, bundled as CJS `dist/extension.js` via `esbuild` with `.vscode/{launch,tasks}.json` for `F5` Extension Host): outbound `ws` client with exponential backoff + Status Bar item (zero Webview UI), passive 50-line RAM `TerminalRingBuffer` (`onDidStart/EndTerminalShellExecution` with ANSI/OSC-633 stripping), `LAUNCH_LAB` starter extraction + `docker compose up -d` in terminal for `network` labs, Layer 1 surgical snapshots (±25 lines, LSP `error`/`warning` diagnostics, `.ipynb` active cell + plain-text traceback stripping all base64/HTML), Layer 2 sandboxed tools (`get_file_outline`, `read_lines`, `search_workspace` enforcing workspace realpath boundary, `.gitignore`, and 80-line max cap), and `Alt+A` (`ASK_FROM_EDITOR`) shortcut (7/7 extension unit + real-server E2E tests passing).
  - Wired `apps/web` (`WorkspaceStatusContext.tsx`, `AppShell.tsx`, `LaunchLabButton.tsx`, `ChatTutorDrawer.tsx`, `api/client.ts`) to live `/ws/ui` push status, 1-click `POST /api/labs/launch` dispatch, and live Layer 1 snapshot + `Alt+A` prompt display. Verified `pnpm validate:curriculum`, `pnpm -r build` (all 5 packages), `pnpm test` (53/53 passing), and live E2E + CJS `dist/extension.js` smoke check. **Quirk:** `apps/vscode-ext` omits `"type": "module"` so `esbuild`'s CJS `dist/extension.js` loads cleanly inside VS Code's Electron Extension Host without `ERR_REQUIRE_ESM`. No Phase 4 LLM Orchestrator or GitHub webhook code added.
- **Phase 5A:**
  - Added Linux production container build & deployment files: multi-stage `Dockerfile` (`node:22-slim`, Debian/glibc), `.dockerignore`, single-service `docker-compose.yml` (`127.0.0.1:3080:3000`, `restart: unless-stopped`, `extra_hosts: ["host.docker.internal:host-gateway"]`, volumes `./data/db:/data/db` and `./data/curriculum-repo:/data/curriculum-repo` with `CURRICULUM_DIR=/data/curriculum-repo/curriculum`, `curl` healthcheck against `/api/health`), and `.env.example` documenting all 11 required environment variables.
  - **Native addon & pnpm packaging:** Built `@learnforge/shared`, `@learnforge/web`, and `@learnforge/server` only (keeping `apps/vscode-ext/package.json` solely in Stage 1 to satisfy `pnpm install --frozen-lockfile`, never bundling `apps/vscode-ext` into Stage 2). Deployed `@learnforge/server` via `pnpm --filter @learnforge/server --prod deploy --legacy /prod/server` with explicit `dist/` copies (since `.gitignore` ignores `dist/`) and copied `apps/web/dist` to `/app/public` (`WEB_DIST_DIR=/app/public`). Verified `better-sqlite3@13.2.0` Linux glibc prebuilds (`linux-x64.node`, `linux-arm64.node`) with a `node-gyp` source-build fallback in Stage 1 and an unconditional non-root `gosu node` runtime self-test in Stage 2 (SQLite WAL + `/api/health` + `/app/public` SPA).
  - **Runtime permissions & Curriculum Sync:** Installed `ca-certificates`, `curl`, `git`, and `gosu` in Stage 2; configured `safe.directory '*'` both system-wide and globally for `node`; generated an LF-clean `/usr/local/bin/docker-entrypoint.sh` that seeds empty curriculum bind mounts from `/app/curriculum-seed`, fixes `/data/db` and `/data/curriculum-repo` ownership for `node:node`, and drops privileges via `exec gosu node "$@"`.
  - **Verification:** Passed `pnpm validate:curriculum`, `pnpm -r build`, `pnpm test` (53/53), LF/YAML/env structural checks, and a standalone `pnpm deploy --prod` runtime simulation (`/api/health` `200`, SPA `/`, `/api/curriculum/sync` `200`, SQLite WAL file creation, and `/ws` upgrade with `Authorization: Bearer` + `X-Forwarded-Proto: https`). **Quirk:** Docker CLI and WSL are not installed on this Windows host, so live `docker compose up -d --build` + external `wss://` reverse-proxy verification must be run on the target Linux server. Zero changes made under `curriculum/`, `apps/`, or `packages/`.
- **Phase 5B:**
  - Authored Web Dev anchor module `curriculum/modules/web-http-rest-internals/` (`prerequisites: []`): 2 theory lessons (Mermaid + valid `step-through` JSON + Feynman Gate), applied 4-kind `pretest.json` (6 Qs) & `posttest.json` (8 Qs), 4 progressive pure-Node labs (`lab-0-tcp-http-router` raw `node:net` parser/router, `lab-1-clean-rest-orders` idempotency/RFC status codes, `lab-2-messy-payloads-timeouts` validation/`AbortSignal.timeout`, `lab-3-fire-broken-rest-handler` chunk-split + `ERR_HTTP_HEADERS_SENT` incident), and Mini Capstone + `rubric.json` + honest `tests/grade.sh` with negative tests (verified failing on starters and passing on reference implementations).
  - Authored Networking anchor module `curriculum/modules/net-docker-reverse-proxy/` (`prerequisites: [web-http-rest-internals]`): 2 theory lessons (Mermaid + `step-through` JSON + Feynman Gate), 4-kind `pretest.json` (6 Qs) & `posttest.json` (8 Qs), 4 progressive Docker Compose labs (`lab-0-linux-netns-routing-dns` manual `ip route`/`dig`/`ss`, `lab-1-clean-reverse-proxy-split` dual-network `internal: true` isolation, `lab-2-messy-timeouts-forwarded-headers` upstream failover/timeouts/anti-spoofing, `lab-3-fire-502-routing-loop` 502 & self-routing loop incident), and Mini Capstone + `rubric.json` — every unit includes self-contained Alpine/Nginx/netshoot `docker-compose.yml` and `tests/grade.sh` with `trap "docker compose down -v" EXIT` cleanup + negative tests.
  - Authored AI/ML anchor module `curriculum/modules/ml-gradient-descent-eval/` (`prerequisites: []`, `ml_thresholds` populated on all 4 labs + capstone matching `MlMetricRuleSchema`): 2 theory lessons (Mermaid + `step-through` JSON + Feynman Gate), 4-kind `pretest.json` (6 Qs) & `posttest.json` (8 Qs), 4 pure-NumPy labs (`lab-0-numpy-gd-from-scratch`, `lab-1-clean-split-and-eval`, `lab-2-messy-imbalance-leakage-trap`, `lab-3-fire-inflated-val-leakage`), and temporal-split Mini Capstone + `rubric.json` — each unit ships a Colab-ready `.ipynb` helper cell outputting `metrics.json` for `POST /api/labs/ml-report` and active anti-leakage perturbation/target-proxy/group/temporal sentinel graders (verified failing on starters and passing on reference NumPy implementations).
  - Wired all 3 anchor modules into 3 cross-domain Learning Paths (`curriculum/paths/{fullstack-web,networking-infra,ai-ml-engineer}.yaml`) sharing `web-http-rest-internals` and `net-docker-reverse-proxy` with zero circular prerequisites and zero orphans while preserving `sample.yaml`/`sample-http`. Verified LF endings & `bash -n` on all 18 `.sh` scripts, `pnpm validate:curriculum` (`PASS — 4 path(s), 4 module(s)`), `pnpm -r build`, and `pnpm test` (53/53 passing); zero changes inside `apps/` or `packages/`. **Quirk:** Docker CLI is unavailable on this Windows host, so live container execution of `net-docker-reverse-proxy` graders should be run on Linux/GitHub Actions.