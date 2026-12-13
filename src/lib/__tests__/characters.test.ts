import { describe, expect, it } from 'vitest';
import {
  ALL_CHARACTERS,
  filterCharacterSuggestions,
  isCharacterGuessCorrect,
  resolveCharacterName,
} from '../characters';

describe('characters catalog & autocomplete', () => {
  it('loads all series characters sorted by prominence', () => {
    expect(ALL_CHARACTERS.length).toBeGreaterThan(600);
    expect(ALL_CHARACTERS.slice(0, 5)).toEqual([
      'Michael',
      'Dwight',
      'Jim',
      'Pam',
      'Andy',
    ]);
  });

  it('filters suggestions by prefix, substring, and full-name aliases', () => {
    const mMatches = filterCharacterSuggestions('Mich');
    expect(mMatches[0]?.name).toBe('Michael');
    expect(mMatches[0]?.subtitle).toBe('Michael Scott');

    const schruteMatches = filterCharacterSuggestions('Schrute');
    expect(schruteMatches.map((m) => m.name)).toContain('Dwight');
    expect(schruteMatches.map((m) => m.name)).toContain('Mose');

    const wallaceMatches = filterCharacterSuggestions('wallace');
    expect(wallaceMatches[0]?.name).toBe('David Wallace');
  });

  it('resolves canonical names case-insensitively and via full-name aliases', () => {
    expect(resolveCharacterName('michael')).toBe('Michael');
    expect(resolveCharacterName('Michael Scott')).toBe('Michael');
    expect(resolveCharacterName('dwight schrute')).toBe('Dwight');
    expect(resolveCharacterName('david wallace')).toBe('David Wallace');
    expect(resolveCharacterName('Not A Real Character')).toBeNull();
  });

  it('handles script spelling equivalence groups fairly', () => {
    expect(isCharacterGuessCorrect('AJ', 'A.J.')).toBe(true);
    expect(isCharacterGuessCorrect('Walt Jr.', 'Walter Jr')).toBe(true);
    expect(isCharacterGuessCorrect('Dwight', 'Jim')).toBe(false);
  });
});
