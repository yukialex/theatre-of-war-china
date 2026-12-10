// Saved games: named slots in this browser, and save files to download and open on any device.
import type { GameState, Power } from '../engine/types';
import { SCENARIOS } from '../scenarios';
import { m, type Msg, t } from '../i18n/i18n';

export type Players = Record<Power, 'human' | 'ai'>;
export interface SaveFile { app: 'theatre-of-war-china'; format: 1; savedAt: string; name: string; players: Players; game: GameState }
export interface Slot { id: string; name: string; savedAt: string; round: number; power: Power; file: SaveFile }

const SLOTS_KEY = 'tow-saves-v1';
const MAX_SLOTS = 12;

export function makeSave(game: GameState, players: Players, name?: string): SaveFile {
  const p = SCENARIOS[game.scenario].factions[game.turn].id;
  const fallback = t('ui.roundToPlay', { n: game.round, who: t('faction.' + p) });
  return { app: 'theatre-of-war-china', format: 1, savedAt: new Date().toISOString(), name: name?.trim() || fallback, players: { ...players }, game };
}

/** checks that a parsed file really is a game this version can load; returns the reason when it is not */
export function checkSave(x: unknown): SaveFile | { error: Msg } {
  const f = x as Partial<SaveFile>;
  if (!f || typeof f !== 'object' || f.app !== 'theatre-of-war-china') return { error: m('save.notOurs') };
  if (f.format !== 1) return { error: m('save.newer') };
  const g = f.game as Partial<GameState> | undefined;
  if (!g || g.version !== 1 || !Array.isArray(g.units) || typeof g.owner !== 'object' || typeof g.turn !== 'number' || typeof g.round !== 'number' || !g.phase)
    return { error: m('save.damaged') };
  const sc = g.scenario ? SCENARIOS[g.scenario] : undefined;
  if (!sc) return { error: m('save.unknownEra') };
  if (g.turn < 0 || g.turn >= sc.factions.length) return { error: m('save.damaged') };
  const players = { ...Object.fromEntries(sc.factions.map(fa => [fa.id, 'human'])), ...(f.players ?? {}) } as Players;
  return { ...(f as SaveFile), players };
}

export function listSlots(): Slot[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SLOTS_KEY) ?? '[]') as Slot[];
    return Array.isArray(raw) ? raw.filter(s => !('error' in checkSave(s.file))) : [];
  } catch { return []; }
}
function writeSlots(slots: Slot[]): Msg | null {
  try { localStorage.setItem(SLOTS_KEY, JSON.stringify(slots)); return null; }
  catch { return m('save.full'); }
}
/** stores a save in this browser; returns an error message or null */
export function saveSlot(file: SaveFile): Msg | null {
  const slots = listSlots();
  const g = file.game;
  slots.unshift({ id: `${Date.now()}`, name: file.name, savedAt: file.savedAt, round: g.round, power: SCENARIOS[g.scenario].factions[g.turn].id, file });
  return writeSlots(slots.slice(0, MAX_SLOTS));
}
export function deleteSlot(id: string) { writeSlots(listSlots().filter(s => s.id !== id)); }

export function downloadSave(file: SaveFile) {
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const slug = file.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  a.download = `theatre-of-war-china${slug ? '-' + slug : ''}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function readSaveFile(file: File): Promise<SaveFile | { error: Msg }> {
  return file.text().then(x => { try { return checkSave(JSON.parse(x)); } catch { return { error: m('save.unreadable') }; } }, () => ({ error: m('save.unopenable') }));
}

export function when(iso: string, lang?: string): string {
  const d = new Date(iso);
  return isNaN(+d) ? '' : d.toLocaleString(lang, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
