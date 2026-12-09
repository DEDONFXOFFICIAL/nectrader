import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getPressure, getWeeklyOutcome, validAddress, type Pressure, type WeeklyOutcome } from './data';

const intervalMs = 60_000;
const maximumGap = intervalMs * 2;
const holdMs = 30 * intervalMs;
const amountPattern = /^\d{1,20}(\.\d{1,9})?$/;

export type ExitPlan = {
  mint: string; threshold: number; amount: string; createdAt: number;
  score?: number; lastAt?: number; lowSince?: number; triggeredAt?: number;
  outcome?: WeeklyOutcome;
  execution?: { signature: string; at: number };
};
type SavedPlans = { owner: string; plans: ExitPlan[] };

function readPlan(value: unknown): value is ExitPlan {
  if (!value || typeof value !== 'object') return false;
  const plan = value as ExitPlan;
  return typeof plan.mint === 'string' && validAddress(plan.mint)
    && Number.isInteger(plan.threshold) && plan.threshold >= 0 && plan.threshold <= 100
    && typeof plan.amount === 'string' && amountPattern.test(plan.amount) && Number(plan.amount) > 0
    && Number.isFinite(plan.createdAt)
    && [plan.score, plan.lastAt, plan.lowSince, plan.triggeredAt].every(value => value === undefined || Number.isFinite(value))
    && (plan.outcome === undefined || (plan.outcome && [plan.outcome.change, plan.outcome.from, plan.outcome.to].every(Number.isFinite)))
    && (plan.execution === undefined || (plan.execution && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(plan.execution.signature)
      && Number.isFinite(plan.execution.at)));
}

export function observePlan(plan: ExitPlan, reading: Pressure | null, now = Date.now()): ExitPlan {
  if (plan.triggeredAt) return plan;
  if (!reading || reading.coverage !== 'pool' || reading.basis !== 'usd'
    || typeof reading.score !== 'number' || !Number.isFinite(reading.score)
    || !Number.isFinite(reading.asOf) || reading.asOf > now + intervalMs || now - reading.asOf > maximumGap) {
    return plan.lowSince === undefined ? plan : { ...plan, lowSince: undefined };
  }
  if (reading.asOf < plan.createdAt || (plan.lastAt !== undefined && reading.asOf <= plan.lastAt)) return plan;
  const continuous = plan.lastAt !== undefined && reading.asOf - plan.lastAt <= maximumGap;
  const lowSince = reading.score < plan.threshold
    ? (continuous ? plan.lowSince : undefined) ?? reading.asOf : undefined;
  return {
    ...plan, score: reading.score, lastAt: reading.asOf, lowSince,
    triggeredAt: lowSince !== undefined && reading.asOf - lowSince >= holdMs ? reading.asOf : undefined,
  };
}

export function useExitPlans(owner: string | undefined) {
  const [data, setData] = useState<SavedPlans>();
  const [error, setError] = useState('');
  const current = useRef<SavedPlans | undefined>(undefined);
  const writes = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!owner) return;
    let active = true;
    setError('');
    void writes.current.then(() => AsyncStorage.getItem('nectrader:exit-plans:v1:' + owner)).then(raw => {
      if (!active) return;
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      const next = { owner, plans: Array.isArray(parsed) ? parsed.filter(readPlan) : [] };
      current.current = next;
      setData(next);
    }).catch(() => { if (active) setError('Saved exit plans could not be read.'); });
    return () => { active = false; };
  }, [owner]);

  const commit = useCallback((update: (plans: ExitPlan[]) => ExitPlan[]) => {
    if (!owner || current.current?.owner !== owner) return;
    const plans = update(current.current.plans);
    if (plans === current.current.plans) return;
    const next = { owner, plans };
    current.current = next;
    setData(next);
    writes.current = writes.current.catch(() => {}).then(
      () => AsyncStorage.setItem('nectrader:exit-plans:v1:' + owner, JSON.stringify(plans)),
    ).catch(() => { if (current.current?.owner === owner) setError('Exit plan changes could not be saved.'); });
  }, [owner]);

  const plans = data?.owner === owner ? data?.plans ?? [] : [];
  const pending = plans.filter(plan => !plan.triggeredAt).map(plan => plan.mint).sort().join(',');
  const reports = plans.flatMap(plan => plan.triggeredAt && !plan.outcome ? [plan.mint + ':' + plan.triggeredAt] : []).sort().join(',');
  useEffect(() => {
    if (!reports) return;
    let controller: AbortController | undefined;
    async function checkReports() {
      if (controller || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      const run = new AbortController();
      controller = run;
      for (const report of reports.split(',')) {
        if (run.signal.aborted) break;
        const [mint, timestamp] = report.split(':');
        const outcome = await getWeeklyOutcome(mint, Number(timestamp), run.signal).catch(() => null);
        if (outcome && !run.signal.aborted) commit(plans => plans.map(plan =>
          plan.mint === mint && plan.triggeredAt === Number(timestamp) ? { ...plan, outcome } : plan));
      }
      if (controller === run) controller = undefined;
    }
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void checkReports();
      else { controller?.abort(); controller = undefined; }
    });
    const timer = setInterval(() => void checkReports(), 60 * intervalMs);
    void checkReports();
    return () => { controller?.abort(); subscription.remove(); clearInterval(timer); };
  }, [commit, reports]);

  useEffect(() => {
    if (!pending) return;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    const mints = pending.split(',');
    async function tick() {
      if (AppState.currentState === 'background' || AppState.currentState === 'inactive' || disposed || controller) return;
      const run = new AbortController();
      controller = run;
      const outcomes = new Map<string, Pressure | null>();
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(3, mints.length) }, async () => {
        while (next < mints.length && !run.signal.aborted) {
          const mint = mints[next++];
          const reading = await getPressure(mint, run.signal).catch(() => null);
          if (!run.signal.aborted) outcomes.set(mint, reading);
        }
      }));
      if (controller !== run) return;
      controller = undefined;
      if (disposed || run.signal.aborted) return;
      commit(plans => {
        const updated = plans.map(plan => outcomes.has(plan.mint) ? observePlan(plan, outcomes.get(plan.mint) ?? null) : plan);
        return updated.some((plan, index) => plan !== plans[index]) ? updated : plans;
      });
      timer = setTimeout(() => void tick(), intervalMs);
    }
    const subscription = AppState.addEventListener('change', state => {
      if (timer) clearTimeout(timer);
      if (state === 'active') void tick();
      else {
        controller?.abort();
        controller = undefined;
        commit(plans => plans.some(plan => !plan.triggeredAt && plan.lowSince !== undefined)
          ? plans.map(plan => plan.triggeredAt ? plan : { ...plan, lowSince: undefined }) : plans);
      }
    });
    void tick();
    return () => { disposed = true; subscription.remove(); controller?.abort(); if (timer) clearTimeout(timer); };
  }, [commit, pending]);

  return {
    plans, ready: Boolean(owner && data?.owner === owner), error,
    save: (mint: string, threshold: number, amount: string) => commit(plans => {
      const plan = { mint, threshold, amount, createdAt: Date.now() };
      return readPlan(plan) ? [...plans.filter(item => item.mint !== mint), plan] : plans;
    }),
    remove: (mint: string) => commit(plans => plans.filter(plan => plan.mint !== mint)),
    recordExecution: (mint: string, signature: string) => commit(plans => plans.map(plan =>
      plan.mint === mint && plan.triggeredAt ? { ...plan, execution: { signature, at: Date.now() } } : plan)),
  };
}
