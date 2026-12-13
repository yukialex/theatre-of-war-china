// Generals' traits in 三國: cavalry, naval, siege, defender and strategist.
import { describe, it, expect } from 'vitest';
import { createGame } from '../src/engine/setup';
import { apply, defenseBonus, hitNumbers } from '../src/engine/game';
import { command, traitOf } from '../src/engine/generals';
import { wallsLeft } from '../src/engine/siege';
import { battleHtml } from '../src/ui/battle';
import { odds } from '../src/ai/ai';
import { SCN, TURN_ORDER, useScenario } from '../src/engine/rules';
import type { Battle, GameState, Unit, UnitType } from '../src/engine/types';
import { tm, setLang } from '../src/i18n/i18n';

function blank(p = 'wei'): GameState {
  const s = createGame(3);
  s.units = []; s.turn = TURN_ORDER.indexOf(p); s.phase = 'combatMove';
  return s;
}
function add(s: GameState, type: UnitType, owner: string, at: string, extra: Partial<Unit> = {}): Unit {
  const u: Unit = { id: s.nextId++, type, owner, at, moved: 0, ...extra };
  s.units.push(u);
  return u;
}
const gen = (s: GameState, name: string, at: string, extra: Partial<Unit> = {}) => add(s, 'gen', SCN.generals![name].faction, at, { name, ...extra });
const land = (at: string, attacker = 'wei'): Pick<Battle, 'at' | 'attacker' | 'round' | 'kind'> => ({ at, attacker, round: 1, kind: 'land' });
const need = (s: GameState, b: ReturnType<typeof land>, who: 'attacker' | 'defender', u: Unit) =>
  hitNumbers(s, b, who, s.units.filter(x => x.at === b.at && (who === 'attacker' ? x.owner === b.attacker : x.owner !== b.attacker))).get(u.id)!;

describe('traits', () => {
  it('are given in the 三國 roster', () => {
    createGame(1);
    expect(SCN.generals!.zhouyu.trait).toBe('naval');
    expect(SCN.generals!.caoren.trait).toBe('defender');
    expect(SCN.generals!.zhugeliang.trait).toBe('strategist');
    expect(traitOf({ type: 'gen', name: 'zhaoyun' })).toBe('cavalry');
    expect(traitOf({ type: 'inf' })).toBeUndefined();
  });
});

describe('cavalry commander', () => {
  it('spares attacking cavalry the terrain penalty, and leads them first', () => {
    const s = blank();
    // 上黨 is mountains: cavalry attack 3, −1 there
    const cav = add(s, 'arm', 'wei', 'shangdang'), inf = add(s, 'inf', 'wei', 'shangdang'); add(s, 'inf', 'wei', 'shangdang');
    const g = gen(s, 'zhanghe', 'shangdang'); // leadership 1, no trait: leads the weakest two
    expect(need(s, land('shangdang'), 'attacker', cav)).toMatchObject({ need: 2, led: false });
    expect(need(s, land('shangdang'), 'attacker', inf)).toMatchObject({ need: 2, led: true });
    s.units = s.units.filter(u => u !== g);
    for (let k = 0; k < 4; k++) add(s, 'inf', 'wei', 'shangdang'); // six infantry: more than four to lead
    gen(s, 'machao', 'shangdang'); // leadership 2, cavalry: four units, cavalry first
    // (machao belongs to Xiliang, but here stands with Wei's army for the test)
    s.units.at(-1)!.owner = 'wei';
    expect(need(s, land('shangdang'), 'attacker', cav)).toMatchObject({ base: 3, need: 4, led: true });
  });
});

describe('naval commander', () => {
  it('leads ships from a commandery on the shore; other generals do not', () => {
    const s = blank();
    const ship = add(s, 'mc', 'wu', 'r_jing'); add(s, 'mc', 'wei', 'r_jing');
    const b = { at: 'r_jing', attacker: 'wei', round: 1, kind: 'sea' as const };
    gen(s, 'sunquan', 'nanjun'); // not a naval commander
    expect(hitNumbers(s, b, 'defender', [ship]).get(ship.id)!.led).toBe(false);
    gen(s, 'zhouyu', 'nanjun'); // 南郡 is on the 荊江
    const h = hitNumbers(s, b, 'defender', [ship]).get(ship.id)!;
    expect(h).toMatchObject({ base: 2, need: 3, led: true });
    expect(command(s, b, 'defender').best?.name).toBe('zhouyu');
    expect(command(s, b, 'attacker').lead).toBe(0);
  });
  it('leads from aboard a ship in the battle, but not from a shore far away', () => {
    const s = blank('wu');
    const tr = add(s, 'tr', 'wu', 'r_jing');
    const ship = add(s, 'mc', 'wu', 'r_jing'); add(s, 'mc', 'wei', 'r_jing');
    const b = { at: 'r_jing', attacker: 'wu', round: 1, kind: 'sea' as const };
    const g = gen(s, 'ganning', 'danyang');
    expect(command(s, b, 'attacker').lead).toBe(0);
    g.at = 'r_jing'; g.onTransport = tr.id;
    expect(hitNumbers(s, b, 'attacker', [ship]).get(ship.id)!.led).toBe(true);
  });
});

describe('siege expert', () => {
  it('knocks down a point of wall at the start of each round, like a siege engine', () => {
    let s = blank();
    s.owner.yingchuan = 'shu'; s.owner.chenliu = 'wei';
    gen(s, 'xuhuang', 'chenliu'); add(s, 'inf', 'wei', 'chenliu');
    add(s, 'inf', 'shu', 'yingchuan'); add(s, 'inf', 'shu', 'yingchuan');
    const go = (cmd: Parameters<typeof apply>[1]) => { const r = apply(s, cmd); if (!r.ok) throw new Error(tm(r.error!, 'en')); s = r.state; };
    go({ t: 'move', units: s.units.filter(u => u.owner === 'wei').map(u => u.id), path: ['yingchuan'] });
    go({ t: 'endPhase' });
    s.testDice = [6, 6, 6, 6];
    go({ t: 'battleStep', battle: s.battles[0].id });
    expect(wallsLeft(s, 'yingchuan')).toBe(1);
    expect(s.log.map(l => l.msg.k)).toContain('log.siegeEngines');
  });
  it('counts in the computer\'s odds against walls', () => {
    useScenario('sanguo');
    const att: UnitType[] = ['inf', 'inf', 'inf', 'arm', 'arm', 'gen'], def: UnitType[] = ['inf', 'bow'];
    expect(odds(att, def, [], [], true, 1500, 2, 2, 0, 1).win).toBeGreaterThan(odds(att, def, [], [], true, 1500, 2, 2, 0, 0).win);
  });
});

describe('defender', () => {
  it('leads as if one leadership higher when defending on land, but not when attacking', () => {
    const s = blank();
    gen(s, 'caoren', 'xiangyang'); // leadership 2
    expect(command(s, land('xiangyang', 'shu'), 'defender').lead).toBe(3);
    expect(command(s, land('xiangyang', 'wei'), 'attacker').lead).toBe(2);
  });
});

describe('strategist', () => {
  it('lowers the enemy\'s best leadership by one', () => {
    const s = blank();
    gen(s, 'caoren', 'xiangyang');
    gen(s, 'zhugeliang', 'xiangyang', { owner: 'shu' });
    expect(command(s, land('xiangyang', 'shu'), 'defender').lead).toBe(2); // 2 + 1 defender − 1
    expect(command(s, land('xiangyang', 'shu'), 'attacker').lead).toBe(2); // Cao Ren is no strategist
  });
  it('takes away the defenders\' river bonus in the first round', () => {
    const s = blank();
    s.owner.qi = 'wei'; s.owner.bohai = 'shu';
    add(s, 'inf', 'wei', 'bohai', { from: 'qi' });
    add(s, 'inf', 'shu', 'bohai');
    const base = defenseBonus(s, land('bohai'));
    const g = gen(s, 'caocao', 'bohai', { from: 'qi' });
    expect(base).toBeGreaterThanOrEqual(1);
    expect(defenseBonus(s, land('bohai'))).toBe(base - 1);
    g.name = 'zhanghe'; // no trait
    expect(defenseBonus(s, land('bohai'))).toBe(base);
  });
});

describe('the battle board', () => {
  it('names each side\'s commander, leadership in effect and traits', () => {
    setLang('en');
    const s = blank();
    s.owner.yingchuan = 'shu';
    add(s, 'inf', 'wei', 'yingchuan'); gen(s, 'caocao', 'yingchuan');
    add(s, 'inf', 'shu', 'yingchuan'); gen(s, 'zhangfei', 'yingchuan');
    const b = { id: 1, at: 'yingchuan', attacker: 'wei', round: 1, kind: 'land', step: 'attack', rolls: [], defenderLosses: [], pendingHits: [] } as unknown as Battle;
    const html = battleHtml(s, b, { chosen: new Set(), rolls: [], animate: false });
    expect(html).toContain('Cao Cao (3)');
    expect(html).toContain('Zhang Fei (2)'); // 2 + 1 defender − 1 for Cao Cao's strategy
    expect(html).toContain('strategist');
    expect(html).toContain('defender');
  });
});
