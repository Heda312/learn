import { writeFile } from "node:fs/promises";

export async function exportFilteredPosts({
  apiUrl,
  outputPath,
  userId = null,
  keyword = "",
  timeoutMs = 2000,
} = {}) {
  // TODO: implement validation, fetch with timeout, filter/map pipeline, and fs.writeFile
  throw new Error("Not implemented");
}
