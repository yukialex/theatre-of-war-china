// Balance report: starting armies, then many computer-only games.
// Run with: npm run balance   (GAMES=20 ROUNDS=12 to change the sample, SCENARIO=<era id> to choose the era,
// FIRST=1 for the first game's number (games are seeded 1000 + number), OPTIONS='{"turnLimit":false}' for optional rules)
import { test } from 'vitest';
import { tm } from '../src/i18n/i18n';
import { createGame, nationalProduction } from '../src/engine/setup';
import { aiStep, AI_STATS, AI_TUNING } from '../src/ai/ai';

// LEAD=1.15: how much heavier the leading state must be before the computers league against it
if (process.env.LEAD) AI_TUNING.lead = Number(process.env.LEAD);
if (process.env.CWEIGHT) AI_TUNING.cityWeight = Number(process.env.CWEIGHT);
if (process.env.CITY) AI_TUNING.city = Number(process.env.CITY);
if (process.env.LTARGET) AI_TUNING.leaderTarget = Number(process.env.LTARGET);
import { CAPITAL, SCN, TURN_ORDER, UNITS, SIDE } from '../src/engine/rules';
import { DEFAULT_SCENARIO } from '../src/scenarios';
import { TERRITORY, landNeighbors } from '../src/engine/board';
import { wallStrength } from '../src/engine/siege';
import type { Command, GameState, Power, UnitType } from '../src/engine/types';

const value = (s: GameState, p: Power, f: (t: UnitType) => boolean = () => true) =>
  s.units.filter(u => u.owner === p && f(u.type)).reduce((a, u) => a + UNITS[u.type].cost, 0);

test('balance report', () => {
  const era = process.env.SCENARIO ?? DEFAULT_SCENARIO;
  const s0 = createGame(1, {}, era);
  // the second side's share of all production, round by round (in 1942: the Axis)
  const side = SCN.sides[1];
  console.log('START  power  income  army  land  air  sea   capital-borders-enemy');
  for (const p of TURN_ORDER) {
    const cap = CAPITAL[p];
    const enemyNext = [...landNeighbors(cap)].filter(t => s0.owner[t] && SIDE[s0.owner[t] as Power] !== SIDE[p]);
    console.log(`START  ${p}     ${nationalProduction(s0, p)}      ${value(s0, p)}   ${value(s0, p, t => UNITS[t].domain === 'land')}   ${value(s0, p, t => UNITS[t].domain === 'air')}   ${value(s0, p, t => UNITS[t].domain === 'sea')}    ${enemyNext.join(',') || '-'}`);
  }
  const games = Number(process.env.GAMES ?? 20), rounds = Number(process.env.ROUNDS ?? 12), first = Number(process.env.FIRST ?? 1);
  const options = JSON.parse(process.env.OPTIONS ?? '{}');
  const reasons: Record<string, number> = {};
  const wins: Record<string, number> = Object.fromEntries([...SCN.sides, 'none'].map(x => [x, 0]));
  const capFall: Record<string, number[]> = Object.fromEntries(Object.values(CAPITAL).map(c => [c, []]));
  const axisShare: number[][] = [];
  const perPower: Record<Power, number[][]> = Object.fromEntries(TURN_ORDER.map(p => [p, []]));
  // minor powers won over by envoys: who, by whom, in which round
  const joins = (s: GameState) => {
    const j = s.log.filter(l => l.msg.k === 'log.minorJoins' || (process.env.LEAGUES && ['log.treatyMade', 'log.leagueLeft', 'log.leagueLeftEarly'].includes(l.msg.k))).map(l => `round ${l.round}: ${tm(l.msg, 'en')}`);
    return j.length ? '; joined: ' + j.join(' ') : '';
  };
  for (let g = first; g < first + games; g++) {
    let s = createGame(1000 + g, options, era); let q: Command[] = [];
    const start = { ...s.owner };
    const fell: Record<string, number> = {};
    const share: number[] = [];
    let lastRound = 1;
    while (!s.winner && s.round <= rounds) {
      const r = aiStep(s, q); if (!r) break;
      s = r.state; q = r.queue;
      for (const c in capFall) if (fell[c] === undefined && s.owner[c] !== start[c]) fell[c] = s.round;
      if (s.round !== lastRound) {
        lastRound = s.round;
        const ax = SCN.factions.filter(f => f.side === side).map(f => f.id).reduce((a, p) => a + nationalProduction(s, p), 0);
        const all = TURN_ORDER.reduce((a, p) => a + nationalProduction(s, p), 0);
        share.push(Math.round(ax / all * 100));
        for (const p of TURN_ORDER) (perPower[p][s.round] ??= []).push(nationalProduction(s, p));
      }
    }
    const w = s.winner?.side ?? 'none';
    wins[w] = (wins[w] ?? 0) + 1;
    if (s.winner) reasons[s.winner.reason.k] = (reasons[s.winner.reason.k] ?? 0) + 1;
    for (const c in fell) capFall[c].push(fell[c]);
    axisShare.push(share);
    // walled cities each side holds at the end
    const cities: Record<string, number> = {};
    for (const t in TERRITORY) { const o = s.owner[t]; if (o && wallStrength(t) && (s.sides?.[o] ?? SIDE[o])) cities[s.sides?.[o] ?? SIDE[o]] = (cities[s.sides?.[o] ?? SIDE[o]] ?? 0) + 1; }
    console.log(`GAME ${g}: ${s.winner ? s.winner.side + ' in round ' + s.round : 'no winner'}; cities at the end: ${JSON.stringify(cities)}; ${side} share of production by round: ${share.join(' ')}; ${process.env.CITIES ? 'city owners: ' + Object.keys(TERRITORY).filter(t => wallStrength(t)).map(t => t + '=' + s.owner[t]).join(' ') + '; ' : ''}${process.env.REFORMS ? 'tech at the end: ' + TURN_ORDER.map(q => q + '=' + (s.tech[q] ?? []).join('+')).join(' ') + '; ' : ''}capitals lost: ${Object.entries(fell).map(([c, r]) => c + '@' + r).join(' ') || '-'}${joins(s)}`);
  }
  const avg = (k: number) => Math.round(axisShare.filter(a => a[k] !== undefined).reduce((a, x) => a + x[k], 0) / Math.max(1, axisShare.filter(a => a[k] !== undefined).length));
  console.log('SUMMARY wins', JSON.stringify(wins));
  console.log('SUMMARY how games ended', JSON.stringify(reasons));
  console.log('SUMMARY computer commands tried', AI_STATS.tried, 'refused by reason', JSON.stringify(AI_STATS.refused));
  console.log(`SUMMARY ${side} share of production after rounds 1,3,6,9,12:`, [0, 2, 5, 8, 11].map(avg).join('% '), '%');
  for (const p of TURN_ORDER) console.log(`SUMMARY ${p} average production at rounds 2,4,6,8,10,12: ` + [2, 4, 6, 8, 10, 12].map(r => { const a = perPower[p][r] ?? []; return a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : '-'; }).join(' '));
  console.log('SUMMARY first capital loss (rounds):', JSON.stringify(capFall));
}, 3600000);
