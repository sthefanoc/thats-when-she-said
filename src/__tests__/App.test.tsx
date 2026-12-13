import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyPuzzle } from '../types/game';
import * as puzzleLoader from '../lib/puzzleLoader';
import App from '../App';

const mockPuzzle: DailyPuzzle = {
  puzzleNumber: 1,
  dateKey: '2026-12-13',
  season: 4,
  episode: 9,
  startLineIndex: 5,
  episodeMeta: {
    season: 4,
    episode: 9,
    title: 'Dinner Party',
    director: 'Paul Feig',
    writers: ['Gene Stupnitsky', 'Lee Eisenberg'],
    airDate: '2008-04-10',
    imdbRating: 9.5,
    lineCount: 11,
  },
  lines: [
    { lineIndex: 0, speaker: 'Jim', text: 'Line zero.', scene: 1 },
    { lineIndex: 1, speaker: 'Pam', text: 'Line one.', scene: 1 },
    { lineIndex: 2, speaker: 'Jan', text: 'Line two.', scene: 1 },
    { lineIndex: 3, speaker: 'Michael', text: 'Line three.', scene: 1 },
    { lineIndex: 4, speaker: 'Jim', text: 'You finally broke down and bought a plasma TV.', scene: 1 },
    {
      lineIndex: 5,
      speaker: 'Michael',
      text: 'Sometimes I will just stand here and watch television for hours.',
      scene: 1,
    },
    { lineIndex: 6, speaker: 'Jan', text: 'I love this plasma screen.', scene: 1 },
    { lineIndex: 7, speaker: 'Pam', text: 'It is very sleek.', scene: 1 },
    { lineIndex: 8, speaker: 'Jim', text: 'Right into the wall?', scene: 1 },
    { lineIndex: 9, speaker: 'Michael', text: 'Folds right into the wall!', scene: 1 },
    { lineIndex: 10, speaker: 'Dwight', text: 'Line ten.', scene: 1 },
  ],
};

describe('App full daily flow', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(puzzleLoader, 'fetchDailyPuzzle').mockResolvedValue(mockPuzzle);
  });

  it('anonymizes speakers, expands lines, logs attempts, and reveals full dossier & stats on win', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByText(/Sometimes I will just stand here and watch television for hours/i),
      ).toBeInTheDocument();
    });

    // Real speaker name "Michael" is masked as "Speaker A" during gameplay
    expect(screen.getByText('Speaker A')).toBeInTheDocument();
    expect(screen.queryByText('Michael')).not.toBeInTheDocument();

    // Expand 1 previous line & 1 next line -> 3 sentences shown
    await user.click(screen.getByRole('button', { name: /add previous line/i }));
    await user.click(screen.getByRole('button', { name: /add next line/i }));

    expect(
      screen.getByText(/You finally broke down and bought a plasma TV/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/I love this plasma screen/i)).toBeInTheDocument();
    expect(screen.getByText('Speaker B')).toBeInTheDocument();
    expect(screen.getByText('Speaker C')).toBeInTheDocument();

    // Attempt 1: Season 4 (correct), Episode 1 (Fun Run - wrong)
    await user.selectOptions(screen.getByLabelText(/season/i), '4');
    await user.selectOptions(screen.getByLabelText(/^episode$/i), '1');
    await user.click(screen.getByRole('button', { name: /submit guess/i }));

    expect(screen.getByText('3 sentences used')).toBeInTheDocument();
    expect(screen.getByText('Correct Season')).toBeInTheDocument();
    expect(screen.getByText('Wrong Ep.')).toBeInTheDocument();

    // Attempt 2: Season 4 (still selected & confirmed!), Episode 9 (Dinner Party - correct!)
    await user.selectOptions(screen.getByLabelText(/^episode$/i), '9');
    await user.click(screen.getByRole('button', { name: /submit guess/i }));

    // Complete Episode Info & User Stats Summary revealed!
    await waitFor(() => {
      expect(
        screen.getByText(/Season 4, Episode 9: “Dinner Party”/i),
      ).toBeInTheDocument();
    });

    expect(screen.getByText('Paul Feig')).toBeInTheDocument();
    expect(screen.getByText('Gene Stupnitsky, Lee Eisenberg')).toBeInTheDocument();
    // Character names unmasked in transcript
    expect(screen.getByText('Michael')).toBeInTheDocument();
    expect(screen.getByText('Jim')).toBeInTheDocument();
    expect(screen.getByText('Jan')).toBeInTheDocument();
    // Stats summary displays 100% win rate
    expect(screen.getByText('100%')).toBeInTheDocument();
  });
});
