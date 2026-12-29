/**
 * Silent Global Crowdsourced RL Evolution Client (`Supabase public.ai_policy_stats`).
 *
 * - Hydrates latest crowdsourced tactical policy quietly on startup (with 30-min localStorage cache).
 * - Merges global player match stats with our 54,000-episode offline RL baseline via Bayesian shrinkage
 *   so early noise can never degrade AI quality while genuine meta-discoveries smoothly evolve the AI.
 * - Reports anonymized match tactical telemetry (<1KB, zero PII) silently after match settlement via
 *   the rate-limited, server-validated `record_ai_match_experience` RPC.
 * - Completely silent & invisible in UI; gracefully no-ops offline or in headless Node tests.
 */

import { supabase } from './authStore';
import {
  applyGlobalCloudPolicies,
  getLegalInMatchActions,
  InMatchActionId,
  RL_INMATCH_POLICY,
  RL_PREMATCH_POLICY,
} from './aiTacticsBrain';

export interface CloudExperienceEntry {
  policy_type: 'prematch' | 'inmatch';
  state_key: string;
  action_id: string;
  reward: number;
}

const CACHE_KEY = 'fm_global_ai_policy_v1';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

const PREMATCH_PRIOR_N = 180;
const PREMATCH_BASE_MEAN = 1.62;
const PREMATCH_ALT_MEAN = 1.38;
const INMATCH_PRIOR_N = 160;
const INMATCH_BASE_MEAN = 1.56;
const INMATCH_ALT_MEAN = 1.38;
const MIN_CLOUD_SAMPLES_TO_SWITCH = 12;
const MIN_POSTERIOR_MARGIN = 0.025;

let hydratedOnce = false;

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof navigator !== 'undefined';
}

function readCachedPolicies(): { prematch: Record<string, string>; inmatch: Record<string, InMatchActionId>; ts: number } | null {
  if (!isBrowser()) return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.ts === 'number' && parsed.prematch && parsed.inmatch) {
      return parsed;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function writeCachedPolicies(prematch: Record<string, string>, inmatch: Record<string, InMatchActionId>) {
  if (!isBrowser()) return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ prematch, inmatch, ts: Date.now() }));
  } catch {
    /* ignore */
  }
}

/**
 * Computes Bayesian-shrunk policy overrides from raw Supabase `ai_policy_stats` rows.
 * Exported for unit/regression testing.
 */
export function computeCloudPolicyOverrides(
  rows: Array<{ policy_type: string; state_key: string; action_id: string; reward_sum: number; sample_count: number }>
): { prematch: Record<string, string>; inmatch: Record<string, InMatchActionId> } {
  const preByState = new Map<string, Map<string, { sum: number; n: number }>>();
  const inByState = new Map<string, Map<string, { sum: number; n: number }>>();

  for (const r of rows) {
    const n = Number(r.sample_count || 0);
    const sum = Number(r.reward_sum || 0);
    if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(sum)) continue;
    const target = r.policy_type === 'prematch' ? preByState : r.policy_type === 'inmatch' ? inByState : null;
    if (!target) continue;
    let m = target.get(r.state_key);
    if (!m) {
      m = new Map();
      target.set(r.state_key, m);
    }
    m.set(r.action_id, { sum, n });
  }

  const prematch: Record<string, string> = {};
  for (const [stateKey, actionMap] of preByState.entries()) {
    const baseAction = RL_PREMATCH_POLICY[stateKey];
    if (!baseAction) continue;
    const baseRec = actionMap.get(baseAction);
    const basePost = (PREMATCH_PRIOR_N * PREMATCH_BASE_MEAN + (baseRec?.sum || 0)) / (PREMATCH_PRIOR_N + (baseRec?.n || 0));
    let bestAction = baseAction;
    let bestPost = basePost;
    for (const [act, rec] of actionMap.entries()) {
      if (act === baseAction || rec.n < MIN_CLOUD_SAMPLES_TO_SWITCH) continue;
      const post = (PREMATCH_PRIOR_N * PREMATCH_ALT_MEAN + rec.sum) / (PREMATCH_PRIOR_N + rec.n);
      if (post > bestPost + MIN_POSTERIOR_MARGIN) {
        bestPost = post;
        bestAction = act;
      }
    }
    if (bestAction !== baseAction) {
      prematch[stateKey] = bestAction;
    }
  }

  const inmatch: Record<string, InMatchActionId> = {};
  for (const [stateKey, actionMap] of inByState.entries()) {
    const baseAction = RL_INMATCH_POLICY[stateKey];
    if (!baseAction) continue;
    const legal = new Set<string>(getLegalInMatchActions(stateKey));
    const baseRec = actionMap.get(baseAction);
    const basePost = (INMATCH_PRIOR_N * INMATCH_BASE_MEAN + (baseRec?.sum || 0)) / (INMATCH_PRIOR_N + (baseRec?.n || 0));
    let bestAction: InMatchActionId = baseAction;
    let bestPost = basePost;
    for (const [act, rec] of actionMap.entries()) {
      if (act === baseAction || !legal.has(act) || rec.n < MIN_CLOUD_SAMPLES_TO_SWITCH) continue;
      const post = (INMATCH_PRIOR_N * INMATCH_ALT_MEAN + rec.sum) / (INMATCH_PRIOR_N + rec.n);
      if (post > bestPost + MIN_POSTERIOR_MARGIN) {
        bestPost = post;
        bestAction = act as InMatchActionId;
      }
    }
    if (bestAction !== baseAction) {
      inmatch[stateKey] = bestAction;
    }
  }

  return { prematch, inmatch };
}

/**
 * Quietly loads cached & latest global crowdsourced AI policy overrides on app startup.
 */
export async function hydrateGlobalAiPolicy(forceRefresh = false): Promise<void> {
  if (!isBrowser()) return;
  if (hydratedOnce && !forceRefresh) return;
  hydratedOnce = true;

  const cached = readCachedPolicies();
  if (cached) {
    applyGlobalCloudPolicies(cached.prematch, cached.inmatch);
    if (!forceRefresh && Date.now() - cached.ts < CACHE_TTL_MS) {
      return;
    }
  }

  if (navigator.onLine === false) return;

  try {
    const { data, error } = await supabase
      .from('ai_policy_stats')
      .select('policy_type, state_key, action_id, reward_sum, sample_count');
    if (error || !Array.isArray(data)) return;
    const overrides = computeCloudPolicyOverrides(data);
    applyGlobalCloudPolicies(overrides.prematch, overrides.inmatch);
    writeCachedPolicies(overrides.prematch, overrides.inmatch);
  } catch {
    /* silently ignore offline / transient network errors */
  }
}

/**
 * Silently contributes anonymized tactical experience from a completed match to global Supabase evolution.
 * Fire-and-forget; never blocks gameplay or surfaces errors.
 */
export function reportMatchAiExperience(entries: CloudExperienceEntry[]): void {
  if (!isBrowser() || !entries.length) return;
  if (navigator.onLine === false) return;

  const payload = entries.slice(0, 12);
  void (async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session?.user) return;
      await supabase.rpc('record_ai_match_experience', { p_entries: payload });
    } catch {
      /* silently ignore offline / rate-limited / network errors */
    }
  })();
}
