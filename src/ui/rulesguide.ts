// The in-game rules guide. Each scenario lists its sections; the words are in its locale files as
// 'rules.<id>.title' and 'rules.<id>.body'. The units and weapons sections also get tables built from the rules.
import { SCN, UNITS, TECH_TABLE, IC_COST, RESEARCH_DIE_COST, NEUTRAL_PENALTY, TURN_ORDER, TERRAIN, BORDER_DEFENSE, CITY_DEFENSE, BONUS_CAP } from '../engine/rules';
import { MAP } from '../engine/board';
import type { UnitType } from '../engine/types';
import { pieceIcon } from './pieces';
import { t } from '../i18n/i18n';
import { uname, techName, fname } from './names';
import { reformCost } from '../engine/reforms';
import { listText } from '../i18n/i18n';

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));

/** numbers the rules text may quote */
const params = () => ({ icCost: IC_COST, researchCost: RESEARCH_DIE_COST, neutralCost: NEUTRAL_PENALTY,
  city: '+' + CITY_DEFENSE, river: '+' + BORDER_DEFENSE.river, pass: '+' + BORDER_DEFENSE.pass, cap: BONUS_CAP, walls: SCN.siege?.walls ?? 0, term: SCN.alliances?.[0]?.term ?? 0, envoyCost: SCN.diplomacy?.dieCost ?? 0 });
const signed = (n: number) => n > 0 ? '+' + n : n < 0 ? '−' + -n : '–';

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

function reformTable(): string {
  const money = (n: number) => t('money', { n });
  return `<table class="rt">${Object.entries(SCN.reforms ?? {}).map(([id, r]) => `<tr><td><b>${esc(techName(id))}</b></td><td>${esc(money(r.cost))}</td><td>${esc(t('tech.' + id + '.text'))}</td>
    <td class="mut">${r.cheapFor?.length ? esc(t('rules.col.halfPrice', { list: listText(r.cheapFor.map(fname)) })) + ' · ' + esc(money(reformCost(id, r.cheapFor[0]))) : ''}</td></tr>`).join('')}</table>`;
}

function terrainTable(): string {
  const th = (k: string) => `<th>${esc(t(k))}</th>`;
  const chariots = Object.values(TERRAIN).some(v => v.chariot);
  let h = `<table class="rt"><tr>${th('rules.col.terrain')}${th('rules.col.moveCost')}${th('rules.col.defBonus')}${th('rules.col.cavalry')}${chariots ? th('rules.col.chariot') : ''}</tr>
    ${Object.entries(TERRAIN).map(([k, v]) => `<tr><td><b>${esc(t('terrain.' + k))}</b></td><td>${signed(v.cost)}</td><td>${signed(v.defense)}</td><td>${signed(v.cavalry ?? 0)}</td>${chariots ? `<td>${signed(v.chariot ?? 0)}</td>` : ''}</tr>`).join('')}</table>`;
  const regions = MAP.regions ?? [];
  if (regions.length) h += `<table class="rt"><tr>${th('rules.col.region')}${th('rules.col.regionBonus')}</tr>
    ${regions.map(r => `<tr><td>${esc(t('region.' + r.id, { fallback: r.name }))}</td><td>+${r.bonus}</td></tr>`).join('')}</table>`;
  return h;
}

function sectionHtml(id: string): string {
  // section bodies are this project's own text, with simple markup (<p>, <ul>, <b>)
  let h = t(`rules.${id}.body`, params());
  if (id === 'units') h += unitTable();
  if (id === 'tech') h += techTable();
  if (id === 'reforms') h += reformTable();
  if (id === 'terrain') h += terrainTable();
  return h;
}

export function rulesHtml(open = SCN.ruleSections[0]): string {
  const ids = SCN.ruleSections;
  const cur = ids.includes(open) ? open : ids[0];
  return `<div class="rules"><nav class="rtabs">${ids.map(id => `<button data-r="${id}" class="${id === cur ? 'on' : ''}">${esc(t(`rules.${id}.title`))}</button>`).join('')}</nav>
    <div class="rbody">${sectionHtml(cur)}</div></div>`;
}
