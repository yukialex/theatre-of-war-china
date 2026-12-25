import './ui/style.css';
import type { Buyable, Command, DiceRoll, GameEvent, GameState, Options, Power, Unit, UnitType } from './engine/types';
import { createGame, nationalProduction } from './engine/setup';
import { apply, currentPower, describeDecision, enemiesAt, friendlyTerritory, individualScores, pickLosses, allianceOf, breakCost, canBreakAlliance } from './engine/game';
import { CAPITAL, SCN, SIDE, TURN_ORDER, UNITS, cost, moveValue, isAir, isLand, isSea, RESEARCH_DIE_COST, TECH_TABLE, useScenario, useSides, leadership } from './engine/rules';
import { MAP, TERRITORY, ZONE, allNeighbors, canalNeighbors, coastOf, isTerritory, isZone, landNeighbors, seaNeighbors, regionMsg } from './engine/board';
import { SCENARIOS, SCENARIO_LIST } from './scenarios';
import { MapView } from './ui/mapview';
import { factionColor, pieceDefs, pieceIcon } from './ui/pieces';
import { battleHtml, type BattleUi } from './ui/battle';
import { rollHtml } from './ui/dice';
import { actor, aiStep } from './ai/ai';
import { type Players, type SaveFile, deleteSlot, downloadSave, listSlots, makeSave, readSaveFile, saveSlot, when } from './ui/saves';
import { rulesHtml } from './ui/rulesguide';
import { diceSound, placeSound, setSound, soundOn } from './ui/sound';
import { LANGS, LANG_NAME, type Lang, getLang, listText, pickLang, setLang, t, tm } from './i18n/i18n';
import { fname, money, pname, techName, uname, uname1 } from './ui/names';
import './locales';
import { wallStrength, wallsLeft, isCutOff } from './engine/siege';
import { traitOf } from './engine/generals';
import { REFUSED, envoyNeed, envoyPhase, envoyTargets, favourNeeded, favourOf } from './engine/diplomacy';
import { leagueOf, leaveCost, offersTo, treatyPhase, treatyTargets } from './engine/treaties';
import { reformCost, reformPhase, reformsOpen } from './engine/reforms';
import { isWarship } from './engine/blockade';

// ---------- language ----------
const LANG_KEY = 'tow-lang';
function storedLang(): string | null { try { return localStorage.getItem(LANG_KEY); } catch { return null; } }
setLang(pickLang(storedLang(), typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]));
document.documentElement.lang = getLang();

// ---------- state ----------
const SAVE_KEY = 'tow-china-game-v1';
const CTRL_KEY = 'tow-china-players-v1';
type Ctrl = Players;
/** who plays each faction of a scenario: the choice last made for it, else the scenario's defaults */
function playersFor(scenario: string): Ctrl {
  const sc = SCENARIOS[scenario];
  const out: Ctrl = Object.fromEntries(sc.factions.map(f => [f.id, f.defaultPlayer]));
  try { Object.assign(out, JSON.parse(localStorage.getItem(CTRL_KEY + ':' + scenario) ?? '{}')); } catch { /* keep defaults */ }
  for (const k of Object.keys(out)) if (!sc.factions.some(f => f.id === k)) delete out[k];
  return out;
}
let ctrl: Ctrl = playersFor(SCN.id);
const ai = { queue: [] as Command[], timer: 0, paused: false, fast: false };
let lastPanel = '';  // the side panel's last HTML, to skip redrawing it unchanged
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
  envoyDice: 1,
  targets: new Map<string, Command>(),
};
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
/** a faction's coloured name chip */
const chip = (p: Power) => `<span class="chip" style="background:${factionColor(p)}">${esc(fname(p))}</span>`;

// ---------- page skeleton ----------
// Fixed words carry data-i (text), data-it (title) or data-ia (aria-label) with a message key; applyLang() fills them.
document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs id="pieceDefs"></defs></svg>`);
$('app').innerHTML = `
<div class="app">
  <header class="top">
    <h1 data-i="app.title"></h1>
    <span id="who"></span>
    <div class="track" id="track"></div>
    <span class="money" id="money"></span>
    <span class="sp"></span>
    <button id="undo" data-i="ui.undo" data-it="ui.undoTitle"></button>
    <button id="rulesBtn" data-i="ui.rules" data-it="ui.rulesTitle"></button>
    <button id="menu" data-i="ui.game"></button>
  </header>
  <div class="main">
    <div class="boardwrap"><div class="board" id="board"></div>
      <div class="zoom"><button id="zin" data-ia="ui.zoomIn">+</button><button id="zout" data-ia="ui.zoomOut">−</button></div></div>
    <aside class="side">
      <section class="card" id="panel"></section>
      <section class="card" id="info"></section>
      <section class="card"><h3 data-i="ui.production"></h3><div id="npc"></div></section>
      <section class="card"><h3 data-i="ui.diary"></h3><ol class="log" id="log" reversed></ol></section>
    </aside>
  </div>
</div>
<div class="ov" id="battleOv" hidden><div class="dlg wide" id="battleDlg" role="dialog" aria-modal="true"></div></div>
<div class="ov" id="dlgOv" hidden><div class="dlg" id="dlg" role="dialog" aria-modal="true"></div></div>
<div class="toast" id="toast" role="status" hidden></div>`;
const view = new MapView($('board'));

/** fill the fixed words of the page in the current language */
function applyLang() {
  document.documentElement.lang = getLang();
  document.title = t('app.title');
  document.querySelectorAll<HTMLElement>('[data-i]').forEach(el => { el.textContent = t(el.dataset.i!); });
  document.querySelectorAll<HTMLElement>('[data-it]').forEach(el => { el.title = t(el.dataset.it!); });
  document.querySelectorAll<HTMLElement>('[data-ia]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.ia!)); });
  lastPanel = '';
}
function changeLang(l: Lang) {
  setLang(l);
  try { localStorage.setItem(LANG_KEY, l); } catch { /* storage may be unavailable */ }
  applyLang(); view.rebuild(); render();
}
/** the active scenario's pieces and map on screen */
function applyScenario() {
  $('pieceDefs').innerHTML = pieceDefs();
  view.rebuild();
}
applyLang(); applyScenario();

// ---------- running commands ----------
let toastTimer = 0;
function toast(msg: string) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => (t.hidden = true), 4200);
}
function exec(cmd: Command): boolean {
  const before = currentPower(G), round = G.round;
  const r = apply(G, cmd);
  if (!r.ok) { toast(r.error ? tm(r.error) : t('ui.notAllowed')); return false; }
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
  for (const e of ev) if (e.kind === 'destroyed' && ui.battle === null) toast(tm(e.msg));
  for (const e of ev) if (e.kind === 'tech' || e.kind === 'victory') toast(tm(e.msg));
}
function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); localStorage.setItem(CTRL_KEY + ':' + G.scenario, JSON.stringify(ctrl)); } catch { /* storage may be unavailable */ }
}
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
  const nm = pname(id);
  if (G.phase === 'combatMove' && o && SIDE[o] === SIDE[p] && !enemiesAt(G, id, p).length) {
    return o === p ? t('ui.why.yours', { where: nm }) : t('ui.why.ally', { where: nm, ally: fname(o) });
  }
  const cmd: Command = ui.cargo ? { t: 'unload', units: us.map(u => u.id), to: id } : { t: 'move', units: us.map(u => u.id), path: [id] };
  const near = ui.cargo ? coastOf(ui.sel!).has(id) : allNeighbors(ui.sel!).includes(id);
  const r = near ? apply(G, cmd) : null;
  if (r && !r.ok && r.error) return tm(r.error);
  return t('ui.why.reach', { where: nm });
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
  if (e.key === 'Escape' && !$('dlgOv').hidden && dlgClosable) closeDlg();
});

// ---------- rendering ----------
const PHASES: [GameState['phase'][], string][] = [
  [['research', 'purchase'], 'ui.track.buy'], [['combatMove'], 'ui.track.combatMove'], [['combat'], 'ui.track.combat'],
  [['nonCombatMove'], 'ui.track.nonCombatMove'], [['place'], 'ui.track.place'], [['gameOver'], 'ui.track.income'],
];
const phaseLabel = () => { const ph = PHASES.find(([x]) => x.includes(G.phase)); return ph ? t(ph[1]) : ''; };
function render() {
  useSides(G); // the sides of the game on screen (undo or a loaded save may differ from the last command's)
  const p = currentPower(G);
  $('who').innerHTML = `${chip(p)} <span>${esc(t('ui.round', { n: G.round }))}</span>`;
  $('track').innerHTML = PHASES.map(([ph, label]) => `<span class="${ph.includes(G.phase) ? 'on' : ''}">${esc(t(label))}</span>`).join('');
  $('money').textContent = money(G.ipc[p]);
  ($('undo') as HTMLButtonElement).disabled = !history.length;
  const battles = new Set(G.phase === 'combat' ? G.battles.filter(b => b.step !== 'done').map(b => b.at) : []);
  view.render(G, { selected: ui.sel, dests: new Set(ui.targets.keys()), battles, info: ui.info, placeable: placeTargets() });
  renderPanel(p);
  renderInfo();
  const status = SCN.statusLine?.(G, q => nationalProduction(G, q));
  $('npc').innerHTML = TURN_ORDER.map(q => {
    const n = nationalProduction(G, q);
    return `<div class="row">${chip(q)}<span>${n} <span class="mut">${esc(t('ui.npcDetail', { start: G.startIncome[q], bank: G.ipc[q] }))}</span></span></div>`;
  }).join('') + (status ? `<p class="mut">${esc(tm(status))}</p>` : '');
  $('log').innerHTML = G.log.slice(-60).reverse().map(l => `<li><b style="color:${factionColor(l.power)}">${esc(t('faction.' + l.power + '.short'))}</b> ${esc(tm(l.msg))}</li>`).join('');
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
  if (!r) { ai.paused = true; toast(t('ui.aiStuck')); render(); return; }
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

/** envoys to the minor powers next to the faction's land, at the start of its turn */
function envoyHtml(p: Power): string {
  const d = SCN.diplomacy;
  if (!d || isAi(p) || G.owner[CAPITAL[p]] !== p) return '';
  const targets = envoyTargets(G, p);
  if (!targets.length) return '';
  let h = `<div class="alliance"><h3>${esc(t('ui.envoy.title'))}</h3><p class="mut">${esc(t('ui.envoy.help', { cost: money(d.dieCost) }))}</p>`;
  if (!envoyPhase(G)) return h + `<p class="mut">${esc(t(G.envoyDone ? 'ui.envoy.sent' : 'err.envoyWhen'))}</p></div>`;
  h += `<div class="row"><span>${esc(t('ui.envoy.dice'))}</span>${stepper('edice', 'x', ui.envoyDice, t('ui.envoy.dice'))}</div>`;
  for (const o of targets) h += `<div class="row"><span>${esc(t('ui.envoy.row', { minor: fname(o), favour: favourOf(G, o, p), of: favourNeeded(o), need: envoyNeed(o, p, G.tech[p]) }))}</span>
    <button data-a="envoy" data-k="${o}" ${ui.envoyDice * d.dieCost > G.ipc[p] ? 'disabled' : ''}>${esc(t('ui.envoy.send', { cost: money(ui.envoyDice * d.dieCost) }))}</button></div>`;
  return h + '</div>';
}
/** reforms (變法) the state may make at the start of its turn */
function reformHtml(p: Power): string {
  if (!SCN.reforms || isAi(p)) return '';
  const open = reformsOpen(G, p);
  if (!open.length) return '';
  let h = `<div class="alliance"><h3>${esc(t('ui.reform.title'))}</h3><p class="mut">${esc(t('ui.reform.help'))}</p>`;
  if (G.reformDone) return h + `<p class="mut">${esc(t('ui.reform.done'))}</p></div>`;
  if (!reformPhase(G)) return h + '</div>';
  for (const id of open) {
    const price = reformCost(id, p);
    h += `<div class="row"><span><b>${esc(techName(id))}</b> <span class="mut">${esc(t('tech.' + id + '.text'))}</span></span><button data-a="reform" data-k="${id}" ${price > G.ipc[p] ? 'disabled' : ''}>${esc(t('ui.reform.make', { cost: money(price) }))}</button></div>`;
  }
  return h + '</div>';
}
/** treaties with other great states (合縱連橫): offers to answer, the league to leave, or one to offer */
function treatyHtml(p: Power): string {
  const spec = SCN.treaties;
  if (!spec || isAi(p) || G.owner[CAPITAL[p]] !== p) return '';
  let h = `<div class="alliance"><h3>${esc(t('ui.treaty.title'))}</h3><p class="mut">${esc(t('ui.treaty.help', { max: spec.maxMembers }))}</p>`;
  if (!treatyPhase(G)) return h + '</div>';
  for (const from of offersTo(G, p)) h += `<div class="row"><span>${esc(t('ui.treaty.offerFrom', { who: fname(from) }))}</span>
    <span class="btns"><button class="go" data-a="tans" data-k="${from}|1">${esc(t('ui.treaty.accept'))}</button><button data-a="tans" data-k="${from}|0">${esc(t('ui.treaty.decline'))}</button></span></div>`;
  const mine = leagueOf(G, p).filter(q => q !== p);
  if (mine.length) {
    const price = leaveCost(G, p);
    h += `<p class="mut">${esc(t('ui.treaty.members', { list: listText(mine.map(fname)) }))} ${esc(price ? t('ui.treaty.early', { cost: money(price), round: (G.leagueSince?.[p] ?? 0) + spec.term }) : t('ui.treaty.free'))}</p>`;
    if (!Object.values(G.purchases).some(n => n)) h += `<div class="btns"><button class="danger" data-a="leaveLeague">${esc(t('ui.treaty.leave'))}</button></div>`;
  }
  const waiting = (G.offers ?? []).filter(o => o.from === p).map(o => fname(o.to));
  if (waiting.length) h += `<p class="mut">${esc(t('ui.treaty.waiting', { list: listText(waiting) }))}</p>`;
  if (G.offerDone) return h + `<p class="mut">${esc(t('ui.treaty.offered'))}</p></div>`;
  const targets = treatyTargets(G, p);
  if (targets.length) h += `<div class="btns">${targets.map(q => `<button data-a="offer" data-k="${q}">${esc(t('ui.treaty.offerTo', { who: fname(q) }))}</button>`).join('')}</div>`;
  return h + '</div>';
}
/** the button to break the faction's alliance, at the start of its turn */
function allianceHtml(p: Power): string {
  const a = allianceOf(G, p);
  if (!a || !canBreakAlliance(G) || isAi(p)) return '';
  const allies = listText(a.members.filter(q => q !== p && SIDE[q] === SIDE[p]).map(fname));
  const price = breakCost(G, p);
  return `<div class="alliance"><p class="mut">${esc(t('ui.alliance.note', { alliance: t('side.' + a.side), allies }))} ${esc(price ? t('ui.alliance.early', { cost: money(price), round: a.term }) : t('ui.alliance.free'))}</p>
    <div class="btns"><button class="danger" data-a="breakAlliance">${esc(t('ui.alliance.break', { alliance: t('side.' + a.side) }))}</button></div></div>`;
}
function stepper(action: string, key: string, n: number, label = '') {
  return `<span class="step"><button data-a="${action}" data-k="${key}" data-d="-1" aria-label="${esc(t('ui.fewer', { what: label }))}">−</button><b>${n}</b><button data-a="${action}" data-k="${key}" data-d="1" aria-label="${esc(t('ui.more', { what: label }))}">+</button></span>`;
}
function renderPanel(p: Power) {
  let h = '';
  const trayHtml = ui.sideRolls.length ? `<div class="tray" style="margin-top:8px">${ui.sideRolls.map(r => rollHtml(r, true)).join('')}</div>` : '';
  if (G.winner) {
    const sc = individualScores(G);
    h = `<h2>${esc(t('ui.victory', { side: t('side.' + G.winner.side) }))}</h2><p>${esc(tm(G.winner.reason))}</p><h3>${esc(t('ui.individualWinner'))}</h3>
      ${TURN_ORDER.filter(q => q === G.winner!.side || SIDE[q] === G.winner!.side).map(q => `<div class="row"><span>${esc(fname(q))}</span><b>${sc[q] >= 0 ? '+' : ''}${sc[q]}%</b></div>`).join('')}
      <div class="btns"><button class="go" data-a="new">${esc(t('ui.newGame'))}</button></div>`;
  } else if (G.phase === 'research' || G.phase === 'purchase') {
    const capLost = G.owner[CAPITAL[p]] !== p;
    const spent = (Object.entries(G.purchases) as [Buyable, number][]).reduce((a, [k, n]) => a + cost(k, G.tech[p]) * n, 0);
    h = `<h2>${esc(t('ui.buy.title'))}</h2>`;
    if (capLost) h += `<p>${esc(t('ui.buy.capitalLost'))}</p>`;
    else {
      h += reformHtml(p);
      if (G.phase === 'research' && !G.researchDone && TECH_TABLE.length) h += `<div class="row"><span>${esc(t('ui.buy.researchDice'))} <span class="mut">${esc(t('ui.buy.researchNote', { cost: RESEARCH_DIE_COST }))}</span></span>${stepper('rdice', 'x', ui.researchDice, t('ui.buy.researchDice'))}</div>
        <div class="btns"><button data-a="research">${esc(t('ui.buy.roll', { n: ui.researchDice, cost: money(ui.researchDice * RESEARCH_DIE_COST) }))}</button></div>`;
      if (G.tech[p].length) h += `<p class="mut">${esc(t('ui.weapons', { list: listText(G.tech[p].map(techName)) }))}</p>`;
      h += trayHtml;
      h += `<p class="mut" style="margin-top:8px">${t('ui.buy.spent', { spent, left: `<b>${money(G.ipc[p])}</b>` })}</p><div class="buygrid">${([...Object.keys(UNITS).filter(k => UNITS[k].buyable !== false), 'ic'] as Buyable[]).filter(k => k !== 'ic' || !G.options.noNewComplexes).map(k => {
        const u = k === 'ic' ? null : UNITS[k as UnitType];
        return `<div class="buy">${pieceIcon(k, p, 44)}<div><div class="nm">${esc(uname(k))}</div><div class="mut">${esc(money(cost(k, G.tech[p])))}${u ? ` · <span title="${esc(t('ui.adm'))}">${esc(t('ui.admShort', { a: u.attack, d: u.defense, m: u.move }))}</span>` : ''}</div></div>
          <div class="st">${stepper('buy', k, G.purchases[k] ?? 0, uname(k))}</div></div>`;
      }).join('')}</div>`;
    }
    h += `<div class="btns"><button class="go" data-a="end">${esc(t('ui.buy.done'))}</button></div>`;
    h += treatyHtml(p);
    h += envoyHtml(p);
    h += allianceHtml(p);
  } else if (G.phase === 'combatMove' || G.phase === 'nonCombatMove') {
    const combat = G.phase === 'combatMove';
    h = `<h2>${esc(t(combat ? 'ui.move.combat' : 'ui.move.nonCombat'))}</h2><p class="mut">${esc(t(combat ? 'ui.move.combatHelp' : 'ui.move.nonCombatHelp'))}</p>`;
    h += selectionHtml(p);
    if (!combat) {
      const stranded = G.units.filter(u => u.owner === p && isAir(u.type) && !(isTerritory(u.at) && friendlyTerritory(G, u.at, p) && !G.capturedThisTurn.includes(u.at)) && !(isZone(u.at) && u.type === 'ftr' && G.units.some(c => c.at === u.at && c.type === 'cv' && SIDE[c.owner] === SIDE[p])));
      if (stranded.length) h += `<p style="color:var(--red)">${t('ui.move.stranded', { n: stranded.length, where: esc(listText([...new Set(stranded.map(u => pname(u.at)))])) })}</p>`;
    }
    h += trayHtml;
    h += `<div class="btns"><button class="go" data-a="end">${esc(t(combat ? 'ui.move.doneCombat' : 'ui.move.doneNonCombat'))}</button></div>`;
  } else if (G.phase === 'combat') {
    const open = G.battles.filter(b => b.step !== 'done');
    h = `<h2>${esc(t('ui.combat.title'))}</h2>${G.battles.length ? '' : `<p>${esc(t('ui.combat.none'))}</p>`}${G.battles.map(b => `<div class="row"><span>${esc(t('ui.combat.kind.' + b.kind))}: <b>${esc(pname(b.at))}</b>${b.dependsOn ? ` <span class="mut">${esc(t('ui.combat.afterSea'))}</span>` : ''}</span>${b.step === 'done' ? `<span class="mut">${esc(t(b.result === 'attackerWins' ? 'ui.combat.won' : b.result === 'retreated' ? 'ui.combat.retreated' : 'ui.combat.lost'))}</span>` : `<button data-a="fight" data-k="${b.id}">${esc(t('ui.combat.fight'))}</button>`}</div>`).join('')}`;
    if (G.tech[p].includes('rockets') && !G.rocketUsed) {
      const opts: [string, string][] = [];
      for (const aa of G.units.filter(u => u.owner === p && u.type === 'aa')) for (const x of Object.keys(G.ic)) if (apply(G, { t: 'rocket', from: aa.at, target: x }).ok) opts.push([aa.at, x]);
      if (opts.length) h += `<h3 style="margin-top:10px">${esc(t('ui.combat.rocket'))}</h3><div class="btns">${opts.map(([f, x]) => `<button data-a="rocket" data-k="${f}|${x}">${esc(pname(f))} → ${esc(pname(x))}</button>`).join('')}</div>`;
    }
    h += trayHtml;
    h += `<div class="btns"><button class="go" data-a="end" ${open.length ? 'disabled' : ''}>${esc(t('ui.combat.done'))}</button></div>`;
  } else if (G.phase === 'place') {
    const left = (Object.entries(G.purchases) as [Buyable, number][]).filter(([, n]) => n > 0);
    h = `<h2>${esc(t('ui.place.title'))}</h2><p class="mut">${esc(t('ui.place.help'))}</p>`;
    h += left.length ? `<div class="btns">${left.map(([k, n]) => `<button data-a="ptype" data-k="${k}" class="${ui.placeType === k ? 'go' : ''}">${pieceIcon(k, p, 30, n)} ${esc(uname(k))}</button>`).join('')}</div>` : `<p>${esc(t('ui.place.nothing'))}</p>`;
    h += `<p class="mut">${esc(t('ui.place.collect', { cost: money(G.owner[CAPITAL[p]] === p ? nationalProduction(G, p) : 0) }))}${left.length ? ' ' + esc(t('ui.place.lost')) : ''}</p>`;
    h += `<div class="btns"><button class="go" data-a="end">${esc(t('ui.place.end'))}</button></div>`;
  }
  const decision = G.decision ? esc(tm(describeDecision(G.decision))) : '';
  const openBoard = G.decision ? `<button class="go" data-a="fight" data-k="${G.decision.battle}">${esc(t('ui.openBattle'))}</button>` : '';
  if (!G.winner && isAi(actor(G))) h = `<h2>${esc(fname(actor(G)))} <span class="mut">${esc(t('ui.computerTag'))}</span></h2>
    <p>${esc(t(ai.paused ? 'ui.ai.paused' : 'ui.ai.playing'))} <span class="mut">${esc(phaseLabel())}</span></p>
    <div class="btns"><button data-a="aipause">${esc(t(ai.paused ? 'ui.ai.resume' : 'ui.ai.pause'))}</button><button data-a="aispeed">${esc(t(ai.fast ? 'ui.ai.normal' : 'ui.ai.fast'))}</button></div>`;
  else if (!G.winner && isAi(currentPower(G))) h = `<h2>${esc(fname(currentPower(G)))} <span class="mut">${esc(t('ui.computerTag'))}</span></h2>
    <p><b>${decision}</b></p><div class="btns">${openBoard}</div>`;
  else if (G.decision && ui.battle === null) h = `<p><b>${decision}</b></p><div class="btns">${openBoard}</div>` + h;
  if (h !== lastPanel) { $('panel').innerHTML = h; lastPanel = h; }
}
function selectionHtml(p: Power): string {
  if (!ui.sel) return `<p class="mut">${esc(t('ui.sel.none'))}</p>`;
  const here = G.units.filter(u => u.at === ui.sel && u.owner === p);
  const free = here.filter(u => !u.onTransport && movable(u));
  const cargo = here.filter(u => u.onTransport);
  const types = [...new Set(free.map(u => u.type))];
  let h = `<h3>${esc(pname(ui.sel))}</h3><div class="ulist">`;
  for (const ty of types) {
    const n = free.filter(u => u.type === ty).length;
    h += `<div class="row">${pieceIcon(ty, p, 34)}<span class="grow">${esc(uname(ty))} <span class="mut">${esc(t('ui.sel.ready', { n }))}</span></span>${ui.cargo ? '' : stepper('cnt', ty, ui.counts[ty] ?? 0, uname(ty))}</div>`;
  }
  h += '</div>';
  if (cargo.length) h += `<div class="row"><span>${esc(t('ui.sel.aboard', { list: listText(cargo.map(u => uname1(u.type))) }))}</span><button data-a="cargo">${esc(t(ui.cargo ? 'ui.sel.selected' : 'ui.sel.unload'))}</button></div>`;
  if (types.includes('bmb') && G.phase === 'combatMove' && (ui.counts.bmb ?? 0) > 0 && Object.keys(ui.counts).every(k => k === 'bmb' || !ui.counts[k as UnitType]))
    h += `<label class="opt"><input type="checkbox" data-a="sbr" ${ui.sbr ? 'checked' : ''}> ${esc(t('ui.sel.sbr'))}</label>`;
  h += `<p class="mut">${esc(ui.targets.size ? t('ui.sel.dests', { n: ui.targets.size }) : Object.values(ui.counts).some(Boolean) || ui.cargo ? t('ui.sel.noDest') : t('ui.sel.howMany'))}</p>`;
  return h;
}
function renderInfo() {
  const id = ui.info;
  if (!id) { $('info').innerHTML = `<h3>${esc(t('ui.info.title'))}</h3><p class="mut">${esc(t('ui.info.help'))}</p>`; return; }
  const ter = TERRITORY[id], owner = isTerritory(id) ? G.owner[id] : null;
  const by = new Map<string, number>();
  for (const u of G.units.filter(u => u.at === id)) by.set(u.owner + ':' + u.type + (u.onTransport ? ':c' : ''), (by.get(u.owner + ':' + u.type + (u.onTransport ? ':c' : '')) ?? 0) + 1);
  const nb = isZone(id) ? [...seaNeighbors(id), ...coastOf(id)] : [...landNeighbors(id), ...coastOf(id)];
  const about = isZone(id) ? t('ui.info.sea')
    : owner ? t('ui.info.owned', { who: fname(owner), n: ter.ipc }) + (G.ic[id] ? ' · ' + t(G.ic[id] === 'orig' ? 'ui.info.icOrig' : 'ui.info.icNew') : '')
    : t(G.violated[id] ? 'ui.info.neutralViolated' : 'ui.info.neutral');
  // 州, terrain and named places, on maps that have them
  const land = ter && (ter.region || ter.terrain) ? t('ui.info.land', { region: ter.region ? tm(regionMsg(ter.region)) : '', terrain: t('terrain.' + (ter.terrain ?? 'plain')) }) : '';
  const points = ter?.points?.length ? listText(ter.points.map(pt => t('ui.point.' + pt.kind, { name: pname(pt.id) }))) : '';
  const wmax = isTerritory(id) ? wallStrength(id) : 0;
  const walls = wmax ? t('ui.info.walls', { n: wallsLeft(G, id), max: wmax }) + (isCutOff(G, id) ? ' · ' + t('ui.info.cutOff') : '') : '';
  const gens = G.units.filter(u => u.at === id && u.name).map(u => {
    const trait = traitOf(u), args = { name: t('general.' + u.name), who: fname(u.owner), n: leadership(u) };
    return trait ? t('ui.info.generalTrait', { ...args, trait: t('trait.' + trait) }) : t('ui.info.general', args);
  });
  // a stretch of river that watches a crossing, and whose warships close it
  const crossings = isZone(id) ? Object.entries(SCN.blockades ?? {}).filter(([, z]) => z === id).map(([pt]) => pname(pt)) : [];
  const holders = [...new Set(G.units.filter(u => u.at === id && isWarship(u.type)).map(u => u.owner))];
  const river = crossings.length ? holders.length ? t('ui.info.blockadeBy', { who: listText(holders.map(fname)), list: listText(crossings) }) : t('ui.info.blockade', { list: listText(crossings) }) : '';
  // a minor power's favour with each faction
  const minor = owner && SCN.diplomacy?.minors[owner] ? owner : null;
  const favour = minor ? listText(TURN_ORDER.filter(q => G.favour?.[minor]?.[q] !== undefined).map(q => favourOf(G, minor, q) === REFUSED
    ? t('ui.info.refused', { who: fname(q) }) : t('ui.info.favourOne', { who: fname(q), n: favourOf(G, minor, q), of: favourNeeded(minor) }))) : '';
  $('info').innerHTML = `<h3>${esc(pname(id))}</h3>${favour ? `<p class="mut">${esc(t('ui.info.favour', { list: favour }))}</p>` : ''}
    <p class="mut">${esc(about)}</p>${land ? `<p class="mut">${esc(land)}</p>` : ''}${river ? `<p>${esc(river)}</p>` : ''}${points ? `<p class="mut">${esc(points)}</p>` : ''}${walls ? `<p>${esc(walls)}</p>` : ''}
    ${gens.length ? `<p>${esc(listText(gens))}</p>` : ''}
    <div class="ulist">${[...by.entries()].map(([k, n]) => { const [o, ty, c] = k.split(':'); return `<div class="row">${pieceIcon(ty as UnitType, o as Power, 30, n)}<span class="grow">${esc(t(c ? 'ui.info.pieceAboard' : 'ui.info.piece', { who: fname(o), unit: uname1(ty), n }))}</span></div>`; }).join('') || `<p class="mut">${esc(t('ui.info.empty'))}</p>`}</div>
    <p class="mut">${esc(t('ui.info.next', { list: listText(nb.map(pname)) }))}</p>`;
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
    case 'edice': ui.envoyDice = Math.max(1, Math.min(Math.floor(G.ipc[p] / (SCN.diplomacy?.dieCost ?? 1)) || 1, ui.envoyDice + d)); render(); break;
    case 'envoy': exec({ t: 'envoy', minor: k, dice: ui.envoyDice }); break;
    case 'offer': exec({ t: 'offerTreaty', to: k }); break;
    case 'reform': exec({ t: 'reform', id: k }); break;
    case 'tans': { const [from, yes] = k.split('|'); exec({ t: 'answerTreaty', from, accept: yes === '1' }); break; }
    case 'leaveLeague': if (confirm(t('ui.treaty.confirm', { cost: money(leaveCost(G, p)) }))) exec({ t: 'leaveLeague' }); break;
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
    case 'breakAlliance': {
      const a = allianceOf(G, p);
      if (a && confirm(t('ui.alliance.confirm', { alliance: t('side.' + a.side), cost: money(breakCost(G, p)) }))) exec({ t: 'breakAlliance' });
      break;
    }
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
  ui.bui.computer = isAi(who) ? t(G.decision ? 'ui.ai.deciding' : 'ui.ai.rolling', { who: fname(who) }) : undefined;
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
  if (isAi(p)) { toast(t('ui.turn.ai', { who: fname(p) })); return; }
  if (TURN_ORDER.filter(q => !isAi(q)).length < 2) { focusPower(p); toast(t('ui.turn.yours', { who: fname(p), n: G.round })); return; }
  $('dlg').classList.remove('wide');
  $('dlg').innerHTML = `<h2 style="color:${factionColor(p)}">${esc(fname(p))}</h2><p>${esc(t('ui.turn.pass', { who: fname(p), n: G.round }))}</p>
    <p class="mut">${esc(t('ui.turn.summary', { bank: money(G.ipc[p]), n: nationalProduction(G, p) }))}${G.tech[p].length ? ' · ' + esc(t('ui.weapons', { list: listText(G.tech[p].map(techName)) })) : ''}</p>
    <div class="btns"><button class="go" id="go">${esc(t('ui.turn.start'))}</button></div>`;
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
const backBtn = () => started ? `<button data-m="close">${esc(t('ui.backToBoard'))}</button>` : `<button data-m="new">${esc(t('ui.back'))}</button>`;
function autosaved(): GameState | null {
  try {
    const g = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as GameState | null;
    return g && g.version === 1 && !g.winner && SCENARIOS[g.scenario] ? g : null;
  } catch { return null; }
}
/** "Round 3, 魏 to play" for any game, in any scenario */
function gameWhere(g: GameState): string {
  const p = SCENARIOS[g.scenario].factions[g.turn].id;
  return t('ui.roundToPlay', { n: g.round, who: t('faction.' + p) });
}
const langButtons = () => `<span class="seg">${LANGS.map(l => `<button data-m="lang" data-l="${l}" class="${l === getLang() ? 'on' : ''}" lang="${l}">${LANG_NAME[l]}</button>`).join('')}</span>`;
function showMenu(tab: MenuTab = started ? 'home' : 'new') {
  if (tab === 'home') {
    openDlg(`<h2>${esc(t('ui.game'))}</h2><p class="mut">${esc(t('ui.menu.where', { era: t('era.' + G.scenario + '.name'), where: gameWhere(G) }))}</p>
      <div class="menu">
        <button class="go" data-m="close">${esc(t('ui.backToBoard'))}</button>
        <button data-m="save">${esc(t('ui.menu.save'))}</button>
        <button data-m="load">${esc(t('ui.menu.load'))}</button>
        <button data-m="new">${esc(t('ui.menu.new'))}</button>
        <button data-m="rules">${esc(t('ui.rules'))}</button>
        <button data-m="sound">${esc(t(soundOn() ? 'ui.menu.soundOn' : 'ui.menu.soundOff'))}</button>
      </div>
      <div class="row" style="margin-top:12px"><span>${esc(t('ui.language'))}</span>${langButtons()}</div>`, true);
  } else if (tab === 'new') newGameDlg();
  else if (tab === 'save') {
    const slots = listSlots();
    openDlg(`<h2>${esc(t('ui.save.title'))}</h2>
      <label class="field">${esc(t('ui.save.name'))}<input id="saveName" maxlength="60" value="${esc(gameWhere(G))}"></label>
      <div class="btns"><button class="go" data-m="doSave">${esc(t('ui.save.browser'))}</button><button data-m="download">${esc(t('ui.save.download'))}</button></div>
      <p class="mut">${t('ui.save.help')}</p>
      ${slots.length ? `<h3>${esc(t('ui.save.inBrowser'))}</h3>${slotList(slots, false)}` : ''}
      <div class="btns">${started ? `<button data-m="home">${esc(t('ui.back'))}</button>` : backBtn()}</div>`, true);
  } else {
    const slots = listSlots(), auto = autosaved();
    openDlg(`<h2>${esc(t('ui.load.title'))}</h2>
      ${auto ? `<div class="slot"><span><b>${esc(t('ui.load.last'))}</b><br><span class="mut">${esc(t('era.' + auto.scenario + '.name'))} · ${esc(gameWhere(auto))}</span></span><button class="go" data-m="continue">${esc(t('ui.continue'))}</button></div>` : ''}
      ${slots.length ? slotList(slots, true) : `<p class="mut">${esc(t('ui.load.none'))}</p>`}
      <div class="btns"><label class="filebtn">${esc(t('ui.load.file'))}<input type="file" id="openFile" accept=".json,application/json"></label>${started ? `<button data-m="home">${esc(t('ui.back'))}</button>` : backBtn()}</div>`, true);
    ($('openFile') as HTMLInputElement).onchange = async e => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      const r = await readSaveFile(f);
      if ('error' in r) toast(tm(r.error)); else loadGame(r);
    };
  }
}
function slotList(slots: ReturnType<typeof listSlots>, load: boolean) {
  return `<div class="slots">${slots.map(sl => `<div class="slot"><span><b>${esc(sl.name)}</b><br><span class="mut">${esc(when(sl.savedAt, getLang()))} · ${esc(t('era.' + sl.file.game.scenario + '.name'))} · ${esc(gameWhere(sl.file.game))}${sl.file.game.winner ? ' · ' + esc(t('ui.load.finished')) : ''}</span></span>
    <span class="btns">${load ? `<button class="go" data-m="loadSlot" data-id="${sl.id}">${esc(t('ui.load.load'))}</button>` : ''}<button data-m="delSlot" data-id="${sl.id}" aria-label="${esc(t('ui.load.deleteNamed', { name: sl.name }))}">${esc(t('ui.load.delete'))}</button></span></div>`).join('')}</div>`;
}
function loadGame(f: SaveFile) {
  G = f.game; useScenario(G.scenario); applyScenario(); ctrl = { ...f.players };
  history = []; ai.paused = false; ai.queue = []; started = true;
  ui.battle = null; $('battleOv').hidden = true;
  $('dlgOv').hidden = true; save(); resetSelection(); render(); focusPower(currentPower(G));
  toast(t('ui.load.loaded', { name: f.name }));
  if (G.decision && !isAi(G.decision.by)) openBattle(G.decision.battle);
}
$('dlg').addEventListener('click', e => {
  const b = (e.target as Element).closest('[data-m]') as HTMLElement | null;
  if (!b) return;
  if (b.tagName === 'A') e.preventDefault();
  switch (b.dataset.m) {
    case 'close': closeDlg(); break;
    case 'era': newGameDlg(b.dataset.era); break;
    case 'home': showMenu('home'); break;
    case 'new': showMenu('new'); break;
    case 'save': showMenu('save'); break;
    case 'load': showMenu('load'); break;
    case 'rules': showRules(); break;
    case 'sound': setSound(!soundOn()); showMenu('home'); break;
    case 'lang': {
      changeLang(b.dataset.l as Lang);
      const open = document.getElementById('newGame') ? 'new' : 'home';
      if (open === 'new') newGameDlg(newEra); else showMenu('home');
      break;
    }
    case 'doSave': {
      const err = saveSlot(makeSave(G, ctrl, ($('saveName') as HTMLInputElement).value));
      if (err) toast(tm(err)); else { toast(t('ui.save.done')); showMenu('save'); }
      break;
    }
    case 'download': downloadSave(makeSave(G, ctrl, ($('saveName') as HTMLInputElement).value)); break;
    case 'continue': { const g = autosaved(); if (g) loadGame(makeSave(g, playersFor(g.scenario), t('ui.load.last'))); break; }
    case 'loadSlot': { const sl = listSlots().find(x => x.id === b.dataset.id); if (sl) loadGame(sl.file); break; }
    case 'delSlot': {
      const sl = listSlots().find(x => x.id === b.dataset.id);
      if (sl && confirm(t('ui.load.confirmDelete', { name: sl.name }))) { deleteSlot(sl.id); showMenu(document.getElementById('openFile') ? 'load' : 'save'); }
      break;
    }
  }
});
function showRules(section?: string) {
  openDlg(`<h2>${esc(t('ui.rules'))}</h2>${rulesHtml(section)}<div class="btns"><button class="go" data-m="${started ? 'close' : 'new'}">${esc(t(started ? 'ui.backToBoard' : 'ui.back'))}</button></div>`, true);
  $('dlg').querySelectorAll<HTMLButtonElement>('[data-r]').forEach(b => b.onclick = () => showRules(b.dataset.r));
  $('dlg').classList.add('wide');
}
let newEra = SCN.id;  // the era chosen in the new-game dialog
function newGameDlg(era = newEra) {
  newEra = era;
  const sc = SCENARIOS[era];
  const auto = autosaved();
  const players = playersFor(era);
  const o: Options = Object.fromEntries(sc.optionalRules.map(r => [r.id, r.default]));
  const opt = (id: string) => `<label class="opt"><input type="checkbox" data-o="${id}" ${o[id] ? 'checked' : ''}><span><b>${esc(t(`era.${era}.opt.${id}`))}</b><br><span class="mut">${esc(t(`era.${era}.opt.${id}.note`))}</span></span></label>`;
  openDlg(`<div class="row"><h2>${esc(t('app.title'))}</h2>${langButtons()}</div>
    ${SCENARIO_LIST.length < 2 ? `<h3 style="margin-top:12px">${esc(t('era.' + era + '.name'))} <span class="mut">${esc(t('era.' + era + '.years'))}</span></h3>` : `<h3 style="margin-top:12px">${esc(t('ui.new.era'))}</h3>
    <div class="eras">${SCENARIO_LIST.map(x => `<button data-m="era" data-era="${x.id}" class="era ${x.id === era ? 'on' : ''}"><b>${esc(t('era.' + x.id + '.name'))}</b><span class="mut">${esc(t('era.' + x.id + '.years'))}</span></button>`).join('')}</div>`}
    <p>${esc(t(`era.${era}.intro`))}</p>
    <p class="mut">${esc(t(`era.${era}.win`))} <a href="#" data-m="rules">${esc(t('ui.new.readRules'))}</a></p>
    ${!started && auto ? `<div class="slot"><span><b>${esc(t('ui.new.continue'))}</b><br><span class="mut">${esc(t('era.' + auto.scenario + '.name'))} · ${esc(gameWhere(auto))}</span></span><button class="go" data-m="continue">${esc(t('ui.continue'))}</button></div>` : ''}
    <h3 style="margin-top:12px">${esc(t('ui.new.players'))}</h3>
    <div class="players">${sc.factions.map(f => `<div class="row">${chip(f.id)}
      <span class="seg"><button data-p="${f.id}" data-c="human" class="${players[f.id] === 'human' ? 'on' : ''}">${esc(t('ui.new.person'))}</button><button data-p="${f.id}" data-c="ai" class="${players[f.id] === 'ai' ? 'on' : ''}">${esc(t('ui.new.computer'))}</button></span></div>`).join('')}</div>
    ${sc.optionalRules.length ? `<h3 style="margin-top:12px">${esc(t('ui.new.options'))}</h3>${sc.optionalRules.map(r => opt(r.id)).join('')}` : ''}
    <div class="btns"><button class="${started ? '' : 'go'}" id="newGame">${esc(t(started ? 'ui.new.startNew' : 'ui.newGame'))}</button><button data-m="load">${esc(t('ui.menu.load'))}</button>${started ? `<button data-m="home">${esc(t('ui.back'))}</button>` : ''}</div>
    ${started ? `<p class="mut">${esc(t('ui.new.replaces'))}</p>` : ''}`, started);
  $('dlg').querySelectorAll<HTMLButtonElement>('button[data-p]').forEach(b => b.onclick = () => {
    players[b.dataset.p as Power] = b.dataset.c as 'human' | 'ai';
    b.parentElement!.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  });
  $('dlg').querySelectorAll<HTMLInputElement>('input[data-o]').forEach(i => i.onchange = () => { o[i.dataset.o!] = i.checked; });
  $('newGame').onclick = () => {
    G = createGame(undefined, o, era); applyScenario();
    ctrl = players;
    try { localStorage.setItem(CTRL_KEY + ':' + era, JSON.stringify(players)); } catch { /* storage may be unavailable */ }
    history = []; ai.paused = false; ai.queue = []; started = true;
    ui.battle = null; $('battleOv').hidden = true;
    save(); $('dlgOv').hidden = true; newTurn(); render();
  };
}
// ---------- start ----------
G = createGame(undefined, {}, SCN.id); applyScenario();
requestAnimationFrame(() => { view.setZoom(1.0, [.5, .35]); render(); showMenu(); });
void enemiesAt; void isLand; void isSea; void MAP;
