// The battle board: attacker and defender lined up in columns by the number they need to hit,
// a casualty line for units that are hit but still fire back, and a dice tray.
import type { Battle, DiceRoll, GameState, Power, Unit } from '../engine/types';
import { attackersOf, defendersOf, describeDecision, pickLosses } from '../engine/game';
import { attackValue, defenseValue, POWER_NAME, SIDE, UNITS } from '../engine/rules';
import { spaceName } from '../engine/board';
import { pieceIcon } from './pieces';
import { rollHtml } from './dice';

export interface BattleUi { chosen: Set<number>; rolls: DiceRoll[]; animate: boolean; computer?: string }

const COLS = [0, 1, 2, 3, 4, 5];

function sideRow(s: GameState, b: Battle, who: 'attacker' | 'defender', units: Unit[], ui: BattleUi): string {
  const d = s.decision;
  const picking = d && (d.kind === 'casualties' || d.kind === 'aaCasualties') && d.battle === b.id ? new Set(d.eligible) : null;
  const val = (u: Unit) => who === 'attacker' ? attackValue(u.type, s.tech[u.owner]) : defenseValue(u.type, s.tech[u.owner]);
  const cell = (u: Unit) => {
    const cls = ['bunit', picking?.has(u.id) ? 'pick' : '', ui.chosen.has(u.id) ? 'chosen' : ''].join(' ');
    return `<button class="${cls}" data-u="${u.id}" title="${POWER_NAME[u.owner]} ${UNITS[u.type].name}" ${picking?.has(u.id) ? '' : 'tabindex="-1"'}>${pieceIcon(u.type, u.owner, 38)}</button>`;
  };
  const live = units.filter(u => !b.defenderLosses.includes(u.id));
  const head = who === 'attacker' ? `Attacker<br>${POWER_NAME[b.attacker]}` : `Defender<br>${defenderName(s, b)}`;
  return `<div class="bside"><div class="hd">${head}</div>${COLS.map(n =>
    `<div class="col" data-n="${n === 0 ? '–' : n}">${live.filter(u => val(u) === n).map(cell).join('')}</div>`).join('')}</div>`;
}

function defenderName(s: GameState, b: Battle): string {
  const owners = new Set(s.units.filter(u => u.at === b.at && SIDE[u.owner] !== SIDE[b.attacker]).map(u => u.owner));
  if (!owners.size && s.owner[b.at]) owners.add(s.owner[b.at] as Power);
  return [...owners].map(p => POWER_NAME[p]).join(' & ') || '—';
}

export function battleHtml(s: GameState, b: Battle, ui: BattleUi): string {
  const att = attackersOf(s, b), def = defendersOf(s, b);
  const aa = s.units.filter(u => u.at === b.at && u.type === 'aa' && SIDE[u.owner] !== SIDE[b.attacker]);
  const marked = def.filter(u => b.defenderLosses.includes(u.id));
  const d = s.decision && s.decision.battle === b.id ? s.decision : null;
  let controls = '';
  if (d && (d.kind === 'casualties' || d.kind === 'aaCasualties')) {
    controls = `<p><b>${describeDecision(d)}.</b> ${d.note} Tap the pieces outlined in gold.</p>
      <div class="btns"><button class="go" data-b="confirm" ${ui.chosen.size === d.count ? '' : 'disabled'}>Confirm ${ui.chosen.size}/${d.count}</button><button data-b="suggest">Cheapest first</button></div>`;
  } else if (d && d.kind === 'retreat') {
    controls = `<p><b>${POWER_NAME[d.by]}:</b> press the attack or retreat? All attacking units would withdraw together.</p>
      <div class="btns"><button class="go" data-b="press">Roll again</button>${d.options.map(o => `<button data-b="retreat" data-to="${o}">Retreat to ${spaceName(o)}</button>`).join('')}</div>`;
  } else if (d && d.kind === 'subWithdraw') {
    controls = `<p><b>${POWER_NAME[d.by]}:</b> your submarines may withdraw from the battle.</p>
      <div class="btns"><button class="go" data-b="stay">Stay and fight</button>${d.options.map(o => `<button data-b="withdraw" data-to="${o}">Withdraw to ${spaceName(o)}</button>`).join('')}</div>`;
  } else if (b.step === 'done') {
    const res = { attackerWins: 'The attacker wins.', defenderWins: 'The defender holds.', draw: 'Neither side wins.', retreated: 'The attacker retreated.' }[b.result ?? 'draw'];
    controls = `<p><b>${res}</b></p><div class="btns"><button class="go" data-b="close">Back to the map</button></div>`;
  } else {
    controls = `<div class="btns"><button class="go" data-b="roll">${b.step === 'start' ? 'Start the battle' : 'Roll dice'}</button><button data-b="close">Later</button></div>`;
  }
  if (ui.computer && b.step !== 'done') controls = `<p class="mut"><b>${ui.computer}</b></p>`;
  const rolls = ui.rolls.length ? ui.rolls : b.rolls.slice(-2);
  return `<h2>${b.kind === 'sbr' ? 'Bombing raid on' : 'Battle for'} ${spaceName(b.at)}</h2>
    <p class="mut">${b.round ? `Round ${b.round}. ` : ''}Each piece rolls one die and hits on its column number or less. Hits are simultaneous: units hit by the attacker sit on the casualty line and still fire back this round.</p>
    <div class="bboard">
      ${b.kind === 'sbr' ? `<p>${aa.length ? 'The AA gun fires once at each bomber, then each surviving bomber rolls for damage.' : 'No AA gun defends the factories.'}</p>` : sideRow(s, b, 'defender', def, ui)}
      ${aa.length && b.kind !== 'sbr' ? `<div class="mut">AA gun${aa.length > 1 ? 's' : ''} in the territory fire once at each attacking plane before the battle.</div>` : ''}
      <div class="lossline"><b>Casualty line</b>${marked.map(u => pieceIcon(u.type, u.owner, 34)).join('') || '<span class="mut">empty</span>'}</div>
      ${sideRow(s, b, 'attacker', att, ui)}
    </div>
    <div class="tray">${rolls.length ? rolls.map(r => rollHtml(r, ui.animate)).join('') : '<div class="lab">The dice are waiting.</div>'}</div>
    ${controls}`;
}

export { pickLosses };
