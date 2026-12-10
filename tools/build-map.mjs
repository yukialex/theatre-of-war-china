// Builds src/scenarios/world1942/map.json: land territories, sea zones, neutral land, adjacency and canals.
// Geography comes from Natural Earth (world-atlas). Territory divisions and sea zones are this game's own design.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as turf from '@turf/turf';
import * as d3 from 'd3-geo';
import { contours } from 'd3-contour';
import * as topo from 'topojson-client';
const require = createRequire(import.meta.url);
const world = require('world-atlas/countries-50m.json');
const landTopo = require('world-atlas/land-50m.json');
const here = path.dirname(fileURLToPath(import.meta.url));

// A ring that crosses the antimeridian (Russia's Chukotka, the Aleutians, Fiji) jumps from 180 to -180;
// clipping it flat would add edges right around the globe and cut bands out of the land.
// Unwrap such rings eastward, then split them back into two halves on either side of 180.
function splitAntimeridian(f) {
  const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  if (!polys.some(p => p.some(r => r.some((pt, k) => k && Math.abs(pt[0] - r[k - 1][0]) > 180)))) return f;
  const out = [];
  for (const p of polys) {
    const crosses = p[0].some((pt, k) => k && Math.abs(pt[0] - p[0][k - 1][0]) > 180);
    if (!crosses) { out.push(p); continue; }
    const shifted = turf.polygon(p.map(r => r.map(([x, y]) => [x < 0 ? x + 360 : x, y])));
    for (const [box, dx] of [[[0, -90, 180, 90], 0], [[180, -90, 360, 90], -360]]) {
      const part = turf.intersect(turf.featureCollection([shifted, turf.bboxPolygon(box)]));
      if (!part) continue;
      const pp = part.geometry.type === 'Polygon' ? [part.geometry.coordinates] : part.geometry.coordinates;
      for (const q of pp) out.push(q.map(r => r.map(([x, y]) => [Math.max(-180, Math.min(180, x + dx)), y])));
    }
  }
  return { ...f, geometry: { type: 'MultiPolygon', coordinates: out } };
}
const C = {};
for (const f of topo.feature(world, world.objects.countries).features) C[f.properties.name] = splitAntimeridian(f);
const R = 'Russia', CN = 'China', ID = 'Indonesia', US = 'United States of America';

// [id, name, owner, income, original factory, parts]   part: "Country" | ["Country", [w,s,e,n]] | {pt:[lon,lat]}
const TER = [
  ['eus', 'Eastern USA', 'US', 12, 1, [[US, [-90, 24, -66, 50]]]],
  ['cus', 'Central USA', 'US', 6, 0, [[US, [-110, 24, -90, 50]]]],
  ['wus', 'Western USA', 'US', 10, 1, [[US, [-125, 24, -110, 50]]]],
  ['ala', 'Alaska', 'US', 2, 0, [[US, [-180, 51, -129, 72]]]],
  ['hwi', 'Hawaii', 'US', 1, 0, [[US, [-161, 18, -154, 23]]]],
  ['mid', 'Midway', 'US', 0, 0, [{ pt: [-177.4, 28.2] }]],
  ['grl', 'Greenland', 'US', 0, 0, ['Greenland']],
  ['mex', 'Mexico', 'US', 2, 0, ['Mexico']],
  ['cam', 'Central America', 'US', 1, 0, ['Guatemala', 'Belize', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panama']],
  ['wid', 'West Indies', 'US', 1, 0, ['Cuba', 'Haiti', 'Dominican Rep.', 'Jamaica', 'Puerto Rico', 'Bahamas']],
  ['bra', 'Brazil', 'US', 0, 0, ['Brazil']],
  ['cch', 'Central China', 'US', 1, 0, [[CN, [98, 29, 112, 36]], [CN, [106, 21, 112, 29]]]],
  ['yun', 'Yunnan', 'US', 0, 0, [[CN, [98, 20, 106, 29]]]],
  ['nch', 'North China', 'US', 0, 0, [[CN, [98, 36, 117, 50]]]],
  ['sin', 'Sinkiang', 'US', 0, 0, [[CN, [73, 34, 98, 50]]]],
  ['uk', 'United Kingdom', 'UK', 8, 1, ['United Kingdom', 'Isle of Man']],
  ['ice', 'Iceland', 'UK', 0, 0, ['Iceland']],
  ['eca', 'Eastern Canada', 'UK', 2, 0, [['Canada', [-102, 41, -52, 84]]]],
  ['wca', 'Western Canada', 'UK', 1, 0, [['Canada', [-141, 41, -102, 84]]]],
  ['win', 'Western India', 'UK', 1, 0, ['Pakistan', ['India', [60, 5, 80, 37]]]],
  ['ein', 'Eastern India', 'UK', 3, 1, [['India', [80, 5, 98, 37]], 'Bangladesh', 'Nepal', 'Bhutan', 'Sri Lanka']],
  ['per', 'Persia', 'UK', 1, 0, ['Iran']],
  ['irq', 'Iraq & Levant', 'UK', 1, 0, ['Iraq', 'Syria', 'Lebanon', 'Jordan', 'Israel', 'Palestine', 'Kuwait']],
  ['egy', 'Egypt', 'UK', 2, 0, ['Egypt']],
  ['sud', 'Sudan', 'UK', 0, 0, ['Sudan', 'S. Sudan']],
  ['iea', 'Ethiopia & Somaliland', 'UK', 0, 0, ['Ethiopia', 'Eritrea', 'Somalia', 'Somaliland', 'Djibouti']],
  ['bea', 'Kenya & Tanganyika', 'UK', 1, 0, ['Kenya', 'Uganda', 'Tanzania']],
  ['rho', 'Rhodesia', 'UK', 1, 0, ['Zambia', 'Zimbabwe', 'Malawi', 'Botswana']],
  ['saf', 'South Africa', 'UK', 2, 0, ['South Africa', 'Namibia', 'Lesotho', 'eSwatini']],
  ['mad', 'Madagascar', 'UK', 0, 0, ['Madagascar']],
  ['fea', 'French Equatorial Africa', 'UK', 1, 0, ['Chad', 'Central African Rep.', 'Congo', 'Gabon', 'Cameroon', 'Eq. Guinea']],
  ['con', 'Belgian Congo', 'UK', 1, 0, ['Dem. Rep. Congo', 'Rwanda', 'Burundi']],
  ['gol', 'Gold Coast & Nigeria', 'UK', 1, 0, ['Ghana', 'Nigeria', 'Sierra Leone', 'Gambia', 'Liberia', 'Guinea-Bissau']],
  ['was', 'Western Australia', 'UK', 1, 0, [['Australia', [110, -45, 129, -9]]]],
  ['eas', 'Eastern Australia', 'UK', 1, 0, [['Australia', [129, -45, 155, -9]]]],
  ['nzl', 'New Zealand', 'UK', 1, 0, ['New Zealand']],
  ['ngu', 'New Guinea', 'UK', 1, 0, ['Papua New Guinea', [ID, [135, -11, 141.1, 1]]]],
  ['sol', 'Solomon Islands', 'UK', 0, 0, ['Solomon Is.']],
  ['mos', 'Moscow', 'SU', 8, 1, [[R, [27, 52, 45, 61]]]],
  ['arc', 'Archangel', 'SU', 1, 0, [[R, [27, 61, 60, 82]]]],
  ['vol', 'Volga', 'SU', 1, 0, [[R, [45, 52, 60, 61]]]],
  ['stg', 'Stalingrad', 'SU', 2, 0, [[R, [27, 47, 60, 52]]]],
  ['cau', 'Caucasus', 'SU', 3, 1, [[R, [27, 40, 60, 47]], 'Georgia', 'Armenia', 'Azerbaijan']],
  ['ura', 'Urals', 'SU', 1, 0, [[R, [60, 45, 75, 82]]]],
  ['wsi', 'Novosibirsk', 'SU', 0, 0, [[R, [75, 45, 95, 82]]]],
  ['csi', 'Central Siberia', 'SU', 0, 0, [[R, [95, 45, 120, 82]]]],
  ['yak', 'Yakutsk', 'SU', 0, 0, [[R, [120, 55, 150, 82]]]],
  ['sfe', 'Soviet Far East', 'SU', 1, 0, [[R, [120, 40, 150, 55]]]],
  ['kam', 'Kamchatka', 'SU', 0, 0, [[R, [150, 40, 180, 82]], [R, [-180, 60, -168, 72]]]],
  ['kaz', 'Kazakhstan', 'SU', 2, 0, ['Kazakhstan']],
  ['cas', 'Central Asia', 'SU', 1, 0, ['Uzbekistan', 'Turkmenistan', 'Kyrgyzstan', 'Tajikistan']],
  ['ger', 'Germany', 'GE', 10, 1, ['Germany', 'Austria', 'Czechia', 'Denmark', 'Liechtenstein']],
  ['fra', 'France & Low Countries', 'GE', 5, 0, [['France', [-6, 41, 10, 52]], 'Belgium', ['Netherlands', [3, 50, 8, 54]], 'Luxembourg']],
  ['ita', 'Italy', 'GE', 5, 1, ['Italy', 'San Marino', 'Vatican', 'Malta']],
  ['pol', 'Poland', 'GE', 3, 0, ['Poland']],
  ['bal', 'Baltic States', 'SU', 1, 0, ['Estonia', 'Latvia', 'Lithuania', [R, [19, 54, 23, 56]]]],
  ['bel', 'Belorussia', 'SU', 1, 0, ['Belarus']],
  ['ukr', 'Ukraine', 'SU', 2, 0, ['Ukraine', 'Moldova']],
  ['nor', 'Norway', 'GE', 1, 0, [['Norway', [4, 57, 32, 72]]]],
  ['fin', 'Finland', 'GE', 1, 0, ['Finland']],
  ['yug', 'Yugoslavia', 'GE', 1, 0, ['Slovenia', 'Croatia', 'Bosnia and Herz.', 'Serbia', 'Montenegro', 'Kosovo', 'Macedonia', 'Albania']],
  ['gre', 'Greece & Bulgaria', 'GE', 1, 0, ['Greece', 'Bulgaria']],
  ['hun', 'Hungary & Romania', 'GE', 3, 0, ['Hungary', 'Romania', 'Slovakia']],
  ['lib', 'Libya', 'GE', 1, 0, ['Libya']],
  ['alg', 'Algeria & Tunisia', 'GE', 1, 0, ['Algeria', 'Tunisia']],
  ['mor', 'Morocco', 'GE', 0, 0, ['Morocco']],
  ['fwa', 'French West Africa', 'GE', 0, 0, ['Mauritania', 'Mali', 'Senegal', 'Guinea', "Côte d'Ivoire", 'Burkina Faso', 'Niger', 'Benin', 'Togo']],
  ['jpn', 'Japan', 'JP', 8, 1, ['Japan']],
  ['kor', 'Korea', 'JP', 1, 0, ['North Korea', 'South Korea']],
  ['man', 'Manchuria', 'JP', 3, 1, [[CN, [117, 40, 136, 54]]]],
  ['cco', 'Coastal China', 'JP', 3, 0, [[CN, [112, 21, 123, 36]], [CN, [117, 36, 123, 40]], [CN, [106, 17, 112, 21]], 'Hong Kong', 'Macao']],
  ['for', 'Formosa', 'JP', 0, 0, ['Taiwan']],
  ['phi', 'Philippines', 'JP', 2, 0, ['Philippines']],
  ['ich', 'French Indochina', 'JP', 2, 0, ['Vietnam', 'Laos', 'Cambodia']],
  ['sia', 'Siam', 'JP', 1, 0, ['Thailand']],
  ['bur', 'Burma', 'JP', 1, 0, ['Myanmar']],
  ['mal', 'Malaya', 'JP', 1, 0, [['Malaysia', [99, 0, 105, 8]], 'Singapore']],
  ['bor', 'Borneo', 'JP', 1, 0, [[ID, [108.5, -5, 119.5, 6]], ['Malaysia', [109, 0, 120, 8]], 'Brunei']],
  ['jav', 'Java & Sumatra', 'JP', 2, 0, [[ID, [94, -11, 108.5, 6]], [ID, [108.5, -11, 116, -5]]]],
  ['cel', 'Celebes & Moluccas', 'JP', 0, 0, [[ID, [119.5, -11, 135, 6]], [ID, [116, -11, 119.5, -5]], 'Timor-Leste']],
  ['car', 'Caroline Islands', 'JP', 0, 0, ['Palau', 'Micronesia']],
  ['msh', 'Marshall Islands', 'JP', 0, 0, ['Marshall Is.']],
  ['gua', 'Guam & Marianas', 'JP', 0, 0, ['Guam', 'N. Mariana Is.']],
  ['wak', 'Wake Island', 'JP', 0, 0, [{ pt: [166.6, 19.3] }]],
  // neutral countries: no owner, no income; entering one costs 3 (Classic "violating neutrality")
  ['spa', 'Spain & Portugal', null, 0, 0, [['Spain', [-10, 35, 5, 44]], 'Portugal', 'Andorra']],
  ['swe', 'Sweden', null, 0, 0, ['Sweden']],
  ['swi', 'Switzerland', null, 0, 0, ['Switzerland']],
  ['ire', 'Ireland', null, 0, 0, ['Ireland']],
  ['tur', 'Turkey', null, 0, 0, ['Turkey']],
  ['sau', 'Arabia', null, 0, 0, ['Saudi Arabia', 'Yemen', 'Oman', 'United Arab Emirates', 'Qatar']],
  ['afg', 'Afghanistan', null, 0, 0, ['Afghanistan']],
  ['mon', 'Mongolia', null, 0, 0, ['Mongolia']],
  ['tib', 'Tibet', null, 0, 0, [[CN, [73, 26, 98, 34]]]],
  ['rio', 'Spanish Sahara', null, 0, 0, ['W. Sahara']],
  ['ang', 'Angola', null, 0, 0, ['Angola']],
  ['moz', 'Mozambique', null, 0, 0, ['Mozambique']],
  ['col', 'Colombia & Venezuela', null, 0, 0, ['Colombia', 'Venezuela', 'Guyana', 'Suriname']],
  ['and', 'Andean States', null, 0, 0, ['Peru', 'Bolivia', 'Ecuador', 'Chile']],
  ['arg', 'Argentina', null, 0, 0, ['Argentina', 'Uruguay', 'Paraguay']],
];

// Sea zones: [id, name, seed lon, seed lat]
const SEAS = [
  ['z01', 'Gulf of Alaska', -145, 55], ['z02', 'Bering Sea', -178, 58], ['z03', 'Northeast Pacific', -140, 35],
  ['z04', 'Californian Coast', -126, 32], ['z05', 'Mexican Pacific', -108, 14], ['z06', 'Panama Pacific', -86, 4],
  ['z07', 'Humboldt Sea', -88, -22], ['z08', 'Hawaiian Waters', -155, 18], ['z09', 'Midway Waters', -176, 30],
  ['z10', 'North Pacific', -172, 46], ['z11', 'Line Islands Sea', -150, -2], ['z12', 'Polynesian Sea', -145, -25],
  ['z13', 'South Pacific', -175, -18], ['z14', 'Tasman Sea', 160, -38], ['z15', 'Coral Sea', 155, -18],
  ['z16', 'Solomon Sea', 160, -6], ['z17', 'Marshall Waters', 170, 8], ['z18', 'Wake Waters', 168, 24],
  ['z19', 'Kuril Sea', 158, 42], ['z20', 'Sea of Okhotsk', 150, 54], ['z21', 'Sea of Japan', 134, 40],
  ['z22', 'Yellow Sea', 123, 36], ['z23', 'East China Sea', 127, 27], ['z24', 'Philippine Sea', 134, 15],
  ['z25', 'Marianas Waters', 150, 20], ['z26', 'Caroline Waters', 148, 5], ['z27', 'South China Sea', 114, 13],
  ['z28', 'Java Sea', 110, -5], ['z29', 'Banda Sea', 126, -5], ['z30', 'Timor Sea', 124, -13],
  ['z31', 'Arafura Sea', 137, -10], ['z32', 'Australian Bight', 130, -38], ['z33', 'Perth Waters', 105, -28],
  ['z34', 'Bay of Bengal', 88, 13], ['z35', 'Arabian Sea', 64, 15], ['z36', 'Persian Gulf', 51, 27],
  ['z37', 'Red Sea', 39, 20], ['z38', 'Somali Sea', 55, 3], ['z39', 'Mozambique Channel', 41, -20],
  ['z40', 'Central Indian Ocean', 78, -10], ['z41', 'Southern Indian Ocean', 75, -35], ['z42', 'Cape Waters', 25, -40],
  ['z43', 'Norwegian Sea', 2, 68], ['z44', 'Barents Sea', 40, 72], ['z45', 'North Sea', 3, 56],
  ['z46', 'Baltic Sea', 19, 57], ['z47', 'Western Approaches', -15, 52], ['z48', 'Bay of Biscay', -8, 45],
  ['z49', 'Denmark Strait', -30, 64], ['z50', 'Labrador Sea', -55, 58], ['z51', 'Hudson Bay', -85, 60],
  ['z52', 'Newfoundland Waters', -50, 45], ['z53', 'US East Coast', -70, 36], ['z54', 'Sargasso Sea', -55, 28],
  ['z55', 'Gulf of Mexico', -90, 25], ['z56', 'Caribbean Sea', -75, 15], ['z57', 'Azores Waters', -30, 38],
  ['z58', 'Canary Waters', -20, 25], ['z59', 'Cape Verde Waters', -28, 12], ['z60', 'Gulf of Guinea', 3, 0],
  ['z61', 'Brazilian Coast', -30, -8], ['z62', 'South Atlantic', -20, -30], ['z63', 'Angolan Coast', 8, -18],
  ['z64', 'Argentine Sea', -50, -40], ['z65', 'Western Mediterranean', 5, 39], ['z66', 'Central Mediterranean', 17, 35],
  ['z67', 'Eastern Mediterranean', 28, 34], ['z68', 'Black Sea', 34, 43], ['z69', 'Baffin Bay', -65, 72],
];
// Links the grid cannot see (narrow straits) and canals.
const EXTRA_SEA = [['z45', 'z48'], ['z67', 'z68'], ['z45', 'z46'], ['z37', 'z38'], ['z65', 'z48'], ['z65', 'z58']];
const CANALS = [
  { id: 'panama', name: 'Panama Canal', zones: ['z56', 'z06'], controls: ['cam'] },
  { id: 'suez', name: 'Suez Canal', zones: ['z67', 'z37'], controls: ['egy', 'irq'] },
];
const NO_SEA = [];
const NO_COAST = [['z65', 'swi']];
const EXTRA_COAST = [['z58', 'rio']];

// ---------- geometry ----------
const feats = {};
const island = new Set();
for (const [id, , , , , parts] of TER) {
  const ps = [];
  for (const p of parts) {
    if (p.pt) { ps.push(turf.circle(p.pt, 45, { steps: 16 })); island.add(id); continue; }
    const [cn, b] = typeof p === 'string' ? [p, null] : p;
    const f = C[cn]; if (!f) throw new Error('missing ' + cn);
    if (!b) ps.push(f); else { const x = turf.intersect(turf.featureCollection([f, turf.bboxPolygon(b)])); if (x) ps.push(x); }
  }
  feats[id] = ps.length > 1 ? turf.union(turf.featureCollection(ps)) : ps[0];
}
const used = new Set(); for (const t of TER) for (const p of t[5]) if (!p.pt) used.add(typeof p === 'string' ? p : p[0]);
const neutral = Object.keys(C).filter(n => !used.has(n) && n !== 'Antarctica' && n !== 'Fr. S. Antarctic Lands').map(n => C[n]);

// land-land adjacency from shared borders
const ids = Object.keys(feats), bb = {}; ids.forEach(i => bb[i] = turf.bbox(feats[i]));
const landLinks = [];
for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
  const a = bb[ids[i]], b = bb[ids[j]];
  if (a[0] > b[2] + .01 || b[0] > a[2] + .01 || a[1] > b[3] + .01 || b[1] > a[3] + .01) continue;
  if (turf.booleanIntersects(feats[ids[i]], feats[ids[j]])) landLinks.push([ids[i], ids[j]]);
}

// ---------- raster: 0.5 degree grid, longitudes from the map edge (-165) eastward ----------
const RES = 0.5, LON0 = -165, NX = 720, NY = 360;
const cell = new Int16Array(NX * NY).fill(-1); // -1 water, -2 neutral/ice, >=0 territory index
const lonOf = i => LON0 + (i + .5) * RES, latOf = j => 90 - (j + .5) * RES;
const wrapLon = l => { let x = l; while (x < LON0) x += 360; while (x >= LON0 + 360) x -= 360; return x; };
function rings(f) { const g = f.geometry; return g.type === 'Polygon' ? g.coordinates : g.coordinates.flat(); }
function fill(f, val) {
  // scanline fill, ring by ring; a ring broken by the antimeridian (odd crossings on a row) is skipped on that row
  for (const r0 of rings(f)) {
    // unwrap longitudes so a ring crossing the antimeridian stays continuous
    let off = 0; const r = r0.map((pt, k) => { if (k) { const d = pt[0] + off - (r0[k - 1][0] + off); if (d > 180) off -= 360; else if (d < -180) off += 360; } return [pt[0] + off, pt[1]]; });
    if (Math.abs(r[r.length - 1][0] - r[0][0]) > 180) continue; // wraps the whole globe (Antarctica): handled as pack ice
    const rows = new Map();
    for (let k = 0; k < r.length - 1; k++) {
      const [x1, y1] = r[k], [x2, y2] = r[k + 1];
      if (y1 === y2 || Math.abs(x2 - x1) > 180) continue;
      const ylo = Math.min(y1, y2), yhi = Math.max(y1, y2);
      for (let j = Math.ceil((90 - yhi) / RES - .5); j <= Math.floor((90 - ylo) / RES - .5); j++) {
        const y = latOf(j); if (y < ylo || y >= yhi) continue;
        const x = x1 + (y - y1) / (y2 - y1) * (x2 - x1);
        if (!rows.has(j)) rows.set(j, []); rows.get(j).push(x);
      }
    }
    for (const [j, xs] of rows) {
      if (xs.length % 2) continue;
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let lon = Math.ceil((xs[k] - RES / 2) / RES) * RES + RES / 2; lon < xs[k + 1]; lon += RES) {
          const i = Math.floor((wrapLon(lon) - LON0) / RES); if (i >= 0 && i < NX && j >= 0 && j < NY) cell[j * NX + i] = val;
        }
      }
    }
  }
}
for (const f of topo.feature(landTopo, landTopo.objects.land).features) fill(f, -2);
for (const f of neutral) fill(f, -2);
TER.forEach((t, k) => fill(feats[t[0]], k));
for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
  const lat = latOf(j), lon = ((lonOf(i) + 540) % 360) - 180, ix = j * NX + i;
  if (cell[ix] !== -1) continue;
  if (lat > 80 || (lat > 74 && !(lon > -25 && lon < 62)) || lat < -62) cell[ix] = -2; // pack ice
}
// sea zones by flood fill from seeds
const zone = new Int16Array(NX * NY).fill(-1);
const q = [];
const at = (lon, lat) => [Math.floor((wrapLon(lon) - LON0) / RES), Math.floor((90 - lat) / RES)];
SEAS.forEach(([, , lon, lat], z) => {
  let [i, j] = at(lon, lat);
  if (cell[j * NX + i] !== -1) throw new Error('seed on land ' + SEAS[z][0]);
  zone[j * NX + i] = z; q.push(j * NX + i);
});
const nb4 = ix => { const i = ix % NX, j = (ix - i) / NX, o = []; o.push(j * NX + (i + 1) % NX, j * NX + (i + NX - 1) % NX); if (j > 0) o.push(ix - NX); if (j < NY - 1) o.push(ix + NX); return o; };
for (let h = 0; h < q.length; h++) { const ix = q[h]; for (const n of nb4(ix)) if (cell[n] === -1 && zone[n] === -1) { zone[n] = zone[ix]; q.push(n); } }

// adjacency from grid
const seaLand = new Set(), seaSea = new Set();
const nb8 = ix => { const i = ix % NX, j = (ix - i) / NX, o = []; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const jj = j + dj; if (jj < 0 || jj >= NY) continue; o.push(jj * NX + (i + di + NX) % NX); } return o; };
for (let ix = 0; ix < NX * NY; ix++) {
  const z = zone[ix]; if (z < 0) continue;
  for (const n of nb8(ix)) if (cell[n] >= 0) seaLand.add(SEAS[z][0] + '|' + TER[cell[n]][0]);
  for (const n of nb4(ix)) if (zone[n] >= 0 && zone[n] !== z) { const a = SEAS[z][0], b = SEAS[zone[n]][0]; seaSea.add(a < b ? a + '|' + b : b + '|' + a); }
}
for (const [a, b] of EXTRA_SEA) seaSea.add(a < b ? a + '|' + b : b + '|' + a);
for (const [z, t] of NO_COAST) seaLand.delete(z + '|' + t);
for (const [z, t] of EXTRA_COAST) seaLand.add(z + '|' + t);
for (const [a, b] of NO_SEA) seaSea.delete(a < b ? a + '|' + b : b + '|' + a);
// islands and tiny territories: the zone they sit in
for (const [id] of TER) {
  const area = turf.area(feats[id]) / 1e6;
  if (!island.has(id) && area >= 30000) continue;
  const c = turf.centroid(feats[id]).geometry.coordinates;
  let [i, j] = at(c[0], c[1]), best = null, bd = 1e9;
  for (let r = 0; r < 12 && best == null; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    const jj = j + dj, ii = (i + di + NX) % NX; if (jj < 0 || jj >= NY) continue; const z = zone[jj * NX + ii];
    if (z >= 0 && di * di + dj * dj < bd) { bd = di * di + dj * dj; best = z; }
  }
  if (best != null) seaLand.add(SEAS[best][0] + '|' + id);
  if (island.has(id) || area < 30000) island.add(id);
}

// ---------- projection and output ----------
const W = 2000;
const proj = d3.geoNaturalEarth1().rotate([-15, 0]);
proj.fitWidth(W, { type: 'Sphere' });
const yt = proj([15, 83])[1], yb = proj([15, -58])[1], H = Math.ceil(yb - yt);
proj.translate([proj.translate()[0], proj.translate()[1] - yt]);
const gp = d3.geoPath(proj).digits(1);
const simp = f => {
  const g = f.geometry; let ps = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  const ar = ps.map(c => turf.area(turf.polygon(c)) / 1e6), mx = Math.max(...ar);
  ps = ps.filter((c, i) => ar[i] >= Math.min(1500, mx * .5));
  const sm = turf.simplify(turf.multiPolygon(ps), { tolerance: .08, highQuality: false });
  const fixed = sm.geometry.coordinates.map(c => {
    let p = turf.rewind(turf.polygon(c), { reverse: true });
    if (d3.geoArea(p) > 2 * Math.PI) p = turf.rewind(p, { reverse: false });
    return p.geometry.coordinates;
  }).filter(c => d3.geoArea({ type: 'Polygon', coordinates: c }) < 2 * Math.PI);
  // long straight edges (territory cuts along a parallel) get a point every half degree, so they are drawn
  // along the parallel; two end points alone become a great-circle arc that bows poleward and leaves slivers
  const dense = fixed.map(poly => poly.map(ring => ring.flatMap((pt, k) => {
    if (!k) return [pt];
    const [x0, y0] = ring[k - 1], n = Math.ceil(Math.max(Math.abs(pt[0] - x0), Math.abs(pt[1] - y0)) / .5);
    return Array.from({ length: n }, (_, m) => [x0 + (pt[0] - x0) * (m + 1) / n, y0 + (pt[1] - y0) * (m + 1) / n]);
  })));
  return turf.multiPolygon(dense);
};
// label point = cell deepest inside a region (distance transform by BFS)
function deepest(test) {
  const dist = new Int16Array(NX * NY).fill(-1), qq = [];
  for (let ix = 0; ix < NX * NY; ix++) if (test(ix)) { if (nb4(ix).some(n => !test(n))) { dist[ix] = 0; qq.push(ix); } }
  for (let h = 0; h < qq.length; h++) for (const n of nb4(qq[h])) if (test(n) && dist[n] < 0) { dist[n] = dist[qq[h]] + 1; qq.push(n); }
  let best = -1, bi = -1; for (const ix of qq) if (dist[ix] > best) { best = dist[ix]; bi = ix; }
  return bi < 0 ? null : [lonOf(bi % NX), latOf(Math.floor(bi / NX))];
}
const pr = ll => proj(ll).map(v => Math.round(v));
const territories = TER.map(([id, name, owner, ipc, ic], k) => {
  let ll = island.has(id) ? turf.centroid(feats[id]).geometry.coordinates : deepest(ix => cell[ix] === k);
  if (!ll) ll = turf.centroid(feats[id]).geometry.coordinates;
  const [x, y] = pr(ll);
  return { id, name, owner, ipc, ic: !!ic, island: island.has(id), d: gp(simp(feats[id])), x, y };
});
// sea zone shapes from the grid: contour each zone's mask in grid coordinates, map to projected plane
const zones = SEAS.map(([id, name], z) => {
  const mask = new Float64Array(NX * NY); for (let ix = 0; ix < NX * NY; ix++) mask[ix] = zone[ix] === z ? 1 : 0;
  const mp = contours().size([NX, NY]).thresholds([.5])(mask)[0];
  let d = '';
  for (const poly of mp.coordinates) for (const ring of poly) {
    const pts = ring.map(([gx, gy]) => proj([Math.min(LON0 + 360 - 1e-6, Math.max(LON0 + 1e-6, LON0 + gx * RES)), 90 - gy * RES]));
    d += 'M' + pts.map(p => p[0].toFixed(0) + ' ' + p[1].toFixed(0)).join('L') + 'Z';
  }
  const ll = deepest(ix => zone[ix] === z);
  const [x, y] = pr(ll);
  return { id, name, d, x, y };
});
const out = {
  w: W, h: H,
  territories, zones,
  neutral: neutral.map(f => gp(simp(f))).join(''),
  graticule: gp(d3.geoGraticule().step([20, 20])()),
  landLinks,
  seaLand: [...seaLand].map(s => s.split('|')),
  seaSea: [...seaSea].map(s => s.split('|')),
  canals: CANALS,
};
const file = path.join(here, '..', 'src', 'scenarios', 'world1942', 'map.json');
writeFileSync(file, JSON.stringify(out));
console.log(`territories ${territories.length}, sea zones ${zones.length}, land links ${landLinks.length}, coast links ${out.seaLand.length}, sea links ${out.seaSea.length}, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
const coastless = territories.filter(t => !out.seaLand.some(s => s[1] === t.id)).map(t => t.id);
console.log('landlocked:', coastless.join(' '));
const deg = {}; out.seaSea.forEach(([a, b]) => { deg[a] = (deg[a] || 0) + 1; deg[b] = (deg[b] || 0) + 1; });
const P = Object.fromEntries([...territories, ...zones].map(t => [t.id, t]));
console.log('long coast links:', out.seaLand.filter(([z, t]) => Math.hypot(P[z].x - P[t].x, P[z].y - P[t].y) > 330).map(x => x.join('-')).join(' '));
console.log('zone links:', zones.map(z => z.id + ':' + (deg[z.id] || 0)).join(' '));
