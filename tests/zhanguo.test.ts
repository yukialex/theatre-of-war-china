// The 戰國 era: seven states each for itself, set-up, victory and chariots.
import { describe, it, expect, afterAll } from 'vitest';
import { createGame, nationalProduction } from '../src/engine/setup';
import { apply, hitNumbers } from '../src/engine/game';
import { aiStep } from '../src/ai/ai';
import { CAPITAL, SIDE, TURN_ORDER, useScenario } from '../src/engine/rules';
import { MAP } from '../src/engine/board';
import { isCutOff } from '../src/engine/siege';
import { STATES, TURN_LIMIT, cityCounts, zhanguo } from '../src/scenarios/zhanguo';
import { DEFAULT_SCENARIO } from '../src/scenarios';
import type { Command, GameState, Unit, UnitType } from '../src/engine/types';
import { tm } from '../src/i18n/i18n';

afterAll(() => useScenario(DEFAULT_SCENARIO));
const game = () => createGame(7, {}, 'zhanguo');
function ok(s: GameState, cmd: Command): GameState {
  const r = apply(s, cmd);
  if (!r.ok) throw new Error(r.error ? tm(r.error, 'en') : '');
  return r.state;
}
const why = (s: GameState, cmd: Command) => { const r = apply(s, cmd); return r.ok ? '' : tm(r.error!, 'en'); };
function add(s: GameState, type: UnitType, owner: string, at: string): Unit {
  const u: Unit = { id: s.nextId++, type, owner, at, moved: 0 };
  s.units.push(u);
  return u;
}

describe('戰國 set-up', () => {
  it('has seven states, each its own side, in the order 齊楚燕韓趙魏秦', () => {
    game();
    expect(TURN_ORDER).toEqual(['qi', 'chu', 'yan', 'han', 'zhao', 'liang', 'qin']);
    for (const p of STATES) expect(SIDE[p]).toBe(p);
    expect(zhanguo.factions.filter(f => f.defaultPlayer === 'human').map(f => f.id)).toEqual(['qin']);
  });
  it('gives each state its walled capital, troops there, an income and a seat of government', () => {
    const s = game();
    for (const p of STATES) {
      const cap = CAPITAL[p];
      expect(s.owner[cap], p).toBe(p);
      expect(s.ic[cap], p).toBe('orig');
      expect(s.units.filter(u => u.at === cap && u.owner === p).length, p).toBeGreaterThanOrEqual(4);
      expect(nationalProduction(s, p), p).toBeGreaterThanOrEqual(7);
      expect(isCutOff(s, cap), p).toBe(false);
    }
  });
  it('gives every space a holder that exists, and the minor powers their lands', () => {
    const s = game();
    const ids = new Set([...zhanguo.factions, ...zhanguo.minors!].map(f => f.id));
    for (const t of MAP.territories) if (s.owner[t.id]) expect(ids.has(s.owner[t.id]!), t.id).toBe(true);
    expect(s.owner.luoyi).toBe('zhou');
    expect(s.owner.shu).toBe('shuguo');
    expect(s.owner.yunzhong).toBeNull();
  });
  it('lets every state reach some minor power with envoys, or none if it has no neighbour', () => {
    const s = game();
    s.turn = TURN_ORDER.indexOf('liang'); s.phase = 'research'; s.ipc.liang = 20; s.testDice = [3];
    // 衛 leans to 魏: favour on 3 or less
    const r = ok(s, { t: 'envoy', minor: 'wey', dice: 1 });
    expect(r.favour?.wey?.liang).toBe(1);
    const q = game();
    q.turn = TURN_ORDER.indexOf('qin'); q.phase = 'research'; q.ipc.qin = 20;
    expect(why(q, { t: 'envoy', minor: 'yiqu', dice: 1 })).not.toBe(''); // 義渠 will not receive 秦
  });
});

describe('戰國 victory', () => {
  it('goes to a state holding four of the seven capitals', () => {
    const s = game();
    expect(zhanguo.victory(s, false, () => 0)).toBeNull();
    for (const c of ['daliang', 'xinzheng', 'handan']) s.owner[c] = 'qin';
    const w = zhanguo.victory(s, false, () => 0);
    expect(w?.side).toBe('qin');
    expect(tm(w!.reason, 'en')).toMatch(/Qin holds 4 capitals/);
  });
  it('goes at the turn limit to the most walled cities, then the larger income', () => {
    const s = game();
    s.round = TURN_LIMIT;
    expect(zhanguo.victory(s, false, () => 0)).toBeNull();
    s.owner.wan = 'qin'; s.owner.chen = 'qin';
    expect(cityCounts(s).qin).toBe(3);
    expect(cityCounts(s)).toMatchObject({ han: 2, yan: 2 }); // 陽翟 and 下都
    expect(zhanguo.victory(s, true, p => nationalProduction(s, p))?.side).toBe('qin');
    const t = game(); t.round = TURN_LIMIT;
    // 齊 and 楚 tie on walled cities once 楚 loses 宛 to 秦; the richer wins
    t.owner.wan = 'qin';
    expect(cityCounts(t).qi).toBe(cityCounts(t).chu);
    const rich = (p: string) => p === 'qi' ? 30 : 5;
    expect(zhanguo.victory(t, true, rich)?.side).toBe('qi');
    t.options.turnLimit = false;
    expect(zhanguo.victory(t, true, rich)).toBeNull();
  });
});

describe('chariots', () => {
  it('move two but cannot drive on through an empty enemy space as cavalry can', () => {
    const s = game();
    s.turn = TURN_ORDER.indexOf('liang'); s.phase = 'combatMove';
    // 大梁 → 滎陽 → 新鄭: all plain, both 韓's, both emptied
    s.units = s.units.filter(u => !['xingyang', 'xinzheng'].includes(u.at));
    const c = add(s, 'chariot', 'liang', 'daliang'), a = add(s, 'arm', 'liang', 'daliang');
    expect(why(s, { t: 'move', units: [c.id], path: ['xingyang', 'xinzheng'] })).toMatch(/Only cavalry/);
    expect(why(s, { t: 'move', units: [a.id], path: ['xingyang', 'xinzheng'] })).toBe('');
  });
});

describe('chariots in rough ground', () => {
  const need = (s: GameState, at: string, who: 'attacker' | 'defender', u: Unit) =>
    hitNumbers(s, { at, attacker: 'zhao', round: 2, kind: 'land' }, who, [u]).get(u.id)!.need;
  it('fight one worse in hills and two worse in mountains and marsh, while cavalry suffer only there', () => {
    const s = game(); s.units = [];
    const ch = add(s, 'chariot', 'zhao', 'x'), cav = add(s, 'arm', 'zhao', 'x');
    expect(need(s, 'daliang', 'attacker', ch)).toBe(3); // plain
    expect(need(s, 'yiyang', 'attacker', ch)).toBe(2); // hills
    expect(need(s, 'yiyang', 'attacker', cav)).toBe(3);
    expect(need(s, 'shangdang', 'attacker', ch)).toBe(1); // mountains
    expect(need(s, 'shangdang', 'attacker', cav)).toBe(2);
    expect(need(s, 'jiangxia', 'attacker', ch)).toBe(1); // marsh
  });
  it('lose the hills bonus when defending there, where infantry gain it', () => {
    const s = game(); s.units = [];
    const ch = add(s, 'chariot', 'han', 'yiyang'), inf = add(s, 'inf', 'han', 'yiyang');
    expect(need(s, 'yiyang', 'defender', ch)).toBe(2);
    expect(need(s, 'yiyang', 'defender', inf)).toBe(3);
  });
});

describe('戰國 generals', () => {
  it('stand on the board for every state, two or three each, with the great ones at 3', () => {
    const s = game();
    for (const p of STATES) {
      const g = s.units.filter(u => u.type === 'gen' && u.owner === p);
      expect(g.length, p).toBeGreaterThanOrEqual(2);
      expect(g.length, p).toBeLessThanOrEqual(3);
    }
    const at3 = Object.entries(zhanguo.generals!).filter(([, g]) => g.leadership === 3).map(([k]) => k).sort();
    expect(at3).toEqual(['baiqi', 'lianpo', 'sunbin', 'yueyi']);
  });
  it('a cavalry commander drives attacking chariots through rough ground, and leads them first', () => {
    const s = game(); s.units = [];
    const ch = add(s, 'chariot', 'zhao', 'shangdang');
    const b = { at: 'shangdang', attacker: 'zhao', round: 2, kind: 'land' as const };
    expect(hitNumbers(s, b, 'attacker', [ch]).get(ch.id)!.need).toBe(1);
    const li = add(s, 'gen', 'zhao', 'shangdang'); li.name = 'limu';
    const inf = add(s, 'inf', 'zhao', 'shangdang');
    const n = hitNumbers(s, b, 'attacker', [ch, li, inf]);
    expect(n.get(ch.id)!.base).toBe(3);
    // 李牧 leads 4 units: the chariot first, then the infantry
    expect(n.get(ch.id)!.need).toBe(4);
    expect(n.get(ch.id)!.led).toBe(true);
    // defending, without the general, the chariot loses the mountains' +2, where infantry gain it
    s.units = s.units.filter(u => u !== li);
    const d = hitNumbers(s, { ...b, attacker: 'qin' }, 'defender', [ch, inf]);
    expect(d.get(ch.id)!.need).toBe(2);
    expect(d.get(inf.id)!.need).toBe(4);
  });
});

describe('the computer player in 戰國', () => {
  it('plays a full round for all seven states', () => {
    let s = game();
    let queue: Command[] = [];
    for (let i = 0; i < 4000 && s.round < 2 && !s.winner; i++) {
      const r = aiStep(s, queue);
      if (!r) break;
      s = r.state; queue = r.queue;
    }
    expect(s.round).toBe(2);
    expect(s.winner).toBeFalsy();
  });
});
