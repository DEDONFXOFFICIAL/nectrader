import ArrowDown from 'lucide-react-native/icons/arrow-down';
import ExternalLink from 'lucide-react-native/icons/external-link';
import X from 'lucide-react-native/icons/x';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getQuote, origin, previewAssets, solMint, units, usdcMint, type Asset, type Quote, type Side, type Wallet } from './data';
import { body, colors, display, strong } from './theme';

export function Trade({ asset, wallet, initialSide, onClose }: {
  asset: Asset; wallet: Wallet; initialSide: Side; onClose: () => void;
}) {
  const [side, setSide] = useState(initialSide);
  const [amount, setAmount] = useState('');
  const [quote, setQuote] = useState<Quote>();
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  const counter = previewAssets.find(({ mint }) => mint === (asset.mint === usdcMint ? solMint : usdcMint))!;
  const paying = side === 'buy' ? counter : asset;
  const receiving = side === 'buy' ? asset : counter;
  const preview = wallet.kind === 'preview';
  const positive = /^(?:\d{1,12}(?:\.\d{0,9})?|\.\d{1,9})$/.test(amount) && Number(amount) > 0;
  const previewReceive = positive && paying.price && receiving.price
    ? units((Number(amount) * paying.price / receiving.price).toFixed(8))
    : undefined;

  useEffect(() => () => request.current?.abort(), []);

  function changeSide(value: Side) {
    if (value === side) return;
    request.current?.abort();
    setSide(value);
    setAmount('');
    setQuote(undefined);
    setStatus('');
    setLoading(false);
  }

  async function review() {
    if (!positive || loading) return;
    setStatus('');
    if (preview) {
      if (Number(amount) > Number(paying.balance)) {
        setStatus('This amount is above the available preview balance.');
        return;
      }
      setStatus('Preview reviewed. Open NecFlow to place a wallet-approved trade.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const estimate = await getQuote(paying.mint, receiving.mint, amount, controller.signal);
      if (!controller.signal.aborted) setQuote(estimate);
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : 'The quote is unavailable.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function openWebsite() {
    const token = asset.mint === solMint ? 'solana' : asset.mint;
    void Linking.openURL(origin + '/app/overview?token=' + encodeURIComponent(token))
      .catch(() => setStatus('Could not open NecFlow.'));
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} visible>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
          <View style={styles.heading}>
            <View style={styles.headingText}>
              <Text accessibilityRole="header" style={styles.title}>Trade {asset.symbol}</Text>
              <Text style={styles.note}>{preview ? 'Preview order' : 'Price estimate'}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close trade" onPress={onClose} style={styles.iconButton}>
              <X size={19} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.toggle}>
            {(['buy', 'sell'] as const).map(value => (
              <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: side === value }}
                onPress={() => changeSide(value)} style={[styles.option, side === value && styles.selected]}>
                <Text style={[styles.buttonText, side === value && styles.selectedText]}>{value === 'buy' ? 'Buy' : 'Sell'}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.field}>
            <Text style={styles.note}>You pay</Text>
            <View style={styles.fieldRow}>
              <TextInput accessibilityLabel={'Amount to pay in ' + paying.symbol} inputMode="decimal"
                placeholder="0.00" placeholderTextColor={colors.muted} value={amount} maxLength={22} style={styles.amount}
                onChangeText={value => {
                  request.current?.abort();
                  setLoading(false);
                  setAmount(value);
                  setQuote(undefined);
                  setStatus('');
                }} />
              <Text style={styles.asset}>{paying.symbol}</Text>
            </View>
          </View>
          <View style={styles.arrow}><ArrowDown size={16} color={colors.primary} /></View>
          <View style={styles.field}>
            <Text style={styles.note}>You receive</Text>
            <View style={styles.fieldRow}>
              <Text style={styles.amount}>{quote ? units(quote.estimated) : previewReceive ?? '—'}</Text>
              <Text style={styles.asset}>{receiving.symbol}</Text>
            </View>
            {quote && <Text style={styles.note}>Minimum {units(quote.minimum)} {receiving.symbol} · Jupiter</Text>}
          </View>
          {status ? <Text accessibilityLiveRegion="polite" style={styles.note}>{status}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !positive || loading }}
            disabled={!positive || loading} onPress={() => void review()} style={[styles.primary, (!positive || loading) && styles.disabled]}>
            <Text style={styles.primaryText}>{loading ? 'Getting quote…' : preview ? 'Review ' + side : 'Get live quote'}</Text>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={openWebsite} style={styles.webLink}>
            <Text style={styles.webText}>Open NecFlow to trade</Text><ExternalLink size={15} color={colors.primary} />
          </Pressable>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,.65)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '96%' },
  sheetContent: { padding: 20, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headingText: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontFamily: display, fontSize: 27 },
  note: { color: colors.muted, fontFamily: body, fontSize: 12, lineHeight: 18 },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  toggle: { flexDirection: 'row', borderRadius: 12, padding: 3, backgroundColor: colors.bg, borderColor: colors.line, borderWidth: 1 },
  option: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 9 },
  selected: { backgroundColor: colors.raised },
  buttonText: { color: colors.muted, fontFamily: strong, fontSize: 13 },
  selectedText: { color: colors.primary },
  field: { borderColor: colors.line, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: colors.bg },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  amount: { flex: 1, width: 0, minWidth: 0, minHeight: 42, color: colors.text, fontFamily: display, fontSize: 25, fontVariant: ['tabular-nums'], textAlignVertical: 'center' },
  asset: { flexShrink: 0, color: colors.text, fontFamily: strong, fontSize: 14 },
  arrow: { alignItems: 'center' },
  primary: { minHeight: 47, backgroundColor: colors.primary, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  primaryText: { color: colors.bg, fontFamily: strong, fontSize: 14 },
  disabled: { opacity: 0.55 },
  webLink: { minHeight: 40, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  webText: { color: colors.primary, fontFamily: strong, fontSize: 13 },
});
