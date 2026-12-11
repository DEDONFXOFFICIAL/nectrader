import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import Flashlight from 'lucide-react-native/icons/flashlight';
import X from 'lucide-react-native/icons/x';
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { body, colors, display, strong } from './theme';

/**
 * Full-screen QR scanner. `onCode` returns an error message to keep scanning,
 * or nothing once the code was used (the caller then closes the scanner).
 */
export function QrScanner({ title, hint, onCode, onClose }: {
  title: string; hint: string; onCode: (data: string) => string | void; onClose: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [problem, setProblem] = useState('');
  const handled = useRef(false);
  const last = useRef({ data: '', at: 0 });

  useEffect(() => {
    // Ask once on open; a refusal then shows the explanation and a way back.
    if (permission && !permission.granted && permission.canAskAgain && permission.status === 'undetermined') void requestPermission();
  }, [permission, requestPermission]);

  function scanned({ data }: BarcodeScanningResult) {
    if (handled.current || !data) return;
    const now = Date.now();
    // The same code fires many times a second; only re-read a refused code after a pause.
    if (data === last.current.data && now - last.current.at < 2500) return;
    last.current = { data, at: now };
    const error = onCode(data);
    if (error) { setProblem(error); return; }
    handled.current = true;
  }

  const granted = permission?.granted;
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.screen}>
        {granted && <CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={scanned} />}
        <SafeAreaView style={styles.layer} pointerEvents="box-none">
          <View style={styles.top}>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close scanner" hitSlop={10} style={styles.round} onPress={onClose}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          {granted ? <>
            <View style={styles.frameArea} pointerEvents="none">
              <View style={styles.frame}>
                <View style={[styles.corner, styles.topLeft]} /><View style={[styles.corner, styles.topRight]} />
                <View style={[styles.corner, styles.bottomLeft]} /><View style={[styles.corner, styles.bottomRight]} />
              </View>
            </View>
            <View style={styles.bottom}>
              <Text accessibilityLiveRegion="polite" style={[styles.hint, problem ? styles.problem : null]}>{problem || hint}</Text>
              {Platform.OS !== 'web' && <Pressable accessibilityRole="switch" accessibilityState={{ checked: torch }}
                accessibilityLabel="Flashlight" style={[styles.round, torch && styles.on]} onPress={() => setTorch(value => !value)}>
                <Flashlight size={20} color={torch ? colors.bg : colors.text} />
              </Pressable>}
            </View>
          </> : (
            <View style={styles.ask}>
              <Text style={styles.askTitle}>{permission ? 'Camera access is off' : 'Opening the camera…'}</Text>
              {permission && <>
                <Text style={styles.askHint}>NecTrader uses the camera only to read QR codes. Nothing is recorded or sent.</Text>
                <Pressable accessibilityRole="button" style={styles.button} onPress={() => {
                  if (permission.canAskAgain) void requestPermission();
                  else void Linking.openSettings();
                }}>
                  <Text style={styles.buttonText}>{permission.canAskAgain ? 'Allow camera' : 'Open settings'}</Text>
                </Pressable>
              </>}
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const edge = 34;
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  layer: { flex: 1, paddingHorizontal: 18 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 14, gap: 12 },
  title: { flex: 1, color: colors.text, fontFamily: display, fontSize: 21, letterSpacing: -0.5 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000A', borderColor: '#FFFFFF33', borderWidth: 1 },
  on: { backgroundColor: colors.primary, borderColor: colors.primary },
  frameArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 250, height: 250 },
  corner: { position: 'absolute', width: edge, height: edge, borderColor: colors.primary },
  topLeft: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 14 },
  topRight: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 14 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 14 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 14 },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 26 },
  hint: { flex: 1, color: colors.text, fontFamily: body, fontSize: 14, lineHeight: 20, backgroundColor: '#000A', borderRadius: 12, padding: 12, overflow: 'hidden' },
  problem: { color: colors.red },
  askHint: { color: colors.muted, fontFamily: body, fontSize: 14, lineHeight: 20 },
  ask: { flex: 1, justifyContent: 'center', gap: 14 },
  askTitle: { color: colors.text, fontFamily: display, fontSize: 22 },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  buttonText: { color: colors.bg, fontFamily: strong, fontSize: 15 },
});
