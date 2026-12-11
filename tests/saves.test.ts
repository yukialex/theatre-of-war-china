import { describe, expect, it } from 'vitest';
import { checkSave, makeSave } from '../src/ui/saves';
import { createGame } from '../src/engine/setup';
import { tm } from '../src/i18n/i18n';

const why = (x: ReturnType<typeof checkSave>) => 'error' in x ? tm(x.error, 'en') : '';

describe('save files', () => {
  const players = { SU: 'human', GE: 'ai', UK: 'human', JP: 'ai', US: 'human' } as const;
  it('a saved game survives a round trip through JSON', () => {
    const f = makeSave(createGame(5, {}, 'world1942'), { ...players }, '  My game ');
    expect(f.name).toBe('My game');
    const back = checkSave(JSON.parse(JSON.stringify(f)));
    expect('error' in back).toBe(false);
    expect((back as typeof f).game.units.length).toBe(f.game.units.length);
    expect((back as typeof f).players.GE).toBe('ai');
  });
  it('rejects files that are not saves, newer formats and damaged games', () => {
    expect(why(checkSave({ hello: 1 }))).toMatch(/not a Theatre of War - China/);
    expect(why(checkSave({ ...makeSave(createGame(1, {}, 'world1942'), { ...players }), format: 2 }))).toMatch(/newer version/);
    const bad = makeSave(createGame(1, {}, 'world1942'), { ...players }) as unknown as { game: { units: unknown } };
    bad.game.units = 'x';
    expect(why(checkSave(bad))).toMatch(/damaged/);
    const unknownEra = makeSave(createGame(1, {}, 'world1942'), { ...players }) as unknown as { game: { scenario: string } };
    unknownEra.game.scenario = 'nowhere';
    expect(why(checkSave(unknownEra))).toMatch(/era/);
  });
});
