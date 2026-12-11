import { describe, expect, it } from 'vitest';
import { createGame } from '../src/engine/setup';
import { aiPlan, aiStep, odds } from '../src/ai/ai';
import { apply } from '../src/engine/game';
import { useScenario } from '../src/engine/rules';
import type { Command, GameState } from '../src/engine/types';

describe('computer player', () => {
  it('estimates battles sensibly', () => {
    useScenario('world1942');
    expect(odds(['arm', 'arm', 'arm'], ['inf'], [], [], true).win).toBeGreaterThan(0.95);
    expect(odds(['inf'], ['inf', 'inf', 'inf'], [], [], true).win).toBeLessThan(0.05);
    // planes alone cannot take a territory
    expect(odds(['bmb', 'bmb'], ['inf'], [], [], true).win).toBe(0);
  });

  it('every planned command is legal at the start of the game', () => {
    let s = createGame(7, {}, 'world1942');
    let plan = aiPlan(s);
    for (const cmd of plan) {
      const r = apply(s, cmd);
      expect(r.ok, `${JSON.stringify(cmd)}: ${JSON.stringify(r.error)}`).toBe(true);
      s = r.state;
    }
  });

  it('plays six full rounds for all five powers without getting stuck', () => {
    for (const seed of [3, 11]) {
      let s: GameState = createGame(seed, {}, 'world1942');
      let q: Command[] = [];
      let n = 0, dice = 0;
      while (!s.winner && s.round <= 6) {
        const r = aiStep(s, q);
        expect(r, `stuck in ${s.phase}`).not.toBeNull();
        // every battle die hits exactly when it shows the unit's number or less
        for (const e of r!.events) if (e.kind === 'dice' && e.roll && /Fires$/.test(e.roll.label.k)) {
          for (const d of e.roll.dice) { expect(d.value).toBeGreaterThanOrEqual(1); expect(d.value).toBeLessThanOrEqual(6); expect(d.hit).toBe(d.value <= d.need); dice++; }
        }
        s = r!.state; q = r!.queue;
        expect(++n).toBeLessThan(5000);
      }
      expect(s.round > 6 || s.winner).toBeTruthy();
      expect(dice).toBeGreaterThan(100);
    }
  }, 120000);
});
