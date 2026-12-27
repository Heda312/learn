import { writeFile } from "node:fs/promises";

export function parseEnvText(text) {
  // TODO: parse KEY=VALUE lines, ignore comments & blank lines
  throw new Error("Not implemented");
}

export async function syncSources(urls, outputPath, options = {}) {
  // TODO: fetch concurrently with Promise.allSettled, sanitize items, write JSON
  throw new Error("Not implemented");
}
