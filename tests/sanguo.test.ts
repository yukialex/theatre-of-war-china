// The 三國 era: set-up, generals, minor powers, stratagems, boats and victory.
import { describe, it, expect } from 'vitest';
import { createGame, nationalProduction } from '../src/engine/setup';
import { apply, ledUnits, hitNumbers } from '../src/engine/game';
import { battleHtml } from '../src/ui/battle';
import { odds } from '../src/ai/ai';
import { SCN, TURN_ORDER, SIDE, attackValue, cargoFits, moveValue, useScenario } from '../src/engine/rules';
import { landNeighbors } from '../src/engine/board';
import { allianceCities, CITY_TARGET, TURN_LIMIT } from '../src/scenarios/sanguo';
import type { Command, GameState, Unit, UnitType } from '../src/engine/types';
import { tm } from '../src/i18n/i18n';

const why = (r: { error?: Parameters<typeof tm>[0] }) => r.error ? tm(r.error, 'en') : '';
function ok(s: GameState, cmd: Command): GameState {
  const r = apply(s, cmd);
  if (!r.ok) throw new Error(why(r));
  return r.state;
}
function add(s: GameState, type: UnitType, owner: string, at: string, extra: Partial<Unit> = {}): Unit {
  const u: Unit = { id: s.nextId++, type, owner, at, moved: 0, ...extra };
  s.units.push(u);
  return u;
}
/** an empty board with a faction to move */
function blank(p: string, phase: GameState['phase'] = 'combatMove'): GameState {
  const s = createGame(3);
  s.units = []; s.turn = TURN_ORDER.indexOf(p); s.phase = phase;
  return s;
}

describe('三國 set-up', () => {
  it('is the default era; Wei, Wu and Shu take turns', () => {
    const s = createGame(1);
    expect(s.scenario).toBe('sanguo');
    expect(TURN_ORDER).toEqual(['wei', 'wu', 'shu']);
    expect(SIDE.wu).toBe(SIDE.shu);
    expect(SIDE.wei).not.toBe(SIDE.wu);
  });
  it('starts Wei far richer, with Liu Zhang\'s Yi province there for the taking', () => {
    const s = createGame(1);
    expect(nationalProduction(s, 'wei')).toBeGreaterThan(nationalProduction(s, 'wu') + nationalProduction(s, 'shu'));
    expect(s.owner.shujun).toBe('liuzhang');
    expect(s.units.filter(u => u.owner === 'liuzhang').length).toBeGreaterThan(10);
    expect(s.ipc.liuzhang).toBeUndefined(); // minor powers have no treasury and no turn
  });
  it('places every general with his own faction', () => {
    const s = createGame(1);
    const gens = s.units.filter(u => u.name);
    expect(gens.length).toBe(Object.keys(SCN.generals!).length);
    for (const g of gens) expect(SCN.generals![g.name!].faction).toBe(g.owner);
    expect(gens.find(g => g.name === 'guanyu')!.at).toBe('jiangxia');
  });
  it('allows only the five fords across the lower Yangtze', () => {
    createGame(1);
    expect(landNeighbors('guangling').has('wujun')).toBe(false);
    expect(landNeighbors('guangling').has('danyang')).toBe(true); // 京口
  });
});

describe('generals', () => {
  it('lift twice their leadership in units by one, weakest first', () => {
    const s = createGame(1);
    const gen = { id: 900, type: 'gen', owner: 'wei', at: 'x', moved: 0, name: 'caocao' } as Unit; // leadership 3
    const army = [gen, ...[1, 2, 3, 4, 5, 6, 7].map(i => ({ id: i, type: i <= 6 ? 'inf' : 'arm', owner: 'wei', at: 'x', moved: 0 }) as Unit)];
    const led = ledUnits(s, army, 'attacker');
    expect(led.size).toBe(6);
    expect(led.has(7)).toBe(false); // cavalry (attack 3) is not among the weakest six
    expect(led.has(900)).toBe(false);
  });
  it('make a difference on the dice', () => {
    let s = blank('wei');
    s.owner.chenliu = 'wei';
    const i = add(s, 'inf', 'wei', 'chenliu'); add(s, 'gen', 'wei', 'chenliu', { name: 'xuhuang' });
    add(s, 'inf', 'shu', 'liang'); s.owner.liang = 'shu';
    s = ok(s, { t: 'move', units: s.units.filter(u => u.owner === 'wei').map(u => u.id), path: ['liang'] });
    s = ok(s, { t: 'endPhase' });
    s.testDice = [2, 6, 6];
    s = ok(s, { t: 'battleStep', battle: s.battles[0].id });
    const att = s.battles[0].rolls.find(r => r.who === 'attacker')!;
    expect(att.dice.find(d => d.unit === i.id)!.need).toBe(2); // infantry attack 1, led: 2
  });
  it('show on the battle board: led units sit in the column of the number they really need', () => {
    let s = blank('wei');
    s.owner.chenliu = 'wei';
    const led = [add(s, 'inf', 'wei', 'chenliu'), add(s, 'inf', 'wei', 'chenliu')];
    const plain = add(s, 'inf', 'wei', 'chenliu'); add(s, 'gen', 'wei', 'chenliu', { name: 'xuhuang' });
    add(s, 'inf', 'shu', 'liang'); s.owner.liang = 'shu';
    s = ok(s, { t: 'move', units: s.units.filter(u => u.owner === 'wei').map(u => u.id), path: ['liang'] });
    s = ok(s, { t: 'endPhase' });
    const b = s.battles[0];
    const needs = hitNumbers(s, b, 'attacker', s.units.filter(u => u.owner === 'wei'));
    expect(led.map(u => needs.get(u.id)!.need)).toEqual([2, 2]);
    expect(needs.get(plain.id)!.need).toBe(1);
    const html = battleHtml(s, b, { chosen: new Set(), rolls: [], animate: false });
    const col = (n: number) => html.split('data-n="' + n + '"').slice(1).map(x => x.split('</div>')[0]).join('');
    for (const u of led) expect(col(2)).toContain('data-u="' + u.id + '"');
    expect(col(1)).toContain('data-u="' + plain.id + '"');
    expect((html.match(/ledmark/g) ?? []).length).toBe(2);
    // and the dice agree with the board
    s.testDice = [6, 6, 6, 6, 6];
    s = ok(s, { t: 'battleStep', battle: b.id });
    const roll = s.battles[0].rolls.find(r => r.who === 'attacker')!;
    for (const d of roll.dice) expect(d.need).toBe(needs.get(d.unit)!.need);
  });
  it('count in the computer player\'s odds', () => {
    useScenario('sanguo');
    const att: UnitType[] = ['inf', 'inf', 'inf', 'inf', 'arm', 'arm'], def: UnitType[] = ['inf', 'inf', 'inf'];
    const none = odds(att, def, [], [], true, 800).win;
    expect(odds([...att, 'gen'], def, [], [], true, 800, 0, 6).win).toBeGreaterThan(none);
    expect(odds(att, [...def, 'gen'], [], [], true, 800, 0, 0, 6).win).toBeLessThan(none);
  });
  it('cannot be bought', () => {
    const s = createGame(1);
    const r = apply(s, { t: 'buy', type: 'gen', count: 1 });
    expect(r.ok).toBe(false);
    expect(why(r)).toMatch(/cannot be bought/);
  });
});

describe('minor powers', () => {
  it('take their losses without asking anyone', () => {
    let s = blank('wei');
    s.owner.hanzhong = 'zhanglu'; s.owner.fufeng = 'wei';
    for (let k = 0; k < 3; k++) add(s, 'arm', 'wei', 'fufeng');
    add(s, 'inf', 'zhanglu', 'hanzhong'); add(s, 'bow', 'zhanglu', 'hanzhong');
    s = ok(s, { t: 'move', units: s.units.filter(u => u.owner === 'wei').map(u => u.id), path: ['hanzhong'] });
    s = ok(s, { t: 'endPhase' });
    for (let g = 0; g < 50 && s.battles.some(b => b.step !== 'done'); g++) {
      expect(s.decision?.by).not.toBe('zhanglu');
      if (s.decision?.kind === 'casualties') { s = ok(s, { t: 'casualties', units: s.decision.eligible.slice(0, s.decision.count) }); continue; }
      if (s.decision?.kind === 'retreat') { s = ok(s, { t: 'retreat', to: null }); continue; }
      s.testDice = [1, 1, 1, 6, 6];
      s = ok(s, { t: 'battleStep', battle: s.battles[0].id });
    }
    expect(s.owner.hanzhong).toBe('wei');
  });
});

describe('stratagems and boats', () => {
  it('change the values of one unit type', () => {
    useScenario('sanguo');
    expect(attackValue('bow', [])).toBe(1);
    expect(attackValue('bow', ['liannu'])).toBe(2);
    expect(moveValue('inf', ['muniu'])).toBe(2);
    expect(attackValue('inf', ['liannu'])).toBe(1);
  });
  it('a troop boat carries two foot units or one cavalry', () => {
    useScenario('sanguo');
    expect(cargoFits(['inf', 'bow'])).toBe(true);
    expect(cargoFits(['inf', 'gen'])).toBe(true);
    expect(cargoFits(['arm'])).toBe(true);
    expect(cargoFits(['arm', 'inf'])).toBe(false);
    expect(cargoFits(['inf', 'inf', 'inf'])).toBe(false);
  });
});

describe('victory', () => {
  const end = (s: GameState) => SCN.victory(s, true, () => 0);
  it('Wei wins with Jianye and Changsha', () => {
    const s = createGame(1);
    expect(end(s)).toBeNull();
    s.owner.danyang = 'wei';
    expect(end(s)).toBeNull();
    s.owner.changsha = 'wei';
    expect(end(s)?.side).toBe('wei');
  });
  it('the alliance wins with Xu', () => {
    const s = createGame(1);
    s.owner.yingchuan = 'shu';
    expect(end(s)?.side).toBe('sunliu');
  });
  it('with the turn limit, walled cities decide', () => {
    const s = createGame(1, { turnLimit: true });
    expect(allianceCities(s)).toBe(2);
    s.round = TURN_LIMIT;
    expect(end(s)?.side).toBe('wei');
    for (const t of ['shujun', 'hanzhong', 'xiangyang']) s.owner[t] = 'shu';
    expect(allianceCities(s)).toBe(CITY_TARGET);
    expect(end(s)?.side).toBe('sunliu');
    expect(SCN.victory({ ...s, round: TURN_LIMIT - 1 }, true, () => 0)).toBeNull();
  });
});
