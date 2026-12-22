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

## Deploy free permanently (recommended: Render free tier)

The server is a single dependency-free Node app that listens on `PORT`,
so it deploys as-is on free Node hosts.

### Option A — Render (free, easiest)
1. Create a free account at render.com (sign in with GitHub).
2. Put this folder in a GitHub repo.
3. Render → **New → Web Service** → pick the repo. It reads `render.yaml`
   automatically (free plan, `node server.js`, health check `/health`).
4. Deploy. You get a permanent link like
   `https://keri-vaada-makkale.onrender.com` — share that one link with
   everyone; TV and phones all open the same link.
5. Note: Render's free tier sleeps after ~15 min idle; first open after a
   break takes ~30–60s to wake. Open it a minute before the party.

### Option B — Koyeb / Railway / Fly.io free allowances
Same idea: point the service at this folder, start command `node server.js`,
expose the `PORT` env var. No build step, no database needed.

### Custom domain (optional, ~£8–12/year)
Buy a domain (e.g. kerivaadamakkale.com) and add it in Render →
Settings → Custom Domains. The game itself stays free to run.

## Files

- `server.js` — game server (rooms, turns, scoring, timers, reactions)
- `films.js` — famous-film pools (182 Malayalam, 93 Tamil, 99 Hindi, 94 English)
- `public/index.html` — the whole game UI (TV + phone, sounds, confetti, stickers)
- `public/manifest.webmanifest`, `public/icon.svg` — home-screen install
- `test.js` — automated end-to-end test with fake players
