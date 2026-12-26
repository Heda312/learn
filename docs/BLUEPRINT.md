# LearnForge V1 — Technical Blueprint

Self-hosted personal learning platform for **Fullstack Web Development**, **Networking/Infra**, and **Data Science/AI (ML)**.
Core split: **Web Portal = Brain** (theory, visualizations, Q&A, tests, progress tracking), **VS Code Extension = Hands** (all code execution, Docker labs, notebooks, live Pull-on-Ask context).

---

## Section 1: Tech Stack & Architectural Decisions

- **Monorepo:** `pnpm` Workspaces + TypeScript (`strict: true`).
- **Shared Contracts:** `packages/shared` using **Zod** (single source of truth for Web, Server, Validator, VS Code Extension).
- **Backend & WS:** **Fastify** (Node.js 22) + `@fastify/websocket`. Serves static Web SPA at `/` in production (single container, single port).
- **Frontend Web:** **React (Vite)** + Tailwind CSS + **React Flow** (Skill Map) + **Mermaid.js** (diagrams).
- **Database:** **SQLite** (`better-sqlite3`, WAL mode) + **Drizzle ORM**. Single-user, zero separate DB container.
- **Auth:** Single-user static `APP_AUTH_TOKEN` (HTTP-only cookie for Web, `Bearer` token for VS Code WS).
- **AI / LLM Client:** `openai` SDK (OpenAI-compatible via `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`).
- **VS Code Extension:** Thin TypeScript bridge (`ws` client + VS Code API). Zero custom Webview UI inside VS Code.
- **Auto-Grading:** **GitHub Actions** in a separate workspace repo (`learnforge-workspace`) reporting back via HMAC-SHA256 webhook.

---

## Section 2: Monorepo Structure

```text
learnforge/                        # Repo 1: Platform + Curriculum (Docker Linux)
├── AGENTS.md
├── CURRICULUM_SPEC.md
├── PROGRESS.md
├── docs/BLUEPRINT.md
├── pnpm-workspace.yaml
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── packages/
│   ├── shared/                    # Zod schemas: WS, API, YAML, Assessments
│   └── validator/                 # CLI: `pnpm validate:curriculum`
├── apps/
│   ├── server/                    # Fastify REST API, WS Hub, AI Orchestrator, SQLite/Drizzle
│   ├── web/                       # React SPA: Dashboard, Skill Map, Lessons, Tests, AI Chat
│   └── vscode-ext/                # Thin VS Code Extension (.vsix)
└── curriculum/
    ├── paths/*.yaml               # Learning Paths (playlists referencing module IDs)
    └── modules/<module_id>/
        ├── module.yaml
        ├── pretest.json
        ├── posttest.json
        ├── lessons/*.md
        ├── labs/<lab_id>/{starter/,tests/grade.sh}
        └── capstone/{starter/,rubric.json,tests/grade.sh}
```

Separate GitHub repo: `learnforge-workspace` stores user lab/capstone code under `modules/<module_id>/<unit_id>/` and runs `.github/workflows/grade.yml`.

---

## Section 3: End-to-End System Flow & Core Features

1. **Idle-Zero Connection:** VS Code Extension opens an outbound WebSocket (`wss://.../ws`) to the server. Zero token/network usage while coding; only maintains an in-RAM 50-line terminal ring buffer.
2. **Pre-test (Web):** Applied diagnostics only (no trivia). Score 80% or higher marks basic units in that module as `skipped`.
3. **Theory + Feynman Gate (Web):** Markdown with Mermaid diagrams + interactive Step-Through JSON blocks. User must pass a 2–3 sentence conceptual explanation check (evaluated by AI) before unlocking labs.
4. **1-Click Launch Lab (Web -> VS Code):** Server sends `LAUNCH_LAB` via WS -> Extension downloads `starter/`, opens main file, runs `docker compose up -d` if `labType === "network"`.
5. **Pull-on-Ask AI Tutor + Hint Ladder (Web + VS Code):**
   - Triggered ONLY when user asks in Web or presses `Alt+A` in VS Code.
   - Server fetches Layer 1 Surgical Snapshot (~300–600 tokens). If insufficient, LLM invokes Layer 2 on-demand tools.
   - **Hint Ladder:** Level 1 (Concept direction), Level 2 (Point to line/logic conflict), Level 3 (Similar pattern/pseudocode), Level 4 (Full solution, requires explicit confirmation).
   - Recurring mistakes are summarized automatically into `mistake_logs`.
6. **Post-test (Web):** Interactive practical test without Web IDE (4 question kinds).
7. **Mini Capstone + Grill Me (VS Code -> GitHub -> Web):** Passing GitHub Actions webhook unlocks **Grill Me** mode. AI fetches commit diff from GitHub REST API and asks 2 targeted architectural questions before marking the module `mastered`.
8. **ML Heavy Compute Bridge:** ML labs link directly to Google Colab (`ipynb` in `learnforge-workspace`). Final notebook cell posts `metrics.json` to `POST /api/labs/ml-report` for metric threshold & data-leakage sanity check.
9. **5-Minute Warmup & Mistake Export:** Pulls 3 spaced-repetition items from `mistake_logs` and past post-tests; supports exporting `mistake_logs` as `.md`.

---

## Section 4: Database Schema (SQLite + Drizzle) & Progress Engine

### SQLite Tables (WAL Mode)

```sql
CREATE TABLE unit_progress (
  module_id   TEXT NOT NULL,
  unit_id     TEXT NOT NULL,     -- 'pretest' | 'feynman-*' | 'lab-*' | 'posttest' | 'capstone'
  unit_type   TEXT NOT NULL,     -- 'pretest' | 'feynman' | 'lab' | 'posttest' | 'capstone'
  status      TEXT NOT NULL,     -- 'in_progress' | 'passed' | 'skipped' | 'mastered'
  score       REAL,
  commit_sha  TEXT,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (module_id, unit_id)
);

CREATE TABLE learning_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id   TEXT NOT NULL,
  unit_id     TEXT NOT NULL,
  event_type  TEXT NOT NULL,     -- 'feynman_passed' | 'lab_passed' | 'posttest_passed' | 'capstone_mastered' | 'warmup_done'
  meta_json   TEXT,
  created_at  INTEGER NOT NULL
);

CREATE TABLE mistake_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id   TEXT NOT NULL,
  domain      TEXT NOT NULL,     -- 'web' | 'network' | 'ml'
  topic_tag   TEXT NOT NULL,
  symptom     TEXT NOT NULL,
  root_cause  TEXT NOT NULL,
  takeaway    TEXT NOT NULL,
  review_cnt  INTEGER NOT NULL DEFAULT 0,
  last_review INTEGER,
  created_at  INTEGER NOT NULL
);

CREATE TABLE test_attempts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id    TEXT NOT NULL,
  test_type    TEXT NOT NULL,    -- 'pretest' | 'posttest' | 'warmup'
  score        REAL NOT NULL,
  answers_json TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE TABLE chat_sessions (
  id          TEXT PRIMARY KEY,
  module_id   TEXT NOT NULL,
  unit_id     TEXT NOT NULL,
  mode        TEXT NOT NULL,     -- 'tutor' | 'feynman' | 'grill_me'
  hint_level  INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL
);

CREATE TABLE chat_messages (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id    TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role          TEXT NOT NULL,   -- 'user' | 'assistant'
  content       TEXT NOT NULL,
  snapshot_meta TEXT,
  created_at    INTEGER NOT NULL
);
```

### Progress Engine Rules (Compute on Read)
- **Never store percentages in DB.** Compute dynamically in `GET /api/paths/:id/progress`.
- Shared modules across multiple Learning Paths count automatically everywhere once completed.
- **Module Weighting:**
  - Theory + Feynman Gate: **10%**
  - Real-Case Labs (proportional across all labs in module): **40%**
  - Post-test: **20%**
  - Mini Capstone + Grill Me: **30%**
- Status `skipped` (from Pre-test) counts as completed for basic units.
- Response must return: `percentDone`, `percentRemaining`, milestone breakdown, concrete remaining counts (remaining modules, labs, post-tests, capstones), and Skill Map node states (`locked` | `in_progress` | `passed` | `mastered`).

---

## Section 5: WebSocket Pull-on-Ask Protocol (`packages/shared`)

```typescript
export type WsMessage =
  | { type: "HELLO"; token: string; workspacePath: string; activeModule?: string }
  | {
      type: "LAUNCH_LAB";
      requestId: string;
      moduleId: string;
      labId: string;
      labType: "web" | "network" | "ml";
      starterArchiveUrl: string;
    }
  | { type: "LAUNCH_ACK"; requestId: string; ok: boolean; error?: string }
  | { type: "REQUEST_SNAPSHOT"; requestId: string }
  | {
      type: "SNAPSHOT_RESPONSE";
      requestId: string;
      payload: {
        file: string | null;
        languageId: string | null;
        cursorLine: number | null;
        selectedRange: [number, number] | null;
        codeSlice: { startLine: number; endLine: number; content: string } | null;
        diagnostics: Array<{
          line: number;
          severity: "error" | "warning";
          source: string;
          message: string;
        }>;
        lastTerminalLog: string; // Max 50 lines from RAM ring buffer
      };
    }
  | {
      type: "TOOL_CALL";
      requestId: string;
      tool: "get_file_outline" | "read_lines" | "search_workspace";
      args: { path?: string; startLine?: number; endLine?: number; query?: string };
    }
  | { type: "TOOL_RESULT"; requestId: string; ok: boolean; data: string }
  | {
      type: "ASK_FROM_EDITOR";
      prompt: string;
      snapshot: Extract<WsMessage, { type: "SNAPSHOT_RESPONSE" }>["payload"];
    };
```

### Extension Security & Token Guardrails
- `REQUEST_SNAPSHOT` timeout: **5 seconds** (graceful fallback if VS Code is disconnected).
- `codeSlice`: max **±25 lines** around cursor/selection with line numbers.
- `.ipynb` notebooks: use `activeNotebookEditor` to send ONLY active cell source + plain-text error traceback; **strip all base64/image/HTML outputs**.
- Layer 2 tools (`read_lines`, `search_workspace`, `get_file_outline`) MUST enforce `workspacePath` boundary, respect `.gitignore`, and cap reads at **80 lines max**.
- Reconnection: exponential backoff auto-reconnect.

---

## Section 6: GitHub Integration & Auto-Grading

1. **Curriculum Sync:** `POST /api/curriculum/sync` runs `git pull` on `CURRICULUM_DIR` and reloads in-memory index.
2. **Workspace Auto-Grading:** Push to `learnforge-workspace` triggers `.github/workflows/grade.yml`:
   - Detects changed `modules/<module_id>/<unit_id>/` via `git diff --name-only HEAD~1 HEAD`.
   - Sparse-checkouts official `tests/grade.sh` from curriculum repo (anti-tamper).
   - Executes `bash grade.sh <submission_dir>` (`exit 0` = pass).
   - Sends JSON payload (`module_id`, `unit_id`, `status`, `commit_sha`, `log_tail`) to `POST /api/webhooks/github` signed with `X-Hub-Signature-256: sha256=<HMAC_SHA256>`.
3. **Server Verification:** Server validates HMAC using `crypto.timingSafeEqual` with `GITHUB_WEBHOOK_SECRET`. Reject invalid signatures with `401`.
4. **Grill Me Diff Fetch:** On Capstone pass, server fetches commit diff via GitHub REST API (`GITHUB_READ_TOKEN`) to generate code-specific review questions.

---

## Section 7: Curriculum-as-Code & Interactive Assessment Schemas

### Learning Path YAML (`curriculum/paths/<id>.yaml`)
```yaml
id: ai-ml-engineer
title: "AI & Machine Learning Engineer"
description: "From Python/NumPy & API fundamentals to production ML."
milestones:
  - id: m1-foundations
    title: "Phase 1: Foundations"
    modules:
      - py-numpy-under-the-hood
      - net-http-internals
```

### Module YAML (`curriculum/modules/<id>/module.yaml`)
```yaml
id: net-http-internals
title: "HTTP, TCP & Reverse Proxy Fundamentals"
domain: network                  # 'web' | 'network' | 'ml'
difficulty: intermediate         # 'beginner' | 'intermediate' | 'advanced'
estimated_hours: 6
prerequisites: [linux-cli-basics]
pass_thresholds:
  pretest_skip_score: 80
  posttest_pass_score: 80
units:
  - id: lesson-1-tcp-http
    type: feynman
    file: lessons/01-tcp-http.md
    feynman_prompt: "Explain why TCP requires a 3-way handshake before HTTP traffic."
  - id: lab-0-raw-http
    type: lab
    level: under_the_hood        # 'under_the_hood' | 'clean_build' | 'messy_reality' | 'production_fire'
    lab_runtime: web             # 'web' | 'network' | 'ml'
    title: "Lab 0: Raw TCP HTTP Parser"
  - id: capstone-gateway
    type: capstone
    lab_runtime: network
    title: "Mini Capstone: Rate-Limited Gateway"
    grill_me_focus:
      - "Why was this upstream timeout chosen?"
```

### Assessment JSON (`pretest.json` & `posttest.json`)
Supports 4 interactive kinds (zero Web IDE required):
- `spot_the_bug`: `{ id, kind, prompt, language, code, correct_lines: number[], explanation }`
- `parsons_order`: `{ id, kind, prompt, items: { id, text }[], correct_order: string[], explanation }`
- `config_fix`: `{ id, kind, prompt, template_with_blank, accepted_patterns: string[], explanation }`
- `scenario_choice`: `{ id, kind, prompt, options: { id, text }[], correct_option_id, explanation }`

---

## Section 8: Docker Linux Deployment & Environment

- **Multi-stage `Dockerfile`:** Stage 1 (`node:22-alpine` + `python3 make g++` for `better-sqlite3`) builds `shared`, `web`, and `server`. Stage 2 (`node:22-alpine` + `git`) copies built artifacts + serves `apps/web/dist` at `./public`.
- **`docker-compose.yml`:**
  - Port binding: `127.0.0.1:3080:3000` (exposed externally via reverse proxy / HTTPS tunnel with WebSocket Upgrade enabled).
  - Volumes: `./data/db:/data/db` (SQLite persistence) and `./data/curriculum:/data/curriculum` (live curriculum pull without rebuild).
  - Healthcheck: `wget -qO- http://localhost:3000/api/health`.
- **Required `.env` variables:** `PORT`, `DB_PATH`, `CURRICULUM_DIR`, `APP_AUTH_TOKEN`, `GITHUB_WORKSPACE_REPO`, `GITHUB_READ_TOKEN`, `GITHUB_WEBHOOK_SECRET`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`.