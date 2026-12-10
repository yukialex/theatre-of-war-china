import type { Power, Side, UnitType, Buyable, Tech } from './types';

export const TURN_ORDER: Power[] = ['SU', 'GE', 'UK', 'JP', 'US'];
export const SIDE: Record<Power, Side> = { SU: 'Allies', GE: 'Axis', UK: 'Allies', JP: 'Axis', US: 'Allies' };
export const CAPITAL: Record<Power, string> = { SU: 'mos', GE: 'ger', UK: 'uk', JP: 'jpn', US: 'eus' };
export const POWER_NAME: Record<Power, string> = { SU: 'Soviet Union', GE: 'Germany', UK: 'United Kingdom', JP: 'Japan', US: 'United States' };

export interface UnitSpec { name: string; cost: number; attack: number; defense: number; move: number; domain: 'land' | 'air' | 'sea' }
export const UNITS: Record<UnitType, UnitSpec> = {
  inf: { name: 'Infantry', cost: 3, attack: 1, defense: 2, move: 1, domain: 'land' },
  arm: { name: 'Armor', cost: 5, attack: 3, defense: 2, move: 2, domain: 'land' },
  ftr: { name: 'Fighter', cost: 12, attack: 3, defense: 4, move: 4, domain: 'air' },
  bmb: { name: 'Bomber', cost: 15, attack: 4, defense: 1, move: 6, domain: 'air' },
  aa: { name: 'Antiaircraft Gun', cost: 5, attack: 0, defense: 0, move: 1, domain: 'land' },
  bb: { name: 'Battleship', cost: 24, attack: 4, defense: 4, move: 2, domain: 'sea' },
  cv: { name: 'Aircraft Carrier', cost: 18, attack: 1, defense: 3, move: 2, domain: 'sea' },
  tr: { name: 'Transport', cost: 8, attack: 0, defense: 1, move: 2, domain: 'sea' },
  sub: { name: 'Submarine', cost: 8, attack: 2, defense: 2, move: 2, domain: 'sea' },
};
export const IC_COST = 15;
export const RESEARCH_DIE_COST = 5;
export const NEUTRAL_PENALTY = 3;
export const AXIS_ECONOMIC_TARGET = 84;
// Weapons development table: die roll 1..6
export const TECH_TABLE: Tech[] = ['jets', 'rockets', 'superSubs', 'longRange', 'industrial', 'heavyBombers'];
export const TECH_NAME: Record<Tech, string> = {
  jets: 'Jet Power', rockets: 'Rockets', superSubs: 'Super Submarines',
  longRange: 'Long Range Aircraft', industrial: 'Industrial Technology', heavyBombers: 'Heavy Bombers',
};
// Casualty preference used for suggestions and the computer: cheapest and least useful first
export const LOSS_ORDER: UnitType[] = ['tr', 'inf', 'arm', 'sub', 'ftr', 'cv', 'bmb', 'bb', 'aa'];

export function cost(type: Buyable, tech: Tech[]): number {
  const base = type === 'ic' ? IC_COST : UNITS[type].cost;
  return tech.includes('industrial') ? base - 1 : base;
}
export function attackValue(type: UnitType, tech: Tech[]): number {
  if (type === 'sub' && tech.includes('superSubs')) return 3;
  return UNITS[type].attack;
}
export function defenseValue(type: UnitType, tech: Tech[]): number {
  if (type === 'ftr' && tech.includes('jets')) return 5;
  return UNITS[type].defense;
}
export function moveValue(type: UnitType, tech: Tech[]): number {
  if (tech.includes('longRange')) { if (type === 'ftr') return 6; if (type === 'bmb') return 8; }
  return UNITS[type].move;
}
export const isLand = (t: UnitType) => UNITS[t].domain === 'land';
export const isAir = (t: UnitType) => UNITS[t].domain === 'air';
export const isSea = (t: UnitType) => UNITS[t].domain === 'sea';
/** transport capacity: 1 or 2 infantry, or 1 armor, or 1 AA gun */
export function cargoFits(cargo: UnitType[]): boolean {
  if (cargo.length === 0) return true;
  if (cargo.length === 1) return ['inf', 'arm', 'aa'].includes(cargo[0]);
  if (cargo.length === 2) return cargo[0] === 'inf' && cargo[1] === 'inf';
  return false;
}
