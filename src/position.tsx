import X from 'lucide-react-native/icons/x';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getPosition, getPressure, solMint, units, type Asset, type Position, type Pressure } from './data';
import { ExitCapacity, GraveyardLookalikes, ResearchAttribution } from './research-panels';
import { body, colors, display, strong } from './theme';

const time = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const percent = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

export function PositionBrief({ asset, owner, onClose, onStables, onMigrate, onPlan, onResearch }: {
  asset: Asset; owner: string; onClose: () => void; onStables: (amount?: string) => void; onMigrate: () => void;
  onPlan: () => void; onResearch: () => void;
}) {
  const [position, setPosition] = useState<Position | null>();
  const [pressure, setPressure] = useState<Pressure | null>();
  const mint = asset.mint;

  useEffect(() => {
    if (mint === solMint) return;
    const controller = new AbortController();
    const signal = controller.signal;
    void getPosition(mint, owner, signal).then(result => {
      if (!signal.aborted) setPosition(result);
    }).catch(() => { if (!signal.aborted) setPosition(null); });
    void getPressure(mint, signal).then(result => {
      if (!signal.aborted) setPressure(result);
    }).catch(() => { if (!signal.aborted) setPressure(null); });
    return () => controller.abort();
  }, [mint, owner]);

  const ranking = position?.percentEarlier;
  const comparison = ranking == null ? position === undefined && mint !== solMint ? 'Checking recent buys…'
    : position?.entry ? 'Too few peer addresses to rank this entry.' : 'Your entry could not be found in the recent sample.'
    : ranking < 40 ? 'Earlier than most sampled buyers.'
      : ranking > 60 ? 'Later than most sampled buyers.' : 'Near the middle of the buyer sample.';

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.overlay}>
        <SafeAreaView style={styles.sheet} edges={['bottom']}>
          <ScrollView accessibilityViewIsModal contentContainerStyle={styles.content}>
            <View style={styles.row}>
              <View style={styles.heading}>
                <Text style={styles.copy}>Your position</Text>
                <Text accessibilityRole="header" style={styles.title}>{asset.symbol}</Text>
                <Text style={styles.copy}>{units(asset.balance)} {asset.symbol} held</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close position" onPress={onClose} style={styles.button}>
                <X size={20} color={colors.text} />
              </Pressable>
            </View>
            <View style={styles.row}>
              <Pressable accessibilityRole="button" onPress={() => onStables()} style={[styles.button, styles.action]}>
                <Text style={styles.subhead}>Sell to stables</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={onMigrate} style={[styles.button, styles.action, styles.primary]}>
                <Text style={styles.primaryText}>Where sellers go</Text>
              </Pressable>
            </View>
            <View style={styles.block}>
              <Text accessibilityRole="header" style={styles.subhead}>You versus the crowd</Text>
              {ranking != null && <Text style={styles.score}>{percent.format(ranking)}%</Text>}
              <Text accessibilityLiveRegion="polite" style={styles.copy}>{ranking == null ? comparison : percent.format(ranking) + '% of sampled peer addresses bought before your first buy found.'}</Text>
              {ranking != null && <Text style={styles.subhead}>{comparison}</Text>}
              {position && <Text style={styles.copy}>{position.trades} buy trades and {position.peers} peer addresses{position.first != null && position.last != null
                ? ' from ' + time.format(position.first) + ' to ' + time.format(position.last) + ' UTC.' : '.'}</Text>}
              {position?.entry != null && <Text style={styles.copy}>Your first buy found was {time.format(position.entry)} UTC.</Text>}
              <Text style={styles.copy}>Still holding is unavailable for this buyer sample.</Text>
              <Text style={styles.risk}>Risk label: based on a recent sample of buyers' trades, not every holder or the full order book.</Text>
            </View>
            <View style={styles.block}>
              <Text accessibilityRole="header" style={styles.subhead}>Flow Pressure</Text>
              {typeof pressure?.score === 'number' ? <>
                <Text style={styles.score}>{percent.format(pressure.score)} / 100</Text>
                <Text style={styles.copy}>{pressure.sampleSize} reported swaps in {pressure.poolName} over the last hour. Based on sampled volume, not the full order book.</Text>
              </> : <Text style={styles.copy}>{pressure === undefined && mint !== solMint ? 'Checking the main pool…' : 'Main-pool pressure is unavailable.'}</Text>}
            </View>
            <ExitCapacity key={asset.balance} asset={asset} onReview={onStables} />
            {mint !== solMint && <GraveyardLookalikes mint={mint} />}
            {mint !== solMint && <Pressable accessibilityRole="button" onPress={onPlan} style={styles.button}>
              <Text style={styles.subhead}>Set an exit plan</Text>
            </Pressable>}
            <Pressable accessibilityRole="button" onPress={onResearch} style={styles.button}>
              <Text style={styles.subhead}>Open wallet research</Text>
            </Pressable>
            <ResearchAttribution />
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
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  heading: { flex: 1, gap: 3 },
  title: { color: colors.text, fontFamily: display, fontSize: 27 },
  subhead: { color: colors.text, fontFamily: strong, fontSize: 14 },
  copy: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19 },
  score: { color: colors.primary, fontFamily: display, fontSize: 32, fontVariant: ['tabular-nums'] },
  block: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 10, gap: 5 },
  button: { minHeight: 44, minWidth: 44, borderColor: colors.line, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  action: { flex: 1 },
  primary: { borderColor: colors.primary, backgroundColor: colors.primary },
  primaryText: { color: colors.bg, fontFamily: strong, fontSize: 14 },
  risk: { color: colors.text, fontFamily: body, fontSize: 12, lineHeight: 18, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg },
});
