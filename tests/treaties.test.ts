// Treaties between great states (合縱連橫), in 戰國.
import { describe, it, expect, afterAll } from 'vitest';
import { createGame } from '../src/engine/setup';
import { apply } from '../src/engine/game';
import { SIDE, TURN_ORDER, useScenario } from '../src/engine/rules';
import { leagueOf, leaveCost, offersTo, treatyTargets } from '../src/engine/treaties';
import { leaderOf, treatyPlan } from '../src/ai/ai';
import { zhanguo } from '../src/scenarios/zhanguo';
import { DEFAULT_SCENARIO } from '../src/scenarios';
import type { Command, GameState, Unit, UnitType } from '../src/engine/types';
import { tm } from '../src/i18n/i18n';

afterAll(() => useScenario(DEFAULT_SCENARIO));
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
/** the state p to move at the start of its turn */
function at(s: GameState, p: string, phase: GameState['phase'] = 'research'): GameState {
  s.turn = TURN_ORDER.indexOf(p); s.phase = phase; s.offerDone = false;
  return s;
}
/** the 戰國 game with 韓 and 魏 (梁) leagued since round 1 */
function leagued(): GameState {
  let s = at(createGame(5, {}, 'zhanguo'), 'han');
  s = ok(s, { t: 'offerTreaty', to: 'liang' });
  s = ok(at(s, 'liang'), { t: 'answerTreaty', from: 'han', accept: true });
  return s;
}

describe('treaty offers', () => {
  it('are answered at the start of the other state\'s turn, and make a league on acceptance', () => {
    let s = at(createGame(5, {}, 'zhanguo'), 'han');
    s = ok(s, { t: 'offerTreaty', to: 'liang' });
    expect(offersTo(s, 'liang')).toEqual(['han']);
    expect(why(s, { t: 'offerTreaty', to: 'zhao' })).toMatch(/already offered/);
    s = ok(at(s, 'liang'), { t: 'answerTreaty', from: 'han', accept: true });
    expect(leagueOf(s, 'han').sort()).toEqual(['han', 'liang']);
    expect(SIDE.han).toBe(SIDE.liang);
    expect(SIDE.han).not.toBe(SIDE.qin);
    expect(s.leagueSince).toEqual({ han: 1, liang: 1 });
    expect(s.offers).toEqual([]);
  });
  it('lapse when the other state ends its turn without answering, and may be declined', () => {
    let s = at(createGame(5, {}, 'zhanguo'), 'han');
    s = ok(s, { t: 'offerTreaty', to: 'liang' });
    s = at(s, 'liang', 'place');
    s = ok(s, { t: 'endPhase' });
    expect(s.offers).toEqual([]);
    s = ok(at(s, 'zhao'), { t: 'offerTreaty', to: 'qi' });
    s = ok(at(s, 'qi'), { t: 'answerTreaty', from: 'zhao', accept: false });
    expect(leagueOf(s, 'qi')).toEqual([]);
    expect(s.offers).toEqual([]);
  });
  it('bring a newcomer into the whole league, up to three states', () => {
    let s = leagued();
    expect(treatyTargets(s, 'qin')).not.toContain('han'); // in a league already
    s = ok(at(s, 'liang'), { t: 'offerTreaty', to: 'zhao' });
    s = ok(at(s, 'zhao'), { t: 'answerTreaty', from: 'liang', accept: true });
    expect(leagueOf(s, 'han').sort()).toEqual(['han', 'liang', 'zhao']);
    expect(treatyTargets(at(s, 'han'), 'han')).toEqual([]); // full
  });
  it('go only to states still holding their capitals', () => {
    const s = at(createGame(5, {}, 'zhanguo'), 'qin');
    s.owner.xinzheng = 'liang';
    expect(treatyTargets(s, 'qin')).not.toContain('han');
    expect(why(s, { t: 'offerTreaty', to: 'han' })).toMatch(/cannot offer/);
  });
});

describe('a league', () => {
  it('stops its members attacking each other', () => {
    const s = at(leagued(), 'liang', 'combatMove');
    const u = s.units.find(x => x.owner === 'liang' && x.at === 'daliang' && x.type === 'inf')!;
    expect(why(s, { t: 'move', units: [u.id], path: ['xinzheng'] })).not.toBe('');
  });
  it('does not win as one: four capitals must be one state\'s', () => {
    const s = leagued();
    s.owner.handan = 'han'; s.owner.linzi = 'liang';
    expect(zhanguo.victory(s, false, () => 0)).toBeNull();
  });
  it('can be left, at half the treasury before the term, and a league of one ends', () => {
    let s = at(leagued(), 'han');
    s.ipc.han = 30;
    expect(leaveCost(s, 'han')).toBe(15);
    s.round = 4;
    expect(leaveCost(s, 'han')).toBe(0);
    s.round = 2;
    // 魏's troops standing in 韓's 新鄭 withdraw to a space of their own
    const guest = add(s, 'inf', 'liang', 'xinzheng');
    s = ok(s, { t: 'leaveLeague' });
    expect(s.ipc.han).toBe(15);
    expect(leagueOf(s, 'han')).toEqual([]);
    expect(leagueOf(s, 'liang')).toEqual([]);
    expect(SIDE.han).toBe('han');
    expect(SIDE.liang).toBe('liang');
    const moved = s.units.find(x => x.id === guest.id)!;
    expect(s.owner[moved.at]).toBe('liang');
  });
  it('cannot be left once the state has bought units this turn', () => {
    const s = at(leagued(), 'han', 'purchase');
    s.purchases = { inf: 1 };
    expect(why(s, { t: 'leaveLeague' })).toMatch(/start of your turn/);
  });
});

describe('the computer and the balance of power', () => {
  it('finds the leader only when one state is clearly heavier', () => {
    const s = createGame(5, {}, 'zhanguo');
    expect(leaderOf(s)).toBe('chu');
    for (const t of ['wan', 'chen', 'shouchun', 'fangcheng', 'shangcai']) s.owner[t] = 'qi';
    expect(leaderOf(s)).not.toBe('chu');
  });
  it('offers a treaty against the leader, declines the leader\'s offers and accepts others', () => {
    let s = at(createGame(5, {}, 'zhanguo'), 'han');
    const plan = treatyPlan(s);
    expect(plan?.t).toBe('offerTreaty');
    expect((plan as { to: string }).to).not.toBe('chu');
    s.offers = [{ from: 'chu', to: 'han' }, { from: 'qin', to: 'han' }];
    expect(treatyPlan(s)).toEqual({ t: 'answerTreaty', from: 'chu', accept: false });
    s = ok(s, { t: 'answerTreaty', from: 'chu', accept: false });
    expect(treatyPlan(s)).toEqual({ t: 'answerTreaty', from: 'qin', accept: true });
    // the leader itself makes no offers
    expect(treatyPlan(at(createGame(5, {}, 'zhanguo'), 'chu'))).toBeNull();
  });
  it('leaves a league that the leader has joined, once it may do so freely', () => {
    let s = at(createGame(5, {}, 'zhanguo'), 'chu');
    s = ok(s, { t: 'offerTreaty', to: 'han' });
    s = ok(at(s, 'han'), { t: 'answerTreaty', from: 'chu', accept: true });
    s = at(s, 'han'); s.round = 5;
    expect(treatyPlan(s)).toEqual({ t: 'leaveLeague' });
  });
});
