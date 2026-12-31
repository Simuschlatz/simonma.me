// HemoCast card: the workflow as one continuous shot.
//   play      one slice of the measured scan as a video
//   turn      the camera swings round and the frames slide apart along a time axis
//   rows      the camera faces front again and the frames line up above a network
//   flow      every pixel travels from a measured frame (which stays) through the network
//             and lands in a forecast frame below it
//   join/back both rows fold into one stack on the time axis, then into a video
//   compare   the result plays next to the ground truth
// The network is a generic drawing, not the real architecture.
// draw(t) depends only on t, so any moment of the loop can be drawn on its own.

(function () {
  "use strict";

  const root = document.getElementById("hemocast");
  if (!root) return;
  const canvas = root.querySelector(".frames__canvas"), ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Data ---------- */

  // Sheet of 9 x 3 frames, 200 x 250 px each: measured 1-9, ground truth 10-18, forecast 10-18.
  const sheet = new Image();
  const SW = 200, SH = 250, N = 9;
  const MEASURED = 0, TRUTH = 1, FORECAST = 2;

  /* ---------- Timeline: start and length in seconds ---------- */

  const T = {
    play: [0.3, 2.6], turn: [3, 1.5], rows: [5.4, 1.4], flow: [6.9, 5.6],
    join: [12.9, 1.2], back: [14.8, 1.3], rewind: [16.1, 0.5], compare: [16.7, 4.3],
  };
  const LOOP = 22, STILL = 10.2; // STILL is the moment shown with reduced motion

  /* ---------- Helpers ---------- */

  const css = getComputedStyle(document.documentElement);
  const rgb = (name) => css.getPropertyValue(name).trim().match(/\w\w/g).map((h) => parseInt(h, 16));
  const WARM = [], COOL = [], TEXT = [], MUTED = []; // filled in start()
  const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0, a).toFixed(3)})`;
  const mix = (a, b, f) => a + (b - a) * f;
  const ramp = (t, from, len) => Math.max(0, Math.min(1, (t - from) / len));
  const ease = (f) => f * f * f * (10 + f * (6 * f - 15)); // gentle start and stop
  const phase = (t, name) => ramp(t, T[name][0], T[name][1]);
  const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

  /* ---------- Pixels and network ---------- */

  // Each grain is one pixel: it leaves measured frame `from`, passes one node per layer, and lands at
  // the same spot in forecast frame `to`, changing from the first grey value to the second on the way.
  const COLS = 44, ROWS = 55;
  const LAYERS = [36, 26, 26, 36], PORTS = LAYERS[0] / N;
  const SWEEP = 1.5, JITTER = 0.3, DROP = 0.85, HOP = 0.42, TRIP = 2 * DROP + 3 * HOP, LAG = 0.1; // seconds
  let grains = [], edges = [];

  function makeGrains() {
    const c = document.createElement("canvas");
    c.width = COLS * N; c.height = ROWS * 3;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    g.drawImage(sheet, 0, 0, c.width, c.height);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    const at = (kind, i, x, y) => 4 * ((kind * ROWS + y) * c.width + i * COLS + x);
    const near = (l, x, spread, h) => Math.max(0, Math.min(LAYERS[l] - 1, Math.round(x * (LAYERS[l] - 1) + (h - 0.5) * spread)));
    const seen = new Set();
    let n = 0;
    for (let from = 0; from < N; from++) {
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const a = at(MEASURED, from, x, y);
          if (data[a + 3] < 128) continue;
          n++;
          const to = Math.floor(hash(n) * N), port = Math.min(PORTS - 1, Math.floor((x / COLS) * PORTS));
          const way = from * 100 + port * 10 + to, u = (from + 0.5) / N, v = (to + 0.5) / N; // grains with the same way share a path
          const nodes = [from * PORTS + port, near(1, mix(u, v, 0.33), 7, hash(way)), near(2, mix(u, v, 0.67), 7, hash(way + 7000)), to * PORTS + port];
          for (let l = 0; l < 3; l++) seen.add(`${l},${nodes[l]},${nodes[l + 1]}`);
          grains.push({
            from, to, nodes, u: (x + 0.5) / COLS, v: (y + 0.5) / ROWS, drift: hash(n + 0.5) - 0.5,
            start: T.flow[0] + SWEEP * (1 - y / ROWS) + JITTER * hash(n + 0.25), // lower rows leave first
            dark: data[a] / 255, light: data[at(FORECAST, to, x, y)] / 255,
          });
        }
      }
    }
    edges = Array.from(seen, (k) => k.split(",").map(Number));
  }
  // When row v (0 top, 1 bottom) of forecast frame i has arrived: from the bottom up, frame by frame.
  const landed = (i, v) => T.flow[0] + SWEEP * (1 - v) + JITTER / 2 + TRIP + LAG * i;

  /* ---------- Layout ---------- */

  let W = 0, H = 0, px = 1, base = 0, row = null, nodes = [], light = null, box = null; // box: where grains are, [x, y, w, h]
  const glass = document.createElement("canvas"); // the grains are added up here, then laid over the scene

  function layout() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h || (w === W && h === H && dpr === px)) return false;
    canvas.width = W = w; canvas.height = H = h; px = dpr;
    base = 0.46 * H; // frame height at zoom 1
    const gap = 3 * px, fw = (W - 24 * px - gap * (N - 1)) / N, fh = fw / 0.8;
    row = { h: fh, x: (i) => 12 * px + fw / 2 + i * (fw + gap), top: 10 * px + fh / 2, bottom: H - 27 * px - fh / 2 };
    const y0 = row.top + fh / 2 + 24 * px, y1 = row.bottom - fh / 2 - 24 * px;
    glass.width = W; glass.height = H;
    light = glass.getContext("2d").createImageData(W, H);
    new Uint32Array(light.data.buffer).fill(0xff000000);
    box = null;
    // Outer layers have their ports right under and above the frames.
    nodes = LAYERS.map((count, l) => Array.from({ length: count }, (_, n) => ({
      x: l % 3 ? mix(row.x(0), row.x(N - 1), n / (count - 1)) : row.x(Math.floor(n / PORTS)) + (((n % PORTS) + 0.5) / PORTS - 0.5) * 0.92 * fw,
      y: mix(y0, y1, l / 3),
    })));
    return true;
  }

  // Compare view: two frames side by side.
  function side() {
    const h = Math.min(0.68 * H, (W / 2 - 22 * px) / 0.8), dx = h * 0.4 + 10 * px;
    return { h, y: 14 * px + h / 2, left: W / 2 - dx, right: W / 2 + dx };
  }

  /* ---------- Frame placement ----------
     A placement is three corners: top left, top right, bottom left. Frames move between
     views by interpolating their corners. */

  const flat = (cx, cy, h) => [{ x: cx - 0.4 * h, y: cy - h / 2 }, { x: cx + 0.4 * h, y: cy - h / 2 }, { x: cx - 0.4 * h, y: cy + h / 2 }];
  const between = (p, q, f) => p.map((c, k) => ({ x: mix(c.x, q[k].x, f), y: mix(c.y, q[k].y, f) }));
  const on = (p, u, v) => ({ x: p[0].x + (p[1].x - p[0].x) * u + (p[2].x - p[0].x) * v, y: p[0].y + (p[1].y - p[0].y) * u + (p[2].y - p[0].y) * v });

  // Camera on a stack of `count` frames standing along the time axis; turned: 0 faces it, 1 views it from the side.
  function camera(count, yaw, zoom, turned, from) {
    const spread = ((W - 36 * px) / zoom - 0.8 * base * Math.cos(yaw)) / ((count - 1) * Math.sin(yaw));
    const a = yaw * turned, p = 0.2 * turned, z = mix(from.h / base, zoom, turned);
    const cos = Math.cos(a), sin = Math.sin(a), cp = Math.cos(p), sp = Math.sin(p);
    const cx = mix(from.x, W / 2, turned), cy = mix(from.y, (H - 18 * px) / 2, turned);
    return (u, v, i) => { // u, v from 0 to 1 across the frame, i in frame steps
      const X = (u - 0.5) * 0.8 * base, Y = (v - 0.5) * base, Z = (i - (count - 1) / 2) * spread * turned;
      return { x: cx + (X * cos + Z * sin) * z, y: cy + (Y * cp + (Z * cos - X * sin) * sp) * z };
    };
  }
  const stackCam = (t) => camera(N, 1, 1.25, ease(phase(t, "turn")), { x: W / 2, y: (H - 18 * px) / 2, h: 0.79 * H });
  const joinCam = (t) => { const s = side(); return camera(2 * N, 1.15, 1.2, 1 - ease(phase(t, "back")), { x: s.left, y: s.y, h: s.h }); };
  const corners = (cam, i) => [cam(0, 0, i), cam(1, 0, i), cam(0, 1, i)];

  // Where frame i (0-8 measured, 9-17 forecast) is at time t.
  function place(i, t) {
    const inRow = flat(row.x(i % N), i < N ? row.top : row.bottom, row.h);
    if (t >= T.join[0]) return between(inRow, corners(joinCam(t), i), ease(ramp(t, T.join[0] + 0.012 * i, T.join[1] - 0.22)));
    if (i >= N) return inRow;
    const lined = ease(ramp(t, T.rows[0] + 0.03 * i, T.rows[1] - 0.25));
    return lined === 1 ? inRow : between(corners(stackCam(t), i), inRow, lined);
  }

  /* ---------- Drawing ---------- */

  const tile = (kind, col, x, y, w, h) => ctx.drawImage(sheet, col * SW, kind * SH, SW, SH, x, y, w, h);
  function path(points, closed) {
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (closed) ctx.closePath();
  }
  function stroke(points, style, width, closed) {
    ctx.strokeStyle = style; ctx.lineWidth = width * px;
    path(points, closed); ctx.stroke();
  }
  const dot = (p, r, style) => { ctx.fillStyle = style; ctx.beginPath(); ctx.arc(p.x, p.y, r * px, 0, 7); ctx.fill(); };
  const outline = (p) => [on(p, 0, 0), on(p, 1, 0), on(p, 1, 1), on(p, 0, 1)];
  function inFrame(p, fn) { // run fn with (0,0)-(1,1) mapped onto the frame
    ctx.save();
    ctx.transform(p[1].x - p[0].x, p[1].y - p[0].y, p[2].x - p[0].x, p[2].y - p[0].y, p[0].x, p[0].y);
    fn();
    ctx.restore();
  }
  function caption(text, x, color, alpha, align) {
    ctx.font = `${11 * px}px "IBM Plex Mono", monospace`;
    ctx.textAlign = align || "left";
    ctx.fillStyle = rgba(color, alpha);
    ctx.fillText(text, x, H - 9 * px);
  }

  // Video of frames 0-17; f is a fractional frame number. Neighbouring frames cross-fade.
  function video(x, y, h, f, future) {
    const w = 0.8 * h, i = Math.min(2 * N - 1, Math.floor(f)), k = f - i;
    const show = (n) => tile(n < N ? MEASURED : future, n % N, x - w / 2, y - h / 2, w, h);
    if (i === 2 * N - 1) { show(i); return; }
    ctx.globalCompositeOperation = "lighter"; // the two add up to one full frame, edges included
    ctx.globalAlpha = 1 - k; show(i);
    ctx.globalAlpha = k; show(i + 1);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  }

  function drawFrames(t) {
    const edge = ease(phase(t, "turn")) * (1 - ease(phase(t, "back")));
    const slots = ramp(t, T.rows[0] + 0.9, 0.5);
    // At both ends of the stack only its top frame is seen; the ones behind it fade in and out.
    const top = t < T.join[0] ? N - 1 : 2 * N - 1, behind = Math.min(1, 8 * edge);
    for (let i = 0; i < 2 * N; i++) {
      const p = i < N || slots ? place(i, t) : null;
      if (!p) break;
      ctx.globalAlpha = i === top ? 1 : behind;
      if (i < N) {
        inFrame(p, () => tile(MEASURED, i, 0, 0, 1, 1));
        stroke(outline(p), rgba(MUTED, 0.35 * edge), 0.8, true);
      } else {
        const k = i - N, done = ramp(t, landed(k, 0), 0.3);
        inFrame(p, () => {
          if (done === 1) { tile(FORECAST, k, 0, 0, 1, 1); return; }
          for (let r = 0, R = 25; r < R; r++) { // strips appear as their grains land
            ctx.globalAlpha = ramp(t, landed(k, (r + 0.5) / R) - 0.15, 0.4);
            if (ctx.globalAlpha) ctx.drawImage(sheet, k * SW, FORECAST * SH + (r * SH) / R, SW, SH / R, 0, r / R, 1, 1 / R);
          }
          ctx.globalAlpha = 1;
        });
        ctx.setLineDash([3 * px, 3 * px]);
        stroke(outline(p), rgba(COOL, slots * edge * (0.35 + 0.35 * done)), 0.9, true);
        ctx.setLineDash([]);
      }
    }
  }

  // Arrow under a stack, so its frames read as moments in time.
  function drawAxis(t) {
    const first = ramp(t, T.turn[0] + 0.9, 0.4) * (1 - ramp(t, T.rows[0], 0.25));
    const second = ramp(t, T.join[0] + 0.85, 0.25) * (1 - ramp(t, T.back[0], 0.2)), alpha = first || second;
    if (!alpha) return;
    const cam = first ? stackCam(t) : joinCam(t), a = cam(0.5, 1.1, -0.4), b = cam(0.5, 1.1, (first ? N : 2 * N) - 0.6);
    const d = Math.hypot(b.x - a.x, b.y - a.y), u = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
    const tip = (k) => ({ x: b.x - (5 * u.x - 3 * k * u.y) * px, y: b.y - (5 * u.y + 3 * k * u.x) * px });
    stroke([a, b], rgba(MUTED, 0.7 * alpha), 1);
    stroke([tip(1), b, tip(-1)], rgba(MUTED, 0.9 * alpha), 1);
    ctx.font = `${10 * px}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "left";
    ctx.fillStyle = rgba(MUTED, alpha);
    ctx.fillText("time", a.x, a.y + 13 * px);
  }

  // Add up all grains in flight. Each one is spread over 2 x 2 pixels, so slow motion stays smooth.
  // Returns how busy every node is. Only the rectangle the grains cover (box) is cleared, sent to the
  // glass canvas and laid over the scene, so a frame costs about what the grains cover, not the whole card.
  function flow(t) {
    const busy = LAYERS.map((n) => new Float32Array(n)), out = light.data, words = new Uint32Array(out.buffer);
    if (box) for (let y = box[1]; y < box[1] + box[3]; y++) words.fill(0xff000000, y * W + box[0], y * W + box[0] + box[2]);
    let left = W, top = H, right = -1, bottom = -1;
    const fw = 0.8 * row.h, gain = 150 * Math.max(1, px * 0.9);
    for (const g of grains) {
      const age = t - g.start;
      if (age <= 0 || age >= TRIP + LAG * g.to + 0.25) continue;
      const a = nodes[0][g.nodes[0]], d = nodes[3][g.nodes[3]], side = g.drift * 1.6 * px;
      let x, y, glow = 1, cool = 0;
      if (age < DROP) { // falls out of its frame, speeding up towards the node
        const f = age / DROP, q = f * f;
        x = mix(row.x(g.from) + (g.u - 0.5) * fw, a.x + side, ease(f)); y = mix(row.top + (g.v - 0.5) * row.h, a.y, q);
        glow = Math.min(1, 3 * f);
      } else if (age < DROP + 3 * HOP) {
        const h = (age - DROP) / HOP, l = Math.min(2, Math.floor(h)), f = h - l, p = nodes[l][g.nodes[l]], q = nodes[l + 1][g.nodes[l + 1]];
        x = mix(p.x, q.x, f) + side; y = mix(p.y, q.y, f);
        cool = Math.sin((Math.PI * h) / 3);
        if (f < 0.2) busy[l][g.nodes[l]] += 1 - f / 0.2;
        if (l === 2 && f > 0.8) busy[3][g.nodes[3]] += (f - 0.8) / 0.2;
      } else { // slows down into its place in the forecast frame
        const f = Math.min(1, (age - DROP - 3 * HOP) / (DROP + LAG * g.to)), q = 1 - (1 - f) * (1 - f);
        x = mix(d.x + side, row.x(g.to) + (g.u - 0.5) * fw, ease(f)); y = mix(d.y, row.bottom + (g.v - 0.5) * row.h, q);
        glow = 1 - ramp(age, TRIP + LAG * g.to - 0.1, 0.35);
      }
      const v = gain * glow * (0.15 + 0.85 * mix(g.dark, g.light, Math.min(1, age / TRIP)));
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      if (x0 < 0 || y0 < 0 || x0 >= W - 2 || y0 >= H - 2) continue;
      if (x0 < left) left = x0;
      if (x0 > right) right = x0;
      if (y0 < top) top = y0;
      if (y0 > bottom) bottom = y0;
      const red = v * (1 - 0.6 * cool), green = v * (1 - 0.15 * cool);
      for (let k = 0; k < 4; k++) {
        const w = (k & 1 ? fx : 1 - fx) * (k & 2 ? fy : 1 - fy), o = 4 * ((y0 + (k >> 1)) * W + x0 + (k & 1));
        out[o] += red * w; out[o + 1] += green * w; out[o + 2] += v * w;
      }
    }
    box = right < 0 ? null : [left, top, right - left + 2, bottom - top + 2];
    if (box) glass.getContext("2d").putImageData(light, 0, 0, ...box);
    return busy;
  }

  // Thin rings joined by hairlines; a ring fills with light as grains pass through it.
  function drawNetwork(t) {
    const shown = ease(ramp(t, T.rows[0] + 0.7, 0.8)) * (1 - ramp(t, T.join[0], 0.4));
    if (!shown) return;
    [WARM, COOL].forEach((color, sign) => { // connection colours stand for weights of either sign
      ctx.strokeStyle = rgba(color, 0.13 * shown); ctx.lineWidth = 0.5 * px;
      ctx.beginPath();
      edges.forEach(([l, a, b], k) => {
        if ((hash(k) < 0.35 ? 0 : 1) !== sign) return;
        ctx.moveTo(nodes[l][a].x, nodes[l][a].y); ctx.lineTo(nodes[l + 1][b].x, nodes[l + 1][b].y);
      });
      ctx.stroke();
    });
    const busy = t > T.flow[0] && t < T.join[0] ? flow(t) : null;
    if (busy && box) {
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(glass, ...box, ...box);
      ctx.globalCompositeOperation = "source-over";
    }
    const r = 1.7;
    nodes.forEach((layer, l) => layer.forEach((p, n) => {
      const a = busy ? 1 - Math.exp(-busy[l][n] / 14) : 0;
      dot(p, r, `rgba(0, 0, 0, ${shown})`);
      if (a > 0.02) dot(p, r, rgba(TEXT, a * shown));
      ctx.strokeStyle = rgba(TEXT, (0.4 + 0.6 * a) * shown); ctx.lineWidth = 0.6 * px;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * px, 0, 7); ctx.stroke();
    }));
  }

  function drawCompare(t) {
    const s = side(), shown = ease(ramp(t, T.back[0] + 0.7, 0.5)), last = 2 * N - 1;
    if (!shown) return;
    const f = t < T.compare[0] ? last * (1 - ease(phase(t, "rewind"))) : last * phase(t, "compare");
    if (t >= T.rewind[0]) video(s.left, s.y, s.h, f, FORECAST);
    ctx.globalAlpha = shown;
    if (shown < 1) tile(TRUTH, N - 1, s.right - 0.4 * s.h, s.y - s.h / 2, 0.8 * s.h, s.h);
    ctx.globalAlpha = 1;
    if (shown === 1) video(s.right, s.y, s.h, f, TRUTH);

    // Shared time arrow with a playhead.
    const y = s.y + s.h / 2 + 13 * px, x0 = s.left - 0.4 * s.h, x1 = s.right + 0.4 * s.h, x = mix(x0, x1 - 12 * px, f / last);
    stroke([{ x: x0, y }, { x: x1, y }], rgba(MUTED, 0.7 * shown), 1.2);
    stroke([{ x: x1 - 5 * px, y: y - 3.5 * px }, { x: x1, y }, { x: x1 - 5 * px, y: y + 3.5 * px }], rgba(MUTED, 0.9 * shown), 1.2);
    dot({ x, y }, 3.5, rgba(TEXT, shown));
    caption("Forecast", s.left, MUTED, shown, "center");
    caption("Ground truth", s.right, MUTED, shown, "center");
  }

  const CAPTIONS = [
    ["Measured scan", 0, 3, MUTED], ["Frames spread out in time", 3.1, 5.6, MUTED],
    ["Frames flow through the network", 6.8, 9.4, TEXT], ["and become the forecast", 9.5, 12.9, COOL],
    ["Measured + forecast", 13.3, 15.1, TEXT],
  ];

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    if (t < T.turn[0]) {
      video(W / 2, (H - 18 * px) / 2, 0.79 * H, (N - 1) * phase(t, "play"), FORECAST);
    } else if (t < T.rewind[0]) {
      drawFrames(t);
      drawNetwork(t);
      drawAxis(t);
    }
    drawCompare(t);
    CAPTIONS.forEach(([text, from, to, color]) => {
      const a = Math.min(ramp(t, from, 0.25), 1 - ramp(t, to - 0.2, 0.2));
      if (a > 0) caption(text, 14 * px, color, a);
    });
    canvas.style.opacity = String(Math.min(ramp(t, 0, 0.3), 1 - ramp(t, LOOP - 0.5, 0.4)));
  }

  function start() {
    // Safari can run this script before the stylesheet has arrived, so wait until its colours exist.
    if (!css.getPropertyValue("--panel-accent")) { setTimeout(start, 30); return; }
    WARM.push(...rgb("--panel-accent")); // the panel is black in both themes
    COOL.push(...rgb("--panel-forecast"));
    TEXT.push(...rgb("--panel-text"));
    MUTED.push(...rgb("--panel-muted"));
    root.classList.add("is-live");
    const pace = window.Calm ? window.Calm(root.closest(".card")) : () => 1; // slows to a stop while another card is read (js/calm.js)
    let visible = true, clock = 0, last = 0;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; }, { threshold: 0.3 }).observe(root);
    }
    const loop = (now) => {
      requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0, rate = pace(dt);
      last = now;
      const resized = layout();
      if (reduceMotion) { if (resized) draw(STILL); return; }
      if (!visible || (!rate && !resized)) return;
      clock = (clock + dt * rate) % LOOP;
      draw(clock);
    };
    requestAnimationFrame(loop);
    // Captions use a fallback font until the real one arrives; the single still has to be redrawn for it.
    if (reduceMotion) document.fonts.load('11px "IBM Plex Mono"').then(() => { layout(); draw(STILL); }, () => {});
  }

  // The card stays black while the sheet loads (see the script in index.html). A failed download is
  // tried again, at first quickly and then every 15 s.
  function load(attempt) {
    sheet.onload = () => {
      try { makeGrains(); } catch (e) { root.classList.remove("is-loading"); return; } // no pixel access, e.g. opened as a file
      start();
    };
    sheet.onerror = () => { if (attempt < 20) setTimeout(load, Math.min(15000, 400 * 2 ** attempt), attempt + 1); };
    sheet.src = "assets/img/hemocast-frames.webp" + (attempt ? `?retry=${attempt}` : "");
  }
  load(0);
})();
