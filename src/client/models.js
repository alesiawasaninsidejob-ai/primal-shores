// Procedural low-poly models: dinosaurs (built from the shared sim body so hitboxes line up), trees, rocks, stands, hunters, weapons.
(function () {
  'use strict';
  const { SPECIES } = PS_DATA, SIM = PS_SIM;
  const C = (h) => new THREE.Color(h);
  const geoCache = {};
  const MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const MAT_SMOOTH = new THREE.MeshLambertMaterial({ vertexColors: true });
  function colorGeo(g, col) { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3), c = C(col); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.computeVertexNormals(); return g; }
  function merge(geos) { // merge non-indexed geometries with position+color
    let n = 0; geos.forEach(g => n += g.attributes.position.count); const pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
    geos.forEach(g => { pos.set(g.attributes.position.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; });
    const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('color', new THREE.BufferAttribute(col, 3)); m.computeVertexNormals(); return m; }
  function place(g, x, y, z, rx, ry, rz, sx, sy, sz) { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx || 1, sy == null ? (sx || 1) : sy, sz == null ? (sx || 1) : sz)); g.applyMatrix4(m); return g; }
  // Catmull-Rom loft along spine nodes [x,y,rw,rh,tag]
  function loft(nodes, cols, opts) {
    const K = 8, sub = 3, pts = [];
    const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return .5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
    for (let i = 0; i < nodes.length - 1; i++) { const a = nodes[Math.max(0, i - 1)], b = nodes[i], c = nodes[i + 1], d = nodes[Math.min(nodes.length - 1, i + 2)];
      for (let s = 0; s < sub; s++) { const t = s / sub; pts.push([0, 1, 2, 3].map(k => cr(a[k], b[k], c[k], d[k], t)).concat([b[4], i * sub + s])); } }
    const L = nodes[nodes.length - 1]; pts.push([L[0], L[1], L[2], L[3], L[4], (nodes.length - 1) * sub]);
    const back = C(cols[0]), belly = C(cols[1]), stripe = C(cols[2]); const pos = [], col = [];
    const ring = (i) => { const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], r = pts[Math.max(0, i - 1)]; let tx = q[0] - r[0], ty = q[1] - r[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl; const ux = -ty, uy = tx;
      const out = []; for (let k = 0; k < K; k++) { const a = k / K * Math.PI * 2, cu = Math.cos(a), sz = Math.sin(a); const rw = Math.max(.01, p[2]), rh = Math.max(.01, p[3]);
        const bulge = cu < 0 ? 1.08 : 1; out.push([p[0] + ux * cu * rh * bulge, p[1] + uy * cu * rh * bulge, sz * rw]);
        const m = cu > .35 ? 0 : (cu < -.35 ? 1 : .5); let c = back.clone().lerp(belly, m);
        if (cu > 0 && opts && opts.stripes && (p[5] % 4 === 1) && p[4] !== 'head') c = stripe.clone().lerp(back, .25);
        out[k].c = c; } return out; };
    const rings = pts.map((p, i) => ring(i));
    const tri = (a, b, c) => { pos.push(...a, ...b, ...c); col.push(a.c.r, a.c.g, a.c.b, b.c.r, b.c.g, b.c.b, c.c.r, c.c.g, c.c.b); };
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < K; k++) { const a = rings[i][k], b = rings[i][(k + 1) % K], c = rings[i + 1][k], d = rings[i + 1][(k + 1) % K]; tri(a, c, b); tri(b, c, d); }
    // caps
    const cap = (r, tip, flip) => { for (let k = 0; k < K; k++) { const a = r[k], b = r[(k + 1) % K]; tip.c = a.c; flip ? tri(a, b, tip) : tri(b, a, tip); } };
    const f = pts[0], l = pts[pts.length - 1];
    cap(rings[0], [f[0] - f[2], f[1], 0], false); cap(rings[rings.length - 1], [l[0] + l[2] * 1.3, l[1] - l[3] * .3, 0], true);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  }
  const cone = (r, h, col, seg) => colorGeo(new THREE.ConeGeometry(r, h, seg || 5), col);
  const cyl = (rt, rb, h, col, seg) => colorGeo(new THREE.CylinderGeometry(rt, rb, h, seg || 6), col);
  const ball = (r, col, d) => colorGeo(new THREE.IcosahedronGeometry(r, d || 0), col);
  const box = (x, y, z, col) => colorGeo(new THREE.BoxGeometry(x, y, z), col);
  // ---- dinosaur ----
  function dinoParts(spId, size) {
    const key = spId + '|' + size.toFixed(2); if (geoCache[key]) return geoCache[key];
    const S = SPECIES[spId], B = SIM.body(spId, size), H = B.H, cols = S.col, feats = B.feats || [];
    const tailIdx = B.spine.findIndex(s => s[4] !== 'tail'); const tailNodes = B.spine.slice(0, tailIdx + 1), frontNodes = B.spine.slice(tailIdx);
    const stripes = ['dilo', 'raptor', 'carno', 'para', 'utah', 'mega', 'galli', 'allo', 'spino', 'rex'].includes(spId);
    const front = [loft(frontNodes, cols, { stripes })];
    const pivotX = tailNodes[tailNodes.length - 1][0], pivotY = tailNodes[tailNodes.length - 1][1];
    const tail = [loft(tailNodes.map(n => [n[0] - pivotX, n[1] - pivotY, n[2], n[3], n[4]]), cols, { stripes })];
    const heads = B.spine.filter(s => s[4] === 'head'), hd = heads[0], hEnd = heads[heads.length - 1];
    // eyes
    front.push(place(ball(hd[2] * .28, 0x111111), hd[0] + hd[2] * .35, hd[1] + hd[3] * .35, hd[2] * .8), place(ball(hd[2] * .28, 0x111111), hd[0] + hd[2] * .35, hd[1] + hd[3] * .35, -hd[2] * .8));
    const bodyN = B.spine.filter(s => s[4] === 'body'), mid = bodyN[1] || bodyN[0];
    if (S.atk && S.plan !== 'ptero') { // teeth hint
      for (let i = 0; i < 4; i++) { const t = i / 3, x = hd[0] + (hEnd[0] - hd[0]) * (.3 + t * .65), y = hd[1] - hd[3] * .55 + (hEnd[1] - hd[1]) * t; front.push(place(cone(hd[2] * .07, hd[3] * .22, 0xf0ead8, 3), x, y, hd[2] * .5 * (1 - t * .5), Math.PI, 0, 0), place(cone(hd[2] * .07, hd[3] * .22, 0xf0ead8, 3), x, y, -hd[2] * .5 * (1 - t * .5), Math.PI, 0, 0)); } }
    if (feats.includes('crest')) front.push(place(cyl(hd[2] * .18, hd[2] * .3, H * .9, cols[2]), hd[0] - H * .3, hd[1] + H * .25, 0, 0, 0, 1.1));
    if (feats.includes('dcrest')) for (const z of [-1, 1]) front.push(place(box(H * .5, H * .22, H * .03, cols[2]), hd[0] + H * .12, hd[1] + hd[3] * .9, z * hd[2] * .35, 0, 0, -.15));
    if (feats.includes('pcrest')) front.push(place(cone(H * .1, H * .8, cols[2], 4), hd[0] - H * .35, hd[1] + H * .1, 0, 0, 0, 1.3));
    if (feats.includes('dome')) front.push(place(ball(hd[2] * 1.1, cols[2], 1), hd[0] - hd[2] * .1, hd[1] + hd[3] * .55, 0, 0, 0, 0, 1, .75, 1));
    if (feats.includes('horns2')) for (const z of [-1, 1]) front.push(place(cone(hd[2] * .22, hd[3] * 1.1, 0xe8dcc0), hd[0], hd[1] + hd[3] * 1.1, z * hd[2] * .55, z * .5, 0, 0));
    if (feats.includes('brow')) for (const z of [-1, 1]) front.push(place(box(hd[2] * .8, hd[3] * .25, hd[2] * .2, cols[2]), hd[0] + hd[2] * .3, hd[1] + hd[3] * .8, z * hd[2] * .55));
    if (feats.includes('frill') || feats.includes('sfrill')) { front.push(place(colorGeo(new THREE.CylinderGeometry(H * .42, H * .42, H * .05, 9, 1, false, 0, Math.PI), cols[2]), hd[0] - H * .15, hd[1] + H * .22, 0, Math.PI / 2, 0, Math.PI / 2 + .5));
      if (feats.includes('sfrill')) for (let i = 0; i < 6; i++) { const a = -1.2 + i * .48; front.push(place(cone(H * .05, H * .5, 0xe8dcc0, 4), hd[0] - H * .35 + Math.sin(a) * 0, hd[1] + H * .25 + Math.cos(a) * H * .45, Math.sin(a) * H * .45, -a, 0, .4)); } }
    if (feats.includes('horns3')) { for (const z of [-1, 1]) front.push(place(cone(hd[2] * .16, H * .7, 0xeee4cc), hd[0] + hd[2] * .4, hd[1] + hd[3] * 1.1, z * hd[2] * .5, 0, 0, -1.0)); front.push(place(cone(hd[2] * .14, H * .3, 0xeee4cc), hEnd[0] - hEnd[2], hEnd[1] + hEnd[3] * 1.2, 0, 0, 0, -.5)); }
    if (feats.includes('horn1')) front.push(place(cone(hd[2] * .2, H * .6, 0xeee4cc), hEnd[0] - hEnd[2] * 1.5, hEnd[1] + hEnd[3] * 1.4, 0, 0, 0, -.35));
    if (feats.includes('plates')) { const tailB = tailNodes; for (let i = 0; i < 7; i++) { const s = B.spine[Math.min(B.spine.length - 1, 2 + i)]; const sz = H * (.28 + .16 * Math.sin(i / 6 * Math.PI)); const geo = place(colorGeo(new THREE.ConeGeometry(sz * .6, sz * 1.4, 4), i % 2 ? cols[2] : 0xc86a3a), 0, 0, 0, 0, Math.PI / 4, 0, 1, 1, .25);
        if (s[4] === 'tail') { const n = s; tail.push(place(geo, n[0] - pivotX, n[1] - pivotY + n[3] + sz * .4, 0)); } else front.push(place(geo, s[0], s[1] + s[3] + sz * .4, 0)); } }
    if (feats.includes('spikes') || feats.includes('club')) { const t0 = tailNodes[0]; if (feats.includes('spikes')) for (const z of [-1, 1]) for (const k of [0, 1]) tail.push(place(cone(H * .05, H * .6, 0xe8dcc0, 4), t0[0] - pivotX + H * (.25 + k * .3), t0[1] - pivotY + H * .1, z * H * .15, z * 1.1, 0, .6));
      if (feats.includes('club')) tail.push(place(ball(H * .22, cols[2], 0), t0[0] - pivotX, t0[1] - pivotY, 0, 0, 0, 0, 1.3, .8, 1.1)); }
    if (feats.includes('armorplates')) for (let i = 0; i < 12; i++) { const s = B.spine[3 + (i % 4)]; const a = (i / 12) * 2.4 - 1.2; front.push(place(cone(H * .09, H * .18, 0x8a8070, 4), s[0] + (i % 3) * .1 * H, s[1] + Math.cos(a) * s[3] * .95, Math.sin(a) * s[2] * .95, a, 0, 0)); }
    if (feats.includes('sail')) { const sail = bodyN.concat(B.spine.filter(s => s[4] === 'neck').slice(0, 1)); for (let i = 0; i < sail.length - 1; i++) { const a = sail[i], b = sail[i + 1]; const h1 = H * (i === 0 || i === sail.length - 2 ? .45 : .8);
        const g = new THREE.BufferGeometry(); const p = [a[0], a[1] + a[3] * .8, 0, b[0], b[1] + b[3] * .8, 0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + h1, 0]; g.setAttribute('position', new THREE.Float32BufferAttribute(p.concat([p[0], p[1], p[2], p[6], p[7], p[8], p[3], p[4], p[5]]), 3)); front.push(colorGeo(g, i % 2 ? cols[2] : 0xc06a40)); } }
    if (feats.includes('feathers')) for (let i = 0; i < 6; i++) { const s = B.spine[Math.min(B.spine.length - 1, 3 + i)]; front.push(place(cone(H * .06, H * .25, cols[2], 3), s[0], s[1] + s[3] * 1.05, 0, 0, 0, .9)); }
    const g = { front: merge(front), tail: merge(tail), pivotX, pivotY, B };
    // legs
    const legCol = new THREE.Color(cols[0]).multiplyScalar(.85).getHex();
    g.legs = B.legs.map(l => { const th = l.th, L = l.len, bend = l.front ? 1 : -1;
      const thigh = place(cyl(th, th * .75, L * .55, legCol), 0, -L * .27, 0), shin = place(cyl(th * .7, th * .5, L * .5, legCol), 0, -L * .25, 0), foot = place(box(th * 2.2, th * .5, th * 1.3, cols[0]), th * .5, -L * .5, 0);
      return { x: l.x, z: l.z, L, th, thigh: merge([thigh]), shin: merge([shin, foot]), bend: S.plan === 'quad' ? .1 : bend * .35 }; });
    if (B.arms) { const a = B.arms; g.arm = merge([place(cyl(a.len * .12 + .02, a.len * .08 + .01, a.len, legCol), 0, -a.len * .5, 0)].concat(feats.includes('claws') ? [place(cone(a.len * .08, a.len * .6, 0xe8dcc0, 3), a.len * .1, -a.len * 1.1, 0, 0, 0, 2.5)] : [])); }
    if (B.wings) { const w = B.wings.span / 2, wg = new THREE.BufferGeometry(); const p = [0, 0, 0, -H * .6, 0, w * .35, H * .25, 0, w, 0, 0, 0, H * .25, 0, w, H * .4, 0, w * .15];
      wg.setAttribute('position', new THREE.Float32BufferAttribute(p.concat([0, 0, 0, H * .25, 0, w, -H * .6, 0, w * .35, 0, 0, 0, H * .4, 0, w * .15, H * .25, 0, w]), 3)); g.wing = colorGeo(wg, cols[0]); }
    geoCache[key] = g; return g;
  }
  const PART_COL = { head: 0xff2a2a, heart: 0xff8a00, neck: 0xffe040, body: 0x40ff80, tail: 0x40c0ff, leg: 0x40c0ff, armor: 0x9090a0, wing: 0x40c0ff };
  function makeDino(spId, size) {
    const gp = dinoParts(spId, size), B = gp.B, root = new THREE.Group(), bodyG = new THREE.Group(); root.add(bodyG);
    const front = new THREE.Mesh(gp.front, MAT); bodyG.add(front);
    const tailP = new THREE.Group(); tailP.position.set(gp.pivotX, gp.pivotY, 0); tailP.add(new THREE.Mesh(gp.tail, MAT)); bodyG.add(tailP);
    const legs = gp.legs.map(l => { const hip = new THREE.Group(); hip.position.set(l.x, l.L, l.z); const th = new THREE.Mesh(l.thigh, MAT); hip.add(th); const knee = new THREE.Group(); knee.position.set(0, -l.L * .53, 0); knee.add(new THREE.Mesh(l.shin, MAT)); hip.add(knee); bodyG.add(hip); return { hip, knee, bend: l.bend }; });
    let arms = []; if (gp.arm) for (const z of [-1, 1]) { const a = new THREE.Group(); a.position.set(B.arms.x, B.arms.y, z * B.arms.z); a.add(new THREE.Mesh(gp.arm, MAT)); a.rotation.z = .6; bodyG.add(a); arms.push(a); }
    let wings = []; if (gp.wing) for (const z of [-1, 1]) { const w = new THREE.Group(); const m = new THREE.Mesh(gp.wing, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true })); if (z < 0) m.scale.z = -1; w.add(m); bodyG.add(w); wings.push(w); }
    // x-ray hit spheres
    const xr = new THREE.Group(); xr.visible = false; const sg = new THREE.IcosahedronGeometry(1, 1);
    for (const hb of B.hits) { if (hb.p === 'body' || hb.p === 'tail') continue; const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: PART_COL[hb.p] || 0xffffff, transparent: true, opacity: hb.p === 'head' || hb.p === 'heart' ? .85 : .35, depthTest: false, depthWrite: false }));
      m.position.set(hb.x, hb.y, hb.z); m.scale.setScalar(hb.r * (hb.p === 'head' || hb.p === 'heart' ? 1.15 : 1)); m.renderOrder = 10; xr.add(m); }
    const ghost = new THREE.Mesh(gp.front, new THREE.MeshBasicMaterial({ color: 0x60ffb0, transparent: true, opacity: .18, depthTest: false, depthWrite: false, wireframe: true })); ghost.renderOrder = 9; xr.add(ghost);
    root.add(xr);
    return { root, bodyG, tailP, legs, arms, wings, xr, B, H: B.H, phase: Math.random() * 6 };
  }
  function animDino(v, st, speed, dt, t) {
    const H = v.H; v.phase += dt * (speed > .1 ? speed / (H * 1.1) * 2.2 : 0);
    const amp = Math.min(.75, speed / (H * 3) + (speed > .1 ? .25 : 0));
    v.legs.forEach((l, i) => { const ph = v.phase + (i % 2) * Math.PI + (i >= 2 ? Math.PI / 2 : 0); l.hip.rotation.z = Math.sin(ph) * amp; l.knee.rotation.z = l.bend + Math.max(0, -Math.cos(ph)) * amp * .8 * Math.sign(l.bend || 1); });
    v.tailP.rotation.y = Math.sin(t * 1.6 + v.phase * .5) * (.12 + amp * .1); v.tailP.rotation.z = -.03 + Math.sin(t * 1.1) * .03;
    let bob = speed > .1 ? Math.abs(Math.sin(v.phase)) * H * .05 * amp : 0, tilt = 0;
    if (st === 0) tilt = -.12 - Math.sin(t * .8 + v.phase) * .06; if (st === 4) { tilt = Math.sin(t * 9) * .12; } if (st === 3) tilt = -.06;
    v.bodyG.position.y = bob; v.bodyG.rotation.z += (tilt - v.bodyG.rotation.z) * Math.min(1, dt * 5);
    v.arms.forEach((a, i) => a.rotation.z = .6 + Math.sin(v.phase + i) * .25 * amp);
    v.wings.forEach((w, i) => { const f = st === 7 ? Math.sin(t * 4) * .15 + .3 : Math.sin(t * 6 + v.phase) * .7; w.rotation.x = (i ? 1 : -1) * f; });
  }
  // ---- scenery ----
  function treeGeo(kind, pal) {
    const parts = [];
    if (kind === 'conifer') { parts.push(cyl(.25, .35, 3, 0x5a4030, 5)); place(parts[0], 0, 1.5, 0); [[0, 4, 3.2, 4], [0, 6.4, 2.4, 3.6], [0, 8.4, 1.6, 3]].forEach(([x, y, r, h], i) => parts.push(place(cone(r, h, new THREE.Color(pal.tree).offsetHSL(0, 0, i * .03).getHex(), 6), x, y, 0))); }
    else if (kind === 'palm') { const tr = place(cyl(.18, .3, 8, 0x8a6a4a, 5), 0, 4, 0, 0, 0, .12); parts.push(tr); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; parts.push(place(colorGeo(new THREE.ConeGeometry(.6, 4.2, 3), new THREE.Color(pal.tree).offsetHSL(.04, .1, .05).getHex()), Math.cos(a) * 1.6 + .9, 7.8, Math.sin(a) * 1.6, Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25 - 0)); } }
    else if (kind === 'dead') { parts.push(place(cyl(.15, .35, 6, 0x3a2e26, 5), 0, 3, 0)); parts.push(place(cyl(.06, .12, 3, 0x3a2e26, 4), .8, 5, 0, 0, 0, -.8)); parts.push(place(cyl(.06, .12, 2.5, 0x3a2e26, 4), -.6, 4.4, .3, .3, 0, .9)); }
    else { parts.push(place(cyl(.25, .4, 3.5, 0x5a4030, 5), 0, 1.75, 0)); parts.push(place(ball(2.6, pal.tree, 0), 0, 5, 0, 0, 0, 0, 1, .85, 1)); parts.push(place(ball(1.8, new THREE.Color(pal.tree).offsetHSL(0, 0, .05).getHex(), 0), 1.2, 6, .6)); }
    return merge(parts);
  }
  function rockGeo(col) { const g = colorGeo(new THREE.DodecahedronGeometry(1, 0), col); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { p.setY(i, p.getY(i) * .65); } g.computeVertexNormals(); return g; }
  function fernGeo(col) { const parts = []; for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; parts.push(place(colorGeo(new THREE.ConeGeometry(.25, 1.6, 3), col), Math.cos(a) * .5, .5, Math.sin(a) * .5, Math.sin(a) * .9, 0, -Math.cos(a) * .9)); } return merge(parts); }
  function standGeo() { const w = 0x7a5a3a, d = 0x5a4028, parts = [];
    for (const x of [-1.3, 1.3]) for (const z of [-1.3, 1.3]) parts.push(place(box(.22, 3.1, .22, d), x, 1.45, z));
    parts.push(place(box(3.2, .2, 3.2, w), 0, 2.9, 0)); for (const [x, z, sx, sz] of [[0, 1.5, 3.2, .1], [0, -1.5, 3.2, .1], [1.5, 0, .1, 3.2], [-1.5, 0, .1, 3.2]]) parts.push(place(box(sx, .9, sz, w), x, 3.45, z));
    for (const x of [-1.4, 1.4]) for (const z of [-1.4, 1.4]) parts.push(place(box(.12, 2.4, .12, d), x, 4.1, z));
    parts.push(place(colorGeo(new THREE.ConeGeometry(2.6, 1.2, 4), 0x6a5a3a), 0, 5.8, 0, 0, Math.PI / 4, 0));
    for (let i = 0; i < 5; i++) parts.push(place(box(.12, .1, .9, d), 1.6, .4 + i * .55, 0)); return merge(parts); }
  function hunterModel(col) { const g = new THREE.Group(); const parts = [place(cyl(.28, .32, 1.1, col, 6), 0, .95, 0), place(ball(.2, 0xd8b090, 1), 0, 1.68, 0), place(cyl(.24, .24, .12, 0x4a3a2a, 8), 0, 1.82, 0), place(cyl(.12, .14, .8, 0x3a3a3a), .1, .35, .14), place(cyl(.12, .14, .8, 0x3a3a3a), .1, .35, -.14), place(box(1.1, .08, .08, 0x2a2a2a), .45, 1.35, .22)];
    g.add(new THREE.Mesh(merge(parts), MAT)); return g; }
  // first-person weapon view models (pointing -z in camera space)
  function viewModel(cls) { const p = [], dk = 0x2a2c30, wd = 0x6a4428, mt = 0x50545a;
    if (cls === 'bow') { p.push(place(cyl(.012, .012, .9, wd), .0, 0, 0), place(box(.004, .9, .004, 0xdddddd), .0, 0, .09)); p.push(place(cyl(.004, .004, .7, 0x999999), 0, .0, -.2, Math.PI / 2, 0, 0)); p.push(place(cone(.012, .04, 0x777777, 4), 0, 0, -.57, -Math.PI / 2, 0, 0)); }
    else if (cls === 'heavy') { p.push(place(cyl(.07, .07, .9, 0x4a5a3a, 8), 0, 0, -.2, Math.PI / 2, 0, 0), place(box(.08, .14, .12, dk), 0, -.1, .05), place(box(.04, .06, .14, mt), 0, .08, -.05)); }
    else { const len = cls === 'sniper' ? .95 : (cls === 'shotgun' ? .75 : .7); p.push(place(cyl(.014, .016, len, mt, 6), 0, .02, -len / 2 - .05, Math.PI / 2, 0, 0), place(box(.06, .08, .42, cls === 'assault' ? dk : wd), 0, -.01, .1), place(box(.05, .14, .06, dk), 0, -.09, .02), place(box(.05, .12, .22, wd), 0, -.04, .38));
      if (cls === 'sniper' || cls === 'assault') p.push(place(cyl(.021, .021, .22, dk, 8), 0, .07, -.08, Math.PI / 2, 0, 0)); if (cls === 'assault') p.push(place(box(.04, .16, .06, dk), 0, -.12, -.1, .25, 0, 0)); if (cls === 'shotgun') p.push(place(cyl(.014, .016, len, mt, 6), 0, .05, -len / 2 - .05, Math.PI / 2, 0, 0)); }
    const m = new THREE.Mesh(merge(p), MAT); m.renderOrder = 5; return m; }
  window.PS_MODELS = { makeDino, animDino, treeGeo, rockGeo, fernGeo, standGeo, hunterModel, viewModel, merge, colorGeo, place, MAT, MAT_SMOOTH, PART_COL };
})();
