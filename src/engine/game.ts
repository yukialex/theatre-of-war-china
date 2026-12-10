import type { Battle, Buyable, Command, Decision, DiceRoll, GameEvent, GameState, Power, Result, Unit, UnitType } from './types';
import {
  TURN_ORDER, SIDE, CAPITAL, POWER_NAME, UNITS, RESEARCH_DIE_COST, NEUTRAL_PENALTY, AXIS_ECONOMIC_TARGET, TECH_TABLE, TECH_NAME,
  LOSS_ORDER, cost, attackValue, defenseValue, moveValue, isLand, isAir, isSea, cargoFits,
} from './rules';
import { TERRITORY, isZone, isTerritory, landNeighbors, seaNeighbors, coastOf, allNeighbors, canalBetween, spaceName } from './board';
import { nationalProduction } from './setup';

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
const name = spaceName;

function roll(s: GameState): number {
  if (s.testDice?.length) return s.testDice.shift()!;
  // mulberry32: seeded so a game can be replayed exactly
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return 1 + Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * 6);
}

class RuleError extends Error {}
const fail = (msg: string): never => { throw new RuleError(msg); };

interface Ctx { s: GameState; ev: GameEvent[] }
function log(c: Ctx, text: string, kind: GameEvent['kind'] = 'log', extra: Partial<GameEvent> = {}) {
  c.s.log.push({ round: c.s.round, power: currentPower(c.s), text });
  c.ev.push({ kind, text, ...extra });
}

// ---------- public entry ----------
export function apply(state: GameState, cmd: Command): Result {
  const c: Ctx = { s: structuredClone(state), ev: [] };
  try {
    if (c.s.winner && cmd.t !== 'endPhase') fail('The war is over.');
    if (c.s.decision && !['casualties', 'retreat', 'subWithdraw'].includes(cmd.t)) fail('A battle decision is waiting: ' + describeDecision(c.s.decision));
    run(c, cmd);
    return { ok: true, state: c.s, events: c.ev };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message, state, events: [] };
    throw e;
  }
}

export function describeDecision(d: Decision): string {
  switch (d.kind) {
    case 'casualties': case 'aaCasualties': return `${POWER_NAME[d.by]} chooses ${d.count} casualt${d.count > 1 ? 'ies' : 'y'}`;
    case 'retreat': return `${POWER_NAME[d.by]} decides whether to retreat`;
    case 'subWithdraw': return `${POWER_NAME[d.by]} decides whether submarines withdraw`;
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
    case 'endPhase': return endPhase(c, p);
  }
}

// ---------- phase 1: weapons development and purchase ----------
function research(c: Ctx, p: Power, dice: number) {
  const s = c.s;
  if (s.phase !== 'research') fail('Weapons development happens before buying units.');
  if (s.researchDone) fail('You have already rolled for weapons this turn.');
  if (!Number.isInteger(dice) || dice < 1) fail('Buy at least one research die.');
  if (dice * RESEARCH_DIE_COST > s.ipc[p]) fail(`${dice} dice cost ${dice * RESEARCH_DIE_COST} IPCs; you have ${s.ipc[p]}.`);
  s.ipc[p] -= dice * RESEARCH_DIE_COST;
  s.researchDone = true;
  const dr: DiceRoll = { who: 'attacker', label: 'Weapons development', dice: [] };
  let sixes = 0;
  for (let k = 0; k < dice; k++) { const v = roll(s); dr.dice.push({ unit: 0, type: 'inf', value: v, need: 6, hit: v === 6 }); if (v === 6) sixes++; }
  c.ev.push({ kind: 'dice', text: `${POWER_NAME[p]} rolls ${dice} research ${dice > 1 ? 'dice' : 'die'}`, roll: dr });
  if (!sixes) { log(c, `${POWER_NAME[p]} spends ${dice * RESEARCH_DIE_COST} IPCs on research: no breakthrough.`); return; }
  for (let k = 0; k < sixes; k++) {
    if (s.tech[p].length === TECH_TABLE.length) break;
    let t; do { t = TECH_TABLE[roll(s) - 1]; } while (s.tech[p].includes(t));
    s.tech[p].push(t);
    log(c, `${POWER_NAME[p]} develops ${TECH_NAME[t]}!`, 'tech');
  }
}

function buy(c: Ctx, p: Power, type: Buyable, count: number) {
  const s = c.s;
  if (s.phase === 'research') s.phase = 'purchase';
  if (s.phase !== 'purchase') fail('Units are bought at the start of your turn.');
  if (s.owner[CAPITAL[p]] !== p) fail('Your capital is in enemy hands: you cannot buy units until it is liberated.');
  if (type === 'ic' && s.options.noNewComplexes) fail('The "no new complexes" option is on.');
  const have = s.purchases[type] ?? 0;
  if (have + count < 0) fail('Nothing to remove.');
  const price = cost(type, s.tech[p]) * count;
  if (price > s.ipc[p]) fail(`That costs ${price} IPCs; you have ${s.ipc[p]}.`);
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
  log(c, `${POWER_NAME[p]} violates the neutrality of ${name(t)} and pays ${pay} IPCs.`);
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
  if (!combat && s.phase !== 'nonCombatMove') fail('You can only move units in a movement phase.');
  if (!ids.length || !path.length) fail('Choose units and a destination.');
  const us = ids.map(id => unitById(s, id) ?? fail('Unknown unit.'));
  const start = us[0].at;
  for (const u of us) {
    if (u.owner !== p) fail('You can only move your own units.');
    if (u.at !== start) fail('Units moved together must start in the same space.');
    if (u.onTransport) fail('Units aboard a transport move with it; use unload to land them.');
    if (u.pendingLanding) fail('These units are waiting to land.');
  }
  const domains = new Set(us.map(u => UNITS[u.type].domain));
  if (domains.size > 1) fail('Move land, sea and air units separately.');
  const dom = [...domains][0];
  const dest = path[path.length - 1];
  if (combat && s.options.restrictedAttack && p === 'SU' && s.round === 1 && (enemyOrNeutral(s, dest, p) || enemiesAt(s, dest, p).length))
    fail('Optional rule: the Soviet Union may not attack in the first round.');
  if (dom === 'land') moveLand(c, p, us, start, path, combat);
  else if (dom === 'sea') moveSea(c, p, us, start, path, combat);
  else moveAir(c, p, us, start, path, combat, sbr);
}

function moveLand(c: Ctx, p: Power, us: Unit[], start: string, path: string[], combat: boolean) {
  const s = c.s;
  let prev = start;
  for (const t of path) { if (!landNeighbors(prev).has(t)) fail(`${name(prev)} does not border ${name(t)} by land.`); prev = t; }
  for (const u of us) {
    if (u.cargoDone) fail('Units that boarded or landed from a transport cannot move again this turn.');
    if (!combat && u.phaseMoved === 'combat') fail('Units that moved in combat movement cannot move again.');
    if (moveValue(u.type, s.tech[p]) - u.moved < path.length) fail(`${UNITS[u.type].name} cannot move that far.`);
    if (u.type === 'aa' && combat) fail('Antiaircraft guns cannot move into combat.');
  }
  if (combat) {
    const dest = path[path.length - 1];
    if (!enemyOrNeutral(s, dest, p) && !enemiesAt(s, dest, p).length) fail('In combat movement, land units must move into an enemy or neutral territory. Move into friendly territory in non-combat movement.');
    if (path.length === 2) {
      const mid = path[0];
      if (isNeutral(s, mid)) fail('Tanks cannot blitz through a neutral territory.');
      if (enemiesAt(s, mid, p).length) fail(`${name(mid)} is occupied by the enemy: the tanks must stop there.`);
      if (!friendlyTerritory(s, mid, p)) {
        if (us.some(u => u.type !== 'arm')) fail('Only armor can blitz.');
        capture(c, p, mid, 'blitz');
      }
    }
    if (isNeutral(s, dest)) { payNeutral(c, p, dest); capture(c, p, dest, 'neutral'); }
  } else {
    for (const t of path) {
      if (!friendlyTerritory(s, t, p)) fail(`${name(t)} is not friendly: non-combat moves stay in friendly territory.`);
      if (enemiesAt(s, t, p).length) fail(`${name(t)} holds enemy units.`);
    }
  }
  const from = path.length > 1 ? path[path.length - 2] : start;
  for (const u of us) { u.at = path[path.length - 1]; u.moved += path.length; u.from = from; u.phaseMoved = combat ? 'combat' : 'noncombat'; }
}

function moveSea(c: Ctx, p: Power, us: Unit[], start: string, path: string[], combat: boolean) {
  const s = c.s;
  let prev = start;
  for (const z of path) {
    if (!isZone(z)) fail('Ships stay at sea.');
    if (!seaNeighbors(prev).has(z) && !(canalBetween(prev, z) && canalOpen(s, prev, z, p)))
      fail(canalBetween(prev, z) ? `Your alliance must control both ends of the ${canalBetween(prev, z)!.name} at the start of your turn.` : `${name(prev)} does not border ${name(z)}.`);
    prev = z;
  }
  for (const z of path.slice(0, -1)) if (enemiesAt(s, z, p).length) fail(`Enemy ships in ${name(z)} block the way.`);
  const dest = path[path.length - 1];
  if (!combat && enemiesAt(s, dest, p).length) fail('Non-combat moves cannot enter a sea zone with enemy units.');
  for (const u of us) {
    if (u.done) fail('This transport has unloaded: its move is over.');
    if (!combat && u.phaseMoved === 'combat') fail('Ships that moved in combat movement cannot move again.');
    if (moveValue(u.type, s.tech[p]) - u.moved < path.length) fail(`${UNITS[u.type].name} cannot move that far.`);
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
  for (const x of path) { if (!allNeighbors(prev).includes(x)) fail(`${name(prev)} is not next to ${name(x)}.`); prev = x; }
  const dest = path[path.length - 1];
  for (const u of us) if (moveValue(u.type, s.tech[p]) - u.moved < path.length) fail(`${UNITS[u.type].name} does not have the range.`);
  if (sbr && us.some(u => u.type !== 'bmb')) fail('Only bombers make strategic bombing raids.');
  if (combat) {
    if (isNeutral(s, dest)) fail('Air units cannot attack a neutral territory.');
    const target = sbr ? (enemyOrNeutral(s, dest, p) && s.ic[dest]) : enemiesAt(s, dest, p).length > 0;
    if (!target) fail(sbr ? 'Strategic bombing needs an enemy territory with an industrial complex.' : 'Air units must attack a space with enemy units in combat movement.');
    for (const u of us) {
      const left = moveValue(u.type, s.tech[p]) - u.moved - path.length;
      if (!distanceWithin(dest, landingSpots(s, p, u.type === 'ftr'), left))
        fail(`No friendly landing place within range of ${name(dest)} for the ${UNITS[u.type].name.toLowerCase()}: no kamikaze attacks.`);
    }
    for (const x of path.slice(0, -1)) {
      if (isNeutral(s, x)) payNeutral(c, p, x);
      const aa = s.units.find(u => u.at === x && u.type === 'aa' && sideOf(u.owner) !== sideOf(p));
      if (aa) aaFire(c, p, us.filter(u => s.units.includes(u)), `AA fire over ${name(x)}`, null);
    }
  } else {
    if (path.some(x => isNeutral(s, x) && !s.violated[x])) fail('Air units cannot fly over neutral territory in non-combat movement.');
    const ok = friendlyTerritory(s, dest, p) ? !s.capturedThisTurn.includes(dest)
      : isZone(dest) && us.every(u => u.type === 'ftr') && carrierRoom(s, dest, p) >= us.length;
    if (!ok) fail(s.capturedThisTurn.includes(dest) ? 'Air units cannot land in a territory captured this turn.' : 'Air units must land in a friendly territory, or (fighters) on a friendly carrier with room.');
  }
  const from = path.length > 1 ? path[path.length - 2] : start;
  for (const u of us) {
    if (!s.units.includes(u)) continue;
    u.onCarrier = undefined;
    u.at = dest; u.moved += path.length; u.from = from; u.phaseMoved = combat ? 'combat' : 'noncombat'; u.sbr = sbr || undefined;
    if (!combat && isZone(dest)) u.onCarrier = s.units.find(cv => cv.at === dest && cv.type === 'cv' && sideOf(cv.owner) === sideOf(p) && s.units.filter(f => f.onCarrier === cv.id).length < 2)?.id;
  }
}

function aaFire(c: Ctx, p: Power, planes: Unit[], label: string, battle: number | null) {
  const s = c.s;
  const dr: DiceRoll = { who: 'defender', label, dice: [] };
  let hits = 0;
  for (const pl of planes) { const v = roll(s); dr.dice.push({ unit: pl.id, type: 'aa', value: v, need: 1, hit: v === 1 }); if (v === 1) hits++; }
  c.ev.push({ kind: 'dice', text: label, roll: dr, battle: battle ?? undefined });
  if (!hits) return 0;
  if (battle === null || hits >= planes.length || new Set(planes.map(u => u.type)).size === 1) {
    for (const pl of pickLosses(planes, hits)) destroy(c, pl, 'shot down by AA');
  } else {
    s.decision = { kind: 'aaCasualties', battle, by: p, count: hits, eligible: planes.map(u => u.id), note: `AA guns shot down ${hits} plane${hits > 1 ? 's' : ''}. Choose which.` };
  }
  return hits;
}

function load(c: Ctx, p: Power, ids: number[], trId: number) {
  const s = c.s;
  if (s.phase !== 'combatMove' && s.phase !== 'nonCombatMove') fail('Load transports during a movement phase.');
  const tr = unitById(s, trId);
  if (!tr || tr.type !== 'tr') fail('Choose a transport.');
  if (sideOf(tr!.owner) !== sideOf(p)) fail('You can only board your own or an ally\'s transport.');
  if (tr!.owner === p && tr!.done) fail('This transport has unloaded: its move is over.');
  const us = ids.map(id => unitById(s, id) ?? fail('Unknown unit.'));
  for (const u of us) {
    if (u.owner !== p) fail('You can only load your own units.');
    if (!isLand(u.type)) fail('Transports carry only land units.');
    if (!isTerritory(u.at) || !coastOf(u.at).has(tr!.at)) fail(`${name(u.at)} is not on the coast of ${name(tr!.at)}.`);
    if (u.moved > 0 || u.cargoDone) fail('A unit that has moved cannot board: boarding is its whole move.');
    if (enemiesAt(s, tr!.at, p).length) fail('The transport is in a contested sea zone.');
  }
  const cargo = [...cargoOf(s, tr!).map(u => u.type), ...us.map(u => u.type)].sort((a, b) => (a === 'inf' ? 0 : 1) - (b === 'inf' ? 0 : 1)) as UnitType[];
  if (!cargoFits(cargo)) fail('A transport carries 1 or 2 infantry, or 1 armor, or 1 AA gun.');
  for (const u of us) { u.from = u.at; u.at = tr!.at; u.onTransport = tr!.id; u.cargoDone = true; u.moved = UNITS[u.type].move; u.phaseMoved = s.phase === 'combatMove' ? 'combat' : 'noncombat'; }
}

function unload(c: Ctx, p: Power, ids: number[], to: string) {
  const s = c.s;
  const combat = s.phase === 'combatMove';
  if (!combat && s.phase !== 'nonCombatMove') fail('Unload during a movement phase.');
  const us = ids.map(id => unitById(s, id) ?? fail('Unknown unit.'));
  const tr = unitById(s, us[0].onTransport ?? -1) ?? fail('These units are not aboard a transport.');
  for (const u of us) {
    if (u.owner !== p) fail('You can only unload your own units.');
    if (u.onTransport !== tr.id) fail('Unload units from one transport at a time.');
    if (!combat && u.phaseMoved === 'combat') fail('Units that took part in combat movement cannot land in non-combat movement.');
  }
  if (!coastOf(tr.at).has(to)) fail(`${name(to)} is not on the coast of ${name(tr.at)}.`);
  if (combat) {
    if (!enemyOrNeutral(s, to, p) && !enemiesAt(s, to, p).length) fail('In combat movement, land only in enemy territory (an amphibious assault). Reinforce friendly territory in non-combat movement.');
    if (isNeutral(s, to)) { payNeutral(c, p, to); capture(c, p, to, 'neutral'); }
  } else if (!friendlyTerritory(s, to, p)) fail('Non-combat landings must be in friendly territory.');
  const contested = enemiesAt(s, tr.at, p).length > 0;
  for (const u of us) {
    u.cargoDone = true; u.phaseMoved = combat ? 'combat' : 'noncombat';
    if (contested) { u.pendingLanding = to; continue; }
    u.at = to; u.onTransport = undefined; u.from = tr.at; u.amphibious = combat || undefined;
  }
  if (tr.owner === p) tr.done = true;
  if (contested) log(c, `Troops will land in ${name(to)} once the sea battle in ${name(tr.at)} is won.`);
}

function rocket(c: Ctx, p: Power, from: string, target: string) {
  const s = c.s;
  if (s.phase !== 'combat') fail('Rockets are fired in the combat phase.');
  if (!s.tech[p].includes('rockets')) fail('You have not developed rockets.');
  if (s.rocketUsed) fail('One rocket attack per turn.');
  if (!s.units.some(u => u.at === from && u.type === 'aa' && u.owner === p)) fail('Rockets launch from one of your AA guns.');
  if (!s.ic[target] || !enemyOrNeutral(s, target, p) || isNeutral(s, target)) fail('The target must be an enemy industrial complex.');
  if (!distanceWithin(from, new Set([target]), 3)) fail('The target must be within 3 spaces of the AA gun.');
  const victim = s.owner[target] as Power;
  const v = roll(s), pay = Math.min(v, s.ipc[victim]);
  s.ipc[victim] -= pay; s.rocketUsed = true;
  c.ev.push({ kind: 'dice', text: 'Rocket attack', roll: { who: 'attacker', label: 'Rocket', dice: [{ unit: 0, type: 'aa', value: v, need: 6, hit: true }] } });
  log(c, `A rocket from ${name(from)} hits ${name(target)}: ${POWER_NAME[victim]} loses ${pay} IPCs.`);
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
  log(c, `${POWER_NAME[p]} ${verb} ${name(t)}${newOwner !== p ? ` for ${POWER_NAME[newOwner]}` : ''}.`, 'capture', { space: t });
  if (prev && (Object.keys(CAPITAL) as Power[]).some(q => CAPITAL[q] === t && q === prev)) {
    const take = s.ipc[prev];
    s.ipc[p] += take; s.ipc[prev] = 0;
    log(c, `${POWER_NAME[p]} seizes ${take} IPCs from the treasury of ${POWER_NAME[prev]}.`, 'capture', { space: t });
  }
  if (orig && newOwner === orig && CAPITAL[orig] === t) {
    // capital liberated: its owner gets back its other territories held by allies
    for (const id in TERRITORY) if (TERRITORY[id].owner === orig && s.owner[id] && s.owner[id] !== orig && sideOf(s.owner[id] as Power) === sideOf(orig)) s.owner[id] = orig;
  }
}

function destroy(c: Ctx, u: Unit, why: string) {
  const s = c.s;
  const lost = [u, ...s.units.filter(x => x.onTransport === u.id)];
  for (const x of s.units) if (x.onCarrier === u.id) x.onCarrier = undefined;
  s.units = s.units.filter(x => !lost.includes(x));
  c.ev.push({ kind: 'destroyed', text: `${POWER_NAME[u.owner]} ${UNITS[u.type].name.toLowerCase()} ${why}`, space: u.at });
}

// ---------- combat ----------
export function pickLosses(units: Unit[], n: number): Unit[] {
  return [...units].sort((a, b) => LOSS_ORDER.indexOf(a.type) - LOSS_ORDER.indexOf(b.type)).slice(0, n);
}
function battleById(s: GameState, id: number) { return s.battles.find(b => b.id === id) ?? fail('No such battle.'); }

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
  const count: Partial<Record<Power, number>> = {};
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
    const zones = new Set(s.units.filter(u => u.pendingLanding === b.at).map(u => u.at));
    const dep = sea.find(x => zones.has(x.at));
    if (dep) b.dependsOn = dep.id;
    // battleships in a zone the assault came from, with no sea battle there, give one-shot support
    const fromZones = new Set(s.units.filter(u => u.owner === p && u.amphibious && u.at === b.at).map(u => u.from as string));
    for (const z of fromZones) if (!sea.some(x => x.at === z))
      for (const bb of s.units.filter(u => u.at === z && u.owner === p && u.type === 'bb' && !u.bbSupport)) { bb.bbSupport = b.at; bb.phaseMoved = 'combat'; }
  }
  s.battles = [...sea, ...sbr, ...land];
  for (const b of s.battles) log(c, `${b.kind === 'sbr' ? 'Bombing raid on' : 'Battle for'} ${name(b.at)}.`, 'battle', { battle: b.id, space: b.at });
}

function battleStep(c: Ctx, id: number) {
  const s = c.s;
  if (s.phase !== 'combat') fail('Battles are fought in the combat phase.');
  const b = battleById(s, id);
  if (b.step === 'done') fail('This battle is over.');
  const active = s.battles.find(x => x.step !== 'start' && x.step !== 'done');
  if (active && active.id !== b.id) fail(`Finish the battle for ${name(active.at)} first.`);
  if (b.dependsOn && battleById(s, b.dependsOn).step !== 'done') fail(`The sea battle in ${name(battleById(s, b.dependsOn).at)} must be fought first.`);
  advance(c, b);
}

/** run the battle until it needs a decision or ends */
function advance(c: Ctx, b: Battle) {
  const s = c.s;
  for (let guard = 0; guard < 500 && !s.decision && b.step !== 'done'; guard++) stepOnce(c, b);
}

function rollFor(c: Ctx, b: Battle, who: 'attacker' | 'defender', units: Unit[], label: string): { hits: number; subHits: number } {
  const s = c.s;
  const dr: DiceRoll = { who, label, dice: [] };
  let hits = 0, subHits = 0;
  for (const u of units) {
    const tech = s.tech[u.owner];
    const need = who === 'attacker' ? attackValue(u.type, tech) : defenseValue(u.type, tech);
    if (need <= 0) continue;
    const n = who === 'attacker' && u.type === 'bmb' && tech.includes('heavyBombers') ? 3 : 1;
    for (let k = 0; k < n; k++) {
      const v = roll(s), hit = v <= need;
      dr.dice.push({ unit: u.id, type: u.type, value: v, need, hit });
      if (hit) { if (u.type === 'sub') subHits++; else hits++; }
    }
  }
  if (dr.dice.length) { b.rolls.push(dr); c.ev.push({ kind: 'dice', text: `${label} in ${name(b.at)}`, roll: dr, battle: b.id }); }
  return { hits, subHits };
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
          if (zoneClear && !enemiesAt(s, u.at, b.attacker).length) { u.from = u.at; u.at = b.at; u.onTransport = undefined; u.amphibious = true; }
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
      const { hits } = rollFor(c, b, 'attacker', bbs, 'Battleship support fire');
      for (const bb of bbs) bb.bbSupport = undefined;
      if (hits) askCasualties(c, b, 'defender', hits, false, 'mark');
      return;
    }
    case 'aa': {
      b.step = 'attack';
      const planes = A().filter(u => isAir(u.type));
      const hasAA = s.units.some(u => u.at === b.at && u.type === 'aa' && sideOf(u.owner) !== sideOf(b.attacker));
      if (hasAA && planes.length) aaFire(c, b.attacker, planes, 'AA fire', b.id);
      return;
    }
    case 'subs': {
      b.step = 'attack';
      const subs = A().filter(u => u.type === 'sub');
      if (!subs.length) return;
      const { subHits } = rollFor(c, b, 'attacker', subs, 'Submarine first strike');
      if (subHits) askCasualties(c, b, 'defender', subHits, true, 'remove');
      return;
    }
    case 'attack': {
      b.step = 'defend';
      if (b.kind === 'sbr') {
        const bombers = A();
        const dr: DiceRoll = { who: 'attacker', label: 'Bombing damage', dice: [] };
        let sum = 0;
        for (const u of bombers) for (let k = 0; k < (s.tech[u.owner].includes('heavyBombers') ? 3 : 1); k++) { const v = roll(s); sum += v; dr.dice.push({ unit: u.id, type: 'bmb', value: v, need: 6, hit: true }); }
        if (dr.dice.length) { b.rolls.push(dr); c.ev.push({ kind: 'dice', text: `Bombing ${name(b.at)}`, roll: dr, battle: b.id }); }
        const victim = s.owner[b.at] as Power;
        const pay = Math.min(sum, s.ipc[victim]);
        s.ipc[victim] -= pay;
        if (bombers.length) log(c, `Bombers hit the factories of ${name(b.at)}: ${POWER_NAME[victim]} surrenders ${pay} IPCs.`);
        b.step = 'done'; b.result = 'attackerWins';
        return;
      }
      if (b.kind === 'land' && (!D().length || !A().length)) { finishLand(c, b); return; }
      const shooters = A().filter(u => !(b.kind === 'sea' && u.type === 'sub'));
      const { hits, subHits } = rollFor(c, b, 'attacker', shooters, 'Attacker fires');
      const total = hits + subHits;
      if (total) askCasualties(c, b, 'defender', total, false, 'mark');
      return;
    }
    case 'defend': {
      b.step = 'end';
      const { hits, subHits } = rollFor(c, b, 'defender', D(), 'Defender fires');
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
      if (!canHurt(a, d, 'attacker') && !canHurt(d, a, 'defender')) { b.result = 'draw'; b.step = 'done'; log(c, `Neither side can hurt the other in ${name(b.at)}: the battle ends.`); afterSea(c, b); return; }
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
  const apply = (ids: number[]) => {
    if (mode === 'mark') b.defenderLosses.push(...ids);
    else for (const id of ids) { const u = unitById(s, id); if (u) destroy(c, u, 'destroyed'); }
  };
  if (n === pool.length || new Set(pool.map(u => u.type)).size === 1) { apply(pickLosses(pool, n).map(u => u.id)); return; }
  s.decision = { kind: 'casualties', battle: b.id, by, count: n, eligible: pool.map(u => u.id), note: mode === 'mark' ? 'They still fire back this round.' : 'They are removed at once.' };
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
  if (!d || (d.kind !== 'casualties' && d.kind !== 'aaCasualties')) fail('No casualties to choose.');
  const dd = d as Extract<Decision, { kind: 'casualties' | 'aaCasualties' }> & { mode?: string };
  if (new Set(ids).size !== dd.count || ids.some(id => !dd.eligible.includes(id))) fail(`Choose exactly ${dd.count} of the units in the battle.`);
  const b = battleById(s, dd.battle);
  s.decision = null;
  if (dd.kind === 'casualties' && dd.mode === 'mark') b.defenderLosses.push(...ids);
  else for (const id of ids) { const u = unitById(s, id); if (u) destroy(c, u, dd.kind === 'aaCasualties' ? 'shot down by AA' : 'destroyed'); }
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
  if (!d || d.kind !== 'retreat') fail('No retreat decision is waiting.');
  const dd = d as Extract<Decision, { kind: 'retreat' }>;
  const b = battleById(s, dd.battle);
  s.decision = null;
  if (to === null) { advance(c, b); return; }
  if (!dd.options.includes(to)) fail('Retreat to a space the attack came from.');
  for (const u of attackersOf(s, b)) {
    u.at = to;
    for (const x of s.units) if (x.onTransport === u.id || x.onCarrier === u.id) x.at = to;
  }
  b.result = 'retreated'; b.step = 'done';
  log(c, `${POWER_NAME[b.attacker]} retreats from ${name(b.at)} to ${name(to)}.`);
  if (b.kind === 'sea') afterSea(c, b);
}

function chooseSubWithdraw(c: Ctx, to: string | null) {
  const s = c.s, d = s.decision;
  if (!d || d.kind !== 'subWithdraw') fail('No submarine decision is waiting.');
  const dd = d as Extract<Decision, { kind: 'subWithdraw' }>;
  const b = battleById(s, dd.battle);
  s.decision = null;
  if (to !== null) {
    if (!dd.options.includes(to)) fail('Withdraw to one of the offered sea zones.');
    for (const id of dd.subs) { const u = unitById(s, id); if (u) u.at = to; }
    log(c, `Submarines withdraw from ${name(b.at)} to ${name(to)}.`);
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
  if (d.length) { b.result = 'defenderWins'; log(c, `The attack on ${name(b.at)} fails.`); return; }
  if (!a.length) { b.result = 'draw'; log(c, `Both sides are destroyed in ${name(b.at)}; the defender holds.`); return; }
  if (!a.some(u => isLand(u.type))) { b.result = 'defenderWins'; log(c, `Only planes survive in ${name(b.at)}: planes cannot take a territory.`); return; }
  b.result = 'attackerWins';
  capture(c, b.attacker, b.at, 'battle');
}

function finishSea(c: Ctx, b: Battle) {
  const s = c.s;
  const a = attackersOf(s, b), d = defendersOf(s, b);
  b.step = 'done';
  b.result = !d.length && a.length ? 'attackerWins' : !a.length && d.length ? 'defenderWins' : 'draw';
  log(c, b.result === 'attackerWins' ? `${POWER_NAME[b.attacker]} clears ${name(b.at)}.` : b.result === 'defenderWins' ? `The attack in ${name(b.at)} is beaten off.` : `The sea battle in ${name(b.at)} ends with no winner.`);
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
    for (const f of ftrs) { if (room >= 0) break; if (island) { f.at = island; f.onCarrier = undefined; } else destroy(c, f, 'lost with no carrier to land on'); room++; }
  }
}

// ---------- end of phases ----------
function endPhase(c: Ctx, p: Power) {
  const s = c.s;
  if (s.winner) fail('The war is over.');
  switch (s.phase) {
    case 'research': s.phase = 'purchase'; break;
    case 'purchase': {
      const bought = (Object.entries(s.purchases) as [Buyable, number][]).filter(([, n]) => n > 0);
      if (bought.length) log(c, `${POWER_NAME[p]} buys ${bought.map(([k, n]) => `${n} ${k === 'ic' ? `industrial complex${n > 1 ? 'es' : ''}` : UNITS[k as UnitType].name.toLowerCase()}`).join(', ')}.`);
      s.phase = 'combatMove';
      break;
    }
    case 'combatMove':
      s.phase = 'combat';
      createBattles(c, p);
      break;
    case 'combat': {
      const open = s.battles.filter(b => b.step !== 'done');
      if (open.length) fail(`Fight every battle first: ${open.map(b => name(b.at)).join(', ')}.`);
      s.battles = [];
      for (const u of s.units) { u.pendingLanding = undefined; u.bbSupport = undefined; }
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
    default: fail('Nothing to end.');
  }
  c.ev.push({ kind: 'phase', text: s.phase });
}

function landAircraft(c: Ctx, p: Power) {
  const s = c.s;
  for (const u of s.units.filter(x => x.owner === p && isAir(x.type))) {
    u.sbr = undefined;
    if (isTerritory(u.at)) {
      if (!friendlyTerritory(s, u.at, p) || (s.capturedThisTurn.includes(u.at) && u.phaseMoved)) destroy(c, u, `crashes: no friendly landing place in ${name(u.at)}`);
    } else if (u.type === 'bmb') destroy(c, u, `is lost at sea in ${name(u.at)}`);
  }
  const zones = new Set(s.units.filter(x => x.owner === p && x.type === 'ftr' && isZone(x.at)).map(x => x.at));
  for (const z of zones) {
    let room = carrierRoom(s, z, p);
    for (const f of s.units.filter(x => x.at === z && x.type === 'ftr' && x.owner === p).reverse()) { if (room >= 0) break; destroy(c, f, `is lost at sea in ${name(z)}: no room on a carrier`); room++; }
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
  if (s.phase !== 'place') fail('Place new units in the placement phase.');
  if (!(s.purchases[type] ?? 0)) fail('You have none of those waiting to be placed.');
  if (type === 'ic') {
    if (!isTerritory(at) || s.owner[at] !== p || s.turnStartOwner[at] !== p) fail('Build a complex in a territory you have held since the start of your turn.');
    if (s.ic[at]) fail('Only one industrial complex per territory.');
    s.ic[at] = 'new';
  } else if (isSea(type)) {
    if (!isZone(at)) fail('Ships are placed in a sea zone.');
    const factory = [...coastOf(at)].find(t => placementCapacity(s, p, t) > 0) as string;
    if (!factory) fail('Ships go in a sea zone next to one of your industrial complexes (with production left this turn).');
    if (!s.options.navalPlacementEnemyZones && enemiesAt(s, at, p).length) fail('That sea zone holds enemy units.');
    s.placedAt[factory] = (s.placedAt[factory] ?? 0) + 1;
    s.units.push({ id: s.nextId++, type: type as UnitType, owner: p, at, moved: 0 });
  } else {
    if (placementCapacity(s, p, at) <= 0) fail('Place units in a territory where you have had an industrial complex since the start of your turn (with production left).');
    if (type === 'aa' && s.units.some(u => u.at === at && u.type === 'aa')) fail('Only one AA gun per territory.');
    s.placedAt[at] = (s.placedAt[at] ?? 0) + 1;
    s.units.push({ id: s.nextId++, type: type as UnitType, owner: p, at, moved: 0 });
  }
  s.purchases[type] = (s.purchases[type] ?? 0) - 1;
}

// ---------- phase 6: income and the next turn ----------
function endTurn(c: Ctx, p: Power) {
  const s = c.s;
  const lost = Object.entries(s.purchases).filter(([, n]) => n && n > 0);
  if (lost.length) log(c, `${POWER_NAME[p]} could not place ${lost.map(([k, n]) => `${n} ${k === 'ic' ? 'complex' : UNITS[k as UnitType].name.toLowerCase()}`).join(', ')}; they are lost.`);
  if (s.owner[CAPITAL[p]] === p) {
    const inc = nationalProduction(s, p);
    s.ipc[p] += inc;
    log(c, `${POWER_NAME[p]} collects ${inc} IPCs.`, 'income');
  } else log(c, `${POWER_NAME[p]} collects nothing: its capital is occupied.`, 'income');
  checkVictory(c, s.turn === TURN_ORDER.length - 1);
  if (s.winner) { s.phase = 'gameOver'; return; }
  s.turn = (s.turn + 1) % TURN_ORDER.length;
  if (s.turn === 0) s.round++;
  beginTurn(c);
}

export function beginTurn(c: { s: GameState; ev: GameEvent[] }) {
  const s = c.s, p = currentPower(s);
  s.turnStartOwner = { ...s.owner };
  s.capturedThisTurn = []; s.rocketUsed = false; s.researchDone = false; s.purchases = {}; s.placedAt = {}; s.battles = [];
  for (const u of s.units) { u.moved = 0; u.phaseMoved = undefined; u.cargoDone = undefined; u.done = undefined; u.from = undefined; u.amphibious = undefined; u.sbr = undefined; }
  s.phase = 'research';
  const alive = Object.values(s.owner).includes(p) || s.units.some(u => u.owner === p);
  c.ev.push({ kind: 'phase', text: 'turn' });
  if (!alive) { log(c, `${POWER_NAME[p]} is out of the war.`); endTurn(c as Ctx, p); }
}

function checkVictory(c: Ctx, endOfRound: boolean) {
  const s = c.s;
  const held = (cap: string, side: 'Allies' | 'Axis') => s.owner[cap] !== null && sideOf(s.owner[cap] as Power) === side;
  const axisCaps = ['ger', 'jpn'], alliedCaps = ['mos', 'uk', 'eus'];
  const tv = s.options.totalVictory;
  if (axisCaps.every(t => held(t, 'Allies')) && (!tv || alliedCaps.every(t => held(t, 'Allies'))))
    s.winner = { side: 'Allies', reason: 'Both Axis capitals have fallen.' };
  else if (alliedCaps.filter(t => held(t, 'Axis')).length >= 2 && (!tv || axisCaps.every(t => held(t, 'Axis'))))
    s.winner = { side: 'Axis', reason: 'The Axis hold two Allied capitals.' };
  else if (endOfRound && nationalProduction(s, 'GE') + nationalProduction(s, 'JP') >= AXIS_ECONOMIC_TARGET)
    s.winner = { side: 'Axis', reason: `Germany and Japan reach a combined production of ${AXIS_ECONOMIC_TARGET}.` };
  if (s.winner) log(c, `VICTORY for the ${s.winner.side}: ${s.winner.reason}`, 'victory');
}

/** percentage increase in production for each power (Classic "individual winner") */
export function individualScores(s: GameState): Record<Power, number> {
  const out = {} as Record<Power, number>;
  for (const p of TURN_ORDER) out[p] = Math.round((nationalProduction(s, p) / s.startIncome[p] - 1) * 1000) / 10;
  return out;
}

export { UNITS, cost, isAir, isLand, isSea };
