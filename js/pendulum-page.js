// The double-pendulum project page (pendulum/index.html): seven figures on top of js/pendulum-physics.js.
// 1. Chaos map (js/chaos-map.js, shared with the home card): a grid of pendulums coloured by their angles, plus the one you click.
// 2. Butterfly: two pendulums a nudge apart and their distance on a log scale.
// 3. Euler against RK4: energy drift over ten seconds for a chosen step.
// 4. Frequency spectra of the four state variables (and Table 1's Lyapunov exponents, fitted live).
// 5. Equalisation: the empirical distribution function that turns the bell into a flat histogram.
// 6. The lab: the IA's 5000 s run in a worker, sampled, mapped and tested like the IA's tables.
// 7. Zooming into the chaos map: the whole map and three nested windows, and how soon each turns to noise.
// Every canvas sits on a dark panel, so the colours are the --panel-* tokens in both themes.

(function () {
  "use strict";

  const P = window.Pendulum;
  if (!P) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const RAD = Math.PI / 180, TAU = Math.PI * 2;
  const workerUrl = new URL("pendulum-worker.js", document.currentScript.src).href;

  // The menu gets its soft backdrop once the page scrolls, as on the home page.
  const header = document.querySelector(".site-header");
  let scrolled = null;
  const onScroll = () => { if (scrolled !== window.scrollY > 24) header.classList.toggle("is-scrolled", (scrolled = window.scrollY > 24)); };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // A citation or a link into a closed toggle opens it first, so the jump lands on visible text.
  function openTarget(hash) {
    const el = hash && hash.length > 1 && document.getElementById(decodeURIComponent(hash.slice(1)));
    let opened = false;
    for (let d = el && el.closest("details"); d; d = d.parentElement.closest("details")) if (!d.open) { d.open = opened = true; }
    return opened ? el : null;
  }
  document.addEventListener("click", (e) => { const a = e.target.closest && e.target.closest('a[href^="#"]'); if (a) openTarget(a.hash); });
  window.addEventListener("hashchange", () => openTarget(location.hash));
  // Arriving with a link to something inside a toggle: the browser has already scrolled, so scroll again once it is open.
  const arrived = openTarget(location.hash);
  if (arrived) {
    // Fonts and equations still change the height of what is above it, so land again once they have loaded.
    const land = () => arrived.scrollIntoView({ block: "start" });
    land();
    window.addEventListener("load", () => (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(land)), { once: true });
  }

  /* ---------- Helpers ---------- */

  let C = null; // panel colours, read once the stylesheet is there
  const rgb = (hex) => { const n = parseInt(hex.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const alpha = (hex, a) => `rgba(${rgb(hex).join(",")},${a})`;

  // Size a canvas to its box in device pixels (at most 2x). Returns true when it changed.
  function fit(canvas) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h || (canvas.width === w && canvas.height === h)) return false;
    canvas.width = w; canvas.height = h;
    return true;
  }
  const unit = (canvas) => canvas.width / (canvas.clientWidth || 1); // device pixels per CSS pixel
  const mono = (px) => `${px}px "IBM Plex Mono", ui-monospace, monospace`;

  // Whether an element is on screen; animations pause when it is not.
  function watch(el) {
    const state = { on: true };
    if ("IntersectionObserver" in window) new IntersectionObserver((es) => { state.on = es[es.length - 1].isIntersecting; }, { rootMargin: "100px" }).observe(el);
    return state;
  }

  const SUP = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
  const pow10 = (e) => "10" + String(e).split("").map((c) => SUP[c]).join("");
  function sci(x, digits = 1) { // 3.1 × 10⁻⁴, or plain for ordinary sizes
    if (x === 0) return "0";
    const a = Math.abs(x);
    if (a >= 0.01 && a < 1e4) return x.toFixed(a < 1 ? 3 : a < 10 ? 2 : 1);
    let e = Math.floor(Math.log10(a)), m = (x / 10 ** e).toFixed(digits);
    if (Math.abs(Number(m)) >= 10) m = (x / 10 ** ++e).toFixed(digits); // 9.99 rounds up to 10.0: say 1.0 × 10 more
    return `${m} × ${pow10(e)}`;
  }
  const deg = (a) => (Math.round(((a / RAD) % 360 + 540) % 360 - 180) + "°").replace("-", "−"); // −180..180
  const wrap = (a) => a - TAU * Math.round(a / TAU);

  // A tick label: plain text, or { pow: e } for 10 with a raised exponent (Unicode superscripts are too small
  // in the mono font). align is "left", "center" or "right" of x.
  function label(ctx, text, x, y, align, u) {
    if (typeof text !== "object") { ctx.textAlign = align; ctx.fillText(text, x, y); return; }
    const base = mono(10.5 * u), small = mono(8.5 * u), exp = String(text.pow).replace("-", "−");
    ctx.font = base; const w1 = ctx.measureText("10").width;
    ctx.font = small; const w2 = ctx.measureText(exp).width;
    const x0 = align === "right" ? x - w1 - w2 : align === "center" ? x - (w1 + w2) / 2 : x;
    ctx.textAlign = "left";
    ctx.font = base; ctx.fillText("10", x0, y);
    ctx.font = small; ctx.fillText(exp, x0 + w1 + u, y - 5 * u);
    ctx.font = base;
  }

  // Plot frame: light grid lines at the y ticks, tick labels in the dim panel colour. Returns the scales.
  function frame(ctx, box, o) {
    const u = o.u, X = (v) => box.l + ((v - o.x0) / (o.x1 - o.x0)) * box.w, Y = (v) => box.t + box.h - ((v - o.y0) / (o.y1 - o.y0)) * box.h;
    ctx.font = mono(10.5 * u);
    ctx.lineWidth = Math.max(1, u);
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (const [v, text] of o.yt || []) {
      ctx.strokeStyle = alpha(C.line, 0.55);
      ctx.beginPath(); ctx.moveTo(box.l, Math.round(Y(v)) + 0.5); ctx.lineTo(box.l + box.w, Math.round(Y(v)) + 0.5); ctx.stroke();
      ctx.fillStyle = C.dim;
      label(ctx, text, box.l - 6 * u, Y(v), "right", u);
    }
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    ctx.fillStyle = C.dim;
    for (const [v, text] of o.xt || []) label(ctx, text, X(v), box.t + box.h + 6 * u, "center", u);
    if (o.xl) { ctx.textAlign = "right"; ctx.fillText(o.xl, box.l + box.w, box.t + box.h + 20 * u); }
    if (o.yl) { ctx.textAlign = "left"; ctx.textBaseline = "bottom"; ctx.fillText(o.yl, box.l - (o.ylPad || 0) * u, box.t - 6 * u); }
    return { X, Y };
  }

  // A double pendulum in a square canvas: pivot in the middle, 2 m reach. Arms tinted by the map's colours.
  function drawRods(ctx, canvas, states, trails) {
    const s = Math.min(canvas.width, canvas.height), cx = canvas.width / 2, cy = canvas.height / 2, k = s / 4.4, u = s / 200;
    const at = (x, y) => [cx + x * k, cy + y * k];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    trails.forEach((trail, j) => {
      ctx.strokeStyle = states[j].trail;
      ctx.lineWidth = 1.4 * u;
      for (let i = 1; i < trail.length; i++) {
        ctx.globalAlpha = 0.75 * (i / trail.length) ** 1.5;
        ctx.beginPath(); ctx.moveTo(...at(...trail[i - 1])); ctx.lineTo(...at(...trail[i])); ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
    for (const st of states) {
      const y = st.y, a = at(Math.sin(y[0]), Math.cos(y[0])), b = at(Math.sin(y[0]) + Math.sin(y[2]), Math.cos(y[0]) + Math.cos(y[2]));
      ctx.lineWidth = 2.2 * u;
      ctx.strokeStyle = st.arm1; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(...a); ctx.stroke();
      ctx.strokeStyle = st.arm2; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
      ctx.fillStyle = st.arm1; ctx.beginPath(); ctx.arc(a[0], a[1], (st.r || 5) * u, 0, TAU); ctx.fill();
      ctx.fillStyle = st.arm2; ctx.beginPath(); ctx.arc(b[0], b[1], (st.r || 5) * u, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = C.dim; ctx.beginPath(); ctx.arc(cx, cy, 2.5 * u, 0, TAU); ctx.fill();
  }
  const tip = (y) => [Math.sin(y[0]) + Math.sin(y[2]), Math.cos(y[0]) + Math.cos(y[2])];

  // One animation loop for the whole page; each figure adds a function that gets the frame's time step.
  const loops = [];
  let last = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    for (const f of loops) f(dt, now);
  }

  /* ---------- 1. Chaos map ---------- */

  function chaosMap() {
    const root = document.getElementById("map");
    if (!root || !window.ChaosMap) return;
    const $ = (k) => root.querySelector(`[data-map="${k}"]`);
    const seen = watch(root), playBtn = $("play"), idle = "Click a pixel to see its pendulum";
    const map = window.ChaosMap({
      grid: root.querySelector(".map__grid"), view: root.querySelector(".map__view"), colors: C, font: mono, axes: true,
      n: window.innerWidth < 600 ? 84 : 120, end: 60, hold: null, budget: 8, playing: !reduceMotion,
      onTime: (t) => {
        $("time").textContent = `t = ${t.toFixed(1)} s`;
        if (t >= 60 && map && map.playing) setPlaying(false);
      },
      onHover: (a) => { $("hover").textContent = a ? `θ₁ ${deg(a[0])}, θ₂ ${deg(a[1])}` : idle; },
      onPick: (a) => { $("pick").textContent = `Start ${deg(a[0])}, ${deg(a[1])}`; },
    });
    function setPlaying(on) { map.playing = on; playBtn.textContent = on ? "Pause" : map.t >= map.end ? "Run again" : "Play"; }
    playBtn.addEventListener("click", () => { if (map.t >= map.end) map.restart(); setPlaying(!map.playing); });
    $("reset").addEventListener("click", () => { map.restart(); setPlaying(!reduceMotion); map.draw(); map.drawView(); });
    loops.push((dt) => { if (seen.on) map.frame(dt, fit); });
    setPlaying(map.playing);
  }

  /* ---------- 7. Zooming into the noise ---------- */

  // The whole map and three windows, each a quarter as wide as the one before, run in step. A plot tracks how much
  // of each has turned to noise: the share of neighbouring pixels (outside the island) whose colours differ.
  // Every fourfold zoom should hold the noise off by about ln 4 / λ.
  function zoomFigure() {
    const root = document.getElementById("zoom");
    if (!root || !window.ChaosMap) return;
    const $ = (k) => root.querySelector(`[data-zm="${k}"]`);
    const seen = watch(root), plot = root.querySelector(".zm__plot"), playBtn = $("play");
    const END = 10, LAMBDA = 1.32, LEVEL = 0.4, ZOOMS = [1, 4, 16, 64];
    const N = window.innerWidth < 600 ? 56 : 72;
    const tint = [C.dim, C.text, C.forecast, C.accent]; // the whole map, then 4×, 16× and 64×
    let centre = [150 * RAD, -90 * RAD], T = 0, lastSample = 0, playing = !reduceMotion, series, crossed;

    const island = (a, b) => 2 * Math.cos(a) + Math.cos(b) > 1; // no arm can ever flip from here
    // The curve 2 cos θ₁ + cos θ₂ = 1, the edge of the island.
    function edge(ctx, toPx, u) {
      ctx.setLineDash([4 * u, 4 * u]); ctx.lineWidth = 1.2 * u; ctx.strokeStyle = "rgba(0,0,0,0.75)";
      for (const sign of [1, -1]) {
        ctx.beginPath();
        for (let i = 0; i <= 240; i++) {
          const a = -Math.PI / 2 + (i / 240) * Math.PI, b = sign * Math.acos(Math.max(-1, Math.min(1, 1 - 2 * Math.cos(a))));
          const [x, y] = toPx(a, b);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    // The next window, outlined in its colour over a dark edge so it shows on any part of the map.
    function frameOf(z) {
      return (ctx, toPx, u) => {
        edge(ctx, toPx, u);
        const k = ZOOMS.indexOf(z) + 1;
        if (k >= ZOOMS.length) return;
        const w = TAU / ZOOMS[k], [x0, y0] = toPx(centre[0] - w / 2, centre[1] + w / 2), [x1, y1] = toPx(centre[0] + w / 2, centre[1] - w / 2);
        const r = (lw, c) => { ctx.lineWidth = lw * u; ctx.strokeStyle = c; ctx.strokeRect(x0, y0, Math.max(x1 - x0, 2 * u), Math.max(y1 - y0, 2 * u)); };
        r(3.5, "#000"); r(1.5, tint[k]);
      };
    }
    const maps = ZOOMS.map((z, i) => window.ChaosMap({
      grid: root.querySelectorAll(".zm__map")[i], view: null, colors: C, n: N, end: END, driven: true, marker: false,
      range: { cx: z === 1 ? 0 : centre[0], cy: z === 1 ? 0 : centre[1], w: TAU / z }, overlay: frameOf(z),
      onClick: (p) => { centre = p; restart(); },
    }));
    const starts = maps.map((m) => Float64Array.from(m.state)); // where each pixel began, to tell island from sea

    // Share of horizontal neighbours, both outside the island, whose colours differ by more than half the range.
    function share(i) {
      const s = maps[i].state, s0 = starts[i];
      let hit = 0, n = 0;
      for (let j = 0; j < N; j++) for (let x = 0; x + 1 < N; x++) {
        const k = 4 * (j * N + x), m = k + 4;
        if (island(s0[k], s0[k + 2]) || island(s0[m], s0[m + 2])) continue;
        n++;
        if (Math.abs(Math.cos(s[k]) - Math.cos(s[m])) + Math.abs(Math.cos(s[k + 2]) - Math.cos(s[m + 2])) > 0.5) hit++;
      }
      return n > 20 ? hit / n : null; // a window inside the island has no sea to measure
    }
    function sample() {
      series.forEach((line, i) => {
        const v = share(i);
        if (v == null) return;
        const prev = line[line.length - 1];
        if (crossed[i] == null && v >= LEVEL && prev) crossed[i] = prev[0] + ((LEVEL - prev[1]) / (v - prev[1])) * (T - prev[0]);
        line.push([T, v]);
      });
      readout();
    }
    function readout() {
      $("time").textContent = `t = ${T.toFixed(1)} s`;
      const z = crossed.slice(1);
      $("read").textContent = z.every((c) => c != null)
        ? `${z.map((c) => c.toFixed(1)).join(" → ")} s · steps ${(z[1] - z[0]).toFixed(1)}, ${(z[2] - z[1]).toFixed(1)} s`
        : `ln 4 / λ ≈ ${(Math.log(4) / LAMBDA).toFixed(2)} s per zoom`;
    }
    function restart() {
      maps.forEach((m, i) => {
        if (i) m.setRange({ cx: centre[0], cy: centre[1], w: TAU / ZOOMS[i] }); else m.restart();
        starts[i].set(m.state);
        m.draw();
      });
      T = 0; lastSample = 0; series = ZOOMS.map(() => []); crossed = ZOOMS.map(() => null);
      sample(); drawPlot();
      $("centre").textContent = `Zoom centre θ₁ ${deg(centre[0])}, θ₂ ${deg(centre[1])}`;
      setPlaying(!reduceMotion);
    }

    function drawPlot() {
      const ctx = plot.getContext("2d"), u = unit(plot);
      ctx.clearRect(0, 0, plot.width, plot.height);
      const box = { l: 40 * u, t: 22 * u, w: plot.width - 52 * u, h: plot.height - 58 * u };
      const { X, Y } = frame(ctx, box, { u, x0: 0, x1: END, y0: 0, y1: 1, yt: [[0, "0"], [0.5, "50%"], [1, "100%"]],
        xt: [0, 2, 4, 6, 8, 10].map((v) => [v, String(v)]), xl: "t in s", yl: "neighbours that differ", ylPad: 34 });
      ctx.lineJoin = "round";
      series.forEach((line, i) => {
        ctx.strokeStyle = tint[i]; ctx.lineWidth = (i ? 1.8 : 1.4) * u;
        ctx.beginPath(); line.forEach(([t, v], k) => (k ? ctx.lineTo(X(t), Y(v)) : ctx.moveTo(X(t), Y(v)))); ctx.stroke();
        if (i && crossed[i] != null) { ctx.fillStyle = tint[i]; ctx.beginPath(); ctx.arc(X(crossed[i]), Y(LEVEL), 3.5 * u, 0, TAU); ctx.fill(); }
      });
    }

    function setPlaying(on) { playing = on; playBtn.textContent = on ? "Pause" : T >= END - 0.005 ? "Run again" : "Play"; }
    playBtn.addEventListener("click", () => { if (T >= END - 0.005) restart(); else setPlaying(!playing); });
    $("reset").addEventListener("click", () => { centre = [150 * RAD, -90 * RAD]; restart(); });

    loops.push((dt) => {
      if (!seen.on) return;
      const resized = fit(plot);
      if (playing) {
        const target = Math.min(END, T + dt);
        T = Math.min(...maps.map((m) => m.stepTo(target, 2.5)));
        if (T - lastSample >= 0.1 || T >= END - 0.005) { lastSample = T; sample(); drawPlot(); }
        if (T >= END - 0.005) setPlaying(false);
      } else if (resized) drawPlot();
      maps.forEach((m) => m.frame(0, fit));
    });
    restart();
  }

  /* ---------- 2. Butterfly effect ---------- */

  function butterfly() {
    const root = document.getElementById("butterfly");
    if (!root) return;
    const rods = root.querySelector(".bf__rods"), plot = root.querySelector(".bf__plot");
    const $ = (k) => root.querySelector(`[data-bf="${k}"]`);
    const slider = $("slider"), END = 30, LAMBDA = 1.32, TOP = Math.log10(Math.PI * Math.SQRT2);
    const seen = watch(root);
    let exp = Number(slider.value), a, b, t, owed, series, apart, trails, playing = !reduceMotion;
    const past = [];

    // Distance between the two in angle, each difference wrapped to a half turn.
    const gap = () => Math.hypot(wrap(a[0] - b[0]), wrap(a[2] - b[2]));
    function reset() {
      if (series && series.length > 20) { past.push(series); if (past.length > 4) past.shift(); }
      const d = 10 ** exp;
      a = [90 * RAD, 0, 180 * RAD, 0]; b = [90 * RAD + d, 0, 180 * RAD, 0];
      t = 0; owed = 0; apart = null; trails = [[], []];
      series = [[0, Math.log10(gap())]];
      $("delta").textContent = pow10(exp);
      readout();
    }
    function readout() {
      $("time").textContent = `t = ${t.toFixed(1)} s`;
      $("gap").textContent = apart !== null ? `Visibly apart after ${apart.toFixed(1)} s` : `Distance ${sci(gap())} rad`;
    }
    function drawPlot() {
      const ctx = plot.getContext("2d"), u = unit(plot);
      ctx.clearRect(0, 0, plot.width, plot.height);
      const bx = { l: 46 * u, t: 22 * u, w: plot.width - 66 * u, h: plot.height - 58 * u };
      const yt = [-12, -8, -4, 0].map((e) => [e, { pow: e }]);
      const { X, Y } = frame(ctx, bx, { u, x0: 0, x1: END, y0: -13, y1: 1, yt, xt: [0, 10, 20, 30].map((v) => [v, v + " s"]), yl: "distance (rad), log scale", ylPad: 40 });
      const clampY = (v) => Y(Math.max(-13, Math.min(1, v)));
      const line = (pts, color, w) => {
        ctx.strokeStyle = color; ctx.lineWidth = w * u; ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), clampY(y)) : ctx.moveTo(X(x), clampY(y))));
        ctx.stroke();
      };
      past.forEach((p) => line(p, alpha(C.muted, 0.45), 1.2));
      // Exponential growth at λ, from the nudge until the distance is as large as the angles themselves.
      const t1 = Math.min(END, (TOP - exp) / (LAMBDA / Math.LN10));
      ctx.setLineDash([5 * u, 5 * u]);
      line([[0, exp], [t1, TOP]], C.forecast, 1.4);
      ctx.setLineDash([]);
      line(series, C.accent, 2);
      if (apart !== null) {
        ctx.strokeStyle = alpha(C.text, 0.5); ctx.lineWidth = u;
        ctx.beginPath(); ctx.moveTo(X(apart), bx.t); ctx.lineTo(X(apart), bx.t + bx.h); ctx.stroke();
      }
    }
    function drawPend() {
      drawRods(rods.getContext("2d"), rods, [
        { y: a, arm1: C.text, arm2: C.text, trail: C.text, r: 4.5 },
        { y: b, arm1: C.accent, arm2: C.accent, trail: C.accent, r: 4.5 },
      ], trails);
    }
    slider.addEventListener("input", () => { exp = Number(slider.value); reset(); if (!reduceMotion) setPlaying(true); drawPlot(); drawPend(); });
    const playBtn = $("play");
    function setPlaying(on) { playing = on; playBtn.textContent = on ? "Pause" : t >= END ? "Run again" : "Play"; }
    playBtn.addEventListener("click", () => { if (t >= END) reset(); setPlaying(!playing); });

    loops.push((dt) => {
      if (!seen.on) return;
      const resized = fit(rods) | fit(plot);
      if (playing && t < END) {
        for (owed += dt; owed >= 0.001 && t < END; owed -= 0.001) {
          P.step(a, 0.001); P.step(b, 0.001); t += 0.001;
          if (Math.round(t * 1000) % 25 === 0) {
            const g = gap();
            series.push([t, Math.log10(g || 1e-16)]);
            if (apart === null && g > 0.1) apart = t;
          }
        }
        trails[0].push(tip(a)); trails[1].push(tip(b));
        if (trails[0].length > 120) { trails[0].shift(); trails[1].shift(); }
        readout();
        if (t >= END) setPlaying(false);
        drawPlot(); drawPend();
      } else if (resized) { drawPlot(); drawPend(); }
    });
    reset();
    setPlaying(playing);
    fit(rods); fit(plot); drawPlot(); drawPend();
  }

  /* ---------- 3. Euler against RK4 ---------- */

  function integrators() {
    const root = document.getElementById("rk4");
    if (!root) return;
    const canvas = root.querySelector("canvas"), slider = root.querySelector('[data-rk4="slider"]');
    const read = root.querySelector('[data-rk4="read"]'), hOut = root.querySelector('[data-rk4="h"]');
    const STEPS = [0.001, 0.002, 0.005, 0.01, 0.02], END = 10;
    let h, data, hover = null;

    function compute() {
      h = STEPS[Number(slider.value)];
      hOut.textContent = String(h);
      const e = [90 * RAD, 0, 180 * RAD, 0], r = e.slice(), E0 = P.energy(e), n = Math.round(END / h), every = Math.max(1, Math.round(0.02 / h));
      data = [[0, 0, 0]];
      for (let i = 1; i <= n; i++) {
        P.eulerStep(e, h); P.step(r, h);
        if (i % every === 0) data.push([i * h, P.energy(e) - E0, P.energy(r) - E0]);
      }
      describe(data[data.length - 1], true);
      draw();
    }
    const signed = (x) => (x >= 0 ? "+" : "−") + sci(Math.abs(x));
    function describe(d, end) {
      read.textContent = `${end ? "After" : "At"} ${d[0].toFixed(end ? 0 : 2)} s: Euler ${signed(d[1])} J, RK4 ${signed(d[2])} J`;
    }
    function draw() {
      fit(canvas);
      const ctx = canvas.getContext("2d"), u = unit(canvas);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bx = { l: 48 * u, t: 24 * u, w: canvas.width - 104 * u, h: canvas.height - 62 * u };
      const yt = [-12, -8, -4, 0].map((e) => [e, { pow: e }]);
      const { X, Y } = frame(ctx, bx, { u, x0: 0, x1: END, y0: -13, y1: 2, yt, xt: [0, 2, 4, 6, 8, 10].map((v) => [v, v + " s"]), yl: "energy error (J), log scale", ylPad: 42 });
      const ly = (v) => Y(Math.max(-13, Math.min(2, Math.log10(Math.abs(v) || 1e-16))));
      const series = (col, color) => {
        ctx.strokeStyle = color; ctx.lineWidth = 2 * u; ctx.lineJoin = "round"; ctx.beginPath();
        data.forEach((d, i) => (i ? ctx.lineTo(X(d[0]), ly(d[col])) : ctx.moveTo(X(d[0]), ly(d[col]))));
        ctx.stroke();
        const lastPt = data[data.length - 1];
        ctx.fillStyle = C.text; ctx.font = mono(11 * u); ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.fillText(col === 1 ? "Euler" : "RK4", X(END) + 8 * u, ly(lastPt[col]));
      };
      series(2, C.forecast);
      series(1, C.accent);
      if (hover) {
        const d = data[hover], x = X(d[0]);
        ctx.strokeStyle = alpha(C.text, 0.5); ctx.lineWidth = u;
        ctx.beginPath(); ctx.moveTo(x, bx.t); ctx.lineTo(x, bx.t + bx.h); ctx.stroke();
        [[1, C.accent], [2, C.forecast]].forEach(([c, color]) => {
          ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(x, ly(d[c]), 5.5 * u, 0, TAU); ctx.fill();
          ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, ly(d[c]), 4 * u, 0, TAU); ctx.fill();
        });
      }
    }
    canvas.addEventListener("pointermove", (e) => {
      const r = canvas.getBoundingClientRect(), u = unit(canvas), w = canvas.width - 104 * u;
      const x = ((e.clientX - r.left) * u - 48 * u) / w;
      if (x < 0 || x > 1) { hover = null; describe(data[data.length - 1], true); draw(); return; }
      hover = Math.round(x * (data.length - 1));
      describe(data[hover], false);
      draw();
    });
    canvas.addEventListener("pointerleave", () => { hover = null; describe(data[data.length - 1], true); draw(); });
    slider.addEventListener("input", () => { hover = null; compute(); });
    new ResizeObserver(() => draw()).observe(canvas);
    compute();
  }

  /* ---------- 5. Equalisation ---------- */

  function equaliseFigure() {
    const root = document.getElementById("equalise");
    if (!root) return { update() {} };
    const canvas = root.querySelector("canvas"), read = root.querySelector('[data-eq="read"]');
    let sorted = null, lo = 0, hi = 1, inCounts = [], outCounts = [], v = null;

    function update(samples) {
      sorted = Float64Array.from(samples).sort();
      lo = sorted[0]; hi = sorted[sorted.length - 1];
      const n = sorted.length;
      inCounts = new Array(32).fill(0);
      for (const s of sorted) inCounts[Math.min(31, Math.floor(((s - lo) / (hi - lo)) * 32))]++;
      outCounts = P.chiSquared(P.equalise(Array.from(samples))).counts;
      v = sorted[Math.floor(n * 0.8)];
      draw();
    }
    const rankOf = (x) => { let a = 0, b = sorted.length; while (a < b) { const m = (a + b) >> 1; if (sorted[m] < x) a = m + 1; else b = m; } return a; };
    function layout() {
      const u = unit(canvas), side = 54 * u;
      return { u, side, l: 40 * u + side, t: 14 * u, w: canvas.width - 54 * u - side - 14 * u, h: canvas.height - 14 * u - side - 40 * u };
    }
    function draw() {
      fit(canvas);
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!sorted) return;
      const L = layout(), { u, side } = L, n = sorted.length;
      const step = Math.ceil(Math.max(Math.abs(lo), Math.abs(hi)) / 4 / 2) * 2 || 2;
      const xt = [];
      for (let x = Math.ceil(lo / step) * step; x <= hi; x += step) xt.push([x, String(x)]);
      const { X, Y } = frame(ctx, L, { u, x0: lo, x1: hi, y0: 0, y1: 256, yt: [[0, "0"], [128, "128"], [255, "255"]], xt });
      const rank = rankOf(v), out = Math.floor((rank / n) * 256);
      // Bottom margin: the bell of ω₂ samples, bars growing down from the axis labels.
      const base = L.t + L.h + 24 * u, inMax = Math.max(...inCounts), bw = L.w / 32;
      inCounts.forEach((c, i) => {
        const hit = v >= lo + (i / 32) * (hi - lo) && v < lo + ((i + 1) / 32) * (hi - lo);
        ctx.fillStyle = hit ? C.accent : alpha(C.text, 0.55);
        ctx.fillRect(L.l + i * bw + u, base, bw - 2 * u, (c / inMax) * (side - 8 * u));
      });
      // Left margin: the flat histogram of the numbers, bars growing left from the axis labels.
      const right = L.l - 34 * u, outMax = Math.max(...outCounts) * 1.6, bh = L.h / 16;
      outCounts.forEach((c, i) => {
        const hit = Math.floor(out / 16) === i, w = (c / outMax) * (side - 8 * u);
        ctx.fillStyle = hit ? C.accent : alpha(C.text, 0.55);
        ctx.fillRect(right - w, L.t + L.h - (i + 1) * bh + u, w, bh - 2 * u);
      });
      // The empirical distribution function: sample k of n sits at height k / n · 256.
      ctx.strokeStyle = C.forecast; ctx.lineWidth = 2 * u; ctx.beginPath();
      const stride = Math.max(1, Math.floor(n / 600));
      for (let k = 0; k < n; k += stride) { const x = X(sorted[k]), y = Y((k / n) * 256); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.lineTo(X(hi), Y(256)); ctx.stroke();
      // The guide: up from the sample to the curve, across to its number.
      const gx = X(v), gy = Y((rank / n) * 256);
      ctx.strokeStyle = alpha(C.text, 0.7); ctx.lineWidth = u; ctx.setLineDash([4 * u, 4 * u]);
      ctx.beginPath(); ctx.moveTo(gx, L.t + L.h); ctx.lineTo(gx, gy); ctx.lineTo(L.l, gy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(gx, gy, 6 * u, 0, TAU); ctx.fill();
      ctx.fillStyle = C.accent; ctx.beginPath(); ctx.arc(gx, gy, 4.5 * u, 0, TAU); ctx.fill();
      ctx.font = mono(10.5 * u); ctx.fillStyle = C.dim; ctx.textAlign = "right"; ctx.textBaseline = "top";
      ctx.fillText("ω₂ (rad/s)", L.l + L.w, canvas.height - 14 * u);
      read.textContent = `ω₂ = ${v.toFixed(2)} rad/s is larger than ${rank} of the ${n} samples, so it becomes ⌊${rank} / ${n} × 256⌋ = ${out}`;
    }
    function move(e) {
      if (!sorted) return;
      const r = canvas.getBoundingClientRect(), L = layout(), x = ((e.clientX - r.left) * L.u - L.l) / L.w;
      v = lo + Math.max(0, Math.min(0.9999, x)) * (hi - lo);
      draw();
    }
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerdown", move);
    new ResizeObserver(() => draw()).observe(canvas);
    return { update };
  }

  /* ---------- 6. The lab ---------- */

  // What the IA reported, to show next to the live numbers: [χ², R(1), lags out].
  const IA = {
    dp: { lin: { 0.5: [3618.83, 0.4738, 9], 1: [1725.73, 0.2492, 5], 3: [492.44, 0.0352, 0], 5: [307.81, 0.0238, 0] },
          eq: { 0.5: [0.0, 0.478, 9], 1: [0.01, 0.234, 5], 3: [0.02, 0.033, 0], 5: [0.06, 0.022, 0] } },
    sp: { eq: { 3: [0.02, -0.102, 29] } },
    mt: { 3: [14.65, 0.033, 2], 5: [21.34, 0.0503, 1] },
  };
  const SEED = [90, 180];

  // Runs the 5000 s in a worker, or in slices on the page if workers are unavailable (a page opened as a file).
  function simulate(seed, single, onProgress, onDone) {
    let stopped = false, worker = null;
    const fallback = () => {
      const it = P.run(seed[0], seed[1], single);
      const slice = () => {
        if (stopped) return;
        const t0 = performance.now();
        let r;
        while (performance.now() - t0 < 12) { r = it.next(); if (r.done) { onDone(r.value); return; } }
        onProgress(r.value);
        setTimeout(slice, 0);
      };
      slice();
    };
    try {
      worker = new Worker(workerUrl);
      worker.onmessage = (e) => { if (stopped) return; if (e.data.result) { onDone(e.data.result); worker.terminate(); } else onProgress(e.data.progress); };
      worker.onerror = (e) => { e.preventDefault(); worker.terminate(); if (!stopped) fallback(); };
      worker.postMessage({ seed, single });
    } catch (e) { fallback(); }
    return () => { stopped = true; if (worker) worker.terminate(); };
  }

  function lab(eqFig) {
    const root = document.getElementById("lab");
    if (!root) return;
    const panel = root.querySelector(".rng");
    const cv = (c) => root.querySelector(c);
    const signal = cv(".rng__signal"), hist = cv(".rng__hist"), acf = cv(".rng__acf"), pairs = cv(".rng__pairs"), rod = cv(".rng__rod");
    const stat = (k) => root.querySelector(`[data-stat="${k}"]`), text = (k) => root.querySelector(`[data-lab="${k}"]`);
    const chips = (attr) => Array.from(root.querySelectorAll(`[data-${attr}]`));
    let src = "dp", dt = 3, mapping = "eq", seed = SEED.slice(), dp = null, sp = null, cancel = null, progress = 0, result = null;
    let pose = [seed[0] * RAD, 0, seed[1] * RAD, 0], held = -1;

    function run() {
      if (cancel) cancel();
      dp = null; progress = 0;
      panel.classList.add("is-busy");
      update();
      cancel = simulate(seed, false, (p) => { progress = p; if (src === "dp") busy(); }, (r) => {
        dp = r; cancel = null;
        eqFig.update(r.samples.filter((_, i) => i % 6 === 0));
        update();
      });
    }
    function busy() {
      const msg = `Simulating 5000 s: ${Math.round(progress * 100)}%`;
      stat("n").textContent = msg;
      ["chi", "r1", "out", "uniform", "indep", "ia"].forEach((k) => { stat(k).textContent = "–"; stat(k).classList.remove("is-no"); });
    }

    // The numbers for the current choice.
    function numbers() {
      const every = dt / 0.5;
      if (src === "mt") {
        const g = P.mt19937(130707), n = Math.ceil(10000 / every);
        return { values: Array.from({ length: n }, () => g() & 255), trace: null };
      }
      const data = src === "dp" ? dp : sp;
      if (!data) return null;
      const samples = Array.from(data.samples).filter((_, i) => i % every === 0);
      return { values: mapping === "eq" ? P.equalise(samples) : P.linear(samples), trace: data.trace };
    }

    function update() {
      chips("src").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.src === src)));
      chips("dt").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.dt) === dt)));
      chips("mapping").forEach((b) => { b.setAttribute("aria-pressed", String(b.dataset.mapping === mapping)); b.disabled = src === "mt"; });
      text("trace-label").textContent = src === "dp" ? "ω₂ over the first 60 s, with a dot at every sample" : src === "sp" ? "The single pendulum’s ω over the first 60 s, with a dot at every sample" : "The Mersenne Twister computes its numbers directly, so there is no signal to sample";
      const custom = seed[0] !== SEED[0] || seed[1] !== SEED[1];
      text("seed").textContent = src === "dp" ? `Seed ${seed[0]}°, ${seed[1]}°` : src === "sp" ? "Starts at 90°" : "Seed 130707";
      text("seed-hint").hidden = src !== "dp";
      text("reset").hidden = !(src === "dp" && custom);
      rod.style.visibility = src === "dp" ? "" : "hidden";
      const nums = numbers();
      panel.classList.toggle("is-busy", !nums);
      result = nums ? { ...nums, stats: P.analyse(nums.values) } : null;
      if (!nums) busy(); else report();
      drawAll();
    }

    function report() {
      const s = result.stats, ia = src === "mt" ? IA.mt[dt] : (IA[src][mapping] || {})[dt];
      stat("n").textContent = String(s.n);
      stat("chi").textContent = `${s.chi2.toFixed(2)} (${s.p < 0.0001 ? "< 0.0001" : s.p.toFixed(4)})`;
      stat("r1").textContent = s.r[0].toFixed(4);
      stat("out").textContent = `${s.out} of 30`;
      const byConstruction = src !== "mt" && mapping === "eq";
      const uniform = s.p >= 0.05;
      stat("uniform").textContent = byConstruction ? "Yes, by construction" : uniform ? "Yes" : "No";
      stat("uniform").classList.toggle("is-no", !uniform && !byConstruction);
      stat("indep").textContent = s.out <= 3 ? "No pattern found" : "Pattern found";
      stat("indep").classList.toggle("is-no", s.out > 3);
      const custom = src === "dp" && (seed[0] !== SEED[0] || seed[1] !== SEED[1]);
      stat("ia").textContent = custom ? "Not tested: this is your own seed"
        : ia ? `χ² ${ia[0].toFixed(2)}, R(1) ${ia[1].toFixed(3)}, ${ia[2]} of 30 lags outside${src === "dp" ? ", from a run that drifts apart from this one (see below)" : ", the same as here"}`
        : "Not in my IA";
    }

    /* Drawing */

    function drawSignal() {
      const ctx = signal.getContext("2d"), u = unit(signal);
      ctx.clearRect(0, 0, signal.width, signal.height);
      if (!result || !result.trace) return;
      const tr = result.trace, max = Math.max(...Array.from(tr, Math.abs)) || 1;
      const X = (i) => (i / (tr.length - 1)) * signal.width, Y = (w) => signal.height / 2 - (w / max) * (signal.height / 2 - 6 * u);
      ctx.strokeStyle = alpha(C.line, 0.8); ctx.lineWidth = u;
      ctx.beginPath(); ctx.moveTo(0, signal.height / 2); ctx.lineTo(signal.width, signal.height / 2); ctx.stroke();
      ctx.strokeStyle = C.muted; ctx.lineWidth = 1.2 * u; ctx.beginPath();
      for (let i = 0; i < tr.length; i++) (i ? ctx.lineTo(X(i), Y(tr[i])) : ctx.moveTo(X(i), Y(tr[i])));
      ctx.stroke();
      const every = Math.round(dt / 0.02);
      ctx.fillStyle = C.accent;
      for (let i = 0; i < tr.length; i += every) { ctx.beginPath(); ctx.arc(X(i), Y(tr[i]), 3 * u, 0, TAU); ctx.fill(); }
    }
    function drawHist() {
      fit(hist);
      const ctx = hist.getContext("2d"), u = unit(hist);
      ctx.clearRect(0, 0, hist.width, hist.height);
      if (!result) return;
      const counts = P.chiSquared(result.values).counts, e = result.values.length / 16, top = Math.max(...counts, e) * 1.12;
      const bx = { l: 34 * u, t: 8 * u, w: hist.width - 52 * u, h: hist.height - 30 * u };
      const yTick = Math.pow(10, Math.floor(Math.log10(top))) * (top / Math.pow(10, Math.floor(Math.log10(top))) > 4 ? 2 : 1);
      const yt = []; for (let y = 0; y <= top; y += yTick) yt.push([y, String(y)]);
      const { X, Y } = frame(ctx, bx, { u, x0: 0, x1: 256, y0: 0, y1: top, yt, xt: [[0, "0"], [128, "128"], [256, "255"]] });
      const bw = bx.w / 16;
      ctx.fillStyle = alpha(C.text, 0.7);
      counts.forEach((c, i) => {
        const x = X(i * 16) + u, h = Y(0) - Y(c), r = Math.min(3 * u, bw / 4, h);
        ctx.beginPath(); ctx.moveTo(x, Y(0)); ctx.lineTo(x, Y(c) + r); ctx.quadraticCurveTo(x, Y(c), x + r, Y(c));
        ctx.lineTo(x + bw - 2 * u - r, Y(c)); ctx.quadraticCurveTo(x + bw - 2 * u, Y(c), x + bw - 2 * u, Y(c) + r); ctx.lineTo(x + bw - 2 * u, Y(0)); ctx.fill();
      });
      ctx.strokeStyle = C.forecast; ctx.lineWidth = 1.5 * u; ctx.setLineDash([5 * u, 4 * u]);
      ctx.beginPath(); ctx.moveTo(bx.l, Y(e)); ctx.lineTo(bx.l + bx.w, Y(e)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = C.forecast; ctx.font = mono(10.5 * u); ctx.textAlign = "right"; ctx.textBaseline = "bottom";
      ctx.fillText("if uniform", bx.l + bx.w, Y(e) - 3 * u);
    }
    function drawAcf() {
      fit(acf);
      const ctx = acf.getContext("2d"), u = unit(acf);
      ctx.clearRect(0, 0, acf.width, acf.height);
      if (!result) return;
      const { r, bound } = result.stats, m = Math.max(0.12, ...r.map(Math.abs)) * 1.12;
      const bx = { l: 40 * u, t: 8 * u, w: acf.width - 46 * u, h: acf.height - 30 * u };
      const tickV = m > 0.6 ? 0.5 : m > 0.25 ? 0.2 : 0.1;
      const yt = [[0, "0"]]; for (let y = tickV; y < m; y += tickV) yt.push([y, y.toFixed(1)], [-y, "−" + y.toFixed(1)]);
      const { X, Y } = frame(ctx, bx, { u, x0: 0.3, x1: 30.7, y0: -m, y1: m, yt, xt: [1, 10, 20, 30].map((v) => [v, String(v)]) });
      ctx.fillStyle = alpha(C.forecast, 0.14);
      ctx.fillRect(bx.l, Y(bound), bx.w, Y(-bound) - Y(bound));
      ctx.strokeStyle = alpha(C.forecast, 0.7); ctx.lineWidth = u; ctx.setLineDash([4 * u, 4 * u]);
      ctx.beginPath(); ctx.moveTo(bx.l, Y(bound)); ctx.lineTo(bx.l + bx.w, Y(bound)); ctx.moveTo(bx.l, Y(-bound)); ctx.lineTo(bx.l + bx.w, Y(-bound)); ctx.stroke();
      ctx.setLineDash([]);
      r.forEach((v, i) => {
        const out = Math.abs(v) > bound, x = X(i + 1);
        ctx.strokeStyle = out ? C.accent : C.muted; ctx.lineWidth = 2 * u;
        ctx.beginPath(); ctx.moveTo(x, Y(0)); ctx.lineTo(x, Y(v)); ctx.stroke();
        ctx.fillStyle = out ? C.accent : C.muted; ctx.beginPath(); ctx.arc(x, Y(v), 2.6 * u, 0, TAU); ctx.fill();
      });
      ctx.fillStyle = C.forecast; ctx.font = mono(10.5 * u); ctx.textAlign = "right"; ctx.textBaseline = "bottom";
      ctx.fillText("95% band", bx.l + bx.w, Y(m) + 14 * u);
    }
    function drawPairs() {
      fit(pairs);
      const ctx = pairs.getContext("2d"), u = unit(pairs);
      ctx.clearRect(0, 0, pairs.width, pairs.height);
      if (!result) return;
      const s = Math.min(pairs.width - 52 * u, pairs.height - 24 * u), bx = { l: 32 * u + (pairs.width - 52 * u - s) / 2, t: 4 * u, w: s, h: s };
      const { X, Y } = frame(ctx, bx, { u, x0: 0, x1: 256, y0: 0, y1: 256, yt: [[0, "0"], [255, "255"]], xt: [[0, "0"], [255, "255"]] });
      ctx.strokeStyle = alpha(C.line, 0.9); ctx.strokeRect(bx.l + 0.5, bx.t + 0.5, bx.w - 1, bx.h - 1);
      const v = result.values, n = v.length, d = Math.max(1.6 * u, s / 140);
      ctx.fillStyle = C.text;
      ctx.globalAlpha = n > 4000 ? 0.35 : 0.6;
      for (let i = 0; i + 1 < n; i++) ctx.fillRect(X(v[i] + 0.5) - d / 2, Y(v[i + 1] + 0.5) - d / 2, d, d);
      ctx.globalAlpha = 1;
    }
    function drawRod() {
      fit(rod);
      drawRods(rod.getContext("2d"), rod, [{ y: pose, arm1: C.text, arm2: C.accent, trail: C.text, r: held < 0 ? 7 : 8 }], []);
    }
    function drawAll() { fit(signal); drawSignal(); drawHist(); drawAcf(); drawPairs(); drawRod(); }
    new ResizeObserver(drawAll).observe(panel);

    /* Controls */

    chips("src").forEach((b) => b.addEventListener("click", () => {
      src = b.dataset.src;
      if (src === "sp" && !sp && !cancelSp) startSp();
      update();
    }));
    chips("dt").forEach((b) => b.addEventListener("click", () => { dt = Number(b.dataset.dt); update(); }));
    chips("mapping").forEach((b) => b.addEventListener("click", () => { mapping = b.dataset.mapping; update(); }));
    text("reset").addEventListener("click", () => { seed = SEED.slice(); pose = [seed[0] * RAD, 0, seed[1] * RAD, 0]; run(); });

    let cancelSp = null;
    function startSp() { cancelSp = simulate([90, 0], true, () => {}, (r) => { sp = r; if (src === "sp") update(); }); }

    // Drag a weight to pick a new seed; letting go runs the 5000 s again.
    function local(e) {
      const b = rod.getBoundingClientRect(), q = rod.width / b.width, s = Math.min(rod.width, rod.height), k = s / 4.4;
      return { x: ((e.clientX - b.left) * q - rod.width / 2) / k, y: ((e.clientY - b.top) * q - rod.height / 2) / k, reach: (22 * q) / k };
    }
    function hit(e) {
      const p = local(e), j = [Math.sin(pose[0]), Math.cos(pose[0])], t2 = tip(pose);
      const d1 = Math.hypot(p.x - j[0], p.y - j[1]), d2 = Math.hypot(p.x - t2[0], p.y - t2[1]);
      return Math.min(d1, d2) > p.reach ? -1 : d2 <= d1 ? 1 : 0;
    }
    rod.addEventListener("touchstart", (e) => { if (src === "dp" && hit(e.touches[0]) >= 0) e.preventDefault(); }, { passive: false });
    rod.addEventListener("pointerdown", (e) => {
      if (src !== "dp" || held >= 0 || !e.isPrimary || e.button !== 0) return;
      held = hit(e);
      if (held < 0) return;
      rod.setPointerCapture(e.pointerId);
      rod.style.cursor = "grabbing";
      drawRod();
    });
    rod.addEventListener("pointermove", (e) => {
      if (!e.isPrimary || src !== "dp") return;
      if (held < 0) { rod.style.cursor = hit(e) >= 0 ? "grab" : ""; return; }
      const p = local(e), o = held ? [Math.sin(pose[0]), Math.cos(pose[0])] : [0, 0];
      pose[held * 2] = Math.atan2(p.x - o[0], p.y - o[1]);
      const d = (a) => Math.round(((a / RAD) % 360 + 360) % 360);
      text("seed").textContent = `Seed ${d(pose[0])}°, ${d(pose[2])}°`;
      drawRod();
    });
    const release = (e) => {
      if (held < 0 || !e.isPrimary) return;
      held = -1;
      rod.style.cursor = "";
      const d = (a) => Math.round(((a / RAD) % 360 + 360) % 360);
      seed = [d(pose[0]), d(pose[2])];
      pose = [seed[0] * RAD, 0, seed[1] * RAD, 0];
      run();
    };
    rod.addEventListener("pointerup", release);
    rod.addEventListener("pointercancel", release);

    // Start the run once the visitor is on the way down, so it is ready by the time they reach the figures.
    let started = false;
    const go = () => { if (started) return; started = true; run(); startSp(); };
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "1500px 0px" });
      io.observe(document.getElementById("equalise") || root);
    } else go();
    update();
  }

  /* ---------- Table 1: Lyapunov exponents ---------- */

  // As in the IA: perturb θ1 by 10⁻¹⁰ rad and fit a line to ln|Δx| for each state variable, from t = 0 until
  // the difference first reaches 1 (after that it saturates). The slope is λ.
  function lyapunov() {
    const cells = Array.from(document.querySelectorAll("[data-lyap]"));
    if (!cells.length) return;
    const a = [90 * RAD, 0, 180 * RAD, 0], b = [90 * RAD + 1e-10, 0, 180 * RAD, 0];
    const pts = [[], [], [], []], done = [false, false, false, false];
    for (let i = 1; i <= 30000 && done.includes(false); i++) {
      P.step(a, 0.001); P.step(b, 0.001);
      if (i % 10) continue;
      for (let v = 0; v < 4; v++) {
        if (done[v]) continue;
        const d = Math.abs(a[v] - b[v]);
        if (d > 1) { done[v] = true; continue; }
        pts[v].push([i / 1000, Math.log(d || 1e-300)]);
      }
    }
    pts.forEach((p, v) => {
      const n = p.length, mx = p.reduce((s, q) => s + q[0], 0) / n, my = p.reduce((s, q) => s + q[1], 0) / n;
      const slope = p.reduce((s, q) => s + (q[0] - mx) * (q[1] - my), 0) / p.reduce((s, q) => s + (q[0] - mx) ** 2, 0);
      cells.find((c) => c.dataset.lyap === String(v)).textContent = slope.toFixed(4);
    });
  }

  /* ---------- 4. Frequency spectra ---------- */

  // In-place radix-2 FFT (n a power of two).
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }

  function spectra() {
    const root = document.getElementById("spectra");
    if (!root) return;
    const $ = (k) => root.querySelector(`[data-sp="${k}"]`);
    const N = 4096, DT = 0.05, SHOW = 1200; // 204.8 s of motion; the traces show the first 60 s
    const NAMES = ["θ₁ (rad)", "ω₁ (rad/s)", "θ₂ (rad)", "ω₂ (rad/s)"];
    let data = null, arm = 2;

    function compute() {
      const y = [90 * RAD, 0, 180 * RAD, 0], X = [0, 1, 2, 3].map(() => new Float64Array(N));
      for (let k = 0; k < N; k++) {
        for (let v = 0; v < 4; v++) X[v][k] = y[v];
        for (let i = 0; i < DT / 0.001; i++) P.step(y, 0.001);
      }
      data = X.map((x) => {
        const mean = x.reduce((s, v) => s + v, 0) / N, re = Float64Array.from(x, (v) => v - mean), im = new Float64Array(N);
        fft(re, im);
        const power = new Float64Array(N / 2);
        for (let f = 1; f < N / 2; f++) power[f] = re[f] * re[f] + im[f] * im[f];
        const max = Math.max(...power);
        let peak = 1;
        for (let f = 1; f < N / 2; f++) { power[f] /= max; if (power[f] === 1) peak = f; }
        return { x, power, peak: peak / (N * DT) };
      });
      draw();
    }

    function trace(canvas, x) {
      fit(canvas);
      const ctx = canvas.getContext("2d"), u = unit(canvas);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < SHOW; i++) { lo = Math.min(lo, x[i]); hi = Math.max(hi, x[i]); }
      const bx = { l: 40 * u, t: 6 * u, w: canvas.width - 44 * u, h: canvas.height - 12 * u };
      const fmt = (v) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1)).replace("-", "−");
      const { X, Y } = frame(ctx, bx, { u, x0: 0, x1: SHOW - 1, y0: lo, y1: hi, yt: [[lo, fmt(lo)], [hi, fmt(hi)]] });
      ctx.strokeStyle = C.text; ctx.lineWidth = 1.2 * u; ctx.lineJoin = "round"; ctx.beginPath();
      for (let i = 0; i < SHOW; i++) (i ? ctx.lineTo(X(i), Y(x[i])) : ctx.moveTo(X(i), Y(x[i])));
      ctx.stroke();
    }
    function spectrum(canvas, d) {
      fit(canvas);
      const ctx = canvas.getContext("2d"), u = unit(canvas), FMAX = 5;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bx = { l: 40 * u, t: 8 * u, w: canvas.width - 50 * u, h: canvas.height - 30 * u };
      const { X, Y } = frame(ctx, bx, { u, x0: 0, x1: FMAX, y0: -9, y1: 0, yt: [0, -3, -6, -9].map((e) => [e, { pow: e }]), xt: [0, 1, 2, 3, 4, 5].map((v) => [v, v + " Hz"]) });
      const last = Math.min(N / 2 - 1, Math.round(FMAX * N * DT));
      ctx.strokeStyle = C.accent; ctx.lineWidth = 1.2 * u; ctx.lineJoin = "round"; ctx.beginPath();
      for (let f = 1; f <= last; f++) {
        const x = X(f / (N * DT)), y = Y(Math.max(-9, Math.log10(d.power[f] || 1e-12)));
        f > 1 ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
      ctx.strokeStyle = alpha(C.text, 0.6); ctx.lineWidth = u; ctx.setLineDash([3 * u, 3 * u]);
      ctx.beginPath(); ctx.moveTo(X(d.peak), bx.t); ctx.lineTo(X(d.peak), bx.t + bx.h); ctx.stroke(); ctx.setLineDash([]);
    }
    function draw() {
      root.querySelectorAll("[data-arm]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.arm) === arm)));
      const iA = arm === 1 ? 0 : 2, iV = iA + 1;
      $("angle-label").textContent = `${NAMES[iA]}, first 60 s`;
      $("vel-label").textContent = `${NAMES[iV]}, first 60 s`;
      if (!data) return;
      trace($("angle-trace"), data[iA].x); spectrum($("angle-spec"), data[iA]);
      trace($("vel-trace"), data[iV].x); spectrum($("vel-spec"), data[iV]);
      $("angle-peak").textContent = `Strongest frequency ${data[iA].peak.toFixed(3)} Hz (dashed)`;
      $("vel-peak").textContent = `Strongest frequency ${data[iV].peak.toFixed(3)} Hz (dashed)`;
    }
    root.querySelectorAll("[data-arm]").forEach((b) => b.addEventListener("click", () => { arm = Number(b.dataset.arm); draw(); }));
    new ResizeObserver(() => draw()).observe(root);
    draw();
    // About 200,000 RK4 steps: run it once the figure is close, not while the page loads.
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); setTimeout(compute, 0); } }, { rootMargin: "800px 0px" });
      io.observe(root);
    } else compute();
  }

  /* ---------- Start ---------- */

  function start() {
    // Safari can run this script before the stylesheet has arrived, so wait until its colours exist.
    const css = getComputedStyle(document.documentElement);
    if (!css.getPropertyValue("--panel-accent")) { setTimeout(start, 30); return; }
    const v = (n) => css.getPropertyValue(n).trim();
    C = { accent: v("--panel-accent"), forecast: v("--panel-forecast"), text: v("--panel-text"), muted: v("--panel-muted"), dim: v("--panel-dim"), line: v("--panel-line") };
    chaosMap();
    butterfly();
    integrators();
    lyapunov();
    spectra();
    lab(equaliseFigure());
    zoomFigure();
    requestAnimationFrame(tick);
  }
  start();
})();
