import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import BellOff from 'lucide-react-native/icons/bell-off';
import Trash2 from 'lucide-react-native/icons/trash-2';
import X from 'lucide-react-native/icons/x';
import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Note, useInbox } from './inbox';
import { body, colors, display, strong } from './theme';

const when = (at: number) => {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes + ' min ago';
  if (minutes < 24 * 60) return Math.round(minutes / 60) + ' h ago';
  return new Date(at).toLocaleDateString();
};
const kinds: Record<Note['kind'], string> = { community: 'Community move', alert: 'Rotation alert', price: 'Exit plan', swap: 'Swap' };

/** The notification centre: a pop-up list; opening one shows its full brief, marks it read and offers its next step. */
export function InboxSheet({ inbox, opened, onOpenToken, onClose }: {
  inbox: ReturnType<typeof useInbox>; opened?: string;
  onOpenToken: (note: Note) => void; onClose: () => void;
}) {
  const [selected, setSelected] = useState<string | undefined>(opened);
  const note = inbox.notes.find(item => item.id === selected);
  const open = (item: Note) => { setSelected(item.id); if (!item.read) void inbox.markRead(item.id); };
  // Opening a brief (also from a tapped phone notification) marks it read.
  const unreadOpen = note && !note.read ? note.id : undefined;
  useEffect(() => { if (unreadOpen) void inbox.markRead(unreadOpen); }, [unreadOpen, inbox.markRead]);

  return (
    <Modal transparent animationType="fade" onRequestClose={() => note ? setSelected(undefined) : onClose()} visible>
      <View style={styles.overlay}>
        <SafeAreaView style={styles.card}>
          <View style={styles.heading}>
            {note ? <Pressable accessibilityRole="button" accessibilityLabel="Back to notifications" style={styles.icon} onPress={() => setSelected(undefined)}>
              <ArrowLeft size={19} color={colors.text} />
            </Pressable> : null}
            <Text accessibilityRole="header" style={styles.title}>{note ? kinds[note.kind] : 'Notifications'}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close notifications" style={styles.icon} onPress={onClose}>
              <X size={19} color={colors.text} />
            </Pressable>
          </View>
          {note ? <ScrollView contentContainerStyle={styles.detail}>
            <Text style={styles.noteTitle}>{note.title}</Text>
            <Text style={styles.time}>{new Date(note.at).toLocaleString()}</Text>
            <Text style={styles.brief}>{note.detail}</Text>
            <View style={styles.row}>
              {note.mint && note.kind !== 'swap' && <Pressable accessibilityRole="button" style={[styles.button, styles.primary]} onPress={() => onOpenToken(note)}>
                <Text style={styles.primaryText}>{note.kind === 'price' ? 'Open exit plans' : 'See where the community went'}</Text>
              </Pressable>}
              {note.signature && <Pressable accessibilityRole="link" style={[styles.button, styles.primary]}
                onPress={() => void Linking.openURL('https://solscan.io/tx/' + note.signature).catch(() => {})}>
                <Text style={styles.primaryText}>View on Solscan</Text>
              </Pressable>}
              <Pressable accessibilityRole="button" style={styles.button} onPress={() => { void inbox.remove(note.id); setSelected(undefined); }}>
                <Text style={styles.buttonText}>Delete</Text>
              </Pressable>
            </View>
          </ScrollView> : <>
            {inbox.notes.length > 0 && <View style={styles.tools}>
              <Pressable accessibilityRole="button" disabled={!inbox.unread} onPress={() => void inbox.markAllRead()} style={[styles.tool, !inbox.unread && styles.dim]}>
                <Text style={styles.toolText}>Mark all read</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void inbox.clear()} style={styles.tool}>
                <Text style={styles.toolText}>Delete all</Text>
              </Pressable>
            </View>}
            <ScrollView contentContainerStyle={styles.list}>
              {inbox.notes.map(item => (
                <View key={item.id} style={[styles.item, !item.read && styles.unread]}>
                  <Pressable accessibilityRole="button" accessibilityLabel={(item.read ? '' : 'Unread. ') + item.title}
                    style={styles.itemText} onPress={() => open(item)}>
                    <View style={styles.row}>{!item.read && <View style={styles.dot} />}<Text style={styles.noteTitle} numberOfLines={1}>{item.title}</Text></View>
                    <Text style={styles.copy} numberOfLines={2}>{item.body}</Text>
                    <Text style={styles.time}>{kinds[item.kind]} · {when(item.at)}</Text>
                  </Pressable>
                  <View style={styles.itemTools}>
                    {!item.read && <Pressable accessibilityRole="button" accessibilityLabel={'Mark read: ' + item.title} style={styles.small}
                      onPress={() => void inbox.markRead(item.id)}><Text style={styles.toolText}>Read</Text></Pressable>}
                    <Pressable accessibilityRole="button" accessibilityLabel={'Delete: ' + item.title} style={styles.small}
                      onPress={() => void inbox.remove(item.id)}><Trash2 size={16} color={colors.muted} /></Pressable>
                  </View>
                </View>
              ))}
              {!inbox.notes.length && <View style={styles.empty}>
                <BellOff size={22} color={colors.muted} />
                <Text style={styles.copy}>No notifications yet. Community moves, exit-plan targets and confirmed swaps show up here.</Text>
              </View>}
            </ScrollView>
          </>}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#000B', justifyContent: 'center', alignItems: 'center', padding: 14 },
  card: { width: '100%', maxWidth: 480, maxHeight: '86%', backgroundColor: colors.panel, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flex: 1, color: colors.text, fontFamily: display, fontSize: 22 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  tool: { minHeight: 36, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: colors.line },
  toolText: { color: colors.text, fontFamily: strong, fontSize: 12 },
  dim: { opacity: 0.45 },
  list: { gap: 8, paddingBottom: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10, borderRadius: 11, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg },
  unread: { borderColor: colors.primary },
  itemText: { flex: 1, gap: 3 },
  itemTools: { gap: 4, alignItems: 'center' },
  small: { minWidth: 40, minHeight: 34, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  noteTitle: { flexShrink: 1, color: colors.text, fontFamily: strong, fontSize: 15 },
  copy: { color: colors.muted, fontFamily: body, fontSize: 13, lineHeight: 19 },
  time: { color: colors.muted, fontFamily: body, fontSize: 11 },
  detail: { gap: 10, paddingBottom: 8 },
  brief: { color: colors.text, fontFamily: body, fontSize: 15, lineHeight: 23 },
  button: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: colors.line },
  buttonText: { color: colors.text, fontFamily: strong, fontSize: 13 },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  primaryText: { color: colors.bg, fontFamily: strong, fontSize: 13 },
  empty: { alignItems: 'center', gap: 8, padding: 18 },
});
