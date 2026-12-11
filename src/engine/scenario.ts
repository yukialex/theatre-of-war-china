// What a scenario (an era) supplies to the engine. Everything specific to one era lives in its scenario
// package under src/scenarios/<id>/: map, factions, units, set-up, victory, pieces and its own words.
import type { Msg, Lang, Table } from '../i18n/i18n';
import type { GameState, Options, Power, Side, Tech, UnitType } from './types';
import type { MapData } from './board';

export interface UnitSpec {
  cost: number; attack: number; defense: number; move: number; domain: 'land' | 'air' | 'sea';
  /** abilities: 'cavalry' (slowed and weaker in rough terrain) */
  tags?: string[];
}

/** what a kind of terrain does: extra movement to enter it, bonus to defenders' dice, change to attacking cavalry */
export interface TerrainSpec { cost: number; defense: number; cavalry?: number }

export interface Faction {
  id: Power;
  side: Side;
  capital: string;
  /** paint colour of pieces, light tint of territories, dark outline */
  color: string; light: string; dark: string;
  /** starting forces: space id → unit codes such as 'i3 a1' */
  setup: Record<string, string>;
  defaultPlayer: 'human' | 'ai';
}

export interface OptionalRule { id: string; default: boolean }

export interface Scenario {
  id: string;
  /** the factions in turn order */
  factions: Faction[];
  sides: Side[];
  map: MapData;
  units: Record<UnitType, UnitSpec>;
  /** the terrain table; the engine's DEFAULT_TERRAIN when absent */
  terrain?: Record<string, TerrainSpec>;
  /** one-letter codes used in the set-up strings */
  codes: Record<string, UnitType>;
  /** order in which pieces are lost when the computer or "cheapest first" chooses */
  lossOrder: UnitType[];
  /** weapons development table, die roll 1..6 */
  techTable: Tech[];
  icCost: number;
  researchDieCost: number;
  neutralPenalty: number;
  optionalRules: OptionalRule[];
  /** the faction that the "restricted attack" optional rule holds back in round 1 */
  restrictedAttacker?: Power;
  /** weapons each faction starts with, given the chosen optional rules */
  startTech?: (o: Options) => Partial<Record<Power, Tech[]>>;
  /** a winner, if the war is over; production(p) is a faction's current production */
  victory: (s: GameState, endOfRound: boolean, production: (p: Power) => number) => { side: Side; reason: Msg } | null;
  /** a line for the production panel, such as progress toward an economic victory */
  statusLine?: (s: GameState, production: (p: Power) => number) => Msg | null;
  /** piece silhouettes: path data in a 48x48 box, per unit type and 'ic' */
  pieces: Record<string, string>;
  /** the computer player's hints */
  ai?: { navalPowers?: Power[] };
  /** this scenario's words: names of factions, units, places, the rules guide */
  locales: Partial<Record<Lang, Table>>;
  /** sections of the rules guide, in order: message keys 'rules.<id>.title' and 'rules.<id>.body' */
  ruleSections: string[];
}
