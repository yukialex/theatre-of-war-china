// Diplomacy with minor powers (Scenario.diplomacy): at the start of its turn a faction may send one envoy
// to a minor power whose land borders its own. Each envoy die costs gold and wins a point of favour on the
// minor power's number for that faction or less. When a faction's favour reaches the minor power's mark,
// the minor power joins it: its spaces and armies become the faction's. A faction that attacks a minor
// power is refused for good.
import type { GameState, Power } from './types';
import { SCN, isPlaying } from './rules';
import { TERRITORY, landNeighbors } from './board';
import { reformEnvoy } from './reforms';

/** favour of a faction that has attacked the minor power: its envoys are refused */
export const REFUSED = -1;

export const favourOf = (s: Pick<GameState, 'favour'>, minor: Power, p: Power) => s.favour?.[minor]?.[p] ?? 0;
/** the favour that wins a minor power over (0 if it cannot be) */
export const favourNeeded = (minor: Power) => SCN.diplomacy?.minors[minor]?.favour ?? 0;
/** what a faction's envoy dice must roll for this minor power */
export function envoyNeed(minor: Power, p: Power, tech?: string[]): number {
  const base = SCN.diplomacy?.minors[minor]?.need?.[p] ?? SCN.diplomacy?.need ?? 0;
  return base > 0 ? Math.min(5, base + reformEnvoy(tech)) : base;
}

/** the minor powers a faction can send an envoy to now: still holding land next to the faction's own, and willing */
export function envoyTargets(s: Pick<GameState, 'owner' | 'favour'>, p: Power): Power[] {
  const d = SCN.diplomacy;
  if (!d || !isPlaying(p)) return [];
  const out = new Set<Power>();
  for (const t in TERRITORY) {
    if (s.owner[t] !== p) continue;
    for (const n of landNeighbors(t)) {
      const o = s.owner[n];
      if (o && d.minors[o] && favourOf(s, o, p) !== REFUSED && envoyNeed(o, p) > 0) out.add(o);
    }
  }
  return [...out];
}

/** whether the faction to move may still send an envoy this turn */
export const envoyPhase = (s: GameState) =>
  !s.winner && !s.decision && !s.envoyDone && (s.phase === 'research' || s.phase === 'purchase');
