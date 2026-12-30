// The HemoCast project page (hemocast/index.html).
// 1. Viewer: one slice of a scan, measured against two forecasts, with intensity and error curves.
// 4. Preprocessing: before and after, wiped by a range input.
// All colours are the --panel-* tokens, since every figure sits on a dark panel.

(function () {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

  // The menu gets its soft backdrop once the page scrolls, as on the home page.
  const header = $(".site-header");
  let scrolled = null;
  const onScroll = () => { if (scrolled !== window.scrollY > 24) header.classList.toggle("is-scrolled", (scrolled = window.scrollY > 24)); };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- 1. Viewer ---------- */

  // Mean intensity of the brain in the slice and mean absolute error against the measured frame, both in % of the
  // gray scale, measured from the images shown (scan.webp). The forecasts cover frames 10 to 18.
  const MEASURED = [55.8, 56, 56.1, 55.5, 55.7, 57.7, 62.4, 67.3, 68.6, 66.7, 64.4, 62.6, 60.6, 59.3, 58.5, 57.7, 58.2, 58.9];
  const NETS = {
    a: { colour: "accent", mean: [66.7, 64, 61.6, 60.1, 59.2, 58.8, 58.2, 58.5, 58.6], err: [2.2, 2.4, 2.6, 2.3, 2.1, 2, 2.2, 2, 2.2] },
    b: { colour: "forecast", mean: [65.1, 63, 61, 58.9, 57.9, 57.7, 57, 57.1, 57.3], err: [3.5, 3.4, 3.3, 3.1, 2.8, 2.4, 2.8, 2.8, 3.2] },
  };
  // The image sheet: 9 frames across, 208 x 252 px each; rows are frames 1 to 9, frames 10 to 18 and the two forecasts.
  const W = 208, H = 252, ROW = { input: 0, measured: 1, a: 2, b: 3 };

  let C = null; // panel colours, read once the stylesheet is there
  const rgb = (hex) => { const n = parseInt(hex.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mono = (px) => `${px}px "IBM Plex Mono", ui-monospace, monospace`;
  function fit(canvas) { // size to its box in device pixels, at most 2x
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w / dpr, h / dpr);
    return { ctx, W: w / dpr, H: h / dpr };
  }
  function line(ctx, pts, colour, width = 2, dash = []) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineJoin = ctx.lineCap = "round"; ctx.setLineDash(dash);
    ctx.stroke(); ctx.setLineDash([]);
  }

  const viewer = (function () {
    const root = $("#viewer"), part = (n) => $(`[data-fv="${n}"]`, root), plot = $(".fv__plot", root), time = part("time"), play = part("play"), error = part("error");
    const view = (n) => $(`[data-view="${n}"]`, root).getContext("2d", { willReadFrequently: true });
    const measured = view("measured"), views = { a: view("a"), b: view("b") }, sheet = new Image();
    let t = 10, showError = false, timer = 0, box = null;

    const frame = (ctx, row, col) => ctx.drawImage(sheet, col * W, row * H, W, H, 0, 0, W, H);
    // Paint |forecast - measured|, three times amplified, in the network's colour over a dimmed forecast.
    function paintError(ctx, truth, colour) {
      const a = ctx.getImageData(0, 0, W, H), d = a.data;
      for (let i = 0; i < d.length; i += 4) {
        const e = Math.min(1, (3 * Math.abs(d[i] - truth[i])) / 255), g = d[i] * 0.25;
        for (let k = 0; k < 3; k++) d[i + k] = g * (1 - e) + colour[k] * e;
      }
      ctx.putImageData(a, 0, 0);
    }
    // The rights go into the picture itself, so they stay with a saved copy.
    function sign(ctx) {
      ctx.font = mono(9); ctx.fillStyle = C.dim; ctx.textAlign = "right"; ctx.textBaseline = "alphabetic";
      ctx.fillText("© Simon Ma", W - 4, H - 4);
    }

    function draw() {
      if (!C) return;
      const future = t > 9, col = (t - 1) % 9;
      if (sheet.complete && sheet.naturalWidth) {
        frame(measured, future ? ROW.measured : ROW.input, col);
        const truth = future && showError ? measured.getImageData(0, 0, W, H).data : null;
        for (const n in views) {
          frame(views[n], future ? ROW[n] : ROW.input, col);
          if (truth) paintError(views[n], truth, rgb(C[NETS[n].colour]));
          views[n].canvas.style.opacity = future ? 1 : 0.35;
          sign(views[n]);
        }
        sign(measured);
      }
      for (const n in NETS) $(`[data-err="${n}"]`, root).textContent = future && showError ? `${NETS[n].err[col].toFixed(1)}%` : "";
      part("title").textContent = showError ? "Mean absolute error" : "Mean intensity";
      part("frame").textContent = `Frame ${t} of 18`;
      time.value = t;
      drawPlot();
    }

    function drawPlot() {
      const { ctx, W: w, H: h } = fit(plot);
      if (!w) return;
      const L = 34, R = 10, T = 22, B = 24, [lo, hi, ticks] = showError ? [0, 4.4, [0, 2, 4]] : [50, 72, [50, 60, 70]];
      const x = (f) => L + ((f - 1) / 17) * (w - L - R), y = (v) => T + ((hi - v) / (hi - lo)) * (h - T - B);
      box = { L, w: w - L - R };
      ctx.font = mono(11); ctx.textBaseline = "middle";
      ctx.fillStyle = C.line; ctx.globalAlpha = 0.28; ctx.fillRect(L, T, x(9.5) - L, h - T - B); ctx.globalAlpha = 1;
      for (const v of ticks) {
        line(ctx, [[L, y(v)], [w - R, y(v)]], C.line, 1);
        ctx.fillStyle = C.dim; ctx.textAlign = "right"; ctx.fillText(v + "%", L - 6, y(v));
      }
      ctx.textAlign = "center";
      for (const f of [1, 5, 9, 13, 18]) ctx.fillText(f, x(f), h - 10);
      ctx.fillText("input", (x(1) + x(9.5)) / 2, 10);
      ctx.fillText("forecast", (x(9.5) + x(18)) / 2, 10);
      line(ctx, [[x(t), T], [x(t), h - B]], C.muted, 1);
      const dots = showError ? [] : [[MEASURED[t - 1], C.text]];
      if (!showError) line(ctx, MEASURED.map((v, i) => [x(i + 1), y(v)]), C.text, 2);
      for (const n in NETS) {
        const c = C[NETS[n].colour], values = showError ? NETS[n].err : NETS[n].mean, pts = values.map((v, i) => [x(i + 10), y(v)]);
        if (!showError) line(ctx, [[x(9), y(MEASURED[8])], pts[0]], c, 1.5, [2, 4]);
        line(ctx, pts, c, 2);
        if (t > 9) dots.push([values[t - 10], c]);
      }
      for (const [v, c] of dots) { ctx.beginPath(); ctx.arc(x(t), y(v), 4.5, 0, 7); ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = C.panel; ctx.lineWidth = 2; ctx.stroke(); }
    }

    function stop() { clearInterval(timer); timer = 0; play.textContent = "Play"; }
    function start() {
      if (t === 18) t = 1;
      play.textContent = "Pause";
      timer = setInterval(() => { t++; draw(); if (t === 18) stop(); }, 350);
      draw();
    }
    const go = (f) => { stop(); t = Math.max(1, Math.min(18, Math.round(f))); draw(); };

    play.addEventListener("click", () => (timer ? stop() : start()));
    error.addEventListener("click", () => {
      showError = !showError;
      error.setAttribute("aria-pressed", String(showError));
      if (showError && t < 10) go(10); else draw();
    });
    time.addEventListener("input", () => go(Number(time.value)));
    const scrub = (e) => { if (box) go(1 + (17 * (e.clientX - plot.getBoundingClientRect().left - box.L)) / box.w); };
    plot.addEventListener("pointerdown", (e) => { plot.setPointerCapture(e.pointerId); scrub(e); });
    plot.addEventListener("pointermove", (e) => { if (e.buttons) scrub(e); });
    sheet.onload = draw;
    sheet.src = new URL("../assets/img/hemocast/scan.webp", location.href).href;
    return { draw, plot };
  })();

  /* ---------- 4. Preprocessing ---------- */

  (function () {
    const root = $("#pipeline"), part = (n) => $(`[data-pp="${n}"]`, root), wipe = $(".pp__wipe", root), before = part("before"), after = part("after"), cut = part("cut");
    const ALT = {
      denoise: [before.alt, after.alt],
      brain: ["Inferior CT slice with skull, eyes and cerebellum", "The same slice with only the brain and the cerebellum left"],
      align: ["Two frames of a scan laid over each other, with gray edges where they do not match", "The same frames after registration, matching almost everywhere"],
    };
    const buttons = $$("[data-step]", root), texts = $$("[data-text]", root);
    buttons.forEach((b) => b.addEventListener("click", () => {
      const name = b.dataset.step;
      buttons.forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      texts.forEach((t) => (t.hidden = t.dataset.text !== name));
      before.src = `../assets/img/hemocast/${name}-before.webp`; after.src = `../assets/img/hemocast/${name}-after.webp`;
      [before.alt, after.alt] = ALT[name];
    }));
    cut.addEventListener("input", () => wipe.style.setProperty("--cut", cut.value + "%"));
  })();

  /* ---------- Start ---------- */

  // On a first visit Safari can run this before the stylesheet has arrived, so wait for the colours.
  function start() {
    const css = getComputedStyle(document.documentElement), get = (n) => css.getPropertyValue(n).trim();
    if (!get("--panel-accent")) return void requestAnimationFrame(start);
    C = { panel: get("--panel"), text: get("--panel-text"), muted: get("--panel-muted"), dim: get("--panel-dim"), line: get("--panel-line"), accent: get("--panel-accent"), forecast: get("--panel-forecast") };
    viewer.draw();
    new ResizeObserver(viewer.draw).observe(viewer.plot);
    if (document.fonts) document.fonts.ready.then(viewer.draw);
  }
  start();
})();
