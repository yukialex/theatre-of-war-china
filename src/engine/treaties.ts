// Treaties between great states (Scenario.treaties), the 合縱連橫 of 戰國. At the start of its turn a state
// may offer a treaty to one other state; that state answers at the start of its own next turn. On acceptance
// the two share a side (a league, 盟): they cannot attack each other, may stand in each other's spaces and
// defend together. A state already in a league brings the newcomer into it, up to the scenario's size.
// Each state still wins for itself. A member may leave at the start of its turn: free once it has kept the
// treaty for the scenario's term, otherwise at the price of half its treasury.
import type { GameState, Power } from './types';
import { SCN, TURN_ORDER, CAPITAL, isPlaying } from './rules';

/** a league's side id: 'league:' and the state that founded it */
export const isLeague = (side: string | undefined) => !!side && side.startsWith('league:');

/** the members of the state's league, itself included; [] if it is in none */
export function leagueOf(s: Pick<GameState, 'sides'>, p: Power): Power[] {
  const side = s.sides?.[p];
  return isLeague(side) ? TURN_ORDER.filter(q => s.sides?.[q] === side) : [];
}

/** a great state still in the war: it holds its capital */
export const standing = (s: Pick<GameState, 'owner'>, p: Power) => isPlaying(p) && s.owner[CAPITAL[p]] === p;

/** the states the state could offer a treaty to now */
export function treatyTargets(s: Pick<GameState, 'sides' | 'owner' | 'offers'>, p: Power): Power[] {
  const spec = SCN.treaties;
  if (!spec || !standing(s, p)) return [];
  const mine = leagueOf(s, p);
  if (Math.max(1, mine.length) + 1 > spec.maxMembers) return [];
  return TURN_ORDER.filter(q => q !== p && standing(s, q) && !leagueOf(s, q).length && !mine.includes(q)
    && !s.offers?.some(o => o.from === p && o.to === q));
}

/** the offers waiting for the state's answer */
export const offersTo = (s: Pick<GameState, 'offers'>, p: Power) => (s.offers ?? []).filter(o => o.to === p).map(o => o.from);

/** what leaving its league would cost the state now: half its treasury until it has kept the treaty for the term */
export function leaveCost(s: Pick<GameState, 'sides' | 'round' | 'ipc' | 'leagueSince'>, p: Power): number {
  const spec = SCN.treaties;
  if (!spec || !leagueOf(s, p).length) return 0;
  return s.round < (s.leagueSince?.[p] ?? 0) + spec.term ? Math.floor((s.ipc[p] ?? 0) / 2) : 0;
}

/** whether the state to move may still deal in treaties this turn: before it moves */
export const treatyPhase = (s: GameState) =>
  !!SCN.treaties && !s.winner && !s.decision && (s.phase === 'research' || s.phase === 'purchase');
