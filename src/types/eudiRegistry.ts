/**
 * European Commission EUDI Wallet registers. Aggregated output only: none of this is part of the community schema.
 */

export type EudiSourceKey =
  | 'candidateWallets'
  | 'certifiedWallets'
  | 'candidateWalletProviders'
  | 'candidatePidProviders'
  | 'walletProviders'
  | 'pidProviders';

export type EudiRegisterType = 'candidate' | 'certified';

/** `awl`: the Anchor Wallet List points to this list. `pinned-signer`: signature checked, no AWL pointer. */
export type EudiAnchoring = 'awl' | 'pinned-signer';

export type EudiFreshness = 'current' | 'stale' | 'unknown';

export interface EudiFunctionality {
  id: string;
  supported?: boolean;
  certified?: boolean;
}

export interface EudiRegistryProviderRef {
  name: string;
  tradeName?: string;
  registrationIdentifier?: string;
  organizationId?: string;
  websiteUrl?: string;
  /** Omitted when the provider list was never imported successfully. */
  inCandidateProviderList?: boolean;
  inTrustedProviderList?: boolean;
}

export interface EudiRegistryVersion {
  version: string;
  /** Which register this version comes from. */
  register: EudiRegisterType;
  upstreamStatus?: string;
  statusCode: 'active' | 'suspended' | 'withdrawn' | 'unknown';
  alternativeNames?: string[];
  notes?: string;
  functionalities?: EudiFunctionality[];
  certificationDetails?: unknown;
  walletProvider?: EudiRegistryProviderRef;
  pidProviders?: EudiRegistryProviderRef[];
}

export interface EudiRegistrySourceRef {
  register: EudiRegisterType;
  url: string;
  sequenceNumber: number;
  issuedAt: string;
  lastVerifiedAt: string;
  freshness: EudiFreshness;
  signatureVerified: boolean;
  anchoring: EudiAnchoring;
}

export interface EudiRegistryEnrichment {
  countryCode: string;
  solutionId: string;
  officialName?: string;
  alternativeNames?: string[];
  listingStatus: 'candidate' | 'certified' | 'not_listed' | 'unknown';
  certifiedListCheck: 'listed' | 'not_listed' | 'unknown';
  freshness: EudiFreshness;
  lastVerifiedAt: string;
  dashboardUrl: string;
  sources: EudiRegistrySourceRef[];
  versions: EudiRegistryVersion[];
}

export interface EudiListedSolution {
  countryCode: string;
  solutionId: string;
  officialName?: string;
  alternativeNames?: string[];
  versions: EudiRegistryVersion[];
}

export interface EudiListedProvider {
  name: string;
  registrationIdentifier?: string;
  solutionNames: string[];
}

export interface EudiRegistrySource {
  key: EudiSourceKey;
  url: string;
  listType: string;
  /** Result of the last attempt. An empty list with `ok` is a real, verified empty register. */
  importStatus: 'ok' | 'failed';
  error?: string;
  lastAttemptAt: string;
  /** Everything below describes the last successfully validated import and survives failed attempts. */
  lastVerifiedAt?: string;
  sequenceNumber?: number;
  issuedAt?: string;
  nextUpdate?: string;
  entryCount?: number;
  signerSha256?: string;
  signatureVerified?: boolean;
  anchoring?: EudiAnchoring;
  freshness: EudiFreshness;
  solutions?: EudiListedSolution[];
  providers?: EudiListedProvider[];
}
