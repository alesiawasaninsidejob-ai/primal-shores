// 3D world: renderer, terrain, sky, vegetation, dinosaur views, effects.
(function () {
  'use strict';
  const M = PS_MODELS, SIM = PS_SIM, D = PS_DATA;
  let renderer, scene, camera, env = null, sun, hemi, flash, vmRoot, vm = null;
  const views = new Map(), others = new Map(); let xrayOn = false, quality = 'med';
  const W = { };
  function init(canvas) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : (quality === 'low' ? 1 : 1.5)));
    renderer.outputEncoding = THREE.sRGBEncoding;
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(60, 1, .05, 1400); scene.add(camera);
    hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5a4a30, .75); scene.add(hemi); sun = new THREE.DirectionalLight(0xffffff, .9); sun.position.set(200, 300, 120); scene.add(sun);
    flash = new THREE.PointLight(0xffc070, 0, 30); camera.add(flash); flash.position.set(.2, -.1, -1);
    vmRoot = new THREE.Group(); camera.add(vmRoot); vmRoot.position.set(.13, -.15, -.36); vmRoot.scale.setScalar(.62);
    initFx(); resize(); window.addEventListener('resize', resize);
    W.renderer = renderer; W.scene = scene; W.camera = camera;
  }
  function setQuality(q) { quality = q; if (renderer) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : (q === 'low' ? 1 : 1.5))); resize(); }
  function resize() { if (!renderer) return; const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  W.baseFov = () => (window.innerHeight > window.innerWidth ? 72 : 55);
  // ---------- environment ----------
  function load(seed, regionIdx) {
    clearDinos(); if (env) { scene.remove(env); env.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    const R = D.REGIONS[regionIdx] || D.REGIONS[0], pal = R.pal, T = SIM.terrain(seed % 100000); env = new THREE.Group(); scene.add(env); W.T = T; W.region = R;
    scene.fog = new THREE.Fog(pal.fog, 140, quality === 'low' ? 520 : 760); scene.background = new THREE.Color(pal.fog);
    hemi.color.set(pal.sky); hemi.groundColor.set(new THREE.Color(pal.grass).multiplyScalar(.6)); sun.color.set(pal.sun); hemi.intensity = R.time === 'red' ? .7 : .8;
    // terrain
    const step = quality === 'low' ? 2 : 1, n = Math.floor((T.n - 1) / step) + 1;
    const geo = new THREE.PlaneGeometry(T.size, T.size, n - 1, n - 1); geo.rotateX(-Math.PI / 2); const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3);
    const cG = new THREE.Color(pal.grass), cG2 = new THREE.Color(pal.grass2), cR = new THREE.Color(pal.rock), cS = new THREE.Color(pal.sand), tmp = new THREE.Color(), rng = SIM.mulberry(seed + 11);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, gi = (j * step) * T.n + i * step; const h = T.g[gi]; pos.setY(k, h);
      const x = pos.getX(k), z = pos.getZ(k), sl = Math.abs(T.h(x + 2, z) - T.h(x - 2, z)) + Math.abs(T.h(x, z + 2) - T.h(x, z - 2));
      const nz = Math.sin(x * .05 + Math.cos(z * .04) * 2) * .5 + .5; tmp.copy(cG).lerp(cG2, nz * .8 + rng() * .2);
      if (h < 2.2) tmp.copy(cS); if (sl > 3.2) tmp.lerp(cR, Math.min(1, (sl - 3.2) / 2.5)); if (h > 34) tmp.lerp(R.id === 'frost' ? new THREE.Color(0xffffff) : cR, Math.min(1, (h - 34) / 10));
      if (R.id === 'frost' && sl < 3) tmp.lerp(new THREE.Color(0xf4f8ff), .55);
      tmp.offsetHSL(0, 0, (rng() - .5) * .04); cols[k * 3] = tmp.r; cols[k * 3 + 1] = tmp.g; cols[k * 3 + 2] = tmp.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals();
    env.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));
    const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshLambertMaterial({ color: pal.water, transparent: true, opacity: .85 })); water.rotation.x = -Math.PI / 2; water.position.y = 2.6; env.add(water); W.water = water;
    // sky dome
    const sg = new THREE.SphereGeometry(1200, 24, 12), sc = new Float32Array(sg.attributes.position.count * 3), top = new THREE.Color(pal.sky).offsetHSL(0, .05, -.12), hor = new THREE.Color(pal.fog);
    for (let i = 0; i < sg.attributes.position.count; i++) { const y = sg.attributes.position.getY(i) / 1200; tmp.copy(hor).lerp(top, Math.max(0, Math.min(1, y * 2.2))); sc[i * 3] = tmp.r; sc[i * 3 + 1] = tmp.g; sc[i * 3 + 2] = tmp.b; }
    sg.setAttribute('color', new THREE.BufferAttribute(sc, 3)); const sky = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })); sky.renderOrder = -1; env.add(sky);
    const sunD = new THREE.Mesh(new THREE.CircleGeometry(40, 20), new THREE.MeshBasicMaterial({ color: pal.sun, fog: false })); sunD.position.set(600, 520, 300); sunD.lookAt(0, 0, 0); env.add(sunD);
    for (let i = 0; i < 14; i++) { const cl = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: R.time === 'red' ? 0x8a5a4a : 0xffffff, fog: false, transparent: true, opacity: .8 })); const a = rng() * 6.28, r = 500 + rng() * 300; cl.position.set(Math.cos(a) * r, 180 + rng() * 120, Math.sin(a) * r); cl.scale.set(60 + rng() * 80, 8 + rng() * 6, 30 + rng() * 30); cl.material.opacity = .55; env.add(cl); }
    if (R.id === 'ash' || R.id === 'titan') { const vol = new THREE.Mesh(new THREE.ConeGeometry(160, 180, 9, 1, true), new THREE.MeshLambertMaterial({ color: 0x3a2e2a, flatShading: true })); vol.position.set(-520, 60, -380); env.add(vol); const lava = new THREE.Mesh(new THREE.CircleGeometry(30, 9), new THREE.MeshBasicMaterial({ color: 0xff5a1a, fog: false })); lava.rotation.x = -Math.PI / 2; lava.position.set(-520, 151, -380); env.add(lava); }
    // vegetation
    const kinds = { fern: ['broad', 'palm'], ash: ['conifer', 'dead'], marsh: ['palm', 'broad'], frost: ['conifer', 'conifer'], titan: ['dead', 'palm'] }[R.id];
    const nTrees = quality === 'low' ? 160 : (quality === 'high' ? 420 : 280), mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const place = (geo, count, filt, scl) => { const im = new THREE.InstancedMesh(geo, M.MAT, count); let c = 0, tries = 0;
      while (c < count && tries++ < count * 20) { const x = (rng() - .5) * 600, z = (rng() - .5) * 600, h = T.h(x, z); if (!filt(x, z, h)) continue; const sc = scl[0] + rng() * (scl[1] - scl[0]);
        e.set(0, rng() * 6.28, 0); q.setFromEuler(e); s.set(sc, sc * (.85 + rng() * .3), sc); p.set(x, h - .2, z); mtx.compose(p, q, s); im.setMatrixAt(c++, mtx); }
      im.count = c; env.add(im); return im; };
    const nearStand = (x, z, r) => T.stands.some(st => Math.hypot(x - st.x, z - st.z) < r);
    const treeOk = (x, z, h) => h > 3.2 && !nearStand(x, z, 40) && Math.hypot(x, z) < 300 && (Math.hypot(x, z) > 230 || rng() < .55);
    place(M.treeGeo(kinds[0], pal), Math.round(nTrees * .6), treeOk, [.8, 1.6]); place(M.treeGeo(kinds[1], pal), Math.round(nTrees * .4), treeOk, [.8, 1.5]);
    place(M.rockGeo(new THREE.Color(pal.rock).getHex()), quality === 'low' ? 50 : 110, (x, z, h) => h > 2 && !nearStand(x, z, 16), [.8, 4]);
    place(M.fernGeo(new THREE.Color(pal.grass).offsetHSL(.02, .1, -.08).getHex()), quality === 'low' ? 120 : 380, (x, z, h) => h > 3 && !nearStand(x, z, 6), [.8, 1.8]);
    // stands
    const sgeo = M.standGeo(); W.standMeshes = T.stands.map(st => { const m = new THREE.Mesh(sgeo, M.MAT); m.position.set(st.x, st.y - 4.6, st.z); env.add(m); return m; });
    return T;
  }
  // ---------- dinos ----------
  const SPI = SIM.SP_IDS;
  function clearDinos() { for (const v of views.values()) scene.remove(v.root); views.clear(); for (const o of others.values()) scene.remove(o); others.clear(); }
  const markerGeo = new THREE.OctahedronGeometry(.6, 0);
  function syncDinos(rows, dt, t) {
    const seen = new Set();
    for (const r of rows) { const [id, spi, x, y, z, h, st, hp, flags, size, v] = r; seen.add(id); let w = views.get(id);
      if (!w) { const sp = SPI[spi]; const m = M.makeDino(sp, size); m.sp = sp; m.id = id; m.size = size; scene.add(m.root); m.xr.visible = xrayOn; views.set(id, m); w = m; w.st = st;
        if (flags & 3) { const mk = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: flags & 2 ? 0xff3030 : 0xffd040, fog: false, depthTest: false, transparent: true, opacity: .9 })); mk.renderOrder = 11; mk.position.y = w.B.H * 2.4 + 2; mk.scale.setScalar(Math.max(1, w.B.H * .4)); w.root.add(mk); w.marker = mk; } }
      w.root.position.set(x, y, z); w.root.rotation.y = -h; w.hp = hp; w.flags = flags; w.vel = v;
      if (st !== w.st) { w.prevSt = w.st; w.st = st; if (W.onState) W.onState(w, st); }
      if (st === 5) { w.deadT = (w.deadT || 0) + dt; const f = Math.min(1, w.deadT / .8); w.root.rotation.x = f * f * 1.45; w.root.position.y = y - f * w.B.H * .15; if (w.marker) w.marker.visible = false; w.xr.visible = false; }
      else { M.animDino(w, st, v, dt, t); if (w.marker) { w.marker.rotation.y += dt * 2; w.marker.position.y = w.B.H * 2.4 + 2 + Math.sin(t * 3) * .3; } w.xr.visible = xrayOn; } }
    for (const [id, w] of views) if (!seen.has(id)) { scene.remove(w.root); views.delete(id); }
  }
  function setXray(on) { xrayOn = on; for (const w of views.values()) w.xr.visible = on && w.st !== 5; }
  function syncPlayers(list, me) { const seen = new Set();
    for (const p of list) { if (p.id === me) continue; seen.add(p.id); let o = others.get(p.id);
      if (!o) { o = M.hunterModel(p.color || 0x3a6a9a); const tag = nameTag(p.name); tag.position.y = 2.6; o.add(tag); scene.add(o); others.set(p.id, o); }
      const st = W.T.stands[p.stand] || W.T.stands[0]; o.position.set(st.x, st.y - 1.7, st.z); o.rotation.y = -p.yaw; o.visible = !p.down; }
    for (const [id, o] of others) if (!seen.has(id)) { scene.remove(o); others.delete(id); } }
  function nameTag(name) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 8, 256, 48); g.fillStyle = '#ffd890'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText(name.slice(0, 14), 128, 43);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, fog: false })); sp.scale.set(3, .75, 1); sp.renderOrder = 12; return sp; }
  // ---------- effects ----------
  let fxPts, fxData = [], tracers = [], booms = [], projs = [];
  const FX_N = 400;
  function initFx() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FX_N * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FX_N * 3), 3));
    fxPts = new THREE.Points(g, new THREE.PointsMaterial({ size: .35, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: .95 })); fxPts.frustumCulled = false; scene.add(fxPts);
    for (let i = 0; i < FX_N; i++) fxData.push({ life: 0, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, g: 9 });
  }
  let fxI = 0;
  function burst(pt, n, col, spd, life, grav, size) { const c = new THREE.Color(col); for (let i = 0; i < n; i++) { const p = fxData[fxI]; const ci = fxI; fxI = (fxI + 1) % FX_N;
      p.life = life * (.6 + Math.random() * .6); p.x = pt[0]; p.y = pt[1]; p.z = pt[2]; p.vx = (Math.random() - .5) * spd; p.vy = Math.random() * spd * .8; p.vz = (Math.random() - .5) * spd; p.g = grav;
      const a = fxPts.geometry.attributes.color; a.setXYZ(ci, c.r * (.8 + Math.random() * .3), c.g, c.b); a.needsUpdate = true; } }
  function blood(pt, big) { burst(pt, big ? 26 : 12, 0x9a0a0a, big ? 7 : 4, .9, 9); }
  function dust(pt) { burst(pt, 10, W.region && W.region.id === 'frost' ? 0xffffff : 0x9a8a6a, 3, .8, 3); }
  function tracer(o, d, len, col) { const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(o[0] + d[0] * 1.5, o[1] + d[1] * 1.5 - .15, o[2] + d[2] * 1.5), new THREE.Vector3(o[0] + d[0] * len, o[1] + d[1] * len, o[2] + d[2] * len)]);
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: col || 0xffe8a0, transparent: true, opacity: .8 })); scene.add(l); tracers.push({ l, t: .12 }); }
  function boom(pt, r) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: .9 })); m.position.set(pt[0], pt[1], pt[2]); scene.add(m); booms.push({ m, t: 0, r: r || 6 });
    burst(pt, 40, 0x3a3a3a, 12, 1.5, 2); burst(pt, 30, 0xff8a20, 14, .6, 4); }
  function projectile(o, d, W2) { let mesh; if (W2.cls === 'heavy') { mesh = new THREE.Mesh(new THREE.ConeGeometry(.12, .7, 6), new THREE.MeshBasicMaterial({ color: 0x5a6a4a })); mesh.geometry.rotateX(Math.PI / 2); }
      else { mesh = new THREE.Mesh(new THREE.BoxGeometry(.03, .03, .9), new THREE.MeshBasicMaterial({ color: 0x3a2a1a })); }
    mesh.position.set(o[0] + d[0], o[1] + d[1] - .1, o[2] + d[2]); scene.add(mesh); projs.push({ mesh, vx: d[0] * W2.spd, vy: d[1] * W2.spd, vz: d[2] * W2.spd, g: W2.grav || 0, life: 6, smoke: W2.cls === 'heavy' }); }
  function updateFx(dt) {
    const pa = fxPts.geometry.attributes.position; for (let i = 0; i < FX_N; i++) { const p = fxData[i]; if (p.life > 0) { p.life -= dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; pa.setXYZ(i, p.x, p.life > 0 ? p.y : -999, p.z); } } pa.needsUpdate = true;
    for (let i = tracers.length - 1; i >= 0; i--) { const tr = tracers[i]; tr.t -= dt; tr.l.material.opacity = Math.max(0, tr.t / .12) * .8; if (tr.t <= 0) { scene.remove(tr.l); tr.l.geometry.dispose(); tracers.splice(i, 1); } }
    for (let i = booms.length - 1; i >= 0; i--) { const b = booms[i]; b.t += dt; const f = b.t / .5; b.m.scale.setScalar(b.r * (.3 + f)); b.m.material.opacity = Math.max(0, .9 - f); if (f >= 1) { scene.remove(b.m); booms.splice(i, 1); } }
    for (let i = projs.length - 1; i >= 0; i--) { const q = projs[i]; q.life -= dt; q.vy -= q.g * dt; const m = q.mesh; m.position.x += q.vx * dt; m.position.y += q.vy * dt; m.position.z += q.vz * dt; m.lookAt(m.position.x + q.vx, m.position.y + q.vy, m.position.z + q.vz);
      if (q.smoke && Math.random() < .6) burst([m.position.x, m.position.y, m.position.z], 1, 0xbbbbbb, .5, .7, -.5);
      let hitD = false; for (const w of views.values()) { if (w.st === 5) continue; const dx = w.root.position.x - m.position.x, dz = w.root.position.z - m.position.z; if (dx * dx + dz * dz < (w.B.H * 1.3) ** 2 && Math.abs(w.root.position.y + w.B.H - m.position.y) < w.B.H * 1.3) { hitD = true; break; } }
      if (q.life <= 0 || hitD || (W.T && m.position.y < W.T.h(m.position.x, m.position.z))) { scene.remove(m); projs.splice(i, 1); } }
    if (flash.intensity > 0) flash.intensity = Math.max(0, flash.intensity - dt * 30);
  }
  function muzzle() { flash.intensity = 3; if (vm) { vm.userData.kick = 1; } }
  function setViewModel(cls) { if (vm) vmRoot.remove(vm); vm = cls ? M.viewModel(cls) : null; if (vm) vmRoot.add(vm); }
  function updateViewModel(dt, t, visible, reloadF, moving) { if (!vm) return; vm.visible = visible; const k = vm.userData.kick || 0; vm.userData.kick = Math.max(0, k - dt * 6);
    vm.position.set(Math.sin(t * 1.3) * .004, Math.sin(t * 2.1) * .003 - (reloadF > 0 ? Math.sin(reloadF * Math.PI) * .25 : 0), k * .06); vm.rotation.set(k * .15 + (reloadF > 0 ? Math.sin(reloadF * Math.PI) * .6 : 0), 0, reloadF > 0 ? Math.sin(reloadF * Math.PI) * .4 : 0); }
  function setStand(i) { (W.standMeshes || []).forEach((m, k) => m.visible = k !== i); }
  function setView(pos, yaw, pitch, fov) { camera.position.set(pos.x, pos.y, pos.z); const cp = Math.cos(pitch); camera.lookAt(pos.x + cp * Math.cos(yaw), pos.y + Math.sin(pitch), pos.z + cp * Math.sin(yaw)); if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); } }
  function project(p) { const v = new THREE.Vector3(p[0], p[1], p[2]).project(camera); if (v.z > 1) return null; return [(v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight]; }
  function render() { renderer.render(scene, camera); }
  Object.assign(W, { init, load, syncDinos, syncPlayers, setXray, blood, dust, tracer, boom, projectile, updateFx, muzzle, setViewModel, updateViewModel, setView, setStand, project, render, resize, setQuality, views, clearDinos, burst });
  window.PS_WORLD = W;
})();
