import X from 'lucide-react-native/icons/x';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { compactUsd, getPressure, type Pool, type Pressure } from './data';
import { body, colors, display, strong } from './theme';

function describe(score: number) {
  if (score <= 25) return 'Sellers dominated recent swaps.';
  if (score < 45) return 'Recent swaps leaned toward selling.';
  if (score >= 75) return 'Buyers dominated recent swaps.';
  if (score > 55) return 'Recent swaps leaned toward buying.';
  return 'Recent buys and sells were roughly balanced.';
}

export function FeaturedBrief({ pool, onClose, onIndex, onTrade }: {
  pool: Pool; onClose: () => void; onIndex: () => void; onTrade: () => void;
}) {
  const [reading, setReading] = useState<Pressure | null>();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void getPressure(pool.token.id, controller.signal).then(data => {
      if (!controller.signal.aborted) setReading(data);
    }).catch(() => {
      if (!controller.signal.aborted) setUnavailable(true);
    });
    return () => controller.abort();
  }, [pool.token.id]);

  const score = reading?.score;
  const hasScore = typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.overlay}>
        <SafeAreaView style={styles.sheet} edges={['bottom']}>
          <ScrollView accessibilityViewIsModal contentContainerStyle={styles.content}>
            <View style={styles.header}>
              <View style={styles.heading}>
                <Text style={styles.label}>Migration Radar</Text>
                <Text accessibilityRole="header" style={styles.title}>{pool.token.symbol} brief</Text>
                <Text style={styles.copy}>{pool.name}{pool.dex ? ' · ' + pool.dex : ''}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close brief" onPress={onClose} style={styles.close}><X size={20} color={colors.text} /></Pressable>
            </View>
            <View style={styles.block}>
              <Text accessibilityRole="header" style={styles.subhead}>Flow Pressure</Text>
              {hasScore && <Text style={styles.score}>{score.toLocaleString('en-US', { maximumFractionDigits: 1 })} / 100</Text>}
              <Text accessibilityLiveRegion="polite" style={styles.copy}>{hasScore ? describe(score) : unavailable ? 'Flow Pressure is unavailable.' :
                reading === undefined ? 'Loading Flow Pressure…' : 'Too few recent swaps for a Flow Pressure reading.'}</Text>
              {reading && <>
                <Text style={styles.copy}>Observed · {reading.poolName} · {reading.sampleSize} swaps in {reading.windowMinutes} min</Text>
                {hasScore && <Text style={styles.copy}>{reading.basis === 'usd' ? 'The score measures the buy share of swap volume.' : 'The score measures the buy share of swap count.'}</Text>}
              </>}
            </View>
            <View style={styles.block}>
              <Text accessibilityRole="header" style={styles.subhead}>Pool activity</Text>
              <Text style={styles.copy}>Observed · CoinGecko on-chain data via NecFlow</Text>
              <Text style={styles.copy}>Liquidity {typeof pool.liquidity === 'number' ? compactUsd.format(pool.liquidity) : 'unavailable'}</Text>
              <Text style={styles.copy}>24-hour price change {typeof pool.change === 'number' ? `${pool.change > 0 ? '+' : ''}${pool.change.toFixed(2)}%` : 'unavailable'}</Text>
            </View>
            <View style={styles.block}>
              <Text accessibilityRole="header" style={styles.subhead}>Where liquidity may come from</Text>
              <Text style={styles.label}>Example</Text>
              <Text style={styles.copy}>A wallet might sell another token for USDC, then use that USDC to buy {pool.token.symbol}.</Text>
              <Text style={styles.copy}>NecFlow has not traced the origin of funds for this pool.</Text>
            </View>
            <Pressable accessibilityRole="button" style={[styles.button, styles.primary]} onPress={onTrade}>
              <Text style={styles.primaryText}>Trade {pool.token.symbol}</Text>
            </Pressable>
            <Pressable accessibilityRole="link" style={styles.button} onPress={onIndex}>
              <Text style={styles.subhead}>Open Flow Pressure in NecFlow</Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#000A', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, maxHeight: '95%', backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  content: { padding: 18, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  heading: { flex: 1, gap: 3 },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontFamily: display, fontSize: 27 },
  subhead: { color: colors.text, fontFamily: strong, fontSize: 14 },
  copy: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19 },
  label: { color: colors.muted, fontFamily: strong, fontSize: 12 },
  score: { color: colors.primary, fontFamily: display, fontSize: 32, fontVariant: ['tabular-nums'] },
  block: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 10, gap: 5 },
  button: { minHeight: 44, borderColor: colors.line, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  primary: { borderColor: colors.primary, backgroundColor: colors.primary },
  primaryText: { color: colors.bg, fontFamily: strong, fontSize: 14 },
});
