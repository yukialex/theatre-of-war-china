// River blockades (Scenario.blockades): each crossing point of a great river belongs to one stretch of
// river. While a side's enemies hold warships on that stretch, its armies cannot cross there by land.
// In a combat move they may cross only alongside their own warships sailing into the stretch: the
// crossing then waits for the river battle, like a landing waits for the sea battle, and goes ahead
// only if the river is won.
import type { GameState, Power } from './types';
import { SCN, SIDE, UNITS } from './rules';
import { TERRITORY, borderBetween, landNeighbors } from './board';

/** a ship that fights: holds a river stretch (transports do not) */
export const isWarship = (t: string) => UNITS[t]?.domain === 'sea' && UNITS[t].attack > 0;

/** the river stretch that watches the crossing between two land spaces, if any */
export function crossingZone(a: string, b: string): string | undefined {
  const x = borderBetween(a, b);
  return x?.point ? SCN.blockades?.[x.point] : undefined;
}
/** enemy warships on a stretch, from a faction's point of view */
export const holdsRiver = (s: Pick<GameState, 'units'>, zone: string, p: Power, enemy = true) =>
  s.units.some(u => u.at === zone && isWarship(u.type) && (enemy ? SIDE[u.owner] !== SIDE[p] : u.owner === p));
/** the stretch blockading a faction's crossing from a to b, if enemy warships hold it */
export function blockade(s: Pick<GameState, 'units'>, a: string, b: string, p: Power): string | undefined {
  const z = crossingZone(a, b);
  return z && holdsRiver(s, z, p) ? z : undefined;
}

/** the land crossings a stretch of river watches, each as [one bank, the other] */
export function crossingsOf(zone: string): [string, string][] {
  const out: [string, string][] = [];
  for (const a in TERRITORY) for (const b of landNeighbors(a)) if (a < b && crossingZone(a, b) === zone) out.push([a, b]);
  return out;
}
