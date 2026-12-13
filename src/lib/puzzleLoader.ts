import episodesData from '../data/episodes.json';
import type { DailyPuzzle, EpisodeMeta, TranscriptLine } from '../types/game';
import { getDailyScheduleSlot } from './dateUtils';

export const ALL_EPISODES: EpisodeMeta[] = episodesData as EpisodeMeta[];

export const SEASONS: number[] = Array.from(
  new Set(ALL_EPISODES.map((ep) => ep.season)),
).sort((a, b) => a - b);

export function getEpisodesForSeason(season: number): EpisodeMeta[] {
  return ALL_EPISODES.filter((ep) => ep.season === season).sort(
    (a, b) => a.episode - b.episode,
  );
}

export function findEpisodeMeta(
  season: number,
  episode: number,
): EpisodeMeta | undefined {
  return ALL_EPISODES.find((ep) => ep.season === season && ep.episode === episode);
}

export function unpackCandidate(packed: number): {
  season: number;
  episode: number;
  lineIndex: number;
} {
  const season = Math.floor(packed / 1_000_000);
  const episode = Math.floor((packed % 1_000_000) / 10_000);
  const lineIndex = packed % 10_000;
  return { season, episode, lineIndex };
}

type RawLineTuple = [speaker: string, text: string, scene: number];
type RawSeasonFile = Record<string, RawLineTuple[]>;

let cachedSchedule: number[] | null = null;
const cachedSeasons = new Map<number, RawSeasonFile>();

export async function fetchDailyPuzzle(dateKey: string): Promise<DailyPuzzle> {
  const baseUrl = import.meta.env.BASE_URL || '/';

  if (!cachedSchedule) {
    const res = await fetch(`${baseUrl}data/puzzles.json`);
    if (!res.ok) {
      throw new Error(`Failed to load daily puzzle schedule (${res.status})`);
    }
    cachedSchedule = (await res.json()) as number[];
  }

  const { puzzleNumber, candidateIndex } = getDailyScheduleSlot(
    dateKey,
    cachedSchedule.length,
  );
  const packed = cachedSchedule[candidateIndex];
  const { season, episode, lineIndex } = unpackCandidate(packed);

  let seasonData = cachedSeasons.get(season);
  if (!seasonData) {
    const res = await fetch(`${baseUrl}data/season-${season}.json`);
    if (!res.ok) {
      throw new Error(`Failed to load Season ${season} transcript (${res.status})`);
    }
    seasonData = (await res.json()) as RawSeasonFile;
    cachedSeasons.set(season, seasonData);
  }

  const rawLines = seasonData[String(episode)];
  if (!rawLines || !rawLines[lineIndex]) {
    throw new Error(`Transcript missing for S${season}E${episode} line ${lineIndex}`);
  }

  const episodeMeta = findEpisodeMeta(season, episode);
  if (!episodeMeta) {
    throw new Error(`Metadata missing for S${season}E${episode}`);
  }

  const lines: TranscriptLine[] = rawLines.map(([speaker, text, scene], idx) => ({
    lineIndex: idx,
    speaker,
    text,
    scene,
  }));

  return {
    puzzleNumber,
    dateKey,
    season,
    episode,
    startLineIndex: lineIndex,
    episodeMeta,
    lines,
  };
}
