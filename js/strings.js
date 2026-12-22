// Six guitar strings on the guitar card. Crossing one with the cursor or a finger plucks it, and it
// rings with its first three harmonics until it fades. Frets sit at their real distances.

(function () {
  "use strict";

  const canvas = document.getElementById("strings");
  if (!canvas) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ctx = canvas.getContext("2d");
  const FADE = 0.8; // seconds
  const strings = Array.from({ length: 6 }, (_, i) => ({ amp: 0, at: 0.3, age: 0, hz: 8.5 - 0.7 * i }));
  let C, W = 0, H = 0, dpr = 1, running = false, last = 0;

  const level = (i) => H * (0.14 + 0.144 * i);

  function pluck(i, at, amp) {
    if (reduceMotion) return;
    Object.assign(strings[i], { at: Math.max(0.06, Math.min(0.94, at)), amp, age: 0 });
    if (!running) { running = true; last = 0; requestAnimationFrame(frame); }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = dpr;
    ctx.strokeStyle = C.line;
    ctx.fillStyle = C.line;
    const x = (n) => 1.5 * W * (1 - Math.pow(2, -n / 12)); // fret n; the neck runs off the right edge
    for (let n = 0; x(n) < W; n++) {
      ctx.beginPath();
      ctx.moveTo(x(n) + dpr, level(0));
      ctx.lineTo(x(n) + dpr, level(5));
      ctx.stroke();
      if ([3, 5, 7, 9].includes(n)) {
        ctx.beginPath();
        ctx.arc((x(n - 1) + x(n)) / 2, (level(2) + level(3)) / 2, 3.5 * dpr, 0, 7);
        ctx.fill();
      }
    }
    strings.forEach((s, i) => {
      const shape = (u) => {
        let y = 0;
        for (let n = 1; n <= 3; n++) {
          y += (Math.sin(n * Math.PI * s.at) / (n * n)) * Math.sin(n * Math.PI * u)
            * Math.cos(2 * Math.PI * n * s.hz * s.age) * Math.exp((-n * s.age) / FADE);
        }
        return s.amp * y * H * 0.06;
      };
      ctx.beginPath();
      for (let q = 0; q <= 60; q++) ctx.lineTo((W * q) / 60, level(i) + (s.amp ? shape(q / 60) : 0));
      ctx.lineWidth = (0.9 + 0.32 * i) * dpr;
      ctx.strokeStyle = C.string;
      ctx.stroke();
      ctx.globalAlpha = Math.min(1, s.amp * Math.exp(-s.age / FADE)); // glows while it rings
      ctx.strokeStyle = C.accent;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }

  function frame(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    for (const s of strings) {
      s.age += dt;
      if (s.age > 6 * FADE) s.amp = 0;
    }
    draw();
    running = strings.some((s) => s.amp > 0);
    if (running) requestAnimationFrame(frame);
  }

  function fit() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.width = Math.round(canvas.clientWidth * dpr);
    H = canvas.height = Math.round(canvas.clientHeight * dpr);
    draw();
  }

  function start() {
    const css = getComputedStyle(document.documentElement), color = (n) => css.getPropertyValue(n).trim();
    if (!color("--panel-accent")) { setTimeout(start, 30); return; } // the stylesheet can arrive after the scripts
    C = { accent: color("--panel-accent"), string: color("--panel-dim"), line: color("--panel-line") }; // black panel in both themes
    fit();
    new ResizeObserver(fit).observe(canvas);
    window.addEventListener("resize", fit); // also fires when the window moves to a sharper screen

    let before = null; // last pointer height
    const place = (e) => {
      const b = canvas.getBoundingClientRect();
      return { u: (e.clientX - b.left) / b.width, y: ((e.clientY - b.top) / b.height) * H };
    };
    canvas.addEventListener("pointermove", (e) => {
      const p = place(e);
      if (before !== null) {
        const amp = Math.min(1, 0.55 + Math.abs(p.y - before) / (0.3 * H));
        strings.forEach((s, i) => { if ((level(i) - before) * (level(i) - p.y) < 0) pluck(i, p.u, amp); });
      }
      before = p.y;
    });
    canvas.addEventListener("pointerdown", (e) => {
      const p = place(e);
      const near = strings.reduce((n, s, i) => (Math.abs(level(i) - p.y) < Math.abs(level(n) - p.y) ? i : n), 0);
      pluck(near, p.u, 0.9);
      before = p.y;
    });
    ["pointerleave", "pointercancel"].forEach((type) => canvas.addEventListener(type, () => { before = null; }));

    // One slow strum when the card first comes into view.
    const seen = new IntersectionObserver((entries) => {
      if (!entries[entries.length - 1].isIntersecting) return;
      seen.disconnect();
      strings.forEach((s, i) => setTimeout(() => pluck(5 - i, 0.3, 0.8), 300 + 90 * i));
    }, { threshold: 0.7 });
    seen.observe(canvas);
  }
  start();
})();
