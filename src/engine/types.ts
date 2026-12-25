import type { Msg } from '../i18n/i18n';
export type { Msg };

// Factions, sides, unit types and weapons are ids defined by each scenario (src/scenarios/<id>).
export type Power = string;
export type Side = string;
export type UnitType = string;
/** a unit type, or 'ic' for an industrial complex */
export type Buyable = string;
export type Tech = string;
export type Phase = 'research' | 'purchase' | 'combatMove' | 'combat' | 'nonCombatMove' | 'place' | 'gameOver';

/** optional rules chosen at the start, by id (see the scenario's optionalRules) */
export type Options = Record<string, boolean>;

export interface Unit {
  id: number;
  type: UnitType;
  owner: Power;
  at: string;                 // space id (territory or sea zone)
  moved: number;              // spaces used this turn
  phaseMoved?: 'combat' | 'noncombat';
  onTransport?: number;       // id of transport carrying this land unit
  onCarrier?: number;         // id of carrier holding this fighter
  cargoDone?: boolean;        // land unit boarded or landed this turn: no more land movement
  done?: boolean;             // transport has unloaded: its move is over
  from?: string;              // last space before the current one (retreat choices)
  amphibious?: boolean;       // landed from the sea this turn: may not retreat
  pendingLanding?: string;    // amphibious landing waiting for a sea battle to clear the zone
  crossing?: string;          // with pendingLanding: a river crossing waiting for the battle on this stretch
  sbr?: boolean;              // bomber flying a strategic bombing raid
  bbSupport?: string;         // battleship giving one-shot support to a landing in this territory
  name?: string;              // a general's id (Scenario.generals)
}

export type Decision =
  | { kind: 'casualties'; battle: number; by: Power; count: number; eligible: number[]; note: Msg }
  | { kind: 'aaCasualties'; battle: number; by: Power; count: number; eligible: number[]; note: Msg }
  | { kind: 'retreat'; battle: number; by: Power; options: string[] }
  | { kind: 'subWithdraw'; battle: number; by: Power; side: 'attacker' | 'defender'; subs: number[]; options: string[] };

/** how a roll is summed up: hits on or under the number needed, sixes for research, or the total for damage */
export type RollMode = 'hits' | 'sixes' | 'total';
export interface DiceRoll { who: 'attacker' | 'defender'; label: Msg; mode?: RollMode; dice: { unit: number; type: UnitType; value: number; need: number; hit: boolean }[] }

export interface Battle {
  id: number;
  at: string;
  kind: 'land' | 'sea' | 'sbr';
  attacker: Power;
  round: number;
  step: 'start' | 'support' | 'aa' | 'subs' | 'attack' | 'defend' | 'end' | 'done';
  pendingHits: { on: 'attacker' | 'defender'; count: number; noAir?: boolean }[];
  defenderLosses: number[];   // hit defenders still fire back this round
  rolls: DiceRoll[];
  result?: 'attackerWins' | 'defenderWins' | 'draw' | 'retreated';
  dependsOn?: number;         // land battle waiting for a sea battle (amphibious assault)
}

export interface LogEntry { round: number; power: Power; msg: Msg }

export interface GameState {
  version: 1;
  /** the scenario (era) this game is played in */
  scenario: string;
  /** favour won with each minor power by each faction's envoys; REFUSED once a faction has attacked it */
  favour?: Record<Power, Record<Power, number>>;
  /** the faction to move has sent its envoy this turn */
  envoyDone?: boolean;
  /** sides changed during the game, such as a faction that broke its alliance; missing means as set up */
  sides?: Record<Power, Side>;
  /** treaties offered and not yet answered (eras with treaties): each is answered at the start of the turn of `to` */
  offers?: { from: Power; to: Power }[];
  /** the round each league member joined its league */
  leagueSince?: Record<Power, number>;
  /** the state to move has offered a treaty this turn */
  offerDone?: boolean;
  /** the state to move has made a reform this turn */
  reformDone?: boolean;
  /** wall damage by walled city (eras with siege rules); missing means intact */
  walls?: Record<string, number>;
  rng: number;
  options: Options;
  round: number;
  turn: number;               // index in TURN_ORDER
  phase: Phase;
  ipc: Record<Power, number>;
  tech: Record<Power, Tech[]>;
  owner: Record<string, Power | null>;
  violated: Record<string, boolean>;
  ic: Record<string, 'orig' | 'new'>;
  units: Unit[];
  nextId: number;
  purchases: Partial<Record<Buyable, number>>;
  placedAt: Record<string, number>;
  turnStartOwner: Record<string, Power | null>;
  capturedThisTurn: string[];
  rocketUsed: boolean;
  researchDone: boolean;
  battles: Battle[];
  nextBattleId: number;
  decision: Decision | null;
  log: LogEntry[];
  winner: { side: Side; reason: Msg } | null;
  startIncome: Record<Power, number>;
  /** tests only: dice values to use before the seeded generator */
  testDice?: number[];
}

export type Command =
  | { t: 'research'; dice: number }
  | { t: 'buy'; type: Buyable; count: number }
  | { t: 'move'; units: number[]; path: string[]; sbr?: boolean }
  | { t: 'load'; units: number[]; transport: number }
  | { t: 'unload'; units: number[]; to: string }
  | { t: 'rocket'; from: string; target: string }
  | { t: 'battleStep'; battle: number }
  | { t: 'casualties'; units: number[] }
  | { t: 'retreat'; to: string | null }
  | { t: 'subWithdraw'; to: string | null }
  | { t: 'place'; type: Buyable; at: string }
  | { t: 'breakAlliance' }
  | { t: 'envoy'; minor: Power; dice: number }
  | { t: 'offerTreaty'; to: Power }
  | { t: 'answerTreaty'; from: Power; accept: boolean }
  | { t: 'leaveLeague' }
  | { t: 'reform'; id: Tech }
  | { t: 'endPhase' };

export interface GameEvent {
  kind: 'log' | 'dice' | 'capture' | 'destroyed' | 'phase' | 'battle' | 'tech' | 'income' | 'victory' | 'alliance';
  msg: Msg;
  roll?: DiceRoll;
  battle?: number;
  space?: string;
}

export interface Result { ok: boolean; error?: Msg; state: GameState; events: GameEvent[] }
