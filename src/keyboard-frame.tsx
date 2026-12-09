import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, View, type StyleProp, type ViewStyle } from 'react-native';

export function KeyboardFrame({ children, style }: { children: ReactNode; style: StyleProp<ViewStyle> }) {
  const initialHeight = useRef(0);
  const [viewport, setViewport] = useState(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS === 'ios') return;
    if (Platform.OS === 'web') {
      const visual = window.visualViewport;
      if (!visual) return;
      let frame = 0;
      const update = () => {
        if (visual.scale !== 1) return;
        setKeyboardHeight(Math.max(0, document.documentElement.clientHeight - visual.height - visual.offsetTop));
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          if (document.activeElement instanceof HTMLInputElement)
            document.activeElement.scrollIntoView({ block: 'nearest' });
        });
      };
      visual.addEventListener('resize', update);
      visual.addEventListener('scroll', update);
      update();
      return () => {
        cancelAnimationFrame(frame);
        visual.removeEventListener('resize', update);
        visual.removeEventListener('scroll', update);
      };
    }
    const show = Keyboard.addListener('keyboardDidShow', event => setKeyboardHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    setKeyboardHeight(Keyboard.metrics()?.height ?? 0);
    return () => { show.remove(); hide.remove(); };
  }, []);

  if (Platform.OS === 'ios') return <KeyboardAvoidingView behavior="padding" style={style}>{children}</KeyboardAvoidingView>;
  // Android may already shrink the dialog. Only account for the portion that still overlaps.
  const resized = Platform.OS === 'android' && viewport ? Math.max(0, initialHeight.current - viewport) : 0;
  const paddingBottom = Math.max(0, keyboardHeight - resized);
  return <View style={[style, { paddingBottom }]} onLayout={event => {
    const { height } = event.nativeEvent.layout;
    if (Platform.OS === 'android' && !Keyboard.isVisible())
      initialHeight.current = Math.max(height, initialHeight.current);
    setViewport(height);
  }}>{children}</View>;
}
