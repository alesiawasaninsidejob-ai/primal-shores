// Menus, progression, save data, armory, store, lodge, multiplayer lobby.
(function () {
  'use strict';
  const D = PS_DATA, SIM = PS_SIM, WR = PS_WORLD, AU = PS_AUDIO, G = PS_GAME, NET = PS_NET, M = PS_MODELS;
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => '$' + Math.round(n).toLocaleString();
  // ---------- save ----------
  const KEY = 'primalShores.save.v1';
  function fresh() { return { v: 1, name: 'Hunter', cash: 3000, amber: 15, xp: 0, weapons: { ranger: { lv: {} } }, loadout: ['ranger', null, null], items: { medkit: 3, adren: 2, xray: 3 }, hunts: {}, trophies: {}, stats: { kills: 0, weak: 0, shots: 0, hits: 0, hunts: 0, wins: 0, bosses: 0, time: 0, mp: 0, mpWins: 0 }, settings: { music: .55, sfx: .85, sens: 1, quality: 'med', invert: false }, daily: '', server: '', created: Date.now() }; }
  let save;
  function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) { const f = fresh(); save = Object.assign(f, s); save.settings = Object.assign(f.settings, s.settings || {}); save.stats = Object.assign(f.stats, s.stats || {}); save.items = Object.assign(f.items, s.items || {}); return; } } catch (e) {} save = fresh(); }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} }
  G.onSave = persist;
  const level = () => D.levelFor(save.xp);
  // ---------- screens ----------
  let cur = 'title';
  function show(id) { cur = id; $$('.screen').forEach(s => s.classList.toggle('hidden', s.id !== 's-' + id)); $('#topbar').classList.toggle('hidden', id === 'title' && false); topbar(); if (RENDER[id]) RENDER[id](); }
  function topbar() { const l = level(), a = D.XP_LEVELS[l - 1] || 0, b = D.XP_LEVELS[l] || a + 1; $('#topbar').innerHTML = `<div class="lvl"><b>${l}</b><div class="xp"><i style="width:${Math.min(100, (save.xp - a) / (b - a) * 100)}%"></i></div></div><div class="cur cash">${money(save.cash)}</div><div class="cur amber"><i class="amb"></i>${save.amber}</div>`; }
  function toast(t, cls) { const d = document.createElement('div'); d.className = 'toast ' + (cls || ''); d.textContent = t; $('#toasts').appendChild(d); setTimeout(() => d.remove(), 2600); }
  function modal(html, btns) { const m = $('#modal'); m.innerHTML = `<div class="card">${html}<div class="btnrow">${(btns || [{ t: 'OK' }]).map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${b.t}</button>`).join('')}</div></div>`; m.classList.remove('hidden');
    m.querySelectorAll('button[data-i]').forEach(el => el.onclick = () => { AU.ui(); m.classList.add('hidden'); const b = (btns || [])[+el.dataset.i]; b && b.fn && b.fn(); }); }
  document.addEventListener('pointerdown', () => AU.init(), { capture: true });
  document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) { AU.ui(); show(b.dataset.go); } });
  const RENDER = {};
  // ---------- icons ----------
  const ICON = { sniper: 'M2 13h30l4-2h18v3H36l-3 2h-6l-2 5h-5l1-5H2z M18 9h12v3H18z', assault: 'M4 12h28l3-2h17v3H35l-1 1h-4l-1 7h-5l2-6h-6l-2 4h-4l1-4H4z M12 9h10v2H12z', shotgun: 'M3 12h26l3-1h22v4H30l-4 1h-5l-2 4h-6l2-4H3z', bow: 'M10 2c12 6 12 22 0 28 M10 2v28 M4 16h40 l-4-2 v4z', heavy: 'M2 10h44v6H2z M20 16h6v6h-6z M46 9h6v8h-6z M10 7h8v3h-8z' };
  const wIcon = (cls) => `<svg viewBox="0 0 56 32" class="wicon"><path d="${ICON[cls]}" fill="currentColor" stroke="currentColor" stroke-width="${cls === 'bow' ? 2 : 0}" fill-opacity="${cls === 'bow' ? 0 : 1}"/></svg>`;
  const TYPE_IC = { kill: '🎯', trophy: '🏆', cull: '🦴', survival: '🛡', boss: '💀' };
  // ---------- title ----------
  RENDER.title = () => { menuScene(bestRegion()); dailyCheck(); updUnlockBtn(); };
  // optional shortcut: give this save every weapon (levels / prices skipped); upgrades stay purchasable
  function allGunsOwned() { return Object.keys(D.WEAPONS).every(id => save.weapons[id]); }
  function unlockAllGuns() { for (const id of Object.keys(D.WEAPONS)) if (!save.weapons[id]) save.weapons[id] = { lv: {} }; save.allGuns = true; persist(); updUnlockBtn(); AU.coin(); toast('All guns unlocked — check the Armory', 'gold'); }
  function updUnlockBtn() { const b = $('#unlockGuns'); if (!b) return; const done = allGunsOwned(); b.disabled = done; b.classList.toggle('done', done); b.textContent = done ? '✓ All guns unlocked' : '🔓 Unlock all guns'; }
  function bestRegion() { const i = D.REGIONS.findIndex(R => D.HUNTS.some(h => h.region === R.id && !(save.hunts[h.id] && save.hunts[h.id].done))); return i < 0 ? D.REGIONS.length - 1 : i; } // first region with hunts left to do
  function dailyCheck() { const d = new Date().toDateString(); if (save.daily === d) return; save.daily = d; const c = 500 + level() * 250; save.cash += c; save.amber += 3; persist(); topbar(); setTimeout(() => modal(`<h2>Daily Supply Drop</h2><p>Welcome back, ${esc(save.name)}!</p><p class="big">${money(c)} &nbsp; <i class="amb"></i>3</p>`), 400); }
  // ---------- map ----------
  let mapRegion = 0;
  // every region, its hunts and its boss are open from the start (any save); weapons still unlock through levels
  function regionOpen(i) { return i >= 0 && i < D.REGIONS.length; }
  function huntOpen(h) { return !!h; }
  RENDER.map = () => {
    const R = D.REGIONS[mapRegion], open = regionOpen(mapRegion), hs = D.HUNTS.filter(h => h.region === R.id);
    const stars = hs.reduce((a, h) => a + ((save.hunts[h.id] || {}).stars || 0), 0);
    $('#s-map').innerHTML = `<div class="hdr"><button class="back" data-go="title">‹</button><h1>Hunting Grounds</h1></div>
      <div class="tabs">${D.REGIONS.map((r, i) => `<button class="tab ${i === mapRegion ? 'on' : ''} ${regionOpen(i) ? '' : 'lock'}" data-r="${i}">${regionOpen(i) ? '' : '🔒 '}${r.name}</button>`).join('')}</div>
      <div class="mapwrap"><canvas id="islandMap" width="360" height="360"></canvas><div class="mapinfo"><h2>${R.name}</h2><p>${R.desc}</p><p class="dim">★ ${stars}/${hs.length * 3} · suggested level ${R.lvl}</p></div></div>
      <div class="hunts">${hs.map((h, i) => { const s = save.hunts[h.id] || {}, ok = huntOpen(h); return `<button class="hunt ${ok ? '' : 'lock'} ${h.t}" data-h="${h.id}"><span class="ti">${ok ? TYPE_IC[h.t] : '🔒'}</span><span class="hn"><b>${i + 1}. ${h.name}</b><small>${h.brief || ''}</small></span><span class="st">${'★'.repeat(s.stars || 0)}${'☆'.repeat(3 - (s.stars || 0))}<small>${money(h.reward.cash)}</small></span></button>`; }).join('')}</div>`;
    $$('#s-map .tab').forEach(b => b.onclick = () => { AU.ui(); mapRegion = +b.dataset.r; RENDER.map(); menuScene(mapRegion); });
    $$('#s-map .hunt').forEach(b => b.onclick = () => { AU.ui(); const h = SIM.huntById(b.dataset.h); if (!huntOpen(h)) { toast(regionOpen(mapRegion) ? 'Complete the previous hunt first' : 'Region locked', 'warn'); return; } brief(h); });
    drawIsland($('#islandMap'), mapRegion, hs);
  };
  function drawIsland(c, ri, hs) { const R = D.REGIONS[ri], T = SIM.terrain(SIM.strSeed(R.id + ':map') % 100000, ri), g = c.getContext('2d'), W = c.width, img = g.createImageData(W, W), pal = R.pal;
    const col = (h) => { const cc = new THREE.Color(h < SIM.WATER ? pal.water : (h < SIM.WATER + 1.2 ? pal.sand : (h > 30 ? pal.rock : pal.grass))); if (h >= SIM.WATER + 1.2 && h <= 30) cc.lerp(new THREE.Color(pal.grass2), Math.min(1, (h - 4) / 26)); if (h < SIM.WATER) cc.multiplyScalar(.7 + Math.max(-.3, h / 40)); return cc; };
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const wx = (x / W - .5) * 940, wz = (y / W - .5) * 940, h = T.h(wx, wz), hx = T.h(wx + 3, wz); const cc = col(h).multiplyScalar(1 + (hx - h) * .06); const k = (y * W + x) * 4; img.data[k] = cc.r * 255; img.data[k + 1] = cc.g * 255; img.data[k + 2] = cc.b * 255; img.data[k + 3] = 255; }
    g.putImageData(img, 0, 0); g.font = 'bold 13px sans-serif'; g.textAlign = 'center';
    hs.forEach((h, i) => { const a = i / hs.length * Math.PI * 2 - Math.PI / 2, r = h.t === 'boss' ? 0 : W * .3; const x = W / 2 + Math.cos(a) * r, y = W / 2 + Math.sin(a) * r, s = save.hunts[h.id] || {};
      g.fillStyle = s.done ? '#ffd040' : (huntOpen(h) ? '#ffffff' : '#777'); g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, h.t === 'boss' ? 14 : 10, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#000'; g.fillText(h.t === 'boss' ? '☠' : String(i + 1), x, y + 5); }); }
  // ---------- briefing ----------
  let briefHunt = null;
  function brief(h) { briefHunt = h; show('brief'); }
  RENDER.brief = () => { const h = briefHunt; if (!h) return show('map'); const s = save.hunts[h.id] || {}, R = D.REGIONS.find(r => r.id === h.region);
    const goals = h.t === 'survival' ? [`Survive all ${h.waves.length} waves`] : h.goal.map(g => { const sp = g.sp[0] === '*' ? { '*any': 'any dinosaur', '*herb': 'herbivores', '*carn': 'predators' }[g.sp] : D.SPECIES[g.sp].name; return `${g.boss ? 'Defeat ' + h.boss.name + ' (' + sp + ')' : (g.trophy ? 'Trophy: ' : 'Kill ') + (g.boss ? '' : g.n + ' × ' + sp)}${g.req === 'weak' ? ' — head or heart kills' : g.req === 'head' ? ' — headshots' : ''}`; });
    const species = [...new Set(h.spawn.map(s => s[0]).concat(h.boss ? [h.boss.sp] : []).concat(h.waves ? h.waves.map(w => w[0]) : []))];
    $('#s-brief').innerHTML = `<div class="hdr"><button class="back" data-go="map">‹</button><h1>${TYPE_IC[h.t]} ${esc(h.name)}</h1></div>
     <div class="briefgrid"><div class="card"><p class="dim">${R.name} · ${h.t.toUpperCase()} · no time limit</p><p>${esc(h.brief)}</p><h3>Objectives</h3><ul>${goals.map(g => `<li>${esc(g)}</li>`).join('')}</ul>
      <h3>Wildlife</h3><div class="chips">${species.map(sp => `<span class="chip ${D.HERB[sp] ? 'herb' : 'carn'}">${D.SPECIES[sp].name}</span>`).join('')}</div>
      <h3>Rewards</h3><p>${money(h.reward.cash)} · <i class="amb"></i>${h.reward.amber}${s.done ? '' : ' (×2 first clear)'} · ${h.reward.xp} XP · plus kill bounties</p><p class="dim">Best: ${'★'.repeat(s.stars || 0)}${'☆'.repeat(3 - (s.stars || 0))} — ★ clear · ★ 55%+ accuracy · ★ half your kills clean (head/heart)</p></div>
     <div class="card"><h3>Loadout</h3><div class="slots">${[0, 1, 2].map(i => { const id = save.loadout[i], W = id && D.WEAPONS[id]; return `<button class="slot" data-s="${i}">${W ? wIcon(W.cls) + `<b>${W.name}</b>` : '<b>— empty —</b>'}<small>Slot ${i + 1} · tap to change</small></button>`; }).join('')}</div>
      <h3>Supplies</h3><div class="supplies">${Object.keys(D.ITEMS).map(k => `<div class="sup"><b>${D.ITEMS[k].icon}</b> ${D.ITEMS[k].name} ×${save.items[k]}<button class="btn sm" data-buy="${k}">+1 ${money(D.ITEMS[k].price)}</button></div>`).join('')}</div>
      <button class="btn big go" id="goHunt">START HUNT</button></div></div>`;
    $$('#s-brief .slot').forEach(b => b.onclick = () => { AU.ui(); cycleSlot(+b.dataset.s); RENDER.brief(); });
    $$('#s-brief [data-buy]').forEach(b => b.onclick = () => { buyItem(b.dataset.buy, 1); RENDER.brief(); });
    $('#goHunt').onclick = () => { AU.ui(); startSolo(h.id); };
  };
  function cycleSlot(i) { const owned = Object.keys(D.WEAPONS).filter(id => save.weapons[id]); const curId = save.loadout[i]; const opts = owned.filter(id => !save.loadout.includes(id) || id === curId); if (i > 0) opts.push(null);
    let k = opts.indexOf(curId); k = (k + 1) % opts.length; save.loadout[i] = opts[k]; if (!save.loadout.filter(Boolean).length) save.loadout[0] = owned[0]; persist(); }
  function buyItem(k, n) { const c = D.ITEMS[k].price * n; if (save.cash < c) { toast('Not enough cash', 'warn'); AU.dry(); return false; } save.cash -= c; save.items[k] += n; AU.coin(); persist(); topbar(); return true; }
  // ---------- play ----------
  function startSolo(hid, seed) { hideMenus(); G.start({ hunt: hid, mode: 'solo', save, seed, onEnd: (res, extra) => { if (extra && extra.restart) return startSolo(extra.restart); if (!res) return backToMenu('map'); results(res, 1); } }); }
  function hideMenus() { $('#ui').classList.add('hidden'); G.menuFrame = null; menuBg = null; }
  let blockClick = 0; document.addEventListener('click', e => { if (performance.now() < blockClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  function backToMenu(scr) { blockClick = performance.now() + 450; $('#ui').classList.remove('hidden'); AU.setMode('menu'); show(scr || 'title'); }
  // ---------- results / rewards ----------
  function applyResult(res, me) { const p = res.players[me]; if (!p) return null; const h = SIM.huntById(res.hunt); const mp = res.mode !== 'solo';
    const vsWin = res.mode === 'versus' && String(res.winner) === String(me); const win = res.mode === 'versus' ? vsWin : res.win; const prev = save.hunts[h.id] || {};
    const acc = p.shots ? p.hits / p.shots : 0, kills = p.kills.length;
    let stars = 0; if (res.mode !== 'versus' && win) { stars = 1 + (acc >= .55 ? 1 : 0) + (kills && p.weak / kills >= .5 ? 1 : 0); }
    let cash = p.cash, amber = 0, xp = p.xp;
    if (res.mode === 'versus') { cash += Math.round(h.reward.cash * (vsWin ? 1 : .4)); xp += Math.round(h.reward.xp * (vsWin ? 1 : .5)); amber += vsWin ? 3 : 1; }
    else if (win) { cash += h.reward.cash; xp += h.reward.xp; amber += h.reward.amber * (prev.done ? 1 : 2); if (stars === 3 && (prev.stars || 0) < 3) amber += 5; }
    else xp += Math.round(h.reward.xp * .15);
    const before = level(); save.cash += cash; save.amber += amber; save.xp += xp; const after = level(); let lvUp = after > before; if (lvUp) { save.amber += 5 * (after - before); amber += 5 * (after - before); }
    if (res.mode !== 'versus' && win) save.hunts[h.id] = { done: true, stars: Math.max(prev.stars || 0, stars), best: Math.min(prev.best || 1e9, res.time) };
    const st = save.stats; st.kills += kills; st.weak += p.weak; st.shots += p.shots; st.hits += p.hits; st.hunts++; if (win) st.wins++; st.time += res.time; if (mp) { st.mp++; if (vsWin || (res.mode === 'coop' && res.win)) st.mpWins++; }
    const newT = [];
    for (const k of p.kills) { const t = save.trophies[k.sp] || (save.trophies[k.sp] = { count: 0, kg: 0, clean: 0, trophy: 0, bosses: [], first: Date.now() }); if (!t.count) newT.push(k.sp); t.count++; if (k.kg > t.kg) t.kg = k.kg; if (k.weak) t.clean++; if (k.trophy) t.trophy++; if (k.boss) { st.bosses++; if (k.name && !t.bosses.includes(k.name)) t.bosses.push(k.name); } }
    persist(); return { win, stars, cash, amber, xp, lvUp, level: after, acc, kills, newT, p, vsWin };
  }
  let lastRes = null;
  function results(res, me, board) { blockClick = performance.now() + 450; const r = applyResult(res, me); lastRes = { res, me, board, r }; $('#ui').classList.remove('hidden'); AU.setMode('menu'); show('results'); }
  RENDER.results = () => { if (!lastRes) return; const { res, me, board, r } = lastRes, h = SIM.huntById(res.hunt), mp = res.mode !== 'solo';
    const reason = { complete: 'All objectives complete', survived: 'You survived!', timeout: 'Time ran out', killed: 'You were killed', time: 'Time!' }[res.reason] || res.reason;
    const others = Object.entries(res.players).sort((a, b) => b[1].score - a[1].score);
    $('#s-results').innerHTML = `<div class="results card"><h1 class="${r && r.win ? 'win' : 'lose'}">${res.mode === 'versus' ? (r && r.vsWin ? 'VICTORY' : 'DEFEAT') : (r && r.win ? 'HUNT COMPLETE' : 'HUNT FAILED')}</h1><p class="dim">${esc(h.name)} — ${reason} · ${res.time}s</p>
      ${res.mode !== 'versus' ? `<div class="stars">${[0, 1, 2].map(i => `<span class="${r && i < r.stars ? 'on' : ''}">★</span>`).join('')}</div>` : ''}
      ${r ? `<div class="rew"><div><b>${money(r.cash)}</b><small>Cash</small></div><div><b><i class="amb"></i>${r.amber}</b><small>Amber</small></div><div><b>${r.xp}</b><small>XP</small></div><div><b>${Math.round(r.acc * 100)}%</b><small>Accuracy</small></div></div>
      ${r.lvUp ? `<p class="gold">LEVEL UP! You are now level ${r.level}</p>` : ''}${r.newT.length ? `<p class="gold">New lodge trophies: ${r.newT.map(s => D.SPECIES[s].name).join(', ')}</p>` : ''}
      <p class="dim bounty">Kill bounties ${money(r.p.cash)}${r.win || res.mode === 'versus' ? ' · hunt reward ' + money(r.cash - r.p.cash) : ''} · total ${money(r.cash)}</p>
      <div class="kills">${r.p.kills.map(k => `<div><span>${D.SPECIES[k.sp].name}${k.trophy ? ' 🏆' : ''}${k.boss ? ' 💀' : ''}</span><span>${k.kg.toLocaleString()} kg</span><span class="${k.weak ? 'gold' : ''}">${k.part}</span><span>${money(k.cash)}</span></div>`).join('') || '<div class="dim">No kills</div>'}</div>` : ''}
      ${mp ? `<h3>Match</h3><div class="lb">${others.map(([id, p], i) => `<div class="${String(id) === String(me) ? 'me' : ''}"><span>${i + 1}. ${esc(p.name)}</span><span>${p.kills.length} kills</span><span>${p.score} pts</span></div>`).join('')}</div>` : ''}
      ${board ? `<h3>Room leaderboard</h3>${boardHtml(board)}` : ''}
      <div class="btnrow">${mp ? `<button class="btn big" id="rLobby">Back to lobby</button>` : `<button class="btn" id="rRetry">Retry</button><button class="btn big" id="rCont">Continue</button>`}</div></div>`;
    if (mp) $('#rLobby').onclick = () => { AU.ui(); NET.send({ t: 'lobby' }); show('lobby'); };
    else { $('#rRetry').onclick = () => { AU.ui(); startSolo(res.hunt); }; $('#rCont').onclick = () => { AU.ui(); show('map'); }; }
  };
  function boardHtml(b) { const rows = Object.entries(b).sort((a, b) => b[1].wins - a[1].wins || b[1].pts - a[1].pts); return `<div class="lb">${rows.map(([n, s], i) => `<div><span>${i + 1}. ${esc(n)}</span><span>${s.wins} wins</span><span>${s.pts} pts</span><span>${s.games} games</span></div>`).join('') || '<div class="dim">No matches yet</div>'}</div>`; }
  // ---------- armory ----------
  let armSel = 'ranger', armTab = 'all';
  RENDER.armory = () => { const ids = Object.keys(D.WEAPONS).filter(id => armTab === 'all' || D.WEAPONS[id].cls === armTab), W0 = D.WEAPONS[armSel], own = save.weapons[armSel], lv = own ? own.lv : {}, W = D.wStats(armSel, lv), Wmax = D.wStats(armSel, { dmg: 5, stab: 5, zoom: 5, rel: 5, cap: 5 });
    const bar = (v, max, v2) => `<div class="sbar"><i style="width:${Math.min(100, v / max * 100)}%"></i><em style="width:${Math.min(100, (v2 || v) / max * 100)}%"></em></div>`;
    const stats = [['Damage', W.dmg * (W.pel || 1), 1000, Wmax.dmg * (W.pel || 1), Math.round(W.dmg) + (W.pel ? '×' + W.pel : '')], ['Stability', 2 - W.sway, 2, 2 - Wmax.sway, Math.round((2 - W.sway) * 50)], ['Zoom', W.zoom, 10, Wmax.zoom, W.zoom.toFixed(1) + 'x'], ['Reload', 5 - W.rel, 5, 5 - Wmax.rel, W.rel.toFixed(1) + 's'], ['Capacity', W.mag, 120, Wmax.mag, W.mag], ['Fire rate', W.rate, 12, W.rate, W.rate + '/s']];
    $('#s-armory').innerHTML = `<div class="hdr"><button class="back" data-go="title">‹</button><h1>Armory</h1></div>
     <div class="tabs">${['all', 'sniper', 'assault', 'shotgun', 'bow', 'heavy'].map(t => `<button class="tab ${t === armTab ? 'on' : ''}" data-t="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
     <div class="armgrid"><div class="wlist">${ids.map(id => { const w = D.WEAPONS[id], o = save.weapons[id]; return `<button class="wcard ${id === armSel ? 'on' : ''} ${o ? 'own' : ''}" data-w="${id}">${wIcon(w.cls)}<b>${w.name}</b><small>${o ? (save.loadout.includes(id) ? 'EQUIPPED' : 'OWNED') : (w.cur === 'amber' ? '◆ ' + w.price : money(w.price)) + (level() < w.lvl ? ' · Lv ' + w.lvl : '')}</small></button>`; }).join('')}</div>
     <div class="card wdetail"><div class="wbig">${wIcon(W0.cls)}</div><h2>${W0.name}</h2><p class="dim">${W0.cls.toUpperCase()} · ${W0.desc}${W0.splash ? ' · Splash ' + W0.splash + 'm' : ''}${W0.noise < 30 ? ' · Silent' : ''}</p>
      <div class="stats">${stats.map(s => `<div class="srow"><span>${s[0]}</span>${bar(s[1], s[2], s[3])}<b>${s[4]}</b></div>`).join('')}</div>
      ${own ? `<h3>Upgrades</h3><div class="ups">${Object.keys(D.UPGRADES).map(k => { const l = lv[k] | 0, c = D.upCost(W0, k, l); return `<div class="up"><span>${D.UPGRADES[k]}</span><span class="pips">${[0, 1, 2, 3, 4].map(i => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</span>${l >= D.MAX_UP ? '<b class="dim">MAX</b>' : `<button class="btn sm" data-up="${k}">${money(c)}</button>`}</div>`; }).join('')}</div>
        <div class="btnrow">${[0, 1, 2].map(i => `<button class="btn sm ${save.loadout[i] === armSel ? 'on' : ''}" data-eq="${i}">Slot ${i + 1}</button>`).join('')}</div>`
      : `<button class="btn big" id="buyW">${level() < W0.lvl ? 'Requires level ' + W0.lvl : 'Buy ' + (W0.cur === 'amber' ? '◆ ' + W0.price : money(W0.price))}</button>`}</div></div>`;
    $$('#s-armory .tab').forEach(b => b.onclick = () => { AU.ui(); armTab = b.dataset.t; RENDER.armory(); });
    $$('#s-armory .wcard').forEach(b => b.onclick = () => { AU.ui(); armSel = b.dataset.w; RENDER.armory(); });
    $$('#s-armory [data-up]').forEach(b => b.onclick = () => { const k = b.dataset.up, l = lv[k] | 0, c = D.upCost(W0, k, l); if (save.cash < c) { toast('Not enough cash', 'warn'); AU.dry(); return; } save.cash -= c; lv[k] = l + 1; own.lv = lv; AU.coin(); persist(); topbar(); RENDER.armory(); });
    $$('#s-armory [data-eq]').forEach(b => b.onclick = () => { AU.ui(); const i = +b.dataset.eq; const j = save.loadout.indexOf(armSel); if (j >= 0) save.loadout[j] = save.loadout[i]; save.loadout[i] = armSel; if (!save.loadout[0]) { save.loadout[0] = save.loadout.find(Boolean); } persist(); RENDER.armory(); });
    const bw = $('#buyW'); if (bw) bw.onclick = () => { if (level() < W0.lvl) { toast('Reach level ' + W0.lvl + ' to unlock', 'warn'); return; } const bal = W0.cur === 'amber' ? save.amber : save.cash; if (bal < W0.price) { toast('Not enough ' + (W0.cur === 'amber' ? 'amber' : 'cash'), 'warn'); AU.dry(); return; }
      if (W0.cur === 'amber') save.amber -= W0.price; else save.cash -= W0.price; save.weapons[armSel] = { lv: {} }; const e = save.loadout.indexOf(null); if (e >= 0) save.loadout[e] = armSel; AU.coin(); persist(); topbar(); toast(W0.name + ' purchased!', 'good'); RENDER.armory(); };
  };
  // ---------- store ----------
  RENDER.store = () => { $('#s-store').innerHTML = `<div class="hdr"><button class="back" data-go="title">‹</button><h1>Outfitter</h1></div><p class="dim center">Everything here is bought with currency earned while hunting. No real money.</p>
    <div class="storegrid">${Object.keys(D.ITEMS).map(k => { const it = D.ITEMS[k]; return `<div class="card item"><div class="iic">${it.icon}</div><h3>${it.name}</h3><p class="dim">${it.desc}</p><p>Owned: ${save.items[k]}</p><div class="btnrow"><button class="btn sm" data-b="${k}" data-n="1">1 · ${money(it.price)}</button><button class="btn sm" data-b="${k}" data-n="5">5 · ${money(it.price * 5 * .9)}</button></div></div>`; }).join('')}
     <div class="card item"><div class="iic">📦</div><h3>Hunter's Bundle</h3><p class="dim">3 of every supply.</p><button class="btn sm" id="bundle"><i class="amb"></i>12</button></div>
     <div class="card item"><div class="iic">💰</div><h3>Amber Exchange</h3><p class="dim">Trade 10 amber for ${money(3000)}.</p><button class="btn sm" id="exch"><i class="amb"></i>10</button></div></div>`;
    $$('#s-store [data-b]').forEach(b => b.onclick = () => { const k = b.dataset.b, n = +b.dataset.n; const c = Math.round(D.ITEMS[k].price * n * (n > 1 ? .9 : 1)); if (save.cash < c) { toast('Not enough cash', 'warn'); AU.dry(); return; } save.cash -= c; save.items[k] += n; AU.coin(); persist(); topbar(); RENDER.store(); });
    $('#bundle').onclick = () => { if (save.amber < 12) { toast('Not enough amber', 'warn'); return; } save.amber -= 12; for (const k in save.items) save.items[k] += 3; AU.coin(); persist(); topbar(); RENDER.store(); };
    $('#exch').onclick = () => { if (save.amber < 10) { toast('Not enough amber', 'warn'); return; } save.amber -= 10; save.cash += 3000; AU.coin(); persist(); topbar(); RENDER.store(); };
  };
  // ---------- lodge ----------
  let lodge = null;
  RENDER.lodge = () => { const all = Object.keys(D.SPECIES), have = all.filter(s => save.trophies[s] && save.trophies[s].count), st = save.stats;
    $('#s-lodge').innerHTML = `<div class="hdr"><button class="back" data-go="title">‹</button><h1>Trophy Lodge</h1></div>
     <div class="lstats"><div><b>${have.length}/${all.length}</b><small>Species</small></div><div><b>${st.kills}</b><small>Kills</small></div><div><b>${st.kills ? Math.round(st.weak / st.kills * 100) : 0}%</b><small>Clean kills</small></div><div><b>${st.bosses}</b><small>Bosses</small></div><div><b>${st.wins}/${st.hunts}</b><small>Hunts won</small></div><div><b>${st.shots ? Math.round(st.hits / st.shots * 100) : 0}%</b><small>Accuracy</small></div></div>
     <div class="trophies">${all.map(s => { const t = save.trophies[s]; return t && t.count ? `<button class="trophy" data-sp="${s}"><canvas width="160" height="100" data-pv="${s}"></canvas><b>${D.SPECIES[s].name}</b><small>${t.kg.toLocaleString()} kg · ×${t.count}${t.trophy ? ' · 🏆' + t.trophy : ''}${t.bosses.length ? ' · 💀' : ''}</small></button>` : `<div class="trophy unk"><div class="q">?</div><b>Unknown</b><small>${D.HERB[s] ? 'Herbivore' : 'Predator'}</small></div>`; }).join('')}</div>
     <div id="lodgeView" class="lodgeview hidden"><div class="lvinfo card"></div><button class="btn" id="lvClose">Close</button></div>`;
    $$('#s-lodge .trophy[data-sp]').forEach(b => b.onclick = () => { AU.ui(); openTrophy(b.dataset.sp); });
    $('#lvClose').onclick = () => { $('#lodgeView').classList.add('hidden'); lodge = null; menuScene(bestRegion()); };
    previews(); };
  function lodgeScene(sp) { const sc = new THREE.Scene(); sc.background = new THREE.Color(0x2a1a10); sc.fog = new THREE.Fog(0x2a1a10, 30, 90); sc.environment = WR.scene.environment;
    sc.add(new THREE.HemisphereLight(0xffe0b0, 0x402010, .9)); const l = new THREE.DirectionalLight(0xffd8a0, 2.2); l.position.set(10, 20, 10); sc.add(l); const l2 = new THREE.PointLight(0xffa860, 1.2, 60, 2); l2.position.set(-8, 6, 8); sc.add(l2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshLambertMaterial({ color: 0x6a4024 })); floor.rotation.x = -Math.PI / 2; sc.add(floor);
    for (let i = -6; i <= 6; i++) { const plank = new THREE.Mesh(new THREE.BoxGeometry(.1, .02, 80), new THREE.MeshLambertMaterial({ color: 0x4a2a14 })); plank.position.set(i * 3, .01, 0); sc.add(plank); }
    const wall = new THREE.Mesh(new THREE.BoxGeometry(80, 30, 1), new THREE.MeshLambertMaterial({ color: 0x7a4a28 })); wall.position.set(0, 15, -18); sc.add(wall);
    for (let i = -4; i <= 4; i++) { const beam = new THREE.Mesh(new THREE.BoxGeometry(1, 30, 1.4), new THREE.MeshLambertMaterial({ color: 0x4a2a14 })); beam.position.set(i * 8, 15, -17.5); sc.add(beam); }
    const S2 = D.SPECIES[sp], m = M.makeDino(sp, 1), H = m.H; const ped = new THREE.Mesh(new THREE.CylinderGeometry(H * 2.2, H * 2.4, .6, 10), new THREE.MeshLambertMaterial({ color: 0x3a2a1e, flatShading: true })); ped.position.y = .3; sc.add(ped);
    m.root.position.y = .6; sc.add(m.root); M.animDino(m, 0, 0, .016, 0);
    const cam = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, .1, 300); const size = m.B.maxR;
    return { sc, cam, m, size, t: 0 }; }
  function openTrophy(sp) { lodge = lodgeScene(sp); const t = save.trophies[sp], S2 = D.SPECIES[sp]; $('#lodgeView').classList.remove('hidden');
    $('#s-lodge .lvinfo').innerHTML = `<h2>${S2.name}</h2><p>Record weight: <b>${t.kg.toLocaleString()} kg</b></p><p>Taken: ${t.count} · Clean kills: ${t.clean}${t.trophy ? ' · Trophy specimens: ' + t.trophy : ''}</p>${t.bosses.length ? `<p class="gold">Legends defeated: ${t.bosses.map(esc).join(', ')}</p>` : ''}<p class="dim">${D.HERB[sp] ? 'Herbivore' : 'Predator'} · weight range ${S2.kg[0].toLocaleString()}–${S2.kg[1].toLocaleString()} kg</p>`;
    G.menuFrame = (dt) => { if (!lodge) return; lodge.t += dt; const r = lodge.size * 2.1 + 5, a = lodge.t * .35; lodge.cam.position.set(Math.cos(a) * r, lodge.size * .75 + 2, Math.sin(a) * r); lodge.cam.lookAt(0, lodge.m.H * .9, 0); lodge.cam.aspect = window.innerWidth / window.innerHeight; lodge.cam.updateProjectionMatrix(); M.animDino(lodge.m, 0, 0, dt, lodge.t); WR.renderer.render(lodge.sc, lodge.cam); }; }
  function previews() { // tiny offscreen renders for trophy cards
    const cvs = $$('#s-lodge canvas[data-pv]'); if (!cvs.length) return; const r = WR.renderer, w0 = r.domElement.width, h0 = r.domElement.height, pr = r.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(160, 100); const buf = new Uint8Array(160 * 100 * 4);
    cvs.forEach(c => { const L = lodgeScene(c.dataset.pv); L.sc.background = new THREE.Color(0x3a2414); L.cam.aspect = 1.6; L.cam.updateProjectionMatrix(); const rr = L.size * 1.9 + 3; L.cam.position.set(rr * .7, L.size * .7 + 1, rr * .7); L.cam.lookAt(0, L.m.H, 0);
      r.setRenderTarget(rt); r.render(L.sc, L.cam); r.readRenderTargetPixels(rt, 0, 0, 160, 100, buf); r.setRenderTarget(null);
      const g = c.getContext('2d'), img = g.createImageData(160, 100); for (let y = 0; y < 100; y++) img.data.set(buf.subarray((99 - y) * 640, (100 - y) * 640), y * 640); g.putImageData(img, 0, 0); L.sc.traverse(o => o.geometry && o.geometry.dispose && o.geometry !== undefined); });
    rt.dispose(); }
  // ---------- settings ----------
  RENDER.settings = () => { const s = save.settings; $('#s-settings').innerHTML = `<div class="hdr"><button class="back" data-go="title">‹</button><h1>Settings</h1></div><div class="card settings">
     <label>Hunter name <input id="stName" maxlength="14" value="${esc(save.name)}"></label>
     <label>Music <input type="range" id="stMus" min="0" max="100" value="${s.music * 100}"></label><label>Sound effects <input type="range" id="stSfx" min="0" max="100" value="${s.sfx * 100}"></label>
     <label>Aim sensitivity <input type="range" id="stSens" min="30" max="250" value="${s.sens * 100}"></label><label class="chk"><input type="checkbox" id="stInv" ${s.invert ? 'checked' : ''}> Invert vertical aim</label>
     <label>Graphics <select id="stQ">${['auto', 'low', 'med', 'high'].map(q => `<option value="${q}" ${(s.quality || 'auto') === q ? 'selected' : ''}>${{ auto: 'Auto (' + ({ low: 'Low', med: 'Medium', high: 'High' }[WR.detected] || 'detect') + ')', low: 'Low (fastest)', med: 'Medium', high: 'High (shadows, bloom)' }[q]}</option>`).join('')}</select></label>
     ${G.fullscreenOk() ? '<button class="btn ghost" id="stFs">Fullscreen / lock landscape</button>' : ''}
     <p class="dim">Controls: left side of the screen = move (virtual stick) · drag on the right = look · FIRE shoots (drag on it to aim) · ◎ scope + zoom slider · ⟳ reload · weapon name to switch · ⤓ crouch (quiet, harder to see) · » sprint (loud) · Climb when next to a stand. Keyboard: WASD move, mouse drag look, Shift sprint, C crouch, E climb, Space fire, Z / right-click scope, R reload, Q switch, 1-3 items, wheel zoom.</p>
     <button class="btn ghost" id="stReset">Reset progress</button></div>`;
    $('#stName').onchange = e => { save.name = e.target.value.replace(/[<>]/g, '').trim().slice(0, 14) || 'Hunter'; persist(); };
    $('#stMus').oninput = e => { s.music = e.target.value / 100; AU.setVol(s.music, null); persist(); }; $('#stSfx').oninput = e => { s.sfx = e.target.value / 100; AU.setVol(null, s.sfx); persist(); };
    $('#stSens').oninput = e => { s.sens = e.target.value / 100; persist(); }; $('#stInv').onchange = e => { s.invert = e.target.checked; persist(); };
    $('#stQ').onchange = e => { s.quality = e.target.value; s.qChosen = true; persist(); WR.setQuality(s.quality === 'auto' ? WR.detected : s.quality); toast('Graphics: ' + e.target.selectedOptions[0].textContent); }; const fsb = $('#stFs'); if (fsb) fsb.onclick = () => G.toggleFullscreen();
    $('#stReset').onclick = () => modal('<h2>Reset all progress?</h2><p>This deletes your weapons, trophies and currency on this device.</p>', [{ t: 'Cancel' }, { t: 'Reset', cls: 'danger', fn: () => { save = fresh(); persist(); show('title'); } }]); };
  // ---------- multiplayer ----------
  let room = null, mpMode = 'coop', mpHunt = 'f1';
  const online = () => NET.connected;
  RENDER.mp = () => { const opts = D.HUNTS.filter(huntOpen); if (!opts.find(h => h.id === mpHunt)) mpHunt = opts[0].id; const auto = NET.resolve('').replace(/^ws/, 'http').replace(/\/ws$/, '').replace(/^https?:\/\//, '');
    $('#s-mp').innerHTML = `<div class="hdr"><button class="back" data-go="title">‹</button><h1>Multiplayer</h1></div><div class="mpgrid">
      <div class="card"><h3>Your hunter</h3><label>Name <input id="mpName" maxlength="14" value="${esc(save.name)}"></label>
       <label>Server <small class="dim">(leave empty for ${esc(auto)})</small><input id="mpServer" placeholder="${esc(auto)}" value="${esc(save.server)}"></label><p id="mpStatus" class="dim">${online() ? 'Connected' : 'Not connected'}</p></div>
      <div class="card"><h3>Create a room</h3><div class="seg"><button class="${mpMode === 'coop' ? 'on' : ''}" data-m="coop">Co-op</button><button class="${mpMode === 'versus' ? 'on' : ''}" data-m="versus">Versus</button></div>
       <p class="dim">${mpMode === 'coop' ? 'Co-op: 2–4 hunters share the hunt objectives. Dinos get tougher with more players.' : 'Versus: everyone hunts the same island for ' + D.VERSUS_TIME / 60 + ' minutes. Most points wins. Clean kills ×1.5, trophies ×2.'}</p>
       <label>Hunt <select id="mpHunt">${opts.map(h => `<option value="${h.id}" ${h.id === mpHunt ? 'selected' : ''}>${D.REGIONS.find(r => r.id === h.region).name} — ${h.name}</option>`).join('')}</select></label>
       <button class="btn big" id="mpCreate">Create room</button></div>
      <div class="card"><h3>Join a room</h3><input id="mpCode" class="code" maxlength="5" placeholder="CODE" autocapitalize="characters"><button class="btn big" id="mpJoin">Join</button></div></div>`;
    $('#mpName').onchange = e => { save.name = e.target.value.replace(/[<>]/g, '').trim().slice(0, 14) || 'Hunter'; persist(); };
    $('#mpServer').onchange = e => { save.server = e.target.value.trim(); persist(); };
    $$('#s-mp .seg button').forEach(b => b.onclick = () => { AU.ui(); mpMode = b.dataset.m; RENDER.mp(); });
    $('#mpHunt').onchange = e => mpHunt = e.target.value;
    $('#mpCreate').onclick = () => withNet(() => NET.send({ t: 'create', mode: mpMode, hunt: mpHunt, name: save.name }));
    $('#mpJoin').onclick = () => { const c = $('#mpCode').value.trim().toUpperCase(); if (c.length < 4) { toast('Enter the room code', 'warn'); return; } withNet(() => NET.send({ t: 'join', code: c, name: save.name })); };
  };
  async function withNet(fn) { AU.ui(); if (online()) return fn(); const url = NET.resolve(save.server); const st = $('#mpStatus'); if (!url) { toast('Enter a server address (multiplayer needs the online server)', 'warn'); return; }
    st && (st.textContent = 'Connecting…'); try { await NET.connect(url); st && (st.textContent = 'Connected'); NET.send({ t: 'hello', name: save.name, v: D.VERSION }); fn(); } catch (e) { st && (st.textContent = 'Offline: ' + e.message); toast('Could not connect: ' + e.message, 'warn'); } }
  NET.on('room', (m) => { room = m; if (cur === 'mp' || cur === 'lobby' || (cur === 'results' && false)) show('lobby'); else if (cur === 'lobby') RENDER.lobby(); });
  NET.on('err', (m) => toast(m.msg, 'warn'));
  NET.on('close', () => { toast('Disconnected from server', 'warn'); if (G.active && G.netMode) { G.stop(); G.netMode = false; backToMenu('mp'); } else if (cur === 'lobby') show('mp'); room = null; });
  NET.on('start', (m) => { room && (room.state = 'play'); hideMenus(); G.netMode = true; const me = NET.id;
    G.start({ hunt: m.hunt, mode: m.mode, save, net: NET, seed: m.seed, players: m.players, me, onEnd: (res, extra) => { G.netMode = false; if (!res) { NET.send({ t: 'lobby' }); backToMenu('lobby'); return; } } }); });
  NET.on('snap', (m) => { if (G.active && G.netMode) G.netSnap(m.s); });
  NET.on('ev', (m) => { if (G.active && G.netMode) G.netEvents(m.e); });
  NET.on('pos', (m) => { if (G.active && G.netMode) G.netPos(m); });
  NET.on('end', (m) => { const go = () => { G.netMode = false; $('#ui').classList.remove('hidden'); results(m.result, NET.id, m.board); };
    if (G.active && G.netMode && G.S) { G.S.onEnd = () => go(); G.netEvents([{ k: 'end', result: m.result }]); } else go(); });
  RENDER.lobby = () => { if (!room) return show('mp'); const isHost = room.host === NET.id, h = SIM.huntById(room.hunt), mine = room.players.find(p => p.id === NET.id);
    $('#s-lobby').innerHTML = `<div class="hdr"><button class="back" id="lbLeave">‹</button><h1>Room <span class="code">${esc(room.code)}</span></h1></div><div class="mpgrid">
      <div class="card"><h3>${room.mode === 'coop' ? 'Co-op hunt' : 'Versus score race'}</h3><p><b>${esc(h.name)}</b> — ${D.REGIONS.find(r => r.id === h.region).name}</p><p class="dim">${esc(h.brief)}</p>
       ${isHost ? `<div class="seg"><button class="${room.mode === 'coop' ? 'on' : ''}" data-lm="coop">Co-op</button><button class="${room.mode === 'versus' ? 'on' : ''}" data-lm="versus">Versus</button></div><label>Change hunt <select id="lbHunt">${D.HUNTS.filter(huntOpen).map(x => `<option value="${x.id}" ${x.id === room.hunt ? 'selected' : ''}>${x.name}</option>`).join('')}</select></label>` : ''}
       <p class="dim">Share code <b>${esc(room.code)}</b> with friends. ${room.players.length}/4 hunters.</p></div>
      <div class="card"><h3>Hunters</h3><div class="plist">${room.players.map(p => `<div><i class="dot ${p.ready ? 'ok' : ''}"></i>${esc(p.name)}${p.id === room.host ? ' 👑' : ''}${p.id === NET.id ? ' (you)' : ''}<span>${p.ready ? 'Ready' : (p.inMatch ? 'In match' : 'Not ready')}</span></div>`).join('')}</div>
       <div class="btnrow"><button class="btn ${mine && mine.ready ? 'on' : ''}" id="lbReady">${mine && mine.ready ? 'Ready ✓' : 'Ready?'}</button>${isHost ? `<button class="btn big" id="lbStart">Start hunt</button>` : '<p class="dim">Waiting for the host to start…</p>'}</div></div>
      <div class="card"><h3>Room leaderboard</h3>${boardHtml(room.board || {})}</div></div>`;
    $('#lbLeave').onclick = () => { AU.ui(); NET.send({ t: 'leave' }); room = null; show('mp'); };
    $('#lbReady').onclick = () => { AU.ui(); NET.send({ t: 'ready', on: !(mine && mine.ready) }); };
    const s = $('#lbStart'); if (s) s.onclick = () => { AU.ui(); NET.send({ t: 'start' }); };
    $$('#s-lobby [data-lm]').forEach(b => b.onclick = () => { AU.ui(); NET.send({ t: 'mode', mode: b.dataset.lm }); });
    const hs = $('#lbHunt'); if (hs) hs.onchange = e => NET.send({ t: 'hunt', hunt: e.target.value });
  };
  // ---------- menu background scene ----------
  let menuBg = null;
  function menuScene(ri) { if (G.active) return; const R = D.REGIONS[ri], hunt = D.HUNTS.find(h => h.region === R.id); if (menuBg && menuBg.ri === ri) { G.menuFrame = menuFrame; return; }
    const seed = SIM.strSeed(R.id + ':menu') % 100000; WR.load(seed, ri); const m = new SIM.Match({ hunt: hunt.id, mode: 'solo', seed, herdScale: 0, players: [{ id: 1, name: 'cam' }] });
    m.players[1].down = 999; m.dinos.forEach(d => { d.aggro = false; }); // a peaceful valley
    const herd = Object.keys(D.SPECIES).filter(s => D.HUNTS.some(h => h.region === R.id && h.spawn.some(x => x[0] === s)) && D.SPECIES[s].beh !== 'flyer').slice(0, 3);
    herd.forEach(sp => { for (let i = 0; i < 2; i++) m.spawn(sp, { at: (() => { for (let k = 0; k < 40; k++) { const a = Math.random() * 6.28, r = 40 + Math.random() * 60, x = Math.cos(a) * r, z = Math.sin(a) * r; if (m.T.h(x, z) > SIM.WATER + 1) return [x, z]; } return [50, 0]; })() }); });
    menuBg = { ri, m, t: 0 }; G.menuFrame = menuFrame; G.startLoop(); }
  function menuFrame(dt) { if (!menuBg) return; const b = menuBg; b.t += dt; b.m.t = 0; b.m.step(dt); b.m.drainEvents(); for (const d of b.m.dinos) { if (d.st === 'charge' || d.st === 'attack') { d.st = 'walk'; d.target = null; d.alarm = 0; } }
    const sn = b.m.snapshot(); WR.syncDinos(sn.d.filter(r => r[6] !== 3 && r[6] !== 4), dt, b.t); const a = b.t * .04 + 1, cx = Math.cos(a) * 30, cz = Math.sin(a) * 30; WR.setView({ x: cx, y: Math.max(b.m.T.h(cx, cz), SIM.WATER) + 9, z: cz }, a + Math.PI * .75, -.1, WR.baseFov() + 5); WR.updateViewModel(dt, b.t, false, 0); WR.setViewModel(null); WR.updateFx(dt); WR.render(); }
  // ---------- boot ----------
  // fullscreen + landscape lock (web); the Android app rotates freely with the sensor
  G.fullscreenOk = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !window.Capacitor && !/PrimalShoresApp/.test(navigator.userAgent);
  G.toggleFullscreen = async () => { const d = document, el = d.documentElement; try { if (!(d.fullscreenElement || d.webkitFullscreenElement)) { await (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen());
        try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (e) { toast('Rotate your phone to landscape'); } }
      else { try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch (e) {} await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen()); } } catch (e) { toast('Fullscreen is not available here', 'warn'); } setTimeout(() => WR.resize(), 200); };
  function boot() { load(); if (!save.settings.qChosen) save.settings.quality = 'auto'; WR.detected = WR.detectQuality(); WR.init($('#gl'), save.settings.quality === 'auto' ? WR.detected : save.settings.quality); AU.setVol(save.settings.music, save.settings.sfx);
    document.addEventListener('pointerdown', function first() { AU.init(); if (!G.active) AU.setMode('menu'); document.removeEventListener('pointerdown', first); });
    $('#s-title').innerHTML = `<div class="logo"><div class="t1">PRIMAL</div><div class="t2">SHORES</div><div class="t3">Big-game dinosaur hunting</div></div>
      <div class="menu"><button class="btn big" data-go="map">HUNT</button><button class="btn" data-go="mp">MULTIPLAYER</button><button class="btn" data-go="armory">ARMORY</button><button class="btn" data-go="lodge">TROPHY LODGE</button><button class="btn" data-go="store">OUTFITTER</button><button class="btn ghost" data-go="settings">SETTINGS</button><button class="btn ghost unlock" id="unlockGuns"></button>${G.fullscreenOk() ? '<button class="btn ghost sm" id="tFs">⛶ Fullscreen landscape</button>' : ''}</div><div class="ver">v2.2 · offline single-player · online rooms</div>`;
    const tfs = $('#tFs'); if (tfs) tfs.onclick = () => G.toggleFullscreen();
    updUnlockBtn(); $('#unlockGuns').onclick = () => { if (allGunsOwned()) return; AU.ui();
      modal(`<h2>Unlock all guns?</h2><p>Every weapon in the armory, including the amber and premium ones, is added to your save for free. Upgrades are still bought with cash / amber. This can't be undone.</p>`,
        [{ t: 'Unlock all', cls: 'big', fn: unlockAllGuns }, { t: 'Cancel', cls: 'ghost' }]); };
    mapRegion = bestRegion(); show('title'); G.startLoop();
    window.__ps = { get save() { return save; }, set save(v) { save = v; persist(); }, show, startSolo, G, NET, results: () => lastRes, persist };
  }
  window.addEventListener('load', boot);
})();
