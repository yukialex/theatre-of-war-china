import { createGame } from '../src/engine/setup';
import { aiStep } from '../src/ai/ai';
import { nationalProduction } from '../src/engine/setup';
import { TURN_ORDER } from '../src/engine/rules';
import type { Command, GameState } from '../src/engine/types';
import { test } from 'vitest';

test('self play', () => {
  const seeds = (process.env.SEEDS ?? '1').split(',').map(Number);
  for (const seed of seeds) {
    let s: GameState = createGame(seed);
    let q: Command[] = [];
    let n = 0, lastRound = 0;
    const t0 = Date.now();
    const counts: Record<string, number> = {};
    while (!s.winner && s.round <= Number(process.env.ROUNDS ?? 15) && n < 40000) {
      const r = aiStep(s, q);
      if (!r) { console.log('STUCK', s.phase, s.turn, s.decision); break; }
      counts[r.cmd.t] = (counts[r.cmd.t] ?? 0) + 1;
      s = r.state; q = r.queue; n++;
      if (s.round !== lastRound) { lastRound = s.round; console.log(`seed ${seed} round ${s.round}: ` + TURN_ORDER.map(p => `${p} ${nationalProduction(s, p)}/${s.units.filter(u => u.owner === p).length}u`).join(' ')); }
    }
    console.log('seed', seed, 'winner', s.winner?.side ?? '-', s.winner?.reason, 'round', s.round, 'commands', n, 'ms', Date.now() - t0, JSON.stringify(counts));
    if (process.env.LOG) console.log(s.log.filter(l => l.round <= Number(process.env.LOG)).map(l => l.round + ' ' + l.power + ' ' + l.text).join('\n'));
    console.log(s.log.slice(-12).map(l => l.power + ' ' + l.text).join('\n'));
  }
}, 600000);
