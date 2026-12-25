// Computer player. It only reads the game state and proposes engine commands; every command
// is checked by the engine like a human's, so the computer cannot break the rules.
import type { Buyable, Command, GameState, Power, Tech, Unit, UnitType } from '../engine/types';
import { apply, currentPower, enemiesAt, friendlyTerritory, isNeutral, pickLosses, placementCapacity, attackersOf, defendersOf } from '../engine/game';
import { CAPITAL, LOSS_ORDER, SCN, SIDE, UNITS, attackValue, cost, defenseValue, isAir, isLand, isSea, moveValue, hasTag, useSides, stepCost, riverStops, terrainSpec, withBonus, BORDER_DEFENSE, CITY_DEFENSE, leadership } from '../engine/rules';
import { wallsLeft, wallStrength } from '../engine/siege';
import { commandOf, commanders, hasTrait, isGeneral, traitOf } from '../engine/generals';
import { nationalProduction } from '../engine/setup';
import { blockade, crossingsOf, holdsRiver, isWarship } from '../engine/blockade';
import { envoyNeed, envoyPhase, envoyTargets, favourNeeded, favourOf } from '../engine/diplomacy';
import { leagueOf, leaveCost, offersTo, standing, treatyPhase, treatyTargets } from '../engine/treaties';
import { reformCost, reformPhase, reformsOpen } from '../engine/reforms';
import { TERRITORY, ZONE, allNeighbors, borderBetween, canalNeighbors, coastOf, hasPoint, isTerritory, isZone, landNeighbors, seaNeighbors } from '../engine/board';

const enemySide = (a: Power, b: Power) => SIDE[a] !== SIDE[b];

/** commands the computer tried and the engine refused, by reason: a measure of how well it reads the rules */
export const AI_STATS: { tried: number; refused: Record<string, number> } = { tried: 0, refused: {} };

/** who must act next: the power facing a decision, otherwise the power whose turn it is */
export function actor(s: GameState): Power { return s.decision ? s.decision.by : currentPower(s); }

/**
 * Commands the computer wants to play now, in order. The list ends with the command that closes
 * the current phase, or holds a single step when dice or a decision come next. The caller runs
 * them one by one and asks again whenever the state moves on in a way the plan did not expect.
 */
export function aiPlan(s: GameState): Command[] {
  if (s.winner) return [];
  useSides(s);
  if (s.decision) return [decide(s)];
  const ctx = new Ctx(s);
  switch (s.phase) {
    // the computer keeps faith with its allies: a shared victory is its victory too
    case 'research': {
      const tr = treatyPlan(s);
      if (tr) return [tr];
      const rf = reformPlan(s);
      if (rf) return [rf];
      const e = envoyPlan(s);
      return e ? [e, { t: 'endPhase' }] : [{ t: 'endPhase' }];
    }
    case 'purchase': return ctx.finish(ctx.purchase());
    case 'combatMove': return ctx.finish(ctx.combatMove());
    case 'combat': return [ctx.combatStep()];
    case 'nonCombatMove': return ctx.finish(ctx.nonCombatMove());
    case 'place': return ctx.finish(ctx.placement());
    default: return [];
  }
}

/**
 * A reform, if one is worth it: income counts eight turns of it; a unit's better values count twice for each
 * such unit the state has; better envoys four for each minor power it can court. It buys the best value for
 * its price, if that is worth most of the price and leaves most of the treasury for troops.
 */
export function reformPlan(s: GameState): Command | null {
  if (!SCN.reforms || !reformPhase(s)) return null;
  const p = currentPower(s);
  if (!standing(s, p)) return null;
  let best: { id: string; v: number } | null = null;
  for (const id of reformsOpen(s, p)) {
    const r = SCN.reforms[id], price = reformCost(id, p);
    if (price > s.ipc[p] * 0.6) continue;
    const e = SCN.techEffects?.[id];
    let value = 8 * (r.income ?? 0) + 4 * (r.envoy ?? 0) * envoyTargets(s, p).length;
    if (e) value += 2 * ((e.attack ?? 0) + (e.defense ?? 0) + (e.move ?? 0)) * s.units.filter(u => u.owner === p && u.type === e.unit).length;
    if (value >= 0.8 * price && (!best || value / price > best.v)) best = { id, v: value / price };
  }
  return best ? { t: 'reform', id: best.id } : null;
}

/** knobs for balance runs: how much heavier than any other the leading state must be before the others league against it */
export const AI_TUNING = { lead: 1.25, city: 6, leaderTarget: 1.5, cityWeight: 3 };
/** a great state's weight in the balance of power: its income and three for each walled city it holds */
export function weight(s: GameState, p: Power): number {
  let cities = 0;
  for (const t in TERRITORY) if (s.owner[t] === p && wallStrength(t)) cities++;
  return nationalProduction(s, p) + AI_TUNING.cityWeight * cities;
}
/** the state that leads the balance of power, if it clearly does: AI_TUNING.lead times as heavy as any other */
export function leaderOf(s: GameState): Power | null {
  const w = Object.keys(CAPITAL).filter(q => standing(s, q)).map(q => ({ q, v: weight(s, q) })).sort((x, y) => y.v - x.v);
  return w.length > 1 && w[0].v >= AI_TUNING.lead * w[1].v ? w[0].q : null;
}
function borders(s: GameState, a: Power, b: Power): boolean {
  for (const t in TERRITORY) if (s.owner[t] === a && [...landNeighbors(t)].some(n => s.owner[n] === b)) return true;
  return false;
}
/**
 * The computer's treaties keep the balance of power (合縱): it joins with others against the state that
 * leads, never with the leader itself; it accepts any offer that does not strengthen the leader, and leaves
 * a league once the leader is in it and leaving is free. The leader itself is never offered or accepts.
 */
export function treatyPlan(s: GameState): Command | null {
  if (!SCN.treaties || !treatyPhase(s)) return null;
  const p = currentPower(s);
  if (!standing(s, p)) return null;
  const leader = leaderOf(s);
  for (const from of offersTo(s, p)) {
    const ok = p !== leader && from !== leader && !leagueOf(s, from).includes(leader ?? '') && treatyTargets({ ...s, offers: [] }, from).includes(p);
    return { t: 'answerTreaty', from, accept: ok };
  }
  const mine = leagueOf(s, p);
  if (mine.length && leader && leader !== p && mine.includes(leader) && !leaveCost(s, p) && !Object.values(s.purchases).some(n => n)) return { t: 'leaveLeague' };
  if (s.offerDone || !leader || leader === p) return null;
  let best: { q: Power; v: number } | null = null;
  for (const q of treatyTargets(s, p)) {
    if (q === leader) continue;
    const front = borders(s, q, leader), near = borders(s, p, leader);
    if (!front && !near) continue;
    const v = (front ? 2 : 0) + (borders(s, p, q) ? 1 : 0) + weight(s, q) / 20;
    if (!best || v > best.v) best = { q, v };
  }
  return best ? { t: 'offerTreaty', to: best.q } : null;
}

/**
 * An envoy, if one is worth it: the minor power whose land and troops are worth most for the gold its
 * remaining favour is expected to cost. Spends a share of the treasury that grows with the bargain.
 */
export function envoyPlan(s: GameState): Command | null {
  const d = SCN.diplomacy;
  if (!d || !envoyPhase(s)) return null;
  const p = currentPower(s);
  const best = bestSuitor(s, p);
  if (!best) return null;
  const dice = Math.max(s.ipc[p] >= 2 * d.dieCost ? 1 : 0, Math.min(best.dice, Math.floor(s.ipc[p] * Math.min(0.6, best.score * 0.6) / d.dieCost)));
  return dice >= 1 ? { t: 'envoy', minor: best.minor, dice } : null;
}
/** the minor power most worth courting, if any is worth it */
function bestSuitor(s: GameState, p: Power): { minor: Power; dice: number; score: number } | null {
  const d = SCN.diplomacy;
  if (!d) return null;
  let best: { minor: Power; dice: number; score: number } | null = null;
  for (const o of envoyTargets(s, p)) {
    const need = envoyNeed(o, p, s.tech[p]);
    if (need <= 0) continue;
    const dice = (favourNeeded(o) - favourOf(s, o, p)) / (need / 6);
    // income, walled cities (which may decide the war) and a share of the troops
    const value = Object.keys(s.owner).filter(t => s.owner[t] === o).reduce((a, t) => a + TERRITORY[t].ipc + (wallStrength(t) ? 5 : 0), 0)
      + s.units.filter(u => u.owner === o).reduce((a, u) => a + UNITS[u.type].cost, 0) / 4;
    const score = value / (dice * d.dieCost);
    if (!best || score > best.score) best = { minor: o, dice: Math.ceil(dice), score };
  }
  return best && best.score >= 0.25 ? best : null;
}
/** what taking a territory is worth to p beyond its income: a capital its owner's treasury and some
 * turns of its income, and a capture that wins the war more than any army */
export function capturePrize(w: GameState, p: Power, t: string): number {
  const o = w.owner[t];
  if (!o) return 0;
  const owner = { ...w.owner, [t]: p };
  const won = SCN.victory({ ...w, owner }, false, q => nationalProduction({ owner }, q));
  if (won && won.side === SIDE[p]) return 10000;
  return t === CAPITAL[o] ? (w.ipc[o] ?? 0) + 4 * nationalProduction(w, o) : 0;
}
/** minor powers the faction is winning over, or means to: it does not attack them */
export function courted(s: GameState, p: Power): Set<Power> {
  const out = new Set(Object.keys(s.favour ?? {}).filter(o => favourOf(s, o, p) > 0));
  const b = bestSuitor(s, p);
  if (b) out.add(b.minor);
  return out;
}

// ---------- battle estimates ----------
let seed = 12345;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const sortLoss = (a: UnitType[]) => [...a].sort((x, y) => LOSS_ORDER.indexOf(x) - LOSS_ORDER.indexOf(y));

/** losses come off cheapest first, but on land the last land unit goes last so it can still take the territory */
function removeHits(a: UnitType[], h: number, land: boolean): UnitType[] {
  a = [...a];
  for (let i = 0; i < h && a.length; i++) {
    const idx = land && a.length > 1 && isLand(a[0]) && a.filter(isLand).length === 1 ? 1 : 0;
    a.splice(idx, 1);
  }
  return a;
}
/** hit numbers with the general's lift: the weakest `n` fighting units (not generals) get +1 */
function led(vals: number[], types: UnitType[], n: number): number[] {
  if (!n) return vals;
  const order = vals.map((_, i) => i).filter(i => vals[i] > 0 && !hasTag(types[i], 'general')).sort((x, y) => vals[x] - vals[y]).slice(0, n);
  const out = [...vals];
  for (const i of order) out[i] = Math.max(out[i], Math.min(out[i] + 1, 5));
  return out;
}
/** the ground of a land battle, as the odds see it */
export interface Field { defense: number; border: number; cavalry: number; chariot?: number; chariotAtt?: number }
const OPEN: Field = { defense: 0, border: 0, cavalry: 0 };
/**
 * The ground at `at` for an attack by these units: the terrain's bonus (and a walled city's, in eras
 * without siege rules: with them the walls count separately), the first-round bonus if every land
 * attacker crosses a river or pass (`from` gives where each comes from, null for a landing), and
 * the cavalry penalty unless a cavalry commander leads, and the chariot penalty (both sides' chariots).
 */
export function fieldOf(at: string, att: Unit[], from: (u: Unit) => string | null): Field {
  if (!isTerritory(at)) return OPEN;
  const t = terrainSpec(at);
  const landers = att.filter(u => isLand(u.type));
  let border = 0;
  if (landers.length && !hasTrait(landers, 'strategist')) border = Math.min(...landers.map(u => {
    const f = from(u), x = f ? borderBetween(f, at) : undefined;
    return !x ? 0 : x.kind === 'pass' ? BORDER_DEFENSE.pass : x.ford ? 0 : BORDER_DEFENSE.river;
  }));
  const city = !wallStrength(at) && hasPoint(at, 'city') ? CITY_DEFENSE : 0;
  return { defense: t.defense + city, border, cavalry: hasTrait(att, 'cavalry') ? 0 : t.cavalry ?? 0, chariot: t.chariot ?? 0, chariotAtt: hasTrait(att, 'cavalry') ? 0 : t.chariot ?? 0 };
}

/**
 * How many units each side's best general lifts by one (twice the leadership left after traits), and the
 * points of wall the attacker's siege experts knock down each round. On land the generals are those among
 * the pieces; at sea, the naval commanders aboard or on the shore now.
 */
function leads(s: GameState, at: string, attacker: Power, att: Unit[], def: Unit[], land: boolean): { a: number; d: number; bash: number } {
  if (!land) {
    const b = { at, attacker, kind: 'sea' as const };
    const ca = commanders(s, b, 'attacker'), cd = commanders(s, b, 'defender');
    return { a: 2 * commandOf(ca, cd, 'attacker', false).lead, d: 2 * commandOf(cd, ca, 'defender', false).lead, bash: 0 };
  }
  const ga = att.filter(isGeneral), gd = def.filter(isGeneral);
  return { a: 2 * commandOf(ga, gd, 'attacker', true).lead, d: 2 * commandOf(gd, ga, 'defender', true).lead, bash: ga.filter(g => traitOf(g) === 'siege').length };
}

/**
 * chance that the attack wins (and, on land, that a land unit survives to take the territory);
 * `walls` is the points of wall left at a walled city: they soak up hits and lift defenders by one;
 * `leadA` and `leadD` are how many units each side's best general lifts by one (twice the leadership);
 * `bashA` is points of wall knocked down each round besides the siege engines' (siege experts);
 * `field` is the ground: the defenders' terrain bonus, their first-round river or pass bonus, the
 * change to attacking cavalry and to chariots on either side
 */
export function odds(att: UnitType[], def: UnitType[], ta: Tech[], td: Tech[], land: boolean, trials = 160, walls = 0, leadA = 0, leadD = 0, bashA = 0, field: Field = OPEN): { win: number; left: number; lost: number } {
  const aa = land && def.includes('aa');
  def = def.filter(t => t !== 'aa');
  if (!def.length) return { win: att.some(t => !land || isLand(t)) ? 1 : 0, left: att.length, lost: 0 };
  if (!att.length) return { win: 0, left: 0, lost: 0 };
  let wins = 0, left = 0, lost = 0;
  const full = att.reduce((x, t) => x + UNITS[t].cost, 0);
  const bash = SCN.siege?.engineTech && (ta ?? []).includes(SCN.siege.engineTech) ? 2 : 1; // a minor power has no research list
  for (let i = 0; i < trials; i++) {
    let a = sortLoss(att), d = sortLoss(def), w = walls;
    if (aa) a = a.filter(t => !isAir(t) || rnd() * 6 >= 1);
    for (let r = 0; r < 80 && a.length && d.length; r++) {
      let ah = 0, dh = 0;
      if (w > 0) w -= bash * a.filter(t => hasTag(t, 'siege')).length + bashA;
      for (const v of led(a.map(t => withBonus(attackValue(t, ta), !land ? 0 : (hasTag(t, 'cavalry') ? field.cavalry : 0) + (hasTag(t, 'chariot') ? field.chariotAtt ?? field.chariot ?? 0 : 0))), a, leadA)) if (rnd() * 6 < v) ah++;
      if (w > 0) { const held = Math.min(ah, w); ah -= held; w -= held; }
      const up = (w > 0 ? 1 : 0) + (land ? field.defense + (r === 0 ? field.border : 0) : 0);
      for (const v of led(d.map(t => withBonus(defenseValue(t, td), isLand(t) ? up + (land && hasTag(t, 'chariot') ? field.chariot ?? 0 : 0) : 0)), d, leadD)) if (rnd() * 6 < v) dh++;
      d = d.slice(ah);
      a = removeHits(a, dh, land);
    }
    const won = !d.length && a.some(t => !land || isLand(t));
    if (won) { wins++; left += a.length; }
    lost += full - a.reduce((x, t) => x + UNITS[t].cost, 0);
  }
  return { win: wins / trials, left: wins ? left / wins : 0, lost: lost / trials };
}

// ---------- decisions in battle ----------
function decide(s: GameState): Command {
  const d = s.decision!;
  if (d.kind === 'casualties' || d.kind === 'aaCasualties') {
    const units = s.units.filter(u => d.eligible.includes(u.id));
    const b = s.battles.find(x => x.id === d.battle);
    let pick = pickLosses(units, d.count);
    if (b && b.kind === 'land' && d.by === b.attacker && d.count < units.length) {
      // attacker keeps a land unit alive if it can, so the territory can still be taken
      const land = units.filter(u => isLand(u.type));
      if (land.length && pick.filter(u => isLand(u.type)).length === land.length) {
        const keep = land.sort((x, y) => LOSS_ORDER.indexOf(y.type) - LOSS_ORDER.indexOf(x.type))[0];
        const others = units.filter(u => u !== keep);
        pick = pickLosses(others, d.count);
      }
    }
    return { t: 'casualties', units: pick.map(u => u.id) };
  }
  if (d.kind === 'subWithdraw') return { t: 'subWithdraw', to: null };
  const b = s.battles.find(x => x.id === d.battle)!;
  const att = attackersOf(s, b), def = defendersOf(s, b);
  const l = leads(s, b.at, b.attacker, att, def, b.kind === 'land');
  const f = b.kind === 'land' ? { ...fieldOf(b.at, att, () => null), border: 0 } : OPEN;
  const o = odds(att.map(u => u.type), def.map(u => u.type), s.tech[b.attacker], techOf(s, def), b.kind === 'land', 160, b.kind === 'land' ? wallsLeft(s, b.at) : 0, l.a, l.d, l.bash, f);
  return { t: 'retreat', to: o.win < 0.3 && d.options.length ? d.options[0] : null };
}
const techOf = (s: GameState, us: Unit[]) => (us[0] ? s.tech[us[0].owner] : []);

// ---------- planning a phase ----------
class Ctx {
  s: GameState; p: Power; w: GameState; out: Command[] = [];
  constructor(s: GameState) { this.s = s; this.p = currentPower(s); this.w = s; seed = (s.rng ^ (s.round * 7919 + s.turn * 131)) | 0; }

  /** try a command on the working copy; keep it if the engine accepts it */
  try(cmd: Command): boolean {
    const r = apply(this.w, cmd);
    AI_STATS.tried++;
    if (!r.ok) { const k = r.error?.k ?? '?'; AI_STATS.refused[k] = (AI_STATS.refused[k] ?? 0) + 1; return false; }
    this.w = r.state; this.out.push(cmd); return true;
  }
  finish(_: void): Command[] { this.out.push({ t: 'endPhase' }); return this.out; }
  mine(w = this.w) { return w.units.filter(u => u.owner === this.p); }

  // distance from every friendly territory to the nearest enemy territory: one per land border,
  // and a sea crossing from an enemy coast counts as 3 plus the zones sailed
  frontDist(w = this.w): Record<string, number> {
    const dist: Record<string, number> = {};
    const buckets: string[][] = [];
    const push = (t: string, d: number) => { if (dist[t] !== undefined && dist[t] <= d) return; dist[t] = d; (buckets[d] ??= []).push(t); };
    for (const t in TERRITORY) {
      const o = w.owner[t];
      if (!o || !enemySide(o, this.p)) continue;
      push(t, 0);
      for (const z of coastOf(t)) {
        const sd = spaceDistSea(z, 4);
        for (const x in sd) for (const c of coastOf(x)) if (friendlyTerritory(w, c, this.p)) push(c, 3 + sd[x]);
      }
    }
    // a river held by enemy warships is no way to the front
    const cross = crossable(w, this.p, true);
    for (let d = 0; d < buckets.length; d++) for (const a of buckets[d] ?? []) {
      if (dist[a] !== d) continue;
      for (const b of landNeighbors(a)) if (friendlyTerritory(w, b, this.p) && (d > 0 || cross(b, a))) push(b, d + 1);
    }
    return dist;
  }
  /** stretches of river that enemy warships hold against a crossing from own land into enemy land,
   * each with the worth of the best prize across it */
  riverGoals(w = this.w): Map<string, number> {
    const out = new Map<string, number>();
    for (const z of new Set(Object.values(SCN.blockades ?? {}))) {
      if (!holdsRiver(w, z, this.p)) continue;
      let best = 0;
      for (const [a, b] of crossingsOf(z)) for (const [x, y] of [[a, b], [b, a]]) {
        const o = w.owner[y];
        if (!friendlyTerritory(w, x, this.p) || !o || !enemySide(o, this.p)) continue;
        best = Math.max(best, TERRITORY[y].ipc + 1 + (y === CAPITAL[o] ? 30 : 0) + (w.ic[y] ? 4 : 0));
      }
      if (best) out.set(z, best);
    }
    return out;
  }
  capturePrize(t: string, w = this.w): number { return capturePrize(w, this.p, t); }
  /** own warships' strength on a stretch, and what it should be against enemy warships within two stretches */
  fleetAt(z: string, w = this.w): number {
    return w.units.filter(u => u.at === z && u.owner === this.p && isWarship(u.type)).reduce((a, u) => a + attackValue(u.type, w.tech[this.p]), 0);
  }
  fleetWanted(z: string, w = this.w): number {
    const near = spaceDistSea(z, 2);
    const foe = w.units.filter(u => near[u.at] !== undefined && isWarship(u.type) && enemySide(u.owner, this.p)).reduce((a, u) => a + attackValue(u.type, w.tech[u.owner]), 0);
    return Math.max(2, foe * 1.3 + 1);
  }
  /** stretches of river that guard a crossing between own land and enemy land */
  stations(w = this.w): Set<string> {
    const out = new Set<string>();
    for (const z of new Set(Object.values(SCN.blockades ?? {}))) for (const [a, b] of crossingsOf(z)) for (const [x, y] of [[a, b], [b, a]]) {
      const o = w.owner[y];
      if (friendlyTerritory(w, x, this.p) && o && enemySide(o, this.p)) out.add(z);
    }
    return out;
  }
  /** whether an enemy land unit is within `steps` land steps of t, not counting rivers held against it */
  reaches(w: GameState, u: Unit, t: string, steps: number): boolean {
    if (!isTerritory(u.at)) return false;
    const ok = (a: string, b: string) => landNeighbors(a).has(b) && !riverShut(w, u.owner, a, b);
    if (ok(u.at, t)) return true;
    return steps > 1 && [...landNeighbors(u.at)].some(a => a !== t && ok(u.at, a) && ok(a, t));
  }
  /** enemy pieces that could attack a territory on their next turn */
  threatUnits(t: string, w = this.w): UnitType[] {
    const out: UnitType[] = [];
    const air = spaceDist(t, 6);
    for (const u of w.units) {
      if (!enemySide(u.owner, this.p) || u.onTransport) continue;
      const mv = moveValue(u.type, w.tech[u.owner]);
      if ((u.type === 'inf' && this.reaches(w, u, t, 1)) || (u.type === 'arm' && this.reaches(w, u, t, 2)) || (isAir(u.type) && (air[u.at] ?? 99) <= mv - 1)) out.push(u.type);
    }
    // landings from the sea: enemy transports within two zones of this coast
    const near = new Set<string>();
    for (const z of coastOf(t)) for (const x of Object.keys(spaceDistSea(z, 2))) near.add(x);
    for (const tr of w.units) {
      if (tr.type !== 'tr' || !enemySide(tr.owner, this.p) || !near.has(tr.at)) continue;
      const cargo = w.units.filter(u => u.onTransport === tr.id).map(u => u.type);
      if (cargo.length) { out.push(...cargo); continue; }
      // an empty transport can pick up 2 infantry or 1 armor from a coast beside it
      const ashore = [...coastOf(tr.at)].flatMap(c => w.units.filter(u => u.at === c && u.owner === tr.owner && (u.type === 'inf' || u.type === 'arm')).map(u => u.type));
      if (ashore.filter(t => t === 'inf').length >= 2) out.push('inf', 'inf');
      else if (ashore.includes('arm')) out.push('arm');
      else if (ashore.length) out.push('inf');
    }
    return out;
  }
  /** chance the enemy takes the territory next turn if these pieces defend it */
  danger(t: string, w = this.w, without = new Set<number>()): number {
    const th = this.threatUnits(t, w);
    if (!th.some(isLand)) return 0;
    const mine = w.units.filter(u => u.at === t && !enemySide(u.owner, this.p) && !without.has(u.id) && !u.onTransport);
    const foe = w.units.find(u => enemySide(u.owner, this.p))?.owner;
    // own walls and generals count for the defence
    return odds(th, mine.map(u => u.type), foe ? w.tech[foe] ?? [] : [], w.tech[this.p], true, 80, wallsLeft(w, t), 0, 2 * commandOf(mine.filter(isGeneral), [], 'defender', true).lead, 0, fieldOf(t, [], () => null)).win;
  }
  /** the capital's defenders that must stay home: the fewest, strongest first, that keep the risk low */
  /** defenders that stay home: at the capital, and (with a looser limit) at every other own factory */
  capitalGuard(limit = 0.12): Set<number> {
    const out = new Set<number>();
    for (const t of Object.keys(this.w.ic)) {
      if (this.w.owner[t] !== this.p) continue;
      const cap = t === CAPITAL[this.p];
      for (const id of this.guardOf(t, cap ? limit : Math.max(limit, 0.3), cap)) out.add(id);
    }
    return out;
  }
  guardOf(cap: string, limit: number, capital: boolean): Set<number> {
    const w = this.w;
    const here = w.units.filter(u => u.at === cap && u.owner === this.p && !u.onTransport && u.type !== 'aa')
      .sort((a, b) => defenseValue(b.type, w.tech[this.p]) - defenseValue(a.type, w.tech[this.p]) || UNITS[a.type].cost - UNITS[b.type].cost);
    const th = this.threatUnits(cap);
    if (!th.some(isLand)) return new Set(here.slice(0, this.transportsNear(cap) ? Math.min(capital ? 2 : 1, here.length) : 0).map(u => u.id));
    const others = w.units.filter(u => u.at === cap && (u.owner !== this.p || u.type === 'aa') && !enemySide(u.owner, this.p)).map(u => u.type);
    const foe = w.units.find(u => enemySide(u.owner, this.p))?.owner;
    // binary search on how many to keep
    let lo = 0, hi = here.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const r = odds(th, [...others, ...here.slice(0, mid).map(u => u.type)], foe ? w.tech[foe] ?? [] : [], w.tech[this.p], true, 100, wallsLeft(w, cap), 0, 0, 0, fieldOf(cap, [], () => null)).win;
      if (r <= limit) hi = mid; else lo = mid + 1;
    }
    // never leave the capital with fewer than two defenders while enemy transports are in reach
    const keep = Math.min(here.length, Math.max(lo, this.transportsNear(cap) ? (capital ? 2 : 1) : 0));
    return new Set(here.slice(0, keep).map(u => u.id));
  }
  transportsNear(t: string, w = this.w): boolean {
    const near = new Set<string>();
    for (const z of coastOf(t)) for (const x of Object.keys(spaceDistSea(z, 3))) near.add(x);
    return w.units.some(u => u.type === 'tr' && enemySide(u.owner, this.p) && near.has(u.at));
  }
  /** rough attack strength the enemy could bring against a territory next turn */
  threat(t: string, w = this.w): number {
    let sum = 0;
    const air = spaceDist(t, 6);
    for (const u of w.units) {
      if (!enemySide(u.owner, this.p) || u.onTransport) continue;
      const tech = w.tech[u.owner];
      if (u.type === 'inf' && this.reaches(w, u, t, 1)) sum += attackValue('inf', tech);
      else if (u.type === 'arm' && this.reaches(w, u, t, 2)) sum += attackValue('arm', tech);
      else if (isAir(u.type) && (air[u.at] ?? 99) <= moveValue(u.type, tech) - 1) sum += attackValue(u.type, tech);
    }
    return sum;
  }
  defense(t: string, w = this.w, without = new Set<number>()): number {
    return w.units.filter(u => u.at === t && !enemySide(u.owner, this.p) && !without.has(u.id) && !u.onTransport).reduce((a, u) => a + defenseValue(u.type, w.tech[u.owner]), 0);
  }

  // ----- purchase -----
  purchase() {
    const s = this.w, p = this.p, tech = s.tech[p];
    const cap = CAPITAL[p];
    if (s.owner[cap] !== p) return;
    let money = s.ipc[p];
    let slots = Object.keys(s.ic).reduce((a, t) => a + Math.min(99, placementCapacity(s, p, t)), 0);
    const buy = (t: UnitType) => { if (!UNITS[t] || UNITS[t].buyable === false || slots <= 0 || cost(t, tech) > money) return false; if (!this.try({ t: 'buy', type: t, count: 1 })) return false; money -= cost(t, tech); slots--; return true; };
    const threatened = this.danger(cap) > 0.15;
    // transports for powers whose armies must cross the sea
    const fd = this.frontDist();
    const coastalIcs = Object.keys(s.ic).filter(t => s.owner[t] === p && coastOf(t).size);
    const stranded = this.mine().filter(u => isLand(u.type) && u.type !== 'aa' && isTerritory(u.at) && coastOf(u.at).size && (fd[u.at] ?? 99) > 3).length;
    const transports = this.mine().filter(u => u.type === 'tr').length;
    const want = threatened ? 0 : Math.min(SCN.ai?.navalPowers?.includes(p) ? 8 : 5, Math.ceil(stranded / 2) + (coastalIcs.some(t => (fd[t] ?? 99) > 3) ? 1 : 0)) - transports;
    for (let i = 0; i < Math.min(3, want); i++) if (money >= 20) buy('tr');
    // a navy when enemy ships threaten the sea lanes by the home factories
    if (!threatened && coastalIcs.length) {
      const zones = new Set(coastalIcs.flatMap(t => [...coastOf(t)]));
      let enemyNavy = 0, ownNavy = 0;
      for (const u of s.units) {
        if (!isSea(u.type) && u.type !== 'ftr') continue;
        const near = [...zones].some(z => u.at === z || seaNeighbors(z).has(u.at));
        if (!near) continue;
        if (enemySide(u.owner, p)) enemyNavy += attackValue(u.type, s.tech[u.owner]); else if (isSea(u.type)) ownNavy += defenseValue(u.type, s.tech[u.owner]);
      }
      // the cheapest fighting ship, where the era has no submarines
      const light = UNITS.sub ? 'sub' : Object.keys(UNITS).filter(t => isSea(t) && t !== 'tr' && UNITS[t].attack > 0).sort((a, b) => UNITS[a].cost - UNITS[b].cost)[0];
      if (enemyNavy > ownNavy && money >= 30 && (fd[coastalIcs[0]] ?? 99) > 2) buy(enemyNavy > 8 ? 'bb' : light);
    }
    // warships to win a stretch of river the enemy holds against a crossing, built at a yard beside it
    // and warships to keep the stretches that guard own land, against the enemy's warships in reach
    const rivers = this.riverGoals();
    {
      let need = 0;
      const yardNear = (z: string) => { const near = spaceDistSea(z, 2); return coastalIcs.some(t => [...coastOf(t)].some(c => near[c] !== undefined)); };
      const strength = (z: string, mine: boolean, d: number) => {
        const near = spaceDistSea(z, d);
        return s.units.filter(u => isWarship(u.type) && near[u.at] !== undefined && (mine ? u.owner === p : enemySide(u.owner, p)))
          .reduce((a, u) => a + (mine ? attackValue(u.type, tech) + defenseValue(u.type, tech) : 2 * attackValue(u.type, s.tech[u.owner])) / 2, 0);
      };
      if (!threatened) for (const z of rivers.keys()) if (yardNear(z)) need = Math.max(need, strength(z, false, 0) * 1.5 + 2 - strength(z, true, 2));
      for (const z of this.stations()) if (yardNear(z)) need = Math.max(need, strength(z, false, 2) * 1.3 + 1 - strength(z, true, 1));
      for (let i = 0; i < 3 && need > 0; i++) {
        const t: UnitType = need > 2 && money >= cost('bb', tech) + 12 ? 'bb' : 'mc';
        if (!UNITS[t] || !buy(t)) break;
        need -= attackValue(t, tech);
      }
    }
    const ftrs = this.mine().filter(u => u.type === 'ftr').length;
    if (!threatened && money >= 27 && ftrs < 10) buy('ftr');
    // a couple of siege engines, in eras with walled cities, for armies not on the defensive
    if (UNITS.siege && !threatened) {
      const engines = this.mine().filter(u => u.type === 'siege').length;
      if (engines < 2 && money >= 20) buy('siege');
    }
    // the rest in land units: about two infantry for each armor
    let inf = 0, arm = 0;
    for (let guard = 0; guard < 60 && money >= cost('inf', tech) && slots > 0; guard++) {
      // a threatened capital gets the best defenders the era has (crossbowmen), otherwise infantry
      const t: UnitType = !threatened && arm < inf && money >= cost('arm', tech) ? 'arm' : threatened && UNITS.bow && inf % 2 && money >= cost('bow', tech) ? 'bow' : 'inf';
      if (!buy(t)) break;
      if (t === 'inf') inf++; else arm++;
    }
  }

  // ----- combat movement -----
  combatMove() {
    const s = this.w, p = this.p;
    if (s.options.restrictedAttack && p === SCN.restrictedAttacker && s.round === 1) return;
    const used = new Set<number>();
    const tech = s.tech[p];
    // units each home territory should keep against the next enemy turn
    const cap = CAPITAL[p];
    const guard = this.capitalGuard();
    const canLeave = (u: Unit) => !guard.has(u.id);
    void cap;

    type Target = { at: string; value: number; land: boolean };
    const targets: Target[] = [];
    const wooed = courted(s, p);
    const goals = this.riverGoals();
    // among warring states, the one ahead is everyone's enemy first, and walled cities decide the war
    const leader = SCN.treaties ? leaderOf(s) : null;
    for (const t in TERRITORY) {
      const o = s.owner[t];
      if (!o || !enemySide(o, p) || wooed.has(o)) continue; // not a minor power it is courting
      let v = TERRITORY[t].ipc + (t === CAPITAL[o] ? 30 : 0) + (s.ic[t] ? 4 : 0) + (SCN.treaties && wallStrength(t) ? AI_TUNING.city : 0);
      if (leader && o === leader && p !== leader) v *= AI_TUNING.leaderTarget;
      targets.push({ at: t, value: v + 1, land: true });
    }
    for (const z in ZONE) {
      const e = enemiesAt(s, z, p);
      // a stretch of river held against a crossing is worth what lies across it, and is fought first
      if (e.length) targets.push({ at: z, value: e.reduce((a, u) => a + UNITS[u.type].cost, 0) / 6 + (goals.get(z) ?? 0) * 1.1, land: false });
    }
    targets.sort((a, b) => b.value - a.value);

    const air = this.mine().filter(u => isAir(u.type) && u.moved === 0);
    const airDist = new Map(air.map(u => [u.id, spaceDist(u.at, moveValue(u.type, tech), x => !(isNeutral(s, x)))]));

    for (const tg of targets) {
      const defenders = enemiesAt(s, tg.at, p).filter(u => u.type !== 'aa' && !u.onTransport);
      const hasAA = enemiesAt(s, tg.at, p).some(u => u.type === 'aa');
      const defTypes: UnitType[] = [...defenders.map(u => u.type), ...(hasAA ? ['aa' as UnitType] : [])];
      const prize = (tg.land ? TERRITORY[tg.at].ipc * 3 + tg.value + this.capturePrize(tg.at) : (goals.get(tg.at) ?? 0) * 2) + defenders.reduce((a, u) => a + UNITS[u.type].cost, 0);
      const defTech = defenders[0] ? s.tech[defenders[0].owner] ?? [] : [];
      const walls = tg.land ? wallsLeft(s, tg.at) : 0;
      const lead = () => leads(s, tg.at, p, chosen.flatMap(o => o.units), defenders, tg.land);
      // where each unit attacks from (null: a landing), for river and pass bonuses
      type Option = { units: Unit[]; cmds: Command[]; strength: number; from?: string | null };
      const opts: Option[] = [];
      if (tg.land) {
        for (const u of this.mine()) {
          if (used.has(u.id) || !isLand(u.type) || u.type === 'aa' || u.moved || u.cargoDone || u.onTransport || !isTerritory(u.at) || !canLeave(u)) continue;
          // one step, or two through own land, within the unit's movement over this terrain
          const path = landReach(u.at, moveValue(u.type, tech) - u.moved, true, x => x === tg.at || (friendlyTerritory(s, x, p) && !enemiesAt(s, x, p).length), crossable(this.w, p, true)).get(tg.at);
          if (path && path.length <= 2) opts.push({ units: [u], cmds: [{ t: 'move', units: [u.id], path }], strength: attackValue(u.type, tech), from: path.length > 1 ? path[0] : u.at });
        }
        // amphibious: a transport loads on one coast and lands its troops here
        if (coastOf(tg.at).size) for (const tr of this.mine().filter(u => u.type === 'tr' && !used.has(u.id) && !u.done && u.moved === 0)) {
          const route = seaRoute(s, p, tr.at, new Set(coastOf(tg.at)), moveValue('tr', tech));
          if (!route) continue;
          const aboard = s.units.filter(u => u.onTransport === tr.id && u.owner === p);
          const load: Unit[] = [];
          if (!aboard.length) {
            const ashore = this.mine().filter(u => !used.has(u.id) && isTerritory(u.at) && coastOf(u.at).has(tr.at) && !u.moved && !u.cargoDone && (u.type === 'inf' || u.type === 'arm') && canLeave(u));
            const infs = ashore.filter(u => u.type === 'inf'), arms = ashore.filter(u => u.type === 'arm');
            if (infs.length >= 2) load.push(infs[0], infs[1]); else if (arms.length) load.push(arms[0]); else if (infs.length) load.push(infs[0]);
          }
          const cargo = [...aboard, ...load];
          if (!cargo.length || cargo.some(u => u.type === 'aa')) continue;
          const cmds: Command[] = [];
          if (load.length) cmds.push({ t: 'load', units: load.map(u => u.id), transport: tr.id });
          if (route.length) cmds.push({ t: 'move', units: [tr.id], path: route });
          cmds.push({ t: 'unload', units: cargo.map(u => u.id), to: tg.at });
          opts.push({ units: [tr, ...load, ...aboard], cmds, strength: cargo.reduce((a, u) => a + attackValue(u.type, tech), 0), from: null });
        }
      } else {
        for (const u of this.mine()) {
          if (used.has(u.id) || !isSea(u.type) || u.type === 'tr' || u.moved || !isZone(u.at)) continue;
          const route = seaRoute(s, p, u.at, new Set([tg.at]), moveValue(u.type, tech), true);
          if (route) opts.push({ units: [u], cmds: [{ t: 'move', units: [u.id], path: route }], strength: attackValue(u.type, tech) });
        }
      }
      if (!defenders.length && !tg.land) continue;
      for (const u of air) {
        if (used.has(u.id) || !defenders.length || u.onCarrier && s.units.some(c => c.id === u.onCarrier && c.moved)) continue;
        const d = airDist.get(u.id)!;
        if ((d[tg.at] ?? 99) > moveValue(u.type, tech) - 1) continue;
        const path = pathTo(u.at, tg.at, moveValue(u.type, tech), x => !isNeutral(s, x) && (x === tg.at || !s.units.some(a => a.at === x && a.type === 'aa' && enemySide(a.owner, p))));
        if (path) opts.push({ units: [u], cmds: [{ t: 'move', units: [u.id], path }], strength: attackValue(u.type, tech) });
      }
      if (!opts.length) continue;
      // weakest pieces first for an empty territory, otherwise the strongest blend
      const chosen: Option[] = [];
      if (!defenders.length) {
        // a general never goes alone: he is worth far more than his cost of nothing
        const worth = (o: Option) => o.units.reduce((x, u) => x + (isGeneral(u) ? 50 : UNITS[u.type].cost), 0);
        const cheapest = opts.filter(o => (o.units.some(u => isLand(u.type)) || o.cmds.some(c => c.t === 'unload')) && !o.units.every(isGeneral))
          .sort((a, b) => worth(a) - worth(b))[0];
        if (cheapest) chosen.push(cheapest);
      } else {
        const ordered = [...opts].sort((a, b) => b.strength - a.strength);
        const types = () => chosen.flatMap(o => o.units.filter(u => u.type !== 'tr').map(u => u.type));
        const field = () => {
          const origin = new Map(chosen.flatMap(o => o.units.map(u => [u.id, o.from ?? null] as const)));
          return tg.land ? fieldOf(tg.at, chosen.flatMap(o => o.units), u => origin.get(u.id) ?? null) : OPEN;
        };
        const chance = (trials: number) => { const l = lead(); return odds(types(), defTypes, tech, defTech, tg.land, trials, walls, l.a, l.d, l.bash, field()); };
        let o = { win: 0, left: 0, lost: 0 };
        for (const op of ordered) {
          // a unit may be in a landing and a march both: it goes in one
          if (op.units.some(u => chosen.some(c => c.units.some(x => x.id === u.id)))) continue;
          chosen.push(op);
          o = chance(120);
          if (o.win >= 0.9) break;
        }
        const need = tg.value >= 20 ? 0.55 : 0.75;
        if (o.win < need) continue;
        // drop pieces that are not needed
        for (let i = chosen.length - 1; i >= 0 && chosen.length > 1; i--) {
          const keep = chosen.splice(i, 1)[0];
          if (chance(120).win < Math.max(need, 0.85)) chosen.splice(i, 0, keep);
        }
        o = chance(200);
        // worth it only if what is won outweighs the pieces expected to be lost
        if (o.win * prize < o.lost * 0.8) continue;
      }
      const before = this.out.length, w0 = this.w;
      let ok = true;
      for (const op of chosen) { for (const c of op.cmds) if (!this.try(c)) { ok = false; break; } if (!ok) break; }
      if (!ok) { this.out.length = before; this.w = w0; continue; }
      for (const op of chosen) for (const u of op.units) used.add(u.id);
    }
    // bombers left at home raid a factory in reach
    for (const u of this.mine().filter(u => u.type === 'bmb' && !used.has(u.id) && u.moved === 0)) {
      const d = airDist.get(u.id)!;
      const ics = Object.keys(this.w.ic).filter(t => this.w.owner[t] && enemySide(this.w.owner[t] as Power, p) && (d[t] ?? 99) <= moveValue('bmb', tech) - 2).sort((a, b) => TERRITORY[b].ipc - TERRITORY[a].ipc);
      for (const t of ics) {
        const path = pathTo(u.at, t, moveValue('bmb', tech), x => !isNeutral(this.w, x));
        if (path && this.try({ t: 'move', units: [u.id], path, sbr: true })) break;
      }
    }
  }

  // ----- combat -----
  combatStep(): Command {
    const s = this.s;
    for (const b of s.battles) if (b.step !== 'done' && apply(s, { t: 'battleStep', battle: b.id }).ok) return { t: 'battleStep', battle: b.id };
    if (s.tech[this.p].includes('rockets') && !s.rocketUsed) {
      for (const aa of this.mine(s).filter(u => u.type === 'aa')) for (const t of Object.keys(s.ic)) if (apply(s, { t: 'rocket', from: aa.at, target: t }).ok) return { t: 'rocket', from: aa.at, target: t };
    }
    return { t: 'endPhase' };
  }

  // ----- non-combat movement -----
  nonCombatMove() {
    const p = this.p, tech = this.w.tech[p];
    // 1. planes land somewhere safe, as close to the front as they can
    for (const u of this.mine().filter(u => isAir(u.type))) {
      const fd = this.frontDist();
      const safe = (x: string) => isTerritory(x) ? friendlyTerritory(this.w, x, p) && !this.w.capturedThisTurn.includes(x) && !enemiesAt(this.w, x, p).length : false;
      const left = moveValue(u.type, tech) - u.moved;
      const here = isTerritory(u.at) && safe(u.at) && !(u.phaseMoved === 'combat' && this.w.capturedThisTurn.includes(u.at));
      if (here && u.moved) continue;
      if (left <= 0) continue;
      const d = spaceDist(u.at, left, x => !isNeutral(this.w, x) || !!this.w.violated[x]);
      const spots = Object.keys(d).filter(x => x !== u.at && safe(x)).sort((a, b) => ((fd[a] ?? 9) - (fd[b] ?? 9)) || (d[a] - d[b]));
      if (here) {
        // a plane that has not moved only steps forward if it stays well defended
        const best = spots.find(x => (fd[x] ?? 9) < (fd[u.at] ?? 9) && (fd[x] ?? 9) >= 1 && this.defense(x) >= this.threat(x) * 0.8);
        if (best) { const path = pathTo(u.at, best, left, x => !isNeutral(this.w, x) || !!this.w.violated[x]); if (path) this.try({ t: 'move', units: [u.id], path }); }
        continue;
      }
      const carriers = u.type === 'ftr' ? Object.keys(d).filter(x => isZone(x) && this.w.units.some(c => c.at === x && c.type === 'cv' && !enemySide(c.owner, p))) : [];
      const order = [...spots.filter(x => this.defense(x) >= this.threat(x) * 0.5), ...spots, ...carriers];
      for (const x of order) { const path = pathTo(u.at, x, left, y => !isNeutral(this.w, y) || !!this.w.violated[y]); if (path && this.try({ t: 'move', units: [u.id], path })) break; }
    }
    // 2. the capital is reinforced first when it is in danger
    const cap = CAPITAL[p];
    if (this.w.owner[cap] === p) {
      let k = 0;
      for (const u of this.mine().filter(u => isLand(u.type) && !isGeneral(u) && u.at !== cap && !u.phaseMoved && !u.cargoDone && !u.onTransport && isTerritory(u.at) && landNeighbors(u.at).has(cap))) {
        if (k++ % 3 === 0 && this.danger(cap) <= 0.1) break;
        const path = landReach(u.at, moveValue(u.type, tech) - u.moved, u.moved === 0, x => friendlyTerritory(this.w, x, p) && !enemiesAt(this.w, x, p).length, crossable(this.w, p, false)).get(cap);
        if (path) this.try({ t: 'move', units: [u.id], path });
      }
    }
    // 3. land armies march toward the front
    const fd = this.frontDist();
    const guard = this.capitalGuard(0.1);

    for (const u of this.mine().filter(u => isLand(u.type) && !isGeneral(u) && !u.phaseMoved && !u.cargoDone && !u.onTransport && isTerritory(u.at))) {
      const here = fd[u.at];
      if (here === undefined || here <= 1) continue;
      if (guard.has(u.id)) continue;
      if (u.type === 'aa' && this.w.ic[u.at]) continue;
      const reach = landReach(u.at, moveValue(u.type, tech) - u.moved, u.moved === 0, x => friendlyTerritory(this.w, x, p) && !enemiesAt(this.w, x, p).length, crossable(this.w, p, false));
      const best = [...reach.keys()].filter(x => fd[x] !== undefined && fd[x] < here).sort((a, b) => fd[a] - fd[b] || this.defense(b) - this.defense(a))[0];
      if (best) this.try({ t: 'move', units: [u.id], path: reach.get(best)! });
    }
    // 4. generals join the armies where they help most
    this.placeGenerals();
    // 5. transports ferry stranded troops toward the front
    for (const tr of this.mine().filter(u => u.type === 'tr' && !u.phaseMoved && !u.done)) this.ferry(tr.id);
    // 6. warships hold the stretches of river that guard own land against a crossing, then close on the
    //    stretches the enemy holds against own crossings, then stay with the transports
    const stations = this.stations();
    const goals = [...this.riverGoals().keys()];
    //    (a ship a station can spare goes to one that is short)
    for (const sh of this.mine().filter(u => isWarship(u.type) && !u.phaseMoved)) {
      const left = moveValue(sh.type, tech) - sh.moved;
      const short = [...stations].filter(z => z !== sh.at && !enemiesAt(this.w, z, p).length && this.fleetAt(z) < this.fleetWanted(z));
      if (stations.has(sh.at) && !enemiesAt(this.w, sh.at, p).length) {
        if (!short.length || this.fleetAt(sh.at) - attackValue(sh.type, tech) < this.fleetWanted(sh.at)) continue;
        const r = seaRoute(this.w, p, sh.at, new Set(short), left);
        if (r && r.length) this.try({ t: 'move', units: [sh.id], path: r });
        continue;
      }
      let route = short.length ? seaRoute(this.w, p, sh.at, new Set(short), left) : null;
      if (!route && goals.length) {
        const near = new Set(goals.flatMap(z => [...seaNeighbors(z)]).filter(z => !enemiesAt(this.w, z, p).length));
        if (!near.has(sh.at)) route = seaRoute(this.w, p, sh.at, near, 8)?.slice(0, left) ?? null;
        else continue;
      }
      if (route) { if (route.length) this.try({ t: 'move', units: [sh.id], path: route }); continue; }
    }
    for (const sh of this.mine().filter(u => isSea(u.type) && u.type !== 'tr' && !u.phaseMoved && !stations.has(u.at))) {
      const trs = this.mine().filter(u => u.type === 'tr').map(u => u.at);
      if (!trs.length || trs.includes(sh.at)) continue;
      const route = seaRoute(this.w, p, sh.at, new Set(trs), moveValue(sh.type, tech));
      if (route && route.length) this.try({ t: 'move', units: [sh.id], path: route });
    }
  }

  /**
   * Each general not yet moved goes, within its reach, to the space where it is worth most: with the
   * strongest army, more so at the front, and not where another general already leads. Traits add:
   * a cavalry commander seeks cavalry, a defender a threatened walled city, a naval commander a shore
   * beside the fleet, a siege expert the edge of an enemy walled city.
   */
  placeGenerals() {
    const p = this.p, tech = this.w.tech[p];
    const fd = this.frontDist();
    const gens = this.mine().filter(u => isGeneral(u) && !u.phaseMoved && !u.cargoDone && !u.onTransport && isTerritory(u.at))
      .sort((a, b) => leadership(b) - leadership(a));
    for (const g of gens) {
      const reach = landReach(g.at, moveValue(g.type, tech) - g.moved, g.moved === 0, x => friendlyTerritory(this.w, x, p) && !enemiesAt(this.w, x, p).length, crossable(this.w, p, false));
      const score = (x: string) => this.generalValue(g, x, fd);
      const best = [...reach.keys()].sort((a, b) => score(b) - score(a))[0];
      if (best && score(best) > score(g.at) + 1) this.try({ t: 'move', units: [g.id], path: reach.get(best)! });
    }
  }
  generalValue(g: Unit, x: string, fd: Record<string, number>): number {
    const w = this.w, p = this.p;
    const here = w.units.filter(u => u.at === x && u.owner === p && !u.onTransport);
    const troops = here.filter(u => isLand(u.type) && !isGeneral(u));
    const front = (fd[x] ?? 99) <= 1;
    let v = troops.reduce((a, u) => a + attackValue(u.type, w.tech[p]) + defenseValue(u.type, w.tech[p]), 0) * (front ? 2 : 1);
    v -= 8 * here.filter(u => isGeneral(u) && u.id !== g.id).length;
    switch (traitOf(g)) {
      case 'cavalry': v += 3 * troops.filter(u => hasTag(u.type, 'cavalry') || hasTag(u.type, 'chariot')).length; break;
      case 'defender': if (wallStrength(x)) v += 20 * this.danger(x); break;
      case 'naval': for (const z of coastOf(x)) {
        v += 4 * w.units.filter(u => u.at === z && u.owner === p && isSea(u.type) && u.type !== 'tr').length;
        v += 6 * w.units.filter(u => u.at === z && enemySide(u.owner, p) && isSea(u.type)).length;
      } break;
      case 'siege': if ([...landNeighbors(x)].some(n => wallStrength(n) && w.owner[n] && enemySide(w.owner[n] as Power, p))) v += 8; break;
    }
    return v;
  }

  ferry(trId: number) {
    const p = this.p, tech = this.w.tech[p];
    const tr = this.w.units.find(u => u.id === trId);
    if (!tr) return;
    const fd = this.frontDist();
    let cargo = this.w.units.filter(u => u.onTransport === tr.id);
    if (!cargo.length) {
      // pick up troops that cannot reach the front by land
      const ashore = this.mine().filter(u => isTerritory(u.at) && coastOf(u.at).has(tr.at) && !u.moved && !u.cargoDone && (u.type === 'inf' || u.type === 'arm') && (fd[u.at] ?? 99) > 2);
      const cap = CAPITAL[p];
      const guard = this.capitalGuard(0.1);
      const free = ashore.filter(u => !guard.has(u.id));
      void cap;
      const infs = free.filter(u => u.type === 'inf'), arms = free.filter(u => u.type === 'arm');
      const load = infs.length >= 2 ? infs.slice(0, 2) : arms.length ? [arms[0]] : infs.slice(0, 1);
      if (load.length && this.try({ t: 'load', units: load.map(u => u.id), transport: tr.id })) cargo = load;
    }
    const range = moveValue('tr', tech) - tr.moved;
    // every sea zone reachable over the next few turns, scored by the best friendly coast near the front
    const dist = seaDist(this.w, p, tr.at, 8);
    let best: string | null = null, bestScore = Infinity;
    for (const z in dist) for (const t of coastOf(z)) {
      if (!cargo.length) {
        // empty: go back to a coast with own troops waiting, near a factory
        const waiting = this.mine().filter(u => u.at === t && isLand(u.type) && u.type !== 'aa' && (fd[t] ?? 99) > 2).length;
        if (!waiting && !(this.w.ic[t] && this.w.owner[t] === p)) continue;
        const score = dist[z] - waiting;
        if (score < bestScore) { bestScore = score; best = z; }
      } else {
        if (!friendlyTerritory(this.w, t, p) || fd[t] === undefined) continue;
        const score = fd[t] * 2 + dist[z];
        if (score < bestScore && fd[t] < (fd[cargo[0].from ?? ''] ?? 99) - 1) { bestScore = score; best = z; }
      }
    }
    if (!best && cargo.length) {
      // nowhere better to land: wait beside an enemy coast for the next combat move
      const goals = new Set<string>();
      for (const t in TERRITORY) { const o = this.w.owner[t]; if (o && enemySide(o, p)) for (const z of coastOf(t)) goals.add(z); }
      const route = seaRoute(this.w, p, tr.at, goals, 8);
      if (route && route.length) this.try({ t: 'move', units: [tr.id], path: route.slice(0, range) });
      return;
    }
    if (!best) return;
    const full = seaRoute(this.w, p, tr.at, new Set([best]), 8);
    if (!full) return;
    const step = full.slice(0, range);
    if (step.length && !this.try({ t: 'move', units: [tr.id], path: step })) return;
    const at = step.length ? step[step.length - 1] : tr.at;
    if (cargo.length && at === best) {
      const land = [...coastOf(at)].filter(t => friendlyTerritory(this.w, t, p) && fd[t] !== undefined).sort((a, b) => fd[a] - fd[b])[0];
      if (land) this.try({ t: 'unload', units: cargo.map(u => u.id), to: land });
    }
  }

  // ----- placement -----
  placement() {
    const p = this.p;
    const fd = this.frontDist();
    const cap = CAPITAL[p];
    const factories = Object.keys(this.w.ic).filter(t => placementCapacity(this.w, p, t) > 0);
    for (let guard = 0; guard < 80; guard++) {
      const left = (Object.entries(this.w.purchases) as [Buyable, number][]).filter(([, n]) => n > 0);
      if (!left.length) break;
      const [type] = left[0];
      let spots: string[];
      if (type === 'ic') spots = Object.keys(TERRITORY).filter(t => this.w.owner[t] === p).sort((a, b) => TERRITORY[b].ipc - TERRITORY[a].ipc);
      else if (isSea(type as UnitType)) {
        const zones = factories.flatMap(t => [...coastOf(t)]);
        const trWaiting = (z: string) => [...coastOf(z)].reduce((a, t) => a + this.mine().filter(u => u.at === t && isLand(u.type)).length, 0);
        // stretches short of warships first, then those the enemy holds against a crossing, then any it guards
        const st = [...this.stations()], shortOf = st.filter(z => this.fleetAt(z) < this.fleetWanted(z)), goals = [...this.riverGoals().keys()];
        const rivers = !isWarship(type) ? [] : shortOf.length ? shortOf : goals.length ? goals : st;
        const toRiver = (z: string) => rivers.length ? Math.min(...rivers.map(r => spaceDistSea(r, 4)[z] ?? 9)) : 0;
        spots = [...new Set(zones)].filter(z => this.w.options.navalPlacementEnemyZones || !enemiesAt(this.w, z, p).length).sort((a, b) => toRiver(a) - toRiver(b) || trWaiting(b) - trWaiting(a));
      } else {
        const capDanger = this.w.owner[cap] === p && this.danger(cap) > 0.1;
        spots = factories.filter(t => placementCapacity(this.w, p, t) > 0).sort((a, b) => (capDanger ? (a === cap ? -1 : b === cap ? 1 : 0) : 0) || (fd[a] ?? 99) - (fd[b] ?? 99) || (a === cap ? -1 : 1));
      }
      if (!spots.some(x => this.try({ t: 'place', type, at: x }))) {
        // cannot be placed anywhere: drop it from the plan
        this.w = { ...this.w, purchases: { ...this.w.purchases, [type]: 0 } };
      }
    }
  }
}

// ---------- graph helpers ----------
/**
 * Land paths a unit can legally take this phase, by the engine's rules: each step costs 1 plus the
 * terrain of the space entered, crossing a river away from a ford must be the last step, and a unit
 * that has not moved may always take one step. Cheapest path to each reachable space, start excluded.
 */
export function landReach(from: string, left: number, unmoved: boolean, pass: (x: string) => boolean = () => true, cross: (a: string, b: string) => boolean = () => true): Map<string, string[]> {
  type Label = { cost: number; path: string[]; stopped: boolean };
  // the cheapest way to each space, and the cheapest that may still go on (not ended by a river)
  const any = new Map<string, Label>(), free = new Map<string, Label>();
  const queue: Label[] = [{ cost: 0, path: [], stopped: false }];
  const at = (l: Label) => l.path.length ? l.path[l.path.length - 1] : from;
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const l = queue.shift()!;
    if (l.stopped) continue;
    for (const n of landNeighbors(at(l))) {
      if (n === from || l.path.includes(n) || !pass(n) || !cross(at(l), n)) continue;
      const path = [...l.path, n], cost = l.cost + stepCost(n);
      if (cost > left && !(unmoved && path.length === 1)) continue;
      const lab = { cost, path, stopped: riverStops(at(l), n) };
      const a = any.get(n);
      if (!a || cost < a.cost || (cost === a.cost && a.stopped && !lab.stopped)) any.set(n, lab);
      const f = free.get(n);
      if (!lab.stopped && (!f || cost < f.cost)) { free.set(n, lab); queue.push(lab); }
    }
  }
  return new Map([...any].map(([k, v]) => [k, v.path]));
}

/** whether p's armies may cross from a to b now: not over a river held by enemy warships, unless (in a
 * combat move) its own warships are on that stretch to fight for it */
export const crossable = (s: GameState, p: Power, combat: boolean) => (a: string, b: string) => {
  const z = blockade(s, a, b, p);
  return !z || (combat && holdsRiver(s, z, p, false));
};
/** whether enemy armies (of power e) are kept from crossing from a to b next turn: p's warships hold the
 * stretch and e has no warship on it or beside it to fight for it */
function riverShut(s: GameState, e: Power, a: string, b: string): boolean {
  const z = blockade(s, a, b, e);
  return !!z && !s.units.some(u => u.owner === e && isWarship(u.type) && (u.at === z || seaNeighbors(z).has(u.at)));
}

/** breadth-first distances over every kind of space (air movement) */
function spaceDist(from: string, max: number, pass: (x: string) => boolean = () => true, landOnly = false): Record<string, number> {
  const d: Record<string, number> = { [from]: 0 };
  let frontier = [from];
  for (let k = 1; k <= max && frontier.length; k++) {
    const next: string[] = [];
    for (const a of frontier) for (const b of landOnly ? landNeighbors(a) : allNeighbors(a)) if (d[b] === undefined && pass(b)) { d[b] = k; next.push(b); }
    frontier = next;
  }
  return d;
}
function pathTo(from: string, to: string, max: number, pass: (x: string) => boolean, landOnly = false): string[] | null {
  const prev = new Map<string, string>([[from, '']]);
  let frontier = [from];
  for (let k = 1; k <= max && frontier.length; k++) {
    const next: string[] = [];
    for (const a of frontier) for (const b of landOnly ? landNeighbors(a) : allNeighbors(a)) {
      if (prev.has(b) || !(b === to || pass(b))) continue;
      prev.set(b, a); next.push(b);
      if (b === to) { const path = [b]; let x = a; while (x !== from) { path.unshift(x); x = prev.get(x)!; } return path; }
    }
    frontier = next;
  }
  return null;
}
function spaceDistSea(from: string, max: number): Record<string, number> {
  const d: Record<string, number> = { [from]: 0 };
  let frontier = [from];
  for (let k = 1; k <= max && frontier.length; k++) {
    const next: string[] = [];
    for (const a of frontier) for (const b of seaStep(a)) if (d[b] === undefined) { d[b] = k; next.push(b); }
    frontier = next;
  }
  return d;
}
function seaStep(a: string) { return [...seaNeighbors(a), ...canalNeighbors(a)]; }
/** sea distances avoiding zones with enemy units */
function seaDist(s: GameState, p: Power, from: string, max: number): Record<string, number> {
  const d: Record<string, number> = { [from]: 0 };
  let frontier = [from];
  for (let k = 1; k <= max && frontier.length; k++) {
    const next: string[] = [];
    for (const a of frontier) for (const b of seaStep(a)) if (d[b] === undefined && !enemiesAt(s, b, p).length) { d[b] = k; next.push(b); }
    frontier = next;
  }
  return d;
}
/** shortest sea path into one of the goal zones; [] when already there. With attack, the goal may hold enemies. */
function seaRoute(s: GameState, p: Power, from: string, goals: Set<string>, max: number, attack = false): string[] | null {
  if (goals.has(from) && (attack || !enemiesAt(s, from, p).length)) return attack ? null : [];
  const prev = new Map<string, string>([[from, '']]);
  let frontier = [from];
  for (let k = 1; k <= max && frontier.length; k++) {
    const next: string[] = [];
    for (const a of frontier) for (const b of seaStep(a)) {
      if (prev.has(b)) continue;
      const hostile = enemiesAt(s, b, p).length > 0;
      if (goals.has(b) && (attack || !hostile)) { const path = [b]; let x = a; while (x !== from) { path.unshift(x); x = prev.get(x)!; } return path; }
      if (hostile) continue;
      prev.set(b, a); next.push(b);
    }
    frontier = next;
  }
  return null;
}

/** one computer move: the next command of a fresh or still-valid plan, already applied */
export function aiStep(s: GameState, queue: Command[]): { cmd: Command; state: GameState; events: import('../engine/types').GameEvent[]; queue: Command[] } | null {
  useSides(s);
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!queue.length) queue = aiPlan(s);
    while (queue.length) {
      const cmd = queue.shift()!;
      const r = apply(s, cmd);
      if (r.ok) {
        // dice or a new decision make the rest of the plan stale
        const stale = r.events.some(e => e.kind === 'dice' || e.kind === 'phase') || !!r.state.decision;
        return { cmd, state: r.state, events: r.events, queue: stale ? [] : queue };
      }
      queue = [];
    }
  }
  const r = apply(s, { t: 'endPhase' });
  return r.ok ? { cmd: { t: 'endPhase' }, state: r.state, events: r.events, queue: [] } : null;
}
