import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { request, tokenIcon, type Asset } from './data';
import { body, colors, strong } from './theme';

export type HoldingAction = 'stables' | 'migrate';
type Token = Pick<Asset, 'mint' | 'symbol' | 'name' | 'logo'>;
type EvidenceAsset = { label: string; id: string };
type MigrationRow = Token & {
  count: number; share: number; paths: { payout?: EvidenceAsset; paidWith: EvidenceAsset; count: number }[];
};
type Migration = {
  pool: { name: string } | null; span?: { first: number; last: number }; purchases: number; hours: number;
  reviewed: number; sellers: number; history: number; sampleTrades: number; sources: string[]; reason?: string; limit?: string;
  followDays?: number | null;
  rows: MigrationRow[];
};
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

export function HoldingDestinations({ mode, asset, selected, onSelect, disabled }: {
  mode: HoldingAction; asset: Asset; selected?: Token; onSelect: (token?: Token) => void; disabled: boolean;
}) {
  const [loaded, setLoaded] = useState<{ rows: Token[] }>();
  const [report, setReport] = useState<Migration>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: mode, mint: asset.mint }), signal: controller.signal };
    const load = mode === 'migrate'
      ? request<Migration>('/api/trader', init, 58_000).then(data => {
        if (!controller.signal.aborted) setReport(data);
        return data;
      })
      : request<{ rows: Token[] }>('/api/trader', init, 18_000);
    void load.then(data => {
      if (!controller.signal.aborted) setLoaded(data);
    }).catch(() => {
      if (!controller.signal.aborted)
        setError(mode === 'stables' ? 'Stablecoin listings could not load.' : 'Migration activity could not load.');
    });
    return () => controller.abort();
  }, [asset.mint, mode, retry]);

  const query = search.trim().toLowerCase();
  const rows = loaded?.rows.filter(row => !query || row.symbol.toLowerCase().includes(query)
    || row.name.toLowerCase().includes(query) || row.mint === search.trim()) ?? [];
  const migration = new Map(report?.rows.map(row => [row.mint, row]));
  const displayed = selected ? [selected] : rows;

  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.label}>{mode === 'stables' ? 'Choose a stablecoin' : 'Where sampled sellers went'}</Text>
    {mode === 'stables' ? <>
      <Text style={styles.copy}>CoinGecko-listed stablecoins on Solana. Jupiter checks your selected pair when you request a quote.</Text>
      {!selected && loaded && <TextInput accessibilityLabel="Search stablecoins" value={search} onChangeText={setSearch}
        placeholder="Search by name, symbol, or mint" placeholderTextColor={colors.muted} autoCorrect={false}
        autoCapitalize="none" editable={!disabled} style={styles.input} />}
    </> : <>
      {report?.pool && <Text style={styles.copy}>{report.pool.name} · {report.sampleTrades} sampled sell trades</Text>}
      {report && <Text style={styles.copy}>Reviewed {report.reviewed} of {report.sellers} sampled sellers. {report.history} had usable wallet history.</Text>}
      {report?.span && <Text style={styles.copy}>{date.format(report.span.first)} to {date.format(report.span.last)} UTC.</Text>}
      {!!report?.purchases && <Text style={styles.copy}>Share of {report.purchases} observed first later buys {report.followDays
        ? `up to ${report.followDays} days after a sale` : `within ${report.hours} hours of a sale`}.</Text>}
      {!!report?.rows.length && <Text style={styles.copy}>The chart lists non-stablecoin destinations. Paths follow activity by address.</Text>}
      {report?.sources.includes('Helius') && <Text style={styles.copy}>Helius supplied some wallet history.</Text>}
    </>}
    {!loaded && !error && <Text accessibilityLiveRegion="polite" style={styles.copy}>{mode === 'stables' ? 'Loading Solana stablecoins…' : 'Tracing recent sellers…'}</Text>}
    {error ? <>
      <Text accessibilityLiveRegion="polite" style={styles.copy}>{error}</Text>
      <Pressable accessibilityRole="button" onPress={() => { setError(''); setRetry(value => value + 1); }} style={styles.row}>
        <Text style={styles.label}>Try again</Text>
      </Pressable>
    </> : null}
    {loaded && !displayed.length && <Text accessibilityLiveRegion="polite" style={styles.copy}>
      {mode === 'stables' ? 'No stablecoins match this search.' : report?.reason ?? 'No later purchases into other tokens could be verified in this sample.'}
    </Text>}
    {displayed.map(row => {
      const image = tokenIcon(row.mint, row.logo);
      const result = migration.get(row.mint);
      return <View key={row.mint} style={styles.entry}>
        {selected ? <View style={styles.row}>
          {image && <Image accessible={false} source={image} style={styles.icon} />}
          <Text style={styles.label}>{row.symbol} · {row.name}</Text>
        </View> : <Pressable accessibilityRole="button" accessibilityLabel={'Receive ' + row.symbol} disabled={disabled}
          onPress={() => onSelect(row)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          {image && <Image accessible={false} source={image} style={styles.icon} />}
          <View style={styles.token}>
            <Text style={styles.label}>{row.symbol}</Text>
            <Text numberOfLines={1} style={styles.copy}>{row.name}</Text>
          </View>
          {result && <Text style={styles.percent}>{percent.format(result.share)}</Text>}
        </Pressable>}
        {result && <>
          <View accessible={false} style={styles.track}><View style={[styles.bar, { width: `${result.share * 100}%` }]} /></View>
          {result.paths.map(path => <Text key={(path.payout?.id ?? '') + ':' + path.paidWith.id} style={styles.copy}>
            {path.payout ? 'Received ' + path.payout.label + ' on sale. ' : ''}Later paid with {path.paidWith.label} to buy {row.symbol} · {path.count} {path.count === 1 ? 'wallet' : 'wallets'}
          </Text>)}
        </>}
      </View>;
    })}
    {selected && <Pressable accessibilityRole="button" disabled={disabled} onPress={() => onSelect()} style={styles.row}>
      <Text style={styles.label}>Change destination</Text>
    </Pressable>}
    {mode === 'migrate' && report?.limit && <Text style={styles.copy}>{report.limit}</Text>}
    <Pressable accessibilityRole="link" style={styles.link} onPress={() => { void Linking.openURL('https://www.coingecko.com/en/api/').catch(() => {}); }}>
      <Text style={styles.copy}>Powered by CoinGecko API</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 7 },
  entry: { gap: 4 },
  row: { minHeight: 44, gap: 8, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, paddingVertical: 5,
    borderColor: colors.line, borderWidth: 1, borderRadius: 7, backgroundColor: colors.raised },
  pressed: { opacity: 0.68 },
  icon: { width: 25, height: 25, borderRadius: 13 },
  token: { flex: 1 },
  label: { color: colors.text, fontFamily: strong, fontSize: 13, flexShrink: 1 },
  percent: { color: colors.primary, fontFamily: strong, fontSize: 13, fontVariant: ['tabular-nums'] },
  copy: { color: colors.muted, fontFamily: body, fontSize: 12, lineHeight: 18 },
  input: { minHeight: 44, borderColor: colors.line, borderWidth: 1, borderRadius: 7, paddingHorizontal: 10, color: colors.text, fontFamily: body },
  track: { height: 3, backgroundColor: colors.line, borderRadius: 2, overflow: 'hidden' },
  bar: { height: '100%', backgroundColor: colors.primary },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
