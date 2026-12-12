import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { shortAddress, tokenIcon, units, usdcMint, usd, withinBalance, type Asset } from './data';
import { type Decision, type useDecisionReplay, watchLimit } from './decision-replay';
import { getCapacity, getLookalikes, getOverlap, type Capacity, type Lookalikes, type Overlap, type QuoteRow } from './research-data';
import { body, colors, strong } from './theme';

const time = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const percent = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const share = (value: number) => percent.format(value) + '%';

function useRequest<T>() {
  const [result, setResult] = useState<T>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const current = useRef<AbortController>(undefined);
  useEffect(() => () => current.current?.abort(), []);
  function run(get: (signal: AbortSignal) => Promise<T>) {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setPending(true);
    setError('');
    void get(controller.signal).then(next => {
      if (!controller.signal.aborted) setResult(next);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Unavailable. Try again shortly.');
    }).finally(() => {
      if (!controller.signal.aborted) setPending(false);
    });
  }
  return { result, pending, error, run };
}

function Action({ children, onPress, disabled, selected }: {
  children: ReactNode; onPress: () => void; disabled?: boolean; selected?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, selected && styles.selected, (disabled || pressed) && styles.dim]}>
    <Text style={[styles.label, selected && styles.accent]}>{children}</Text>
  </Pressable>;
}

function Source({ url, children }: { url: string; children: ReactNode }) {
  return <Pressable accessibilityRole="link" style={styles.link} onPress={() => { void Linking.openURL(url).catch(() => {}); }}>
    <Text style={styles.linkText}>{children}</Text>
  </Pressable>;
}

export function ResearchAttribution() {
  return <Source url="https://www.coingecko.com/en/api/">Powered by CoinGecko API</Source>;
}

function Token({ mint, logo, children }: { mint?: string | null; logo?: string; children: ReactNode }) {
  const artwork = mint ? tokenIcon(mint, logo) : undefined;
  return <View style={styles.token}>
    {artwork && <Image source={artwork} style={styles.icon} accessible={false} />}
    <Text style={styles.label}>{children}</Text>
  </View>;
}

export function ExitCapacity({ asset, onReview }: { asset: Asset; onReview: (amount: string) => void }) {
  const quotes = useRequest<Capacity>();
  const [previous, setPrevious] = useState<Capacity>();
  const [balance, setBalance] = useState('');
  const result = balance === asset.balance ? quotes.result : undefined;
  function refresh() {
    if (result) setPrevious(result);
    setBalance(asset.balance);
    quotes.run(signal => getCapacity(asset.mint, asset.balance, signal));
  }
  const deterioration = (row: QuoteRow) => {
    const before = previous?.rows.find((entry): entry is QuoteRow => 'estimated' in entry && entry.amount === row.amount && entry.percent === row.percent);
    const spot = result?.spot;
    const old = previous?.spot;
    if (!before || !spot || !old || previous?.destination !== result?.destination || spot.source !== old.source
      || Math.abs(row.asOf - spot.at) > 10 * 60_000 || Math.abs(before.asOf - old.at) > 10 * 60_000
      || row.asOf - before.asOf > 24 * 60 * 60_000 || row.asOf <= before.asOf || Number(before.estimated) <= 0
      || Math.abs(spot.price / old.price - 1) > 0.01) return null;
    const change = (1 - Number(row.estimated) / Number(before.estimated)) * 100;
    return change >= 1 ? share(change) + ' less than the prior quote while spot moved within 1%.' : null;
  };
  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>Exit capacity</Text>
    <Text style={styles.copy}>See what 10%, 25% and 100% of your holding could return.</Text>
    <Text style={styles.risk}>Risk label: based on live Jupiter quotes and sampled pool volume, not the full order book. Larger sells can fill worse than quoted.</Text>
    <Action onPress={refresh} disabled={quotes.pending}>{quotes.pending ? 'Getting quotes…' : result ? 'Refresh quotes' : 'Check live quotes'}</Action>
    {quotes.error ? <Text accessibilityLiveRegion="polite" style={styles.copy}>{quotes.error}</Text> : null}
    {result && <Text style={styles.copy}>Estimates from Jupiter. Quotes can change before signing.</Text>}
    {result?.rows.map(row => {
      const note = 'estimated' in row ? deterioration(row) : null;
      return <View key={row.percent} style={styles.rule}>
      <Text style={styles.label}>{row.percent}% · {units(row.amount)} {asset.symbol}</Text>
      {'reason' in row ? <Text style={styles.copy}>Unavailable. {row.reason}</Text> : <>
        <Text style={styles.copy}>{units(row.estimated)} {result.symbol} estimated · {units(row.minimum)} minimum</Text>
        <Text style={styles.copy}>{row.impact === null ? 'Price impact unavailable.' : share(row.impact) + ' quoted price impact.'}</Text>
        {result.pool && <Text style={styles.copy}>{share(Number(row.amount) / result.pool.balance * 100)} of the {result.pool.name} token reserve. Jupiter may use other pools.</Text>}
        <Text style={styles.copy}>Quoted {time.format(row.asOf)}</Text>
        {note && <Text style={styles.alert}>{note}</Text>}
        <Action onPress={() => onReview(row.amount)} disabled={!withinBalance(row.amount, asset.balance)}>Review sell</Action>
      </>}
      </View>;
    })}
  </View>;
}

export function GraveyardLookalikes({ mint }: { mint: string }) {
  const { result, pending, error, run } = useRequest<Lookalikes>();
  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>Graveyard look-alikes</Text>
    <Text style={styles.copy}>Compare a price and volume decline with past declines. Historical holder and Flow Pressure matches are unavailable.</Text>
    <Action onPress={() => run(signal => getLookalikes(mint, signal))} disabled={pending}>{pending ? 'Checking history…' : 'Find past declines'}</Action>
    {error ? <Text accessibilityLiveRegion="polite" style={styles.copy}>{error}</Text> : null}
    {result && ('reason' in result ? <Text accessibilityLiveRegion="polite" style={styles.copy}>Unavailable. {result.reason}</Text> : <>
      <Text style={styles.label}>{share(result.change)} price · {share(result.volumeChange)} volume</Text>
      <Text style={styles.copy}>Seven days ending {date.format(result.asOf)} UTC. Volume compares with the prior week.</Text>
      <Text style={styles.copy}>{result.covered.graveyard} of {result.screened.graveyard} Graveyard tokens had usable history.</Text>
      <Text style={styles.copy}>{result.covered.listed} of {result.screened.listed} active-listing comparisons had usable history.</Text>
      <Text style={styles.copy}>Matches require a price decline within 10 points and a volume ratio within a factor of two.</Text>
      <Text accessibilityLiveRegion="polite" style={styles.copy}>{result.matches.length
        ? result.matches.length + ' matches with a price recorded 14 days later. One period per token.'
        : 'No comparable periods were found in this sample.'}</Text>
      {result.matches.map(row => <View key={row.group + row.symbol + row.at} style={styles.rule}>
        <Token mint={row.mint} logo={row.logo}>{row.symbol} · {row.group === 'graveyard' ? 'Graveyard' : 'Active listing'}</Token>
        <Text style={styles.copy}>{date.format(row.at)} UTC · {share(row.change)} price · {share(row.volumeChange)} volume</Text>
        <Text style={styles.label}>{share(row.after)} price change over the next 14 days</Text>
      </View>)}
    </>)}
  </View>;
}

function PortfolioOverlap({ mints, holdings }: { mints: string[]; holdings: Asset[] }) {
  const { result, error, pending, run } = useRequest<Overlap>();
  const [side, setSide] = useState<'buyers' | 'sellers'>('buyers');
  const name = (mint: string) => holdings.find(asset => asset.mint === mint)?.symbol ?? shortAddress(mint);
  const count = result?.pairs.filter(row => row[side].left > 0 && row[side].right > 0).length ?? 0;
  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>Portfolio overlap</Text>
    <Text style={styles.copy}>Check whether the same addresses traded more than one of your watched holdings.</Text>
    <Action onPress={() => run(signal => getOverlap(mints, signal))} disabled={mints.length < 2 || pending}>
      {pending ? 'Comparing samples…' : 'Compare watched holdings'}
    </Action>
    {mints.length < 2 && <Text style={styles.copy}>Watch at least two holdings to compare.</Text>}
    {error ? <Text accessibilityLiveRegion="polite" style={styles.copy}>{error}</Text> : null}
    {result && <>
      <Text style={styles.copy}>Up to 300 recent trades per token across sampled pools. Addresses can include bots and routing programs.</Text>
      {result.unavailable.length > 0 && <Text style={styles.copy}>Unavailable for {result.unavailable.map(name).join(', ')}.</Text>}
      <View style={styles.actions}>
        <Action selected={side === 'buyers'} onPress={() => setSide('buyers')}>Buyers</Action>
        <Action selected={side === 'sellers'} onPress={() => setSide('sellers')}>Sellers</Action>
      </View>
      {!count && <Text accessibilityLiveRegion="polite" style={styles.copy}>No comparable {side} appeared in both samples during the same period.</Text>}
      {result.pairs.filter(row => row[side].left > 0 && row[side].right > 0)
        .sort((a, b) => b[side].shared - a[side].shared).map(row => <View key={row.left + row.right} style={styles.rule}>
        <Text style={styles.label}>{name(row.left)} and {name(row.right)} · {row[side].shared} shared</Text>
        <Text style={styles.copy}>{row[side].left} {name(row.left)} and {row[side].right} {name(row.right)} addresses. {share(row[side].shared / row[side].union * 100)} of the combined cohort traded both.</Text>
        <Text style={styles.copy}>{time.format(row.first)} to {time.format(row.last)}</Text>
      </View>)}
      {result.samples.length > 0 && <Text style={styles.copy}>{result.samples.map(row => name(row.mint) + ' ' + row.trades + ' trades').join(' · ')}</Text>}
    </>}
  </View>;
}

function DecisionCard({ item, asset, onDismiss, onReview, onMigrate }: {
  item: Decision; asset?: Asset; onDismiss: () => void; onReview: (amount?: string) => void; onMigrate: () => void;
}) {
  const signal = item.pressure;
  const trace = item.evidence?.trace;
  const quote = item.snapshot?.rows.find((row): row is QuoteRow => 'estimated' in row);
  const age = Date.now() - signal.at;
  const amount = quote && asset && withinBalance(quote.amount, asset.balance) ? quote.amount : undefined;
  return <View style={styles.card}>
    <Token mint={item.mint} logo={item.logo}>{item.symbol} · {item.status === 'new' ? 'New alert' : item.status === 'dismissed' ? 'Dismissed' : 'Reviewed'}</Token>
    <Text style={styles.copy}>{time.format(signal.at)} · {signal.poolName}</Text>
    <Text style={styles.label}>Sells rose from {share(signal.priorSellShare)} to {share(signal.currentSellShare)} of traded USD.</Text>
    <Text style={styles.copy}>{signal.currentTrades} swaps in the last 15 minutes and {signal.priorTrades} in the preceding 45.</Text>
    {item.evidence?.payoutTrades ? <>
      <Text style={styles.label}>What sellers received immediately</Text>
      <Text style={styles.copy}>{item.evidence.payoutTrades} priced sells with a known payout asset in the recent pool sample.</Text>
      {item.evidence.payouts.map(row => <Token key={row.mint} mint={row.mint} logo={row.logo}>
        {row.label} · {share(row.usd / item.evidence!.payoutVolume * 100)} of that sampled USD
      </Token>)}
    </> : <Text style={styles.copy}>Payout breakdown unavailable.</Text>}
    {trace && trace.reviewed > 0 ? <>
      <Text style={styles.label}>What those addresses bought later</Text>
      <Text style={styles.copy}>Reviewed {trace.reviewed} of {trace.sampledSellers} sampled sellers. {trace.withHistory} had usable later activity.</Text>
      <Text style={styles.copy}>{trace.buyCount} first later buys found within {trace.hours} hours of a reviewed sale.</Text>
      {trace.span && <Text style={styles.copy}>Pool sample from {time.format(trace.span.first)} to {time.format(trace.span.last)}.</Text>}
      {trace.later.map((buy, index) => <View key={buy.at + ':' + index} style={styles.token}>
        <Token mint={buy.asset.mint} logo={buy.asset.logo}>{buy.asset.label}</Token>
        <Text style={styles.copy}>Paid with {buy.paidWith.label}{buy.usd === null ? '' : ' · ' + usd.format(buy.usd)}</Text>
      </View>)}
      {trace.sources.includes('Helius') && <Text style={styles.copy}>Helius filled gaps in wallet history.</Text>}
    </> : <Text style={styles.copy}>Later purchases are unavailable for this sample.</Text>}
    <View style={styles.rule}>
      <Text style={styles.label}>Decision replay</Text>
      {quote ? <Text style={styles.copy}>25% quote captured {time.format(quote.asOf)}. {units(quote.estimated)} {item.snapshot?.symbol} estimated, {units(quote.minimum)} minimum.</Text>
        : <Text style={styles.copy}>No live quote was saved for this signal.</Text>}
      {item.review && <>
        <Text style={styles.copy}>Confirmed sell of {units(item.review.amount)} {item.symbol} on {time.format(item.review.at)}.</Text>
        {item.review.fill ? <Text style={styles.copy}>Received {units(item.review.fill.amount)} {item.review.fill.mint === usdcMint ? 'USDC' :
          item.review.fill.mint === item.snapshot?.destination ? item.snapshot?.symbol : shortAddress(item.review.fill.mint)}.</Text> : null}
        <Source url={'https://explorer.solana.com/tx/' + encodeURIComponent(item.review.signature)}>View confirmed transaction</Source>
      </>}
      {item.outcome ? <>
        <Text style={styles.label}>{share(item.outcome.change)} market price change after seven days</Text>
        <Text style={styles.copy}>CoinGecko observations {time.format(item.outcome.from)} and {time.format(item.outcome.to)}.</Text>
      </> : <Text style={styles.copy}>{age < 7 * 86_400_000 ? 'Price review opens seven days after this alert.' : 'Seven-day price comparison unavailable.'}</Text>}
    </View>
    <View style={styles.actions}>
      <Action selected onPress={onMigrate}>See where the community went</Action>
      {!item.review && <Action disabled={!asset} onPress={() => onReview(amount)}>Review a sell</Action>}
      {item.status === 'new' && <Action onPress={onDismiss}>Dismiss alert</Action>}
    </View>
  </View>;
}

export function ResearchPanel({ holdings, replay, onReview, onMigrate }: {
  holdings: Asset[]; replay: ReturnType<typeof useDecisionReplay>; onReview: (item: Decision, asset: Asset, amount?: string) => void;
  onMigrate: (mint: string) => void;
}) {
  const [limit, setLimit] = useState(5);
  const mints = replay.watched.filter(mint => holdings.some(asset => asset.mint === mint));
  return <View style={styles.stack}>
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>Wallet rotation alerts</Text>
      <Text style={styles.copy}>Watch up to {watchLimit} holdings. Checks run while NecTrader is open.</Text>
      <Text style={styles.copy}>An alert requires 60% sell volume and a rise of at least 15 points over the preceding 45 minutes.</Text>
      <View style={styles.actions}>{holdings.map(asset => {
        const selected = replay.watched.includes(asset.mint);
        return <Action key={asset.mint} selected={selected} onPress={() => replay.toggle(asset.mint)}
          disabled={!replay.ready || (!selected && replay.watched.length >= watchLimit)}>{asset.symbol}</Action>;
      })}</View>
      {replay.watched.filter(mint => !mints.includes(mint)).map(mint => <Action key={mint} onPress={() => replay.toggle(mint)}>
        Stop watching {shortAddress(mint)}
      </Action>)}
      <Action onPress={replay.refresh} disabled={!mints.length || replay.checking}>{replay.checking ? 'Checking holdings…' : 'Check holdings now'}</Action>
      {replay.info && <Text accessibilityLiveRegion="polite" style={styles.copy}>
        {replay.info.available} of {replay.info.checked} holdings had comparable USD volume at {time.format(replay.info.at)}.
      </Text>}
      {replay.error ? <Text accessibilityLiveRegion="polite" style={styles.alert}>{replay.error}</Text> : null}
    </View>
    <PortfolioOverlap key={mints.join(':')} mints={mints} holdings={holdings} />
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>Decision replay</Text>
      <Text style={styles.copy}>This device saves alerts and the evidence available when each one fired.</Text>
      {!replay.decisions.length && <Text style={styles.copy}>{replay.ready ? 'No alerts have been recorded.' : 'Opening local history…'}</Text>}
      {replay.decisions.slice(0, limit).map(item => {
        const asset = holdings.find(holding => holding.mint === item.mint);
        return <DecisionCard key={item.id} item={item} asset={asset} onDismiss={() => replay.mark(item.id, 'dismissed')}
          onMigrate={() => { if (item.status === 'new') replay.mark(item.id, 'reviewed'); onMigrate(item.mint); }}
          onReview={amount => {
            if (!asset) return;
            replay.mark(item.id, 'reviewed');
            onReview(item, asset, amount);
          }} />;
      })}
      {replay.decisions.length > limit && <Action onPress={() => setLimit(previous => previous + 5)}>Show more alerts</Action>}
    </View>
    <ResearchAttribution />
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: 14 },
  panel: { gap: 7, paddingTop: 12, borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
  card: { gap: 7, padding: 12, backgroundColor: colors.panel, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10 },
  rule: { gap: 5, paddingVertical: 8, borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
  title: { color: colors.text, fontFamily: strong, fontSize: 16 },
  label: { color: colors.text, fontFamily: strong, fontSize: 13, fontVariant: ['tabular-nums'] },
  copy: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19, fontVariant: ['tabular-nums'] },
  alert: { color: colors.red, fontFamily: body, fontSize: 13 },
  risk: { color: colors.text, fontFamily: body, fontSize: 12, lineHeight: 18, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg },
  icon: { height: 22, width: 22, borderRadius: 11 },
  token: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  button: { borderRadius: 8, minHeight: 44, borderColor: colors.line, borderWidth: 1, paddingHorizontal: 10, justifyContent: 'center', alignItems: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  selected: { borderColor: colors.primary },
  dim: { opacity: 0.55 },
  accent: { color: colors.primary },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { color: colors.muted, textDecorationLine: 'underline', fontFamily: body, fontSize: 12 },
});
