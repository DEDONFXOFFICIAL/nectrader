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

/** Changes the inbox one step at a time, saves it and tells every open screen. */
function change(update: (notes: Note[]) => Note[]) {
  queue = queue.catch(() => {}).then(async () => {
    const next = update(await load()).sort((a, b) => b.at - a.at).slice(0, limit);
    cache = next;
    listeners.forEach(listener => listener(next));
    await AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
  });
  return queue;
}

/** Adds a notification once (by id) and, unless `quiet`, shows it on the phone with the NecFlow tune. */
export async function addNote(note: Omit<Note, 'at' | 'read'> & { at?: number }, quiet = false) {
  let added = false;
  await change(notes => {
    if (notes.some(item => item.id === note.id)) return notes;
    added = true;
    return [{ ...note, at: note.at ?? Date.now(), read: false }, ...notes];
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
