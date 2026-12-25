// River blockades on the 長江: enemy warships on a stretch close the crossing it watches.
import { describe, it, expect } from 'vitest';
import { createGame } from '../src/engine/setup';
import { apply, defenseBonus } from '../src/engine/game';
import { blockade, crossingZone } from '../src/engine/blockade';
import { TURN_ORDER } from '../src/engine/rules';
import type { Command, GameState, Unit, UnitType } from '../src/engine/types';
import { tm } from '../src/i18n/i18n';
import { aiPlan, crossable, landReach } from '../src/ai/ai';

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
/** Wei to make its combat move, with 九江 facing 丹陽 across 牛渚 */
function wei(phase: GameState['phase'] = 'combatMove'): GameState {
  const s = createGame(3);
  s.units = []; s.turn = TURN_ORDER.indexOf('wei'); s.phase = phase;
  return s;
}
const ids = (us: Unit[]) => us.map(u => u.id);

describe('river blockades', () => {
  it('each 長江 crossing is watched by one stretch', () => {
    createGame(1);
    expect(crossingZone('jiujiang', 'danyang')).toBe('r_ruxu');   // 牛渚
    expect(crossingZone('guangling', 'danyang')).toBe('r_jiangkou'); // 京口
    expect(crossingZone('henan', 'henei')).toBeUndefined();       // 孟津, on the 黃河: no blockade
  });
  it('enemy warships close the crossing; troop boats do not', () => {
    let s = wei();
    const army = [add(s, 'inf', 'wei', 'jiujiang'), add(s, 'inf', 'wei', 'jiujiang')];
    add(s, 'inf', 'wu', 'danyang');
    const tr = add(s, 'tr', 'wu', 'r_ruxu');
    expect(blockade(s, 'jiujiang', 'danyang', 'wei')).toBeUndefined();
    expect(apply(s, { t: 'move', units: ids(army), path: ['danyang'] }).ok).toBe(true);
    s.units = s.units.filter(u => u !== tr);
    add(s, 'mc', 'wu', 'r_ruxu');
    expect(blockade(s, 'jiujiang', 'danyang', 'wei')).toBe('r_ruxu');
    expect(why(s, { t: 'move', units: ids(army), path: ['danyang'] })).toMatch(/warships hold the Ruxu/);
  });
  it('also close crossings between a side\'s own spaces', () => {
    const s = createGame(3);
    s.units = []; s.turn = TURN_ORDER.indexOf('wu'); s.phase = 'nonCombatMove';
    const u = add(s, 'inf', 'wu', 'lujiang');
    add(s, 'mc', 'wei', 'r_xunyang'); // 尋陽, between Wu's 廬江 and 豫章
    expect(why(s, { t: 'move', units: [u.id], path: ['yuzhang'] })).toMatch(/hold the Xunyang/);
  });
  it('with own warships sailing in, the crossing waits for the river battle and goes ahead if it is won', () => {
    let s = wei();
    const army = [add(s, 'inf', 'wei', 'jiujiang'), add(s, 'inf', 'wei', 'jiujiang')];
    const fleet = add(s, 'mc', 'wei', 'r_jiangkou');
    add(s, 'mc', 'wu', 'r_ruxu'); add(s, 'inf', 'wu', 'danyang');
    s = ok(s, { t: 'move', units: [fleet.id], path: ['r_ruxu'] });
    s = ok(s, { t: 'move', units: ids(army), path: ['danyang'] });
    expect(s.units.filter(u => army.some(a => a.id === u.id)).every(u => u.at === 'jiujiang' && u.pendingLanding === 'danyang')).toBe(true);
    s = ok(s, { t: 'endPhase' });
    const sea = s.battles.find(b => b.at === 'r_ruxu')!, land = s.battles.find(b => b.at === 'danyang')!;
    expect(land.dependsOn).toBe(sea.id);
    s.testDice = [1, 6]; // Wei's junk hits, Wu's misses
    s = ok(s, { t: 'battleStep', battle: sea.id });
    expect(s.battles.find(b => b.id === sea.id)!.result).toBe('attackerWins');
    s.testDice = [6, 6, 6];
    s = ok(s, { t: 'battleStep', battle: land.id });
    const crossed = s.units.filter(u => army.some(a => a.id === u.id));
    expect(crossed.every(u => u.at === 'danyang' && u.from === 'jiujiang')).toBe(true);
    // they came across the river: the defenders have the river bonus in the first round (hills +1, river +1)
    expect(defenseBonus(s, { at: 'danyang', attacker: 'wei', round: 1 })).toBeGreaterThanOrEqual(2);
  });
  it('if the river is not won, the troops stay on their bank', () => {
    let s = wei();
    const army = [add(s, 'inf', 'wei', 'jiujiang')];
    const fleet = add(s, 'mc', 'wei', 'r_jiangkou');
    add(s, 'bb', 'wu', 'r_ruxu'); add(s, 'inf', 'wu', 'danyang');
    s = ok(s, { t: 'move', units: [fleet.id], path: ['r_ruxu'] });
    s = ok(s, { t: 'move', units: ids(army), path: ['danyang'] });
    s = ok(s, { t: 'endPhase' });
    const sea = s.battles.find(b => b.at === 'r_ruxu')!, land = s.battles.find(b => b.at === 'danyang')!;
    s.testDice = [6, 1]; // Wei misses, the tower ship sinks the junk
    s = ok(s, { t: 'battleStep', battle: sea.id });
    s = ok(s, { t: 'battleStep', battle: land.id });
    expect(s.units.find(u => u.id === army[0].id)!.at).toBe('jiujiang');
    expect(s.owner.danyang).toBe('wu');
    expect(s.log.map(l => l.msg.k)).toContain('log.crossingFails');
  });
});

describe('the computer player and blockades', () => {
  it('does not plan a crossing over a river the enemy holds', () => {
    const s = wei('nonCombatMove');
    add(s, 'mc', 'wu', 'r_ruxu');
    expect(landReach('jiujiang', 2, true, () => true, crossable(s, 'wei', false)).has('danyang')).toBe(false);
    expect(landReach('jiujiang', 2, true, () => true).has('danyang')).toBe(true);
  });
  it('fights for the river first, and crosses behind its fleet', () => {
    const s = wei();
    for (let i = 0; i < 6; i++) add(s, 'inf', 'wei', 'jiujiang');
    for (let i = 0; i < 3; i++) add(s, 'bb', 'wei', 'r_jiangkou');
    add(s, 'mc', 'wu', 'r_ruxu'); add(s, 'inf', 'wu', 'danyang');
    const plan = aiPlan(s).filter(c => c.t === 'move') as Extract<Command, { t: 'move' }>[];
    const sea = plan.findIndex(c => c.path.at(-1) === 'r_ruxu'), land = plan.findIndex(c => c.path.at(-1) === 'danyang');
    expect(sea).toBeGreaterThanOrEqual(0);
    expect(land).toBeGreaterThan(sea);
  });
  it('marches to a crossing that is open rather than wait at one that is held', () => {
    const s = wei('nonCombatMove');
    for (const t of ['jiujiang', 'guangling']) s.owner[t] = 'wei';
    add(s, 'mc', 'wu', 'r_ruxu'); // 牛渚 shut, 京口 open
    for (const t in s.owner) if (s.owner[t] && t !== 'danyang') s.owner[t] = 'wei'; // 丹陽 is the only enemy space
    add(s, 'inf', 'wu', 'danyang');
    const army = [...Array(6)].map(() => add(s, 'arm', 'wei', 'jiujiang')); // more than 九江 keeps at home
    const moved = (aiPlan(s).filter(c => c.t === 'move') as Extract<Command, { t: 'move' }>[]).filter(c => c.units.some(id => army.some(u => u.id === id)));
    expect(moved.some(c => c.path.at(-1) === 'guangling')).toBe(true);
  });
  it('sends warships a stretch can spare to one that guards a crossing with none', () => {
    const s = createGame(3);
    s.units = []; s.turn = TURN_ORDER.indexOf('wu'); s.phase = 'nonCombatMove';
    const fleet = [...Array(4)].map(() => add(s, 'mc', 'wu', 'r_ruxu')); // 牛渚 well held, 京口 (江口) empty
    add(s, 'inf', 'wei', 'jiujiang'); add(s, 'inf', 'wei', 'guangling');
    const moved = (aiPlan(s).filter(c => c.t === 'move') as Extract<Command, { t: 'move' }>[]).filter(c => c.units.some(id => fleet.some(u => u.id === id)));
    expect(moved.some(c => c.path.at(-1) === 'r_jiangkou')).toBe(true);
    expect(moved.length).toBeLessThan(4);
  });
  it('keeps its warships on a stretch that guards its land', () => {
    const s = createGame(3);
    s.units = []; s.turn = TURN_ORDER.indexOf('wu'); s.phase = 'nonCombatMove';
    const junk = add(s, 'mc', 'wu', 'r_ruxu');
    add(s, 'tr', 'wu', 's_east');
    add(s, 'inf', 'wei', 'jiujiang');
    expect(aiPlan(s).some(c => c.t === 'move' && c.units.includes(junk.id))).toBe(false);
  });
});
