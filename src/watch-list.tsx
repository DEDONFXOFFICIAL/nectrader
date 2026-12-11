import Bell from 'lucide-react-native/icons/bell';
import X from 'lucide-react-native/icons/x';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { tokenIcon } from './data';
import { body, colors, strong } from './theme';
import type { Watch } from './watch';

const ago = (time: number) => {
  const minutes = Math.max(1, Math.round((Date.now() - time) / 60_000));
  return minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} d ago`;
};

/** The communities this phone watches for new destinations. */
export function WatchList({ watches, message, onOpen, onRemove }: {
  watches: Watch[]; message?: string; onOpen: (mint: string) => void; onRemove: (mint: string) => void;
}) {
  if (!watches.length && !message) return null;
  return (
    <View style={styles.card} accessibilityLabel="Watched communities">
      <View style={styles.row}><Bell size={15} color={colors.primary} /><Text style={styles.title}>Watching</Text></View>
      {message ? <Text accessibilityLiveRegion="polite" style={styles.note}>{message}</Text> : null}
      {watches.map(watch => {
        const image = tokenIcon(watch.mint, watch.logo);
        return (
          <View key={watch.mint} style={styles.item}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open ${watch.symbol}`} style={styles.open} onPress={() => onOpen(watch.mint)}>
              {image ? <Image accessible={false} source={image} style={styles.logo} /> : <View style={styles.logo} />}
              <View style={styles.grow}>
                <Text style={styles.symbol}>{watch.symbol}</Text>
                <Text numberOfLines={1} style={styles.note}>
                  {watch.latest ? `New: ${watch.latest.symbol}, ${ago(watch.latest.at)}`
                    : watch.checkedAt ? `No new destination yet · checked ${ago(watch.checkedAt)}` : 'Reading where its sellers go…'}
                </Text>
              </View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Stop watching ${watch.symbol}`} style={styles.remove} onPress={() => onRemove(watch.mint)}>
              <X size={16} color={colors.muted} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { color: colors.text, fontFamily: strong, fontSize: 14 },
  note: { color: colors.muted, fontFamily: body, fontSize: 12, lineHeight: 17 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  open: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9 },
  grow: { flex: 1 },
  logo: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.raised },
  symbol: { color: colors.text, fontFamily: strong, fontSize: 13 },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
