import './ui/style.css';
import type { Buyable, Command, DiceRoll, GameEvent, GameState, Options, Power, Unit, UnitType } from './engine/types';
import { createGame, nationalProduction, DEFAULT_OPTIONS } from './engine/setup';
import { apply, currentPower, describeDecision, enemiesAt, friendlyTerritory, individualScores, pickLosses } from './engine/game';
import { CAPITAL, POWER_NAME, SIDE, TECH_NAME, TURN_ORDER, UNITS, cost, moveValue, isAir, isLand, isSea, RESEARCH_DIE_COST } from './engine/rules';
import { MAP, TERRITORY, ZONE, allNeighbors, canalNeighbors, coastOf, isTerritory, isZone, landNeighbors, seaNeighbors, spaceName } from './engine/board';
import { MapView } from './ui/mapview';
import { POWER_COLOR, pieceDefs, pieceIcon } from './ui/pieces';
import { battleHtml, type BattleUi } from './ui/battle';
import { rollHtml } from './ui/dice';
import { actor, aiStep } from './ai/ai';
import { type SaveFile, deleteSlot, downloadSave, listSlots, makeSave, readSaveFile, saveSlot, when } from './ui/saves';
import { rulesHtml } from './ui/rulesguide';
import { diceSound, placeSound, setSound, soundOn } from './ui/sound';

// ---------- state ----------
const SAVE_KEY = 'tow-classic-v1';
const CTRL_KEY = 'tow-players-v1';
type Ctrl = Record<Power, 'human' | 'ai'>;
let ctrl: Ctrl = { SU: 'human', GE: 'ai', UK: 'human', JP: 'ai', US: 'human' };
try { ctrl = { ...ctrl, ...JSON.parse(localStorage.getItem(CTRL_KEY) ?? '{}') }; } catch { /* keep defaults */ }
const ai = { queue: [] as Command[], timer: 0, paused: false, fast: false };
const isAi = (p: Power) => ctrl[p] === 'ai';
let G: GameState;
let history: GameState[] = [];
const ui = {
  sel: null as string | null,
  counts: {} as Partial<Record<UnitType, number>>,
  cargo: false,
  sbr: false,
  info: null as string | null,
  placeType: null as Buyable | null,
  battle: null as number | null,
  bui: { chosen: new Set<number>(), rolls: [], animate: false } as BattleUi,
  sideRolls: [] as DiceRoll[],
  researchDice: 1,
  targets: new Map<string, Command>(),
};
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

// ---------- page skeleton ----------
document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${pieceDefs()}</defs></svg>`);
$('app').innerHTML = `
<div class="app">
  <header class="top">
    <h1>Theatre of War - China</h1>
    <span id="who"></span>
    <div class="track" id="track"></div>
    <span class="money" id="money"></span>
    <span class="sp"></span>
    <button id="undo" title="Undo your last move (Ctrl+Z)">Undo</button>
    <button id="rulesBtn" title="Rules of the game">Rules</button>
    <button id="menu">Game</button>
  </header>
  <div class="main">
    <div class="boardwrap"><div class="board" id="board"></div>
      <div class="zoom"><button id="zin" aria-label="Zoom in">+</button><button id="zout" aria-label="Zoom out">−</button></div></div>
    <aside class="side">
      <section class="card" id="panel"></section>
      <section class="card" id="info"></section>
      <section class="card"><h3>Production</h3><div id="npc"></div></section>
      <section class="card"><h3>War diary</h3><ol class="log" id="log" reversed></ol></section>
    </aside>
  </div>
</div>
<div class="ov" id="battleOv" hidden><div class="dlg wide" id="battleDlg" role="dialog" aria-modal="true"></div></div>
<div class="ov" id="dlgOv" hidden><div class="dlg" id="dlg" role="dialog" aria-modal="true"></div></div>
<div class="toast" id="toast" role="status" hidden></div>`;
const view = new MapView($('board'));

// ---------- running commands ----------
let toastTimer = 0;
function toast(msg: string) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => (t.hidden = true), 4200);
}
function exec(cmd: Command): boolean {
  const before = currentPower(G), round = G.round;
  const r = apply(G, cmd);
  if (!r.ok) { toast(r.error ?? 'Not allowed.'); return false; }
  const rolled = r.events.some(e => e.kind === 'dice');
  if (['move', 'load', 'unload', 'buy', 'place'].includes(cmd.t) && !rolled) history.push(G); else history = [];
  G = r.state;
  if (cmd.t === 'move' || cmd.t === 'place' || cmd.t === 'unload' || cmd.t === 'load') placeSound();
  handleEvents(r.events);
  save();
  if (currentPower(G) !== before || G.round !== round) newTurn();
  render();
  return true;
}
function handleEvents(ev: GameEvent[]) {
  const rolls = ev.filter(e => e.kind === 'dice' && e.roll).map(e => e.roll!);
  if (rolls.length) diceSound(rolls.reduce((a, r) => a + r.dice.length, 0));
  if (ui.battle !== null) { ui.bui.rolls = rolls.length ? rolls : ui.bui.rolls; ui.bui.animate = rolls.length > 0; }
  else if (rolls.length) ui.sideRolls = rolls;
  for (const e of ev) if (e.kind === 'destroyed' && ui.battle === null) toast(e.text);
  for (const e of ev) if (e.kind === 'tech' || e.kind === 'victory') toast(e.text);
}
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); localStorage.setItem(CTRL_KEY, JSON.stringify(ctrl)); } catch { /* storage may be unavailable */ } }
function resetSelection() { ui.sel = null; ui.counts = {}; ui.cargo = false; ui.sbr = false; ui.placeType = null; ui.targets = new Map(); }

// ---------- selection and legal destinations ----------
function selectedUnits(): Unit[] {
  if (!ui.sel) return [];
  const p = currentPower(G), out: Unit[] = [];
  for (const [t, n] of Object.entries(ui.counts) as [UnitType, number][]) {
    if (!n) continue;
    const pool = G.units.filter(u => u.at === ui.sel && u.owner === p && u.type === t && (ui.cargo ? !!u.onTransport : !u.onTransport))
      .sort((a, b) => (moveValue(b.type, G.tech[p]) - b.moved) - (moveValue(a.type, G.tech[p]) - a.moved));
    out.push(...pool.slice(0, n));
  }
  return out;
}
function movable(u: Unit) {
  return moveValue(u.type, G.tech[u.owner]) - u.moved > 0 || (!!u.onTransport && !u.cargoDone) || (!!u.onTransport && G.phase === 'combatMove');
}
function simplePaths(from: string, max: number, next: (s: string) => Iterable<string>): string[][] {
  const out: string[][] = [];
  const walk = (at: string, path: string[]) => {
    if (path.length) out.push(path);
    if (path.length >= max) return;
    for (const n of next(at)) if (n !== from && !path.includes(n)) walk(n, [...path, n]);
  };
  walk(from, []);
  return out;
}
function airPaths(from: string, max: number): string[][] {
  // breadth-first, preferring routes that avoid neutral countries and enemy AA guns
  const p = currentPower(G);
  const risky = (s: string) => (isTerritory(s) && G.owner[s] === null && !G.violated[s]) || G.units.some(u => u.at === s && u.type === 'aa' && SIDE[u.owner] !== SIDE[p]);
  const best = new Map<string, string[]>([[from, []]]);
  let frontier = [from];
  for (let d = 1; d <= max; d++) {
    const next: string[] = [];
    const sorted = [...frontier].sort((a, b) => Number(risky(a)) - Number(risky(b)));
    for (const a of sorted) for (const b of allNeighbors(a)) if (!best.has(b)) { best.set(b, [...best.get(a)!, b]); next.push(b); }
    frontier = next;
  }
  best.delete(from);
  return [...best.values()];
}
function computeTargets(): Map<string, Command> {
  const res = new Map<string, Command>();
  const us = selectedUnits();
  if (!us.length || (G.phase !== 'combatMove' && G.phase !== 'nonCombatMove')) return res;
  const ids = us.map(u => u.id);
  const p = currentPower(G);
  const tryCmd = (space: string, cmd: Command) => { if (!res.has(space) && apply(G, cmd).ok) res.set(space, cmd); };
  if (ui.cargo) { for (const t of coastOf(ui.sel!)) tryCmd(t, { t: 'unload', units: ids, to: t }); return res; }
  const rem = Math.min(...us.map(u => moveValue(u.type, G.tech[p]) - u.moved));
  const dom = UNITS[us[0].type].domain;
  if (dom === 'land') {
    for (const path of simplePaths(ui.sel!, rem, landNeighbors)) tryCmd(path[path.length - 1], { t: 'move', units: ids, path });
    for (const z of coastOf(ui.sel!)) for (const tr of G.units.filter(u => u.at === z && u.type === 'tr' && SIDE[u.owner] === SIDE[p]))
      tryCmd(z, { t: 'load', units: ids, transport: tr.id });
  } else if (dom === 'sea') {
    for (const path of simplePaths(ui.sel!, rem, s => [...seaNeighbors(s), ...canalNeighbors(s)])) tryCmd(path[path.length - 1], { t: 'move', units: ids, path });
  } else {
    for (const path of airPaths(ui.sel!, rem)) tryCmd(path[path.length - 1], { t: 'move', units: ids, path, sbr: ui.sbr || undefined });
  }
  return res;
}
function placeTargets(): Set<string> {
  const out = new Set<string>();
  if (G.phase !== 'place' || !ui.placeType) return out;
  for (const id of [...Object.keys(TERRITORY), ...Object.keys(ZONE)]) if (apply(G, { t: 'place', type: ui.placeType, at: id }).ok) out.add(id);
  return out;
}

function selectSpace(id: string, type?: UnitType) {
  const p = currentPower(G);
  ui.info = id;
  if (isAi(actor(G))) { render(); return; }
  if (G.phase === 'combatMove' || G.phase === 'nonCombatMove') {
    const mine = G.units.filter(u => u.at === id && u.owner === p && movable(u));
    ui.sel = mine.length ? id : null;
    ui.counts = {}; ui.cargo = false; ui.sbr = false;
    if (type) {
      const pool = mine.filter(u => u.type === type && !u.onTransport);
      if (pool.length) ui.counts[type] = pool.length;
    }
    ui.targets = computeTargets();
  }
  render();
}
function clickSpace(id: string) {
  if (isAi(actor(G))) { ui.info = id; render(); return; }
  if (G.phase === 'place' && ui.placeType) {
    if (exec({ t: 'place', type: ui.placeType, at: id })) { if (!(G.purchases[ui.placeType] ?? 0)) ui.placeType = null; render(); }
    return;
  }
  const cmd = ui.targets.get(id);
  if (cmd) {
    const from = ui.sel!;
    if (exec(cmd)) {
      ui.counts = {}; ui.cargo = false;
      ui.sel = G.units.some(u => u.at === from && u.owner === currentPower(G) && movable(u)) ? from : null;
      ui.targets = new Map(); ui.info = id; render();
    }
    return;
  }
  // a group is chosen and this space is not one of its destinations: say why
  const chosen = selectedUnits();
  if (chosen.length && id !== ui.sel && !G.units.some(u => u.at === id && u.owner === currentPower(G) && movable(u))) {
    toast(whyNot(id, chosen)); ui.info = id; render(); return;
  }
  selectSpace(id);
}
function whyNot(id: string, us: Unit[]): string {
  const p = currentPower(G), o = isTerritory(id) ? G.owner[id] : null;
  const nm = spaceName(id);
  if (G.phase === 'combatMove' && o && SIDE[o] === SIDE[p] && !enemiesAt(G, id, p).length) {
    return o === p ? `${nm} is already yours. Move units into your own territory in non-combat movement.`
      : `${nm} belongs to your ally, ${POWER_NAME[o]}. Allies never attack each other; you can move there in non-combat movement.`;
  }
  const cmd: Command = ui.cargo ? { t: 'unload', units: us.map(u => u.id), to: id } : { t: 'move', units: us.map(u => u.id), path: [id] };
  const near = ui.cargo ? coastOf(ui.sel!).has(id) : allNeighbors(ui.sel!).includes(id);
  const r = near ? apply(G, cmd) : null;
  if (r && !r.ok && r.error) return r.error;
  return `${nm} is out of reach for these units this turn.`;
}

// ---------- board input: click, drag a piece to move, drag the board to pan ----------
let drag: { x: number; y: number; l: number; t: number; piece?: { s: string; type: UnitType }; moved: boolean; ghost?: HTMLElement } | null = null;
const board = $('board');
board.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  const pc = (e.target as Element).closest('.piece');
  const s = pc?.getAttribute('data-s'), o = pc?.getAttribute('data-o') as Power | null, t = pc?.getAttribute('data-t') as UnitType | null;
  drag = { x: e.clientX, y: e.clientY, l: board.scrollLeft, t: board.scrollTop, moved: false };
  if (s && t && o === currentPower(G) && !isAi(o) && (G.phase === 'combatMove' || G.phase === 'nonCombatMove')) {
    drag.piece = { s, type: t };
    selectSpace(s, t);
    board.setPointerCapture(e.pointerId);
  } else if (e.pointerType !== 'mouse') drag = null;
});
board.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
  if (!drag.moved) return;
  if (drag.piece) {
    if (!drag.ghost) {
      drag.ghost = document.createElement('div');
      drag.ghost.style.cssText = 'position:fixed;pointer-events:none;z-index:40;transform:translate(-50%,-60%) scale(1.15);filter:drop-shadow(0 8px 8px #0008)';
      drag.ghost.innerHTML = pieceIcon(drag.piece.type, currentPower(G), 56, ui.counts[drag.piece.type] ?? 1);
      document.body.appendChild(drag.ghost);
    }
    drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
  } else { board.scrollLeft = drag.l - dx; board.scrollTop = drag.t - dy; board.classList.add('drag'); }
});
board.addEventListener('pointerup', e => {
  const d = drag; drag = null; board.classList.remove('drag');
  if (!d) return;
  d.ghost?.remove();
  if (d.piece && d.moved) {
    const el = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.closest?.('[data-s]') && board.contains(x));
    const target = el ? view.spaceAt(el) : null;
    if (target && ui.targets.has(target)) clickSpace(target);
    return;
  }
  if (!d.moved && !d.piece) { const id = view.spaceAt(e.target); if (id) clickSpace(id); }
});
board.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); view.setZoom(view.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); render(); }, { passive: false });
$('zin').onclick = () => { view.setZoom(view.zoom * 1.3); render(); };
$('zout').onclick = () => { view.setZoom(view.zoom / 1.3); render(); };
$('undo').onclick = () => { const prev = history.pop(); if (prev) { G = prev; resetSelection(); save(); render(); } };
$('menu').onclick = () => showMenu();
$('rulesBtn').onclick = () => showRules();
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); $('undo').click(); }
  if (e.key === 'Escape' && !$('dlgOv').hidden && dlgClosable) { $('dlgOv').hidden = true; render(); }
});

// ---------- rendering ----------
const PHASES: [GameState['phase'][], string][] = [
  [['research', 'purchase'], 'Develop & buy'], [['combatMove'], 'Combat move'], [['combat'], 'Combat'],
  [['nonCombatMove'], 'Non-combat move'], [['place'], 'Place units'], [['gameOver'], 'Collect income'],
];
function render() {
  const p = currentPower(G);
  $('who').innerHTML = `<span class="chip" style="background:${POWER_COLOR[p]}">${POWER_NAME[p]}</span> <span>Round ${G.round}</span>`;
  $('track').innerHTML = PHASES.map(([ph, label]) => `<span class="${ph.includes(G.phase) ? 'on' : ''}">${label}</span>`).join('');
  $('money').textContent = `${G.ipc[p]} IPCs`;
  ($('undo') as HTMLButtonElement).disabled = !history.length;
  const battles = new Set(G.phase === 'combat' ? G.battles.filter(b => b.step !== 'done').map(b => b.at) : []);
  view.render(G, { selected: ui.sel, dests: new Set(ui.targets.keys()), battles, info: ui.info, placeable: placeTargets() });
  renderPanel(p);
  renderInfo();
  $('npc').innerHTML = TURN_ORDER.map(q => {
    const n = nationalProduction(G, q);
    return `<div class="row"><span class="chip" style="background:${POWER_COLOR[q]}">${POWER_NAME[q]}</span><span>${n} <span class="mut">(start ${G.startIncome[q]}) · bank ${G.ipc[q]}</span></span></div>`;
  }).join('') + `<p class="mut">Axis economic victory: ${nationalProduction(G, 'GE') + nationalProduction(G, 'JP')} of 84.</p>`;
  $('log').innerHTML = G.log.slice(-60).reverse().map(l => `<li><b style="color:${POWER_COLOR[l.power]}">${l.power}</b> ${esc(l.text)}</li>`).join('');
  if (ui.battle !== null) renderBattle();
  else if (G.decision && !isAi(G.decision.by)) openBattle(G.decision.battle);
  pump();
}

// ---------- computer players ----------
function pump() {
  clearTimeout(ai.timer);
  if (!G || G.winner || ai.paused || !$('dlgOv').hidden || !isAi(actor(G))) return;
  const b = ui.battle !== null ? G.battles.find(x => x.id === ui.battle) : null;
  // a finished battle stays on screen for a moment before the computer moves on
  const wait = ai.fast ? 80 : b?.step === 'done' ? 1400 : ui.battle !== null ? 1100 : 420;
  ai.timer = window.setTimeout(aiMove, wait);
}
function aiMove() {
  if (!$('dlgOv').hidden || ai.paused || !isAi(actor(G))) return;
  const open = ui.battle !== null ? G.battles.find(x => x.id === ui.battle) : null;
  if (open?.step === 'done' && !G.decision) { closeBattle(); return; }
  const before = currentPower(G), round = G.round;
  const r = aiStep(G, ai.queue);
  if (!r) { ai.paused = true; toast('The computer could not find a move. Play this phase by hand, then resume it from the side panel.'); render(); return; }
  ai.queue = r.queue; history = [];
  const cmd = r.cmd;
  if (cmd.t === 'battleStep' && ui.battle !== cmd.battle) { ui.battle = cmd.battle; ui.bui = { chosen: new Set(), rolls: [], animate: false }; $('battleOv').hidden = false; }
  G = r.state;
  handleEvents(r.events);
  if (!ai.fast && (cmd.t === 'move' || cmd.t === 'place' || cmd.t === 'unload')) placeSound();
  if (cmd.t === 'move') ui.info = cmd.path[cmd.path.length - 1];
  else if (cmd.t === 'unload') ui.info = cmd.to;
  else if (cmd.t === 'place') ui.info = cmd.at;
  if (G.phase !== 'combat' && ui.battle !== null && !G.decision) { ui.battle = null; $('battleOv').hidden = true; }
  save();
  if (currentPower(G) !== before || G.round !== round) newTurn();
  render();
}

function stepper(action: string, key: string, n: number, label = '') {
  return `<span class="step"><button data-a="${action}" data-k="${key}" data-d="-1" aria-label="Fewer ${label}">−</button><b>${n}</b><button data-a="${action}" data-k="${key}" data-d="1" aria-label="More ${label}">+</button></span>`;
}
function renderPanel(p: Power) {
  let h = '';
  const trayHtml = ui.sideRolls.length ? `<div class="tray" style="margin-top:8px">${ui.sideRolls.map(r => rollHtml(r, true)).join('')}</div>` : '';
  if (G.winner) {
    const sc = individualScores(G);
    h = `<h2>${G.winner.side} victory</h2><p>${esc(G.winner.reason)}</p><h3>Individual winner</h3>
      ${TURN_ORDER.filter(q => SIDE[q] === G.winner!.side).map(q => `<div class="row"><span>${POWER_NAME[q]}</span><b>${sc[q] >= 0 ? '+' : ''}${sc[q]}%</b></div>`).join('')}
      <div class="btns"><button class="go" data-a="new">New game</button></div>`;
  } else if (G.phase === 'research' || G.phase === 'purchase') {
    const capLost = G.owner[CAPITAL[p]] !== p;
    const spent = (Object.entries(G.purchases) as [Buyable, number][]).reduce((a, [k, n]) => a + cost(k, G.tech[p]) * n, 0);
    h = `<h2>Develop weapons &amp; buy units</h2>`;
    if (capLost) h += `<p>Your capital is occupied: you cannot buy anything until it is liberated.</p>`;
    else {
      if (G.phase === 'research' && !G.researchDone) h += `<div class="row"><span>Research dice <span class="mut">(${RESEARCH_DIE_COST} each, a 6 wins a weapon)</span></span>${stepper('rdice', 'x', ui.researchDice)}</div>
        <div class="btns"><button data-a="research">Roll ${ui.researchDice} for ${ui.researchDice * RESEARCH_DIE_COST} IPCs</button></div>`;
      if (G.tech[p].length) h += `<p class="mut">Weapons: ${G.tech[p].map(t => TECH_NAME[t]).join(', ')}</p>`;
      h += trayHtml;
      h += `<p class="mut" style="margin-top:8px">Spent ${spent} · left <b>${G.ipc[p]}</b> IPCs</p><div class="buygrid">${([...Object.keys(UNITS), 'ic'] as Buyable[]).filter(k => k !== 'ic' || !G.options.noNewComplexes).map(k => {
        const u = k === 'ic' ? null : UNITS[k as UnitType];
        return `<div class="buy">${pieceIcon(k, p, 44)}<div><div class="nm">${u ? u.name : 'Industrial Complex'}</div><div class="mut">${cost(k, G.tech[p])} IPCs${u ? ` · <span title="attack / defence / move">A${u.attack} D${u.defense} M${u.move}</span>` : ''}</div></div>
          <div class="st">${stepper('buy', k, G.purchases[k] ?? 0, u?.name ?? 'complexes')}</div></div>`;
      }).join('')}</div>`;
    }
    h += `<div class="btns"><button class="go" data-a="end">Done → combat movement</button></div>`;
  } else if (G.phase === 'combatMove' || G.phase === 'nonCombatMove') {
    const combat = G.phase === 'combatMove';
    h = `<h2>${combat ? 'Combat movement' : 'Non-combat movement'}</h2><p class="mut">${combat
      ? 'Drag pieces into enemy territory or enemy-held sea zones to attack. Load transports by dragging land units onto a sea zone with your transport; then sail and land them in enemy territory.'
      : 'Move units that did not fight into friendly spaces. Planes that fought must now fly to a friendly landing place (fighters may land on a carrier).'}</p>`;
    h += selectionHtml(p);
    if (!combat) {
      const stranded = G.units.filter(u => u.owner === p && isAir(u.type) && !(isTerritory(u.at) && friendlyTerritory(G, u.at, p) && !G.capturedThisTurn.includes(u.at)) && !(isZone(u.at) && u.type === 'ftr' && G.units.some(c => c.at === u.at && c.type === 'cv' && SIDE[c.owner] === SIDE[p])));
      if (stranded.length) h += `<p style="color:var(--red)"><b>${stranded.length} plane${stranded.length > 1 ? 's' : ''} still need${stranded.length > 1 ? '' : 's'} a landing place</b> (${[...new Set(stranded.map(u => spaceName(u.at)))].join(', ')}); they crash if left there.</p>`;
    }
    h += trayHtml;
    h += `<div class="btns"><button class="go" data-a="end">${combat ? 'Done → resolve combat' : 'Done → place new units'}</button></div>`;
  } else if (G.phase === 'combat') {
    const open = G.battles.filter(b => b.step !== 'done');
    h = `<h2>Combat</h2>${G.battles.length ? '' : '<p>No battles this turn.</p>'}${G.battles.map(b => `<div class="row"><span>${b.kind === 'sbr' ? 'Bombing raid' : b.kind === 'sea' ? 'Sea battle' : 'Battle'}: <b>${spaceName(b.at)}</b>${b.dependsOn ? ' <span class="mut">(after the sea battle)</span>' : ''}</span>${b.step === 'done' ? `<span class="mut">${b.result === 'attackerWins' ? 'won' : b.result === 'retreated' ? 'retreated' : 'lost'}</span>` : `<button data-a="fight" data-k="${b.id}">Fight</button>`}</div>`).join('')}`;
    if (G.tech[p].includes('rockets') && !G.rocketUsed) {
      const opts: [string, string][] = [];
      for (const aa of G.units.filter(u => u.owner === p && u.type === 'aa')) for (const t of Object.keys(G.ic)) if (apply(G, { t: 'rocket', from: aa.at, target: t }).ok) opts.push([aa.at, t]);
      if (opts.length) h += `<h3 style="margin-top:10px">Rocket attack</h3><div class="btns">${opts.map(([f, t]) => `<button data-a="rocket" data-k="${f}|${t}">${spaceName(f)} → ${spaceName(t)}</button>`).join('')}</div>`;
    }
    h += trayHtml;
    h += `<div class="btns"><button class="go" data-a="end" ${open.length ? 'disabled' : ''}>Done → non-combat movement</button></div>`;
  } else if (G.phase === 'place') {
    const left = (Object.entries(G.purchases) as [Buyable, number][]).filter(([, n]) => n > 0);
    h = `<h2>Place new units</h2><p class="mut">Choose a unit, then a green space: a territory with your factory held since the start of the turn, or a sea zone next to one. New factories place up to the territory's value each turn.</p>`;
    h += left.length ? `<div class="btns">${left.map(([k, n]) => `<button data-a="ptype" data-k="${k}" class="${ui.placeType === k ? 'go' : ''}">${pieceIcon(k, p, 30, n)} ${k === 'ic' ? 'Complex' : UNITS[k as UnitType].name}</button>`).join('')}</div>` : '<p>Nothing left to place.</p>';
    h += `<p class="mut">Ending the turn collects ${G.owner[CAPITAL[p]] === p ? nationalProduction(G, p) : 0} IPCs.${left.length ? ' Units not placed are lost.' : ''}</p>`;
    h += `<div class="btns"><button class="go" data-a="end">End turn</button></div>`;
  }
  if (!G.winner && isAi(actor(G))) h = `<h2>${POWER_NAME[actor(G)]} <span class="mut">(computer)</span></h2>
    <p>${ai.paused ? 'Paused.' : 'Playing its turn…'} <span class="mut">${PHASES.find(([ph]) => ph.includes(G.phase))?.[1] ?? ''}</span></p>
    <div class="btns"><button data-a="aipause">${ai.paused ? 'Resume' : 'Pause'}</button><button data-a="aispeed">${ai.fast ? 'Normal speed' : 'Fast'}</button></div>`;
  else if (!G.winner && isAi(currentPower(G))) h = `<h2>${POWER_NAME[currentPower(G)]} <span class="mut">(computer)</span></h2>
    <p><b>${G.decision ? describeDecision(G.decision) : ''}</b></p><div class="btns">${G.decision ? `<button class="go" data-a="fight" data-k="${G.decision.battle}">Open the battle board</button>` : ''}</div>`;
  else if (G.decision && ui.battle === null) h = `<p><b>${describeDecision(G.decision)}</b></p><div class="btns"><button class="go" data-a="fight" data-k="${G.decision.battle}">Open the battle board</button></div>` + h;
  if (h !== lastPanel) { $('panel').innerHTML = h; lastPanel = h; }
}
let lastPanel = '';
function selectionHtml(p: Power): string {
  if (!ui.sel) return '<p class="mut">Tap a space with your pieces, or drag a piece.</p>';
  const here = G.units.filter(u => u.at === ui.sel && u.owner === p);
  const free = here.filter(u => !u.onTransport && movable(u));
  const cargo = here.filter(u => u.onTransport);
  const types = [...new Set(free.map(u => u.type))];
  let h = `<h3>${esc(spaceName(ui.sel))}</h3><div class="ulist">`;
  for (const t of types) {
    const n = free.filter(u => u.type === t).length;
    h += `<div class="row">${pieceIcon(t, p, 34)}<span class="grow">${UNITS[t].name} <span class="mut">${n} ready</span></span>${ui.cargo ? '' : stepper('cnt', t, ui.counts[t] ?? 0, UNITS[t].name)}</div>`;
  }
  h += '</div>';
  if (cargo.length) h += `<div class="row"><span>Aboard transports: ${cargo.map(u => UNITS[u.type].name.toLowerCase()).join(', ')}</span><button data-a="cargo">${ui.cargo ? 'Selected' : 'Unload these'}</button></div>`;
  if (types.includes('bmb') && G.phase === 'combatMove' && (ui.counts.bmb ?? 0) > 0 && Object.keys(ui.counts).every(k => k === 'bmb' || !ui.counts[k as UnitType]))
    h += `<label class="opt"><input type="checkbox" data-a="sbr" ${ui.sbr ? 'checked' : ''}> Strategic bombing raid on factories</label>`;
  h += `<p class="mut">${ui.targets.size ? `${ui.targets.size} legal destination${ui.targets.size > 1 ? 's' : ''} glow gold: tap one or drop the piece there.` : Object.values(ui.counts).some(Boolean) || ui.cargo ? 'No legal destination for this group.' : 'Choose how many of each to move.'}</p>`;
  return h;
}
function renderInfo() {
  const id = ui.info;
  if (!id) { $('info').innerHTML = '<h3>Space</h3><p class="mut">Tap any territory or sea zone to see what is there. Ctrl + scroll or the + − buttons zoom; drag the board to pan.</p>'; return; }
  const t = TERRITORY[id], owner = isTerritory(id) ? G.owner[id] : null;
  const by = new Map<string, number>();
  for (const u of G.units.filter(u => u.at === id)) by.set(u.owner + ':' + u.type + (u.onTransport ? ':c' : ''), (by.get(u.owner + ':' + u.type + (u.onTransport ? ':c' : '')) ?? 0) + 1);
  const nb = isZone(id) ? [...seaNeighbors(id), ...coastOf(id)] : [...landNeighbors(id), ...coastOf(id)];
  $('info').innerHTML = `<h3>${esc(spaceName(id))}</h3>
    <p class="mut">${isZone(id) ? 'Sea zone' : owner ? `${POWER_NAME[owner]} · production ${t.ipc}${G.ic[id] ? ` · ${G.ic[id] === 'orig' ? 'original' : 'new'} industrial complex` : ''}` : `Neutral${G.violated[id] ? ' (violated)' : ''}`}</p>
    <div class="ulist">${[...by.entries()].map(([k, n]) => { const [o, ty, c] = k.split(':'); return `<div class="row">${pieceIcon(ty as UnitType, o as Power, 30, n)}<span class="grow">${POWER_NAME[o as Power]} ${UNITS[ty as UnitType].name.toLowerCase()}${n > 1 ? ' ×' + n : ''}${c ? ' (aboard)' : ''}</span></div>`; }).join('') || '<p class="mut">No pieces.</p>'}</div>
    <p class="mut">Next to: ${nb.map(spaceName).join(', ')}</p>`;
}

// panel buttons
$('panel').addEventListener('click', e => {
  const b = (e.target as Element).closest('button, input') as HTMLButtonElement | HTMLInputElement | null;
  if (!b) return;
  const a = b.dataset.a, k = b.dataset.k ?? '', d = Number(b.dataset.d ?? 0);
  const p = currentPower(G);
  switch (a) {
    case 'rdice': ui.researchDice = Math.max(1, Math.min(Math.floor(G.ipc[p] / RESEARCH_DIE_COST) || 1, ui.researchDice + d)); render(); break;
    case 'research': exec({ t: 'research', dice: ui.researchDice }); break;
    case 'buy': exec({ t: 'buy', type: k as Buyable, count: d }); break;
    case 'cnt': {
      const t = k as UnitType, max = G.units.filter(u => u.at === ui.sel && u.owner === p && u.type === t && !u.onTransport && movable(u)).length;
      const dom = UNITS[t].domain;
      for (const other of Object.keys(ui.counts) as UnitType[]) if (UNITS[other].domain !== dom) delete ui.counts[other];
      ui.counts[t] = Math.max(0, Math.min(max, (ui.counts[t] ?? 0) + d));
      ui.cargo = false; ui.targets = computeTargets(); render(); break;
    }
    case 'cargo': {
      ui.cargo = !ui.cargo; ui.counts = {};
      if (ui.cargo) for (const u of G.units.filter(u => u.at === ui.sel && u.owner === p && u.onTransport)) ui.counts[u.type] = (ui.counts[u.type] ?? 0) + 1;
      ui.targets = computeTargets(); render(); break;
    }
    case 'sbr': ui.sbr = (b as HTMLInputElement).checked; ui.targets = computeTargets(); render(); break;
    case 'fight': openBattle(Number(k)); break;
    case 'rocket': { const [f, t] = k.split('|'); exec({ t: 'rocket', from: f, target: t }); break; }
    case 'ptype': ui.placeType = k as Buyable; render(); break;
    case 'new': showMenu(); break;
    case 'aipause': ai.paused = !ai.paused; render(); break;
    case 'aispeed': ai.fast = !ai.fast; render(); break;
    case 'end': endPhase(); break;
  }
});
function endPhase() {
  if (G.phase === 'research') { if (!exec({ t: 'endPhase' })) return; }
  resetSelection(); ui.sideRolls = [];
  if (exec({ t: 'endPhase' }) && G.phase === 'combat') {
    const first = G.battles.find(b => b.step !== 'done');
    if (first) openBattle(first.id);
  }
}

// ---------- battle board ----------
function openBattle(id: number) {
  ui.battle = id; ui.bui = { chosen: new Set(), rolls: [], animate: false };
  $('battleOv').hidden = false; render();
}
function renderBattle() {
  const b = G.battles.find(x => x.id === ui.battle);
  if (!b) { closeBattle(); return; }
  const who = G.decision?.battle === b.id ? G.decision.by : b.attacker;
  ui.bui.computer = isAi(who) ? `${POWER_NAME[who]} (computer) is ${G.decision ? 'deciding' : 'rolling'}…` : undefined;
  $('battleDlg').innerHTML = battleHtml(G, b, ui.bui);
  ui.bui.animate = false;
}
function closeBattle() {
  ui.battle = null; $('battleOv').hidden = true;
  const next = G.battles.find(b => b.step !== 'done' && (!b.dependsOn || G.battles.find(x => x.id === b.dependsOn)?.step === 'done'));
  render();
  if (next && G.phase === 'combat' && !isAi(currentPower(G))) openBattle(next.id);
}
$('battleDlg').addEventListener('click', e => {
  const el = (e.target as Element).closest('[data-b], [data-u]') as HTMLElement | null;
  if (!el) return;
  const b = G.battles.find(x => x.id === ui.battle)!;
  const d = G.decision;
  if (isAi(actor(G)) && el.dataset.b !== 'close') return;
  if (el.dataset.u) {
    if (!d || (d.kind !== 'casualties' && d.kind !== 'aaCasualties')) return;
    const id = Number(el.dataset.u);
    if (!d.eligible.includes(id)) return;
    if (ui.bui.chosen.has(id)) ui.bui.chosen.delete(id); else if (ui.bui.chosen.size < d.count) ui.bui.chosen.add(id);
    renderBattle(); return;
  }
  switch (el.dataset.b) {
    case 'roll': exec({ t: 'battleStep', battle: b.id }); break;
    case 'suggest':
      if (d && (d.kind === 'casualties' || d.kind === 'aaCasualties')) { ui.bui.chosen = new Set(pickLosses(G.units.filter(u => d.eligible.includes(u.id)), d.count).map(u => u.id)); renderBattle(); }
      break;
    case 'confirm': { const ids = [...ui.bui.chosen]; ui.bui.chosen = new Set(); exec({ t: 'casualties', units: ids }); break; }
    case 'press': exec({ t: 'retreat', to: null }); break;
    case 'retreat': exec({ t: 'retreat', to: el.dataset.to! }); break;
    case 'stay': exec({ t: 'subWithdraw', to: null }); break;
    case 'withdraw': exec({ t: 'subWithdraw', to: el.dataset.to! }); break;
    case 'close': closeBattle(); break;
  }
});

// ---------- turns, hand-over and the game menu ----------
function newTurn() {
  resetSelection(); ui.sideRolls = []; history = []; ui.info = null;
  if (G.winner) return;
  const p = currentPower(G);
  ai.queue = [];
  if (isAi(p)) { toast(`${POWER_NAME[p]} (computer) is playing.`); return; }
  if (TURN_ORDER.filter(q => !isAi(q)).length < 2) { focusPower(p); toast(`Your turn: ${POWER_NAME[p]}, round ${G.round}.`); return; }
  $('dlg').classList.remove('wide');
  $('dlg').innerHTML = `<h2 style="color:${POWER_COLOR[p]}">${POWER_NAME[p]}</h2><p>Round ${G.round}. Pass the device to the ${POWER_NAME[p]} player.</p>
    <p class="mut">Treasury ${G.ipc[p]} IPCs · production ${nationalProduction(G, p)}${G.tech[p].length ? ' · weapons: ' + G.tech[p].map(t => TECH_NAME[t]).join(', ') : ''}</p>
    <div class="btns"><button class="go" id="go">Start turn</button></div>`;
  $('dlgOv').hidden = false; dlgClosable = false;
  $('go').onclick = () => { $('dlgOv').hidden = true; focusPower(p); pump(); };
}
function focusPower(p: Power) {
  const cap = TERRITORY[CAPITAL[p]];
  view.setZoom(Math.max(view.zoom, 2), [cap.x / MAP.w, cap.y / MAP.h]);
  render();
}
let started = false;      // a game has been started or loaded in this visit
let dlgClosable = false;  // Escape may close the dialog
type MenuTab = 'home' | 'new' | 'save' | 'load';
function openDlg(html: string, closable: boolean) {
  $('dlg').innerHTML = html; $('dlg').classList.remove('wide'); $('dlgOv').hidden = false; dlgClosable = closable;
  clearTimeout(ai.timer);
}
function closeDlg() { $('dlgOv').hidden = true; render(); }
const backBtn = () => started ? '<button data-m="close">Back to the board</button>' : '<button data-m="new">Back</button>';
function autosaved(): GameState | null {
  try { const g = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as GameState | null; return g && g.version === 1 && !g.winner ? g : null; } catch { return null; }
}
function showMenu(tab: MenuTab = started ? 'home' : 'new') {
  if (tab === 'home') {
    openDlg(`<h2>Game</h2><p class="mut">Round ${G.round}, ${POWER_NAME[currentPower(G)]} to play. This game saves itself after every move.</p>
      <div class="menu">
        <button class="go" data-m="close">Back to the board</button>
        <button data-m="save">Save game…</button>
        <button data-m="load">Load game…</button>
        <button data-m="new">New game…</button>
        <button data-m="rules">Rules</button>
        <button data-m="sound">Sound: ${soundOn() ? 'on' : 'off'}</button>
      </div>`, true);
  } else if (tab === 'new') newGameDlg();
  else if (tab === 'save') {
    const slots = listSlots();
    openDlg(`<h2>Save game</h2>
      <label class="field">Name<input id="saveName" maxlength="60" value="${esc(`Round ${G.round}, ${POWER_NAME[currentPower(G)]}`)}"></label>
      <div class="btns"><button class="go" data-m="doSave">Save in this browser</button><button data-m="download">Download a save file</button></div>
      <p class="mut">A save file can be opened later on any device with <b>Load game → Open a save file</b>.</p>
      ${slots.length ? `<h3>Saved in this browser</h3>${slotList(slots, false)}` : ''}
      <div class="btns">${started ? '<button data-m="home">Back</button>' : backBtn()}</div>`, true);
  } else {
    const slots = listSlots(), auto = autosaved();
    openDlg(`<h2>Load game</h2>
      ${auto ? `<div class="slot"><span><b>Last game played</b><br><span class="mut">Round ${auto.round}, ${POWER_NAME[TURN_ORDER[auto.turn]]} to play</span></span><button class="go" data-m="continue">Continue</button></div>` : ''}
      ${slots.length ? slotList(slots, true) : '<p class="mut">No saved games in this browser yet.</p>'}
      <div class="btns"><label class="filebtn">Open a save file…<input type="file" id="openFile" accept=".json,application/json"></label>${started ? '<button data-m="home">Back</button>' : backBtn()}</div>`, true);
    ($('openFile') as HTMLInputElement).onchange = async e => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      const r = await readSaveFile(f);
      if (typeof r === 'string') toast(r); else loadGame(r);
    };
  }
}
function slotList(slots: ReturnType<typeof listSlots>, load: boolean) {
  return `<div class="slots">${slots.map(sl => `<div class="slot"><span><b>${esc(sl.name)}</b><br><span class="mut">${when(sl.savedAt)} · round ${sl.round}, ${POWER_NAME[sl.power]}${sl.file.game.winner ? ' · finished' : ''}</span></span>
    <span class="btns">${load ? `<button class="go" data-m="loadSlot" data-id="${sl.id}">Load</button>` : ''}<button data-m="delSlot" data-id="${sl.id}" aria-label="Delete ${esc(sl.name)}">Delete</button></span></div>`).join('')}</div>`;
}
function loadGame(f: SaveFile) {
  G = f.game; ctrl = { ...f.players };
  history = []; ai.paused = false; ai.queue = []; started = true;
  ui.battle = null; $('battleOv').hidden = true;
  $('dlgOv').hidden = true; save(); resetSelection(); render(); focusPower(currentPower(G));
  toast(`Loaded: ${f.name}`);
  if (G.decision && !isAi(G.decision.by)) openBattle(G.decision.battle);
}
$('dlg').addEventListener('click', e => {
  const b = (e.target as Element).closest('[data-m]') as HTMLElement | null;
  if (!b) return;
  if (b.tagName === 'A') e.preventDefault();
  switch (b.dataset.m) {
    case 'close': closeDlg(); break;
    case 'home': showMenu('home'); break;
    case 'new': showMenu('new'); break;
    case 'save': showMenu('save'); break;
    case 'load': showMenu('load'); break;
    case 'rules': showRules(); break;
    case 'sound': setSound(!soundOn()); showMenu('home'); break;
    case 'doSave': {
      const err = saveSlot(makeSave(G, ctrl, ($('saveName') as HTMLInputElement).value));
      if (err) toast(err); else { toast('Game saved in this browser.'); showMenu('save'); }
      break;
    }
    case 'download': downloadSave(makeSave(G, ctrl, ($('saveName') as HTMLInputElement).value)); break;
    case 'continue': { const g = autosaved(); if (g) loadGame(makeSave(g, ctrl, 'last game')); break; }
    case 'loadSlot': { const sl = listSlots().find(x => x.id === b.dataset.id); if (sl) loadGame(sl.file); break; }
    case 'delSlot': {
      const sl = listSlots().find(x => x.id === b.dataset.id);
      if (sl && confirm(`Delete the save "${sl.name}"?`)) { deleteSlot(sl.id); showMenu(document.getElementById('openFile') ? 'load' : 'save'); }
      break;
    }
  }
});
function showRules(section = 'goal') {
  openDlg(`<h2>Rules</h2>${rulesHtml(section)}<div class="btns"><button class="go" data-m="${started ? 'close' : 'new'}">${started ? 'Back to the board' : 'Back'}</button></div>`, true);
  $('dlg').querySelectorAll<HTMLButtonElement>('[data-r]').forEach(b => b.onclick = () => showRules(b.dataset.r));
  $('dlg').classList.add('wide');
}
function newGameDlg() {
  const auto = autosaved();
  const o: Options = { ...DEFAULT_OPTIONS };
  const opt = (k: keyof Options, label: string, note: string) => `<label class="opt"><input type="checkbox" data-o="${k}" ${o[k] ? 'checked' : ''}><span><b>${label}</b><br><span class="mut">${note}</span></span></label>`;
  openDlg(`<h2>Theatre of War - China</h2>
    <p>Spring 1942. Five powers fight for the world: the Soviet Union, Germany, the United Kingdom, Japan and the United States, in that order. Choose who plays each power: people take turns at this device.</p>
    <p class="mut">The Allies win by capturing both Germany and Japan. The Axis win by holding two of Moscow, the United Kingdom and Eastern USA, or by reaching a combined production of 84 at the end of a round. <a href="#" data-m="rules">Read the rules</a>.</p>
    ${!started && auto ? `<div class="slot"><span><b>Continue your last game</b><br><span class="mut">Round ${auto.round}, ${POWER_NAME[TURN_ORDER[auto.turn]]} to play</span></span><button class="go" data-m="continue">Continue</button></div>` : ''}
    <h3 style="margin-top:12px">Players</h3>
    <div class="players">${TURN_ORDER.map(q => `<div class="row"><span class="chip" style="background:${POWER_COLOR[q]}">${POWER_NAME[q]}</span>
      <span class="seg"><button data-p="${q}" data-c="human" class="${ctrl[q] === 'human' ? 'on' : ''}">Person</button><button data-p="${q}" data-c="ai" class="${ctrl[q] === 'ai' ? 'on' : ''}">Computer</button></span></div>`).join('')}</div>
    <h3 style="margin-top:12px">Optional rules</h3>
    ${opt('totalVictory', 'Total victory', 'A side must also hold all of its own capitals to win.')}
    ${opt('restrictedAttack', 'Restricted attack', 'The Soviet Union may not attack in the first round.')}
    ${opt('axisTechStart', 'Axis weapons', 'Germany starts with Jet Power, Japan with Super Submarines.')}
    ${opt('noNewComplexes', 'No new complexes', 'Only the starting industrial complexes can be used.')}
    ${opt('navalPlacementEnemyZones', 'Naval placement in enemy zones', 'New ships may be placed in sea zones holding enemy units.')}
    <div class="btns"><button class="${started ? '' : 'go'}" id="newGame">${started ? 'Start a new game' : 'New game'}</button><button data-m="load">Load game…</button>${started ? '<button data-m="home">Back</button>' : ''}</div>
    ${started ? '<p class="mut">Starting a new game replaces the game in progress. Save it first if you want to come back to it.</p>' : ''}`, started);
  $('dlg').querySelectorAll<HTMLButtonElement>('button[data-p]').forEach(b => b.onclick = () => {
    ctrl[b.dataset.p as Power] = b.dataset.c as 'human' | 'ai';
    b.parentElement!.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  });
  $('dlg').querySelectorAll<HTMLInputElement>('input[data-o]').forEach(i => i.onchange = () => { o[i.dataset.o as keyof Options] = i.checked; });
  $('newGame').onclick = () => {
    G = createGame(undefined, o); history = []; ai.paused = false; ai.queue = []; started = true;
    ui.battle = null; $('battleOv').hidden = true;
    save(); $('dlgOv').hidden = true; newTurn(); render();
  };
}

// ---------- start ----------
G = createGame();
requestAnimationFrame(() => { view.setZoom(1.0, [.5, .35]); render(); showMenu(); });
void enemiesAt; void isLand; void isSea;
