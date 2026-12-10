import type { DiceRoll } from '../engine/types';
import { t, tm } from '../i18n/i18n';

// pip positions in a 3x3 grid (1..9, row by row)
const PIPS: Record<number, number[]> = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };

function face(n: number): string {
  let s = '';
  for (let k = 1; k <= 9; k++) s += PIPS[n].includes(k) ? `<i style="grid-area:${Math.ceil(k / 3)} / ${((k - 1) % 3) + 1}"></i>` : '';
  return `<div class="f f${n}">${s}</div>`;
}

/**
 * A die showing `value`. It is drawn flat, so the face on screen is always the value that was rolled;
 * the roll is a 2D tumble onto the tray when `animate` is set.
 */
export function dieHtml(value: number, opts: { hit?: boolean; side?: 'att' | 'def'; need?: number; animate?: boolean; delay?: number } = {}): string {
  const cls = ['die', opts.side ?? 'att', opts.hit ? 'hit' : '', opts.animate ? 'roll' : ''].join(' ');
  const delay = opts.animate ? ` style="animation-delay:${opts.delay ?? 0}ms"` : '';
  const need = opts.need ? `<span class="need">≤${opts.need}</span>` : '';
  const title = opts.need ? t(opts.hit ? 'dice.titleHit' : 'dice.titleMiss', { v: value, need: opts.need }) : t('dice.title', { v: value });
  return `<div class="${cls}"${delay} title="${title}">${face(value)}${need}</div>`;
}

export function rollHtml(r: DiceRoll, animate: boolean): string {
  const hits = r.dice.filter(d => d.hit).length;
  const mode = r.mode ?? 'hits';
  const scoring = mode !== 'hits';
  const summary = mode === 'sixes' ? t('dice.sixes', { n: hits })
    : mode === 'total' ? t('dice.total', { n: r.dice.reduce((a, d) => a + d.value, 0) }) : t('dice.hits', { n: hits });
  return `<div><div class="lab">${t('dice.summary', { label: tm(r.label), summary })}</div><div class="dice">${r.dice.map((d, i) =>
    dieHtml(d.value, { hit: d.hit && !scoring, side: r.who === 'attacker' ? 'att' : 'def', need: scoring ? undefined : d.need, animate, delay: i * 60 })).join('')}</div></div>`;
}
