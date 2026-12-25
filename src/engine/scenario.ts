// What a scenario (an era) supplies to the engine. Everything specific to one era lives in its scenario
// package under src/scenarios/<id>/: map, factions, units, set-up, victory, pieces and its own words.
import type { Msg, Lang, Table } from '../i18n/i18n';
import type { GameState, Options, Power, Side, Tech, UnitType } from './types';
import type { MapData } from './board';

export interface UnitSpec {
  cost: number; attack: number; defense: number; move: number; domain: 'land' | 'air' | 'sea';
  /**
   * abilities: 'cavalry' (weaker attacking into rough terrain), 'chariot' (weaker fighting in rough terrain, see
   * TerrainSpec.chariot), 'blitz' (may move through an empty enemy space
   * and take it on the way), 'general' (a named leader; see Scenario.generals)
   */
  tags?: string[];
  /** room it takes on a transport, which holds 2; default 2 */
  size?: number;
  /** false for units that cannot be bought, such as generals */
  buyable?: boolean;
}

/** a weapon's effect: changes to one unit type's values */
export interface TechEffect { unit: UnitType; attack?: number; defense?: number; move?: number }
/**
 * what a general is known for (see src/engine/generals.ts): 'cavalry' commander, 'naval' commander,
 * 'siege' expert, 'defender', 'strategist'
 */
export type Trait = 'cavalry' | 'naval' | 'siege' | 'defender' | 'strategist';
/** a named general: leadership is how many of the army's units, times two, fight one better; at most one trait */
export interface GeneralSpec { faction: Power; leadership: number; trait?: Trait }

/**
 * what a kind of terrain does: extra movement to enter it, bonus to defenders' dice, change to attacking cavalry,
 * and change to chariots fighting there, attacking or defending
 */
export interface TerrainSpec { cost: number; defense: number; cavalry?: number; chariot?: number }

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
  /** siege rules for walled cities: wall strength, and the stratagem that makes siege engines hit harder */
  siege?: SiegeSpec;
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
  /** effects of this era's weapons; the world-war weapons (jets, rockets and the rest) are built into the engine instead */
  techEffects?: Record<Tech, TechEffect>;
  /** minor powers: they hold spaces and defend them, but never take a turn or buy anything */
  minors?: Faction[];
  /** river blockades: crossing point id (a border's `point`) → the river stretch that watches it (blockade.ts) */
  blockades?: Record<string, string>;
  /** winning minor powers over with envoys (see src/engine/diplomacy.ts) */
  diplomacy?: DiplomacySpec;
  /** reforms a state may buy, one a turn, in place of stratagem dice (see src/engine/reforms.ts); tech ids */
  reforms?: Record<Tech, ReformSpec>;
  /** treaties the great states may make and leave during the game (see src/engine/treaties.ts) */
  treaties?: TreatySpec;
  /** alliances that a member may break at the start of its turn (see breakAlliance in game.ts) */
  alliances?: AllianceSpec[];
  /** the era's generals, by id (names are 'general.<id>'); placed with '@<id>' in a set-up */
  generals?: Record<string, GeneralSpec>;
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

export interface DiplomacySpec {
  /** gold per envoy die */
  dieCost: number;
  /** an envoy die wins a point of favour on this number or less, unless the minor power says otherwise */
  need: number;
  /** per minor power: the favour that wins it over, and its leanings (a faction's own number to roll; 0: refuses it) */
  minors: Record<Power, { favour: number; need?: Record<Power, number> }>;
}

export interface ReformSpec {
  /** gold it costs; half (rounded up) for the states in cheapFor */
  cost: number;
  cheapFor?: Power[];
  /** income it adds each turn */
  income?: number;
  /** how much it lifts the state's envoy number */
  envoy?: number;
}

export interface TreatySpec {
  /** rounds a member must keep a treaty before it may leave for free; leaving earlier costs half its treasury */
  term: number;
  /** the most states a league may have */
  maxMembers: number;
}

export interface AllianceSpec {
  /** the side the members share; names are 'side.<id>' */
  side: Side;
  members: Power[];
  /** the round the alliance was sworn to last until: breaking it earlier costs half the breaker's treasury */
  term: number;
}

export interface SiegeSpec {
  /** points of wall each walled city has: hits the walls absorb before the garrison is hurt */
  walls: number;
  /** a stratagem with which each siege engine knocks down one more point of wall a round */
  engineTech?: Tech;
}
