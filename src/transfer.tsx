import * as Clipboard from 'expo-clipboard';
import { useRef, useState } from 'react';
import {
  Keyboard, Linking, Modal, Platform, Pressable, ScrollView,
  Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import ScanQrCode from 'lucide-react-native/icons/scan-qr-code';
import QRCode from 'react-native-qrcode-svg';
import { validAddress } from './data';
import { KeyboardFrame } from './keyboard-frame';
import { QrScanner } from './qr-scanner';
import { readRecipient } from './scan';
import { prepareSolTransfer, sendSol } from './seeker';
import { body, colors, display, strong } from './theme';

export type TransferMode = 'send' | 'receive';
const maxLamports = (1n << 64n) - 1n;

function toLamports(input: string) {
  if (!/^\d{1,20}(\.\d{1,9})?$/.test(input)) return 0n;
  const [whole, fraction = ''] = input.split('.');
  const amount = BigInt(whole) * 1_000_000_000n + BigInt(fraction.padEnd(9, '0'));
  return amount > maxLamports ? 0n : amount;
}

function Action({ label, onPress, primary = false, disabled = false }: {
  label: string; onPress: () => void; primary?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.button, primary && styles.primary, (pressed || disabled) && styles.dim]}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

export function WalletTransfer({ mode, owner, onClose, onSent }: {
  mode: TransferMode; owner: string; onClose: () => void; onSent: () => void;
}) {
  const [recipient, setRecipient] = useState('');
  const [input, setInput] = useState('');
  const [review, setReview] = useState<{ recipient: string; input: string; amount: bigint }>();
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const pending = useRef(false);
  const [notice, setNotice] = useState('');
  const [signature, setSignature] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const amount = toLamports(input.trim());
  const destination = recipient.trim();

  function close() {
    if (!pending.current) onClose();
  }

  async function copy() {
    try {
      const copied = await Clipboard.setStringAsync(owner);
      setNotice(copied ? 'Wallet address copied.' : 'Select and copy the address above.');
    } catch {
      setNotice('Select and copy the address above.');
    }
  }

  async function share() {
    try {
      await Share.share({ title: 'Solana wallet address', message: owner });
    } catch {
      setNotice('Could not share the address. You can copy it above.');
    }
  }

  async function approve() {
    if (!review || pending.current || signature || uncertain) return;
    pending.current = true;
    setBusy(true);
    setNotice('');
    let requestedApproval = false;
    try {
      const transfer = await prepareSolTransfer(owner, review.recipient, review.amount);
      requestedApproval = true;
      const result = await sendSol(owner, transfer);
      setSignature(result);
      onSent();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'cancelled' || code === 'request-declined') {
        setNotice('Wallet approval was declined.');
      } else if (requestedApproval) {
        setUncertain(true);
        setNotice('The transfer status is unknown. Check your wallet activity before trying again.');
      } else {
        setNotice(error instanceof Error ? error.message : 'Could not prepare the transfer. Try again.');
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal visible animationType="slide" transparent onRequestClose={close}>
      <KeyboardFrame style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.content}>
            <Text style={styles.network}>Solana mainnet</Text>
            <Text accessibilityRole="header" style={styles.title}>{mode === 'send' ? 'Send SOL' : 'Receive on Solana'}</Text>
            {mode === 'receive' ? (
              <>
                <Text style={styles.copy}>Share this address to receive SOL or tokens on the Solana network.</Text>
                <View accessible accessibilityLabel="QR code for the receiving address" style={styles.qr}>
                  <QRCode value={'solana:' + owner} size={148} quietZone={10} />
                </View>
                <Text selectable style={styles.address}>{owner}</Text>
                <View style={styles.actions}>
                  <Action label="Copy address" primary onPress={() => void copy()} />
                  {Platform.OS !== 'web' && <Action label="Share" onPress={() => void share()} />}
                </View>
              </>
            ) : signature ? (
              <>
                <Text style={styles.copy}>The wallet submitted your SOL transfer. Check its confirmation on Solana Explorer.</Text>
                <Action label="View transaction" primary onPress={() => {
                  void Linking.openURL('https://explorer.solana.com/tx/' + encodeURIComponent(signature))
                    .catch(() => setNotice('Could not open Solana Explorer.'));
                }} />
              </>
            ) : review ? (
              <>
                <Text style={styles.amount}>{review.input} SOL</Text>
                <Text style={styles.label}>From</Text>
                <Text selectable style={styles.address}>{owner}</Text>
                <Text style={styles.label}>To</Text>
                <Text selectable style={styles.address}>{review.recipient}</Text>
                <Text style={styles.copy}>Review the recipient and network fee in your wallet before approving.</Text>
                {!uncertain && <View style={styles.actions}>
                  <Action label="Edit transfer" disabled={busy} onPress={() => { setReview(undefined); setNotice(''); }} />
                  <Action label={busy ? 'Waiting for wallet' : 'Approve in wallet'} primary disabled={busy} onPress={() => void approve()} />
                </View>}
              </>
            ) : (
              <>
                <Text style={styles.label}>Recipient</Text>
                <View style={styles.recipientRow}>
                  <TextInput value={recipient} onChangeText={setRecipient} accessibilityLabel="Recipient Solana address"
                    placeholder="Public Solana address" placeholderTextColor={colors.muted} autoCapitalize="none"
                    autoCorrect={false} style={[styles.input, styles.recipientInput]} />
                  {Platform.OS !== 'web' && <Pressable accessibilityRole="button" accessibilityLabel="Scan the recipient's QR code"
                    style={styles.scanButton} onPress={() => { Keyboard.dismiss(); setScanning(true); }}>
                    <ScanQrCode size={20} color={colors.text} />
                  </Pressable>}
                </View>
                <Text style={styles.label}>Amount in SOL</Text>
                <TextInput value={input} onChangeText={setInput} accessibilityLabel="Amount in SOL" keyboardType="decimal-pad"
                  placeholder="0.00" placeholderTextColor={colors.muted} maxLength={30} style={styles.input} />
                {destination === owner && <Text style={styles.copy}>Enter a different Solana address.</Text>}
                <Action label="Review send" primary disabled={!amount || destination === owner || !validAddress(destination)}
                  onPress={() => { Keyboard.dismiss(); setReview({ recipient: destination, input: input.trim(), amount }); }} />
              </>
            )}
            {notice ? <Text accessibilityLiveRegion="polite" style={styles.copy}>{notice}</Text> : null}
            <Action label="Close" disabled={busy} onPress={close} />
          </ScrollView>
        </View>
      </KeyboardFrame>
      {scanning && <QrScanner title="Scan recipient" hint="Point at a Solana wallet address or a solana: payment code."
        onClose={() => setScanning(false)} onCode={data => {
          const address = readRecipient(data);
          if (!address) return 'That QR code is not a Solana wallet address.';
          setRecipient(address);
          setScanning(false);
        }} />}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: '#000A' },
  sheet: { width: '100%', maxWidth: 505, maxHeight: '90%', backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  content: { padding: 18, paddingBottom: 27, gap: 10 },
  network: { color: colors.primary, fontFamily: strong, fontSize: 12 },
  title: { color: colors.text, fontFamily: display, fontSize: 27 },
  copy: { color: colors.muted, fontFamily: body, fontSize: 14, lineHeight: 20 },
  label: { color: colors.muted, fontFamily: strong, fontSize: 13 },
  address: { color: colors.text, fontFamily: 'monospace', fontSize: 13, lineHeight: 21 },
  qr: { alignSelf: 'center', padding: 6, backgroundColor: '#FFF', borderRadius: 10 },
  amount: { color: colors.text, fontFamily: display, fontSize: 22, fontVariant: ['tabular-nums'] },
  input: { color: colors.text, minHeight: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 10, fontFamily: body, fontSize: 16 },
  recipientRow: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  recipientInput: { flex: 1 },
  scanButton: { width: 50, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, borderColor: colors.line, borderWidth: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 46, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 10, backgroundColor: colors.raised },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  buttonText: { fontFamily: strong, color: colors.text, fontSize: 13 },
  primaryText: { color: colors.bg },
  dim: { opacity: 0.62 },
});
