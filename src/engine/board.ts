// The active scenario's map as a graph. setMap() is called by useScenario().
import type { Power } from './types';
import { m, type Msg } from '../i18n/i18n';

/** a named place inside a space: a walled city, a pass (關), a ford or a port. Its name is key 'place.<id>'. */
export interface MapPoint { id: string; name: string; kind: 'city' | 'pass' | 'ford' | 'port'; x: number; y: number }
export interface MapTerritory {
  id: string; name: string; owner: Power | null; ipc: number; ic: boolean; island: boolean; d: string; x: number; y: number;
  /** a key of the terrain table; plain when absent */
  terrain?: string;
  /** the region (州) the space belongs to */
  region?: string;
  points?: MapPoint[];
}
/** a sea zone, or a stretch of navigable river (kind 'river') that boats move along */
export interface MapZone { id: string; name: string; d: string; x: number; y: number; kind?: 'sea' | 'river' }
export interface Canal { id: string; name: string; zones: [string, string]; controls: string[] }
/**
 * A feature on a land border. 'river': crossing ends land movement, unless at a ford, and the defender
 * gets a bonus against attacks across it. 'pass': the only road through mountains; the defender gets a bigger bonus.
 * Borders that cannot be crossed at all (a great river away from its fords, a mountain range) are simply not land links.
 */
export interface MapBorder { a: string; b: string; kind: 'river' | 'pass'; name?: string; ford?: boolean; point?: string }
/** a group of spaces (州); holding all of them adds bonus to production */
export interface MapRegion { id: string; name: string; spaces: string[]; bonus: number; x?: number; y?: number }
export interface MapData {
  w: number; h: number; territories: MapTerritory[]; zones: MapZone[]; neutral: string; graticule: string;
  landLinks: [string, string][]; seaLand: [string, string][]; seaSea: [string, string][]; canals: Canal[];
  regions?: MapRegion[];
  borders?: MapBorder[];
  /** drawing only: river lines and region outlines as SVG path data */
  rivers?: string;
  regionLines?: string;
}

export let MAP: MapData;
export let TERRITORY: Record<string, MapTerritory>;
export let ZONE: Record<string, MapZone>;
export let REGION: Record<string, MapRegion>;
let borderAt: Map<string, MapBorder>;
let landAdj: Record<string, Set<string>>, seaAdj: Record<string, Set<string>>, coast: Record<string, Set<string>>;

const add = (g: Record<string, Set<string>>, a: string, b: string) => { (g[a] ??= new Set()).add(b); (g[b] ??= new Set()).add(a); };
export function setMap(map: MapData) {
  MAP = map;
  TERRITORY = Object.fromEntries(map.territories.map(t => [t.id, t]));
  ZONE = Object.fromEntries(map.zones.map(z => [z.id, z]));
  REGION = Object.fromEntries((map.regions ?? []).map(r => [r.id, r]));
  borderAt = new Map();
  for (const b of map.borders ?? []) { borderAt.set(b.a + '|' + b.b, b); borderAt.set(b.b + '|' + b.a, b); }
  landAdj = {}; seaAdj = {}; coast = {};
  for (const [a, b] of map.landLinks) add(landAdj, a, b);
  for (const [a, b] of map.seaSea) add(seaAdj, a, b);
  for (const [z, t] of map.seaLand) add(coast, z, t);
}

export const isZone = (id: string) => id in ZONE;
export const isTerritory = (id: string) => id in TERRITORY;
/** the map file's own name of a space; screens show placeMsg(id), translated, instead */
export const spaceName = (id: string) => (TERRITORY[id] ?? ZONE[id])?.name ?? id;
/** a space's name as a message: key 'place.<id>', falling back to the map file's name */
export const placeMsg = (id: string): Msg => m('place.' + id, { fallback: spaceName(id) });
/** a canal's name as a message: key 'canal.<id>', falling back to the map file's name */
export const canalMsg = (c: Canal): Msg => m('canal.' + c.id, { fallback: c.name });

const none = new Set<string>();
/** land territories sharing a border */
export const landNeighbors = (id: string) => landAdj[id] ?? none;
/** sea zones sharing a border (canals excluded) */
export const seaNeighbors = (id: string) => seaAdj[id] ?? none;
/** for a territory: the sea zones on its coast; for a sea zone: the coastal territories */
export const coastOf = (id: string) => coast[id] ?? none;
/** every adjacent space, any kind (used for air movement) */
export function allNeighbors(id: string): string[] {
  return [...landNeighbors(id), ...seaNeighbors(id), ...coastOf(id), ...canalNeighbors(id)];
}
export function canalNeighbors(zone: string): string[] {
  return MAP.canals.filter(c => c.zones.includes(zone)).map(c => c.zones[0] === zone ? c.zones[1] : c.zones[0]);
}
export function canalBetween(a: string, b: string): Canal | undefined {
  return MAP.canals.find(c => c.zones.includes(a) && c.zones.includes(b));
}

/** the river or pass on the land border between two spaces, if any */
export const borderBetween = (a: string, b: string): MapBorder | undefined => borderAt.get(a + '|' + b);
/** a space's terrain, 'plain' when the map gives none */
export const terrainOf = (id: string) => TERRITORY[id]?.terrain ?? 'plain';
export const hasPoint = (id: string, kind: MapPoint['kind']) => !!TERRITORY[id]?.points?.some(p => p.kind === kind);
/** a region's name as a message: key 'region.<id>' */
export const regionMsg = (id: string): Msg => m('region.' + id, { fallback: REGION[id]?.name ?? id });
