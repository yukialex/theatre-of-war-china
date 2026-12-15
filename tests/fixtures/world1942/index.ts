// World War, spring 1942: the scenario inherited from Theatre of War 1942. It stays as the engine's working
// example until the first Chinese era (三國) replaces it.
import type { Scenario } from '../../../src/engine/scenario';
import type { MapData } from '../../../src/engine/board';
import { m } from '../../../src/i18n/i18n';
import map from './map.json';
import en from './locales/en.json';
import zhHant from './locales/zh-Hant.json';
import { PIECES } from './pieces';

const AXIS_CAPITALS = ['ger', 'jpn'], ALLIED_CAPITALS = ['mos', 'uk', 'eus'];
const AXIS_ECONOMIC_TARGET = 84;

export const world1942: Scenario = {
  id: 'world1942',
  sides: ['Allies', 'Axis'],
  // Spring 1942 starting forces. This game's own set-up, designed for its own map.
  // Codes: i infantry, a armor, f fighter, b bomber, g AA gun, B battleship, C carrier, t transport, s submarine.
  // A fighter listed in a sea zone with a carrier starts on that carrier.
  factions: [
    {
      id: 'SU', side: 'Allies', capital: 'mos', color: '#9a3b2c', light: '#d39a8c', dark: '#5e1f15', defaultPlayer: 'human',
      setup: {
        mos: 'i6 a2 f1 g1', arc: 'i3', bal: 'i1', bel: 'i2', ukr: 'i3 a1', stg: 'i1 a1', cau: 'i3 a1 f1 g1', vol: 'i1', ura: 'i1', wsi: 'i1',
        sfe: 'i2', kaz: 'i1', cas: 'i1', yak: 'i1', kam: 'i1',
        z44: 's1 t1',
      },
    },
    {
      id: 'GE', side: 'Axis', capital: 'ger', color: '#59625f', light: '#a9b1ad', dark: '#2f3533', defaultPlayer: 'ai',
      setup: {
        ger: 'i4 a2 f2 b1 g1', fra: 'i3 a1 f1 g1', ita: 'i2 a1 f1 g1', pol: 'i5 a2',
        hun: 'i3 a2 f1', nor: 'i2 f1', fin: 'i2', yug: 'i1', gre: 'i1', lib: 'i2 a1', alg: 'i2',
        z46: 't1 s1', z66: 'B1 t1', z57: 's1',
      },
    },
    {
      id: 'UK', side: 'Allies', capital: 'uk', color: '#b48c45', light: '#e6cf9a', dark: '#6f5420', defaultPlayer: 'human',
      setup: {
        uk: 'i2 a1 f2 b1 g1', eca: 'i1', wca: 'i1', egy: 'i2 a1 f1', irq: 'i1', per: 'i1', ein: 'i3 g1', win: 'i1',
        saf: 'i1', bea: 'i1', gol: 'i1', was: 'i1', eas: 'i2 f1', nzl: 'i1', ngu: 'i1',
        z45: 'B1 t1', z52: 't1', z67: 's1', z34: 'C1 f1 t1', z15: 't1',
      },
    },
    {
      id: 'JP', side: 'Axis', capital: 'jpn', color: '#d6892c', light: '#f2c48a', dark: '#8a5210', defaultPlayer: 'ai',
      setup: {
        jpn: 'i4 a1 f2 b1 g1', man: 'i5 a2 f1 g1', kor: 'i2', cco: 'i4 a2 f1', for: 'i1', phi: 'i3', ich: 'i2 a1 f1',
        sia: 'i1', bur: 'i2', mal: 'i1', bor: 'i2', jav: 'i3', cel: 'i2', car: 'i1', msh: 'i1', gua: 'i1', wak: 'i1',
        z21: 'B1 t1 s1', z23: 'C1 f2 t1', z26: 's1', z27: 't1',
      },
    },
    {
      id: 'US', side: 'Allies', capital: 'eus', color: '#5a7838', light: '#b2c68f', dark: '#33461d', defaultPlayer: 'human',
      setup: {
        eus: 'i3 a1 f1 b1 g1', cus: 'i1 a1', wus: 'i2 a1 f1 g1', ala: 'i1', hwi: 'i1 f1', mid: 'i1', mex: 'i1',
        cam: 'i1', wid: 'i1', cch: 'i3', yun: 'i1', nch: 'i2', sin: 'i1',
        z53: 't1 s1', z04: 't1 s1', z08: 'B1 C1 f1',
      },
    },
  ],
  map: map as unknown as MapData,
  units: {
    inf: { cost: 3, attack: 1, defense: 2, move: 1, domain: 'land', size: 1 },
    arm: { cost: 5, attack: 3, defense: 2, move: 2, domain: 'land', tags: ['blitz'] },
    ftr: { cost: 12, attack: 3, defense: 4, move: 4, domain: 'air' },
    bmb: { cost: 15, attack: 4, defense: 1, move: 6, domain: 'air' },
    aa: { cost: 5, attack: 0, defense: 0, move: 1, domain: 'land' },
    bb: { cost: 24, attack: 4, defense: 4, move: 2, domain: 'sea' },
    cv: { cost: 18, attack: 1, defense: 3, move: 2, domain: 'sea' },
    tr: { cost: 8, attack: 0, defense: 1, move: 2, domain: 'sea' },
    sub: { cost: 8, attack: 2, defense: 2, move: 2, domain: 'sea' },
  },
  codes: { i: 'inf', a: 'arm', f: 'ftr', b: 'bmb', g: 'aa', B: 'bb', C: 'cv', t: 'tr', s: 'sub' },
  lossOrder: ['tr', 'inf', 'arm', 'sub', 'ftr', 'cv', 'bmb', 'bb', 'aa'],
  techTable: ['jets', 'rockets', 'superSubs', 'longRange', 'industrial', 'heavyBombers'],
  icCost: 15,
  researchDieCost: 5,
  neutralPenalty: 3,
  optionalRules: [
    { id: 'totalVictory', default: false },
    { id: 'restrictedAttack', default: false },
    { id: 'axisTechStart', default: false },
    { id: 'noNewComplexes', default: false },
    { id: 'navalPlacementEnemyZones', default: false },
  ],
  restrictedAttacker: 'SU',
  startTech: o => o.axisTechStart ? { GE: ['jets'], JP: ['superSubs'] } : {},
  victory(s, endOfRound, production) {
    const side = (p: string | null) => p && world1942.factions.find(f => f.id === p)!.side;
    const held = (cap: string, sd: string) => side(s.owner[cap]) === sd;
    const tv = s.options.totalVictory;
    if (AXIS_CAPITALS.every(t => held(t, 'Allies')) && (!tv || ALLIED_CAPITALS.every(t => held(t, 'Allies'))))
      return { side: 'Allies', reason: m('w42.win.allies') };
    if (ALLIED_CAPITALS.filter(t => held(t, 'Axis')).length >= 2 && (!tv || AXIS_CAPITALS.every(t => held(t, 'Axis'))))
      return { side: 'Axis', reason: m('w42.win.axisCapitals') };
    if (endOfRound && production('GE') + production('JP') >= AXIS_ECONOMIC_TARGET)
      return { side: 'Axis', reason: m('w42.win.axisEconomy', { n: AXIS_ECONOMIC_TARGET }) };
    return null;
  },
  statusLine: (_s, production) => m('w42.status', { n: production('GE') + production('JP'), target: AXIS_ECONOMIC_TARGET }),
  pieces: PIECES,
  ai: { navalPowers: ['US', 'UK'] },
  locales: { en, 'zh-Hant': zhHant },
  ruleSections: ['goal', 'turn', 'units', 'move', 'combat', 'place', 'tech', 'options', 'controls'],
};
