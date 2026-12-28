import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createHash, sign, X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import {
  AWL_URL,
  PINNED_SIGNERS,
  SOURCES,
  applyEudiRegistry,
  importEudiRegistry,
  type EudiWalletMap,
} from './crawler/eudiRegistryEnrichment.js';
import type { EudiSourceKey } from './types/eudiRegistry.js';
import type { NormalizedWallet } from './types/wallet.js';

const FIXTURES = path.join(process.cwd(), 'tests/fixtures/eudi-registry');
const NOW = new Date('2026-12-28T12:00:00Z');
const real = (url: string): string => readFileSync(path.join(FIXTURES, `${path.basename(url, '.json')}.jws`), 'utf8');
const fetchReal = async (url: string) => real(url);
const map = JSON.parse(readFileSync(path.join(process.cwd(), 'data/eudi-registry-wallet-map.json'), 'utf8')) as EudiWalletMap;

const wallet = (orgId: string, id: string): NormalizedWallet =>
  ({ id, orgId, name: id, type: 'personal', provider: { name: orgId } }) as unknown as NormalizedWallet;
const wallets = [
  wallet('org:luxembourg', 'national-eudi-wallet-luxembourg'),
  wallet('org:finland', 'national-eudi-wallet-finland'),
  wallet('org:spain', 'cartera-digital-beta'),
  wallet('org:croatia', 'certilia-wallet'),
  wallet('org:acme', 'commercial-wallet'),
];
const byId = (list: NormalizedWallet[], id: string) => list.find((w) => w.id === id)!;
const source = <T extends { key: EudiSourceKey }>(list: T[], key: EudiSourceKey) => list.find((s) => s.key === key)!;

// Throwaway signer for synthetic registers.
const dir = mkdtempSync(path.join(tmpdir(), 'eudi-test-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=test',
  '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem')], { stdio: 'ignore' });
after(() => rmSync(dir, { recursive: true, force: true }));
const testKey = createPrivateKey(readFileSync(path.join(dir, 'key.pem')));
const testCert = new X509Certificate(readFileSync(path.join(dir, 'cert.pem')));
const testPin = new Set([...PINNED_SIGNERS, createHash('sha256').update(testCert.raw).digest('hex')]);
const testNow = new Date();

function signed(payload: unknown): string {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const input = `${b64({ alg: 'RS512', x5c: [testCert.raw.toString('base64')] })}.${b64(payload)}`;
  return `${input}.${sign('sha512', Buffer.from(input), testKey).toString('base64url')}`;
}
const payloadOf = (key: EudiSourceKey) =>
  JSON.parse(Buffer.from(real(SOURCES[key].url).split('.')[1]!, 'base64url').toString('utf8'));

/** All lists from the real fixtures, with some replaced by synthetic ones. The AWL is absent in this mode. */
const synthetic = (replace: Partial<Record<EudiSourceKey, unknown>>) => async (url: string) => {
  if (url === AWL_URL) throw new Error('no AWL');
  const key = (Object.keys(SOURCES) as EudiSourceKey[]).find((k) => SOURCES[k].url === url)!;
  return key in replace ? signed(replace[key]) : real(url);
};
const run = (fetchText: (url: string) => Promise<string>, previous = [] as Awaited<ReturnType<typeof importEudiRegistry>>) =>
  importEudiRegistry(previous, { now: testNow < NOW ? NOW : testNow, fetchText, pinnedSigners: testPin });

describe('EUDI registry import (captured official lists)', () => {
  it('verifies all six lists and separates AWL anchoring from a signature check', async () => {
    const sources = await importEudiRegistry([], { now: NOW, fetchText: fetchReal });
    assert.deepEqual(sources.map((s) => s.importStatus), Array(6).fill('ok'));
    for (const key of ['certifiedWallets', 'walletProviders', 'pidProviders'] as EudiSourceKey[]) {
      assert.equal(source(sources, key).anchoring, 'awl');
      assert.equal(source(sources, key).entryCount, 0, `${key} is a verified empty list`);
    }
    for (const key of ['candidateWallets', 'candidateWalletProviders', 'candidatePidProviders'] as EudiSourceKey[]) {
      assert.equal(source(sources, key).anchoring, 'pinned-signer');
    }
  });

  it('enriches confirmed mappings only', async () => {
    const sources = await importEudiRegistry([], { now: NOW, fetchText: fetchReal });
    const out = applyEudiRegistry(wallets, sources, map);
    assert.deepEqual(out.filter((w) => w.eudiRegistry).map((w) => w.id),
      ['national-eudi-wallet-luxembourg', 'national-eudi-wallet-finland']);
    assert.deepEqual(byId(out, 'commercial-wallet'), wallets[4]);

    const lu = byId(out, 'national-eudi-wallet-luxembourg').eudiRegistry!;
    assert.equal(lu.listingStatus, 'candidate');
    assert.equal(lu.certifiedListCheck, 'not_listed');
    assert.equal(lu.versions.length, 1);
    assert.equal(lu.versions[0]!.version, '1.0');
    assert.equal(lu.versions[0]!.functionalities!.length, 23);
    assert.equal(lu.versions[0]!.functionalities!.filter((f) => f.supported).length, 16);
    assert.equal(lu.versions[0]!.functionalities!.filter((f) => f.certified).length, 0);
    assert.equal(lu.versions[0]!.walletProvider!.inCandidateProviderList, true);
    assert.equal(lu.versions[0]!.walletProvider!.inTrustedProviderList, false);
  });
});

describe('EUDI registry rules', () => {
  const certifiedList = (status: string) => {
    const lu = payloadOf('candidateWallets').LoCW.CertifiedWalletList.find((w: any) => w.CountryCode === 'LU');
    lu.VersionedWalletList[0].WalletStatus = `http://data.europa.eu/c9v/EUListOfCertifiedWallets/CertifiedWalletStatus/${status}`;
    const payload = payloadOf('certifiedWallets');
    payload.LoCW.CertifiedWalletList = [lu];
    return payload;
  };

  it('marks certified only through the certified register, keeping both registers', async () => {
    const sources = await run(synthetic({ certifiedWallets: certifiedList('active') }));
    const lu = applyEudiRegistry(wallets, sources, map)[0]!.eudiRegistry!;
    assert.equal(lu.listingStatus, 'certified');
    assert.deepEqual(lu.versions.map((v) => [v.register, v.statusCode]), [['certified', 'active'], ['candidate', 'active']]);
  });

  it('keeps several versions on one record and unknown statuses literally', async () => {
    const payload = payloadOf('candidateWallets');
    const versions = payload.LoCW.CertifiedWalletList.find((w: any) => w.CountryCode === 'LU').VersionedWalletList;
    versions.push({ ...versions[0], WalletVersion: 'v2', WalletStatus: 'urn:new-status', Extra: true });
    const sources = await run(synthetic({ candidateWallets: payload }));
    const out = applyEudiRegistry(wallets, sources, map);
    assert.equal(out.length, wallets.length);
    assert.deepEqual(out[0]!.eudiRegistry!.versions.map((v) => [v.version, v.statusCode]), [['1.0', 'active'], ['v2', 'unknown']]);
  });

  const failures: [string, (url: string) => Promise<string>][] = [
    ['unreachable', async () => { throw new Error('HTTP 500'); }],
    ['bad signature', async (url) => real(url).replace(/.{8}$/, 'AAAAAAAA')],
    ['not JSON web signature', async () => '<html></html>'],
  ];
  for (const [name, fetchText] of failures) {
    it(`keeps the last validated data when a register is ${name}`, async () => {
      const good = await importEudiRegistry([], { now: NOW, fetchText: fetchReal });
      const later = new Date('2026-12-29T12:00:00Z');
      const sources = await importEudiRegistry(good, { now: later, fetchText });
      const candidate = source(sources, 'candidateWallets');
      assert.equal(candidate.importStatus, 'failed');
      assert.equal(candidate.freshness, 'stale');
      assert.equal(candidate.lastVerifiedAt, NOW.toISOString());
      assert.equal(candidate.solutions!.length, 4);
      const lu = applyEudiRegistry(wallets, sources, map)[0]!.eudiRegistry!;
      assert.equal(lu.freshness, 'stale');
      assert.equal(lu.lastVerifiedAt, NOW.toISOString());
      assert.equal(lu.versions.length, 1);
    });
  }

  it('rejects a lower sequence number and a changed list key instead of reading it as empty', async () => {
    const good = await importEudiRegistry([], { now: NOW, fetchText: fetchReal });
    const older = payloadOf('candidateWallets');
    older.LoCW.ListAndSchemeInformation.ListSequenceNumber = 1;
    assert.match(source(await run(synthetic({ candidateWallets: older }), good), 'candidateWallets').error!, /went back/);
    const renamed = payloadOf('certifiedWallets');
    renamed.LoCW.WalletList = [{}];
    assert.match(source(await run(synthetic({ certifiedWallets: renamed })), 'certifiedWallets').error!, /unexpected list key/);
  });

  it('reports unknown, not "not listed", when the certified register never imported', async () => {
    const sources = await importEudiRegistry([], {
      now: NOW,
      fetchText: async (url) => {
        if (url === SOURCES.certifiedWallets.url) throw new Error('timeout');
        return real(url);
      },
    });
    assert.equal(applyEudiRegistry(wallets, sources, map)[0]!.eudiRegistry!.certifiedListCheck, 'unknown');
  });

  it('marks a solution that left both verified registers as not listed, keeping its history', async () => {
    const good = await importEudiRegistry([], { now: NOW, fetchText: fetchReal });
    const enriched = applyEudiRegistry(wallets, good, map);
    const emptied = payloadOf('candidateWallets');
    delete emptied.LoCW.CertifiedWalletList;
    emptied.LoCW.ListAndSchemeInformation.ListSequenceNumber = 99;
    const sources = await run(synthetic({ candidateWallets: emptied }), good);
    const lu = applyEudiRegistry(wallets, sources, map, enriched)[0]!.eudiRegistry!;
    assert.equal(lu.listingStatus, 'not_listed');
    assert.equal(lu.versions.length, 1);
  });
});
