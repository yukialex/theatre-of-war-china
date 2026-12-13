// Generals in battle: who commands each side, how many units they lead, and what their traits do.
//
// Leadership: only each side's best general leads, lifting twice that leadership in units by one.
// Traits (Scenario.generals[id].trait) work for every general of the side in the battle:
//   cavalry     the side's attacking cavalry ignore the terrain penalty, and are led first
//   naval       leads ships: at sea only naval commanders lead, from aboard a ship in the zone
//               or from a land space on its shore
//   siege       knocks down a point of wall at the start of each round of an assault, like a siege engine
//   defender    leads as if one leadership higher when defending on land
//   strategist  the enemy's best general leads as if one leadership lower; when attacking, the
//               defenders get no first-round river or pass bonus
import type { Battle, GameState, Unit } from './types';
import type { Trait } from './scenario';
import { SCN, SIDE, hasTag, leadership } from './rules';
import { coastOf } from './board';

export type { Trait };
export const TRAITS: Trait[] = ['cavalry', 'naval', 'siege', 'defender', 'strategist'];

type Who = 'attacker' | 'defender';
type Where = Pick<Battle, 'at' | 'attacker' | 'kind'>;

export const isGeneral = (u: { type: string; name?: string }) => hasTag(u.type, 'general') && !!u.name;
/** a general's trait, if any */
export const traitOf = (u: { type: string; name?: string }): Trait | undefined =>
  isGeneral(u) ? SCN.generals?.[u.name!]?.trait : undefined;
export const hasTrait = (us: { type: string; name?: string }[], t: Trait) => us.some(u => traitOf(u) === t);

/**
 * The generals who command a side in a battle. On land: the side's generals in the space.
 * At sea: the side's naval commanders aboard a ship in the zone or standing on its shore.
 */
export function commanders(s: GameState, b: Where, who: Who): Unit[] {
  const att = SIDE[b.attacker];
  const mine = (u: Unit) => who === 'attacker' ? u.owner === b.attacker : SIDE[u.owner] !== att;
  if (b.kind === 'land') return s.units.filter(u => u.at === b.at && isGeneral(u) && mine(u) && !u.onTransport && !u.pendingLanding);
  // at sea, the defending side is that of the ships being attacked
  const sides = new Set(s.units.filter(u => u.at === b.at && SIDE[u.owner] !== att).map(u => SIDE[u.owner]));
  const ours = (u: Unit) => who === 'attacker' ? u.owner === b.attacker : sides.has(SIDE[u.owner]);
  const shore = coastOf(b.at);
  return s.units.filter(u => traitOf(u) === 'naval' && ours(u) && (u.at === b.at || shore.has(u.at)) && !u.pendingLanding);
}

export interface Generalship {
  /** leadership in effect after traits: twice this many units are led */
  lead: number;
  /** the general whose leadership counts, if any */
  best?: Unit;
  /** traits of this side's generals in the battle */
  traits: Set<Trait>;
}

/**
 * A side's command from its generals (`mine`) and the enemy's (`theirs`): the best leadership,
 * one higher for a defender defending on land, one lower if the enemy has a strategist.
 */
export function commandOf(mine: Unit[], theirs: Unit[], who: Who, land: boolean): Generalship {
  const value = (g: Unit) => leadership(g) + (land && who === 'defender' && traitOf(g) === 'defender' ? 1 : 0);
  let best: Unit | undefined;
  for (const g of mine) if (value(g) > 0 && (!best || value(g) > value(best))) best = g;
  const lead = best ? Math.max(0, value(best) - (land && hasTrait(theirs, 'strategist') ? 1 : 0)) : 0;
  return { lead, best, traits: new Set(mine.map(traitOf).filter((t): t is Trait => !!t)) };
}

/** a side's command in a battle on the board */
export function command(s: GameState, b: Where, who: Who): Generalship {
  const other: Who = who === 'attacker' ? 'defender' : 'attacker';
  return commandOf(commanders(s, b, who), commanders(s, b, other), who, b.kind === 'land');
}
