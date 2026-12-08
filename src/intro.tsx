import { useEffect, useState } from 'react';
import { AccessibilityInfo, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, display, strong } from './theme';

const mark = require('../assets/nek-mark.png');
type Frame = { text: string; hold: number };
const type = (text: string, from: number, hold: number): Frame[] =>
  Array.from({ length: text.length - from }, (_, index) => ({ text: text.slice(0, from + index + 1), hold }));
const frames = [
  ...type('Nek Flow', 1, 105),
  { text: 'Nek Flow', hold: 420 },
  ...[7, 6, 5, 4, 3].map(length => ({ text: 'Nek Flow'.slice(0, length), hold: 66 })),
  ...type('Nek Trader', 3, 100),
  { text: 'Nek Trader', hold: 500 },
];

export function Mark({ size = 37 }: { size?: number }) {
  const scale = size / 832;
  return (
    <View accessible={false} style={{ width: size, height: 514 * scale, overflow: 'hidden' }}>
      <Image source={mark} accessibilityIgnoresInvertColors
        style={{
          position: 'absolute', width: 1536 * scale, height: 1024 * scale,
          left: -347 * scale, top: -232 * scale,
        }}
      />
    </View>
  );
}

export function Intro({ onFinish }: { onFinish: () => void }) {
  const [frame, setFrame] = useState(0);
  const current = frames[frame];
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (active && reduce) onFinish();
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', reduce => {
      if (reduce) onFinish();
    });
    return () => { active = false; subscription.remove(); };
  }, [onFinish]);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (frame === frames.length - 1) onFinish();
      else setFrame(frame + 1);
    }, current.hold);
    return () => clearTimeout(timer);
  }, [current.hold, frame, onFinish]);

  return (
    <View style={styles.screen}>
      <View style={styles.wordmark} accessible accessibilityLabel="Nek Trader">
        <Mark size={76} />
        <Text style={styles.type} numberOfLines={1}>
          {current.text.slice(1, 3)}<Text style={styles.accent}>{current.text.slice(3)}</Text>
          <Text style={styles.cursor}>|</Text>
        </Text>
      </View>
      <Pressable onPress={onFinish} accessibilityRole="button" accessibilityLabel="Skip intro" style={styles.skip}>
        <Text style={styles.skipText}>Skip intro</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  wordmark: { flexDirection: 'row', alignItems: 'center', width: 300, maxWidth: '90%', justifyContent: 'flex-start', gap: 3 },
  type: { fontFamily: display, fontSize: 37, letterSpacing: -1.8, color: colors.text },
  accent: { color: colors.primary },
  cursor: { color: colors.primary, fontSize: 25 },
  skip: { position: 'absolute', bottom: 24, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.line },
  skipText: { fontFamily: strong, color: colors.muted, fontSize: 13 },
});
