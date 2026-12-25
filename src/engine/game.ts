import type { Battle, Buyable, Command, Decision, DiceRoll, GameEvent, GameState, Power, Result, Unit, UnitType } from './types';
import type { AllianceSpec } from './scenario';
import {
  SCN, TURN_ORDER, SIDE, CAPITAL, UNITS, RESEARCH_DIE_COST, NEUTRAL_PENALTY, TECH_TABLE,
  LOSS_ORDER, cost, attackValue, defenseValue, moveValue, isLand, isAir, isSea, cargoFits, useScenario, useSides,
  landPathCost, riverStops, withBonus, terrainSpec, hasTag, BORDER_DEFENSE, CITY_DEFENSE, isPlaying, leadership,
} from './rules';
import { TERRITORY, isZone, isTerritory, borderBetween, hasPoint, landNeighbors, seaNeighbors, coastOf, allNeighbors, canalBetween, placeMsg, canalMsg } from './board';
import { nationalProduction } from './setup';
import { m, type Msg, type Param } from '../i18n/i18n';
import { wallStrength, wallsLeft, damageWalls, engineDamage, repairWalls } from './siege';
import { command, hasTrait } from './generals';
import { blockade, holdsRiver } from './blockade';
import { REFUSED, envoyNeed, envoyPhase, envoyTargets, favourNeeded, favourOf } from './diplomacy';
import { leagueOf, leaveCost, offersTo, treatyPhase, treatyTargets } from './treaties';
import { reformCost, reformPhase, reformsOpen } from './reforms';

// ---------- small helpers ----------
export const currentPower = (s: GameState): Power => TURN_ORDER[s.turn];
const sideOf = (p: Power) => SIDE[p];
export const unitById = (s: GameState, id: number) => s.units.find(u => u.id === id);
export const unitsAt = (s: GameState, at: string) => s.units.filter(u => u.at === at);
export const enemiesAt = (s: GameState, at: string, p: Power) => s.units.filter(u => u.at === at && sideOf(u.owner) !== sideOf(p));
export const isNeutral = (s: GameState, t: string) => isTerritory(t) && s.owner[t] === null;
/** territory controlled by p's alliance */
export const friendlyTerritory = (s: GameState, t: string, p: Power) => isTerritory(t) && s.owner[t] !== null && sideOf(s.owner[t] as Power) === sideOf(p);
/** sea zone with no enemy units */
export const friendlyZone = (s: GameState, z: string, p: Power) => isZone(z) && enemiesAt(s, z, p).length === 0;
const cargoOf = (s: GameState, tr: Unit) => s.units.filter(u => u.onTransport === tr.id);

// names as messages, translated on screen
const name = placeMsg;
export const factionMsg = (p: Power): Msg => m('faction.' + p);
export const unitMsg = (t: UnitType): Msg => m('unit.' + t);
export const techMsg = (t: string): Msg => m('tech.' + t);
export const moneyMsg = (n: number): Msg => m('money', { n });
/** a unit as a message: a general by name, others by type */
export const unitName = (u: Unit): Msg => u.name ? m('general.' + u.name) : unitMsg(u.type);
const P = factionMsg, U = unitMsg, $ = moneyMsg;

function roll(s: GameState): number {
  if (s.testDice?.length) return s.testDice.shift()!;
  // mulberry32: seeded so a game can be replayed exactly
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return 1 + Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * 6);
}

class RuleError extends Error { constructor(public msg: Msg) { super(msg.k); } }
/** refuse a command; the reason is a message key under 'err.' */
const fail = (k: string, p?: Record<string, Param>): never => { throw new RuleError(m('err.' + k, p)); };

interface Ctx { s: GameState; ev: GameEvent[] }
/** a line in the war diary; the text is a message key under 'log.' */
function log(c: Ctx, k: string, p?: Record<string, Param>, kind: GameEvent['kind'] = 'log', extra: Partial<GameEvent> = {}) {
  const msg = m('log.' + k, p);
  c.s.log.push({ round: c.s.round, power: currentPower(c.s), msg });
  c.ev.push({ kind, msg, ...extra });
}

// ---------- public entry ----------
export function apply(state: GameState, cmd: Command): Result {
  if (SCN.id !== state.scenario) useScenario(state.scenario);
  useSides(state);
  const c: Ctx = { s: structuredClone(state), ev: [] };
  try {
    if (c.s.winner && cmd.t !== 'endPhase') fail('warOver');
    if (c.s.decision && !['casualties', 'retreat', 'subWithdraw'].includes(cmd.t)) fail('decisionWaiting', { what: describeDecision(c.s.decision) });
    run(c, cmd);
    useSides(c.s);
    return { ok: true, state: c.s, events: c.ev };
  } catch (e) {
    useSides(state);
    if (e instanceof RuleError) return { ok: false, error: e.msg, state, events: [] };
    throw e;
  }
}

export function describeDecision(d: Decision): Msg {
  switch (d.kind) {
    case 'casualties': case 'aaCasualties': return m('decision.casualties', { who: P(d.by), n: d.count });
    case 'retreat': return m('decision.retreat', { who: P(d.by) });
    case 'subWithdraw': return m('decision.subWithdraw', { who: P(d.by) });
  }
}

function run(c: Ctx, cmd: Command) {
  const s = c.s, p = currentPower(s);
  switch (cmd.t) {
    case 'research': return research(c, p, cmd.dice);
    case 'buy': return buy(c, p, cmd.type, cmd.count);
    case 'move': return move(c, p, cmd.units, cmd.path, !!cmd.sbr);
    case 'load': return load(c, p, cmd.units, cmd.transport);
    case 'unload': return unload(c, p, cmd.units, cmd.to);
    case 'rocket': return rocket(c, p, cmd.from, cmd.target);
    case 'battleStep': return battleStep(c, cmd.battle);
    case 'casualties': return chooseCasualties(c, cmd.units);
    case 'retreat': return chooseRetreat(c, cmd.to);
    case 'subWithdraw': return chooseSubWithdraw(c, cmd.to);
    case 'place': return place(c, p, cmd.type, cmd.at);
    case 'breakAlliance': return breakAlliance(c, p);
    case 'envoy': return envoy(c, p, cmd.minor, cmd.dice);
    case 'offerTreaty': return offerTreaty(c, p, cmd.to);
    case 'answerTreaty': return answerTreaty(c, p, cmd.from, cmd.accept);
    case 'leaveLeague': return leaveLeague(c, p);
    case 'reform': return reform(c, p, cmd.id);
    case 'endPhase': return endPhase(c, p);
  }
}

// ---------- alliances ----------
/** the alliance a faction still belongs to, if any: one of the scenario's, not yet broken */
export function allianceOf(s: Pick<GameState, 'sides'>, p: Power): AllianceSpec | undefined {
  return SCN.alliances?.find(a => a.members.includes(p) && !s.sides?.[p] && a.members.filter(q => !s.sides?.[q]).length > 1);
}
/** what breaking its alliance would cost the faction now: half its treasury before the alliance's term ends */
export function breakCost(s: Pick<GameState, 'sides' | 'round' | 'ipc'>, p: Power): number {
  const a = allianceOf(s, p);
  return a && s.round < a.term ? Math.floor((s.ipc[p] ?? 0) / 2) : 0;
}
/** whether the faction to move may break its alliance now: at the start of its turn, before it buys or moves */
export const canBreakAlliance = (s: GameState) =>
  !s.winner && !s.decision && (s.phase === 'research' || s.phase === 'purchase') && !Object.values(s.purchases).some(n => n) && !!allianceOf(s, currentPower(s));

/**
 * The faction to move leaves its alliance and becomes a side of its own. Its armies standing in its former
 * allies' spaces stay there and fight them in this turn's battles (or take the space if it is unguarded).
 * The former allies' armies in its spaces withdraw to a neighbouring space of their own side, or are
 * interned if there is none; troops aboard a former ally's boats are interned too.
 */
function breakAlliance(c: Ctx, p: Power) {
  const s = c.s;
  const a = allianceOf(s, p);
  if (!a) fail('noAlliance');
  if (!canBreakAlliance(s)) fail('breakWhen');
  const pay = breakCost(s, p);
  s.ipc[p] -= pay;
  const former = a!.members.filter(q => q !== p && !s.sides?.[q]);
  s.sides = { ...s.sides, [p]: p };
  useSides(s);
  log(c, pay ? 'allianceBrokenEarly' : 'allianceBroken', { who: P(p), alliance: m('side.' + a!.side), cost: $(pay) }, 'alliance');
  separate(c, p, former);
}

/**
 * After p has left its former allies: its armies in their spaces stay (and fight there this turn); theirs in
 * its spaces withdraw to a neighbouring space of their own side, or are interned, as are troops aboard boats
 * of a side that is no longer theirs.
 */
function separate(c: Ctx, p: Power, former: Power[]) {
  const s = c.s;
  for (const u of [...s.units]) {
    if (!s.units.includes(u)) continue;
    const carrier = u.onTransport !== undefined ? unitById(s, u.onTransport) : undefined;
    if (carrier && sideOf(carrier.owner) !== sideOf(u.owner)) { destroy(c, u, 'interned', { where: name(u.at) }); continue; }
    if (!former.includes(u.owner) || !isTerritory(u.at) || s.owner[u.at] !== p) continue;
    const to = [...landNeighbors(u.at)].find(n => s.owner[n] === u.owner) ?? [...landNeighbors(u.at)].find(n => friendlyTerritory(s, n, u.owner));
    if (to) { log(c, 'withdraws', { who: P(u.owner), unit: unitName(u), from: name(u.at), where: name(to) }); u.at = to; }
    else destroy(c, u, 'interned', { where: name(u.at) });
  }
}

// ---------- treaties between great states (合縱連橫) ----------
function offerTreaty(c: Ctx, p: Power, to: Power) {
  const s = c.s;
  if (!SCN.treaties) fail('noTreaties');
  if (!treatyPhase(s)) fail('treatyWhen');
  if (s.offerDone) fail('offerDone');
  if (!treatyTargets(s, p).includes(to)) fail('offerWho', { who: P(to) });
  (s.offers ??= []).push({ from: p, to });
  s.offerDone = true;
  log(c, 'treatyOffered', { who: P(p), to: P(to) }, 'alliance');
}
function answerTreaty(c: Ctx, p: Power, from: Power, accept: boolean) {
  const s = c.s;
  if (!treatyPhase(s)) fail('treatyWhen');
  if (!offersTo(s, p).includes(from)) fail('offerNone', { who: P(from) });
  s.offers = s.offers!.filter(o => !(o.from === from && o.to === p));
  if (!accept) { log(c, 'treatyDeclined', { who: P(p), from: P(from) }, 'alliance'); return; }
  // the offer must still be good: both standing, the newcomer in no league, and room in the league
  if (!treatyTargets({ ...s, offers: [] }, from).includes(p)) fail('offerStale', { who: P(from) });
  const side = s.sides?.[from]?.startsWith('league:') ? s.sides[from] : 'league:' + from;
  const since = s.leagueSince ??= {};
  if (!leagueOf(s, from).length) since[from] = s.round;
  since[p] = s.round;
  s.sides = { ...s.sides, [from]: side, [p]: side };
  // an offer to or from a member of the new league by another member is moot now
  s.offers = s.offers.filter(o => s.sides?.[o.from] !== s.sides?.[o.to]);
  useSides(s);
  log(c, 'treatyMade', { who: P(p), from: P(from), members: leagueOf(s, p).map(P) }, 'alliance');
}
function leaveLeague(c: Ctx, p: Power) {
  const s = c.s;
  const members = leagueOf(s, p);
  if (!members.length) fail('leagueNone');
  if (!treatyPhase(s) || Object.values(s.purchases).some(n => n)) fail('leaveWhen');
  const pay = leaveCost(s, p);
  s.ipc[p] -= pay;
  const former = members.filter(q => q !== p);
  const sides = { ...s.sides }, since = { ...s.leagueSince };
  delete sides[p]; delete since[p];
  // a league of one is no league
  if (former.length === 1) { delete sides[former[0]]; delete since[former[0]]; }
  s.sides = sides; s.leagueSince = since;
  useSides(s);
  log(c, pay ? 'leagueLeftEarly' : 'leagueLeft', { who: P(p), members: former.map(P), cost: $(pay) }, 'alliance');
  separate(c, p, former);
}

// ---------- diplomacy with minor powers ----------
function envoy(c: Ctx, p: Power, minor: Power, dice: number) {
  const s = c.s, d = SCN.diplomacy;
  if (!d) fail('noDiplomacy');
  if (!envoyPhase(s)) fail(s.envoyDone ? 'envoyDone' : 'envoyWhen');
  if (favourOf(s, minor, p) === REFUSED) fail('envoyRefused', { who: P(minor) });
  if (!envoyTargets(s, p).includes(minor)) fail('envoyReach', { who: P(minor) });
  if (!Number.isInteger(dice) || dice < 1) fail('researchNone');
  const price = dice * d!.dieCost;
  if (price > s.ipc[p]) fail('envoyCost', { n: dice, cost: $(price), have: $(s.ipc[p]) });
  s.ipc[p] -= price;
  s.envoyDone = true;
  const need = envoyNeed(minor, p, s.tech[p]);
  const dr: DiceRoll = { who: 'attacker', label: m('dice.envoy'), dice: [] };
  let won = 0;
  for (let k = 0; k < dice; k++) { const v = roll(s), hit = v <= need; dr.dice.push({ unit: 0, type: 'inf', value: v, need, hit }); if (hit) won++; }
  c.ev.push({ kind: 'dice', msg: m('ev.envoyRoll', { who: P(p), minor: P(minor), n: dice }), roll: dr });
  const f = ((s.favour ??= {})[minor] ??= {});
  f[p] = (f[p] ?? 0) + won;
  if (f[p] < favourNeeded(minor)) { log(c, 'envoy', { who: P(p), minor: P(minor), cost: $(price), n: won, favour: f[p], of: favourNeeded(minor) }); return; }
  // the minor power joins: its land and armies are the faction's now
  const spaces = Object.keys(s.owner).filter(t => s.owner[t] === minor);
  for (const t of spaces) { s.owner[t] = p; s.turnStartOwner[t] = p; }
  for (const u of s.units) if (u.owner === minor) u.owner = p;
  delete s.favour[minor];
  log(c, 'minorJoins', { who: P(p), minor: P(minor), n: spaces.length }, 'alliance');
}

/** a faction that attacks a minor power is refused by it for good */
function offend(c: Ctx, p: Power, b: Battle) {
  const s = c.s;
  const minors = new Set([s.owner[b.at], ...s.units.filter(u => u.at === b.at).map(u => u.owner)].filter(o => o && SCN.diplomacy?.minors[o]) as Power[]);
  for (const o of minors) {
    if (!isTerritory(b.at) && !s.units.some(u => u.at === b.at && u.owner === o)) continue;
    if (favourOf(s, o, p) === REFUSED) continue;
    ((s.favour ??= {})[o] ??= {})[p] = REFUSED;
    log(c, 'minorOffended', { who: P(p), minor: P(o) });
  }
}

// ---------- phase 1: weapons development and purchase ----------
function reform(c: Ctx, p: Power, id: string) {
  const s = c.s;
  if (!SCN.reforms) fail('noReforms');
  if (!reformPhase(s)) fail(s.reformDone ? 'reformDone' : 'reformWhen');
  if (!reformsOpen(s, p).includes(id)) fail('reformWhich', { tech: techMsg(id) });
  const price = reformCost(id, p);
  if (price > s.ipc[p]) fail('reformCost', { tech: techMsg(id), cost: $(price), have: $(s.ipc[p]) });
  s.ipc[p] -= price;
  s.reformDone = true;
  s.tech[p] = [...s.tech[p], id];
  log(c, 'reform', { who: P(p), tech: techMsg(id), cost: $(price) }, 'tech');
}

function research(c: Ctx, p: Power, dice: number) {
  const s = c.s;
  if (!TECH_TABLE.length) fail('noResearch');
  if (s.phase !== 'research') fail('researchPhase');
  if (s.researchDone) fail('researchDone');
  if (!Number.isInteger(dice) || dice < 1) fail('researchNone');
  if (dice * RESEARCH_DIE_COST > s.ipc[p]) fail('researchCost', { n: dice, cost: $(dice * RESEARCH_DIE_COST), have: $(s.ipc[p]) });
  s.ipc[p] -= dice * RESEARCH_DIE_COST;
  s.researchDone = true;
  const dr: DiceRoll = { who: 'attacker', label: m('dice.research'), mode: 'sixes', dice: [] };
  let sixes = 0;
  for (let k = 0; k < dice; k++) { const v = roll(s); dr.dice.push({ unit: 0, type: 'inf', value: v, need: 6, hit: v === 6 }); if (v === 6) sixes++; }
  c.ev.push({ kind: 'dice', msg: m('ev.researchRoll', { who: P(p), n: dice }), roll: dr });
  if (!sixes) { log(c, 'researchFail', { who: P(p), cost: $(dice * RESEARCH_DIE_COST) }); return; }
  for (let k = 0; k < sixes; k++) {
    if (s.tech[p].length === TECH_TABLE.length) break;
    let t; do { t = TECH_TABLE[roll(s) - 1]; } while (s.tech[p].includes(t));
    s.tech[p].push(t);
    log(c, 'tech', { who: P(p), tech: techMsg(t) }, 'tech');
  }
}

function buy(c: Ctx, p: Power, type: Buyable, count: number) {
  const s = c.s;
  if (s.phase === 'research') s.phase = 'purchase';
  if (s.phase !== 'purchase') fail('buyPhase');
  if (s.owner[CAPITAL[p]] !== p) fail('buyCapitalLost');
  if (type === 'ic' && s.options.noNewComplexes) fail('buyNoComplexes');
  if (type !== 'ic' && !UNITS[type]) fail('unknownUnit');
  if (type !== 'ic' && UNITS[type].buyable === false) fail('notBuyable', { unit: U(type) });
  const have = s.purchases[type] ?? 0;
  if (have + count < 0) fail('buyNothing');
  const price = cost(type, s.tech[p]) * count;
  if (price > s.ipc[p]) fail('buyCost', { cost: $(price), have: $(s.ipc[p]) });
  s.ipc[p] -= price;
  s.purchases[type] = have + count;
}

// ---------- movement ----------
const enemyOrNeutral = (s: GameState, t: string, p: Power) => isTerritory(t) && !friendlyTerritory(s, t, p);

function payNeutral(c: Ctx, p: Power, t: string) {
  const s = c.s;
  if (s.violated[t]) return;
  s.violated[t] = true;
  const pay = Math.min(NEUTRAL_PENALTY, s.ipc[p]);
  s.ipc[p] -= pay;
  log(c, 'neutral', { who: P(p), where: name(t), cost: $(pay) });
}

function canalOpen(s: GameState, a: string, b: string, p: Power) {
  const canal = canalBetween(a, b);
  return !!canal && canal.controls.every(t => s.turnStartOwner[t] && sideOf(s.turnStartOwner[t] as Power) === sideOf(p));
}

function landingSpots(s: GameState, p: Power, fighter: boolean): Set<string> {
  const out = new Set<string>();
  for (const id in TERRITORY) if (friendlyTerritory(s, id, p) && !s.capturedThisTurn.includes(id)) out.add(id);
  if (fighter) for (const u of s.units) if (u.type === 'cv' && sideOf(u.owner) === sideOf(p)) out.add(u.at);
  return out;
}
function distanceWithin(from: string, targets: Set<string>, max: number): boolean {
  if (targets.has(from)) return true;
  let frontier = [from]; const seen = new Set(frontier);
  for (let d = 1; d <= max; d++) {
    const next: string[] = [];
    for (const a of frontier) for (const b of allNeighbors(a)) if (!seen.has(b)) { if (targets.has(b)) return true; seen.add(b); next.push(b); }
    frontier = next;
  }
  return false;
}
function carrierRoom(s: GameState, z: string, p: Power): number {
  const cvs = s.units.filter(u => u.at === z && u.type === 'cv' && sideOf(u.owner) === sideOf(p)).length;
  const ftrs = s.units.filter(u => u.at === z && u.type === 'ftr' && sideOf(u.owner) === sideOf(p)).length;
  return cvs * 2 - ftrs;
}

function move(c: Ctx, p: Power, ids: number[], path: string[], sbr: boolean) {
  const s = c.s;
  const combat = s.phase === 'combatMove';
  if (!combat && s.phase !== 'nonCombatMove') fail('movePhase');
  if (!ids.length || !path.length) fail('moveChoose');
  const us = ids.map(id => unitById(s, id) ?? fail('unknownUnit'));
  const start = us[0].at;
  for (const u of us) {
    if (u.owner !== p) fail('moveOwn');
    if (u.at !== start) fail('moveSameSpace');
    if (u.onTransport) fail('moveAboard');
    if (u.pendingLanding) fail('moveWaitingToLand');
  }
  const domains = new Set(us.map(u => UNITS[u.type].domain));
  if (domains.size > 1) fail('moveMixed');
  const dom = [...domains][0];
  const dest = path[path.length - 1];
  if (combat && s.options.restrictedAttack && p === SCN.restrictedAttacker && s.round === 1 && (enemyOrNeutral(s, dest, p) || enemiesAt(s, dest, p).length))
    fail('restrictedAttack', { who: P(p) });
  if (dom === 'land') moveLand(c, p, us, start, path, combat);
  else if (dom === 'sea') moveSea(c, p, us, start, path, combat);
  else moveAir(c, p, us, start, path, combat, sbr);
}

function moveLand(c: Ctx, p: Power, us: Unit[], start: string, path: string[], combat: boolean) {
  const s = c.s;
  let prev = start;
  path.forEach((t, k) => {
    if (!landNeighbors(prev).has(t)) fail('notLandBorder', { a: name(prev), b: name(t) });
    if (k < path.length - 1 && riverStops(prev, t)) fail('riverStops', { where: name(t) });
    prev = t;
  });
  const pathCost = landPathCost(path);
  for (const u of us) {
    if (u.cargoDone) fail('cargoMoved');
    if (!combat && u.phaseMoved === 'combat') fail('movedInCombat');
    const left = moveValue(u.type, s.tech[p]) - u.moved;
    if (left < pathCost && !(u.moved === 0 && path.length === 1)) fail(pathCost > path.length ? 'tooFarTerrain' : 'tooFar', { unit: U(u.type) });
    if (u.type === 'aa' && combat) fail('aaNoCombat');
  }
  // a crossing whose river stretch enemy warships hold
  const last = path.length > 1 ? path[path.length - 2] : start, dest0 = path[path.length - 1];
  const blocked = blockade(s, last, dest0, p);
  for (let k = 0; k < path.length - 1; k++) {
    const z = blockade(s, k ? path[k - 1] : start, path[k], p);
    if (z) fail('blockaded', { where: name(path[k]), river: name(z) });
  }
  if (blocked && !(combat && holdsRiver(s, blocked, p, false))) fail(combat ? 'blockadedCombat' : 'blockaded', { where: name(dest0), river: name(blocked) });
  if (combat) {
    const dest = path[path.length - 1];
    if (!enemyOrNeutral(s, dest, p) && !enemiesAt(s, dest, p).length) fail('combatLand');
    if (path.length === 2) {
      const mid = path[0];
      if (isNeutral(s, mid)) fail('blitzNeutral');
      if (enemiesAt(s, mid, p).length) fail('blitzStop', { where: name(mid) });
      if (!friendlyTerritory(s, mid, p)) {
        if (us.some(u => !hasTag(u.type, 'blitz'))) fail('blitzArmor');
        capture(c, p, mid, 'blitz');
      }
    }
    if (isNeutral(s, dest)) { payNeutral(c, p, dest); capture(c, p, dest, 'neutral'); }
  } else {
    for (const t of path) {
      if (!friendlyTerritory(s, t, p)) fail('notFriendly', { where: name(t) });
      if (enemiesAt(s, t, p).length) fail('holdsEnemy', { where: name(t) });
    }
  }
  const from = path.length > 1 ? path[path.length - 2] : start;
  if (blocked) {
    // the crossing waits on the bank for the battle on the river
    for (const u of us) { u.at = from; u.pendingLanding = dest0; u.crossing = blocked; u.moved += pathCost; u.from = from; u.phaseMoved = 'combat'; }
    log(c, 'crossingWaits', { where: name(dest0), river: name(blocked) });
    return;
  }
  for (const u of us) { u.at = path[path.length - 1]; u.moved += pathCost; u.from = from; u.phaseMoved = combat ? 'combat' : 'noncombat'; }
}

function moveSea(c: Ctx, p: Power, us: Unit[], start: string, path: string[], combat: boolean) {
  const s = c.s;
  let prev = start;
  for (const z of path) {
    if (!isZone(z)) fail('shipsAtSea');
    if (!seaNeighbors(prev).has(z) && !(canalBetween(prev, z) && canalOpen(s, prev, z, p))) {
      const canal = canalBetween(prev, z);
      if (canal) fail('canalClosed', { canal: canalMsg(canal) }); else fail('notBorder', { a: name(prev), b: name(z) });
    }
    prev = z;
  }
  for (const z of path.slice(0, -1)) if (enemiesAt(s, z, p).length) fail('seaBlocked', { where: name(z) });
  const dest = path[path.length - 1];
  if (!combat && enemiesAt(s, dest, p).length) fail('seaNonCombatEnemy');
  for (const u of us) {
    if (u.done) fail('transportDone');
    if (!combat && u.phaseMoved === 'combat') fail('shipsMovedInCombat');
    if (moveValue(u.type, s.tech[p]) - u.moved < path.length) fail('tooFar', { unit: U(u.type) });
  }
  const from = path.length > 1 ? path[path.length - 2] : start;
  for (const u of us) {
    u.at = dest; u.moved += path.length; u.from = from; u.phaseMoved = combat ? 'combat' : 'noncombat';
    for (const cargo of s.units) {
      if (cargo.onTransport === u.id) cargo.at = dest;
      if (cargo.onCarrier === u.id && cargo.moved === 0) { cargo.at = dest; cargo.moved = 99; } // carried fighters cannot also fly this turn
    }
  }
}

function moveAir(c: Ctx, p: Power, us: Unit[], start: string, path: string[], combat: boolean, sbr: boolean) {
  const s = c.s;
  let prev = start;
  for (const x of path) { if (!allNeighbors(prev).includes(x)) fail('notNext', { a: name(prev), b: name(x) }); prev = x; }
  const dest = path[path.length - 1];
  for (const u of us) if (moveValue(u.type, s.tech[p]) - u.moved < path.length) fail('noRange', { unit: U(u.type) });
  if (sbr && us.some(u => u.type !== 'bmb')) fail('sbrBombers');
  if (combat) {
    if (isNeutral(s, dest)) fail('airNeutral');
    const target = sbr ? (enemyOrNeutral(s, dest, p) && s.ic[dest]) : enemiesAt(s, dest, p).length > 0;
    if (!target) fail(sbr ? 'sbrTarget' : 'airTarget');
    for (const u of us) {
      const left = moveValue(u.type, s.tech[p]) - u.moved - path.length;
      if (!distanceWithin(dest, landingSpots(s, p, u.type === 'ftr'), left))
        fail('kamikaze', { where: name(dest), unit: U(u.type) });
    }
    for (const x of path.slice(0, -1)) {
      if (isNeutral(s, x)) payNeutral(c, p, x);
      const aa = s.units.find(u => u.at === x && u.type === 'aa' && sideOf(u.owner) !== sideOf(p));
      if (aa) aaFire(c, p, us.filter(u => s.units.includes(u)), m('dice.aaOver', { where: name(x) }), null);
    }
  } else {
    if (path.some(x => isNeutral(s, x) && !s.violated[x])) fail('airNeutralFly');
    const ok = friendlyTerritory(s, dest, p) ? !s.capturedThisTurn.includes(dest)
      : isZone(dest) && us.every(u => u.type === 'ftr') && carrierRoom(s, dest, p) >= us.length;
    if (!ok) fail(s.capturedThisTurn.includes(dest) ? 'airCaptured' : 'airLand');
  }
  const from = path.length > 1 ? path[path.length - 2] : start;
  for (const u of us) {
    if (!s.units.includes(u)) continue;
    u.onCarrier = undefined;
    u.at = dest; u.moved += path.length; u.from = from; u.phaseMoved = combat ? 'combat' : 'noncombat'; u.sbr = sbr || undefined;
    if (!combat && isZone(dest)) u.onCarrier = s.units.find(cv => cv.at === dest && cv.type === 'cv' && sideOf(cv.owner) === sideOf(p) && s.units.filter(f => f.onCarrier === cv.id).length < 2)?.id;
  }
}

function aaFire(c: Ctx, p: Power, planes: Unit[], label: Msg, battle: number | null) {
  const s = c.s;
  const dr: DiceRoll = { who: 'defender', label, dice: [] };
  let hits = 0;
  for (const pl of planes) { const v = roll(s); dr.dice.push({ unit: pl.id, type: 'aa', value: v, need: 1, hit: v === 1 }); if (v === 1) hits++; }
  c.ev.push({ kind: 'dice', msg: label, roll: dr, battle: battle ?? undefined });
  if (!hits) return 0;
  if (battle === null || hits >= planes.length || new Set(planes.map(u => u.type)).size === 1) {
    for (const pl of pickLosses(planes, hits)) destroy(c, pl, 'shotDown');
  } else {
    s.decision = { kind: 'aaCasualties', battle, by: p, count: hits, eligible: planes.map(u => u.id), note: m('note.aa', { n: hits }) };
  }
  return hits;
}

function load(c: Ctx, p: Power, ids: number[], trId: number) {
  const s = c.s;
  if (s.phase !== 'combatMove' && s.phase !== 'nonCombatMove') fail('loadPhase');
  const tr = unitById(s, trId);
  if (!tr || tr.type !== 'tr') fail('loadChoose');
  if (sideOf(tr!.owner) !== sideOf(p)) fail('loadAlly');
  if (tr!.owner === p && tr!.done) fail('transportDone');
  const us = ids.map(id => unitById(s, id) ?? fail('unknownUnit'));
  for (const u of us) {
    if (u.owner !== p) fail('loadOwn');
    if (!isLand(u.type)) fail('loadLandOnly');
    if (!isTerritory(u.at) || !coastOf(u.at).has(tr!.at)) fail('notCoast', { a: name(u.at), b: name(tr!.at) });
    if (u.moved > 0 || u.cargoDone) fail('loadMoved');
    if (enemiesAt(s, tr!.at, p).length) fail('loadContested');
  }
  const cargo = [...cargoOf(s, tr!).map(u => u.type), ...us.map(u => u.type)].sort((a, b) => (a === 'inf' ? 0 : 1) - (b === 'inf' ? 0 : 1)) as UnitType[];
  if (!cargoFits(cargo)) fail('cargo');
  for (const u of us) { u.from = u.at; u.at = tr!.at; u.onTransport = tr!.id; u.cargoDone = true; u.moved = UNITS[u.type].move; u.phaseMoved = s.phase === 'combatMove' ? 'combat' : 'noncombat'; }
}

function unload(c: Ctx, p: Power, ids: number[], to: string) {
  const s = c.s;
  const combat = s.phase === 'combatMove';
  if (!combat && s.phase !== 'nonCombatMove') fail('unloadPhase');
  const us = ids.map(id => unitById(s, id) ?? fail('unknownUnit'));
  const tr = unitById(s, us[0].onTransport ?? -1) ?? fail('unloadNotAboard');
  for (const u of us) {
    if (u.owner !== p) fail('unloadOwn');
    if (u.onTransport !== tr.id) fail('unloadOne');
    if (!combat && u.phaseMoved === 'combat') fail('unloadAfterCombat');
  }
  if (!coastOf(tr.at).has(to)) fail('notCoast', { a: name(to), b: name(tr.at) });
  if (combat) {
    if (!enemyOrNeutral(s, to, p) && !enemiesAt(s, to, p).length) fail('unloadCombat');
    if (isNeutral(s, to)) { payNeutral(c, p, to); capture(c, p, to, 'neutral'); }
  } else if (!friendlyTerritory(s, to, p)) fail('unloadFriendly');
  const contested = enemiesAt(s, tr.at, p).length > 0;
  for (const u of us) {
    u.cargoDone = true; u.phaseMoved = combat ? 'combat' : 'noncombat';
    if (contested) { u.pendingLanding = to; continue; }
    u.at = to; u.onTransport = undefined; u.from = tr.at; u.amphibious = combat || undefined;
  }
  if (tr.owner === p) tr.done = true;
  if (contested) log(c, 'landingWaits', { where: name(to), sea: name(tr.at) });
}

function rocket(c: Ctx, p: Power, from: string, target: string) {
  const s = c.s;
  if (s.phase !== 'combat') fail('rocketPhase');
  if (!s.tech[p].includes('rockets')) fail('rocketNone');
  if (s.rocketUsed) fail('rocketUsed');
  if (!s.units.some(u => u.at === from && u.type === 'aa' && u.owner === p)) fail('rocketFrom');
  if (!s.ic[target] || !enemyOrNeutral(s, target, p) || isNeutral(s, target)) fail('rocketTarget');
  if (!distanceWithin(from, new Set([target]), 3)) fail('rocketRange');
  const victim = s.owner[target] as Power;
  const v = roll(s), pay = Math.min(v, s.ipc[victim]);
  s.ipc[victim] -= pay; s.rocketUsed = true;
  c.ev.push({ kind: 'dice', msg: m('dice.rocket'), roll: { who: 'attacker', label: m('dice.rocket'), mode: 'total', dice: [{ unit: 0, type: 'aa', value: v, need: 6, hit: true }] } });
  log(c, 'rocket', { from: name(from), where: name(target), who: P(victim), cost: $(pay) });
}

// ---------- capture ----------
function capture(c: Ctx, p: Power, t: string, how: 'battle' | 'blitz' | 'neutral' | 'walk') {
  const s = c.s;
  const prev = s.owner[t];
  const orig = TERRITORY[t].owner;
  let newOwner: Power = p;
  if (orig && orig !== p && sideOf(orig) === sideOf(p) && (s.owner[CAPITAL[orig]] === orig || CAPITAL[orig] === t)) newOwner = orig;
  s.owner[t] = newOwner;
  if (!s.capturedThisTurn.includes(t)) s.capturedThisTurn.push(t);
  if (s.ic[t]) s.ic[t] = TERRITORY[t].ic && newOwner === orig ? 'orig' : 'new';
  for (const u of s.units) if (u.at === t && u.type === 'aa' && sideOf(u.owner) !== sideOf(p)) u.owner = newOwner;
  const verb = how === 'neutral' ? 'occupies' : newOwner !== p ? 'liberates' : 'captures';
  log(c, verb, { who: P(p), where: name(t), for: P(newOwner) }, 'capture', { space: t });
  if (prev && (Object.keys(CAPITAL) as Power[]).some(q => CAPITAL[q] === t && q === prev)) {
    const take = s.ipc[prev];
    s.ipc[p] += take; s.ipc[prev] = 0;
    log(c, 'treasury', { who: P(p), cost: $(take), from: P(prev) }, 'capture', { space: t });
  }
  if (orig && newOwner === orig && CAPITAL[orig] === t) {
    // capital liberated: its owner gets back its other territories held by allies
    for (const id in TERRITORY) if (TERRITORY[id].owner === orig && s.owner[id] && s.owner[id] !== orig && sideOf(s.owner[id] as Power) === sideOf(orig)) s.owner[id] = orig;
  }
}

/** remove a unit; why is a message key under 'lost.' */
function destroy(c: Ctx, u: Unit, why: string, p?: Record<string, Param>) {
  const s = c.s;
  const lost = [u, ...s.units.filter(x => x.onTransport === u.id)];
  for (const x of s.units) if (x.onCarrier === u.id) x.onCarrier = undefined;
  s.units = s.units.filter(x => !lost.includes(x));
  c.ev.push({ kind: 'destroyed', msg: m('lost.' + why, { who: P(u.owner), unit: unitName(u), ...p }), space: u.at });
}

// ---------- combat ----------
export function pickLosses(units: Unit[], n: number): Unit[] {
  return [...units].sort((a, b) => LOSS_ORDER.indexOf(a.type) - LOSS_ORDER.indexOf(b.type)).slice(0, n);
}
function battleById(s: GameState, id: number) { return s.battles.find(b => b.id === id) ?? fail('noBattle'); }

export function attackersOf(s: GameState, b: Battle): Unit[] {
  return s.units.filter(u => u.at === b.at && u.owner === b.attacker && !u.onTransport && !u.pendingLanding && u.type !== 'aa'
    && (b.kind === 'sbr' ? !!u.sbr : !u.sbr));
}
export function defendersOf(s: GameState, b: Battle): Unit[] {
  if (b.kind === 'sbr') return [];
  return s.units.filter(u => u.at === b.at && sideOf(u.owner) !== sideOf(b.attacker) && !u.onTransport && u.type !== 'aa');
}
function defendingPower(s: GameState, b: Battle): Power {
  const d = s.units.filter(u => u.at === b.at && sideOf(u.owner) !== sideOf(b.attacker));
  const own = s.owner[b.at];
  if (own && d.some(u => u.owner === own)) return own;
  const count: Record<Power, number> = {};
  for (const u of d) count[u.owner] = (count[u.owner] ?? 0) + 1;
  return (Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] as Power) ?? own ?? b.attacker;
}

function createBattles(c: Ctx, p: Power) {
  const s = c.s;
  const spaces = new Set(s.units.filter(u => u.owner === p).map(u => u.pendingLanding ?? u.at));
  const sea: Battle[] = [], sbr: Battle[] = [], land: Battle[] = [];
  const mk = (at: string, kind: Battle['kind']): Battle => ({ id: s.nextBattleId++, at, kind, attacker: p, round: 0, step: 'start', pendingHits: [], defenderLosses: [], rolls: [] });
  for (const at of spaces) {
    if (isZone(at)) { if (enemiesAt(s, at, p).length) sea.push(mk(at, 'sea')); continue; }
    if (friendlyTerritory(s, at, p)) continue;
    if (s.units.some(u => u.at === at && u.owner === p && u.sbr)) sbr.push(mk(at, 'sbr'));
    const comers = s.units.filter(u => u.owner === p && !u.sbr && (u.at === at || u.pendingLanding === at));
    if (comers.length) land.push(mk(at, 'land'));
  }
  for (const b of land) {
    const zones = new Set(s.units.filter(u => u.pendingLanding === b.at).map(u => u.crossing ?? u.at));
    const dep = sea.find(x => zones.has(x.at));
    if (dep) b.dependsOn = dep.id;
    // battleships in a zone the assault came from, with no sea battle there, give one-shot support
    const fromZones = new Set(s.units.filter(u => u.owner === p && u.amphibious && u.at === b.at).map(u => u.from as string));
    for (const z of fromZones) if (!sea.some(x => x.at === z))
      for (const bb of s.units.filter(u => u.at === z && u.owner === p && u.type === 'bb' && !u.bbSupport)) { bb.bbSupport = b.at; bb.phaseMoved = 'combat'; }
  }
  s.battles = [...sea, ...sbr, ...land];
  for (const b of s.battles) offend(c, p, b);
  for (const b of s.battles) log(c, b.kind === 'sbr' ? 'raid' : 'battle', { where: name(b.at) }, 'battle', { battle: b.id, space: b.at });
}

function battleStep(c: Ctx, id: number) {
  const s = c.s;
  if (s.phase !== 'combat') fail('battlePhase');
  const b = battleById(s, id);
  if (b.step === 'done') fail('battleOver');
  const active = s.battles.find(x => x.step !== 'start' && x.step !== 'done');
  if (active && active.id !== b.id) fail('battleFinishFirst', { where: name(active.at) });
  if (b.dependsOn && battleById(s, b.dependsOn).step !== 'done') fail('battleSeaFirst', { where: name(battleById(s, b.dependsOn).at) });
  advance(c, b);
}

/** run the battle until it needs a decision or ends */
function advance(c: Ctx, b: Battle) {
  const s = c.s;
  for (let guard = 0; guard < 500 && !s.decision && b.step !== 'done'; guard++) stepOnce(c, b);
}

function rollFor(c: Ctx, b: Battle, who: 'attacker' | 'defender', units: Unit[], label: Msg): { hits: number; subHits: number } {
  const s = c.s;
  const dr: DiceRoll = { who, label, dice: [] };
  let hits = 0, subHits = 0;
  const needs = hitNumbers(s, b, who, units);
  for (const u of units) {
    const tech = s.tech[u.owner] ?? [];
    const final = needs.get(u.id)!.need;
    if (final <= 0) continue;
    const n = who === 'attacker' && u.type === 'bmb' && tech.includes('heavyBombers') ? 3 : 1;
    for (let k = 0; k < n; k++) {
      const v = roll(s), hit = v <= final;
      dr.dice.push({ unit: u.id, type: u.type, value: v, need: final, hit });
      if (hit) { if (u.type === 'sub') subHits++; else hits++; }
    }
  }
  if (dr.dice.length) { b.rolls.push(dr); c.ev.push({ kind: 'dice', msg: m('ev.rollIn', { roll: label, where: name(b.at) }), roll: dr, battle: b.id }); }
  return { hits, subHits };
}

/**
 * The number each unit needs to hit in this battle right now: its attack or defence value, with the
 * terrain, walls and river or pass bonus for defenders, the cavalry terrain penalty for attackers
 * (unless a cavalry commander leads them), the chariot terrain penalty on both sides, and +1 for the units a general leads (generals.ts).
 * Used for the dice and shown on the battle board.
 */
export function hitNumbers(s: GameState, b: Pick<Battle, 'at' | 'attacker' | 'round' | 'kind'>, who: 'attacker' | 'defender', units: Unit[]): Map<number, { base: number; need: number; led: boolean }> {
  const cmd = command(s, b, who);
  const led = ledUnits(s, units, who, cmd.lead, cmd.traits.has('cavalry'));
  const cavalryPenalty = cmd.traits.has('cavalry') ? 0 : terrainSpec(b.at).cavalry ?? 0;
  // a cavalry commander drives his attacking chariots through rough ground too
  const chariotPenalty = who === 'attacker' && cmd.traits.has('cavalry') ? 0 : terrainSpec(b.at).chariot ?? 0;
  const out = new Map<number, { base: number; need: number; led: boolean }>();
  const bonus = b.kind === 'land' && who === 'defender' ? defenseBonus(s, b) : 0;
  for (const u of units) {
    const tech = s.tech[u.owner] ?? [];
    const base = who === 'attacker' ? attackValue(u.type, tech) : defenseValue(u.type, tech);
    let need = base;
    const rough = hasTag(u.type, 'chariot') ? chariotPenalty : 0;
    if (base > 0 && b.kind === 'land') need = who === 'defender' ? withBonus(base, isLand(u.type) ? bonus + rough : 0)
      : withBonus(base, (hasTag(u.type, 'cavalry') ? cavalryPenalty : 0) + rough);
    const isLed = base > 0 && led.has(u.id);
    out.set(u.id, { base, need: isLed ? withBonus(need, 1) : need, led: isLed });
  }
  return out;
}

/**
 * The units a general leads in this roll: the side's best general lifts the hit numbers of
 * twice the leadership in units by one, weakest first (generals themselves excluded);
 * with a cavalry commander, cavalry first. `lead` defaults to the best leadership among the units.
 */
export function ledUnits(s: GameState, units: Unit[], who: 'attacker' | 'defender', lead = Math.max(0, ...units.map(leadership)), cavalryFirst = false): Set<number> {
  if (!lead) return new Set();
  const value = (u: Unit) => who === 'attacker' ? attackValue(u.type, s.tech[u.owner] ?? []) : defenseValue(u.type, s.tech[u.owner] ?? []);
  const cav = (u: Unit) => cavalryFirst && (hasTag(u.type, 'cavalry') || hasTag(u.type, 'chariot')) ? 0 : 1;
  const led = units.filter(u => !hasTag(u.type, 'general') && value(u) > 0).sort((a, b) => cav(a) - cav(b) || value(a) - value(b)).slice(0, 2 * lead);
  return new Set(led.map(u => u.id));
}

/**
 * Bonus to defending land units' hit numbers in a land battle: the space's terrain and walled city,
 * and in the first round a river or pass that every attacking land unit came across (unless a
 * strategist leads the attack).
 */
export function defenseBonus(s: GameState, b: Pick<Battle, 'at' | 'attacker' | 'round'>): number {
  const city = wallStrength(b.at) ? wallsLeft(s, b.at) > 0 : hasPoint(b.at, 'city');
  let bonus = terrainSpec(b.at).defense + (city ? CITY_DEFENSE : 0);
  if (b.round <= 1) {
    const att = s.units.filter(u => u.at === b.at && u.owner === b.attacker && isLand(u.type) && !u.onTransport);
    if (att.length && !hasTrait(att, 'strategist')) bonus += Math.min(...att.map(u => {
      const x = u.amphibious || !u.from ? undefined : borderBetween(u.from, b.at);
      return !x ? 0 : x.kind === 'pass' ? BORDER_DEFENSE.pass : x.ford ? 0 : BORDER_DEFENSE.river;
    }));
  }
  return bonus;
}

function stepOnce(c: Ctx, b: Battle) {
  const s = c.s;
  const A = () => attackersOf(s, b), D = () => defendersOf(s, b);
  switch (b.step) {
    case 'start': {
      if (b.kind === 'land' && b.dependsOn) {
        const dep = battleById(s, b.dependsOn);
        const zoneClear = dep.result === 'attackerWins';
        for (const u of s.units.filter(x => x.pendingLanding === b.at)) {
          if (u.crossing) {
            // a river crossing: over the river if it was won (river bonus as usual), otherwise it stays on the bank
            if (zoneClear) { u.at = b.at; } else log(c, 'crossingFails', { who: P(u.owner), unit: unitName(u), where: name(b.at) });
            u.crossing = undefined;
          } else if (zoneClear && !enemiesAt(s, u.at, b.attacker).length) { u.from = u.at; u.at = b.at; u.onTransport = undefined; u.amphibious = true; }
          u.pendingLanding = undefined;
        }
      }
      b.round = 1;
      if (b.kind === 'sbr') { b.step = 'aa'; return; }
      if (!A().length) { b.step = 'done'; b.result = 'defenderWins'; return; }
      if (b.kind === 'land' && !D().length && !A().some(u => isAir(u.type))) { finishLand(c, b); return; }
      b.step = b.kind === 'land' ? 'support' : 'subs';
      return;
    }
    case 'support': {
      const bbs = s.units.filter(u => u.bbSupport === b.at && u.owner === b.attacker);
      b.step = 'aa';
      if (!bbs.length) return;
      const { hits } = rollFor(c, b, 'attacker', bbs, m('dice.bbSupport'));
      for (const bb of bbs) bb.bbSupport = undefined;
      if (hits) askCasualties(c, b, 'defender', hits, false, 'mark');
      return;
    }
    case 'aa': {
      b.step = 'attack';
      const planes = A().filter(u => isAir(u.type));
      const hasAA = s.units.some(u => u.at === b.at && u.type === 'aa' && sideOf(u.owner) !== sideOf(b.attacker));
      if (hasAA && planes.length) aaFire(c, b.attacker, planes, m('dice.aa'), b.id);
      return;
    }
    case 'subs': {
      b.step = 'attack';
      const subs = A().filter(u => u.type === 'sub');
      if (!subs.length) return;
      const { subHits } = rollFor(c, b, 'attacker', subs, m('dice.subStrike'));
      if (subHits) askCasualties(c, b, 'defender', subHits, true, 'remove');
      return;
    }
    case 'attack': {
      b.step = 'defend';
      if (b.kind === 'sbr') {
        const bombers = A();
        const dr: DiceRoll = { who: 'attacker', label: m('dice.bombing'), mode: 'total', dice: [] };
        let sum = 0;
        for (const u of bombers) for (let k = 0; k < (s.tech[u.owner].includes('heavyBombers') ? 3 : 1); k++) { const v = roll(s); sum += v; dr.dice.push({ unit: u.id, type: 'bmb', value: v, need: 6, hit: true }); }
        if (dr.dice.length) { b.rolls.push(dr); c.ev.push({ kind: 'dice', msg: m('ev.bombing', { where: name(b.at) }), roll: dr, battle: b.id }); }
        const victim = s.owner[b.at] as Power;
        const pay = Math.min(sum, s.ipc[victim]);
        s.ipc[victim] -= pay;
        if (bombers.length) log(c, 'bombed', { where: name(b.at), who: P(victim), cost: $(pay) });
        b.step = 'done'; b.result = 'attackerWins';
        return;
      }
      if (b.kind === 'land' && (!D().length || !A().length)) { finishLand(c, b); return; }
      const walled = b.kind === 'land' && wallsLeft(s, b.at) > 0;
      if (walled) {
        // siege engines (and siege experts) batter the walls before the assault
        const engines = A().filter(u => engineDamage(s, u) > 0);
        const fell = damageWalls(s, b.at, engines.reduce((x, u) => x + engineDamage(s, u), 0));
        if (fell) log(c, 'siegeEngines', { where: name(b.at), n: fell, left: wallsLeft(s, b.at) });
      }
      const shooters = A().filter(u => !(b.kind === 'sea' && u.type === 'sub'));
      const { hits, subHits } = rollFor(c, b, 'attacker', shooters, m('dice.attackerFires'));
      let total = hits + subHits;
      if (walled && total && wallsLeft(s, b.at) > 0) {
        // the walls take the first hits
        const held = damageWalls(s, b.at, total);
        total -= held;
        log(c, 'wallsHold', { where: name(b.at), n: held, left: wallsLeft(s, b.at) });
      }
      if (walled && !wallsLeft(s, b.at)) log(c, 'wallsBreached', { where: name(b.at) });
      if (total) askCasualties(c, b, 'defender', total, false, 'mark');
      return;
    }
    case 'defend': {
      b.step = 'end';
      const { hits, subHits } = rollFor(c, b, 'defender', D(), m('dice.defenderFires'));
      if (subHits) b.pendingHits.push({ on: 'attacker', count: subHits, noAir: true });
      if (hits) b.pendingHits.push({ on: 'attacker', count: hits });
      nextPendingHits(c, b);
      return;
    }
    case 'end': {
      for (const id of b.defenderLosses) { const u = unitById(s, id); if (u) destroy(c, u, 'destroyed'); }
      b.defenderLosses = [];
      const a = A(), d = D();
      const canHurt = (shooters: Unit[], targets: Unit[], who: 'attacker' | 'defender') => shooters.some(u => {
        const v = who === 'attacker' ? attackValue(u.type, s.tech[u.owner]) : defenseValue(u.type, s.tech[u.owner]);
        return v > 0 && targets.some(t => !(u.type === 'sub' && isAir(t.type)));
      });
      if (!a.length || !d.length) { b.kind === 'land' ? finishLand(c, b) : finishSea(c, b); return; }
      if (!canHurt(a, d, 'attacker') && !canHurt(d, a, 'defender')) { b.result = 'draw'; b.step = 'done'; log(c, 'stalemate', { where: name(b.at) }); afterSea(c, b); return; }
      b.round++;
      if (b.kind === 'sea') {
        const subs = a.filter(u => u.type === 'sub');
        const opts = subWithdrawOptions(s, b, 'attacker');
        if (subs.length && opts.length) { s.decision = { kind: 'subWithdraw', battle: b.id, by: b.attacker, side: 'attacker', subs: subs.map(u => u.id), options: opts }; b.step = 'subs'; return; }
        const dsubs = d.filter(u => u.type === 'sub'), dopts = subWithdrawOptions(s, b, 'defender');
        if (dsubs.length && dopts.length) { s.decision = { kind: 'subWithdraw', battle: b.id, by: dsubs[0].owner, side: 'defender', subs: dsubs.map(u => u.id), options: dopts }; b.step = 'subs'; return; }
      }
      const opts = retreatOptions(s, b);
      if (opts.length) { s.decision = { kind: 'retreat', battle: b.id, by: b.attacker, options: opts }; b.step = b.kind === 'sea' ? 'subs' : 'attack'; return; }
      b.step = b.kind === 'sea' ? 'subs' : 'attack';
      return;
    }
  }
}

function askCasualties(c: Ctx, b: Battle, on: 'attacker' | 'defender', count: number, noAir: boolean, mode: 'mark' | 'remove') {
  const s = c.s;
  let pool = on === 'attacker' ? attackersOf(s, b) : defendersOf(s, b).filter(u => !b.defenderLosses.includes(u.id));
  if (noAir) pool = pool.filter(u => !isAir(u.type));
  const by = on === 'attacker' ? b.attacker : defendingPower(s, b);
  const n = Math.min(count, pool.length);
  if (!n) return;
  const auto = !isPlaying(by); // a minor power: losses are taken for it
  const apply = (ids: number[]) => {
    if (mode === 'mark') b.defenderLosses.push(...ids);
    else for (const id of ids) { const u = unitById(s, id); if (u) destroy(c, u, 'destroyed'); }
  };
  if (auto || n === pool.length || new Set(pool.map(u => u.type + (u.name ?? ''))).size === 1) { apply(pickLosses(pool, n).map(u => u.id)); return; }
  s.decision = { kind: 'casualties', battle: b.id, by, count: n, eligible: pool.map(u => u.id), note: m(mode === 'mark' ? 'note.mark' : 'note.remove') };
  (s.decision as Decision & { mode?: string }).mode = mode;
}

function nextPendingHits(c: Ctx, b: Battle) {
  while (!c.s.decision && b.pendingHits.length) {
    const h = b.pendingHits.shift()!;
    askCasualties(c, b, h.on, h.count, !!h.noAir, 'remove');
  }
}

function chooseCasualties(c: Ctx, ids: number[]) {
  const s = c.s, d = s.decision;
  if (!d || (d.kind !== 'casualties' && d.kind !== 'aaCasualties')) fail('noCasualties');
  const dd = d as Extract<Decision, { kind: 'casualties' | 'aaCasualties' }> & { mode?: string };
  if (new Set(ids).size !== dd.count || ids.some(id => !dd.eligible.includes(id))) fail('casualtyCount', { n: dd.count });
  const b = battleById(s, dd.battle);
  s.decision = null;
  if (dd.kind === 'casualties' && dd.mode === 'mark') b.defenderLosses.push(...ids);
  else for (const id of ids) { const u = unitById(s, id); if (u) destroy(c, u, dd.kind === 'aaCasualties' ? 'shotDown' : 'destroyed'); }
  nextPendingHits(c, b);
  advance(c, b);
}

function retreatOptions(s: GameState, b: Battle): string[] {
  const att = attackersOf(s, b);
  if (b.kind === 'land') {
    if (att.some(u => u.amphibious)) return [];
    const froms = new Set(att.filter(u => isLand(u.type)).map(u => u.from).filter(Boolean) as string[]);
    if (!froms.size) for (const u of att) if (u.from) froms.add(u.from);
    return [...froms].filter(t => isTerritory(t) && friendlyTerritory(s, t, b.attacker) && !enemiesAt(s, t, b.attacker).length && landNeighbors(b.at).has(t));
  }
  const froms = new Set(att.filter(u => isSea(u.type)).map(u => u.from).filter(Boolean) as string[]);
  return [...froms].filter(z => isZone(z) && friendlyZone(s, z, b.attacker));
}
function subWithdrawOptions(s: GameState, b: Battle, who: 'attacker' | 'defender'): string[] {
  if (who === 'attacker') {
    const froms = new Set(attackersOf(s, b).filter(u => isSea(u.type)).map(u => u.from).filter(Boolean) as string[]);
    return [...froms].filter(z => isZone(z) && seaNeighbors(b.at).has(z) && friendlyZone(s, z, b.attacker));
  }
  const dp = defendingPower(s, b);
  return [...seaNeighbors(b.at)].filter(z => friendlyZone(s, z, dp));
}

function chooseRetreat(c: Ctx, to: string | null) {
  const s = c.s, d = s.decision;
  if (!d || d.kind !== 'retreat') fail('noRetreat');
  const dd = d as Extract<Decision, { kind: 'retreat' }>;
  const b = battleById(s, dd.battle);
  s.decision = null;
  if (to === null) { advance(c, b); return; }
  if (!dd.options.includes(to)) fail('retreatWhere');
  for (const u of attackersOf(s, b)) {
    u.at = to;
    for (const x of s.units) if (x.onTransport === u.id || x.onCarrier === u.id) x.at = to;
  }
  b.result = 'retreated'; b.step = 'done';
  log(c, 'retreat', { who: P(b.attacker), from: name(b.at), to: name(to) });
  if (b.kind === 'sea') afterSea(c, b);
}

function chooseSubWithdraw(c: Ctx, to: string | null) {
  const s = c.s, d = s.decision;
  if (!d || d.kind !== 'subWithdraw') fail('noSubDecision');
  const dd = d as Extract<Decision, { kind: 'subWithdraw' }>;
  const b = battleById(s, dd.battle);
  s.decision = null;
  if (to !== null) {
    if (!dd.options.includes(to)) fail('withdrawWhere');
    for (const id of dd.subs) { const u = unitById(s, id); if (u) u.at = to; }
    log(c, 'subsWithdraw', { from: name(b.at), to: name(to) });
  }
  const a = attackersOf(s, b), dd2 = defendersOf(s, b);
  if (!a.length || !dd2.length) { finishSea(c, b); return; }
  if (dd.side === 'attacker') {
    const dsubs = dd2.filter(u => u.type === 'sub'), dopts = subWithdrawOptions(s, b, 'defender');
    if (dsubs.length && dopts.length) { s.decision = { kind: 'subWithdraw', battle: b.id, by: dsubs[0].owner, side: 'defender', subs: dsubs.map(u => u.id), options: dopts }; return; }
  }
  const opts = retreatOptions(s, b);
  if (opts.length) { s.decision = { kind: 'retreat', battle: b.id, by: b.attacker, options: opts }; return; }
  advance(c, b);
}

function finishLand(c: Ctx, b: Battle) {
  const s = c.s;
  const a = attackersOf(s, b), d = defendersOf(s, b);
  b.step = 'done';
  if (d.length) { b.result = 'defenderWins'; log(c, 'attackFails', { where: name(b.at) }); return; }
  if (!a.length) { b.result = 'draw'; log(c, 'bothDestroyed', { where: name(b.at) }); return; }
  if (!a.some(u => isLand(u.type))) { b.result = 'defenderWins'; log(c, 'onlyPlanes', { where: name(b.at) }); return; }
  b.result = 'attackerWins';
  capture(c, b.attacker, b.at, 'battle');
}

function finishSea(c: Ctx, b: Battle) {
  const s = c.s;
  const a = attackersOf(s, b), d = defendersOf(s, b);
  b.step = 'done';
  b.result = !d.length && a.length ? 'attackerWins' : !a.length && d.length ? 'defenderWins' : 'draw';
  log(c, b.result === 'attackerWins' ? 'seaCleared' : b.result === 'defenderWins' ? 'seaBeaten' : 'seaDraw', { who: P(b.attacker), where: name(b.at) });
  afterSea(c, b);
}

/** defending fighters whose carriers were sunk must land on a friendly island in the zone, or are lost */
function afterSea(c: Ctx, b: Battle) {
  const s = c.s;
  const sides = new Set(s.units.filter(u => u.at === b.at).map(u => sideOf(u.owner)));
  for (const sd of sides) {
    const p0 = s.units.find(u => u.at === b.at && sideOf(u.owner) === sd)!.owner;
    let room = carrierRoom(s, b.at, p0);
    if (room >= 0) continue;
    const ftrs = s.units.filter(u => u.at === b.at && u.type === 'ftr' && sideOf(u.owner) === sd && u.owner !== b.attacker);
    const island = [...coastOf(b.at)].find(t => TERRITORY[t].island && friendlyTerritory(s, t, p0));
    for (const f of ftrs) { if (room >= 0) break; if (island) { f.at = island; f.onCarrier = undefined; } else destroy(c, f, 'noCarrier'); room++; }
  }
}

// ---------- end of phases ----------
function endPhase(c: Ctx, p: Power) {
  const s = c.s;
  if (s.winner) fail('warOver');
  switch (s.phase) {
    case 'research': s.phase = 'purchase'; break;
    case 'purchase': {
      const bought = (Object.entries(s.purchases) as [Buyable, number][]).filter(([, n]) => n > 0);
      if (bought.length) log(c, 'buys', { who: P(p), what: bought.map(([k, n]) => m('count', { n, unit: k === 'ic' ? m('unit.ic') : U(k) })) });
      s.phase = 'combatMove';
      break;
    }
    case 'combatMove':
      s.phase = 'combat';
      createBattles(c, p);
      break;
    case 'combat': {
      const open = s.battles.filter(b => b.step !== 'done');
      if (open.length) fail('battlesLeft', { where: open.map(b => name(b.at)) });
      s.battles = [];
      for (const u of s.units) { u.pendingLanding = undefined; u.crossing = undefined; u.bbSupport = undefined; }
      s.phase = 'nonCombatMove';
      break;
    }
    case 'nonCombatMove':
      landAircraft(c, p);
      s.phase = 'place';
      break;
    case 'place':
      endTurn(c, p);
      return;
    default: fail('nothingToEnd');
  }
  c.ev.push({ kind: 'phase', msg: m('phase.' + s.phase) });
}

function landAircraft(c: Ctx, p: Power) {
  const s = c.s;
  for (const u of s.units.filter(x => x.owner === p && isAir(x.type))) {
    u.sbr = undefined;
    if (isTerritory(u.at)) {
      if (!friendlyTerritory(s, u.at, p) || (s.capturedThisTurn.includes(u.at) && u.phaseMoved)) destroy(c, u, 'crash', { where: name(u.at) });
    } else if (u.type === 'bmb') destroy(c, u, 'lostAtSea', { where: name(u.at) });
  }
  const zones = new Set(s.units.filter(x => x.owner === p && x.type === 'ftr' && isZone(x.at)).map(x => x.at));
  for (const z of zones) {
    let room = carrierRoom(s, z, p);
    for (const f of s.units.filter(x => x.at === z && x.type === 'ftr' && x.owner === p).reverse()) { if (room >= 0) break; destroy(c, f, 'noRoom', { where: name(z) }); room++; }
    for (const f of s.units.filter(x => x.at === z && x.type === 'ftr' && !x.onCarrier)) {
      const cv = s.units.find(cv => cv.at === z && cv.type === 'cv' && sideOf(cv.owner) === sideOf(f.owner) && s.units.filter(g => g.onCarrier === cv.id).length < 2);
      if (cv) f.onCarrier = cv.id;
    }
  }
}

// ---------- phase 5: placement ----------
export function placementCapacity(s: GameState, p: Power, t: string): number {
  if (!s.ic[t] || s.owner[t] !== p || s.turnStartOwner[t] !== p) return 0;
  if (s.ic[t] === 'orig') return Infinity;
  return Math.max(1, TERRITORY[t].ipc) - (s.placedAt[t] ?? 0);
}
function place(c: Ctx, p: Power, type: Buyable, at: string) {
  const s = c.s;
  if (s.phase !== 'place') fail('placePhase');
  if (!(s.purchases[type] ?? 0)) fail('placeNone');
  if (type === 'ic') {
    if (!isTerritory(at) || s.owner[at] !== p || s.turnStartOwner[at] !== p) fail('placeComplexWhere');
    if (s.ic[at]) fail('placeComplexOne');
    s.ic[at] = 'new';
  } else if (isSea(type)) {
    if (!isZone(at)) fail('placeShipsSea');
    const factory = [...coastOf(at)].find(t => placementCapacity(s, p, t) > 0) as string;
    if (!factory) fail('placeShipsComplex');
    if (!s.options.navalPlacementEnemyZones && enemiesAt(s, at, p).length) fail('placeShipsEnemy');
    s.placedAt[factory] = (s.placedAt[factory] ?? 0) + 1;
    s.units.push({ id: s.nextId++, type: type as UnitType, owner: p, at, moved: 0 });
  } else {
    if (placementCapacity(s, p, at) <= 0) fail('placeWhere');
    if (type === 'aa' && s.units.some(u => u.at === at && u.type === 'aa')) fail('placeAaOne');
    s.placedAt[at] = (s.placedAt[at] ?? 0) + 1;
    s.units.push({ id: s.nextId++, type: type as UnitType, owner: p, at, moved: 0 });
  }
  s.purchases[type] = (s.purchases[type] ?? 0) - 1;
}

// ---------- phase 6: income and the next turn ----------
function endTurn(c: Ctx, p: Power) {
  const s = c.s;
  const lost = Object.entries(s.purchases).filter(([, n]) => n && n > 0);
  if (lost.length) log(c, 'unplaced', { who: P(p), what: lost.map(([k, n]) => m('count', { n: n!, unit: k === 'ic' ? m('unit.ic') : U(k) })) });
  if (s.owner[CAPITAL[p]] === p) {
    const inc = nationalProduction(s, p);
    s.ipc[p] += inc;
    log(c, 'income', { who: P(p), cost: $(inc) }, 'income');
  } else log(c, 'noIncome', { who: P(p) }, 'income');
  // offers the state did not answer this turn lapse
  if (s.offers?.some(o => o.to === p)) s.offers = s.offers.filter(o => o.to !== p);
  checkVictory(c, s.turn === TURN_ORDER.length - 1);
  if (s.winner) { s.phase = 'gameOver'; return; }
  s.turn = (s.turn + 1) % TURN_ORDER.length;
  if (s.turn === 0) s.round++;
  beginTurn(c);
}

export function beginTurn(c: { s: GameState; ev: GameEvent[] }) {
  const s = c.s, p = currentPower(s);
  s.turnStartOwner = { ...s.owner };
  s.capturedThisTurn = []; s.rocketUsed = false; s.researchDone = false; s.envoyDone = false; s.offerDone = false; s.reformDone = false; s.purchases = {}; s.placedAt = {}; s.battles = [];
  for (const u of s.units) { u.moved = 0; u.phaseMoved = undefined; u.cargoDone = undefined; u.done = undefined; u.from = undefined; u.amphibious = undefined; u.sbr = undefined; }
  s.phase = 'research';
  // the owner mends its walls (the minor powers at the start of each round)
  repairWalls(s, o => o === p || (s.turn === 0 && !isPlaying(o)));
  const alive = Object.values(s.owner).includes(p) || s.units.some(u => u.owner === p);
  c.ev.push({ kind: 'phase', msg: m('phase.turn') });
  if (!alive) { log(c, 'outOfWar', { who: P(p) }); endTurn(c as Ctx, p); }
}

function checkVictory(c: Ctx, endOfRound: boolean) {
  const s = c.s;
  s.winner = SCN.victory(s, endOfRound, p => nationalProduction(s, p));
  if (s.winner) log(c, 'victory', { side: m('side.' + s.winner.side), reason: s.winner.reason }, 'victory');
}

/** percentage increase in production for each power (Classic "individual winner") */
export function individualScores(s: GameState): Record<Power, number> {
  const out = {} as Record<Power, number>;
  for (const p of TURN_ORDER) out[p] = Math.round((nationalProduction(s, p) / s.startIncome[p] - 1) * 1000) / 10;
  return out;
}

export { UNITS, cost, isAir, isLand, isSea };
export type { Msg };
