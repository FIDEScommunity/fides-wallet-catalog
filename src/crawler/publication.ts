/**
 * Decides whether candidate files may replace the published files, and replaces them.
 *
 * The crawler writes only into the candidate folder. Nothing published changes unless this module says so.
 *
 *   publish           everything verified, or register sync deliberately disabled        exit 0
 *   publish-degraded  a register source failed; earlier verified data is retained       exit 2
 *   block             nothing is replaced                                               exit 1
 */
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { EudiRegistrySource, EudiSourceKey } from '../types/eudiRegistry.js';
import type { NormalizedWallet } from '../types/wallet.js';
import { AWL_ANCHORED, PINNED_SIGNERS, SOURCES, type EudiWalletMap } from './eudiRegistryEnrichment.js';

export type PublicationAction = 'publish' | 'publish-degraded' | 'block';

export interface PublicationDecision {
  action: PublicationAction;
  reasons: string[];
}

export const EXIT_CODE: Record<PublicationAction, number> = { publish: 0, block: 1, 'publish-degraded': 2 };

export interface PublicationInput {
  /** File contents. `previous` is undefined when nothing was published before. */
  previous?: string;
  candidate?: string;
  report?: string;
  map: EudiWalletMap;
  pinnedSigners?: ReadonlySet<string>;
}

interface Aggregate {
  wallets?: NormalizedWallet[];
  eudiRegistrySources?: EudiRegistrySource[];
}

interface Report {
  syncEnabled: boolean;
  verificationFailed: boolean;
  sources: { key: string; importStatus: string }[];
}

const walletKey = (wallet: NormalizedWallet): string => `${wallet.orgId}:${wallet.id}`;

const parse = <T>(text: string | undefined): T | undefined => {
  if (text === undefined) return undefined;
  try {
    const value = JSON.parse(text) as unknown;
    return value && typeof value === 'object' ? (value as T) : undefined;
  } catch {
    return undefined;
  }
};

const wasVerified = (source: EudiRegistrySource | undefined): boolean =>
  Boolean(source?.lastVerifiedAt && source.contentSha256 && source.signatureVerified && source.chainVerified && source.revocation === 'good');

const sameData = (a: EudiRegistrySource | undefined, b: EudiRegistrySource | undefined): boolean =>
  a?.contentSha256 === b?.contentSha256 && a?.lastVerifiedAt === b?.lastVerifiedAt &&
  JSON.stringify([a?.solutions, a?.providers]) === JSON.stringify([b?.solutions, b?.providers]);

export function decidePublication(input: PublicationInput): PublicationDecision {
  const block = (...reasons: string[]): PublicationDecision => ({ action: 'block', reasons });

  const previous = input.previous === undefined ? {} : parse<Aggregate>(input.previous);
  if (!previous) return block('the published aggregated.json cannot be read');
  const report = parse<Report>(input.report);
  if (!report) return block('the sync report is missing or is not JSON');
  if (typeof report.syncEnabled !== 'boolean' || typeof report.verificationFailed !== 'boolean' || !Array.isArray(report.sources)) {
    return block('the sync report has an invalid structure');
  }
  const candidate = parse<Aggregate>(input.candidate);
  if (!candidate) return block('the candidate aggregated.json is missing or is not JSON');
  if (!Array.isArray(candidate.wallets) || !candidate.wallets.length) return block('the candidate has no wallets');
  if (!Array.isArray(candidate.eudiRegistrySources)) return block('the candidate has no register source list');
  const keys = candidate.wallets.map(walletKey);
  const duplicates = [...new Set(keys.filter((key, i) => keys.indexOf(key) !== i))];
  if (duplicates.length) return block(`duplicate wallet records: ${duplicates.join(', ')}`);

  const officialUrls = new Set(Object.values(SOURCES).map((source) => source.url));
  if (candidate.wallets.some((w) => w.eudiRegistry?.sources.some((s) => !officialUrls.has(s.url)))) {
    return block('a wallet refers to register data from an unofficial source');
  }
  const linkedNow = new Map(candidate.wallets.map((w) => [walletKey(w), Boolean(w.eudiRegistry)]));
  const confirmed = new Set(input.map.solutions.filter((m) => m.state === 'confirmed').map((m) => m.wallet));
  const lost = (previous.wallets ?? [])
    .filter((w) => w.eudiRegistry && confirmed.has(walletKey(w)) && linkedNow.get(walletKey(w)) === false)
    .map(walletKey);
  if (lost.length) return block(`existing register information would be lost: ${lost.join(', ')}`);

  const before = new Map((previous.eudiRegistrySources ?? []).map((s) => [s.key, s]));
  const after = new Map(candidate.eudiRegistrySources.map((s) => [s.key, s]));

  if (!report.syncEnabled) {
    const all = new Set([...before.keys(), ...after.keys()]);
    const changed = [...all].filter((key) => !sameData(before.get(key), after.get(key)));
    return changed.length
      ? block(`register sync is disabled but register data changed: ${changed.join(', ')}`)
      : { action: 'publish', reasons: ['register sync is disabled; existing register data is kept unchanged'] };
  }

  const pinned = input.pinnedSigners ?? PINNED_SIGNERS;
  const failures: string[] = [];
  const fatal: string[] = [];
  for (const key of Object.keys(SOURCES) as EudiSourceKey[]) {
    const source = after.get(key);
    const reported = report.sources.find((s) => s.key === key);
    if (!source || !reported) {
      fatal.push(`${key}: missing from the candidate or the sync report`);
      continue;
    }
    if (reported.importStatus !== source.importStatus) {
      fatal.push(`${key}: the sync report does not match the candidate`);
      continue;
    }
    const earlier = before.get(key);
    if (source.importStatus === 'ok') {
      if (!wasVerified(source) || !pinned.has(source.signerSha256 ?? '') || source.url !== SOURCES[key].url ||
          (AWL_ANCHORED.has(key) && source.anchoring !== 'awl')) {
        fatal.push(`${key}: marked ok without complete verification`);
      } else if (source.freshness !== 'current') {
        if (wasVerified(earlier)) failures.push(`${key}: the published list is past its NextUpdate`);
        else fatal.push(`${key}: the list is past its NextUpdate and there is no earlier verified data`);
      }
    } else if (!wasVerified(earlier)) {
      fatal.push(`${key}: ${source.error ?? 'failed'}; there is no earlier verified data to fall back to`);
    } else if (!sameData(earlier, source)) {
      fatal.push(`${key}: failed, but the candidate does not keep the earlier verified data`);
    } else {
      failures.push(`${key}: ${source.error ?? 'failed'}; keeping data verified at ${earlier!.lastVerifiedAt}`);
    }
  }
  if (fatal.length) return block(...fatal, ...failures);
  if (report.verificationFailed !== failures.length > 0) return block('the sync report does not match the candidate');
  return failures.length ? { action: 'publish-degraded', reasons: failures } : { action: 'publish', reasons: ['all register lists verified'] };
}

export interface PublishOptions {
  rootDir: string;
  candidateDir: string;
  dryRun?: boolean;
  /** Paths relative to rootDir. */
  aggregatedFile?: string;
  reportFile?: string;
  mapFile?: string;
  pinnedSigners?: ReadonlySet<string>;
}

async function filesUnder(dir: string, base = dir): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? filesUnder(full, base) : Promise.resolve([path.relative(base, full)]);
    })
  );
  return nested.flat();
}

const readIfPresent = async (file: string): Promise<string | undefined> =>
  existsSync(file) ? fs.readFile(file, 'utf-8') : undefined;

export async function publishCandidate(options: PublishOptions): Promise<PublicationDecision> {
  const aggregated = options.aggregatedFile ?? 'data/aggregated.json';
  const report = options.reportFile ?? 'data/eudi-registry-sync-report.json';
  const staged = path.join(options.candidateDir, 'files');
  const decision = decidePublication({
    previous: await readIfPresent(path.join(options.rootDir, aggregated)),
    candidate: await readIfPresent(path.join(staged, aggregated)),
    report: await readIfPresent(path.join(staged, report)),
    map: JSON.parse(await fs.readFile(path.join(options.rootDir, options.mapFile ?? 'data/eudi-registry-wallet-map.json'), 'utf-8')) as EudiWalletMap,
    pinnedSigners: options.pinnedSigners,
  });

  await fs.mkdir(options.candidateDir, { recursive: true });
  await fs.writeFile(
    path.join(options.candidateDir, 'publication-decision.json'),
    `${JSON.stringify({ ...decision, dryRun: Boolean(options.dryRun) }, null, 2)}\n`
  );

  if (decision.action !== 'block' && !options.dryRun) {
    // Copy next to the target first, then rename, so a published file is never half written.
    const files = await filesUnder(staged);
    for (const file of files) {
      const target = path.join(options.rootDir, file);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(path.join(staged, file), `${target}.next`);
    }
    for (const file of files) await fs.rename(path.join(options.rootDir, `${file}.next`), path.join(options.rootDir, file));
  }
  return decision;
}

export function describeDecision(decision: PublicationDecision, dryRun: boolean): string[] {
  const outcome = {
    publish: dryRun ? 'would publish' : 'published',
    'publish-degraded': dryRun ? 'would publish with retained register data' : 'published with retained register data',
    block: 'BLOCKED, published files are unchanged',
  }[decision.action];
  return ['## Publication decision', '', `- Outcome: ${outcome}`, `- Dry run: ${dryRun ? 'yes' : 'no'}`, ...decision.reasons.map((r) => `- ${r}`), ''];
}
