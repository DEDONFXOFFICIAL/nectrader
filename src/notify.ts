import type * as BackgroundTaskModule from 'expo-background-task';
import type * as NotificationsModule from 'expo-notifications';
import type * as TaskManagerModule from 'expo-task-manager';
import { Platform } from 'react-native';

type Natives = { Notifications: typeof NotificationsModule; BackgroundTask: typeof BackgroundTaskModule; TaskManager: typeof TaskManagerModule };
let natives: Natives | null | undefined;

/** The notification and background modules, loaded on first use. If a phone cannot load them,
 * NecTrader still opens and works; only alerts are off. */
export function native(): Natives | null {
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

// Android fixes a channel's sound when the channel is first made, so the NecFlow tune has its own channel.
export const channel = 'necflow-alerts';
export const sound = 'necflow_alert.mp3';

async function ensureChannel() {
  const Notifications = native()?.Notifications;
  if (!Notifications || Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(channel, {
    name: 'NecTrader alerts', description: 'Community moves, price targets and confirmed swaps',
    importance: Notifications.AndroidImportance.HIGH, sound, vibrationPattern: [0, 180, 120, 180], lightColor: '#FFDA4D',
  });
}

/** Sets up the alert channel and says whether NecTrader may notify. Asks the phone only when `ask` is set (after wallet connect). */
export async function allowNotifications(ask = true) {
  const Notifications = native()?.Notifications;
  if (!Notifications) return false;
  await ensureChannel().catch(() => {});
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!ask || !current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Shows a phone notification with the NecFlow tune. Quietly does nothing without permission. */
export async function pushNotification(title: string, body: string, data: Record<string, string>) {
  const Notifications = native()?.Notifications;
  if (!Notifications) return;
  await ensureChannel().catch(() => {});
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data, sound },
    trigger: Platform.OS === 'android' ? { channelId: channel } : null,
  }).catch(() => {});
}
