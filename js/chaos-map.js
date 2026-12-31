// The chaos map: a grid of double pendulums, one per pixel, started at rest from the angles at that point
// (θ1 across, θ2 up) and coloured by where their arms point. The middle stays smooth (the island of stability)
// while the rest turns to noise. Shared by the pendulum card on the home page (js/pendulum.js) and the
// project page (js/pendulum-page.js). Plain script: sets window.ChaosMap.
//
// It uses Math.sin, which is fast; the map is a picture, so exact runs across browsers do not matter here
// (the numbers on the card and the page come from js/pendulum-physics.js instead).

(function () {
  "use strict";

  const G = 9.81, TAU = Math.PI * 2, RAD = Math.PI / 180;
  const rgb = (hex) => { const n = parseInt(hex.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  // Angular accelerations for equal unit arms and masses, written into acc.
  const acc = new Float64Array(2);
  function f(t1, w1, t2, w2) {
    const d = t2 - t1, sd = Math.sin(d), cd = Math.cos(d), s1 = Math.sin(t1), s2 = Math.sin(t2), den = 2 - cd * cd;
    acc[0] = (w1 * w1 * sd * cd + G * s2 * cd + w2 * w2 * sd - 2 * G * s1) / den;
    acc[1] = (-w2 * w2 * sd * cd + 2 * G * s1 * cd - 2 * w1 * w1 * sd - 2 * G * s2) / den;
  }
  // One RK4 step on the state at s[k..k+3] = θ1, ω1, θ2, ω2.
  function rk4(s, k, h) {
    const q = h / 2, a = s[k], b = s[k + 1], c = s[k + 2], d = s[k + 3];
    f(a, b, c, d); const b1 = acc[0], d1 = acc[1], x2 = b + q * b1, z2 = d + q * d1;
    f(a + q * b, x2, c + q * d, z2); const b2 = acc[0], d2 = acc[1], x3 = b + q * b2, z3 = d + q * d2;
    f(a + q * x2, x3, c + q * z2, z3); const b3 = acc[0], d3 = acc[1], x4 = b + h * b3, z4 = d + h * d3;
    f(a + h * x3, x4, c + h * z3, z4);
    s[k] = a + (h / 6) * (b + 2 * x2 + 2 * x3 + x4);
    s[k + 1] = b + (h / 6) * (b1 + 2 * b2 + 2 * b3 + acc[0]);
    s[k + 2] = c + (h / 6) * (d + 2 * z2 + 2 * z3 + z4);
    s[k + 3] = d + (h / 6) * (d1 + 2 * d2 + 2 * d3 + acc[1]);
  }

  // opts: grid, view (canvases; view may be null), colors { accent, forecast, text, dim } (the --panel-* tokens),
  // n (pixels per side), range { cx, cy, w } (the square of starts shown, centre and width; default the whole
  // turn), end (seconds before it stops), hold (seconds to wait at the end before starting again; null stops),
  // budget (ms of stepping per frame), axes (draw angle labels), font (CSS font for labels), marker (a small cross at
  // the picked start; false for none), playing, driven (the caller steps it with stepTo instead of frame), overlay(ctx,
  // toPx, u) (draws on top), onTime(t), onHover(angles or null), onPick(angles), onClick(angles) (replaces
  // picking). Angles are in radians.
  function ChaosMap(o) {
    const N = o.n, H = 0.01, END = o.end || 60, grid = o.grid, view = o.view, C = o.colors;
    let range = o.range || { cx: 0, cy: 0, w: TAU };
    const s = new Float64Array(4 * N * N);
    const off = document.createElement("canvas");
    off.width = off.height = N;
    const octx = off.getContext("2d"), img = octx.createImageData(N, N);
    const A = rgb(C.accent), B = rgb(C.forecast);
    let t = 0, owed = 0, held = 0, playing = !!o.playing, hover = null, dirty = true;
    let pick = [90 * RAD, 180 * RAD], pend = new Float64Array(4), trail = [], pendOwed = 0;

    // Pixel (i, j): θ1 runs left to right across the range, θ2 bottom to top (j counts from the top).
    function restart() {
      const x0 = range.cx - range.w / 2, y0 = range.cy + range.w / 2;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = 4 * (j * N + i);
        s[k] = x0 + ((i + 0.5) / N) * range.w; s[k + 1] = 0; s[k + 2] = y0 - ((j + 0.5) / N) * range.w; s[k + 3] = 0;
      }
      t = 0; owed = 0; held = 0;
      setPick(pick);
      paint();
      if (o.onTime) o.onTime(t);
    }
    function setPick(p) {
      pick = p;
      pend[0] = p[0]; pend[1] = 0; pend[2] = p[1]; pend[3] = 0;
      trail = []; pendOwed = 0; dirty = true;
    }
    function advance() { for (let k = 0; k < s.length; k += 4) rk4(s, k, H); }
    // Orange where the first arm hangs down, blue where the second does, added together.
    function paint() {
      const px = img.data;
      for (let p = 0, k = 0; p < N * N; p++, k += 4) {
        const u = (1 + Math.cos(s[k])) / 2, v = (1 + Math.cos(s[k + 2])) / 2;
        px[k] = A[0] * u + B[0] * v; px[k + 1] = A[1] * u + B[1] * v; px[k + 2] = A[2] * u + B[2] * v; px[k + 3] = 255;
      }
      octx.putImageData(img, 0, 0);
      dirty = true;
    }

    // Where the square map sits in its canvas: room for labels with axes, otherwise flush left under a thin strip,
    // so the text below lines up with it and the marker at 180° is not cut off at the top.
    const unit = () => grid.width / (grid.clientWidth || 1);
    function box() {
      const u = unit();
      if (!o.axes) { const top = 8 * u; return { l: 0, t: top, side: Math.min(grid.width, grid.height - top), u }; }
      const l = 40 * u, b = 22 * u, top = 10 * u; // room for "−180°" on the left and the marker at the top
      return { l, t: top, side: Math.min(grid.width - l - 4 * u, grid.height - b - top), u };
    }
    const norm = (a) => (a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a); // keeps 180° at the top edge
    // Angles to canvas pixels for the current box.
    const place = (b) => (a1, a2) => [b.l + ((a1 - range.cx) / range.w + 0.5) * b.side, b.t + (0.5 - (a2 - range.cy) / range.w) * b.side];
    function draw() {
      const ctx = grid.getContext("2d"), { l, t: top, side, u } = box();
      ctx.clearRect(0, 0, grid.width, grid.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, l, top, side, side);
      if (o.axes) {
        ctx.font = o.font(10.5 * u); ctx.fillStyle = C.dim; ctx.textBaseline = "top";
        [[-180, "−180°"], [0, "θ₁ 0°"], [180, "180°"]].forEach(([v, text], i) => { ctx.textAlign = ["left", "center", "right"][i]; ctx.fillText(text, l + ((v + 180) / 360) * side, top + side + 6 * u); });
        ctx.textAlign = "right";
        [[180, "180°"], [0, "θ₂"], [-180, "−180°"]].forEach(([v, text], i) => { ctx.textBaseline = ["top", "middle", "bottom"][i]; ctx.fillText(text, l - 6 * u, top + ((180 - v) / 360) * side); });
      }
      // The picked start, and a crosshair under the pointer.
      const toPx = place({ l, t: top, side }), full = range.w >= TAU;
      const mark = (a, b) => (full ? toPx(norm(a), norm(b)) : toPx(a, b));
      if (o.overlay) { ctx.save(); ctx.beginPath(); ctx.rect(l, top, side, side); ctx.clip(); o.overlay(ctx, toPx, u); ctx.restore(); }
      if (o.marker !== false) {
        // A small cross, light over a dark edge so it shows on any colour.
        const [mx, my] = mark(pick[0], pick[1]), r = 5 * u;
        const shape = () => {
          ctx.beginPath();
          ctx.moveTo(mx - r, my - r); ctx.lineTo(mx + r, my + r); ctx.moveTo(mx + r, my - r); ctx.lineTo(mx - r, my + r);
          ctx.stroke();
        };
        ctx.lineCap = "round";
        ctx.strokeStyle = "#000"; ctx.lineWidth = 3.5 * u; shape();
        ctx.strokeStyle = C.text; ctx.lineWidth = 1.5 * u; shape();
      }
      if (hover) {
        const [hx, hy] = mark(hover[0], hover[1]);
        ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = u;
        ctx.beginPath(); ctx.moveTo(hx, top); ctx.lineTo(hx, top + side); ctx.moveTo(l, hy); ctx.lineTo(l + side, hy); ctx.stroke();
      }
      dirty = false;
    }
    // The picked pendulum: pivot in the middle, arms in the map's two colours, its tip's recent path behind it.
    function drawView() {
      if (!view) return;
      const ctx = view.getContext("2d"), side = Math.min(view.width, view.height), cx = view.width / 2, cy = view.height / 2, k = side / 4.4, u = side / 200;
      const at = (x, y) => [cx + x * k, cy + y * k];
      ctx.clearRect(0, 0, view.width, view.height);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.strokeStyle = C.text; ctx.lineWidth = 1.4 * u;
      for (let i = 1; i < trail.length; i++) {
        ctx.globalAlpha = 0.75 * (i / trail.length) ** 1.5;
        ctx.beginPath(); ctx.moveTo(...at(...trail[i - 1])); ctx.lineTo(...at(...trail[i])); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const a = at(Math.sin(pend[0]), Math.cos(pend[0])), b = at(Math.sin(pend[0]) + Math.sin(pend[2]), Math.cos(pend[0]) + Math.cos(pend[2]));
      ctx.lineWidth = 2.2 * u;
      ctx.strokeStyle = C.accent; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(...a); ctx.stroke();
      ctx.strokeStyle = C.forecast; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
      ctx.fillStyle = C.accent; ctx.beginPath(); ctx.arc(a[0], a[1], 5 * u, 0, TAU); ctx.fill();
      ctx.fillStyle = C.forecast; ctx.beginPath(); ctx.arc(b[0], b[1], 5 * u, 0, TAU); ctx.fill();
      ctx.fillStyle = C.dim; ctx.beginPath(); ctx.arc(cx, cy, 2.5 * u, 0, TAU); ctx.fill();
    }

    function at(e) {
      const r = grid.getBoundingClientRect(), q = grid.width / r.width, { l, t: top, side } = box();
      const x = ((e.clientX - r.left) * q - l) / side, y = ((e.clientY - r.top) * q - top) / side;
      if (x < 0 || x > 1 || y < 0 || y > 1) return null;
      return [range.cx + (x - 0.5) * range.w, range.cy + (0.5 - y) * range.w];
    }
    grid.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      hover = at(e); dirty = true;
      if (o.onHover) o.onHover(hover);
    });
    grid.addEventListener("pointerleave", () => { hover = null; dirty = true; if (o.onHover) o.onHover(null); });
    grid.addEventListener("click", (e) => {
      const p = at(e);
      if (!p) return;
      if (o.onClick) { o.onClick(p); return; }
      setPick(p.map((a) => Math.round(a / RAD) * RAD)); // whole degrees, so the label says exactly where it started
      if (o.onPick) o.onPick(pick);
      if (!playing) drawView();
    });

    // fit: resize the canvases to their boxes. Call once a frame while the map is on screen.
    function frame(dt, fit) {
      const resized = [fit(grid), view ? fit(view) : false];
      if (playing && !o.driven) {
        if (t >= END) {
          held += dt;
          if (o.hold != null && held >= o.hold) restart();
        } else {
          // Real time if the device keeps up, otherwise slower: at most `budget` ms of stepping a frame.
          owed += dt;
          const t0 = performance.now();
          while (owed >= H && t < END && performance.now() - t0 < o.budget) { advance(); t += H; owed -= H; }
          owed = Math.min(owed, H);
          paint();
          if (o.onTime) o.onTime(t);
        }
      }
      if (playing && view) {
        for (pendOwed += dt; pendOwed >= 0.001; pendOwed -= 0.001) rk4(pend, 0, 0.001);
        trail.push([Math.sin(pend[0]) + Math.sin(pend[2]), Math.cos(pend[0]) + Math.cos(pend[2])]);
        if (trail.length > 240) trail.shift();
      }
      if (dirty || resized[0]) draw();
      if (playing || resized[1]) drawView();
    }

    // Step until t reaches target or the budget (ms) runs out; for maps that must keep the same time.
    function stepTo(target, budget) {
      const t0 = performance.now(), had = t;
      while (t + H / 2 < Math.min(target, END) && performance.now() - t0 < budget) { advance(); t += H; }
      if (t !== had) paint();
      return t;
    }

    restart();
    return {
      frame, restart, draw, drawView, stepTo,
      setRange(r) { range = r; restart(); },
      get range() { return range; }, get state() { return s; }, get n() { return N; },
      get t() { return t; }, get end() { return END; }, get pick() { return pick; },
      get playing() { return playing; }, set playing(on) { playing = on; },
    };
  }

  window.ChaosMap = ChaosMap;
})();
