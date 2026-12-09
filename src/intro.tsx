import { useEffect, useState } from 'react';
import { AccessibilityInfo, Image, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type DerivedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { colors, display } from './theme';

const mark = require('../assets/nek-mark.png');
type Beat = { suffix: string; duration: number; blink?: boolean };
const logoHold = 780;
const logoSettled = 1580;
const join = -4;
const lineHeight = 48;
const type = (word: string, interval: number, hold: number): Beat[] =>
  Array.from({ length: word.length }, (_, i) => i + 1 === word.length
    ? { suffix: word, duration: hold, blink: true }
    : { suffix: word.slice(0, i + 1), duration: interval });
const beats: Beat[] = [
  { suffix: '', duration: 1740 },
  ...type('Flow', 145, 1560),
  ...[3, 2, 1].map(length => ({ suffix: 'Flow'.slice(0, length), duration: 105 })),
  { suffix: '', duration: 330, blink: true },
  ...type('Trader', 142, 1420),
];
const phrases = [...new Set(beats.map(beat => beat.suffix))];
const finalPhrase = phrases.indexOf('Trader');
let sequenceEnd = 0;
const timeline = beats.map(({ suffix, duration, blink }) => {
  const start = sequenceEnd;
  sequenceEnd += duration;
  return { start, phrase: phrases.indexOf(suffix), blink: Boolean(blink) };
});
const duration = sequenceEnd + 260;
const morphEase = Easing.inOut(Easing.cubic);
const settleEase = Easing.out(Easing.cubic);

function progress(time: number, from: number, to: number) {
  'worklet';
  return Math.min(1, Math.max(0, (time - from) / (to - from)));
}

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

function Word({ suffix, index, visible, onMeasure }: {
  suffix: string; index: number; visible: DerivedValue<number>; onMeasure: (width: number) => void;
}) {
  const opacity = useAnimatedStyle(() => ({ opacity: visible.value === index ? 1 : 0 }));
  return (
    <Animated.Text allowFontScaling={false} onLayout={event => onMeasure(event.nativeEvent.layout.width)} style={[styles.type, opacity]}>
      ec<Text style={styles.accent}>{suffix}</Text>
    </Animated.Text>
  );
}

export function Intro({ onFinish }: { onFinish: () => void }) {
  const [width, setWidth] = useState(0);
  const [widths, setWidths] = useState<number[]>(() => phrases.map(() => 0));
  const [reduce, setReduce] = useState<boolean>();
  const elapsed = useSharedValue(0);
  const stageWidth = width || 360;
  const markSize = Math.min(74, stageWidth * 0.22);
  const bigScale = Math.min(stageWidth * 0.62, 235) / markSize;
  const ready = width > 0 && widths.every(value => value > 0) && reduce !== undefined;
  const shrink = useDerivedValue(() => reduce ? 1 : morphEase(progress(elapsed.value, logoHold, logoSettled)));
  const beat = useDerivedValue(() => {
    let index = timeline.length - 1;
    while (index > 0 && elapsed.value < timeline[index].start) index--;
    return index;
  });
  const visible = useDerivedValue(() => reduce ? finalPhrase : timeline[beat.value].phrase);
  const stage = useAnimatedStyle(() => {
    const currentWidth = widths[visible.value];
    const index = beat.value;
    const previousWidth = reduce || index === 0 ? currentWidth : widths[timeline[index - 1].phrase];
    const settle = settleEase(progress(elapsed.value, timeline[index].start, timeline[index].start + 85));
    const wordWidth = previousWidth + (currentWidth - previousWidth) * settle;
    return {
      opacity: !ready ? 0 : reduce ? 1 : 1 - settleEase(progress(elapsed.value, duration - 260, duration)),
      transform: [{ translateX: -(markSize + (wordWidth + join) * shrink.value) / 2 }],
    };
  });
  const markScale = useAnimatedStyle(() => ({ transform: [{ scale: bigScale + (1 - bigScale) * shrink.value }] }));
  const word = useAnimatedStyle(() => ({ opacity: reduce ? 1 : progress(elapsed.value, 1170, logoSettled) }));
  const caret = useAnimatedStyle(() => {
    const { start, blink } = timeline[beat.value];
    const cycle = (elapsed.value - start) % 680;
    const blinkOpacity = 1 - progress(cycle, 340, 425) + progress(cycle, 600, 675);
    return {
      opacity: reduce || elapsed.value < logoSettled ? 0 : blink ? blinkOpacity : 1,
      transform: [{ translateX: widths[visible.value] + 3 }],
    };
  });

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

  useEffect(() => {
    if (!ready) return;
    if (reduce) {
      const timer = setTimeout(onFinish, 420);
      return () => clearTimeout(timer);
    }
    elapsed.value = 0;
    elapsed.value = withTiming(duration, { duration, easing: Easing.linear }, finished => {
      if (finished) scheduleOnRN(onFinish);
    });
    return () => cancelAnimation(elapsed);
  }, [ready, reduce, elapsed, onFinish]);

  return (
    <View style={styles.screen} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View style={[styles.anchor, { width: markSize + 220 }, stage]} accessible accessibilityLabel="NecTrader">
        <Animated.View style={[styles.mark, markScale]}><Mark size={markSize} /></Animated.View>
        <Animated.View importantForAccessibility="no-hide-descendants" aria-hidden style={[styles.words, { left: markSize + join }, word]}>
          {phrases.map((suffix, index) => (
            <Word key={suffix} suffix={suffix} index={index} visible={visible} onMeasure={measured => {
              setWidths(previous => previous[index] === measured ? previous : previous.map((value, i) => i === index ? measured : value));
            }} />
          ))}
          <Animated.View style={[styles.cursor, caret]} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  anchor: { position: 'absolute', left: '50%', top: '50%', marginTop: -lineHeight / 2, height: lineHeight, justifyContent: 'center' },
  mark: { alignSelf: 'flex-start' },
  words: { position: 'absolute', top: 0, right: 0, height: lineHeight },
  type: { position: 'absolute', left: 0, top: 0, fontFamily: display, fontSize: 37, lineHeight, includeFontPadding: false, letterSpacing: -1.8, color: colors.text },
  accent: { color: colors.primary },
  cursor: { position: 'absolute', left: 0, top: 12, bottom: 9, width: 2, backgroundColor: colors.primary },
});
