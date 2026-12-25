// The computer player reads the ground: movement over terrain and rivers, terrain and border bonuses in
// its battle odds, and where its generals go.
import { describe, it, expect } from 'vitest';
import { createGame } from '../src/engine/setup';
import { apply } from '../src/engine/game';
import { aiPlan, capturePrize, fieldOf, landReach, odds } from '../src/ai/ai';
import { nationalProduction } from '../src/engine/setup';
import { TURN_ORDER, useScenario } from '../src/engine/rules';
import type { Command, GameState, Unit, UnitType } from '../src/engine/types';

function add(s: GameState, type: UnitType, owner: string, at: string, extra: Partial<Unit> = {}): Unit {
  const u: Unit = { id: s.nextId++, type, owner, at, moved: 0, ...extra };
  s.units.push(u);
  return u;
}
function blank(p: string, phase: GameState['phase']): GameState {
  const s = createGame(3);
  s.units = []; s.turn = TURN_ORDER.indexOf(p); s.phase = phase;
  return s;
}
const moves = (s: GameState) => aiPlan(s).filter(c => c.t === 'move') as Extract<Command, { t: 'move' }>[];

describe('land reach', () => {
  it('follows the engine: terrain costs, a first step always, a river crossing ends the move', () => {
    createGame(1);
    // 上黨 is mountains (cost 3): an unmoved unit may still step in, but not beyond
    const r = landReach('weijun', 2, true);
    expect(r.get('shangdang')).toEqual(['shangdang']);
    expect([...r.values()].every(p => p.length === 1 || p.slice(0, -1).every(x => x !== 'shangdang'))).toBe(true);
    // a moved unit with 2 points left cannot enter mountains at all
    expect(landReach('weijun', 2, false).has('shangdang')).toBe(false);
    // 廣陵 to 丹陽 crosses the 長江: the crossing must be the last step
    const g = landReach('guangling', 5, true);
    expect(g.get('danyang')).toEqual(['danyang']);
    expect([...g.values()].some(p => p.length > 1 && p[0] === 'danyang')).toBe(false);
  });
  it('every path it gives is one the engine accepts', () => {
    const s = createGame(2);
    s.phase = 'nonCombatMove'; s.turn = TURN_ORDER.indexOf('wei');
    const u = s.units.find(x => x.owner === 'wei' && x.type === 'arm')!;
    for (const [, path] of landReach(u.at, 2, true, x => s.owner[x] === 'wei')) {
      expect(apply(s, { t: 'move', units: [u.id], path }).ok).toBe(true);
    }
  });
});

describe('the ground in the odds', () => {
  it('counts terrain, the first-round river bonus and the cavalry penalty', () => {
    useScenario('sanguo');
    createGame(1);
    const att: UnitType[] = ['inf', 'inf', 'inf', 'arm', 'arm'], def: UnitType[] = ['inf', 'inf'];
    const open = odds(att, def, [], [], true, 2000).win;
    const hills = odds(att, def, [], [], true, 2000, 0, 0, 0, 0, { defense: 1, border: 0, cavalry: 0 }).win;
    const river = odds(att, def, [], [], true, 2000, 0, 0, 0, 0, { defense: 1, border: 1, cavalry: 0 }).win;
    const cav = odds(['arm', 'arm', 'arm', 'arm'], def, [], [], true, 2000, 0, 0, 0, 0, { defense: 0, border: 0, cavalry: -1 }).win;
    expect(hills).toBeLessThan(open);
    expect(river).toBeLessThan(hills);
    expect(cav).toBeLessThan(odds(['arm', 'arm', 'arm', 'arm'], def, [], [], true, 2000).win);
  });
  it('reads the ground of a space: a river crossing only if every attacker crosses', () => {
    const s = createGame(1);
    const a = add(s, 'inf', 'wei', 'qi'), b = add(s, 'inf', 'wei', 'bohai');
    expect(fieldOf('bohai', [a], u => u.at).border).toBe(1); // 齊 to 勃海 crosses the river
    expect(fieldOf('jinan', [a, b], u => u.at).border).toBeLessThanOrEqual(1);
    expect(fieldOf('shangdang', [], () => null)).toMatchObject({ defense: 2, cavalry: -1 });
    const g = add(s, 'gen', 'wei', 'qi', { name: 'caocao' }); // a strategist: no border bonus
    expect(fieldOf('bohai', [a, g], u => u.at).border).toBe(0);
  });
});

describe('generals', () => {
  it('never take an empty space alone', () => {
    const s = blank('wei', 'combatMove');
    s.owner.liang = 'shu';
    add(s, 'gen', 'wei', 'chenliu', { name: 'zhanghe' });
    expect(moves(s).some(c => c.path.at(-1) === 'liang')).toBe(false);
    add(s, 'inf', 'wei', 'chenliu');
    const m = moves(s).find(c => c.path.at(-1) === 'liang');
    expect(m && s.units.find(u => u.id === m.units[0])!.type).toBe('inf');
  });
  it('join the strongest army at the front', () => {
    const s = blank('wei', 'nonCombatMove');
    s.owner.yingchuan = 'wei'; s.owner.liang = 'wei'; s.owner.chen = 'wei'; s.owner.runan = 'shu';
    const g = add(s, 'gen', 'wei', 'yingchuan', { name: 'zhanghe' });
    for (let k = 0; k < 6; k++) add(s, 'inf', 'wei', 'chen', { phaseMoved: 'noncombat' });
    add(s, 'inf', 'shu', 'runan');
    const m = moves(s).find(c => c.units.includes(g.id));
    expect(m?.path.at(-1)).toBe('chen');
  });
  it('a naval commander goes to the shore beside the fleet', () => {
    const s = blank('wu', 'nonCombatMove');
    const g = add(s, 'gen', 'wu', 'wujun', { name: 'ganning' }); // 吳郡 is on the sea, not the river
    for (let k = 0; k < 3; k++) add(s, 'mc', 'wu', 'r_ruxu', { phaseMoved: 'noncombat' });
    add(s, 'mc', 'wei', 'r_ruxu');
    expect(moves(s).find(c => c.units.includes(g.id))?.path.at(-1)).toBe('danyang'); // 丹陽, on the 濡須 stretch
  });
});

describe('minor powers in the computer\'s reckoning', () => {
  it('weighs the danger from a minor power, which has no research list', () => {
    const s = blank('wei', 'nonCombatMove');
    for (let i = 0; i < 3; i++) add(s, 'inf', 'wei', 'yingchuan');
    for (let i = 0; i < 6; i++) add(s, 'inf', 'zhanglu', 'nanyang'); // a minor power's army first among the enemies
    s.owner.nanyang = 'zhanglu';
    expect(() => aiPlan(s)).not.toThrow();
  });
});

describe('what an attack is worth', () => {
  it('a capture that wins the war outweighs any army; a capital is worth its owner\'s treasury and income', () => {
    const s = createGame(3);
    expect(capturePrize(s, 'shu', 'yingchuan')).toBe(10000);       // 許 wins the war for the alliance
    expect(capturePrize(s, 'wei', 'danyang')).toBe(s.ipc.wu + 4 * nationalProduction(s, 'wu'));
    s.owner.changsha = 'wei';
    expect(capturePrize(s, 'wei', 'danyang')).toBe(10000);         // the second allied capital
    expect(capturePrize(s, 'wei', 'nanjun')).toBe(0);              // not a capital
  });
});
