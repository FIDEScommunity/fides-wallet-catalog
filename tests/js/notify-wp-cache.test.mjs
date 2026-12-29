/** The workflow side of the cache refresh, against a simulated WordPress endpoint on localhost. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { notify, summary } from '../../scripts/notify-wp-cache.mjs';

let server;
let url;
let replies = [];
const received = [];

before(async () => {
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      received.push({ secret: request.headers['x-fides-catalog-secret'], params: Object.fromEntries(new URLSearchParams(body)) });
      const reply = replies.shift() ?? { status: 500, body: {} };
      response.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/invalidate`;
});
after(() => server.close());

const layers = (page, detail) => ({
  source: { status: 'refreshed' },
  catalog_cache: { status: 'refreshed' },
  page_cache: { status: page, ...(detail ? { detail } : {}) },
});
const run = (...next) => {
  replies = next;
  received.length = 0;
  return notify({ url, secret: 's3cret', type: 'wallet', sha256: 'a'.repeat(64), commit: 'b'.repeat(40), sleep: async () => {} });
};

describe('cache refresh notification', () => {
  it('sends the hash and commit and reports each layer', async () => {
    const result = await run({ status: 200, body: { ok: true, layers: layers('purged') } });
    assert.equal(result.ok, true);
    assert.equal(received[0].secret, 's3cret');
    assert.deepEqual(received[0].params, { type: 'wallet', expected_sha256: 'a'.repeat(64), commit: 'b'.repeat(40) });
    assert.match(summary(result).join('\n'), /SiteGround page cache: purged/);
    assert.doesNotMatch(summary(result).join('\n'), /s3cret/);
  });

  it('repeats a failed refresh and keeps the failure visible', async () => {
    const failed = { status: 502, body: { ok: false, layers: layers('failed') } };
    const result = await run(failed, failed, failed);
    assert.equal(result.ok, false);
    assert.equal(received.length, 3);
    assert.match(summary(result).join('\n'), /\*\*failed\*\*[\s\S]*SiteGround page cache: failed/);
  });

  it('succeeds when a later attempt works', async () => {
    const result = await run({ status: 409, body: { ok: false, error: 'busy' } }, { status: 200, body: { ok: true, layers: layers('unavailable') } });
    assert.equal(result.ok, true);
    assert.equal(received.length, 2);
  });

  it('does not repeat a refused secret', async () => {
    const result = await run({ status: 401, body: { code: 'fides_catalog_secret_invalid' } });
    assert.equal(result.ok, false);
    assert.equal(received.length, 1);
  });

  it('says so when the site only supports the old invalidation', async () => {
    const result = await run({ status: 200, body: { ok: true, invalidated: ['wallet'] } });
    assert.equal(result.verified, false);
    assert.match(summary(result).join('\n'), /not verified/);
  });
});
