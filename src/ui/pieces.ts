// Playing pieces: each scenario's own silhouettes, drawn as painted miniatures standing on a round base.
// Each symbol uses currentColor for the paint, so one symbol serves every faction.
import type { Power, UnitType } from '../engine/types';
import type { Faction } from '../engine/scenario';
import { SCN } from '../engine/rules';
import { SCENARIO_LIST } from '../scenarios';

// faction ids are unique across scenarios, so a faction's colours can be found even outside the active one
const faction = (p: Power): Faction | undefined => [...SCN.factions, ...SCN.minors ?? []].find(f => f.id === p)
  ?? SCENARIO_LIST.flatMap(x => [...x.factions, ...x.minors ?? []]).find(f => f.id === p);
export const factionColor = (p: Power) => faction(p)?.color ?? '#777';
export const factionLight = (p: Power) => faction(p)?.light ?? '#ccc';
export const factionDark = (p: Power) => faction(p)?.dark ?? '#333';


/** <defs> with one symbol per piece of the active scenario; insert into the page's SVG */
export function pieceDefs(): string {
  let s = `<radialGradient id="pc-shine" cx="35%" cy="25%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".45" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>
  <linearGradient id="pc-base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient>
  <filter id="pc-shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="1.2" dy="2.2" stdDeviation="1.4" flood-color="#000" flood-opacity=".55"/></filter>`;
  for (const [k, d] of Object.entries(SCN.pieces)) {
    const flies = SCN.units[k]?.domain === 'air';
    const base = flies ? '' : `<ellipse cx="24" cy="41" rx="17" ry="4.6" fill="currentColor"/><ellipse cx="24" cy="41" rx="17" ry="4.6" fill="url(#pc-base)"/>`;
    const stand = flies ? `<ellipse cx="24" cy="44" rx="11" ry="3" fill="currentColor"/><ellipse cx="24" cy="44" rx="11" ry="3" fill="url(#pc-base)"/><rect x="23" y="36" width="2" height="8" fill="currentColor"/>` : '';
    s += `<symbol id="pc-${k}" viewBox="0 0 48 48" overflow="visible">${base}${stand}<path d="${d}" fill="currentColor" stroke="#0007" stroke-width=".9" stroke-linejoin="round"/><path d="${d}" fill="url(#pc-shine)"/></symbol>`;
  }
  return s;
}

/** one piece as SVG markup, with an optional count chip */
export function pieceSvg(type: UnitType | 'ic', owner: Power, x: number, y: number, size: number, count = 1, extra = ''): string {
  const chip = count > 1
    ? `<g transform="translate(${x + size * .36} ${y + size * .3})"><circle r="${size * .24}" fill="#f7f1df" stroke="${factionDark(owner)}" stroke-width="${size * .05}"/><text y="${size * .09}" text-anchor="middle" font-size="${size * .28}" font-weight="700" fill="#1d1b16" font-family="'Barlow Condensed',sans-serif">${count}</text></g>`
    : '';
  return `<g class="piece" ${extra}><use href="#pc-${type}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" color="${factionColor(owner)}" filter="url(#pc-shadow)"/>${chip}</g>`;
}

/** a standalone piece picture for HTML panels */
export function pieceIcon(type: UnitType | 'ic', owner: Power, size = 40, count = 1): string {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">${pieceSvg(type, owner, size / 2, size / 2, size * .95, count)}</svg>`;
}
