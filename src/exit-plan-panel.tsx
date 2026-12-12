import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { solMint, units, withinBalance, type Asset } from './data';
import { priceText, targets, type Entries, type ExitPlan } from './exit-plans';
import { body, colors, display, strong } from './theme';

const percent = /^\d{1,4}(\.\d{1,2})?$/;

export function ExitPlanPanel({ assets, selected, plans, entries, ready, error, onSave, onRemove, onReview }: {
  assets: Asset[]; selected?: string; plans: ExitPlan[]; entries: Entries; ready: boolean; error: string;
  onSave: (plan: Omit<ExitPlan, 'createdAt'>) => void;
  onRemove: (mint: string) => void;
  onReview: (asset: Asset, amount: string) => void;
}) {
  const eligible = assets.filter(asset => asset.mint !== solMint);
  const [mint, setMint] = useState(selected ?? '');
  const asset = eligible.find(token => token.mint === mint) ?? eligible[0];
  const [takeProfit, setTakeProfit] = useState('50');
  const [stopLoss, setStopLoss] = useState('');
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const bought = asset ? entries[asset.mint] : undefined;
  const entry = bought?.price ?? asset?.price;
  const up = percent.test(takeProfit) && Number(takeProfit) > 0 ? Number(takeProfit) : undefined;
  const down = percent.test(stopLoss) && Number(stopLoss) > 0 && Number(stopLoss) < 100 ? Number(stopLoss) : undefined;
  const sell = amount || asset?.balance || '';
  const valid = Boolean(asset && ready && entry && (up || down) && /^\d{1,20}(\.\d{1,9})?$/.test(sell) && withinBalance(sell, asset.balance)
    && (!takeProfit || up) && (!stopLoss || down));
  const preview = entry ? targets({ entry, takeProfit: up, stopLoss: down }) : undefined;

  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>Exit plans</Text>
    <Text style={styles.copy}>Get notified when a holding reaches your take-profit or stop-loss, measured from what you paid.</Text>
    {eligible.length ? <>
      <ScrollView horizontal contentContainerStyle={styles.choices} keyboardShouldPersistTaps="handled">
        {eligible.map(token => <Pressable key={token.mint} style={[styles.button, asset?.mint === token.mint && styles.selected]}
          accessibilityRole="button" accessibilityState={{ selected: asset?.mint === token.mint }}
          onPress={() => { setMint(token.mint); setAmount(''); setMessage(''); }}>
          <Text style={styles.label}>{token.symbol}</Text>
        </Pressable>)}
      </ScrollView>
      {asset && <View style={styles.entry}>
        <Text style={styles.label}>{entry ? `Entry ${priceText(entry)}` : 'No price for this token yet'}</Text>
        <Text style={styles.copy}>{bought ? `Average price you paid in NecTrader since ${new Date(bought.at).toLocaleDateString()}.`
          : entry ? 'No NecTrader buy recorded for this token, so the entry is today’s price.' : 'CoinGecko has no price for it, so a plan cannot be set.'}
          {asset.price && entry ? ` Now ${priceText(asset.price)} (${asset.price >= entry ? '+' : ''}${((asset.price / entry - 1) * 100).toFixed(1)}%).` : ''}</Text>
      </View>}
      <View style={styles.fields}>
        <View style={styles.field}><Text style={styles.copy}>Take profit at +%</Text>
          <TextInput accessibilityLabel="Take profit percent" style={styles.input} inputMode="decimal" value={takeProfit}
            onChangeText={setTakeProfit} maxLength={7} placeholder="None" placeholderTextColor={colors.muted} />
          {preview?.up !== undefined && <Text style={styles.copy}>{priceText(preview.up)}</Text>}
        </View>
        <View style={styles.field}><Text style={styles.copy}>Stop loss at −%</Text>
          <TextInput accessibilityLabel="Stop loss percent" style={styles.input} inputMode="decimal" value={stopLoss}
            onChangeText={setStopLoss} maxLength={5} placeholder="None" placeholderTextColor={colors.muted} />
          {preview?.down !== undefined && <Text style={styles.copy}>{priceText(preview.down)}</Text>}
        </View>
      </View>
      <View style={styles.field}><Text style={styles.copy}>Sell amount in {asset?.symbol}</Text>
        <TextInput accessibilityLabel="Planned sell amount" style={styles.input} inputMode="decimal" value={amount}
          onChangeText={setAmount} maxLength={30} placeholder={asset ? units(asset.balance) + ' (all)' : ''} placeholderTextColor={colors.muted} />
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !valid }} disabled={!valid}
        style={[styles.button, styles.primary, !valid && styles.disabled]} onPress={() => {
          if (!asset || !valid || !entry) return;
          onSave({ mint: asset.mint, symbol: asset.symbol, amount: sell, entry, entrySource: bought ? 'swap' : 'market', takeProfit: up, stopLoss: down });
          setMessage('Exit plan saved. You will be notified when a target is reached.');
        }}>
        <Text style={styles.primaryText}>Save exit plan</Text>
      </Pressable>
    </> : <Text style={styles.copy}>A token holding is needed to create an exit plan.</Text>}
    {Boolean(error || message) && <Text accessibilityLiveRegion="polite" style={styles.copy}>{error || message}</Text>}
    {plans.map(plan => {
      const holding = assets.find(item => item.mint === plan.mint);
      const canReview = holding && withinBalance(plan.amount, holding.balance);
      const { up: high, down: low } = targets(plan);
      const now = holding?.price ?? plan.lastPrice;
      const status = plan.execution ? 'Sold. The exit was confirmed on Solana.'
        : plan.hit ? `${plan.hit.kind === 'take-profit' ? 'Take-profit' : 'Stop-loss'} reached at ${priceText(plan.hit.price)} on ${new Date(plan.hit.at).toLocaleString()}.`
          : now ? `Watching. Now ${priceText(now)} (${now >= plan.entry ? '+' : ''}${((now / plan.entry - 1) * 100).toFixed(1)}% from entry).` : 'Watching for the first price.';
      return <View key={plan.mint} style={styles.plan}>
        <Text style={styles.label}>{plan.symbol} · entry {priceText(plan.entry)}</Text>
        <Text style={styles.copy}>{[high !== undefined && `Take profit ${priceText(high)} (+${plan.takeProfit}%)`,
          low !== undefined && `Stop loss ${priceText(low)} (−${plan.stopLoss}%)`].filter(Boolean).join(' · ')}</Text>
        <Text style={styles.copy}>Sell {units(plan.amount)} {plan.symbol}. {status}</Text>
        <View style={styles.choices}>
          {plan.hit && !plan.execution && canReview && <Pressable accessibilityRole="button" style={[styles.button, styles.primary]}
            onPress={() => onReview(holding, plan.amount)}><Text style={styles.primaryText}>Review sell</Text></Pressable>}
          {plan.execution && <Pressable accessibilityRole="link" style={styles.button}
            onPress={() => void Linking.openURL('https://explorer.solana.com/tx/' + plan.execution!.signature)
              .catch(() => setMessage('Could not open the transaction.'))}>
            <Text style={styles.label}>View exit</Text>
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
  entry: { gap: 3, padding: 10, borderRadius: 9, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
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
