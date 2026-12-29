/**
 * The crawler's GitHub source is this repository itself. The working copy it runs in is the newer or equal
 * version: raw.githubusercontent.com is cached, and on a branch `main` is older. The GitHub copy of a
 * catalog file must therefore not replace an approved change in the checkout.
 *
 * Content comes from the checkout. The published identity (`source` and `catalogUrl`) stays the GitHub one.
 * Records are paired per catalog folder, so the existing duplicate rules between folders are unchanged.
 */
import type { NormalizedWallet } from '../types/wallet.js';

const folderOf = (wallet: NormalizedWallet): string | undefined =>
  /(?:^|\/)community-catalogs\/([^/]+)\/wallet-catalog\.json$/.exec(String(wallet.catalogUrl ?? '').replace(/\\/g, '/'))?.[1];

const keyOf = (wallet: NormalizedWallet): string | undefined => {
  const folder = folderOf(wallet);
  return folder ? `${folder}:${wallet.orgId}:${wallet.id}` : undefined;
};

export function preferCheckout(
  github: NormalizedWallet[],
  checkout: NormalizedWallet[],
  previousPublished: NormalizedWallet[] = []
): { github: NormalizedWallet[]; checkout: NormalizedWallet[] } {
  const local = new Map(checkout.flatMap((wallet) => (keyOf(wallet) ? [[keyOf(wallet)!, wallet] as const] : [])));
  // Used when the GitHub copy could not be fetched this run, so the public URL does not turn into a file path.
  const published = new Map(
    previousPublished.flatMap((wallet) =>
      (wallet as { source?: string }).source === 'github' && keyOf(wallet) ? [[keyOf(wallet)!, wallet] as const] : []
    )
  );
  const withIdentity = (wallet: NormalizedWallet, identity: NormalizedWallet): NormalizedWallet =>
    ({ ...wallet, catalogUrl: identity.catalogUrl, source: 'github' }) as NormalizedWallet;

  const paired = new Set<string>();
  const alignedGithub = github.map((remote) => {
    const key = keyOf(remote);
    const own = key ? local.get(key) : undefined;
    if (!own) return remote;
    paired.add(key!);
    return withIdentity(own, remote);
  });
  const rest = checkout.flatMap((wallet) => {
    const key = keyOf(wallet);
    if (key && paired.has(key)) return [];
    const identity = key ? published.get(key) : undefined;
    return [identity ? withIdentity(wallet, identity) : wallet];
  });
  return { github: alignedGithub, checkout: rest };
}
