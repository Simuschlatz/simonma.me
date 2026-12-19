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

  const GREETINGS = [
    { word: "Hi", rest: ", I'm Simon.", lang: "en" },
    { word: "你好", rest: "，我是 Simon。", lang: "zh" },
    { word: "Hallo", rest: ", ich bin Simon.", lang: "de" },
    { word: "Salut", rest: ", je suis Simon.", lang: "fr" },
  ];

  function startGreeting() {
    const el = document.getElementById("greeting");
    if (!el) return;
    const word = el.querySelector(".greeting__word");
    const rest = el.querySelector(".greeting__rest");
    let i = 0;

    const show = (g) => {
      word.textContent = g.word;
      rest.textContent = g.rest;
      el.lang = g.lang;
    };

    setInterval(() => {
      i = (i + 1) % GREETINGS.length;
      if (reduceMotion) { show(GREETINGS[i]); return; }
      el.classList.add("is-out");
      setTimeout(() => { show(GREETINGS[i]); el.classList.remove("is-out"); }, 320);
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

    function build(W, H) {
      rnd = mulberry32(11);
      const branches = [], leaves = [];
      w0 = Math.max(4, 8.5 * dpr * Math.min(1.4, H / (640 * dpr)));

      // Recursive branching: each segment is a slightly wobbling polyline;
      // children narrow (~Murray's law) and lean back toward "up".
      const grow = (x, y, ang, len, w, depth, chain) => {
        const pts = [[x, y]];
        let cx = x, cy = y, a = ang;
        for (let q = 0; q < 6; q++) {
          a += (rnd() - 0.5) * 0.22;
          cx += (Math.cos(a) * len) / 6;
          cy += (Math.sin(a) * len) / 6;
          pts.push([cx, cy]);
        }
        const br = { pts, w };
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
          grow(cx, cy, ca, len * (0.7 + rnd() * 0.14), w * (0.7 + rnd() * 0.08), depth + 1, path);
        }
      };

      // Roots sit right of the text on wide screens, spread out on phones.
      const wide = W / dpr > 900;
      const roots = wide
        ? [[0.55, -1.85, 0.2], [0.74, -1.62, 0.24], [0.93, -1.38, 0.21]]
        : [[0.18, -1.7, 0.2], [0.55, -1.57, 0.23], [0.92, -1.42, 0.2]];
      roots.forEach((r) => grow(W * r[0], H + 10 * dpr, r[1], H * r[2], w0, 0, []));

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
      for (const pt of parts) {
        const P = paths[pt.p];
        pt.s += v0 * (0.22 + 0.78 * (P.ws[pt.k] / w0)) * pulse * dt; // faster in big vessels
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
          ctx.strokeStyle = FLOW_COLORS[Math.min(31, Math.floor(Math.pow(w / w0, 0.55) * 31.99))];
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
