import { describe, expect, it } from 'vitest';
import { dieHtml, rollHtml } from '../src/ui/dice';
import { m, setLang } from '../src/i18n/i18n';
import '../src/locales';

setLang('en');

const pips = (html: string) => (html.match(/<i /g) ?? []).length;

describe('dice on screen', () => {
  it('each die shows exactly the value rolled, still or rolling', () => {
    for (let v = 1; v <= 6; v++) for (const animate of [false, true]) {
      const h = dieHtml(v, { need: 3, hit: v <= 3, animate });
      expect(pips(h)).toBe(v);
      expect(h.match(/class="f f(\d)"/g)).toEqual([`class="f f${v}"`]);
    }
  });
  it('a roll marks hits only on dice at or under the number needed', () => {
    const html = rollHtml({ who: 'attacker', label: m('dice.attackerFires'), dice: [
      { unit: 1, type: 'ftr', value: 6, need: 3, hit: false },
      { unit: 2, type: 'ftr', value: 2, need: 3, hit: true },
    ] }, false);
    expect(html).toContain('Attacker fires: 1 hit');
    const dice = html.split('<div class="die').slice(1);
    expect(dice[0]).not.toMatch(/^[^"]*hit/);
    expect(pips(dice[0])).toBe(6);
    expect(dice[1]).toMatch(/^[^"]*hit/);
    expect(pips(dice[1])).toBe(2);
  });
});
