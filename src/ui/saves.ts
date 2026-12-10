// Saved games: named slots in this browser, and save files to download and open on any device.
import type { GameState, Power } from '../engine/types';
import { POWER_NAME, TURN_ORDER } from '../engine/rules';

export type Players = Record<Power, 'human' | 'ai'>;
export interface SaveFile { app: 'theatre-of-war-china'; format: 1; savedAt: string; name: string; players: Players; game: GameState }
export interface Slot { id: string; name: string; savedAt: string; round: number; power: Power; file: SaveFile }

const SLOTS_KEY = 'tow-saves-v1';
const MAX_SLOTS = 12;

export function makeSave(game: GameState, players: Players, name?: string): SaveFile {
  const p = TURN_ORDER[game.turn];
  return { app: 'theatre-of-war-china', format: 1, savedAt: new Date().toISOString(), name: name?.trim() || `Round ${game.round}, ${POWER_NAME[p]}`, players: { ...players }, game };
}

/** checks that a parsed file really is a game this version can load; returns a reason when it is not */
export function checkSave(x: unknown): SaveFile | string {
  const f = x as Partial<SaveFile>;
  if (!f || typeof f !== 'object' || f.app !== 'theatre-of-war-china') return 'This is not a Theatre of War - China save file.';
  if (f.format !== 1) return 'This save file comes from a newer version of the game.';
  const g = f.game as Partial<GameState> | undefined;
  if (!g || g.version !== 1 || !Array.isArray(g.units) || typeof g.owner !== 'object' || typeof g.turn !== 'number' || typeof g.round !== 'number' || !g.phase)
    return 'The save file is damaged.';
  const players = { ...{ SU: 'human', GE: 'human', UK: 'human', JP: 'human', US: 'human' }, ...(f.players ?? {}) } as Players;
  return { ...(f as SaveFile), players };
}

export function listSlots(): Slot[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SLOTS_KEY) ?? '[]') as Slot[];
    return Array.isArray(raw) ? raw.filter(s => typeof checkSave(s.file) !== 'string') : [];
  } catch { return []; }
}
function writeSlots(slots: Slot[]): string | null {
  try { localStorage.setItem(SLOTS_KEY, JSON.stringify(slots)); return null; }
  catch { return 'The browser has no room left to save. Delete an old save, or download this one as a file.'; }
}
/** stores a save in this browser; returns an error message or null */
export function saveSlot(file: SaveFile): string | null {
  const slots = listSlots();
  const g = file.game;
  slots.unshift({ id: `${Date.now()}`, name: file.name, savedAt: file.savedAt, round: g.round, power: TURN_ORDER[g.turn], file });
  return writeSlots(slots.slice(0, MAX_SLOTS));
}
export function deleteSlot(id: string) { writeSlots(listSlots().filter(s => s.id !== id)); }

export function downloadSave(file: SaveFile) {
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `theatre-of-war-china-${file.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function readSaveFile(file: File): Promise<SaveFile | string> {
  return file.text().then(t => { try { return checkSave(JSON.parse(t)); } catch { return 'That file could not be read as a save file.'; } }, () => 'That file could not be opened.');
}

export function when(iso: string): string {
  const d = new Date(iso);
  return isNaN(+d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
