# Wallet Catalog API

## Overview

The FIDES Wallet Catalog exposes a read-only serverless API on Vercel over `data/aggregated.json`. The same filtering logic is shared with the optional local Express server (`npm run serve`).

## Endpoints

### `GET /api/public/wallet`

Paginated, filterable list of wallets.

**Query parameters**

| Parameter | Description |
|-----------|-------------|
| `search` | Case-insensitive match on name, description, provider name, id |
| `orgId` | Exact organization catalog id (e.g. `org:animo`) |
| `type` | Comma-separated: `personal`, `organizational` |
| `platforms` | Comma-separated platform names (e.g. `iOS`, `Android`) |
| `vcFormat` | Comma-separated canonical codes (e.g. `sd_jwt_vc`, `mdoc`, `vcdm_2_0`) |
| `capabilities` | Comma-separated |
| `interoperabilityProfiles` | Comma-separated |
| `protocols` | Comma-separated; matches issuance or presentation protocols |
| `openSource` | `true` or `false` |
| `status` | Comma-separated: `development`, `beta`, `production`, `deprecated` |
| `sort` | `displayName` (default), `name`, `id`, `orgId`, `status`, `updatedAt` |
| `direction` | `asc` or `desc` |
| `page` | Zero-based page index (default `0`) |
| `size` | Page size, max 200 (default `20`) |

**Response**

```json
{
  "content": [],
  "totalElements": 0,
  "totalPages": 0,
  "number": 0,
  "size": 20,
  "lastUpdated": "2026-04-08T07:06:49.836Z"
}
```

### `GET /api/public/wallet/{orgId}/{walletId}`

Returns a single wallet. Encode `orgId` for the path (e.g. `org:animo` → `org%3Aanimo`).

### `GET /api/public/api-docs`

OpenAPI 3.1 specification (JSON).

## Local development server

`npm run serve` exposes `/api/wallets` (list) and `/api/wallets/:orgId/:walletId` (detail) with the same pagination and filters as `/api/public/wallet` on Vercel.

## Deployment

Connect this repository to Vercel (root = repo root). Build settings are defined in `vercel.json` (`npm ci`, static `public/`, serverless `api/**/*.ts`).

For a unified hostname with other FIDES catalogs, deploy this project and point the [FIDES API Gateway](https://github.com/FIDEScommunity/fides-api-gateway) `FIDES_WALLET_CATALOG_ORIGIN` at the wallet project’s `*.vercel.app` URL.

## EUDI Wallet register data (`eudiRegistry`)

Wallet records with a confirmed link to a solution in the European Commission registers carry an optional `eudiRegistry` object (types in `src/types/eudiRegistry.ts`). It is derived by the crawler and is not part of the community catalog schema.

- `listingStatus`: `candidate`, `certified`, `not_listed` or `unknown`. Certification follows from presence on the certified wallet list only. `active` on the candidate list means validly certified or still undergoing certification.
- `certifiedListCheck`: `listed`, `not_listed` or `unknown`.
- `freshness` and `lastVerifiedAt`: a failed or invalid import keeps the last validated data and marks it `stale`. An empty list that was fetched successfully is not a failure.
- `sources[]`: register URL, sequence number, signature check, certificate-chain check, revocation result and `anchoring` (`awl` for lists referenced by the EU Anchor Wallet List, `pinned-signer` otherwise, which includes the candidate lists).
- `versions[]`: one entry per registered version, with functionalities, wallet provider and PID providers.
- `nextUpdate` on each source: the list is not current after this time.

The aggregate also has `eudiRegistrySources` with the import state per register, and `eudiRegistrySync` with the last accepted Anchor Wallet List sequence and payload hash. Unknown aggregate fields are ignored by older clients. Links between register solutions and FIDES records are maintained by hand in `data/eudi-registry-wallet-map.json`; only confirmed links are applied. A solution that leaves both verified lists is `not_listed`, not withdrawn.
