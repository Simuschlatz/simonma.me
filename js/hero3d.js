// Hero in 3D (three.js, saved in js/vendor): one arteriole as under a microscope. It rises from the bottom of
// the hero and branches the way real vessels do (Murray's law sets the radii and the angles of every fork).
// Red blood cells flow through it, fastest in the middle of each vessel, and tumble in the shear; the walls
// are glassy and swell a little with every heartbeat. On load the blood front fills the tree from its root
// while it turns into view; then the cursor lights the vessels near it and turns them a little, and a press
// adds a heartbeat. If anything here fails, main.js draws the 2D arteries instead ("hero3d:fail").

import * as THREE from "./vendor/three.module.min.js";

const root = document.documentElement;
function fail(why) {
  window.hero3d = false;
  root.classList.remove("has-3d");
  window.dispatchEvent(new Event("hero3d:fail"));
  if (why) console.warn("3D hero off, using the 2D arteries:", why);
}

try {
  start();
} catch (e) {
  fail(e);
}

function start() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // main.js draws one still 2D frame
  if (window.hero2d) return; // the 2D arteries already took over
  const hero = document.querySelector(".hero"), flow = document.getElementById("flow");
  if (!hero || !flow) return;
  const phone = Math.min(window.innerWidth, window.innerHeight) < 600 || window.matchMedia("(pointer: coarse)").matches;
  THREE.ColorManagement.enabled = false; // colours below are used as written

  const canvas = document.createElement("canvas");
  canvas.className = "hero__canvas hero__3d";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated 3D arteriole with red blood cells flowing through its branches");
  hero.insertBefore(canvas, hero.querySelector(".hero__scrim"));
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "high-performance" });
  } catch (e) {
    canvas.remove(); // no WebGL after all: leave no empty canvas behind
    throw e;
  }
  let stopped = false;
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); stopped = true; canvas.remove(); fail("context lost"); });
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 12);
  camera.position.set(0, 1, 3.2);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const place = new THREE.Group(); // where the vessel sits on screen
  const spin = new THREE.Group();  // turns during the launch and with the cursor
  place.add(spin);
  scene.add(place);

  /* ---------- The vessel tree (units: the root's radius is 1) ---------- */

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rnd = mulberry32(5);
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const perp = (d) => V3().crossVectors(d, Math.abs(d.x) < 0.9 ? V3(1, 0, 0) : V3(0, 0, 1)).normalize();
  const R_MIN = phone ? 0.22 : 0.19; // the finest vessels, about two cells wide
  const H = 26;                       // height of the crown the branches stay in
  const crown = { c: V3(0, H * 0.58, 0), e: V3(H * 0.42, H * 0.46, H * 0.32) };
  const branches = [];

  // Each fork splits the flow unevenly. Murray's law (r³ = r₁³ + r₂³) gives the radii, and the same
  // minimum-work argument gives the angles: the thin branch leaves steeply, the thick one barely bends.
  function grow(p, d, r, depth, plane, dist, side, parent) {
    const L = r * (5 + 5 * rnd()) + 0.25;
    const ahead = p.clone().addScaledVector(d, L).sub(crown.c).divide(crown.e), out = ahead.length();
    if (out > 0.95 && p.y > H * 0.1) d.addScaledVector(ahead.normalize(), -0.35).normalize(); // stay roughly in the crown
    d.y += 0.08;
    d.normalize();
    const n1 = perp(d), n2 = V3().crossVectors(d, n1);
    const wander = n1.multiplyScalar((rnd() - 0.5) * 0.5 * L).addScaledVector(n2, (rnd() - 0.5) * 0.5 * L);
    const end = p.clone().addScaledVector(d, L).add(wander);
    const dEnd = d.clone().addScaledVector(wander, 1.2 / L).normalize();
    const br = {
      p0: p.clone(), p1: p.clone().addScaledVector(parent ? parent.dEnd : d, L / 3), p2: end.clone().addScaledVector(dEnd, -L / 3), p3: end,
      dEnd, r0: r, r1: r * 0.97, dist, L, kids: [], leaf: false,
    };
    branches.push(br);
    if (parent) parent.kids.push(br);
    if (r < R_MIN || depth > 22) { br.leaf = true; return; }
    const even = rnd() < 0.45, ratio = even ? 0.75 + 0.25 * rnd() : 0.4 + 0.35 * rnd();
    const R = br.r1, r1 = R / Math.cbrt(1 + ratio ** 3), r2 = ratio * r1;
    const angle = (a, b, c) => Math.acos(Math.max(-1, Math.min(1, (a ** 4 + b ** 4 - c ** 4) / (2 * a * a * b * b))));
    const t1 = angle(R, r1, r2), t2 = Math.min(1.45, angle(R, r2, r1));
    const turn = plane + Math.PI / 2 + (rnd() - 0.5) * 1.2; // each fork lies in a plane turned about 90°, so the tree fills space
    const axis = perp(dEnd).applyAxisAngle(dEnd, turn);
    grow(end, dEnd.clone().applyAxisAngle(axis, side * t1), r1, depth + 1, turn, dist + L, -side, br);
    grow(end, dEnd.clone().applyAxisAngle(axis, -side * t2), r2, depth + 1, turn, dist + L, side, br);
  }
  grow(V3(0, -2, 0), V3(0, 1, 0), 1, 0, 0, 0, 1, null);
  const reach = Math.max(...branches.map((b) => b.dist + b.L));
  const box = new THREE.Box3();

  // Sample each branch's curve: centre, tangent, a frame that does not twist, radius, distance from the root.
  const bez = (b, u, out) => {
    const v = 1 - u;
    return out.set(0, 0, 0).addScaledVector(b.p0, v * v * v).addScaledVector(b.p1, 3 * v * v * u).addScaledVector(b.p2, 3 * v * u * u).addScaledVector(b.p3, u * u * u);
  };
  for (const b of branches) {
    const n = Math.min(24, Math.max(4, Math.ceil((b.L / Math.max(b.r0, 0.35)) * 0.9) + 2));
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(bez(b, i / n, V3()));
    const tan = pts.map((_, i) => V3().subVectors(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]).normalize());
    const nrm = [perp(tan[0])];
    for (let i = 1; i <= n; i++) nrm.push(nrm[i - 1].clone().addScaledVector(tan[i], -nrm[i - 1].dot(tan[i])).normalize());
    const bin = nrm.map((v, i) => V3().crossVectors(tan[i], v));
    const cum = [0];
    for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    Object.assign(b, { n, pts, tan, nrm, bin, cum, len: cum[n], rad: pts.map((_, i) => b.r0 + (b.r1 - b.r0) * (i / n)) });
    pts.forEach((p) => box.expandByPoint(p));
  }

  /* ---------- Vessel walls: one glassy surface, drawn once per pixel ---------- */

  const pos = [], nor = [], aR = [], aDist = [], aFade = [], index = [];
  const ringSize = (r) => (phone ? (r > 0.45 ? 10 : r > 0.25 ? 7 : 6) : r > 0.45 ? 16 : r > 0.25 ? 10 : 7);
  for (const b of branches) {
    const S = ringSize(b.r0);
    const ring = (c, t, nv, bv, r, dist, fade, lift) => {
      for (let k = 0; k < S; k++) {
        const a = (k / S) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const ox = nv.x * ca + bv.x * sa, oy = nv.y * ca + bv.y * sa, oz = nv.z * ca + bv.z * sa;
        const nx = ox * (1 - lift) + t.x * lift, ny = oy * (1 - lift) + t.y * lift, nz = oz * (1 - lift) + t.z * lift, nl = Math.hypot(nx, ny, nz);
        pos.push(c.x + ox * r, c.y + oy * r, c.z + oz * r);
        nor.push(nx / nl, ny / nl, nz / nl);
        aR.push(r); aDist.push(dist); aFade.push(fade);
      }
    };
    const first = pos.length / 3;
    let rings = 0;
    for (let i = 0; i <= b.n; i++, rings++) {
      const u = b.cum[i] / b.len;
      ring(b.pts[i], b.tan[i], b.nrm[i], b.bin[i], b.rad[i], b.dist + b.cum[i], b.leaf ? 1 - Math.max(0, Math.min(1, (u - 0.35) / 0.65)) ** 1.5 : 1, 0);
    }
    if (!b.leaf) { // a rounded end inside the fork, so the joint has no hole or step
      const c = b.pts[b.n], t = b.tan[b.n], r = b.rad[b.n];
      for (const a of [0.45, 0.9, 1.3]) {
        ring(c.clone().addScaledVector(t, r * Math.sin(a)), t, b.nrm[b.n], b.bin[b.n], r * Math.cos(a), b.dist + b.len, 1, Math.sin(a));
        rings++;
      }
    }
    for (let q = 0; q < rings - 1; q++) {
      for (let k = 0; k < S; k++) {
        const a = first + q * S + k, bb = first + q * S + ((k + 1) % S), c = a + S, d = bb + S;
        index.push(a, bb, c, bb, d, c);
      }
    }
  }
  const tubes = new THREE.BufferGeometry();
  tubes.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  tubes.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  tubes.setAttribute("aR", new THREE.Float32BufferAttribute(aR, 1));
  tubes.setAttribute("aDist", new THREE.Float32BufferAttribute(aDist, 1));
  tubes.setAttribute("aFade", new THREE.Float32BufferAttribute(aFade, 1));
  tubes.setIndex(index);

  // The heartbeat, in the shader too, so the walls swell as a wave that travels up the tree.
  const HEART = `
    uniform float uBeat; uniform float uPress[4]; uniform float uDelay;
    float sCurve(float f) { f = clamp(f, 0.0, 1.0); return f * f * (3.0 - 2.0 * f); }
    float heart(float t, float dist) {
      float ph = mod(t - dist * uDelay, 1.5);
      float h = ph < 0.6 ? pow(sin(3.14159265 * ph / 0.6), 4.0) : 0.0, p = 0.0;
      for (int i = 0; i < 4; i++) {
        float a = t - dist * uDelay * 0.3 - uPress[i];
        if (a >= 0.0 && a < 0.6) p = max(p, a < 0.1 ? sCurve(a / 0.1) : 1.0 - sCurve((a - 0.1) / 0.5));
      }
      return min(1.7, h + 1.1 * p);
    }`;
  // The cursor light: how close a point is to the pointer on screen (so it reaches vessels at any depth),
  // lit from just in front of it.
  const LAMP = `
    uniform vec3 uLamp; uniform float uHover;
    float lampAt(vec3 p, vec3 n, out vec3 dir) {
      vec2 d = (p.xy / -p.z - uLamp.xy / -uLamp.z) * 3.2;
      dir = normalize(vec3(-d, 0.45));
      return uHover * exp(-dot(d, d) / 0.05);
    }`;
  const shared = {
    uBeat: { value: 0 }, uPress: { value: [-9, -9, -9, -9] }, uDelay: { value: 0.35 / reach },
    uGrow: { value: 0 }, uReach: { value: reach }, uLamp: { value: V3(0, 0, -3) }, uHover: { value: 0 },
    uKey: { value: V3(-0.45, 0.75, 0.5).normalize() }, uFade: { value: 1 },
  };
  const wallVertex = `
    attribute float aR; attribute float aDist; attribute float aFade;
    varying vec3 vN; varying vec3 vP; varying float vDist; varying float vFade;
    ${HEART}
    void main() {
      float swell = 0.12 * heart(uBeat, aDist);
      vec4 mv = modelViewMatrix * vec4(position + normal * aR * swell, 1.0);
      vN = normalize(normalMatrix * normal); vP = mv.xyz; vDist = aDist; vFade = aFade;
      gl_Position = projectionMatrix * mv;
    }`;
  const depthOnly = new THREE.ShaderMaterial({
    uniforms: shared, vertexShader: wallVertex, colorWrite: false, side: THREE.DoubleSide,
    fragmentShader: `uniform float uGrow; varying float vDist; varying float vFade; varying vec3 vN; varying vec3 vP;
      void main() { if (vDist > uGrow || vFade < 0.3) discard; gl_FragColor = vec4(0.0); }`,
  });
  const wall = new THREE.ShaderMaterial({
    uniforms: { ...shared, uRim: { value: new THREE.Color() }, uPlasma: { value: new THREE.Color() }, uFront: { value: new THREE.Color() }, uLampColor: { value: new THREE.Color() }, uAlpha: { value: 1 }, uSpec: { value: 1 } },
    vertexShader: wallVertex,
    fragmentShader: `
      uniform float uGrow; uniform float uReach; uniform vec3 uKey; uniform float uFade;
      ${LAMP}
      uniform vec3 uRim; uniform vec3 uPlasma; uniform vec3 uFront; uniform vec3 uLampColor; uniform float uAlpha; uniform float uSpec;
      varying vec3 vN; varying vec3 vP; varying float vDist; varying float vFade;
      void main() {
        if (vDist > uGrow) discard;
        vec3 n = normalize(vN), v = normalize(-vP);
        if (dot(n, v) < 0.0) n = -n;
        float ndv = clamp(dot(n, v), 0.0, 1.0), fres = pow(1.0 - ndv, 2.0);
        float diff = 0.55 + 0.45 * max(dot(n, uKey), 0.0);
        float spec = pow(max(dot(n, normalize(uKey + v)), 0.0), 70.0);
        vec3 toLamp; float lamp = lampAt(vP, n, toLamp);
        float lampSpec = lamp * pow(max(dot(n, normalize(toLamp + v)), 0.0), 30.0);
        float front = smoothstep(1.6, 0.0, uGrow - vDist) * step(uGrow, uReach);
        vec3 col = mix(uPlasma, uRim * diff, fres) + uLampColor * (0.3 * lamp * fres + 0.6 * lampSpec) + uFront * front;
        float a = (0.07 + 0.85 * fres + 0.15 * lamp * fres) + uSpec * (0.45 * spec + 0.35 * lampSpec) + 0.5 * front * fres;
        a = min(1.0, a) * uAlpha * vFade * uFade;
        gl_FragColor = vec4(col * a + vec3(uSpec * spec * 0.5) * uAlpha * vFade * uFade, a);
      }`,
    transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const wallDepth = new THREE.Mesh(tubes, depthOnly), wallMesh = new THREE.Mesh(tubes, wall);
  wallDepth.renderOrder = 1; wallMesh.renderOrder = 2;
  wallDepth.frustumCulled = wallMesh.frustumCulled = false;
  spin.add(wallDepth, wallMesh);

  /* ---------- Red blood cells ---------- */

  // A biconcave disc (Evans and Fung's shape), radius 1, turned around y.
  const profile = [];
  const SEG = phone ? 5 : 6; // a few pixels across on screen, so a coarse outline is enough
  for (let i = 0; i <= SEG; i++) {
    const a = (i / SEG) * Math.PI, rho = Math.sin(a), side = Math.cos(a) >= 0 ? 1 : -1;
    const th = 0.5 * Math.sqrt(Math.max(0, 1 - rho * rho)) * (0.207 + 2.003 * rho * rho - 1.123 * rho ** 4);
    profile.push(new THREE.Vector2(Math.max(0.0005, rho), side * Math.max(th, 0.0001) * 0.9));
  }
  const cellGeo = new THREE.LatheGeometry(profile, phone ? 8 : 12);
  cellGeo.computeVertexNormals();
  const CELL = 0.16;
  const COUNT = phone ? 1300 : 3800;
  const tone = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) tone[i] = rnd();
  cellGeo.setAttribute("aTone", new THREE.InstancedBufferAttribute(tone, 1));
  const cellMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared, uDeep: { value: new THREE.Color() }, uLit: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() }, uLampColor: { value: new THREE.Color() } },
    vertexShader: `
      attribute float aTone; varying vec3 vN; varying vec3 vP; varying float vTone;
      void main() {
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vP = mv.xyz; vTone = aTone;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uDeep; uniform vec3 uLit; uniform vec3 uEdge; uniform vec3 uLampColor; uniform vec3 uKey;
      ${LAMP}
      varying vec3 vN; varying vec3 vP; varying float vTone;
      void main() {
        vec3 n = normalize(vN), v = normalize(-vP);
        if (dot(n, v) < 0.0) n = -n;
        float wrap = (dot(n, uKey) + 0.6) / 1.6;                      // light passes a little through the cell
        float spec = pow(max(dot(n, normalize(uKey + v)), 0.0), 28.0);
        float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.0);
        vec3 toLamp; float lamp = lampAt(vP, n, toLamp);
        lamp *= 0.55 + 0.45 * max(dot(n, toLamp), 0.0);
        vec3 col = mix(uDeep, uLit, clamp(wrap, 0.0, 1.0)) * (0.9 + 0.2 * vTone) + uEdge * rim * 0.35 + vec3(0.18) * spec + uLampColor * lamp * 0.3;
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.DoubleSide,
  });
  const cells = new THREE.InstancedMesh(cellGeo, cellMaterial, COUNT);
  cells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cells.frustumCulled = false;
  spin.add(cells);

  // Flow: Murray's law means the flow in a vessel goes as r³, so the mean speed goes as r. In each vessel
  // the profile is parabolic (Poiseuille): fastest in the middle, slow near the wall, where cells tumble.
  const vol = branches.map((b) => b.rad[0] * b.rad[0] * b.len), volSum = vol.reduce((a, b) => a + b, 0);
  const pickByVolume = () => { let x = rnd() * volSum, i = 0; while (x > vol[i] && i < vol.length - 1) x -= vol[i++]; return i; };
  const idOf = new Map(branches.map((b, i) => [b, i]));
  const kidOdds = branches.map((b) => { const w = b.kids.map((k) => k.r0 ** 3), s = w.reduce((a, c) => a + c, 0); return w.map((x) => x / s); });
  const blood = [], tilt = new THREE.Euler();
  // A cell that reaches a branch end starts again at the root in the same object, so the flow makes no garbage
  // to collect (collections show as small stutters).
  const seat = (c, b, s) => {
    c.b = b; c.s = s; c.k = 0; c.rho = Math.sqrt(rnd()) * 0.9; c.phi = rnd() * Math.PI * 2; c.roll = rnd() * 6.3;
    c.q0.setFromEuler(tilt.set(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3)); c.size = CELL * (0.9 + 0.2 * rnd());
    return c;
  };
  const newCell = (b, s) => seat({ q0: new THREE.Quaternion() }, b, s);
  for (let i = 0; i < COUNT; i++) { const b = pickByVolume(); blood.push(newCell(b, rnd() * branches[b].len)); }

  /* ---------- Depth of field, as through a microscope ---------- */

  // The scene is drawn sharp into \`target\`. The blur is gathered at half resolution into \`half\` (a quarter of the
  // pixels, and blurred parts lose nothing by it), then one full-resolution pass blends the two per pixel.
  const target = new THREE.WebGLRenderTarget(1, 1, { samples: phone ? 0 : 2, depthTexture: new THREE.DepthTexture(1, 1) });
  const half = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  // Below the landing page the whole tree is out of focus behind the cards, as if the microscope had moved on to
  // the slides above it (\`haze\`, 0 to 1 while the Projects card rises). Fully hazy, the scene is drawn at half
  // size without the depth of field into \`low\`; a Gaussian blur, split into a horizontal and a vertical pass
  // at quarter size (\`fogA\`, \`fogB\`), softens it about as much as the cards' frosted glass did, and the cards
  // then need no CSS blur of their own (which the browser redid over the whole window every frame).
  const low = new THREE.WebGLRenderTarget(1, 1);
  const fogA = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }), fogB = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const TAPS = phone ? 10 : 16;
  const DOF = `
      uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uTexel; uniform float uMax; uniform float uFocus; uniform float uBand; uniform float uRange;
      uniform vec2 uSee; uniform float uSeeR; uniform float uSeeOn;
      varying vec2 vUv;
      float zAt(vec2 uv) { float d = texture2D(tDepth, uv).x; return 0.5 * 12.0 / (12.0 - d * 11.5); }
      // How blurred a point is, in full-resolution pixels. Around the cursor the blur gives way, so whatever it
      // points at is as clear as the vessel in focus.
      float blurAt(float z, vec2 uv) {
        vec2 d = (uv - uSee) / uTexel;
        return uMax * smoothstep(0.0, 1.0, (abs(z - uFocus) - uBand) / uRange) * (1.0 - uSeeOn * exp(-dot(d, d) / (uSeeR * uSeeR)));
      }`;
  const dofUniforms = { tColor: { value: target.texture }, tDepth: { value: target.depthTexture }, uTexel: { value: new THREE.Vector2() }, uMax: { value: 8 }, uFocus: { value: 3.2 }, uBand: { value: 0.1 }, uRange: { value: 0.6 }, uSee: { value: new THREE.Vector2(9, 9) }, uSeeR: { value: 160 }, uSeeOn: { value: 0 }, uTopA: { value: 40 }, uTopB: { value: 140 } };
  // The vessels fade out under the menu: transparent down to 40 px, fully there from 140 px (a CSS mask did this
  // before, at the cost of an extra pass over the whole window every frame).
  const TOP = `
      uniform float uTopA; uniform float uTopB;
      float topFade(vec2 uv) { return clamp(((1.0 - uv.y) / uTexel.y - uTopA) / (uTopB - uTopA), 0.0, 1.0); }`;
  const quadVertex = `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const gather = new THREE.ShaderMaterial({
    uniforms: dofUniforms, vertexShader: quadVertex,
    fragmentShader: DOF + `
      void main() {
        vec4 acc = texture2D(tColor, vUv);
        float z = zAt(vUv), own = blurAt(z, vUv), sum = 1.0;
        for (int i = 0; i < ${TAPS}; i++) {
          float f = (float(i) + 0.5) / float(${TAPS}), r = uMax * sqrt(f), a = float(i) * 2.39996;
          vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
          float zs = zAt(uv), b = blurAt(zs, uv);
          float w = smoothstep(r - 1.0, r, b);                // a sample spreads only as far as its own blur reaches
          if (zs > z + 0.02) w *= clamp(own / r, 0.0, 1.0);    // and never over something sharp in front of it
          acc += texture2D(tColor, uv) * w; sum += w;
        }
        gl_FragColor = acc / sum;
      }`,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const post = new THREE.ShaderMaterial({
    uniforms: Object.assign({ tHalf: { value: half.texture }, tFog: { value: fogB.texture }, uHaze: { value: 0 }, uDim: { value: 1 } }, dofUniforms), vertexShader: quadVertex,
    fragmentShader: DOF + TOP + `
      uniform sampler2D tHalf; uniform sampler2D tFog; uniform float uHaze; uniform float uDim;
      void main() {
        float z = zAt(vUv), t = smoothstep(0.5, 2.0, blurAt(z, vUv));
        // A blurred vessel in front also spreads over sharp ones behind it: look for one within reach.
        for (int i = 0; i < 8; i++) {
          float r = uMax * (i < 4 ? 0.45 : 0.9), a = float(i) * 1.5708 + (i < 4 ? 0.0 : 0.7854);
          vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
          float zs = zAt(uv);
          if (zs < z - 0.02) t = max(t, smoothstep(r - 1.0, r + 1.0, blurAt(zs, uv)));
        }
        vec4 col = mix(texture2D(tColor, vUv), texture2D(tHalf, vUv), t);
        gl_FragColor = mix(col, texture2D(tFog, vUv), uHaze) * uDim * topFade(vUv);
      }`,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const copy = new THREE.ShaderMaterial({
    uniforms: Object.assign({ tFog: { value: fogB.texture } }, dofUniforms), vertexShader: quadVertex,
    fragmentShader: `uniform sampler2D tFog; uniform vec2 uTexel; varying vec2 vUv;` + TOP + `
      void main() { gl_FragColor = texture2D(tFog, vUv) * topFade(vUv); }`,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  // One direction of a Gaussian blur, written at quarter size: sampling the half-size source between its pixels
  // averages four of them at once.
  const blur = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uStep: { value: new THREE.Vector2() }, uSigma: { value: 3 } }, vertexShader: quadVertex,
    fragmentShader: `uniform sampler2D tSrc; uniform vec2 uStep; uniform float uSigma; varying vec2 vUv;
      void main() {
        vec4 acc = vec4(0.0); float sum = 0.0;
        for (int i = -8; i <= 8; i++) {
          float w = exp(-float(i * i) / (2.0 * uSigma * uSigma));
          acc += texture2D(tSrc, vUv + uStep * float(i)) * w; sum += w;
        }
        gl_FragColor = acc / sum;
      }`,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const postScene = new THREE.Scene(), postCamera = new THREE.Camera();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post);
  quad.frustumCulled = false;
  postScene.add(quad);

  /* ---------- Colours per theme ---------- */

  const PALETTES = {
    dark: { rim: 0xf3d2d6, plasma: 0x2a0a0e, front: 0xff6b3d, lamp: 0xffd9c2, alpha: 0.85, spec: 1, deep: 0x4a0710, lit: 0xc9283a, edge: 0xff7a6a },
    light: { rim: 0x9a2c3c, plasma: 0xf1c9c4, front: 0xc2410c, lamp: 0xffe2cf, alpha: 0.75, spec: 0.7, deep: 0x6c0a17, lit: 0xd23a46, edge: 0xff9a8a },
  };
  function theme() {
    const p = PALETTES[root.dataset.theme === "light" ? "light" : "dark"];
    wall.uniforms.uRim.value.set(p.rim);
    wall.uniforms.uPlasma.value.set(p.plasma);
    wall.uniforms.uFront.value.set(p.front);
    wall.uniforms.uLampColor.value.set(p.lamp);
    wall.uniforms.uAlpha.value = p.alpha;
    wall.uniforms.uSpec.value = p.spec;
    cellMaterial.uniforms.uDeep.value.set(p.deep);
    cellMaterial.uniforms.uLit.value.set(p.lit);
    cellMaterial.uniforms.uEdge.value.set(p.edge);
    cellMaterial.uniforms.uLampColor.value.set(p.lamp);
  }
  theme();
  new MutationObserver(theme).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  /* ---------- Size and place: right of the text on wide screens, behind it on phones ---------- */

  let px = 1, baseY = 0, rise = 0;
  const visH = 2 * 3.2 * Math.tan((35 * Math.PI) / 360);
  function fit() {
    const w = canvas.clientWidth, h = canvas.clientHeight; // the window: the vessels are the page's background
    if (!w || !h) return;
    px = Math.min(1.25, window.devicePixelRatio || 1);
    renderer.setPixelRatio(px);
    renderer.setSize(w, h, false);
    const bw = Math.round(w * px), bh = Math.round(h * px);
    target.setSize(bw, bh);
    half.setSize(Math.ceil(bw / 2), Math.ceil(bh / 2));
    low.setSize(Math.ceil(bw / 2), Math.ceil(bh / 2));
    fogA.setSize(Math.ceil(bw / 4), Math.ceil(bh / 4));
    fogB.setSize(Math.ceil(bw / 4), Math.ceil(bh / 4));
    blur.uniforms.uSigma.value = Math.min(3.2, (10 * px) / 4); // 10 CSS px, like the frosted glass, in quarter-size pixels
    post.uniforms.uTopA.value = 40 * px;
    post.uniforms.uTopB.value = 140 * px;
    post.uniforms.uTexel.value.set(1 / bw, 1 / bh);
    post.uniforms.uSeeR.value = 160 * px;
    post.uniforms.uMax.value = (phone ? 4 : 6) * px;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const visW = visH * camera.aspect, narrow = w < 900;
    // Closer than the whole tree, as under a microscope: the root starts below the bottom edge and the crown
    // runs off the top. The trunk stands right of the text, further right as the screen narrows; on phones
    // the vessel runs behind the text, dimmed.
    const crownW = box.max.x - box.min.x, top = box.max.y + 1;
    const tall = (0.95 * visH) / top;
    const fitW = visW / crownW; // the size at which the crown spans the width
    // Narrow screens: the crown spans a bit more than the width (on tall phones up to 1.8 times, filling more of
    // the height), so the tree never shrinks to a small dark shape in a corner.
    const s = narrow ? Math.max(1.35 * fitW, Math.min(1.15 * tall, 1.8 * fitW)) : 1.5 * Math.min(tall, 0.6 * fitW);
    place.scale.setScalar(s);
    const trunk = narrow ? 0.72 : 0.7 + 0.12 * (1 - Math.min(1, (w - 900) / 600));
    place.position.set((trunk - 0.5) * visW, 1 - visH / 2 + 1 * s, 0);
    baseY = place.position.y;
    rise = Math.max(0, baseY + box.max.y * s - (1 + visH / 2)); // how far the crown runs off the top
    post.uniforms.uDim.value = 1;
    // Focus on the middle of the tree; what lies in front of it or behind it blurs.
    post.uniforms.uBand.value = 0.06 * crownW * s;
    post.uniforms.uRange.value = 0.5 * crownW * s;
  }
  fit();
  new ResizeObserver(fit).observe(canvas);

  /* ---------- Cursor, presses and the heartbeat (same rhythm as the 2D version) ---------- */

  let pointer = null, look = null, kind = ""; // pointer lights and focuses the vessels; look only tilts the tree
  const hover = { x: 9, y: 9, f: 0 }, aim = { x: 0, y: 0 };
  const locate = (e) => {
    const b = canvas.getBoundingClientRect();
    return { x: ((e.clientX - b.left) / b.width) * 2 - 1, y: 1 - ((e.clientY - b.top) / b.height) * 2 };
  };
  let beatClock = 0;
  const presses = []; // when each recent press happened, on beatClock
  const sCurve = (f) => (f <= 0 ? 0 : f >= 1 ? 1 : f * f * (3 - 2 * f));
  // A press is a beat of its own: its wave runs up the tree about three times faster than a natural one,
  // peaks after 0.1 s and adds on top of whatever the heart is doing, so it always shows at once.
  function heartAt(t, dist) {
    const delay = shared.uDelay.value, ph = ((((t - dist * delay) % 1.5) + 1.5) % 1.5);
    const h = ph < 0.6 ? Math.sin((Math.PI * ph) / 0.6) ** 4 : 0;
    let p = 0;
    for (const at of presses) {
      const a = t - dist * delay * 0.3 - at;
      if (a >= 0 && a < 0.6) p = Math.max(p, a < 0.1 ? sCurve(a / 0.1) : 1 - sCurve((a - 0.1) / 0.5));
    }
    return Math.min(1.7, h + 1.1 * p);
  }
  const beat = (e) => {
    if (e.button !== 0 || e.target.closest("a, button")) return;
    presses.push(beatClock);
    if (presses.length > 4) presses.shift();
    presses.forEach((p, i) => (shared.uPress.value[i] = p));
  };
  // The vessels answer the cursor wherever they show: on the landing page and in the gaps between the cards.
  // Over a card the tree still turns with the cursor, but the light and the focus, hidden by the card, rest.
  const onCard = (e) => e.target.closest && e.target.closest(CARDS);

  // Dragging turns the tree in 3D: sideways all the way round its trunk, up and down a little (it eases back
  // to level when let go, since a steep tilt swings the crown out of view). A flick keeps it turning for a
  // moment. It starts anywhere the vessels show, but not on the hero text, so text can still be selected; on
  // touch screens only sideways swipes in the hero turn it, so vertical swipes still scroll the page.
  const drag = { id: null, x: 0, y: 0, t: 0, yaw: 0, pitch: 0, v: 0, shownYaw: 0, shownPitch: 0 };
  const PER_PX = 0.006; // radians of turn per pixel dragged
  const canDrag = (e) => e.button === 0 && !onCard(e) && !e.target.closest("a, button, .hero__content");
  hero.style.touchAction = "pan-y";
  const setGrip = (v) => { if (root.dataset.vessel !== v) { if (v) root.dataset.vessel = v; else delete root.dataset.vessel; } };
  window.addEventListener("pointerdown", (e) => {
    if (!canDrag(e) || (e.pointerType === "touch" && !e.target.closest(".hero"))) return;
    if (e.pointerType !== "touch") e.preventDefault(); // no text selection while turning
    Object.assign(drag, { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, v: 0 });
    setGrip("grabbing");
  });
  window.addEventListener("pointermove", (e) => {
    if (e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.pointerType === "touch" ? 0 : e.clientY - drag.y, dt = Math.max(1, e.timeStamp - drag.t) / 1000;
    drag.yaw += dx * PER_PX;
    drag.pitch = Math.max(-0.3, Math.min(0.3, drag.pitch + dy * PER_PX * 0.6));
    drag.v += ((dx * PER_PX) / dt - drag.v) * Math.min(1, dt / 0.05); // recent speed, for the flick
    Object.assign(drag, { x: e.clientX, y: e.clientY, t: e.timeStamp });
  });
  const letGo = (e) => {
    if (e.pointerId !== drag.id) return;
    drag.id = null;
    if (e.timeStamp - drag.t > 80) drag.v = 0; // held still before letting go: no flick
    setGrip("");
  };
  window.addEventListener("pointerup", letGo);
  window.addEventListener("pointercancel", letGo);

  window.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    look = locate(e);
    pointer = onCard(e) ? null : look;
  });
  document.documentElement.addEventListener("pointerleave", () => { pointer = look = null; });
  window.addEventListener("pointerdown", (e) => { kind = e.pointerType; if (kind !== "touch" && !onCard(e)) beat(e); });
  window.addEventListener("click", (e) => { if (kind === "touch" && !onCard(e)) beat(e); }); // Safari's click has no pointerType

  /* ---------- Launch and loop ---------- */

  // The cards' places on the page are measured only when something changes size, so each frame needs nothing
  // but the scroll position (reading the layout while scrolling can make the browser lay the page out twice).
  const CARDS = "main .section, .footer__inner";
  let haze = 0, spans = [], pageH = 1;
  const cardEls = [...document.querySelectorAll(CARDS)];
  function measure() {
    const y = window.scrollY;
    spans = cardEls.map((el) => { const r = el.getBoundingClientRect(); return [r.top + y, r.bottom + y]; });
    pageH = document.documentElement.scrollHeight;
  }
  // How far the tree has gone out of focus: none on the landing page, fully once the Projects card has risen to
  // near the top of the window.
  function hazeNow() {
    const vh = window.innerHeight, top = spans.length ? spans[0][0] - window.scrollY : vh;
    const f = Math.max(0, Math.min(1, (vh - top) / Math.max(1, vh - 80)));
    haze = f * f * (3 - 2 * f);
  }
  measure();
  window.addEventListener("resize", measure);
  window.addEventListener("load", measure);
  const sizes = new ResizeObserver(measure);
  [document.body, hero, ...cardEls].forEach((el) => sizes.observe(el));
  let visible = true, last = 0, hurry = false, clock = window.scrollY > 80 ? 3 : 0; // already scrolled: skip the launch
  window.addEventListener("scroll", () => { if (clock < 3 && window.scrollY > 40) hurry = true; }, { passive: true });
  const ease = (f) => 1 - Math.pow(1 - Math.max(0, Math.min(1, f)), 3);
  // Scrolling moves through the tree: over the length of the page it sinks until the crown's top reaches the
  // top of the window, and turns about 40° around its trunk. Both are real 3D movements, so near branches
  // slide past far ones. The value follows the scroll through a short lag, like a camera on a dolly.
  const pageAt = () => Math.max(0, Math.min(1, window.scrollY / Math.max(1, pageH - window.innerHeight)));
  let travel = pageAt();
  const turn = { x: 0, y: 0 }; // the turn from the launch, the cursor and the scroll; a drag adds to it
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qt = new THREE.Quaternion(), at = V3(), radial = V3(), axis = V3(), scale = V3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const SPEED = 3;
  for (const b of branches) b.flow = SPEED * Math.pow(b.rad[0], 0.8); // mean speed in each vessel, worked out once
  const FOCUS = 3.2, focus = { z: FOCUS, v: 0, target: FOCUS, on: 0, see: 0 }, mv = new THREE.Matrix4(), lens = 1 / Math.tan((35 * Math.PI) / 360);
  const ZONE = 12; // px: the autofocus zone around the cursor, like a camera's
  // Where to focus for a cursor at (x, y): the depth of the vessels right around it, averaged over a small
  // soft zone, so where branches cross it slides instead of jumping. The vessel in front under the cursor (or,
  // between vessels, the nearest one) counts most, since it is the one seen. Away from the vessels it returns to normal.
  const hits = [];
  function focusAt(x, y, grown) {
    mv.multiplyMatrices(camera.matrixWorldInverse, spin.matrixWorld);
    const e = mv.elements, half = canvas.clientHeight / 2, k = lens * half, size = place.scale.x * spin.scale.x;
    const cx = (x * half * camera.aspect), cy = y * half, s2 = 2 * ZONE * ZONE;
    let near = Infinity, under = Infinity, gap = Infinity; // nearest vessel in the zone and right under the cursor; distance to the closest
    hits.length = 0;
    for (const b of branches) {
      if (b.dist > grown) continue;
      let ax = 0, ay = 0, az = 0, ar = 0;
      for (let i = 0; i <= b.n; i++) {
        const p = b.pts[i];
        const z = -(e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]);
        const sx = (k * (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12])) / z, sy = (k * (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13])) / z;
        const sr = (k * b.rad[i] * size) / z;
        if (i > 0) {
          const dx = sx - ax, dy = sy - ay, l2 = dx * dx + dy * dy;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2)) : 0;
          const edge = Math.max(0, Math.hypot(cx - ax - dx * t, cy - ay - dy * t) - (ar + sr) / 2);
          if (edge < 3 * ZONE) {
            const zt = az + (z - az) * t;
            hits.push(Math.exp(-(edge * edge) / s2) * Math.min(Math.sqrt(l2), 2 * ZONE), zt);
            if (edge < ZONE && zt < near) near = zt;
            if (edge < 5 && zt < under) under = zt;
            if (edge < gap) gap = edge;
          }
        }
        ax = sx; ay = sy; az = z; ar = sr;
      }
    }
    if (under < Infinity) near = under;
    let wz = 0, w = 0;
    for (let i = 0; i < hits.length; i += 2) {
      const wi = hits[i] * (near < Infinity ? Math.exp(-Math.abs(hits[i + 1] - near) / 0.06) : 1);
      wz += wi * hits[i + 1]; w += wi;
    }
    // On a vessel the focus goes to it; moving off, it eases back to normal over the next 20 px or so.
    focus.on = 1 - Math.min(1, Math.max(0, (gap - 4) / 20));
    return w > 0 ? FOCUS + (wz / w - FOCUS) * focus.on : FOCUS;
  }

  let due = 0; // when the next frame is due, in ms
  function frame(now) {
    if (stopped) return;
    requestAnimationFrame(frame);
    if (!visible || document.hidden) { last = 0; due = 0; return; }
    // At most 60 frames a second, by the clock, so 120 Hz screens do not draw twice as often.
    const gap = 1000 / 60;
    if (now < due - 1) return;
    due = now - due > gap ? now + gap : due + gap;
    hazeNow();
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    clock += dt * (hurry ? 4 : 1);
    beatClock += dt;
    const T = clock;

    // Launch: the blood front fills the tree from its root while it turns into view.
    const grown = reach * ease((T - 0.15) / 2.1) + (T > 2.3 ? 1 : 0);
    shared.uGrow.value = grown;
    const settle = ease(T / 2.4);
    if (drag.id !== null) {} // while dragging, the drag alone turns the tree
    else if (look) { aim.x = look.x; aim.y = look.y; } else { aim.x *= 0.98; aim.y *= 0.98; }
    const k = 1 - Math.exp(-dt / 0.6);
    travel += (pageAt() - travel) * (1 - Math.exp(-dt / 0.35));
    const glide = travel * travel * (3 - 2 * travel); // eased at both ends of the page
    place.position.y = baseY - rise * glide;
    const targetY = -1.3 * (1 - settle) + 0.26 * aim.x * settle + 0.05 * Math.sin(T * 0.25) + 0.7 * glide;
    const targetX = -0.13 * aim.y * settle; // about ±7° up and down
    turn.y += (targetY - turn.y) * (T < 2.4 ? 1 : k);
    turn.x += (targetX - turn.x) * (T < 2.4 ? 1 : k);
    if (drag.id === null) {
      drag.yaw += drag.v * dt; // a flick coasts and slows down
      drag.v *= Math.exp(-dt / 0.45);
      drag.pitch *= Math.exp(-dt / 0.9); // and the tilt levels out again
    }
    const smooth = 1 - Math.exp(-dt / 0.06); // just enough lag to smooth the pointer's steps
    drag.shownYaw += (drag.yaw - drag.shownYaw) * smooth;
    drag.shownPitch += (drag.pitch - drag.shownPitch) * smooth;
    spin.rotation.y = turn.y + drag.shownYaw;
    spin.rotation.x = turn.x + drag.shownPitch;
    spin.scale.setScalar(0.9 + 0.1 * settle);

    // Cursor light, eased like the 2D one; it sits just in front of the vessel, under the pointer.
    if (pointer) {
      const follow = hover.f < 0.02 ? 1 : 1 - Math.exp(-dt / 0.14);
      hover.x += (pointer.x - hover.x) * follow;
      hover.y += (pointer.y - hover.y) * follow;
    }
    hover.f += ((pointer ? 1 : 0) - hover.f) * (1 - Math.exp(-dt / 0.28));
    const tanH = Math.tan((35 * Math.PI) / 360), dz = 3.1;
    shared.uLamp.value.set(hover.x * tanH * camera.aspect * dz, hover.y * tanH * dz, -dz);
    shared.uHover.value = hover.f;
    post.uniforms.uSee.value.set(hover.x * 0.5 + 0.5, hover.y * 0.5 + 0.5);
    post.uniforms.uSeeOn.value = hover.f * focus.see;
    shared.uBeat.value = beatClock;

    // Focus: rack to the vessels around the cursor; with no cursor it drifts back to the middle of the tree.
    // A critically damped spring moves the focus, so it eases in and out like a lens motor and never snaps.
    place.updateMatrixWorld(); // place moves with the scroll, spin with the cursor
    // In the haze below the landing page there is nothing to focus on, so the search is skipped.
    if (pointer && haze < 0.5) focus.target = focusAt(pointer.x, pointer.y, grown); else { focus.target = FOCUS; focus.on = 0; }
    focus.see += (focus.on - focus.see) * (1 - Math.exp(-dt / 0.25));
    if (drag.id === null) setGrip(pointer && focus.on > 0.5 ? "grab" : ""); // the cursor offers a grip on a vessel
    const w0 = 10;
    focus.v += (w0 * w0 * (focus.target - focus.z) - 2 * w0 * focus.v) * dt;
    focus.z += focus.v * dt;
    post.uniforms.uFocus.value = focus.z;

    // Blood: move every cell along its vessel and turn it with the shear.
    for (let i = 0; i < COUNT; i++) {
      const c = blood[i];
      let b = branches[c.b];
      const r = b.rad[0], surge = 0.45 + 1.15 * heartAt(beatClock, b.dist + c.s);
      const v = b.flow * (1 - 0.85 * c.rho * c.rho) * surge;
      c.s += v * dt;
      c.roll += Math.min(5, (b.flow * 1.7 * c.rho) / r) * surge * dt;
      if (c.s >= b.len) {
        if (b.leaf) seat(c, 0, 0);
        else {
          let x = rnd(), j = 0;
          const odds = kidOdds[c.b];
          while (x > odds[j] && j < odds.length - 1) x -= odds[j++];
          c.s -= b.len; c.b = idOf.get(b.kids[j]); c.k = 0;
        }
        b = branches[c.b];
      }
      if (b.dist + c.s > grown - 0.6) { cells.setMatrixAt(i, zero); continue; } // not reached by the blood front yet
      while (c.k < b.n - 1 && b.cum[c.k + 1] < c.s) c.k++;
      const j = c.k, f = Math.max(0, Math.min(1, (c.s - b.cum[j]) / (b.cum[j + 1] - b.cum[j])));
      const rr = b.rad[j] + (b.rad[j + 1] - b.rad[j]) * f;
      const room = Math.max(0, rr - c.size * 0.9) * c.rho, cp = Math.cos(c.phi), sp = Math.sin(c.phi);
      radial.copy(b.nrm[j]).multiplyScalar(cp).addScaledVector(b.bin[j], sp);
      at.copy(b.pts[j]).lerp(b.pts[j + 1], f).addScaledVector(radial, room);
      axis.crossVectors(b.tan[j], radial).normalize();
      qt.setFromAxisAngle(axis, c.roll);
      q.multiplyQuaternions(qt, c.q0);
      const end = b.leaf ? Math.max(0, Math.min(1, (b.len - c.s) / (0.3 * b.len))) : 1; // cells leave the fading tips
      scale.setScalar(c.size * Math.min(1, end * 1.5));
      m.compose(at, q, scale);
      cells.setMatrixAt(i, m);
    }
    cells.instanceMatrix.needsUpdate = true;

    const pass = (material, out) => { quad.material = material; renderer.setRenderTarget(out); renderer.render(postScene, postCamera); };
    const fog = (src) => {
      blur.uniforms.tSrc.value = src.texture;
      blur.uniforms.uStep.value.set(1 / fogA.width, 0);
      pass(blur, fogA);
      blur.uniforms.tSrc.value = fogA.texture;
      blur.uniforms.uStep.value.set(0, 1 / fogB.height);
      pass(blur, fogB);
    };
    if (haze > 0.999) { // fully out of focus: a small sharp image, blurred
      renderer.setRenderTarget(low);
      renderer.clear();
      renderer.render(scene, camera);
      fog(low);
      quad.material = copy;
    } else { // the landing page: depth of field, fading into the haze as the Projects card rises
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      pass(gather, half);
      if (haze > 0.001) fog(half);
      post.uniforms.uHaze.value = haze;
      quad.material = post;
    }
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCamera);

    if (!window.hero3d) { // first frame drawn: from now on this is the hero
      window.hero3d = true;
      root.classList.add("has-3d");
    }
  }
  requestAnimationFrame(frame);
}
