# That's When She Said

A daily *The Office (US)* dialogue guessing game inspired by Wordle, styled after a Dunder Mifflin Scranton Branch interoffice transcript memo.

## Gameplay Rules

- **One Daily Quote:** Everyone gets the same daily quote from across all 9 seasons (186 episodes) of *The Office (US)*.
- **Expand Surrounding Context:** Stuck on one line? Reveal the **previous line** or **next line** from the episode transcript — up to **5 extra lines** (6 sentences total).
- **Anonymized Speakers:** While guessing, characters appear as `SPEAKER A`, `SPEAKER B`, etc. so character names don't immediately give away the season.
- **3 Attempts:** On each attempt, pick both the **Season** and **Episode**. Every attempt logs how many sentences you used and checks whether you got the **correct season** and **correct episode**.
- **Bonus Round ("Guess who said that line"):** After solving the episode or using all 3 attempts, enter a bonus round with a searchable character autocomplete covering all 664 characters from the series to guess who spoke the first line displayed.
- **Complete Dossier, Dual Streaks & Shareable Report:** Once the bonus round is completed, real character names, episode credits (title, air date, director, writers, IMDb rating), separate **Episode Streak** and **Character Streak** trackers, and a Wordle-style shareable report (including the puzzle date, italicized daily starting line, bonus round outcome, app link, and native mobile OS share-sheet support with clipboard fallback) are unlocked.
- **Puzzle Archive (Jan 1, 2026 – Present):** Browse the Scranton Branch Filing Cabinet or step backward and forward day-by-day to solve any previous daily puzzle starting from Memo `#001` (`2026-01-01`) with independent per-date progress persistence and chronological streak tracking.
- **Installable PWA & ~9:00 AM Daily Reminders:** Install *That's When She Said* to your home screen or desktop dock (`manifest.webmanifest` + offline-capable service worker) and opt into a ~9:00 AM local-timezone Web Push notification when each day's memo is ready.

## Tech Stack

- **React 19 + TypeScript + Vite**
- **Tailwind CSS v4**
- **Cloudflare Workers (Web Push RFC 8291/8292 + Cron Triggers + KV)**
- **Vitest + React Testing Library**
- Lazy-loaded per-season transcript bundles (`public/data/season-1.json` – `season-9.json`) with 16,874 filtered daily puzzle candidates

## Local Development

```bash
pnpm install
pnpm dev
```

## Scripts

- `pnpm dev` — Start local Vite dev server
- `pnpm test` — Run automated unit & UI integration tests
- `pnpm typecheck` — Run TypeScript type checking
- `pnpm build` — Typecheck and create production static bundle in `dist/`
- `pnpm icons:generate` — Regenerate PWA & notification PNG icons in `public/icons/`
- `pnpm push:generate-vapid` — Generate a P-256 VAPID keypair for Cloudflare Web Push

## Cloudflare Web Push Setup (~9:00 AM Daily Reminders)

1. Generate VAPID keys:
   ```bash
   pnpm push:generate-vapid
   ```
2. Create a Cloudflare KV namespace for push subscriptions and add its ID to `wrangler.jsonc` under `kv_namespaces` (`binding: "PUSH_SUBSCRIPTIONS"`).
3. Store the VAPID secrets on your Cloudflare Worker:
   ```bash
   npx wrangler secret put VAPID_PUBLIC_KEY
   npx wrangler secret put VAPID_PRIVATE_KEY
   ```
4. Deploy the static bundle and scheduled Worker (`*/30 * * * *` cron evaluates each subscriber's IANA timezone and dispatches once per day during their 9:00 AM local hour):
   ```bash
   pnpm build && npx wrangler deploy
   ```

## Dataset Attribution

- Episode dialogue transcripts adapted from [`brianbuie/the-office`](https://github.com/brianbuie/the-office) (MIT License) / OfficeQuotes.net fan transcriptions.
- Episode air dates, credits, and ratings enriched from the [`{schrute}`](https://github.com/bradlindblad/schrute) dataset.
