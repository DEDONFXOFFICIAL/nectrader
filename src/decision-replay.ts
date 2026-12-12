import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getWeeklyOutcome, solMint, usdcMint, validAddress, type Asset, type Fill, type WeeklyOutcome } from './data';
import { getCapacity, getRotation, type Capacity, type Evidence, type Reading } from './research-data';

const minute = 60_000;
const day = 24 * 60 * minute;
const interval = 3 * minute;
export const watchLimit = 5;
const limit = 80;

export type Decision = {
  id: string; mint: string; symbol: string; logo?: string; pressure: Reading; evidence: Evidence | null;
  snapshot?: Capacity | null; status: 'new' | 'dismissed' | 'reviewed';
  review?: { signature: string; at: number; amount: string; fill?: Fill };
  outcome?: WeeklyOutcome;
};
type Ledger = { watched: string[]; decisions: Decision[] };
const empty: Ledger = { watched: [], decisions: [] };

function decode(raw: string | null): Ledger {
  if (!raw) return empty;
  const stored = JSON.parse(raw) as Partial<Ledger> | null;
  return {
    watched: Array.isArray(stored?.watched)
      ? [...new Set(stored.watched.filter(mint => typeof mint === 'string' && validAddress(mint)))].slice(0, watchLimit) : [],
    decisions: Array.isArray(stored?.decisions) ? stored.decisions.filter(row => row && typeof row.id === 'string'
      && typeof row.mint === 'string' && validAddress(row.mint) && typeof row.symbol === 'string'
      && ['new', 'dismissed', 'reviewed'].includes(row.status) && Number.isFinite(row.pressure?.at)
      && typeof row.pressure.pool === 'string' && typeof row.pressure.poolName === 'string'
      && Number.isFinite(row.pressure.currentSellShare) && Number.isFinite(row.pressure.priorSellShare)
      && Number.isFinite(row.pressure.currentTrades) && Number.isFinite(row.pressure.priorTrades)
      && (!row.evidence || (Array.isArray(row.evidence.payouts)
        && (!row.evidence.trace || (Array.isArray(row.evidence.trace.later) && Array.isArray(row.evidence.trace.sources)))))
      && (!row.snapshot || Array.isArray(row.snapshot.rows))
      && (!row.outcome || [row.outcome.change, row.outcome.from, row.outcome.to].every(Number.isFinite))
      && (!row.review || typeof row.review.signature === 'string')).slice(0, limit) : [],
  };
}

export function useDecisionReplay(owner: string | undefined, assets: Asset[], enabled: boolean) {
  const [state, setState] = useState<{ owner: string; ledger: Ledger }>();
  const [info, setInfo] = useState<{ at: number; checked: number; available: number }>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [checking, setChecking] = useState(false);
  const latest = useRef(state);
  const assetsRef = useRef(assets);
  assetsRef.current = assets;
  const work = useRef(Promise.resolve());
  const ledger = state?.owner === owner ? state?.ledger : undefined;
  // Without a hand-picked list, the most valuable token holdings (not SOL or stablecoins) are watched for rotation alerts.
  const picked = ledger?.watched.length ? ledger.watched
    : assets.filter(asset => asset.mint !== solMint && asset.mint !== usdcMint).slice(0, watchLimit).map(asset => asset.mint);
  const watching = picked.filter(mint => assets.some(asset => asset.mint === mint)).join(',');

  useEffect(() => {
    latest.current = undefined;
    setInfo(undefined);
    setError('');
    setChecking(false);
    if (!owner) return;
    let active = true;
    const key = 'nectrader:rotation:v1:' + owner;
    void work.current.then(() => AsyncStorage.getItem(key)).then(raw => {
      if (!active) return;
      let ledger = empty;
      try {
        ledger = decode(raw);
      } catch {
        setError('Saved research could not be read. New checks can still run.');
      }
      const next = { owner, ledger };
      latest.current = next;
      setState(next);
    }).catch(() => {
      if (!active) return;
      setError('Saved research could not be opened.');
    });
    return () => { active = false; };
  }, [owner]);

  const commit = useCallback((update: (previous: Ledger) => Ledger) => {
    if (!owner || latest.current?.owner !== owner) return;
    const ledger = update(latest.current.ledger);
    if (ledger === latest.current.ledger) return;
    const next = { owner, ledger };
    latest.current = next;
    setState(next);
    work.current = work.current.then(() => AsyncStorage.setItem('nectrader:rotation:v1:' + owner, JSON.stringify(ledger)))
      .catch(() => { if (latest.current?.owner === owner) setError('This device could not save the latest research.'); });
  }, [owner]);

  useEffect(() => {
    if (!enabled || !watching) return;
    let run: AbortController | undefined;
    const due = (mint: string, pool: string, time: number) => !latest.current?.ledger.decisions.some(row =>
      row.mint === mint && row.pressure.pool === pool && Math.abs(time - row.pressure.at) < 4 * 60 * minute);

    async function check() {
      if (run || (AppState.currentState !== 'active' && AppState.currentState !== null)) return;
      const controller = new AbortController();
      run = controller;
      const { signal } = controller;
      setChecking(true);
      const mints = watching.split(',');
      let available = 0;
      for (const mint of mints) {
        if (signal.aborted) break;
        const asset = assetsRef.current.find(item => item.mint === mint);
        if (!asset) continue;
        const reading = await getRotation(mint, false, signal).catch(() => null);
        if (!reading || reading.status === 'unavailable' || signal.aborted) continue;
        available++;
        if (reading.status !== 'pressure' || !due(mint, reading.pressure.pool, reading.pressure.at)) continue;
        const id = mint + ':' + reading.pressure.at;
        const decision: Decision = { id, mint, symbol: asset.symbol, logo: asset.logo,
          pressure: reading.pressure, evidence: null, status: 'new' };
        // Persist the signal immediately, even when the deeper evidence or quote fails.
        commit(previous => ({ ...previous, decisions: [decision, ...previous.decisions].slice(0, limit) }));
        const [detail, snapshot] = await Promise.all([
          getRotation(mint, true, signal).catch(() => null),
          getCapacity(mint, asset.balance, signal, true).catch(() => null),
        ]);
        if (signal.aborted) break;
        const evidence = detail?.status === 'pressure' && detail.pressure.pool === decision.pressure.pool
          && Math.abs(detail.pressure.at - decision.pressure.at) <= minute ? detail.evidence ?? null : null;
        commit(previous => ({ ...previous, decisions: previous.decisions.map(row => row.id === id ? { ...row, evidence, snapshot } : row) }));
      }
      if (run === controller) {
        run = undefined;
        setChecking(false);
        if (!signal.aborted) setInfo({ at: Date.now(), checked: mints.length, available });
      }
    }
    const subscription = AppState.addEventListener('change', status => {
      if (status === 'active') void check();
      else { run?.abort(); run = undefined; setChecking(false); }
    });
    const timer = setInterval(() => void check(), interval);
    void check();
    return () => { run?.abort(); subscription.remove(); clearInterval(timer); };
  }, [watching, enabled, refresh, commit]);

  const ready = Boolean(ledger);
  useEffect(() => {
    if (!ready || !enabled) return;
    let run: AbortController | undefined;
    const checkedAt = new Map<string, number>();
    async function check() {
      if (run || (AppState.currentState !== 'active' && AppState.currentState !== null)) return;
      const candidates = latest.current?.ledger.decisions.filter(row => {
        const age = Date.now() - row.pressure.at;
        return !row.outcome && age >= 7 * day && age < 90 * day && Date.now() - (checkedAt.get(row.id) ?? 0) >= 60 * minute;
      }).reverse().slice(0, 5) ?? [];
      if (!candidates.length) return;
      const controller = new AbortController();
      run = controller;
      for (const item of candidates) {
        if (controller.signal.aborted) break;
        checkedAt.set(item.id, Date.now());
        const outcome = await getWeeklyOutcome(item.mint, item.pressure.at, controller.signal).catch(() => null);
        if (outcome && !controller.signal.aborted)
          commit(previous => ({ ...previous, decisions: previous.decisions.map(row => row.id === item.id ? { ...row, outcome } : row) }));
      }
      if (run === controller) run = undefined;
    }
    const subscription = AppState.addEventListener('change', status => {
      if (status === 'active') void check();
      else { run?.abort(); run = undefined; }
    });
    const timer = setInterval(() => void check(), 60 * minute);
    void check();
    return () => { run?.abort(); subscription.remove(); clearInterval(timer); };
  }, [ready, enabled, refresh, commit]);

  return {
    watched: ledger?.watched ?? [], decisions: ledger?.decisions ?? [], ready, info, error, checking: checking && Boolean(watching), refresh: () => setRefresh(value => value + 1),
    toggle: (mint: string) => commit(previous => previous.watched.includes(mint)
      ? { ...previous, watched: previous.watched.filter(item => item !== mint) }
      : previous.watched.length < watchLimit ? { ...previous, watched: [...previous.watched, mint] } : previous),
    mark: (id: string, status: Decision['status']) => commit(previous => ({
      ...previous, decisions: previous.decisions.map(row => row.id === id ? { ...row, status } : row),
    })),
    record: (id: string, mint: string, signature: string, amount: string, fill?: Fill) => commit(previous => ({
      ...previous, decisions: previous.decisions.map(row => row.id === id && row.mint === mint
        ? { ...row, status: 'reviewed', review: { signature, at: Date.now(), amount, fill } } : row),
    })),
  };
}
