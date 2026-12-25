import { describe, expect, it } from 'vitest';
import { LANGS, m, pickLang, t, tm } from '../src/i18n/i18n';
import { SCENARIO_LIST } from '../src/scenarios';
import { createGame } from '../src/engine/setup';
import { apply } from '../src/engine/game';
import { TURN_ORDER, UNITS, useScenario } from '../src/engine/rules';
import { SHARED } from '../src/locales';
import { MAP } from '../src/engine/board';
import en from '../src/locales/en.json';
import zhHant from '../src/locales/zh-Hant.json';
import gameSrc from '../src/engine/game.ts?raw';
import mainSrc from '../src/main.ts?raw';

const uiSrc = import.meta.glob('../src/ui/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const keys = (o: object) => Object.keys(o).sort();
/** message keys written literally in the source, e.g. fail('tooFar') → err.tooFar */
function keysInSource(): string[] {
  const out = new Set<string>();
  const game = gameSrc;
  for (const [, k] of game.matchAll(/\bfail\('(\w+)'/g)) out.add('err.' + k);
  for (const [, k] of game.matchAll(/\blog\(c, '(\w+)'/g)) out.add('log.' + k);
  for (const [, k] of game.matchAll(/\bdestroy\(c, \w+, '(\w+)'/g)) out.add('lost.' + k);
  for (const src of [mainSrc, gameSrc, ...Object.values(uiSrc)]) for (const [, k] of src.matchAll(/\b[tm]\('((?:ui|battle|dice|ev|decision|note|err|save|rules\.col)\.[\w.]+)'/g)) if (!k.endsWith('.')) out.add(k);
  return [...out];
}

describe('translations', () => {
  it('the shared word lists have the same keys in every language', () => {
    expect(keys(zhHant)).toEqual(keys(en));
  });
  it('every era has the same keys in every language, and names every faction, unit and side', () => {
    for (const sc of SCENARIO_LIST) {
      const [a, b] = [sc.locales.en!, sc.locales['zh-Hant']!];
      expect(keys(b).filter(k => !k.startsWith('place.')), sc.id).toEqual(keys(a).filter(k => !k.startsWith('place.')));
      const need = [...sc.factions.flatMap(f => ['faction.' + f.id, 'faction.' + f.id + '.short']), ...Object.keys(sc.units).map(u => 'unit.' + u),
        ...sc.sides.map(s => 'side.' + s), ...[...sc.techTable, ...Object.keys(sc.reforms ?? {})].flatMap(x => ['tech.' + x, 'tech.' + x + '.text']), 'money',
        `era.${sc.id}.name`, `era.${sc.id}.years`, `era.${sc.id}.intro`, `era.${sc.id}.win`,
        ...sc.optionalRules.flatMap(r => [`era.${sc.id}.opt.${r.id}`, `era.${sc.id}.opt.${r.id}.note`]),
        ...sc.ruleSections.flatMap(r => [`rules.${r}.title`, `rules.${r}.body`])];
      for (const k of need) for (const l of LANGS) expect(sc.locales[l]![k] ?? SHARED[l][k as keyof typeof SHARED[typeof l]], `${sc.id} ${l} ${k}`).toBeDefined();
      for (const f of sc.minors ?? []) for (const l of LANGS) expect(sc.locales[l]!['faction.' + f.id], `${sc.id} ${l} ${f.id}`).toBeDefined();
      for (const g of Object.keys(sc.generals ?? {})) for (const l of LANGS) expect(sc.locales[l]!['general.' + g], `${sc.id} ${l} general ${g}`).toBeDefined();
    }
  });
  it('every Chinese place name covers the whole map', () => {
    const zh = SCENARIO_LIST[0].locales['zh-Hant']!;
    for (const s of [...MAP.territories, ...MAP.zones]) expect(zh['place.' + s.id], s.id).toBeDefined();
  });
  it('every message the code uses exists in every language', () => {
    const used = keysInSource();
    expect(used.length).toBeGreaterThan(150);
    for (const k of used) for (const l of LANGS) expect(t(k, {}, l), `${l} ${k}`).not.toBe(k);
  });
  it('fills in parameters, plurals, nested messages and lists', () => {
    useScenario('world1942');
    expect(t('dice.hits', { n: 1 }, 'en')).toBe('1 hit');
    expect(t('dice.hits', { n: 3 }, 'en')).toBe('3 hits');
    expect(t('dice.hits', { n: 3 }, 'zh-Hant')).toBe('命中 3');
    expect(tm(m('err.tooFar', { unit: m('unit.arm') }), 'en')).toBe('armor cannot move that far.');
    expect(tm(m('err.tooFar', { unit: m('unit.arm') }), 'zh-Hant')).toBe('裝甲走不了那麼遠。');
    expect(tm(m('err.battlesLeft', { where: [m('place.ger'), m('place.pol')] }), 'zh-Hant')).toBe('請先打完所有戰鬥：德國和波蘭。');
    expect(t('no.such.key', {}, 'en')).toBe('no.such.key');
    expect(t('place.nowhere', { fallback: 'Atlantis' }, 'en')).toBe('Atlantis');
  });
  it('starts in Traditional Chinese unless the player chose otherwise or the browser is English', () => {
    expect(pickLang(null, [])).toBe('zh-Hant');
    expect(pickLang(null, ['en-GB'])).toBe('en');
    expect(pickLang(null, ['zh-TW'])).toBe('zh-Hant');
    expect(pickLang('en', ['zh-TW'])).toBe('en');
    expect(pickLang('xx', ['fr'])).toBe('zh-Hant');
  });
  it('refusals and diary lines from the engine read in both languages', () => {
    let s = createGame(1, {}, 'world1942');
    const r = apply(s, { t: 'research', dice: 99 });
    expect(r.ok).toBe(false);
    expect(tm(r.error!, 'en')).toMatch(/^99 dice cost 495 IPCs; you have 24 IPCs\.$/);
    expect(tm(r.error!, 'zh-Hant')).toBe('99 顆骰要花 495 產值；你只有 24 產值。');
    s = apply(s, { t: 'buy', type: 'inf', count: 2 }).state;
    s = apply(s, { t: 'endPhase' }).state;
    expect(tm(s.log[s.log.length - 1].msg, 'zh-Hant')).toBe('蘇聯購買 2 步兵。');
  });
});

describe('scenarios', () => {
  it('the 1942 era is set up from its scenario package', () => {
    const s = createGame(1, {}, 'world1942');
    expect(s.scenario).toBe('world1942');
    expect(TURN_ORDER).toEqual(['SU', 'GE', 'UK', 'JP', 'US']);
    expect(Object.keys(UNITS)).toHaveLength(9);
    expect(s.units.length).toBeGreaterThan(100);
  });
  it('every set-up uses known spaces and units', () => {
    for (const sc of SCENARIO_LIST) {
      const spaces = new Set([...sc.map.territories.map(x => x.id), ...sc.map.zones.map(x => x.id)]);
      for (const f of [...sc.factions, ...sc.minors ?? []]) {
        if (sc.factions.includes(f)) expect(spaces.has(f.capital), `${f.id} capital`).toBe(true);
        for (const [at, spec] of Object.entries(f.setup)) {
          expect(spaces.has(at), `${f.id} ${at}`).toBe(true);
          for (const part of spec.split(' ')) {
            if (part[0] === '@') expect(sc.generals?.[part.slice(1)]?.faction, `${f.id} ${part}`).toBe(f.id);
            else expect(sc.codes[part[0]], `${f.id} ${part}`).toBeDefined();
          }
        }
      }
      for (const u of Object.keys(sc.units)) expect(sc.pieces[u], `${sc.id} piece ${u}`).toBeDefined();
    }
  });
});
