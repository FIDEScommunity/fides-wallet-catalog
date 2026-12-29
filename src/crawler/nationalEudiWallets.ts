import fs from 'fs/promises';
import path from 'path';
import type { NormalizedWallet } from '../types/wallet.js';

const REFERENCE_WALLET_ID = 'eudi-reference-personal-wallet';

/**
 * Marks national EUDI wallets (aggregated output only).
 *
 * Decided by the two mapping files in the repository, never by fetched data, so an unreachable tracker
 * or a stale register does not change which wallets are national:
 * - every wallet with a national iGrant tracker mapping;
 * - every confirmed register mapping marked `national`.
 */
export async function classifyNationalEudiWallets(
  wallets: NormalizedWallet[],
  rootDir: string = process.cwd()
): Promise<NormalizedWallet[]> {
  const read = async (file: string) => JSON.parse(await fs.readFile(path.join(rootDir, 'data', file), 'utf-8'));
  const tracker = (await read('eudi-tracker-wallet-map.json')) as { mappings?: Record<string, string> };
  const registry = (await read('eudi-registry-wallet-map.json')) as {
    solutions?: { wallet: string | null; state: string; national?: boolean }[];
  };

  const national = new Set(Object.keys(tracker.mappings ?? {}));
  for (const solution of registry.solutions ?? []) {
    if (solution.national === true && solution.state === 'confirmed' && solution.wallet) national.add(solution.wallet);
  }

  return wallets.map((wallet) => {
    const { nationalEudiWallet: _ignored, ...rest } = wallet;
    const isNational =
      wallet.type === 'personal' && wallet.id !== REFERENCE_WALLET_ID && national.has(`${wallet.orgId}:${wallet.id}`);
    return isNational ? { ...rest, nationalEudiWallet: true } : rest;
  });
}
