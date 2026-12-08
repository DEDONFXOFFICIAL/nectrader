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
export type Wallet = { kind: 'preview' } | { kind: 'watch' | 'seeker'; address: string };
export type Pool = { id: string; name: string; token: { id: string; symbol: string; name: string; logo?: string }; volume: number | null };
export type Quote = { estimated: string; minimum: string; slippageBps: number };
export type Side = 'buy' | 'sell';

export const previewAssets: Asset[] = [
  { mint: solMint, symbol: 'SOL', name: 'Solana', balance: '12.48', price: 151.28 },
  { mint: usdcMint, symbol: 'USDC', name: 'USD Coin', balance: '683.25', price: 1 },
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6zMXnri9Q46ypP6f', symbol: 'BONK', name: 'Bonk', balance: '18500000', price: 0.0000132 },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter', balance: '362', price: 0.51 },
];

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

async function request<T>(path: string, init: RequestInit = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  init.signal?.addEventListener('abort', cancel, { once: true });
  if (init.signal?.aborted) cancel();
  const timeout = setTimeout(cancel, 12000);
  try {
    const response = await fetch(origin + path, { ...init, signal: controller.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'NecFlow could not load this data.');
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
    rows: rows.filter(row => validAddress(row.mint) && Number.isFinite(Number(row.balance)) && Number(row.balance) > 0)
      .map(row => ({ ...row, name: previewAssets.find(asset => asset.mint === row.mint)?.name ?? row.symbol })),
  };
}

export function getQuote(source: string, destination: string, amount: string, signal: AbortSignal) {
  return request<Quote>('/api/swap', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'quote', source, destination, amount }),
  });
}
