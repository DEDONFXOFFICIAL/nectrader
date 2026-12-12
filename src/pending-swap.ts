import AsyncStorage from '@react-native-async-storage/async-storage';
import { validAddress, type Asset, type Side } from './data';

/** A swap the wallet sent that NecTrader had not yet seen confirmed. Kept so it can be confirmed after a restart. */
export type PendingSwap = {
  signature: string; order: string; owner: string; mint: string; amount: string; side: Side; paySymbol: string;
  receive?: Pick<Asset, 'mint' | 'symbol'>; at: number;
  /** The sell an exit plan asked for, so a recovered swap still marks the plan done. */
  plan?: boolean;
};

const key = 'nectrader:pending-swaps:v1';
// After a day the order can no longer be checked; the swap stays visible in the wallet's own history.
const keepFor = 24 * 3_600_000;

export async function readPendingSwaps(): Promise<PendingSwap[]> {
  try {
    const rows = JSON.parse((await AsyncStorage.getItem(key)) ?? '[]');
    return Array.isArray(rows) ? rows.filter((row: PendingSwap) => row && typeof row.signature === 'string' && typeof row.order === 'string'
      && validAddress(row.owner) && validAddress(row.mint) && Date.now() - row.at < keepFor) : [];
  } catch {
    return [];
  }
}

let writing: Promise<unknown> = Promise.resolve();
function serial(work: () => Promise<void>) {
  const run = writing.catch(() => {}).then(work);
  writing = run.catch(() => {});
  return run;
}

export function savePendingSwap(swap: PendingSwap) {
  return serial(async () => {
    const rows = (await readPendingSwaps()).filter(row => row.signature !== swap.signature);
    await AsyncStorage.setItem(key, JSON.stringify([...rows, swap].slice(-10))).catch(() => {});
  });
}

/** Swaps one pending signature for another in a single write. A failed write rejects and keeps the old row. */
export function replacePendingSwap(old: string | undefined, swap: PendingSwap) {
  return serial(async () => {
    const rows = (await readPendingSwaps()).filter(row => row.signature !== swap.signature && row.signature !== old);
    await AsyncStorage.setItem(key, JSON.stringify([...rows, swap].slice(-10)));
  });
}

export function clearPendingSwap(signature: string) {
  return serial(async () => {
    const rows = (await readPendingSwaps()).filter(row => row.signature !== signature);
    await AsyncStorage.setItem(key, JSON.stringify(rows)).catch(() => {});
  });
}
