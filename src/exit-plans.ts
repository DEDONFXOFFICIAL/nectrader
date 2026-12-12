import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getPrices, validAddress } from './data';
import { addNote } from './inbox';

const amountPattern = /^\d{1,20}(\.\d{1,9})?$/;
const checkEvery = 60_000;
const ownerKey = 'nectrader:exit-owner';
const plansKey = (owner: string) => 'nectrader:exit-plans:v2:' + owner;
const entriesKey = (owner: string) => 'nectrader:entries:v1:' + owner;
const countedKey = (owner: string) => 'nectrader:entries:counted:v1:' + owner;

/** Applies an entry change once per transaction. The entries and the transactions already counted are saved in one
 * atomic write, so a swap confirmed again after a restart is never counted twice. A failed write throws. */
async function once(owner: string, signature: string | undefined, change: (entries: Entries) => Entries | undefined) {
  let counted: string[] = [];
  try {
    const rows: unknown = JSON.parse((await AsyncStorage.getItem(countedKey(owner))) ?? '[]');
    counted = Array.isArray(rows) ? rows.filter((row): row is string => typeof row === 'string') : [];
  } catch {
    // An unreadable ledger starts again.
  }
  if (signature && counted.includes(signature)) return;
  const next = change(await readEntries(owner));
  const pairs: [string, string][] = [];
  if (next) pairs.push([entriesKey(owner), JSON.stringify(next)]);
  if (signature) pairs.push([countedKey(owner), JSON.stringify([...counted, signature].slice(-200))]);
  if (pairs.length) await AsyncStorage.multiSet(pairs);
}

/** What the trader paid per token, in USD, from confirmed NecTrader buys (averaged over buys). */
export type Entry = { price: number; amount: number; at: number };
export type Entries = Record<string, Entry>;

/** A price exit: notify when the price rises to the take-profit or falls to the stop-loss, measured from the entry. */
export type ExitPlan = {
  mint: string; symbol: string; amount: string; createdAt: number;
  entry: number; entrySource: 'swap' | 'market';
  takeProfit?: number; stopLoss?: number;
  lastPrice?: number; lastAt?: number;
  hit?: { kind: 'take-profit' | 'stop-loss'; price: number; at: number };
  execution?: { signature: string; at: number };
};

// Plan and entry writes run one at a time: price checks, edits and swap receipts never overwrite each other.
let writing: Promise<unknown> = Promise.resolve();
function serial<T>(work: () => Promise<T>): Promise<T> {
  const run = writing.catch(() => {}).then(work);
  writing = run.catch(() => {});
  return run;
}

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function readPlan(value: unknown): value is ExitPlan {
  const plan = value as ExitPlan;
  return Boolean(plan) && typeof plan.mint === 'string' && validAddress(plan.mint) && typeof plan.symbol === 'string'
    && typeof plan.amount === 'string' && amountPattern.test(plan.amount) && Number(plan.amount) > 0
    && Number.isFinite(plan.createdAt) && positive(plan.entry) && (plan.entrySource === 'swap' || plan.entrySource === 'market')
    && (plan.takeProfit === undefined || positive(plan.takeProfit)) && (plan.stopLoss === undefined || (positive(plan.stopLoss) && plan.stopLoss < 100))
    && (plan.takeProfit !== undefined || plan.stopLoss !== undefined);
}

export const targets = (plan: Pick<ExitPlan, 'entry' | 'takeProfit' | 'stopLoss'>) => ({
  up: plan.takeProfit === undefined ? undefined : plan.entry * (1 + plan.takeProfit / 100),
  down: plan.stopLoss === undefined ? undefined : plan.entry * (1 - plan.stopLoss / 100),
});

const small = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4, maximumFractionDigits: 20 });
export const priceText = (price: number) => '$' + (price >= 1 ? price.toLocaleString('en-US', { maximumFractionDigits: 4 }) : small.format(price));

async function readPlans(owner: string) {
  try {
    const rows: unknown = JSON.parse((await AsyncStorage.getItem(plansKey(owner))) ?? '[]');
    return Array.isArray(rows) ? rows.filter(readPlan) : [];
  } catch {
    return [];
  }
}

export async function readEntries(owner: string): Promise<Entries> {
  try {
    const rows = JSON.parse((await AsyncStorage.getItem(entriesKey(owner))) ?? '{}') as Entries;
    return Object.fromEntries(Object.entries(rows ?? {}).filter(([mint, row]) =>
      validAddress(mint) && positive(row?.price) && positive(row?.amount) && Number.isFinite(row?.at)));
  } catch {
    return {};
  }
}

/** Records a confirmed buy: the entry becomes the average price paid across NecTrader buys. */
export function recordEntry(owner: string, mint: string, amount: string, price: number, signature?: string) {
  return serial(() => once(owner, signature && 'buy:' + signature, entries => {
    const bought = Number(amount);
    if (!validAddress(mint) || !positive(bought) || !positive(price)) return undefined;
    const before = entries[mint];
    const total = (before?.amount ?? 0) + bought;
    return { ...entries, [mint]: { price: ((before ? before.price * before.amount : 0) + price * bought) / total, amount: total, at: Date.now() } };
  }));
}

/** Records a confirmed sell: the tracked position shrinks, and its entry is forgotten once it is gone. */
export function reduceEntry(owner: string, mint: string, amount: string, signature?: string) {
  return serial(() => once(owner, signature && 'sell:' + signature, entries => {
    const sold = Number(amount);
    const before = entries[mint];
    if (!before || !positive(sold)) return undefined;
    const next = { ...entries };
    const left = before.amount - sold;
    if (left <= before.amount * 0.001) delete next[mint];
    else next[mint] = { ...before, amount: left };
    return next;
  }));
}

/** Reads current prices for every waiting plan and notifies once when a target is reached. Also runs in the background. */
export async function checkPricePlans(owner?: string) {
  const who = owner ?? await AsyncStorage.getItem(ownerKey).catch(() => null);
  if (!who) return [];
  const plans = await readPlans(who);
  const waiting = plans.filter(plan => !plan.hit);
  if (!waiting.length) return plans;
  const prices = await getPrices(waiting.map(plan => plan.mint)).catch(() => null);
  if (!prices) return plans;
  return serial(() => applyPrices(who, prices));
}

async function applyPrices(who: string, prices: Map<string, number>) {
  const now = Date.now();
  // Prices are applied to the plans as they are now, so edits made while prices loaded are kept.
  const latest = await readPlans(who);
  const next = latest.map(plan => {
    const price = prices.get(plan.mint);
    if (plan.hit || !price) return plan;
    const { up, down } = targets(plan);
    const kind = up !== undefined && price >= up ? 'take-profit' : down !== undefined && price <= down ? 'stop-loss' : undefined;
    return { ...plan, lastPrice: price, lastAt: now, ...(kind && { hit: { kind, price, at: now } }) };
  });
  // The alert is recorded before the hit is saved, so an interruption cannot swallow it.
  for (const plan of next) {
    if (!plan.hit || latest.find(item => item.mint === plan.mint)?.hit) continue;
    const change = (plan.hit.price / plan.entry - 1) * 100;
    const label = plan.hit.kind === 'take-profit' ? 'take-profit' : 'stop-loss';
    await addNote({
      id: `price:${plan.mint}:${plan.createdAt}`, kind: 'price', mint: plan.mint,
      title: `${plan.symbol} reached your ${label}`,
      body: `${plan.symbol} is at ${priceText(plan.hit.price)}, ${change >= 0 ? '+' : ''}${change.toFixed(1)}% from your entry.`,
      detail: `Your exit plan for ${plan.symbol} was set from an entry of ${priceText(plan.entry)}${plan.entrySource === 'swap' ? ', the price you paid in NecTrader' : ', the market price when you saved it'}. `
        + `The ${label} target was ${priceText(plan.hit.kind === 'take-profit' ? targets(plan).up! : targets(plan).down!)}, and CoinGecko now shows ${priceText(plan.hit.price)}. `
        + `Open Exit plans to review a sell of ${plan.amount} ${plan.symbol}. Nothing is sold until you approve it in your wallet.`,
    });
  }
  await AsyncStorage.setItem(plansKey(who), JSON.stringify(next)).catch(() => {});
  return next;
}

export function useExitPlans(owner: string | undefined) {
  const [state, setState] = useState<{ owner: string; plans: ExitPlan[]; entries: Entries }>();
  const [error, setError] = useState('');
  const writes = useRef(Promise.resolve());

  const reload = useCallback(async (who: string) => {
    const [plans, entries] = await Promise.all([readPlans(who), readEntries(who)]);
    setState({ owner: who, plans, entries });
  }, []);

  useEffect(() => {
    if (!owner) return;
    setError('');
    void AsyncStorage.setItem(ownerKey, owner).catch(() => {});
    void reload(owner).catch(() => setError('Saved exit plans could not be read.'));
  }, [owner, reload]);

  const plans = state && state.owner === owner ? state.plans : [];
  const waiting = plans.some(plan => !plan.hit);
  useEffect(() => {
    if (!owner || !waiting) return;
    let running = false;
    const tick = () => {
      if (running || AppState.currentState !== 'active') return;
      running = true;
      void checkPricePlans(owner).then(() => reload(owner)).catch(() => {}).finally(() => { running = false; });
    };
    tick();
    const timer = setInterval(tick, checkEvery);
    const subscription = AppState.addEventListener('change', next => { if (next === 'active') tick(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [owner, waiting, reload]);

  // Returns the write; only a caller that waits on it (swap recovery) sees a failure.
  const commit = useCallback((update: (plans: ExitPlan[]) => ExitPlan[], strict = false) => {
    if (!owner) return Promise.resolve();
    const run = serial(async () => {
      const next = update(await readPlans(owner));
      await AsyncStorage.setItem(plansKey(owner), JSON.stringify(next));
    });
    writes.current = run.then(() => reload(owner)).catch(() => setError('Exit plan changes could not be saved.'));
    return strict ? run : run.catch(() => {});
  }, [owner, reload]);

  return {
    plans, entries: state && state.owner === owner ? state.entries : {}, ready: Boolean(owner && state?.owner === owner), error,
    save: (plan: Omit<ExitPlan, 'createdAt'>) => commit(rows => {
      const next = { ...plan, createdAt: Date.now() };
      return readPlan(next) ? [...rows.filter(item => item.mint !== plan.mint), next] : rows;
    }),
    remove: (mint: string) => commit(rows => rows.filter(plan => plan.mint !== mint)),
    recordExecution: (mint: string, signature: string) => commit(rows => rows.map(plan =>
      plan.mint === mint && plan.hit ? { ...plan, execution: { signature, at: Date.now() } } : plan), true),
    recordEntry: async (mint: string, amount: string, price: number, signature?: string) => {
      if (!owner) return;
      await recordEntry(owner, mint, amount, price, signature);
      await reload(owner);
    },
    reduceEntry: async (mint: string, amount: string, signature?: string) => {
      if (!owner) return;
      await reduceEntry(owner, mint, amount, signature);
      await reload(owner);
    },
  };
}
