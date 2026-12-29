/**
 * Preview overlay for staging review: apply the live EC registers to the committed aggregated.json without running
 * the crawler or writing catalog data. Usage: tsx scripts/eudi-registry-preview.ts <output.json>
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { enrichWalletsWithEudiRegistry } from '../src/crawler/eudiRegistryEnrichment.js';

const output = process.argv[2];
if (!output) throw new Error('usage: eudi-registry-preview.ts <output.json>');

const root = process.cwd();
const aggregatedPath = path.join(root, 'data/aggregated.json');
const aggregated = JSON.parse(await fs.readFile(aggregatedPath, 'utf-8'));
const { wallets, sources } = await enrichWalletsWithEudiRegistry(aggregated.wallets, aggregatedPath);
if (sources.some((s) => s.importStatus !== 'ok')) throw new Error('not every register imported; no preview written');

const overlay: Record<string, Record<string, unknown>> = {};
for (const wallet of wallets) {
  if (wallet.eudiRegistry) overlay[`${wallet.orgId}:${wallet.id}`] = { eudiRegistry: wallet.eudiRegistry };
}

// Only the text a reviewer needs to see the record under its registered name. Websites and records without a register
// link (Croatia, Spain) are left as published; those corrections go through the normal catalog pull requests.
const PREVIEW_FIELDS: Record<string, string[]> = {
  luxembourg: ['name', 'description'],
  finland: ['name', 'description'],
};
for (const [slug, fields] of Object.entries(PREVIEW_FIELDS)) {
  const file = JSON.parse(await fs.readFile(path.join(root, `community-catalogs/${slug}/wallet-catalog.json`), 'utf-8'));
  for (const wallet of file.wallets) {
    const key = `${file.orgId}:${wallet.id}`;
    if (!overlay[key]) continue;
    for (const field of fields) overlay[key][field] = wallet[field] ?? null;
  }
}

await fs.writeFile(output, `${JSON.stringify({ generatedAt: new Date().toISOString(), wallets: overlay }, null, 2)}\n`);
console.log(`preview overlay: ${Object.keys(overlay).length} wallet(s) -> ${output}`);
