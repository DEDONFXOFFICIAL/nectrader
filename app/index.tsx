import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import { useFonts } from 'expo-font';
import Head from 'expo-router/head';
import ArrowDownLeft from 'lucide-react-native/icons/arrow-down-left';
import ArrowDownToLine from 'lucide-react-native/icons/arrow-down-to-line';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right';
import ArrowUpFromLine from 'lucide-react-native/icons/arrow-up-from-line';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ExternalLink from 'lucide-react-native/icons/external-link';
import LogOut from 'lucide-react-native/icons/log-out';
import Radar from 'lucide-react-native/icons/radar';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import WalletCards from 'lucide-react-native/icons/wallet-cards';
import { useCallback, useEffect, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { compactUsd, getHoldings, origin, previewAssets, shortAddress, solMint, tokenIcon, units, usd, validAddress, type Asset, type Side, type Wallet } from '../src/data';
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
  const [wallet, setWallet] = useState<Wallet>();
  const [importing, setImporting] = useState(false);
  const [address, setAddress] = useState('');
  const [notice, setNotice] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [holds, setHolds] = useState<{ owner: string; rows?: Asset[]; partial?: boolean; error?: string }>();
  const [section, setSection] = useState<(typeof sections)[number]>('Wallet');
  const [transfer, setTransfer] = useState<TransferMode>();
  const [trade, setTrade] = useState<{ asset: Asset; side: Side }>();
  const finish = useCallback(() => setIntro(false), []);
  const preview = wallet?.kind === 'preview';
  const owner = wallet && wallet.kind !== 'preview' ? wallet.address : undefined;
  const holdings = holds?.owner === owner ? holds : undefined;
  const assets = preview ? previewAssets : holdings?.rows ?? [];
  const sol = assets.find(asset => asset.mint === solMint);
  const radar = useRadar(Boolean(wallet) && !intro, refresh);
  const { markRead } = radar;

  useEffect(() => {
    let active = true;
    void restoreWallet().then(saved => {
      if (active && saved) setWallet(current => current ?? { kind: 'seeker', address: saved });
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
    if (connecting) return;
    setConnecting(true);
    setNotice('');
    try {
      const connected = await connectWallet();
      setWallet({ kind: 'seeker', address: connected });
    } catch (error) {
      if ((error as { code?: string }).code !== 'cancelled') {
        setNotice(Platform.OS === 'android' ? 'Open NecTrader on a Seeker with its wallet set up.' :
          'Use the Android development build to connect your Seeker wallet.');
      }
    } finally {
      setConnecting(false);
    }
  }

  async function leaveWallet() {
    if (wallet?.kind === 'seeker') {
      try {
        await disconnectWallet();
      } catch {
        setNotice('Could not disconnect the Seeker wallet. Try again.');
        return;
      }
    }
    setWallet(undefined);
    setSection('Wallet');
    setHolds(undefined);
    setNotice('');
    setImporting(false);
  }

  if (!fontsReady && !fontError) return <View style={styles.background} />;

  return (
    <SafeAreaView style={styles.background}>
      <Head><title>NecTrader</title></Head>
      {intro ? <Intro onFinish={finish} /> : !wallet ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.entry}>
          <View style={styles.shell}>
            {importing ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Back to wallet setup" style={styles.smallAction}
                onPress={() => { setImporting(false); setNotice(''); }}>
                <ArrowLeft size={21} color={colors.text} />
              </Pressable>
            ) : null}
            <View style={styles.brand} accessible accessibilityLabel="NecTrader"><Mark size={60} /><Text style={styles.wordmark}>ec<Text style={styles.accent}>Trader</Text></Text></View>
            <View style={styles.entryCopy}>
              <Text accessibilityRole="header" style={styles.entryTitle}>{importing ? 'Import wallet' : 'Your Solana wallet companion'}</Text>
              <Text style={styles.muted}>{importing ? 'Enter a public Solana address to view its token balances.' :
                'See your assets, check the Migration Radar, and review a buy or sell.'}</Text>
            </View>
            <View style={styles.entryActions}>
              {importing ? (
                <>
                  <TextInput accessibilityLabel="Public Solana address" placeholder="Public Solana address"
                    placeholderTextColor={colors.muted} value={address} onChangeText={setAddress}
                    autoCapitalize="none" autoCorrect={false} maxLength={44} style={styles.input} />
                  <Button title="Open wallet view" primary disabled={!validAddress(address.trim())} onPress={() => {
                    const ownerAddress = address.trim();
                    if (!validAddress(ownerAddress)) return;
                    setWallet({ kind: 'watch', address: ownerAddress });
                    setAddress('');
                  }} />
                </>
              ) : (
                <>
                  <Button title="Create wallet preview" primary disabled={connecting}
                    onPress={() => { setWallet({ kind: 'preview' }); setNotice(''); }} />
                  <Button title="Import wallet" disabled={connecting}
                    onPress={() => { setImporting(true); setNotice(''); }} />
                  <Button title={connecting ? 'Connecting…' : 'Connect Seeker wallet'}
                    disabled={connecting} onPress={() => void connect()} />
                </>
              )}
            </View>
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
                  <View style={styles.row}><WalletCards size={16} color={colors.primary} /><Text style={styles.label}>{preview ? 'Portfolio balance' : 'SOL balance'}</Text></View>
                  <Text style={styles.tag}>{preview ? 'Preview' : wallet.kind === 'watch' ? 'View only' : 'Seeker'}</Text>
                </View>
                <Text style={styles.balance}>{preview ? usd.format(assets.reduce((sum, item) => sum + Number(item.balance) * (item.price ?? 0), 0)) :
                  sol ? units(sol.balance) + ' SOL' : holdings?.rows && !holdings.partial ? '0 SOL' : '—'}</Text>
                <Text style={styles.muted}>{preview ? 'Sample balances' : owner ? shortAddress(owner) : 'Solana mainnet'}</Text>
                <View style={styles.actions}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Buy tokens" style={[styles.action, styles.primary]} onPress={() => setTrade({ asset: sol ?? previewAssets[0], side: 'buy' })}>
                    <ArrowDownLeft size={18} color={colors.bg} /><Text style={[styles.buttonText, styles.primaryText]}>Buy</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Sell tokens" style={styles.action} onPress={() => setTrade({ asset: sol ?? assets[0] ?? previewAssets[0], side: 'sell' })}>
                    <ArrowUpRight size={18} color={colors.text} /><Text style={styles.buttonText}>Sell</Text>
                  </Pressable>
                </View>
                <View style={styles.actions}>
                  <Pressable accessibilityRole="button" style={styles.action} onPress={() => setTransfer('send')}>
                    <ArrowUpFromLine size={17} color={colors.text} /><Text style={styles.buttonText}>Send</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.action} onPress={() => setTransfer('receive')}>
                    <ArrowDownToLine size={17} color={colors.text} /><Text style={styles.buttonText}>Receive</Text>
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
                    {radar.pools.map(({ id, name, token, volume }, index) => (
                      <Pressable key={id} accessibilityRole="link" accessibilityLabel={'Rank ' + (index + 1) + ', ' + name + ' in NecFlow'}
                        style={styles.radarToken} onPress={() => open(origin + '/app/overview?token=' + encodeURIComponent(token.id))}>
                        <TokenMark symbol={token.symbol} logo={token.logo} />
                        <View><Text style={styles.symbol}>#{index + 1} {token.symbol}</Text>
                          {volume === null ? null : <Text style={styles.mini}>{compactUsd.format(volume)} vol</Text>}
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
                {!preview && <Text style={styles.assetState}>{holdings?.error ?? (holdings?.partial ? 'Some token balances are unavailable.' :
                  holdings?.rows ? (assets.length ? '' : 'This wallet has no positive balances.') : 'Loading balances…')}</Text>}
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
                        onPress={() => open(origin + '/app/overview?token=' + encodeURIComponent(alert.token))}>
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
      {wallet && trade && (
        <Trade key={trade.asset.mint + trade.side} asset={trade.asset} wallet={wallet} initialSide={trade.side}
          onClose={() => setTrade(undefined)} />
      )}
      {wallet && transfer && (
        <WalletTransfer key={transfer} mode={transfer} wallet={wallet} onClose={() => setTransfer(undefined)}
          onConnect={() => { setTransfer(undefined); void connect(); }} onSent={() => setRefresh(value => value + 1)} />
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
  wordmark: { color: colors.text, fontFamily: display, fontSize: 35, letterSpacing: -1.8 },
  headerMark: { color: colors.text, fontFamily: display, fontSize: 22, letterSpacing: -1 },
  accent: { color: colors.primary },
  entryCopy: { gap: 8, paddingVertical: 10 },
  entryTitle: { color: colors.text, fontFamily: display, letterSpacing: -1.3, fontSize: 34, lineHeight: 37 },
  muted: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19 },
  entryActions: { gap: 9 },
  button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.raised, borderColor: colors.line, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10 },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  buttonText: { color: colors.text, fontFamily: strong, fontSize: 14 },
  primaryText: { color: colors.bg },
  dim: { opacity: 0.62 },
  input: { minHeight: 49, borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, color: colors.text, fontFamily: body, fontSize: 16 },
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
  actions: { flexDirection: 'row', gap: 8, marginTop: 7 },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 45, backgroundColor: colors.raised, borderRadius: 9, borderWidth: 1, borderColor: colors.line },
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
