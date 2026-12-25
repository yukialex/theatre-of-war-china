// Reforms (變法) in 戰國: bought with gold, one a turn, in place of stratagem dice.
import { describe, it, expect, afterAll } from 'vitest';
import { createGame, nationalProduction } from '../src/engine/setup';
import { apply } from '../src/engine/game';
import { TURN_ORDER, attackValue, defenseValue, useScenario } from '../src/engine/rules';
import { envoyNeed } from '../src/engine/diplomacy';
import { engineDamage } from '../src/engine/siege';
import { reformCost, reformsOpen } from '../src/engine/reforms';
import { reformPlan } from '../src/ai/ai';
import { DEFAULT_SCENARIO } from '../src/scenarios';
import type { Command, GameState } from '../src/engine/types';
import { tm } from '../src/i18n/i18n';

afterAll(() => useScenario(DEFAULT_SCENARIO));
function ok(s: GameState, cmd: Command): GameState {
  const r = apply(s, cmd);
  if (!r.ok) throw new Error(r.error ? tm(r.error, 'en') : '');
  return r.state;
}
const why = (s: GameState, cmd: Command) => { const r = apply(s, cmd); return r.ok ? '' : tm(r.error!, 'en'); };
function at(p: string, gold = 40): GameState {
  const s = createGame(9, {}, 'zhanguo');
  s.turn = TURN_ORDER.indexOf(p); s.phase = 'research'; s.ipc[p] = gold;
  return s;
}

describe('reforms', () => {
  it('start with the ones made by 334 BC: 李悝 in 魏, 商鞅 in 秦, 勁弩 in 韓', () => {
    const s = createGame(9, {}, 'zhanguo');
    expect(s.tech).toMatchObject({ liang: ['likui'], qin: ['shangyang'], han: ['jingnu'], zhao: [], qi: [] });
    // 李悝's reform is worth 3 income
    expect(nationalProduction(s, 'liang') - nationalProduction({ owner: s.owner }, 'liang')).toBe(3);
    expect(attackValue('inf', s.tech.qin)).toBe(2);
    expect(attackValue('inf', s.tech.qi)).toBe(1);
  });
  it('cost gold, half for the states where they began, one a turn and only before buying', () => {
    let s = at('zhao');
    expect(reformCost('hufu', 'zhao')).toBe(10);
    expect(reformCost('hufu', 'qi')).toBe(20);
    s = ok(s, { t: 'reform', id: 'hufu' });
    expect(s.ipc.zhao).toBe(30);
    expect(s.tech.zhao).toEqual(['hufu']);
    expect(attackValue('arm', s.tech.zhao)).toBe(4);
    expect(defenseValue('arm', s.tech.zhao)).toBe(2);
    expect(why(s, { t: 'reform', id: 'wuzu' })).toMatch(/already made a reform this turn/);
    const late = at('qi'); late.phase = 'purchase';
    expect(why(late, { t: 'reform', id: 'wuzu' })).toMatch(/before you buy/);
    expect(why(at('qi', 10), { t: 'reform', id: 'wuzu' })).toMatch(/costs 20 gold/);
    expect(why(at('qin'), { t: 'reform', id: 'shangyang' })).toMatch(/already made/);
    expect(reformsOpen(s, 'zhao')).not.toContain('hufu');
  });
  it('replace the stratagem dice', () => {
    expect(why(at('qi'), { t: 'research', dice: 1 })).toMatch(/no stratagems/);
  });
  it('can lift envoys and siege engines', () => {
    let s = at('yan');
    expect(envoyNeed('zhongshan', 'yan', s.tech.yan)).toBe(2);
    s = ok(s, { t: 'reform', id: 'zhaoxian' });
    expect(envoyNeed('zhongshan', 'yan', s.tech.yan)).toBe(3);
    expect(envoyNeed('zhongshan', 'zhao', s.tech.yan)).toBe(0); // still refused
    let t = at('qin');
    const engine = { id: 999, type: 'siege', owner: 'qin', at: 'neishi', moved: 0 };
    expect(engineDamage(t, engine)).toBe(1);
    t = ok(t, { t: 'reform', id: 'gongshu' });
    expect(engineDamage(t, engine)).toBe(2);
  });
});

describe('the computer and reforms', () => {
  it('makes a reform it can afford with most of its treasury left, and none when poor', () => {
    // income first: 李悝's +3 is worth 24 for 20 gold, more than 胡服騎射 for 趙's two cavalry at 10
    expect(reformPlan(at('zhao', 40))).toEqual({ t: 'reform', id: 'likui' });
    const s = at('zhao', 40);
    for (let i = 0; i < 4; i++) s.units.push({ id: 900 + i, type: 'arm', owner: 'zhao', at: 'handan', moved: 0 });
    expect(reformPlan(s)).toEqual({ t: 'reform', id: 'hufu' });
    expect(reformPlan(at('zhao', 12))).toBeNull();
  });
});
