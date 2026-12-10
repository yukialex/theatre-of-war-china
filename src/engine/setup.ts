import type { GameState, Options, Power, UnitType, Unit } from './types';
import { MAP } from './board';
import { TURN_ORDER } from './rules';

// Spring 1942 starting forces. This game's own set-up, designed for its own map.
// Codes: i infantry, a armor, f fighter, b bomber, g AA gun, B battleship, C carrier, t transport, s submarine.
// A fighter listed in a sea zone with a carrier starts on that carrier.
const SETUP: Record<Power, Record<string, string>> = {
  SU: {
    mos: 'i6 a2 f1 g1', arc: 'i3', bal: 'i1', bel: 'i2', ukr: 'i3 a1', stg: 'i1 a1', cau: 'i3 a1 f1 g1', vol: 'i1', ura: 'i1', wsi: 'i1',
    sfe: 'i2', kaz: 'i1', cas: 'i1', yak: 'i1', kam: 'i1',
    z44: 's1 t1',
  },
  GE: {
    ger: 'i4 a2 f2 b1 g1', fra: 'i3 a1 f1 g1', ita: 'i2 a1 f1 g1', pol: 'i5 a2',
    hun: 'i3 a2 f1', nor: 'i2 f1', fin: 'i2', yug: 'i1', gre: 'i1', lib: 'i2 a1', alg: 'i2',
    z46: 't1 s1', z66: 'B1 t1', z57: 's1',
  },
  UK: {
    uk: 'i2 a1 f2 b1 g1', eca: 'i1', wca: 'i1', egy: 'i2 a1 f1', irq: 'i1', per: 'i1', ein: 'i3 g1', win: 'i1',
    saf: 'i1', bea: 'i1', gol: 'i1', was: 'i1', eas: 'i2 f1', nzl: 'i1', ngu: 'i1',
    z45: 'B1 t1', z52: 't1', z67: 's1', z34: 'C1 f1 t1', z15: 't1',
  },
  JP: {
    jpn: 'i4 a1 f2 b1 g1', man: 'i5 a2 f1 g1', kor: 'i2', cco: 'i4 a2 f1', for: 'i1', phi: 'i3', ich: 'i2 a1 f1',
    sia: 'i1', bur: 'i2', mal: 'i1', bor: 'i2', jav: 'i3', cel: 'i2', car: 'i1', msh: 'i1', gua: 'i1', wak: 'i1',
    z21: 'B1 t1 s1', z23: 'C1 f2 t1', z26: 's1', z27: 't1',
  },
  US: {
    eus: 'i3 a1 f1 b1 g1', cus: 'i1 a1', wus: 'i2 a1 f1 g1', ala: 'i1', hwi: 'i1 f1', mid: 'i1', mex: 'i1',
    cam: 'i1', wid: 'i1', cch: 'i3', yun: 'i1', nch: 'i2', sin: 'i1',
    z53: 't1 s1', z04: 't1 s1', z08: 'B1 C1 f1',
  },
};
const CODE: Record<string, UnitType> = { i: 'inf', a: 'arm', f: 'ftr', b: 'bmb', g: 'aa', B: 'bb', C: 'cv', t: 'tr', s: 'sub' };

export const DEFAULT_OPTIONS: Options = {
  totalVictory: false, noNewComplexes: false, restrictedAttack: false, axisTechStart: false, navalPlacementEnemyZones: false,
};

export function nationalProduction(state: Pick<GameState, 'owner'>, p: Power): number {
  let s = 0;
  for (const t of MAP.territories) if (state.owner[t.id] === p) s += t.ipc;
  return s;
}

export function createGame(seed = Date.now() % 2147483647, options: Partial<Options> = {}): GameState {
  const owner: Record<string, Power | null> = {};
  const ic: Record<string, 'orig' | 'new'> = {};
  for (const t of MAP.territories) { owner[t.id] = t.owner; if (t.ic) ic[t.id] = 'orig'; }
  const units: Unit[] = [];
  let id = 1;
  for (const p of TURN_ORDER) for (const [at, spec] of Object.entries(SETUP[p])) {
    const carriers: Unit[] = [];
    for (const part of spec.split(' ')) {
      const type = CODE[part[0]], n = +part.slice(1);
      for (let k = 0; k < n; k++) {
        const u: Unit = { id: id++, type, owner: p, at, moved: 0 };
        if (type === 'cv') carriers.push(u);
        if (type === 'ftr' && at.startsWith('z')) {
          const cv = carriers.find(c => units.filter(f => f.onCarrier === c.id).length < 2);
          if (cv) u.onCarrier = cv.id;
        }
        units.push(u);
      }
    }
  }
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const state: GameState = {
    version: 1, rng: seed >>> 0 || 1, options: opts, round: 1, turn: 0, phase: 'research',
    ipc: { SU: 0, GE: 0, UK: 0, JP: 0, US: 0 },
    tech: { SU: [], GE: opts.axisTechStart ? ['jets'] : [], UK: [], JP: opts.axisTechStart ? ['superSubs'] : [], US: [] },
    owner, violated: {}, ic, units, nextId: id, purchases: {}, placedAt: {},
    turnStartOwner: { ...owner }, capturedThisTurn: [], rocketUsed: false, researchDone: false,
    battles: [], nextBattleId: 1, decision: null, log: [], winner: null,
    startIncome: { SU: 0, GE: 0, UK: 0, JP: 0, US: 0 },
  };
  for (const p of TURN_ORDER) { state.ipc[p] = nationalProduction(state, p); state.startIncome[p] = state.ipc[p]; }
  return state;
}
