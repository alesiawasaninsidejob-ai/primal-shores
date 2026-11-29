# Primal Shores

An original first-person dinosaur-hunting game for phones, made from scratch.

The dinosaurs, terrain, models and weapon models are built in code with Three.js. All music and sound effects are generated live with the Web Audio API. There are no external assets, no real-money purchases and no ads.

## Play

- **Offline single-player:** open `release/primal-shores.html`. It's one self-contained file with Three.js inlined, so it runs from the file system, or from any static host.
- **Multiplayer:** run the server (below) and open `http://<server>/` on each phone. You can also open the offline file and type the server address under *Multiplayer → Server*.

## Features

- **Hunting:** first-person from elevated hunting stands, with three stands per map you can switch between.
  - Drag to aim, with scope zoom and a fire button you can also drag to aim while firing.
  - Weapon sway, recoil and reload.
- **Islands and hunts:** 5 islands with 38 hunts:
  - **Kill hunts:** take a set number of a given species.
  - **Trophy hunts:** take a marked record-size specimen, or score head/heart kills.
  - **Timed hunts** and **survival waves**.
  - **Boss hunts:** named giants with enrage and stagger.
- **22 species:** each has weak spots that multiply damage:
  - head ×3, heart ×2.5, neck ×1.6, body ×1, legs ×0.6, tail ×0.5
  - armoured frills, domes and clubs ×0.25
  - Behaviours: skittish (flees and alarms the herd), defensive (charges when hurt), aggressive (hunts you), passive giants, and diving flyers.
- **Weapons:** 12 across five classes (sniper, assault, shotgun, bow, heavy). Bows are silent, the crossbow poisons and rockets do splash damage.
  - Upgrade damage, stability, zoom, reload and capacity, 5 levels each.
- **Consumables:** Med Kit, Adrenaline (slows time and steadies aim in single-player) and Hunter Vision (x-ray weak spots through terrain).
- **Currency:** cash and premium **Amber**, earned only by playing: first clears, 3-star clears, level-ups and a daily supply drop.
- **Progression:** XP levels, 3-star ratings, a **Trophy Lodge** with a rotating 3D viewer and career stats, and an Outfitter store. Progress saves in `localStorage`.
- **Multiplayer:** rooms with 5-character join codes.
  - **Co-op** for 2–4 hunters: shared objectives, dinos scaled to the group, and you see each other's stands, shots and kills.
  - **Versus:** a 3-minute score race on the same island, with a per-room leaderboard that carries over across rounds.
  - The server owns all dinosaur AI and damage, with lag compensation so you hit what you saw.

## Layout

| Path | What |
|---|---|
| `src/shared/data.js` | species, weapons, islands, hunts, economy |
| `src/shared/sim.js` | terrain, bodies and hitboxes, AI, hunt rules, `Match` (runs both offline and on the server) |
| `src/client/*` | renderer and world, procedural models, audio, HUD and input, menus, net client |
| `tools/build.js` | builds `release/primal-shores.html` and `server/public/index.html`, and copies `shared/` into `server/` |
| `server/` | Node server: static client, `/health` endpoint, WebSocket rooms |
| `render.yaml` | Render blueprint (`rootDir: server`) |
| `tests/` | sim, balance, browser UI, browser hunt, and multiplayer tests |

## Build and test

```
npm install                # three, ws, playwright (dev)
node tools/build.js
node tests/sim_test.js     # bot clears all 38 hunts plus co-op/versus rules
node tests/balance.js      # career playtest with a human-like bot (SKILL=1.6 for a weaker player)
python3 tests/ui_test.py   # Playwright at 390x844 and 844x390, screenshots in screenshots/
python3 tests/hunt_test.py f1,f5,f6,f8   # real client hunts to completion
node tests/mp_test.js      # server + 3 co-op clients + 2 versus clients
python3 tests/mp_ui_test.py  # two phone browsers in a room: co-op then versus
```

## Run the server locally

```
cd server && npm install && PORT=8080 node server.js
# open http://localhost:8080/ (phones on the same Wi-Fi: http://<computer-ip>:8080/)
```

## Deploy to Render (only with the owner's approval)

1. Push this repo to GitHub.
2. In Render, choose **New → Blueprint** and pick the repo. `render.yaml` creates the web service `primal-shores` with `rootDir: server`, `npm install`, `node server.js` and a `/health` check.
3. Open `https://primal-shores.onrender.com/`. Players share room codes from there.

Notes:
- On the free plan the service sleeps after about 15 minutes idle, so the first visit takes about 30–60 seconds to wake it.
- Rooms live in memory and are lost on restart.
