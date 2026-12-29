/**
 * checkSignerTrust against a throwaway PKI and a real OCSP responder on localhost.
 * Needs OpenSSL 3 or newer on PATH or in OPENSSL_BIN.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createTestPki, type Mode } from '../tests/helpers/eudiTestPki.js';
import { createOcspSession } from './crawler/eudiOcsp.js';
import { checkSignerTrust, type TrustStore } from './crawler/eudiSignerTrust.js';

let pki: Awaited<ReturnType<typeof createTestPki>>;
before(async () => {
  pki = await createTestPki();
});
after(() => pki.close());

const check = (name: string, options: { trustStore?: TrustStore; now?: Date; openssl?: string } = {}) =>
  checkSignerTrust(pki.cert(name), { trustStore: pki.store(), openssl: pki.openssl, ocsp: createOcspSession({ sleep: async () => {} }), ...options });
const prepare = (next: Mode, leafStatus: 'V' | 'R' = 'V', interStatus: 'V' | 'R' = 'V') => {
  pki.setMode(next);
  pki.index('root', [{ name: 'leaf', status: leafStatus }, { name: 'inter', status: interStatus }]);
  pki.index('inter', [{ name: 'deep', status: leafStatus }]);
};

describe('signer trust', () => {
  it('accepts a chain to the anchor with a verified, current "good" response', async () => {
    prepare('normal');
    assert.deepEqual(await check('leaf'), { chainVerified: true, revocation: 'good' });
  });

  it('checks every certificate below the anchor when there is an intermediate', async () => {
    prepare('normal');
    assert.deepEqual(await check('deep'), { chainVerified: true, revocation: 'good' });
    prepare('normal', 'V', 'R');
    assert.equal((await check('deep')).revocation, 'revoked');
  });

  it('refuses a revoked certificate', async () => {
    prepare('normal', 'R');
    assert.equal((await check('leaf')).revocation, 'revoked');
  });

  it('refuses a certificate from an issuer that is not an anchor', async () => {
    prepare('normal');
    const result = await check('stranger');
    assert.equal(result.chainVerified, false);
    assert.match(result.detail!, /no trusted issuer/);
  });

  it('refuses an incomplete chain', async () => {
    prepare('normal');
    const result = await check('deep', { trustStore: { anchors: [pki.cert('root')], intermediates: [] } });
    assert.equal(result.chainVerified, false);
  });

  const unavailable: [string, Mode, RegExp][] = [
    ['the responder fails', 'http-error', /OCSP/],
    ['the response is not an OCSP response', 'garbage', /OCSP/],
    ['the response has no Next Update', 'no-next-update', /Next Update/],
    ['the responder lacks the OCSP Signing purpose', 'unauthorised-responder', /OCSP/],
    ['the responder belongs to another authority', 'foreign-responder', /OCSP/],
  ];
  for (const [name, next, detail] of unavailable) {
    it(`does not report "good" when ${name}`, async () => {
      prepare(next);
      const result = await check('leaf');
      assert.equal(result.revocation, 'unavailable');
      assert.match(result.detail!, detail);
    });
  }

  it('does not report "good" when the response has expired', async () => {
    prepare('normal');
    const result = await check('leaf', { now: new Date(Date.now() + 2 * 60 * 60 * 1000) });
    assert.equal(result.revocation, 'unavailable');
    assert.match(result.detail!, /expired/);
  });

  it('does not report "good" for a certificate the responder does not know', async () => {
    pki.setMode('normal');
    pki.index('root', []);
    assert.equal((await check('leaf')).revocation, 'unavailable');
  });

  it('refuses to run on an OpenSSL that is too old or missing', async () => {
    prepare('normal');
    const result = await check('leaf', { openssl: pki.path('no-such-openssl') });
    assert.deepEqual([result.chainVerified, result.revocation], [false, 'not-checked']);
    assert.match(result.detail!, /OpenSSL 3 or newer/);
  });
});
