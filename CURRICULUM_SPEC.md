# CURRICULUM_SPEC.md — Single-File Authoring Manual for AI Curriculum Agents

> **Self-Contained Reference:** This single file contains **every rule, schema contract, JSON/YAML template, validator check, and language policy** required to add or update Learning Paths, Modules, Lessons, Assessments, Labs, and Capstones in LearnForge. An AI Agent reading **only this file** does NOT need to inspect `AGENTS.md`, `packages/shared`, `packages/validator`, or `docs/INPUT_SOAL.md`.

## Quick Prompt for Users (Copy & Paste)

```text
Baca CURRICULUM_SPEC.md lalu buatkan materi/modul baru berikut:
- Topik: <tulis topik materi/modul/soal di sini>
- Target Path / Module: <mis. fullstack-web / networking-infra / ai-ml-engineer atau module existing>

Ikuti semua aturan, schema, standar pedagogi, dan kebijakan bahasa di CURRICULUM_SPEC.md.
Jangan ubah file apa pun di apps/ atau packages/.
Jalankan `pnpm validate:curriculum` sampai PASS (exit code 0).
```

---

## 1. Hard Rules & Language Policy

### Hard Guardrails
1. **Curriculum Only:** NEVER create, edit, or delete any file inside `apps/` or `packages/` when authoring curriculum. Only touch files under `curriculum/`.
2. **Valid Kebab-Case IDs:** Every `path.id`, `milestone.id`, `module.id`, and `unit.id` MUST match `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
   - Module IDs MUST use a domain prefix: `web-*`, `net-*`, `ml-*`, or `core-*` (shared fundamentals).
   - Folder name MUST match `module.yaml` `id` (`curriculum/modules/<id>/module.yaml`).
   - Path filename stem MUST match path `id` (`curriculum/paths/<id>.yaml`).
3. **No Orphans & No Cycles:** Every module MUST be referenced by at least one milestone in `curriculum/paths/*.yaml`. Every ID in `prerequisites` MUST exist under `curriculum/modules/` with zero circular dependencies.
4. **Unix LF Line Endings for Shell Scripts:** Every `tests/grade.sh` MUST use LF (`\n`), start with `#!/usr/bin/env bash`, and pass `bash -n`.
5. **No Code Fabrication in Starters:** `starter/` files must compile/load cleanly as a starter skeleton, fail `tests/grade.sh` before being solved, and pass `tests/grade.sh` once solved properly.
6. **Optional UI Prototyping:** Modules can also be prototyped or uploaded as `.zip`/`.json` via the Web Portal's **Curriculum Editor** (`/editor`, SQLite Overlay) and exported via **Export `.zip`** when ready to commit under `curriculum/modules/<module_id>/`.

### Global Bilingual Language Policy
- **Prose (`id` default + `en` pair):** Provide BOTH English and Bahasa Indonesia (`*_id` / `*.id.md`) for all prose:
  - Learning Path `description` + `description_id`
  - Lesson Markdown `lessons/01-<slug>.md` + `lessons/01-<slug>.id.md` (wired via `file` + `file_id`)
  - Feynman prompts `feynman_prompt` + `feynman_prompt_id`
  - Assessments (`pretest.json` & `posttest.json`): `prompt`/`prompt_id`, `explanation`/`explanation_id`, item/option `text`/`text_id`
  - Capstone `README.md` + `README.id.md`, `grill_me_focus`/`grill_me_focus_id`, and `rubric.json` (`pass_criteria`/`pass_criteria_id`, `grill_me_questions`/`grill_me_questions_id`)
- **Proper Names & Technical Terms ALWAYS in English:**
  - NEVER translate Learning Path `title`, Milestone `title`, Module `title`, Lesson `title`, Lab `title`, or Capstone `title` (omit `title_id` — canonical English `title` is used globally).
  - Keep code, identifiers, CLI flags, HTTP status codes, SQL/ML/networking terminology, and protocol names in English inside Indonesian prose.

---

## 2. Existing Repository Map (Paths & Modules)

Before adding a module, either attach it to an existing path/milestone below or add a new milestone/path under `curriculum/paths/`:

| Learning Path (`curriculum/paths/<id>.yaml`) | Existing Milestones (`id`) | Existing Modules (`id`) |
| :--- | :--- | :--- |
| `fullstack-web` | `m1-http-rest-internals`, `m2-sql-transactions-indexing`, `m3-edge-reverse-proxy` | `web-http-rest-internals`, `web-sql-transactions-indexing`, `net-docker-reverse-proxy` |
| `networking-infra` | `m1-wire-protocol-foundations`, `m2-docker-dns-reverse-proxy` | `web-http-rest-internals`, `net-docker-reverse-proxy` |
| `ai-ml-engineer` | `m1-optimization-and-eval-rigor`, `m2-inference-api-and-gateway` | `ml-gradient-descent-eval`, `web-http-rest-internals`, `net-docker-reverse-proxy` |
| `sample` *(demo/test fixture — do not modify)* | — | `sample-http` |

*(If adding to an existing path, read that single `curriculum/paths/<id>.yaml` first so you preserve existing milestones.)*

---

## 3. Required Directory Layout

```text
curriculum/
├── paths/
│   └── <path_id>.yaml                     # Path playlist referencing module IDs
└── modules/
    └── <module_id>/                       # Folder name === module.yaml id
        ├── module.yaml                    # Metadata, prerequisites, thresholds, units
        ├── pretest.json                   # Applied diagnostics (5-8 questions)
        ├── posttest.json                  # Interactive practical test (6-10 questions)
        ├── lessons/
        │   ├── 01-<slug>.md               # English lesson (Mermaid / step-through + Feynman)
        │   └── 01-<slug>.id.md            # Indonesian lesson (same structure & step-through)
        ├── labs/
        │   ├── lab-0-<slug>/              # Mandatory under_the_hood lab
        │   │   ├── starter/               # Starter files copied to learner workspace
        │   │   └── tests/grade.sh         # Automated grader (exit 0 = pass)
        │   ├── lab-1-<slug>/              # Case 1: clean_build
        │   ├── lab-2-<slug>/              # Case 2: messy_reality
        │   └── lab-3-<slug>/              # Case 3: production_fire (break-fix)
        └── capstone/
            ├── README.md                  # English project brief & acceptance criteria
            ├── README.id.md               # Indonesian project brief & acceptance criteria
            ├── rubric.json                # Pass criteria & AI Grill Me questions
            ├── starter/                   # Starter files for VS Code Launch Lab
            └── tests/grade.sh             # Automated capstone grader
```

**Progress Weights (computed dynamically on read):**
- `feynman` units: **10%**
- `lab` units: **40%**
- `posttest`: **20%**
- `capstone`: **30%**
- Scoring `>= pass_thresholds.pretest_skip_score` (default `80`) on `pretest` auto-skips basic units (`feynman`, `under_the_hood`, `clean_build`) without downgrading already passed units.

---

## 4. Exact Schema Contracts (Zod Source of Truth)

### 4.1 Learning Path (`curriculum/paths/<path_id>.yaml`)

Required fields:
- `id`: kebab-case string (MUST equal filename stem without `.yaml`)
- `title`: non-empty string (**English**)
- `description`: non-empty string (English)
- `description_id`: optional non-empty string (Bahasa Indonesia — **always include**)
- `milestones`: non-empty array of:
  - `id`: kebab-case string
  - `title`: non-empty string (**English**)
  - `modules`: non-empty array of existing `<module_id>` strings

```yaml
id: fullstack-web
title: "Fullstack Web Engineering"
description: "Master HTTP wire framing, production REST API semantics, SQL indexing & ACID transactions, and edge reverse-proxy delivery from first principles."
description_id: "Kuasai HTTP wire framing, semantik REST API produksi, SQL indexing & transaksi ACID, serta pengiriman traffic via edge reverse proxy dari prinsip dasar."
milestones:
  - id: m1-http-rest-internals
    title: "Milestone 1: HTTP Framing & Production REST APIs"
    modules:
      - web-http-rest-internals
```

---

### 4.2 Module Manifest (`curriculum/modules/<module_id>/module.yaml`)

Allowed enum values:
- `domain` & `lab_runtime`: `"web"` | `"network"` | `"ml"`
- `difficulty`: `"beginner"` | `"intermediate"` | `"advanced"`
- `unit.type`: `"feynman"` | `"lab"` | `"capstone"`
- `lab.level`: `"under_the_hood"` | `"clean_build"` | `"messy_reality"` | `"production_fire"`

Required top-level fields:
- `id`: kebab-case string (MUST equal directory name)
- `title`: non-empty string (**English**)
- `domain`: `"web"` | `"network"` | `"ml"`
- `difficulty`: `"beginner"` | `"intermediate"` | `"advanced"`
- `estimated_hours`: positive number (e.g., `6` or `8`)
- `prerequisites`: array of existing module IDs (use `[]` if none)
- `pass_thresholds`: `{ pretest_skip_score: 0..100, posttest_pass_score: 0..100 }` (standard: `80` / `80`)
- `units`: non-empty array with unique `id` per unit:
  - **`feynman` unit:** `id`, `type: "feynman"`, `title` (English), `file` (relative path e.g. `lessons/01-slug.md`), `file_id` (e.g. `lessons/01-slug.id.md`), `feynman_prompt` (EN), `feynman_prompt_id` (ID)
  - **`lab` unit:** `id` (MUST match `labs/<id>/`), `type: "lab"`, `level`, `lab_runtime`, `title` (English), optional `ml_thresholds` (required for `ml` labs; each metric has `min` and/or `max` with `min <= max`)
  - **`capstone` unit:** `id`, `type: "capstone"`, `lab_runtime`, `title` (English), optional `grill_me_focus` (EN array) + `grill_me_focus_id` (ID array), optional `ml_thresholds`

```yaml
id: web-caching-rate-limiting
title: "HTTP Caching, Idempotency & Rate Limiting Internals"
domain: web
difficulty: intermediate
estimated_hours: 7
prerequisites:
  - web-http-rest-internals
pass_thresholds:
  pretest_skip_score: 80
  posttest_pass_score: 80
units:
  - id: lesson-1-cache-control-etags
    type: feynman
    title: "HTTP Cache-Control, ETags & Thundering Herd Mitigation"
    file: lessons/01-cache-control-etags.md
    file_id: lessons/01-cache-control-etags.id.md
    feynman_prompt: "Explain in 2-3 sentences why TTL expiry on a hot cache key triggers a thundering herd and how request coalescing or stale-while-revalidate prevents database collapse."
    feynman_prompt_id: "Jelaskan dalam 2-3 kalimat mengapa kedaluwarsa TTL pada hot cache key memicu thundering herd dan bagaimana request coalescing atau stale-while-revalidate mencegah database collapse."
  - id: lab-0-token-bucket-from-scratch
    type: lab
    level: under_the_hood
    lab_runtime: web
    title: "Lab 0: Token Bucket & Sliding Window Limiter From Scratch"
  - id: lab-1-clean-etag-cache-middleware
    type: lab
    level: clean_build
    lab_runtime: web
    title: "Case 1 (Clean Build): Conditional GET, ETag Validation & Cache-Control Headers"
  - id: lab-2-messy-clock-skew-stampede
    type: lab
    level: messy_reality
    lab_runtime: web
    title: "Case 2 (Messy Reality): Concurrent Cache Stampede & Partial Upstream Failure"
  - id: lab-3-fire-poisoned-shared-cache
    type: lab
    level: production_fire
    lab_runtime: web
    title: "Case 3 (Production Fire): Cross-User Response Leak via Missing Vary Header"
  - id: capstone-edge-cache-rate-gateway
    type: capstone
    lab_runtime: web
    title: "Mini Capstone: Rate-Limited Caching HTTP Gateway"
    grill_me_focus:
      - "Why did you choose token bucket over fixed-window counting for burst traffic?"
      - "How does your cache key prevent cross-tenant data leakage when Authorization headers are present?"
    grill_me_focus_id:
      - "Mengapa Anda memilih token bucket dibandingkan fixed-window counting untuk menangani burst traffic?"
      - "Bagaimana cache key Anda mencegah kebocoran data lintas tenant saat header Authorization ada?"
```

**For `domain: ml` labs/capstones, attach `ml_thresholds` like this:**
```yaml
    ml_thresholds:
      val_f1:
        min: 0.78
        max: 0.95
      val_loss:
        max: 0.45
      baseline_beat:
        min: 0.25
```

---

### 4.3 Assessments (`pretest.json` & `posttest.json`)

- `pretest.json`: **5–8 questions**, `test_type: "pretest"`.
- `posttest.json`: **6–10 questions**, `test_type: "posttest"`.
- `module_id` MUST exactly match `module.yaml` `id`.
- Every `question.id` MUST be unique within the file.
- **Zero trivia** (never ask "What does HTTP stand for?"). Mix all 4 diagnostic kinds across each test:

#### Strict Cross-Field Validation Rules
1. **`spot_the_bug`:**
   - `code`: multiline string (`\n`-separated).
   - `correct_lines`: array of **1-based** positive integers, no duplicates, every number `<=` total line count of `code`.
2. **`parsons_order`:**
   - `items`: at least 2 items, each with unique `id`, `text` (EN), `text_id` (ID).
   - `correct_order`: array containing **every `item.id` exactly once** in the true logical order.
3. **`config_fix`:**
   - `template_with_blank`: code/config/command snippet with `____` marking the blank.
   - `accepted_patterns`: at least 1 valid **JavaScript RegExp** string (validated with `new RegExp(pattern)` — remember to double-escape backslashes in JSON, e.g. `"^\\\\s*..."`).
4. **`scenario_choice`:**
   - `options`: at least 2 options, each with unique `id`, `text` (EN), `text_id` (ID).
   - `correct_option_id`: MUST match one of `options[].id`.

#### Complete Valid Assessment Template (All 4 Kinds)
```json
{
  "module_id": "web-caching-rate-limiting",
  "test_type": "pretest",
  "questions": [
    {
      "id": "pre-q1-missing-vary",
      "kind": "spot_the_bug",
      "prompt": "This HTTP response handler accidentally caches private user responses in a shared CDN. Select the buggy line.",
      "prompt_id": "Handler respons HTTP ini secara tidak sengaja menyimpan respons privat pengguna di shared CDN. Pilih baris yang mengandung bug.",
      "language": "javascript",
      "code": "function sendProfile(res, user) {\n  res.setHeader('Content-Type', 'application/json');\n  res.setHeader('Cache-Control', 'public, max-age=300');\n  res.end(JSON.stringify(user));\n}",
      "correct_lines": [3],
      "explanation": "Setting 'public' allows shared proxies/CDNs to serve one user's profile to another. Use 'private, no-store' for authenticated user payloads.",
      "explanation_id": "Mengatur 'public' memungkinkan shared proxy/CDN menyajikan profil satu pengguna ke pengguna lain. Gunakan 'private, no-store' untuk payload pengguna terautentikasi."
    },
    {
      "id": "pre-q2-conditional-get-order",
      "kind": "parsons_order",
      "prompt": "Order the server steps when handling a conditional GET request with an If-None-Match header.",
      "prompt_id": "Urutkan langkah server saat menangani request conditional GET dengan header If-None-Match.",
      "items": [
        { "id": "s1", "text": "Compute or look up the current resource ETag", "text_id": "Hitung atau ambil ETag resource saat ini" },
        { "id": "s2", "text": "Compare the client's If-None-Match value against the current ETag", "text_id": "Bandingkan nilai If-None-Match klien dengan ETag saat ini" },
        { "id": "s3", "text": "Return 304 Not Modified with empty body on match, or 200 OK with body and new ETag on mismatch", "text_id": "Kembalikan 304 Not Modified dengan body kosong jika cocok, atau 200 OK dengan body dan ETag baru jika berbeda" }
      ],
      "correct_order": ["s1", "s2", "s3"],
      "explanation": "The server must know the current ETag before comparing If-None-Match and deciding between 304 and 200.",
      "explanation_id": "Server harus mengetahui ETag saat ini sebelum membandingkan If-None-Match dan memutuskan antara 304 atau 200."
    },
    {
      "id": "pre-q3-retry-after-status",
      "kind": "config_fix",
      "prompt": "Fill in the RFC-compliant HTTP status code when rejecting a client that exceeded its rate limit.",
      "prompt_id": "Lengkapi HTTP status code sesuai RFC saat menolak klien yang melampaui batas rate limit.",
      "template_with_blank": "res.writeHead(____, { 'Retry-After': '30' });",
      "accepted_patterns": ["^429$"],
      "explanation": "HTTP 429 Too Many Requests signals rate limiting alongside Retry-After; 503 indicates server unavailability rather than client quota exhaustion.",
      "explanation_id": "HTTP 429 Too Many Requests menandakan rate limiting bersama Retry-After; 503 menandakan ketidaksediaan server, bukan kuota klien yang habis."
    },
    {
      "id": "pre-q4-stampede-root-cause",
      "kind": "scenario_choice",
      "prompt": "Every 5 minutes, database CPU spikes to 100% for 8 seconds even though average traffic is constant. What is the most likely root cause?",
      "prompt_id": "Setiap 5 menit, CPU database melonjak ke 100% selama 8 detik padahal rata-rata traffic konstan. Apa akar penyebab yang paling mungkin?",
      "options": [
        { "id": "opt-a", "text": "Synchronized 5-minute TTL expiration on hot keys triggers a cache stampede of concurrent DB rebuilds", "text_id": "Kedaluwarsa TTL 5 menit yang serentak pada hot key memicu cache stampede dari rebuild DB secara bersamaan" },
        { "id": "opt-b", "text": "TCP slow start resets every 300 seconds on localhost connections", "text_id": "TCP slow start melakukan reset setiap 300 detik pada koneksi localhost" },
        { "id": "opt-c", "text": "ETag hashing runs in O(n^2) time inside the browser", "text_id": "Hashing ETag berjalan dalam waktu O(n^2) di dalam browser" }
      ],
      "correct_option_id": "opt-a",
      "explanation": "When a hot key's 300s TTL expires, hundreds of simultaneous misses query the DB at once. Add TTL jitter, single-flight coalescing, or stale-while-revalidate.",
      "explanation_id": "Saat TTL 300 detik pada hot key habis, ratusan cache miss serentak langsung menembak DB bersamaan. Tambahkan TTL jitter, single-flight coalescing, atau stale-while-revalidate."
    }
  ]
}
```

---

### 4.4 Lesson Markdown (`lessons/01-<slug>.md` + `lessons/01-<slug>.id.md`)

Avoid textbook fluff. Every lesson (both EN and ID files) MUST follow this 5-section progression:
1. **The Real-World Problem:** Start with a concrete engineering incident or bottleneck.
2. **How It Works Under the Hood:** Concise mechanics with **at least one** visual block:
   - A `mermaid` fenced diagram (sequence, flowchart, or architecture), **OR**
   - A `step-through` fenced JSON block strictly matching `StepThroughBlockSchema` (validated by `pnpm validate:curriculum` in BOTH `.md` and `.id.md`!):
     ````markdown
     ```step-through
     {
       "title": "TCP 3-Way Handshake",
       "steps": [
         {
           "label": "1. SYN",
           "state": "Client -> Server (seq=100)",
           "note": "Client initiates connection and announces initial sequence number."
         },
         {
           "label": "2. SYN-ACK",
           "state": "Server -> Client (seq=300, ack=101)",
           "note": "Server acknowledges client seq and sends its own."
         },
         {
           "label": "3. ACK",
           "state": "Client -> Server (ack=301)",
           "note": "Connection ESTABLISHED; HTTP payload can now flow."
         }
       ]
     }
     ```
     ````
     *(Required keys: `title` non-empty string, `steps` non-empty array of `{ label, state, note }` — all non-empty strings. In `.id.md`, translate `note` to Indonesian while keeping `title` and technical terms in English.)*
3. **Trade-offs & When NOT to Use:** Latency, memory, consistency, and failure modes.
4. **Production Anti-Patterns:** 2–3 real production bugs with short before/after snippets.
5. **Feynman Gate Prompt:** Matches `feynman_prompt` (in `.md`) / `feynman_prompt_id` (in `.id.md`) in `module.yaml`. Must ask for a 2–3 sentence causal explanation (never "define X").

---

### 4.5 Capstone (`capstone/README.md`, `capstone/README.id.md`, `capstone/rubric.json`)

- `capstone/README.md` & `capstone/README.id.md`: Real-world project brief, requirements, starter file layout, how to run tests locally, and acceptance criteria.
- `capstone/rubric.json` (`CapstoneRubricSchema`):
  - `module_id`: MUST match `module.yaml` `id`
  - `pass_criteria`: non-empty string array (EN)
  - `pass_criteria_id`: non-empty string array (ID)
  - `grill_me_questions`: non-empty string array (EN — architectural "why/trade-off/trace failure" questions)
  - `grill_me_questions_id`: non-empty string array (ID)

```json
{
  "module_id": "web-caching-rate-limiting",
  "pass_criteria": [
    "Enforces per-client token bucket limits and returns 429 with Retry-After",
    "Never caches Authorization-bearing responses in shared cache and validates If-None-Match"
  ],
  "pass_criteria_id": [
    "Menerapkan batas token bucket per klien dan mengembalikan 429 beserta Retry-After",
    "Tidak pernah menyimpan respons ber-Authorization di shared cache dan memvalidasi If-None-Match"
  ],
  "grill_me_questions": [
    "Why does a fixed-window counter allow a 2x traffic burst across window boundaries, and how does your limiter avoid it?",
    "Trace what happens if two concurrent requests arrive right after a cached item expires."
  ],
  "grill_me_questions_id": [
    "Mengapa fixed-window counter mengizinkan lonjakan traffic 2x di perbatasan jendela waktu, dan bagaimana limiter Anda menghindarinya?",
    "Telusuri apa yang terjadi jika dua request bersamaan tiba tepat setelah item cache kedaluwarsa."
  ]
}
```

---

## 5. Pedagogical Standards, Difficulty Rubric & Domain Lab Rules

### A. Mandatory 4-Lab Progression (`lab-0` through `lab-3`)
1. **`under_the_hood` (`lab-0-*`):** Build the underlying mechanism from first principles BEFORE high-level frameworks:
   - **`web`:** Raw TCP/HTTP framing, manual router/middleware, raw SQL queries, or native Fetch/DOM.
   - **`network`:** Manual Linux networking (`ip route`, `iptables`, `dig`, `ss`, raw sockets) in minimal containers before Nginx/Traefik.
   - **`ml`:** Pure NumPy math/algorithms (gradient descent, loss functions, split hygiene) before Scikit-Learn/PyTorch.
2. **`clean_build` (`lab-1-*`):** Clean production-grade implementation on happy-path inputs.
3. **`messy_reality` (`lab-2-*`):** Null/dirty inputs, timeouts, concurrency/race conditions, malformed headers, or imbalanced/noisy ML data.
4. **`production_fire` (`lab-3-*`):** Pre-broken codebase or misconfigured Docker topology with realistic failure symptoms & logs; learner diagnoses and fixes.

### B. Module Difficulty Rubric (`difficulty` in `module.yaml`)

| Level | Prerequisite Expectation | Technical Depth & System Scope | Typical Failure Modes |
| :--- | :--- | :--- | :--- |
| **`beginner`** | Usually `prerequisites: []` (entry point / standalone foundation). | Single core protocol, primitive, or single-process mental model built from first principles. | Framing/parsing bugs, malformed inputs, contract/status mismatches, single-node timeouts. |
| **`intermediate`** | Usually `>= 1` `beginner` prerequisite, or coupled internal mechanics within one domain. | Query plans + ACID locking, numerical optimization + split hygiene + imbalanced eval, stateful concurrency. | Race conditions, lock contention, N+1 stalls, preprocessing/target-proxy leakage, threshold trade-offs. |
| **`advanced`** | Builds on foundational/intermediate prerequisite(s). | Multi-service/multi-network topologies, defense-in-depth security, failover/resilience, cohort drift calibration. | Network isolation breaches, proxy routing loops, 502/504 cascades, header spoofing, rate-limit bursts. |

**Consistency Rule:** Do not assign a lower difficulty tier than any module listed in `prerequisites`.

### C. Domain-Specific Lab Requirements
- **Web Dev (`lab_runtime: web`):** Use realistic HTTP status codes, input validation, and self-contained tests (pure Node `node:test`/script, `vitest`, or `pytest`) that run offline without external paid APIs.
- **Networking (`lab_runtime: network`):**
  - `starter/docker-compose.yml` is **REQUIRED by the validator** for every `lab_runtime: network` lab.
  - Use lightweight images (`alpine`, `nginx:alpine`, `nicolaka/netshoot`, etc.) with no privileged host-network port conflicts.
  - `production_fire` labs MUST ship intentionally broken configs.
  - `tests/grade.sh` MUST include `trap 'docker compose down -v >/dev/null 2>&1 || true' EXIT`.
- **AI / ML (`lab_runtime: ml`):**
  - Small CPU-friendly datasets run locally in VS Code (pure NumPy preferred for `lab-0`).
  - Include a Colab-ready `.ipynb` notebook (plus `.py` module) with a final helper cell writing `metrics.json` compatible with `POST /api/labs/ml-report` (`{ moduleId, labId, metrics, sanityChecks: { scaler_fit_on_train_only, no_target_leakage } }`).
  - Populate `ml_thresholds` on the unit in `module.yaml`.
  - `tests/grade.sh` MUST enforce both metric thresholds AND at least one active anti-leakage / perturbation sanity gate.

### D. Grader Contract (`tests/grade.sh`)
- Invoked as `bash tests/grade.sh <submission_dir>` (`SUBMISSION_DIR="${1:-.}"`).
- MUST exit `0` **only** when all functional and edge-case checks pass; exit non-zero with clear diagnostic output on failure.
- MUST include **at least 1 negative / edge-case test** (e.g., invalid input, leakage sentinel, isolation check, timeout check).
- Verify manually (when runtime is available) that `grade.sh` **FAILS** on unmodified `starter/` files and **PASSES** on a reference solution.

---

## 6. Complete Validator Checklist (`pnpm validate:curriculum`)

Every check enforced automatically by `@learnforge/validator`:
1. `curriculum/modules/<dir>/module.yaml` exists, parses as valid YAML, matches `ModuleSchema`, and `module.id === <dir>`.
2. `pretest.json` and `posttest.json` exist, match `AssessmentFileSchema` (all 4 kinds + cross-field checks), `module_id === module.id`, `test_type` matches filename, and all `question.id` are unique.
3. Every `unit.id` in `module.yaml` is unique; no lesson path escapes the module directory.
4. Every `feynman` unit's `file` (and `file_id` / derived `.id.md` if present) exists, is non-empty, and all ```` ```step-through ```` blocks parse as valid JSON matching `StepThroughBlockSchema`.
5. Every `lab` unit has `labs/<unit.id>/starter/` (non-empty directory) and non-empty `labs/<unit.id>/tests/grade.sh`; if `lab_runtime: network`, `labs/<unit.id>/starter/docker-compose.yml` exists and is non-empty.
6. Every `capstone` unit has `capstone/starter/`, non-empty `capstone/tests/grade.sh`, valid `capstone/rubric.json` (`module_id === module.id`), and valid `capstone/README.id.md` (if present, non-empty + valid `step-through` blocks).
7. Every `curriculum/paths/<stem>.yaml` matches `LearningPathSchema`, `path.id === <stem>`, no duplicate path IDs, and every referenced module exists.
8. Every module is registered in at least one learning path (zero orphans), every prerequisite exists, and the prerequisite graph is acyclic (zero circular dependencies).

### Mandatory Final Verification Steps
1. Run `pnpm validate:curriculum` — MUST exit `0` (`PASS`).
2. Verify all `.sh` files use LF endings and pass syntax check (`bash -n` if bash is available).
3. Remind the user to click **Sync Curriculum** in the Web Portal (or `POST /api/curriculum/sync`) so the running server reloads the new module immediately without rebuilding.
