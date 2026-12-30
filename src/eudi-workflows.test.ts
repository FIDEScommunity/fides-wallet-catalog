/**
 * The two workflows that write aggregated.json must not run at the same time.
 * This reads the workflow files; GitHub's queue itself cannot be run locally.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const workflow = (name: string): string => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');

describe('crawl and WordPress submission sync', () => {
  for (const name of ['crawl.yml', 'wp-submissions-sync.yml']) {
    it(`${name} waits in the shared queue and reads the current branch`, () => {
      const text = workflow(name);
      assert.match(text, /^concurrency:\n  group: wallet-catalog-crawl\n  cancel-in-progress: false\n  queue: max$/m);
      assert.match(text, /ref: \$\{\{ github\.ref_name \}\}/);
    });
  }

  it('keeps the daily run at 06:00 UTC', () => {
    assert.match(workflow('crawl.yml'), /cron: '0 6 \* \* \*'/);
  });
});

describe('cache refresh and maintenance modes', () => {
  const crawl = workflow('crawl.yml');
  const job = (name: string): string => crawl.split(new RegExp(`^  ${name}:$`, 'm'))[1]!.split(/^  [a-z-]+:$/m)[0]!;

  for (const name of ['crawl.yml', 'wp-submissions-sync.yml']) {
    it(`${name} refreshes through the shared script also when nothing changed`, () => {
      const step = workflow(name).split('- name: Refresh WordPress and page caches')[1]!.split('- name:')[0]!;
      assert.match(step, /run: node scripts\/notify-wp-cache\.mjs/);
      assert.doesNotMatch(step, /steps\.changes/);
      assert.match(step, /github\.ref_name == 'main'/);
    });
  }

  it('gives the diagnostics no secret and no write permission', () => {
    assert.doesNotMatch(job('diagnose'), /secrets\.|contents: write|git (commit|push)/);
  });

  it('recovers the cache without crawling, committing or write permission', () => {
    assert.doesNotMatch(job('cache'), /contents: write|npm run crawl|git (commit|push)/);
    assert.match(job('cache'), /inputs\.mode == 'sync-cache' && secrets\.WP_INVALIDATE_SECRET \|\| ''/);
  });

  it('does not crawl in a maintenance mode', () => {
    assert.match(job('crawl'), /!inputs\.mode \|\| inputs\.mode == 'crawl'/);
  });
});
