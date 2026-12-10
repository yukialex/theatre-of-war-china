// The active scenario's map as a graph. setMap() is called by useScenario().
import type { Power } from './types';
import { m, type Msg } from '../i18n/i18n';

export interface MapTerritory { id: string; name: string; owner: Power | null; ipc: number; ic: boolean; island: boolean; d: string; x: number; y: number }
export interface MapZone { id: string; name: string; d: string; x: number; y: number }
export interface Canal { id: string; name: string; zones: [string, string]; controls: string[] }
export interface MapData {
  w: number; h: number; territories: MapTerritory[]; zones: MapZone[]; neutral: string; graticule: string;
  landLinks: [string, string][]; seaLand: [string, string][]; seaSea: [string, string][]; canals: Canal[];
}

export let MAP: MapData;
export let TERRITORY: Record<string, MapTerritory>;
export let ZONE: Record<string, MapZone>;
let landAdj: Record<string, Set<string>>, seaAdj: Record<string, Set<string>>, coast: Record<string, Set<string>>;

const add = (g: Record<string, Set<string>>, a: string, b: string) => { (g[a] ??= new Set()).add(b); (g[b] ??= new Set()).add(a); };
export function setMap(map: MapData) {
  MAP = map;
  TERRITORY = Object.fromEntries(map.territories.map(t => [t.id, t]));
  ZONE = Object.fromEntries(map.zones.map(z => [z.id, z]));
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
