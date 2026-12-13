import fs from 'node:fs';
import path from 'node:path';

const rawJsonPath = process.argv[2];
const rawCsvPath = process.argv[3];
const projectRoot = path.resolve(import.meta.dirname, '..');

if (!rawJsonPath || !rawCsvPath) {
  console.error('Usage: node scripts/build-dataset.mjs <the-office.json> <theoffice.csv>');
  process.exit(1);
}

const rawEpisodes = JSON.parse(fs.readFileSync(rawJsonPath, 'utf8'));
const rawCsv = fs.readFileSync(rawCsvPath, 'utf8');

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function cleanSpoken(line) {
  return String(line || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SPEAKER_FIXES = {
  abe: 'Gabe',
  D: 'Dwight',
  Meridith: 'Meredith',
  song: 'Song',
  'Warehouse guy': 'Warehouse Guy',
  'Old lady': 'Old Lady',
  'Man on phone': 'Man on Phone',
  'Vance Refrigeration guy': 'Vance Refrigeration Guy',
  'CPR trainer': 'CPR Trainer',
  'Guy at bar': 'Guy At Bar',
  'Female intern': 'Female Intern',
  'Gym instructor': 'Gym Instructor',
};

function normalizeSpeaker(raw) {
  const cleaned =
    String(raw || 'Unknown')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim() || 'Unknown';
  return SPEAKER_FIXES[cleaned] || cleaned;
}

// Extract episode metadata from schrute CSV grouped by season in episode order
const csvRows = rawCsv.trim().split(/\r?\n/);
const csvMetaBySeason = new Map();
for (let i = 1; i < csvRows.length; i++) {
  const row = parseCSVLine(csvRows[i]);
  if (row.length < 12) continue;
  const season = Number(row[1]);
  const csvEpNum = Number(row[2]);
  if (!csvMetaBySeason.has(season)) csvMetaBySeason.set(season, []);
  const seasonList = csvMetaBySeason.get(season);
  if (!seasonList.some((entry) => entry.csvEpNum === csvEpNum)) {
    seasonList.push({
      csvEpNum,
      director: (row[4] || '').split(';').map((s) => s.trim()).filter(Boolean).join(', '),
      writers: (row[5] || '').split(';').map((s) => s.trim()).filter(Boolean),
      imdbRating: row[9] && row[9] !== 'NA' ? Number(row[9]) : null,
      airDate: row[11] && row[11] !== 'NA' ? row[11].trim() : '',
    });
  }
}

const genericFiller =
  /^(yeah|yes|no|nope|okay|ok|oh|uh|um|what|who|why|hey|hi|hello|bye|thank you|thanks|sure|right|well|hmm|huh|really|good|great|nice|wait|stop|go|come on)[.!?,;\s]*$/i;

const episodesMeta = [];
const seasonFiles = new Map();
const characterCounts = new Map();
const rawCandidates = [];

const seasonCounters = new Map();

for (const ep of rawEpisodes) {
  const season = Number(ep.season);
  const episode = Number(ep.episode);
  const idxInSeason = seasonCounters.get(season) ?? 0;
  seasonCounters.set(season, idxInSeason + 1);

  const csvSeasonList = csvMetaBySeason.get(season) ?? [];
  const meta = csvSeasonList[idxInSeason] ?? {
    director: '',
    writers: [],
    imdbRating: null,
    airDate: '',
  };

  const lines = [];
  (ep.scenes || []).forEach((scene, sceneIdx) => {
    scene.forEach((entry) => {
      const text = cleanSpoken(entry.line);
      const speaker = normalizeSpeaker(entry.character);
      if (text.length > 0) {
        lines.push([speaker, text, sceneIdx]);
        if (speaker !== 'Unknown') {
          characterCounts.set(speaker, (characterCounts.get(speaker) || 0) + 1);
        }
      }
    });
  });

  if (!seasonFiles.has(season)) {
    seasonFiles.set(season, {});
  }
  seasonFiles.get(season)[String(episode)] = lines;

  episodesMeta.push({
    season,
    episode,
    title: String(ep.title).trim(),
    director: meta.director,
    writers: meta.writers,
    airDate: meta.airDate,
    imdbRating: meta.imdbRating,
    lineCount: lines.length,
  });

  // Candidate starting lines:
  // Always ensure >= 5 lines before and >= 5 lines after so the player can
  // freely add up to 5 previous or 5 next lines in any combination.
  for (let i = 5; i < lines.length - 5; i++) {
    const [, text, sceneIdx] = lines[i];
    const words = text.split(/\s+/);
    const sameSceneNeighbors =
      (lines[i - 1][2] === sceneIdx ? 1 : 0) +
      (lines[i + 1][2] === sceneIdx ? 1 : 0);

    if (
      text.length >= 35 &&
      text.length <= 220 &&
      words.length >= 7 &&
      sameSceneNeighbors >= 2 &&
      !genericFiller.test(text)
    ) {
      // Pack (season, episode, lineIndex): season*1_000_000 + episode*10_000 + lineIndex
      if (i >= 10000) {
        throw new Error(`Line index ${i} exceeds 9999 packing limit`);
      }
      rawCandidates.push({
        season,
        episode,
        lineIndex: i,
        packed: season * 1_000_000 + episode * 10_000 + i,
      });
    }
  }
}

// Deterministic mulberry32 PRNG for reproducible daily schedule across builds
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20050324); // The Office US premiere date: 2005-03-24!
const shuffled = [...rawCandidates];
for (let i = shuffled.length - 1; i > 0; i--) {
  const j = Math.floor(rng() * (i + 1));
  [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
}

// Spread out consecutive days so the same episode doesn't repeat in a 10-day window
// and the same season doesn't appear 3 days in a row.
for (let i = 1; i < shuffled.length; i++) {
  const recentEpisodes = new Set();
  for (let back = Math.max(0, i - 10); back < i; back++) {
    recentEpisodes.add(`${shuffled[back].season}-${shuffled[back].episode}`);
  }
  const prevTwoSameSeason =
    i >= 2 &&
    shuffled[i - 1].season === shuffled[i - 2].season
      ? shuffled[i - 1].season
      : null;

  const conflict = (item) =>
    recentEpisodes.has(`${item.season}-${item.episode}`) ||
    (prevTwoSameSeason !== null && item.season === prevTwoSameSeason);

  if (conflict(shuffled[i])) {
    for (let swapIdx = i + 1; swapIdx < Math.min(shuffled.length, i + 60); swapIdx++) {
      if (!conflict(shuffled[swapIdx])) {
        [shuffled[i], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[i]];
        break;
      }
    }
  }
}

const srcDataDir = path.join(projectRoot, 'src', 'data');
const publicDataDir = path.join(projectRoot, 'public', 'data');
fs.mkdirSync(srcDataDir, { recursive: true });
fs.mkdirSync(publicDataDir, { recursive: true });

const characters = [...characterCounts.entries()]
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .map(([name]) => name);

fs.writeFileSync(
  path.join(srcDataDir, 'episodes.json'),
  JSON.stringify(episodesMeta, null, 2) + '\n',
);

fs.writeFileSync(
  path.join(srcDataDir, 'characters.json'),
  JSON.stringify(characters, null, 2) + '\n',
);

for (const [season, epMap] of seasonFiles.entries()) {
  fs.writeFileSync(
    path.join(publicDataDir, `season-${season}.json`),
    JSON.stringify(epMap),
  );
}

fs.writeFileSync(
  path.join(publicDataDir, 'puzzles.json'),
  JSON.stringify(shuffled.map((c) => c.packed)),
);

console.log(
  `Built ${episodesMeta.length} episodes across ${seasonFiles.size} seasons with ${shuffled.length} daily puzzle candidates.`,
);
