// Sieges in the 三國 era: walls soak up hits, siege engines knock them down, damage stays and is mended,
// and a cut-off city mends nothing and pays no income.
import { describe, it, expect } from 'vitest';
import { createGame, nationalProduction } from '../src/engine/setup';
import { apply, beginTurn, defenseBonus } from '../src/engine/game';
import { TURN_ORDER, attackValue } from '../src/engine/rules';
import { landNeighbors, TERRITORY } from '../src/engine/board';
import { wallStrength, wallsLeft, isCutOff } from '../src/engine/siege';
import { odds } from '../src/ai/ai';
import type { Command, GameState, Unit, UnitType } from '../src/engine/types';
import { tm } from '../src/i18n/i18n';

function ok(s: GameState, cmd: Command): GameState {
  const r = apply(s, cmd);
  if (!r.ok) throw new Error(r.error ? tm(r.error, 'en') : '');
  return r.state;
}
function add(s: GameState, type: UnitType, owner: string, at: string): Unit {
  const u: Unit = { id: s.nextId++, type, owner, at, moved: 0 };
  s.units.push(u);
  return u;
}
/** Wei, in its combat move, next to 潁川 (a walled city on the plain) held by Shu */
function before(): GameState {
  const s = createGame(3);
  s.units = []; s.turn = TURN_ORDER.indexOf('wei'); s.phase = 'combatMove';
  s.owner.yingchuan = 'shu'; s.owner.chenliu = 'wei';
  return s;
}
function assault(s: GameState, dice: number[]): GameState {
  s = ok(s, { t: 'move', units: s.units.filter(u => u.owner === 'wei').map(u => u.id), path: ['yingchuan'] });
  s = ok(s, { t: 'endPhase' });
  s.testDice = dice;
  return ok(s, { t: 'battleStep', battle: s.battles[0].id });
}
const logs = (s: GameState) => s.log.map(l => l.msg.k);

describe('walls', () => {
  it('every walled city has two points of wall; open ground has none', () => {
    createGame(1);
    expect(wallStrength('yingchuan')).toBe(2);
    expect(wallStrength('chenliu')).toBe(0);
  });
  it('give the defenders the city bonus while they stand', () => {
    let s = before();
    add(s, 'inf', 'wei', 'chenliu'); const d = add(s, 'inf', 'shu', 'yingchuan');
    s = assault(s, [6, 6]);
    const roll = s.battles[0].rolls.find(r => r.who === 'defender')!;
    expect(roll.dice.find(x => x.unit === d.id)!.need).toBe(3); // infantry defend 2, walls +1
    expect(wallsLeft(s, 'yingchuan')).toBe(2);
  });
  it('take the first hits, and once breached the bonus is gone', () => {
    let s = before();
    for (let k = 0; k < 3; k++) add(s, 'inf', 'wei', 'chenliu');
    add(s, 'inf', 'shu', 'yingchuan'); add(s, 'inf', 'shu', 'yingchuan');
    s = assault(s, [1, 1, 1, 6, 6]);
    expect(wallsLeft(s, 'yingchuan')).toBe(0);
    expect(logs(s)).toContain('log.wallsHold');
    expect(logs(s)).toContain('log.wallsBreached');
    expect(s.units.filter(u => u.owner === 'shu').length).toBe(1); // three hits: two on the walls, one on the garrison
    const roll = s.battles[0].rolls.find(r => r.who === 'defender')!;
    expect(roll.dice.every(x => x.need === 2)).toBe(true); // infantry defend 2, no walls left
    expect(defenseBonus(s, s.battles[0])).toBe(0);
  });
});

describe('siege engines', () => {
  it('knock down a point of wall each before anyone fires', () => {
    let s = before();
    const e = add(s, 'siege', 'wei', 'chenliu'); add(s, 'inf', 'wei', 'chenliu');
    add(s, 'inf', 'shu', 'yingchuan');
    s = assault(s, [1, 1, 6]);
    expect(logs(s)).toContain('log.siegeEngines');
    // one point to the engine, one hit on the last point, one hit on the garrison
    expect(wallsLeft(s, 'yingchuan')).toBe(0);
    expect(s.units.filter(u => u.owner === 'shu').length).toBe(0);
    expect(s.units.some(u => u.id === e.id)).toBe(true);
  });
  it('knock down two each with the 霹靂車 stratagem, which also lifts their attack', () => {
    let s = before();
    s.tech.wei = ['pili'];
    expect(attackValue('siege', ['pili'])).toBe(2);
    add(s, 'siege', 'wei', 'chenliu');
    add(s, 'inf', 'shu', 'yingchuan');
    s = assault(s, [6, 6]);
    expect(wallsLeft(s, 'yingchuan')).toBe(0);
    expect(s.battles[0].rolls.find(r => r.who === 'defender')!.dice[0].need).toBe(2);
  });
});

describe('a siege over several turns', () => {
  it('leaves the walls broken; the owner mends one point a turn', () => {
    const s = before();
    s.owner.chenliu = 'shu'; // a way out: not cut off
    s.walls = { yingchuan: 2 };
    s.turn = TURN_ORDER.indexOf('shu');
    beginTurn({ s, ev: [] });
    expect(wallsLeft(s, 'yingchuan')).toBe(1);
    beginTurn({ s, ev: [] });
    expect(wallsLeft(s, 'yingchuan')).toBe(2);
    expect(s.walls.yingchuan).toBeUndefined();
  });
  it('does not mend walls on someone else\'s turn', () => {
    const s = before();
    s.owner.chenliu = 'shu';
    s.walls = { yingchuan: 1 };
    s.turn = TURN_ORDER.indexOf('wu');
    beginTurn({ s, ev: [] });
    expect(wallsLeft(s, 'yingchuan')).toBe(1);
  });
  it('mends the minor powers\' walls at the start of each round', () => {
    const s = before();
    s.walls = { hanzhong: 1 };
    s.turn = 0;
    beginTurn({ s, ev: [] });
    expect(wallsLeft(s, 'hanzhong')).toBe(2);
  });
  it('a city with every land neighbour held by the enemy is cut off: no mending, no income', () => {
    const s = before();
    for (const n of landNeighbors('yingchuan')) s.owner[n] = 'wei';
    expect(isCutOff(s, 'yingchuan')).toBe(true);
    const open = { ...s.owner, chenliu: 'shu' };
    expect(isCutOff({ owner: open }, 'yingchuan')).toBe(false);
    expect(nationalProduction({ owner: open }, 'shu') - nationalProduction(s, 'shu')).toBe(TERRITORY.yingchuan.ipc + TERRITORY.chenliu.ipc);
    s.walls = { yingchuan: 1 };
    s.turn = TURN_ORDER.indexOf('shu');
    beginTurn({ s, ev: [] });
    expect(wallsLeft(s, 'yingchuan')).toBe(1);
  });
});

describe('the computer player', () => {
  it('rates an assault on walls lower, and engines bring it back up', () => {
    createGame(1);
    const att: UnitType[] = ['inf', 'inf', 'inf', 'inf', 'arm', 'arm'], def: UnitType[] = ['inf', 'inf'];
    const open = odds(att, def, [], [], true, 600).win;
    const walled = odds(att, def, [], [], true, 600, 2).win;
    const engines = odds([...att, 'siege', 'siege'], def, [], [], true, 600, 2).win;
    expect(walled).toBeLessThan(open);
    expect(engines).toBeGreaterThan(walled);
  });
});
