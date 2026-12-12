import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { validAddress } from './data';
import { pushNotification } from './notify';

/** One notification in the in-app inbox. `detail` is the fuller brief shown when it is opened. */
export type Note = {
  id: string; kind: 'community' | 'alert' | 'price' | 'swap';
  title: string; body: string; detail: string; at: number; read: boolean;
  mint?: string; signature?: string;
};

const key = 'nectrader:inbox:v1';
// Every note id ever delivered, so a deleted or old note is never delivered again.
const deliveredKey = 'nectrader:inbox:delivered:v1';
let delivered: Set<string> | undefined;
async function deliveredIds() {
  if (delivered) return delivered;
  try {
    const rows = JSON.parse((await AsyncStorage.getItem(deliveredKey)) ?? '[]');
    delivered = new Set(Array.isArray(rows) ? rows.filter((id: unknown) => typeof id === 'string') : []);
  } catch {
    delivered = new Set();
  }
  return delivered;
}
const limit = 60;
const listeners = new Set<(notes: Note[]) => void>();
let cache: Note[] | undefined;
let queue = Promise.resolve();

function valid(row: Note) {
  return row && typeof row.id === 'string' && typeof row.title === 'string' && typeof row.body === 'string'
    && typeof row.detail === 'string' && Number.isFinite(row.at) && typeof row.read === 'boolean'
    && ['community', 'alert', 'price', 'swap'].includes(row.kind) && (row.mint === undefined || validAddress(row.mint));
}

async function load(force = false) {
  if (cache && !force) return cache;
  try {
    const rows = JSON.parse((await AsyncStorage.getItem(key)) ?? '[]');
    cache = Array.isArray(rows) ? rows.filter(valid).slice(0, limit) : [];
  } catch {
    cache = [];
  }
  return cache;
}

/** Changes the inbox one step at a time, saves it and tells every open screen. With `strict`, a failed save rejects. */
function change(update: (notes: Note[]) => Note[] | Promise<Note[]>, strict = false) {
  const run = queue.catch(() => {}).then(async () => {
    const next = (await update(await load())).sort((a, b) => b.at - a.at).slice(0, limit);
    cache = next;
    listeners.forEach(listener => listener(next));
    try {
      await AsyncStorage.setItem(key, JSON.stringify(next));
    } catch (error) {
      if (strict) { cache = undefined; throw error; }
    }
  });
  queue = run.catch(() => {});
  return strict ? run : queue;
}

/** Adds a notification once (by id) and, unless `quiet`, shows it on the phone with the NecFlow tune.
 * With `strict` (swap receipts), a note that could not be saved rejects, so its swap is tried again later. */
export async function addNote(note: Omit<Note, 'at' | 'read'> & { at?: number }, quiet = false, strict = false) {
  let added = false;
  await change(async notes => {
    const seen = await deliveredIds();
    if (seen.has(note.id) || notes.some(item => item.id === note.id)) return notes;
    added = true;
    return [{ ...note, at: note.at ?? Date.now(), read: false }, ...notes];
  }, strict);
  // The note is saved first; its id joins the delivered list after, so a stop in between cannot lose the alert.
  if (added) await change(async notes => {
    const seen = await deliveredIds();
    seen.add(note.id);
    await AsyncStorage.setItem(deliveredKey, JSON.stringify([...seen].slice(-500))).catch(() => {});
    return notes;
  });
  if (added && !quiet) await pushNotification(note.title, note.body, { note: note.id, ...(note.mint && { mint: note.mint }) });
}

export function useInbox() {
  const [notes, setNotes] = useState<Note[]>(cache ?? []);
  useEffect(() => {
    let active = true;
    listeners.add(setNotes);
    // The background check can add notes while the app is closed: read them again when it comes back.
    const refresh = (force: boolean) => void load(force).then(rows => { if (active) setNotes(rows); });
    refresh(false);
    const state = AppState.addEventListener('change', next => { if (next === 'active') refresh(true); });
    return () => { active = false; listeners.delete(setNotes); state.remove(); };
  }, []);
  return {
    notes,
    unread: notes.filter(note => !note.read).length,
    markRead: useCallback((id: string) => change(rows => rows.map(row => row.id === id ? { ...row, read: true } : row)), []),
    markAllRead: useCallback(() => change(rows => rows.map(row => row.read ? row : { ...row, read: true })), []),
    remove: useCallback((id: string) => change(rows => rows.filter(row => row.id !== id)), []),
    clear: useCallback(() => change(() => []), []),
  };
}
