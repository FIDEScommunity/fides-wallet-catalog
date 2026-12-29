import fs from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import type { NormalizedWallet } from '../types/wallet.js';
import type { EudiTrackerEnrichment } from '../types/wallet.js';

const EUDI_TRACKER_URL =
  'https://raw.githubusercontent.com/L3-iGrant/eudi-wallet-tracker/main/data/eudi-status.json';

const MAP_PATH = path.join(process.cwd(), 'data/eudi-tracker-wallet-map.json');

/** ISO codes we never enrich (per product decision). */
const EXCLUDED_ISO = new Set(['GB']);

interface IGrantSource {
  title: string;
  url: string;
  date?: string | null;
}

interface IGrantCountry {
  name: string;
  isoAlpha2: string;
  status: string;
  walletName?: string | null;
  walletProvider?: string | null;
  assuranceLevel?: string | null;
  lspParticipation?: string[];
  launchOrPilotDate?: string | null;
  notableIssuers?: string[];
  qtspPartner?: string | null;
  notes?: string | null;
  sources?: IGrantSource[];
}

interface IGrantPayload {
  lastUpdated?: string;
  statusOrder?: string[];
  countries?: IGrantCountry[];
}

/**
 * The tracker describes a country. Where its text is about another product than the mapped wallet,
 * the fields are left out so the page shows them as unknown; nothing is filled in instead.
 */
export interface TrackerOverride {
  /** Fields that are never taken from the tracker for this wallet. */
  omit?: (keyof EudiTrackerEnrichment)[];
  /** Names of the other product and its provider. Any text or source naming them is dropped, also after upstream edits. */
  excludeTerms?: string[];
  reason?: string;
}

interface WalletMapFile {
  mappings?: Record<string, string>;
  overrides?: Record<string, TrackerOverride>;
}

export function applyTrackerOverride(
  tracker: EudiTrackerEnrichment,
  override: TrackerOverride | undefined
): EudiTrackerEnrichment {
  if (!override) return tracker;
  const terms = (override.excludeTerms ?? []).filter(Boolean)
    .map((term) => new RegExp(`(^|[^\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu'));
  const names = (value: unknown): boolean => typeof value === 'string' && terms.some((term) => term.test(value));
  const result: Record<string, unknown> = { ...tracker };
  for (const [field, value] of Object.entries(result)) {
    if (names(value)) delete result[field];
    else if (Array.isArray(value)) {
      const kept = value.filter((item) => (typeof item === 'string' ? !names(item) : !Object.values(item as object).some(names)));
      result[field] = kept.length ? kept : undefined;
    }
  }
  for (const field of override.omit ?? []) delete result[field];
  return result as unknown as EudiTrackerEnrichment;
}

function walletKey(wallet: NormalizedWallet): string {
  return `${wallet.orgId}:${wallet.id}`;
}

function statusOrderIndex(statusOrder: string[] | undefined, status: string): number | null {
  if (!statusOrder || !status) return null;
  const idx = statusOrder.indexOf(status);
  return idx >= 0 ? idx : null;
}

function countryNameToTrackerSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function countryToEnrichment(
  country: IGrantCountry,
  payload: IGrantPayload,
  fetchedAt: string
): EudiTrackerEnrichment {
  const iso = country.isoAlpha2.toUpperCase();
  const trackerPageSlug = countryNameToTrackerSlug(country.name);
  return {
    source: 'https://github.com/L3-iGrant/eudi-wallet-tracker',
    sourceLastUpdated: payload.lastUpdated,
    fetchedAt,
    countryName: country.name,
    isoAlpha2: iso,
    trackerPageSlug,
    trackerPageUrl: `https://eudi-wallet-tracker.igrant.io/tracker/${trackerPageSlug}`,
    badgeSvgUrl: `https://eudi-wallet-tracker.igrant.io/badge/${iso}.svg`,
    status: country.status,
    statusOrder: statusOrderIndex(payload.statusOrder, country.status),
    walletName: country.walletName ?? undefined,
    walletProvider: country.walletProvider ?? undefined,
    assuranceLevel: country.assuranceLevel ?? undefined,
    lspParticipation: country.lspParticipation?.length ? country.lspParticipation : undefined,
    launchOrPilotDate: country.launchOrPilotDate ?? undefined,
    notableIssuers: country.notableIssuers?.length ? country.notableIssuers : undefined,
    qtspPartner: country.qtspPartner ?? undefined,
    notes: country.notes ?? undefined,
    sources: country.sources?.length
      ? country.sources.map((s) => ({
          title: s.title,
          url: s.url,
          date: s.date ?? undefined,
        }))
      : undefined,
  };
}

async function loadWalletMap(): Promise<{ map: Map<string, string>; overrides: Record<string, TrackerOverride> }> {
  const map = new Map<string, string>();
  if (!existsSync(MAP_PATH)) {
    console.warn(`  iGrant map not found: ${MAP_PATH}`);
    return { map, overrides: {} };
  }
  const raw = await fs.readFile(MAP_PATH, 'utf-8');
  const parsed = JSON.parse(raw) as WalletMapFile;
  for (const [key, iso] of Object.entries(parsed.mappings || {})) {
    if (typeof iso === 'string' && iso.length === 2) {
      map.set(key, iso.toUpperCase());
    }
  }
  const overrides = parsed.overrides ?? {};
  for (const key of Object.keys(overrides)) {
    if (!map.has(key)) console.warn(`  iGrant override without mapping: ${key}`);
  }
  return { map, overrides };
}

async function fetchIGrantPayload(): Promise<IGrantPayload | null> {
  try {
    const res = await fetch(EUDI_TRACKER_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as IGrantPayload;
  } catch (err) {
    console.warn('  Could not fetch iGrant EUDI tracker:', (err as Error).message);
    return null;
  }
}

/**
 * Attach iGrant landscape data to matched wallets (aggregated output only — not in community schema).
 */
export async function enrichWalletsWithEudiTracker(
  wallets: NormalizedWallet[]
): Promise<NormalizedWallet[]> {
  const { map: walletMap, overrides } = await loadWalletMap();
  const payload = await fetchIGrantPayload();
  if (!payload?.countries?.length) {
    console.log('  Skipping iGrant enrichment (tracker unavailable)');
    return wallets;
  }

  const byIso = new Map<string, IGrantCountry>();
  for (const country of payload.countries) {
    if (country.isoAlpha2) {
      byIso.set(country.isoAlpha2.toUpperCase(), country);
    }
  }

  const fetchedAt = new Date().toISOString();
  let matched = 0;

  const enriched = wallets.map((wallet) => {
    if (wallet.type !== 'personal') return wallet;

    const iso = walletMap.get(walletKey(wallet));
    if (!iso || EXCLUDED_ISO.has(iso)) return wallet;

    const country = byIso.get(iso);
    if (!country) return wallet;

    matched += 1;
    return {
      ...wallet,
      eudiTracker: applyTrackerOverride(countryToEnrichment(country, payload, fetchedAt), overrides[walletKey(wallet)]),
    };
  });

  console.log(`  iGrant EUDI tracker: enriched ${matched} wallet(s) (source updated ${payload.lastUpdated || 'unknown'})`);
  return enriched;
}
