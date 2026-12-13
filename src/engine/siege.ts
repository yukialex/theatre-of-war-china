// Sieges: the walls of walled cities, in eras whose scenario turns them on (Scenario.siege).
// Walls soak up the attacker's hits and, while they stand, give the defenders the city bonus.
// Damage stays between turns and is repaired one point at the start of each of the owner's turns,
// unless the city is cut off (every land neighbour held by an enemy): then it is not repaired and
// pays no income.
import type { GameState, Unit } from './types';
import { SCN, SIDE, hasTag } from './rules';
import { traitOf } from './generals';
import { hasPoint, landNeighbors } from './board';

/** full wall strength of a space: 0 where there are no walls, or the era has no siege rules */
export const wallStrength = (t: string) => (SCN.siege && hasPoint(t, 'city') ? SCN.siege.walls : 0);
export const wallDamage = (s: Pick<GameState, 'walls'>, t: string) => s.walls?.[t] ?? 0;
export const wallsLeft = (s: Pick<GameState, 'walls'>, t: string) => Math.max(0, wallStrength(t) - wallDamage(s, t));

/** knock down up to n points of wall; returns how many fell */
export function damageWalls(s: GameState, t: string, n: number): number {
  const d = Math.max(0, Math.min(n, wallsLeft(s, t)));
  if (d) (s.walls ??= {})[t] = wallDamage(s, t) + d;
  return d;
}

/**
 * points of wall a unit knocks down at the start of each round of an assault: a siege engine 1
 * (2 with the era's engine stratagem), a general who is a siege expert 1, anything else 0
 */
export const engineDamage = (s: Pick<GameState, 'tech'>, u: Unit) =>
  hasTag(u.type, 'siege') ? 1 + (SCN.siege?.engineTech && (s.tech[u.owner] ?? []).includes(SCN.siege.engineTech) ? 1 : 0)
  : traitOf(u) === 'siege' ? 1 : 0;

/** a walled city all of whose land neighbours are held by enemies of its owner */
export function isCutOff(s: Pick<GameState, 'owner'>, t: string): boolean {
  if (!wallStrength(t)) return false;
  const o = s.owner[t];
  const nb = [...landNeighbors(t)];
  if (!o || !nb.length) return false;
  return nb.every(n => { const x = s.owner[n]; return !!x && SIDE[x] !== SIDE[o]; });
}

/** the owner's walls mend one point each, unless cut off; `minors` also mends the minor powers' cities */
export function repairWalls(s: GameState, who: (owner: string) => boolean): string[] {
  const done: string[] = [];
  for (const t of Object.keys(s.walls ?? {})) {
    const o = s.owner[t];
    if (!o || !who(o) || isCutOff(s, t)) continue;
    if (--s.walls![t] <= 0) delete s.walls![t];
    done.push(t);
  }
  return done;
}
