// The 孫劉 alliance: Wu or Shu may break it at the start of a turn and become a side of its own.
import { describe, it, expect } from 'vitest';
import { createGame } from '../src/engine/setup';
import { apply, breakCost, canBreakAlliance, enemiesAt } from '../src/engine/game';
import { aiPlan } from '../src/ai/ai';
import { SCN, SIDE, TURN_ORDER } from '../src/engine/rules';
import { ALLIANCE_TERM, CITY_TARGET, TURN_LIMIT, sideCities } from '../src/scenarios/sanguo';
import type { Command, GameState, Unit, UnitType } from '../src/engine/types';
import { tm } from '../src/i18n/i18n';

function ok(s: GameState, cmd: Command): GameState {
  const r = apply(s, cmd);
  if (!r.ok) throw new Error(r.error ? tm(r.error, 'en') : '');
  return r.state;
}
function add(s: GameState, type: UnitType, owner: string, at: string, extra: Partial<Unit> = {}): Unit {
  const u: Unit = { id: s.nextId++, type, owner, at, moved: 0, ...extra };
  s.units.push(u);
  return u;
}
/** Wu to move, at the start of its turn, on an empty board */
function wuTurn(round = ALLIANCE_TERM): GameState {
  const s = createGame(3, { turnLimit: true });
  s.units = []; s.turn = TURN_ORDER.indexOf('wu'); s.phase = 'research'; s.round = round;
  return s;
}

describe('breaking the alliance', () => {
  it('is allowed only at the start of a member\'s turn, before buying', () => {
    let s = wuTurn();
    expect(canBreakAlliance(s)).toBe(true);
    s = ok(s, { t: 'endPhase' });
    expect(canBreakAlliance(s)).toBe(true); // purchase phase, nothing bought yet
    s = ok(s, { t: 'buy', type: 'inf', count: 1 });
    expect(apply(s, { t: 'breakAlliance' }).ok).toBe(false);
    const w = wuTurn(); w.turn = TURN_ORDER.indexOf('wei');
    expect(apply(w, { t: 'breakAlliance' }).ok).toBe(false); // Wei is in no alliance
  });
  it('makes the breaker a side of its own, for the rest of the game', () => {
    const s = ok(wuTurn(), { t: 'breakAlliance' });
    expect(s.sides).toEqual({ wu: 'wu' });
    expect(SIDE.wu).not.toBe(SIDE.shu);
    expect(SIDE.shu).toBe('sunliu');
    expect(canBreakAlliance({ ...s, turn: TURN_ORDER.indexOf('shu') })).toBe(false); // nothing left to break
    // an earlier state still has the alliance: sides follow the state applied
    const before = wuTurn();
    expect(apply(before, { t: 'endPhase' }).ok).toBe(true);
    expect(SIDE.wu).toBe(SIDE.shu);
  });
  it('costs half the treasury before the term, nothing after', () => {
    const early = wuTurn(ALLIANCE_TERM - 1); early.ipc.wu = 21;
    expect(breakCost(early, 'wu')).toBe(10);
    expect(ok(early, { t: 'breakAlliance' }).ipc.wu).toBe(11);
    const late = wuTurn(ALLIANCE_TERM); late.ipc.wu = 21;
    expect(ok(late, { t: 'breakAlliance' }).ipc.wu).toBe(21);
  });
  it('turns the breaker\'s armies in its ally\'s lands into an attack; the ally\'s armies in its lands withdraw', () => {
    let s = wuTurn();
    // 長沙 is Shu's; 豫章 is Wu's and borders Shu's 長沙
    const raider = add(s, 'inf', 'wu', 'jiangxia'); // Shu's 江夏, unguarded
    add(s, 'inf', 'wu', 'changsha'); add(s, 'inf', 'shu', 'changsha'); // Shu's capital, guarded
    const guest = add(s, 'inf', 'shu', 'yuzhang');
    const tr = add(s, 'tr', 'wu', 'r_xiakou'); const rider = add(s, 'inf', 'shu', 'r_xiakou', { onTransport: tr.id });
    s = ok(s, { t: 'breakAlliance' });
    expect(s.units.find(u => u.id === guest.id)!.at).toBe('changsha');
    expect(s.units.some(u => u.id === rider.id)).toBe(false); // interned
    expect(enemiesAt(s, 'changsha', 'wu').length).toBe(2);
    s = ok(s, { t: 'endPhase' }); s = ok(s, { t: 'endPhase' }); // research, purchase
    s = ok(s, { t: 'endPhase' }); // combat move: battles where Wu stands in Shu's lands
    expect(s.battles.filter(b => b.kind === 'land').map(b => b.at).sort()).toEqual(['changsha', 'jiangxia']);
    const b = s.battles.find(x => x.at === 'jiangxia')!;
    s = ok(s, { t: 'battleStep', battle: b.id });
    expect(s.owner.jiangxia).toBe('wu');
    expect(s.units.find(u => u.id === raider.id)!.at).toBe('jiangxia');
  });
  it('interns armies with nowhere of their own to go', () => {
    let s = wuTurn();
    const lost = add(s, 'inf', 'shu', 'xindu'); // Wu's 新都: no Shu land next to it
    s = ok(s, { t: 'breakAlliance' });
    expect(s.units.some(u => u.id === lost.id)).toBe(false);
    expect(s.log.map(l => l.msg.k)).toContain('log.allianceBroken');
  });
});

describe('victory after the break', () => {
  const end = (s: GameState) => SCN.victory(s, true, () => 0);
  it('Xu goes to whoever takes it', () => {
    const s = ok(wuTurn(), { t: 'breakAlliance' });
    s.owner.yingchuan = 'shu';
    expect(end(s)?.side).toBe('sunliu'); // Shu is still the alliance's side, though it is alone in it
    s.owner.yingchuan = 'wu';
    expect(end(s)?.side).toBe('wu');
  });
  it('with the turn limit, each needs 5 walled cities and more than the other', () => {
    const s = ok(wuTurn(), { t: 'breakAlliance' });
    s.round = TURN_LIMIT;
    // Wu starts with 建業 (丹陽) and 江陵 (南郡)
    for (const t of ['shujun', 'hanzhong', 'xiangyang']) s.owner[t] = 'wu';
    expect(sideCities(s, 'wu')).toBe(CITY_TARGET);
    expect(end(s)?.side).toBe('wu');
    for (const t of ['shujun', 'hanzhong', 'xiangyang', 'nanyang', 'jiujiang', 'henan']) s.owner[t] = 'shu';
    expect(sideCities(s, 'sunliu')).toBe(6);
    expect(end(s)?.side).toBe('sunliu');
  });
  it('a tie, or no one with enough, goes to Wei', () => {
    const s = ok(wuTurn(), { t: 'breakAlliance' });
    s.round = TURN_LIMIT;
    expect(end(s)?.side).toBe('wei');
    expect(tm(end(s)!.reason, 'en')).toMatch(/divided/);
    for (const t of ['shujun', 'hanzhong', 'xiangyang']) s.owner[t] = 'wu';
    for (const t of ['nanyang', 'jiujiang', 'henan', 'jingzhao', 'weijun']) s.owner[t] = 'shu';
    expect(sideCities(s, 'wu')).toBe(5);
    expect(sideCities(s, 'sunliu')).toBe(5);
    expect(end(s)?.side).toBe('wei');
  });
});

describe('the computer player', () => {
  it('keeps faith, even when Wei has fallen behind', () => {
    const breaks = (st: GameState) => aiPlan(st).some(c => c.t === 'breakAlliance');
    expect(breaks(wuTurn(ALLIANCE_TERM - 1))).toBe(false);
    const s = wuTurn(ALLIANCE_TERM + 3);
    for (const t in s.owner) if (s.owner[t] === 'wei') s.owner[t] = null;
    expect(breaks(s)).toBe(false);
  });
  it('treats a former ally as an enemy', () => {
    let s = wuTurn();
    s = ok(s, { t: 'breakAlliance' });
    s.turn = TURN_ORDER.indexOf('shu'); s.phase = 'combatMove';
    add(s, 'inf', 'shu', 'changsha'); add(s, 'inf', 'shu', 'changsha'); add(s, 'arm', 'shu', 'changsha');
    // Wu's 豫章, next to 長沙, is unguarded: Shu marches in
    const moves = aiPlan(s).filter(c => c.t === 'move') as Extract<Command, { t: 'move' }>[];
    expect(moves.some(c => c.path.at(-1) === 'yuzhang')).toBe(true);
  });
});
