import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { classifyNationalEudiWallets } from './crawler/nationalEudiWallets.js';
import type { NormalizedWallet } from './types/wallet.js';

const wallet = (orgId: string, id: string, extra: object = {}) =>
  ({ orgId, id, type: 'personal', ...extra }) as unknown as NormalizedWallet;

describe('national EUDI wallet classification', () => {
  let root: string;
  before(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'national-'));
    await fs.mkdir(path.join(root, 'data'));
    await fs.writeFile(path.join(root, 'data/eudi-tracker-wallet-map.json'), JSON.stringify({
      mappings: { 'org:a:tracked': 'AT', 'org:b:both': 'FI', 'org:eu:eudi-reference-personal-wallet': 'BE' },
    }));
    await fs.writeFile(path.join(root, 'data/eudi-registry-wallet-map.json'), JSON.stringify({
      solutions: [
        { wallet: 'org:b:both', state: 'confirmed', national: true },
        { wallet: 'org:c:registered', state: 'confirmed', national: true },
        { wallet: 'org:d:private', state: 'confirmed' },
        { wallet: 'org:e:pending', state: 'pending', national: true },
      ],
    }));
  });
  after(() => fs.rm(root, { recursive: true, force: true }));

  const national = async (input: NormalizedWallet[]) =>
    (await classifyNationalEudiWallets(input, root)).filter((w) => w.nationalEudiWallet === true).map((w) => w.id);

  it('takes tracker mappings and confirmed national register mappings, each wallet once', async () => {
    assert.deepEqual(
      await national([
        wallet('org:a', 'tracked'), wallet('org:b', 'both'), wallet('org:c', 'registered'),
        wallet('org:d', 'private'), wallet('org:e', 'pending'), wallet('org:eu', 'eudi-reference-personal-wallet'),
      ]),
      ['tracked', 'both', 'registered']);
  });

  it('does not depend on fetched tracker or register data', async () => {
    assert.deepEqual(await national([wallet('org:c', 'registered'), wallet('org:a', 'tracked')]), ['registered', 'tracked']);
  });

  it('ignores a flag from a catalog file and skips business wallets', async () => {
    const [forged, business] = await classifyNationalEudiWallets(
      [wallet('org:x', 'forged', { nationalEudiWallet: true }), wallet('org:a', 'tracked', { type: 'organizational' })], root);
    assert.equal('nationalEudiWallet' in forged!, false);
    assert.equal(business!.nationalEudiWallet, undefined);
  });
});
