import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getRadar, type Pool } from './data';

const storageKey = 'nectrader:radar:v1';
const refreshInterval = 4 * 60 * 1000;
const historyLimit = 40;

type RadarAlert = {
  id: string;
  token: string;
  symbol: string;
  pool: string;
  from: number | null;
  rank: number;
  at: number;
  read: boolean;
};

type RadarHistory = { ranks: string[]; alerts: RadarAlert[] };
const initialHistory: RadarHistory = { ranks: [], alerts: [] };

function isRank(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10;
}

function isAlert(value: unknown): value is RadarAlert {
  if (!value || typeof value !== 'object') return false;
  const alert = value as Partial<RadarAlert>;
  return typeof alert.id === 'string' && typeof alert.token === 'string' &&
    typeof alert.symbol === 'string' && typeof alert.pool === 'string' &&
    (alert.from === null || isRank(alert.from)) && isRank(alert.rank) &&
    typeof alert.at === 'number' && Number.isFinite(alert.at) && typeof alert.read === 'boolean';
}

async function loadHistory(): Promise<RadarHistory> {
  try {
    const raw = await AsyncStorage.getItem(storageKey);
    if (raw === null) return initialHistory;
    const history: Partial<RadarHistory> = JSON.parse(raw);
    if (Array.isArray(history?.ranks) && history.ranks.length <= 10 &&
        history.ranks.every(id => typeof id === 'string') &&
        Array.isArray(history.alerts) && history.alerts.length <= historyLimit &&
        history.alerts.every(isAlert)) {
      return { ranks: history.ranks, alerts: history.alerts };
    }
  } catch {
    // The feed stays usable when on-device storage is unavailable.
  }
  await AsyncStorage.removeItem(storageKey).catch(() => {});
  return initialHistory;
}

function compare(history: RadarHistory, pools: Pool[]): RadarHistory {
  if (!pools.length) return history;
  const ranks = pools.map(pool => pool.id);
  if (ranks.length === history.ranks.length && ranks.every((id, index) => id === history.ranks[index]))
    return history;
  if (!history.ranks.length) return { ranks, alerts: history.alerts };

  const at = Date.now();
  const alerts = pools.flatMap((pool, index): RadarAlert[] => {
    const previous = history.ranks.indexOf(pool.id);
    if (previous !== -1 && previous - index < 3) return [];
    return [{
      id: at + ':' + pool.id,
      token: pool.token.id,
      symbol: pool.token.symbol,
      pool: pool.name,
      from: previous === -1 ? null : previous + 1,
      rank: index + 1,
      at,
      read: false,
    }];
  });
  return { ranks, alerts: [...alerts, ...history.alerts].slice(0, historyLimit) };
}

export function useRadar(enabled: boolean, refresh: number) {
  const [feed, setFeed] = useState<{ pools?: Pool[]; error?: string }>({});
  const [alerts, setAlerts] = useState<RadarAlert[]>([]);
  const history = useRef<RadarHistory>(initialHistory);
  const restored = useRef(false);
  const write = useRef(Promise.resolve());

  const save = useCallback((next: RadarHistory) => {
    history.current = next;
    setAlerts(next.alerts);
    write.current = write.current.then(() =>
      AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {})
    );
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let controller: AbortController | undefined;

    async function update() {
      if (disposed || (controller && !controller.signal.aborted) ||
          (AppState.currentState && AppState.currentState !== 'active')) return;
      const request = new AbortController();
      controller = request;
      try {
        const saved = restored.current ? history.current : await loadHistory();
        if (disposed || request.signal.aborted) return;
        if (!restored.current) {
          restored.current = true;
          history.current = saved;
          setAlerts(saved.alerts);
        }
        const pools = await getRadar(request.signal);
        if (disposed || request.signal.aborted) return;
        setFeed({ pools });
        const next = compare(history.current, pools);
        if (next !== history.current) save(next);
      } catch {
        if (!disposed && !request.signal.aborted)
          setFeed(current => ({ ...current, error: 'Could not refresh Radar.' }));
      } finally {
        if (controller === request) controller = undefined;
      }
    }

    void update();
    const timer = setInterval(() => void update(), refreshInterval);
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') void update();
      else controller?.abort();
    });
    return () => {
      disposed = true;
      controller?.abort();
      clearInterval(timer);
      appState.remove();
    };
  }, [enabled, refresh, save]);

  const markRead = useCallback(() => {
    if (history.current.alerts.some(alert => !alert.read)) {
      save({ ...history.current, alerts: history.current.alerts.map(alert => ({ ...alert, read: true })) });
    }
  }, [save]);

  return { ...feed, alerts, unread: alerts.filter(alert => !alert.read).length, markRead };
}
