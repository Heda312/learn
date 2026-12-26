# LearnForge Workspace Auto-Grading Workflow Template

Copy `.github/workflows/grade.yml` from this folder into your separate `learnforge-workspace` GitHub repository so every push under `modules/<module_id>/<unit_id>/` is graded against the official anti-tamper `tests/grade.sh` and reported back to LearnForge via HMAC-SHA256 webhook.

## Setup Instructions

1. Copy `.github/workflows/grade.yml` into your `learnforge-workspace` repo:
   ```bash
   mkdir -p /path/to/learnforge-workspace/.github/workflows
   cp templates/learnforge-workspace/.github/workflows/grade.yml /path/to/learnforge-workspace/.github/workflows/grade.yml
   ```
2. Configure the following **GitHub Actions Repository Secrets** in `learnforge-workspace` (**Settings -> Secrets and variables -> Actions**):
   - `LEARNFORGE_WEBHOOK_URL`: Public HTTPS URL to your LearnForge server webhook endpoint (e.g. `https://learn.example.com/api/webhooks/github`).
   - `LEARNFORGE_WEBHOOK_SECRET`: Must match `GITHUB_WEBHOOK_SECRET` in your LearnForge server `.env`.
   - `LEARNFORGE_CURRICULUM_REPO`: `owner/repo` slug of the official LearnForge curriculum repository (e.g. `your-user/learnforge`).
   - `LEARNFORGE_CURRICULUM_TOKEN` *(optional)*: Fine-grained PAT with **Contents: Read** on `LEARNFORGE_CURRICULUM_REPO` if your curriculum repo is private.
3. Push any lab or capstone submission under `modules/<module_id>/<unit_id>/` (created automatically by VS Code `Launch Lab`), or trigger **Actions -> LearnForge Auto-Grader -> Run workflow** manually.
