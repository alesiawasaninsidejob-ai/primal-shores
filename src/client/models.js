// Procedural models. Dinosaurs: smooth lofted skinned bodies (bones follow the shared sim spine, so hitboxes line up),
// segmented legs/arms/wings, jaws, eyes, horns and plates, procedural skin + scale normal maps. Plus trees, rocks, props, hunters, weapons.
(function () {
  'use strict';
  const { SPECIES } = PS_DATA, SIM = PS_SIM, TX = PS_TEX;
  const C = (h) => new THREE.Color(h);
  let QUALITY = 'med';
  // ---------- geometry helpers ----------
  // merge geometries [{g, m (material index)}] -> one non-indexed geometry with position/normal/uv/color and groups
  function mergeG(list) {
    list = list.filter(Boolean).map(it => it.isBufferGeometry ? { g: it, m: 0 } : it).map(it => { let g = it.g.index ? it.g.toNonIndexed() : it.g; if (!g.attributes.normal) g.computeVertexNormals(); return { g, m: it.m || 0 }; });
    list.sort((a, b) => a.m - b.m); let n = 0; list.forEach(it => n += it.g.attributes.position.count);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3); let o = 0; const out = new THREE.BufferGeometry(); let gs = -1, gm = -1;
    list.forEach(it => { const g = it.g, c = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2); if (g.attributes.color) col.set(g.attributes.color.array, o * 3); else col.fill(1, o * 3, (o + c) * 3);
      if (it.m !== gm) { if (gm >= 0) out.addGroup(gs, o - gs, gm); gs = o; gm = it.m; } o += c; });
    if (gm >= 0) out.addGroup(gs, o - gs, gm);
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere(); return out; }
  function xf(g, x, y, z, rx, ry, rz, sx, sy, sz) { const m = new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new THREE.Vector3(sx || 1, sy == null ? (sx || 1) : sy, sz == null ? (sx || 1) : sz)); g.applyMatrix4(m); return g; }
  function tint(g, col, jit) { const c = C(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const k = jit ? 1 + (Math.random() - .5) * jit : 1; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
  // vertical AO-ish gradient on a geometry's color (darker at the bottom)
  function shadeY(g, y0, y1, k0) { const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i++) { const t = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0))), k = k0 + (1 - k0) * t; c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); } return g; }
  function jitter(g, amt, seed) { const p = g.attributes.position; const r = SIM.mulberry(seed || 7); const map = new Map(); for (let i = 0; i < p.count; i++) { const k = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3); let d = map.get(k); if (!d) { d = [(r() - .5) * amt, (r() - .5) * amt, (r() - .5) * amt]; map.set(k, d); } p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]); } g.computeVertexNormals(); return g; }
  const cyl = (rt, rb, h, seg, hs) => new THREE.CylinderGeometry(rt, rb, h, seg || 8, hs || 1);
  const sph = (r, d) => new THREE.IcosahedronGeometry(r, d == null ? 1 : d);
  const cone = (r, h, seg) => new THREE.ConeGeometry(r, h, seg || 6);
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  // ---------- shared materials ----------
  const mats = {};
  function std(key, o) { if (mats[key]) return mats[key]; return mats[key] = new THREE.MeshStandardMaterial(Object.assign({ roughness: .85, metalness: 0 }, o)); }
  const M_BONE = () => std('bone', { color: 0xe8dcc0, roughness: .55 });
  const M_KER = () => std('ker', { color: 0x2a2420, roughness: .4 });
  const M_EYE = () => std('eye', { color: 0x1a1208, roughness: .08, metalness: .1, emissive: 0x2a1800, emissiveIntensity: .4 });
  const M_MOUTH = () => std('mouth', { color: 0x6a1e1e, roughness: .5 });
  // ---------- dinosaurs ----------
  const SKIN_MATS = {};
  function skinMat(spId) { if (SKIN_MATS[spId]) return SKIN_MATS[spId]; const S = SPECIES[spId];
    const m = new THREE.MeshStandardMaterial({ map: TX.skin(spId, S.col), normalMap: TX.scaleNormal(), roughness: .78, metalness: 0, normalScale: new THREE.Vector2(.7, .7) });
    m.normalMap.repeat.set(1, 1); return SKIN_MATS[spId] = m; }
  function markMat(spId) { const k = 'mk' + spId; if (mats[k]) return mats[k]; return mats[k] = new THREE.MeshStandardMaterial({ color: C(SPECIES[spId].col[2]), roughness: .7, normalMap: TX.scaleNormal() }); }
  const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return .5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
  // lofted skinned body over spine nodes [x,y,rw,rh,tag]; returns geometry with skinIndex/skinWeight (bone k = node k)
  function loftSkinned(sp, K, SUB, bodyLen) {
    const N = sp.length, rings = []; const at = (t) => { const i = Math.min(N - 2, Math.floor(t)), f = t - i; const a = sp[Math.max(0, i - 1)], b = sp[i], c = sp[i + 1], d = sp[Math.min(N - 1, i + 2)]; return [0, 1, 2, 3].map(k => cr(a[k], b[k], c[k], d[k], f)); };
    const ts = []; for (let i = 0; i < N - 1; i++) for (let s = 0; s < SUB; s++) ts.push(i + s / SUB); ts.push(N - 1);
    const pos = [], uv = [], si = [], sw = [], idx = []; let arc = 0, prev = null;
    const pushRing = (c, tan, t, scale, ext) => { let tx = tan[0], ty = tan[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl; const ux = -ty, uy = tx;
      const cx = c[0] + tx * (ext || 0), cy = c[1] + ty * (ext || 0); if (prev) arc += Math.hypot(cx - prev[0], cy - prev[1]); prev = [cx, cy];
      const i0 = Math.min(N - 1, Math.floor(t)), i1 = Math.min(N - 1, i0 + 1), f = Math.min(1, t - i0);
      for (let k = 0; k <= K; k++) { const a = k / K * Math.PI * 2, cu = Math.cos(a), sz = Math.sin(a), rw = Math.max(.004, c[2] * scale), rh = Math.max(.004, c[3] * scale);
        const bul = cu < 0 ? 1.06 : (1 - .08 * cu * cu); // fuller belly, slightly peaked back
        pos.push(cx + ux * cu * rh * bul, cy + uy * cu * rh * bul, sz * rw * (1 - .06 * Math.abs(cu)));
        uv.push(arc / bodyLen, k / K); si.push(i0, i1, 0, 0); sw.push(1 - f, f, 0, 0); } rings.push(1); };
    // closed tail tip
    { const c = at(0), n = at(.05); pushRing(c, [n[0] - c[0], n[1] - c[1]], 0, .05, -c[2] * 1.2); }
    for (const t of ts) { const c = at(Math.min(N - 1 - 1e-4, t)), a = at(Math.max(0, t - .05)), b = at(Math.min(N - 1 - 1e-4, t + .05)); pushRing(c, [b[0] - a[0], b[1] - a[1]], t, 1); }
    { const c = at(N - 1 - 1e-4), a = at(N - 1.1); pushRing(c, [c[0] - a[0], c[1] - a[1]], N - 1, .35, c[2] * .9); pushRing(c, [c[0] - a[0], c[1] - a[1]], N - 1, .04, c[2] * 1.25); }
    const R = rings.length; for (let r = 0; r < R - 1; r++) for (let k = 0; k < K; k++) { const a = r * (K + 1) + k, b = a + 1, c = a + K + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx); g.computeVertexNormals(); return g; }
  function capsule(r1, r2, len, seg) { const g = cyl(r1, r2, len, seg || 10, 2); g.translate(0, -len / 2, 0); const a = sph(r1 * 1.02, 1); return mergeG([g, a]); }
  const PART_COL = { head: 0xff2a2a, heart: 0xff8a00, neck: 0xffe040, body: 0x40ff80, tail: 0x40c0ff, leg: 0x40c0ff, armor: 0x9090a0, wing: 0x40c0ff };
  function makeDino(spId, size, q) {
    q = q || QUALITY; const S = SPECIES[spId], B = SIM.body(spId, size || 1), H = B.H, sp = B.spine, N = sp.length, feats = B.feats || [], cols = S.col;
    const K = q === 'low' ? 10 : (q === 'high' ? 18 : 14), SUB = q === 'low' ? 2 : (q === 'high' ? 5 : 4);
    let P = sp.findIndex(s => s[4] === 'body'); if (P < 0) P = 0;
    let bodyLen = 0; for (let i = 1; i < N; i++) bodyLen += Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]);
    const bones = sp.map(() => new THREE.Bone()); const restW = sp.map(s => new THREE.Vector3(s[0], s[1], 0));
    bones.forEach((b, k) => { if (k === P) b.position.copy(restW[k]); else { const par = k > P ? k - 1 : k + 1; b.position.set(sp[k][0] - sp[par][0], sp[k][1] - sp[par][1], 0); } });
    bones.forEach((b, k) => { if (k !== P) bones[k > P ? k - 1 : k + 1].add(b); });
    const geo = loftSkinned(sp, K, SUB, bodyLen); const sm = skinMat(spId);
    const mesh = new THREE.SkinnedMesh(geo, sm); mesh.add(bones[P]); mesh.bind(new THREE.Skeleton(bones)); mesh.castShadow = true; mesh.frustumCulled = false;
    const root = new THREE.Group(), bodyG = new THREE.Group(); root.add(bodyG); bodyG.add(mesh);
    const attach = (k, obj, wx, wy, wz) => { obj.position.set(wx - restW[k].x, wy - restW[k].y, wz || 0); bones[k].add(obj); return obj; };
    const nearest = (x, tags) => { let bi = P, bd = 1e9; sp.forEach((s, k) => { if (tags && !tags.includes(s[4])) return; const d = Math.abs(s[0] - x); if (d < bd) { bd = d; bi = k; } }); return bi; };
    const meshOf = (g, m, cast) => { const o = new THREE.Mesh(g, m); o.castShadow = cast !== false; return o; };
    const headIdx = sp.map((s, k) => s[4] === 'head' ? k : -1).filter(k => k >= 0), hk = headIdx[0], hd = sp[hk], hEnd = sp[headIdx[headIdx.length - 1]];
    const neckIdx = sp.map((s, k) => s[4] === 'neck' ? k : -1).filter(k => k >= 0), tailIdx = sp.map((s, k) => s[4] === 'tail' ? k : -1).filter(k => k >= 0);
    // eyes + brow
    for (const z of [-1, 1]) { const e = meshOf(sph(hd[2] * .2, 1), M_EYE(), false); attach(hk, e, hd[0] + hd[2] * .35, hd[1] + hd[3] * .3, z * hd[2] * .82); }
    // jaw
    let jaw = null; if (S.plan !== 'ptero') { const jl = Math.hypot(hEnd[0] - hd[0], hEnd[1] - hd[1]) + hEnd[2] * .9, jr = hd[2] * .62;
      const jg = mergeG([{ g: xf(cyl(jr * .35, jr, jl, 10, 1), jl / 2, 0, 0, 0, 0, Math.PI / 2, 1, 1, 1), m: 0 }, { g: xf(cyl(jr * .3, jr * .9, jl * .92, 8, 1), jl / 2, jr * .25, 0, 0, 0, Math.PI / 2, 1, .4, 1), m: 1 }]);
      const jm = new THREE.Mesh(jg, [sm, M_MOUTH()]); jm.castShadow = true; jm.scale.set(1, .55, 1); jaw = new THREE.Group(); jaw.add(jm); jm.position.set(0, -jr * .2, 0);
      attach(hk, jaw, hd[0] - hd[2] * .45, hd[1] - hd[3] * .45, 0); jaw.rotation.z = -.12;
      if (S.atk) { const tg = []; const n = q === 'low' ? 4 : 7; for (let i = 0; i < n; i++) { const f = (i + .5) / n, x = jl * (.15 + f * .8), y = jr * .1; for (const z of [-1, 1]) { tg.push(xf(cone(jr * .07, jr * .35, 4), x, y + jr * .15, z * jr * .55 * (1 - f * .45))); } }
        const up = []; for (let i = 0; i < n; i++) { const f = (i + .5) / n, x = hd[0] + (hEnd[0] - hd[0] + hEnd[2] * .6) * (.2 + f * .78), y = hd[1] + (hEnd[1] - hd[1]) * f - hd[3] * (.62 - f * .25); for (const z of [-1, 1]) up.push(xf(cone(jr * .07, jr * .4, 4), x - hd[0], y - hd[1], z * hd[2] * .5 * (1 - f * .45), Math.PI)); }
        jaw.add(meshOf(mergeG(tg), M_BONE(), false)); bones[hk].add(meshOf(mergeG(up), M_BONE(), false)); } }
    // head / body features
    const hx = hd[0], hy = hd[1];
    const F = (k, g, m, x, y, z) => attach(k, meshOf(g, m), x, y, z);
    if (feats.includes('crest')) F(hk, xf(capsule(hd[2] * .22, hd[2] * .12, H * .95, 8), 0, 0, 0, 0, 0, 2.1), markMat(spId), hx - hd[2] * .1, hy + hd[3] * .6);
    if (feats.includes('dcrest')) for (const z of [-1, 1]) F(hk, xf(new THREE.CylinderGeometry(H * .2, H * .2, H * .02, 12, 1, false, 0, Math.PI), 0, 0, 0, Math.PI / 2, 0, 0, 1.4, 1, .8), markMat(spId), hx + H * .1, hy + hd[3] * .7, z * hd[2] * .3);
    if (feats.includes('pcrest')) F(hk, xf(cone(H * .09, H * .8, 5), 0, 0, 0, 0, 0, 1.3), markMat(spId), hx - H * .3, hy + H * .12);
    if (feats.includes('dome')) F(hk, xf(sph(hd[2] * 1.12, 2), 0, 0, 0, 0, 0, 0, 1, .78, 1), markMat(spId), hx - hd[2] * .1, hy + hd[3] * .55);
    if (feats.includes('horns2')) for (const z of [-1, 1]) F(hk, xf(cone(hd[2] * .2, hd[3] * 1.4, 7), 0, 0, 0, z * .5, 0, -.5), M_BONE(), hx + hd[2] * .1, hy + hd[3] * 1.1, z * hd[2] * .55);
    if (feats.includes('brow')) for (const z of [-1, 1]) F(hk, xf(sph(hd[2] * .3, 1), 0, 0, 0, 0, 0, 0, 1.6, .6, .7), markMat(spId), hx + hd[2] * .3, hy + hd[3] * .8, z * hd[2] * .55);
    if (feats.includes('beak')) F(headIdx[headIdx.length - 1], xf(cone(hEnd[2] * .9, hEnd[2] * 2.4, 6), 0, 0, 0, 0, 0, -Math.PI / 2, 1, 1, .8), M_KER(), hEnd[0] + hEnd[2] * 1.4, hEnd[1] - hEnd[3] * .1);
    if (feats.includes('frill') || feats.includes('sfrill')) { const fr = new THREE.CylinderGeometry(H * .44, H * .44, H * .045, 18, 1, false, 0, Math.PI); xf(fr, 0, 0, 0, Math.PI / 2, 0, Math.PI / 2 + .55);
      F(hk, fr, markMat(spId), hx - H * .16, hy + H * .22);
      if (feats.includes('sfrill')) for (let i = 0; i < 7; i++) { const a = -1.3 + i * .43; F(hk, xf(cone(H * .045, H * .55, 5), 0, 0, 0, -a, 0, .55), M_BONE(), hx - H * .3, hy + H * .25 + Math.cos(a) * H * .46, Math.sin(a) * H * .46); } }
    if (feats.includes('horns3')) { for (const z of [-1, 1]) F(hk, xf(cone(hd[2] * .16, H * .75, 7), 0, 0, 0, 0, 0, -1.05), M_BONE(), hx + hd[2] * .4, hy + hd[3] * 1.0, z * hd[2] * .5); F(headIdx[headIdx.length - 1], xf(cone(hd[2] * .14, H * .3, 6), 0, 0, 0, 0, 0, -.5), M_BONE(), hEnd[0] - hEnd[2], hEnd[1] + hEnd[3] * 1.1); }
    if (feats.includes('horn1')) F(headIdx[headIdx.length - 1], xf(cone(hd[2] * .2, H * .62, 7), 0, 0, 0, 0, 0, -.35), M_BONE(), hEnd[0] - hEnd[2] * 1.3, hEnd[1] + hEnd[3] * 1.2);
    if (feats.includes('plates')) for (let i = 0; i < 9; i++) { const k = Math.min(N - 1, 1 + i), s = sp[k]; if (s[4] === 'head') continue; const sz = H * (.24 + .2 * Math.sin(i / 8 * Math.PI));
      F(k, xf(sph(sz * .55, 1), 0, 0, 0, 0, Math.PI / 2, 0, .16, 1.25, 1), i % 2 ? markMat(spId) : std('plate', { color: 0xb8643a, roughness: .7 }), s[0], s[1] + s[3] * .9 + sz * .4, (i % 2 ? 1 : -1) * s[2] * .12); }
    if (feats.includes('spikes')) { const k = tailIdx[0] != null ? Math.min(tailIdx[tailIdx.length - 1], 1) : 0, t0 = sp[k]; for (const z of [-1, 1]) for (const j of [0, 1]) F(k, xf(cone(H * .05, H * .65, 6), 0, 0, 0, z * 1.1, 0, .6), M_BONE(), t0[0] + H * j * .25, t0[1] + H * .08, z * H * .12); }
    if (feats.includes('club')) F(0, xf(sph(H * .22, 1), 0, 0, 0, 0, 0, 0, 1.3, .75, 1.15), markMat(spId), sp[0][0], sp[0][1]);
    if (feats.includes('armorplates')) { const ag = []; for (let i = 0; i < 26; i++) { const k = P + (i % 3) - 1, s = sp[Math.max(0, Math.min(N - 1, k))]; const a = (Math.floor(i / 3) / 8) * 2.6 - 1.3; ag.push(xf(cone(H * .085, H * .17, 5), s[0] - restW[P].x + (i % 3) * .12 * H - .1 * H, s[1] - restW[P].y + Math.cos(a) * s[3] * .96, Math.sin(a) * s[2] * .96, a, 0, 0)); }
      bones[P].add(meshOf(mergeG(ag), M_BONE())); }
    if (feats.includes('sail')) { const bn = sp.map((s, k) => s[4] === 'body' || (s[4] === 'tail' && k >= P - 1) ? k : -1).filter(k => k >= 0);
      const pts = []; bn.forEach((k, i) => { const s = sp[k], f = i / Math.max(1, bn.length - 1); pts.push([s[0], s[1] + s[3] * .8, s[0], s[1] + s[3] * .8 + H * (.25 + .7 * Math.sin(f * Math.PI))]); });
      const pos = [], uvs = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; pos.push(a[0], a[1], 0, b[0], b[1], 0, a[2], a[3], 0, b[0], b[1], 0, b[2], b[3], 0, a[2], a[3], 0); uvs.push(0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1); }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); sg.computeVertexNormals();
      const sail = new THREE.Mesh(sg, std('sail' + spId, { color: C(cols[2]).lerp(C(0xc06a40), .4), roughness: .6, side: THREE.DoubleSide })); sail.castShadow = true; sail.position.set(-restW[P].x, -restW[P].y, 0); bones[P].add(sail); }
    if (feats.includes('feathers')) { const fm = std('fth' + spId, { color: C(cols[2]), roughness: .9, side: THREE.DoubleSide }); for (let i = 0; i < 9; i++) { const k = Math.min(N - 1, Math.max(0, P - 3 + i)), s = sp[k]; F(k, xf(cone(H * .07, H * .3, 4), 0, 0, 0, 0, 0, 1.0 + (s[4] === 'tail' ? .6 : 0)), fm, s[0], s[1] + s[3] * .95); } }
    // legs (segmented, hinged groups)
    const legs = B.legs.map((l, i) => { const L = l.len, th = l.th, quad = S.plan === 'quad', k = l.front ? nearest(l.x, ['body', 'neck']) : P;
      const hip = new THREE.Group(); attach(k, hip, l.x, L, l.z);
      const thighG = quad ? capsule(th * 1.15, th * .85, L * .52, 10) : capsule(th * 1.45, th * .8, L * .44, 10);
      const thigh = meshOf(thighG, sm); hip.add(thigh);
      const knee = new THREE.Group(); knee.position.y = quad ? -L * .52 : -L * .44; hip.add(knee); knee.add(meshOf(quad ? capsule(th * .85, th * .7, L * .46, 9) : capsule(th * .78, th * .5, L * .42, 9), sm));
      const ankle = new THREE.Group(); ankle.position.y = quad ? -L * .46 : -L * .42; knee.add(ankle);
      if (!quad) { ankle.add(meshOf(capsule(th * .5, th * .38, L * .26, 8), sm)); }
      const foot = new THREE.Group(); foot.position.y = quad ? 0 : -L * .26; ankle.add(foot);
      const toes = []; if (quad) { toes.push({ g: xf(cyl(th * .95, th * 1.05, th * .5, 10), 0, -th * .1, 0), m: 0 }); for (let t = 0; t < 4; t++) toes.push({ g: xf(sph(th * .22, 0), th * .7, -th * .25, (t - 1.5) * th * .45, 0, 0, 0, 1, .7, 1), m: 1 }); }
      else for (let t = -1; t <= 1; t++) { toes.push({ g: xf(capsule(th * .22, th * .14, th * 1.6, 6), 0, 0, 0, 0, t * .35, Math.PI / 2), m: 0 }); toes.push({ g: xf(cone(th * .12, th * .5, 5), th * 1.7 * Math.cos(t * .35), -th * .1, -th * 1.7 * Math.sin(t * .35), 0, -t * .35, -Math.PI / 2 - .4), m: 1 }); }
      const fm = new THREE.Mesh(mergeG(toes), [sm, M_KER()]); fm.castShadow = true; foot.add(fm);
      return { hip, knee, ankle, foot, quad, front: !!l.front, side: l.z > 0 ? 1 : -1, i }; });
    // arms
    const arms = []; if (B.arms) { const a = B.arms, k = nearest(a.x, ['body', 'neck']); for (const z of [-1, 1]) { const sh = new THREE.Group(); attach(k, sh, a.x, a.y, z * a.z);
      sh.add(meshOf(capsule(a.len * .14 + .02, a.len * .1 + .015, a.len * .55, 7), sm)); const el = new THREE.Group(); el.position.y = -a.len * .55; sh.add(el);
      el.add(meshOf(capsule(a.len * .1 + .015, a.len * .07 + .01, a.len * .5, 6), sm)); const cl = []; const big = feats.includes('claws');
      for (let t = -1; t <= 1; t += (big ? 1 : 2)) cl.push(xf(cone(a.len * (big ? .07 : .04), a.len * (big ? .7 : .2), 5), a.len * .08, -a.len * (big ? .8 : .58), t * a.len * .05, 0, 0, 2.6));
      el.add(meshOf(mergeG(cl), M_KER())); el.rotation.z = -.9; sh.rotation.z = .5; arms.push({ sh, el }); } }
    // wings
    const wings = []; if (B.wings) { const w = B.wings.span / 2, wm = std('wing' + spId, { color: C(cols[0]).lerp(C(cols[1]), .3), roughness: .7, side: THREE.DoubleSide });
      for (const z of [-1, 1]) { const sh = new THREE.Group(); attach(P, sh, sp[P][0] + H * .15, sp[P][1], 0); const mk = (pts) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.computeVertexNormals(); return g; };
        const inner = mk([0, 0, 0, -H * .55, 0, z * w * .5, H * .22, 0, z * w * .5, 0, 0, 0, H * .22, 0, z * w * .5, H * .3, 0, z * .1]); sh.add(meshOf(inner, wm));
        const el = new THREE.Group(); el.position.set(0, 0, z * w * .5); sh.add(el); el.add(meshOf(mk([-H * .55, 0, 0, -H * .1, 0, z * w * .5, H * .22, 0, 0, H * .22, 0, 0, -H * .1, 0, z * w * .5, H * .3, 0, z * w * .52]), wm));
        el.add(meshOf(xf(cyl(.02 * H, .012 * H, w * .5, 5), H * .26, 0, z * w * .26, Math.PI / 2), M_KER())); wings.push({ sh, el, z }); } }
    // x-ray: hit spheres (sim rest pose) + glowing skin silhouette
    const xr = new THREE.Group(); xr.visible = false; const sg = sph(1, 1);
    for (const hb of B.hits) { if (hb.p === 'body' || hb.p === 'tail') continue; const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: PART_COL[hb.p] || 0xffffff, transparent: true, opacity: hb.p === 'head' || hb.p === 'heart' ? .85 : .35, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      m.position.set(hb.x, hb.y, hb.z); m.scale.setScalar(hb.r * (hb.p === 'head' || hb.p === 'heart' ? 1.15 : 1)); m.renderOrder = 10; xr.add(m); }
    const ghost = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial({ color: 0x60ffb0, transparent: true, opacity: .16, depthTest: false, depthWrite: false, wireframe: true, fog: false, toneMapped: false }));
    ghost.bind(mesh.skeleton, mesh.bindMatrix); ghost.renderOrder = 9; ghost.frustumCulled = false; bodyG.add(ghost); ghost.visible = false; root.add(xr);
    const v = { root, bodyG, mesh, ghost, bones, P, hk, neckIdx, tailIdx, headIdx, jaw, legs, arms, wings, xr, B, H, sp: spId, plan: S.plan, phase: Math.random() * 6, amp: 0, w: { graze: 0, alert: 0, stalk: 0, attack: 0, run: 0, charge: 0 }, roarT: 0, look: 0 };
    return v; }
  function animDino(v, st, speed, dt, t) {
    const H = v.H, biped = v.plan === 'theropod' || v.plan === 'raptor';
    const stride = H * (biped ? 1.9 : 1.5); v.phase += dt * Math.PI * 2 * Math.max(0, speed) / stride;
    const tgtAmp = speed > .15 ? Math.min(1, .35 + speed / (H * 4.5)) : 0; v.amp += (tgtAmp - v.amp) * Math.min(1, dt * 6); const amp = v.amp;
    const W = v.w, k = Math.min(1, dt * 4); const want = { graze: st === 0 ? 1 : 0, alert: st === 8 ? 1 : 0, stalk: st === 9 ? 1 : 0, attack: st === 4 ? 1 : 0, run: (st === 2 || st === 3) ? 1 : 0, charge: st === 3 ? 1 : 0 };
    for (const key in W) W[key] += (want[key] - W[key]) * k;
    if (v.roarT > 0) v.roarT -= dt; const roar = v.roarT > 0 ? Math.sin(Math.min(1, v.roarT / 1.4) * Math.PI) : 0;
    const ph = v.phase, B = v.bones;
    // spine
    v.tailIdx.forEach((bi, j) => { const b = B[bi]; const d = v.P - bi; b.rotation.y = Math.sin(t * 1.4 + ph * .5 - d * .55) * (.05 + .05 * amp) * (1 - W.run * .5) * (1 + d * .15); b.rotation.z = (-.02 + W.run * .02 + W.stalk * .03) * (1 + d * .2) + Math.sin(ph * 2) * .015 * amp; });
    const nN = Math.max(1, v.neckIdx.length); const neckPitch = W.graze * (-1.05 / nN) * (v.plan === 'quad' && H > 3 ? .5 : 1) + W.alert * (.22 / nN) + W.stalk * (-.25 / nN) + W.run * (-.12 / nN) + W.attack * (Math.sin(t * 7) * .22 - .1) / nN + roar * (.35 / nN);
    v.look += ((W.alert > .5 ? Math.sin(t * .9) * .35 : 0) - v.look) * Math.min(1, dt * 2);
    v.neckIdx.forEach((bi) => { B[bi].rotation.z = neckPitch + Math.sin(ph * 2 + .5) * .02 * amp; B[bi].rotation.y = v.look / nN; });
    if (v.hk != null) { const hb = B[v.hk]; hb.rotation.z = W.graze * (-.25 + Math.sin(t * 3) * .05) + W.alert * .1 + roar * .2; hb.rotation.y = v.look * .4; }
    if (v.jaw) v.jaw.rotation.z = -.08 - Math.max(W.attack * (Math.sin(t * 7) > 0 ? .55 : .12), W.charge * .3, roar * .75, W.graze * (Math.sin(t * 4) > .3 ? .12 : 0));
    // body bob/tilt
    const crouch = W.stalk * H * .1; v.bodyG.position.y = (biped ? Math.abs(Math.sin(ph)) * H * .045 : Math.abs(Math.sin(ph)) * H * .02) * amp - crouch;
    v.bodyG.rotation.z = -.05 * W.run - .03 * W.stalk + W.attack * Math.sin(t * 7) * .04; v.bodyG.rotation.x = Math.sin(ph) * .025 * amp;
    B[v.P].rotation.z = Math.sin(ph * 2) * .015 * amp;
    // legs
    for (const L of v.legs) { const p2 = ph + (L.side > 0 ? 0 : Math.PI) + (L.front ? Math.PI / 2 : 0), s = Math.sin(p2), lift = Math.max(0, Math.cos(p2));
      if (!L.quad) { const cr = W.stalk; L.hip.rotation.z = .34 + cr * .3 + s * .62 * amp; L.knee.rotation.z = -.82 - cr * .35 - lift * .7 * amp; L.ankle.rotation.z = .72 + cr * .1 + lift * .35 * amp - s * .15 * amp; L.foot.rotation.z = -(L.hip.rotation.z + L.knee.rotation.z + L.ankle.rotation.z) + lift * .3 * amp; }
      else { const sgn = L.front ? 1 : -1; L.hip.rotation.z = s * .38 * amp + W.graze * (L.front ? .08 : 0); L.knee.rotation.z = sgn * lift * .55 * amp; L.ankle.rotation.z = 0; L.foot.rotation.z = -(L.hip.rotation.z + L.knee.rotation.z); } }
    v.arms.forEach((a, i) => { a.sh.rotation.z = .5 + Math.sin(ph + i * Math.PI) * .2 * amp + W.attack * Math.sin(t * 7) * .3; a.el.rotation.z = -.9 - W.charge * .3; });
    v.wings.forEach((w) => { const f = st === 7 ? .25 + Math.sin(t * 3) * .08 : Math.sin(t * 5.5 + v.phase) * .65; w.sh.rotation.x = w.z * -f; w.el.rotation.x = w.z * -f * .6; });
  }
  // ---------- scenery ----------
  // tree kinds: 0 broadleaf, 1 conifer, 2 palm, 3 dead, 4 cycad / tree fern. Material slots: 0 bark, 1 leaves (solid), 2 fronds (alpha)
  function treeGeo(kind, lod, seed) { const r = SIM.mulberry(seed || 11), parts = [], hi = lod === 0;
    const trunk = (h, r0, r1, bend, seg) => { const g = cyl(r1, r0, h, seg || (hi ? 8 : 5), hi ? 6 : 2); g.translate(0, h / 2, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / h; p.setX(i, p.getX(i) + bend * y * y * h); } g.computeVertexNormals(); return shadeY(tint(g, 0xffffff), 0, h * .3, .55); };
    const clump = (x, y, z, s, col) => canopy(r, x, y, z, s, hi ? 16 : 7, hi).g;
    const fronds = (x, y, z, n, len, wid, droop, col) => { const out = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + r() * .4, segs = hi ? 4 : 2; const g = new THREE.PlaneGeometry(wid, len, 1, segs); g.translate(0, len / 2, 0); const p = g.attributes.position;
        for (let k = 0; k < p.count; k++) { const yy = p.getY(k) / len; p.setZ(k, -Math.sin(yy * 1.3) * len * droop * yy); } g.rotateX(-Math.PI / 2 + .55); g.rotateY(-a + Math.PI / 2); g.translate(x, y, z); g.computeVertexNormals(); const nn = g.attributes.normal; for (let k = 0; k < nn.count; k++) nn.setXYZ(k, nn.getX(k) * .4, .9, nn.getZ(k) * .4); tint(g, col, .1); out.push({ g, m: 2 }); } return out; };
    if (kind === 0) { const h = 5 + r() * 2; parts.push({ g: trunk(h, .42, .24, .08), m: 0 }); const br = hi ? 7 : 4; for (let i = 0; i < br; i++) { const a = i / br * 6.28 + r(), rr = 1.4 + r() * 1.4, y = h + r() * 2.2 - .4; parts.push({ g: clump(Math.cos(a) * rr, y, Math.sin(a) * rr, 1.5 + r() * .9, 0xffffff), m: 1 }); } parts.push({ g: clump(0, h + 2, 0, 2.1, 0xffffff), m: 1 }); }
    else if (kind === 1) { const h = 10 + r() * 3; parts.push({ g: trunk(h * .8, .38, .12, 0), m: 0 }); const lay = hi ? 6 : 3; for (let i = 0; i < lay; i++) { const f = i / lay, rad = 3.2 * (1 - f * .8) + .4, y = 2.2 + f * h * .75; const g = jitter(cone(rad, h * .3, hi ? 12 : 7), .22, i + seed); g.translate(0, y + h * .15, 0); radialN(g, 0, y - h * .05, 0, .55); tint(g, 0xffffff, .08); shadeY(g, y, y + h * .3, .5); parts.push({ g, m: 3 }); } }
    else if (kind === 2) { const h = 8 + r() * 4, bend = .12 + r() * .1; const tg = trunk(h, .32, .2, bend, hi ? 7 : 5); const tp = tg.attributes.position; for (let i = 0; i < tp.count; i++) { const y = tp.getY(i); const ring = 1 + .12 * Math.max(0, Math.sin(y * 6)); tp.setX(i, (tp.getX(i) - bend * (y / h) ** 2 * h) * ring + bend * (y / h) ** 2 * h); tp.setZ(i, tp.getZ(i) * ring); } tg.computeVertexNormals(); parts.push({ g: tg, m: 0 });
      parts.push(...fronds(bend * h, h, 0, hi ? 9 : 6, 4.6, 1.5, .5, 0xffffff)); parts.push({ g: tint(xf(sph(.45, 1), bend * h, h - .2, 0), 0x6a5030), m: 0 }); }
    else if (kind === 3) { const h = 6 + r() * 2; parts.push({ g: trunk(h, .36, .12, .05), m: 0 }); for (let i = 0; i < (hi ? 5 : 3); i++) { const y = h * (.45 + r() * .45), a = r() * 6.28, l = 1.5 + r() * 2; const g = cyl(.04, .1, l, 5); g.translate(0, l / 2, 0); g.rotateZ(-.9 - r() * .4); g.rotateY(a); g.translate(0, y, 0); tint(g, 0xffffff); parts.push({ g, m: 0 }); } }
    else { const h = 1.8 + r() * 2.2; const tg = trunk(h, .34, .3, 0, hi ? 8 : 6); parts.push({ g: tg, m: 0 }); parts.push(...fronds(0, h, 0, hi ? 12 : 7, 3.2, 1.2, .45, 0xffffff)); }
    return mergeG(parts); }
  function rockGeo(seed, lod) { const g = jitter(sph(1, lod === 0 ? 2 : 1), .55, seed); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { p.setY(i, p.getY(i) * .62 + .25); } g.computeVertexNormals(); tint(g, 0xffffff, .12); return shadeY(g, -.2, .6, .55); }
  // smooth "canopy" normals: point away from a centre (plus an upward bias) so foliage shades as a soft volume, not facets
  function radialN(g, cx, cy, cz, up) { const p = g.attributes.position, n = g.attributes.normal || new THREE.BufferAttribute(new Float32Array(p.count * 3), 3); const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i) - cx, p.getY(i) - cy, p.getZ(i) - cz); v.y = v.y * .8 + v.length() * (up || 0); v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } g.setAttribute('normal', n); return g; }
  // a leafy clump: a dark smooth core (no see-through) wrapped in alpha-tested leaf-cluster cards
  function canopy(r, x, y, z, s, n, hi) { const parts = [];
    const core = new THREE.IcosahedronGeometry(s * .62, hi ? 2 : 1); const cp = core.attributes.position; for (let i = 0; i < cp.count; i++) cp.setY(i, cp.getY(i) * .85);
    core.translate(x, y, z); radialN(core, x, y, z, .25); const uv = core.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, .5, .5); tint(core, 0x8a8a80, .06); shadeY(core, y - s, y + s, .4); parts.push(core);
    const q = new THREE.Quaternion(), e = new THREE.Euler(), d = new THREE.Vector3();
    for (let i = 0; i < n; i++) { d.set(r() * 2 - 1, r() * 1.6 - .5, r() * 2 - 1).normalize(); const sz = s * (.95 + r() * .45); const g = new THREE.PlaneGeometry(sz, sz);
      e.set(r() * 6.28, r() * 6.28, r() * 6.28); q.setFromEuler(e); g.applyQuaternion(q); g.translate(x + d.x * s * .62, y + d.y * s * .55, z + d.z * s * .62);
      radialN(g, x, y - s * .1, z, .3); tint(g, 0xffffff, .14); shadeY(g, y - s, y + s, .6); parts.push(g); }
    return { g: mergeG(parts.map(g => ({ g: g.index ? g.toNonIndexed() : g, m: 0 }))), m: 1 }; }
  function bushGeo(seed) { const r = SIM.mulberry(seed), parts = []; for (let i = 0; i < 3; i++) { const a = r() * 6.28, d = r() * .5, sc = .55 + r() * .45; parts.push(canopy(r, Math.cos(a) * d, sc * .75, Math.sin(a) * d, sc, 11, true)); } return mergeG(parts.map(p => ({ g: p.g, m: 0 }))); }
  function fernGeo(seed) { const r = SIM.mulberry(seed), parts = []; const n = 9; for (let i = 0; i < n; i++) { const a = i / n * 6.28 + r() * .5, len = .9 + r() * .6; const g = new THREE.PlaneGeometry(.5, len, 1, 3); g.translate(0, len / 2, 0); const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const yy = p.getY(k) / len; p.setZ(k, -yy * yy * len * .6); } g.rotateX(-Math.PI / 2 + .9); g.rotateY(-a + Math.PI / 2); g.computeVertexNormals(); const nn = g.attributes.normal; for (let k = 0; k < nn.count; k++) nn.setXYZ(k, 0, 1, 0); tint(g, 0xffffff, .15); parts.push({ g, m: 0 }); } return mergeG(parts); }
  function grassGeo() { const parts = []; for (let i = 0; i < 3; i++) { const g = new THREE.PlaneGeometry(1.3, .8, 1, 1); g.translate(0, .4, 0); g.rotateY(i / 3 * Math.PI); const n = g.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0); const c = new Float32Array(n.count * 3); const p = g.attributes.position; for (let k = 0; k < n.count; k++) { const s = p.getY(k) > .1 ? 1.06 : .8; c[k * 3] = c[k * 3 + 1] = c[k * 3 + 2] = s; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g); } return mergeG(parts); }
  // stands: wooden tower with ladder and roof (origin at ground)
  function standGeo() { const P = [], W = 0, D = 1, ROOF = 2; const post = (x, z, h, y0) => xf(cyl(.11, .13, h, 6), x, (y0 || 0) + h / 2, z);
    for (const x of [-1.35, 1.35]) for (const z of [-1.35, 1.35]) { P.push({ g: post(x, z, 3.1), m: D }); P.push({ g: post(x * 1.03, z * 1.03, 2.5, 3), m: D }); }
    for (const [a, b, c, d] of [[-1.35, -1.35, 1.35, 1.35], [1.35, -1.35, -1.35, 1.35]]) for (const zz of [0]) { const l = Math.hypot(c - a, 2.6); P.push({ g: xf(box(.08, l, .08), 0, 1.5, a, Math.atan2(c - a, 2.6), 0, 0), m: D }); P.push({ g: xf(box(.08, l, .08), a, 1.5, 0, 0, 0, Math.atan2(c - a, 2.6)), m: D }); }
    P.push({ g: xf(box(3.2, .14, 3.2), 0, 2.95, 0), m: W }); for (const [x, z, sx, sz] of [[0, 1.5, 3.2, .08], [0, -1.5, 3.2, .08], [1.5, 0, .08, 3.2]]) P.push({ g: xf(box(sx, .85, sz), x, 3.45, z), m: W });
    P.push({ g: xf(box(.08, .85, 1.1), -1.5, 3.45, -1.05), m: W }); P.push({ g: xf(box(.08, .85, 1.1), -1.5, 3.45, 1.05), m: W });
    const roof = cone(2.75, 1.25, 4); roof.rotateY(Math.PI / 4); roof.translate(0, 6.1, 0); P.push({ g: roof, m: ROOF });
    for (const z of [-.3, .3]) P.push({ g: xf(box(.07, 3.2, .07), -2.05, 1.5, z, 0, 0, -.18), m: D }); for (let i = 0; i < 7; i++) P.push({ g: xf(box(.06, .06, .66), -2.05 + (i * .42 - 1.3) * .18, .2 + i * .42, 0), m: D });
    return mergeG(P); }
  function hideGeo() { const P = []; const r = SIM.mulberry(9); for (let i = 0; i < 36; i++) { const a = i / 36 * 4.4 + .9, x = Math.cos(a) * 2.3, z = Math.sin(a) * 2.3, h = 1.3 + r() * .5; P.push({ g: xf(cyl(.04, .06, h, 4), x, h / 2, z, (r() - .5) * .3, 0, (r() - .5) * .3), m: 0 }); }
    for (let i = 0; i < 14; i++) { const a = i / 14 * 4.4 + .9; P.push({ g: tint(jitter(xf(sph(.55, 1), Math.cos(a) * 2.35, .8 + r() * .5, Math.sin(a) * 2.35, 0, 0, 0, 1, .8, 1), .25, i), 0xffffff, .2), m: 1 }); }
    const net = new THREE.CylinderGeometry(2.4, 2.4, .05, 14, 1, false, .9, 4.4); net.translate(0, 1.75, 0); P.push({ g: net, m: 1 }); return mergeG(P); }
  // landmarks (local origin at ground)
  function landmarkGeo(type) { const P = []; const r = SIM.mulberry(type.length * 17);
    if (type === 'bones') { for (let i = 0; i < 7; i++) { const x = -6 + i * 1.6, s = 1 - Math.abs(i - 2.5) * .12; for (const z of [-1, 1]) { const g = new THREE.TorusGeometry(3.4 * s, .16, 6, 14, Math.PI * .62); g.rotateY(Math.PI / 2); g.rotateX(z > 0 ? 0 : Math.PI); g.rotateZ(Math.PI / 2 * 0); g.rotateY(0); g.translate(x, 0, 0); P.push({ g, m: 0 }); } }
      for (let i = 0; i < 16; i++) P.push({ g: xf(sph(.38 - i * .012, 1), -8 + i * 1.25, 3.3 - Math.abs(i - 6) * .06 - (i > 11 ? (i - 11) * .5 : 0) + (i < 3 ? -(3 - i) * .6 : 0), 0), m: 0 });
      P.push({ g: xf(jitter(sph(1.6, 2), .4, 5), -9.5, 1.1, 0, 0, 0, .2, 1.5, .8, .9), m: 0 }); P.push({ g: xf(cone(.5, 1.2, 6), -11.5, .6, .4, 0, 0, 1.6), m: 0 }); P.push({ g: xf(cone(.5, 1.2, 6), -11.5, .6, -.4, 0, 0, 1.6), m: 0 }); for (let i = 0; i < 10; i++) P.push({ g: xf(sph(.28 - i * .02, 1), 7 + i * 1.1, .25, Math.sin(i * .6) * 1.2), m: 0 }); }
    else if (type === 'arch') { for (const z of [-1, 1]) P.push({ g: xf(jitter(cyl(2.4, 3.4, 12, 9, 6), 1, 3 + z), 0, 6, z * 8.5), m: 1 }); const g = new THREE.TorusGeometry(8.5, 2.2, 8, 16, Math.PI); P.push({ g: xf(jitter(g, 1.1, 9), 0, 11, 0, 0, Math.PI / 2, 0), m: 1 }); }
    else if (type === 'ruins') { for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, x = Math.cos(a) * 9, z = Math.sin(a) * 9, fallen = i === 3 || i === 6, h = fallen ? 2 : 5 + r() * 3;
        if (fallen) { P.push({ g: xf(cyl(.9, 1, 6, 10, 3), x + 2, .9, z, Math.PI / 2, a, 0), m: 1 }); P.push({ g: xf(cyl(1, 1.1, 1.4, 10), x, .7, z), m: 1 }); }
        else { P.push({ g: xf(jitter(cyl(.85, 1.05, h, 10, 4), .12, i), x, h / 2, z), m: 1 }); P.push({ g: xf(box(2.4, .5, 2.4), x, h + .25, z, 0, a, 0), m: 1 }); } }
      P.push({ g: xf(box(8, .6, 1.6), 9 * Math.cos(.39), 7.9, 9 * Math.sin(.39), 0, -.39 - Math.PI / 2, 0), m: 1 }); P.push({ g: xf(cyl(4.5, 5, .5, 16), 0, .1, 0), m: 1 }); P.push({ g: xf(box(1.6, 1.2, 3), 0, .7, 0), m: 1 }); }
    else if (type === 'monolith') { P.push({ g: xf(jitter(box(3, 14, 2.2), .5, 4), 0, 6.8, 0, .05, 0, .04), m: 1 }); P.push({ g: xf(jitter(box(1.6, 6, 1.4), .3, 8), 5, 2.8, 3, 0, .5, -.12), m: 1 }); P.push({ g: xf(jitter(box(1.4, 3, 1.2), .3, 3), -4, 1.2, -3, .3, .3, .5), m: 1 }); }
    else if (type === 'nest') { for (let i = 0; i < 60; i++) { const a = r() * 6.283, rr = 3.6 + r() * 1.2, l = 1.8 + r() * 1.5; P.push({ g: xf(cyl(.05, .07, l, 4), Math.cos(a) * rr, .35 + r() * .5, Math.sin(a) * rr, Math.PI / 2 + (r() - .5) * .5, a + Math.PI / 2 + (r() - .5), 0), m: 2 }); }
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; P.push({ g: xf(sph(.45, 2), Math.cos(a) * 1.3, .45, Math.sin(a) * 1.3, 0, 0, 0, 1, 1.3, 1), m: 3 }); } }
    else if (type === 'camp') { const tent = new THREE.ConeGeometry(2.6, 2.6, 4, 1, true); tent.rotateY(Math.PI / 4); tent.translate(6, 1.3, -3); P.push({ g: tent, m: 4 }); P.push({ g: xf(box(1.2, .9, .9), -5, .45, -6), m: 2 }); P.push({ g: xf(box(1, 1.1, 1), -6.2, .55, -4.8, 0, .4, 0), m: 2 });
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; P.push({ g: xf(sph(.22, 0), Math.cos(a) * .7, .12, Math.sin(a) * .7), m: 1 }); } for (let i = 0; i < 4; i++) P.push({ g: xf(cyl(.06, .07, 1.1, 5), 0, .2, 0, Math.PI / 2, i * .8, 0), m: 2 });
      P.push({ g: xf(cyl(.05, .05, 5, 5), 3, 2.5, 5), m: 2 }); P.push({ g: xf(box(1.4, .8, .02), 3.7, 4.5, 5), m: 4 }); }
    return mergeG(P); }
  // ---------- hunters (co-op partners / rivals) ----------
  // ---------- jeep: open-top expedition 4x4, built from primitives (forward = +x, ground at y = 0) ----------
  function jeepModel() { const g = new THREE.Group(), paint = std('jeepPaint', { color: 0x5a6238, roughness: .72, metalness: .15 }), dark = std('jeepDark', { color: 0x23241e, roughness: .9 }),
      tire = std('jeepTire', { color: 0x161616, roughness: .95 }), chrome = std('jeepMetal', { color: 0x9a9a92, roughness: .35, metalness: .8 }), seat = std('jeepSeat', { color: 0x5a3a22, roughness: .9 }),
      glass = new THREE.MeshStandardMaterial({ color: 0xa8c8d8, roughness: .1, metalness: .2, transparent: true, opacity: .28, depthWrite: false }), lamp = new THREE.MeshStandardMaterial({ color: 0xfff4d0, emissive: 0xfff0c0, emissiveIntensity: .6 }), mud = std('jeepMud', { color: 0x5a4632, roughness: 1 });
    const box = (w, h, d, m, x, y, z, ry, rz) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); if (ry) b.rotation.y = ry; if (rz) b.rotation.z = rz; b.castShadow = true; b.receiveShadow = true; g.add(b); return b; };
    const cyl = (r, l, m, x, y, z, ax, seg) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, seg || 10), m); c.position.set(x, y, z); if (ax === 'z') c.rotation.x = Math.PI / 2; if (ax === 'x') c.rotation.z = Math.PI / 2; c.castShadow = true; g.add(c); return c; };
    box(3.7, .5, 1.75, paint, 0, .95, 0); box(3.5, .18, 1.6, mud, 0, .62, 0); // tub + mud-splashed sills
    box(1.25, .32, 1.62, paint, 1.25, 1.33, 0, 0, -.06); box(.12, .42, 1.5, dark, 1.9, 1.05, 0); // hood + grille
    for (let i = -3; i <= 3; i++) box(.04, .3, .05, chrome, 1.97, 1.07, i * .18); // grille slats
    for (const sz of [-.62, .62]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.11, .11, .06, 12), lamp); l.rotation.z = Math.PI / 2; l.position.set(1.97, 1.18, sz); g.add(l); }
    box(.25, .14, 1.95, dark, 2.0, .72, 0); box(.25, .14, 1.95, dark, -1.9, .72, 0); // bumpers
    for (const sx of [1.15, -1.15]) for (const sz of [-.93, .93]) { box(.95, .1, .32, paint, sx, 1.08, sz * 1.02); }
    // windshield frame + glass, tilted back
    const ws = new THREE.Group(); ws.position.set(.58, 1.2, 0); ws.rotation.z = .28; g.add(ws);
    for (const sz of [-.8, .8]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.06, .82, .06), paint); p.position.set(0, .41, sz); ws.add(p); } { const t = new THREE.Mesh(new THREE.BoxGeometry(.06, .06, 1.66), paint); t.position.set(0, .82, 0); ws.add(t); const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.58, .76), glass); gl.rotation.y = Math.PI / 2; gl.position.set(0, .41, 0); ws.add(gl); }
    // roll bar
    for (const sz of [-.78, .78]) { cyl(.045, .95, chrome, -.75, 1.65, sz); } cyl(.045, 1.6, chrome, -.75, 2.1, 0, 'z');
    for (const sz of [-.78, .78]) { const t = cyl(.04, 1.05, chrome, -1.2, 1.62, sz); t.rotation.z = .9; }
    // seats + wheel + spare
    for (const sz of [-.42, .42]) { box(.55, .14, .5, seat, -.3, 1.25, sz); box(.12, .6, .5, seat, -.58, 1.52, sz, 0, .15); }
    const sw = new THREE.Mesh(new THREE.TorusGeometry(.17, .022, 6, 18), dark); sw.position.set(.42, 1.38, -.48); sw.rotation.order = 'YZX'; sw.rotation.y = Math.PI / 2; sw.rotation.z = 0; sw.rotation.x = 0; g.add(sw); sw.rotateX(-.55); { const col = cyl(.025, .4, dark, .58, 1.28, -.48); col.rotation.z = 1.0; }
    cyl(.36, .26, tire, -1.98, 1.15, 0, 'x', 14);
    const wheels = []; for (const sx of [1.15, -1.15]) for (const sz of [-.86, .86]) { const w = new THREE.Group(); w.position.set(sx, .44, sz); g.add(w);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(.44, .44, .32, 16), tire); t.rotation.x = Math.PI / 2; t.castShadow = true; w.add(t);
      const hb = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .34, 8), chrome); hb.rotation.x = Math.PI / 2; w.add(hb); for (let k = 0; k < 4; k++) { const tr = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .335), tire); tr.position.set(Math.cos(k * 1.57) * .4, Math.sin(k * 1.57) * .4, 0); w.add(tr); } wheels.push(w); }
    g.userData.wheels = wheels; g.userData.front = wheels.filter(w => w.position.x > 0); return g; }
  function hunterModel(col) { const g = new THREE.Group(), cloth = std('cl' + col, { color: col, roughness: .9 }), pants = std('pants', { color: 0x4a4632, roughness: .95 }), skinM = std('hskin', { color: 0xc89878, roughness: .7 }), dark = std('gun', { color: 0x2a2a2c, roughness: .4, metalness: .6 }), hat = std('hat', { color: 0x6a5030, roughness: .9 });
    const M = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; return o; };
    const hips = new THREE.Group(); hips.position.y = .95; g.add(hips); const torso = new THREE.Group(); hips.add(torso);
    torso.add(M(xf(capsule(.2, .17, .55, 8), 0, .6, 0), cloth)); torso.add(M(xf(box(.24, .36, .3), -.16, .38, 0), std('pack', { color: 0x5a5030 })));
    const head = new THREE.Group(); head.position.y = .72; torso.add(head); head.add(M(sph(.12, 2), skinM)); head.add(M(xf(cyl(.21, .21, .03, 12), 0, .08, 0), hat)); head.add(M(xf(cyl(.1, .12, .12, 10), 0, .14, 0), hat));
    const legs = [-1, 1].map(z => { const hip = new THREE.Group(); hip.position.set(0, 0, z * .11); hips.add(hip); hip.add(M(capsule(.085, .07, .46, 6), pants)); const kn = new THREE.Group(); kn.position.y = -.46; hip.add(kn); kn.add(M(capsule(.07, .055, .44, 6), pants)); kn.add(M(xf(box(.22, .08, .1), .05, -.46, 0), dark)); return { hip, kn }; });
    const arm = (z, ang) => { const s = new THREE.Group(); s.position.set(0, .58, z * .22); torso.add(s); s.add(M(capsule(.06, .05, .3, 6), cloth)); const e = new THREE.Group(); e.position.y = -.3; s.add(e); e.add(M(capsule(.05, .045, .28, 6), cloth)); s.rotation.z = ang; e.rotation.z = 1.3; return { s, e }; };
    const arms = [arm(1, .9), arm(-1, 1.3)]; const rifle = new THREE.Group(); rifle.add(M(xf(box(1.05, .07, .06), .35, 0, 0), dark)); rifle.add(M(xf(box(.35, .12, .07), -.1, -.04, 0), std('wood', { color: 0x6a4428, roughness: .7 }))); rifle.position.set(.25, .45, .1); torso.add(rifle);
    g.userData.anim = (dt, speed, crouch, pitch) => { const ph = (g.userData.ph = (g.userData.ph || 0) + dt * speed * 2.4), a = Math.min(1, speed / 3) * .6; legs.forEach((l, i) => { const s = Math.sin(ph + i * Math.PI); l.hip.rotation.z = s * a + (crouch ? .9 : 0); l.kn.rotation.z = -Math.max(0, -Math.cos(ph + i * Math.PI)) * a * 1.3 - (crouch ? 1.5 : 0); });
      hips.position.y = crouch ? .62 : .95 + Math.abs(Math.sin(ph)) * .03 * a; torso.rotation.z = crouch ? -.25 : -.08 * a; rifle.rotation.z = (pitch || 0) * .8; };
    g.userData.anim(0, 0, false, 0); return g; }
  // ---------- first-person weapons (camera space, barrel along -z) ----------
  function viewModel(cls) { const g = new THREE.Group(), metal = std('vmMetal', { color: 0x30333a, roughness: .32, metalness: .85 }), poly = std('vmPoly', { color: 0x1c1d20, roughness: .55, metalness: .1 }),
      woodM = std('vmWood', { map: PS_TEX.wood(), roughness: .55 }), glove = std('vmGlove', { color: 0x3a3226, roughness: .85 }), sleeve = std('vmSleeve', { color: 0x4d5a36, roughness: .95 }), lens = std('vmLens', { color: 0x10202a, roughness: .02, metalness: .9, emissive: 0x0a2030, emissiveIntensity: .5 }), brass = std('vmBrass', { color: 0xb08a40, roughness: .3, metalness: .9 });
    const M = (geo, m) => { const o = new THREE.Mesh(geo, m); return o; }; const Z = (geo) => { geo.rotateX(Math.PI / 2); return geo; };
    let muzzleZ = -.8, mag = null;
    if (cls === 'bow') { const limb = new THREE.TorusGeometry(.42, .012, 6, 24, Math.PI * .9); limb.rotateZ(Math.PI / 2 - Math.PI * .45); g.add(M(xf(limb, .12, 0, -.1, 0, 0, 0), std('vmBowLimb', { color: 0x3a2a1a, roughness: .5, metalness: .2 })));
      g.add(M(xf(box(.035, .16, .045), 0, 0, -.05), woodM)); g.add(M(xf(cyl(.002, .002, .78, 3), -.29, 0, -.1), std('str', { color: 0xdddddd })));
      g.add(M(xf(Z(cyl(.004, .004, .75, 5)), 0, .02, -.32), std('arrow', { color: 0x8a6a40 }))); g.add(M(xf(Z(cone(.012, .05, 4)), 0, .02, -.72), metal)); muzzleZ = -.75; }
    else if (cls === 'heavy') { g.add(M(xf(Z(cyl(.07, .07, 1, 14)), 0, 0, -.25), std('tube', { color: 0x4a5a3a, roughness: .6, metalness: .3 }))); g.add(M(xf(Z(cyl(.085, .075, .14, 14)), 0, 0, -.78), metal)); g.add(M(xf(Z(cyl(.08, .07, .1, 14)), 0, 0, .25), metal));
      g.add(M(xf(box(.05, .14, .07), 0, -.11, -.05, .2), poly)); g.add(M(xf(box(.04, .06, .14), .07, .08, -.1), metal)); g.add(M(xf(Z(cyl(.02, .02, .12, 8)), .07, .12, -.1), lens)); muzzleZ = -.85; }
    else { const len = cls === 'sniper' ? 1.0 : (cls === 'shotgun' ? .74 : .62), rec = cls === 'assault' ? poly : metal;
      g.add(M(xf(box(.06, .085, .36), 0, 0, -.02), rec)); g.add(M(xf(Z(cyl(.014, .017, len, 10)), 0, .015, -len / 2 - .18), metal)); g.add(M(xf(Z(cyl(.022, .022, .07, 10)), 0, .015, -len - .16), metal));
      if (cls === 'shotgun') { g.add(M(xf(Z(cyl(.014, .016, len * .9, 10)), 0, -.022, -len * .45 - .18), metal)); g.add(M(xf(box(.055, .05, .2), 0, -.03, -.36), woodM)); }
      else if (cls === 'assault') { g.add(M(xf(box(.07, .07, .3), 0, .0, -.3), poly)); mag = M(xf(box(.035, .17, .08), 0, -.12, -.06, .25), poly); g.add(mag); g.add(M(xf(box(.02, .03, .3), 0, .055, -.05), metal)); }
      else { g.add(M(xf(box(.055, .06, .38), 0, -.02, -.36), woodM)); mag = M(xf(box(.03, .06, .07), 0, -.065, -.02), metal); g.add(mag); }
      g.add(M(xf(box(.045, .13, .055), 0, -.09, .1, -.3), cls === 'assault' ? poly : woodM)); g.add(M(xf(box(.05, .1, .28), 0, -.035, .33, .08), cls === 'assault' ? poly : woodM));
      g.add(M(xf(new THREE.TorusGeometry(.03, .005, 4, 8, Math.PI), 0, -.06, .05, 0, Math.PI / 2, Math.PI), metal));
      if (cls === 'sniper' || cls === 'assault') { const sl = cls === 'sniper' ? .34 : .16, sr = cls === 'sniper' ? .021 : .018; g.add(M(xf(Z(cyl(sr, sr, sl, 14)), 0, .075, -.02), poly)); g.add(M(xf(Z(cyl(sr * 1.55, sr, .07, 14)), 0, .075, -.02 - sl / 2 - .03), poly)); g.add(M(xf(Z(cyl(sr * 1.2, sr * 1.2, .05, 14)), 0, .075, -.02 + sl / 2 + .02), poly));
        g.add(M(xf(Z(cyl(sr * 1.45, sr * 1.45, .004, 14)), 0, .075, -.02 - sl / 2 - .066), lens)); for (const z of [-.08, .06]) g.add(M(xf(box(.02, .04, .025), 0, .045, z), metal)); if (cls === 'sniper') g.add(M(xf(cyl(.008, .008, .04, 6), .035, .02, .08, 0, 0, Math.PI / 2), metal)); }
      else g.add(M(xf(box(.01, .025, .01), 0, .045, -len - .1), metal));
      g.add(M(xf(Z(cyl(.006, .006, .02, 6)), .03, .02, .02), brass)); muzzleZ = -len - .2; }
    // hands + sleeves
    const hand = (x, y, z, ry) => { const h = new THREE.Group(); h.position.set(x, y, z); h.rotation.set(0, ry || 0, 0); h.add(M(xf(box(.07, .05, .1), 0, 0, 0), glove)); for (let i = 0; i < 4; i++) h.add(M(xf(capsule(.011, .01, .05, 5), -.035, .015 - i * .016, -.03, 0, 0, -1.4), glove)); h.add(M(xf(Z(capsule(.04, .045, .34, 8)), .02, -.02, .2), sleeve)); g.add(h); return h; };
    hand(.0, -.075, .12, .15); hand(-.005, -.06, cls === 'bow' ? -.05 : -.32, -.2);
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: PS_TEX.sprite('flash'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false })); flash.position.set(0, .015, muzzleZ - .05); flash.scale.setScalar(cls === 'shotgun' || cls === 'heavy' ? .32 : .22); flash.visible = false; g.add(flash);
    g.userData = { flash, mag, muzzleZ, kick: 0 }; return g; }
  window.PS_MODELS = { jeepModel, makeDino, animDino, treeGeo, rockGeo, bushGeo, fernGeo, grassGeo, standGeo, hideGeo, landmarkGeo, hunterModel, viewModel, mergeG, xf, tint, std, PART_COL, setQuality: (q) => { QUALITY = q; }, get quality() { return QUALITY; } };
})();
