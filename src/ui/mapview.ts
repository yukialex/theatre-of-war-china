// The board: real coastlines, sea zones, territories tinted by owner, pieces standing in each space.
import type { GameState, Power, Unit, UnitType } from '../engine/types';
import { MAP, TERRITORY, ZONE, isZone, regionMsg, type MapZone } from '../engine/board';
import { CAPITAL, TURN_ORDER, UNITS } from '../engine/rules';
import { factionLight, pieceDefs, pieceSvg } from './pieces';
import { pname } from './names';
import { t, tm } from '../i18n/i18n';
import { wallStrength, wallsLeft, isCutOff } from '../engine/siege';

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const zoneLabels = (zs: MapZone[]) => zs.map(z => `<text class="lbl" x="${z.x}" y="${z.y}" text-anchor="middle" font-size="${z.kind === 'river' ? 11 : 10}" font-style="italic" fill="#2f5d6c" stroke="#c4dde2" stroke-width="2.5" opacity=".9" pointer-events="none">${esc(pname(z.id))}</text>`).join('');
export interface Marks { selected?: string | null; dests?: Set<string>; battles?: Set<string>; info?: string | null; placeable?: Set<string> }

export class MapView {
  svg: SVGSVGElement;
  board: HTMLElement;
  zoom = 1;
  private dyn!: SVGGElement;
  private hl!: SVGGElement;

  constructor(board: HTMLElement) {
    this.board = board;
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('role', 'img');
    board.appendChild(this.svg);
    this.rebuild();
  }

  /** draw the parts that change only with the scenario or the language */
  rebuild() {
    this.svg.setAttribute('viewBox', `0 0 ${MAP.w} ${MAP.h}`);
    this.svg.setAttribute('aria-label', t('ui.boardLabel'));
    const seas = MAP.zones.filter(z => z.kind !== 'river'), rivers = MAP.zones.filter(z => z.kind === 'river');
    this.svg.innerHTML = `<defs>${pieceDefs()}
      <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#e6dcc0"/><path d="M0 0V7" stroke="#d2c59f" stroke-width="2.4"/></pattern>
      <radialGradient id="seaG" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#b9d8de"/><stop offset="1" stop-color="#8fb6c0"/></radialGradient>
      <filter id="landShadow" x="-5%" y="-5%" width="110%" height="110%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.6" flood-color="#21424c" flood-opacity=".45"/></filter></defs>
      <rect width="${MAP.w}" height="${MAP.h}" fill="url(#seaG)"/>
      <path d="${MAP.graticule}" fill="none" stroke="#ffffff40" stroke-width=".8"/>
      <g id="zones">${seas.map(z => `<path class="zone" data-s="${z.id}" d="${z.d}" stroke="#ffffff8c" stroke-width="1.2" stroke-dasharray="5 4" fill-rule="evenodd"/>`).join('')}</g>
      <g>${zoneLabels(seas)}</g>
      <g filter="url(#landShadow)"><path d="${MAP.neutral}" fill="#e6dcc0" stroke="#c6b994" stroke-width=".6"/>
      ${MAP.territories.map(t => `<path class="ter" id="t-${t.id}" data-s="${t.id}" d="${t.d}" stroke="#fdf6e1" stroke-width="1.1" stroke-linejoin="round"/>`).join('')}</g>
      ${this.features(rivers)}
      <g id="hl"></g><g id="dyn"></g>`;
    this.dyn = this.svg.querySelector('#dyn')!;
    this.hl = this.svg.querySelector('#hl')!;
    this.setZoom(this.zoom);
  }

  /** rivers, navigable river stretches, region (州) borders and names, walled cities, passes and fords */
  private features(reaches: MapZone[]): string {
    let h = '';
    if (MAP.rivers) h += `<path d="${MAP.rivers}" fill="none" stroke="#6a9fb5" stroke-width="1.3" stroke-linejoin="round" pointer-events="none"/>`;
    if (reaches.length) h += `<g id="reaches">${reaches.map(z => `<path class="zone reach" data-s="${z.id}" d="${z.d}" fill="#8fbccb" stroke="#4d8399" stroke-width="1"/>`).join('')}</g>${zoneLabels(reaches)}`;
    if (MAP.regionLines) h += `<path d="${MAP.regionLines}" fill="none" stroke="#6b3b22" stroke-width="2.6" stroke-opacity=".6" stroke-linejoin="round" pointer-events="none"/>`;
    for (const r of MAP.regions ?? []) if (r.x != null) h += `<text class="lbl" x="${r.x}" y="${r.y! + 30}" text-anchor="middle" font-size="30" font-weight="800" fill="#6b3b22" opacity=".2" pointer-events="none">${esc(tm(regionMsg(r.id)))}</text>`;
    return h;
  }

  /** walled cities, passes and fords, drawn at a steady size on screen (k) */
  private points(k: number, s: GameState): string {
    let h = '';
    for (const t of MAP.territories) for (const p of t.points ?? []) {
      const r = 4.5 * k, w = 1.2 * k;
      const mark = p.kind === 'city' ? `<rect x="${p.x - r}" y="${p.y - r}" width="${2 * r}" height="${2 * r}" fill="#3a3226" stroke="#fdf6e1" stroke-width="${w}"/>`
        : p.kind === 'pass' ? `<path d="M${p.x - 6 * k} ${p.y + 4 * k}L${p.x} ${p.y - 6 * k}L${p.x + 6 * k} ${p.y + 4 * k}Z" fill="#8c2a1c" stroke="#fdf6e1" stroke-width="${w}"/>`
        : `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="#2f6f8f" stroke="#fdf6e1" stroke-width="${w}"/>`;
      // damaged walls: a red notch per missing point; a cut-off city gets a red ring
      const max = p.kind === 'city' ? wallStrength(t.id) : 0, left = max ? wallsLeft(s, t.id) : 0;
      const dmg = max ? Array.from({ length: max - left }, (_, i) => `<rect x="${p.x - r + i * 3 * k}" y="${p.y - r - 4 * k}" width="${2.2 * k}" height="${3 * k}" fill="#c0392b"/>`).join('') : '';
      const ring = max && isCutOff(s, t.id) ? `<circle cx="${p.x}" cy="${p.y}" r="${r * 2}" fill="none" stroke="#c0392b" stroke-width="${w * 1.3}" stroke-dasharray="${2 * k} ${1.5 * k}"/>` : '';
      h += `<g pointer-events="none">${ring}${mark}${dmg}<text class="lbl" x="${p.x + 7 * k}" y="${p.y + 3.5 * k}" font-size="${9.5 * k}" fill="#4a4030" stroke="#fdf6e1" stroke-width="${2.2 * k}">${esc(pname(p.id))}</text></g>`;
    }
    return h;
  }

  setZoom(z: number, center?: [number, number]) {
    // zooming out stops when the whole world is in view
    const b = this.board, fit = Math.min(b.clientWidth / MAP.w, b.clientHeight / MAP.h);
    z = Math.max(fit, Math.min(3, z));
    const cx = center?.[0] ?? (b.scrollLeft + b.clientWidth / 2) / (MAP.w * this.zoom);
    const cy = center?.[1] ?? (b.scrollTop + b.clientHeight / 2) / (MAP.h * this.zoom);
    this.zoom = z;
    this.svg.setAttribute('width', String(Math.round(MAP.w * z)));
    this.svg.setAttribute('height', String(Math.round(MAP.h * z)));
    b.scrollLeft = cx * MAP.w * z - b.clientWidth / 2;
    b.scrollTop = cy * MAP.h * z - b.clientHeight / 2;
  }

  render(s: GameState, m: Marks) {
    const k = Math.min(1.4, Math.max(.6, 1 / this.zoom));  // labels and pieces keep a steady size on screen
    for (const t of MAP.territories) {
      const o = s.owner[t.id] as Power | null;
      const el = this.svg.querySelector(`#t-${t.id}`)!;
      el.setAttribute('fill', o ? factionLight(o) : 'url(#hatch)');
    }
    let hl = '';
    const outline = (id: string, attrs: string) => {
      hl += isZone(id) ? `<path d="${ZONE[id].d}" fill-rule="evenodd" ${attrs} pointer-events="none"/>` : `<path d="${TERRITORY[id].d}" fill-rule="evenodd" ${attrs} pointer-events="none"/>`;
    };
    for (const id of m.dests ?? []) outline(id, `fill="#ffd34d" fill-opacity=".45" stroke="#d99a00" stroke-width="${3 * k}"`);
    for (const id of m.placeable ?? []) outline(id, `fill="#9be07a" fill-opacity=".45" stroke="#3f8f1f" stroke-width="${3 * k}"`);
    for (const id of m.battles ?? []) outline(id, `fill="none" stroke="#c0201a" stroke-width="${3.5 * k}" stroke-dasharray="${8 * k} ${5 * k}"`);
    if (m.info && m.info !== m.selected) outline(m.info, `fill="none" stroke="#1d1b16" stroke-width="${2.5 * k}"`);
    if (m.selected) outline(m.selected, `fill="none" stroke="#fff" stroke-width="${4 * k}"`);
    this.hl.innerHTML = hl;

    let d = this.points(k, s);
    const caps = new Set(Object.values(CAPITAL));
    for (const t of MAP.territories) {
      const cap = caps.has(t.id), ic = s.ic[t.id];
      d += `<text class="lbl" x="${t.x}" y="${t.y - 14 * k}" text-anchor="middle" font-size="${(cap ? 13 : 11) * k}" font-weight="${cap ? 700 : 600}" fill="#1c1a15" stroke="#fdf6e1" stroke-width="${3 * k}">${cap ? '★ ' : ''}${esc(pname(t.id))}${t.ipc ? ` <tspan font-size="${9.5 * k}" fill="#6b5f43">${t.ipc}</tspan>` : ''}</text>`;
      if (ic) d += `<g pointer-events="none" opacity=".95">${pieceSvg('ic', (s.owner[t.id] ?? TURN_ORDER[0]) as Power, t.x - 30 * k, t.y - 30 * k, 18 * k)}</g>`;
      d += this.stack(s, t.id, t.x, t.y, k);
    }
    for (const z of MAP.zones) d += this.stack(s, z.id, z.x, z.y + 6 * k, k);
    this.dyn.innerHTML = d;
  }

  /** pieces in a space, one figure per owner and type with a count chip */
  private stack(s: GameState, at: string, x: number, y: number, k: number): string {
    const here = s.units.filter(u => u.at === at && !u.onTransport);
    if (!here.length) return '';
    const groups = new Map<string, Unit[]>();
    // factions in turn order first, then minor powers and anyone else present
    const owners = [...new Set([...TURN_ORDER.filter(p => here.some(u => u.owner === p)), ...here.map(u => u.owner)])];
    for (const p of owners) for (const t of Object.keys(UNITS) as UnitType[]) {
      const g = here.filter(u => u.owner === p && u.type === t);
      if (g.length) groups.set(p + ':' + t, g);
    }
    const size = 26 * k, per = 4, gap = size * .92;
    const list = [...groups.entries()];
    const rows = Math.ceil(list.length / per);
    let out = '';
    list.forEach(([key, g], i) => {
      const r = Math.floor(i / per), inRow = Math.min(per, list.length - r * per), c = i % per;
      const px = x + (c - (inRow - 1) / 2) * gap, py = y + 4 * k + r * size * .9 - (rows > 2 ? size * .4 : 0);
      const [owner, type] = key.split(':') as [Power, UnitType];
      const cargo = type === 'tr' ? s.units.filter(u => g.some(t => t.id === u.onTransport)).length : 0;
      out += pieceSvg(type, owner, px, py, size, g.length, `data-s="${at}" data-o="${owner}" data-t="${type}"`);
      if (cargo) out += `<text class="lbl" x="${px - size * .42}" y="${py - size * .25}" font-size="${10 * k}" font-weight="700" fill="#fff" stroke="#000" stroke-width="${2.5 * k}">+${cargo}</text>`;
    });
    return out;
  }

  spaceAt(target: EventTarget | null): string | null {
    const el = (target as Element | null)?.closest?.('[data-s]');
    return el ? el.getAttribute('data-s') : null;
  }
}

