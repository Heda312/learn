import fs from "node:fs";

export async function runSyncWorker(urls, outPath, config = { tags: ["core"] }) {
  const results = [];
  const errors = [];

  // BUG 1: mutates caller's config.tags!
  config.tags.push("synced");

  // BUG 2 & 3: forEach ignores async, and !res.ok is unchecked / uncaught
  urls.forEach(async (url) => {
    const res = await fetch(url);
    const data = await res.json();
    results.push(data);
  });

  // BUG 4: blocking sync write runs before fetches even finish!
  const payload = { tags: config.tags, results, errors };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  return payload;
}
