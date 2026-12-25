// 戰國, 334 BC: the year the kings of 齊 and 魏 recognised each other as kings at 徐州 (徐州相王). Seven great
// states, each for itself, with nine minor powers between them.
//
// Unit ids are roles the engine knows: inf (cheap foot that rides two to a boat), arm (fast, blitzing),
// tr (transport). bow, chariot and mc are this era's own.
import type { Faction, Scenario } from '../../engine/scenario';
import type { MapData } from '../../engine/board';
import type { GameState, Power } from '../../engine/types';
import { m } from '../../i18n/i18n';
import map from './map.json';
import places from './places.json';
import en from './locales/en.json';
import zhHant from './locales/zh-Hant.json';
import { PIECES } from './pieces';

/** the seven great states, in turn order: the order 齊楚燕韓趙魏秦 in which they are traditionally named */
export const STATES = ['qi', 'chu', 'yan', 'han', 'zhao', 'liang', 'qin'];
/** a state wins at once by holding this many of the seven capitals, its own included */
export const CAPITALS_TO_WIN = 4;
/** with the turn limit: the round after which the state holding the most walled cities wins */
export const TURN_LIMIT = 20;

const mapData = map as unknown as MapData;
const CITY_SPACES = mapData.territories.filter(t => t.points?.some(p => p.kind === 'city')).map(t => t.id);
/** walled cities each great state holds */
export function cityCounts(s: Pick<GameState, 'owner'>): Record<Power, number> {
  const out = Object.fromEntries(STATES.map(p => [p, 0]));
  for (const t of CITY_SPACES) { const o = s.owner[t]; if (o && o in out) out[o]++; }
  return out;
}

const state = (id: Power, capital: string, color: string, light: string, dark: string, setup: Record<string, string>, defaultPlayer: 'human' | 'ai' = 'ai'): Faction =>
  ({ id, side: id, capital, color, light, dark, setup, defaultPlayer });
const minor = (id: string, color: string, light: string, dark: string, setup: Record<string, string>): Faction =>
  ({ id, side: 'minor:' + id, capital: '', color, light, dark, setup, defaultPlayer: 'ai' });

export const zhanguo: Scenario = {
  id: 'zhanguo',
  sides: STATES,
  // Codes: i infantry, b crossbowmen, c chariots, a cavalry, e siege engines, t boat, m warship; @name a general.
  factions: [
    state('qi', 'linzi', '#2f8483', '#b4dfdd', '#124847', {
      linzi: 'i3 b2 c1 @sunbin', jimo: 'i1 @tiandan', gaotang: 'i1 @tianji', jibei: 'i1', ju: 'i1', donga: 'i1', xue: 'i1',
    }),
    state('chu', 'ying', '#a8402f', '#ebb9ad', '#5c1d13', {
      ying: 'i3 b1 c1 @xiangyan', wan: 'i3 b1 @zhaoyang', chen: 'i2', shouchun: 'i2', fangcheng: 'i1', shangcai: 'i1', yancheng: 'i1',
      hanzhong: 'i1', jiangxia: 'i1', chao: 'i1', xiapi: 'i1', danyang: 'i1', lujiang: 'i1', shangyong: 'i1', changsha: 'i1 @zhuangqiao',
    }),
    state('yan', 'ji', '#3f7d3a', '#bfe1b2', '#1d4a1a', { ji: 'i4 b1 c1 @yueyi', wuyang: 'i3 b1 @juxin', shanggu: 'i1 a1 @qinkai', yuyang: 'i1', hejian: 'i2 b1' }),
    state('han', 'xinzheng', '#b5793a', '#ecd2b0', '#5e3a12', { xinzheng: 'i4 b2 @baoyuan', yiyang: 'i2 b1 @gongzhong', xingyang: 'i1', yangzhai: 'i2 b1', pingyang: 'i1', shangdang: 'i2' }),
    state('zhao', 'handan', '#7a4f99', '#d9c6e8', '#3e2257', { handan: 'i3 b1 c1 @lianpo', jinyang: 'i2 a1 @zhaoshe', julu: 'i1', xihe: 'i1', dai: 'i1 a1 @limu' }),
    state('liang', 'daliang', '#3d5f91', '#b8c7df', '#1d3354', {
      daliang: 'i3 b1 c1 @gongsunyan', hedong: 'i3 b1 c1 @mangmao', henei: 'i2', hexi: 'i3 b1', shangjun: 'i1', shan: 'i1',
    }),
    state('qin', 'neishi', '#3a3a3a', '#c9c9c9', '#111111', { neishi: 'i3 b1 c1 a1 @baiqi', yongcheng: 'i1', longxi: 'i1 a1 @simacuo', shang: 'i1' }, 'human'),
  ],
  minors: [
    minor('zhou', '#a8933a', '#e8dca6', '#5a4c12', { luoyi: 'i3 b2' }),
    minor('song', '#8a6440', '#e0ccb4', '#4b3218', { song: 'i2', pengcheng: 'i1' }),
    minor('lu', '#6f7f3a', '#d6dfb0', '#363f12', { lu: 'i2' }),
    minor('wey', '#5f7f8f', '#c4d6df', '#26404b', { wey: 'i1' }),
    minor('zhongshan', '#8f5f6f', '#e2c4cd', '#4b2633', { zhongshan: 'i3 c1' }),
    minor('shuguo', '#b87a33', '#f1d4aa', '#63400f', { shu: 'i4 b1', qiong: 'i1' }),
    minor('baguo', '#7a6f99', '#d2cce6', '#3a3257', { ba: 'i3', langzhong: 'i1' }),
    minor('yue', '#3a8f6a', '#b4e0cc', '#14472f', { wu: 'i2', kuaiji: 'i2' }),
    minor('yiqu', '#99704f', '#e6d0bd', '#4f3220', { beidi: 'i1 a2' }),
  ],
  // envoys: 5 gold a die, a point of favour on 2 or less, unless a minor power leans one way (0: will not
  // receive that state's envoys at all).
  // 衛 was a client of 魏; 中山 was 趙's old enemy and 齊's friend; 巴 called on 秦 against 蜀 in 316;
  // 齊 urged 越 against 楚 in 333, and 楚 then destroyed it; 義渠 fought 秦 for two centuries.
  diplomacy: {
    dieCost: 5, need: 2,
    minors: {
      zhou: { favour: 4 },
      song: { favour: 3 },
      lu: { favour: 3, need: { qi: 0 } },
      wey: { favour: 2, need: { liang: 3 } },
      zhongshan: { favour: 5, need: { zhao: 0, qi: 3 } },
      shuguo: { favour: 4 },
      baguo: { favour: 4, need: { qin: 3 } },
      yue: { favour: 4, need: { chu: 0, qi: 3 } },
      yiqu: { favour: 4, need: { qin: 0 } },
    },
  },
  // 合縱連橫: leagues of up to three states, kept at least three rounds or left at half the treasury
  treaties: { term: 3, maxMembers: 3 },
  // Generals of the age, not all in the field in 334 BC: the board's war runs over decades.
  // traits: 騎 cavalry, 攻 siege, 守 defender, 謀 strategist
  generals: {
    sunbin: { faction: 'qi', leadership: 3, trait: 'strategist' }, tianji: { faction: 'qi', leadership: 2, trait: 'cavalry' },
    tiandan: { faction: 'qi', leadership: 2, trait: 'defender' },
    xiangyan: { faction: 'chu', leadership: 2, trait: 'defender' }, zhaoyang: { faction: 'chu', leadership: 2, trait: 'siege' },
    zhuangqiao: { faction: 'chu', leadership: 1, trait: 'cavalry' },
    yueyi: { faction: 'yan', leadership: 3, trait: 'strategist' }, qinkai: { faction: 'yan', leadership: 2, trait: 'cavalry' },
    juxin: { faction: 'yan', leadership: 1 },
    baoyuan: { faction: 'han', leadership: 2, trait: 'defender' }, gongzhong: { faction: 'han', leadership: 1, trait: 'strategist' },
    lianpo: { faction: 'zhao', leadership: 3, trait: 'defender' }, limu: { faction: 'zhao', leadership: 2, trait: 'cavalry' },
    zhaoshe: { faction: 'zhao', leadership: 2, trait: 'strategist' },
    gongsunyan: { faction: 'liang', leadership: 2, trait: 'strategist' }, mangmao: { faction: 'liang', leadership: 2, trait: 'siege' },
    baiqi: { faction: 'qin', leadership: 3, trait: 'siege' }, simacuo: { faction: 'qin', leadership: 2, trait: 'strategist' },
  },
  map: mapData,
  // Chariots rule the plain and founder in rough ground, attacking or defending; cavalry suffer only in
  // mountains and marsh.
  terrain: {
    plain: { cost: 0, defense: 0 },
    hills: { cost: 1, defense: 1, chariot: -1 },
    mountains: { cost: 2, defense: 2, cavalry: -1, chariot: -2 },
    marsh: { cost: 1, defense: 0, cavalry: -1, chariot: -2 },
  },
  units: {
    inf: { cost: 3, attack: 1, defense: 2, move: 1, domain: 'land', size: 1 },
    bow: { cost: 4, attack: 1, defense: 3, move: 1, domain: 'land', size: 1 },
    chariot: { cost: 6, attack: 3, defense: 2, move: 2, domain: 'land', tags: ['chariot'] },
    arm: { cost: 5, attack: 3, defense: 1, move: 2, domain: 'land', tags: ['cavalry', 'blitz'] },
    siege: { cost: 4, attack: 1, defense: 1, move: 1, domain: 'land', tags: ['siege'] },
    gen: { cost: 0, attack: 2, defense: 2, move: 2, domain: 'land', size: 1, tags: ['general'], buyable: false },
    tr: { cost: 6, attack: 0, defense: 1, move: 2, domain: 'sea' },
    mc: { cost: 8, attack: 2, defense: 2, move: 2, domain: 'sea' },
  },
  codes: { i: 'inf', b: 'bow', c: 'chariot', a: 'arm', e: 'siege', t: 'tr', m: 'mc' },
  lossOrder: ['tr', 'inf', 'siege', 'bow', 'arm', 'mc', 'chariot', 'gen'],
  // no stratagem dice: the states buy reforms (變法) instead
  techTable: [],
  reforms: {
    likui: { cost: 20, income: 3 }, // 李悝: 盡地力之教, in 魏 about 400 BC
    qingzhong: { cost: 16, income: 2, cheapFor: ['qi'] }, // 輕重之術 of the 管子, 齊's way with markets
    shangyang: { cost: 20, cheapFor: ['qin'] }, // 商鞅: 軍功爵, in 秦 from 356 BC
    wuzu: { cost: 20, cheapFor: ['chu', 'liang'] }, // 吳起's picked foot, in 魏 and then in 楚
    jingnu: { cost: 16, cheapFor: ['han'] }, // 天下之強弓勁弩皆從韓出
    hufu: { cost: 20, cheapFor: ['zhao'] }, // 胡服騎射, 趙武靈王 in 307 BC
    gongshu: { cost: 16 }, // 公輸般's scaling ladders and engines
    zhaoxian: { cost: 16, envoy: 1, cheapFor: ['yan'] }, // 燕昭王's 黃金臺, calling the able from every state
  },
  techEffects: {
    shangyang: { unit: 'inf', attack: 1 }, wuzu: { unit: 'inf', defense: 1 }, jingnu: { unit: 'bow', attack: 1 },
    hufu: { unit: 'arm', attack: 1, defense: 1 }, gongshu: { unit: 'siege', attack: 1 },
  },
  // the reforms already made by 334 BC
  startTech: () => ({ liang: ['likui'], qin: ['shangyang'], han: ['jingnu'] }),
  siege: { walls: 2, engineTech: 'gongshu' },
  icCost: 15,
  researchDieCost: 5,
  neutralPenalty: 0,
  optionalRules: [{ id: 'turnLimit', default: true }],
  victory(s, endOfRound, production) {
    const caps = STATES.map(p => s.owner[zhanguo.factions.find(f => f.id === p)!.capital]);
    for (const p of STATES) {
      const n = caps.filter(o => o === p).length;
      if (n >= CAPITALS_TO_WIN) return { side: p, reason: m('zg.win.capitals', { who: m('faction.' + p), n }) };
    }
    if (endOfRound && s.options.turnLimit && s.round >= TURN_LIMIT) {
      const cities = cityCounts(s);
      // the most walled cities; then the most production; then the first in turn order
      const best = [...STATES].sort((a, b) => cities[b] - cities[a] || production(b) - production(a))[0];
      return { side: best, reason: m('zg.win.cities', { round: s.round, who: m('faction.' + best), n: cities[best] }) };
    }
    return null;
  },
  statusLine: s => {
    const cities = cityCounts(s);
    const top = Math.max(...STATES.map(p => cities[p]));
    const leaders = STATES.filter(p => cities[p] === top).map(p => m('faction.' + p));
    return s.options.turnLimit
      ? m('zg.status', { list: leaders, n: top, round: s.round, limit: TURN_LIMIT })
      : m('zg.statusOpen', { list: leaders, n: top });
  },
  pieces: PIECES,
  locales: { en: { ...en, ...places.en }, 'zh-Hant': { ...zhHant, ...places['zh-Hant'] } },
  ruleSections: ['goal', 'turn', 'treaties', 'units', 'generals', 'terrain', 'siege', 'minors', 'reforms', 'controls'],
};
