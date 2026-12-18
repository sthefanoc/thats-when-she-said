import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyPuzzle } from '../types/game';
import * as dateUtils from '../lib/dateUtils';
import * as puzzleLoader from '../lib/puzzleLoader';
import App from '../App';

const mockDec14Puzzle: DailyPuzzle = {
  puzzleNumber: 348,
  dateKey: '2026-12-14',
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

const mockJan01Puzzle: DailyPuzzle = {
  puzzleNumber: 1,
  dateKey: '2026-01-01',
  season: 2,
  episode: 1,
  startLineIndex: 1,
  episodeMeta: {
    season: 2,
    episode: 1,
    title: 'The Dundies',
    director: 'Greg Daniels',
    writers: ['Mindy Kaling'],
    airDate: '2005-09-20',
    imdbRating: 8.7,
    lineCount: 3,
  },
  lines: [
    { lineIndex: 0, speaker: 'Pam', text: 'Chilis tonight!', scene: 1 },
    {
      lineIndex: 1,
      speaker: 'Michael',
      text: 'Welcome everybody to the annual Dundie Awards!',
      scene: 1,
    },
    { lineIndex: 2, speaker: 'Jim', text: 'Best night of the year.', scene: 1 },
  ],
};

function makeDatedPuzzle(dateKey: string): DailyPuzzle {
  if (dateKey === '2026-01-01') return mockJan01Puzzle;
  const puzzleNumber = dateUtils.getPuzzleNumberForDate(dateKey);
  return {
    ...mockDec14Puzzle,
    dateKey,
    puzzleNumber,
  };
}

describe('App full daily flow with bonus round & puzzle archive', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(dateUtils, 'getLocalDateKey').mockReturnValue('2026-12-14');
    vi.spyOn(puzzleLoader, 'fetchDailyPuzzle').mockImplementation(
      async (dateKey: string) => makeDatedPuzzle(dateKey),
    );
  });

  it('keeps speakers masked until bonus round is completed, supports character autocomplete, tracks separate streaks, and shares bonus result', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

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

    // Bonus round now appears BEFORE unmasking speakers!
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /guess who said that line/i }),
      ).toBeInTheDocument();
    });

    // Speaker names in the transcript remain masked during the bonus round so the answer isn't spoiled
    expect(screen.queryByText('Paul Feig')).not.toBeInTheDocument();
    expect(screen.queryByText('Michael')).not.toBeInTheDocument();

    // Type in character autocomplete textbox and select "Michael" from suggestions
    const characterInput = screen.getByRole('combobox', { name: /character name/i });
    await user.type(characterInput, 'Mich');

    const michaelOption = await screen.findByRole('option', {
      name: /Michael Scott/i,
    });
    await user.click(michaelOption);
    expect(characterInput).toHaveValue('Michael');

    await user.click(screen.getByRole('button', { name: /submit bonus guess/i }));

    // Complete Episode Info, unmasked character names, dual streaks & share button revealed!
    await waitFor(() => {
      expect(
        screen.getByText(/Season 4, Episode 9: “Dinner Party”/i),
      ).toBeInTheDocument();
    });

    expect(screen.getByText(/Bonus Round Correct!/i)).toBeInTheDocument();
    expect(screen.getByText('Paul Feig')).toBeInTheDocument();
    expect(screen.getByText('Gene Stupnitsky, Lee Eisenberg')).toBeInTheDocument();
    // Character names unmasked in transcript
    expect(screen.getByText('Michael')).toBeInTheDocument();
    expect(screen.getByText('Jim')).toBeInTheDocument();
    expect(screen.getByText('Jan')).toBeInTheDocument();

    // Separate Episode Streak & Character Streak fields displayed
    expect(screen.getByText('Episode Streak')).toBeInTheDocument();
    expect(screen.getByText('Character Streak')).toBeInTheDocument();
    expect(screen.getByTestId('episode-streak-value')).toHaveTextContent('1');
    expect(screen.getByTestId('character-streak-value')).toHaveTextContent('1');

    // Shareable report includes puzzle date, blank-line-wrapped italicized starting line, bonus round outcome, and app link
    await user.click(screen.getByRole('button', { name: /share results/i }));
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    const sharedText = String(writeTextMock.mock.calls[0]?.[0] ?? '');
    expect(sharedText.split('\n')).toEqual([
      "That's When She Said #348 · Dec 14, 2026 ☕📎 (2/3 tries)",
      '',
      '“𝘚𝘰𝘮𝘦𝘵𝘪𝘮𝘦𝘴 𝘐 𝘸𝘪𝘭𝘭 𝘫𝘶𝘴𝘵 𝘴𝘵𝘢𝘯𝘥 𝘩𝘦𝘳𝘦 𝘢𝘯𝘥 𝘸𝘢𝘵𝘤𝘩 𝘵𝘦𝘭𝘦𝘷𝘪𝘴𝘪𝘰𝘯 𝘧𝘰𝘳 𝘩𝘰𝘶𝘳𝘴.”',
      '',
      'Try 1: 📄3/6 🟩🟥',
      'Try 2: 📄3/6 🟩🟩',
      'Bonus (Who said it): 🗣️🟩',
      '',
      'https://thatswhenshesaid.com/',
    ]);

    // Header Stats modal also shares the full formatted report with app link
    await user.click(screen.getByRole('button', { name: /^stats$/i }));
    const modalShareButtons = screen.getAllByRole('button', {
      name: /share results|copied report/i,
    });
    await user.click(modalShareButtons[modalShareButtons.length - 1]);
    expect(writeTextMock).toHaveBeenCalledTimes(2);
    const modalSharedText = String(writeTextMock.mock.calls[1]?.[0] ?? '');
    expect(modalSharedText).toBe(sharedText);
  });

  it('opens the native mobile share sheet via navigator.share on mobile devices instead of copying to clipboard', async () => {
    const user = userEvent.setup();
    const originalUserAgent = navigator.userAgent;
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const writeTextMock = vi.fn().mockResolvedValue(undefined);

    Object.defineProperty(navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
      configurable: true,
    });
    Object.defineProperty(navigator, 'share', {
      value: shareMock,
      configurable: true,
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    try {
      render(<App />);

      await waitFor(() => {
        expect(
          screen.getByText(
            /Sometimes I will just stand here and watch television for hours/i,
          ),
        ).toBeInTheDocument();
      });

      await user.selectOptions(screen.getByLabelText(/season/i), '4');
      await user.selectOptions(screen.getByLabelText(/^episode$/i), '9');
      await user.click(screen.getByRole('button', { name: /submit guess/i }));

      const characterInput = await screen.findByRole('combobox', {
        name: /character name/i,
      });
      await user.type(characterInput, 'Mich');
      await user.click(
        await screen.findByRole('option', { name: /Michael Scott/i }),
      );
      await user.click(
        screen.getByRole('button', { name: /submit bonus guess/i }),
      );

      const shareButton = await screen.findByRole('button', {
        name: /share results/i,
      });
      await user.click(shareButton);

      expect(shareMock).toHaveBeenCalledTimes(1);
      expect(shareMock).toHaveBeenCalledWith({
        text: [
          "That's When She Said #348 · Dec 14, 2026 ☕📎 (1/3 tries)",
          '',
          '“𝘚𝘰𝘮𝘦𝘵𝘪𝘮𝘦𝘴 𝘐 𝘸𝘪𝘭𝘭 𝘫𝘶𝘴𝘵 𝘴𝘵𝘢𝘯𝘥 𝘩𝘦𝘳𝘦 𝘢𝘯𝘥 𝘸𝘢𝘵𝘤𝘩 𝘵𝘦𝘭𝘦𝘷𝘪𝘴𝘪𝘰𝘯 𝘧𝘰𝘳 𝘩𝘰𝘶𝘳𝘴.”',
          '',
          'Try 1: 📄1/6 🟩🟩',
          'Bonus (Who said it): 🗣️🟩',
          '',
          'https://thatswhenshesaid.com/',
        ].join('\n'),
      });
      expect(writeTextMock).not.toHaveBeenCalled();
      expect(
        screen.queryByRole('button', { name: /copied report/i }),
      ).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'userAgent', {
        value: originalUserAgent,
        configurable: true,
      });
      Object.defineProperty(navigator, 'share', {
        value: undefined,
        configurable: true,
      });
    }
  });

  it('triggers bonus round even after failing all 3 episode attempts and tracks character streak independently', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByText(/Sometimes I will just stand here and watch television for hours/i),
      ).toBeInTheDocument();
    });

    // Fail 3 episode attempts
    await user.selectOptions(screen.getByLabelText(/season/i), '1');
    await user.selectOptions(screen.getByLabelText(/^episode$/i), '1');
    await user.click(screen.getByRole('button', { name: /submit guess/i }));

    await user.selectOptions(screen.getByLabelText(/^episode$/i), '2');
    await user.click(screen.getByRole('button', { name: /submit guess/i }));

    await user.selectOptions(screen.getByLabelText(/^episode$/i), '3');
    await user.click(screen.getByRole('button', { name: /submit guess/i }));

    // Bonus round still triggers!
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /guess who said that line/i }),
      ).toBeInTheDocument();
    });

    const characterInput = screen.getByRole('combobox', { name: /character name/i });
    await user.type(characterInput, 'Dwight');
    await user.click(
      await screen.findByRole('option', { name: /Dwight Schrute/i }),
    );
    await user.click(screen.getByRole('button', { name: /submit bonus guess/i }));

    await waitFor(() => {
      expect(screen.getByText(/Bonus Round Missed/i)).toBeInTheDocument();
    });

    expect(screen.getByTestId('episode-streak-value')).toHaveTextContent('0');
    expect(screen.getByTestId('character-streak-value')).toHaveTextContent('0');
  });

  it('lists all prior days back to Jan 01, 2026 in the Archive, allows solving previous puzzles, and preserves each day’s progress', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByText(/Sometimes I will just stand here and watch television for hours/i),
      ).toBeInTheDocument();
    });

    // Next Memo is disabled on today (Dec 14), Previous Memo is enabled
    expect(screen.getByRole('button', { name: /next memo/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /previous memo/i })).toBeEnabled();

    // Verify How to Play reflects Jan 1, 2026 starting date dynamically
    await user.click(screen.getByRole('button', { name: /how to play/i }));
    expect(screen.getByText('Jan 1, 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /close dialog/i }));

    // Start today's puzzle (add 1 extra line) before switching to the archive
    await user.click(screen.getByRole('button', { name: /add next line/i }));
    expect(screen.getByText(/I love this plasma screen/i)).toBeInTheDocument();

    // Open Archive modal from Header and verify 348 available memos (#348 Dec 14 down to #001 Jan 1)
    await user.click(screen.getByRole('button', { name: /^archive$/i }));
    const archiveList = screen.getByRole('list', {
      name: /available daily memos/i,
    });
    const archiveItems = Array.from(archiveList.querySelectorAll(':scope > li'));
    expect(archiveItems).toHaveLength(348);
    expect(archiveItems[0]).toHaveTextContent('#348');
    expect(archiveItems[0]).toHaveTextContent('Dec 14, 2026');
    expect(archiveItems[0]).toHaveTextContent('In Progress');
    expect(archiveItems[347]).toHaveTextContent('#001');
    expect(archiveItems[347]).toHaveTextContent('Jan 1, 2026');

    // Pick Jan 1, 2026 (Memo #001)
    await user.click(within(archiveItems[347] as HTMLElement).getByRole('button'));

    await waitFor(() => {
      expect(
        screen.getByText(/Welcome everybody to the annual Dundie Awards!/i),
      ).toBeInTheDocument();
    });

    // On Jan 01 (#001), Previous Memo is disabled and Back to Today is shown
    expect(screen.getByRole('button', { name: /previous memo/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /next memo/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /back to today/i })).toBeInTheDocument();

    // Solve Jan 01 (Season 2, Episode 1: The Dundies + Michael)
    await user.selectOptions(screen.getByLabelText(/season/i), '2');
    await user.selectOptions(screen.getByLabelText(/^episode$/i), '1');
    await user.click(screen.getByRole('button', { name: /submit guess/i }));

    const characterInput = await screen.findByRole('combobox', {
      name: /character name/i,
    });
    await user.type(characterInput, 'Mich');
    await user.click(
      await screen.findByRole('option', { name: /Michael Scott/i }),
    );
    await user.click(screen.getByRole('button', { name: /submit bonus guess/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Season 2, Episode 1: “The Dundies”/i),
      ).toBeInTheDocument();
    });

    // Solving Jan 01 alone does not claim an active today streak on Dec 14
    expect(screen.getByTestId('episode-streak-value')).toHaveTextContent('0');

    // Return to Today (Dec 14) and verify in-progress extra line was preserved!
    await user.click(screen.getByRole('button', { name: /back to today/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Sometimes I will just stand here and watch television for hours/i),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/I love this plasma screen/i)).toBeInTheDocument();
  });

  it('shows only the subtle footer Ko-fi link during active gameplay and bonus round, reveals the post-game tip card after completion, and keeps all features free', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByText(
          /Sometimes I will just stand here and watch television for hours/i,
        ),
      ).toBeInTheDocument();
    });

    // No floating third-party Ko-fi script or iframe widgets injected
    expect(
      document.querySelectorAll('script[src*="ko-fi"], iframe[src*="ko-fi"]'),
    ).toHaveLength(0);

    // During active 'playing' phase: ONLY the subtle footer Ko-fi link is rendered
    const footerElement = screen.getByRole('contentinfo');
    const footerTipJar = screen.getByTestId('footer-tip-jar');
    expect(footerElement).toContainElement(footerTipJar);
    expect(footerTipJar).toHaveTextContent(
      'Enjoying the game? Buy me a coffee from the Dunder Mifflin break room. ☕',
      { normalizeWhitespace: true },
    );
    expect(footerTipJar.textContent?.match(/☕/g)).toHaveLength(1);
    expect(footerTipJar.querySelector('svg')).toBeNull();

    const footerLink = screen.getByRole('link', {
      name: 'Buy me a coffee from the Dunder Mifflin break room.',
    });
    expect(footerTipJar).toContainElement(footerLink);
    expect(footerLink).toHaveTextContent(
      /^Buy me a coffee from the Dunder Mifflin break room\.$/,
    );
    expect(footerLink).toHaveAttribute('href', 'https://ko-fi.com/sthefanoc');
    expect(footerLink).toHaveAttribute('target', '_blank');
    expect(footerLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getAllByRole('link', { name: /ko-?fi|coffee/i })).toHaveLength(
      1,
    );
    expect(
      screen.queryByText(/Breakroom Coffee Fund · Voluntary Tip Jar/i),
    ).not.toBeInTheDocument();

    // Complete episode phase -> enters 'awaiting_bonus'
    await user.selectOptions(screen.getByLabelText(/season/i), '4');
    await user.selectOptions(screen.getByLabelText(/^episode$/i), '9');
    await user.click(screen.getByRole('button', { name: /submit guess/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /guess who said that line/i }),
      ).toBeInTheDocument();
    });

    // During 'awaiting_bonus' phase: post-game tip card is STILL hidden so it never distracts
    expect(screen.getAllByRole('link', { name: /ko-?fi|coffee/i })).toHaveLength(
      1,
    );
    expect(
      screen.queryByRole('link', {
        name: /buy the developer a coffee on ko-fi/i,
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Breakroom Coffee Fund · Voluntary Tip Jar/i),
    ).not.toBeInTheDocument();

    // Complete bonus round -> isGameFullyCompleted becomes true
    const characterInput = screen.getByRole('combobox', {
      name: /character name/i,
    });
    await user.type(characterInput, 'Mich');
    await user.click(
      await screen.findByRole('option', { name: /Michael Scott/i }),
    );
    await user.click(
      screen.getByRole('button', { name: /submit bonus guess/i }),
    );

    // Post-game EpisodeDossier now displays the Breakroom Coffee Fund card alongside the footer link
    await waitFor(() => {
      expect(
        screen.getByText(/Breakroom Coffee Fund · Voluntary Tip Jar/i),
      ).toBeInTheDocument();
    });

    const cardLink = screen.getByRole('link', {
      name: /buy the developer a coffee on ko-fi/i,
    });
    expect(footerElement).not.toContainElement(cardLink);
    const completedLinks = [
      cardLink,
      screen.getByRole('link', {
        name: 'Buy me a coffee from the Dunder Mifflin break room.',
      }),
    ];
    expect(screen.getAllByRole('link', { name: /ko-?fi|coffee/i })).toHaveLength(
      2,
    );
    for (const link of completedLinks) {
      expect(link).toHaveAttribute('href', 'https://ko-fi.com/sthefanoc');
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }

    expect(
      screen.getByText(
        /Voluntary support helps cover hosting and creator upkeep\. Every daily puzzle, streak tracker, and archived memo stays 100% free\./i,
      ),
    ).toBeInTheDocument();
    expect(
      document.querySelectorAll('script[src*="ko-fi"], iframe[src*="ko-fi"]'),
    ).toHaveLength(0);

    // Streaks and puzzle archive remain completely ungated
    expect(screen.getByTestId('episode-streak-value')).toHaveTextContent('1');
    expect(screen.getByTestId('character-streak-value')).toHaveTextContent('1');
    await user.click(
      screen.getByRole('button', { name: /solve previous memos/i }),
    );
    expect(
      screen.getByRole('list', { name: /available daily memos/i }),
    ).toBeInTheDocument();
  });

  it('supports installing the PWA from the Alerts & App dialog and enabling or dismissing 9:00 AM daily reminders after a puzzle', async () => {
    const user = userEvent.setup();
    const promptMock = vi.fn().mockResolvedValue(undefined);
    const showNotificationMock = vi.fn().mockResolvedValue(undefined);
    const originalNotification = globalThis.Notification;
    const originalServiceWorker = navigator.serviceWorker;
    const originalFetch = globalThis.fetch;

    Object.defineProperty(globalThis, 'Notification', {
      value: {
        permission: 'default',
        requestPermission: vi.fn().mockImplementation(async () => {
          (
            globalThis.Notification as unknown as { permission: string }
          ).permission = 'granted';
          return 'granted';
        }),
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: vi.fn().mockResolvedValue({
          showNotification: showNotificationMock,
        }),
        getRegistration: vi.fn().mockResolvedValue({
          showNotification: showNotificationMock,
        }),
      },
      configurable: true,
    });
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 503 })) as unknown as typeof fetch;

    try {
      render(<App />);

      await waitFor(() => {
        expect(
          screen.getByText(
            /Sometimes I will just stand here and watch television for hours/i,
          ),
        ).toBeInTheDocument();
      });

      // Post-game Morning Dispatch card is hidden during active gameplay
      expect(
        screen.queryByTestId('post-game-dispatch-card'),
      ).not.toBeInTheDocument();

      // Dispatch browser beforeinstallprompt event
      const installEvent = new Event('beforeinstallprompt', {
        cancelable: true,
      });
      Object.assign(installEvent, {
        prompt: promptMock,
        userChoice: Promise.resolve({
          outcome: 'accepted',
          platform: 'web',
        }),
      });
      act(() => {
        window.dispatchEvent(installEvent);
      });

      // Open Alerts & App modal from Header and trigger Install App
      await user.click(screen.getByRole('button', { name: /alerts & app/i }));
      const installButton = await screen.findByRole('button', {
        name: /^install app$/i,
      });
      await user.click(installButton);
      expect(promptMock).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(
          screen.getByText(/app installation accepted!/i),
        ).toBeInTheDocument();
      });
      await user.click(screen.getByRole('button', { name: /close dialog/i }));

      // Solve today's puzzle + bonus round to reveal post-game Morning Dispatch card
      await user.selectOptions(screen.getByLabelText(/season/i), '4');
      await user.selectOptions(screen.getByLabelText(/^episode$/i), '9');
      await user.click(screen.getByRole('button', { name: /submit guess/i }));

      const characterInput = await screen.findByRole('combobox', {
        name: /character name/i,
      });
      await user.type(characterInput, 'Mich');
      await user.click(
        await screen.findByRole('option', { name: /Michael Scott/i }),
      );
      await user.click(
        screen.getByRole('button', { name: /submit bonus guess/i }),
      );

      const dispatchCard = await screen.findByTestId('post-game-dispatch-card');
      expect(dispatchCard).toHaveTextContent(
        /Never Miss Tomorrow’s 9:00 AM Memo/i,
      );

      // Enable 9 AM reminders directly from the post-game card
      await user.click(
        within(dispatchCard).getByRole('button', { name: /notify me at 9 am/i }),
      );

      // Since the app is now BOTH installed and subscribed to 9 AM reminders, the post-game prompt hides automatically
      await waitFor(() => {
        expect(
          screen.queryByTestId('post-game-dispatch-card'),
        ).not.toBeInTheDocument();
      });

      // Open Alerts & App modal to verify active status, send a test notification, and turn off reminders
      await user.click(screen.getByRole('button', { name: /alerts & app/i }));
      expect(screen.getByText('Active')).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: /send test notification/i }),
      );
      expect(showNotificationMock).toHaveBeenCalledTimes(1);

      await user.click(
        screen.getByRole('button', { name: /turn off reminders/i }),
      );
      await waitFor(() => {
        expect(
          screen.getByRole('button', {
            name: /enable 9:00 am daily reminder/i,
          }),
        ).toBeInTheDocument();
      });
    } finally {
      Object.defineProperty(globalThis, 'Notification', {
        value: originalNotification,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(navigator, 'serviceWorker', {
        value: originalServiceWorker,
        configurable: true,
      });
      globalThis.fetch = originalFetch;
    }
  });
});
