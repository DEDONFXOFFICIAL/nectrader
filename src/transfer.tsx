import * as Clipboard from 'expo-clipboard';
import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView,
  Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { validAddress, type Wallet } from './data';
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

export function WalletTransfer({ mode, wallet, onClose, onConnect, onSent }: {
  mode: TransferMode; wallet: Wallet; onClose: () => void; onConnect: () => void; onSent: () => void;
}) {
  const owner = wallet.kind === 'preview' ? undefined : wallet.address;
  const canSend = wallet.kind === 'seeker' && Platform.OS === 'android';
  const [recipient, setRecipient] = useState('');
  const [input, setInput] = useState('');
  const [review, setReview] = useState<{ recipient: string; input: string; amount: bigint }>();
  const [busy, setBusy] = useState(false);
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
    if (!owner) return;
    try {
      const copied = await Clipboard.setStringAsync(owner);
      setNotice(copied ? 'Wallet address copied.' : 'Select and copy the address above.');
    } catch {
      setNotice('Select and copy the address above.');
    }
  }

  async function share() {
    if (!owner) return;
    try {
      await Share.share({ title: 'Solana wallet address', message: owner });
    } catch {
      setNotice('Could not share the address. You can copy it above.');
    }
  }

  async function approve() {
    if (!canSend || !owner || !review || pending.current || signature || uncertain) return;
    pending.current = true;
    setBusy(true);
    setNotice('');
    let requestedApproval = false;
    try {
      const transfer = await prepareSolTransfer(owner, review.recipient, review.amount);
      requestedApproval = true;
      const result = await sendSol(transfer);
      setSignature(result);
      onSent();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'cancelled' || code === 'not-signed') {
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
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text style={styles.network}>Solana mainnet</Text>
            <Text accessibilityRole="header" style={styles.title}>{mode === 'send' ? 'Send SOL' : 'Receive on Solana'}</Text>
            {mode === 'receive' ? owner ? (
              <>
                <Text style={styles.copy}>{wallet.kind === 'watch' ? 'This is the public address you added in view-only mode.' :
                  'Share this address to receive SOL or tokens on the Solana network.'}</Text>
                <View accessible accessibilityLabel="QR code for the receiving address" style={styles.qr}>
                  <QRCode value={'solana:' + owner} size={148} quietZone={10} />
                </View>
                <Text selectable style={styles.address}>{owner}</Text>
                <View style={styles.actions}>
                  <Action label="Copy address" primary onPress={() => void copy()} />
                  {Platform.OS !== 'web' && <Action label="Share" onPress={() => void share()} />}
                </View>
              </>
            ) : (
              <>
                <Text style={styles.copy}>Connect your Seeker wallet to get a receiving address.</Text>
                <Action label="Connect Seeker wallet" primary onPress={onConnect} />
              </>
            ) : !canSend ? (
              <>
                <Text style={styles.copy}>{wallet.kind === 'watch' ? 'This wallet is view-only. Connect your Seeker wallet to send SOL.' :
                  'Connect a Seeker wallet to send SOL on Solana mainnet.'}</Text>
                <Action label="Connect Seeker wallet" primary onPress={onConnect} />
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
                <Text style={styles.copy}>Review the recipient and network fee in Seeker before approving.</Text>
                {!uncertain && <View style={styles.actions}>
                  <Action label="Edit transfer" disabled={busy} onPress={() => { setReview(undefined); setNotice(''); }} />
                  <Action label={busy ? 'Waiting for wallet' : 'Approve in Seeker'} primary disabled={busy} onPress={() => void approve()} />
                </View>}
              </>
            ) : (
              <>
                <Text style={styles.label}>Recipient</Text>
                <TextInput value={recipient} onChangeText={setRecipient} accessibilityLabel="Recipient Solana address"
                  placeholder="Public Solana address" placeholderTextColor={colors.muted} autoCapitalize="none"
                  autoCorrect={false} style={styles.input} />
                <Text style={styles.label}>Amount in SOL</Text>
                <TextInput value={input} onChangeText={setInput} accessibilityLabel="Amount in SOL" keyboardType="decimal-pad"
                  placeholder="0.00" placeholderTextColor={colors.muted} maxLength={30} style={styles.input} />
                {destination === owner && <Text style={styles.copy}>Enter a different Solana address.</Text>}
                <Action label="Review send" primary disabled={!amount || destination === owner || !validAddress(destination)}
                  onPress={() => setReview({ recipient: destination, input: input.trim(), amount })} />
              </>
            )}
            {notice ? <Text accessibilityLiveRegion="polite" style={styles.copy}>{notice}</Text> : null}
            <Action label="Close" disabled={busy} onPress={close} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 46, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 10, backgroundColor: colors.raised },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  buttonText: { fontFamily: strong, color: colors.text, fontSize: 13 },
  primaryText: { color: colors.bg },
  dim: { opacity: 0.62 },
});
