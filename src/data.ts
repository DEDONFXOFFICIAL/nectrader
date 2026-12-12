import type { ImageSourcePropType } from 'react-native';

export const origin = 'https://www.necflow.xyz';
export const solMint = 'So11111111111111111111111111111111111111112';
export const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

const icons: Record<string, ImageSourcePropType> = {
  [solMint]: require('../assets/tokens/sol.webp'),
  [usdcMint]: require('../assets/tokens/usdc.webp'),
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: require('../assets/tokens/bonk.webp'),
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: require('../assets/tokens/jup.webp'),
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: require('../assets/tokens/usdt.webp'),
  '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH': require('../assets/tokens/usdg.webp'),
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: require('../assets/tokens/wif.webp'),
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: require('../assets/tokens/jto.webp'),
  '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr': require('../assets/tokens/popcat.webp'),
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: require('../assets/tokens/pyth.webp'),
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': require('../assets/tokens/ray.webp'),
  hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux: require('../assets/tokens/hnt.webp'),
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: require('../assets/tokens/orca.webp'),
};

export type Asset = { mint: string; symbol: string; name: string; balance: string; price?: number; value?: number; logo?: string };
export type Quote = { estimated: string; minimum: string; slippageBps: number; transaction: string; order: string; expiresAt: number;
  priceImpactPercent?: number; exitPool?: { name: string; sharePercent: number };
  /** NecFlow's swap fee in percent, when one applies. */
  feePercent?: number;
  /** Only the trader signs: the wallet signs and sends it, then NecFlow confirms it on Solana. */
  selfSend?: boolean };
export type Pressure = { poolName: string; score: number | null; basis: 'usd' | 'swaps'; sampleSize: number;
  windowHours: number; coverage: 'pool' | 'sample'; asOf: number };
export type Position = { entry: number | null; percentEarlier: number | null; peers: number; trades: number;
  first: number | null; last: number | null };
export type WeeklyOutcome = { change: number; from: number; to: number };
export type Side = 'buy' | 'sell';

export const solAsset: Asset = { mint: solMint, symbol: 'SOL', name: 'Solana', balance: '0' };
export const usdcAsset: Asset = { mint: usdcMint, symbol: 'USDC', name: 'USD Coin', balance: '0' };

export const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const quantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });
export function units(value: string) {
  if (Number(value) > 0 && Number(value) < 0.000001) return value;
  return quantity.format(Number(value));
}

export function tokenIcon(mint: string, url?: string) {
  if (icons[mint]) return icons[mint];
  if (url && /^https:\/\/(?:coin-images\.coingecko\.com|assets\.coingecko\.com|assets\.geckoterminal\.com)\//.test(url))
    return { uri: origin + '/_next/image?' + new URLSearchParams({ url, w: '96', q: '75' }) };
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

export async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 12000) {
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

export function getPosition(mint: string, owner: string, signal: AbortSignal) {
  return request<Position>('/api/trader', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mint, owner }),
  });
}

export async function getHoldings(owner: string, signal: AbortSignal) {
  const { rows, partial } = await request<{ rows: Omit<Asset, 'name'>[]; partial: boolean }>('/api/swap?owner=' + encodeURIComponent(owner), { signal });
  return {
    partial,
    rows: rows.filter(row => typeof row?.mint === 'string' && validAddress(row.mint) && typeof row.symbol === 'string' &&
        typeof row.balance === 'string' && /^\d+(\.\d+)?$/.test(row.balance) && Number(row.balance) > 0 && Number.isFinite(Number(row.balance)))
      .map(row => {
        const price = typeof row.price === 'number' && Number.isFinite(row.price) && row.price > 0 ? row.price : undefined;
        return { ...row, name: [solAsset, usdcAsset].find(asset => asset.mint === row.mint)?.name ?? row.symbol,
          price, value: price === undefined ? undefined : price * Number(row.balance) };
      })
      // Most valuable first; tokens without a price at the bottom.
      .sort((a, b) => (b.value ?? -1) - (a.value ?? -1)),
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

/** A share of a balance as an amount the swap form accepts (at most 9 decimals), never more than the balance minus
 * `reserve`. Empty when nothing is left to spend. */
export function shareOf(balance: string, percent: number, reserve = '0') {
  if (!decimal.test(balance) || !decimal.test(reserve)) return '';
  const places = 9;
  const scale = (value: string) => {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole + fraction.slice(0, places).padEnd(places, '0'));
  };
  const full = scale(balance);
  const spendable = full - scale(reserve);
  let value = full * BigInt(percent) / 100n;
  if (value > spendable) value = spendable;
  if (value <= 0n) return '';
  const text = value.toString().padStart(places + 1, '0');
  const fraction = text.slice(-places).replace(/0+$/, '');
  return text.slice(0, -places) + (fraction ? '.' + fraction : '');
}

export async function getQuote(source: string, destination: string, amount: string, owner: string, signal: AbortSignal, includeExitCost = false) {
  const quote = await request<Quote>('/api/swap', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'quote', source, destination, amount, owner, includeExitCost }),
  }, 25000);
  if (!quote || typeof quote.transaction !== 'string' || !quote.transaction || typeof quote.order !== 'string' || !quote.order ||
      typeof quote.estimated !== 'string' || !decimal.test(quote.estimated) || typeof quote.minimum !== 'string' || !decimal.test(quote.minimum) ||
      !Number.isFinite(quote.expiresAt) || !Number.isFinite(quote.slippageBps)) {
    throw new Error('Jupiter could not prepare this swap for your wallet.');
  }
  if (quote.expiresAt <= Date.now()) throw new Error('The quote expired. Request a new quote.');
  return quote;
}

export type Fill = { mint: string; amount: string };
const entryOf = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
const fillOf = (value: unknown) => {
  const fill = value as Fill | undefined;
  return fill && typeof fill.mint === 'string' && validAddress(fill.mint) && typeof fill.amount === 'string' && decimal.test(fill.amount) ? fill : undefined;
};

/** Current USD prices, 30 mints per request. */
export async function getPrices(mints: string[], signal?: AbortSignal) {
  const unique = [...new Set(mints)];
  const batches = Array.from({ length: Math.ceil(unique.length / 30) }, (_, index) => unique.slice(index * 30, index * 30 + 30));
  const found = new Map<string, number>();
  for (const batch of batches) {
    const { prices } = await request<{ prices?: Record<string, number> }>('/api/swap?prices=' + encodeURIComponent(batch.join(',')), { signal });
    for (const [mint, price] of Object.entries(prices ?? {})) if (validAddress(mint) && Number.isFinite(price) && price > 0) found.set(mint, price);
  }
  return found;
}

type Confirmation = { status?: string; signature?: string; reason?: string; fill?: Fill; entryPrice?: number };
/** Waits up to `waitMs` for Solana to confirm a swap the wallet sent: success only once it is confirmed without an error. */
export async function confirmSwap(signature: string, order: string, waitMs = 90_000) {
  const deadline = Date.now() + waitMs;
  for (let attempt = 0; Date.now() < deadline; attempt++) {
    await new Promise(resolve => setTimeout(resolve, attempt ? 2_000 : 1_500));
    const result = await request<Confirmation>('/api/swap', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'confirm', signature, order }),
    }, 10_000).catch((error: unknown) => {
      // NecFlow refused the check: waiting longer will not help, but it is not proof the swap failed on Solana.
      if (error instanceof ApiError && error.status === 400) return { status: 'refused' } as Confirmation;
      return null;
    });
    if (result?.status === 'refused') break;
    if (result?.status === 'confirmed') return { status: 'complete' as const, signature, fill: fillOf(result.fill), entryPrice: entryOf(result.entryPrice) };
    if (result?.status === 'failed') return { status: 'failed' as const, signature,
      reason: typeof result.reason === 'string' && result.reason.length <= 200 ? result.reason : undefined };
  }
  return { status: 'unknown' as const, signature };
}

export async function executeQuote(transaction: string, order: string) {
  try {
    const result = await request<{ signature?: string; failed?: boolean; pending?: boolean; reason?: string; fill?: Fill; entryPrice?: number }>('/api/swap', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'execute', transaction, order }),
    }, 40000);
    const signature = typeof result?.signature === 'string' && signaturePattern.test(result.signature) ? result.signature : undefined;
    const reason = typeof result?.reason === 'string' && result.reason.length <= 200 ? result.reason : undefined;
    // Jupiter could not tell whether it landed: Solana decides.
    if (result?.pending === true) return signature ? { status: 'pending' as const, signature } : { status: 'unknown' as const };
    if (result?.failed === true) return { status: 'failed' as const, signature, reason };
    if (signature) return { status: 'complete' as const, signature, fill: fillOf(result?.fill), entryPrice: entryOf(result?.entryPrice) };
  } catch (error) {
    if (error instanceof ApiError && error.status < 500 && error.status !== 429)
      return { status: 'rejected' as const, message: error.message };
  }
  return { status: 'unknown' as const };
}

/** Sends a swap the wallet signed itself (it may have added safety checks); NecFlow confirms it on Solana afterwards. */
export async function sendSigned(transaction: string, order: string) {
  try {
    const result = await request<{ signature?: string; failed?: boolean; reason?: string }>('/api/swap', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'send', transaction, order }),
    }, 25000);
    const reason = typeof result?.reason === 'string' && result.reason.length <= 200 ? result.reason : undefined;
    // Solana simulated it and refused: nothing was sent.
    if (result?.failed === true) return { status: 'failed' as const, reason };
    if (typeof result?.signature === 'string' && signaturePattern.test(result.signature)) return { status: 'sent' as const, signature: result.signature };
  } catch (error) {
    if (error instanceof ApiError && error.status < 500 && error.status !== 429)
      return { status: 'rejected' as const, message: error.message };
  }
  return { status: 'unknown' as const };
}

export function getPressure(mint: string, signal: AbortSignal) {
  return request<Pressure | null>('/api/market?op=migration-index&hours=1&token=' + encodeURIComponent(mint), { signal });
}

export async function findToken(mint: string, signal: AbortSignal) {
  const data = await request<{ address: string | null; symbol?: string; name?: string; logo?: string }>(
    '/api/market?op=token&token=' + encodeURIComponent(mint), { signal },
  );
  if (data.address !== mint || !data.symbol || !data.name) throw new Error('No matching Solana token was found.');
  return { mint, symbol: data.symbol, name: data.name, logo: data.logo, balance: '0' };
}

export async function getWeeklyOutcome(mint: string, triggered: number, signal: AbortSignal): Promise<WeeklyOutcome | null> {
  const day = 86_400_000;
  const age = Date.now() - triggered;
  if (age < 7 * day || age >= 90 * day) return null;
  const { points } = await request<{ points?: [number, number][] }>(
    '/api/market?' + new URLSearchParams({ op: 'chart', token: mint, days: age < 29 * day ? '30' : '90' }), { signal },
  );
  const nearest = (target: number) => points?.reduce<[number, number] | undefined>((best, point) => {
    if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) || point[1] <= 0) return best;
    const distance = Math.abs(point[0] - target);
    return distance <= 12 * 3_600_000 && (!best || distance < Math.abs(best[0] - target)) ? point : best;
  }, undefined);
  const start = nearest(triggered);
  const finish = nearest(triggered + 7 * day);
  return start && finish ? { change: (finish[1] / start[1] - 1) * 100, from: start[0], to: finish[0] } : null;
}
