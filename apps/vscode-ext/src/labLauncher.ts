import fs from "node:fs";
import path from "node:path";
import {
  LabStarterArchiveSchema,
  type WsLaunchLabMessage,
} from "@learnforge/shared";
import { resolveWorkspaceSafePath } from "./pathSandbox.js";

export interface LaunchLabDeps {
  workspacePath: string | null;
  wsUrl: string;
  authToken: string;
  fetchImpl?: typeof fetch;
  openFile: (absPath: string) => Promise<void>;
  startDockerCompose: (labDir: string, labId: string) => Promise<void>;
  onModuleActivated?: (moduleId: string) => void;
}

export interface LaunchLabResult {
  ok: boolean;
  error?: string;
  targetLabDir?: string;
  mainFileAbsPath?: string | null;
}

export const DEFAULT_STARTER_FETCH_TIMEOUT_MS = 12_000;

export function deriveHttpBaseUrl(wsUrl: string): string {
  const parsed = new URL(wsUrl);
  const protocol = parsed.protocol === "wss:" ? "https:" : "http:";
  return `${protocol}//${parsed.host}`;
}

export function resolveStarterFetchUrl(
  starterArchiveUrl: string,
  wsUrl: string,
): string {
  const httpBase = deriveHttpBaseUrl(wsUrl);
  const resolved = new URL(starterArchiveUrl, httpBase);
  // Always route LearnForge starter API requests through the active WebSocket
  // server origin so Docker port mappings, Vite dev proxy, or reverse-proxy Host
  // header mismatches never stall or fail starter downloads.
  if (resolved.pathname.startsWith("/api/labs/")) {
    return new URL(`${resolved.pathname}${resolved.search}`, httpBase).toString();
  }
  return resolved.toString();
}

export async function handleLaunchLab(
  msg: WsLaunchLabMessage,
  deps: LaunchLabDeps,
): Promise<LaunchLabResult> {
  if (!deps.workspacePath || deps.workspacePath.trim().length === 0) {
    return {
      ok: false,
      error:
        "No workspace folder is open in VS Code. Open your learnforge-workspace folder first.",
    };
  }

  const targetDirCheck = resolveWorkspaceSafePath(
    deps.workspacePath,
    path.posix.join("modules", msg.moduleId, msg.labId),
  );
  if (!targetDirCheck.ok) {
    return { ok: false, error: `Invalid target lab directory: ${targetDirCheck.error}` };
  }

  let archiveUrl: string;
  try {
    archiveUrl = resolveStarterFetchUrl(msg.starterArchiveUrl, deps.wsUrl);
  } catch {
    return { ok: false, error: "Invalid starterArchiveUrl received from server" };
  }

  const fetchFn = deps.fetchImpl ?? fetch;
  let response: Response;
  try {
    const fetchInit: RequestInit = {
      method: "GET",
      headers: {
        Authorization: `Bearer ${deps.authToken}`,
        Accept: "application/json",
      },
      ...(typeof AbortSignal !== "undefined" &&
      typeof AbortSignal.timeout === "function"
        ? { signal: AbortSignal.timeout(DEFAULT_STARTER_FETCH_TIMEOUT_MS) }
        : {}),
    };
    response = await fetchFn(archiveUrl, fetchInit);
  } catch (err) {
    return {
      ok: false,
      error: `Failed to fetch starter archive: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      error: `Starter archive request failed with HTTP ${response.status}`,
    };
  }

  let rawJson: unknown;
  try {
    rawJson = (await response.json()) as unknown;
  } catch {
    return { ok: false, error: "Starter archive response was not valid JSON" };
  }

  const parsedArchive = LabStarterArchiveSchema.safeParse(rawJson);
  if (!parsedArchive.success) {
    return {
      ok: false,
      error: "Starter archive payload failed schema validation",
    };
  }

  const archive = parsedArchive.data;
  const targetLabDir = targetDirCheck.absPath;
  fs.mkdirSync(targetLabDir, { recursive: true });

  for (const file of archive.files) {
    const safeFile = resolveWorkspaceSafePath(targetLabDir, file.path);
    if (!safeFile.ok) {
      return {
        ok: false,
        error: `Blocked unsafe starter file path "${file.path}": ${safeFile.error}`,
      };
    }

    fs.mkdirSync(path.dirname(safeFile.absPath), { recursive: true });
    // Preserve learner progress if file already exists from an earlier launch
    if (!fs.existsSync(safeFile.absPath)) {
      fs.writeFileSync(
        safeFile.absPath,
        Buffer.from(file.contentBase64, "base64"),
      );
    }
  }

  const mainRel = archive.mainFile ?? archive.files[0]?.path ?? null;
  let mainFileAbsPath: string | null = null;
  if (mainRel) {
    const safeMain = resolveWorkspaceSafePath(targetLabDir, mainRel);
    if (safeMain.ok && fs.existsSync(safeMain.absPath)) {
      mainFileAbsPath = safeMain.absPath;
      await deps.openFile(mainFileAbsPath);
    }
  }

  if (msg.labType === "network") {
    await deps.startDockerCompose(targetLabDir, msg.labId);
  }

  deps.onModuleActivated?.(msg.moduleId);

  return {
    ok: true,
    targetLabDir,
    mainFileAbsPath,
  };
}
