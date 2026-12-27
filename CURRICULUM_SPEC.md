# CURRICULUM_SPEC.md — Authoring Manual for AI Curriculum Agents

> Use this specification whenever adding or updating learning paths and modules under `curriculum/`.
> **Hard Rule:** When authoring curriculum, DO NOT modify any code inside `apps/` or `packages/`.
> **Language Policy:** All module and material prose (Learning Path descriptions, Lesson Markdown `lessons/*.id.md` + `lessons/*.md`, Feynman prompts, Assessments, Capstones `capstone/README.id.md` + `capstone/README.md`, and Rubrics) follows the active application language (`id` / `en`) with **Bahasa Indonesia (`id`) as the default**. **Proper names** (Learning Path titles, Milestone titles, Module titles, Lesson/Material titles, Lab titles, Capstone titles) and **technical terms** (protocols, identifiers, code, engineering terminology) MUST ALWAYS remain in **English** globally (do NOT translate `title` into `title_id`). You can also prototype or upload `.zip`/`.json` modules safely in the Web Portal's **Curriculum Editor** (`/editor`, SQLite Overlay) and use **Export `.zip`** when ready to commit a module under `curriculum/modules/<module_id>/`.

## 1. Required Directory Layout

Every module lives at `curriculum/modules/<module_id>/` (kebab-case, prefixed by domain: `web-*`, `net-*`, `ml-*`, or `core-*` for shared fundamentals):

```text
curriculum/
├── paths/
│   └── <path_id>.yaml                # Learning Path playlist referencing module IDs
└── modules/
    └── <module_id>/
        ├── module.yaml               # Metadata, prerequisites, pass thresholds, units
        ├── pretest.json              # Applied diagnostics (5-8 questions)
        ├── posttest.json             # Interactive practical test (6-10 questions)
        ├── lessons/
        │   └── 01-<slug>.md          # Theory + Mermaid/Step-Through + Feynman Gate
        ├── labs/
        │   ├── lab-0-<slug>/         # Mandatory Under-the-Hood lab
        │   │   ├── starter/          # Clean starter files copied to user workspace
        │   │   └── tests/grade.sh    # Automated grader (exit 0 = pass)
        │   ├── lab-1-<slug>/         # Case 1 (clean_build)
        │   ├── lab-2-<slug>/         # Case 2 (messy_reality)
        │   └── lab-3-<slug>/         # Case 3 (production_fire / break-fix)
        └── capstone/
            ├── README.md             # Real-world project brief & acceptance criteria
            ├── rubric.json           # Architectural checklist for AI Grill Me mode
            ├── starter/
            └── tests/grade.sh
```

## 2. Pedagogical Standards (Anti AI-Slop)

### A. Under-the-Hood First (`lab-0` is Mandatory)
Before introducing high-level frameworks or libraries, `lab-0` MUST make the learner build the underlying mechanism from first principles:
- **Web Dev (`web`):** Raw TCP/HTTP parsing, manual routing/middleware, raw SQL queries, or native browser DOM/Fetch before frameworks.
- **Networking (`network`):** Manual Linux networking (`ip route`, `iptables`, `dig`, `ss`, raw sockets) inside minimal Linux containers before Nginx/Traefik/Kubernetes.
- **AI / ML (`ml`):** Pure NumPy implementation of core math/algorithms (e.g., gradient descent, loss functions, cosine similarity, train/val split logic) before Scikit-Learn/PyTorch.

### B. Lesson Markdown Structure (`lessons/*.md`)
Avoid textbook fluff and generic introductions. Every lesson MUST follow this exact progression:
1. **The Real-World Problem:** Start with a concrete engineering failure or bottleneck that forced this concept to exist.
2. **How It Works Under the Hood:** Concise mechanics supported by **at least one** visual block:
   - A standard `mermaid` fenced block (sequence, flowchart, or architecture diagram), **OR**
   - A `step-through` fenced JSON block (rendered interactively by `apps/web`) using this exact contract:
     ```step-through
     {
       "title": "TCP 3-Way Handshake",
       "steps": [
         { "label": "1. SYN", "state": "Client -> Server (seq=100)", "note": "Client initiates connection and announces initial sequence number." },
         { "label": "2. SYN-ACK", "state": "Server -> Client (seq=300, ack=101)", "note": "Server acknowledges client seq and sends its own." },
         { "label": "3. ACK", "state": "Client -> Server (ack=301)", "note": "Connection ESTABLISHED; HTTP payload can now flow." }
       ]
     }
     ```
3. **Trade-offs & When NOT to Use:** Explicit constraints, latency/memory costs, and failure modes.
4. **Production Anti-Patterns:** 2–3 real bugs engineers hit in production with short before/after snippets.
5. **Feynman Gate Prompt:** Matches `feynman_prompt` in `module.yaml`—asks the learner to explain a causal mechanism in 2–3 sentences in their own words (never "define X").

### C. 3-Level Real-Case Progression
After `lab-0`, labs MUST escalate through realistic engineering scenarios (`level` in `module.yaml`):
1. **`clean_build` (Case 1):** Standard production-grade implementation on happy-path inputs.
2. **`messy_reality` (Case 2):** Dirty/null data, API timeouts, race conditions, malformed headers, or imbalanced/noisy ML datasets.
3. **`production_fire` (Case 3):** Pre-broken codebase or misconfigured Docker topology accompanied by realistic symptoms and error logs; learner must diagnose and fix.

### D. Module Difficulty Classification Rubric (`difficulty` in `module.yaml`)
Every module MUST declare one of 3 difficulty tiers (`beginner`, `intermediate`, or `advanced`) based on the combination of **prerequisite position** and **technical depth / system scope**:

| Level | Prerequisite Expectation | Technical Depth & System Scope | Typical Failure Modes Covered |
| :--- | :--- | :--- | :--- |
| **`beginner`** | Typically `prerequisites: []` (path entry point or standalone core foundation). | Focuses on one core protocol, primitive, or single-process mental model built from first principles before adding multi-system coordination. | Framing/parsing bugs, malformed inputs, basic contract/status mismatches, single-node timeouts. |
| **`intermediate`** | Usually builds on `>= 1` `beginner` prerequisite, or combines multiple interacting internal mechanics within a single domain. | Coordinates coupled mechanisms such as query plans + ACID locking, numerical optimization + split hygiene + imbalanced evaluation, or stateful concurrency. | Race conditions (e.g., double-spend), lock contention, N+1 stalls, preprocessing/target-proxy data leakage, threshold trade-offs. |
| **`advanced`** | Builds on foundational/intermediate prerequisite(s) (`>= 1` prerequisite preferred) and assumes solid grasp of underlying protocols or data pipelines. | Spans multi-service/multi-network topologies, defense-in-depth security, failover/resilience, or strict production calibration and architectural trade-offs. | Network isolation breaches, proxy routing loops, 502/504 failover cascades, header spoofing, rate-limit bursts, production cohort drift. |

**Consistency Rule:** Avoid assigning a lower difficulty tier to a module than any of its `prerequisites` (for example, a `beginner` module should not depend on an `intermediate` or `advanced` prerequisite).

## 3. Domain-Specific Lab Requirements
- **Web Dev (`lab_runtime: web`):** Include realistic HTTP status codes, validation, and integration tests (`vitest` or `pytest`).
- **Networking (`lab_runtime: network`):** Starter MUST include a self-contained `docker-compose.yml` running lightweight images (`alpine`, `nginx:alpine`, `nicolaka/netshoot`, etc.) with no privileged host network conflicts. `production_fire` labs MUST ship intentionally broken configs.
- **AI / ML (`lab_runtime: ml`):**
  - Small/CPU-friendly datasets run locally in VS Code.
  - Heavy-compute notebooks MUST include a final helper cell that writes `metrics.json` (metric scores + split metadata) and can POST to `POST /api/labs/ml-report` or commit to GitHub.
  - `tests/grade.sh` MUST enforce both a **metric threshold** (e.g., F1 >= 0.80) and at least one **sanity gate** (e.g., verify scaler fit only on training split / no target leakage / non-trivial baseline beat).

## 4. Web Assessment Rules (`pretest.json` & `posttest.json`)
Zero definition-memorization trivia (e.g., never ask "What does HTTP stand for?"). Every question MUST test diagnostic or architectural judgment using ONLY the 4 Zod-validated kinds from `packages/shared`:
- **`spot_the_bug`:** Click the exact line number(s) containing a logic bug, security flaw, misconfiguration, or data leakage.
- **`parsons_order`:** Reorder shuffled troubleshooting steps, middleware execution order, or ML pipeline stages.
- **`config_fix`:** Fill in a missing/broken single line of code, SQL, Nginx config, or shell command validated via `accepted_patterns` (regex/exact).
- **`scenario_choice`:** Choose the right trade-off or root cause given a real log excerpt, metric table, or system constraint.

Every question MUST include a concise `explanation` teaching *why* the answer is right and *why* the main distractor fails.

## 5. Grader Contract (`tests/grade.sh`) & Capstone Rubric
- Every lab and capstone MUST include `tests/grade.sh` that accepts the submission directory as `$1` (`bash grade.sh <submission_dir>`).
- `grade.sh` MUST exit `0` only on full pass, print clear diagnostic output on failure, clean up any Docker containers it starts (`trap "docker compose down -v" EXIT`), and include **at least 1 negative/edge-case test**.
- Every capstone MUST include `capstone/rubric.json` containing:
  ```json
  {
    "module_id": "net-http-internals",
    "pass_criteria": ["Handles upstream timeout gracefully", "Healthcheck removes dead container"],
    "grill_me_questions": [
      "Why did you pick this specific upstream timeout value, and what breaks if it is 10x larger?",
      "Trace what happens to in-flight requests if one backend container crashes mid-response."
    ]
  }
  ```

## 6. Mandatory Validation Checklist
Before completing any curriculum authoring task:
1. Ensure the module ID is registered inside at least one Learning Path under `curriculum/paths/*.yaml`.
2. Ensure every `prerequisites` ID exists as a valid module ID (no circular dependencies).
3. Run `pnpm validate:curriculum` and fix all schema, path, or missing-file errors until exit code is `0`.