import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyTrackerOverride } from './crawler/eudiTrackerEnrichment.js';
import type { EudiTrackerEnrichment } from './types/wallet.js';

const tracker: EudiTrackerEnrichment = {
  source: 'https://github.com/L3-iGrant/eudi-wallet-tracker',
  fetchedAt: '2026-12-29T00:00:00.000Z',
  countryName: 'Croatia',
  isoAlpha2: 'HR',
  trackerPageSlug: 'croatia',
  trackerPageUrl: 'https://eudi-wallet-tracker.igrant.io/tracker/croatia',
  badgeSvgUrl: 'https://eudi-wallet-tracker.igrant.io/badge/HR.svg',
  status: 'Closed Pilot / LSP',
  statusOrder: 3,
  walletName: 'Certilia Wallet',
  walletProvider: 'Ministry of Finance / Financial Agency (FINA)',
  assuranceLevel: 'high',
  lspParticipation: ['EWC'],
  notes: 'The Certilia Wallet is being upgraded.',
  sources: [
    { title: 'Certilia', url: 'https://www.certilia.com/' },
    { title: 'AKD - EUDI Wallet', url: 'https://www.akd.hr/en/solutions/digital-identity-solutions/eudi-wallet' },
    { title: 'Readiness of the final phase', url: 'https://example.org/final' },
  ],
};
const override = { omit: ['walletName', 'walletProvider', 'notes'] as (keyof EudiTrackerEnrichment)[], excludeTerms: ['Certilia', 'FINA'] };

describe('iGrant tracker overrides', () => {
  it('leaves the other product out and keeps the country data', () => {
    const result = applyTrackerOverride(tracker, override);
    assert.equal(result.walletName, undefined);
    assert.equal(result.walletProvider, undefined);
    assert.equal(result.notes, undefined);
    assert.equal(result.status, 'Closed Pilot / LSP');
    assert.deepEqual(result.lspParticipation, ['EWC']);
    assert.deepEqual(result.sources?.map((s) => s.title), ['AKD - EUDI Wallet', 'Readiness of the final phase']);
    assert.doesNotMatch(JSON.stringify(result), /certilia|\bfina\b/i);
  });

  it('also drops names that appear in another field after an upstream edit', () => {
    const result = applyTrackerOverride({ ...tracker, qtspPartner: 'FINA', assuranceLevel: 'high (Certilia)' }, override);
    assert.equal(result.qtspPartner, undefined);
    assert.equal(result.assuranceLevel, undefined);
  });

  it('changes nothing without an override', () => {
    assert.deepEqual(applyTrackerOverride(tracker, undefined), tracker);
  });
});
