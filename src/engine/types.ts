export type Power = 'SU' | 'GE' | 'UK' | 'JP' | 'US';
export type Side = 'Allies' | 'Axis';
export type UnitType = 'inf' | 'arm' | 'ftr' | 'bmb' | 'aa' | 'bb' | 'cv' | 'tr' | 'sub';
export type Buyable = UnitType | 'ic';
export type Tech = 'jets' | 'rockets' | 'superSubs' | 'longRange' | 'industrial' | 'heavyBombers';
export type Phase = 'research' | 'purchase' | 'combatMove' | 'combat' | 'nonCombatMove' | 'place' | 'gameOver';

export interface Options {
  totalVictory: boolean;      // Axis also need their own capitals held
  noNewComplexes: boolean;
  restrictedAttack: boolean;  // USSR may not attack in round 1
  axisTechStart: boolean;     // Germany starts with jets, Japan with super subs
  navalPlacementEnemyZones: boolean;
}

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
  sbr?: boolean;              // bomber flying a strategic bombing raid
  bbSupport?: string;         // battleship giving one-shot support to a landing in this territory
}

export type Decision =
  | { kind: 'casualties'; battle: number; by: Power; count: number; eligible: number[]; note: string }
  | { kind: 'aaCasualties'; battle: number; by: Power; count: number; eligible: number[]; note: string }
  | { kind: 'retreat'; battle: number; by: Power; options: string[] }
  | { kind: 'subWithdraw'; battle: number; by: Power; side: 'attacker' | 'defender'; subs: number[]; options: string[] };

export interface DiceRoll { who: 'attacker' | 'defender'; label: string; dice: { unit: number; type: UnitType; value: number; need: number; hit: boolean }[] }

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

export interface LogEntry { round: number; power: Power; text: string }

export interface GameState {
  version: 1;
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
  winner: { side: Side; reason: string } | null;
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
  | { t: 'endPhase' };

export interface GameEvent {
  kind: 'log' | 'dice' | 'capture' | 'destroyed' | 'phase' | 'battle' | 'tech' | 'income' | 'victory';
  text: string;
  roll?: DiceRoll;
  battle?: number;
  space?: string;
}

export interface Result { ok: boolean; error?: string; state: GameState; events: GameEvent[] }
