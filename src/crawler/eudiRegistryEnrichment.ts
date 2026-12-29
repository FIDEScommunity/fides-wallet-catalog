/**
 * Import of the European Commission EUDI Wallet registers and enrichment of national wallets.
 *
 * Trust: every list is a compact JWS. The signing certificate must be one of the certificates announced in
 * the Official Journal (C/2026/6667). Lists named by the Anchor Wallet List also need a verified AWL and a
 * matching pointer. Candidate lists are outside the AWL and are checked against the same Official Journal
 * certificates. A valid signature, a pinned signer, a certificate chain and a revocation check are recorded
 * separately.
 *
 * Failure: a list that cannot be fetched or validated keeps the last validated data of that source, marked stale.
 * An unavailable AWL does not fall back to pinned signers for lists that the AWL is required to anchor.
 */
import { createPublicKey, createHash, verify, X509Certificate } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { NormalizedWallet } from '../types/wallet.js';
import type {
  EudiAnchoring,
  EudiListedProvider,
  EudiListedSolution,
  EudiRegisterType,
  EudiRevocation,
  EudiRegistryEnrichment,
  EudiRegistryProviderRef,
  EudiRegistrySource,
  EudiRegistryVersion,
  EudiSourceKey,
} from '../types/eudiRegistry.js';

const BASE = 'https://trust.tech.ec.europa.eu/lists/eudiw/';
export const AWL_URL = 'https://trust.tech.ec.europa.eu/tools/eu-awl.json';
const DASHBOARD = 'https://eidas.ec.europa.eu/efda/wallet-candidate/certified-wallet';
const C9V = 'http://data.europa.eu/c9v/';

interface SourceDefinition {
  url: string;
  listType: string;
  kind: 'wallets' | 'providers';
  register?: EudiRegisterType;
}

export const SOURCES: Record<EudiSourceKey, SourceDefinition> = {
  candidateWallets: { url: `${BASE}candidate-wallets.json`, listType: `${C9V}EUListOfCandidateWallets`, kind: 'wallets', register: 'candidate' },
  certifiedWallets: { url: `${BASE}certified-wallets.json`, listType: `${C9V}EUListOfCertifiedWallets`, kind: 'wallets', register: 'certified' },
  candidateWalletProviders: { url: `${BASE}candidate-wallet-providers.json`, listType: `${C9V}LoTEType/EUCandidateWalletProvidersList`, kind: 'providers' },
  candidatePidProviders: { url: `${BASE}candidate-pid-providers.json`, listType: `${C9V}LoTEType/EUCandidatePIDProvidersList`, kind: 'providers' },
  walletProviders: { url: `${BASE}wallet-providers.json`, listType: 'http://uri.etsi.org/19602/LoTEType/EUWalletProvidersList', kind: 'providers' },
  pidProviders: { url: `${BASE}pid-providers.json`, listType: 'http://uri.etsi.org/19602/LoTEType/EUPIDProvidersList', kind: 'providers' },
};

/** SHA-256 of the DER certificates allowed to sign the AWL and the lists. */
export const PINNED_SIGNERS: ReadonlySet<string> = new Set([
  'e0a620fbb6747362bb933ac44169d676a553444716cf5f31605f12a22b8396b1',
  'df7e29360c34b2b8d6d5f40325c1d4d12c9922cecd33b7407674a74b2b3ca1e5',
  'b63d416744e7098bf9ec2caa596a93bc2468e37f8284ba65ecc061711bcbaa18',
  '236103f03a8031ae8f47f9059bf8de38564cdbfebedde4a597d50f8980aa653b',
  'd2064fdd70f6982dcc516b86d9d5c56aea939417c624b2e478c0b29de54f8474',
  '8a580993d9fe4304d1c533ce201a0938d722e2408d37951ef3fd5d061858a67d',
]);

export interface SignerTrust {
  chainVerified: boolean;
  revocation: EudiRevocation;
}

export interface EudiImportOptions {
  now?: Date;
  fetchText?: (url: string) => Promise<string>;
  pinnedSigners?: ReadonlySet<string>;
  /** Tests inject this. Production checks the issuer chain and OCSP. */
  signerTrust?: (certificate: X509Certificate) => Promise<SignerTrust>;
  /** When false, the crawl keeps the previous register data and does not fetch sources. */
  enabled?: boolean;
  previousAwlSequence?: number;
  previousAwlHash?: string;
}

/** Lists that Official Journal C/2026/6667 places under the Anchor Wallet List. */
export const AWL_ANCHORED: ReadonlySet<EudiSourceKey> = new Set(['certifiedWallets', 'walletProviders', 'pidProviders']);

export interface EudiWalletMap {
  solutions: { countryCode: string; solutionId: string; wallet: string | null; state: 'confirmed' | 'pending' | 'unresolved' }[];
  providers?: Record<string, string>;
}

type Json = Record<string, any>;

async function defaultFetchText(url: string): Promise<string> {
  let last: Error | undefined;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'error' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      last = err as Error;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
  }
  throw last ?? new Error('fetch failed');
}

function infoAccessUris(certificate: X509Certificate, label: string): string[] {
  const text = certificate.infoAccess ?? '';
  return [...text.matchAll(new RegExp(`${label} - URI:(\\S+)`, 'g'))].map((match) => match[1]!);
}

/** Issuer chain from the certificate AIA, then OCSP. Revoked or an unverifiable chain fails the import. */
export async function checkSignerTrust(certificate: X509Certificate): Promise<SignerTrust> {
  const issuers = infoAccessUris(certificate, 'CA Issuers');
  if (!issuers.length) return { chainVerified: false, revocation: 'unavailable' };
  const dir = mkdtempSync(path.join(os.tmpdir(), 'eudi-signer-'));
  try {
    const leaf = path.join(dir, 'leaf.pem');
    writeFileSync(leaf, certificate.toString());
    const bundle = path.join(dir, 'issuer.p7b');
    const response = await fetch(issuers[0]!, { signal: AbortSignal.timeout(20_000), redirect: 'error' });
    if (!response.ok) throw new Error(`issuer download HTTP ${response.status}`);
    writeFileSync(bundle, Buffer.from(await response.arrayBuffer()));
    const pem = execFileSync('openssl', ['pkcs7', '-inform', 'DER', '-in', bundle, '-print_certs'], { encoding: 'utf8' });
    const chain = path.join(dir, 'chain.pem');
    writeFileSync(chain, pem);
    execFileSync('openssl', ['verify', '-CAfile', chain, leaf], { stdio: 'ignore' });
    const issuer = pem.split('-----END CERTIFICATE-----').map((part) => part.trim()).filter(Boolean)
      .map((part) => `${part}\n-----END CERTIFICATE-----\n`)
      .find((part) => {
        try {
          return certificate.checkIssued(new X509Certificate(part));
        } catch {
          return false;
        }
      });
    if (!issuer) return { chainVerified: true, revocation: 'unavailable' };
    const issuerFile = path.join(dir, 'issuer.pem');
    writeFileSync(issuerFile, issuer);
    const ocsp = infoAccessUris(certificate, 'OCSP')[0];
    if (!ocsp) return { chainVerified: true, revocation: 'unavailable' };
    const urls = ocsp.startsWith('https://') ? [ocsp, `http://${ocsp.slice('https://'.length)}`] : [ocsp];
    for (const url of urls) {
      try {
        const text = execFileSync(
          'openssl',
          ['ocsp', '-issuer', issuerFile, '-cert', leaf, '-url', url, '-resp_text', '-timeout', '15'],
          { encoding: 'utf8' }
        );
        if (/Cert Status:\s*revoked/i.test(text)) return { chainVerified: true, revocation: 'revoked' };
        if (/Cert Status:\s*good/i.test(text)) return { chainVerified: true, revocation: 'good' };
      } catch {
        // Try the next responder URL. LibreSSL on some hosts cannot open the HTTPS responder.
      }
    }
    return { chainVerified: true, revocation: 'unavailable' };
  } catch {
    return { chainVerified: false, revocation: 'not-checked' };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Verify a compact JWS signed with a pinned certificate and return its payload. */
export function verifyList(token: string, pinned: ReadonlySet<string>, now: Date): { payload: Json; signer: string; certificate: X509Certificate; contentSha256: string } {
  const parts = token.trim().split('.');
  if (parts.length !== 3) throw new Error('not a compact JWS');
  const header = JSON.parse(Buffer.from(parts[0]!, 'base64url').toString('utf8')) as Json;
  if (header.alg !== 'RS512') throw new Error(`unsupported alg ${String(header.alg)}`);
  const leaf = Array.isArray(header.x5c) ? header.x5c[0] : undefined;
  if (typeof leaf !== 'string') throw new Error('no x5c certificate');
  const der = Buffer.from(leaf, 'base64');
  const signer = createHash('sha256').update(der).digest('hex');
  if (!pinned.has(signer)) throw new Error(`signer certificate not pinned (${signer.slice(0, 16)})`);
  const certificate = new X509Certificate(der);
  if (now < new Date(certificate.validFrom) || now > new Date(certificate.validTo)) {
    throw new Error('signer certificate outside its validity period');
  }
  const valid = verify(
    'sha512',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    createPublicKey(certificate.publicKey.export({ type: 'spki', format: 'pem' })),
    Buffer.from(parts[2]!, 'base64url')
  );
  if (!valid) throw new Error('signature verification failed');
  const payloadBytes = Buffer.from(parts[1]!, 'base64url');
  return {
    payload: JSON.parse(payloadBytes.toString('utf8')) as Json,
    signer,
    certificate,
    contentSha256: createHash('sha256').update(payloadBytes).digest('hex'),
  };
}

// ---------- Parsing ----------

function english(values: unknown): string | undefined {
  if (!Array.isArray(values)) return undefined;
  const hit = values.find((v) => v?.lang === 'en') ?? values[0];
  const text = String(hit?.value ?? hit?.uriValue ?? '').trim();
  return text || undefined;
}

function englishAll(values: unknown): string[] | undefined {
  if (!Array.isArray(values)) return undefined;
  const out = values.map((v) => String(v?.value ?? '').trim()).filter(Boolean);
  return out.length ? [...new Set(out)] : undefined;
}

function website(entity: Json): string | undefined {
  const uris: unknown[] = entity?.TEAddress?.TEElectronicAddress ?? [];
  return uris.map((u: any) => String(u?.uriValue ?? '')).find((u) => u.startsWith('https://'));
}

function providerRef(entity: Json | undefined): EudiRegistryProviderRef | undefined {
  const name = english(entity?.TEName);
  if (!entity || !name) return undefined;
  return {
    name,
    tradeName: english(entity.TETradeName),
    registrationIdentifier: english(entity.OfficialRegistrationIdentifiers),
    websiteUrl: website(entity),
  };
}

function statusCode(uri: string, register: EudiRegisterType): EudiRegistryVersion['statusCode'] {
  const list = register === 'certified' ? 'EUListOfCertifiedWallets/CertifiedWalletStatus/' : 'EUListOfCandidateWallets/CandidateWalletStatus/';
  const code = uri.startsWith(`${C9V}${list}`) ? uri.slice(C9V.length + list.length) : '';
  return code === 'active' || code === 'suspended' || code === 'withdrawn' ? code : 'unknown';
}

function parseWallets(root: Json, register: EudiRegisterType): EudiListedSolution[] {
  // An empty register omits the array. Any other array means the format changed: that is not "empty".
  const unexpected = Object.keys(root).filter((key) => key !== 'CertifiedWalletList' && key !== 'ListAndSchemeInformation' && Array.isArray(root[key]));
  if (unexpected.length) throw new Error(`unexpected list key ${unexpected.join(', ')}`);
  const entries = root.CertifiedWalletList ?? [];
  if (!Array.isArray(entries)) throw new Error('wallet list is not an array');
  return entries.map((entry: Json) => {
    const countryCode = String(entry.CountryCode ?? '');
    const solutionId = String(entry.WalletIdentifier ?? '');
    if (!countryCode || !solutionId || !Array.isArray(entry.VersionedWalletList) || !entry.VersionedWalletList.length) {
      throw new Error('wallet entry without country, identifier or versions');
    }
    const versions: EudiRegistryVersion[] = entry.VersionedWalletList.map((v: Json) => {
      const version = String(v.WalletVersion ?? '');
      const upstreamStatus = String(v.WalletStatus ?? '');
      if (!version || !upstreamStatus) throw new Error(`version without number or status (${solutionId})`);
      const functionalities = Array.isArray(v.Capabilities)
        ? v.Capabilities.map((c: Json) => ({
            id: String(c.Function ?? ''),
            supported: typeof c.IsSupported === 'boolean' ? c.IsSupported : undefined,
            certified: typeof c.IsCertified === 'boolean' ? c.IsCertified : undefined,
          })).filter((c: { id: string }) => c.id)
        : undefined;
      const pidProviders = (v.ElectronicIdentificationScheme?.PIDProviders ?? [])
        .map(providerRef)
        .filter(Boolean) as EudiRegistryProviderRef[];
      return {
        version,
        register,
        upstreamStatus,
        statusCode: statusCode(upstreamStatus, register),
        alternativeNames: englishAll(v.WalletVersionAlternativeNames),
        notes: typeof v.Notes === 'string' && v.Notes.trim() ? v.Notes.trim() : undefined,
        functionalities,
        certificationDetails: v.CertificationDetails,
        walletProvider: providerRef(v.WalletProvider),
        pidProviders: pidProviders.length ? pidProviders : undefined,
      };
    });
    return {
      countryCode,
      solutionId,
      officialName: english(entry.WalletName),
      alternativeNames: englishAll(entry.WalletAlternativeNames),
      versions,
    };
  });
}

function parseProviders(root: Json): EudiListedProvider[] {
  const entries = root.TrustedEntitiesList ?? [];
  if (!Array.isArray(entries)) throw new Error('provider list is not an array');
  return entries.map((entry: Json) => {
    const info = entry.TrustedEntityInformation;
    const name = english(info?.TEName);
    if (!name) throw new Error('provider entry without a name');
    return {
      name,
      registrationIdentifier: english(info.TETradeName),
      solutionNames: (entry.TrustedEntityServices ?? [])
        .map((s: Json) => english(s?.ServiceInformation?.ServiceName))
        .filter(Boolean) as string[],
    };
  });
}

// ---------- Import ----------

interface AwlResult {
  ok: boolean;
  error?: string;
  pointers: Map<string, Set<string>>;
  sequenceNumber?: number;
  nextUpdate?: string;
}

async function importAwl(options: EudiImportOptions & { now: Date; fetchText: (url: string) => Promise<string>; pinnedSigners: ReadonlySet<string>; signerTrust: (certificate: X509Certificate) => Promise<SignerTrust> }): Promise<AwlResult & { contentSha256?: string }> {
  const pointers = new Map<string, Set<string>>();
  try {
    const verified = verifyList(await options.fetchText(AWL_URL), options.pinnedSigners, options.now);
    const trust = await options.signerTrust(verified.certificate);
    if (!trust.chainVerified) throw new Error('AWL signer chain could not be validated');
    if (trust.revocation === 'revoked') throw new Error('AWL signer certificate is revoked');
    if (trust.revocation !== 'good') throw new Error('AWL signer revocation status is unavailable');
    const info: Json = verified.payload.LoTE?.ListAndSchemeInformation ?? {};
    const sequenceNumber = Number(info.LoTESequenceNumber);
    if (!Number.isInteger(sequenceNumber)) throw new Error('AWL has no sequence number');
    const issuedAt = String(info.ListIssueDateTime ?? info.LoTEIssueDateTime ?? '');
    if (issuedAt && Date.parse(issuedAt) - options.now.getTime() > 24 * 60 * 60 * 1000) {
      throw new Error('AWL publication date is in the future');
    }
    if (info.NextUpdate && options.now > new Date(String(info.NextUpdate))) {
      throw new Error('AWL NextUpdate has passed');
    }
    if (options.previousAwlSequence !== undefined && sequenceNumber < options.previousAwlSequence) {
      throw new Error(`AWL sequence number went back from ${options.previousAwlSequence} to ${sequenceNumber}`);
    }
    if (
      options.previousAwlSequence !== undefined &&
      sequenceNumber === options.previousAwlSequence &&
      options.previousAwlHash &&
      options.previousAwlHash !== verified.contentSha256
    ) {
      throw new Error('AWL sequence number is unchanged but the document changed');
    }
    for (const pointer of info.PointersToOtherLoTE ?? []) {
      const digests = new Set<string>();
      for (const identity of pointer.ServiceDigitalIdentities ?? []) {
        for (const cert of identity.X509Certificates ?? []) {
          digests.add(createHash('sha256').update(Buffer.from(String(cert.val), 'base64')).digest('hex'));
        }
      }
      pointers.set(String(pointer.LoTELocation), digests);
    }
    lastAwlState = { awlSequence: sequenceNumber, awlHash: verified.contentSha256 };
    return {
      ok: true,
      pointers,
      sequenceNumber,
      nextUpdate: info.NextUpdate ? String(info.NextUpdate) : undefined,
      contentSha256: verified.contentSha256,
    };
  } catch (err) {
    const error = (err as Error).message;
    console.warn(`  EUDI registry: AWL verification failed (${error}); anchored lists keep their last validated data`);
    return { ok: false, error, pointers };
  }
}

async function importSource(
  key: EudiSourceKey,
  previous: EudiRegistrySource | undefined,
  awl: AwlResult,
  options: EudiImportOptions & { now: Date; fetchText: (url: string) => Promise<string>; pinnedSigners: ReadonlySet<string>; signerTrust: (certificate: X509Certificate) => Promise<SignerTrust> }
): Promise<EudiRegistrySource> {
  const definition = SOURCES[key];
  const attemptAt = options.now.toISOString();
  try {
    if (AWL_ANCHORED.has(key) && !awl.ok) {
      throw new Error(`Anchor Wallet List verification failed (${awl.error ?? 'unavailable'})`);
    }
    const verified = verifyList(await options.fetchText(definition.url), options.pinnedSigners, options.now);
    const trust = await options.signerTrust(verified.certificate);
    if (!trust.chainVerified) throw new Error('signer certificate chain could not be validated');
    if (trust.revocation === 'revoked') throw new Error('signer certificate is revoked');
    if (trust.revocation !== 'good') throw new Error('signer revocation status is unavailable');
    const payload = verified.payload;
    const signer = verified.signer;
    const root: Json | undefined = definition.kind === 'wallets' ? payload.LoCW : payload.LoTE;
    const info: Json | undefined = root?.ListAndSchemeInformation;
    if (!root || !info) throw new Error('unexpected document structure');
    const listType = String(info.ListType ?? info.LoTEType ?? '');
    if (listType !== definition.listType) throw new Error(`unexpected list type ${listType}`);
    const sequenceNumber = Number(info.ListSequenceNumber ?? info.LoTESequenceNumber);
    if (!Number.isInteger(sequenceNumber)) throw new Error('no sequence number');
    if (previous?.sequenceNumber !== undefined && sequenceNumber < previous.sequenceNumber) {
      throw new Error(`sequence number went back from ${previous.sequenceNumber} to ${sequenceNumber}`);
    }
    if (
      previous?.sequenceNumber === sequenceNumber &&
      previous.contentSha256 &&
      previous.contentSha256 !== verified.contentSha256
    ) {
      throw new Error('sequence number is unchanged but the document changed');
    }
    const issuedAt = String(info.ListIssueDateTime ?? '');
    if (!issuedAt || Number.isNaN(Date.parse(issuedAt))) throw new Error('no publication date');
    if (Date.parse(issuedAt) - options.now.getTime() > 24 * 60 * 60 * 1000) throw new Error('publication date is in the future');
    const pointed = awl.pointers.get(definition.url);
    if (AWL_ANCHORED.has(key) && !pointed) throw new Error('Anchor Wallet List has no pointer for this list');
    if (pointed && !pointed.has(signer)) throw new Error('signer does not match the Anchor Wallet List pointer');
    const anchoring: EudiAnchoring = pointed ? 'awl' : 'pinned-signer';
    const nextUpdate = info.NextUpdate ? String(info.NextUpdate) : undefined;
    if (!nextUpdate || Number.isNaN(Date.parse(nextUpdate))) throw new Error('no NextUpdate');
    const solutions = definition.kind === 'wallets' ? parseWallets(root, definition.register!) : undefined;
    const providers = definition.kind === 'providers' ? parseProviders(root) : undefined;
    return {
      key,
      url: definition.url,
      listType,
      importStatus: 'ok',
      lastAttemptAt: attemptAt,
      lastVerifiedAt: attemptAt,
      sequenceNumber,
      issuedAt,
      nextUpdate,
      entryCount: (solutions ?? providers ?? []).length,
      signerSha256: signer,
      signatureVerified: true,
      anchoring,
      contentSha256: verified.contentSha256,
      chainVerified: trust.chainVerified,
      revocation: trust.revocation,
      freshness: options.now > new Date(nextUpdate) ? 'stale' : 'current',
      solutions,
      providers,
    };
  } catch (err) {
    const error = (err as Error).message;
    console.warn(`  EUDI registry: ${key} failed (${error})`);
    return {
      ...(previous ?? { key, url: definition.url, listType: definition.listType }),
      key,
      importStatus: 'failed',
      error,
      lastAttemptAt: attemptAt,
      freshness: previous?.lastVerifiedAt ? 'stale' : 'unknown',
    };
  }
}

export async function importEudiRegistry(
  previous: EudiRegistrySource[] = [],
  options: EudiImportOptions = {}
): Promise<EudiRegistrySource[]> {
  const resolved: EudiImportOptions & { now: Date; fetchText: (url: string) => Promise<string>; pinnedSigners: ReadonlySet<string>; signerTrust: (certificate: X509Certificate) => Promise<SignerTrust>; enabled: boolean } = {
    now: options.now ?? new Date(),
    fetchText: options.fetchText ?? defaultFetchText,
    pinnedSigners: options.pinnedSigners ?? PINNED_SIGNERS,
    signerTrust: options.signerTrust ?? checkSignerTrust,
    enabled: options.enabled ?? process.env.FIDES_EUDI_REGISTRY_SYNC !== '0',
    previousAwlSequence: options.previousAwlSequence,
    previousAwlHash: options.previousAwlHash,
  };
  if (!resolved.enabled) {
    console.warn('  EUDI registry: synchronisation disabled; keeping the previous register data');
    return previous.map((source) => ({ ...source, freshness: source.lastVerifiedAt ? 'stale' : 'unknown' }));
  }
  lastAwlState = {};
  const awl = await importAwl(resolved);
  return Promise.all(
    (Object.keys(SOURCES) as EudiSourceKey[]).map((key) =>
      importSource(key, previous.find((s) => s.key === key), awl, resolved)
    )
  );
}

// ---------- Enrichment ----------

/** Used for matching only; stored identifiers stay literal. */
export function normalizeIdentifier(value: string | undefined): string {
  return String(value ?? '').trim().replace(/\.+$/, '').toUpperCase();
}

function decorate(
  ref: EudiRegistryProviderRef,
  candidate: EudiRegistrySource | undefined,
  trusted: EudiRegistrySource | undefined,
  organizations: Record<string, string>
): EudiRegistryProviderRef {
  const id = normalizeIdentifier(ref.registrationIdentifier);
  const listed = (source: EudiRegistrySource | undefined): boolean | undefined =>
    id && source?.providers ? source.providers.some((p) => normalizeIdentifier(p.registrationIdentifier) === id) : undefined;
  const organizationId = Object.entries(organizations).find(([key]) => id && normalizeIdentifier(key) === id)?.[1];
  return { ...ref, organizationId, inCandidateProviderList: listed(candidate), inTrustedProviderList: listed(trusted) };
}

export function applyEudiRegistry(
  wallets: NormalizedWallet[],
  sources: EudiRegistrySource[],
  map: EudiWalletMap,
  previousWallets: NormalizedWallet[] = []
): NormalizedWallet[] {
  const source = (key: EudiSourceKey) => sources.find((s) => s.key === key);
  const candidate = source('candidateWallets');
  const certified = source('certifiedWallets');
  const keyOf = (w: NormalizedWallet) => `${w.orgId}:${w.id}`;
  const previous = new Map(previousWallets.filter((w) => w.eudiRegistry).map((w) => [keyOf(w), w.eudiRegistry!]));

  for (const listed of [...(candidate?.solutions ?? []), ...(certified?.solutions ?? [])]) {
    if (!map.solutions.some((m) => m.countryCode === listed.countryCode && m.solutionId === listed.solutionId)) {
      console.warn(`  EUDI registry: unmapped solution ${listed.countryCode} ${listed.solutionId}`);
    }
  }

  return wallets.map((wallet) => {
    const clean = { ...wallet };
    delete clean.eudiRegistry;
    const mapping = map.solutions.find((m) => m.state === 'confirmed' && m.wallet === keyOf(wallet));
    if (!mapping || wallet.type !== 'personal') return clean;

    const find = (s: EudiRegistrySource | undefined) =>
      s?.solutions?.find((x) => x.countryCode === mapping.countryCode && x.solutionId === mapping.solutionId);
    const onCandidate = find(candidate);
    const onCertified = find(certified);
    const before = previous.get(keyOf(wallet));
    if (!onCandidate && !onCertified && !before) return clean;

    const used = [candidate, certified].filter((s): s is EudiRegistrySource => Boolean(s?.lastVerifiedAt));
    const bothImported = Boolean(candidate?.solutions && certified?.solutions);
    const versions = [...(onCertified?.versions ?? []), ...(onCandidate?.versions ?? [])];
    const enrichment: EudiRegistryEnrichment = {
      countryCode: mapping.countryCode,
      solutionId: mapping.solutionId,
      officialName: onCertified?.officialName ?? onCandidate?.officialName ?? before?.officialName,
      alternativeNames: onCertified?.alternativeNames ?? onCandidate?.alternativeNames ?? before?.alternativeNames,
      listingStatus: onCertified ? 'certified' : onCandidate ? 'candidate' : bothImported ? 'not_listed' : 'unknown',
      certifiedListCheck: certified?.solutions ? (onCertified ? 'listed' : 'not_listed') : 'unknown',
      freshness: !used.length ? 'unknown' : sources.some((s) => SOURCES[s.key].kind === 'wallets' && s.freshness !== 'current') ? 'stale' : 'current',
      lastVerifiedAt: used.map((s) => s.lastVerifiedAt!).sort()[0] ?? before?.lastVerifiedAt ?? '',
      dashboardUrl: `${DASHBOARD}/${mapping.countryCode.toLowerCase()}`,
      sources: used.map((s) => ({
        register: SOURCES[s.key].register!,
        url: s.url,
        sequenceNumber: s.sequenceNumber!,
        issuedAt: s.issuedAt!,
        lastVerifiedAt: s.lastVerifiedAt!,
        freshness: s.freshness,
        signatureVerified: Boolean(s.signatureVerified),
        anchoring: s.anchoring!,
        nextUpdate: s.nextUpdate,
        chainVerified: s.chainVerified,
        revocation: s.revocation,
      })),
      versions: (versions.length ? versions : before?.versions ?? []).map((v) => ({
        ...v,
        walletProvider: v.walletProvider
          ? decorate(v.walletProvider, source('candidateWalletProviders'), source('walletProviders'), map.providers ?? {})
          : undefined,
        pidProviders: v.pidProviders?.map((p) =>
          decorate(p, source('candidatePidProviders'), source('pidProviders'), map.providers ?? {})
        ),
      })),
    };
    return { ...clean, eudiRegistry: enrichment };
  });
}

export async function enrichWalletsWithEudiRegistry(
  wallets: NormalizedWallet[],
  previousAggregatedPath: string,
  options: EudiImportOptions = {},
  mapPath: string = path.join(process.cwd(), 'data/eudi-registry-wallet-map.json')
): Promise<{ wallets: NormalizedWallet[]; sources: EudiRegistrySource[]; report: EudiSyncReport; sync: AggregatedSync }> {
  // A missing or broken map or previous file must fail loudly: silently dropping official data is worse.
  const map = JSON.parse(await fs.readFile(mapPath, 'utf-8')) as EudiWalletMap;
  const previous = existsSync(previousAggregatedPath)
    ? (JSON.parse(await fs.readFile(previousAggregatedPath, 'utf-8')) as {
        wallets?: NormalizedWallet[];
        eudiRegistrySources?: EudiRegistrySource[];
        eudiRegistrySync?: { awlSequence?: number; awlHash?: string; lastSuccessfulSyncAt?: string };
      })
    : {};
  const started = Date.now();
  const sources = await importEudiRegistry(previous.eudiRegistrySources, {
    ...options,
    previousAwlSequence: options.previousAwlSequence ?? previous.eudiRegistrySync?.awlSequence,
    previousAwlHash: options.previousAwlHash ?? previous.eudiRegistrySync?.awlHash,
  });
  const enriched = applyEudiRegistry(wallets, sources, map, previous.wallets);
  const report = buildSyncReport(enriched, sources, map, previous.wallets ?? [], {
    startedAt: new Date(started).toISOString(),
    durationMs: Date.now() - started,
    previousSync: previous.eudiRegistrySync,
  });
  lastAwlState = report.awl;
  console.log(
    `  EUDI registry: ${sources.filter((s) => s.importStatus === 'ok').length}/${sources.length} lists imported, ` +
      `${enriched.filter((w) => w.eudiRegistry).length} wallet(s) enriched`
  );
  for (const warning of report.warnings) console.warn(`  EUDI registry: ${warning}`);
  const anchoredOk = sources.filter((source) => AWL_ANCHORED.has(source.key)).every((source) => source.importStatus === 'ok');
  const sync: AggregatedSync = anchoredOk && lastAwlState.awlSequence
    ? { awlSequence: lastAwlState.awlSequence, awlHash: lastAwlState.awlHash, lastSuccessfulSyncAt: report.generatedAt }
    : {
        awlSequence: previous.eudiRegistrySync?.awlSequence,
        awlHash: previous.eudiRegistrySync?.awlHash,
        lastSuccessfulSyncAt: previous.eudiRegistrySync?.lastSuccessfulSyncAt,
      };
  return { wallets: enriched, sources, report, sync };
}

export interface AggregatedSync {
  awlSequence?: number;
  awlHash?: string;
  lastSuccessfulSyncAt?: string;
}

let lastAwlState: { awlSequence?: number; awlHash?: string } = {};

export interface EudiSyncReport {
  generatedAt: string;
  startedAt: string;
  durationMs: number;
  lastSuccessfulSyncAt?: string;
  awl: { awlSequence?: number; awlHash?: string };
  newVersions: string[];
  unmappedProviders: string[];
  disappearedRegistrations: string[];
  suspendedOrWithdrawn: string[];
  mappingIssues: string[];
  sources: {
    key: string;
    importStatus: string;
    freshness: string;
    anchoring?: string;
    signatureVerified?: boolean;
    chainVerified?: boolean;
    revocation?: string;
    sequenceNumber?: number;
    error?: string;
  }[];
  candidateSolutions: number;
  certifiedSolutions: number;
  linkedWallets: number;
  unmappedSolutions: string[];
  statusChanges: string[];
  staleSources: string[];
  warnings: string[];
  verificationFailed: boolean;
}

export function buildSyncReport(
  wallets: NormalizedWallet[],
  sources: EudiRegistrySource[],
  map: EudiWalletMap,
  previousWallets: NormalizedWallet[],
  timing: { startedAt: string; durationMs: number; previousSync?: AggregatedSync } = { startedAt: new Date().toISOString(), durationMs: 0 }
): EudiSyncReport {
  const warnings: string[] = [];
  const candidate = sources.find((s) => s.key === 'candidateWallets');
  const certified = sources.find((s) => s.key === 'certifiedWallets');
  const listed = [...(candidate?.solutions ?? []), ...(certified?.solutions ?? [])];
  const unmapped = listed
    .filter((solution) => !map.solutions.some((m) => m.countryCode === solution.countryCode && m.solutionId === solution.solutionId && m.state === 'confirmed'))
    .map((solution) => `${solution.countryCode} ${solution.solutionId}`);
  for (const mapping of map.solutions) {
    if (mapping.state !== 'confirmed') warnings.push(`mapping ${mapping.countryCode} ${mapping.solutionId} is ${mapping.state}`);
    if (mapping.state === 'confirmed' && mapping.wallet && !wallets.some((w) => `${w.orgId}:${w.id}` === mapping.wallet)) {
      warnings.push(`confirmed mapping ${mapping.wallet} has no wallet record`);
    }
  }
  const previous = new Map(previousWallets.filter((w) => w.eudiRegistry).map((w) => [`${w.orgId}:${w.id}`, w.eudiRegistry!]));
  const statusChanges: string[] = [];
  for (const wallet of wallets) {
    const before = previous.get(`${wallet.orgId}:${wallet.id}`);
    const now = wallet.eudiRegistry;
    if (!before && now) statusChanges.push(`${wallet.id}: newly linked as ${now.listingStatus}`);
    if (before && now && before.listingStatus !== now.listingStatus) {
      statusChanges.push(`${wallet.id}: ${before.listingStatus} -> ${now.listingStatus}`);
    }
    if (before && now) {
      const beforeVersions = new Set(before.versions.map((v) => `${v.register}:${v.version}:${v.statusCode}`));
      for (const version of now.versions) {
        const key = `${version.register}:${version.version}:${version.statusCode}`;
        if (!beforeVersions.has(key)) statusChanges.push(`${wallet.id}: version ${version.version} ${version.register} ${version.statusCode}`);
      }
    }
  }
  for (const source of sources) {
    if (source.importStatus !== 'ok') warnings.push(`${source.key}: ${source.error ?? 'import failed'}`);
    if (source.freshness !== 'current') warnings.push(`${source.key}: ${source.freshness}`);
  }
  const newVersions: string[] = [];
  const disappearedRegistrations: string[] = [];
  const suspendedOrWithdrawn: string[] = [];
  for (const wallet of wallets) {
    const before = previous.get(`${wallet.orgId}:${wallet.id}`);
    const now = wallet.eudiRegistry;
    if (before && now?.listingStatus === 'not_listed' && before.listingStatus !== 'not_listed') {
      disappearedRegistrations.push(`${wallet.id}: left the verified registers; not marked withdrawn`);
    }
    for (const version of now?.versions ?? []) {
      if (version.statusCode === 'suspended' || version.statusCode === 'withdrawn') {
        suspendedOrWithdrawn.push(`${wallet.id}: ${version.register} ${version.version} ${version.statusCode}`);
      }
      const known = before?.versions.some((item) => item.register === version.register && item.version === version.version);
      if (now && !known) newVersions.push(`${wallet.id}: ${version.register} ${version.version}`);
    }
  }
  const unmappedProviders = [...new Set(wallets.flatMap((wallet) =>
    (wallet.eudiRegistry?.versions ?? []).flatMap((version) => [version.walletProvider, ...(version.pidProviders ?? [])])
      .filter((provider) => provider && !provider.organizationId)
      .map((provider) => `${provider!.name}${provider!.registrationIdentifier ? ` (${provider!.registrationIdentifier})` : ''}`)
  ))];
  const mappingIssues = map.solutions
    .filter((mapping) => mapping.state !== 'confirmed' || !mapping.wallet)
    .map((mapping) => `${mapping.countryCode} ${mapping.solutionId}: ${mapping.state}`);
  const allOk = sources.every((source) => source.importStatus === 'ok' && source.freshness === 'current');
  return {
    generatedAt: new Date().toISOString(),
    startedAt: timing.startedAt,
    durationMs: timing.durationMs,
    lastSuccessfulSyncAt: allOk ? new Date().toISOString() : timing.previousSync?.lastSuccessfulSyncAt,
    awl: { ...lastAwlState },
    newVersions,
    unmappedProviders,
    disappearedRegistrations,
    suspendedOrWithdrawn,
    mappingIssues,
    sources: sources.map((s) => ({
      key: s.key,
      importStatus: s.importStatus,
      freshness: s.freshness,
      anchoring: s.anchoring,
      signatureVerified: s.signatureVerified,
      chainVerified: s.chainVerified,
      revocation: s.revocation,
      sequenceNumber: s.sequenceNumber,
      error: s.error,
    })),
    candidateSolutions: candidate?.solutions?.length ?? 0,
    certifiedSolutions: certified?.solutions?.length ?? 0,
    linkedWallets: wallets.filter((w) => w.eudiRegistry).length,
    unmappedSolutions: [...new Set(unmapped)],
    statusChanges,
    staleSources: sources.filter((s) => s.freshness !== 'current').map((s) => s.key),
    warnings,
    verificationFailed: sources.some((s) => s.importStatus !== 'ok' || s.freshness !== 'current'),
  };
}
