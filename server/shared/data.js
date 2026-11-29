// Primal Shores — game data (shared by client and server). Original content.
(function (root) {
  'use strict';
  // ---------- SPECIES ----------
  // plan: theropod | quad | raptor | ptero ; H = hip height (m) ; beh: skittish | defensive | aggressive | passive | flyer
  // p: plan params (n neck, r neck rise, hl head, tl tail, b bulk)  feats: visual extras (+armor hitboxes)
  const SPECIES = {
    galli:   { name: 'Gallimimus', plan: 'theropod', H: 1.6, hp: 120, spd: [3, 13], beh: 'skittish', value: 260, xp: 20, kg: [300, 480], col: [0x8a7b4f, 0xd8cba0, 0x5d5232], p: { n: 1.6, hl: .6, tl: 1, b: .7 }, feats: ['beak'], pitch: 1.7 },
    para:    { name: 'Parasaurolophus', plan: 'theropod', H: 2.2, hp: 280, spd: [2.2, 9], beh: 'skittish', value: 420, xp: 30, kg: [2300, 3600], col: [0x5f7d4a, 0xcdbb8a, 0x8a4a2a], p: { n: 1, hl: 1, tl: 1, b: 1.15 }, feats: ['crest'], pitch: .9 },
    dilo:    { name: 'Dilophosaurus', plan: 'theropod', H: 1.4, hp: 180, spd: [3, 10], beh: 'aggressive', detect: 110, atk: { dmg: 9, int: 1.1, reach: 3.2 }, value: 380, xp: 30, kg: [350, 500], col: [0x6f8a3a, 0xe0d090, 0xc04020], p: { n: .6, hl: .9, tl: 1, b: .8 }, feats: ['dcrest'], pitch: 1.4 },
    stego:   { name: 'Stegosaurus', plan: 'quad', H: 2.2, hp: 700, spd: [1.8, 6], beh: 'defensive', atk: { dmg: 22, int: 1.6, reach: 5 }, value: 900, xp: 60, kg: [4500, 6800], col: [0x6b6e3e, 0xbcb487, 0xa8502a], p: { n: .3, r: -.3, hl: .55, tl: 1.1, b: 1, back: .35 }, feats: ['plates', 'spikes'], pitch: .7 },
    allo:    { name: 'Allosaurus', plan: 'theropod', H: 2.6, hp: 1100, spd: [2.6, 9.5], beh: 'aggressive', detect: 150, atk: { dmg: 24, int: 1.3, reach: 5.5 }, value: 1500, xp: 90, kg: [1800, 2600], col: [0x7a5a3a, 0xd2b48c, 0x4a2e1e], p: { n: .7, hl: 1.1, tl: 1.05, b: 1 }, feats: ['brow'], pitch: .6 },
    pachy:   { name: 'Pachycephalosaurus', plan: 'theropod', H: 1.5, hp: 380, spd: [2.5, 10], beh: 'defensive', atk: { dmg: 16, int: 1.4, reach: 3.2 }, value: 520, xp: 35, kg: [380, 520], col: [0x8a6a4a, 0xe0c8a0, 0x4f6a8a], p: { n: .5, hl: .8, tl: .9, b: .9 }, feats: ['dome'], mult: { head: 1.2 }, pitch: 1.2 },
    carno:   { name: 'Carnotaurus', plan: 'theropod', H: 2.2, hp: 900, spd: [3, 12], beh: 'aggressive', detect: 150, atk: { dmg: 20, int: 1.1, reach: 4.5 }, value: 1300, xp: 80, kg: [1300, 2100], col: [0xa04a30, 0xe0b090, 0x3a1e14], p: { n: .5, hl: .8, tl: 1.1, b: .9 }, feats: ['horns2'], pitch: .8 },
    anky:    { name: 'Ankylosaurus', plan: 'quad', H: 1.4, hp: 1400, spd: [1.5, 5], beh: 'defensive', atk: { dmg: 26, int: 1.8, reach: 4.5 }, value: 1400, xp: 80, kg: [4800, 7900], col: [0x6a6250, 0xb8a888, 0x3e3628], p: { n: .2, r: -.4, hl: .55, tl: 1.2, b: 1.4, back: .05 }, feats: ['armorplates', 'club'], mult: { body: .45, tail: .3 }, pitch: .6 },
    trike:   { name: 'Triceratops', plan: 'quad', H: 2.0, hp: 1600, spd: [2, 8], beh: 'defensive', atk: { dmg: 32, int: 1.5, reach: 5.5 }, value: 1700, xp: 90, kg: [6100, 9000], col: [0x5c6b4a, 0xc8bc94, 0x8a3a2a], p: { n: .2, r: 0, hl: 1.2, tl: .8, b: 1.15 }, feats: ['frill', 'horns3'], pitch: .55 },
    rex:     { name: 'Tyrannosaurus', plan: 'theropod', H: 3.4, hp: 3200, spd: [2.5, 8.5], beh: 'aggressive', detect: 190, atk: { dmg: 42, int: 1.5, reach: 7 }, value: 3800, xp: 200, kg: [6800, 9500], col: [0x5a4a36, 0xc0a880, 0x2e241a], p: { n: .5, hl: 1.35, tl: 1.05, b: 1.25 }, pitch: .35 },
    raptor:  { name: 'Velociraptor', plan: 'raptor', H: .9, hp: 110, spd: [3.5, 15], beh: 'aggressive', detect: 140, atk: { dmg: 7, int: .7, reach: 2.2 }, value: 300, xp: 25, kg: [18, 32], col: [0x8a5a2a, 0xe8d0a0, 0x3a2a1a], p: { n: .7, hl: .9, tl: 1.2, b: .75 }, feats: ['feathers'], pitch: 2.2 },
    bary:    { name: 'Baryonyx', plan: 'theropod', H: 2.3, hp: 1000, spd: [2.4, 9], beh: 'aggressive', detect: 130, atk: { dmg: 22, int: 1.2, reach: 5 }, value: 1400, xp: 85, kg: [1400, 2000], col: [0x4a6a5a, 0xc8d0b0, 0x2a3a30], p: { n: .9, hl: 1.4, tl: 1.1, b: .9 }, feats: ['snout'], pitch: .75 },
    brachi:  { name: 'Brachiosaurus', plan: 'quad', H: 5.5, hp: 3000, spd: [1.4, 3.5], beh: 'passive', value: 3000, xp: 150, kg: [28000, 45000], col: [0x6a7a6a, 0xc0c8b0, 0x4a5a4a], p: { n: 2.6, r: 2.4, hl: .45, tl: 1.3, b: .85, front: 1.25 }, pitch: .25 },
    ptera:   { name: 'Pteranodon', plan: 'ptero', H: 1.0, hp: 150, spd: [9, 18], beh: 'flyer', detect: 200, atk: { dmg: 10, int: 1.5, reach: 3.5 }, value: 520, xp: 40, kg: [20, 45], col: [0x7a6a5a, 0xe0d8c8, 0xb04a2a], p: { hl: 1 }, feats: ['pcrest'], pitch: 2.6 },
    spino:   { name: 'Spinosaurus', plan: 'theropod', H: 3.2, hp: 3000, spd: [2.4, 8], beh: 'aggressive', detect: 170, atk: { dmg: 38, int: 1.5, reach: 7 }, value: 3600, xp: 190, kg: [7000, 10500], col: [0x5a5a4a, 0xc8b890, 0xa0502a], p: { n: 1, hl: 1.5, tl: 1.3, b: 1.05 }, feats: ['sail', 'snout'], pitch: .4 },
    theri:   { name: 'Therizinosaurus', plan: 'theropod', H: 3.0, hp: 1900, spd: [2, 7.5], beh: 'defensive', atk: { dmg: 34, int: 1.4, reach: 5.5 }, value: 2100, xp: 110, kg: [4000, 5600], col: [0x8a8070, 0xe0d8c8, 0x5a5040], p: { n: 1.4, hl: .55, tl: .7, b: 1.25 }, feats: ['claws', 'feathers'], pitch: .7 },
    utah:    { name: 'Utahraptor', plan: 'raptor', H: 1.6, hp: 340, spd: [3.5, 14], beh: 'aggressive', detect: 150, atk: { dmg: 14, int: .8, reach: 3 }, value: 650, xp: 45, kg: [300, 500], col: [0xc8c0b0, 0xf0ece0, 0x4a4a5a], p: { n: .7, hl: .9, tl: 1.2, b: .85 }, feats: ['feathers'], pitch: 1.6 },
    edmo:    { name: 'Edmontosaurus', plan: 'theropod', H: 2.5, hp: 520, spd: [2.2, 8.5], beh: 'skittish', value: 800, xp: 50, kg: [3500, 5200], col: [0x7a7a6a, 0xd8d0b8, 0x4a4a3a], p: { n: .9, hl: 1.1, tl: 1, b: 1.2 }, feats: ['beak'], pitch: .85 },
    styra:   { name: 'Styracosaurus', plan: 'quad', H: 1.8, hp: 1300, spd: [2, 8.5], beh: 'defensive', atk: { dmg: 28, int: 1.4, reach: 5 }, value: 1500, xp: 85, kg: [2700, 3600], col: [0x7a6a50, 0xd8c8a0, 0x3a5a7a], p: { n: .2, r: 0, hl: 1.1, tl: .8, b: 1.05 }, feats: ['sfrill', 'horn1'], pitch: .6 },
    giga:    { name: 'Giganotosaurus', plan: 'theropod', H: 3.6, hp: 3800, spd: [2.6, 9], beh: 'aggressive', detect: 200, atk: { dmg: 46, int: 1.5, reach: 7.5 }, value: 4200, xp: 220, kg: [7000, 11000], col: [0x8a8a90, 0xe0e0e0, 0x3a3a48], p: { n: .6, hl: 1.4, tl: 1.1, b: 1.15 }, feats: ['brow'], pitch: .32 },
    argo:    { name: 'Argentinosaurus', plan: 'quad', H: 7, hp: 6500, spd: [1.3, 3], beh: 'passive', value: 6000, xp: 300, kg: [65000, 90000], col: [0x7a6a5a, 0xd0c0a8, 0x4a3a2a], p: { n: 2.4, r: 1.5, hl: .4, tl: 1.5, b: 1, front: 1.05 }, pitch: .18 },
    mega:    { name: 'Megaraptor', plan: 'raptor', H: 2.0, hp: 600, spd: [3.6, 14], beh: 'aggressive', detect: 170, atk: { dmg: 20, int: .9, reach: 3.8 }, value: 1000, xp: 60, kg: [900, 1300], col: [0x3a3a3a, 0xa09080, 0xc0402a], p: { n: .7, hl: 1, tl: 1.2, b: .9 }, feats: ['claws'], pitch: 1.2 }
  };
  // part damage multipliers (species may override)
  const PART_MULT = { head: 3, neck: 1.6, heart: 2.5, body: 1, tail: .5, leg: .6, armor: .25, wing: .8 };
  const WEAK_PARTS = { head: 1, heart: 1 };

  // ---------- WEAPONS ----------
  // cls: sniper | assault | shotgun | bow | heavy ; dmg per pellet ; rate shots/s ; zoom max x ; sway 0..2 ; spr spread rad ; spd projectile m/s (0 = hitscan) ; noise alarm radius m
  const WEAPONS = {
    ranger:   { name: 'Ranger M7', cls: 'sniper', price: 0, cur: 'cash', lvl: 1, dmg: 62, rate: .9, mag: 5, rel: 2.6, zoom: 4, sway: 1, spr: 0, noise: 120, desc: 'Reliable bolt-action. Your first rifle.' },
    longreach:{ name: 'Longreach .50', cls: 'sniper', price: 14000, cur: 'cash', lvl: 4, dmg: 150, rate: .65, mag: 4, rel: 3, zoom: 6, sway: .85, spr: 0, noise: 210, desc: 'Heavy-calibre long-range rifle.' },
    thunder:  { name: 'Thunderhead AMR', cls: 'sniper', price: 260, cur: 'amber', lvl: 8, dmg: 300, rate: .55, mag: 5, rel: 3.2, zoom: 8, sway: .75, spr: 0, noise: 260, desc: 'Anti-materiel monster. Stops giants.' },
    carbine:  { name: 'Trail Carbine', cls: 'assault', price: 4500, cur: 'cash', lvl: 2, dmg: 22, rate: 8, mag: 30, rel: 2.2, zoom: 2.5, sway: 1.2, spr: .012, auto: 1, noise: 170, desc: 'Fast-firing carbine for packs.' },
    storm:    { name: 'Stormline AR', cls: 'assault', price: 22000, cur: 'cash', lvl: 6, dmg: 36, rate: 10, mag: 40, rel: 2, zoom: 3, sway: 1.1, spr: .01, auto: 1, noise: 190, desc: 'Battle rifle with a big magazine.' },
    brush:    { name: 'Brushbreaker 12g', cls: 'shotgun', price: 3200, cur: 'cash', lvl: 1, dmg: 17, pel: 9, rate: 1.3, mag: 6, rel: 3, zoom: 1.6, sway: 1, spr: .045, range: 45, noise: 160, desc: 'Close-range stopper. 9 pellets.' },
    twinfang: { name: 'Twin Fang', cls: 'shotgun', price: 120, cur: 'amber', lvl: 5, dmg: 26, pel: 10, rate: 2.6, mag: 2, rel: 1.8, zoom: 1.8, sway: 1, spr: .04, range: 55, noise: 180, desc: 'Double-barrel. Devastating up close.' },
    recurve:  { name: "Hunter's Recurve", cls: 'bow', price: 2500, cur: 'cash', lvl: 1, dmg: 95, rate: 1, mag: 1, rel: .9, zoom: 2, sway: .9, spr: 0, spd: 75, grav: 9.8, noise: 12, desc: 'Silent. Arrows drop with distance.' },
    compound: { name: 'Silent Compound', cls: 'bow', price: 16000, cur: 'cash', lvl: 5, dmg: 180, rate: 1.1, mag: 1, rel: .8, zoom: 3, sway: .7, spr: 0, spd: 100, grav: 9.8, noise: 10, desc: 'Precision bow. Herds never hear it.' },
    venom:    { name: 'Venom Crossbow', cls: 'bow', price: 300, cur: 'amber', lvl: 10, dmg: 150, rate: .8, mag: 1, rel: 1.4, zoom: 4, sway: .7, spr: 0, spd: 110, grav: 6, poison: 45, noise: 10, desc: 'Toxin bolts deal damage over 6s.' },
    rhino:    { name: 'Rhino Launcher', cls: 'heavy', price: 28000, cur: 'cash', lvl: 7, dmg: 340, rate: .4, mag: 1, rel: 3.4, zoom: 2, sway: 1.3, spr: 0, spd: 65, grav: 2, splash: 7, noise: 320, desc: 'Rocket launcher with splash damage.' },
    grizzly:  { name: 'Grizzly LMG', cls: 'heavy', price: 180, cur: 'amber', lvl: 9, dmg: 44, rate: 12, mag: 100, rel: 4.5, zoom: 2.5, sway: 1.6, spr: .016, auto: 1, noise: 240, desc: 'Belt-fed fury. 100 rounds.' }
  };
  const UPGRADES = { dmg: 'Damage', stab: 'Stability', zoom: 'Zoom', rel: 'Reload', cap: 'Capacity' };
  const MAX_UP = 5;
  function upCost(w, stat, lv) { // cost of going lv -> lv+1
    const base = w.cur === 'amber' ? w.price * 160 : Math.max(w.price, 3000);
    return Math.round(base * .22 * Math.pow(lv + 1, 1.45) / 50) * 50 * (stat === 'dmg' ? 1.25 : 1);
  }
  function wStats(id, lv) { // effective stats with upgrade levels
    const w = WEAPONS[id]; if (!w) return null; lv = lv || {};
    const c = k => Math.max(0, Math.min(MAX_UP, lv[k] | 0));
    return Object.assign({}, w, {
      id, dmg: w.dmg * (1 + .16 * c('dmg')), sway: w.sway * (1 - .15 * c('stab')), spr: (w.spr || 0) * (1 - .1 * c('stab')),
      zoom: w.zoom * (1 + .2 * c('zoom')), rel: w.rel * (1 - .1 * c('rel')), mag: Math.max(1, Math.round(w.mag * (1 + .2 * c('cap'))) + (w.mag === 1 ? 0 : 0))
    });
  }
  // ---------- ITEMS ----------
  const ITEMS = {
    medkit: { name: 'Med Kit', desc: 'Restore 60 health.', price: 600, icon: '✚' },
    adren:  { name: 'Adrenaline', desc: '10s: slow time, steady aim, fast reload.', price: 900, icon: '⚡' },
    xray:   { name: 'Hunter Vision', desc: '10s: see weak spots through terrain.', price: 750, icon: '◉' }
  };
  // ---------- REGIONS & HUNTS ----------
  const REGIONS = [
    { id: 'fern', herds: [['galli', 36], ['para', 24]], name: 'Fern Bay', desc: 'Lush lowland coast. A gentle start.', lvl: 1, pal: { grass: 0x5d8a3a, grass2: 0x7aa04a, rock: 0x8a8270, sand: 0xd8c890, sky: 0x9cc8ec, fog: 0xbcd8e8, sun: 0xfff2d8, tree: 0x2f6a2a, water: 0x2a7a9a }, time: 'day' },
    { id: 'ash', herds: [['pachy', 26], ['trike', 18]], name: 'Ashen Highlands', desc: 'Volcanic ridges under smoky skies.', lvl: 3, pal: { grass: 0x6a6a3a, grass2: 0x8a7a4a, rock: 0x4a4440, sand: 0x6a5a4a, sky: 0xc8a080, fog: 0xa08878, sun: 0xffc890, tree: 0x4a5a2a, water: 0x6a3a2a }, time: 'dusk' },
    { id: 'marsh', herds: [['galli', 30], ['brachi', 15]], name: 'Mangrove Marsh', desc: 'Steaming wetlands full of ambushers.', lvl: 6, pal: { grass: 0x3f6a3a, grass2: 0x5a7a3a, rock: 0x5a5a4a, sand: 0x6a6a4a, sky: 0xa8c0a8, fog: 0x98b098, sun: 0xf0f0c0, tree: 0x24502a, water: 0x3a5a4a }, time: 'humid' },
    { id: 'frost', herds: [['edmo', 34], ['styra', 18]], name: 'Frostpeak Isle', desc: 'Snowbound tundra and feathered killers.', lvl: 9, pal: { grass: 0xb8c4c8, grass2: 0xdfe8ec, rock: 0x6a7480, sand: 0xc0c8cc, sky: 0xc8d8ea, fog: 0xdde6ee, sun: 0xf0f4ff, tree: 0x2a4a3a, water: 0x3a5a7a }, time: 'snow' },
    { id: 'titan', herds: [['trike', 22], ['argo', 15]], name: 'Titan Caldera', desc: 'A lost crater where the giants rule.', lvl: 11, pal: { grass: 0x6a5a2a, grass2: 0x8a6a3a, rock: 0x3a2a26, sand: 0x8a6040, sky: 0xe07850, fog: 0xa05a40, sun: 0xffa070, tree: 0x3a4a1a, water: 0xa04020 }, time: 'red' }
  ];
  // t: kill | trophy | cull | survival | boss   (no hunt has a clock: hunts end on objective, death or quit; only versus races are timed)
  // goal: [{sp, n, req}] req: 'weak' (head/heart kill) | 'head' ; spawn: [[sp,count]] ; waves: survival waves, each starts once the last one is down
  const H = (id, region, name, t, goal, spawn, extra) => Object.assign({ id, region, name, t, goal, spawn, reward: { cash: 0, amber: 0, xp: 0 } }, extra || {});
  const HUNTS = [
    // Fern Bay
    H('f1', 'fern', 'First Tracks', 'kill', [{ sp: 'galli', n: 2 }], [['galli', 5]], { brief: 'A Gallimimus herd grazes near camp. Walk out, sneak close and bring two down.' }),
    H('f2', 'fern', 'Crested Herd', 'kill', [{ sp: 'para', n: 3 }], [['para', 5], ['galli', 2]], { brief: 'Parasaurolophus spook easily. Make each shot count.' }),
    H('f3', 'fern', 'Spitters', 'kill', [{ sp: 'dilo', n: 4 }], [['dilo', 4], ['galli', 3]], { brief: 'Dilophosaurus rush anything they spot. Crouch, close in, shoot first.' }),
    H('f4', 'fern', 'Clean Shot', 'trophy', [{ sp: 'galli', n: 2, req: 'weak' }], [['galli', 6]], { brief: 'Trophy hunt: two Gallimimus with head or heart shots.' }),
    H('f5', 'fern', 'Plated Giant', 'trophy', [{ sp: 'stego', n: 1, trophy: 1 }], [['stego', 3], ['para', 2]], { brief: 'A record Stegosaurus roams the island. Track down the marked giant.' }),
    H('f6', 'fern', 'Dusk Ambush', 'survival', [], [['dilo', 3]], { waves: [['dilo', 3], ['dilo', 4], ['dilo', 5]], brief: 'Hold out through three waves of Dilophosaurus attacks.' }),
    H('f7', 'fern', 'Herd Cull', 'cull', [{ sp: '*herb', n: 6 }], [['galli', 7], ['para', 5]], { brief: 'Thin the herds: take six herbivores. Shots spook the whole herd!' }),
    H('f8', 'fern', 'BOSS: Old Scar', 'boss', [{ sp: 'allo', n: 1, boss: 1 }], [['galli', 3]], { boss: { sp: 'allo', name: 'Old Scar', hp: 3.2, size: 1.4 }, brief: 'A scarred Allosaurus rules Fern Bay. End its reign.' }),
    // Ashen Highlands
    H('a1', 'ash', 'Headbutters', 'kill', [{ sp: 'pachy', n: 3 }], [['pachy', 5]], { brief: 'Pachycephalosaurus charge when hurt. Keep distance.' }),
    H('a2', 'ash', 'Horned Wall', 'kill', [{ sp: 'trike', n: 2 }], [['trike', 3], ['pachy', 2]], { brief: 'Triceratops frills deflect shots. Aim past the shield.' }),
    H('a3', 'ash', 'Bull Hunters', 'kill', [{ sp: 'carno', n: 2 }], [['carno', 3]], { brief: 'Carnotaurus are fast and furious.' }),
    H('a4', 'ash', 'Living Tank', 'trophy', [{ sp: 'anky', n: 1, trophy: 1 }], [['anky', 3]], { brief: 'Armor everywhere — find the soft head.' }),
    H('a5', 'ash', 'Heart of Ash', 'trophy', [{ sp: 'trike', n: 2, req: 'weak' }], [['trike', 4]], { brief: 'Two Triceratops, clean kills only.' }),
    H('a6', 'ash', 'Ember Rush', 'survival', [], [['carno', 1], ['pachy', 2]], { waves: [['pachy', 3], ['carno', 1], ['pachy', 3], ['carno', 2]], brief: 'Hold out through four waves. A stand keeps small biters off you.' }),
    H('a7', 'ash', 'Ridge Sweep', 'cull', [{ sp: '*any', n: 7 }], [['pachy', 6], ['carno', 1], ['trike', 1]], { brief: 'Sweep the ridges: seven kills, any species.' }),
    H('a8', 'ash', 'BOSS: Ashmaw', 'boss', [{ sp: 'rex', n: 1, boss: 1 }], [['pachy', 2]], { boss: { sp: 'rex', name: 'Ashmaw', hp: 2.4, size: 1.25 }, brief: 'The volcano tyrant. Bring heavy firepower.' }),
    // Mangrove Marsh
    H('m1', 'marsh', 'Pack Tactics', 'kill', [{ sp: 'raptor', n: 6 }], [['raptor', 8]], { brief: 'Velociraptors hunt in packs. Don\'t let them flank you.' }),
    H('m2', 'marsh', 'Sky Divers', 'kill', [{ sp: 'ptera', n: 3 }], [['ptera', 4]], { brief: 'Pteranodons dive from above. Lead your shots.' }),
    H('m3', 'marsh', 'River Fisher', 'kill', [{ sp: 'bary', n: 2 }], [['bary', 3]], { brief: 'Baryonyx stalk the shallows.' }),
    H('m4', 'marsh', 'Gentle Giant', 'trophy', [{ sp: 'brachi', n: 1, trophy: 1 }], [['brachi', 2], ['raptor', 3]], { brief: 'A colossal Brachiosaurus. A once-in-a-lifetime trophy.' }),
    H('m5', 'marsh', 'Silent Marsh', 'trophy', [{ sp: 'raptor', n: 4, req: 'head' }], [['raptor', 7]], { brief: 'Four raptor headshots.' }),
    H('m6', 'marsh', 'Swamp Siege', 'survival', [], [['raptor', 4]], { waves: [['raptor', 5], ['ptera', 2], ['raptor', 6], ['bary', 1]], brief: 'Find a stand or a blind and hold it through four waves.' }),
    H('m7', 'marsh', 'Mud Run', 'cull', [{ sp: '*any', n: 9 }], [['raptor', 6], ['ptera', 3]], { brief: 'Clear the mud flats: nine kills.' }),
    H('m8', 'marsh', 'BOSS: Marsh King', 'boss', [{ sp: 'spino', n: 1, boss: 1 }], [['raptor', 3]], { boss: { sp: 'spino', name: 'Marsh King', hp: 2.6, size: 1.25 }, brief: 'The sail-backed king of the marsh.' }),
    // Frostpeak Isle
    H('p1', 'frost', 'Tundra Herd', 'kill', [{ sp: 'edmo', n: 3 }], [['edmo', 6]], { brief: 'Edmontosaurus migrate across the ice.' }),
    H('p2', 'frost', 'White Death', 'kill', [{ sp: 'utah', n: 4 }], [['utah', 5]], { brief: 'Utahraptors blend into the snow.' }),
    H('p3', 'frost', 'Spiked Crowns', 'kill', [{ sp: 'styra', n: 2 }], [['styra', 3], ['edmo', 2]], { brief: 'Styracosaurus defend their herd fiercely.' }),
    H('p4', 'frost', 'Scythe Claws', 'trophy', [{ sp: 'theri', n: 1, trophy: 1 }], [['theri', 3]], { brief: 'A huge Therizinosaurus. Mind the claws.' }),
    H('p5', 'frost', 'Cold Precision', 'trophy', [{ sp: 'edmo', n: 3, req: 'weak' }], [['edmo', 6]], { brief: 'Three clean Edmontosaurus kills.' }),
    H('p6', 'frost', 'Blizzard', 'survival', [], [['utah', 3]], { waves: [['utah', 4], ['utah', 4], ['theri', 1], ['utah', 6]], brief: 'Survive four waves in the storm.' }),
    H('p7', 'frost', 'Frozen Tally', 'cull', [{ sp: '*any', n: 9 }], [['edmo', 5], ['utah', 4]], { brief: 'Nine kills on the ice, any species.' }),
    H('p8', 'frost', 'BOSS: Frostfang', 'boss', [{ sp: 'giga', n: 1, boss: 1 }], [['utah', 3]], { boss: { sp: 'giga', name: 'Frostfang', hp: 2.6, size: 1.25 }, brief: 'The ice titan. Nothing survives its bite.' }),
    // Titan Caldera
    H('t1', 'titan', 'Crater Stalkers', 'kill', [{ sp: 'mega', n: 4 }], [['mega', 5]], { brief: 'Megaraptors roam the crater rim.' }),
    H('t2', 'titan', 'Earthshaker', 'trophy', [{ sp: 'argo', n: 1, trophy: 1 }], [['argo', 2], ['mega', 2]], { brief: 'The largest animal ever to walk. Bring it down.' }),
    H('t3', 'titan', 'Tyrant Valley', 'kill', [{ sp: 'rex', n: 2 }], [['rex', 2], ['mega', 2]], { brief: 'Two Tyrannosaurus share this valley.' }),
    H('t4', 'titan', 'Last Stand', 'survival', [], [['mega', 3]], { waves: [['mega', 4], ['carno', 2], ['mega', 5], ['rex', 1], ['mega', 6]], brief: 'Survive five waves of the caldera\'s worst.' }),
    H('t5', 'titan', 'Apex Gauntlet', 'cull', [{ sp: '*carn', n: 7 }], [['mega', 4], ['carno', 2], ['spino', 1]], { brief: 'Run the gauntlet: seven predators.' }),
    H('t6', 'titan', 'BOSS: Behemoth', 'boss', [{ sp: 'rex', n: 1, boss: 1 }], [['mega', 3]], { boss: { sp: 'rex', name: 'Behemoth', hp: 3.2, size: 1.5, armor: .8 }, brief: 'The alpha of all predators. The final hunt.' })
  ];
  // rewards scale with region index
  HUNTS.forEach(h => { const ri = REGIONS.findIndex(r => r.id === h.region); const k = Math.pow(1.75, ri);
    const m = { kill: 1, trophy: 1.3, cull: 1.25, survival: 1.4 + .05 * ((h.waves || []).length - 3), boss: 3 }[h.t];
    h.reward = { cash: Math.round(900 * k * m / 50) * 50, amber: h.t === 'boss' ? 25 + ri * 10 : (h.t === 'trophy' ? 5 : 2), xp: Math.round(120 * k * m) }; delete h.time; });
  const HERB = { galli: 1, para: 1, stego: 1, pachy: 1, anky: 1, trike: 1, brachi: 1, edmo: 1, styra: 1, argo: 1, theri: 1 };
  function goalMatch(goalSp, sp) { if (goalSp === '*any') return true; if (goalSp === '*herb') return !!HERB[sp]; if (goalSp === '*carn') return !HERB[sp]; return goalSp === sp; }
  const XP_LEVELS = []; for (let i = 0, t = 0; i < 40; i++) { XP_LEVELS.push(t); t += Math.round(300 * Math.pow(1.25, i)); }
  function levelFor(xp) { let l = 1; while (l < XP_LEVELS.length && xp >= XP_LEVELS[l]) l++; return l; }
  const VERSUS_TIME = 180;
  const api = { SPECIES, PART_MULT, WEAK_PARTS, WEAPONS, UPGRADES, MAX_UP, upCost, wStats, ITEMS, REGIONS, HUNTS, HERB, goalMatch, XP_LEVELS, levelFor, VERSUS_TIME, VERSION: 1 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PS_DATA = api;
})(typeof self !== 'undefined' ? self : this);
