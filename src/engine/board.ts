import raw from '../data/map.json';
import type { Power } from './types';

export interface MapTerritory { id: string; name: string; owner: Power | null; ipc: number; ic: boolean; island: boolean; d: string; x: number; y: number }
export interface MapZone { id: string; name: string; d: string; x: number; y: number }
export interface Canal { id: string; name: string; zones: [string, string]; controls: string[] }
export interface MapData {
  w: number; h: number; territories: MapTerritory[]; zones: MapZone[]; neutral: string; graticule: string;
  landLinks: [string, string][]; seaLand: [string, string][]; seaSea: [string, string][]; canals: Canal[];
}
export const MAP = raw as unknown as MapData;

export const TERRITORY: Record<string, MapTerritory> = Object.fromEntries(MAP.territories.map(t => [t.id, t]));
export const ZONE: Record<string, MapZone> = Object.fromEntries(MAP.zones.map(z => [z.id, z]));
export const isZone = (id: string) => id in ZONE;
export const isTerritory = (id: string) => id in TERRITORY;
export const spaceName = (id: string) => (TERRITORY[id] ?? ZONE[id])?.name ?? id;

const add = (m: Record<string, Set<string>>, a: string, b: string) => { (m[a] ??= new Set()).add(b); (m[b] ??= new Set()).add(a); };
const landAdj: Record<string, Set<string>> = {}, seaAdj: Record<string, Set<string>> = {}, coast: Record<string, Set<string>> = {};
for (const [a, b] of MAP.landLinks) add(landAdj, a, b);
for (const [a, b] of MAP.seaSea) add(seaAdj, a, b);
for (const [z, t] of MAP.seaLand) add(coast, z, t);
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
