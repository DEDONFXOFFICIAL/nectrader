import { validAddress } from './data';

export type ScanTarget =
  | { kind: 'follow'; from?: string; to: string }
  | { kind: 'watch'; from: string; to?: string }
  | { kind: 'token'; mint: string };

const necflowHosts = ['necflow.xyz', 'www.necflow.xyz', 'necflow.vercel.app', 'www.necflow.vercel.app'];

// React Native's URL has no full searchParams, so query strings are read by hand.
function query(text: string) {
  const values: Record<string, string> = {};
  const start = text.indexOf('?');
  if (start < 0) return values;
  for (const pair of text.slice(start + 1).split('#')[0].split('&')) {
    const [key, value = ''] = pair.split('=');
    try {
      values[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '));
    } catch {
      // A malformed escape leaves that one value out.
    }
  }
  return values;
}

const mint = (value?: string) => (value && validAddress(value.trim()) ? value.trim() : undefined);

/** Reads a scanned NecFlow follow code, a NecFlow token link, a solana: URI or a bare Solana address. */
export function readScan(raw: string): ScanTarget | undefined {
  const text = raw.trim();
  const bare = mint(text);
  if (bare) return { kind: 'token', mint: bare };

  const solanaUri = /^solana:([1-9A-HJ-NP-Za-km-z]{32,44})/.exec(text);
  if (solanaUri && mint(solanaUri[1])) return { kind: 'token', mint: solanaUri[1] };

  const appLink = /^nektrader:\/\/(?:\/)?follow\b/i.test(text);
  const web = /^https?:\/\/([^/?#]+)(\/[^?#]*)?/i.exec(text);
  const host = web?.[1].toLowerCase();
  const path = web?.[2] ?? '/';
  if (!appLink && (!host || !necflowHosts.includes(host))) return undefined;

  const params = query(text);
  if (appLink || path.replace(/\/$/, '') === '/follow') {
    const to = mint(params.to);
    const from = mint(params.from);
    if (params.watch === '1' && (from ?? to)) return { kind: 'watch', from: (from ?? to)!, to: from ? to : undefined };
    if (to) return { kind: 'follow', from, to };
    return from ? { kind: 'token', mint: from } : undefined;
  }
  const token = mint(params.token);
  return token ? { kind: 'token', mint: token } : undefined;
}

/** A recipient wallet from a bare address or a solana: payment URI. */
export function readRecipient(raw: string) {
  const text = raw.trim();
  return mint(text) ?? mint(/^solana:([1-9A-HJ-NP-Za-km-z]{32,44})/.exec(text)?.[1]);
}
