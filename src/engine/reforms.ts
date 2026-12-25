// Reforms (Scenario.reforms), the 變法 of 戰國: a state buys a reform with gold at the start of its turn,
// one a turn, in place of rolling for stratagems. A reform is a tech id: its effect on units is in
// Scenario.techEffects, and it may also raise the state's income or its envoys' number. Some reforms
// are cheaper for the states that made them famous.
import type { GameState, Power, Tech } from './types';
import { SCN } from './rules';

/** what the reform costs the state */
export function reformCost(id: Tech, p: Power): number {
  const r = SCN.reforms?.[id];
  if (!r) return 0;
  return r.cheapFor?.includes(p) ? Math.ceil(r.cost / 2) : r.cost;
}

/** the reforms the state has not yet made */
export const reformsOpen = (s: Pick<GameState, 'tech'>, p: Power): Tech[] =>
  Object.keys(SCN.reforms ?? {}).filter(id => !(s.tech[p] ?? []).includes(id));

/** the income the state's reforms add each turn */
export const reformIncome = (tech: Tech[] | undefined) =>
  (tech ?? []).reduce((a, id) => a + (SCN.reforms?.[id]?.income ?? 0), 0);

/** how much the state's reforms lift its envoys' number */
export const reformEnvoy = (tech: Tech[] | undefined) =>
  (tech ?? []).reduce((a, id) => a + (SCN.reforms?.[id]?.envoy ?? 0), 0);

/** whether the state to move may still make a reform this turn */
export const reformPhase = (s: GameState) => !!SCN.reforms && !s.winner && !s.decision && s.phase === 'research' && !s.reformDone;
