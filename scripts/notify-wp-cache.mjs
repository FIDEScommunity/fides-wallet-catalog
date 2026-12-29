/**
 * Tells WordPress which aggregated.json was published, reports every cache layer and checks the public site.
 * Used by both publishing workflows and by the cache recovery run. It never changes or commits files.
 * Exits 1 unless the refresh is confirmed.
 *
 * WP_INVALIDATE_URL, WP_INVALIDATE_SECRET   endpoint and shared secret
 * CACHE_VERIFY_ONLY=1                       only check the public site; nothing is sent to WordPress
 * CACHE_REQUIRED=1                          fail instead of skip when not configured
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { curlRequest, diagnose, parseJson } from './lib/curl-request.mjs';
import { verifyPublic } from './lib/verify-public-catalog.mjs';

const LAYERS = { source: 'Published file', catalog_cache: 'WordPress catalog cache', page_cache: 'SiteGround page cache' };
const DONE = ['refreshed', 'already_current', 'purged', 'already_purged'];
const WORDS = {
  refreshed: 'refreshed', already_current: 'refreshed (already current)', purged: 'refreshed', already_purged: 'refreshed (already purged)',
  disabled: 'deliberately disabled', unavailable: 'function not available', failed: 'failed', skipped: 'not reached',
};
const RETRY_DELAYS = [20_000, 60_000];

export async function notify({ url, secret, type, sha256, commit, request = curlRequest, sleep, attempts = 3, isCurrent = async () => true, log = () => {} }) {
  const wait = sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  let problem = '';
  let last;
  let retryAfter = 0;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) await wait(Math.max(RETRY_DELAYS[Math.min(attempt - 2, RETRY_DELAYS.length - 1)], retryAfter));
    if (!(await isCurrent())) return { ok: false, superseded: true, problem: 'a newer publication exists; this one is not sent' };
    const response = await request({
      url,
      secretHeaders: { 'X-FIDES-Catalog-Secret': secret },
      form: { type, commit, expected_sha256: sha256 },
      maxTimeSeconds: 90,
    });
    log(`attempt ${attempt}: ${diagnose(response)}`);
    if (response.error) {
      problem = `request failed (${response.error})`;
      continue;
    }
    retryAfter = Math.min(Number(response.headers['retry-after']) * 1000 || 0, 120_000);
    const body = parseJson(response.body);
    const report = body?.layers ? body : undefined;
    last = report ?? last;
    if (response.status === 200 && body?.ok) {
      if (!report) {
        return { ok: false, unverifiable: true, problem: 'WordPress answered ok without confirming the published file (old invalidation only)' };
      }
      const wrong = report.sha256 !== sha256 || (report.commit ?? '') !== commit
        || !['refreshed', 'already_current'].includes(report.layers.source?.status)
        || !['refreshed', 'already_current'].includes(report.layers.catalog_cache?.status)
        || ![...DONE, 'disabled', 'unavailable'].includes(report.layers.page_cache?.status);
      if (!wrong) return { ok: true, report };
      return { ok: false, unverifiable: true, report, problem: 'the confirmation is incomplete or is about another publication' };
    }
    // Tiles 1.13.89+: the site already holds newer data. Repeating cannot change that.
    if (body?.error === 'superseded') {
      return { ok: false, superseded: true, report, problem: 'the site already has a newer publication; nothing was replaced' };
    }
    problem = body?.error ?? `HTTP ${response.status}${body ? '' : ' without a WordPress answer'}`;
    if (report) problem = describe(report).filter((line) => line.includes('failed')).join('; ') || problem;
    // A wrong secret, request or address does not get better by repeating it.
    if ([400, 401, 403, 404].includes(response.status) || (response.status >= 300 && response.status < 400)) {
      return { ok: false, report, problem };
    }
  }
  return { ok: false, report: last, problem };
}

export function describe(report) {
  return Object.entries(LAYERS).map(([key, label]) => {
    const layer = report.layers[key] ?? {};
    return `${label}: ${WORDS[layer.status] ?? 'not verifiable'}${layer.detail ? ` (${layer.detail})` : ''}`;
  });
}

export function summary(result, verification) {
  const good = result.ok && (!verification || verification.state === 'confirmed');
  const headline = good ? 'succeeded' : result.superseded ? '**stopped**' : result.unverifiable ? '**not verifiable**' : '**failed**';
  const lines = [`- WordPress cache refresh: ${headline}`];
  if (result.report?.layers) lines.push(...describe(result.report).map((line) => `  - ${line}`));
  if (!result.ok) lines.push(`  - ${result.problem}`);
  if (verification) {
    const words = { confirmed: 'shows the published data', stale: '**still shows other data**', unverifiable: '**not verifiable**' };
    lines.push(`- Public catalog: ${words[verification.state]}`);
    for (const check of verification.checks) lines.push(`  - ${check.page}: ${check.state}${check.detail ? ` (${check.detail})` : ''}`);
  }
  return lines;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
const FILE = 'data/aggregated.json';

/** The publication this checkout stands on, read from the commit and not from the working tree. */
export function readPublication() {
  const commit = git('rev-parse', 'HEAD').trim();
  const bytes = execFileSync('git', ['show', `${commit}:${FILE}`], { maxBuffer: 64 * 1024 * 1024 });
  const published = JSON.parse(bytes.toString('utf8'));
  const ids = (published.wallets ?? []).map((w) => `${w.orgId}:${w.id}`);
  if (!published.lastUpdated || !ids.length || new Set(ids).size !== ids.length) {
    throw new Error('the published aggregated.json is not a valid publication');
  }
  let previous;
  try {
    const [, earlier] = git('log', '-2', '--format=%H', commit, '--', FILE).trim().split('\n');
    if (earlier) previous = JSON.parse(git('show', `${earlier}:${FILE}`));
  } catch {
    previous = undefined;
  }
  return { commit, sha256: createHash('sha256').update(bytes).digest('hex'), published, previous };
}

/** False when the publishing branch holds another aggregated.json by now. */
export function isLatestPublication(commit, branch = process.env.CATALOG_BRANCH || 'main') {
  git('fetch', '--quiet', 'origin', branch);
  return git('rev-parse', `FETCH_HEAD:${FILE}`).trim() === git('rev-parse', `${commit}:${FILE}`).trim();
}

async function main() {
  const { WP_INVALIDATE_URL: url, WP_INVALIDATE_SECRET: secret, CATALOG_TYPE: type = 'wallet', GITHUB_STEP_SUMMARY: file } = process.env;
  const verifyOnly = process.env.CACHE_VERIFY_ONLY === '1';
  const write = (lines) => {
    console.log(lines.join('\n'));
    if (file) appendFileSync(file, `${lines.join('\n')}\n`);
  };
  const fail = (message) => {
    console.log(`::error::${message}`);
    process.exitCode = 1;
  };
  if (!url || (!secret && !verifyOnly)) {
    write(['- WordPress cache refresh: skipped, not configured']);
    return process.env.CACHE_REQUIRED === '1' ? fail('The cache refresh is not configured.') : undefined;
  }
  const { commit, sha256, published, previous } = readPublication();
  console.log(`Publication ${commit} sha256 ${sha256} of ${published.lastUpdated}`);
  const isCurrent = async () => isLatestPublication(commit);

  let result = { ok: true };
  if (!verifyOnly) {
    result = await notify({ url, secret, type, sha256, commit, isCurrent, log: (line) => console.log(line) });
  } else if (!(await isCurrent())) {
    result = { ok: false, superseded: true, problem: 'this checkout is not the latest publication' };
  }
  let verification;
  if (result.ok) {
    verification = await verifyPublic({ invalidateUrl: url, type, published, previous, pageUrls: result.report?.layers.page_cache?.urls });
  }
  write(verifyOnly ? summary(result, verification).map((line) => line.replace('WordPress cache refresh', 'Cache check (read only)')) : summary(result, verification));
  if (!result.ok || verification?.state !== 'confirmed') {
    fail('The public catalog is not confirmed to be up to date. See the job summary; run the workflow in mode sync-cache to retry.');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
