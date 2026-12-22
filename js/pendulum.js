// Double-pendulum card: a live pendulum next to the random numbers it produces.
// Same setup as the IA: L = 1 m, m = 1 kg, g = 9.81, RK4 with h = 0.001 s, start
// (90°, 180°) at rest, ω₂ sampled every 3 s for 5000 s, then histogram equalisation.
// The plotted numbers come from a second, fast-forwarded run of the same start.

(function () {
  "use strict";

  const G = 9.81, H = 0.001, SAMPLE_STEPS = 3000, N = 1667, LAGS = 30;
  const RAD = Math.PI / 180;

  /* ---------- Physics (equal unit lengths and masses) ---------- */

  // Browsers round Math.sin differently, and chaos turns that into different numbers and test results.
  // This version uses only arithmetic that is exact by standard, so every browser gets the same run.
  const P1 = 1.5707963267341256, P2 = 6.077100506506192e-11;
  function wave(x, shift) {
    const n = Math.round(x / (Math.PI / 2)), r = x - n * P1 - n * P2, z = r * r, k = (((n + shift) % 4) + 4) % 4;
    const v = k % 2
      ? 1 - z / 2 * (1 - z / 12 * (1 - z / 30 * (1 - z / 56 * (1 - z / 90 * (1 - z / 132 * (1 - z / 182 * (1 - z / 240)))))))
      : r * (1 - z / 6 * (1 - z / 20 * (1 - z / 42 * (1 - z / 72 * (1 - z / 110 * (1 - z / 156 * (1 - z / 210)))))));
    return k < 2 ? v : -v;
  }
  const sin = (x) => wave(x, 0), cos = (x) => wave(x, 1);

  const K = new Float64Array(4);
  function accel(t1, w1, t2, w2) {
    const d = t2 - t1, s = sin(d), c = cos(d), s1 = sin(t1), s2 = sin(t2);
    const den = 2 - c * c;
    K[0] = (w1 * w1 * s * c + G * s2 * c + w2 * w2 * s - 2 * G * s1) / den;
    K[1] = (-w2 * w2 * s * c + 2 * G * s1 * c - 2 * w1 * w1 * s - 2 * G * s2) / den;
  }

  // One RK4 step on y = [θ1, ω1, θ2, ω2], in place.
  function step(y, h) {
    const a = y[0], b = y[1], c = y[2], d = y[3], q = h / 2;
    accel(a, b, c, d);
    const b1 = K[0], d1 = K[1], a2 = b + q * b1, c2 = d + q * d1;
    accel(a + q * b, a2, c + q * d, c2);
    const b2 = K[0], d2 = K[1], a3 = b + q * b2, c3 = d + q * d2;
    accel(a + q * a2, a3, c + q * c2, c3);
    const b3 = K[0], d3 = K[1], a4 = b + h * b3, c4 = d + h * d3;
    accel(a + h * a3, a4, c + h * c3, c4);
    y[0] = a + (h / 6) * (b + 2 * a2 + 2 * a3 + a4);
    y[1] = b + (h / 6) * (b1 + 2 * b2 + 2 * b3 + K[0]);
    y[2] = c + (h / 6) * (d + 2 * c2 + 2 * c3 + c4);
    y[3] = d + (h / 6) * (d1 + 2 * d2 + 2 * d3 + K[1]);
  }

  /* ---------- Numbers and tests ---------- */

  // Histogram equalisation: rank / n, scaled to 0..255. The result is uniform whatever goes in, so a
  // uniformity test would say nothing; only independence is tested.
  function equalise(samples) {
    const n = samples.length, out = new Array(n);
    samples.map((_, i) => i).sort((i, j) => samples[i] - samples[j] || i - j)
      .forEach((i, rank) => { out[i] = Math.floor((rank / n) * 256); });
    return out;
  }

  // How many of the first 30 autocorrelation lags leave the 95 % band. Up to 3 is a pass.
  function lagsOut(v) {
    const n = v.length, mean = v.reduce((a, b) => a + b, 0) / n, x = v.map((a) => a - mean);
    const r0 = x.reduce((a, b) => a + b * b, 0) || 1, bound = 1.96 / Math.sqrt(n);
    let out = 0;
    for (let k = 1; k <= LAGS; k++) {
      let r = 0;
      for (let i = 0; i + k < n; i++) r += x[i] * x[i + k];
      if (Math.abs(r / r0) > bound) out++;
    }
    return out;
  }

  /* ---------- Card ---------- */

  function startCard() {
    const root = document.getElementById("pendulum");
    if (!root) return;
    // Safari can run this script before the stylesheet has arrived, so wait until its colours exist.
    if (!getComputedStyle(document.documentElement).getPropertyValue("--panel-accent")) { setTimeout(startCard, 30); return; }
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rod = root.querySelector(".lab__rod"), plot = root.querySelector(".lab__plot");
    const text = (k) => root.querySelector(`[data-lab="${k}"]`);
    const buttons = Array.from(document.querySelectorAll("[data-start]"));
    const css = getComputedStyle(document.documentElement);
    const color = (name) => css.getPropertyValue(name).trim();
    const C = { accent: color("--panel-accent"), text: color("--panel-text"), dim: color("--panel-dim"), line: color("--panel-line") }; // black panel in both themes

    let start, live, fast, fastSteps, samples, values, trail, held = -1;
    let tried = false; // until the first drag, a ring around the outer weight invites one
    let dirty = true, visible = true, last = 0, owed = 0, shown = 0;

    function reset(deg1, deg2) {
      start = [deg1, deg2];
      live = [deg1 * RAD, 0, deg2 * RAD, 0];
      fast = live.slice();
      fastSteps = 0; owed = 0; shown = 0;
      samples = [fast[3]];
      values = [0];
      trail = [];
      dirty = true;
      if (reduceMotion) { // no movement: draw the first five seconds as one still path
        const y = live.slice();
        for (let i = 0; i < 5000; i++) { if (i % 16 === 0) trail.push(tip(y)); step(y, H); }
      }
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.start === start.join(","))));
      const deg = (a) => Math.round(((a % 360) + 360) % 360) + "°";
      text("start").textContent = `Start ${deg(deg1)}, ${deg(deg2)}`;
      report();
    }

    const joint = (y) => [Math.sin(y[0]), Math.cos(y[0])];
    const tip = (y) => [Math.sin(y[0]) + Math.sin(y[2]), Math.cos(y[0]) + Math.cos(y[2])];

    function report() {
      const n = samples.length;
      if (n < 100) {
        text("n").textContent = `${n} numbers`;
        text("test").textContent = "Collecting";
        text("test").classList.remove("is-fail");
        return;
      }
      const out = lagsOut(values);
      text("n").textContent = `${n} numbers`;
      text("test").textContent = n < N ? "Testing" : out <= 3 ? "No pattern found" : "Pattern found";
      text("test").classList.toggle("is-fail", n >= N && out > 3);
    }

    // Advance the fast run by about one number per frame, within a time budget.
    // With reduced motion there is nothing to animate, so finish quickly and draw once.
    function collect() {
      if (samples.length >= N) return;
      const t0 = performance.now(), had = samples.length;
      do {
        for (let i = 0; i < 250; i++) step(fast, H);
        fastSteps += 250;
        if (fastSteps % SAMPLE_STEPS === 0) samples.push(fast[3]);
      } while (samples.length < N && (reduceMotion || samples.length === had) && performance.now() - t0 < (reduceMotion ? 10 : 6));
      if (samples.length === had) return;
      const done = samples.length === N;
      if (reduceMotion && !done) return;
      values = equalise(samples);
      if (done || samples.length - shown >= 12) { shown = samples.length; report(); }
      drawPlot();
    }

    function fit(canvas) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h || (canvas.width === w && canvas.height === h)) return false;
      canvas.width = w; canvas.height = h;
      return true;
    }

    // Metres to canvas pixels: the pivot sits in the middle, full reach is 2 m.
    const view = () => ({ cx: rod.width / 2, cy: rod.height / 2, k: Math.min(rod.width, rod.height) / 4.3 });

    function drawRod() {
      const ctx = rod.getContext("2d"), { cx, cy, k } = view(), u = k / 40;
      const at = (p) => [cx + p[0] * k, cy + p[1] * k];
      ctx.clearRect(0, 0, rod.width, rod.height);
      ctx.lineCap = "round";
      ctx.strokeStyle = C.accent;
      ctx.lineWidth = 1.5 * u;
      for (let i = 1; i < trail.length; i++) {
        ctx.globalAlpha = reduceMotion ? 0.6 : 0.8 * (i / trail.length) ** 1.5;
        ctx.beginPath();
        ctx.moveTo(...at(trail[i - 1]));
        ctx.lineTo(...at(trail[i]));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const a = at(joint(live)), b = at(tip(live));
      ctx.strokeStyle = C.text;
      ctx.lineWidth = 2 * u;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(...a); ctx.lineTo(...b); ctx.stroke();
      const dot = (p, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(p[0], p[1], r * u, 0, 7); ctx.fill(); };
      dot([cx, cy], 2.5, C.dim);
      dot(a, held === 0 ? 7 : 5.5, C.text);
      dot(b, held === 1 ? 7 : 5.5, C.accent);
      if (tried) return;
      const f = reduceMotion ? 0.4 : (performance.now() / 1800) % 1;
      ctx.strokeStyle = C.accent;
      ctx.globalAlpha = 0.8 * (1 - f);
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath(); ctx.arc(b[0], b[1], (6 + 14 * f) * u, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1;
    }

    function drawPlot() {
      const ctx = plot.getContext("2d"), s = Math.min(plot.width, plot.height);
      const x0 = (plot.width - s) / 2, y0 = (plot.height - s) / 2, r = Math.max(1.5, s / 110);
      const px = (v) => x0 + r + (v / 256) * (s - 3 * r), py = (v) => y0 + s - 2 * r - (v / 256) * (s - 3 * r);
      ctx.clearRect(0, 0, plot.width, plot.height);
      ctx.strokeStyle = C.line;
      ctx.lineWidth = Math.max(1, s / 220);
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, s - 1, s - 1);
      ctx.fillStyle = C.text;
      ctx.globalAlpha = 0.6;
      const n = values.length, fresh = samples.length < N ? 12 : 0; // newest numbers in the accent colour
      for (let i = 0; i + 1 < n; i++) {
        if (i === n - 1 - fresh) { ctx.fillStyle = C.accent; ctx.globalAlpha = 1; }
        const q = ctx.globalAlpha === 1 ? r * 1.8 : r;
        ctx.fillRect(px(values[i]), py(values[i + 1]), q, q);
      }
      ctx.globalAlpha = 1;
    }

    /* Drag either bob; letting go starts a new run from rest. */

    function local(e) {
      const b = rod.getBoundingClientRect(), { cx, cy, k } = view(), q = rod.width / b.width;
      return { x: ((e.clientX - b.left) * q - cx) / k, y: ((e.clientY - b.top) * q - cy) / k, reach: (24 * q) / k };
    }
    function hit(e) {
      const p = local(e), near = (o) => Math.hypot(p.x - o[0], p.y - o[1]);
      const d1 = near(joint(live)), d2 = near(tip(live));
      return Math.min(d1, d2) > p.reach ? -1 : d2 <= d1 ? 1 : 0;
    }
    rod.addEventListener("touchstart", (e) => { // keep page scrolling unless a bob is grabbed
      if (hit(e.touches[0]) >= 0) e.preventDefault();
    }, { passive: false });
    rod.addEventListener("pointerdown", (e) => {
      if (held >= 0 || !e.isPrimary || e.button !== 0 || e.ctrlKey) return; // no second finger, no right-click
      held = hit(e);
      if (held < 0) return;
      tried = true;
      rod.setPointerCapture(e.pointerId);
      live[1] = live[3] = 0;
      trail = [];
      dirty = true;
    });
    rod.addEventListener("pointermove", (e) => {
      if (!e.isPrimary) return;
      if (held < 0) { rod.style.cursor = hit(e) >= 0 ? "grab" : ""; return; }
      const p = local(e), o = held ? joint(live) : [0, 0];
      rod.style.cursor = "grabbing";
      live[held * 2] = Math.atan2(p.x - o[0], p.y - o[1]);
      dirty = true;
    });
    const release = (e) => {
      if (held < 0 || !e.isPrimary) return;
      held = -1;
      rod.style.cursor = "";
      reset(live[0] / RAD, live[2] / RAD);
    };
    rod.addEventListener("pointerup", release);
    rod.addEventListener("pointercancel", release);
    buttons.forEach((b) => b.addEventListener("click", () => { held = -1; reset(...b.dataset.start.split(",").map(Number)); }));

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; }).observe(root);
    }

    function loop(now) {
      requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      if (!visible) return;
      const resized = [fit(rod), fit(plot)];
      if (resized[1]) drawPlot();
      if (held < 0) {
        if (!reduceMotion) {
          for (owed += dt; owed >= H; owed -= H) step(live, H);
          trail.push(tip(live));
          if (trail.length > 300) trail.shift();
          dirty = true;
        }
        collect();
      }
      if (dirty || resized[0]) { drawRod(); dirty = false; }
    }

    reset(90, 180);
    requestAnimationFrame(loop);
  }

  startCard();
})();
