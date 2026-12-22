# Keri Vaada Makkale 🎬

Malayalam film charades party game. TV/laptop hosts a room, everyone joins
from their own phone with a 4-letter code. No phone passing, no app install,
no accounts, no cost.

## How to play

1. On the TV (or laptop connected to it), open the game link and tap
   **"TV-il Host Cheyyu"**. A big room code appears.
2. Everyone else opens the same link on their phone, enters the code and
   their name, and taps **Join**. Minimum 4 players.
3. Teams auto-balance into **Team Chakka** vs **Team Manga** (host can shuffle).
4. Host picks the film language (Malayalam / Tamil / Hindi / English / Mixed)
   and timer (60/90/120s), then starts.
5. The actor's phone secretly shows a famous film. They mime it silently,
   their team guesses aloud before time runs out.
   - ✅ Correct: 10 points (double in the final super round)
   - 💡 Hint: year + lead actor, costs 3 points
   - 🔀 Swap: 1 per team, change the film free if the actor doesn't know it
   - ⏭️ Pass: -2 points
   - 🏴‍☠️ Timeout: the other team gets a 15-second steal chance for 5 points
6. 10 films per team (20 turns). No film repeats the same day.
   Tie? Sudden death. End screen has winner celebration + comedy awards.
7. Phones have emoji + Malayalam dialogue stickers that pop up on the TV.

Add to iPhone home screen: open the link in Safari → Share → **Add to Home Screen**.

## Run locally

```bash
node server.js            # http://localhost:3000
PORT=8080 node server.js  # custom port
node test.js              # end-to-end test (server must be on :3210, or set BASE)
```

No dependencies — plain Node.js 18+ only. Rooms live in memory, so restarting
the server clears active rooms (fine for a party game).

## Deploy free permanently (recommended: Cloudflare Workers, £0, no card)

The game also runs as a Cloudflare Worker (`worker.js` + `wrangler.toml`).
Room state lives in a Durable Object (SQLite-backed, included in the free
plan), so it stays consistent and never sleeps. No card required.

### Deploy from GitHub via the Cloudflare dashboard
1. Push this folder to a GitHub repo (including `worker.js` and
   `wrangler.toml`).
2. Cloudflare dashboard → **Workers & Pages** → **Create** →
   **Import a repository** (connect GitHub if asked) → pick the repo.
3. Settings: project name `keri-vaada-makkale`, root directory `/`,
   build command: *(leave empty)*, deploy command: `npx wrangler deploy`.
4. **Save and Deploy.** You get a permanent link like
   `https://keri-vaada-makkale.<your-subdomain>.workers.dev` — share that
   one link with everyone; TV and phones all open the same link.
5. Every push to the repo redeploys automatically.

Or from a terminal: `npx wrangler dev` to test locally,
`npx wrangler deploy` to publish.

### Custom domain (optional, ~£8–12/year)
Buy a domain (e.g. kerivaadamakkale.com) and add it in the Worker's
**Settings → Domains & Routes**. The game itself stays free to run.

## Files

- `worker.js` + `wrangler.toml` — Cloudflare Worker version (Durable Object rooms)
- `server.js` — plain Node version of the same game (local / any Node host)
- `films.js` — famous-film pools (182 Malayalam, 93 Tamil, 99 Hindi, 94 English)
- `public/index.html` — the whole game UI (TV + phone, sounds, confetti, stickers)
- `public/manifest.webmanifest`, `public/icon.svg` — home-screen install
- `test.js` — automated end-to-end test with fake players
