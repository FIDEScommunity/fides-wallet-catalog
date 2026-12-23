import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  buildImportPlan,
  emptyState,
  loadCommittedExportPayload,
  foldOtherOrgCatalogsIntoSlug,
  mergeWalletIntoCatalog,
  type WpExportEntry,
} from '../scripts/import-wp-submissions.ts';

test('loadCommittedExportPayload returns null when the file is absent', async () => {
  const missing = path.join(os.tmpdir(), `fides-missing-${Date.now()}.json`);
  assert.equal(await loadCommittedExportPayload(missing), null);
});

test('loadCommittedExportPayload parses a committed export file', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fides-export-'));
  const file = path.join(dir, 'wallet.json');
  const payload = {
    schemaVersion: '1.0.0',
    catalogType: 'wallet',
    generatedAt: new Date().toISOString(),
    entries: [
      {
        itemId: 'example-wallet',
        slug: 'fides',
        filename: 'wallet-catalog.json',
        source: 'wordpress',
        document: {
          orgId: 'org:fides',
          wallets: [{ id: 'example-wallet', name: 'Example' }],
        },
      },
    ],
  };
  await fs.writeFile(file, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  const loaded = await loadCommittedExportPayload(file);
  assert.equal(loaded?.entries.length, 1);
  assert.equal(loaded?.entries[0].slug, 'fides');
  await fs.rm(dir, { recursive: true, force: true });
});

test('loadCommittedExportPayload throws a clear error on malformed JSON', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fides-export-bad-'));
  const file = path.join(dir, 'wallet.json');
  await fs.writeFile(file, '{ not json', 'utf8');
  await assert.rejects(loadCommittedExportPayload(file), /Invalid committed export/);
  await fs.rm(dir, { recursive: true, force: true });
});

test('mergeWalletIntoCatalog appends and updates by wallet id', () => {
  const entryA: WpExportEntry = {
    itemId: 'example-wallet',
    slug: 'animo',
    filename: 'wallet-catalog.json',
    source: 'wordpress',
    document: {
      orgId: 'org:animo',
      wallets: [{ id: 'example-wallet', name: 'Example', type: 'personal', status: 'beta' }],
    },
  };
  {
    // The merged doc must carry the real last-modification date from the export
    // document (submission updated_at), not a fresh "now" stamp.
    const realDate = '2026-01-15T09:30:00+00:00';
    const dated = mergeWalletIntoCatalog(null, {
      ...entryA,
      document: { ...entryA.document, lastUpdated: realDate },
    });
    assert.equal(dated.lastUpdated, realDate);
  }
  const entryB: WpExportEntry = {
    itemId: 'example-wallet',
    slug: 'animo',
    filename: 'wallet-catalog.json',
    source: 'wordpress',
    document: {
      orgId: 'org:animo',
      wallets: [{ id: 'example-wallet', name: 'Example v2', type: 'personal', status: 'production' }],
    },
  };
  const other: WpExportEntry = {
    itemId: 'other-wallet',
    slug: 'animo',
    filename: 'wallet-catalog.json',
    source: 'wordpress',
    document: {
      orgId: 'org:animo',
      wallets: [{ id: 'other-wallet', name: 'Other', type: 'organizational', status: 'production' }],
    },
  };

  let doc = mergeWalletIntoCatalog(null, entryA);
  assert.equal(doc.wallets?.length, 1);
  assert.equal(doc.wallets?.[0]?.name, 'Example');

  doc = mergeWalletIntoCatalog(doc, other);
  assert.equal(doc.wallets?.length, 2);

  doc = mergeWalletIntoCatalog(doc, entryB);
  assert.equal(doc.wallets?.length, 2);
  assert.equal(doc.wallets?.find((w) => w.id === 'example-wallet')?.name, 'Example v2');
});

test('buildImportPlan groups by slug and plans prune', () => {
  const entries: WpExportEntry[] = [
    {
      itemId: 'w1',
      slug: 'animo',
      filename: 'wallet-catalog.json',
      source: 'wordpress',
      document: { orgId: 'org:animo', wallets: [{ id: 'w1', name: 'W1', type: 'personal', status: 'production' }] },
    },
  ];
  const previous = emptyState();
  previous.managedWallets = [{ slug: 'oldco', walletId: 'legacy-wallet' }];
  const plan = buildImportPlan(entries, previous);
  assert.equal(plan.groups.length, 1);
  assert.equal(plan.groups[0]?.slug, 'animo');
  assert.equal(plan.prune.length, 1);
});

test('export-to-community pipeline merges create then update for same wallet id', () => {
  const createExport: WpExportEntry = {
    itemId: 'pipeline-wallet',
    slug: 'acme',
    filename: 'wallet-catalog.json',
    source: 'wordpress',
    publishedAt: '2026-06-22T10:00:00.000Z',
    document: {
      orgId: 'org:acme',
      wallets: [{
        id: 'pipeline-wallet',
        name: 'Pipeline Wallet',
        type: 'personal',
        status: 'beta',
        description: 'Initial submission',
      }],
    },
  };
  const updateExport: WpExportEntry = {
    itemId: 'pipeline-wallet',
    slug: 'acme',
    filename: 'wallet-catalog.json',
    source: 'wordpress',
    publishedAt: '2026-06-23T12:00:00.000Z',
    document: {
      orgId: 'org:acme',
      wallets: [{
        id: 'pipeline-wallet',
        name: 'Pipeline Wallet',
        type: 'personal',
        status: 'production',
        description: 'After moderation update',
      }],
    },
  };

  const plan = buildImportPlan([createExport, updateExport], emptyState());
  assert.equal(plan.groups.length, 1);
  assert.equal(plan.groups[0]?.entries.length, 2);
  assert.equal(plan.skipped.length, 0);

  let doc = null as ReturnType<typeof mergeWalletIntoCatalog> | null;
  for (const entry of plan.groups[0]!.entries) {
    doc = mergeWalletIntoCatalog(doc, entry);
  }

  assert.equal(doc?.orgId, 'org:acme');
  assert.equal(doc?.wallets?.length, 1);
  const wallet = doc?.wallets?.[0];
  assert.equal(wallet?.id, 'pipeline-wallet');
  assert.equal(wallet?.status, 'production');
  assert.equal(wallet?.description, 'After moderation update');
  assert.ok(doc?.lastUpdated);
});

test('walletFromEntry prefers embedded wallet id over itemId metadata', () => {
  const entry: WpExportEntry = {
    itemId: 'meta-id',
    slug: 'acme',
    filename: 'wallet-catalog.json',
    source: 'wordpress',
    document: {
      orgId: 'org:acme',
      wallets: [{ id: 'embedded-id', name: 'Embedded', type: 'personal', status: 'production' }],
    },
  };
  const wallet = mergeWalletIntoCatalog(null, entry).wallets?.[0];
  assert.equal(wallet?.id, 'embedded-id');
});

test('foldOtherOrgCatalogsIntoSlug merges siblings and removes the duplicate folder', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fides-fold-'));
  await fs.mkdir(path.join(dir, 'CHE'), { recursive: true });
  await fs.mkdir(path.join(dir, 'swiyu'), { recursive: true });
  await fs.writeFile(
    path.join(dir, 'CHE', 'wallet-catalog.json'),
    `${JSON.stringify({
      orgId: 'org:swiyu',
      lastUpdated: '2026-01-10T12:00:00Z',
      wallets: [
        { id: 'swiyu-wallet', name: 'Old SWIYU Wallet' },
        { id: 'swiyu-generic-issuer', name: 'SWIYU Generic Issuer' },
      ],
    }, null, 2)}\n`,
    'utf8',
  );
  await fs.writeFile(
    path.join(dir, 'swiyu', 'wallet-catalog.json'),
    `${JSON.stringify({
      orgId: 'org:swiyu',
      lastUpdated: '2026-08-28T08:43:13+00:00',
      wallets: [{ id: 'swiyu-wallet', name: 'swiyu Wallet' }],
    }, null, 2)}\n`,
    'utf8',
  );

  const folded = await foldOtherOrgCatalogsIntoSlug('swiyu', 'org:swiyu', dir);
  assert.equal(folded.length, 1);
  assert.equal(folded[0]!.toLowerCase(), 'che');

  const merged = JSON.parse(await fs.readFile(path.join(dir, 'swiyu', 'wallet-catalog.json'), 'utf8'));
  assert.equal(merged.wallets.length, 2);
  assert.equal(merged.wallets[0].name, 'swiyu Wallet');
  assert.equal(merged.wallets[1].id, 'swiyu-generic-issuer');
  await assert.rejects(fs.access(path.join(dir, folded[0]!)), /ENOENT/);
  await fs.rm(dir, { recursive: true, force: true });
});

test('mergeWalletIntoCatalog percent-encodes unicode http URLs', () => {
  const entry: WpExportEntry = {
    itemId: 'example-wallet',
    slug: 'acme',
    filename: 'wallet-catalog.json',
    source: 'wordpress',
    document: {
      orgId: 'org:acme',
      wallets: [{
        id: 'example-wallet',
        name: 'Example',
        description: 'Wallet \u2013 demo',
        website: 'https://example.test',
        media: {
          images: ['https://fides.community/app/uploads/2026/12/FIDES-catalog-media-\u2013-wallet.png'],
        },
      }],
    },
  };
  const wallet = mergeWalletIntoCatalog(null, entry).wallets?.[0] as {
    description: string;
    website: string;
    media: { images: string[] };
  };
  assert.equal(wallet.description, 'Wallet \u2013 demo');
  assert.equal(wallet.website, 'https://example.test');
  assert.equal(
    wallet.media.images[0],
    'https://fides.community/app/uploads/2026/12/FIDES-catalog-media-%E2%80%93-wallet.png',
  );
});
