/**
 * Tells WordPress which aggregated.json was published and reports every cache layer.
 * Used by both workflows after the commit is pushed. Exits 1 when a necessary refresh failed.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LAYERS = { source: 'Published file', catalog_cache: 'WordPress catalog cache', page_cache: 'SiteGround page cache' };

export async function notify({ url, secret, type, sha256, commit, fetchImpl = fetch, sleep, attempts = 3, log = () => {} }) {
  const wait = sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  let problem = '';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) await wait(20_000);
    let status;
    let report;
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'User-Agent': 'FIDES-Catalog-Automation/1.0', 'X-FIDES-Catalog-Secret': secret },
        body: new URLSearchParams({ type, expected_sha256: sha256, commit }),
        signal: AbortSignal.timeout(90_000),
      });
      status = response.status;
      report = await response.json().catch(() => undefined);
    } catch (error) {
      problem = `request failed (${error.name})`;
      log(`attempt ${attempt}: ${problem}`);
      continue;
    }
    log(`attempt ${attempt}: HTTP ${status}${report ? ` ${JSON.stringify(report)}` : ''}`);
    if (status === 200 && report?.ok && !report.layers) return { ok: true, verified: false, report };
    if (status === 200 && report?.ok) return { ok: true, verified: true, report };
    problem = report?.error ?? `HTTP ${status}`;
    // A wrong secret or request does not get better by repeating it.
    if (status === 400 || status === 401 || status === 403 || status === 404) return { ok: false, report, problem };
    if (report?.layers) problem = describe(report).filter((line) => line.includes('failed')).join('; ') || problem;
    if (attempt === attempts) return { ok: false, report, problem };
  }
  return { ok: false, problem };
}

export function describe(report) {
  return Object.entries(LAYERS).map(([key, label]) => {
    const layer = report.layers[key] ?? { status: 'not reported' };
    return `${label}: ${layer.status}${layer.detail ? ` (${layer.detail})` : ''}`;
  });
}

export function summary(result) {
  if (!result.ok) {
    return ['- WordPress cache refresh: **failed**', ...(result.report?.layers ? describe(result.report) : [result.problem]).map((line) => `  - ${line}`)];
  }
  if (!result.verified) {
    return ['- WordPress cache refresh: accepted, **not verified**', '  - This site does not support verified refresh yet; page caches were not purged.'];
  }
  return ['- WordPress cache refresh: succeeded', ...describe(result.report).map((line) => `  - ${line}`)];
}

async function main() {
  const { WP_INVALIDATE_URL: url, WP_INVALIDATE_SECRET: secret, CATALOG_TYPE: type = 'wallet', GITHUB_STEP_SUMMARY: file } = process.env;
  const write = (lines) => {
    console.log(lines.join('\n'));
    if (file) appendFileSync(file, `${lines.join('\n')}\n`);
  };
  if (!url || !secret) return write(['- WordPress cache refresh: skipped, not configured']);
  const sha256 = createHash('sha256').update(readFileSync('data/aggregated.json')).digest('hex');
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  console.log(`Publication ${commit} sha256 ${sha256}`);
  const result = await notify({ url, secret, type, sha256, commit, log: (line) => console.log(line) });
  write(summary(result));
  if (!result.ok) {
    console.log('::error::The catalog was published, but the WordPress or page cache was not refreshed. See the job summary.');
    process.exitCode = 1;
  } else if (!result.verified) {
    console.log('::warning::WordPress accepted the invalidation without verifying it.');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
