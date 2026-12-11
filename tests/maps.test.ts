// Checks on every map file: links point at real spaces, borders sit on links, regions cover the board,
// every space can be reached, and every name has a translation.
import { describe, it, expect } from 'vitest';
import type { MapData } from '../src/engine/board';
import world1942 from '../src/scenarios/world1942/map.json';
import sanguo from '../src/scenarios/sanguo/map.json';
import sanguoPlaces from '../src/scenarios/sanguo/places.json';

const maps: [string, MapData][] = [['world1942', world1942 as unknown as MapData], ['sanguo', sanguo as unknown as MapData]];

describe.each(maps)('map %s', (_, map) => {
  const ter = new Set(map.territories.map(t => t.id)), zon = new Set(map.zones.map(z => z.id));
  const key = (a: string, b: string) => a < b ? a + '|' + b : b + '|' + a;
  it('has unique ids and links between real spaces', () => {
    expect(ter.size).toBe(map.territories.length);
    expect(zon.size).toBe(map.zones.length);
    for (const id of ter) expect(zon.has(id)).toBe(false);
    for (const [a, b] of map.landLinks) { expect(ter.has(a), a).toBe(true); expect(ter.has(b), b).toBe(true); expect(a).not.toBe(b); }
    for (const [z, t] of map.seaLand) { expect(zon.has(z), z).toBe(true); expect(ter.has(t), t).toBe(true); }
    for (const [a, b] of map.seaSea) { expect(zon.has(a), a).toBe(true); expect(zon.has(b), b).toBe(true); }
    expect(new Set(map.landLinks.map(([a, b]) => key(a, b))).size).toBe(map.landLinks.length);
  });
  it('puts every border on a land link', () => {
    const links = new Set(map.landLinks.map(([a, b]) => key(a, b)));
    for (const b of map.borders ?? []) expect(links.has(key(b.a, b.b)), `${b.a}-${b.b}`).toBe(true);
  });
  it('gives every space exactly one region, when the map has regions', () => {
    if (!map.regions) return;
    const seen = new Map<string, string>();
    for (const r of map.regions) for (const s of r.spaces) { expect(seen.has(s), s).toBe(false); seen.set(s, r.id); }
    for (const t of map.territories) expect(seen.get(t.id), t.id).toBe(t.region);
  });
  it('lets every space be reached by land or water', () => {
    const adj = new Map<string, string[]>();
    const add = (a: string, b: string) => { (adj.get(a) ?? adj.set(a, []).get(a)!).push(b); (adj.get(b) ?? adj.set(b, []).get(b)!).push(a); };
    for (const [a, b] of [...map.landLinks, ...map.seaLand, ...map.seaSea]) add(a, b);
    for (const c of map.canals) add(c.zones[0], c.zones[1]);
    const start = map.territories[0].id, seen = new Set([start]), q = [start];
    while (q.length) for (const n of adj.get(q.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); }
    expect([...ter, ...zon].filter(x => !seen.has(x))).toEqual([]);
  });
});

describe('the 三國 map', () => {
  const m = sanguo as unknown as MapData;
  it('has about a hundred 郡 in fourteen 州', () => {
    expect(m.territories.length).toBeGreaterThanOrEqual(80);
    expect(m.territories.length).toBeLessThanOrEqual(150);
    expect(m.regions).toHaveLength(14);
  });
  it('names every space, point and region in both languages', () => {
    const ids = [...m.territories.map(t => 'place.' + t.id), ...m.zones.map(z => 'place.' + z.id),
      ...m.territories.flatMap(t => (t.points ?? []).map(p => 'place.' + p.id)), ...m.regions!.map(r => 'region.' + r.id)];
    for (const lang of ['zh-Hant', 'en'] as const) {
      const names = sanguoPlaces[lang] as Record<string, string>;
      expect(ids.filter(k => !names[k]), lang).toEqual([]);
    }
  });
  it('crosses the 長江 below 夷陵 only at its fords', () => {
    const yangtze = m.borders!.filter(b => b.name === '長江');
    expect(yangtze.map(b => b.point).sort()).toEqual(['chibi', 'gongan', 'jingkou', 'niuzhu', 'xunyang']);
    for (const b of yangtze) expect(b.kind).toBe('river');
    const linked = (a: string, b: string) => m.landLinks.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
    expect(linked('changsha', 'nanjun')).toBe(false);
    expect(linked('lujiang', 'danyang')).toBe(false);
  });
  it('reaches 漢中 from 關中 only through passes', () => {
    for (const n of ['fufeng', 'jingzhao']) {
      const b = m.borders!.find(x => [x.a, x.b].includes('hanzhong') && [x.a, x.b].includes(n));
      expect(b?.kind, n).toBe('pass');
    }
  });
});
