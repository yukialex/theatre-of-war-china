// The map builder shared by the eras: each era's tools/build-map-<era>.mjs gives its tables and calls
// buildMap(). Spaces are grown from a point near each seat over a 0.05° grid, as far as a set radius,
// unable to cross a barrier river (from a given longitude) or the mountain ridges, so borders follow them.
// Geography (coastline, rivers, lakes) is Natural Earth, public domain.
//
// Tables (see tools/build-map-sanguo.mjs for an example of each):
//   ERA         the scenario folder under src/scenarios/ the map and place names are written to
//   REGIONS     [id, 中文, English, production bonus]
//   J           spaces: [id, 中文, English, region, lon, lat, terrain, production, holder, growth radius km]
//   SEATS       spaces with a seat of government at the start (troops are raised there)
//   CITIES      walled cities: [id, 中文, English, space, lon, lat]
//   PASSES      [space, space, id, 中文, English, lon, lat]; FORDS the same, for crossings of the barrier river
//   EASY_FORDS  [space, space] on other rivers; NO_LINK, EXTRA_LINK [space, space] by hand
//   RIDGES      [name, line]; BARRIER { river: Natural Earth name, fromLon } or null; FORD_RIVER its name
//   REACHES     navigable water: [id, 中文, English, river, lon from, lon to, label lon, label lat, max lat?]
//   REACH_LINKS [reach, reach or sea]; SEAS [id, 中文, English, seed lon, lat]
//   DRAW_RIVERS, BORDER_RIVERS  Natural Earth river names drawn, and those whose crossings are river borders
//   OFF_BOARD   [w, s, e, n] boxes of land left out of play; VIEW [w, s, e, n] the part of the world shown
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as turf from '@turf/turf';
import * as d3 from 'd3-geo';
import { contours } from 'd3-contour';
import * as topo from 'topojson-client';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));

export function buildMap(neDir, cfg) {
  const { ERA, REGIONS, J, SEATS, CITIES, PASSES, FORDS, EASY_FORDS, NO_LINK, EXTRA_LINK, RIDGES, BARRIER, FORD_RIVER,
    REACHES, REACH_LINKS, SEAS, DRAW_RIVERS, BORDER_RIVERS, OFF_BOARD, VIEW } = cfg;
  const readGeo = f => JSON.parse(readFileSync(path.join(neDir, f), 'utf8'));
  const landTopo = require('world-atlas/land-50m.json');

  // ---------- grid ----------
  const RES = 0.05, LON0 = 93.0, LAT1 = 46.0, NX = Math.round((128.0 - LON0) / RES), NY = Math.round((LAT1 - 14.0) / RES);
  const lonOf = i => LON0 + (i + .5) * RES, latOf = j => LAT1 - (j + .5) * RES;
  const cellAt = (lon, lat) => { const i = Math.floor((lon - LON0) / RES), j = Math.floor((LAT1 - lat) / RES); return j * NX + i; };
  const N = NX * NY;
  const land = new Uint8Array(N);
  function fillPolygon(rings, val, arr) {
    const rows = new Map();
    for (const r of rings) for (let k = 0; k < r.length - 1; k++) {
      const [x1, y1] = r[k], [x2, y2] = r[k + 1];
      if (y1 === y2) continue;
      const ylo = Math.min(y1, y2), yhi = Math.max(y1, y2);
      for (let j = Math.max(0, Math.ceil((LAT1 - yhi) / RES - .5)); j <= Math.min(NY - 1, Math.floor((LAT1 - ylo) / RES - .5)); j++) {
        const y = latOf(j); if (y < ylo || y >= yhi) continue;
        (rows.get(j) ?? rows.set(j, []).get(j)).push(x1 + (y - y1) / (y2 - y1) * (x2 - x1));
      }
    }
    for (const [j, xs] of rows) {
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let i = Math.max(0, Math.ceil((xs[k] - LON0) / RES - .5)); i < NX && lonOf(i) < xs[k + 1]; i++) arr[j * NX + i] = val;
    }
  }
  const landGeo = topo.feature(landTopo, landTopo.objects.land);
  for (const f of landGeo.features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const p of polys) {
      const bb = turf.bbox(turf.polygon(p));
      if (bb[2] < LON0 || bb[0] > 128 || bb[3] < 14 || bb[1] > LAT1) continue;
      fillPolygon(p, 1, land);
    }
  }
  const offBoard = new Uint8Array(N);
  for (const [w, s, e, n] of OFF_BOARD) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++)
    if (lonOf(i) >= w && lonOf(i) <= e && latOf(j) >= s && latOf(j) <= n) offBoard[j * NX + i] = 1;

  // rivers, as Natural Earth lines (several features per name)
  const riversGeo = readGeo('ne_10m_rivers_lake_centerlines.geojson');
  const inView = f => f.geometry && (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates)
    .some(l => l.some(([x, y]) => x > LON0 && x < 128 && y > 14 && y < LAT1));
  const riverLines = name => riversGeo.features.filter(f => f.properties.name_en === name || f.properties.name === name).filter(inView)
    .flatMap(f => f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates);
  const barrierLines = BARRIER ? riverLines(BARRIER.river) : [];
  if (BARRIER && !barrierLines.length) throw new Error('no ' + BARRIER.river + ' in the Natural Earth file');

  // barrier cells: a 4-connected trace of a line, so growth cannot slip diagonally through it
  const barrier = new Uint8Array(N);
  function trace(line, arr, val, test = () => true) {
    for (let k = 0; k < line.length - 1; k++) {
      const [x1, y1] = line[k], [x2, y2] = line[k + 1];
      if (!test(x1, y1) && !test(x2, y2)) continue;
      const steps = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) / (RES / 3));
      let prev = -1;
      for (let s = 0; s <= steps; s++) {
        const x = x1 + (x2 - x1) * s / steps, y = y1 + (y2 - y1) * s / steps, c = cellAt(x, y);
        if (prev >= 0 && c !== prev && (c % NX) !== (prev % NX) && Math.floor(c / NX) !== Math.floor(prev / NX))
          arr[Math.floor(prev / NX) * NX + (c % NX)] = val; // fill the corner between diagonal steps
        arr[c] = val; prev = c;
      }
    }
  }
  if (BARRIER) for (const l of barrierLines) trace(l, barrier, 1, x => x >= BARRIER.fromLon);
  for (const [, l] of RIDGES) trace(l, barrier, 2);

  // ---------- grow the 郡: shortest distance from each seed, in km, not crossing barriers ----------
  const owner = new Int16Array(N).fill(-1), dist = new Float64Array(N).fill(Infinity);
  const heap = []; // [d, cell, k]
  const push = (x) => { heap.push(x); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  J.forEach((j, k) => {
    const c = cellAt(j[4], j[5]);
    if (!land[c]) throw new Error('seed in the sea: ' + j[0]);
    if (barrier[c]) throw new Error('seed on a barrier: ' + j[0]);
    dist[c] = 0; push([0, c, k]);
  });
  const KM = 111.2 * RES;
  while (heap.length) {
    const [d, c, k] = pop();
    if (d > dist[c] || owner[c] >= 0) continue;
    owner[c] = k;
    const i = c % NX, j = (c - i) / NX, dx = KM * Math.cos(latOf(j) * Math.PI / 180), radius = J[k][9] ?? 260;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
      const n = jj * NX + ii;
      if (!land[n] || offBoard[n] || barrier[n] || owner[n] >= 0) continue;
      if (di && dj && (barrier[j * NX + ii] || barrier[jj * NX + i])) continue; // no corner-cutting past a barrier
      const nd = d + Math.hypot(di * dx, dj * KM);
      if (nd > radius || nd >= dist[n]) continue;
      dist[n] = nd; push([nd, n, k]);
    }
  }
  // barrier cells join the 郡 beside them, so the board has no gaps along rivers and ridges
  const onBarrier = new Int16Array(N).fill(0);
  for (let pass = 0; pass < 3; pass++) for (let c = 0; c < N; c++) {
    if (owner[c] >= 0 || !barrier[c] || !land[c]) continue;
    const i = c % NX, j = (c - i) / NX;
    let best = -1, bd = Infinity;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (j + dj) * NX + i + di; if (n < 0 || n >= N) continue;
      if (owner[n] >= 0 && !onBarrier[n] && dist[n] < bd) { bd = dist[n]; best = owner[n]; }
    }
    if (best >= 0) { owner[c] = best; onBarrier[c] = barrier[c]; dist[c] = bd; }
  }

  // ---------- seas: water cells grown from sea seeds ----------
  const sea = new Int16Array(N).fill(-1); const q = [];
  SEAS.forEach(([id, , , lon, lat], z) => { const c = cellAt(lon, lat); if (land[c]) throw new Error('sea seed on land ' + id); sea[c] = z; q.push(c); });
  for (let h = 0; h < q.length; h++) {
    const c = q[h], i = c % NX, j = (c - i) / NX;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
      const n = jj * NX + ii; if (land[n] || sea[n] >= 0) continue; sea[n] = sea[c]; q.push(n);
    }
  }

  // ---------- links ----------
  const key = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  const shared = new Map(); // pair -> {edges, barrier1 (Yangtze), barrier2 (ridge)}
  for (let c = 0; c < N; c++) {
    const a = owner[c]; if (a < 0) continue;
    const i = c % NX;
    for (const n of [i + 1 < NX ? c + 1 : -1, c + NX < N ? c + NX : -1]) {
      if (n < 0) continue; const b = owner[n]; if (b < 0 || b === a) continue;
      const kk = key(J[a][0], J[b][0]); const e = shared.get(kk) ?? shared.set(kk, { edges: 0, river: 0, ridge: 0 }).get(kk);
      e.edges++;
      const br = Math.max(onBarrier[c], onBarrier[n]);
      if (br === 1) e.river++; if (br === 2) e.ridge++;
    }
  }
  const ID = Object.fromEntries(J.map((j, k) => [j[0], k]));
  for (const [a, b] of [...PASSES, ...FORDS, ...EASY_FORDS]) for (const x of [a, b]) if (!(x in ID)) throw new Error('unknown space ' + x);
  const passAt = new Map(PASSES.map(p => [key(p[0], p[1]), p])), fordAt = new Map(FORDS.map(f => [key(f[0], f[1]), f]));
  const easyFord = new Set(EASY_FORDS.map(([a, b]) => key(a, b)));
  const noLink = new Set(NO_LINK.map(([a, b]) => key(a, b)));
  const links = [], borders = [], closed = [];
  const seat = id => [J[ID[id]][4], J[ID[id]][5]];
  const crosses = (a, b, lines) => lines.some(l => l.length > 1 && turf.booleanIntersects(turf.lineString([seat(a), seat(b)]), turf.lineString(l)));
  const borderRivers = BORDER_RIVERS.flatMap(riverLines);
  for (const [kk, e] of shared) {
    const [a, b] = kk.split('|');
    if (e.edges < 3 || noLink.has(kk)) continue; // touching at a corner is not a border
    const pass = passAt.get(kk), ford = fordAt.get(kk);
    const blocked = (e.river + e.ridge) / e.edges > .5;
    if (blocked && !pass && !ford) { closed.push(kk + (e.river > e.ridge ? ' (river)' : ' (ridge)')); continue; }
    links.push([a, b]);
    if (pass) borders.push({ a, b, kind: 'pass', name: pass[3], point: pass[2] });
    else if (ford) borders.push({ a, b, kind: 'river', name: FORD_RIVER, point: ford[2] });
    else if (crosses(a, b, borderRivers)) borders.push({ a, b, kind: 'river', ...(easyFord.has(kk) ? { ford: true } : {}) });
  }
  for (const p of PASSES) if (!links.some(([a, b]) => key(a, b) === key(p[0], p[1]))) {
    links.push([p[0], p[1]]); borders.push({ a: p[0], b: p[1], kind: 'pass', name: p[3], point: p[2] });
  }
  for (const f of FORDS) if (!links.some(([a, b]) => key(a, b) === key(f[0], f[1]))) {
    links.push([f[0], f[1]]); borders.push({ a: f[0], b: f[1], kind: 'river', name: FORD_RIVER, point: f[2] });
  }
  for (const [a, b] of EXTRA_LINK) links.push([a, b]);

  // coasts: a 郡 touching a sea zone
  const seaLand = new Set(), seaSea = new Set();
  for (let c = 0; c < N; c++) {
    const z = sea[c]; if (z < 0) continue;
    const i = c % NX, j = (c - i) / NX;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
      const n = jj * NX + ii;
      if (owner[n] >= 0) seaLand.add(SEAS[z][0] + '|' + J[owner[n]][0]);
      if (sea[n] >= 0 && sea[n] !== z && !(di && dj)) seaSea.add(key(SEAS[z][0], SEAS[sea[n]][0]));
    }
  }
  // river reaches: the 郡 within two cells of the river line along the stretch
  const reachLines = REACHES.map(([, , , river, from, to, , , maxLat]) => riverLines(river).flatMap(l => {
    const out = []; let cur = [];
    for (const p of l) { if (p[0] >= from && p[0] <= to && !(maxLat && p[1] > maxLat)) cur.push(p); else if (cur.length) { out.push(cur); cur = []; } }
    if (cur.length) out.push(cur);
    return out.filter(x => x.length > 1);
  }));
  REACHES.forEach(([id], r) => {
    if (!reachLines[r].length) throw new Error('empty reach ' + id);
    const mark = new Uint8Array(N); for (const l of reachLines[r]) trace(l, mark, 1);
    for (let c = 0; c < N; c++) if (mark[c]) {
      const i = c % NX, j = (c - i) / NX;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const n = (j + dj) * NX + i + di; if (n >= 0 && n < N && owner[n] >= 0) seaLand.add(id + '|' + J[owner[n]][0]);
      }
    }
  });
  for (const [a, b] of REACH_LINKS) seaSea.add(key(a, b));

  // ---------- projection and drawing ----------
  const range = (a, b, st) => { const o = []; for (let x = a; st > 0 ? x < b : x > b; x += st) o.push(+x.toFixed(6)); return o; };
  const proj = d3.geoConicEqualArea().parallels([25, 40]).rotate([-110, 0]);
  const viewOutline = turf.polygon([[[VIEW[0], VIEW[1]], ...range(VIEW[0], VIEW[2] + .01, .5).map(x => [x, VIEW[1]]), [VIEW[2], VIEW[3]],
    ...range(VIEW[2], VIEW[0] - .01, -.5).map(x => [x, VIEW[3]]), [VIEW[0], VIEW[1]]]]);
  const W = 2400;
  proj.fitWidth(W, turf.rewind(viewOutline, { reverse: true }));
  const [[, y0], [, y1]] = d3.geoPath(proj).bounds(turf.rewind(viewOutline, { reverse: true }));
  const H = Math.ceil(y1 - y0);
  proj.translate([proj.translate()[0], proj.translate()[1] - y0]);
  const pr = ([lon, lat]) => proj([lon, lat]).map(v => Math.round(v * 10) / 10);
  const gp = d3.geoPath(proj).digits(1);
  // a grid mask outlined in projected coordinates
  function outline(test) {
    const mask = new Float64Array(N); for (let c = 0; c < N; c++) mask[c] = test(c) ? 1 : 0;
    const mp = contours().size([NX, NY]).thresholds([.5])(mask)[0];
    let d = '';
    for (const poly of mp.coordinates) for (const ring of poly) {
      const pts = ring.map(([gx, gy]) => pr([LON0 + gx * RES, LAT1 - gy * RES]));
      const keep = pts.filter((p, k) => !k || Math.abs(p[0] - pts[k - 1][0]) + Math.abs(p[1] - pts[k - 1][1]) > .8);
      if (keep.length > 2) d += 'M' + keep.map(p => p[0] + ' ' + p[1]).join('L') + 'Z';
    }
    return d;
  }
  // label point: the cell deepest inside the mask
  function deepest(test) {
    const dd = new Int16Array(N).fill(-1), qq = [];
    for (let c = 0; c < N; c++) if (test(c)) {
      const i = c % NX;
      const edge = [c - 1, c + 1, c - NX, c + NX].some((n, k) => n < 0 || n >= N || (k < 2 && Math.floor(n / NX) !== Math.floor(c / NX)) || !test(n));
      if (edge) { dd[c] = 0; qq.push(c); } void i;
    }
    for (let h = 0; h < qq.length; h++) for (const n of [qq[h] - 1, qq[h] + 1, qq[h] - NX, qq[h] + NX]) if (n >= 0 && n < N && test(n) && dd[n] < 0) { dd[n] = dd[qq[h]] + 1; qq.push(n); }
    let best = -1, bi = -1; for (const c of qq) if (dd[c] > best) { best = dd[c]; bi = c; }
    return [lonOf(bi % NX), latOf(Math.floor(bi / NX))];
  }
  const cityOf = Object.fromEntries(J.map(j => [j[0], []]));
  for (const [id, zh, , jun, lon, lat] of CITIES) {
    if (owner[cellAt(lon, lat)] !== ID[jun]) console.warn(`city ${zh} is not inside ${jun} on the grid`);
    cityOf[jun].push({ id, name: zh, kind: 'city', ...Object.fromEntries(['x', 'y'].map((k, i) => [k, pr([lon, lat])[i]])) });
  }
  for (const [a, , id, zh, , lon, lat] of PASSES) cityOf[a].push({ id, name: zh, kind: 'pass', ...xy(lon, lat) });
  for (const [a, , id, zh, , lon, lat] of FORDS) cityOf[a].push({ id, name: zh, kind: 'ford', ...xy(lon, lat) });
  function xy(lon, lat) { const [x, y] = pr([lon, lat]); return { x, y }; }

  const territories = J.map(([id, zh, , region, , , terrain, ipc, holder], k) => {
    const [x, y] = pr(deepest(c => owner[c] === k));
    return { id, name: zh, owner: holder, ipc, ic: SEATS.includes(id), island: false, d: outline(c => owner[c] === k), x, y, terrain, region, points: cityOf[id] };
  });
  const seaZones = SEAS.map(([id, zh], z) => { const [x, y] = pr(deepest(c => sea[c] === z)); return { id, name: zh, d: outline(c => sea[c] === z), x, y, kind: 'sea' }; });
  const riverZones = REACHES.map(([id, zh, , , , , lon, lat], r) => {
    const parts = reachLines[r].map(l => turf.buffer(turf.lineString(l), 7, { units: 'kilometers' }));
    const u = parts.length > 1 ? turf.union(turf.featureCollection(parts)) : parts[0];
    return { id, name: zh, d: gp(turf.rewind(u, { reverse: true })), ...xy(lon, lat), kind: 'river' };
  });
  const regionD = r => outline(c => owner[c] >= 0 && J[owner[c]][3] === r);
  const regions = REGIONS.map(([id, zh, , bonus]) => {
    const [x, y] = pr(deepest(c => owner[c] >= 0 && J[owner[c]][3] === id));
    return { id, name: zh, spaces: J.filter(j => j[3] === id).map(j => j[0]), bonus, x, y };
  });
  const lakes = readGeo('ne_10m_lakes.geojson').features.filter(f => {
    const [w, s, e, n] = turf.bbox(f); return e > VIEW[0] && w < VIEW[2] && n > VIEW[1] && s < VIEW[3] && turf.area(f) > 4e8;
  });
  const rivers = DRAW_RIVERS.flatMap(riverLines).map(l => gp({ type: 'LineString', coordinates: l })).join('');
  const out = {
    w: W, h: H,
    territories, zones: [...seaZones, ...riverZones],
    neutral: outline(c => land[c] && owner[c] < 0),
    graticule: gp(d3.geoGraticule().step([5, 5]).extent([[90, 10], [130, 50]])()),
    landLinks: links,
    seaLand: [...seaLand].map(s => s.split('|')),
    seaSea: [...seaSea].map(s => s.split('|')),
    canals: [],
    regions, borders,
    rivers: rivers + lakes.map(f => gp(f)).join(''),
    regionLines: REGIONS.map(([id]) => regionD(id)).join(''),
  };
  const dir = path.join(here, '..', 'src', 'scenarios', ERA);
  writeFileSync(path.join(dir, 'map.json'), JSON.stringify(out));
  // names for the locale files
  const names = { 'zh-Hant': {}, en: {} };
  const put = (id, zh, en) => { names['zh-Hant']['place.' + id] = zh; names.en['place.' + id] = en; };
  for (const j of J) put(j[0], j[1], j[2]);
  for (const c of CITIES) put(c[0], c[1], c[2]);
  for (const p of [...PASSES, ...FORDS]) put(p[2], p[3], p[4]);
  for (const r of REACHES) put(r[0], r[1], r[2]);
  for (const s of SEAS) put(s[0], s[1], s[2]);
  for (const r of REGIONS) { names['zh-Hant']['region.' + r[0]] = r[1]; names.en['region.' + r[0]] = r[2]; }
  writeFileSync(path.join(dir, 'places.json'), JSON.stringify(names, null, 1) + '\n');

  // ---------- report ----------
  const deg = {}; for (const [a, b] of links) { deg[a] = (deg[a] ?? 0) + 1; deg[b] = (deg[b] ?? 0) + 1; }
  console.log(`spaces ${territories.length}, seas ${seaZones.length}, river reaches ${riverZones.length}, land links ${links.length}, borders ${borders.length} (${borders.filter(b => b.kind === 'pass').length} passes), coast/river links ${out.seaLand.length}, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
  console.log('closed by a river barrier or ridge:', closed.join(', '));
  console.log('river borders:', borders.filter(b => b.kind === 'river').map(b => b.a + '-' + b.b + (b.ford ? '(ford)' : '') + (b.point ? '@' + b.point : '')).join(' '));
  console.log('neighbours:', J.map(j => j[0] + ':' + (deg[j[0]] ?? 0)).join(' '));
  const small = J.map((j, k) => [j[0], owner.reduce((a, o) => a + (o === k ? 1 : 0), 0)]).filter(([, n]) => n < 400);
  console.log('small spaces (cells):', small.map(x => x.join(':')).join(' '));
  const isolated = J.filter(j => !deg[j[0]]).map(j => j[0]); if (isolated.length) console.log('NO LAND LINKS:', isolated.join(' '));
  const coastal = new Set(out.seaLand.map(s => s[1]));
  console.log('on water:', J.filter(j => coastal.has(j[0])).length);
}
