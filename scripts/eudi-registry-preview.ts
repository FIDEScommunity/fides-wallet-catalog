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

// Text corrections from the community files that the next crawl will publish.
for (const slug of ['luxembourg', 'finland', 'croatia']) {
  const file = JSON.parse(await fs.readFile(path.join(root, `community-catalogs/${slug}/wallet-catalog.json`), 'utf-8'));
  for (const wallet of file.wallets) {
    const key = `${file.orgId}:${wallet.id}`;
    overlay[key] = {
      ...overlay[key],
      name: wallet.name,
      description: wallet.description,
      website: wallet.website,
      releaseDate: wallet.releaseDate ?? null,
    };
  }
}

await fs.writeFile(output, `${JSON.stringify({ generatedAt: new Date().toISOString(), wallets: overlay }, null, 2)}\n`);
console.log(`preview overlay: ${Object.keys(overlay).length} wallet(s) -> ${output}`);
