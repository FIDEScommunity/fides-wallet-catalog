import assert from 'node:assert/strict';
import fs from 'fs/promises';
import { afterEach, describe, it } from 'node:test';
import { enrichWalletsWithEudiTracker } from './crawler/eudiTrackerEnrichment.js';
import type { NormalizedWallet } from './types/wallet.js';

const KEY = 'org:croatia:national-eudi-wallet-croatia';
const wallet = (orgId: string, id: string) => ({ orgId, id, type: 'personal' }) as unknown as NormalizedWallet;
const country = (isoAlpha2: string, name: string) => ({ isoAlpha2, name, status: 'Closed Pilot / LSP', assuranceLevel: 'high', lspParticipation: ['EWC'], notableIssuers: ['PID'] });
const realFetch = globalThis.fetch;
const realReadFile = fs.readFile;

describe('iGrant tracker exclusions', () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
    fs.readFile = realReadFile;
  });

  const enrich = () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ countries: [country('HR', 'Croatia'), country('FI', 'Finland')] }))) as typeof fetch;
    return enrichWalletsWithEudiTracker([
      wallet('org:croatia', 'national-eudi-wallet-croatia'),
      wallet('org:finland', 'national-eudi-wallet-finland'),
    ]);
  };

  it('attaches nothing to the Croatian wallet and leaves other countries as they are', async () => {
    const [croatia, finland] = await enrich();
    assert.equal(croatia!.eudiTracker, undefined);
    assert.equal(finland!.eudiTracker?.status, 'Closed Pilot / LSP');
  });

  it('keeps the exclusion when a mapping is added again', async () => {
    fs.readFile = (async (...args: Parameters<typeof realReadFile>) => {
      const text = String(await realReadFile(...args));
      if (!String(args[0]).endsWith('eudi-tracker-wallet-map.json')) return text;
      const map = JSON.parse(text);
      map.mappings[KEY] = 'HR';
      return JSON.stringify(map);
    }) as typeof fs.readFile;
    const [croatia] = await enrich();
    assert.equal(croatia!.eudiTracker, undefined);
  });
});
