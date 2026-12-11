import { describe, it, expect } from 'vitest';
import { createGame, nationalProduction } from '../src/engine/setup';
import { apply, currentPower } from '../src/engine/game';
import { TURN_ORDER } from '../src/engine/rules';
import { coastOf, landNeighbors } from '../src/engine/board';
import type { Command, GameState, Power, Unit, UnitType } from '../src/engine/types';
import { tm } from '../src/i18n/i18n';

/** a refusal's reason, in English */
const why = (r: { error?: Parameters<typeof tm>[0] }) => r.error ? tm(r.error, 'en') : '';

/** empty board with a chosen power to move, in a chosen phase */
function blank(p: Power, phase: GameState['phase'] = 'combatMove'): GameState {
  const s = createGame(7, {}, 'world1942');
  s.units = [];
  s.turn = TURN_ORDER.indexOf(p);
  s.phase = phase;
  return s;
}
function add(s: GameState, type: UnitType, owner: Power, at: string, extra: Partial<Unit> = {}): Unit {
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
/** play out every battle, taking default casualties and never retreating */
function fightAll(s: GameState): GameState {
  for (let g = 0; g < 200; g++) {
    if (s.decision) {
      const d = s.decision;
      if (d.kind === 'casualties' || d.kind === 'aaCasualties') s = ok(s, { t: 'casualties', units: d.eligible.slice(0, d.count) });
      else if (d.kind === 'retreat') s = ok(s, { t: 'retreat', to: null });
      else s = ok(s, { t: 'subWithdraw', to: null });
      continue;
    }
    const b = s.battles.find(x => x.step !== 'done');
    if (!b) return s;
    s = ok(s, { t: 'battleStep', battle: b.id });
  }
  throw new Error('battles did not finish');
}

describe('set-up', () => {
  it('starting incomes match Classic', () => {
    const s = createGame(1, {}, 'world1942');
    expect(s.ipc).toEqual({ SU: 24, GE: 32, UK: 30, JP: 25, US: 36 });
    for (const p of TURN_ORDER) expect(nationalProduction(s, p)).toBe(s.ipc[p]);
  });
  it('USSR moves first, then Germany, UK, Japan, USA', () => {
    expect(TURN_ORDER).toEqual(['SU', 'GE', 'UK', 'JP', 'US']);
    expect(currentPower(createGame(1, {}, 'world1942'))).toBe('SU');
  });
  it('Switzerland is landlocked; Germany borders Poland', () => {
    expect(coastOf('swi').size).toBe(0);
    expect(landNeighbors('ger').has('pol')).toBe(true);
  });
});

describe('weapons development and purchase', () => {
  it('research costs 5 per die; a 6 then rolls the weapon', () => {
    let s = createGame(3, {}, 'world1942'); s.turn = 1; s.testDice = [6, 1, 1];
    s = ok(s, { t: 'research', dice: 2 });
    expect(s.ipc.GE).toBe(32 - 10);
    expect(s.tech.GE).toEqual(['jets']);
    expect(no(s, { t: 'research', dice: 1 })).toMatch(/already/);
  });
  it('a weapon already owned is rerolled', () => {
    let s = createGame(3, {}, 'world1942'); s.turn = 1; s.tech.GE = ['jets']; s.testDice = [6, 1, 4];
    s = ok(s, { t: 'research', dice: 1 });
    expect(s.tech.GE).toEqual(['jets', 'longRange']);
  });
  it('buying spends IPCs; industrial technology makes units 1 cheaper', () => {
    let s = createGame(3, {}, 'world1942');
    s = ok(s, { t: 'buy', type: 'inf', count: 3 });
    expect(s.ipc.SU).toBe(24 - 9);
    s.tech.SU = ['industrial'];
    s = ok(s, { t: 'buy', type: 'arm', count: 1 });
    expect(s.ipc.SU).toBe(15 - 4);
    expect(no(s, { t: 'buy', type: 'bb', count: 1 })).toMatch(/costs/);
  });
});

describe('land movement and combat', () => {
  it('infantry moves 1; combat moves must enter enemy territory', () => {
    const s = blank('GE');
    const i = add(s, 'inf', 'GE', 'ger');
    expect(no(s, { t: 'move', units: [i.id], path: ['pol'] })).toMatch(/enemy or neutral/);
    expect(no(s, { t: 'move', units: [i.id], path: ['pol', 'bel'] })).toMatch(/cannot move that far/);
  });
  it('an attack that wipes out the defender captures the territory', () => {
    let s = blank('GE');
    s.owner.pol = 'SU';
    const a = add(s, 'arm', 'GE', 'ger'); add(s, 'inf', 'SU', 'pol');
    s = ok(s, { t: 'move', units: [a.id], path: ['pol'] });
    s = ok(s, { t: 'endPhase' });
    expect(s.battles).toHaveLength(1);
    s.testDice = [2, 6]; // tank hits (needs 3), infantry misses (needs 2)
    s = fightAll(s);
    expect(s.owner.pol).toBe('GE');
    expect(s.capturedThisTurn).toContain('pol');
  });
  it('defender casualties still fire back in the same round', () => {
    let s = blank('GE');
    s.owner.pol = 'SU';
    const a = add(s, 'arm', 'GE', 'ger'); add(s, 'inf', 'SU', 'pol');
    s = ok(s, { t: 'move', units: [a.id], path: ['pol'] });
    s = ok(s, { t: 'endPhase' });
    s.testDice = [1, 1]; // both hit
    s = fightAll(s);
    expect(s.units).toHaveLength(0);
    expect(s.owner.pol).toBe('SU'); // both destroyed: defender holds
  });
  it('planes alone cannot capture a territory', () => {
    let s = blank('GE');
    s.owner.pol = 'SU';
    const f = add(s, 'ftr', 'GE', 'ger'); add(s, 'inf', 'SU', 'pol');
    s = ok(s, { t: 'move', units: [f.id], path: ['pol'] });
    s = ok(s, { t: 'endPhase' });
    s.testDice = [1, 6];
    s = fightAll(s);
    expect(s.owner.pol).toBe('SU');
  });
  it('tanks blitz through an empty enemy territory and capture it', () => {
    let s = blank('GE');
    s.owner.pol = 'SU'; s.owner.bel = 'SU';
    const a = add(s, 'arm', 'GE', 'ger'); add(s, 'inf', 'SU', 'bel');
    s = ok(s, { t: 'move', units: [a.id], path: ['pol', 'bel'] });
    expect(s.owner.pol).toBe('GE');
    expect(s.units.find(u => u.id === a.id)!.at).toBe('bel');
  });
  it('tanks must stop in an enemy-occupied territory', () => {
    const s = blank('GE');
    s.owner.pol = 'SU'; s.owner.bel = 'SU';
    const a = add(s, 'arm', 'GE', 'ger'); add(s, 'inf', 'SU', 'pol');
    expect(no(s, { t: 'move', units: [a.id], path: ['pol', 'bel'] })).toMatch(/must stop/);
  });
  it('entering a neutral territory costs 3 IPCs and takes it without battle', () => {
    let s = blank('UK');
    const i = add(s, 'inf', 'UK', 'irq');
    s = ok(s, { t: 'move', units: [i.id], path: ['tur'] });
    expect(s.ipc.UK).toBe(27);
    expect(s.owner.tur).toBe('UK');
  });
  it('capturing a capital takes its owner\'s IPCs', () => {
    let s = blank('GE');
    s.owner.mos = 'SU';
    const a = add(s, 'arm', 'GE', 'bel');
    s = ok(s, { t: 'move', units: [a.id], path: ['mos'] });
    s = ok(s, { t: 'endPhase' });
    s = fightAll(s);
    expect(s.owner.mos).toBe('GE');
    expect(s.ipc.GE).toBe(32 + 24);
    expect(s.ipc.SU).toBe(0);
  });
  it('liberated territory returns to its original owner', () => {
    let s = blank('US');
    s.owner.egy = 'GE';
    const i = add(s, 'inf', 'US', 'irq');
    s = ok(s, { t: 'move', units: [i.id], path: ['egy'] });
    s = ok(s, { t: 'endPhase' });
    s = fightAll(s);
    expect(s.owner.egy).toBe('UK');
  });
  it('AA guns fire at each attacking plane; a 1 shoots it down', () => {
    let s = blank('GE');
    s.owner.pol = 'SU';
    const f = add(s, 'ftr', 'GE', 'ger'); const i = add(s, 'inf', 'GE', 'ger');
    add(s, 'inf', 'SU', 'pol'); add(s, 'aa', 'SU', 'pol');
    s = ok(s, { t: 'move', units: [f.id], path: ['pol'] });
    s = ok(s, { t: 'move', units: [i.id], path: ['pol'] });
    s = ok(s, { t: 'endPhase' });
    s.testDice = [1, 1, 6]; // AA hits the fighter; infantry hits; defender misses
    s = fightAll(s);
    expect(s.units.some(u => u.id === f.id)).toBe(false);
    expect(s.owner.pol).toBe('GE');
    expect(s.units.find(u => u.type === 'aa')!.owner).toBe('GE'); // AA gun captured
  });
});

describe('air units', () => {
  it('no kamikaze: an attack needs a landing place within range', () => {
    const s = blank('GE');
    s.owner.pol = 'SU';
    const f = add(s, 'ftr', 'GE', 'ger', { moved: 3 });
    add(s, 'inf', 'SU', 'pol');
    expect(no(s, { t: 'move', units: [f.id], path: ['pol'] })).toMatch(/landing/);
  });
  it('planes cannot land in a territory captured this turn', () => {
    let s = blank('GE', 'nonCombatMove');
    s.capturedThisTurn = ['pol'];
    const f = add(s, 'ftr', 'GE', 'ger');
    expect(no(s, { t: 'move', units: [f.id], path: ['pol'] })).toMatch(/captured this turn/);
    s = ok(s, { t: 'move', units: [f.id], path: ['ita'] });
  });
  it('planes left without a landing place crash at the end of non-combat movement', () => {
    let s = blank('GE', 'nonCombatMove');
    s.owner.pol = 'SU';
    add(s, 'ftr', 'GE', 'pol', { moved: 4, phaseMoved: 'combat' });
    s = ok(s, { t: 'endPhase' });
    expect(s.units).toHaveLength(0);
  });
  it('strategic bombing: the defender surrenders the dice total', () => {
    let s = blank('UK');
    const b = add(s, 'bmb', 'UK', 'uk');
    s = ok(s, { t: 'move', units: [b.id], path: ['z45', 'ger'], sbr: true });
    s = ok(s, { t: 'endPhase' });
    s.testDice = [5]; // no AA in Germany on this empty board: just the damage die
    s = fightAll(s);
    expect(s.ipc.GE).toBe(32 - 5);
  });
});

describe('sea movement, transports and naval combat', () => {
  it('a transport carries 2 infantry or 1 tank, not both', () => {
    let s = blank('UK', 'nonCombatMove');
    const t = add(s, 'tr', 'UK', 'z45');
    const i1 = add(s, 'inf', 'UK', 'uk'), i2 = add(s, 'inf', 'UK', 'uk'), a = add(s, 'arm', 'UK', 'uk');
    s = ok(s, { t: 'load', units: [i1.id, i2.id], transport: t.id });
    expect(no(s, { t: 'load', units: [a.id], transport: t.id })).toMatch(/carries/);
  });
  it('amphibious assault: load, sail, land in enemy territory; landed units cannot retreat', () => {
    let s = blank('UK');
    const t = add(s, 'tr', 'UK', 'z45');
    const i1 = add(s, 'inf', 'UK', 'uk'), i2 = add(s, 'inf', 'UK', 'uk');
    add(s, 'inf', 'GE', 'fra');
    s = ok(s, { t: 'load', units: [i1.id, i2.id], transport: t.id });
    s = ok(s, { t: 'move', units: [t.id], path: ['z48'] });
    s = ok(s, { t: 'unload', units: [i1.id, i2.id], to: 'fra' });
    expect(s.units.find(u => u.id === t.id)!.done).toBe(true);
    expect(no(s, { t: 'move', units: [t.id], path: ['z47'] })).toMatch(/move is over/);
    s = ok(s, { t: 'endPhase' });
    s.testDice = [6, 6, 6]; // both attackers miss, defender misses: no retreat offered
    s = ok(s, { t: 'battleStep', battle: s.battles[0].id });
    expect(s.decision).toBeNull();
  });
  it('battleship one-shot support fires before a landing', () => {
    let s = blank('UK');
    const t = add(s, 'tr', 'UK', 'z45'); add(s, 'bb', 'UK', 'z45');
    const i = add(s, 'inf', 'UK', 'uk');
    add(s, 'inf', 'GE', 'fra');
    s = ok(s, { t: 'load', units: [i.id], transport: t.id });
    s = ok(s, { t: 'unload', units: [i.id], to: 'fra' });
    s = ok(s, { t: 'endPhase' });
    s.testDice = [4, 6, 6]; // battleship hits; infantry misses; defender (marked) fires and misses
    s = fightAll(s);
    expect(s.owner.fra).toBe('UK');
  });
  it('submarine first strike: hits are removed before they can fire back', () => {
    let s = blank('GE');
    const sub = add(s, 'sub', 'GE', 'z46');
    add(s, 'tr', 'UK', 'z45');
    s = ok(s, { t: 'move', units: [sub.id], path: ['z45'] });
    s = ok(s, { t: 'endPhase' });
    s.testDice = [2];
    s = fightAll(s);
    expect(s.units.filter(u => u.owner === 'UK')).toHaveLength(0);
    expect(s.units).toHaveLength(1);
  });
  it('ships cannot pass through a sea zone holding enemy units', () => {
    const s = blank('UK');
    const bb = add(s, 'bb', 'UK', 'z45');
    add(s, 'sub', 'GE', 'z47');
    expect(no(s, { t: 'move', units: [bb.id], path: ['z47', 'z49'] })).toMatch(/block/);
  });
  it('the Suez canal needs both Egypt and Iraq held by your side at the start of the turn', () => {
    const s = blank('UK', 'nonCombatMove');
    const bb = add(s, 'bb', 'UK', 'z67');
    s.turnStartOwner.irq = 'GE';
    expect(no(s, { t: 'move', units: [bb.id], path: ['z37'] })).toMatch(/Suez/);
    s.turnStartOwner.irq = 'UK';
    expect(apply(s, { t: 'move', units: [bb.id], path: ['z37'] }).ok).toBe(true);
  });
});

describe('placement, income and victory', () => {
  it('original complexes have no limit; new ones place up to the territory value', () => {
    let s = blank('UK', 'place');
    s.purchases = { inf: 4 };
    s.ic.egy = 'new';
    s = ok(s, { t: 'place', type: 'inf', at: 'uk' });
    s = ok(s, { t: 'place', type: 'inf', at: 'uk' });
    s = ok(s, { t: 'place', type: 'inf', at: 'egy' });
    s = ok(s, { t: 'place', type: 'inf', at: 'egy' });
    expect(no({ ...s, purchases: { inf: 1 } }, { t: 'place', type: 'inf', at: 'egy' })).toMatch(/production/);
  });
  it('ships are placed in a sea zone next to a complex', () => {
    let s = blank('UK', 'place');
    s.purchases = { bb: 1 };
    expect(no(s, { t: 'place', type: 'bb', at: 'z43' })).toMatch(/complex/);
    s = ok(s, { t: 'place', type: 'bb', at: 'z47' });
  });
  it('income is collected only while the capital is held', () => {
    let s = blank('SU', 'place');
    s = ok(s, { t: 'endPhase' });
    expect(s.ipc.SU).toBe(48);
    let t = blank('SU', 'place');
    t.owner.mos = 'GE';
    t = ok(t, { t: 'endPhase' });
    expect(t.ipc.SU).toBe(24);
  });
  it('the Axis win by holding two Allied capitals', () => {
    let s = blank('JP', 'place');
    s.owner.mos = 'GE'; s.owner.uk = 'GE';
    s = ok(s, { t: 'endPhase' });
    expect(s.winner?.side).toBe('Axis');
  });
  it('the Axis win economically at 84 at the end of a round', () => {
    let s = blank('US', 'place');
    for (const t of ['mos', 'stg', 'cau', 'egy', 'ein', 'eas', 'cch']) s.owner[t] = 'GE';
    for (const t of ['wus', 'cus', 'ala']) s.owner[t] = 'JP';
    s = ok(s, { t: 'endPhase' });
    expect(s.winner?.side).toBe('Axis');
  });
});
