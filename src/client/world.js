// 3D world: PBR renderer with ACES tone mapping, sun shadows, atmospheric sky + clouds, image-based lighting, splat-textured
// terrain chunks with LOD, reflective water, instanced trees/rocks/grass/ferns with wind and distance LOD, landmarks, effects, post (bloom/grade).
(function () {
  'use strict';
  const M = PS_MODELS, SIM = PS_SIM, D = PS_DATA, TX = PS_TEX;
  const QP = {
    low: { pr: 1, aa: false, shadow: 0, shR: 0, grassR: 22, grassSp: 1.9, bushR: 60, treeNear: 0, treeFar: 300, fog: .0028, tStep: [2, 16], post: false, dino: 'low', nearChunk: 1, herd: .45, herdLod: 60 },
    med: { pr: 1.5, aa: true, shadow: 1024, shR: 45, grassR: 38, grassSp: 1.45, bushR: 90, treeNear: 70, treeFar: 430, fog: .0019, tStep: [2, 8], post: false, dino: 'med', nearChunk: 1, herd: .75, herdLod: 90 },
    high: { pr: 2, aa: true, shadow: 2048, shR: 70, grassR: 60, grassSp: 1.1, bushR: 120, treeNear: 110, treeFar: 540, fog: .0016, tStep: [2, 8], post: true, dino: 'high', nearChunk: 2, herd: 1, herdLod: 130 } };
  let renderer, scene, camera, vmScene, vmRoot, vm = null, env = null, sun, hemi, vmSun, flash, skyMat, skyScene, envTex = null, pmrem = null;
  const views = new Map(), others = new Map(); let xrayOn = false, quality = 'med', Q = QP.med;
  const W = { time: 0 }; const U = { time: { value: 0 } };
  function init(canvas, q) { quality = QP[q] ? q : 'med'; Q = QP[quality]; M.setQuality(Q.dino);
    renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, powerPreference: 'high-performance' });
    renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .82;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = true;
    pmrem = new THREE.PMREMGenerator(renderer);
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(60, 1, .08, 4200); scene.add(camera);
    hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5a4a30, .6); scene.add(hemi);
    sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(200, 300, 120); scene.add(sun); scene.add(sun.target);
    sun.shadow.bias = -.0005; sun.shadow.normalBias = .05;
    flash = new THREE.PointLight(0xffc070, 0, 25, 2); scene.add(flash);
    vmScene = new THREE.Scene(); W.vmCam = new THREE.PerspectiveCamera(50, 1, .01, 10); vmRoot = new THREE.Group(); vmScene.add(vmRoot); const vmHolder = new THREE.Group(); vmHolder.position.set(.14, -.16, -.34); vmRoot.add(vmHolder); W.vmHolder = vmHolder;
    vmScene.add(new THREE.HemisphereLight(0xffffff, 0x404030, .5)); vmSun = new THREE.DirectionalLight(0xffffff, 1.6); vmSun.position.set(.5, 1, .3); vmScene.add(vmSun);
    initFx(); applyQuality(); resize(); window.addEventListener('resize', resize); window.addEventListener('orientationchange', () => setTimeout(resize, 120));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
    W.renderer = renderer; W.scene = scene; W.camera = camera; }
  function applyQuality() { if (!renderer) return; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pr)); sun.castShadow = Q.shadow > 0;
    if (Q.shadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } const c = sun.shadow.camera; c.left = c.bottom = -Q.shR; c.right = c.top = Q.shR; c.near = 1; c.far = 600; c.updateProjectionMatrix(); }
    if (scene && scene.fog) scene.fog.density = Q.fog; M.setQuality(Q.dino); grassKey = ''; treeKey = ''; resize(); }
  function setQuality(q) { if (!QP[q]) q = 'med'; quality = q; Q = QP[q]; applyQuality(); }
  // pick a sensible default from the GPU, device memory and CPU cores
  function detectQuality() { let gpu = '', gl2 = false; try { const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl'); gl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      const ext = gl.getExtension('WEBGL_debug_renderer_info'); gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch (e) {}
    const ua = navigator.userAgent || '', mobile = /Android|iPhone|iPad|Mobile/i.test(ua), mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4; W.gpu = gpu;
    if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return 'low';
    if (!gl2) return 'low';
    if (mobile) { if (mem <= 3 || cores <= 4 || /Mali-(4|T|G5[0-9])|Adreno \(TM\) ([1-5]\d\d|6[0-3]\d)|PowerVR/i.test(gpu)) return 'low'; if (mem >= 8 && /Adreno \(TM\) (7[3-9]\d|[89]\d\d)|Mali-G7[1-9]\d|Immortalis|Apple GPU/i.test(gpu)) return 'high'; return 'med'; }
    return mem >= 4 && cores >= 4 ? 'high' : 'med'; }
  let rtMain = null, post = null;
  function resize() { if (!renderer) return; const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (rtMain) { rtMain.dispose(); rtMain = null; } if (post) { post.a.dispose(); post.b.dispose(); post = null; } }
  W.baseFov = () => (window.innerHeight > window.innerWidth ? 72 : 55);
  // ---------- sky ----------
  const SKY_VS = `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix*vec4(position,1.)).xyz - cameraPosition); vec4 p = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position = p.xyww; }`;
  const SKY_FS = `uniform vec3 uZen, uHor, uGround, uSunCol, uSunDir, uCloud; uniform float uTime, uCover; varying vec3 vDir;
    float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ float a=.5, t=0.; for(int i=0;i<5;i++){ t+=a*n2(p); p=p*2.03+vec2(1.7,9.2); a*=.5; } return t; }
    void main(){ vec3 d = normalize(vDir); float h = d.y; vec3 col = mix(uHor, uZen, pow(clamp(h,0.,1.), .55)); col = mix(col, uGround, smoothstep(0.0, -0.12, h));
      float sd = max(dot(d, uSunDir), 0.); col += uSunCol * (pow(sd, 900.) * 40. + pow(sd, 14.) * .32 + pow(sd, 3.) * .1);
      if (h > 0.0) { vec2 uv = d.xz / (h + .15) * 1.25 + vec2(uTime * .006, uTime * .002); float c = fbm(uv * 1.5); c = smoothstep(1. - uCover - .22, 1. - uCover + .3, c);
        float lit = .75 + .45 * pow(sd, 4.) + .2 * fbm(uv * 3. + 4.); vec3 cc = uCloud * lit; col = mix(col, cc, c * smoothstep(0., .18, h) * .92); }
      gl_FragColor = vec4(col, 1.);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }`;
  function makeSky(R) { const pal = R.pal, sunDir = new THREE.Vector3(.55, R.time === 'dusk' || R.time === 'red' ? .16 : .48, .32).normalize();
    const zen = new THREE.Color(pal.sky).multiplyScalar(R.time === 'red' ? .7 : .85), hor = new THREE.Color(pal.fog), ground = new THREE.Color(pal.fog).multiplyScalar(.7);
    const sc = new THREE.Color(pal.sun);
    skyMat = new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uZen: { value: zen }, uHor: { value: hor }, uGround: { value: ground }, uSunCol: { value: sc }, uSunDir: { value: sunDir }, uCloud: { value: new THREE.Color(R.time === 'red' ? 0xd08a70 : (R.time === 'dusk' ? 0xe8c0a0 : 0xffffff)) }, uTime: U.time, uCover: { value: R.time === 'humid' ? .62 : (R.time === 'snow' ? .7 : .48) } } });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), skyMat); sky.renderOrder = -10; sky.frustumCulled = false; return { sky, sunDir }; }
  // ---------- terrain ----------
  let terMat = null, chunks = [], CH = 128, NCH = 8;
  function splat(T, x, z, nY, h, R) { // weights: grass, dirt, rock, sand
    const sl = 1 - nY, n = TX.tf(((x / 300) % 1 + 1) % 1, ((z / 300) % 1 + 1) % 1, 4, 3, 5); let g = 1, d = 0, r = 0, s = 0;
    d = Math.max(0, n - .52) * 3; if (T.paths) for (const [ax, az, bx, bz] of T.paths) { const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2)), dd = Math.hypot(x - ax - vx * t, z - az - vz * t); if (dd < 3.2) d = Math.max(d, 1 - dd / 3.2) * 1.4; }
    if (Math.hypot(x - T.camp.x, z - T.camp.z) < 22) d = Math.max(d, 1.2 - Math.hypot(x, z) / 22);
    r = Math.min(1, Math.max(0, (sl - .16) * 6)); if (h > 46) r = Math.max(r, Math.min(1, (h - 46) / 12));
    s = Math.min(1, Math.max(0, (SIM.WATER + 1.4 - h) / 1.2)); if (R.id === 'ash' || R.id === 'titan') d += .25;
    g = Math.max(0, 1 - d - r - s); return [g, Math.min(1, d) * (1 - r), r, s * (1 - r)]; }
  function chunkGeo(T, cx, cz, step, R) { const x0 = -T.half + cx * CH, z0 = -T.half + cz * CH, n = CH / step, NN = n + 3, cnt = NN * NN;
    const pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), uv = new Float32Array(cnt * 2), sp = new Float32Array(cnt * 4), idx = [];
    for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) { const ii = Math.min(n, Math.max(0, i - 1)), jj = Math.min(n, Math.max(0, j - 1)), skirt = ii !== i - 1 || jj !== j - 1;
      const x = x0 + ii * step, z = z0 + jj * step, h = T.h(x, z), k = j * NN + i; pos[k * 3] = x; pos[k * 3 + 1] = h - (skirt ? 4 : 0); pos[k * 3 + 2] = z;
      const e = Math.max(1, step * .5), dx = T.h(x + e, z) - T.h(x - e, z), dz = T.h(x, z + e) - T.h(x, z - e), l = Math.hypot(dx, 2 * e, dz); nor[k * 3] = -dx / l; nor[k * 3 + 1] = 2 * e / l; nor[k * 3 + 2] = -dz / l;
      uv[k * 2] = x / 4; uv[k * 2 + 1] = z / 4; const w = splat(T, x, z, 2 * e / l, h, R); sp.set(w, k * 4); }
    for (let j = 0; j < NN - 1; j++) for (let i = 0; i < NN - 1; i++) { const a = j * NN + i, b = a + 1, c = a + NN, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('splat', new THREE.BufferAttribute(sp, 4));
    g.setIndex(cnt > 65000 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); g.computeBoundingSphere(); return g; }
  function makeTerrainMat(R) { const ts = TX.terrainSet(R.pal, R.id === 'frost');
    const m = new THREE.MeshStandardMaterial({ roughness: .93, metalness: 0, normalMap: ts.normal, normalScale: new THREE.Vector2(.9, .9) });
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { tG: { value: ts.grass }, tD: { value: ts.dirt }, tR: { value: ts.rock }, tS: { value: ts.sand } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 splat; varying vec4 vSplat; varying vec3 vWP; varying vec3 vWN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vWP = (modelMatrix * vec4(position,1.)).xyz; vWN = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tG, tD, tR, tS; varying vec4 vSplat; varying vec3 vWP; varying vec3 vWN;')
        .replace('#include <map_fragment>', `vec2 uA = vWP.xz * .23, uB = vWP.xz * .037;
          vec3 cg = mix(texture2D(tG, uA).rgb, texture2D(tG, uB).rgb, .4), cd = mix(texture2D(tD, uA * .8).rgb, texture2D(tD, uB).rgb, .35), cs = texture2D(tS, uA * .6).rgb;
          vec3 an = abs(normalize(vWN)); an = pow(an, vec3(3.)); an /= (an.x + an.y + an.z);
          vec3 cr = texture2D(tR, vWP.zy * .09).rgb * an.x + texture2D(tR, vWP.xz * .09).rgb * an.y + texture2D(tR, vWP.xy * .09).rgb * an.z;
          vec4 w = vSplat; float lg = dot(cg, vec3(.33)), ld = dot(cd, vec3(.33)), lr = dot(cr, vec3(.33));
          w *= vec4(.6 + lg, .6 + ld, .6 + lr, 1.); w = pow(w, vec4(3.)); w /= max(1e-4, w.x + w.y + w.z + w.w);
          vec3 col = cg * w.x + cd * w.y + cr * w.z + cs * w.w; float mv = texture2D(tG, vWP.xz * .0035).g; col *= .82 + mv * .4;
          diffuseColor.rgb *= col;`);
    }; return m; }
  function buildTerrain(T, R) { terMat = makeTerrainMat(R); chunks = []; NCH = Math.round(T.size / CH);
    for (let cz = 0; cz < NCH; cz++) for (let cx = 0; cx < NCH; cx++) { const far = new THREE.Mesh(chunkGeo(T, cx, cz, 16, R), terMat); far.receiveShadow = true; env.add(far);
      chunks.push({ cx, cz, x: -T.half + (cx + .5) * CH, z: -T.half + (cz + .5) * CH, far, near: null, nearStep: 0, mid: null, midStep: 0 }); } }
  function updateTerrainLOD(cam) { let made = 0; const [nS, mS] = Q.tStep;
    for (const c of chunks) { const d = Math.max(Math.abs(cam.x - c.x), Math.abs(cam.z - c.z)) / CH; const wantNear = d < .5 + Q.nearChunk * .6, wantMid = !wantNear && d < 3;
      if (wantNear && (!c.near || c.nearStep !== nS) && (made < 2 || d < .85)) { if (c.near) { env.remove(c.near); c.near.geometry.dispose(); } c.near = new THREE.Mesh(chunkGeo(W.T, c.cx, c.cz, nS, W.region), terMat); c.near.receiveShadow = true; c.nearStep = nS; env.add(c.near); made++; }
      if (wantMid && (!c.mid || c.midStep !== mS) && made < 3) { if (c.mid) { env.remove(c.mid); c.mid.geometry.dispose(); } c.mid = new THREE.Mesh(chunkGeo(W.T, c.cx, c.cz, mS, W.region), terMat); c.mid.receiveShadow = true; c.midStep = mS; env.add(c.mid); made++; }
      const useNear = wantNear && c.near, useMid = !useNear && (wantMid || wantNear) && c.mid;
      if (c.near) c.near.visible = !!useNear; if (c.mid) c.mid.visible = !!useMid; c.far.visible = !useNear && !useMid;
      if (c.near && d > 2.5) { env.remove(c.near); c.near.geometry.dispose(); c.near = null; } } }
  // ---------- water ----------
  function makeWater(T, R) { const n = 128, g = new THREE.PlaneGeometry(T.size + 400, T.size + 400, n, n); g.rotateX(-Math.PI / 2); const p = g.attributes.position, dep = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) dep[i] = SIM.WATER - T.h(p.getX(i), p.getZ(i)); g.setAttribute('depth', new THREE.BufferAttribute(dep, 1));
    const wn = TX.waterNormal(); wn.repeat.set(60, 60); const wn2 = wn.clone(); wn2.needsUpdate = true; wn2.repeat.set(23, 23);
    const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(R.pal.water), roughness: .12, metalness: 0, transparent: true, opacity: .9, normalMap: wn, normalScale: new THREE.Vector2(.35, .35), clearcoat: 1, clearcoatRoughness: .04, clearcoatNormalMap: wn2, clearcoatNormalScale: new THREE.Vector2(.25, .25), envMapIntensity: 1.2 });
    m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float depth; varying float vDep;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDep = depth;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDep;').replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(1.35, .55, smoothstep(0., 4., vDep)); diffuseColor.a *= mix(.25, 1., smoothstep(0., 1.6, vDep));')
        .replace('#include <output_fragment>', '#include <output_fragment>\n float foam = 1. - smoothstep(0., .35, vDep); gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.9), foam * .45);'); };
    const w = new THREE.Mesh(g, m); w.position.y = SIM.WATER; w.renderOrder = 2; w.receiveShadow = true; W.waterTex = [wn, wn2]; return w; }
  // ---------- vegetation ----------
  const TREE_COL = { bark: 0x6a5038, dead: 0x4a3e34 };
  function windMat(base, amp, opts) { const ck = 'wind:' + amp + ':' + JSON.stringify(opts || {}) + ':' + base.type + ':' + (base.alphaTest || 0); base.customProgramCacheKey = () => ck; base.onBeforeCompile = (sh) => { sh.uniforms.uTime = U.time; sh.uniforms.uFade = { value: opts && opts.fade || 0 };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uFade;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 ip = vec3(0.);
          #ifdef USE_INSTANCING
          ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #endif
          float hh = max(0., position.y); float sw = sin(uTime * 1.6 + ip.x * .07 + ip.z * .05) * .6 + sin(uTime * 3.1 + ip.x * .19 + position.x) * .25;
          transformed.x += sw * ${amp.toFixed(3)} * hh * hh; transformed.z += cos(uTime * 1.3 + ip.z * .09) * ${(amp * .6).toFixed(3)} * hh * hh;
          if (uFade > 0.) { float dc = distance(ip.xz, cameraPosition.xz); transformed *= 1. - smoothstep(uFade * .7, uFade, dc); }`);
      // foliage: keep the authored (sky-facing / canopy-radial) normal on both sides of a card, so back faces are never lit as if facing the ground
      if (base.side === THREE.DoubleSide) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal = normal * faceDirection;', ''))
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * .04;'); };
    if (base.alphaTest && Q.aa) base.alphaToCoverage = true;
    return base; }
  let trees = null, grass = null, bushes = null, treeKey = '', grassKey = '';
  function buildVegetation(T, R) { const pal = R.pal, kinds = [0, 1, 2, 3, 4];
    const leafCol = new THREE.Color(pal.tree), frCol = new THREE.Color(pal.tree).offsetHSL(.03, .05, .06);
    const barkM = new THREE.MeshStandardMaterial({ map: TX.bark(TREE_COL.bark), normalMap: TX.barkNormal(), roughness: .9, vertexColors: true });
    const deadM = new THREE.MeshStandardMaterial({ map: TX.bark(TREE_COL.dead), normalMap: TX.barkNormal(), roughness: .95, vertexColors: true });
    const leafM = windMat(new THREE.MeshStandardMaterial({ color: leafCol, map: TX.leafCluster(), alphaTest: .45, side: THREE.DoubleSide, roughness: .9, envMapIntensity: .35, vertexColors: true }), .0016);
    const frM = windMat(new THREE.MeshStandardMaterial({ color: frCol, map: TX.frond(0xffffff), alphaTest: .45, side: THREE.DoubleSide, roughness: .75, vertexColors: true }), .004);
    const frDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: TX.frond(0xffffff), alphaTest: .45 });
    const lfDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: TX.leafCluster(), alphaTest: .45 });
    trees = { list: T.obs.filter(o => o.t === 0 || o.t === 1), kinds: [] };
    const needleM = windMat(new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.tree).offsetHSL(.02, -.05, -.04), map: TX.leaves(0xffffff), roughness: .85, vertexColors: true }), .0012);
    const mats = (k) => k === 3 ? [deadM, leafM, frM, needleM] : [barkM, leafM, frM, needleM];
    const rockM = new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.rock).multiplyScalar(1.15), map: TX.terrainSet(pal, R.id === 'frost').rock, normalMap: TX.terrainSet(pal).normal, roughness: .9, vertexColors: true });
    const geos = kinds.map(k => [M.treeGeo(k, 0, 11 + k), M.treeGeo(k, 1, 11 + k)]);
    const cnt = {}; trees.list.forEach(o => { const key = o.t === 1 ? 'r' : o.k; cnt[key] = (cnt[key] || 0) + 1; });
    for (const key in cnt) { const isRock = key === 'r', n = cnt[key];
      const near = new THREE.InstancedMesh(isRock ? M.rockGeo(5, 0) : geos[key][0], isRock ? rockM : mats(+key), n), far = new THREE.InstancedMesh(isRock ? M.rockGeo(5, 1) : geos[key][1], isRock ? rockM : mats(+key), n);
      near.castShadow = true; near.receiveShadow = true; if (!isRock && (+key === 0)) near.customDepthMaterial = lfDepth; far.receiveShadow = false; if (!isRock && (+key === 2 || +key === 4)) near.customDepthMaterial = frDepth;
      [near, far].forEach(m => { m.count = 0; m.frustumCulled = false; env.add(m); });
      trees.kinds.push({ key, near, far, items: trees.list.filter(o => (o.t === 1 ? 'r' : String(o.k)) === key).map(o => { const mt = new THREE.Matrix4(); const sy = o.t === 1 ? o.s * .9 : o.s * (.9 + (o.rot % 1) * .25);
          mt.compose(new THREE.Vector3(o.x, o.y - (o.t === 1 ? o.s * .3 : .15), o.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.t === 1 ? (o.rot % .06) : 0, o.rot, 0)), o.t === 1 ? new THREE.Vector3(o.r * .76, sy, o.r * .76 * (.8 + (o.rot % .2))) : new THREE.Vector3(o.s, sy, o.s)); return { o, mt }; }) }); }
    // ground cover: grass clumps and ferns / bushes, regenerated around the camera
    const gCol = new THREE.Color(R.id === 'frost' ? 0xb8b8a0 : pal.grass2), dry = R.id === 'ash' || R.id === 'titan' || R.id === 'frost';
    const gM = windMat(new THREE.MeshLambertMaterial({ color: new THREE.Color(pal.grass).lerp(gCol, .35).multiplyScalar(.8), map: TX.grassBlades(0xffffff, dry), alphaTest: .42, side: THREE.DoubleSide, vertexColors: true }), .09, { fade: 1 });
    grass = new THREE.InstancedMesh(M.grassGeo(), gM, 9000); grass.count = 0; grass.frustumCulled = false; grass.receiveShadow = true; env.add(grass); grass.mat = gM;
    grass.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(9000 * 3), 3);
    const fernM = windMat(new THREE.MeshLambertMaterial({ color: new THREE.Color(pal.tree).offsetHSL(.02, .05, .08), map: TX.frond(0xffffff), alphaTest: .45, side: THREE.DoubleSide, vertexColors: true }), .05, { fade: 1 });
    const bushM = windMat(new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.tree).offsetHSL(0, 0, .04), map: TX.leafCluster(), alphaTest: .45, side: THREE.DoubleSide, roughness: .9, envMapIntensity: .35, vertexColors: true }), .02, { fade: 1 });
    bushes = [new THREE.InstancedMesh(M.fernGeo(3), fernM, 1500), new THREE.InstancedMesh(M.bushGeo(4), bushM, 900)]; bushes.forEach(b => { b.count = 0; b.frustumCulled = false; b.castShadow = quality === 'high'; b.receiveShadow = true; env.add(b); });
    treeKey = grassKey = ''; }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
  function updateVegetation(cam, yaw) { if (!trees) return; const T = W.T;
    const tk = Math.round(cam.x / 8) + ',' + Math.round(cam.z / 8) + ',' + Math.round(yaw / .3) + quality;
    if (tk !== treeKey) { treeKey = tk; const fx = Math.cos(yaw), fz = Math.sin(yaw), nearR = Q.treeNear, farR = Q.treeFar;
      for (const k of trees.kinds) { let n = 0, f = 0; for (const it of k.items) { const dx = it.o.x - cam.x, dz = it.o.z - cam.z, d = Math.hypot(dx, dz); if (d > farR) continue;
          if (d > 25 && (dx * fx + dz * fz) / d < -.35) continue; // behind the camera
          if (d < nearR) k.near.setMatrixAt(n++, it.mt); else k.far.setMatrixAt(f++, it.mt); }
        k.near.count = n; k.far.count = f; k.near.instanceMatrix.needsUpdate = true; k.far.instanceMatrix.needsUpdate = true; } }
    const gk = Math.round(cam.x / 4) + ',' + Math.round(cam.z / 4) + quality;
    if (gk !== grassKey) { grassKey = gk; const R = Q.grassR, sp = Q.grassSp; grass.mat.onBeforeCompile && setFade(grass, R); let n = 0; const cap = 9000, col = grass.instanceColor;
      const i0 = Math.floor((cam.x - R) / sp), i1 = Math.ceil((cam.x + R) / sp), j0 = Math.floor((cam.z - R) / sp), j1 = Math.ceil((cam.z + R) / sp);
      for (let j = j0; j <= j1 && n < cap; j++) for (let i = i0; i <= i1 && n < cap; i++) { const hx = TX.hash(i, j, 3), hz = TX.hash(i, j, 4), x = (i + hx) * sp, z = (j + hz) * sp; if ((x - cam.x) ** 2 + (z - cam.z) ** 2 > R * R) continue;
        const h = T.h(x, z); if (h < SIM.WATER + .25) continue; const sl = T.slope(x, z); if (sl > .45) continue; const w = splat(T, x, z, 1 - sl * .5, h, W.region); if (w[0] < .45 || TX.hash(i, j, 9) > w[0]) continue;
        const s = .65 + TX.hash(i, j, 5) * .55; _e.set(0, hx * 6.28, 0); _q.setFromEuler(_e); _v.set(x, h - .05, z); _s.set(s, s * (.45 + hz * .4), s); _m.compose(_v, _q, _s); grass.setMatrixAt(n, _m); const c = .75 + TX.hash(i, j, 6) * .4; col.setXYZ(n, c, c * (.95 + hz * .1), c * .9); n++; }
      grass.count = n; grass.instanceMatrix.needsUpdate = true; col.needsUpdate = true;
      const BR = Q.bushR, bs = 5.5; const cnt = [0, 0]; const bi0 = Math.floor((cam.x - BR) / bs), bi1 = Math.ceil((cam.x + BR) / bs), bj0 = Math.floor((cam.z - BR) / bs), bj1 = Math.ceil((cam.z + BR) / bs);
      bushes.forEach(b => setFade(b, BR));
      for (let j = bj0; j <= bj1; j++) for (let i = bi0; i <= bi1; i++) { if (TX.hash(i, j, 21) > .55) continue; const x = (i + TX.hash(i, j, 22)) * bs, z = (j + TX.hash(i, j, 23)) * bs; if ((x - cam.x) ** 2 + (z - cam.z) ** 2 > BR * BR) continue;
        const h = T.h(x, z); if (h < SIM.WATER + .4 || T.slope(x, z) > .6) continue; if (Math.hypot(x - T.camp.x, z - T.camp.z) < 14) continue; const L = T.near(x, z); if (L && L.some(o => o.t !== 0 && Math.hypot(o.x - x, o.z - z) < o.r + .8)) continue;
        const k = TX.hash(i, j, 24) < (W.region.id === 'frost' ? .3 : .6) ? 0 : 1; const b = bushes[k]; if (cnt[k] >= b.instanceMatrix.count) continue; const s = .7 + TX.hash(i, j, 25) * .9;
        _e.set(0, TX.hash(i, j, 26) * 6.28, 0); _q.setFromEuler(_e); _v.set(x, h - .1, z); _s.set(s, s, s); _m.compose(_v, _q, _s); b.setMatrixAt(cnt[k]++, _m); }
      bushes.forEach((b, k) => { b.count = cnt[k]; b.instanceMatrix.needsUpdate = true; }); } }
  function setFade(mesh, R) { const m = mesh.material; m.userData.fade = R; if (m.userData.sh) m.userData.sh.uniforms.uFade.value = R;
    if (!m.userData.hooked) { m.userData.hooked = 1; const prev = m.onBeforeCompile; m.onBeforeCompile = (sh) => { prev(sh); sh.uniforms.uFade.value = m.userData.fade; m.userData.sh = sh; }; m.needsUpdate = true; } }
  // ---------- props ----------
  function buildProps(T, R) { const wood = new THREE.MeshStandardMaterial({ map: TX.wood(), roughness: .8 }), woodD = new THREE.MeshStandardMaterial({ map: TX.bark(0x5a4028), roughness: .9 }), thatch = new THREE.MeshStandardMaterial({ map: TX.bark(0x8a7040), roughness: .95 });
    const sg = M.standGeo(); W.standMeshes = T.stands.map((st, i) => { const m = new THREE.Mesh(sg, [wood, woodD, thatch]); m.position.set(st.x, st.g - .1, st.z); m.rotation.y = Math.atan2(T.camp.z - st.z, T.camp.x - st.x) * 0 + i; m.castShadow = m.receiveShadow = true; env.add(m); return m; });
    const hg = M.hideGeo(), sticks = new THREE.MeshStandardMaterial({ map: TX.bark(0x5a4a30), roughness: .95 }), net = new THREE.MeshStandardMaterial({ color: new THREE.Color(R.pal.tree).offsetHSL(0, -.1, .05), map: TX.leaves(0xffffff), roughness: .9, side: THREE.DoubleSide });
    T.hides.forEach(hd => { const m = new THREE.Mesh(hg, [sticks, net]); m.position.set(hd.x, hd.y - .05, hd.z); m.rotation.y = -hd.rot; m.castShadow = m.receiveShadow = true; env.add(m); });
    const boneM = new THREE.MeshStandardMaterial({ color: 0xe0d4b8, roughness: .6, normalMap: TX.scaleNormal() }), stoneM = new THREE.MeshStandardMaterial({ color: new THREE.Color(R.pal.rock).lerp(new THREE.Color(0xa09888), .5), map: TX.terrainSet(R.pal, R.id === 'frost').rock, normalMap: TX.terrainSet(R.pal).normal, roughness: .9 }),
      egg = new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: .4 }), canvasM = new THREE.MeshStandardMaterial({ map: TX.cloth(), roughness: .9, side: THREE.DoubleSide });
    const lmCache = {}; for (const l of T.landmarks) { const g = lmCache[l.type] = lmCache[l.type] || M.landmarkGeo(l.type); const m = new THREE.Mesh(g, [boneM, stoneM, woodD, egg, canvasM]); m.position.set(l.x, l.y - .2, l.z); m.rotation.y = -l.rot; m.castShadow = m.receiveShadow = true; env.add(m); }
    // camp fire
    W.fire = new THREE.PointLight(0xff8a30, 1.2, 18, 2); W.fire.position.set(T.camp.x, T.campY + 1, T.camp.z); env.add(W.fire);
    // trails from camp to stands (drawn in the terrain splat)
    T.paths = T.stands.slice(1).map(st => [T.camp.x, T.camp.z, st.x, st.z]).filter(p => Math.hypot(p[2] - p[0], p[3] - p[1]) < 260);
    // distant mountains backdrop + volcano
    const ring = new THREE.CylinderGeometry(1500, 1500, 1, 96, 1, true), p = ring.attributes.position; const rr = SIM.mulberry(T.seed + 3);
    const hs = []; for (let i = 0; i <= 96; i++) hs.push(60 + rr() * 140 + (i % 7 === 0 ? 90 : 0)); for (let i = 0; i < p.count; i++) { if (p.getY(i) > 0) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = Math.round(((a + Math.PI) / (2 * Math.PI)) * 96); p.setY(i, hs[k % 97] * 1.0); } else p.setY(i, -40); }
    ring.computeVertexNormals(); const bm = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: new THREE.Color(R.pal.fog).lerp(new THREE.Color(R.pal.rock), .35), side: THREE.BackSide, fog: false })); env.add(bm);
    if (R.id === 'ash' || R.id === 'titan') { const vol = new THREE.Mesh(M.xf(new THREE.ConeGeometry(260, 320, 24, 6, true), 0, 0, 0), new THREE.MeshStandardMaterial({ color: 0x3a302a, roughness: 1, flatShading: true })); vol.position.set(-1100, 100, -700); env.add(vol);
      const lava = new THREE.Mesh(new THREE.CircleGeometry(40, 16), new THREE.MeshBasicMaterial({ color: 0xff6a20, fog: false, toneMapped: false })); lava.rotation.x = -Math.PI / 2; lava.position.set(-1100, 258, -700); env.add(lava); W.volcano = [-1100, 270, -700]; } else W.volcano = null; }
  // ---------- environment ----------
  function load(seed, regionIdx) {
    clearDinos(); if (env) { scene.remove(env); env.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    const R = D.REGIONS[regionIdx] || D.REGIONS[0], pal = R.pal, T = SIM.terrain(seed % 100000, regionIdx); env = new THREE.Group(); scene.add(env); W.T = T; W.region = R;
    const { sky, sunDir } = makeSky(R); env.add(sky); W.sunDir = sunDir;
    if (envTex) envTex.dispose(); skyScene = new THREE.Scene(); const sky2 = new THREE.Mesh(sky.geometry, skyMat); skyScene.add(sky2); envTex = pmrem.fromScene(skyScene, 0, .1, 4000).texture; scene.environment = envTex; vmScene.environment = envTex;
    scene.fog = new THREE.FogExp2(new THREE.Color(pal.fog).lerp(new THREE.Color(pal.sky), .35), Q.fog); scene.background = null;
    sun.color.set(pal.sun); sun.intensity = R.time === 'red' ? 2.2 : (R.time === 'humid' ? 2.2 : 2.7); scene.environmentIntensity = .7; hemi.color.set(pal.sky); hemi.groundColor.set(new THREE.Color(pal.grass).multiplyScalar(.5)); vmSun.color.set(pal.sun);
    buildProps(T, R); buildTerrain(T, R); env.add(makeWater(T, R)); buildVegetation(T, R); return T; }
  // ---------- dinos ----------
  const SPI = SIM.SP_IDS;
  function clearDinos() { for (const I of herdInst.values()) { scene.remove(I); I.material.dispose(); } herdInst.clear(); for (const v of views.values()) scene.remove(v.root); views.clear(); for (const o of others.values()) scene.remove(o); others.clear(); }
  const markerGeo = new THREE.OctahedronGeometry(.6, 0);
  // herd members past herdLod metres are drawn as one instanced, unskinned rest-pose mesh per species (one draw call per herd
  // species); full skinned models (built lazily) only for the nearby ones, and nothing past the far tree distance
  const herdInst = new Map(); const _hm = new THREE.Matrix4(), _hq = new THREE.Quaternion(), _hv = new THREE.Vector3(), _hs = new THREE.Vector3(), _hy = new THREE.Vector3(0, 1, 0);
  function herdMesh(sp) { let I = herdInst.get(sp); if (I) return I; const m = M.makeDino(sp, 1, 'low'); let sk = null; m.root.traverse(o => { if (o.isSkinnedMesh && !sk) sk = o; });
    m.root.updateMatrixWorld(true); const g0 = sk.geometry, P = g0.attributes.position, out = new Float32Array(P.count * 3), v = new THREE.Vector3(); // bake the rest pose (skinning on the CPU, once)
    for (let i = 0; i < P.count; i++) { sk.boneTransform(i, v); v.applyMatrix4(sk.matrixWorld); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(out, 3)); for (const k of ['uv', 'color']) if (g0.attributes[k]) geo.setAttribute(k, g0.attributes[k]); if (g0.index) geo.setIndex(g0.index); geo.computeVertexNormals();
    const mat = sk.material.clone(); I = new THREE.InstancedMesh(geo, mat, 48); I.count = 0; I.frustumCulled = false; I.castShadow = false; I.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(I); herdInst.set(sp, I); I.userData.B = m.B; return I; }
  function syncDinos(rows, dt, t) { const seen = new Set(); for (const I of herdInst.values()) I.count = 0; W.herdStats = { full: 0, inst: 0, culled: 0 };
    for (const r of rows) { const [id, spi, x, y, z, h, st, hp, flags, size, v] = r;
      if (flags & 8) { const dx = x - camera.position.x, dz = z - camera.position.z, cd = Math.hypot(dx, dz), lod = Q.herdLod + (views.has(id) ? 15 : 0);
        if (cd > Q.treeFar || (st === 5 && cd > lod)) { W.herdStats.culled++; continue; }
        if (cd > lod) { const I = herdMesh(SPI[spi]); if (I.count < 48) { const bob = st === 2 ? Math.abs(Math.sin(t * 9 + id)) * .12 * size : 0; _hq.setFromAxisAngle(_hy, -h); _hv.set(x, y + bob, z); _hs.setScalar(size); _hm.compose(_hv, _hq, _hs); I.setMatrixAt(I.count++, _hm); I.instanceMatrix.needsUpdate = true; W.herdStats.inst++; } continue; }
        W.herdStats.full++; }
      seen.add(id); let w = views.get(id);
      if (!w) { const sp = SPI[spi]; const m = M.makeDino(sp, size); m.sp = sp; m.id = id; m.size = size; scene.add(m.root); m.xr.visible = xrayOn; views.set(id, m); w = m; w.st = st;
        if (flags & 3) { const mk = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: flags & 2 ? 0xff3030 : 0xffd040, fog: false, depthTest: false, transparent: true, opacity: .9, toneMapped: false })); mk.renderOrder = 11; mk.position.y = w.B.H * 2.4 + 2; mk.scale.setScalar(Math.max(1, w.B.H * .4)); w.root.add(mk); w.marker = mk; } }
      w.root.position.set(x, y, z); w.root.rotation.y = -h; w.hp = hp; w.flags = flags; w.vel = v;
      if (w.flinchT > 0) { w.flinchT = Math.max(0, w.flinchT - dt * 4); const e = w.flinchT / (w.flinchK || 1), q = e * e * Math.min(1, w.flinchK); w.root.rotation.z = q * .16 * w.flinchDir; if (st !== 5) w.root.rotation.x = -q * .08 * w.flinchDir; } else if (st !== 5 && (w.root.rotation.z || w.root.rotation.x)) { w.root.rotation.z = 0; w.root.rotation.x = 0; }
      if (st !== w.st) { w.prevSt = w.st; w.st = st; if (st === 3 && w.prevSt !== 4) w.roarT = 1.4; if (W.onState) W.onState(w, st); }
      const camD = camera.position.distanceTo(w.root.position); w.root.visible = camD < Q.treeFar + 80; hpBar(w, hp, camD);
      if (st === 5) { w.deadT = (w.deadT || 0) + dt; const f = Math.min(1, w.deadT / 1.1), e = f * f * (3 - 2 * f); w.root.rotation.x = e * 1.5 * (w.id % 2 ? 1 : -1); w.root.position.y = y + Math.sin(e * Math.PI) * w.B.H * .12 - e * w.B.H * .05;
        if (f < 1) { M.animDino(w, 0, 0, dt, t); w.legs.forEach(L => { L.hip.rotation.z += (.9 - L.hip.rotation.z) * e * .2; }); w.neckIdx.forEach(b => w.bones[b].rotation.z += (-.25 - w.bones[b].rotation.z) * e * .3); if (w.jaw) w.jaw.rotation.z = -.4 * e; }
        if (w.marker) w.marker.visible = false; w.xr.visible = false; w.ghost.visible = false; }
      else { const ev = (flags & 8) ? (camD < 35 ? 1 : 3) : (camD < 260 ? 1 : 2); if (ev === 1 || ((W.frameN + id) % ev) === 0) M.animDino(w, st, v, dt * ev, t); if (w.marker) { w.marker.rotation.y += dt * 2; w.marker.position.y = w.B.H * 2.4 + 2 + Math.sin(t * 3) * .3; } w.xr.visible = xrayOn; w.ghost.visible = xrayOn; } }
    for (const [id, w] of views) if (!seen.has(id)) { scene.remove(w.root); views.delete(id); } }
  // ---------- hit damage: wound decals stuck to the body where the bullet hit, a flinch, and a health bar over hurt dinos ----------
  const woundGeo = new THREE.SphereGeometry(.5, 10, 6), woundM = new THREE.MeshStandardMaterial({ color: 0x5c0505, roughness: .3, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 }),
    woundCore = new THREE.MeshStandardMaterial({ color: 0x1c0101, roughness: .55 }), _wv = new THREE.Vector3(), _wn = new THREE.Vector3(), _wb = new THREE.Vector3();
  function wound(w, pt, part, dmg) { if (!w || !w.root || part === 'armor') return; w.root.updateMatrixWorld(true); _wv.set(pt[0], pt[1], pt[2]);
    const anchors = w.bones.slice(); for (const L of w.legs || []) { if (L.hip) anchors.push(L.hip); if (L.knee) anchors.push(L.knee); }
    let best = null, bd = Infinity; for (const a of anchors) { a.getWorldPosition(_wb); const d = _wb.distanceToSquared(_wv); if (d < bd) { bd = d; best = a; } } if (!best) return;
    best.getWorldPosition(_wb); _wn.copy(_wv).sub(_wb); if (_wn.lengthSq() < 1e-6) _wn.set(0, 1, 0); _wn.normalize();
    const big = part === 'ram' ? 1.6 : 1, sz = Math.min(.42, .11 + (dmg || 40) / 900) * Math.max(.75, Math.min(2.2, w.B.H * .32)) * big;
    const g = new THREE.Group(), outer = new THREE.Mesh(woundGeo, woundM), core = new THREE.Mesh(woundGeo, woundCore); outer.scale.set(sz * (1.2 + Math.random() * .5), sz, sz * .22); core.scale.set(sz * .42, sz * .42, sz * .3); core.position.z = sz * .03; g.add(outer, core);
    if (part !== 'ram') { const drip = new THREE.Mesh(woundGeo, woundM); drip.scale.set(sz * .25, sz * (1 + Math.random()), sz * .12); drip.position.set(0, -sz * .8, 0); g.add(drip); }
    best.add(g); g.position.copy(best.worldToLocal(_wv.clone().addScaledVector(_wn, -.02))); g.lookAt(_wv.clone().add(_wn)); g.rotateZ(Math.random() * 6.28); g.updateMatrix();
    (w.wounds = w.wounds || []).push(g); if (w.wounds.length > 14) { const o = w.wounds.shift(); o.parent && o.parent.remove(o); } }
  function flinch(w, k) { if (!w) return; w.flinchT = Math.min(1.6, Math.max(w.flinchT || 0, k || .6)); w.flinchK = w.flinchT; w.flinchDir = Math.random() < .5 ? -1 : 1; }
  const barBgM = new THREE.SpriteMaterial({ color: 0x000000, opacity: .6, transparent: true, depthTest: false, fog: false, toneMapped: false });
  function hpBar(w, hp, camD) { const show = hp < 100 && hp > 0 && w.st !== 5 && camD < 110 && !(w.flags & 8 && camD > 70);
    if (!show) { if (w.bar) w.bar.visible = false; return; }
    if (!w.bar) { const g = new THREE.Group(), bg = new THREE.Sprite(barBgM), fill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x40d040, depthTest: false, transparent: true, opacity: .95, fog: false, toneMapped: false })); bg.center.set(.5, .5); fill.center.set(0, .5);
      bg.renderOrder = 12; fill.renderOrder = 13; g.add(bg, fill); g.bg = bg; g.fill = fill; w.root.add(g); w.bar = g; }
    const b = w.bar, W0 = Math.max(1.5, Math.min(4, w.B.H * .95)), H0 = W0 * .12, f = Math.max(0, Math.min(1, hp / 100)); b.visible = true;
    b.position.set(0, w.B.H * 2.25 + .55 + (w.marker ? 1.4 : 0), 0); b.bg.scale.set(W0 + H0 * .5, H0 * 1.6, 1); b.fill.scale.set(Math.max(.001, W0 * f), H0, 1); b.fill.position.x = -W0 / 2;
    b.fill.material.color.setHSL(f * .33, .85, .5); }
  // ---------- jeeps ----------
  const jeepViews = new Map();
  function syncJeeps(rows, dt, steer) { const seen = new Set();
    for (const r of rows || []) { const [id, x, y, z, h, pitch, roll, v, drv, pas, hp] = r; seen.add(id); let o = jeepViews.get(id); if (!o) { o = M.jeepModel(); scene.add(o); jeepViews.set(id, o); }
      o.position.set(x, y, z); o.rotation.set(roll, -h, pitch, 'YZX'); o.userData.spin = (o.userData.spin || 0) - v * dt / .44; for (const w of o.userData.wheels) w.rotation.z = o.userData.spin;
      const sa = (steer && steer.id === id ? steer.st : 0) * .45; for (const w of o.userData.front) w.rotation.y = -sa; o.visible = camera.position.distanceTo(o.position) < Q.treeFar;
      if (hp <= 0 && !o.userData.wreck) { o.userData.wreck = 1; o.traverse(m => { if (m.isMesh && m.material && m.material.color) { m.material = m.material.clone(); m.material.color.multiplyScalar(.35); } }); } }
    for (const [id, o] of jeepViews) if (!seen.has(id)) { scene.remove(o); jeepViews.delete(id); } }
  function clearJeeps() { for (const o of jeepViews.values()) scene.remove(o); jeepViews.clear(); }
  function setXray(on) { xrayOn = on; for (const w of views.values()) { w.xr.visible = on && w.st !== 5; w.ghost.visible = on && w.st !== 5; } }
  function syncPlayers(list, me, dt) { const seen = new Set();
    for (const p of list) { if (p.id === me) continue; seen.add(p.id); let o = others.get(p.id);
      if (!o) { o = M.hunterModel(p.color || 0x3a6a9a); const tag = nameTag(p.name); tag.position.y = 2.3; tag.visible = !!p.name; o.add(tag); scene.add(o); others.set(p.id, o); }
      const crouch = !!(p.flags & 1) || !!(p.flags & 8), gy = p.stand >= 0 && W.T.stands[p.stand] ? W.T.stands[p.stand].g + 2.95 : p.y - (crouch ? 1.05 : 1.62);
      o.position.set(p.x, gy, p.z); o.rotation.y = -p.yaw; o.visible = !p.down; o.userData.anim(dt || .016, p.mv || 0, crouch, p.pitch); }
    for (const [id, o] of others) if (!seen.has(id)) { scene.remove(o); others.delete(id); } }
  function nameTag(name) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 8, 256, 48); g.fillStyle = '#ffd890'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText(name.slice(0, 14), 128, 43);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, fog: false, toneMapped: false })); sp.scale.set(2.4, .6, 1); sp.renderOrder = 12; return sp; }
  // ---------- particles ----------
  const FX_N = 1500; let fxPts, fxData = [], tracers = [], booms = [], projs = [];
  const FX_VS = `attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC; void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = size * 600. / max(.5, -mv.z); gl_Position = projectionMatrix * mv; }`;
  const FX_FS = `uniform sampler2D map; varying float vA; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC, t.a * vA); if (gl_FragColor.a < .01) discard; }`;
  function initFx() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FX_N * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FX_N * 3), 3));
    g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(FX_N), 1)); g.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(FX_N), 1));
    fxPts = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: FX_VS, fragmentShader: FX_FS, uniforms: { map: { value: TX.sprite('soft') } }, transparent: true, depthWrite: false })); fxPts.frustumCulled = false; fxPts.renderOrder = 6; scene.add(fxPts);
    for (let i = 0; i < FX_N; i++) fxData.push({ life: 0, max: 1, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, g: 9, s0: .2, s1: .2, a0: 1, drag: 0 }); }
  let fxI = 0;
  function burst(pt, n, col, spd, life, grav, size, o) { o = o || {}; const c = new THREE.Color(col), ca = fxPts.geometry.attributes.color; for (let i = 0; i < n; i++) { const p = fxData[fxI], ci = fxI; fxI = (fxI + 1) % FX_N;
      p.max = p.life = life * (.6 + Math.random() * .6); p.x = pt[0]; p.y = pt[1]; p.z = pt[2]; const dir = o.dir;
      p.vx = (Math.random() - .5) * spd + (dir ? dir[0] * spd : 0); p.vy = Math.random() * spd * (o.up == null ? .8 : o.up) + (dir ? dir[1] * spd : 0); p.vz = (Math.random() - .5) * spd + (dir ? dir[2] * spd : 0);
      p.g = grav; p.s0 = (size || .25) * (.6 + Math.random() * .7); p.s1 = p.s0 * (o.grow || 1); p.a0 = o.alpha == null ? .95 : o.alpha; p.drag = o.drag || 0; const k = .8 + Math.random() * .35; ca.setXYZ(ci, c.r * k, c.g * k, c.b * k); } ca.needsUpdate = true; }
  function blood(pt, big, dir) { burst(pt, big ? 34 : 16, 0x7a0606, big ? 6 : 3.5, .9, 9, big ? .16 : .12, { dir: dir ? [-dir[0] * .4, .2, -dir[2] * .4] : null }); burst(pt, big ? 8 : 4, 0x9a1010, 1, 1.2, 1, .45, { grow: 2.2, alpha: .55, up: .2 }); }
  function dust(pt) { const snow = W.region && W.region.id === 'frost'; burst(pt, 6, snow ? 0xf4f8ff : 0x9a8a6a, 2.2, 1.4, .6, .55, { grow: 3, alpha: .5, up: .9, drag: 2 }); burst(pt, 8, snow ? 0xffffff : 0x6a5a40, 5, .6, 9, .08); }
  function tracer(o, d, len, col) { const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(o[0] + d[0] * 1.5, o[1] + d[1] * 1.5 - .15, o[2] + d[2] * 1.5), new THREE.Vector3(o[0] + d[0] * len, o[1] + d[1] * len, o[2] + d[2] * len)]);
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: col || 0xffe8a0, transparent: true, opacity: .7, toneMapped: false })); scene.add(l); tracers.push({ l, t: .1 }); }
  function boom(pt, r) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: .9, toneMapped: false })); m.position.set(pt[0], pt[1], pt[2]); scene.add(m); booms.push({ m, t: 0, r: r || 6 });
    burst(pt, 30, 0x3a3632, 9, 2.2, .3, 1.4, { grow: 2.5, alpha: .7, drag: 1.5 }); burst(pt, 30, 0xff8a20, 14, .6, 4, .2); flash.position.set(pt[0], pt[1] + 1, pt[2]); flash.intensity = 6; flash.distance = 60; }
  function projectile(o, d, W2) { let mesh; if (W2.cls === 'heavy') { mesh = new THREE.Mesh(new THREE.ConeGeometry(.12, .7, 8), new THREE.MeshStandardMaterial({ color: 0x5a6a4a, roughness: .5, metalness: .5 })); mesh.geometry.rotateX(Math.PI / 2); }
      else { mesh = new THREE.Mesh(new THREE.BoxGeometry(.03, .03, .9), new THREE.MeshStandardMaterial({ color: 0x3a2a1a })); }
    mesh.position.set(o[0] + d[0], o[1] + d[1] - .1, o[2] + d[2]); scene.add(mesh); projs.push({ mesh, vx: d[0] * W2.spd, vy: d[1] * W2.spd, vz: d[2] * W2.spd, g: W2.grav || 0, life: 6, smoke: W2.cls === 'heavy' }); }
  function updateFx(dt) { const ga = fxPts.geometry.attributes, pa = ga.position, sa = ga.size, aa = ga.alpha;
    for (let i = 0; i < FX_N; i++) { const p = fxData[i]; if (p.life > 0) { p.life -= dt; const dr = Math.max(0, 1 - p.drag * dt); p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const f = 1 - p.life / p.max;
        pa.setXYZ(i, p.x, p.life > 0 ? p.y : -999, p.z); sa.setX(i, p.s0 + (p.s1 - p.s0) * f); aa.setX(i, p.a0 * (1 - f * f)); } else if (aa.getX(i) !== 0) { aa.setX(i, 0); pa.setY(i, -999); } }
    pa.needsUpdate = sa.needsUpdate = aa.needsUpdate = true;
    for (let i = tracers.length - 1; i >= 0; i--) { const tr = tracers[i]; tr.t -= dt; tr.l.material.opacity = Math.max(0, tr.t / .1) * .7; if (tr.t <= 0) { scene.remove(tr.l); tr.l.geometry.dispose(); tracers.splice(i, 1); } }
    for (let i = booms.length - 1; i >= 0; i--) { const b = booms[i]; b.t += dt; const f = b.t / .45; b.m.scale.setScalar(b.r * (.3 + f)); b.m.material.opacity = Math.max(0, .9 - f); if (f >= 1) { scene.remove(b.m); booms.splice(i, 1); } }
    for (let i = projs.length - 1; i >= 0; i--) { const q = projs[i]; q.life -= dt; q.vy -= q.g * dt; const m = q.mesh; m.position.x += q.vx * dt; m.position.y += q.vy * dt; m.position.z += q.vz * dt; m.lookAt(m.position.x + q.vx, m.position.y + q.vy, m.position.z + q.vz);
      if (q.smoke && Math.random() < .7) burst([m.position.x, m.position.y, m.position.z], 1, 0xcccccc, .4, 1.2, -.3, .4, { grow: 2.5, alpha: .5 });
      let hitD = false; for (const w of views.values()) { if (w.st === 5) continue; const dx = w.root.position.x - m.position.x, dz = w.root.position.z - m.position.z; if (dx * dx + dz * dz < (w.B.H * 1.3) ** 2 && Math.abs(w.root.position.y + w.B.H - m.position.y) < w.B.H * 1.3) { hitD = true; break; } }
      if (q.life <= 0 || hitD || (W.T && m.position.y < W.T.h(m.position.x, m.position.z))) { scene.remove(m); projs.splice(i, 1); } }
    if (flash.intensity > 0) flash.intensity = Math.max(0, flash.intensity - dt * 40);
    if (vm && vm.userData.flash) { const f = vm.userData.flash; if (f.visible && (f.userData.t = (f.userData.t || 0) - dt) <= 0) f.visible = false; }
    if (W.fire) W.fire.intensity = 1.1 + Math.sin(W.time * 13) * .15 + Math.sin(W.time * 7.3) * .15;
    if (W.T && Math.random() < dt * 8 && camera.position.distanceTo(new THREE.Vector3(W.T.camp.x, W.T.campY, W.T.camp.z)) < 80) { burst([W.T.camp.x + (Math.random() - .5) * .4, W.T.campY + .3, W.T.camp.z + (Math.random() - .5) * .4], 1, 0xff9a40, .5, .6, -1.5, .35, { grow: .3, alpha: .9 }); if (Math.random() < .4) burst([W.T.camp.x, W.T.campY + 1, W.T.camp.z], 1, 0x8a8a8a, .4, 3, -.5, .5, { grow: 4, alpha: .35 }); } }
  function muzzle(o, d) { if (vm) { vm.userData.kick = 1; const f = vm.userData.flash; if (f) { f.visible = true; f.userData.t = .05; f.material.rotation = Math.random() * 6.28; } }
    flash.position.copy(camera.position); flash.intensity = 2.5; flash.distance = 25; if (o && d) burst([o[0] + d[0] * 1.2, o[1] + d[1] * 1.2 - .1, o[2] + d[2] * 1.2], 3, 0xb8b8b8, .6, .9, -.3, .25, { grow: 3, alpha: .3, dir: [d[0] * .5, d[1] * .5, d[2] * .5] }); }
  function setViewModel(cls) { if (vm) W.vmHolder.remove(vm); vm = cls ? M.viewModel(cls) : null; if (vm) { W.vmHolder.add(vm); W.vmCls = cls; } }
  // reloadF 0..1, move: {speed, sprint, crouch}, ads: aiming down low-zoom sights
  function updateViewModel(dt, t, visible, reloadF, mv, ads) { if (!vm) return; vm.visible = visible; const k = vm.userData.kick || 0; vm.userData.kick = Math.max(0, k - dt * 7); mv = mv || {};
    const sp = Math.min(1, (mv.speed || 0) / 6), bt = (W.bobT = (W.bobT || 0) + dt * (2 + sp * 7)); const sprint = mv.sprint ? 1 : 0; W.sprintK = (W.sprintK || 0) + (sprint - (W.sprintK || 0)) * Math.min(1, dt * 6); W.adsK = (W.adsK || 0) + ((ads ? 1 : 0) - (W.adsK || 0)) * Math.min(1, dt * 9);
    const sk = W.sprintK, ak = W.adsK, rl = reloadF > 0 ? Math.sin(reloadF * Math.PI) : 0;
    W.vmHolder.position.set(.17 * (1 - ak) + Math.sin(bt) * .012 * sp, -.2 + ak * .1 - Math.abs(Math.cos(bt)) * .01 * sp - sk * .05 - rl * .12 + Math.sin(t * 1.3) * .002, -.46 + ak * .08 + k * .05);
    vm.rotation.set(k * .14 + rl * .55 - sk * .3, sk * .6, rl * .35 + Math.sin(bt) * .015 * sp);
    if (vm.userData.mag) vm.userData.mag.position.y = -rl * .12; }
  function setStand() {}
  function setView(pos, yaw, pitch, fov) { camera.position.set(pos.x, pos.y, pos.z); const cp = Math.cos(pitch); camera.lookAt(pos.x + cp * Math.cos(yaw), pos.y + Math.sin(pitch), pos.z + cp * Math.sin(yaw)); if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    W.camYaw = yaw; }
  function project(p) { const v = new THREE.Vector3(p[0], p[1], p[2]).project(camera); if (v.z > 1) return null; return [(v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight]; }
  // ---------- post (high): HDR render target -> bloom -> ACES + grade + vignette ----------
  const FS_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  function postMat(fs, uni) { return new THREE.ShaderMaterial({ vertexShader: FS_VS, fragmentShader: fs, uniforms: uni, depthTest: false, depthWrite: false, toneMapped: false }); }
  let fsScene = null, fsCam = null, fsQuad = null, mBright, mBlur, mComp;
  function ensurePost() { const w = renderer.domElement.width, h = renderer.domElement.height;
    if (!rtMain) rtMain = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: renderer.capabilities.isWebGL2 && !W.noMsaa ? 4 : 0 });
    if (!post) post = { a: new THREE.WebGLRenderTarget(w >> 2, h >> 2, { type: THREE.HalfFloatType }), b: new THREE.WebGLRenderTarget(w >> 2, h >> 2, { type: THREE.HalfFloatType }) };
    if (!fsScene) { fsScene = new THREE.Scene(); fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); fsQuad.frustumCulled = false; fsScene.add(fsQuad);
      mBright = postMat('uniform sampler2D t; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(1.0, 2.2, l), 1.); }', { t: { value: null } });
      mBlur = postMat('uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 s = texture2D(t, vUv).rgb * .227; for (int i = 1; i < 5; i++) { float w = i == 1 ? .195 : (i == 2 ? .121 : (i == 3 ? .054 : .016)); s += (texture2D(t, vUv + d * float(i)).rgb + texture2D(t, vUv - d * float(i)).rgb) * w; } gl_FragColor = vec4(s, 1.); }', { t: { value: null }, d: { value: new THREE.Vector2() } });
      mComp = postMat(`uniform sampler2D t, b; uniform float exposure; varying vec2 vUv;
        vec3 aces(vec3 c){ c *= exposure / .6; mat3 i = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); mat3 o = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
          c = i * c; vec3 a = c * (c + .0245786) - .000090537; vec3 bb = c * (.983729 * c + .4329510) + .238081; c = a / bb; return clamp(o * c, 0., 1.); }
        vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
        void main(){ vec3 c = texture2D(t, vUv).rgb + texture2D(b, vUv).rgb * .55; c = aces(c); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.2); c = (c - .5) * 1.1 + .5;
          vec2 q = vUv - .5; c *= 1. - dot(q, q) * .55; gl_FragColor = vec4(srgb(clamp(c, 0., 1.)), 1.); }`, { t: { value: null }, b: { value: null }, exposure: { value: 1 } }); } }
  function fs(mat, target) { fsQuad.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); }
  function render() { W.frameN = (W.frameN || 0) + 1; const t = W.time = (W.time || 0) + 1 / 60; U.time.value = performance.now() / 1000;
    const cam = camera.position; if (W.T && env) { updateTerrainLOD(cam); updateVegetation(cam, W.camYaw || 0); const cpx = cam.x, cpz = cam.z, sd = W.sunDir; const snap = Q.shR ? (Q.shR * 2 / Q.shadow) : 1; const tx = Math.round(cpx / snap) * snap, tz = Math.round(cpz / snap) * snap, ty = W.T.h(cpx, cpz);
      sun.target.position.set(tx, ty, tz); sun.position.set(tx + sd.x * 300, ty + sd.y * 300, tz + sd.z * 300); if (W.waterTex) { const s = U.time.value; W.waterTex[0].offset.set(s * .006, s * .004); W.waterTex[1].offset.set(-s * .004, s * .007); } }
    const vc = W.vmCam, por = window.innerHeight > window.innerWidth; vc.aspect = camera.aspect; const vf = por ? 62 : 50; if (vc.fov !== vf) vc.fov = vf; vc.updateProjectionMatrix(); if (W.sunDir) vmSun.position.copy(W.sunDir).applyQuaternion(camera.quaternion.clone().invert());
    vmRoot.position.set(por ? -.035 : 0, 0, 0);
    if (Q.post && !W.noPost) { ensurePost(); renderer.setRenderTarget(rtMain); renderer.clear(); renderer.render(scene, camera); if (vm && vm.visible) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, W.vmCam); renderer.autoClear = true; }
      const w = post.a.width, h = post.a.height; mBright.uniforms.t.value = rtMain.texture; fs(mBright, post.a); mBlur.uniforms.t.value = post.a.texture; mBlur.uniforms.d.value.set(1.5 / w, 0); fs(mBlur, post.b); mBlur.uniforms.t.value = post.b.texture; mBlur.uniforms.d.value.set(0, 1.5 / h); fs(mBlur, post.a);
      mComp.uniforms.t.value = rtMain.texture; mComp.uniforms.b.value = post.a.texture; mComp.uniforms.exposure.value = renderer.toneMappingExposure; fs(mComp, null); }
    else { renderer.setRenderTarget(null); renderer.render(scene, camera); if (vm && vm.visible) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, W.vmCam); renderer.autoClear = true; } } }
  W.QP = QP; W.quality = () => quality;
  Object.assign(W, { wound, flinch, init, load, syncJeeps, clearJeeps, syncDinos, syncPlayers, setXray, blood, dust, tracer, boom, projectile, updateFx, muzzle, setViewModel, updateViewModel, setView, setStand, project, render, resize, setQuality, detectQuality, views, clearDinos, burst });
  window.PS_WORLD = W;
})();
