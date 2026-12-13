// The battle board: attacker and defender lined up in columns by the number they need to hit,
// a casualty line for units that are hit but still fire back, and a dice tray.
import type { Battle, DiceRoll, GameState, Power, Unit } from '../engine/types';
import { attackersOf, defendersOf, describeDecision, hitNumbers, pickLosses } from '../engine/game';
import { command } from '../engine/generals';
import { SIDE } from '../engine/rules';
import { pieceIcon } from './pieces';
import { rollHtml } from './dice';
import { fname, pname, uname } from './names';
import { listText, t, tm } from '../i18n/i18n';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export interface BattleUi { chosen: Set<number>; rolls: DiceRoll[]; animate: boolean; computer?: string }

const COLS = [0, 1, 2, 3, 4, 5];

function sideRow(s: GameState, b: Battle, who: 'attacker' | 'defender', units: Unit[], ui: BattleUi): string {
  const d = s.decision;
  const picking = d && (d.kind === 'casualties' || d.kind === 'aaCasualties') && d.battle === b.id ? new Set(d.eligible) : null;
  // each unit sits in the column of the number it really needs: walls, terrain and generals included
  const live = units.filter(u => !b.defenderLosses.includes(u.id));
  const needs = hitNumbers(s, b, who, live);
  const val = (u: Unit) => needs.get(u.id)!.need;
  const cell = (u: Unit) => {
    const h = needs.get(u.id)!;
    const cls = ['bunit', picking?.has(u.id) ? 'pick' : '', ui.chosen.has(u.id) ? 'chosen' : '', h.led ? 'led' : ''].join(' ');
    const tip = fname(u.owner) + ' ' + uname(u.type) + (h.need !== h.base ? ' · ' + t('battle.needTip', { base: h.base, need: h.need }) : '') + (h.led ? ' · ' + t('battle.ledTip') : '');
    return `<button class="${cls}" data-u="${u.id}" title="${esc(tip)}" ${picking?.has(u.id) ? '' : 'tabindex="-1"'}>${pieceIcon(u.type, u.owner, 38)}${h.led ? '<span class="ledmark">+1</span>' : ''}</button>`;
  };
  const head = who === 'attacker' ? `${esc(t('battle.attacker'))}<br>${esc(fname(b.attacker))}` : `${esc(t('battle.defender'))}<br>${esc(defenderName(s, b))}`;
  const cmd = b.kind === 'sbr' ? null : command(s, b, who);
  const traits = cmd ? [...cmd.traits].map(x => t('trait.' + x)) : [];
  const commander = cmd?.best ? `<span class="cmd" title="${esc(t('battle.commandTip', { n: cmd.lead, count: 2 * cmd.lead, traits: listText(traits) || t('battle.noTraits') }))}">${esc(t('battle.command', { name: t('general.' + cmd.best.name), n: cmd.lead }))}${traits.length ? '<br>' + traits.map(esc).join('<br>') : ''}</span>` : '';
  return `<div class="bside"><div class="hd">${head}${commander}</div>${COLS.map(n =>
    `<div class="col" data-n="${n === 0 ? '–' : n}">${live.filter(u => val(u) === n).map(cell).join('')}</div>`).join('')}</div>`;
}

function defenderName(s: GameState, b: Battle): string {
  const owners = new Set(s.units.filter(u => u.at === b.at && SIDE[u.owner] !== SIDE[b.attacker]).map(u => u.owner));
  if (!owners.size && s.owner[b.at]) owners.add(s.owner[b.at] as Power);
  return listText([...owners].map(fname)) || '—';
}

export function battleHtml(s: GameState, b: Battle, ui: BattleUi): string {
  const att = attackersOf(s, b), def = defendersOf(s, b);
  const aa = s.units.filter(u => u.at === b.at && u.type === 'aa' && SIDE[u.owner] !== SIDE[b.attacker]);
  const marked = def.filter(u => b.defenderLosses.includes(u.id));
  const d = s.decision && s.decision.battle === b.id ? s.decision : null;
  let controls = '';
  if (d && (d.kind === 'casualties' || d.kind === 'aaCasualties')) {
    controls = `<p><b>${esc(tm(describeDecision(d)))}</b> ${esc(tm(d.note))} ${esc(t('battle.tapGold'))}</p>
      <div class="btns"><button class="go" data-b="confirm" ${ui.chosen.size === d.count ? '' : 'disabled'}>${esc(t('battle.confirm', { a: ui.chosen.size, b: d.count }))}</button><button data-b="suggest">${esc(t('battle.cheapest'))}</button></div>`;
  } else if (d && d.kind === 'retreat') {
    controls = `<p><b>${esc(fname(d.by))}:</b> ${esc(t('battle.retreatAsk'))}</p>
      <div class="btns"><button class="go" data-b="press">${esc(t('battle.rollAgain'))}</button>${d.options.map(o => `<button data-b="retreat" data-to="${o}">${esc(t('battle.retreatTo', { where: pname(o) }))}</button>`).join('')}</div>`;
  } else if (d && d.kind === 'subWithdraw') {
    controls = `<p><b>${esc(fname(d.by))}:</b> ${esc(t('battle.subAsk'))}</p>
      <div class="btns"><button class="go" data-b="stay">${esc(t('battle.stay'))}</button>${d.options.map(o => `<button data-b="withdraw" data-to="${o}">${esc(t('battle.withdrawTo', { where: pname(o) }))}</button>`).join('')}</div>`;
  } else if (b.step === 'done') {
    controls = `<p><b>${esc(t('battle.result.' + (b.result ?? 'draw')))}</b></p><div class="btns"><button class="go" data-b="close">${esc(t('battle.backToMap'))}</button></div>`;
  } else {
    controls = `<div class="btns"><button class="go" data-b="roll">${esc(t(b.step === 'start' ? 'battle.start' : 'battle.roll'))}</button><button data-b="close">${esc(t('battle.later'))}</button></div>`;
  }
  if (ui.computer && b.step !== 'done') controls = `<p class="mut"><b>${esc(ui.computer)}</b></p>`;
  const rolls = ui.rolls.length ? ui.rolls : b.rolls.slice(-2);
  return `<h2>${esc(t(b.kind === 'sbr' ? 'battle.titleRaid' : 'battle.title', { where: pname(b.at) }))}</h2>
    <p class="mut">${b.round ? esc(t('battle.round', { n: b.round })) + ' ' : ''}${esc(t('battle.help'))}</p>
    <div class="bboard">
      ${b.kind === 'sbr' ? `<p>${esc(t(aa.length ? 'battle.raidAa' : 'battle.raidNoAa'))}</p>` : sideRow(s, b, 'defender', def, ui)}
      ${aa.length && b.kind !== 'sbr' ? `<div class="mut">${esc(t('battle.aaNote', { n: aa.length }))}</div>` : ''}
      <div class="lossline"><b>${esc(t('battle.lossLine'))}</b>${marked.map(u => pieceIcon(u.type, u.owner, 34)).join('') || `<span class="mut">${esc(t('battle.empty'))}</span>`}</div>
      ${sideRow(s, b, 'attacker', att, ui)}
    </div>
    <div class="tray">${rolls.length ? rolls.map(r => rollHtml(r, ui.animate)).join('') : `<div class="lab">${esc(t('battle.diceWaiting'))}</div>`}</div>
    ${controls}`;
}

export { pickLosses };
