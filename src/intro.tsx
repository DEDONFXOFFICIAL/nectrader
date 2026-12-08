import { useEffect, useState } from 'react';
import { AccessibilityInfo, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, cancelAnimation, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { colors, display } from './theme';

const mark = require('../assets/nek-mark.png');
type Frame = { suffix: string; hold: number; typing?: boolean };
const type = (text: string, hold: number): Frame[] =>
  Array.from({ length: text.length }, (_, index) => ({ suffix: text.slice(0, index + 1), hold, typing: true }));
const logoHold = 900;
const shrinkTime = 800;
const frames = [
  { suffix: '', hold: logoHold + shrinkTime + 380 },
  ...type('Flow', 165),
  { suffix: 'Flow', hold: 1500 },
  ...[3, 2, 1, 0].map(length => ({ suffix: 'Flow'.slice(0, length), hold: 110, typing: true })),
  { suffix: '', hold: 390 },
  ...type('Trader', 150),
  { suffix: 'Trader', hold: 1550 },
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
  const { width } = useWindowDimensions();
  const [prefixWidth, setPrefixWidth] = useState(0);
  const [reduce, setReduce] = useState<boolean>();
  const [frame, setFrame] = useState(0);
  const shrink = useSharedValue(0);
  const fade = useSharedValue(1);
  const markSize = Math.min(74, width * 0.22);
  const bigScale = Math.min(width * 0.62, 235) / markSize;
  const current = reduce ? { suffix: 'Trader', hold: 420 } : frames[frame];
  const markPosition = useAnimatedStyle(() => ({ transform: [{ translateX: (prefixWidth + 3) / 2 * (1 - shrink.value) }] }));
  const markScale = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(shrink.value, [0, 1], [bigScale, 1]) }] }));
  const word = useAnimatedStyle(() => ({ opacity: interpolate(shrink.value, [0, 0.72, 1], [0, 0, 1]) }));
  const screen = useAnimatedStyle(() => ({ opacity: fade.value }));

  useEffect(() => {
    let active = true;
    let changed = false;
    void AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (active && !changed) setReduce(reduce);
    }).catch(() => { if (active && !changed) setReduce(false); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', reduce => {
      changed = true;
      setReduce(reduce);
    });
    return () => { active = false; subscription.remove(); };
  }, []);

  const ready = prefixWidth > 0 && reduce !== undefined;
  useEffect(() => {
    if (!ready || reduce) return;
    const timer = setTimeout(() => {
      shrink.value = withTiming(1, { duration: shrinkTime, easing: Easing.out(Easing.cubic) });
    }, logoHold);
    return () => { clearTimeout(timer); cancelAnimation(shrink); };
  }, [ready, reduce, shrink]);

  useEffect(() => {
    if (!ready) return;
    let finish: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      if (reduce) onFinish();
      else if (frame < frames.length - 1) setFrame(frame + 1);
      else {
        fade.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) });
        finish = setTimeout(onFinish, 240);
      }
    }, current.hold);
    return () => { clearTimeout(timer); clearTimeout(finish); cancelAnimation(fade); };
  }, [ready, current.hold, fade, frame, onFinish, reduce]);

  return (
    <View style={styles.screen}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.measure}>
        <Text allowFontScaling={false} onLayout={event => setPrefixWidth(event.nativeEvent.layout.width)} style={styles.type}>ec</Text>
      </View>
      {ready && (
        <Animated.View style={[styles.wordmark, screen]} accessible accessibilityLabel="NecTrader">
          <Animated.View style={reduce ? undefined : markPosition}>
            <Animated.View style={reduce ? undefined : markScale}><Mark size={markSize} /></Animated.View>
          </Animated.View>
          <Animated.View style={reduce ? undefined : word}>
            <Text allowFontScaling={false} style={styles.type}>ec<Text style={styles.accent}>{current.suffix}</Text></Text>
            {'typing' in current && current.typing && <View style={styles.cursor} />}
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  measure: { position: 'absolute', opacity: 0 },
  wordmark: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  type: { fontFamily: display, fontSize: 37, letterSpacing: -1.8, color: colors.text },
  accent: { color: colors.primary },
  cursor: { position: 'absolute', right: -5, top: '24%', bottom: '18%', width: 2, backgroundColor: colors.primary },
});
