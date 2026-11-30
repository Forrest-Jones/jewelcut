# JewelCut: Devpost submission draft (Reddit Game of the Day Hackathon)

## Project name

JewelCut

## Tagline / elevator pitch (≤200 chars)

One gem a day. Cut it into triangles and find the jewel: the single best cut out of hundreds. A 60-second daily geometry puzzle with streaks, leaderboards and comment-able results.

## Links

- App listing: https://developers.reddit.com/apps/jewelcut
- Demo subreddit: https://www.reddit.com/r/jewelcut_dev/
- Playtest URL: https://www.reddit.com/r/jewelcut_dev/?playtest=jewelcut
- Demo post (today's gem): https://www.reddit.com/r/jewelcut_dev/comments/1y9e5pw/jewelcut_1_fair_cut_mon_nov_30/
- Public repo: https://github.com/Forrest-Jones/jewelcut
- Web preview (same game, offline mode): https://forrest-jones.github.io/jewelcut/
- Video (optional, <1 min, YouTube/Vimeo): <URL>

Note: r/jewelcut_dev is the Devvit playtest subreddit (2 members, under the 200 cap). Devvit created it as private. Before judging, set the community to public in Reddit Mod tools → Settings → Discovery so the demo post is reachable. The app was uploaded (v0.0.1, playtest v0.0.1.2) but not published, as required.

## About the project

### Inspiration

A viral clip about physicists finding "magic shapes beyond space-time" sent me down the amplituhedron rabbit hole. At the heart of it is a simple, beautiful fact: however you chop a convex shape into triangles, the pieces always add up to the same whole. Particle physicists use that fact to compute collisions. I wanted a daily ritual where everyone on a subreddit gets the same shape and argues about the best way to cut it.

### What it does

Each day JewelCut drops a fresh gem: a convex polygon with 7–9 corners. You tap corner to corner to slice it into triangles, chasing one of three rotating goals:

- **Fair Cut**: make the largest piece as small as possible.
- **Even Cut**: make the pieces as close in size as possible.
- **Clean Cut**: use the least total cutting length.

There are dozens to hundreds of possible cuts (42 for 7 corners, 429 for 9). You get **3 tries**. Each lock-in is ranked against every possible cut and graded 💎 🟩 🟨 🟧 🟥. Find the 💎 jewel early for bonus points. The result card shows your score, streak and stats, a histogram of how the subreddit did, and the daily leaderboard. One tap shares your emoji row or posts it as a comment, so every daily post becomes a thread of results. You can also wear your streak as user flair. The game takes about 60 seconds to learn, the rules fit on one card, and it gets deep fast.

### How I built it

- **Devvit Web** with a TypeScript client (Canvas 2D, no framework, ~30 KB) and a plain Node server.
- One shared module generates each day's gem deterministically from the UTC date. It checks convexity, enumerates every triangulation (Catalan numbers, at most 429) to find the jewel, and does the scoring. The client, the server and the standalone web build all share it.
- The server is authoritative. It regenerates the gem, validates the cuts (non-crossing, complete), grades them, enforces the 3 tries, and stores attempts, streaks, community histograms and leaderboards in **Redis**.
- A **scheduler** cron posts each day's gem as an interactive post. Each post carries its day in `postData`, so yesterday's post stays playable as an archive. There's also a moderator menu action and an install trigger.
- Reddit-native touches: an inline splash card in the feed (gem preview, goal, cutter count, your streak), comment-your-result (only the generated card can be posted), opt-in streak flair, and on-device play for logged-out viewers.
- Tests: 12 unit and integration tests. They check that a full year of puzzles is convex, deterministic and solvable, and that the server enforces tries, rejects crossing cuts, keeps archive days, and refuses arbitrary comment text. I ran end-to-end browser tests on phone and desktop sizes.

### Challenges I ran into

- **Calibrating fun.** My first "sharpest angle" goal had dozens of tied optimal cuts, which made the jewel trivial. I replaced it with Clean Cut (minimum total length), which almost always has a single jewel, and tuned gem sizes (7–9 corners) so the search space is big but not hopeless.
- **Fairness and trust.** Scores have to be identical for everyone and impossible to fake, so all grading is recomputed on the server from the raw cuts.
- **Touch precision.** On small phones, cutting corner to corner needed generous hit areas, tap-tap and drag gestures, tap-to-remove, and instant feedback when cuts cross (shake, haptic tick, red flash).

### Accomplishments I'm proud of

- Every daily puzzle has a provable best answer, and the game tells you exactly how close you came ("better than 87% of 429 cuts").
- A real piece of mathematical physics turned into a 60-second daily habit, without a single equation on screen.

### What I learned

How to structure a Devvit Web app (splash → expanded mode, postData, scheduler, Redis sorted sets), and how much of a daily game's stickiness comes from the result card and the comment thread.

### What's next

Community-submitted "gem of the week" designs, weekly leagues by flair, and harder 10–11 corner weekend gems.

## Built with

devvit, devvit-web, typescript, redis, canvas, node.js, esbuild

## Category notes

New game created during the submission period (not a port).
