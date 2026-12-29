/** The workflow side of the cache refresh, against a simulated WordPress site on localhost. Real curl, no production. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { curlRequest, diagnose } from '../../scripts/lib/curl-request.mjs';
import { verifyPublic } from '../../scripts/lib/verify-public-catalog.mjs';
import { isLatestPublication, notify, summary } from '../../scripts/notify-wp-cache.mjs';

const SECRET = 's3cret-"quoted"\\value';
const SHA = 'a'.repeat(64);
const COMMIT = 'b'.repeat(40);

let server;
let base = '';
let invalidateUrl = '';
let replies = [];
let onInvalidate;
const received = [];
/** The simulated site: what WordPress holds, and what the page cache still serves. */
const site = { data: undefined, cached: new Map(), override: new Map() };

const wallet = (id, name, freshness) => ({
  id, orgId: `org:${id}`, name, type: 'personal',
  eudiRegistry: { freshness, lastVerifiedAt: new Date().toISOString(), sources: [] },
});
const publication = (freshness, stamp) => ({ lastUpdated: stamp, wallets: [wallet('alpha', 'Alpha Wallet', freshness)], empty: {} });
const OLD = publication('current', '2026-01-01T00:00:00.000Z');
const NEW = publication('stale', '2026-01-02T00:00:00.000Z');

function render(pathname, data) {
  if (pathname.startsWith('/wp-json/')) return JSON.stringify({ ...data, empty: [] });
  const cards = data.wallets.map((w) => `<li><article class="fides-cx-card" data-wallet-id="${w.id}"><h3>${w.name}</h3><p class="fides-cx-card__likes"><span>${Math.random()}</span></p><p>${w.eudiRegistry.freshness}</p></article></li>`).join('');
  if (pathname.startsWith('/wallet/')) {
    const w = data.wallets[0];
    const warning = w.eudiRegistry.freshness === 'current' ? '' : '<p class="fides-cx-eudireg__warn fides-cx-eudireg__warn--stale">Update delayed</p>';
    return `<html><h1 class="page-title">Wallet</h1><h1 class="fides-cx-hero__title">${w.name}</h1><div class="fides-cx-eudireg"><div>Register</div>${warning}</div></html>`;
  }
  return `<html><h1>Wallets</h1><ul>${cards}</ul></html>`;
}

before(async () => {
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      const url = new URL(request.url, 'http://x');
      received.push({ method: request.method, path: url.pathname, headers: request.headers, body, params: Object.fromEntries(new URLSearchParams(body)) });
      if (request.method === 'POST') {
        const next = replies.shift() ?? { status: 500, body: {} };
        const reply = typeof next === 'function' ? next(Object.fromEntries(new URLSearchParams(body))) : next;
        onInvalidate?.(reply);
        const raw = typeof reply.body === 'string';
        return void response.writeHead(reply.status, { 'content-type': raw ? 'text/html' : 'application/json', ...reply.headers }).end(raw ? reply.body : JSON.stringify(reply.body));
      }
      const override = site.override.get(url.pathname);
      if (override) return void response.writeHead(override.status, override.headers).end(override.body);
      const busted = url.searchParams.has('fides_verify');
      const cached = !busted && site.cached.get(url.pathname);
      response.writeHead(200, { 'x-proxy-cache': cached ? 'HIT' : 'MISS' }).end(cached || render(url.pathname, site.data));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  invalidateUrl = `${base}/wp-json/fides-catalog/v1/invalidate`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  received.length = 0;
  replies = [];
  onInvalidate = undefined;
  site.data = NEW;
  site.cached.clear();
  site.override.clear();
});

const layers = (page, extra = {}) => ({ source: { status: 'refreshed' }, catalog_cache: { status: 'refreshed' }, page_cache: { status: page }, ...extra });
const confirmed = (page = 'purged', extra = {}, top = {}) => ({ status: 200, body: { ok: true, sha256: SHA, commit: COMMIT, layers: layers(page, extra), ...top } });
const run = async (next, options = {}) => {
  replies = next;
  const waits = [];
  const log = [];
  const result = await notify({ url: invalidateUrl, secret: SECRET, type: 'wallet', sha256: SHA, commit: COMMIT, sleep: async (ms) => void waits.push(ms), log: (line) => log.push(line), ...options });
  return { result, waits, log, posts: received.filter((r) => r.method === 'POST'), text: summary(result).join('\n') };
};

describe('what curl really sends', () => {
  it('uses the exact User-Agent, the secret header and the form encoding of the earlier workflow step', async () => {
    const { result, posts } = await run([confirmed()]);
    assert.equal(result.ok, true);
    const [post] = posts;
    assert.equal(post.headers['user-agent'], 'FIDES-Catalog-Automation/1.0');
    assert.equal(post.headers['x-fides-catalog-secret'], SECRET);
    assert.equal(post.headers['content-type'], 'application/x-www-form-urlencoded');
    assert.deepEqual(post.params, { type: 'wallet', commit: COMMIT, expected_sha256: SHA });
  });

  it('keeps the secret off the command line and never follows a redirect', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'curl-args-'));
    const wrapper = path.join(dir, 'curl');
    writeFileSync(wrapper, `#!/bin/sh\nprintf '%s\\n' "$@" > '${dir}/args'\nexec curl "$@"\n`);
    chmodSync(wrapper, 0o755);
    replies = [{ status: 307, body: '', headers: { location: `${base}/elsewhere?token=abc` } }];
    const response = await curlRequest({ url: invalidateUrl, secretHeaders: { 'X-FIDES-Catalog-Secret': SECRET }, form: { type: 'wallet' }, curl: wrapper });
    const args = readFileSync(path.join(dir, 'args'), 'utf8');
    rmSync(dir, { recursive: true, force: true });
    assert.equal(response.status, 307);
    assert.doesNotMatch(args, /s3cret/);
    assert.doesNotMatch(args, /^(-L|--location|-k|--insecure)$/m);
    assert.equal(received.length, 1, 'the redirect target was not requested');
    assert.match(diagnose(response), /redirect to http:\/\/127\.0\.0\.1:\d+\/elsewhere(?!\?)/);
  });

  it('refuses plain http to another machine', async () => {
    await assert.rejects(curlRequest({ url: 'http://example.org/invalidate' }), /only https/);
    await assert.rejects(curlRequest({ url: invalidateUrl, secretHeaders: { X: 'a\nb' }, form: {} }), /line breaks/);
  });
});

describe('answers to the invalidation', () => {
  it('accepts a complete confirmation and reports each layer', async () => {
    const { result, text } = await run([confirmed()]);
    assert.equal(result.ok, true);
    assert.match(text, /succeeded[\s\S]*Published file: refreshed[\s\S]*SiteGround page cache: refreshed/);
    assert.doesNotMatch(text, /s3cret/);
  });

  it('tells a disabled cache and a missing function apart', async () => {
    assert.match((await run([confirmed('disabled')])).text, /deliberately disabled/);
    assert.match((await run([confirmed('unavailable')])).text, /function not available/);
  });

  it('accepts a safe repeat', async () => {
    const again = { source: { status: 'already_current' }, catalog_cache: { status: 'already_current' } };
    assert.equal((await run([confirmed('already_purged', again)])).result.ok, true);
  });

  for (const [name, reply] of [
    ['only the old ok', { status: 200, body: { ok: true, invalidated: ['wallet'] } }],
    ['another hash', confirmed('purged', {}, { sha256: 'c'.repeat(64) })],
    ['an outdated commit', confirmed('purged', {}, { commit: 'd'.repeat(40) })],
    ['a missing layer', { status: 200, body: { ok: true, sha256: SHA, commit: COMMIT, layers: { source: { status: 'refreshed' } } } }],
  ]) {
    it(`does not call ${name} a success`, async () => {
      const { result, text } = await run([reply]);
      assert.equal(result.ok, false);
      assert.match(text, /not verifiable/);
    });
  }

  it('treats a 202 challenge page as not arrived, retries with growing pauses and logs no page content', async () => {
    const challenge = { status: 202, headers: { 'sg-captcha': 'challenge' }, body: '<html><head><meta http-equiv="refresh" content="0;/.well-known/sgcaptcha/?r=secret-token"></head></html>' };
    const { result, waits, log, posts, text } = await run([challenge, challenge, challenge]);
    assert.equal(result.ok, false);
    assert.equal(posts.length, 3);
    assert.deepEqual(waits, [20_000, 60_000]);
    assert.match(log[0], /HTTP 202, HTTP\/1\.1, content-type text\/html.*HTML bot challenge page/);
    assert.match(text, /\*\*failed\*\*[\s\S]*HTTP 202 without a WordPress answer/);
    assert.doesNotMatch(`${log.join('\n')}${text}`, /secret-token|s3cret/);
  });

  it('handles an empty 202 and succeeds when a later attempt arrives', async () => {
    const { result, log } = await run([{ status: 202, body: '' }, confirmed()]);
    assert.equal(result.ok, true);
    assert.match(log[0], /empty body/);
  });

  it('waits as long as Retry-After asks', async () => {
    const { waits } = await run([{ status: 429, body: {}, headers: { 'retry-after': '90' } }, confirmed()]);
    assert.deepEqual(waits, [90_000]);
  });

  for (const status of [401, 403]) {
    it(`does not repeat HTTP ${status}`, async () => {
      const { result, posts } = await run([{ status, body: { code: 'fides_catalog_secret_invalid' } }]);
      assert.equal(result.ok, false);
      assert.equal(posts.length, 1);
    });
  }

  for (const [name, broken] of [
    ['the published file', { source: { status: 'failed', detail: 'the loaded data does not have the expected SHA-256' }, catalog_cache: { status: 'skipped' }, page_cache: { status: 'skipped' } }],
    ['the WordPress cache', { source: { status: 'refreshed' }, catalog_cache: { status: 'failed' }, page_cache: { status: 'skipped' } }],
    ['the SiteGround cache', layers('failed')],
  ]) {
    it(`keeps a failure of ${name} visible`, async () => {
      const reply = { status: 200, body: { ok: false, sha256: SHA, commit: COMMIT, layers: broken } };
      const { result, text, posts } = await run([reply, reply, reply]);
      assert.equal(result.ok, false);
      assert.equal(posts.length, 3);
      assert.match(text, /failed/);
    });
  }

  it('stops at once when the site says it has a newer publication', async () => {
    const body = { ok: false, error: 'superseded', layers: { source: { status: 'failed' }, catalog_cache: { status: 'skipped' }, page_cache: { status: 'skipped' } } };
    const { result, posts, text } = await run([{ status: 409, body }, confirmed()]);
    assert.deepEqual([result.ok, result.superseded, posts.length], [false, true, 1]);
    assert.match(text, /\*\*stopped\*\*[\s\S]*newer publication/);
  });

  it('sends nothing when a newer publication exists, also between attempts', async () => {
    assert.equal((await run([confirmed()], { isCurrent: async () => false })).posts.length, 0);
    let calls = 0;
    received.length = 0;
    const later = await run([{ status: 202, body: '' }, confirmed()], { isCurrent: async () => ++calls === 1 });
    assert.deepEqual([later.posts.length, later.result.superseded], [1, true]);
  });
});

describe('is the public site up to date', () => {
  const check = (published = NEW, previous = OLD) =>
    verifyPublic({ invalidateUrl, published, previous, pageUrls: [`${base}/personal-wallets/`, `${base}/wp-json/fides-catalog/v1/aggregated/wallet/`], sleep: async () => {} });

  it('confirms a site that shows the published data, ignoring like counts', async () => {
    const result = await check();
    assert.equal(result.state, 'confirmed', JSON.stringify(result.checks));
    assert.deepEqual(result.checks.map((c) => c.page), ['aggregate from WordPress, past the page cache', 'public aggregate', 'public aggregate (trailing slash)', '/personal-wallets/', '/wallet/alpha/']);
  });

  for (const pathname of ['/personal-wallets/', '/wallet/alpha/', '/wp-json/fides-catalog/v1/aggregated/wallet', '/wp-json/fides-catalog/v1/aggregated/wallet/']) {
    it(`finds an old copy in the page cache of ${pathname}`, async () => {
      site.cached.set(pathname, render(pathname, OLD));
      const result = await check();
      assert.equal(result.state, 'stale');
      assert.deepEqual(result.checks.filter((c) => c.state === 'stale').length, 1);
    });
  }

  it('finds a WordPress cache that was not updated', async () => {
    site.data = OLD;
    const result = await check();
    assert.equal(result.state, 'stale');
    assert.match(JSON.stringify(result.checks), /the out-of-date warning is missing/);
  });

  it('cannot confirm anything through a challenge page', async () => {
    for (const pathname of ['/personal-wallets/', '/wallet/alpha/']) {
      site.override.set(pathname, { status: 202, headers: { 'sg-captcha': 'challenge' }, body: '<html></html>' });
    }
    assert.equal((await check()).state, 'unverifiable');
  });
});

describe('the workflow step in a repository', () => {
  const script = fileURLToPath(new URL('../../scripts/notify-wp-cache.mjs', import.meta.url));
  let dir;
  let clone;
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'pipe', encoding: 'utf8' });
  const commit = (cwd, data) => {
    mkdirSync(path.join(cwd, 'data'), { recursive: true });
    writeFileSync(path.join(cwd, 'data/aggregated.json'), JSON.stringify(data));
    git(cwd, 'add', '-A');
    git(cwd, 'commit', '-qm', data.lastUpdated);
  };
  const step = (env = {}) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, [script], { cwd: clone, env: { ...process.env, WP_INVALIDATE_URL: invalidateUrl, WP_INVALIDATE_SECRET: SECRET, GITHUB_STEP_SUMMARY: '', ...env } });
      let out = '';
      child.stdout.on('data', (chunk) => (out += chunk));
      child.stderr.on('data', (chunk) => (out += chunk));
      child.on('close', (code) => resolve({ code, out }));
    });
  const echo = (params) => confirmed('purged', {}, { sha256: params.expected_sha256, commit: params.commit });

  before(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'publication-'));
    const origin = path.join(dir, 'origin');
    mkdirSync(origin);
    git(origin, 'init', '-q', '-b', 'main');
    commit(origin, OLD);
    commit(origin, NEW);
    clone = path.join(dir, 'clone');
    git(dir, 'clone', '-q', origin, clone);
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('sends the committed publication, can be repeated and changes nothing', async () => {
    writeFileSync(path.join(clone, 'data/aggregated.json'), 'uncommitted');
    const head = git(clone, 'rev-parse', 'HEAD').trim();
    for (let time = 0; time < 2; time++) {
      replies = [echo];
      const { code, out } = await step();
      assert.equal(code, 0, out);
      assert.match(out, /Public catalog: shows the published data/);
      assert.doesNotMatch(out, /s3cret/);
    }
    assert.equal(git(clone, 'rev-parse', 'HEAD').trim(), head);
    assert.equal(received.find((r) => r.method === 'POST').params.commit, head);
    git(clone, 'checkout', '-q', 'data/aggregated.json');
  });

  it('can check without sending anything or knowing the secret', async () => {
    const { code, out } = await step({ CACHE_VERIFY_ONLY: '1', WP_INVALIDATE_SECRET: '' });
    assert.equal(code, 0, out);
    assert.equal(received.filter((r) => r.method === 'POST').length, 0);
  });

  it('fails a recovery run that is not configured', async () => {
    assert.equal((await step({ WP_INVALIDATE_SECRET: '' })).code, 0);
    assert.equal((await step({ WP_INVALIDATE_SECRET: '', CACHE_REQUIRED: '1' })).code, 1);
  });

  it('stops when a newer publication has appeared', async () => {
    const head = git(clone, 'rev-parse', 'HEAD').trim();
    assert.equal(git(clone, 'log', '-1', '--format=%H').trim(), head);
    commit(path.join(dir, 'origin'), publication('current', '2026-01-03T00:00:00.000Z'));
    const { code, out } = await step();
    assert.equal(code, 1);
    assert.match(out, /newer publication/);
    assert.equal(received.filter((r) => r.method === 'POST').length, 0);
    const cwd = process.cwd();
    process.chdir(clone);
    try {
      assert.equal(isLatestPublication(head), false);
    } finally {
      process.chdir(cwd);
    }
  });
});
