export interface GitHubDiffResult {
  ok: boolean;
  diff: string | null;
  truncated: boolean;
  error?: string;
}

export interface GitHubDiffFetcher {
  fetchCommitDiff(commitSha: string): Promise<GitHubDiffResult>;
}

export interface RestGitHubDiffFetcherOptions {
  workspaceRepo?: string;
  readToken?: string;
  apiBaseUrl?: string;
  maxDiffChars?: number;
  maxDiffLines?: number;
  timeoutMs?: number;
}

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SHA_PATTERN = /^[0-9a-f]{7,40}$/i;
const DEFAULT_MAX_DIFF_CHARS = 12_000;
const DEFAULT_MAX_DIFF_LINES = 250;
const DEFAULT_TIMEOUT_MS = 10_000;

export function truncateDiffForPrompt(
  rawDiff: string,
  maxLines: number = DEFAULT_MAX_DIFF_LINES,
  maxChars: number = DEFAULT_MAX_DIFF_CHARS,
): { diff: string; truncated: boolean } {
  const normalized = rawDiff.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  let truncated = false;

  let selected = normalized;
  if (lines.length > maxLines) {
    selected = lines.slice(0, maxLines).join("\n");
    truncated = true;
  }

  if (selected.length > maxChars) {
    selected = selected.slice(0, maxChars);
    truncated = true;
  }

  return {
    diff: truncated ? `${selected}\n... [diff truncated for token budget]` : selected,
    truncated,
  };
}

export class RestGitHubDiffFetcher implements GitHubDiffFetcher {
  private readonly workspaceRepo: string;
  private readonly readToken: string;
  private readonly apiBaseUrl: string;
  private readonly maxDiffChars: number;
  private readonly maxDiffLines: number;
  private readonly timeoutMs: number;

  constructor(options: RestGitHubDiffFetcherOptions) {
    this.workspaceRepo = options.workspaceRepo?.trim() || "";
    this.readToken = options.readToken?.trim() || "";
    this.apiBaseUrl = (
      options.apiBaseUrl?.trim() || "https://api.github.com"
    ).replace(/\/+$/, "");
    this.maxDiffChars = options.maxDiffChars ?? DEFAULT_MAX_DIFF_CHARS;
    this.maxDiffLines = options.maxDiffLines ?? DEFAULT_MAX_DIFF_LINES;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  public async fetchCommitDiff(commitSha: string): Promise<GitHubDiffResult> {
    if (!REPO_PATTERN.test(this.workspaceRepo)) {
      return {
        ok: false,
        diff: null,
        truncated: false,
        error: "GITHUB_WORKSPACE_REPO is not configured in owner/repo format",
      };
    }

    const cleanSha = commitSha.trim();
    if (!SHA_PATTERN.test(cleanSha)) {
      return {
        ok: false,
        diff: null,
        truncated: false,
        error: "Invalid commit SHA",
      };
    }

    const [owner, repo] = this.workspaceRepo.split("/");
    if (!owner || !repo) {
      return {
        ok: false,
        diff: null,
        truncated: false,
        error: "Invalid GITHUB_WORKSPACE_REPO",
      };
    }

    const url = `${this.apiBaseUrl}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(cleanSha)}`;
    const headers: Record<string, string> = {
      Accept: "application/vnd.github.v3.diff",
      "User-Agent": "learnforge-server",
      "X-GitHub-Api-Version": "2022-11-28",
    };

    if (this.readToken.length > 0) {
      headers.Authorization = `Bearer ${this.readToken}`;
    }

    try {
      const response = await fetch(url, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        return {
          ok: false,
          diff: null,
          truncated: false,
          error: `GitHub API returned HTTP ${response.status}`,
        };
      }

      const rawDiff = await response.text();
      if (rawDiff.trim().length === 0) {
        return {
          ok: false,
          diff: null,
          truncated: false,
          error: "Commit diff was empty",
        };
      }

      const { diff, truncated } = truncateDiffForPrompt(
        rawDiff,
        this.maxDiffLines,
        this.maxDiffChars,
      );

      return { ok: true, diff, truncated };
    } catch (err) {
      return {
        ok: false,
        diff: null,
        truncated: false,
        error:
          err instanceof Error
            ? `Failed to fetch GitHub diff: ${err.message}`
            : "Failed to fetch GitHub diff",
      };
    }
  }
}
