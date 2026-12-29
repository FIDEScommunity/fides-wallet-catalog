/**
 * Publication rules, checkout precedence and the failure scenarios end to end: synthetic registers signed by
 * a throwaway certificate, the real chain/OCSP check, the real import and the real publication step.
 *
 * Set EUDI_SCENARIO_TABLE=<file> to write the outcome of every scenario as a Markdown table.
 */
import assert from 'node:assert/strict';
import { createHash, sign, X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createTestPki } from '../tests/helpers/eudiTestPki.js';
import { preferCheckout } from './crawler/checkoutPrecedence.js';
import { AWL_URL, SOURCES, enrichWalletsWithEudiRegistry, type EudiImportOptions } from './crawler/eudiRegistryEnrichment.js';
import { createOcspSession } from './crawler/eudiOcsp.js';
import { checkSignerTrust, type TrustStore } from './crawler/eudiSignerTrust.js';
import { EXIT_CODE, decidePublication, publishCandidate, type PublicationAction } from './crawler/publication.js';
import type { EudiSourceKey } from './types/eudiRegistry.js';
import type { NormalizedWallet } from './types/wallet.js';

const FIXTURES = path.join(process.cwd(), 'tests/fixtures/eudi-registry');
const MAP_TEXT = readFileSync(path.join(process.cwd(), 'data/eudi-registry-wallet-map.json'), 'utf8');
const ALL = Object.keys(SOURCES) as EudiSourceKey[];
const LU = 'national-eudi-wallet-luxembourg';

const wallet = (orgId: string, id: string): NormalizedWallet =>
  ({ id, orgId, name: id, type: 'personal', provider: { name: orgId }, catalogUrl: 'https://example.invalid' }) as unknown as NormalizedWallet;
const wallets = [wallet('org:luxembourg', LU), wallet('org:finland', 'national-eudi-wallet-finland'), wallet('org:acme', 'commercial-wallet')];

let pki: Awaited<ReturnType<typeof createTestPki>>;
let pinned: Set<string>;
const rows: string[] = [];
const roots: string[] = [];

before(async () => {
  pki = await createTestPki();
  pinned = new Set([createHash('sha256').update(pki.cert('leaf').raw).digest('hex')]);
});

after(() => {
  pki.close();
  for (const dir of roots) rmSync(dir, { recursive: true, force: true });
  if (process.env.EUDI_SCENARIO_TABLE) {
    writeFileSync(
      process.env.EUDI_SCENARIO_TABLE,
      ['| Scenario | Earlier data | Decision | Exit | Published register data | Report |', '|---|---|---|---|---|---|', ...rows, ''].join('\n')
    );
  }
});

// ---------- synthetic registers ----------

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

function signed(payload: unknown): string {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const input = `${b64({ alg: 'RS512', x5c: [pki.cert('leaf').raw.toString('base64')] })}.${b64(payload)}`;
  return `${input}.${sign('sha512', Buffer.from(input), pki.key('leaf')).toString('base64url')}`;
}

/** A captured official payload with a future NextUpdate, so the tests do not age. */
function payloadOf(key: EudiSourceKey): any {
  const jws = readFileSync(path.join(FIXTURES, `${path.basename(SOURCES[key].url, '.json')}.jws`), 'utf8');
  const payload = JSON.parse(Buffer.from(jws.split('.')[1]!, 'base64url').toString('utf8'));
  (payload.LoCW ?? payload.LoTE).ListAndSchemeInformation.NextUpdate = inDays(90);
  return payload;
}

const awlDocument = () => signed({
  LoTE: {
    ListAndSchemeInformation: {
      LoTESequenceNumber: 1,
      NextUpdate: '2099-01-01T00:00:00Z',
      PointersToOtherLoTE: (['certifiedWallets', 'walletProviders', 'pidProviders'] as EudiSourceKey[]).map((key) => ({
        LoTELocation: SOURCES[key].url,
        ServiceDigitalIdentities: [{ X509Certificates: [{ val: pki.cert('leaf').raw.toString('base64') }] }],
      })),
    },
  },
});

/** Unchanged documents have to be byte identical between runs. */
let base: Map<string, string>;
function documents(replace: Partial<Record<EudiSourceKey | 'awl', string | Error>> = {}) {
  base ??= new Map([[AWL_URL, awlDocument()], ...ALL.map((key) => [SOURCES[key].url, signed(payloadOf(key))] as [string, string])]);
  return async (url: string): Promise<string> => {
    const key = url === AWL_URL ? 'awl' : ALL.find((k) => SOURCES[k].url === url)!;
    const value = replace[key] ?? base.get(url)!;
    if (value instanceof Error) throw value;
    return value;
  };
}

/** The certified list with the Luxembourg candidate entry, in the given certified status. */
function certifiedList(status: string): string {
  const entry = payloadOf('candidateWallets').LoCW.CertifiedWalletList.find((w: any) => w.CountryCode === 'LU');
  entry.VersionedWalletList[0].WalletStatus = `http://data.europa.eu/c9v/EUListOfCertifiedWallets/CertifiedWalletStatus/${status}`;
  const payload = payloadOf('certifiedWallets');
  payload.LoCW.CertifiedWalletList = [entry];
  payload.LoCW.ListAndSchemeInformation.ListSequenceNumber = 500;
  return signed(payload);
}

// ---------- harness ----------

interface Setup {
  fetch?: Parameters<typeof documents>[0];
  trustStore?: () => TrustStore;
  pinned?: Set<string>;
  enabled?: boolean;
}

function newRoot(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'eudi-publish-'));
  roots.push(root);
  mkdirSync(path.join(root, 'data'), { recursive: true });
  writeFileSync(path.join(root, 'data/eudi-registry-wallet-map.json'), MAP_TEXT);
  return root;
}

const published = (root: string) => {
  const file = path.join(root, 'data/aggregated.json');
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
};

async function crawlOnce(root: string, setup: Setup = {}, dryRun = false) {
  const candidateDir = path.join(root, '.crawl-candidate');
  rmSync(candidateDir, { recursive: true, force: true });
  const signers = setup.pinned ?? pinned;
  const options: EudiImportOptions = {
    fetchText: documents(setup.fetch),
    pinnedSigners: signers,
    signerTrust: (certificate: X509Certificate) =>
      checkSignerTrust(certificate, { trustStore: (setup.trustStore ?? pki.store)(), openssl: pki.openssl, ocsp: createOcspSession({ sleep: async () => {} }) }),
    enabled: setup.enabled ?? true,
  };
  const result = await enrichWalletsWithEudiRegistry(wallets, path.join(root, 'data/aggregated.json'), options, path.join(root, 'data/eudi-registry-wallet-map.json'));
  const staged = path.join(candidateDir, 'files/data');
  mkdirSync(staged, { recursive: true });
  writeFileSync(path.join(staged, 'aggregated.json'), JSON.stringify({ wallets: result.wallets, eudiRegistrySources: result.sources, eudiRegistrySync: result.sync }));
  writeFileSync(path.join(staged, 'eudi-registry-sync-report.json'), JSON.stringify(result.report));
  const decision = await publishCandidate({ rootDir: root, candidateDir, dryRun, pinnedSigners: signers });
  return { decision, report: result.report, result, candidateDir };
}

const luOf = (text: string | undefined) => (JSON.parse(text!).wallets as NormalizedWallet[]).find((w) => w.id === LU)!.eudiRegistry;

const good = () => {
  pki.setMode('normal');
  pki.index('root', [{ name: 'leaf', status: 'V' }, { name: 'inter', status: 'V' }]);
};

/** Runs a failing crawl on an empty catalog and on one that holds verified data. */
async function scenario(name: string, break_: () => Setup, followUp: PublicationAction, pattern: RegExp): Promise<void> {
  // First synchronisation: nothing to fall back to, so nothing may be published.
  good();
  const fresh = newRoot();
  const first = await crawlOnce(fresh, break_());
  assert.equal(first.decision.action, 'block', `${name}, first sync`);
  assert.equal(published(fresh), undefined);
  assert.equal(first.report.verificationFailed, true);
  assert.match(first.decision.reasons.join('\n'), pattern);
  rows.push(`| ${name} | none | ${first.decision.action} | ${EXIT_CODE[first.decision.action]} | nothing published | verificationFailed |`);

  // Follow-up: a good run first, then the failure.
  good();
  const root = newRoot();
  assert.equal((await crawlOnce(root)).decision.action, 'publish');
  const before = JSON.parse(published(root)!);
  const later = await crawlOnce(root, break_());
  assert.equal(later.decision.action, followUp, `${name}, follow-up: ${later.decision.reasons.join('; ')}`);
  assert.equal(later.report.verificationFailed, true);
  const after_ = JSON.parse(published(root)!);
  for (const source of after_.eudiRegistrySources) {
    const earlier = before.eudiRegistrySources.find((s: any) => s.key === source.key);
    assert.equal(source.contentSha256, earlier.contentSha256, `${name}: ${source.key} data changed`);
  }
  assert.equal(luOf(published(root))!.listingStatus, 'candidate');
  const stale = after_.eudiRegistrySources.filter((s: any) => s.freshness !== 'current').length;
  rows.push(`| ${name} | verified | ${later.decision.action} | ${EXIT_CODE[later.decision.action]} | earlier data retained, ${stale}/6 lists marked stale | verificationFailed |`);
}

describe('failure scenarios, end to end', () => {
  it('publishes a fully verified first sync, including empty certified lists', async () => {
    good();
    const root = newRoot();
    const run = await crawlOnce(root);
    assert.equal(run.decision.action, 'publish', run.decision.reasons.join('; '));
    assert.equal(run.report.verificationFailed, false);
    assert.equal(run.report.sources.filter((s) => s.revocation === 'good' && s.chainVerified).length, 6);
    assert.equal(luOf(published(root))!.listingStatus, 'candidate');
    assert.equal(run.result.sources.find((s) => s.key === 'certifiedWallets')!.entryCount, 0);
    rows.push('| All six lists and the AWL valid, certified lists empty | none | publish | 0 | new data | ok |');

    const text = published(root);
    const second = await crawlOnce(root);
    assert.equal(second.decision.action, 'publish');
    const strip = (value: string) => value.replace(/"(lastAttemptAt|lastVerifiedAt|lastSuccessfulSyncAt)":"[^"]+"/g, '');
    assert.equal(strip(published(root)!), strip(text!), 'a second sync only moves timestamps');
  });

  const tamper = () => {
    const jws = (base.get(SOURCES.candidateWallets.url))!;
    return `${jws.slice(0, -8)}AAAAAAAA`;
  };
  const cases: [string, () => Setup, RegExp][] = [
    ['Invalid signature', () => ({ fetch: { candidateWallets: tamper() } }), /signature verification failed/],
    ['Signer not on the allowed list', () => ({ pinned: new Set(['00']) }), /not pinned/],
    ['Chain does not reach a trust anchor', () => ({ trustStore: () => ({ anchors: [pki.cert('other-root')], intermediates: [] }) }), /no trusted issuer/],
    ['OCSP responder unreachable', () => (pki.setMode('http-error'), {}), /revocation status is unavailable/],
    ['OCSP response invalid', () => (pki.setMode('garbage'), {}), /revocation status is unavailable/],
    ['OCSP responder not authorised', () => (pki.setMode('unauthorised-responder'), {}), /revocation status is unavailable/],
    ['Signer certificate revoked', () => (pki.index('root', [{ name: 'leaf', status: 'R' }]), {}), /revoked/],
    ['Anchor Wallet List fails verification', () => ({ fetch: { awl: 'not.a.jws' } }), /Anchor Wallet List/],
    ['One of the six sources unreachable', () => ({ fetch: { pidProviders: new Error('HTTP 503') } }), /pidProviders: HTTP 503/],
  ];
  for (const [name, setup, pattern] of cases) {
    it(name, () => scenario(name, setup, 'publish-degraded', pattern));
  }

  it('blocks when the sync report is missing or broken', async () => {
    good();
    const root = newRoot();
    await crawlOnce(root);
    const before = published(root);
    const run = await crawlOnce(root, {}, true);
    const report = path.join(run.candidateDir, 'files/data/eudi-registry-sync-report.json');
    for (const [name, change] of [['Sync report missing', () => rmSync(report)], ['Sync report invalid', () => writeFileSync(report, '{}')]] as const) {
      change();
      const decision = await publishCandidate({ rootDir: root, candidateDir: run.candidateDir, pinnedSigners: pinned });
      assert.equal(decision.action, 'block');
      assert.equal(published(root), before);
      rows.push(`| ${name} | verified | block | 1 | unchanged | decision file states the reason |`);
    }
  });

  it('changes no published file in a dry run', async () => {
    good();
    const root = newRoot();
    const run = await crawlOnce(root, {}, true);
    assert.equal(run.decision.action, 'publish');
    assert.equal(published(root), undefined);
    assert.ok(existsSync(path.join(run.candidateDir, 'files/data/aggregated.json')));
    rows.push('| Dry run with valid data | none | publish (not applied) | 0 | unchanged | ok |');
  });

  it('accepts data past 48 hours as published history but blocks an expired first sync', async () => {
    good();
    const expired = () => {
      const payload = payloadOf('candidateWallets');
      payload.LoCW.ListAndSchemeInformation.NextUpdate = inDays(-1);
      payload.LoCW.ListAndSchemeInformation.ListSequenceNumber = 700;
      return signed(payload);
    };
    const fresh = newRoot();
    assert.equal((await crawlOnce(fresh, { fetch: { candidateWallets: expired() } })).decision.action, 'block');
    rows.push('| A list past its NextUpdate | none | block | 1 | nothing published | verificationFailed |');

    const root = newRoot();
    await crawlOnce(root);
    const run = await crawlOnce(root, { fetch: { candidateWallets: expired() } });
    assert.equal(run.decision.action, 'publish-degraded');
    assert.equal(luOf(published(root))!.freshness, 'stale');
    rows.push('| A list past its NextUpdate | verified | publish-degraded | 2 | verified but expired list, wallets marked stale | verificationFailed |');
  });

  it('keeps the original verification time when data gets older, so WordPress can apply the 48 hour rule', async () => {
    good();
    const root = newRoot();
    await crawlOnce(root);
    const file = path.join(root, 'data/aggregated.json');
    const old = new Date(Date.now() - 72 * 3_600_000).toISOString();
    writeFileSync(file, readFileSync(file, 'utf8').replace(/"lastVerifiedAt":"[^"]+"/g, `"lastVerifiedAt":"${old}"`));
    const down = new Error('HTTP 500');
    const run = await crawlOnce(root, { fetch: Object.fromEntries([...ALL, 'awl'].map((key) => [key, down])) });
    assert.equal(run.decision.action, 'publish-degraded');
    assert.equal(luOf(published(root))!.lastVerifiedAt, old);
    assert.equal(luOf(published(root))!.freshness, 'stale');
    rows.push('| All sources down, data 72 hours old | verified | publish-degraded | 2 | original lastVerifiedAt kept, marked stale | verificationFailed |');
  });

  for (const status of ['suspended', 'withdrawn'] as const) {
    it(`publishes a ${status} certification and keeps it visible`, async () => {
      good();
      const root = newRoot();
      await crawlOnce(root);
      const run = await crawlOnce(root, { fetch: { certifiedWallets: certifiedList(status) } });
      assert.equal(run.decision.action, 'publish', run.decision.reasons.join('; '));
      const lu = luOf(published(root))!;
      assert.equal(lu.versions.find((v) => v.register === 'certified')!.statusCode, status);
      assert.match(run.report.suspendedOrWithdrawn.join(), new RegExp(status));
      rows.push(`| Certified list reports ${status} | verified | publish | 0 | status published as ${status} | listed under suspendedOrWithdrawn |`);
    });
  }

  it('keeps register data when synchronisation is disabled, without calling it a failure', async () => {
    good();
    const root = newRoot();
    await crawlOnce(root);
    const before = JSON.parse(published(root)!);
    const unused = new Error('must not fetch');
    const run = await crawlOnce(root, { enabled: false, fetch: Object.fromEntries([...ALL, 'awl'].map((key) => [key, unused])) });
    assert.equal(run.decision.action, 'publish', run.decision.reasons.join('; '));
    assert.equal(run.report.syncEnabled, false);
    assert.equal(run.report.verificationFailed, false);
    const after_ = JSON.parse(published(root)!);
    assert.deepEqual(after_.eudiRegistrySources.map((s: any) => s.contentSha256), before.eudiRegistrySources.map((s: any) => s.contentSha256));
    assert.equal(luOf(published(root))!.listingStatus, 'candidate');
    rows.push('| Register sync disabled | verified | publish | 0 | existing register data kept | syncEnabled false, no failure |');

    const fresh = newRoot();
    assert.equal((await crawlOnce(fresh, { enabled: false })).decision.action, 'publish');
    assert.equal(luOf(published(fresh)), undefined);
    rows.push('| Register sync disabled | none | publish | 0 | catalog without register data | syncEnabled false, no failure |');
  });
});

describe('publication rules', () => {
  const map = JSON.parse(MAP_TEXT);
  const report = JSON.stringify({ syncEnabled: false, verificationFailed: false, sources: [] });
  const candidate = (list: NormalizedWallet[]) => JSON.stringify({ wallets: list, eudiRegistrySources: [] });

  it('blocks empty, duplicated or unreadable candidates', () => {
    assert.equal(decidePublication({ map, report, candidate: candidate([]) }).action, 'block');
    assert.match(decidePublication({ map, report, candidate: candidate([wallets[0]!, wallets[0]!]) }).reasons[0]!, /duplicate/);
    assert.equal(decidePublication({ map, report, candidate: '{' }).action, 'block');
    assert.equal(decidePublication({ map, report, candidate: candidate(wallets), previous: '{' }).action, 'block');
  });

  it('blocks a candidate that drops register information of a confirmed wallet', () => {
    const before = [{ ...wallets[0]!, eudiRegistry: { sources: [] } as any }];
    const decision = decidePublication({ map, report, previous: candidate(before), candidate: candidate(wallets) });
    assert.match(decision.reasons[0]!, /would be lost/);
  });
});

describe('checkout precedence over the GitHub copy of this repository', () => {
  const record = (name: string, catalogUrl: string, source: 'github' | 'local', id = LU) =>
    ({ id, orgId: 'org:luxembourg', name, catalogUrl, source }) as unknown as NormalizedWallet;
  const url = 'https://github.com/FIDEScommunity/fides-wallet-catalog/blob/main/community-catalogs/luxembourg/wallet-catalog.json';
  const file = '/work/repo/community-catalogs/luxembourg/wallet-catalog.json';

  it('takes the content from the checkout and keeps the GitHub identity', () => {
    const out = preferCheckout([record('National EUDI Wallet (Luxembourg)', url, 'github')], [record('Walletz', file, 'local')]);
    assert.deepEqual(out.checkout, []);
    assert.deepEqual(out.github.map((w: any) => [w.name, w.catalogUrl, w.source]), [['Walletz', url, 'github']]);
  });

  it('keeps the published GitHub URL when the GitHub copy could not be fetched', () => {
    const out = preferCheckout([], [record('Walletz', file, 'local')], [record('old', url, 'github')]);
    assert.deepEqual(out.checkout.map((w: any) => [w.name, w.catalogUrl, w.source]), [['Walletz', url, 'github']]);
  });

  it('does not bring back a record that moved to another folder', () => {
    const moved = 'community-catalogs/new-owner/wallet-catalog.json';
    const out = preferCheckout([record('old owner', url, 'github')], [record('Walletz', moved, 'local')]);
    assert.deepEqual(out.github, []);
    assert.deepEqual(out.checkout.map((w) => w.name), ['Walletz']);
  });

  it('leaves records that only one side has, and never pairs across folders', () => {
    const other = url.replace('/luxembourg/', '/other/');
    const out = preferCheckout([record('only on GitHub', other, 'github')], [record('only local', file, 'local', 'new-wallet')]);
    assert.deepEqual(out.github.map((w) => w.name), ['only on GitHub']);
    assert.deepEqual(out.checkout.map((w: any) => [w.name, w.source]), [['only local', 'local']]);
  });
});
