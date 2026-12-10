import { useEffect, useState } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { findToken, request, solAsset, usd, solMint, tokenIcon, usdcAsset, usdcMint, validAddress, type Asset } from './data';
import { body, colors, display, strong } from './theme';

export type PickerToken = Pick<Asset, 'mint' | 'symbol' | 'name' | 'logo'>;
type EvidenceAsset = { label: string; id: string };
type Destination = PickerToken & {
  count: number; share: number; usd?: number; valueShare?: number | null; typicalDays: number | null;
  paths: { payout?: EvidenceAsset; paidWith: EvidenceAsset; count: number }[];
};
export type MigrationReport = {
  window: '30d' | '24h'; sampleDays: number | null; followDays: number | null; followed: number | null; bought: number | null;
  parked: number; heat: number | null; payouts: { label: string; mint?: string; logo?: string; share: number }[];
  reviewed: number; sellers: number; purchases: number; reason?: string; rows: Destination[];
};

type RadarPool = { token?: { address?: string; id: string; symbol: string; name: string; kind?: string; logo?: string } };

/** Solana tokens trending right now on CoinGecko (NecFlow's Migration Radar), so Migrate opens on what traders are moving into. */
function getTrending(signal: AbortSignal) {
  return request<RadarPool[]>('/api/market?op=radar', { signal }, 15_000).then(pools => pools
    .map(pool => pool.token)
    .filter((item): item is NonNullable<RadarPool['token']> => Boolean(item) && item!.kind === 'tokens')
    .map(item => ({ mint: item.address ?? item.id, symbol: item.symbol, name: item.name, logo: item.logo }))
    .filter(item => validAddress(item.mint) && item.mint !== solMint && item.mint !== usdcMint)
    .filter((item, index, all) => all.findIndex(other => other.mint === item.mint) === index)
    .slice(0, 10));
}

// Shown only when the trending list cannot load.
const starters: PickerToken[] = [
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk' },
  { mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', symbol: 'WIF', name: 'dogwifhat' },
  { mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', symbol: 'POPCAT', name: 'Popcat' },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter' },
];
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
// Hermes on Android has no Intl.ListFormat, so join "A, B and C" by hand.
const list = {
  format: (items: string[]) => items.length < 2 ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`,
};
const days = (value: number) => value < 1 ? 'within a day' : `about ${Math.round(value)} ${Math.round(value) === 1 ? 'day' : 'days'} after the sale`;

export function getMigration(mint: string, signal: AbortSignal) {
  return request<MigrationReport>('/api/trader', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'migrate', mint }), signal }, 58_000);
}

function Icon({ token, size = 26 }: { token: { mint?: string; logo?: string }; size?: number }) {
  const image = token.mint ? tokenIcon(token.mint, token.logo) : undefined;
  return image ? <Image accessible={false} source={image} style={{ width: size, height: size, borderRadius: size / 2 }} />
    : <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.raised }} />;
}

/** The trader's home: where sellers of a token went next, and a one-tap quote to follow them. */
export function MigrationPicker({ holdings, mint, onMint, connected, onConnect, onQuote }: {
  holdings: Asset[]; mint?: string; onMint: (mint: string) => void; connected: boolean;
  onConnect: () => void; onQuote: (source: PickerToken, destination: PickerToken) => void;
}) {
  // null while the trending list loads, so the first trace starts on the top trending token rather than a fixed one.
  const [trending, setTrending] = useState<PickerToken[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void getTrending(controller.signal).then(rows => setTrending(rows)).catch(() => {
      if (!controller.signal.aborted) setTrending([]);
    });
    return () => controller.abort();
  }, []);
  const live = Boolean(trending?.length);
  const options = [...(live ? trending! : []), ...holdings.filter(asset => asset.mint !== solMint && asset.mint !== usdcMint),
    ...(live || trending === null ? [] : starters)]
    .filter((token, index, all) => all.findIndex(other => other.mint === token.mint) === index).slice(0, 12);
  const [pasted, setPasted] = useState('');
  const [token, setToken] = useState<PickerToken>();
  const [report, setReport] = useState<MigrationReport>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const active = mint ?? (trending === null ? undefined : options[0]?.mint);
  const [choosing, setChoosing] = useState(false);
  // A destination picked before the wallet connected; the swap opens once the wallet is in.
  const [pending, setPending] = useState<PickerToken>();
  const source = (): PickerToken => ({ mint: active!, symbol: token?.symbol ?? 'this token', name: token?.name ?? token?.symbol ?? 'this token', logo: token?.logo });
  function migrateInto(destination: PickerToken) {
    setChoosing(false);
    if (connected) onQuote(source(), destination);
    else { setPending(destination); onConnect(); }
  }
  useEffect(() => {
    if (!connected || !pending || !active) return;
    onQuote(source(), pending);
    setPending(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, pending]);
  useEffect(() => setPending(undefined), [active]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setReport(undefined);
    setError('');
    const known = options.find(option => option.mint === active);
    setToken(known);
    if (!known) void findToken(active, controller.signal).then(found => {
      if (!controller.signal.aborted) setToken(found);
    }).catch(() => {});
    void getMigration(active, controller.signal).then(data => {
      if (!controller.signal.aborted) setReport(data);
    }).catch(() => {
      if (!controller.signal.aborted) setError('The migration trace could not load. Try again shortly.');
    });
    return () => controller.abort();
    // options changes with holdings; the trace only depends on the selected mint.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, retry]);

  const symbol = token?.symbol ?? 'this token';
  // One seller is a single move, not a trend: tokens two or more sellers moved into lead, the rest are listed as single moves.
  const followed = report?.rows.filter(row => row.count >= 2) ?? [];
  const singles = report?.rows.filter(row => row.count < 2) ?? [];
  const names = (followed.length ? followed : singles).slice(0, 3).map(row => row.symbol);
  const moneyShare = (row: Destination) => row.valueShare ? `${percent.format(row.valueShare)} of the money that moved into tokens` : null;
  const waiting = report?.followed != null && report.bought != null ? Math.max(0, report.followed - report.bought) : 0;
  const window = report?.sampleDays && report.sampleDays < 30 ? `since launch ${report.sampleDays} ${report.sampleDays === 1 ? 'day' : 'days'} ago` : 'over the last 30 days';

  return <View style={styles.stack}>
    <View style={styles.hero}>
      <Text accessibilityRole="header" style={styles.title}>Follow the community</Text>
      <Text style={styles.copy}>See where the community moved in the last 30 days, then follow them with a live Jupiter quote.</Text>
    </View>
    <Text style={styles.label}>{trending === null ? 'Finding what is trending on Solana…' : live ? 'Trending on Solana now' : 'Popular tokens'}</Text>
    {/* Swipe sideways through the top trending tokens, like status updates. */}
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stories}>
      {options.map(option => <Pressable key={option.mint} accessibilityRole="button" accessibilityLabel={option.symbol}
        accessibilityState={{ selected: option.mint === active }} onPress={() => onMint(option.mint)} style={styles.story}>
        <View style={[styles.ring, option.mint === active && styles.ringOn]}><Icon token={option} size={52} /></View>
        <Text numberOfLines={1} style={[styles.storyLabel, option.mint === active && styles.accent]}>{option.symbol}</Text>
      </Pressable>)}
    </ScrollView>
    <View style={styles.pasteRow}>
      <TextInput accessibilityLabel="Token mint to trace" value={pasted} onChangeText={setPasted} placeholder="Paste any Solana token mint"
        placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} maxLength={44} style={styles.input} />
      <Pressable accessibilityRole="button" disabled={!validAddress(pasted.trim())} onPress={() => { onMint(pasted.trim()); setPasted(''); }}
        style={[styles.small, !validAddress(pasted.trim()) && styles.dim]}><Text style={styles.label}>Trace</Text></Pressable>
    </View>

    {!report && !error && active && <Text accessibilityLiveRegion="polite" style={styles.copy}>
      Tracing 30 days of {symbol} sellers through CoinGecko. This can take up to a minute the first time.</Text>}
    {error ? <Pressable accessibilityRole="button" onPress={() => setRetry(value => value + 1)} style={styles.small}>
      <Text style={styles.label}>{error} Tap to retry.</Text></Pressable> : null}

    {report && <View style={styles.card}>
      <View style={styles.row}><Icon token={{ mint: active, logo: token?.logo }} /><Text style={styles.heading}>{symbol}</Text>
        {report.heat != null && <Text style={styles.tag}>{percent.format(report.heat)} rotated</Text>}</View>
      <Text style={styles.headline}>{followed.length ? `${symbol}'s community moved most into ${list.format(names)}.`
        : singles.length ? `No token drew more than one ${symbol} seller yet. The largest single moves went into ${list.format(names)}.`
          : report.reason ?? `No later buys of other tokens were found among sampled ${symbol} sellers ${window}.`}</Text>
      {report.followed != null && <Text style={styles.copy}>
        We followed {report.followed} sellers {window}, for up to {report.followDays ?? 30} days after each sale: {list.format([
          `${report.rows.reduce((sum, row) => sum + row.count, 0)} moved into other tokens`,
          `${report.parked} bought SOL or stablecoins`, ...(waiting ? [`${waiting} have not bought anything yet`] : [])])}.</Text>}
      {report.payouts.length > 0 && <View style={styles.payouts}>
        <Text style={styles.label}>Paid at the sale</Text>
        {report.payouts.filter(row => row.share >= 0.01).map(row => <View key={row.mint ?? row.label} style={styles.row}><Icon token={row} size={18} />
          <Text style={styles.copy}>{row.label} {percent.format(row.share)}</Text></View>)}
      </View>}
      <Pressable accessibilityRole="button" accessibilityHint="Choose where to follow, from where this community went" onPress={() => setChoosing(true)}
        style={styles.primary}><Text style={styles.primaryText}>Follow</Text></Pressable>
    </View>}

    {followed.length > 0 && <Text accessibilityRole="header" style={styles.section}>Most followed</Text>}
    {followed.map(row => <View key={row.mint} style={styles.destination}>
      <View style={styles.row}><Icon token={row} /><View style={styles.grow}><Text style={styles.label}>{row.symbol}</Text>
        <Text numberOfLines={1} style={styles.copy}>{row.name}</Text></View><Text style={styles.share}>{row.count} sellers</Text></View>
      <View accessible={false} style={styles.track}><View style={[styles.bar, { width: `${(row.valueShare ?? row.share) * 100}%` }]} /></View>
      <Text style={styles.copy}>{[moneyShare(row), row.usd ? `${usd.format(row.usd)} bought` : null,
        row.typicalDays != null ? `typically ${days(row.typicalDays)}` : null].filter(Boolean).join(' · ')}.
        {row.paths[0] ? ` Paid with ${row.paths[0].paidWith.label}.` : ''}</Text>
      <Pressable accessibilityRole="button" onPress={() => migrateInto(row)} style={[styles.small, styles.row]}>
        <Icon token={row} size={18} /><Text style={styles.label}>Follow into {row.symbol}</Text></Pressable>
    </View>)}
    {singles.length > 0 && <View style={styles.singles}>
      <Text accessibilityRole="header" style={styles.section}>Single moves</Text>
      <Text style={styles.copy}>One seller each, largest first. One wallet is a lead, not a trend.</Text>
      {singles.map(row => <Pressable key={row.mint} accessibilityRole="button" accessibilityLabel={`Follow into ${row.symbol}`}
        onPress={() => migrateInto(row)} style={({ pressed }) => [styles.single, pressed && styles.dim]}>
        <Icon token={row} size={24} />
        <View style={styles.grow}><Text style={styles.label}>{row.symbol} <Text style={styles.copy}>{row.name}</Text></Text></View>
        <Text style={styles.copy}>{row.usd ? usd.format(row.usd) : '1 seller'}</Text>
      </Pressable>)}
    </View>}

    {report && <View style={styles.risk}>
      <Text style={styles.label}>Risk and evidence</Text>
      <Text style={styles.copy}>Sampled evidence, not a recommendation. Based on the largest trades of {report.reviewed} of {report.sellers} sellers {window}; one address can be a bot or a router. Destinations rank by how many sellers moved in, then by money.</Text>
      <Text style={styles.copy}>Quotes come live from Jupiter and can change before you sign. Check price impact and the minimum you receive.</Text>
    </View>}
    {choosing && report && <Modal transparent animationType="fade" visible onRequestClose={() => setChoosing(false)}>
      <Pressable accessibilityLabel="Close" style={styles.overlay} onPress={() => setChoosing(false)}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text accessibilityRole="header" style={styles.title}>Follow {symbol}'s community</Text>
          <Text style={styles.copy}>Pick where to go, then pay with {symbol}, SOL, a stablecoin or anything else you hold.</Text>
          <ScrollView contentContainerStyle={styles.choices}>
            <Text style={styles.label}>Park the payout</Text>
            {[solAsset, usdcAsset].map(row => <Pressable key={row.mint} accessibilityRole="button" onPress={() => migrateInto(row)} style={({ pressed }) => [styles.choice, pressed && styles.dim]}>
              <Icon token={row} size={32} />
              <View style={styles.grow}><Text style={styles.label}>{row.symbol} <Text style={styles.copy}>{row.name}</Text></Text>
                <Text style={styles.copy}>{report.parked ? `${report.parked} ${report.parked === 1 ? 'seller' : 'sellers'} parked in SOL or stablecoins` : 'Step out and wait'}</Text></View>
            </Pressable>)}
            {report.rows.length > 0 && <Text style={styles.label}>Where the community went</Text>}
            {[...followed, ...singles].map(row => <Pressable key={row.mint} accessibilityRole="button" onPress={() => migrateInto(row)} style={({ pressed }) => [styles.choice, pressed && styles.dim]}>
              <Icon token={row} size={32} />
              <View style={styles.grow}><Text style={styles.label}>{row.symbol} <Text style={styles.copy}>{row.name}</Text></Text>
                <Text style={styles.copy}>{row.count} {row.count === 1 ? 'seller' : 'sellers'} moved here{row.valueShare ? ` · ${percent.format(row.valueShare)} of the money` : ''}</Text></View>
            </Pressable>)}
          </ScrollView>
          {!connected && <Text style={styles.copy}>Picking a destination asks your Seeker or Solana wallet to connect first.</Text>}
          <Pressable accessibilityRole="button" onPress={() => setChoosing(false)} style={styles.small}><Text style={styles.label}>Cancel</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>}
    <Pressable accessibilityRole="link" style={styles.link} onPress={() => { void Linking.openURL('https://www.coingecko.com/en/api/').catch(() => {}); }}>
      <Text style={styles.linkText}>Migration data powered by CoinGecko API</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  hero: { gap: 4 },
  title: { color: colors.text, fontFamily: display, fontSize: 26, letterSpacing: -0.8 },
  heading: { color: colors.text, fontFamily: display, fontSize: 21, flex: 1 },
  headline: { color: colors.text, fontFamily: strong, fontSize: 16, lineHeight: 23 },
  copy: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19, fontVariant: ['tabular-nums'] },
  label: { color: colors.text, fontFamily: strong, fontSize: 13, fontVariant: ['tabular-nums'] },
  accent: { color: colors.primary },
  stories: { gap: 12, paddingVertical: 2, paddingRight: 8 },
  story: { width: 64, alignItems: 'center', gap: 5 },
  ring: { padding: 3, borderRadius: 31, borderWidth: 2, borderColor: colors.line },
  ringOn: { borderColor: colors.primary },
  storyLabel: { color: colors.text, fontFamily: strong, fontSize: 11, maxWidth: 64 },
  section: { color: colors.text, fontFamily: display, fontSize: 17, marginTop: 4 },
  singles: { gap: 6 },
  single: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  pasteRow: { flexDirection: 'row', gap: 6 },
  input: { flex: 1, minHeight: 44, borderColor: colors.line, borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, color: colors.text, fontFamily: body, backgroundColor: colors.panel },
  small: { minHeight: 44, paddingHorizontal: 12, borderRadius: 9, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.5 },
  card: { gap: 9, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  tag: { color: colors.primary, fontFamily: strong, fontSize: 11, paddingVertical: 4, paddingHorizontal: 7, borderRadius: 7, backgroundColor: colors.raised },
  payouts: { gap: 4, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  primary: { minHeight: 48, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  primaryText: { color: colors.bg, fontFamily: strong, fontSize: 14, textAlign: 'center' },
  destination: { gap: 6, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  share: { color: colors.primary, fontFamily: strong, fontSize: 15, fontVariant: ['tabular-nums'] },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.line },
  bar: { height: '100%', backgroundColor: colors.primary },
  risk: { gap: 5, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  overlay: { flex: 1, backgroundColor: '#000A', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, maxHeight: '88%', gap: 10, padding: 18, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  choices: { gap: 6 },
  choice: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg },
  linkText: { color: colors.muted, textDecorationLine: 'underline', fontFamily: body, fontSize: 12 },
});
