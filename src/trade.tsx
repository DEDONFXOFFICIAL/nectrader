import ArrowDown from 'lucide-react-native/icons/arrow-down';
import X from 'lucide-react-native/icons/x';
import { useEffect, useRef, useState } from 'react';
import { Image, Keyboard, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmSwap, executeQuote, findToken, getQuote, sendSigned, shareOf, solAsset, solMint, tokenIcon, units, usdcAsset, usdcMint, validAddress, withinBalance, type Asset, type Fill, type Quote, type Side } from './data';
import { HoldingDestinations, type HoldingAction } from './holding-destinations';
import { KeyboardFrame } from './keyboard-frame';
import { clearPendingSwap, replacePendingSwap, savePendingSwap } from './pending-swap';
import { sendWalletSwap, signWalletSwap, walletCanSend, walletLost, walletProblem } from './seeker';
import { getBase58Decoder, getBase64Encoder } from '@solana/kit';
import { body, colors, display, strong } from './theme';

const unique = (assets: Asset[]) => assets.filter((asset, index) => assets.findIndex(item => item.mint === asset.mint) === index);

/** The token's official logo, as CoinGecko lists it. */
function Logo({ token, size = 22 }: { token: Pick<Asset, 'mint' | 'logo'>; size?: number }) {
  const image = tokenIcon(token.mint, token.logo);
  return image ? <Image accessible={false} source={image} style={{ width: size, height: size, borderRadius: size / 2 }} />
    : <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.raised }} />;
}

function Tokens({ label, options, selected, disabled, onSelect }: {
  label: string; options: Asset[]; selected: string; disabled: boolean; onSelect: (mint: string) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.choices}>
      {options.map(item => (
        <Pressable key={item.mint} accessibilityRole="button" accessibilityLabel={`${label} ${item.symbol}`}
          accessibilityState={{ selected: item.mint === selected, disabled }} disabled={disabled}
          onPress={() => onSelect(item.mint)} style={[styles.choice, styles.token, item.mint === selected && styles.selected]}>
          <Logo token={item} />
          <View><Text style={[styles.buttonText, item.mint === selected && styles.selectedText]}>{item.symbol}</Text>
            <Text numberOfLines={1} style={styles.tokenName}>{item.name}</Text></View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const shares = [10, 20, 50, 75, 100];
const solReserve = '0.01';

export function Trade({ asset, assets, owner, initialSide, holdingAction, presetAmount, exitPlan, destination, payWith, onClose, onSettled, onDisconnected }: {
  asset: Asset; assets: Asset[]; owner: string; initialSide: Side; holdingAction?: HoldingAction; presetAmount?: string; exitPlan?: boolean;
  destination?: Pick<Asset, 'mint' | 'name' | 'symbol' | 'logo'>; payWith?: string; onClose: () => void;
  onSettled: (receipt?: { signature: string; mint: string; amount: string; side: Side; fill?: Fill; entryPrice?: number;
    paySymbol: string; receive?: Pick<Asset, 'mint' | 'symbol'> }) => void;
  onDisconnected?: () => void;
}) {
  const [side, setSide] = useState(initialSide);
  const [wallets] = useState(() => assets.some(item => item.mint === solMint) ? assets : [...assets, solAsset]);
  const [destinations, setDestinations] = useState(() => unique([...(destination && !holdingAction ? [{ ...destination, balance: '0' }] : []), asset, solAsset, usdcAsset, ...assets]));
  const [destinationMint, setDestinationMint] = useState('');
  const [selection, setSelection] = useState<{ pay?: string; receive?: string }>({});
  const [picked, setPicked] = useState<Pick<Asset, 'mint' | 'name' | 'symbol' | 'logo'> | undefined>(destination);
  const [amount, setAmount] = useState(presetAmount ?? '');
  const [quote, setQuote] = useState<Quote>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'token' | 'quote' | 'wallet' | 'submit'>();
  const [finished, setFinished] = useState<{ signature?: string }>();
  const pending = useRef(false);
  // A swap's outcome stays on screen while the live quote refreshes; editing the trade clears it.
  const lasting = useRef(false);
  const request = useRef<AbortController | null>(null);
  const quoting = useRef<AbortController | null>(null);
  const buyTarget = asset.mint === solMint ? usdcMint : asset.mint;
  const preferredPay = selection.pay ?? (side === 'buy' ? payWith ?? solMint : asset.mint);
  const preferredReceive = selection.receive ?? (side === 'buy' ? (holdingAction ? undefined : destination?.mint) ?? buyTarget : asset.mint === usdcMint ? solMint : usdcMint);
  const paying = holdingAction ? asset : wallets.find(item => item.mint === preferredPay && item.mint !== preferredReceive) ??
    wallets.find(item => item.mint !== preferredReceive) ?? wallets[0];
  const genericReceive = destinations.find(item => item.mint === preferredReceive && item.mint !== paying.mint) ??
    destinations.find(item => item.mint !== paying.mint)!;
  const receiving = holdingAction ? picked : genericReceive;
  const normalized = amount.startsWith('.') ? '0' + amount : amount;
  const amountValid = /^\d{1,20}(\.\d{1,9})?$/.test(normalized) && Number(normalized) > 0;
  const hasFunds = amountValid && withinBalance(normalized, paying.balance);
  const canReview = hasFunds && Boolean(receiving);
  // A live quote refreshing in the background never locks the form.
  const locked = Boolean((busy && busy !== 'quote') || finished);

  useEffect(() => () => { request.current?.abort(); quoting.current?.abort(); }, []);

  // Live quote: fetched as soon as the amount is covered by the balance, and refreshed before it expires.
  const receiveMint = receiving?.mint;
  const walletBusy = busy === 'wallet' || busy === 'submit' || busy === 'token';
  useEffect(() => {
    if (!hasFunds || !receiveMint || finished || walletBusy) return;
    const delay = quote ? Math.max(1_000, quote.expiresAt - Date.now() - 12_000) : 450;
    const timer = setTimeout(() => void review(), delay);
    return () => clearTimeout(timer);
  }, [hasFunds, receiveMint, paying.mint, normalized, side, quote, finished, walletBusy]);

  function clearQuote() {
    lasting.current = false;
    quoting.current?.abort();
    quoting.current = null;
    setQuote(undefined);
    setNotice('');
    setBusy(current => current === 'quote' ? undefined : current);
  }

  function selectPay(mint: string) {
    clearQuote();
    setSelection({ pay: mint, receive: genericReceive.mint === mint ? destinations.find(item => item.mint !== mint)?.mint : genericReceive.mint });
  }

  function selectReceive(mint: string) {
    clearQuote();
    setSelection({ pay: paying.mint === mint ? wallets.find(item => item.mint !== mint)?.mint : paying.mint, receive: mint });
  }

  function close() {
    if (!pending.current) onClose();
  }

  async function addDestination() {
    const mint = destinationMint.trim();
    if (pending.current || !validAddress(mint)) return;
    if (mint === paying.mint) { setNotice('Choose a different token to receive.'); return; }
    const controller = new AbortController();
    request.current = controller;
    pending.current = true;
    setBusy('token');
    clearQuote();
    try {
      const token = await findToken(mint, controller.signal);
      if (controller.signal.aborted) return;
      setDestinations(items => unique([...items, token]));
      selectReceive(token.mint);
      setDestinationMint('');
    } catch (error) {
      if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : 'Could not find this token.');
    } finally {
      pending.current = false;
      if (!controller.signal.aborted) setBusy(undefined);
    }
  }

  async function review(): Promise<Quote | undefined> {
    if (!hasFunds || !receiving || pending.current || finished) return;
    quoting.current?.abort();
    const controller = new AbortController();
    quoting.current = controller;
    setBusy('quote');
    try {
      const result = await getQuote(paying.mint, receiving.mint, normalized, owner, controller.signal, side === 'sell');
      if (controller.signal.aborted) return;
      if (!lasting.current) setNotice('');
      setQuote(result);
      return result;
    } catch (error) {
      if (!controller.signal.aborted && !lasting.current) setNotice(error instanceof Error ? error.message : 'The quote is unavailable.');
    } finally {
      if (quoting.current === controller) {
        quoting.current = null;
        setBusy(current => current === 'quote' ? undefined : current);
      }
    }
  }

  async function approve() {
    if (pending.current || finished) return;
    // A quote about to expire is replaced first, so the wallet always signs a fresh one.
    const reviewed = quote && quote.expiresAt - Date.now() > 20_000 ? quote : await review();
    if (!reviewed || pending.current) return;
    quoting.current?.abort();
    pending.current = true;
    lasting.current = false;
    setNotice('');
    setBusy('wallet');
    const tell = (text: string) => { lasting.current = true; setNotice(text); };
    let sending = false;
    try {
      // The wallet signs and NecTrader sends: through Jupiter when the swap is unchanged, through NecFlow when the wallet
      // added its own safety checks. A wallet that cannot sign alone signs and sends it itself. Solana confirms each.
      let result: Awaited<ReturnType<typeof executeQuote>> | Awaited<ReturnType<typeof confirmSwap>>;
      // Saved before anything can land, so a swap still confirming when the app closes is confirmed on the next launch.
      // A confirmed swap is cleared by the home screen once its receipt is written.
      const row = (signature: string) => ({ signature, order: reviewed.order, owner, mint: paying.mint, amount: normalized,
        side, paySymbol: paying.symbol, receive: receiving && { mint: receiving.mint, symbol: receiving.symbol }, at: Date.now(),
        plan: Boolean(exitPlan && paying.mint === asset.mint && presetAmount && Number(presetAmount) === Number(normalized)) });
      const remember = (signature: string) => savePendingSwap(row(signature));
      let sent: string | undefined;
      if (await walletCanSend(owner, reviewed.transaction)) {
        sending = true;
        sent = await sendWalletSwap(owner, reviewed.transaction);
        setBusy('submit');
        await remember(sent);
        result = await confirmSwap(sent, reviewed.order);
      } else {
        const { signed, changed } = await signWalletSwap(owner, reviewed.transaction);
        if (reviewed.expiresAt <= Date.now()) throw new Error('The wallet took too long and the price moved on. Tap again for a fresh quote.');
        setBusy('submit');
        // The first signature names the transaction before it is sent.
        const bytes = new Uint8Array(getBase64Encoder().encode(signed));
        const first = bytes[0] >= 1 && bytes.length > 65 ? bytes.slice(1, 65) : undefined;
        sent = first && first.some(byte => byte !== 0) ? getBase58Decoder().decode(first) : undefined;
        if (sent) await remember(sent);
        if (changed && sent) {
          // The wallet added its own safety checks, so Jupiter cannot send it: NecFlow sends it, then Solana confirms it.
          const posted = await sendSigned(signed, reviewed.order);
          if (posted.status === 'failed') result = { status: 'failed', signature: undefined,
            reason: posted.reason ?? 'Solana refused it before sending, so nothing left your wallet. Try again with a fresh quote.' };
          else if (posted.status === 'rejected') { await clearPendingSwap(sent); result = posted; }
          else result = await confirmSwap(sent, reviewed.order);
        } else {
          const executed = await executeQuote(signed, reviewed.order);
          if (executed.status === 'rejected' && sent) await clearPendingSwap(sent);
          if (executed.status === 'pending') {
            // Jupiter could not tell whether it landed: remember the transaction it named, then let Solana decide.
            if (executed.signature !== sent) {
              const named = sent;
              sent = executed.signature;
              // One write swaps the rows; if the phone cannot save it, the old row stays and confirmation goes on.
              await replacePendingSwap(named, row(sent)).catch(() => {});
            }
            result = await confirmSwap(sent, reviewed.order);
          } else result = executed;
        }
      }
      if (result.status === 'failed' && sent) await clearPendingSwap(sent);
      setQuote(undefined);
      switch (result.status) {
        case 'complete':
          // Confirmed on Solana: report exactly what happened and go back to where the swap started.
          onSettled({ signature: result.signature, mint: paying.mint, amount: normalized, side, fill: result.fill,
            entryPrice: result.entryPrice, paySymbol: paying.symbol, receive: receiving && { mint: receiving.mint, symbol: receiving.symbol } });
          pending.current = false;
          onClose();
          return;
        case 'failed':
          setFinished({ signature: result.signature });
          tell(result.reason ? `The swap failed: ${result.reason}` : 'The swap failed on chain. Nothing left your wallet except the network fee. Try again with a fresh quote.');
          onSettled();
          break;
        case 'rejected':
          tell(result.message);
          break;
        case 'unknown':
          setFinished({ signature: ('signature' in result ? result.signature : undefined) ?? sent });
          tell('Solana has not confirmed the swap yet. Check your wallet activity before trying again.');
          onSettled();
          break;
      }
    } catch (error) {
      setQuote(undefined);
      const code = (error as { code?: string })?.code;
      if (sending && (code === 'session-closed' || code === 'wallet-error')) {
        // The wallet may already have sent it: do not offer a second approval.
        setFinished({});
        tell('The wallet closed before NecTrader heard back, so the swap may have gone through. Check your wallet activity before trying again.');
        return;
      }
      tell(walletProblem(error));
      if (await walletLost(owner)) onDisconnected?.();
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={close} visible>
      <KeyboardFrame style={styles.overlay}>
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.sheetContent}>
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={styles.title}>{holdingAction === 'stables' ? 'Exit to stables'
                : holdingAction === 'migrate' ? 'Follow from ' + asset.symbol : side === 'buy' ? 'Follow into ' + (receiving?.symbol ?? 'a token') : 'Exit ' + paying.symbol}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close trade" disabled={Boolean(busy)} onPress={close} style={styles.iconButton}>
                <X size={19} color={colors.text} />
              </Pressable>
            </View>
            {!holdingAction && <View style={styles.toggle}>
              {(['buy', 'sell'] as const).map(value => (
                <Pressable key={value} accessibilityRole="button" disabled={locked} accessibilityState={{ selected: side === value, disabled: locked }}
                  onPress={() => { setSide(value); setSelection({}); setAmount(''); clearQuote(); }}
                  style={[styles.option, side === value && styles.selected]}>
                  <Text style={[styles.buttonText, side === value && styles.selectedText]}>{value === 'buy' ? 'Follow' : 'Exit'}</Text>
                </Pressable>
              ))}
            </View>}
            {holdingAction && <HoldingDestinations mode={holdingAction} asset={asset} selected={picked} disabled={locked}
              onSelect={token => { clearQuote(); setPicked(token); Keyboard.dismiss(); }} />}
            <View style={styles.field}>
              <Text style={styles.note}>{holdingAction ? 'You pay with ' + paying.symbol : side === 'buy' ? 'Follow with' : 'Exit from'}</Text>
              {!holdingAction && <Tokens label="Pay with" options={wallets} selected={paying.mint} disabled={locked} onSelect={selectPay} />}
              <TextInput accessibilityLabel={'Amount to pay in ' + paying.symbol} inputMode="decimal" editable={!locked}
                placeholder="0.00" placeholderTextColor={colors.muted} value={amount} maxLength={30} style={styles.amount}
                onChangeText={value => { setAmount(value); clearQuote(); }} />
              <View style={styles.shares}>
                {shares.map(percent => {
                  // Paying with SOL keeps a little back for the network fee and new token accounts.
                  const value = shareOf(paying.balance, percent, paying.mint === solMint ? solReserve : '0');
                  const chosen = Boolean(value) && value === normalized;
                  return (
                    <Pressable key={percent} accessibilityRole="button" accessibilityLabel={`${percent}% of your ${paying.symbol}`}
                      accessibilityState={{ selected: chosen, disabled: locked || !value }} disabled={locked || !value}
                      onPress={() => { Keyboard.dismiss(); setAmount(value); clearQuote(); }}
                      style={[styles.share, chosen && styles.selected, !value && styles.dim]}>
                      <Text style={[styles.buttonText, chosen && styles.selectedText]}>{percent}%</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.note}>{units(paying.balance)} {paying.symbol} available</Text>
            </View>
            {!holdingAction && <View style={styles.arrow}><ArrowDown size={16} color={colors.primary} /></View>}
            {(!holdingAction || (quote && receiving)) && <View style={styles.field}>
              <Text style={styles.note}>{side === 'buy' && !holdingAction ? 'Follow into' : 'Exit into'}</Text>
              {!holdingAction && <>
              <Tokens label="Receive" options={destinations.filter(item => item.mint !== paying.mint)} selected={genericReceive.mint}
                disabled={locked} onSelect={selectReceive} />
              <TextInput accessibilityLabel="Receive token mint" autoCapitalize="none" autoCorrect={false} editable={!locked}
                placeholder="Paste another token mint" placeholderTextColor={colors.muted} value={destinationMint} maxLength={44}
                style={styles.amount} onChangeText={setDestinationMint} />
              {destinationMint.length > 0 && <Pressable accessibilityRole="button" style={styles.choice}
                disabled={locked || !validAddress(destinationMint.trim())} onPress={() => void addDestination()}>
                <Text style={styles.buttonText}>{busy === 'token' ? 'Checking mint…' : 'Use this token'}</Text>
              </Pressable>}
              </>}
              {quote && receiving && <>
                <View style={styles.token}><Logo token={receiving} size={30} />
                  <View><Text style={styles.amount}>{units(quote.estimated)} {receiving.symbol}</Text>
                    <Text style={styles.tokenName}>{receiving.name}</Text></View></View>
                <Text style={styles.note}>Minimum {units(quote.minimum)} {receiving.symbol}. Slippage {quote.slippageBps / 100}%.{typeof quote.feePercent === 'number' ? ` NecFlow fee ${quote.feePercent}%.` : ''}</Text>
                {side === 'sell' && <>
                  <Text style={styles.note}>{quote.priceImpactPercent === undefined
                    ? 'Price impact is unavailable for this quote.'
                    : `Estimated price impact ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(quote.priceImpactPercent)}%.`}</Text>
                  <Text style={styles.note}>{quote.exitPool
                    ? `This amount is ${new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 }).format(quote.exitPool.sharePercent)}% of the tokens held by ${quote.exitPool.name}. Jupiter can route through other pools.`
                    : 'Main-pool token reserves are unavailable.'}</Text>
                </>}
                <Text style={styles.note}>Quote by Jupiter. Review the fees in your wallet before approving.</Text>
              </>}
            </View>}
            {amountValid && !hasFunds && !finished && <Text style={styles.note}>Your balance does not cover this amount.</Text>}
            {notice ? <Text accessibilityLiveRegion="polite" style={styles.note}>{notice}</Text> : null}
            {!finished && <Pressable accessibilityRole="button" disabled={locked || !canReview} accessibilityState={{ disabled: locked || !canReview }}
              onPress={() => { Keyboard.dismiss(); void approve(); }}
              style={[styles.primary, (locked || !canReview) && styles.disabled]}>
              <Text style={styles.primaryText}>{!amountValid ? 'Enter an amount' : !hasFunds ? `Not enough ${paying.symbol}` :
                busy === 'wallet' ? 'Approve in your wallet…' : busy === 'submit' ? 'Confirming on Solana…' :
                  busy === 'quote' && !quote ? 'Getting the best price…' : side === 'buy' && !holdingAction ? `Follow into ${receiving?.symbol ?? 'token'}`
                    : `Swap to ${receiving?.symbol ?? 'token'}`}</Text>
            </Pressable>}
            {finished?.signature && <Pressable accessibilityRole="link" style={styles.primary} onPress={() => {
              void Linking.openURL('https://explorer.solana.com/tx/' + encodeURIComponent(finished.signature!))
                .catch(() => setNotice('Could not open Solana Explorer.'));
            }}><Text style={styles.primaryText}>View transaction</Text></Pressable>}
          </ScrollView>
        </SafeAreaView>
      </KeyboardFrame>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#000A', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '95%' },
  sheetContent: { padding: 18, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.text, fontFamily: display, fontSize: 27 },
  note: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19 },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  toggle: { flexDirection: 'row', borderRadius: 10, padding: 3, backgroundColor: colors.bg, borderColor: colors.line, borderWidth: 1 },
  option: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 7 },
  selected: { backgroundColor: colors.raised },
  buttonText: { color: colors.muted, fontFamily: strong, fontSize: 13 },
  selectedText: { color: colors.primary },
  field: { borderColor: colors.line, borderWidth: 1, padding: 10, gap: 5, borderRadius: 10, backgroundColor: colors.bg },
  choices: { gap: 6 },
  token: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tokenName: { color: colors.muted, fontFamily: body, fontSize: 11, maxWidth: 120 },
  shares: { flexDirection: 'row', gap: 6 },
  share: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 7, borderColor: colors.line, borderWidth: 1 },
  dim: { opacity: 0.4 },
  choice: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 7, borderColor: colors.line, borderWidth: 1 },
  amount: { minHeight: 42, color: colors.text, fontFamily: display, fontSize: 23, fontVariant: ['tabular-nums'], textAlignVertical: 'center' },
  arrow: { alignItems: 'center' },
  primary: { minHeight: 47, backgroundColor: colors.primary, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  primaryText: { color: colors.bg, fontFamily: strong, fontSize: 14 },
  disabled: { opacity: 0.55 },
});
