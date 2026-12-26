import { redactSecrets } from "./llmClient.js";

export const MAX_DIFF_CHARS = 12_000;
const MAX_CACHE_ENTRIES = 50;
const GITHUB_FETCH_TIMEOUT_MS = 8_000;

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function normalizeGitHubRepo(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;

  let slug = trimmed;
  const urlMatch = /^https?:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(
    trimmed,
  );
  if (urlMatch?.[1]) {
    slug = urlMatch[1];
  } else {
    slug = trimmed.replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
  }

  return REPO_SLUG_REGEX.test(slug) ? slug : null;
}

export interface GitHubDiffClientOptions {
  workspaceRepo?: string;
  readToken?: string;
  fetchImpl?: typeof fetch;
}

export interface GitHubDiffResult {
  ok: boolean;
  diff: string | null;
  note: string;
}

interface GitHubCommitFile {
  filename?: unknown;
  status?: unknown;
  patch?: unknown;
}

interface GitHubCommitApiPayload {
  sha?: unknown;
  commit?: { message?: unknown };
  files?: unknown;
}

function formatCommitFilesDiff(
  files: ReadonlyArray<GitHubCommitFile>,
  moduleId: string,
  unitId: string,
): string {
  const unitPrefix = `modules/${moduleId}/${unitId}/`;
  const matching = files.filter(
    (f) => typeof f.filename === "string" && f.filename.startsWith(unitPrefix),
  );
  const selected = matching.length > 0 ? matching : files;

  const chunks: string[] = [];
  for (const file of selected) {
    if (typeof file.filename !== "string") continue;
    const status = typeof file.status === "string" ? file.status : "modified";
    const patch =
      typeof file.patch === "string" && file.patch.length > 0
        ? file.patch
        : "(binary or patch omitted by GitHub API)";
    chunks.push(
      `--- a/${file.filename} (${status})\n+++ b/${file.filename}\n${patch}`,
    );
  }

  const combined = chunks.join("\n\n");
  if (combined.length <= MAX_DIFF_CHARS) {
    return combined;
  }
  return `${combined.slice(0, MAX_DIFF_CHARS)}\n\n... [diff truncated at ${MAX_DIFF_CHARS} chars]`;
}

export class GitHubDiffClient {
  private readonly workspaceRepo: string | null;
  private readonly readToken: string | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly cache = new Map<string, string>();

  constructor(options?: GitHubDiffClientOptions) {
    this.workspaceRepo = normalizeGitHubRepo(
      options?.workspaceRepo !== undefined
        ? options.workspaceRepo
        : process.env.GITHUB_WORKSPACE_REPO,
    );
    const rawToken =
      options?.readToken !== undefined
        ? options.readToken
        : process.env.GITHUB_READ_TOKEN;
    this.readToken = rawToken?.trim() || undefined;
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  public async fetchCommitDiff(params: {
    commitSha: string | null;
    moduleId: string;
    unitId: string;
  }): Promise<GitHubDiffResult> {
    if (!params.commitSha || params.commitSha.trim().length === 0) {
      return {
        ok: false,
        diff: null,
        note: "No commit SHA recorded for this capstone yet; reviewing against rubric and learner explanation.",
      };
    }

    if (!this.workspaceRepo) {
      return {
        ok: false,
        diff: null,
        note: "GITHUB_WORKSPACE_REPO is not configured; reviewing against capstone rubric.",
      };
    }

    if (!this.readToken) {
      return {
        ok: false,
        diff: null,
        note: "GITHUB_READ_TOKEN is not configured; reviewing against capstone rubric.",
      };
    }

    const cacheKey = `${this.workspaceRepo}@${params.commitSha}:${params.moduleId}/${params.unitId}`;
    const cached = this.cache.get(cacheKey);
    if (cached !== undefined) {
      return {
        ok: true,
        diff: cached,
        note: `Loaded cached commit diff for ${params.commitSha.slice(0, 7)}.`,
      };
    }

    const url = `https://api.github.com/repos/${this.workspaceRepo}/commits/${encodeURIComponent(params.commitSha)}`;

    try {
      const response = await this.fetchImpl(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.readToken}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "LearnForge-Server/1.0",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
      });

      if (!response.ok) {
        return {
          ok: false,
          diff: null,
          note: `GitHub API returned HTTP ${response.status} while fetching commit ${params.commitSha.slice(0, 7)}.`,
        };
      }

      const contentType = response.headers.get("content-type") ?? "";
      let formattedDiff = "";

      if (contentType.includes("application/json")) {
        const payload = (await response.json()) as GitHubCommitApiPayload;
        const files = Array.isArray(payload.files)
          ? (payload.files as GitHubCommitFile[])
          : [];
        formattedDiff = formatCommitFilesDiff(
          files,
          params.moduleId,
          params.unitId,
        );
      } else {
        const rawText = await response.text();
        formattedDiff =
          rawText.length <= MAX_DIFF_CHARS
            ? rawText
            : `${rawText.slice(0, MAX_DIFF_CHARS)}\n\n... [diff truncated at ${MAX_DIFF_CHARS} chars]`;
      }

      if (formattedDiff.trim().length === 0) {
        return {
          ok: false,
          diff: null,
          note: `Commit ${params.commitSha.slice(0, 7)} contained no textual patch diff.`,
        };
      }

      if (this.cache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey !== undefined) {
          this.cache.delete(oldestKey);
        }
      }
      this.cache.set(cacheKey, formattedDiff);

      return {
        ok: true,
        diff: formattedDiff,
        note: `Fetched commit diff for ${params.commitSha.slice(0, 7)}.`,
      };
    } catch (err) {
      const msg = redactSecrets(
        err instanceof Error ? err.message : String(err),
        [this.readToken],
      );
      return {
        ok: false,
        diff: null,
        note: `Could not fetch commit diff from GitHub: ${msg}`,
      };
    }
  }
}
