import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { solMint, units, withinBalance, type Asset } from './data';
import type { ExitPlan } from './exit-plans';
import { body, colors, display, strong } from './theme';

export function ExitPlanPanel({ assets, selected, plans, ready, error, onSave, onRemove, onReview }: {
  assets: Asset[]; selected?: string; plans: ExitPlan[]; ready: boolean; error: string;
  onSave: (mint: string, threshold: number, amount: string) => void;
  onRemove: (mint: string) => void;
  onReview: (asset: Asset, amount: string) => void;
}) {
  const eligible = assets.filter(asset => asset.mint !== solMint);
  const [mint, setMint] = useState(selected ?? '');
  const asset = eligible.find(token => token.mint === mint) ?? eligible[0];
  const [threshold, setThreshold] = useState('30');
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const valid = asset && ready && /^\d{1,2}$|^100$/.test(threshold) && Number(threshold) > 0
    && /^\d{1,20}(\.\d{1,9})?$/.test(amount) && withinBalance(amount, asset.balance);

  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>Exit plans</Text>
    <Text style={styles.copy}>Set a sell amount and a Flow Pressure threshold. The app checks the one-hour pool reading while it is open.</Text>
    <Text style={styles.copy}>An alert requires 30 minutes of recorded readings below your threshold. Review and sign each swap yourself.</Text>
    {eligible.length ? <>
      <ScrollView horizontal contentContainerStyle={styles.choices} keyboardShouldPersistTaps="handled">
        {eligible.map(token => <Pressable key={token.mint} style={[styles.button, asset?.mint === token.mint && styles.selected]}
          accessibilityRole="button" accessibilityState={{ selected: asset?.mint === token.mint }}
          onPress={() => { setMint(token.mint); setAmount(''); setMessage(''); }}>
          <Text style={styles.label}>{token.symbol}</Text>
        </Pressable>)}
      </ScrollView>
      <View style={styles.fields}>
        <View style={styles.field}><Text style={styles.copy}>Pressure below</Text>
          <TextInput accessibilityLabel="Flow Pressure threshold" style={styles.input} inputMode="numeric" value={threshold}
            onChangeText={setThreshold} maxLength={3} />
        </View>
        <View style={styles.field}><Text style={styles.copy}>Sell amount in {asset?.symbol}</Text>
          <TextInput accessibilityLabel="Planned sell amount" style={styles.input} inputMode="decimal" value={amount}
            onChangeText={setAmount} maxLength={30} />
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !valid }} disabled={!valid}
        style={[styles.button, styles.primary, !valid && styles.disabled]} onPress={() => {
          if (!asset || !valid) return;
          onSave(asset.mint, Number(threshold), amount);
          setMessage('Exit plan saved on this device.');
        }}>
        <Text style={styles.primaryText}>Save exit plan</Text>
      </Pressable>
    </> : <Text style={styles.copy}>A token holding is needed to create an exit plan.</Text>}
    {Boolean(error || message) && <Text accessibilityLiveRegion="polite" style={styles.copy}>{error || message}</Text>}
    {plans.map(plan => {
      const holding = assets.find(item => item.mint === plan.mint);
      const canReview = holding && withinBalance(plan.amount, holding.balance);
      let status = 'Waiting for the first pool reading.';
      if (plan.execution) status = 'A signed exit was confirmed.';
      else if (plan.triggeredAt) status = 'Threshold reached. Review a fresh sell quote.';
      else if (plan.lowSince != null && plan.lastAt != null) status = Math.floor((plan.lastAt - plan.lowSince) / 60_000) + ' of 30 minutes below the threshold.';
      else if (plan.score != null) status = 'Last recorded reading: ' + plan.score + ' / 100.';
      return <View key={plan.mint} style={styles.plan}>
        <Text style={styles.label}>{holding?.symbol ?? 'Previous holding'} · below {plan.threshold} for 30 minutes</Text>
        <Text style={styles.copy}>Planned amount {units(plan.amount)}{plan.triggeredAt ? ' · Alert on ' + new Date(plan.triggeredAt).toLocaleString() : ''}</Text>
        <Text style={styles.copy}>{status}</Text>
        {plan.triggeredAt != null && <Text style={styles.copy}>
          {plan.outcome ? 'Market price moved ' + plan.outcome.change.toFixed(2) + '% from ' + new Date(plan.outcome.from).toLocaleString()
            + ' to ' + new Date(plan.outcome.to).toLocaleString() + '. This compares recorded prices about one week apart.'
            : Date.now() - plan.triggeredAt < 7 * 86_400_000 ? 'A seven-day market comparison appears when enough history is available.'
              : 'A seven-day market comparison is unavailable for this alert.'}
        </Text>}
        <View style={styles.choices}>
          {plan.triggeredAt != null && !plan.execution && canReview && <Pressable accessibilityRole="button" style={[styles.button, styles.primary]}
            onPress={() => onReview(holding, plan.amount)}><Text style={styles.primaryText}>Review sell</Text></Pressable>}
          {plan.execution && <Pressable accessibilityRole="link" style={styles.button}
            onPress={() => void Linking.openURL('https://explorer.solana.com/tx/' + plan.execution!.signature)
              .catch(() => setMessage('Could not open the transaction.'))}>
            <Text style={styles.label}>View signed exit</Text>
          </Pressable>}
          <Pressable accessibilityRole="button" style={styles.button} onPress={() => onRemove(plan.mint)}>
            <Text style={styles.label}>Remove plan</Text>
          </Pressable>
        </View>
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  panel: { gap: 11, padding: 13, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  title: { color: colors.text, fontFamily: display, fontSize: 24 },
  copy: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19 },
  label: { color: colors.text, fontFamily: strong, fontSize: 13 },
  choices: { flexDirection: 'row', gap: 7 },
  fields: { flexDirection: 'row', gap: 8 },
  field: { flex: 1, gap: 3 },
  input: { color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: 8, minHeight: 44, paddingHorizontal: 9 },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 8, paddingHorizontal: 9 },
  selected: { borderColor: colors.primary },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  primaryText: { color: colors.bg, fontFamily: strong, fontSize: 13 },
  disabled: { opacity: 0.48 },
  plan: { gap: 5, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
