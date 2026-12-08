import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import { useFonts } from 'expo-font';
import Head from 'expo-router/head';
import ArrowDownLeft from 'lucide-react-native/icons/arrow-down-left';
import ArrowDownToLine from 'lucide-react-native/icons/arrow-down-to-line';
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right';
import ArrowUpFromLine from 'lucide-react-native/icons/arrow-up-from-line';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ExternalLink from 'lucide-react-native/icons/external-link';
import LogOut from 'lucide-react-native/icons/log-out';
import Radar from 'lucide-react-native/icons/radar';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import WalletCards from 'lucide-react-native/icons/wallet-cards';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { compactUsd, fromPool, getHoldings, origin, shortAddress, solAsset, solMint, tokenIcon, units, usd, validAddress, type Asset, type Pool, type Side } from '../src/data';
import { FeaturedBrief } from '../src/brief';
import { Intro, Mark } from '../src/intro';
import { useRadar } from '../src/radar';
import { connectWallet, disconnectWallet, restoreWallet } from '../src/seeker';
import { body, colors, display, strong } from '../src/theme';
import { Trade } from '../src/trade';
import { WalletTransfer, type TransferMode } from '../src/transfer';

const sections = ['Wallet', 'Alerts', 'Perpetuals'] as const;

function TokenMark({ symbol, logo }: { symbol: string; logo?: string }) {
  const image = tokenIcon(symbol, logo);
  return (
    <View style={styles.tokenMark} accessible={false}>
      {image ? <Image source={image} style={styles.tokenImage} /> : <Text style={styles.monogram}>{symbol.slice(0, 2)}</Text>}
    </View>
  );
}

function Button({ title, onPress, primary = false, disabled = false }: {
  title: string; onPress: () => void; primary?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
      onPress={onPress} style={({ pressed }) => [styles.button, primary && styles.primary, (pressed || disabled) && styles.dim]}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{title}</Text>
    </Pressable>
  );
}

export default function PortfolioScreen() {
  const [fontsReady, fontError] = useFonts({ Inter_400Regular, Inter_600SemiBold, SpaceGrotesk_700Bold });
  const [intro, setIntro] = useState(true);
  const [owner, setOwner] = useState<string>();
  const [notice, setNotice] = useState('');
  const [connecting, setConnecting] = useState(false);
  const connection = useRef(false);
  const [refresh, setRefresh] = useState(0);
  const [holds, setHolds] = useState<{ owner: string; rows?: Asset[]; partial?: boolean; error?: string }>();
  const [section, setSection] = useState<(typeof sections)[number]>('Wallet');
  const [transfer, setTransfer] = useState<TransferMode>();
  const [trade, setTrade] = useState<{ asset: Asset; side: Side }>();
  const [featured, setFeatured] = useState<Pool>();
  const finish = useCallback(() => setIntro(false), []);
  const holdings = holds?.owner === owner ? holds : undefined;
  const assets = holdings?.rows ?? [];
  const sol = assets.find(asset => asset.mint === solMint);
  const radar = useRadar(Boolean(owner) && !intro, refresh);
  const { markRead } = radar;

  useEffect(() => {
    let active = true;
    void restoreWallet().then(saved => {
      if (active && !connection.current && saved && validAddress(saved)) setOwner(current => current ?? saved);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (section === 'Alerts' && radar.unread) markRead();
  }, [section, radar.unread, markRead]);

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    void getHoldings(owner, controller.signal).then(result => {
      if (!controller.signal.aborted) setHolds({ owner, ...result });
    }).catch(() => {
      if (!controller.signal.aborted) setHolds({ owner, error: 'Could not load this wallet’s balances.' });
    });
    return () => controller.abort();
  }, [owner, refresh]);

  const open = (url: string) => void Linking.openURL(url).catch(() => setNotice('Could not open NecFlow.'));

  async function connect() {
    if (connection.current) return;
    connection.current = true;
    setConnecting(true);
    setNotice('');
    try {
      const connected = await connectWallet();
      if (!validAddress(connected)) throw new Error('The wallet did not return a valid Solana address.');
      setOwner(connected);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'cancelled' || code === 'authorization-declined' || code === 'request-declined') return;
      setNotice(Platform.OS !== 'android' ? 'Open NecTrader on Android to connect your wallet.' :
        code === 'no-wallet-found' ? 'Set up your Seeker wallet or install an Android Solana wallet that supports Mobile Wallet Adapter.' :
          'Could not connect your wallet. Open it and try again.');
    } finally {
      connection.current = false;
      setConnecting(false);
    }
  }

  async function leaveWallet() {
    try {
      await disconnectWallet();
    } catch {
      setNotice('Could not disconnect your wallet. Try again.');
      return;
    }
    setOwner(undefined);
    setSection('Wallet');
    setHolds(undefined);
    setNotice('');
  }

  if (!fontsReady && !fontError) return <View style={styles.background} />;

  return (
    <SafeAreaView style={styles.background}>
      <Head><title>NecTrader</title></Head>
      {intro ? <Intro onFinish={finish} /> : !owner ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.entry}>
          <View style={styles.shell}>
            <View style={[styles.brand, styles.entryBrand]} accessible accessibilityLabel="NecTrader"><Mark size={60} /><Text style={styles.wordmark}>ec<Text style={styles.accent}>Trader</Text></Text></View>
            <Button title={connecting ? 'Connecting…' : 'Connect Wallet'} primary disabled={connecting} onPress={() => void connect()} />
            {notice ? <Text accessibilityLiveRegion="polite" style={styles.muted}>{notice}</Text> : null}
          </View>
        </ScrollView>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.dashboard}>
          <View style={styles.shell}>
            <View style={styles.header}>
              <View style={styles.brand} accessible accessibilityLabel="NecTrader"><Mark size={34} /><Text style={styles.headerMark}>ec<Text style={styles.accent}>Trader</Text></Text></View>
              <View style={styles.headerIcons}>
                <Pressable accessibilityRole="button" accessibilityLabel="Refresh wallet and radar" style={styles.iconButton}
                  onPress={() => setRefresh(value => value + 1)}>
                  <RefreshCw size={18} color={colors.text} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Leave wallet" style={styles.iconButton}
                  onPress={() => void leaveWallet()}>
                  <LogOut size={18} color={colors.text} />
                </Pressable>
              </View>
            </View>
            <View accessibilityRole="tablist" style={styles.tabs}>
              {sections.map(item => (
                <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: section === item }}
                  style={[styles.tab, section === item && styles.activeTab]} onPress={() => setSection(item)}>
                  <Text style={[styles.buttonText, section === item && styles.accent]}>{item}{item === 'Alerts' && radar.unread ? ' ' + radar.unread : ''}</Text>
                </Pressable>
              ))}
            </View>
            {section === 'Wallet' ? <>
              <View style={styles.balanceCard}>
                <View style={styles.between}>
                  <View style={styles.row}><WalletCards size={16} color={colors.primary} /><Text style={styles.label}>SOL balance</Text></View>
                  <Text style={styles.tag}>Solana mainnet</Text>
                </View>
                <Text style={styles.balance}>{sol ? units(sol.balance) + ' SOL' : holdings?.rows && !holdings.partial ? '0 SOL' : '—'}</Text>
                <Text style={styles.muted}>{shortAddress(owner)}</Text>
                <View style={styles.actions}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Buy tokens" style={[styles.action, styles.primary]} onPress={() => setTrade({ asset: solAsset, side: 'buy' })}>
                    <ArrowDownLeft size={17} color={colors.bg} /><Text style={[styles.actionText, styles.primaryText]}>Buy</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Sell tokens" style={styles.action} onPress={() => setTrade({ asset: sol ?? assets[0] ?? solAsset, side: 'sell' })}>
                    <ArrowUpRight size={17} color={colors.text} /><Text style={styles.actionText}>Sell</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.action} onPress={() => setTransfer('receive')}>
                    <ArrowDownToLine size={17} color={colors.text} /><Text style={styles.actionText}>Receive</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.action} onPress={() => setTransfer('send')}>
                    <ArrowUpFromLine size={17} color={colors.text} /><Text style={styles.actionText}>Send</Text>
                  </Pressable>
                </View>
              </View>
              <View style={styles.radar}>
                <View style={styles.between}>
                  <View style={styles.row}><Radar size={16} color={colors.primary} /><Text accessibilityRole="header" style={styles.sectionTitle}>Featured</Text></View>
                  <Pressable accessibilityRole="link" accessibilityLabel="Open Migration Radar in NecFlow" hitSlop={10}
                    style={styles.smallAction} onPress={() => open(origin + '/app/migration-radar')}>
                    <ExternalLink size={15} color={colors.primary} />
                  </Pressable>
                </View>
                <Text style={styles.mini}>Top 10 trending pools from NecFlow’s Migration Radar</Text>
                {radar.pools?.length ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.radarStrip}>
                    {radar.pools.map((pool, index) => (
                      <Pressable key={pool.id} accessibilityRole="button" accessibilityLabel={'Open brief for ' + pool.name + ', rank ' + (index + 1)}
                        style={styles.radarToken} onPress={() => setFeatured(pool)}>
                        <TokenMark symbol={pool.token.symbol} logo={pool.token.logo} />
                        <View><Text style={styles.symbol}>#{index + 1} {pool.token.symbol}</Text>
                          {typeof pool.volume !== 'number' ? null : <Text style={styles.mini}>{compactUsd.format(pool.volume)} vol</Text>}
                        </View>
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : <Text style={styles.muted}>{radar.error ?? (radar.pools ? 'No trending pools in the feed.' : 'Loading trending pools…')}</Text>}
                {radar.error && radar.pools?.length ? <Text style={styles.mini}>Showing the last available rankings.</Text> : null}
              </View>
              <View style={styles.between}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>Assets</Text>
                <Text style={styles.mini}>{assets.length ? assets.length + ' tokens' : ''}</Text>
              </View>
              <View style={styles.assets}>
                {assets.map(asset => (
                  <Pressable key={asset.mint} accessibilityRole="button" accessibilityLabel={'Buy or sell ' + asset.symbol}
                    style={({ pressed }) => [styles.assetRow, pressed && styles.dim]} onPress={() => setTrade({ asset, side: 'buy' })}>
                    <TokenMark symbol={asset.symbol} />
                    <View style={styles.assetName}><Text style={styles.symbol}>{asset.symbol}</Text><Text style={styles.mini} numberOfLines={1}>{asset.name}</Text></View>
                    <View style={styles.amounts}><Text style={styles.symbol}>{units(asset.balance)}</Text>
                      {asset.price === undefined ? null : <Text style={styles.mini}>{usd.format(asset.price * Number(asset.balance))}</Text>}
                    </View>
                    <ChevronRight size={17} color={colors.muted} />
                  </Pressable>
                ))}
                {(!assets.length || holdings?.partial || holdings?.error) && <Text style={styles.assetState}>{holdings?.error ?? (holdings?.partial ? 'Some token balances are unavailable.' :
                  holdings?.rows ? 'This wallet holds no tokens.' : 'Loading balances…')}</Text>}
              </View>
            </> : section === 'Alerts' ? (
              <View style={styles.radar}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>Migration alerts</Text>
                <Text style={styles.muted}>See which pools enter the top ten or climb at least three places in NecFlow’s Radar.</Text>
                {radar.error && <Text accessibilityLiveRegion="polite" style={styles.muted}>{radar.error}</Text>}
                {radar.alerts.length ? (
                  <View style={styles.assets}>
                    {radar.alerts.map(alert => (
                      <Pressable key={alert.id} accessibilityRole="link" style={styles.assetRow}
                        onPress={() => open(origin + '/app/migration-index?token=' + encodeURIComponent(alert.token))}>
                        <TokenMark symbol={alert.symbol} />
                        <View style={styles.assetName}>
                          <Text style={styles.symbol}>{alert.pool}</Text>
                          <Text style={styles.mini}>{alert.from === null ? 'Entered at #' + alert.rank : 'Rose from #' + alert.from + ' to #' + alert.rank}</Text>
                          <Text style={styles.mini}>{new Date(alert.at).toLocaleString()}</Text>
                        </View>
                        <ChevronRight size={17} color={colors.muted} />
                      </Pressable>
                    ))}
                  </View>
                ) : <Text style={styles.empty}>{radar.pools ? 'No new rank changes yet.' : 'Alerts appear after Radar loads.'}</Text>}
              </View>
            ) : (
              <View style={styles.balanceCard}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>Perpetuals</Text>
                <Text style={styles.muted}>Perpetual futures trading is planned for this space.</Text>
              </View>
            )}
            {notice ? <Text style={styles.muted}>{notice}</Text> : null}
          </View>
        </ScrollView>
      )}
      {owner && featured && (
        <FeaturedBrief key={featured.id} pool={featured} onClose={() => setFeatured(undefined)}
          onIndex={() => open(origin + '/app/migration-index?token=' + encodeURIComponent(featured.token.id))}
          onTrade={() => { setTrade({ asset: fromPool(featured), side: 'buy' }); setFeatured(undefined); }} />
      )}
      {owner && trade && (
        <Trade key={trade.asset.mint + trade.side} asset={trade.asset} assets={assets}
          featured={(radar.pools ?? []).map(fromPool).filter(asset => validAddress(asset.mint))} owner={owner} initialSide={trade.side}
          onClose={() => setTrade(undefined)} onSettled={() => setRefresh(value => value + 1)} />
      )}
      {owner && transfer && (
        <WalletTransfer key={transfer} mode={transfer} owner={owner} onClose={() => setTransfer(undefined)}
          onSent={() => setRefresh(value => value + 1)} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: colors.bg },
  shell: { width: '100%', maxWidth: 505, gap: 16 },
  dashboard: { paddingHorizontal: 17, paddingTop: 10, paddingBottom: 22, alignItems: 'center' },
  entry: { flexGrow: 1, justifyContent: 'center', padding: 23, alignItems: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  entryBrand: { justifyContent: 'center', paddingBottom: 18 },
  wordmark: { color: colors.text, fontFamily: display, fontSize: 35, letterSpacing: -1.8 },
  headerMark: { color: colors.text, fontFamily: display, fontSize: 22, letterSpacing: -1 },
  accent: { color: colors.primary },
  muted: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19 },
  button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.raised, borderColor: colors.line, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10 },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  buttonText: { color: colors.text, fontFamily: strong, fontSize: 14 },
  primaryText: { color: colors.bg },
  dim: { opacity: 0.62 },
  smallAction: { minWidth: 38, minHeight: 38, alignItems: 'center', justifyContent: 'center' },
  header: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerIcons: { flexDirection: 'row', gap: 5 },
  tabs: { flexDirection: 'row', padding: 3, gap: 3, backgroundColor: colors.panel, borderRadius: 10, borderWidth: 1, borderColor: colors.line },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 7 },
  activeTab: { backgroundColor: colors.raised },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel, borderRadius: 10, borderWidth: 1, borderColor: colors.line },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  balanceCard: { padding: 15, borderRadius: 15, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, gap: 6 },
  label: { color: colors.muted, fontFamily: strong, fontSize: 13 },
  tag: { color: colors.primary, fontFamily: strong, fontSize: 11, paddingVertical: 4, paddingHorizontal: 7, borderRadius: 7, backgroundColor: colors.raised },
  balance: { color: colors.text, fontFamily: display, fontVariant: ['tabular-nums'], fontSize: 39, letterSpacing: -1.4 },
  actions: { flexDirection: 'row', gap: 5, marginTop: 9 },
  action: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 53, paddingVertical: 5, backgroundColor: colors.raised, borderRadius: 9, borderWidth: 1, borderColor: colors.line },
  actionText: { color: colors.text, fontFamily: strong, fontSize: 11, textAlign: 'center' },
  radar: { gap: 6 },
  sectionTitle: { color: colors.text, fontFamily: display, fontSize: 19 },
  radarStrip: { gap: 7, paddingRight: 3, paddingBottom: 1 },
  radarToken: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 8, paddingVertical: 5, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 9 },
  tokenMark: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tokenImage: { width: '100%', height: '100%' },
  monogram: { color: colors.primary, fontFamily: strong, fontSize: 11 },
  symbol: { color: colors.text, fontFamily: strong, fontSize: 14, fontVariant: ['tabular-nums'] },
  mini: { color: colors.muted, fontFamily: body, fontSize: 11, lineHeight: 16, fontVariant: ['tabular-nums'] },
  assets: { borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  assetRow: { minHeight: 58, paddingHorizontal: 10, flexDirection: 'row', gap: 9, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  assetName: { flex: 1, minWidth: 0, gap: 3 },
  amounts: { alignItems: 'flex-end', gap: 3 },
  assetState: { color: colors.muted, fontFamily: body, fontSize: 13, padding: 10 },
  empty: { padding: 12, borderRadius: 10, borderColor: colors.line, borderWidth: 1, color: colors.muted, fontFamily: body, fontSize: 13 },
});
