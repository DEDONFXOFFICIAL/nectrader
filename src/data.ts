import type { ImageSourcePropType } from 'react-native';

export const origin = 'https://necflow.vercel.app';
export const solMint = 'So11111111111111111111111111111111111111112';
export const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

const icons: Record<string, ImageSourcePropType> = {
  SOL: require('../assets/tokens/sol.webp'),
  BONK: require('../assets/tokens/bonk.webp'),
  JUP: require('../assets/tokens/jup.webp'),
  USDC: require('../assets/tokens/usdc.webp'),
  USDT: require('../assets/tokens/usdt.webp'),
  USDG: require('../assets/tokens/usdg.webp'),
  WIF: require('../assets/tokens/wif.webp'),
  JTO: require('../assets/tokens/jto.webp'),
  POPCAT: require('../assets/tokens/popcat.webp'),
  PYTH: require('../assets/tokens/pyth.webp'),
  RAY: require('../assets/tokens/ray.webp'),
  HNT: require('../assets/tokens/hnt.webp'),
  ORCA: require('../assets/tokens/orca.webp'),
};

export type Asset = { mint: string; symbol: string; name: string; balance: string; price?: number };
export type Pool = {
  id: string; name: string; token: { id: string; symbol: string; name: string; logo?: string };
  volume: number | null; liquidity: number | null; change: number | null; dex: string;
};
export type Quote = { estimated: string; minimum: string; slippageBps: number; transaction: string; order: string; expiresAt: number };
export type Pressure = { poolName: string; score: number | null; basis: 'usd' | 'swaps'; sampleSize: number; windowMinutes: number };
export type Side = 'buy' | 'sell';

export const solAsset: Asset = { mint: solMint, symbol: 'SOL', name: 'Solana', balance: '0' };
export const usdcAsset: Asset = { mint: usdcMint, symbol: 'USDC', name: 'USD Coin', balance: '0' };
export const fromPool = ({ token }: Pool): Asset => ({ mint: token.id, symbol: token.symbol, name: token.name, balance: '0' });

export const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const compactUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const quantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });
export function units(value: string) {
  if (Number(value) > 0 && Number(value) < 0.000001) return value;
  return quantity.format(Number(value));
}

export function tokenIcon(symbol: string, url?: string) {
  return icons[symbol] ?? (url?.startsWith('https://') ? { uri: url } : undefined);
}

export function validAddress(value: string) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return false;
  let bytes = 0;
  for (let number = Array.from(value).reduce((sum, character) => sum * 58n + BigInt(alphabet.indexOf(character)), 0n); number > 0n; number >>= 8n) bytes++;
  return bytes + (value.match(/^1+/)?.[0].length ?? 0) === 32;
}

export const shortAddress = (address: string) => address.slice(0, 6) + '…' + address.slice(-5);

class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  init.signal?.addEventListener('abort', cancel, { once: true });
  if (init.signal?.aborted) cancel();
  const timeout = setTimeout(cancel, timeoutMs);
  try {
    const response = await fetch(origin + path, { ...init, signal: controller.signal });
    const data = await response.json();
    if (!response.ok) throw new ApiError(typeof data?.error === 'string' ? data.error : 'NecFlow could not load this data.', response.status);
    return data as T;
  } finally {
    clearTimeout(timeout);
    init.signal?.removeEventListener('abort', cancel);
  }
}

export async function getRadar(signal: AbortSignal) {
  const { rows } = await request<{ rows: Pool[] }>('/api/market?op=radar-page&page=1', { signal });
  return rows.slice(0, 10);
}

export async function getHoldings(owner: string, signal: AbortSignal) {
  const { rows, partial } = await request<{ rows: Omit<Asset, 'name'>[]; partial: boolean }>('/api/swap?owner=' + encodeURIComponent(owner), { signal });
  return {
    partial,
    rows: rows.filter(row => typeof row?.mint === 'string' && validAddress(row.mint) && typeof row.symbol === 'string' &&
        typeof row.balance === 'string' && /^\d+(\.\d+)?$/.test(row.balance) && Number(row.balance) > 0 && Number.isFinite(Number(row.balance)))
      .map(row => ({ ...row, name: [solAsset, usdcAsset].find(asset => asset.mint === row.mint)?.name ?? row.symbol })),
  };
}

const signaturePattern = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const decimal = /^\d+(\.\d+)?$/;

export function withinBalance(amount: string, balance: string) {
  if (!decimal.test(amount) || !decimal.test(balance)) return false;
  const [whole, fraction = ''] = amount.split('.');
  const [available, remainder = ''] = balance.split('.');
  const places = Math.max(fraction.length, remainder.length);
  const value = BigInt(whole + fraction.padEnd(places, '0'));
  return value > 0n && value <= BigInt(available + remainder.padEnd(places, '0'));
}

export async function getQuote(source: string, destination: string, amount: string, owner: string, signal: AbortSignal) {
  const quote = await request<Quote>('/api/swap', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'quote', source, destination, amount, owner }),
  }, 25000);
  if (!quote || typeof quote.transaction !== 'string' || !quote.transaction || typeof quote.order !== 'string' || !quote.order ||
      typeof quote.estimated !== 'string' || !decimal.test(quote.estimated) || typeof quote.minimum !== 'string' || !decimal.test(quote.minimum) ||
      !Number.isFinite(quote.expiresAt) || !Number.isFinite(quote.slippageBps)) {
    throw new Error('Jupiter could not prepare this swap for your wallet.');
  }
  if (quote.expiresAt <= Date.now()) throw new Error('The quote expired. Request a new quote.');
  return quote;
}

export async function executeQuote(transaction: string, order: string) {
  try {
    const result = await request<{ signature?: string; failed?: boolean }>('/api/swap', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'execute', transaction, order }),
    }, 40000);
    const signature = typeof result?.signature === 'string' && signaturePattern.test(result.signature) ? result.signature : undefined;
    if (result?.failed === true) return { status: 'failed' as const, signature };
    if (signature) return { status: 'complete' as const, signature };
  } catch (error) {
    if (error instanceof ApiError && error.status < 500 && error.status !== 429)
      return { status: 'rejected' as const, message: error.message };
  }
  return { status: 'unknown' as const };
}

export function getPressure(mint: string, signal: AbortSignal) {
  return request<Pressure | null>('/api/market?op=migration-index&token=' + encodeURIComponent(mint), { signal });
}
