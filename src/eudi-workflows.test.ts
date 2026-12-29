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
