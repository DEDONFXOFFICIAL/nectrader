import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import { useFonts } from 'expo-font';
import { useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import ArrowDownLeft from 'lucide-react-native/icons/arrow-down-left';
import ArrowDownToLine from 'lucide-react-native/icons/arrow-down-to-line';
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right';
import ArrowUpFromLine from 'lucide-react-native/icons/arrow-up-from-line';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import LogOut from 'lucide-react-native/icons/log-out';
import Bell from 'lucide-react-native/icons/bell';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import ScanQrCode from 'lucide-react-native/icons/scan-qr-code';
import WalletCards from 'lucide-react-native/icons/wallet-cards';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmSwap, findToken, getHoldings, shortAddress, solAsset, solMint, tokenIcon, units, usd, usdcMint, validAddress, withinBalance, type Asset, type Side } from '../src/data';
import { useDecisionReplay } from '../src/decision-replay';
import { ExitPlanPanel } from '../src/exit-plan-panel';
import { useExitPlans } from '../src/exit-plans';
import type { HoldingAction } from '../src/holding-destinations';
import { Intro, Mark } from '../src/intro';
import { MigrationPicker, type PickerToken } from '../src/migration-picker';
import { PositionBrief } from '../src/position';
import { QrScanner } from '../src/qr-scanner';
import { addNote, useInbox, type Note } from '../src/inbox';
import { clearPendingSwap, readPendingSwaps } from '../src/pending-swap';
import { InboxSheet } from '../src/inbox-sheet';
import { NecAIChat } from '../src/nec-ai-chat';
import { allowNotifications } from '../src/notify';
import { readScan } from '../src/scan';
import { connectWallet, disconnectWallet, restoreWallet, walletProblem } from '../src/seeker';
import { startBackgroundChecks, useWatches } from '../src/watch';
import { WatchList } from '../src/watch-list';
import { body, colors, display, strong } from '../src/theme';
import { Trade } from '../src/trade';
import { WalletTransfer, type TransferMode } from '../src/transfer';
import { ResearchAttribution } from '../src/research-panels';

// Migrate leads: following observed sellers is NecTrader's core action. It also works without a wallet.
const sections = ['Migrate', 'Wallet', 'Nec AI', 'Exit plans'] as const;
// Balances refresh on their own while the app is open.
const refreshEvery = 30_000;

function TokenMark({ asset }: { asset: Asset }) {
  const image = tokenIcon(asset.mint, asset.logo);
  return (
    <View style={styles.tokenMark} accessible={false}>
      {image && <Image source={image} style={styles.tokenImage} />}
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
  const [pulling, setPulling] = useState(false);
  const [inboxOpen, setInboxOpen] = useState<{ opened?: string }>();
  const [banner, setBanner] = useState<{ text: string; signature: string }>();
  const inbox = useInbox();
  const [holds, setHolds] = useState<{ owner: string; rows?: Asset[]; partial?: boolean; error?: string }>();
  const [section, setSection] = useState<(typeof sections)[number]>('Migrate');
  const [guest, setGuest] = useState(false);
  const [migrateMint, setMigrateMint] = useState<string>();
  const [transfer, setTransfer] = useState<TransferMode>();
  const [trade, setTrade] = useState<{ asset: Asset; side: Side; holdingAction?: HoldingAction; presetAmount?: string; decisionId?: string;
    exitPlan?: boolean; destination?: PickerToken; payWith?: string }>();
  const [position, setPosition] = useState<Asset>();
  const [planMint, setPlanMint] = useState<string>();
  const finish = useCallback(() => setIntro(false), []);
  const holdings = holds?.owner === owner ? holds : undefined;
  const assets = holdings?.rows ?? [];
  const sol = assets.find(asset => asset.mint === solMint);
  const exitPlans = useExitPlans(owner);
  const replay = useDecisionReplay(owner, assets, !intro);
  const tabs = owner ? sections : (['Migrate'] as const);

  // A NecFlow follow code (scanned in the app, or opened as nektrader://follow?from=&to=) shows that token's community,
  // then follows into the destination once a wallet is connected.
  const link = useLocalSearchParams<{ from?: string; to?: string; watch?: string }>();
  const openWatched = useRef<(mint: string) => void>(() => {});
  const watchlist = useWatches(mint => openWatched.current(mint), id => setInboxOpen({ opened: id + ':' + Date.now() }));
  const [watchMessage, setWatchMessage] = useState('');
  // A NecFlow watch code: save the community on this phone and show it.
  const startWatch = useCallback((from: string, to?: string) => {
    setGuest(true);
    setSection('Migrate');
    setPosition(undefined);
    setTrade(undefined);
    setMigrateMint(from);
    setWatchMessage('');
    const controller = new AbortController();
    void findToken(from, controller.signal)
      .then(async token => {
        const target = to ? await findToken(to, controller.signal).catch(() => undefined) : undefined;
        setWatchMessage(await watchlist.add(token, target && { mint: target.mint, symbol: target.symbol }));
      })
      .catch(() => setWatchMessage('The token from that QR code could not be found.'));
  }, [watchlist.add]);
  const [pendingFollow, setPendingFollow] = useState<{ from?: string; to: Asset }>();
  const [scanning, setScanning] = useState(false);
  const lookup = useRef<AbortController | null>(null);
  const startFollow = useCallback((from?: string, to?: string) => {
    lookup.current?.abort();
    lookup.current = null;
    if (!from && !to) return;
    setGuest(true);
    setSection('Migrate');
    setPosition(undefined);
    setTrade(undefined);
    setNotice('');
    if (from) setMigrateMint(from);
    if (!to) return;
    const controller = new AbortController();
    lookup.current = controller;
    void findToken(to, controller.signal).then(token => { if (!controller.signal.aborted) setPendingFollow({ from, to: token }); })
      .catch(() => { if (!controller.signal.aborted) setNotice('The token from that QR code could not be found.'); });
  }, []);
  useEffect(() => {
    const from = typeof link.from === 'string' && validAddress(link.from) ? link.from : undefined;
    const to = typeof link.to === 'string' && validAddress(link.to) ? link.to : undefined;
    if (link.watch === '1' && (from ?? to)) { startWatch((from ?? to)!, from ? to : undefined); return; }
    startFollow(from, to);
    return () => lookup.current?.abort();
  }, [link.from, link.to, link.watch, startFollow, startWatch]);
  function scanned(data: string) {
    const target = readScan(data);
    if (!target) return 'This is not a NecFlow follow code or a Solana token address.';
    setScanning(false);
    if (target.kind === 'watch') startWatch(target.from, target.to);
    else if (target.kind === 'follow') startFollow(target.from, target.to);
    // A token code opens the swap into that token.
    else startFollow(undefined, target.mint);
  }
  useEffect(() => {
    if (!pendingFollow) return;
    if (!owner) { void connect(); return; }
    if (!holdings) return;
    const { from, to } = pendingFollow;
    setPendingFollow(undefined);
    // Without balances the sheet would show nothing to pay with; say so instead of opening it empty.
    if (!holdings.rows) { setNotice((holdings.error ?? 'Could not load this wallet’s balances.') + ' Pull down to refresh, then follow again.'); return; }
    const held = Boolean(from) && assets.some(asset => asset.mint === from && Number(asset.balance) > 0);
    setTrade({ asset: to, side: 'buy', destination: to, payWith: held ? from : undefined });
    // connect and assets change every render; the follow only waits on the wallet and its balances.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFollow, owner, holdings]);

  function openPicker(mint: string) {
    setMigrateMint(mint);
    setSection('Migrate');
    setPosition(undefined);
  }
  openWatched.current = mint => {
    if (!owner) setGuest(true);
    setTrade(undefined);
    openPicker(mint);
  };

  // Held token: swap it straight into the destination. Not held: buy the destination with SOL.
  // Migrate into the chosen destination, paying with the token being read if held, otherwise SOL; any holding can be picked instead.
  function quoteMigration(source: PickerToken, destination: PickerToken) {
    const held = assets.some(asset => asset.mint === source.mint && Number(asset.balance) > 0);
    setTrade({ asset: { ...destination, balance: '0' }, side: 'buy', destination, payWith: held ? source.mint : undefined });
  }

  // Rotation alerts from watched holdings go to the inbox (and the phone) with their full brief.
  const newAlerts = replay.decisions.filter(item => item.status === 'new');
  useEffect(() => {
    for (const item of newAlerts) {
      const now = Math.round(item.pressure.currentSellShare), before = Math.round(item.pressure.priorSellShare);
      void addNote({
        id: 'alert:' + item.id, kind: 'alert', mint: item.mint, at: item.pressure.at,
        title: `Rotation alert · ${item.symbol}`,
        body: `Sells rose to ${now}% of ${item.symbol} trading in the last 15 minutes, from ${before}%.`,
        detail: `In ${item.pressure.poolName}, sells made up ${now}% of traded USD over the last 15 minutes (${item.pressure.currentTrades} trades), up from ${before}% in the 45 minutes before (${item.pressure.priorTrades} trades). `
          + `Members may be leaving ${item.symbol}. See where the community is going before deciding anything.`,
      });
    }
    // Only new alert ids matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newAlerts.map(item => item.id).join(',')]);

  // After a wallet connects: ask once for notifications and start the background checks.
  useEffect(() => {
    if (!owner) return;
    void allowNotifications().then(() => startBackgroundChecks()).catch(() => {});
  }, [owner]);

  // Balances refresh every 30 seconds while the app is open, and when it comes back to the front.
  useEffect(() => {
    if (!owner) return;
    const tick = () => { if (AppState.currentState === 'active') setRefresh(value => value + 1); };
    const timer = setInterval(tick, refreshEvery);
    const state = AppState.addEventListener('change', next => { if (next === 'active') tick(); });
    return () => { clearInterval(timer); state.remove(); };
  }, [owner]);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(undefined), 9_000);
    return () => clearTimeout(timer);
  }, [banner]);

  useEffect(() => {
    let active = true;
    void restoreWallet().then(saved => {
      if (active && !connection.current && saved && validAddress(saved)) setOwner(current => current ?? saved);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    void getHoldings(owner, controller.signal).then(result => {
      if (!controller.signal.aborted) setHolds({ owner, ...result });
    }).catch(() => {
      // A failed background refresh keeps the balances already shown.
      if (!controller.signal.aborted) setHolds(current => current?.owner === owner && current.rows ? current : { owner, error: 'Could not load this wallet’s balances.' });
    }).finally(() => { if (!controller.signal.aborted) setPulling(false); });
    return () => controller.abort();
  }, [owner, refresh]);

  // What a confirmed swap leaves behind: the entry price for exit plans, the banner and the inbox receipt.
  // Each write is keyed by the transaction, so a swap recovered after a restart is never counted twice.
  async function swapConfirmed(receipt: { signature: string; mint: string; amount: string; side: Side; paySymbol: string;
    fill?: { mint: string; amount: string }; entryPrice?: number; receive?: { mint: string; symbol: string } }, plan?: Promise<unknown>) {
    const writes: Promise<unknown>[] = plan ? [plan] : [];
    if (receipt.fill && receipt.entryPrice && receipt.fill.mint !== solMint && receipt.fill.mint !== usdcMint)
      writes.push(exitPlans.recordEntry(receipt.fill.mint, receipt.fill.amount, receipt.entryPrice, receipt.signature));
    // Selling a token shrinks its tracked position, so a later buy starts a fresh entry.
    if (receipt.mint !== solMint && receipt.mint !== usdcMint) writes.push(exitPlans.reduceEntry(receipt.mint, receipt.amount, receipt.signature));
    const got = receipt.fill ? `${units(receipt.fill.amount)} ${receipt.receive?.symbol ?? ''}`.trim() : receipt.receive?.symbol ?? 'the new token';
    const text = `Swapped ${units(receipt.amount)} ${receipt.paySymbol} for ${got}.`;
    setBanner({ text, signature: receipt.signature });
    writes.push(addNote({ id: 'swap:' + receipt.signature, kind: 'swap', signature: receipt.signature, title: 'Swap confirmed', body: text,
      detail: `${text} Solana confirmed the transaction, so the tokens are in your wallet now.`
        + (receipt.entryPrice && receipt.fill ? ` You paid about $${receipt.entryPrice.toPrecision(4)} per ${receipt.receive?.symbol ?? 'token'}; exit plans measure from this price.` : '') }, true, true));
    setRefresh(value => value + 1);
    // The pending row stays until the entry is saved, so a failed write is tried again on the next launch.
    await Promise.all(writes);
    await clearPendingSwap(receipt.signature);
  }

  // A swap still confirming when the app closed is confirmed now.
  useEffect(() => {
    if (!owner) return;
    let active = true;
    void readPendingSwaps().then(async rows => {
      for (const row of rows.filter(item => item.owner === owner)) {
        const result = await confirmSwap(row.signature, row.order, 20_000);
        if (!active) return;
        try {
          if (result.status === 'complete') {
            if (row.plan && row.side === 'sell') await exitPlans.recordExecution(row.mint, row.signature);
            await swapConfirmed({ ...row, fill: result.fill, entryPrice: result.entryPrice });
          } else if (result.status === 'failed') await clearPendingSwap(row.signature);
        } catch {
          // Kept for the next launch.
        }
      }
    });
    return () => { active = false; };
    // swapConfirmed reads current state; this runs once per wallet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner]);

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
          walletProblem(error) + ' Tap Connect wallet to try again.');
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
    setGuest(false);
    setSection('Migrate');
    setHolds(undefined);
    setPlanMint(undefined);
    setNotice('');
  }

  if (!fontsReady && !fontError) return <View style={styles.background} />;

  return (
    <SafeAreaView style={styles.background}>
      <Head><title>NecTrader</title></Head>
      {intro ? <Intro onFinish={finish} /> : !owner && !guest ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.entry}>
          <View style={styles.shell}>
            <View style={[styles.brand, styles.entryBrand]} accessible accessibilityLabel="NecTrader"><Mark size={60} /><Text style={styles.wordmark}>ec<Text style={styles.accent}>Trader</Text></Text></View>
            <Text style={styles.tagline}>Follow the community.</Text>
            <Button title="Explore without a wallet" primary onPress={() => setGuest(true)} />
            <Button title={connecting ? 'Connecting…' : 'Connect wallet'} disabled={connecting} onPress={() => void connect()} />
            <Text style={[styles.mini, styles.center]}>Research without a wallet. Connect only to follow.</Text>
            {notice ? <Text accessibilityLiveRegion="polite" style={styles.muted}>{notice}</Text> : null}
          </View>
        </ScrollView>
      ) : (
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.dashboard}
          refreshControl={owner ? <RefreshControl refreshing={pulling} tintColor={colors.primary} colors={[colors.primary]} progressBackgroundColor={colors.panel}
            onRefresh={() => { setPulling(true); setRefresh(value => value + 1); }} /> : undefined}>
          <View style={styles.shell}>
            <View style={styles.header}>
              <View style={styles.brand} accessible accessibilityLabel="NecTrader"><Mark size={34} /><Text style={styles.headerMark}>ec<Text style={styles.accent}>Trader</Text></Text></View>
              {!owner ? <View style={styles.headerIcons}>
                <Pressable accessibilityRole="button" disabled={connecting} onPress={() => void connect()} style={[styles.button, styles.primary]}>
                  <Text style={[styles.buttonText, styles.primaryText]}>{connecting ? 'Connecting…' : 'Connect wallet'}</Text>
                </Pressable>
              </View> : <View style={styles.headerIcons}>
                <Pressable accessibilityRole="button" accessibilityLabel="Scan a NecFlow QR code" style={styles.iconButton} onPress={() => setScanning(true)}>
                  <ScanQrCode size={18} color={colors.text} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={inbox.unread ? `Notifications, ${inbox.unread} unread` : 'Notifications'}
                  style={styles.iconButton} onPress={() => setInboxOpen({})}>
                  <Bell size={18} color={colors.text} />
                  {inbox.unread > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{inbox.unread > 9 ? '9+' : inbox.unread}</Text></View>}
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Leave wallet" style={styles.iconButton}
                  onPress={() => void leaveWallet()}>
                  <LogOut size={18} color={colors.text} />
                </Pressable>
              </View>}
            </View>
            {banner && <Pressable accessibilityRole="button" accessibilityLiveRegion="polite" style={styles.banner} onPress={() => setBanner(undefined)}>
              <CircleCheck size={19} color={colors.green} />
              <View style={styles.grow}><Text style={styles.bannerTitle}>{banner.text}</Text>
                <Text style={styles.mini}>Confirmed on Solana</Text></View>
            </Pressable>}
            {tabs.length > 1 && <View accessibilityRole="tablist" style={styles.tabs}>
              {tabs.map(item => (
                <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: section === item }}
                  style={[styles.tab, section === item && styles.activeTab]} onPress={() => setSection(item)}>
                  <Text style={[styles.buttonText, section === item && styles.accent]}>
                    {item}
                  </Text>
                </Pressable>
              ))}
            </View>}
            {(section === 'Migrate' || !owner) && <WatchList watches={watchlist.watches} message={watchMessage}
              onOpen={mint => openWatched.current(mint)} onRemove={mint => { setWatchMessage(''); void watchlist.remove(mint); }} />}
            {section === 'Migrate' || !owner ? (
              <MigrationPicker holdings={assets} mint={migrateMint} onMint={setMigrateMint} connected={Boolean(owner)}
                onConnect={() => void connect()} onQuote={quoteMigration} />
            ) : section === 'Wallet' ? <>
              <View style={styles.balanceCard}>
                <View style={styles.between}>
                  <View style={styles.row}><WalletCards size={16} color={colors.primary} /><Text style={styles.label}>SOL balance</Text></View>
                  <Text style={styles.tag}>Solana mainnet</Text>
                </View>
                <Text style={styles.balance}>{sol ? units(sol.balance) + ' SOL' : holdings?.rows && !holdings.partial ? '0 SOL' : '—'}</Text>
                <Text style={styles.muted}>{shortAddress(owner)}</Text>
                <Text style={styles.mini}>Connected through Solana Mobile Wallet Adapter. Your wallet signs every swap and transfer on this device; NecTrader never holds your keys.</Text>
                <View style={styles.actions}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Follow into a token" style={[styles.action, styles.primary]} onPress={() => setTrade({ asset: solAsset, side: 'buy' })}>
                    <ArrowDownLeft size={17} color={colors.bg} /><Text style={[styles.actionText, styles.primaryText]}>Follow</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Exit a token" style={styles.action} onPress={() => setTrade({ asset: sol ?? assets[0] ?? solAsset, side: 'sell' })}>
                    <ArrowUpRight size={17} color={colors.text} /><Text style={styles.actionText}>Exit</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.action} onPress={() => setTransfer('receive')}>
                    <ArrowDownToLine size={17} color={colors.text} /><Text style={styles.actionText}>Receive</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.action} onPress={() => setTransfer('send')}>
                    <ArrowUpFromLine size={17} color={colors.text} /><Text style={styles.actionText}>Send</Text>
                  </Pressable>
                </View>
              </View>
              <View style={styles.between}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>Your holdings</Text>
                <Text style={styles.mini}>{assets.length ? assets.length + ' tokens' : ''}</Text>
              </View>
              <View style={styles.assets}>
                {assets.map(asset => (
                  <Pressable key={asset.mint} accessibilityRole="button" accessibilityLabel={'Open your ' + asset.symbol + ' position'}
                    style={({ pressed }) => [styles.assetRow, pressed && styles.dim]} onPress={() => setPosition(asset)}>
                    <TokenMark asset={asset} />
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
            </> : section === 'Nec AI' ? null : (
              <ExitPlanPanel key={planMint} assets={assets} selected={planMint} {...exitPlans}
                onSave={exitPlans.save} onRemove={exitPlans.remove}
                onReview={(asset, amount) => setTrade({ asset, side: 'sell', presetAmount: amount, exitPlan: true })} />
            )}
            {/* Nec AI stays mounted so switching tabs keeps the conversation and any answer on its way. */}
            {owner && <View style={section === 'Nec AI' ? undefined : styles.hidden}><NecAIChat holdings={assets} /></View>}
            {/* Wallet values, exit plan prices and Nec AI answers come from CoinGecko; Migrate credits it in its own panel. */}
            {owner && section !== 'Migrate' && <ResearchAttribution />}
            {notice ? <Text style={styles.muted}>{notice}</Text> : null}
          </View>
        </ScrollView>
      )}
      {owner && position && (
        <PositionBrief key={position.mint} asset={position} owner={owner} onClose={() => setPosition(undefined)}
          onStables={amount => { setTrade({ asset: position, side: 'sell', holdingAction: 'stables', presetAmount: amount }); setPosition(undefined); }}
          onMigrate={() => openPicker(position.mint)}
          onResearch={() => { setSection('Nec AI'); setPosition(undefined); }}
          onPlan={() => { setPlanMint(position.mint); setSection('Exit plans'); setPosition(undefined); }} />
      )}
      {owner && trade && (
        <Trade key={trade.asset.mint + trade.side} asset={trade.asset} assets={assets}
          owner={owner} initialSide={trade.side} holdingAction={trade.holdingAction} presetAmount={trade.presetAmount} exitPlan={Boolean(trade.exitPlan)} destination={trade.destination} payWith={trade.payWith}
          onClose={() => setTrade(undefined)} onDisconnected={() => {
            setTrade(undefined);
            setOwner(undefined);
            setGuest(true);
            setHolds(undefined);
            setNotice('Your wallet disconnected. Tap Connect wallet to continue.');
          }} onSettled={receipt => {
            const amount = trade.presetAmount;
            if (receipt?.side === 'sell' && trade.decisionId && receipt.mint === trade.asset.mint) {
              replay.record(trade.decisionId, receipt.mint, receipt.signature, receipt.amount, receipt.fill);
            }
            const plan = receipt?.side === 'sell' && trade.exitPlan && amount && receipt.mint === trade.asset.mint
              && withinBalance(receipt.amount, amount) && withinBalance(amount, receipt.amount)
              ? exitPlans.recordExecution(receipt.mint, receipt.signature) : undefined;
            if (receipt) void swapConfirmed(receipt, plan).catch(() => {});
            else setRefresh(value => value + 1);
          }} />
      )}
      {owner && transfer && (
        <WalletTransfer key={transfer} mode={transfer} owner={owner} onClose={() => setTransfer(undefined)}
          onSent={() => setRefresh(value => value + 1)} />
      )}
      {inboxOpen && <InboxSheet key={inboxOpen.opened ?? 'list'} inbox={inbox} opened={inboxOpen.opened?.replace(/:\d+$/, '')} onClose={() => setInboxOpen(undefined)}
        onOpenToken={(note: Note) => {
          setInboxOpen(undefined);
          if (note.kind === 'price' && note.mint) { setPlanMint(note.mint); setSection('Exit plans'); setPosition(undefined); }
          else if (note.mint) openWatched.current(note.mint);
        }} />}
      {scanning && <QrScanner title="Scan to follow" hint="Point at a Follow code on NecFlow, or at any Solana token address."
        onCode={scanned} onClose={() => setScanning(false)} />}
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
  tagline: { color: colors.text, fontFamily: display, fontSize: 24, textAlign: 'center', letterSpacing: -0.6 },
  center: { textAlign: 'center' },
  grow: { flex: 1 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.green, backgroundColor: colors.panel },
  bannerTitle: { color: colors.text, fontFamily: strong, fontSize: 14 },
  badge: { position: 'absolute', top: 5, right: 5, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  hidden: { display: 'none' },
  badgeText: { color: colors.bg, fontFamily: strong, fontSize: 10 },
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
  sectionTitle: { color: colors.text, fontFamily: display, fontSize: 19 },
  tokenMark: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tokenImage: { width: '100%', height: '100%' },
  symbol: { color: colors.text, fontFamily: strong, fontSize: 14, fontVariant: ['tabular-nums'] },
  mini: { color: colors.muted, fontFamily: body, fontSize: 11, lineHeight: 16, fontVariant: ['tabular-nums'] },
  assets: { borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  assetRow: { minHeight: 58, paddingHorizontal: 10, flexDirection: 'row', gap: 9, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  assetName: { flex: 1, minWidth: 0, gap: 3 },
  amounts: { alignItems: 'flex-end', gap: 3 },
  assetState: { color: colors.muted, fontFamily: body, fontSize: 13, padding: 10 },
  empty: { padding: 12, borderRadius: 10, borderColor: colors.line, borderWidth: 1, color: colors.muted, fontFamily: body, fontSize: 13 },
});
