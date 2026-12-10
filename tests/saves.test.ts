import { describe, expect, it } from 'vitest';
import { checkSave, makeSave } from '../src/ui/saves';
import { createGame } from '../src/engine/setup';

describe('save files', () => {
  const players = { SU: 'human', GE: 'ai', UK: 'human', JP: 'ai', US: 'human' } as const;
  it('a saved game survives a round trip through JSON', () => {
    const f = makeSave(createGame(5), { ...players }, '  My game ');
    expect(f.name).toBe('My game');
    const back = checkSave(JSON.parse(JSON.stringify(f)));
    expect(typeof back).not.toBe('string');
    expect((back as typeof f).game.units.length).toBe(f.game.units.length);
    expect((back as typeof f).players.GE).toBe('ai');
  });
  it('rejects files that are not saves, newer formats and damaged games', () => {
    expect(checkSave({ hello: 1 })).toMatch(/not a Theatre of War - China/);
    expect(checkSave({ ...makeSave(createGame(1), { ...players }), format: 2 })).toMatch(/newer version/);
    const bad = makeSave(createGame(1), { ...players }) as unknown as { game: { units: unknown } };
    bad.game.units = 'x';
    expect(checkSave(bad)).toMatch(/damaged/);
  });
});
