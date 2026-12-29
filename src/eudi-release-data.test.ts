import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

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
    assert.deepEqual(byId('cartera-digital-beta').map((w) => w.orgId), ['org:spain']);
    assert.deepEqual(byId('certilia-wallet').map((w) => w.orgId), ['org:akd-d-o-o']);
    assert.deepEqual(byId('national-eudi-wallet-croatia').map((w) => w.orgId), ['org:croatia']);
    assert.equal(byId('cartera-digital-beta')[0]!.releaseDate, undefined);
  });

  it('links the Spanish register provider to AEAD', () => {
    assert.equal(registry.providers['VATES-Q2802923I'], 'org:agencia-estatal-de-administracion-digital');
  });

  it('gives the national Croatian wallet no tracker text about Certilia or FINA', () => {
    assert.equal(tracker.mappings['org:croatia:national-eudi-wallet-croatia'], 'HR');
    const override = tracker.overrides['org:croatia:national-eudi-wallet-croatia'];
    assert.deepEqual(override.omit, ['walletName', 'walletProvider', 'notes']);
    assert.ok(override.excludeTerms.includes('Certilia') && override.excludeTerms.includes('FINA'));
    assert.ok(!Object.keys(tracker.mappings).some((key) => key.endsWith(':certilia-wallet')));
  });
});
