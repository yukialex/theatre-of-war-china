// 三國, 209: after the Red Cliffs. Wei (曹操) against the Sun–Liu alliance (孫權's 吳 and 劉備's 蜀),
// with five minor powers holding the rest of the realm.
//
// Unit ids are roles the engine knows: inf (cheap foot that rides two to a boat), arm (fast, blitzing),
// tr (transport), bb (warship that supports landings). bow, mc and gen are this era's own.
import type { Faction, Scenario } from '../../engine/scenario';
import type { MapData } from '../../engine/board';
import type { GameState } from '../../engine/types';
import { m } from '../../i18n/i18n';
import map from './map.json';
import places from './places.json';
import en from './locales/en.json';
import zhHant from './locales/zh-Hant.json';
import { PIECES } from './pieces';

/** Wei wins by taking both; the alliance (or, once it breaks, Wu or Shu alone) by taking Wei's capital */
const ALLIED_CAPITALS = ['danyang', 'changsha'], WEI_CAPITAL = 'yingchuan';
/** with the turn limit: the round the war is decided, and the walled cities a side needs then */
export const TURN_LIMIT = 15, CITY_TARGET = 5;
/** the 孫劉 alliance is sworn until this round; breaking it earlier costs half the treasury */
export const ALLIANCE_TERM = 8;

const mapData = map as unknown as MapData;
/** a faction's side in this game: as set up, unless it has broken the alliance (minor powers: none of these) */
const SETUP_SIDE: Record<string, string> = { wei: 'wei', wu: 'sunliu', shu: 'sunliu' };
const sideIn = (s: Pick<GameState, 'sides'>, p: string) => s.sides?.[p] ?? SETUP_SIDE[p];
/** walled cities held by a side (the game's current sides: the alliance may have broken) */
export function sideCities(s: Pick<GameState, 'owner' | 'sides'>, side: string): number {
  return mapData.territories.filter(t => t.points?.some(p => p.kind === 'city') && sideIn(s, s.owner[t.id] ?? '') === side).length;
}
/** walled cities held by the Sun–Liu alliance */
export const allianceCities = (s: Pick<GameState, 'owner' | 'sides'>) => sideCities(s, 'sunliu');
/** the sides fighting Wei: the alliance, or Wu and Shu each alone once it has broken */
const rivals = (s: Pick<GameState, 'sides'>) => [...new Set(['wu', 'shu'].map(p => sideIn(s, p)))];

const minor = (id: string, color: string, light: string, dark: string, setup: Record<string, string>): Faction =>
  ({ id, side: 'minor:' + id, capital: '', color, light, dark, setup, defaultPlayer: 'ai' });

export const sanguo: Scenario = {
  id: 'sanguo',
  sides: ['wei', 'sunliu'],
  // Codes: i infantry, b crossbowmen, a cavalry, t troop boat, m assault junk, B tower ship; @name a general.
  factions: [
    {
      id: 'wei', side: 'wei', capital: WEI_CAPITAL, color: '#3d5f91', light: '#b8c7df', dark: '#1d3354', defaultPlayer: 'ai',
      setup: {
        yingchuan: 'i3 b1 a1 @caocao', henan: 'i2', weijun: 'i2 a1 @zhanghe', chenliu: 'i1', runan: 'i2', liang: 'i1', pei: 'i1',
        jingzhao: 'i2 a2 @xiahouyuan', fufeng: 'i1 a1', hongnong: 'i1', pingyi: 'i1', hedong: 'i1',
        nanyang: 'i2 a1 @xuhuang', xiangyang: 'i3 b1 a1 @caoren', r_han: 't1',
        jiujiang: 'i3 b1 @zhangliao', xiapi: 'i1', guangling: 'i1', pengcheng: 'i1', donghai: 'i1',
        taiyuan: 'i1', shangdang: 'i1', changshan: 'i1', zhuo: 'i1', guangyang: 'i1', qi: 'i1', jinan: 'i1', dongjun: 'i1',
      },
    },
    {
      id: 'wu', side: 'sunliu', capital: 'danyang', color: '#a8402f', light: '#ebb9ad', dark: '#5c1d13', defaultPlayer: 'ai',
      setup: {
        danyang: 'i2 b1 @sunquan', wujun: 'i2', kuaiji: 'i1', yuzhang: 'i1', poyang: 'i1', xindu: 'i1',
        nanjun: 'i2 b1 a1 @zhouyu @ganning', lujiang: 'i2 @lumeng',
        r_jing: 'B1 t1', r_ruxu: 'm1 t1', r_jiangkou: 'm1',
      },
    },
    {
      id: 'shu', side: 'sunliu', capital: 'changsha', color: '#3f7d3a', light: '#bfe1b2', dark: '#1d4a1a', defaultPlayer: 'human',
      setup: {
        changsha: 'i2 b1 @liubei @huangzhong', jiangxia: 'i2 a1 @guanyu', wuling: 'i1 @zhangfei', lingling: 'i1 @zhugeliang',
        guiyang: 'i1 @zhaoyun', r_xiakou: 'm1 t1',
      },
    },
  ],
  minors: [
    minor('liuzhang', '#a8933a', '#e8dca6', '#5a4c12', {
      shujun: 'i3 b1', guanghan: 'i2', bajun: 'i2 @yanyan', badong: 'i1 b1', baxi: 'i1', qianwei: 'i1', hanjia: 'i1',
      yuexi: 'i1', zangke: 'i1', yizhoujun: 'i1', yongchang: 'i1',
    }),
    minor('zhanglu', '#7a4f99', '#d9c6e8', '#3e2257', { hanzhong: 'i3 b1' }),
    minor('xiliang', '#8a6440', '#e0ccb4', '#4b3218', {
      hanyang: 'i1 a2 @machao', jincheng: 'i1 a1 @hansui', longxi: 'i1 a1', anding: 'a1', beidi: 'a1', wudu: 'i1',
      xiping: 'i1', wuwei: 'i1', zhangye: 'i1', jiuquan: 'i1',
    }),
    minor('gongsun', '#2f8483', '#b4dfdd', '#124847', { liaodong: 'i3 a1' }),
    minor('shixie', '#b87a33', '#f1d4aa', '#63400f', { jiaozhi: 'i2', nanhai: 'i1', cangwu: 'i1', yulin: 'i1', hepu: 'i1', jiuzhen: 'i1' }),
  ],
  alliances: [{ side: 'sunliu', members: ['wu', 'shu'], term: ALLIANCE_TERM }],
  // the 長江 crossings and the stretch of river that watches each: enemy warships there block the crossing
  blockades: { jingkou: 'r_jiangkou', niuzhu: 'r_ruxu', xunyang: 'r_xunyang', chibi: 'r_xiakou', gongan: 'r_jing' },
  // envoys: 5 gold a die, a point of favour on 2 or less, unless a minor power leans one way (0: will not
  // receive that faction's envoys at all).
  // 劉璋 invited 劉備 into 益州, and feared 曹操 and the 孫 clan alike; 士燮 submitted to 孫權 in 210;
  // 公孫康 sent 曹操 the heads of the Yuan brothers; 張魯 surrendered to 曹操 in 215; 馬超 had no friends, and
  // the far south and west paid little heed to powers far away.
  diplomacy: {
    dieCost: 5, need: 2,
    minors: {
      liuzhang: { favour: 4, need: { shu: 3, wei: 0, wu: 0 } },
      zhanglu: { favour: 5, need: { wei: 3 } },
      xiliang: { favour: 4, need: { wei: 0, wu: 0 } },
      gongsun: { favour: 2, need: { wei: 3 } },
      shixie: { favour: 2, need: { wu: 3, wei: 0 } },
    },
  },
  // traits: 騎 cavalry, 水 naval, 攻 siege, 守 defender, 謀 strategist
  generals: {
    caocao: { faction: 'wei', leadership: 3, trait: 'strategist' }, caoren: { faction: 'wei', leadership: 2, trait: 'defender' },
    zhangliao: { faction: 'wei', leadership: 2, trait: 'cavalry' }, xiahouyuan: { faction: 'wei', leadership: 2, trait: 'cavalry' },
    xuhuang: { faction: 'wei', leadership: 1, trait: 'siege' }, zhanghe: { faction: 'wei', leadership: 1 },
    zhouyu: { faction: 'wu', leadership: 3, trait: 'naval' }, lumeng: { faction: 'wu', leadership: 2, trait: 'strategist' },
    sunquan: { faction: 'wu', leadership: 1, trait: 'defender' }, ganning: { faction: 'wu', leadership: 1, trait: 'naval' },
    guanyu: { faction: 'shu', leadership: 3, trait: 'naval' }, liubei: { faction: 'shu', leadership: 2 }, zhangfei: { faction: 'shu', leadership: 2, trait: 'defender' },
    zhaoyun: { faction: 'shu', leadership: 2, trait: 'cavalry' }, zhugeliang: { faction: 'shu', leadership: 2, trait: 'strategist' },
    huangzhong: { faction: 'shu', leadership: 1 },
    yanyan: { faction: 'liuzhang', leadership: 1, trait: 'defender' }, machao: { faction: 'xiliang', leadership: 2, trait: 'cavalry' },
    hansui: { faction: 'xiliang', leadership: 1 },
  },
  map: mapData,
  units: {
    inf: { cost: 3, attack: 1, defense: 2, move: 1, domain: 'land', size: 1 },
    bow: { cost: 4, attack: 1, defense: 3, move: 1, domain: 'land', size: 1 },
    arm: { cost: 5, attack: 3, defense: 2, move: 2, domain: 'land', tags: ['cavalry', 'blitz'] },
    siege: { cost: 4, attack: 1, defense: 1, move: 1, domain: 'land', tags: ['siege'] },
    gen: { cost: 0, attack: 2, defense: 2, move: 2, domain: 'land', size: 1, tags: ['general'], buyable: false },
    tr: { cost: 6, attack: 0, defense: 1, move: 2, domain: 'sea' },
    mc: { cost: 8, attack: 2, defense: 2, move: 2, domain: 'sea' },
    bb: { cost: 14, attack: 3, defense: 3, move: 2, domain: 'sea' },
  },
  codes: { i: 'inf', b: 'bow', a: 'arm', e: 'siege', t: 'tr', m: 'mc', B: 'bb' },
  lossOrder: ['tr', 'inf', 'siege', 'bow', 'mc', 'arm', 'bb', 'gen'],
  techTable: ['liannu', 'pili', 'tieqi', 'bazhen', 'muniu', 'doujian'],
  techEffects: {
    liannu: { unit: 'bow', attack: 1 }, pili: { unit: 'siege', attack: 1 }, tieqi: { unit: 'arm', attack: 1 },
    bazhen: { unit: 'inf', defense: 1 }, muniu: { unit: 'inf', move: 1 }, doujian: { unit: 'bb', attack: 1 },
  },
  siege: { walls: 2, engineTech: 'pili' },
  icCost: 15,
  researchDieCost: 5,
  neutralPenalty: 0,
  optionalRules: [{ id: 'turnLimit', default: true }],
  victory(s, endOfRound) {
    const side = (t: string) => sideIn(s, s.owner[t] ?? '');
    if (ALLIED_CAPITALS.every(t => side(t) === 'wei')) return { side: 'wei', reason: m('sg.win.wei') };
    const xu = side(WEI_CAPITAL);
    if (xu === 'sunliu') return { side: 'sunliu', reason: m('sg.win.allies') };
    if (xu && rivals(s).includes(xu)) return { side: xu, reason: m('sg.win.xu', { who: m('side.' + xu) }) };
    if (endOfRound && s.options.turnLimit && s.round >= TURN_LIMIT) {
      const best = rivals(s).map(x => ({ x, n: sideCities(s, x) })).sort((a, b) => b.n - a.n);
      if (best[0].n >= CITY_TARGET && (best.length < 2 || best[1].n < best[0].n)) {
        return best[0].x === 'sunliu'
          ? { side: 'sunliu', reason: m('sg.win.citiesAllies', { round: s.round, n: best[0].n }) }
          : { side: best[0].x, reason: m('sg.win.citiesSide', { round: s.round, n: best[0].n, who: m('side.' + best[0].x) }) };
      }
      return best.length > 1
        ? { side: 'wei', reason: m('sg.win.citiesWeiSplit', { round: s.round, target: CITY_TARGET }) }
        : { side: 'wei', reason: m('sg.win.citiesWei', { round: s.round, n: best[0].n, target: CITY_TARGET }) };
    }
    return null;
  },
  statusLine: s => {
    const r = rivals(s);
    if (r.length > 1) {
      const list = r.map(x => m('sg.cityCount', { who: m('side.' + x), n: sideCities(s, x) }));
      return s.options.turnLimit ? m('sg.statusSplit', { list, target: CITY_TARGET, round: s.round, limit: TURN_LIMIT }) : m('sg.statusSplitOpen', { list });
    }
    return s.options.turnLimit
      ? m('sg.status', { n: allianceCities(s), target: CITY_TARGET, round: s.round, limit: TURN_LIMIT })
      : m('sg.statusOpen', { n: allianceCities(s) });
  },
  pieces: PIECES,
  ai: { navalPowers: ['wu'] },
  locales: { en: { ...en, ...places.en }, 'zh-Hant': { ...zhHant, ...places['zh-Hant'] } },
  ruleSections: ['goal', 'turn', 'alliance', 'units', 'generals', 'terrain', 'siege', 'water', 'minors', 'tech', 'controls'],
};
