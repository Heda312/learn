import fs from "node:fs";
import path from "node:path";
import ignore, { type Ignore } from "ignore";

export type SafePathResult =
  | { ok: true; absPath: string; relPosixPath: string }
  | { ok: false; error: string };

export function toPosixRelativePath(
  baseDir: string,
  targetPath: string,
): string {
  const rel = path.relative(baseDir, targetPath).replace(/\\/g, "/");
  return rel === "" ? "." : rel;
}

function isRelativeInside(rel: string): boolean {
  return rel !== ".." && !rel.startsWith("../") && !rel.startsWith("..\\") && !path.isAbsolute(rel);
}

function findNearestExistingAncestor(targetPath: string): string {
  let current = targetPath;
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return current;
}

export function resolveWorkspaceSafePath(
  workspacePath: string,
  requestedPath: string,
  options?: { allowWorkspaceRoot?: boolean },
): SafePathResult {
  if (!workspacePath || workspacePath.trim().length === 0) {
    return { ok: false, error: "Workspace root is not configured" };
  }
  if (requestedPath.includes("\0")) {
    return { ok: false, error: "Path contains null byte" };
  }

  const trimmed = requestedPath.trim();
  if (trimmed.length === 0 && !options?.allowWorkspaceRoot) {
    return { ok: false, error: "Path is required" };
  }

  let realWorkspace: string;
  try {
    realWorkspace = fs.realpathSync(workspacePath);
  } catch {
    return { ok: false, error: "Workspace root does not exist on disk" };
  }

  const candidate =
    trimmed.length === 0 || trimmed === "."
      ? realWorkspace
      : path.resolve(realWorkspace, trimmed);

  const lexicalRel = path.relative(realWorkspace, candidate);
  if (!isRelativeInside(lexicalRel)) {
    return { ok: false, error: "Path escapes workspace root" };
  }
  if (lexicalRel === "" && !options?.allowWorkspaceRoot) {
    return { ok: false, error: "Path must point inside workspace root" };
  }

  // Verify realpath against symlink escapes (for existing path or nearest existing ancestor)
  const existingCheckTarget = fs.existsSync(candidate)
    ? candidate
    : findNearestExistingAncestor(candidate);

  try {
    const realTarget = fs.realpathSync(existingCheckTarget);
    const realRel = path.relative(realWorkspace, realTarget);
    if (!isRelativeInside(realRel)) {
      return { ok: false, error: "Symlink resolves outside workspace root" };
    }
  } catch {
    return { ok: false, error: "Unable to resolve path safely inside workspace" };
  }

  const relPosixPath = lexicalRel.replace(/\\/g, "/") || ".";
  return {
    ok: true,
    absPath: candidate,
    relPosixPath,
  };
}

interface ScopedMatcher {
  dirRelPosix: string; // "" for workspace root, or "sub/dir"
  matcher: Ignore;
}

export class WorkspaceIgnoreFilter {
  private readonly realWorkspace: string;
  private readonly matchersByDir = new Map<string, ScopedMatcher>();

  constructor(workspacePath: string) {
    this.realWorkspace = fs.realpathSync(workspacePath);
    const rootMatcher = ignore();
    rootMatcher.add([".git", ".git/**"]);
    const rootGitignore = path.join(this.realWorkspace, ".gitignore");
    if (fs.existsSync(rootGitignore) && fs.statSync(rootGitignore).isFile()) {
      rootMatcher.add(fs.readFileSync(rootGitignore, "utf8"));
    }
    this.matchersByDir.set("", { dirRelPosix: "", matcher: rootMatcher });
  }

  public loadNestedGitignore(dirAbsPath: string): void {
    const relDir = path
      .relative(this.realWorkspace, dirAbsPath)
      .replace(/\\/g, "/");
    if (relDir === "" || relDir.startsWith("..") || path.isAbsolute(relDir)) {
      return;
    }
    if (this.matchersByDir.has(relDir)) {
      return;
    }

    const gitignorePath = path.join(dirAbsPath, ".gitignore");
    if (fs.existsSync(gitignorePath) && fs.statSync(gitignorePath).isFile()) {
      const matcher = ignore();
      matcher.add(fs.readFileSync(gitignorePath, "utf8"));
      this.matchersByDir.set(relDir, { dirRelPosix: relDir, matcher });
    }
  }

  public ensureAncestorsLoaded(relPosixPath: string): void {
    const normalized = relPosixPath.replace(/^\/+/, "").replace(/\/+$/, "");
    if (!normalized || normalized === ".") {
      return;
    }
    const segments = normalized.split("/");
    let currentRel = "";
    for (let i = 0; i < segments.length - 1; i += 1) {
      const seg = segments[i];
      if (!seg) continue;
      currentRel = currentRel ? `${currentRel}/${seg}` : seg;
      this.loadNestedGitignore(path.join(this.realWorkspace, currentRel));
    }
  }

  public isIgnored(relPosixPath: string, isDirectory = false): boolean {
    const cleaned = relPosixPath
      .replace(/\\/g, "/")
      .replace(/^\.\//, "")
      .replace(/^\/+/, "")
      .replace(/\/+$/, "");

    if (!cleaned || cleaned === ".") {
      return false;
    }

    this.ensureAncestorsLoaded(cleaned);

    const checkPath = isDirectory ? `${cleaned}/` : cleaned;
    const parts = cleaned.split("/");

    // Check root + each nested .gitignore scope along ancestor directories
    for (const scope of this.matchersByDir.values()) {
      if (scope.dirRelPosix === "") {
        // Also check parent segments so files inside an ignored directory are ignored
        let prefix = "";
        for (let i = 0; i < parts.length - 1; i += 1) {
          const part = parts[i];
          if (!part) continue;
          prefix = prefix ? `${prefix}/${part}` : part;
          if (scope.matcher.ignores(`${prefix}/`) || scope.matcher.ignores(prefix)) {
            return true;
          }
        }
        if (scope.matcher.ignores(checkPath) || scope.matcher.ignores(cleaned)) {
          return true;
        }
      } else if (cleaned.startsWith(`${scope.dirRelPosix}/`)) {
        const subRel = cleaned.slice(scope.dirRelPosix.length + 1);
        const subCheck = isDirectory ? `${subRel}/` : subRel;
        if (scope.matcher.ignores(subCheck) || scope.matcher.ignores(subRel)) {
          return true;
        }
      }
    }

    return false;
  }
}
