// The in-game rules guide. Each scenario lists its sections; the words are in its locale files as
// 'rules.<id>.title' and 'rules.<id>.body'. The units and weapons sections also get tables built from the rules.
import { SCN, UNITS, TECH_TABLE, IC_COST, RESEARCH_DIE_COST, NEUTRAL_PENALTY, TURN_ORDER } from '../engine/rules';
import type { UnitType } from '../engine/types';
import { pieceIcon } from './pieces';
import { t } from '../i18n/i18n';
import { uname, techName } from './names';

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));

/** numbers the rules text may quote */
const params = () => ({ icCost: IC_COST, researchCost: RESEARCH_DIE_COST, neutralCost: NEUTRAL_PENALTY });

function unitTable(): string {
  const who = TURN_ORDER[TURN_ORDER.length - 1];
  const row = (k: string, cost: number | string, a: number | string, d: number | string, mv: number | string) =>
    `<tr><td>${pieceIcon(k, who, 30)}</td><td>${esc(uname(k))}</td><td>${cost}</td><td>${a}</td><td>${d}</td><td>${mv}</td></tr>`;
  return `<table class="rt"><tr><th></th><th>${esc(t('rules.col.unit'))}</th><th>${esc(t('rules.col.cost'))}</th><th>${esc(t('rules.col.attack'))}</th><th>${esc(t('rules.col.defense'))}</th><th>${esc(t('rules.col.move'))}</th></tr>
    ${(Object.keys(UNITS) as UnitType[]).map(k => row(k, UNITS[k].cost, UNITS[k].attack, UNITS[k].defense, UNITS[k].move)).join('')}
    ${SCN.pieces.ic ? row('ic', IC_COST, '–', '–', '–') : ''}</table>`;
}
function techTable(): string {
  return `<table class="rt">${TECH_TABLE.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(techName(x))}</b></td><td>${esc(t('tech.' + x + '.text'))}</td></tr>`).join('')}</table>`;
}

function sectionHtml(id: string): string {
  // section bodies are this project's own text, with simple markup (<p>, <ul>, <b>)
  let h = t(`rules.${id}.body`, params());
  if (id === 'units') h += unitTable();
  if (id === 'tech') h += techTable();
  return h;
}

export function rulesHtml(open = SCN.ruleSections[0]): string {
  const ids = SCN.ruleSections;
  const cur = ids.includes(open) ? open : ids[0];
  return `<div class="rules"><nav class="rtabs">${ids.map(id => `<button data-r="${id}" class="${id === cur ? 'on' : ''}">${esc(t(`rules.${id}.title`))}</button>`).join('')}</nav>
    <div class="rbody">${sectionHtml(cur)}</div></div>`;
}
