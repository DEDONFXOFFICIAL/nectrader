import { request } from './data';

export type Reading = {
  at: number; pool: string; poolName: string; currentSellShare: number; priorSellShare: number;
  currentTrades: number; priorTrades: number;
};
type Token = { mint?: string; label: string; logo?: string };
export type Evidence = {
  payoutTrades: number; payoutVolume: number; payouts: (Token & { usd: number })[];
  trace: { sampledSellers: number; reviewed: number; withHistory: number; hours: number;
    sources: string[]; span?: { first: number; last: number }; buyCount: number;
    later: { asset: Token; paidWith: Token; at: number; usd: number | null }[] } | null;
};
type Rotation = { status: 'unavailable' } | { status: 'quiet' | 'pressure'; pressure: Reading; evidence?: Evidence };
type Cohort = { left: number; right: number; shared: number; union: number };
export type Overlap = {
  samples: { mint: string; trades: number; first: number; last: number }[];
  unavailable: string[];
  pairs: { left: string; right: string; first: number; last: number; buyers: Cohort; sellers: Cohort }[];
};
export type QuoteRow = { percent: number; amount: string; asOf: number; estimated: string; minimum: string; impact: number | null };
export type Capacity = {
  destination: string; symbol: string; pool: { name: string; balance: number } | null;
  spot: { price: number; at: number; source: string } | null;
  rows: (QuoteRow | { percent: number; amount: string; reason: string })[];
};
type Groups = { graveyard: number; listed: number };
export type Lookalikes = { reason: string } | {
  asOf: number; change: number; volumeChange: number; screened: Groups; covered: Groups;
  matches: { group: keyof Groups; mint: string | null; symbol: string; logo?: string;
    at: number; change: number; volumeChange: number; after: number }[];
};

function trader<T>(body: object, signal: AbortSignal, timeout?: number) {
  return request<T>('/api/trader', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    signal, body: JSON.stringify(body) }, timeout);
}
export const getRotation = (mint: string, evidence: boolean, signal: AbortSignal) =>
  trader<Rotation>({ action: 'rotation', mint, evidence }, signal, evidence ? 35_000 : 16_000);
export const getOverlap = (mints: string[], signal: AbortSignal) =>
  trader<Overlap>({ action: 'overlap', mints }, signal, 18_000);
export const getCapacity = (mint: string, balance: string, signal: AbortSignal, snapshot = false) =>
  trader<Capacity>({ action: 'capacity', mint, balance, snapshot }, signal, snapshot ? 18_000 : 38_000);
export const getLookalikes = (mint: string, signal: AbortSignal) =>
  trader<Lookalikes>({ action: 'lookalikes', mint }, signal, 45_000);
