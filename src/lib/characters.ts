import charactersData from '../data/characters.json';

export const ALL_CHARACTERS: string[] = charactersData as string[];

/**
 * Full-name and well-known nickname aliases for characters whose canonical
 * transcript label in the dataset uses their first name or short form.
 */
export const CHARACTER_ALIASES: Record<string, string[]> = {
  Michael: ['Michael Scott', 'Michael Gary Scott', 'Prison Mike', 'Michael Scarn'],
  Dwight: ['Dwight Schrute', 'Dwight Kurt Schrute'],
  Jim: ['Jim Halpert', 'James Halpert'],
  Pam: ['Pam Beesly', 'Pam Halpert'],
  Andy: ['Andy Bernard', 'Andrew Bernard', 'Nard Dog'],
  Angela: ['Angela Martin', 'Angela Lipton', 'Angela Schrute'],
  Kevin: ['Kevin Malone'],
  Erin: ['Erin Hannon', 'Kelly Erin Hannon'],
  Oscar: ['Oscar Martinez'],
  Darryl: ['Darryl Philbin'],
  Ryan: ['Ryan Howard'],
  Phyllis: ['Phyllis Vance', 'Phyllis Lapin'],
  Kelly: ['Kelly Kapoor'],
  Jan: ['Jan Levinson', 'Jan Levinson-Gould'],
  Toby: ['Toby Flenderson'],
  Stanley: ['Stanley Hudson'],
  Meredith: ['Meredith Palmer'],
  Holly: ['Holly Flax'],
  Nellie: ['Nellie Bertram'],
  Gabe: ['Gabe Lewis', 'Gabriel Lewis'],
  Creed: ['Creed Bratton'],
  Karen: ['Karen Filippelli'],
  Clark: ['Clark Green'],
  Deangelo: ['Deangelo Vickers'],
  Roy: ['Roy Anderson'],
  Charles: ['Charles Miner'],
  Pete: ['Pete Miller', 'Plop'],
  Jo: ['Jo Bennett'],
  Carol: ['Carol Stills'],
  Helene: ['Helene Beesly'],
  Donna: ['Donna Newton'],
  Katy: ['Katy Moore'],
  Danny: ['Danny Cordray'],
  Josh: ['Josh Porter'],
  Nate: ['Nate Nickerson'],
  Cathy: ['Cathy Simms'],
  'The Senator': ['Robert Lipton', 'State Senator'],
  Hank: ['Hank Tate'],
  Mose: ['Mose Schrute'],
  'Bob Vance': ['Bob Vance, Vance Refrigeration'],
};

/**
 * Equivalence groups for minor spelling variations across different seasons' scripts.
 */
const EQUIVALENT_CHARACTER_GROUPS: string[][] = [
  ['AJ', 'A.J.'],
  ['Walter Jr', 'Walt Jr.'],
  ['Mee-Maw', 'MeeMaw', 'Mema'],
  ['Lonny', 'Lonnie'],
  ['Rolph', 'Rolf'],
  ['Glenn', 'Glen'],
  ['Isabelle', 'Isabel'],
  ['Kathy', 'Cathy'],
  ['Bob Vance', 'Bob Vance & Vance Refrigeration'],
];

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

export interface CharacterSuggestion {
  name: string;
  subtitle: string | null;
}

export function getCharacterSubtitle(name: string): string | null {
  const aliases = CHARACTER_ALIASES[name];
  return aliases && aliases.length > 0 ? aliases[0] : null;
}

export function filterCharacterSuggestions(
  query: string,
  limit: number = 80,
): CharacterSuggestion[] {
  const normalizedQuery = normalizeText(query);

  if (!normalizedQuery) {
    return ALL_CHARACTERS.slice(0, limit).map((name) => ({
      name,
      subtitle: getCharacterSubtitle(name),
    }));
  }

  const scored: Array<{ name: string; score: number; index: number }> = [];

  ALL_CHARACTERS.forEach((name, index) => {
    const lowerName = name.toLowerCase();
    const aliases = CHARACTER_ALIASES[name] ?? [];
    const lowerAliases = aliases.map((a) => a.toLowerCase());

    let score = -1;

    if (lowerName === normalizedQuery) {
      score = 0;
    } else if (lowerAliases.some((a) => a === normalizedQuery)) {
      score = 1;
    } else if (lowerName.startsWith(normalizedQuery)) {
      score = 2;
    } else if (lowerAliases.some((a) => a.startsWith(normalizedQuery))) {
      score = 3;
    } else if (
      lowerName.split(/[\s&-]+/).some((part) => part.startsWith(normalizedQuery))
    ) {
      score = 4;
    } else if (
      lowerAliases.some((a) =>
        a.split(/[\s&-]+/).some((part) => part.startsWith(normalizedQuery)),
      )
    ) {
      score = 5;
    } else if (lowerName.includes(normalizedQuery)) {
      score = 6;
    } else if (lowerAliases.some((a) => a.includes(normalizedQuery))) {
      score = 7;
    }

    if (score >= 0) {
      scored.push({ name, score, index });
    }
  });

  scored.sort((a, b) => a.score - b.score || a.index - b.index);

  return scored.slice(0, limit).map(({ name }) => ({
    name,
    subtitle: getCharacterSubtitle(name),
  }));
}

/**
 * Resolves user text input to a canonical series character name if it matches
 * a character name or known full-name alias (case-insensitively).
 */
export function resolveCharacterName(rawInput: string): string | null {
  const normalized = normalizeText(rawInput);
  if (!normalized) return null;

  const directMatch = ALL_CHARACTERS.find(
    (name) => normalizeText(name) === normalized,
  );
  if (directMatch) return directMatch;

  for (const [canonical, aliases] of Object.entries(CHARACTER_ALIASES)) {
    if (aliases.some((alias) => normalizeText(alias) === normalized)) {
      return canonical;
    }
  }

  return null;
}

export function isCharacterGuessCorrect(
  guessedCharacter: string,
  actualSpeaker: string,
): boolean {
  const normGuess = normalizeText(guessedCharacter);
  const normActual = normalizeText(actualSpeaker);

  if (!normGuess || !normActual) return false;
  if (normGuess === normActual) return true;

  return EQUIVALENT_CHARACTER_GROUPS.some((group) => {
    const normalizedGroup = group.map(normalizeText);
    return (
      normalizedGroup.includes(normGuess) && normalizedGroup.includes(normActual)
    );
  });
}
