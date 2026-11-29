# Primal Shores

An original first-person dinosaur-hunting game for phones, made from scratch.

The dinosaurs, terrain, models and weapon models are built in code with Three.js. All music and sound effects are generated live with the Web Audio API. There are no external assets, no real-money purchases and no ads.

## Play

- **Online:** https://primal-shores.onrender.com/ (single-player and multiplayer rooms).
- **Android:** install `release/primal-shores-debug.apk` (debug-signed). Single-player runs fully offline; multiplayer connects to the Render server. Rotates freely between portrait and landscape.
- **Offline single-player:** open `release/primal-shores.html`. It's one self-contained file with Three.js inlined, so it runs from the file system, or from any static host. Opened from a file, multiplayer defaults to `https://primal-shores.onrender.com` (change it under *Multiplayer → Server*).

## Features

- **Free-roam hunting** on 1 km islands with hills, cliffs and mesas, lakes, a river, forests and landmarks (bone fields, rock arches, ruins, monoliths, nests). You collide with terrain, rocks and trees and stay inside the island.
  - Touch: virtual joystick on the left, drag on the right to look, crouch (quiet, harder to spot) and sprint (loud, uses stamina) buttons, FIRE (drag on it to aim) and scope with zoom slider.
  - Keyboard/mouse: WASD, drag to look, Shift sprint, C crouch, E climb, Space fire, Z / right-click scope, R reload, Q switch, 1–3 items.
  - Dinosaurs notice you by sight (view cone, line of sight, stance) and sound (sprinting, walking, gunshots). Predators stalk and charge, herds flee and warn each other, and they attack up close. If you're killed, the hunt fails.
  - Hunting stands and hides are optional spots to climb into for safety and a better view.
  - Weapon sway, recoil, reload, muzzle flash.
- **Graphics:** PBR materials, real-time soft shadows, ACES tone mapping, a sky with sun, clouds and atmosphere for image-based lighting, distance fog, and on High, bloom and colour grading.
  - Procedural canvas textures with normal maps for terrain (grass/dirt/rock/sand blend), bark, leaves, rock and dinosaur skin.
  - Instanced trees, rocks, bushes and grass with LOD, culling and wind. Water has reflections, shine, depth tint and shore foam.
  - Skinned dinosaurs with per-species skin patterns and walk, run, attack and death animations. Blood, dust and impact particles.
  - Graphics setting: Auto (detects the device and steps down if the frame rate is low), Low, Medium, High.
- **Rotation:** portrait and landscape, re-laid out live on rotation, with safe-area insets. On the web there's an optional *Fullscreen landscape* button (Fullscreen API plus orientation lock where supported).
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
  - **Co-op** for 2–4 hunters: shared objectives, dinos scaled to the group, and you see each other move, shoot and climb.
  - **Versus:** a 3-minute score race on the same island, with a per-room leaderboard that carries over across rounds.
  - The server owns all dinosaur AI and damage, with lag compensation so you hit what you saw. Player movement is client-predicted, sent about 15 times a second, validated on the server (speed limit, collision, map bounds, with corrections sent back) and interpolated on the other phones.

## Layout

| Path | What |
|---|---|
| `src/shared/data.js` | species, weapons, islands, hunts, economy |
| `src/shared/sim.js` | terrain, bodies and hitboxes, AI, hunt rules, `Match` (runs both offline and on the server) |
| `src/client/*` | renderer and world, procedural models, audio, HUD and input, menus, net client |
| `tools/build.js` | builds `release/primal-shores.html` and `server/public/index.html`, and copies `shared/` into `server/` |
| `server/` | Node server: static client, `/health` endpoint, WebSocket rooms |
| `android/` | WebView wrapper (manifest with `fullSensor` orientation, `MainActivity.java`, icon) and `build_apk.sh` |
| `render.yaml` | Render blueprint (`rootDir: server`) |
| `tests/` | sim, balance, browser UI, browser hunt, and multiplayer tests |

## Build and test

```
npm install                # three, ws, playwright (dev)
node tools/build.js
node tests/sim_test.js     # roaming bot plays all 38 hunts plus co-op/versus rules
node tests/balance.js      # career playtest with a human-like bot (SKILL=1.6 for a weaker player)
python3 tests/ui_test.py   # Playwright at 390x844 and 844x390, screenshots in screenshots/
python3 tests/hunt_test.py f1,f8   # real client hunts to completion with a roaming bot
python3 tests/perf.py      # frame time, draw calls and triangles per quality level
python3 tests/gallery.py   # every species up close
node tests/mp_test.js      # server + 3 roaming co-op clients + 2 versus clients, movement sync, speed-hack and collision rejection
python3 tests/mp_ui_test.py  # two phone browsers in a room: co-op then versus
```

## Run the server locally

```
cd server && npm install && PORT=8080 node server.js
# open http://localhost:8080/ (phones on the same Wi-Fi: http://<computer-ip>:8080/)
```

## Android APK

Needs a JDK (17+) and the Android SDK command-line tools with `platforms;android-34` and `build-tools;34.0.0` (`ANDROID_HOME`, default `/workspace/android-tools/sdk`).

```
node tools/build.js && android/build_apk.sh   # -> release/primal-shores-debug.apk (debug-signed)
```

## Deploy (Render)

Render auto-deploys branch `main` of https://github.com/alesiawasaninsidejob-ai/primal-shores to https://primal-shores.onrender.com (build `cd server && npm install`, start `cd server && node server.js`, `/health` check). Push with `git push origin master:main`.

Notes:
- On the free plan the service sleeps after about 15 minutes idle, so the first visit takes about 30–60 seconds to wake it.
- Rooms live in memory and are lost on restart.
