import type { GameState, Options, Power, Tech, Unit } from './types';
import { MAP } from './board';
import { SCN, TURN_ORDER, useScenario, useSides } from './rules';
import { DEFAULT_SCENARIO } from '../scenarios';
import { isCutOff } from './siege';
import { reformIncome } from './reforms';

/** the active scenario's optional rules, each at its default */
export function defaultOptions(): Options {
  return Object.fromEntries(SCN.optionalRules.map(r => [r.id, r.default]));
}

export function nationalProduction(state: Pick<GameState, 'owner'> & { tech?: Record<Power, Tech[]> }, p: Power): number {
  let s = reformIncome(state.tech?.[p]);
  for (const t of MAP.territories) if (state.owner[t.id] === p && !isCutOff(state, t.id)) s += t.ipc;
  for (const r of MAP.regions ?? []) if (r.bonus && r.spaces.every(t => state.owner[t] === p)) s += r.bonus;
  return s;
}

/** a new game of a scenario; that scenario becomes the active one */
export function createGame(seed = Date.now() % 2147483647, options: Options = {}, scenario = DEFAULT_SCENARIO): GameState {
  useScenario(scenario);
  useSides({});
  const owner: Record<string, Power | null> = {};
  const ic: Record<string, 'orig' | 'new'> = {};
  for (const t of MAP.territories) { owner[t.id] = t.owner; if (t.ic) ic[t.id] = 'orig'; }
  const units: Unit[] = [];
  let id = 1;
  const generalType = Object.keys(SCN.units).find(t => SCN.units[t].tags?.includes('general'));
  for (const f of [...SCN.factions, ...SCN.minors ?? []]) for (const [at, spec] of Object.entries(f.setup)) {
    const carriers: Unit[] = [];
    for (const part of spec.split(' ').filter(Boolean)) {
      if (part[0] === '@') {
        const g = part.slice(1);
        if (!generalType || !SCN.generals?.[g]) throw new Error(`Unknown general ${g} in the set-up of ${f.id}`);
        units.push({ id: id++, type: generalType, owner: f.id, at, moved: 0, name: g });
        continue;
      }
      const type = SCN.codes[part[0]], n = +part.slice(1);
      if (!type) throw new Error(`Unknown unit code ${part[0]} in the set-up of ${f.id}`);
      for (let k = 0; k < n; k++) {
        const u: Unit = { id: id++, type, owner: f.id, at, moved: 0 };
        if (type === 'cv') carriers.push(u);
        if (type === 'ftr' && at.startsWith('z')) {
          const cv = carriers.find(c => units.filter(x => x.onCarrier === c.id).length < 2);
          if (cv) u.onCarrier = cv.id;
        }
        units.push(u);
      }
    }
  }
  const opts = { ...defaultOptions(), ...options };
  const startTech = SCN.startTech?.(opts) ?? {};
  const perPower = <T>(f: (p: Power) => T) => Object.fromEntries(TURN_ORDER.map(p => [p, f(p)])) as Record<Power, T>;
  const state: GameState = {
    version: 1, scenario: SCN.id, rng: seed >>> 0 || 1, options: opts, round: 1, turn: 0, phase: 'research',
    ipc: perPower(() => 0),
    tech: perPower(p => [...(startTech[p] ?? [])]),
    owner, violated: {}, ic, units, nextId: id, purchases: {}, placedAt: {},
    turnStartOwner: { ...owner }, capturedThisTurn: [], rocketUsed: false, researchDone: false,
    battles: [], nextBattleId: 1, decision: null, log: [], winner: null,
    startIncome: perPower(() => 0),
  };
  for (const p of TURN_ORDER) { state.ipc[p] = nationalProduction(state, p); state.startIncome[p] = state.ipc[p]; }
  return state;
}
