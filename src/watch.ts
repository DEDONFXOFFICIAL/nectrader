import AsyncStorage from '@react-native-async-storage/async-storage';
import type * as BackgroundTaskModule from 'expo-background-task';
import type * as NotificationsModule from 'expo-notifications';
import type * as TaskManagerModule from 'expo-task-manager';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { request, validAddress } from './data';

/** A token whose community the phone watches: a new destination for its sellers raises a notification. */
export type Watch = {
  mint: string; symbol: string; name?: string; logo?: string;
  /** The destination the watch was saved from, if any. */
  to?: string; toSymbol?: string;
  /** Destinations already seen; null until the first read. */
  known: string[] | null;
  savedAt: number; checkedAt?: number;
  latest?: { mint: string; symbol: string; at: number };
};
type Report = { rows?: { mint?: string; symbol?: string; count?: number }[] };

const storageKey = 'nectrader:watch:v1';
const taskName = 'nectrader-watch-destinations';
const channel = 'watched-communities';
export const maxWatches = 6;
// Foreground checks; the background task runs on Android's own schedule (at least every 30 minutes).
const foregroundEvery = 10 * 60_000;

type Natives = { Notifications: typeof NotificationsModule; BackgroundTask: typeof BackgroundTaskModule; TaskManager: typeof TaskManagerModule };
let natives: Natives | null | undefined;
/** The notification and background modules, loaded on first use. If a phone cannot load them,
 * NecTrader still opens and works; only watch alerts are off. */
function native(): Natives | null {
  if (natives !== undefined) return natives;
  try {
    natives = {
      Notifications: require('expo-notifications') as typeof NotificationsModule,
      BackgroundTask: require('expo-background-task') as typeof BackgroundTaskModule,
      TaskManager: require('expo-task-manager') as typeof TaskManagerModule,
    };
  } catch {
    natives = null;
  }
  return natives;
}

export async function readWatches(): Promise<Watch[]> {
  try {
    const rows = JSON.parse((await AsyncStorage.getItem(storageKey)) ?? '[]');
    return Array.isArray(rows) ? rows.filter((row: Watch) => row && validAddress(row.mint) && typeof row.symbol === 'string') : [];
  } catch {
    return [];
  }
}

const writeWatches = (rows: Watch[]) => AsyncStorage.setItem(storageKey, JSON.stringify(rows));

function getReport(mint: string) {
  return request<Report>('/api/trader', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'migrate', mint }),
  }, 58_000);
}

/** Asks once for permission to notify, and sets up the Android channel. */
export async function allowNotifications() {
  const Notifications = native()?.Notifications;
  if (!Notifications) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(channel, {
      name: 'Watched communities', description: 'When a watched community moves into a new token',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function startBackgroundChecks() {
  try {
    const { TaskManager, BackgroundTask } = native() ?? {};
    if (!TaskManager || !BackgroundTask) return;
    if (await TaskManager.isTaskRegisteredAsync(taskName)) return;
    await BackgroundTask.registerTaskAsync(taskName, { minimumInterval: 30 });
  } catch {
    // Background checks are unavailable (for example in a web preview); foreground checks still run.
  }
}

/** Reads every watched community once and notifies about destinations its sellers had not bought before. */
export async function checkWatches(): Promise<Watch[]> {
  const rows = await readWatches();
  let changed = false;
  for (const watch of rows) {
    const report = await getReport(watch.mint).catch(() => null);
    if (!report?.rows) continue;
    const seen = report.rows.filter(row => row.mint && validAddress(row.mint) && row.mint !== watch.mint) as { mint: string; symbol?: string }[];
    const known = new Set(watch.known ?? []);
    const fresh = watch.known ? seen.filter(row => !known.has(row.mint)) : [];
    watch.known = [...new Set([...known, ...seen.map(row => row.mint)])].slice(-200);
    watch.checkedAt = Date.now();
    changed = true;
    if (!fresh.length) continue;
    const first = fresh[0];
    const symbol = first.symbol ?? first.mint.slice(0, 4) + '…';
    watch.latest = { mint: first.mint, symbol, at: Date.now() };
    const more = fresh.length > 1 ? ` and ${fresh.length - 1} more` : '';
    await native()?.Notifications.scheduleNotificationAsync({
      content: {
        title: `${watch.symbol} community → ${symbol}`,
        body: `Members of the ${watch.symbol} community moved into ${symbol}${more}.`,
        data: { mint: watch.mint },
      },
      trigger: Platform.OS === 'android' ? { channelId: channel } : null,
    }).catch(() => {});
  }
  if (changed) await writeWatches(rows);
  return rows;
}

// Set up once when this file loads: how alerts show while the app is open, and the background check.
try {
  const modules = native();
  modules?.Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  modules?.TaskManager.defineTask(taskName, async () => {
    try {
      await checkWatches();
      return modules.BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return modules.BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
} catch {
  // Alerts stay off on this phone; the rest of NecTrader is unaffected.
}

/** The phone's watchlist, with foreground checks while NecTrader is open. */
export function useWatches(onOpen: (mint: string) => void) {
  const [watches, setWatches] = useState<Watch[]>([]);

  useEffect(() => {
    let active = true;
    let running = false;
    const check = () => {
      if (running || AppState.currentState !== 'active') return;
      running = true;
      void checkWatches().then(rows => { if (active) setWatches(rows); }).catch(() => {}).finally(() => { running = false; });
    };
    void readWatches().then(rows => {
      if (!active) return;
      setWatches(rows);
      if (rows.length) { void startBackgroundChecks(); check(); }
    });
    const timer = setInterval(check, foregroundEvery);
    const state = AppState.addEventListener('change', next => { if (next === 'active') check(); });
    // Tapping a notification opens the watched token.
    let tapped: { remove: () => void } | undefined;
    try {
      const Notifications = native()?.Notifications;
      tapped = Notifications?.addNotificationResponseReceivedListener(response => {
        const mint = response.notification.request.content.data?.mint;
        if (typeof mint === 'string' && validAddress(mint)) onOpen(mint);
      });
      void Notifications?.getLastNotificationResponseAsync().then(response => {
        const mint = response?.notification.request.content.data?.mint;
        if (active && typeof mint === 'string' && validAddress(mint)) onOpen(mint);
      }).catch(() => {});
    } catch {
      // No notification taps on this phone.
    }
    return () => { active = false; clearInterval(timer); state.remove(); tapped?.remove(); };
    // onOpen is read once; the app passes a stable handler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Saves a watch and reads its current destinations, so only later moves notify. Returns a status line. */
  const add = useCallback(async (token: Pick<Watch, 'mint' | 'symbol' | 'name' | 'logo'>, to?: { mint: string; symbol: string }) => {
    const rows = await readWatches();
    if (!rows.some(row => row.mint === token.mint)) {
      if (rows.length >= maxWatches) return `You can watch up to ${maxWatches} communities. Remove one first.`;
      rows.push({ ...token, to: to?.mint, toSymbol: to?.symbol, known: null, savedAt: Date.now() });
      await writeWatches(rows);
    }
    setWatches(rows);
    const allowed = await allowNotifications().catch(() => false);
    await startBackgroundChecks();
    void checkWatches().then(setWatches).catch(() => {});
    return allowed ? '' : 'Turn on notifications for NecTrader to get alerts.';
  }, []);

  const remove = useCallback(async (mint: string) => {
    const rows = (await readWatches()).filter(row => row.mint !== mint);
    await writeWatches(rows);
    setWatches(rows);
    if (!rows.length) await native()?.BackgroundTask.unregisterTaskAsync(taskName).catch(() => {});
  }, []);

  return { watches, add, remove };
}
