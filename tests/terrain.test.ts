// Terrain, river and pass borders, walled cities and region bonuses, on a small made-up map.
// The world-war scenario has none of these features, so its rules are unchanged.
import { describe, it, expect } from 'vitest';
import { SCENARIOS } from '../src/scenarios';
import { world1942 } from '../src/scenarios/world1942';
import type { Scenario } from '../src/engine/scenario';
import type { MapData, MapTerritory } from '../src/engine/board';
import { createGame, nationalProduction } from '../src/engine/setup';
import { apply, defenseBonus } from '../src/engine/game';
import type { Command, GameState, Unit, UnitType } from '../src/engine/types';
import { tm } from '../src/i18n/i18n';

//   f ~~ a ~~ b == c        ~~ river (a–d has a ford)   == pass
//        |    |    |
//        d -- e ---+
const ter = (id: string, owner: string, ipc: number, terrain: string, region: string, extra: Partial<MapTerritory> = {}): MapTerritory =>
  ({ id, name: id.toUpperCase(), owner, ipc, ic: false, island: false, d: '', x: 0, y: 0, terrain, region, ...extra });
const map: MapData = {
  w: 100, h: 100, zones: [], neutral: '', graticule: '', seaLand: [], seaSea: [], canals: [],
  territories: [
    ter('a', 'TA', 2, 'plain', 'r1'),
    ter('b', 'TB', 3, 'hills', 'r2', { points: [{ id: 'bcity', name: 'B City', kind: 'city', x: 0, y: 0 }] }),
    ter('c', 'TB', 0, 'mountains', 'r2'),
    ter('d', 'TA', 1, 'plain', 'r1'),
    ter('e', 'TB', 1, 'plain', 'r2'),
    ter('f', 'TA', 0, 'plain', 'r3'),
  ],
  landLinks: [['a', 'b'], ['b', 'c'], ['a', 'd'], ['d', 'e'], ['e', 'b'], ['e', 'c'], ['a', 'f']],
  borders: [
    { a: 'a', b: 'b', kind: 'river' },
    { a: 'a', b: 'd', kind: 'river', ford: true },
    { a: 'a', b: 'f', kind: 'river' },
    { a: 'b', b: 'c', kind: 'pass' },
  ],
  regions: [
    { id: 'r1', name: 'R1', spaces: ['a', 'd'], bonus: 3 },
    { id: 'r2', name: 'R2', spaces: ['b', 'c', 'e'], bonus: 2 },
    { id: 'r3', name: 'R3', spaces: ['f'], bonus: 0 },
  ],
};
const scn: Scenario = {
  ...world1942,
  id: 'terrainTest',
  map,
  units: { ...world1942.units, arm: { ...world1942.units.arm, tags: ['cavalry'] } },
  factions: [
    { ...world1942.factions[0], id: 'TA', side: 'Allies', capital: 'a', setup: {} },
    { ...world1942.factions[1], id: 'TB', side: 'Axis', capital: 'b', setup: {} },
  ],
  restrictedAttacker: undefined,
  startTech: undefined,
  victory: () => null,
  statusLine: undefined,
};
SCENARIOS[scn.id] = scn;

const why = (r: { error?: Parameters<typeof tm>[0] }) => r.error ? tm(r.error, 'en') : '';
function game(phase: GameState['phase'] = 'combatMove'): GameState {
  const s = createGame(5, {}, scn.id);
  s.phase = phase;
  return s;
}
function add(s: GameState, type: UnitType, owner: string, at: string, extra: Partial<Unit> = {}): Unit {
  const u: Unit = { id: s.nextId++, type, owner, at, moved: 0, ...extra };
  s.units.push(u);
  return u;
}
function ok(s: GameState, cmd: Command): GameState {
  const r = apply(s, cmd);
  if (!r.ok) throw new Error(why(r));
  return r.state;
}
function no(s: GameState, cmd: Command): string {
  const r = apply(s, cmd);
  expect(r.ok).toBe(false);
  return why(r);
}

describe('regions', () => {
  it('holding every space of a region adds its bonus', () => {
    const s = game();
    expect(nationalProduction(s, 'TA')).toBe(2 + 1 + 3);
    expect(nationalProduction(s, 'TB')).toBe(3 + 0 + 1 + 2);
    s.owner.e = 'TA';
    expect(nationalProduction(s, 'TA')).toBe(2 + 1 + 3 + 1);
    expect(nationalProduction(s, 'TB')).toBe(3);
  });
});

describe('movement', () => {
  it('crossing a river ends the move, except at a ford', () => {
    let s = game('nonCombatMove');
    const t1 = add(s, 'arm', 'TA', 'f');
    expect(no(s, { t: 'move', units: [t1.id], path: ['a', 'd'] })).toMatch(/river/);
    const t2 = add(s, 'arm', 'TA', 'd');
    s = ok(s, { t: 'move', units: [t2.id], path: ['a', 'f'] }); // ford first, river on the last step
    expect(s.units.find(u => u.id === t2.id)!.at).toBe('f');
  });
  it('rough terrain costs extra movement', () => {
    let s = game('nonCombatMove');
    s.owner.b = 'TA'; s.owner.c = 'TA'; s.owner.e = 'TA';
    const t = add(s, 'arm', 'TA', 'e');
    expect(no(s, { t: 'move', units: [t.id], path: ['b', 'c'] })).toMatch(/rough terrain/);
    s = ok(s, { t: 'move', units: [t.id], path: ['d', 'a'] }); // two plain steps: 2 points
    expect(s.units.find(u => u.id === t.id)!.at).toBe('a');
  });
  it('a unit that has not moved can always take one step', () => {
    let s = game('nonCombatMove');
    s.owner.c = 'TA'; s.owner.e = 'TA';
    const i = add(s, 'inf', 'TA', 'e');
    s = ok(s, { t: 'move', units: [i.id], path: ['c'] }); // mountains cost 3, infantry has 1
    const u = s.units.find(x => x.id === i.id)!;
    expect(u.at).toBe('c');
    expect(u.moved).toBe(3);
  });
});

describe('defence bonuses', () => {
  it('hills, a walled city and a river crossing all help the defender', () => {
    let s = game();
    const i = add(s, 'inf', 'TA', 'a'); add(s, 'inf', 'TB', 'b');
    s = ok(s, { t: 'move', units: [i.id], path: ['b'] });
    s = ok(s, { t: 'endPhase' });
    const b = s.battles[0];
    expect(defenseBonus(s, b)).toBe(1 + 1 + 1);
    expect(defenseBonus(s, { ...b, round: 2 })).toBe(2); // the river counts only in the first round
    s.testDice = [6, 5]; // attacker misses; defender needs 2 + 3 = 5
    s = ok(s, { t: 'battleStep', battle: b.id });
    const def = s.battles[0].rolls.find(r => r.who === 'defender')!;
    expect(def.dice[0].need).toBe(5);
    expect(def.dice[0].hit).toBe(true);
  });
  it('no river bonus if any attacker came another way', () => {
    let s = game();
    s.owner.e = 'TA';
    const i1 = add(s, 'inf', 'TA', 'a'), i2 = add(s, 'inf', 'TA', 'e'); add(s, 'inf', 'TB', 'b');
    s = ok(s, { t: 'move', units: [i1.id], path: ['b'] });
    s = ok(s, { t: 'move', units: [i2.id], path: ['b'] });
    s = ok(s, { t: 'endPhase' });
    expect(defenseBonus(s, s.battles[0])).toBe(2);
  });
  it('a pass is the strongest border, and bonuses stop at 5', () => {
    let s = game();
    s.owner.c = 'TA';
    const i = add(s, 'inf', 'TA', 'c'); add(s, 'inf', 'TB', 'b');
    s = ok(s, { t: 'move', units: [i.id], path: ['b'] });
    s = ok(s, { t: 'endPhase' });
    expect(defenseBonus(s, s.battles[0])).toBe(1 + 1 + 2);
    s.testDice = [6, 6];
    s = ok(s, { t: 'battleStep', battle: s.battles[0].id });
    expect(s.battles[0].rolls.find(r => r.who === 'defender')!.dice[0].need).toBe(5);
  });
  it('cavalry attack worse in mountains', () => {
    let s = game();
    s.owner.e = 'TA';
    const t = add(s, 'arm', 'TA', 'e'); add(s, 'inf', 'TB', 'c');
    s = ok(s, { t: 'move', units: [t.id], path: ['c'] });
    s = ok(s, { t: 'endPhase' });
    s.testDice = [6, 6];
    s = ok(s, { t: 'battleStep', battle: s.battles[0].id });
    expect(s.battles[0].rolls.find(r => r.who === 'attacker')!.dice[0].need).toBe(3 - 1);
  });
});
