# LearnForge Workspace Auto-Grading Setup

Copy `.github/workflows/grade.yml` from this folder into your separate `learnforge-workspace` repository at:

```text
learnforge-workspace/.github/workflows/grade.yml
```

## Required GitHub Repository Settings (in `learnforge-workspace`)

### Repository Variables (`Settings -> Secrets and variables -> Actions -> Variables`)
- `LEARNFORGE_CURRICULUM_REPO`: `owner/repo` of your LearnForge curriculum repository (used to sparse-checkout official `tests/grade.sh` scripts so local edits cannot tamper with tests).
- `LEARNFORGE_CURRICULUM_REF` *(optional)*: branch/tag to pull graders from (defaults to `main`).

### Repository Secrets (`Settings -> Secrets and variables -> Actions -> Secrets`)
- `LEARNFORGE_WEBHOOK_URL`: full HTTPS URL to your LearnForge server webhook endpoint, e.g. `https://learnforge.example.com/api/webhooks/github`.
- `LEARNFORGE_WEBHOOK_SECRET`: exact same HMAC-SHA256 secret configured in `GITHUB_WEBHOOK_SECRET` on your LearnForge server.
- `LEARNFORGE_CURRICULUM_TOKEN` *(optional)*: fine-grained read-only GitHub PAT (`Contents: Read-only`) if `LEARNFORGE_CURRICULUM_REPO` is private.

## Workspace Directory Convention

Submissions are auto-detected whenever you push changes under:

```text
modules/<module_id>/<unit_id>/
```

When a capstone unit passes `grade.sh` and reports `status: "passed"` with its `commit_sha`, LearnForge automatically unlocks **Grill Me** mode and fetches the commit diff via `GITHUB_READ_TOKEN`.
