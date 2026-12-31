// simonma.me
// 1. Greeting that rolls once through four languages (EN, ZH, DE, FR) and back to English.
// 2. Hero background: a seeded, procedurally grown artery tree with pulsing
//    blood-flow particles. Pure canvas 2D, no dependencies.

(function () {
  "use strict";

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)"), reduceMotion = motion.matches;
  motion.addEventListener("change", () => location.reload()); // every animation reads the setting at the start

  /* ------------------------------------------------------------------ */
  /* Greeting                                                             */
  /* ------------------------------------------------------------------ */

  // The line break after the comma keeps every language on two lines.
  const GREETINGS = [
    { word: "Hi", rest: ",\nI’m Simon.", lang: "en" },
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

    // One round, then it rests on the English line, so nothing keeps moving beside the text. While it is out of
    // sight it waits.
    const turn = setInterval(() => {
      if (document.hidden || document.documentElement.classList.contains("hero-gone")) return;
      i = (i + 1) % GREETINGS.length;
      if (i === 0) clearInterval(turn);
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
    }, reduceMotion ? 4000 : 2000);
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

  const ramp = (stops, alpha) => {
    const lut = makeLUT(stops);
    return Array.from({ length: 32 }, (_, i) => {
      const li = Math.round((i / 31) * 255) * 3;
      return `rgba(${lut[li]}, ${lut[li + 1]}, ${lut[li + 2]}, ${alpha})`;
    });
  };

  // One palette per theme. Dark: glowing vessels, and particles that add light (thick and fast ones near
  // white). Light: deeper reds drawn normally, since added light would vanish on a light background.
  const PALETTES = {
    dark: {
      flow: ramp([[0, 120, 20, 110], [0.3, 215, 30, 70], [0.55, 255, 90, 45], [0.8, 255, 180, 80], [1, 255, 245, 225]], 0.9),
      blend: "lighter",
      vessel: (r) => `rgba(${Math.round(110 + 60 * r)}, 16, ${Math.round(40 + 10 * r)}, ${(0.35 + 0.4 * r).toFixed(3)})`,
      halo: "rgba(255, 40, 80, 0.45)",
      core: "rgba(255, 140, 140, 0.16)",
      glow: (f) => `rgba(255, ${Math.round(70 + 90 * f)}, ${Math.round(56 + 54 * f)}, ${(0.9 * f).toFixed(3)})`,
    },
    light: {
      flow: ramp([[0, 170, 50, 130], [0.3, 205, 35, 75], [0.55, 220, 70, 35], [0.8, 185, 35, 30], [1, 120, 10, 30]], 0.85),
      blend: "source-over",
      vessel: (r) => `rgba(${Math.round(215 - 45 * r)}, ${Math.round(60 - 35 * r)}, ${Math.round(85 - 30 * r)}, ${(0.3 + 0.4 * r).toFixed(3)})`,
      halo: "rgba(220, 40, 70, 0.18)",
      core: "rgba(255, 255, 255, 0.4)",
      glow: (f) => `rgba(${Math.round(235 - 25 * f)}, ${Math.round(80 - 30 * f)}, ${Math.round(40 - 10 * f)}, ${(0.75 * f).toFixed(3)})`,
    },
  };
  const themeNow = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

  function startFlow() {
    if (window.hero2d || window.hero3d) return;
    window.hero2d = true;
    const vessels = document.getElementById("vessels"); // static tree layer
    const flow = document.getElementById("flow");       // particle layer with fading trails
    if (!vessels || !flow) return;

    let paths = null, parts = [], w0 = 1, dpr = 1, v0 = 1, rnd = Math.random;
    let visible = true, last = 0, tree = [];
    let pal = PALETTES[themeNow()], stale = false; // colours; stale: redraw everything with new ones
    new MutationObserver(() => {
      if (pal !== PALETTES[themeNow()]) { pal = PALETTES[themeNow()]; stale = true; }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    // Light on the vessels, drawn fresh every frame on its own layer between tree and particles.
    const glow = document.createElement("canvas");
    glow.setAttribute("aria-hidden", "true");
    glow.className = flow.className;
    flow.parentNode.insertBefore(glow, flow);
    let pointer = null, lit = false;       // cursor in canvas pixels; whether the glow layer has anything on it
    const hover = { x: 0, y: 0, f: 0 };    // light that trails the cursor; f is its strength, 0 to 1
    let beats = [0];                       // age in seconds of each running heartbeat, newest last
    let presses = [];                      // age in seconds of each beat started by a press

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
        const br = { pts, w, seg: len / 6 };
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

      // Roots sit behind the text on phones and slide to its right as the window widens (t: 0 to 1).
      // The gap is capped by tree size (H) as well as width, so the trees stay together at any shape.
      const t = Math.max(0, Math.min(1, (W / dpr - 700) / 600));
      const mix = (narrow, full) => narrow + (full - narrow) * t;
      const mid = mix(0.5, 0.74), gap = Math.min(mix(0.3, 0.41) * H, mix(0.34, 0.19) * W) / W;
      const roots = [[mid - gap, -1.85, 0.2], [mid, -1.62, 0.24], [mid + Math.min(0.18 * H, 0.27 * W) / W, -1.46, 0.21]];
      roots.forEach((r) => grow(W * r[0], H + 10 * dpr, r[1], H * r[2], w0, 0, []));
      tree = branches;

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
        ctx.shadowColor = pal.halo;
        ctx.shadowBlur = r > 0.25 ? 10 * dpr : 0;
        ctx.strokeStyle = pal.vessel(r);
        ctx.lineWidth = Math.max(0.8 * dpr, br.w);
        ctx.stroke();
      });
      ctx.shadowBlur = 0;
      sorted.forEach((br) => {
        if (br.w / w0 < 0.2) return;
        trace(br);
        ctx.strokeStyle = pal.core;
        ctx.lineWidth = br.w * 0.32;
        ctx.stroke();
      });

      const count = Math.max(500, Math.min(1600, Math.round((W * H) / (dpr * dpr) / 650)));
      parts = [];
      for (let i = 0; i < count; i++) {
        const pi = Math.floor(rnd() * paths.length);
        parts.push({ p: pi, s: rnd() * paths[pi].len, k: 0, px: -1, py: -1, lift: 0 });
      }
      flow.getContext("2d").clearRect(0, 0, W, H);
    }

    function fit() {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const W = Math.round(flow.clientWidth * dpr), H = Math.round(flow.clientHeight * dpr);
      if (!W || !H) return false;
      if (!stale && flow.width === W && flow.height === H && paths) return false;
      stale = false;
      vessels.width = glow.width = flow.width = W;
      vessels.height = glow.height = flow.height = H;
      build(W, H);
      return true;
    }

    const smooth = (f) => (f <= 0 ? 0 : f >= 1 ? 1 : f * f * (3 - 2 * f));
    // Brightness of the cursor light at a point, 0 to 0.5.
    const light = (x, y, H) => 0.5 * hover.f * smooth(1 - Math.hypot(x - hover.x, y - hover.y) / (0.32 * H));

    // Strength of the heartbeat, 0 to 1. The heart beats twice in three seconds. A press adds a beat of the
    // same strength that peaks sooner (after 0.2 s, not 0.3 s) and then eases out more slowly. Both halves
    // are S-curves no steeper than a normal beat, so the flow never jolts. Overlapping beats take the
    // stronger one, so it never jumps either.
    const BEAT = { every: 1.5, lasts: 0.6, rise: 0.2, fall: 0.45 };
    const pressed = (age) => (age < BEAT.rise ? smooth(age / BEAT.rise) : 1 - smooth((age - BEAT.rise) / BEAT.fall));
    function heart(dt) {
      beats = beats.map((age) => age + dt);
      const newest = beats[beats.length - 1];
      if (newest >= BEAT.every) beats.push(newest - BEAT.every);
      beats = beats.filter((age, i) => age < BEAT.lasts || i === beats.length - 1);
      presses = presses.map((age) => age + dt).filter((age) => age < BEAT.rise + BEAT.fall);
      return Math.max(
        ...beats.map((age) => (age < BEAT.lasts ? Math.sin((Math.PI * age) / BEAT.lasts) ** 4 : 0)),
        ...presses.map(pressed),
      );
    }

    // Move the cursor light along and draw it. Nothing carries over from the last frame, so it never builds up.
    function shine(W, H, dt) {
      const ctx = glow.getContext("2d");
      if (pointer) {
        const follow = hover.f < 0.02 ? 1 : 1 - Math.exp(-dt / 0.14);
        hover.x += (pointer.x - hover.x) * follow;
        hover.y += (pointer.y - hover.y) * follow;
      }
      hover.f += ((pointer ? 1 : 0) - hover.f) * (1 - Math.exp(-dt / 0.28));
      if (lit) ctx.clearRect(0, 0, W, H);
      lit = hover.f > 0.01;
      if (!lit) return;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const tone = pal.glow;
      for (const br of tree) {
        const p = br.pts, size = (6 * br.seg) / H; // short twigs need fewer samples
        const f = (size < 0.025 ? [3] : size < 0.06 ? [0, 6] : [0, 2, 4, 6]).map((q) => light(p[q][0], p[q][1], H));
        const high = Math.max(...f), low = Math.min(...f);
        if (high < 0.012) continue;
        // One stroke per vessel, shaded along its length, so no joints show.
        let style = tone((high + low) / 2);
        if (high - low > 0.03) {
          style = ctx.createLinearGradient(p[0][0], p[0][1], p[6][0], p[6][1]);
          f.forEach((v, i) => style.addColorStop(i / (f.length - 1), tone(v)));
        }
        ctx.strokeStyle = style;
        ctx.beginPath();
        ctx.moveTo(p[0][0], p[0][1]);
        for (let q = 1; q < p.length; q++) ctx.lineTo(p[q][0], p[q][1]);
        if (br.w > 0.22 * w0) { // soft halo around the larger vessels
          ctx.globalAlpha = 0.16;
          ctx.lineWidth = br.w + 7 * dpr;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.lineWidth = Math.max(dpr, br.w * 0.8);
        ctx.stroke();
      }
    }

    function step(dt) {
      const ctx = flow.getContext("2d"), W = flow.width, H = flow.height;
      // Fade the previous frame a little to leave short comet trails.
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = `rgba(0, 0, 0, ${(1 - Math.pow(0.82, dt * 60)).toFixed(3)})`; // same trail at any refresh rate
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = pal.blend;
      ctx.lineCap = "round";
      const pulse = 0.45 + 1.15 * heart(dt);
      shine(W, H, dt);
      const settle = 1 - Math.exp(-dt / 0.3);
      for (const pt of parts) {
        const P = paths[pt.p];
        const target = lit && pt.px >= 0 ? light(pt.px, pt.py, H) : 0;
        pt.lift += (target - pt.lift) * settle; // blood speeds up and calms down gradually
        const lift = pt.lift;
        pt.s += v0 * (0.22 + 0.78 * (P.ws[pt.k] / w0)) * (pulse + 0.9 * lift) * dt; // faster in big vessels
        if (pt.s >= P.len) { // reached a capillary: respawn at a root
          pt.p = Math.floor(rnd() * paths.length);
          pt.s = 0; pt.k = 0; pt.px = -1; pt.lift = 0;
          continue;
        }
        while (pt.k < P.cum.length - 2 && P.cum[pt.k + 1] < pt.s) pt.k++;
        const k = pt.k, seg = P.cum[k + 1] - P.cum[k];
        const f = seg > 0 ? (pt.s - P.cum[k]) / seg : 0;
        const x = P.xs[k] + (P.xs[k + 1] - P.xs[k]) * f;
        const y = P.ys[k] + (P.ys[k + 1] - P.ys[k]) * f;
        const w = P.ws[k];
        if (pt.px >= 0) {
          ctx.strokeStyle = pal.flow[Math.min(31, Math.floor((Math.pow(w / w0, 0.55) + 0.5 * lift) * 31.99))];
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

    // Hover lights nearby vessels and speeds them up. A press makes the heart beat at once.
    // Touch waits for the tap, so scrolling does not set it off.
    const hero = flow.parentNode;
    if (!reduceMotion) {
      const locate = (e) => {
        const b = flow.getBoundingClientRect();
        return { x: (e.clientX - b.left) * dpr, y: (e.clientY - b.top) * dpr };
      };
      const beat = (e) => {
        if (e.button === 0 && !e.target.closest("a, button")) presses.push(0);
      };
      hero.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") pointer = locate(e); });
      let kind = ""; // Safari's click event does not say whether it came from a touch, so remember it
      hero.addEventListener("pointerdown", (e) => { kind = e.pointerType; if (kind !== "touch") beat(e); });
      hero.addEventListener("pointerleave", () => { pointer = null; });
      hero.addEventListener("click", (e) => { if (kind === "touch") beat(e); });
    }

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; }).observe(flow);
    }

    function loop(now) {
      requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      const rebuilt = fit();
      if (reduceMotion) {
        if (rebuilt) { step(0); step(0.02); } // one still frame of particles
        return;
      }
      if (visible && paths) step(dt);
    }
    requestAnimationFrame(loop);
  }

  // The fixed menu gets a soft backdrop once the page has scrolled, and marks the section being read:
  // the last one whose top has passed 40% of the window, or the contact section at the very bottom.
  // Everything that follows the scroll runs once per frame, in one go: first what reads the layout, then what
  // changes the page, so the browser never has to lay it out twice in a frame.
  const perFrame = [];
  let scrollQueued = false;
  window.addEventListener("scroll", () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => { scrollQueued = false; perFrame.forEach((f) => f()); });
  }, { passive: true });

  const header = document.querySelector(".site-header");
  const links = [...header.querySelectorAll(".nav a")];
  const sections = links.map((a) => document.querySelector(a.hash));
  let scrolled = null, current = null; // what the menu shows now; it is changed only when that changes
  function follow() {
    const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    const line = 0.4 * window.innerHeight;
    const now = atEnd ? links.length - 1 : sections.reduce((found, s, i) => (s.getBoundingClientRect().top <= line ? i : found), -1);
    if (scrolled !== window.scrollY > 24) header.classList.toggle("is-scrolled", (scrolled = window.scrollY > 24));
    if (current === now) return;
    current = now;
    links.forEach((a, i) => { if (i === now) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
  }
  perFrame.push(follow);

  // Back to the top. #top is the hero, which is sticky, so while it is pinned the browser finds it already in
  // view and the link would not scroll at all; it scrolls to the very top instead (smoothly, from the CSS).
  document.querySelectorAll('a[href="#top"]').forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0 });
  }));
  window.addEventListener("resize", follow);
  window.addEventListener("load", follow);
  follow();

  // --p runs from 0 on landing to 1 a window's height further down; the scroll cue fades with it. It is set on the
  // hero, the only part that uses it, since a change on <html> would restyle the whole page.
  if (!reduceMotion) {
    const heroEl = document.querySelector(".hero");
    let p = "";
    const track = () => {
      const next = Math.min(1, window.scrollY / window.innerHeight).toFixed(3);
      if (next === p) return;
      heroEl.style.setProperty("--p", (p = next));
      heroEl.classList.toggle("is-left", p >= 0.2); // the cue has faded out, so its line can stop
    };
    perFrame.push(track);
    track();

    // The hero recedes while the card rises over it: it is sticky (a script that held it in place lagged
    // a frame behind fast scrolls), and only its content shrinks to 0.94 and fades, scrubbed by the scroll, since a
    // transform on the hero itself would carry the fixed vessel canvases inside it along. Where the hero is taller
    // than the window (short phones), it first scrolls until its bottom, with the buttons, is in view. The card
    // itself scrolls normally.
    const root = document.documentElement, sheet = document.querySelector(".sheet");
    const heroInner = document.querySelector(".hero__inner"), hero = heroInner.parentNode;
    const docTop = (el) => { let y = 0; for (; el; el = el.offsetParent) y += el.offsetTop; return y; };
    root.classList.add("pin-hero");
    let heroFrom = 0, heroSpan = 1;
    const measure = () => {
      const vh = window.innerHeight, first = sheet.querySelector(".section");
      const land = parseFloat(getComputedStyle(root).scrollPaddingTop) + parseFloat(getComputedStyle(first).scrollMarginTop);
      const top = docTop(sheet); // where the card starts, and the hero ends (its own offsetTop moves while stuck)
      heroFrom = Math.max(0, top - vh);
      hero.style.top = `${Math.min(0, vh - hero.offsetHeight)}px`;
      heroSpan = Math.max(1, top - land - heroFrom); // scroll it takes Projects to rise to where a menu link lands it
    };
    let gone = false;
    const recedeHero = () => {
      const t = Math.max(0, Math.min(1, (window.scrollY - heroFrom) / heroSpan)), e = t * t * (3 - 2 * t);
      // Once the hero text has gone, nothing sharp is left behind the card, and the 3D blurs the tree itself, so
      // the card can drop its own blur (css/style.css, .hero-gone).
      if (gone !== e > 0.98) root.classList.toggle("hero-gone", (gone = e > 0.98));
      if (e < 0.001) { if (heroInner.style.transform) heroInner.style.transform = heroInner.style.opacity = heroInner.style.pointerEvents = ""; return; }
      heroInner.style.transform = `scale(${(1 - 0.06 * e).toFixed(4)})`;
      heroInner.style.opacity = (1 - e).toFixed(3);
      heroInner.style.pointerEvents = e > 0.98 ? "none" : ""; // gone: let clicks through to the vessels
    };
    const relayout = () => { measure(); recedeHero(); };
    perFrame.push(recedeHero);
    window.addEventListener("resize", relayout);
    window.addEventListener("load", relayout);
    new ResizeObserver(relayout).observe(hero);
    // Its links stay in the tab order, and the browser counts the stuck hero as in view, so focus moving back
    // into it by keyboard scrolls up to where it is fully shown.
    heroInner.addEventListener("focusin", () => { if (window.scrollY > heroFrom + 1) window.scrollTo({ top: heroFrom }); });
    relayout();
  }

  startGreeting();

  // The hero is 3D (js/hero3d.js) where WebGL 2 works and motion is welcome. These 2D arteries are the
  // fallback: with reduced motion, without WebGL 2, or if the 3D fails or has not drawn within 4 s.
  const webgl2 = (() => {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (gl) { const lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext(); }
      return !!gl;
    } catch (e) { return false; }
  })();
  if (reduceMotion || !webgl2) startFlow();
  else {
    window.addEventListener("hero3d:fail", startFlow);
    // Give the 3D 4 s of time on screen to draw. A tab opened in the background draws no frames, so its wait
    // starts once the page is shown; before, every background tab fell back to the 2D arteries, which then kept
    // running (and lighting up) under the 3D once it drew.
    const wait = () => {
      if (window.hero3d || window.hero2d) return;
      if (document.hidden) { document.addEventListener("visibilitychange", wait, { once: true }); return; }
      setTimeout(() => { if (!window.hero3d) (document.hidden ? wait : startFlow)(); }, 4000);
    };
    wait();
  }
})();
