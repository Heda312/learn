# LearnForge

Self-hosted personal engineering learning workbench for **Fullstack Web Development**, **Networking & Infrastructure**, and **AI / Machine Learning**.

LearnForge uses a strict **Brain + Hands** split:
- **Web Portal (`apps/web`) = Brain:** Learning paths, structured module & unit outlines, interactive React Flow Skill Map, theory lessons with Mermaid diagrams & interactive Step-Through blocks, Feynman Gate, interactive Pre/Post-tests (zero Web IDE), Pull-on-Ask AI Tutor, Mistake Logs, 5-Minute Warmup, and a unified SQLite-overlay Curriculum Editor.
- **VS Code Extension (`apps/vscode-ext`) = Hands:** 1-click lab workspace download (`LAUNCH_LAB`), Docker Compose break-fix topology startup, local/Colab notebook execution, passive 50-line terminal ring buffer, and strictly Pull-on-Ask surgical code snapshots (`Alt+A`).
- **Single-Container Server (`apps/server`):** Fastify (Node.js 22) serves the REST API (`/api/*`), WebSocket Hub (`/ws` & `/ws/ui`), SQLite (`better-sqlite3` WAL + Drizzle ORM), and the production Vite SPA (`/`).

---

## Core Features

### 1. Command Center Dashboard & Structured Module Outline
- **Learning Path Switcher:** Switch between cross-domain tracks (`fullstack-web`, `networking-infra`, `ai-ml-engineer`, `sample`); shared modules automatically reflect completion across all paths.
- **Compute-on-Read Progress Overview:** Dynamically calculated from SQLite `unit_progress` + YAML paths (no precomputed percentages in DB) using weighted scoring: **10% Feynman Gate • 40% Labs • 20% Post-test • 30% Mini Capstone**.
- **Clickable Module List & Expandable Children:** Grouped by Milestone directly beneath the Progress Overview. Each module links directly to `/modules/:moduleId` (locked modules remain previewable with explicit prerequisite badges), and expanding a module reveals its ordered children (**Pre-test**, **Theory Lessons**, **Labs**, **Post-test**, **Capstone**) with status badges and direct deep-links to each section or assessment.
- **Interactive Skill Map, Completed Inventory & Activity Heatmap:** Topological React Flow DAG with difficulty filter (`beginner` / `intermediate` / `advanced`), verified completion receipts, and a factual 20-week activity log (zero gamification).

### 2. Module Learning Workspace & Live Progress Sync
- **Left-Aligned Module Progress Bar:** Clear left-aligned completion percentage, proportional animated progress bar, category breakdown (`Feynman`, `Labs`, `Post-test`, `Capstone`), and weight legend.
- **Real-Time Progress Updates:** Assessment submissions, Feynman Gate passes, Capstone Grill Me mastery, GitHub Actions webhooks (`POST /api/webhooks/github`), and ML Lab reports (`POST /api/labs/ml-report`) broadcast `PROGRESS_UPDATED` over `/ws/ui`, updating Module and Dashboard progress bars immediately without manual page reload.
- **Global Language Policy (Default Indonesian, English Proper Names & Technical Terms):** Both Web UI chrome and all curriculum prose (Learning Path descriptions, lessons, Feynman prompts, interactive assessments, 5-Min Warmup, Capstone READMEs/rubrics, and AI Tutor) dynamically follow the active app language (`ID` / `EN`) with **Bahasa Indonesia (`id`) as the default**, while **proper names** (Learning Path, Milestone, Module, Lesson/Material, Lab, and Capstone titles) and **technical terms** always remain in **English** globally.

### 3. Unified Curriculum Editor (`/editor`, SQLite Overlay — Git Read-Only)
All custom modules, edits, question changes, ordering, and path placements persist in SQLite overlay tables (`custom_modules`, `custom_path_placements`, `custom_questions`, `custom_question_sets`), keeping Git files in `CURRICULUM_DIR` strictly read-only and conflict-free for `git pull --ff-only`:
- **Modules & Content Tab:**
  - **Upload Module (`.zip` or `.json`) with Confirmation Editor:** Parses & validates standard module `.zip` folders (`module.yaml`, `lessons/*.md`, `pretest.json`, `posttest.json`, `capstone/`, `labs/*/starter/*`) or `.json` bundles into a live review editor before saving.
  - **Create New / Edit Any Existing Module:** Edit metadata (title, domain, difficulty, hours, pass thresholds, prerequisites with cycle checks), assign Learning Paths & Milestones (or create new custom Milestones), reorder/add/remove units, and author Markdown lessons & Capstone README/Rubrics with live Mermaid/Step-Through preview.
  - **Overlay Lifecycle & Export:** Bundled lab starter files from `.zip` uploads work directly with 1-click VS Code `Launch Lab`. Export any module as a Git-ready `.zip` folder or portable `.json` bundle; reset edited Git modules back to pristine Git defaults or delete custom modules cleanly.
- **Question Editor Tab** *(also accessible via `/questions`)*:
  - Select any module + `Pre-test` / `Post-test` to view and manage **all active questions** directly (Git base, edited overrides, and custom questions).
  - Clean bilingual (`ID` default / `EN`) form supporting all 4 interactive assessment kinds (`spot_the_bug`, `parsons_order`, `config_fix`, `scenario_choice`).
  - Up/Down question reordering, reversible hiding/removal of Git base questions in overlay, collapsible bulk JSON Import/Export, and 1-click **Reset to Git Defaults**.

### 4. Pull-on-Ask AI Tutor, VS Code Bridge & Auto-Grading
- **Idle-Zero VS Code Extension (`apps/vscode-ext`):** Outbound WebSocket (`wss://`) with exponential backoff, status bar indicator (no custom Webviews), 5-second server request timeouts, Layer 1 surgical snapshots (±25 lines, LSP diagnostics, `.ipynb` active cell only with base64/HTML stripped, 50-line RAM terminal ring buffer), and Layer 2 sandboxed tools (`get_file_outline`, `read_lines`, `search_workspace` capped at 80 lines inside workspace root).
- **Hint Ladder L1–L4 & Modes:** `tutor` (guided L1–L4 with hard server-side L4 confirmation guardrail + automatic `mistake_logs` capture), `feynman` (conceptual gate evaluator), and `grill_me` (fetches GitHub commit diffs via `GITHUB_READ_TOKEN` for architectural capstone review).
- **Grading Integrations:** HMAC-SHA256 verified GitHub Actions webhook (`POST /api/webhooks/github` using `crypto.timingSafeEqual` on raw request buffer; ready-to-copy workflow in `templates/learnforge-workspace/.github/workflows/grade.yml`) and ML metric/leakage gate (`POST /api/labs/ml-report`).
- **Owner Security:** Single-owner username/password auth stored with Scrypt hashing in SQLite (`owner_auth`), signed `HttpOnly SameSite=Lax` cookies, password rotation in Web Settings (`/settings`), and constant-time `Authorization: Bearer` token auth for VS Code WebSocket.

---

## Monorepo Architecture

```text
learnforge/
├── AGENTS.md                        # Engineering rules & architecture guardrails
├── CURRICULUM_SPEC.md               # Curriculum authoring specification
├── PROGRESS.md                      # Phase checklist & session handoff log
├── README.md                        # Project guide (this file)
├── docs/
│   ├── BLUEPRINT.md                 # Full technical architecture blueprint
│   └── INPUT_SOAL.md                # Manual question & module authoring guide
├── packages/
│   ├── shared/                      # Single source of truth Zod schemas (API, WS, YAML, Assessments)
│   └── validator/                   # CLI validator (`pnpm validate:curriculum`)
├── apps/
│   ├── server/                      # Fastify API, WS Hub, SQLite/Drizzle, ZIP/Overlay engine, AI Orchestrator
│   ├── web/                         # React + Vite + Tailwind + React Flow + Mermaid SPA
│   └── vscode-ext/                  # Thin VS Code extension bundled via esbuild
├── curriculum/
│   ├── paths/*.yaml                 # Learning path playlists (4 paths)
│   └── modules/<module_id>/         # Anchor & seed curriculum modules (5 modules)
├── templates/
│   └── learnforge-workspace/        # Ready-to-copy GitHub Actions grading workflow
├── Dockerfile                       # Multi-stage Debian/glibc production image (node:22-slim)
├── docker-compose.yml               # Single-service deployment (`127.0.0.1:3080:3000`)
└── .env.example                     # Complete environment variable template
```

---

## Built-In Anchor Curriculum

| Module ID | Domain | Difficulty | Highlights |
| :--- | :--- | :--- | :--- |
| `web-http-rest-internals` | `web` | `beginner` | Raw Node TCP HTTP/1.1 parser, idempotency, timeouts, chunk-split incident |
| `web-sql-transactions-indexing` | `web` | `intermediate` | B-Tree indexes, `EXPLAIN QUERY PLAN`, ACID double-spend & `SQLITE_BUSY` |
| `net-docker-reverse-proxy` | `network` | `advanced` | Linux netns/DNS, dual-network Nginx isolation, failover timeouts, 502 routing loop |
| `ml-gradient-descent-eval` | `ml` | `intermediate` | Pure NumPy GD, split hygiene, anti-leakage sentinel graders, Colab metric gate |
| `sample-http` | `web` | `beginner` | Minimal seed module for curriculum validation & smoke tests |

Learning paths: `fullstack-web`, `networking-infra`, `ai-ml-engineer`, and `sample`.

---

## Quick Start

### Prerequisites
- **Node.js 22+** and **pnpm 9+**
- *(Optional for production deployment)* Docker & Docker Compose on Linux
- *(Optional for hands-on lab bridge)* VS Code + `apps/vscode-ext`

### 1. Install & Configure
```bash
pnpm install
cp .env.example .env
```
Edit `.env` for local development (for non-Docker dev, set `DB_PATH=./data/db/learnforge.db`, `CURRICULUM_DIR=./curriculum`, `WEB_DIST_DIR=./apps/web/dist`, plus `APP_AUTH_TOKEN`, `AUTH_USERNAME`, `AUTH_PASSWORD`, and optional `LLM_*` / `GITHUB_*` keys).

### 2. Validate Curriculum, Build & Run Tests
```bash
pnpm validate:curriculum
pnpm -r build
pnpm test
```

### 3. Run Locally
```bash
# Terminal 1 — Fastify API + WebSocket server (port 3000)
pnpm --filter @learnforge/server dev

# Terminal 2 — Vite Web Portal dev server (proxies /api and /ws)
pnpm --filter @learnforge/web dev
```
Or serve the compiled SPA directly through Fastify on port `3000`:
```bash
pnpm -r build
NODE_ENV=production pnpm --filter @learnforge/server start
```

### 4. Run VS Code Extension (Development)
Open the repository in VS Code, run `pnpm --filter @learnforge/vscode-ext build`, and press **`F5`** using the included `.vscode/launch.json` to launch the Extension Development Host. Configure the LearnForge server URL and `APP_AUTH_TOKEN` in VS Code settings, then press **`Alt+A`** from any code editor or notebook cell to trigger Pull-on-Ask.

---

## Production Docker Deployment (Linux)

```bash
cp .env.example .env
# Fill strong secrets for APP_AUTH_TOKEN, AUTH_PASSWORD, GITHUB_WEBHOOK_SECRET, and LLM_API_KEY
docker compose up -d --build
```
- Container exposes `127.0.0.1:3080 -> 3000` (place behind Nginx/Caddy/Cloudflare Tunnel with HTTPS + WebSocket Upgrade enabled for `/ws` and `/ws/ui`).
- Persistent volumes:
  - `./data/db:/data/db` — SQLite database (progress, mistakes, chat sessions, owner auth, curriculum & question overlays)
  - `./data/curriculum-repo:/data/curriculum-repo` — live Git curriculum checkout synced via **Sync Curriculum** (`POST /api/curriculum/sync`)

---

## Environment Variables

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `PORT` | Yes (`3000`) | Internal Fastify HTTP/WS listen port |
| `DB_PATH` | Yes | SQLite file path (`WAL` mode enabled automatically) |
| `CURRICULUM_DIR` | Yes | Read-only Git curriculum directory (`paths/` & `modules/`) |
| `WEB_DIST_DIR` | Production | Compiled `apps/web/dist` (or `/app/public` in Docker) |
| `PUBLIC_BASE_URL` | Optional | Explicit HTTPS origin behind reverse proxy/tunnel |
| `APP_AUTH_TOKEN` | Yes | Cookie signing key & VS Code `Authorization: Bearer` token |
| `AUTH_USERNAME` / `AUTH_PASSWORD` | Yes | Initial single-owner Web login (seeded to SQLite `owner_auth`) |
| `GITHUB_WORKSPACE_REPO` | Optional | `owner/repo` workspace repo for Capstone Grill Me diff fetch |
| `GITHUB_READ_TOKEN` | Optional | Fine-grained read-only GitHub PAT for diff fetching |
| `GITHUB_WEBHOOK_SECRET` | Optional | HMAC-SHA256 secret verifying `POST /api/webhooks/github` |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | Optional | OpenAI-compatible endpoint for AI Tutor, Feynman & Grill Me |

---

## Documentation Index

- **[docs/BLUEPRINT.md](./docs/BLUEPRINT.md)** — Full system architecture, SQLite schema, WebSocket protocol, and deployment spec.
- **[AGENTS.md](./AGENTS.md)** — Engineering rules, stack lock, security guardrails, and verification workflow.
- **[CURRICULUM_SPEC.md](./CURRICULUM_SPEC.md)** — Pedagogical standard & file contract for authoring Git curriculum modules.
- **[docs/INPUT_SOAL.md](./docs/INPUT_SOAL.md)** — Quick guide for adding/editing modules & questions via the Curriculum Editor or Git JSON/YAML.
- **[PROGRESS.md](./PROGRESS.md)** — Build milestones and session handoff notes.
