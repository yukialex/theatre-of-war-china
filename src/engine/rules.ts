// The active scenario's rules. The bindings below are set by useScenario(); modules that import them
// always see the current scenario's values (ES module live bindings).
import type { Power, Side, UnitType, Buyable, Tech } from './types';
import type { Scenario, TerrainSpec, UnitSpec } from './scenario';
import { SCENARIOS, SCENARIO_LIST, DEFAULT_SCENARIO } from '../scenarios';
import { setMap, terrainOf, borderBetween } from './board';
import { addAll } from '../i18n/i18n';
import { SHARED } from '../locales';

export type { UnitSpec, TerrainSpec };

/** terrain used when a scenario gives no table of its own */
export const DEFAULT_TERRAIN: Record<string, TerrainSpec> = {
  plain: { cost: 0, defense: 0 },
  hills: { cost: 1, defense: 1 },
  mountains: { cost: 2, defense: 2, cavalry: -1 },
  marsh: { cost: 1, defense: 0, cavalry: -1 },
  jungle: { cost: 1, defense: 1, cavalry: -1 },
};
/** defenders' bonus in the first round when every attacker came across a river (not at a ford) or a pass */
export const BORDER_DEFENSE = { river: 1, pass: 2 };
/** defenders' bonus in a space with a walled city */
export const CITY_DEFENSE = 1;
/** terrain bonuses never lift a hit number above this (a 6 always misses unless the unit already hit on 6) */
export const BONUS_CAP = 5;

export let SCN: Scenario;
/** factions in turn order */
export let TURN_ORDER: Power[];
/** each faction's side in the game last made current with useSides(): changes when an alliance breaks */
export let SIDE: Record<Power, Side>;
let BASE_SIDE: Record<Power, Side>;
/** make a game's sides current (the set-up's, with any changes the game has recorded) */
export function useSides(s: { sides?: Record<Power, Side> }) {
  SIDE = s.sides ? { ...BASE_SIDE, ...s.sides } : { ...BASE_SIDE };
}
export let CAPITAL: Record<Power, string>;
export let UNITS: Record<UnitType, UnitSpec>;
export let TERRAIN: Record<string, TerrainSpec>;
export let IC_COST: number;
export let RESEARCH_DIE_COST: number;
export let NEUTRAL_PENALTY: number;
/** weapons development table: die roll 1..6 */
export let TECH_TABLE: Tech[];
/** casualty preference used for suggestions and the computer: cheapest and least useful first */
export let LOSS_ORDER: UnitType[];

/** make a scenario the active one: its rules, map and words */
export function useScenario(id: string): Scenario {
  const s = SCENARIOS[id];
  if (!s) throw new Error(`Unknown scenario: ${id}`);
  if (SCN === s) return s;
  SCN = s;
  TURN_ORDER = s.factions.map(f => f.id);
  BASE_SIDE = Object.fromEntries([...s.factions, ...s.minors ?? []].map(f => [f.id, f.side]));
  SIDE = { ...BASE_SIDE };
  CAPITAL = Object.fromEntries(s.factions.map(f => [f.id, f.capital]));
  UNITS = s.units;
  TERRAIN = s.terrain ?? DEFAULT_TERRAIN;
  IC_COST = s.icCost;
  RESEARCH_DIE_COST = s.researchDieCost;
  NEUTRAL_PENALTY = s.neutralPenalty;
  TECH_TABLE = s.techTable;
  LOSS_ORDER = s.lossOrder;
  setMap(s.map);
  addAll(SHARED);     // undo the words the previous era replaced
  addAll(s.locales);  // faction and unit ids may repeat between eras: the active era's names win
  return s;
}
/** add a scenario the game does not offer (the tests' fixtures), with its words */
export function registerScenario(s: Scenario) {
  SCENARIOS[s.id] = s;
  addAll(s.locales);
  // the active era's words win again
  if (SCN) { addAll(SHARED); addAll(SCN.locales); }
}
// every era's words are available (the new-game dialog lists them all); the active era's are loaded last, so they win
for (const x of SCENARIO_LIST) addAll(x.locales);
useScenario(DEFAULT_SCENARIO);

export function cost(type: Buyable, tech: Tech[]): number {
  const base = type === 'ic' ? IC_COST : UNITS[type].cost;
  return tech.includes('industrial') ? base - 1 : base;
}
/** the sum of a value's changes from the era's weapons a faction has */
function techBonus(type: UnitType, tech: Tech[], key: 'attack' | 'defense' | 'move'): number {
  let n = 0;
  if (SCN.techEffects) for (const x of tech) { const e = SCN.techEffects[x]; if (e?.unit === type) n += e[key] ?? 0; }
  return n;
}
export function attackValue(type: UnitType, tech: Tech[] = []): number {
  if (type === 'sub' && tech.includes('superSubs')) return 3;
  return UNITS[type].attack + techBonus(type, tech, 'attack');
}
export function defenseValue(type: UnitType, tech: Tech[] = []): number {
  if (type === 'ftr' && tech.includes('jets')) return 5;
  return UNITS[type].defense + techBonus(type, tech, 'defense');
}
export function moveValue(type: UnitType, tech: Tech[] = []): number {
  if (tech.includes('longRange')) { if (type === 'ftr') return 6; if (type === 'bmb') return 8; }
  return UNITS[type].move + techBonus(type, tech, 'move');
}
/** factions that take turns; minor powers do not */
export const isPlaying = (p: Power) => TURN_ORDER.includes(p);
/** a general's leadership, 0 for other units */
export const leadership = (u: { type: UnitType; name?: string }) => hasTag(u.type, 'general') && u.name ? SCN.generals?.[u.name]?.leadership ?? 0 : 0;
export const hasTag = (t: UnitType, tag: string) => !!UNITS[t].tags?.includes(tag);
export const terrainSpec = (space: string): TerrainSpec => TERRAIN[terrainOf(space)] ?? DEFAULT_TERRAIN.plain;
/** movement points a land unit spends to step into a space: 1, plus the space's terrain cost */
export const stepCost = (to: string) => 1 + terrainSpec(to).cost;
/** true if stepping from a to b crosses a river away from a ford, which ends land movement */
export const riverStops = (a: string, b: string) => { const x = borderBetween(a, b); return x?.kind === 'river' && !x.ford; };
/**
 * Movement points for a land path. A unit that has not moved yet may always take one step,
 * whatever it costs: rough terrain slows armies but never stops them dead.
 */
export function landPathCost(path: string[]): number {
  return path.reduce((a, t) => a + stepCost(t), 0);
}
/** a hit number raised by a bonus, never above BONUS_CAP unless it already was, never below 1 for a unit that can hit */
export function withBonus(need: number, bonus: number): number {
  if (need <= 0 || !bonus) return need;
  return Math.max(1, Math.min(need + bonus, Math.max(need, BONUS_CAP)));
}
export const isLand = (t: UnitType) => UNITS[t].domain === 'land';
export const isAir = (t: UnitType) => UNITS[t].domain === 'air';
export const isSea = (t: UnitType) => UNITS[t].domain === 'sea';
/** a transport holds 2: units of size 1 (infantry) go two to a boat, anything else alone */
export function cargoFits(cargo: UnitType[]): boolean {
  return cargo.reduce((a, t) => a + (UNITS[t].size ?? 2), 0) <= 2;
}
