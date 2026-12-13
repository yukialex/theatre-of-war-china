// Winning minor powers over with envoys, in 三國.
import { describe, it, expect } from 'vitest';
import { createGame } from '../src/engine/setup';
import { apply } from '../src/engine/game';
import { REFUSED, envoyTargets, favourOf } from '../src/engine/diplomacy';
import { envoyPlan } from '../src/ai/ai';
import { TURN_ORDER } from '../src/engine/rules';
import type { Command, GameState, Unit, UnitType } from '../src/engine/types';
import { tm } from '../src/i18n/i18n';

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
/** a faction to move at the start of its turn, with gold to spend */
function start(p: string, gold = 40): GameState {
  const s = createGame(3);
  s.turn = TURN_ORDER.indexOf(p); s.phase = 'research'; s.ipc[p] = gold;
  return s;
}

describe('envoys', () => {
  it('go only to minor powers next to the faction\'s land', () => {
    const s = start('wei');
    expect(envoyTargets(s, 'wei').sort()).toEqual(['gongsun', 'zhanglu']); // Xiliang will not receive Wei
    expect(envoyTargets(s, 'shu').sort()).toEqual(['liuzhang', 'shixie']);
    expect(why(s, { t: 'envoy', minor: 'shixie', dice: 1 })).toMatch(/cannot reach/);
  });
  it('win favour on the minor power\'s number for the faction, and cost gold', () => {
    let s = start('shu');
    s.testDice = [3, 4];
    s = ok(s, { t: 'envoy', minor: 'liuzhang', dice: 2 }); // Shu wins Liu Zhang's favour on 3 or less
    expect(favourOf(s, 'liuzhang', 'shu')).toBe(1);
    expect(s.ipc.shu).toBe(30);
    expect(s.owner.shujun).toBe('liuzhang');
    const w = start('wei'); w.testDice = [3]; // Zhang Lu leans to Wei: 3 or less
    expect(favourOf(ok(w, { t: 'envoy', minor: 'zhanglu', dice: 1 }), 'zhanglu', 'wei')).toBe(1);
    const x = start('wei');
    expect(why(x, { t: 'envoy', minor: 'xiliang', dice: 1 })).toMatch(/cannot reach/); // Xiliang will not receive Wei
  });
  it('one a turn, at the start of the turn, and only with the gold for it', () => {
    let s = start('shu', 12);
    expect(why(s, { t: 'envoy', minor: 'liuzhang', dice: 3 })).toMatch(/cost/);
    s.testDice = [6];
    s = ok(s, { t: 'envoy', minor: 'liuzhang', dice: 1 });
    expect(why(s, { t: 'envoy', minor: 'liuzhang', dice: 1 })).toMatch(/already/);
    const later = start('shu'); later.phase = 'combatMove';
    expect(why(later, { t: 'envoy', minor: 'liuzhang', dice: 1 })).toMatch(/start of your turn/);
  });
  it('at the mark, the minor power joins with all its land and troops', () => {
    let s = start('shu');
    const theirs = s.units.filter(u => u.owner === 'liuzhang').map(u => u.id);
    s.testDice = [1, 2, 3, 3];
    s = ok(s, { t: 'envoy', minor: 'liuzhang', dice: 4 });
    expect(s.owner.shujun).toBe('shu');
    expect(Object.values(s.owner)).not.toContain('liuzhang');
    expect(s.units.filter(u => u.owner === 'liuzhang').length).toBe(0);
    expect(theirs.every(id => s.units.find(u => u.id === id)!.owner === 'shu')).toBe(true);
    expect(s.units.find(u => u.name === 'yanyan')!.owner).toBe('shu');
    expect(s.log.map(l => l.msg.k)).toContain('log.minorJoins');
    expect(envoyTargets(s, 'wu')).not.toContain('liuzhang');
  });
  it('are refused for good by a minor power the faction has attacked', () => {
    let s = start('wei');
    s.testDice = [1];
    s = ok(s, { t: 'envoy', minor: 'zhanglu', dice: 1 });
    s = ok(s, { t: 'endPhase' }); s = ok(s, { t: 'endPhase' });
    s = ok(s, { t: 'move', units: s.units.filter(u => u.owner === 'wei' && u.at === 'jingzhao' && u.type === 'inf').map(u => u.id), path: ['hanzhong'] });
    s = ok(s, { t: 'endPhase' }); // battles are set
    expect(favourOf(s, 'zhanglu', 'wei')).toBe(REFUSED);
    expect(favourOf(s, 'liuzhang', 'wei')).toBe(0); // others are not offended
    expect(envoyTargets(s, 'wei')).not.toContain('zhanglu');
  });
});

describe('the computer player', () => {
  it('courts Liu Zhang as Shu when it has the gold, and not when it has none', () => {
    expect(envoyPlan(start('shu', 20))).toMatchObject({ t: 'envoy', minor: 'liuzhang' });
    expect(envoyPlan(start('shu', 4))).toBeNull();
  });
  it('does not attack a minor power it is courting', async () => {
    const { aiPlan } = await import('../src/ai/ai');
    let s = start('wei');
    s.units = s.units.filter(u => u.owner !== 'zhanglu');
    for (let k = 0; k < 6; k++) add(s, 'arm', 'wei', 'jingzhao');
    s.phase = 'combatMove';
    const into = (st: GameState) => (aiPlan(st).filter(c => c.t === 'move') as Extract<Command, { t: 'move' }>[]).some(c => c.path.at(-1) === 'hanzhong');
    expect(into(s)).toBe(true); // an empty Hanzhong is there for the taking
    s.favour = { zhanglu: { wei: 1 } };
    expect(into(s)).toBe(false);
  });
});
