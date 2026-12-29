/**
 * Retry behaviour of the revocation check, against a throwaway PKI and a real OCSP responder on localhost.
 * Waiting is recorded instead of done, so the backoff schedule can be asserted.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createTestPki } from '../tests/helpers/eudiTestPki.js';
import { createOcspSession, retryAfterMs, type OcspSessionOptions } from './crawler/eudiOcsp.js';
import { checkSignerTrust, nonceMatches } from './crawler/eudiSignerTrust.js';

let pki: Awaited<ReturnType<typeof createTestPki>>;
before(async () => {
  pki = await createTestPki();
});
after(() => pki.close());

function setup(options: OcspSessionOptions = {}) {
  pki.setMode('normal');
  pki.index('root', [{ name: 'leaf', status: 'V' }, { name: 'inter', status: 'V' }]);
  pki.index('inter', [{ name: 'deep', status: 'V' }]);
  const waits: number[] = [];
  const session = createOcspSession({ sleep: async (ms) => void waits.push(ms), random: () => 0, ...options });
  const check = (name = 'leaf', now?: Date) =>
    checkSignerTrust(pki.cert(name), { trustStore: pki.store(), openssl: pki.openssl, ocsp: session, now });
  return { session, waits, check };
}

describe('OCSP retries', () => {
  it('succeeds at once without waiting', async () => {
    const { session, waits, check } = setup();
    assert.equal((await check()).revocation, 'good');
    assert.deepEqual(waits, []);
    const [record] = session.checks();
    assert.deepEqual([record!.outcome, record!.attempts, record!.requests], ['good', 1, 1]);
  });

  for (const [count, expected] of [[1, [5000]], [2, [5000, 15000]], [3, [5000, 15000, 45000]]] as const) {
    it(`succeeds after ${count} temporary problem(s)`, async () => {
      const { session, waits, check } = setup();
      pki.glitch(...(['drop', 'http-500', 'try-later'] as const).slice(0, count));
      assert.equal((await check()).revocation, 'good');
      assert.deepEqual(waits, expected);
      const [record] = session.checks();
      assert.deepEqual([record!.outcome, record!.attempts, record!.failures.length], ['good', count + 1, count]);
    });
  }

  it('gives up after four attempts when the responder stays unavailable', async () => {
    const { session, waits, check } = setup();
    pki.setMode('http-error');
    const result = await check();
    assert.equal(result.revocation, 'unavailable');
    assert.match(result.detail!, /after 4 attempt/);
    assert.deepEqual(waits, [5000, 15000, 45000]);
    assert.equal(pki.requests.length, 4);
    assert.equal(session.checks()[0]!.outcome, 'unreachable');
  });

  it('counts a request without an answer as temporary', async () => {
    const { check, waits } = setup({ policy: { requestTimeoutMs: 150 } });
    pki.setMode('hang');
    const result = await check();
    assert.equal(result.revocation, 'unavailable');
    assert.match(result.detail!, /timed out/);
    assert.equal(waits.length, 3);
  });

  it('counts an unreachable responder as temporary', async () => {
    const { check, waits } = setup({
      transport: async () => {
        throw new TypeError('fetch failed');
      },
    });
    assert.match((await check()).detail!, /network error/);
    assert.equal(waits.length, 3);
  });

  it('adds limited jitter to the backoff', async () => {
    const { check, waits } = setup({ random: () => 1 });
    pki.setMode('http-error');
    await check();
    assert.deepEqual(waits, [6000, 18000, 54000]);
  });

  it('honours Retry-After when it is longer than the backoff', async () => {
    const { check, waits } = setup();
    pki.glitch({ kind: 'http-503', retryAfter: '30' });
    assert.equal((await check()).revocation, 'good');
    assert.deepEqual(waits, [30000]);
  });

  it('does not wait past the time budget for Retry-After', async () => {
    const { check, waits } = setup();
    pki.glitch({ kind: 'http-503', retryAfter: '3600' });
    const result = await check();
    assert.equal(result.revocation, 'unavailable');
    assert.match(result.detail!, /time budget/);
    assert.deepEqual(waits, []);
  });

  it('stops at the total budget for the whole synchronisation', async () => {
    let time = 0;
    const session = setup({ clock: () => time, sleep: async (ms) => void (time += ms), policy: { totalBudgetMs: 30_000 } });
    pki.setMode('http-error');
    assert.match((await session.check('leaf')).detail!, /time budget/);
    const before = pki.requests.length;
    time = 31_000;
    assert.equal((await session.check('deep')).revocation, 'unavailable');
    assert.equal(pki.requests.length, before, 'no request after the deadline');
  });

  it('reads Retry-After as seconds or a date', () => {
    assert.equal(retryAfterMs('7', 0), 7000);
    assert.equal(retryAfterMs('Thu, 01 Jan 1970 00:00:09 GMT', 1000), 8000);
    assert.equal(retryAfterMs('soon', 0), 0);
  });
});

describe('OCSP answers that are final', () => {
  const once = async (mutate: () => void, expected: 'revoked' | 'unavailable', detail: RegExp, now?: Date) => {
    const { waits, check } = setup();
    mutate();
    const result = await check('leaf', now);
    assert.equal(result.revocation, expected);
    assert.match(result.detail!, detail);
    assert.equal(pki.requests.length, 1);
    assert.deepEqual(waits, []);
  };

  it('revoked', () => once(() => pki.index('root', [{ name: 'leaf', status: 'R' }]), 'revoked', /revoked/));
  it('unknown status', () => once(() => pki.index('root', []), 'unavailable', /unknown/));
  it('invalid signature', () => once(() => pki.setMode('bad-signature'), 'unavailable', /OCSP/));
  it('responder without the OCSP Signing purpose', () => once(() => pki.setMode('unauthorised-responder'), 'unavailable', /OCSP/));
  it('responder of another authority', () => once(() => pki.setMode('foreign-responder'), 'unavailable', /OCSP/));
  it('expired response', () => once(() => {}, 'unavailable', /expired/, new Date(Date.now() + 2 * 60 * 60 * 1000)));

  it('refuses a nonce that was not sent', () => {
    const answer = 'OCSP Response Data:\n OCSP Nonce: \n  AA11\n';
    assert.equal(nonceMatches('AA11', answer), true);
    assert.equal(nonceMatches('BB22', answer), false);
    assert.equal(nonceMatches('AA11', 'OCSP Response Data:\n'), true);
  });
});

describe('shared certificate chains', () => {
  it('asks once per certificate, also when two checks run at the same time', async () => {
    const { session, check } = setup();
    const results = await Promise.all([check('deep'), check('deep'), check('leaf')]);
    assert.deepEqual(results.map((result) => result.revocation), ['good', 'good', 'good']);
    assert.equal(pki.requests.length, 3, 'intermediate, deep and leaf');
    assert.equal(session.checks().length, 3);
    await check('deep');
    assert.equal(pki.requests.length, 3, 'verified answers are reused');
  });

  it('asks again once a verified answer is no longer current', async () => {
    let time = Date.now();
    const { check } = setup({ clock: () => time, policy: { totalBudgetMs: 24 * 60 * 60 * 1000 } });
    await check();
    time += 2 * 60 * 60 * 1000;
    await check();
    assert.equal(pki.requests.length, 2);
  });
});
