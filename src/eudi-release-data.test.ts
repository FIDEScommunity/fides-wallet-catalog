import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { classifyNationalEudiWallets } from './crawler/nationalEudiWallets.js';
import type { NormalizedWallet } from './types/wallet.js';

const read = (file: string) => JSON.parse(readFileSync(path.join(process.cwd(), file), 'utf8'));
const wallets = readdirSync(path.join(process.cwd(), 'community-catalogs'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap((entry) => {
    try {
      const catalog = read(`community-catalogs/${entry.name}/wallet-catalog.json`);
      return (catalog.wallets as { id: string; releaseDate?: string }[]).map((w) => ({ ...w, orgId: catalog.orgId as string }));
    } catch {
      return [];
    }
  });
const byId = (id: string) => wallets.filter((w) => w.id === id);
const registry = read('data/eudi-registry-wallet-map.json');
const tracker = read('data/eudi-tracker-wallet-map.json');

describe('EUDI release data: Spain and Croatia', () => {
  it('keeps each identifier exactly once under the right organization', () => {
    assert.deepEqual(byId('cartera-digital-beta').map((w) => w.orgId), ['org:agencia-estatal-de-administracion-digital']);
    assert.deepEqual(byId('certilia-wallet').map((w) => w.orgId), ['org:akd-d-o-o']);
    assert.deepEqual(byId('national-eudi-wallet-croatia').map((w) => w.orgId), ['org:croatia']);
    assert.equal(byId('cartera-digital-beta')[0]!.releaseDate, undefined);
  });

  it('links the Spanish register provider to AEAD', () => {
    assert.equal(registry.providers['VATES-Q2802923I'], 'org:agencia-estatal-de-administracion-digital');
  });

  it('keeps the first listing date of Cartera Digital from the catalog history', () => {
    const history = read('data/wallet-history-state.json');
    const text = JSON.stringify(history);
    assert.match(text, /"org:agencia-estatal-de-administracion-digital:cartera-digital-beta":\{"firstSeenAt":"2026-01-07T19:19:39\.000Z"/);
    assert.doesNotMatch(text, /org:spain:cartera-digital-beta/);
  });

  it('never attaches tracker data to the national Croatian wallet', () => {
    const key = 'org:croatia:national-eudi-wallet-croatia';
    assert.equal(tracker.mappings[key], undefined);
    assert.ok(tracker.excluded[key]);
    assert.ok(!Object.keys(tracker.mappings).some((k) => k.endsWith(':certilia-wallet')));
  });

  it('classifies the four registered wallets as national, and not Certilia', async () => {
    const input = wallets.map((w) => ({ ...w, type: (w as { type?: string }).type })) as unknown as NormalizedWallet[];
    const national = (await classifyNationalEudiWallets(input)).filter((w) => w.nationalEudiWallet).map((w) => w.id);
    for (const id of ['national-eudi-wallet-luxembourg', 'national-eudi-wallet-finland', 'cartera-digital-beta', 'national-eudi-wallet-croatia']) {
      assert.equal(national.filter((n) => n === id).length, 1, id);
    }
    assert.ok(!national.includes('certilia-wallet'));
  });
});
