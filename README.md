# 💎 JewelCut

**One gem a day. Cut it into triangles. Find the jewel.**

JewelCut is a daily puzzle game for Reddit, built on **Devvit Web**. Each day every player gets the same gem: a convex polygon with 7–9 corners. You slice it corner-to-corner into triangles, chasing that day's goal. There are hundreds of ways to cut it (42 for a 7-sided gem, 429 for a 9-sided one), and exactly one score is the best: **the jewel**.

▶ **Play the web version:** https://forrest-jones.github.io/jewelcut/ · the Reddit version runs inside an interactive post.

![JewelCut](cover.png)

## How to play

1. **Cut.** Tap a corner, then another corner (or drag between them). Cuts can't cross. Tap a cut to remove it. A gem with _n_ corners needs _n − 3_ cuts.
2. **Chase today's goal.** The goal rotates daily:
   - **Fair Cut**: make the largest piece as small as possible.
   - **Even Cut**: make the largest and smallest pieces as close in size as possible.
   - **Clean Cut**: use the least total cutting length (perimeter = 100).
     The live meter shows your score as soon as the gem is fully cut, and the pieces that drive it are outlined.
3. **Lock in, up to 3 times.** Each try is ranked against _every_ possible cut of the gem: 💎 is the jewel (best possible), then 🟩 top 10%, 🟨 top 40%, 🟧 top 70% and 🟥 the rest.
4. **Score.** Points = your best percentile (0–100) + a jewel bonus (+50 on try 1, +30 on try 2, +15 on try 3). Max 150.

Then share your emoji row, comment it on the day's post, compare with your subreddit's histogram and leaderboard, and keep your 🔥 streak alive. A new gem drops at 00:00 UTC.

```
JewelCut #1 · Fair Cut
🟥💎  💎 in 2/3 · 130 pts
```

## Reddit features

- **Interactive daily posts**: a scheduler task (`5 0 * * *` UTC) posts each day's gem automatically. Moderators can also post it from the subreddit menu. Each post is bound to its day through `postData`, so older posts stay playable as an archive.
- **Inline splash → expanded game**: the feed card shows the gem, the date, the goal, today's cutter count and your streak. Tapping it opens the full game.
- **Leaderboard and community stats** per day (Redis sorted sets and hashes): players, % who found the jewel, and a histogram of which try they found it on.
- **Comment my result**: posts your emoji result card as a comment from your account. Only the generated card is accepted.
- **Wear my streak as flair**: opt-in user flair, e.g. `💎 12 · 🔥 5-day streak`.
- **Server-authoritative scoring**: the server regenerates the day's gem, validates the triangulation, grades it, and enforces the 3 tries.
- Logged-out viewers can still play on-device.

## The idea behind it

JewelCut is the game version of [Beyond Space-Time](https://forrest-jones.github.io/beyond-spacetime/). However you triangulate a convex polygon, the pieces always add up to the same whole. Physicists use that same fact: the terms that compute particle collisions tile a geometric object nicknamed "the jewel", the amplituhedron (Arkani-Hamed & Trnka, 2013). Every player's cut adds up to the same gem. JewelCut asks which cut is the most beautiful.

## Tech

- **Devvit Web** (`@devvit/web` 0.15.6) with a plain Node HTTP server, Redis, the scheduler and the Reddit API. The client is TypeScript with Canvas 2D: no framework and a ~30 KB bundle.
- `src/shared/puzzle.ts`: a deterministic daily generator (seeded PRNG keyed by UTC day), the triangulation math, an exhaustive solver (all Catalan(n−2) triangulations, at most 429) and scoring. The client, the server and the web build all share it.
- `src/server/`: endpoints `api/init`, `api/submit`, `api/comment`, `api/flair`, plus the install trigger, menu item and daily scheduler task.
- `src/client/`: `splash.ts` (inline post), `game.ts` (expanded game), `ui.ts` (the game itself) and `backend.ts` (server or on-device storage).
- `src/web/`: the standalone build for GitHub Pages, output to `docs/`.
- Accessible: keyboard play (arrows choose a corner, Enter cuts, Backspace undoes), `prefers-reduced-motion`, ARIA live hints, and high-contrast text. Fits the viewport on phones and desktop.

## Develop

```bash
npm install
npm test            # types + lint + unit tests (puzzle + server) + build
npm run build       # Devvit client (public/), server (dist/server) and web build (docs/)
npx devvit login    # once
npm run playtest    # upload + install on your test subreddit, live reload
npm run upload      # upload a new private version (no publishing)
```

Tests check, among other things, that every daily puzzle for a year is convex and deterministic and has a reachable jewel, and that the server enforces tries, rejects crossing cuts, keeps archive days, and only comments the generated card.

## License

MIT © 2026 Forrest Jones. The scaffolding is derived from Reddit's `devvit-template-bare` (BSD-3-Clause); see `LICENSE-devvit-template.md`.
