import SendHorizontal from 'lucide-react-native/icons/send-horizontal';
import Sparkles from 'lucide-react-native/icons/sparkles';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { origin, validAddress, type Asset } from './data';
import { body, colors, display, strong } from './theme';

type Turn = { role: 'user' | 'assistant'; text: string; failed?: boolean };

/** Bold (**text**) inside one line of an answer. */
function Line({ text, style }: { text: string; style: object }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return <Text style={style}>{parts.map((part, index) => part.startsWith('**') && part.endsWith('**')
    ? <Text key={index} style={styles.bold}>{part.slice(2, -2)}</Text> : part)}</Text>;
}

/** A short markdown answer: paragraphs, "- " bullets and bold. */
function Answer({ text }: { text: string }) {
  return <View style={styles.answer}>{text.split('\n').map(line => line.trimEnd()).filter((line, index, lines) => line || lines[index - 1])
    .map((line, index) => {
      const bullet = /^\s*[-*•]\s+/.test(line);
      const heading = /^#{1,3}\s+/.test(line);
      const clean = line.replace(/^\s*[-*•]\s+/, '').replace(/^#{1,3}\s+/, '');
      if (!clean) return <View key={index} style={styles.gap} />;
      return bullet ? <View key={index} style={styles.bulletRow}><Text style={styles.bulletDot}>•</Text><Line text={clean} style={styles.answerText} /></View>
        : <Line key={index} text={clean} style={heading ? [styles.answerText, styles.bold] : styles.answerText} />;
    })}</View>;
}

/** Nec AI inside NecTrader: ask about your holdings or paste a contract address. Answers come only from NecFlow data. */
export function NecAIChat({ holdings }: { holdings: Asset[] }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const top = holdings.filter(asset => asset.symbol).slice(0, 3).map(asset => asset.symbol);
  const starters = [
    'Which of my holdings are followable and which are dead?',
    top[0] ? `Are people moving in or out of ${top[0]}?` : 'Where are big communities moving right now?',
  ];

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    const address = validAddress(text) ? text : undefined;
    const asked = address ? `Read the community of the token with contract address ${address}: are people moving in, out, or is it dead? Where did its buyers come from and where did its sellers go?` : text;
    const history: Turn[] = [...turns.filter(turn => !turn.failed), { role: 'user', text: asked }];
    setTurns([...turns, { role: 'user', text }]);
    setDraft('');
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 115_000);
    try {
      const response = await fetch(origin + '/api/agent', {
        method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: history.slice(-12).map(turn => ({ role: turn.role, text: turn.text })),
          holdings: holdings.slice(0, 20).map(asset => ({ symbol: asset.symbol, mint: asset.mint, value: asset.value })),
        }),
      });
      const raw = await response.text();
      let answer = '';
      let problem = '';
      for (const line of raw.split('\n')) {
        if (!line.trim()) continue;
        try {
          const event = JSON.parse(line) as { type?: string; text?: string; error?: string };
          if (event.type === 'answer' && event.text) answer = event.text;
          else if (event.type === 'error' && event.text) problem = event.text;
          else if (event.error) problem = event.error;
        } catch {
          // A partial line at the end is ignored.
        }
      }
      setTurns(current => [...current, answer ? { role: 'assistant', text: answer }
        : { role: 'assistant', text: problem || 'Nec AI could not answer that. Try again.', failed: true }]);
    } catch {
      setTurns(current => [...current, { role: 'assistant', text: controller.signal.aborted
        ? 'That took too long. Try a narrower question.' : 'Nec AI is unreachable. Check your connection and try again.', failed: true }]);
    } finally {
      clearTimeout(timer);
      request.current = null;
      setBusy(false);
    }
  }

  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <Sparkles size={18} color={colors.primary} />
        <Text accessibilityRole="header" style={styles.title}>Nec AI</Text>
      </View>
      <Text style={styles.copy}>Ask about your holdings or paste a contract address. Answers come only from NecFlow data.</Text>
      {!turns.length && <View style={styles.starters}>
        {starters.map(starter => <Pressable key={starter} accessibilityRole="button" style={styles.starter}
          onPress={() => void ask(starter)}>
          <Text style={styles.starterText}>{starter}</Text>
        </Pressable>)}
      </View>}
      {turns.map((turn, index) => turn.role === 'user'
        ? <View key={index} style={styles.user}><Text style={styles.userText}>{turn.text}</Text></View>
        : turn.failed ? <Text key={index} style={styles.failed}>{turn.text}</Text> : <Answer key={index} text={turn.text} />)}
      {busy && <View style={styles.thinking}><ActivityIndicator color={colors.primary} /><Text style={styles.copy}>Reading NecFlow data…</Text></View>}
      <View style={styles.composer}>
        <TextInput accessibilityLabel="Ask Nec AI" style={styles.input} value={draft} onChangeText={setDraft} multiline maxLength={600}
          placeholder="Ask, or paste a contract address" placeholderTextColor={colors.muted} editable={!busy}
          onSubmitEditing={() => void ask(draft)} blurOnSubmit returnKeyType="send" />
        <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={busy || !draft.trim()} onPress={() => void ask(draft)}
          style={[styles.send, (busy || !draft.trim()) && styles.dim]}>
          <SendHorizontal size={18} color={colors.bg} />
        </Pressable>
      </View>
      {turns.length > 0 && !busy && <Pressable accessibilityRole="button" onPress={() => setTurns([])} style={styles.clear}>
        <Text style={styles.clearText}>New chat</Text>
      </Pressable>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12, padding: 13, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  head: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { color: colors.text, fontFamily: display, fontSize: 24 },
  copy: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19 },
  starters: { gap: 7 },
  starter: { padding: 11, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg },
  starterText: { color: colors.text, fontFamily: strong, fontSize: 13 },
  user: { alignSelf: 'flex-end', maxWidth: '88%', padding: 10, borderRadius: 12, backgroundColor: colors.raised },
  userText: { color: colors.text, fontFamily: body, fontSize: 14, lineHeight: 20 },
  answer: { gap: 6 },
  answerText: { flexShrink: 1, color: colors.text, fontFamily: body, fontSize: 14, lineHeight: 21 },
  bold: { fontFamily: strong },
  bulletRow: { flexDirection: 'row', gap: 7, paddingRight: 6 },
  bulletDot: { color: colors.primary, fontFamily: strong, fontSize: 14, lineHeight: 21 },
  gap: { height: 2 },
  failed: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19, fontStyle: 'italic' },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 7 },
  input: { flex: 1, minHeight: 46, maxHeight: 120, color: colors.text, fontFamily: body, fontSize: 14, borderWidth: 1, borderColor: colors.line,
    borderRadius: 10, paddingHorizontal: 11, paddingVertical: 10, backgroundColor: colors.bg },
  send: { width: 46, height: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  dim: { opacity: 0.5 },
  clear: { alignSelf: 'center', padding: 6 },
  clearText: { color: colors.muted, fontFamily: strong, fontSize: 12 },
});
