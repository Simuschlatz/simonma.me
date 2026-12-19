// simonma.me
// 1. Rotating greeting (EN, ZH, DE, FR).
// 2. Hero background: a seeded, procedurally grown artery tree with pulsing
//    blood-flow particles. Pure canvas 2D, no dependencies.

(function () {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ------------------------------------------------------------------ */
  /* Greeting                                                             */
  /* ------------------------------------------------------------------ */

  // The line break after the comma keeps every language on two lines.
  const GREETINGS = [
    { word: "Hi", rest: ",\nI'm Simon.", lang: "en" },
    { word: "你好", rest: "，\n我是 Simon。", lang: "zh" },
    { word: "Hallo", rest: ",\nich bin Simon.", lang: "de" },
    { word: "Salut", rest: ",\nje suis Simon.", lang: "fr" },
  ];

  function startGreeting() {
    let el = document.getElementById("greeting");
    if (!el) return;
    const title = el.parentNode;
    let i = 0;

    const show = (node, g) => {
      node.querySelector(".greeting__word").textContent = g.word;
      node.querySelector(".greeting__rest").textContent = g.rest;
      node.lang = g.lang;
    };

    setInterval(() => {
      if (document.hidden) return;
      i = (i + 1) % GREETINGS.length;
      if (reduceMotion) { show(el, GREETINGS[i]); return; }
      // Two faces of a drum: the old greeting rolls down and away, the new one rolls in from above.
      title.querySelectorAll(".greeting.is-out").forEach((n) => n.remove());
      const next = el.cloneNode(true), old = el;
      show(next, GREETINGS[i]);
      next.classList.add("is-in");
      old.removeAttribute("id");
      old.classList.remove("is-in");
      old.classList.add("is-out");
      old.addEventListener("animationend", () => old.remove());
      title.appendChild(next);
      el = next;
    }, reduceMotion ? 4000 : 2600);
  }

  /* ------------------------------------------------------------------ */
  /* Artery flow                                                          */
  /* ------------------------------------------------------------------ */

  // Small deterministic PRNG so the tree looks the same on every visit.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Piecewise-linear colour ramp -> 256-entry RGB lookup table.
  function makeLUT(stops) {
    const lut = new Uint8ClampedArray(768);
    for (let i = 0; i < 256; i++) {
      const v = i / 255;
      let k = 0;
      while (k < stops.length - 2 && v > stops[k + 1][0]) k++;
      const a = stops[k], b = stops[k + 1];
      const f = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0])));
      for (let c = 0; c < 3; c++) lut[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * f;
    }
    return lut;
  }

  // Particle colour by vessel width: thin = magenta, thick/fast = near white.
  const FLOW_LUT = makeLUT([[0, 120, 20, 110], [0.3, 215, 30, 70], [0.55, 255, 90, 45], [0.8, 255, 180, 80], [1, 255, 245, 225]]);
  const FLOW_COLORS = Array.from({ length: 32 }, (_, i) => {
    const li = Math.round((i / 31) * 255) * 3;
    return `rgba(${FLOW_LUT[li]}, ${FLOW_LUT[li + 1]}, ${FLOW_LUT[li + 2]}, 0.9)`;
  });

  function startFlow() {
    const vessels = document.getElementById("vessels"); // static tree layer
    const flow = document.getElementById("flow");       // particle layer with fading trails
    if (!vessels || !flow) return;

    let paths = null, parts = [], w0 = 1, dpr = 1, v0 = 1, rnd = Math.random;
    let visible = true, last = 0, clock = 0;
    let tree = [], reach = 1;              // branches and longest root-to-tip distance
    let pointer = null, waves = [];        // cursor in canvas pixels; pulse fronts as distance from the roots
    let press = null;                      // last press: position and strength (1, fading to 0)

    function build(W, H) {
      rnd = mulberry32(11);
      const branches = [], leaves = [];
      w0 = Math.max(4, 8.5 * dpr * Math.min(1.4, H / (640 * dpr)));

      // Recursive branching: each segment is a slightly wobbling polyline;
      // children narrow (~Murray's law) and lean back toward "up".
      const grow = (x, y, ang, len, w, depth, chain, dist) => {
        const pts = [[x, y]];
        let cx = x, cy = y, a = ang;
        for (let q = 0; q < 6; q++) {
          a += (rnd() - 0.5) * 0.22;
          cx += (Math.cos(a) * len) / 6;
          cy += (Math.sin(a) * len) / 6;
          pts.push([cx, cy]);
        }
        const br = { pts, w, dist, seg: len / 6 }; // dist: path length from the root
        branches.push(br);
        const path = chain.concat([br]);
        if (depth >= 8 || len < 5 * dpr) { leaves.push(path); return; }
        const n = depth < 2 && rnd() < 0.35 ? 3 : 2;
        const spread = 0.26 + rnd() * 0.3;
        for (let c = 0; c < n; c++) {
          const off = n === 2 ? (c === 0 ? -1 : 1) : c - 1;
          let ca = a + off * spread * (0.6 + rnd() * 0.6);
          ca = ca * 0.9 + (-Math.PI / 2) * 0.1;
          ca = Math.max(-Math.PI + 0.2, Math.min(-0.2, ca));
          grow(cx, cy, ca, len * (0.7 + rnd() * 0.14), w * (0.7 + rnd() * 0.08), depth + 1, path, dist + len);
        }
      };

      // Roots sit behind the text on phones and slide to its right as the window widens (t: 0 to 1).
      // The gap is capped by tree size (H) as well as width, so the trees stay together at any shape.
      const t = Math.max(0, Math.min(1, (W / dpr - 700) / 600));
      const mix = (narrow, full) => narrow + (full - narrow) * t;
      const mid = mix(0.5, 0.74), gap = Math.min(mix(0.3, 0.41) * H, mix(0.34, 0.19) * W) / W;
      const roots = [[mid - gap, -1.85, 0.2], [mid, -1.62, 0.24], [mid + Math.min(0.18 * H, 0.27 * W) / W, -1.46, 0.21]];
      roots.forEach((r) => grow(W * r[0], H + 10 * dpr, r[1], H * r[2], w0, 0, [], 0));
      tree = branches;
      reach = Math.max(...branches.map((br) => br.dist + br.seg * 6));

      // Flatten every root-to-leaf path into arrays particles can walk along.
      paths = leaves.map((path) => {
        const xs = [], ys = [], ws = [], cum = [];
        let L = 0;
        path.forEach((br, bi) => {
          for (let q = bi === 0 ? 0 : 1; q < br.pts.length; q++) {
            const p = br.pts[q];
            if (xs.length) L += Math.hypot(p[0] - xs[xs.length - 1], p[1] - ys[ys.length - 1]);
            xs.push(p[0]); ys.push(p[1]); ws.push(br.w); cum.push(L);
          }
        });
        return { xs, ys, ws, cum, len: L };
      });
      v0 = 0.5 * H;

      // Static vessel layer, thinnest first so thick arteries sit on top.
      const ctx = vessels.getContext("2d");
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const sorted = branches.slice().sort((p, q) => p.w - q.w);
      const trace = (br) => {
        ctx.beginPath();
        ctx.moveTo(br.pts[0][0], br.pts[0][1]);
        for (let q = 1; q < br.pts.length; q++) ctx.lineTo(br.pts[q][0], br.pts[q][1]);
      };
      sorted.forEach((br) => {
        const r = br.w / w0;
        trace(br);
        ctx.shadowColor = "rgba(255, 40, 80, 0.45)";
        ctx.shadowBlur = r > 0.25 ? 10 * dpr : 0;
        ctx.strokeStyle = `rgba(${Math.round(110 + 60 * r)}, 16, ${Math.round(40 + 10 * r)}, ${(0.35 + 0.4 * r).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8 * dpr, br.w);
        ctx.stroke();
      });
      ctx.shadowBlur = 0;
      sorted.forEach((br) => {
        if (br.w / w0 < 0.2) return;
        trace(br);
        ctx.strokeStyle = "rgba(255, 140, 140, 0.16)";
        ctx.lineWidth = br.w * 0.32;
        ctx.stroke();
      });

      const count = Math.max(500, Math.min(1600, Math.round((W * H) / (dpr * dpr) / 650)));
      parts = [];
      for (let i = 0; i < count; i++) {
        const pi = Math.floor(rnd() * paths.length);
        parts.push({ p: pi, s: rnd() * paths[pi].len, k: 0, px: -1, py: -1 });
      }
      flow.getContext("2d").clearRect(0, 0, W, H);
    }

    function fit() {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const W = Math.round(flow.clientWidth * dpr), H = Math.round(flow.clientHeight * dpr);
      if (!W || !H) return false;
      if (flow.width === W && flow.height === H && paths) return false;
      vessels.width = flow.width = W;
      vessels.height = flow.height = H;
      build(W, H);
      return true;
    }

    const spot = (x, y, p, radius) => { // 1 at p, 0 outside the radius
      const f = 1 - Math.hypot(x - p.x, y - p.y) / radius;
      return f > 0 ? f * f * (3 - 2 * f) : 0;
    };
    const near = (x, y, H) => (pointer ? spot(x, y, pointer, 0.24 * H) : 0);
    const burst = (x, y, H) => (press ? press.f * spot(x, y, press, (0.5 - 0.2 * press.f) * H) : 0);
    const front = (d, H) => { // 1 on a pulse front, with a tail behind it
      let f = 0;
      for (const w of waves) {
        const lag = (w - d) / (0.16 * H);
        if (lag > -0.15 && lag < 1) f = Math.max(f, lag < 0 ? 1 + lag / 0.15 : 1 - lag);
      }
      return f;
    };
    const boost = (pt, H) => Math.max(near(pt.px, pt.py, H), 1.6 * burst(pt.px, pt.py, H), front(pt.s, H));

    // Light up vessels under the cursor and along a pulse. The trail fade turns this into a soft glow.
    function touch(ctx, H, dt) {
      waves = waves.map((w) => w + 2 * H * dt).filter((w) => w < reach + 0.2 * H);
      if (press && (press.f -= dt / 0.45) <= 0) press = null;
      if (!pointer && !press && !waves.length) return;
      for (const br of tree) {
        for (let q = 1; q < br.pts.length; q++) {
          const a = br.pts[q - 1], b = br.pts[q];
          const f = Math.max(0.2 * near(b[0], b[1], H), burst(b[0], b[1], H), front(br.dist + br.seg * q, H));
          if (f < 0.01) continue;
          ctx.strokeStyle = `rgba(255, 84, 52, ${(0.5 * f).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2 * dpr, br.w * 0.9);
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.stroke();
        }
      }
    }

    function step(dt) {
      const ctx = flow.getContext("2d"), W = flow.width, H = flow.height;
      // Fade the previous frame a little to leave short comet trails.
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      // Heartbeat: a sharp positive lobe ~1 Hz.
      const beat = Math.max(0, Math.sin(clock * 6.6));
      const pulse = 0.45 + 1.15 * beat ** 4;
      touch(ctx, H, dt);
      for (const pt of parts) {
        const P = paths[pt.p];
        const lift = pt.px >= 0 ? boost(pt, H) : 0;
        pt.s += v0 * (0.22 + 0.78 * (P.ws[pt.k] / w0)) * (pulse + 2.2 * lift) * dt; // faster in big vessels
        if (pt.s >= P.len) { // reached a capillary: respawn at a root
          pt.p = Math.floor(rnd() * paths.length);
          pt.s = 0; pt.k = 0; pt.px = -1;
          continue;
        }
        while (pt.k < P.cum.length - 2 && P.cum[pt.k + 1] < pt.s) pt.k++;
        const k = pt.k, seg = P.cum[k + 1] - P.cum[k];
        const f = seg > 0 ? (pt.s - P.cum[k]) / seg : 0;
        const x = P.xs[k] + (P.xs[k + 1] - P.xs[k]) * f;
        const y = P.ys[k] + (P.ys[k + 1] - P.ys[k]) * f;
        const w = P.ws[k];
        if (pt.px >= 0) {
          ctx.strokeStyle = FLOW_COLORS[Math.min(31, Math.floor((Math.pow(w / w0, 0.55) + 0.5 * lift) * 31.99))];
          ctx.lineWidth = Math.max(1.1 * dpr, w * 0.3);
          ctx.beginPath();
          ctx.moveTo(pt.px, pt.py);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        pt.px = x; pt.py = y;
      }
      ctx.globalCompositeOperation = "source-over";
    }

    // Hover speeds up and lights nearby vessels. A press flares the vessels under it at once and
    // sends a pulse up from the roots. Touch waits for the tap, so scrolling does not set it off.
    const hero = flow.parentNode;
    if (!reduceMotion) {
      const locate = (e) => {
        const b = flow.getBoundingClientRect();
        return { x: (e.clientX - b.left) * dpr, y: (e.clientY - b.top) * dpr };
      };
      const beat = (e) => {
        if (e.button !== 0 || e.target.closest("a, button")) return;
        press = Object.assign(locate(e), { f: 1 });
        waves = waves.slice(-3).concat(0.12 * flow.height); // start just above the fold, not below it
      };
      hero.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") pointer = locate(e); });
      hero.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch") beat(e); });
      hero.addEventListener("pointerleave", () => { pointer = null; });
      hero.addEventListener("click", (e) => { if (e.pointerType === "touch") beat(e); });
    }

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => { visible = entries[0].isIntersecting; }).observe(flow);
    }

    function loop(now) {
      requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      clock += dt;
      const rebuilt = fit();
      if (reduceMotion) {
        if (rebuilt) { step(0); step(0.02); } // one still frame of particles
        return;
      }
      if (visible && paths) step(dt);
    }
    requestAnimationFrame(loop);
  }

  startGreeting();
  startFlow();
})();
