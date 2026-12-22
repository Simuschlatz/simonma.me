// Six guitar strings on the guitar card. Crossing one with the cursor or a finger plucks it, and it
// rings with its first three harmonics until it fades. Frets sit at their real distances.
// With the sound switched on, each pluck also plays the string's note in standard tuning, made by the
// Karplus-Strong method: a short burst of noise circulates in a delay line one period long, and a gentle
// low-pass on every pass turns it into a decaying plucked tone.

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

  /* ---------- Sound (off until the visitor switches it on) ---------- */

  const NOTES = [329.63, 246.94, 196.0, 146.83, 110.0, 82.41]; // top to bottom: high E, B, G, D, A, low E
  let audio = null, out = null, soundOn = false;
  const voices = [], tones = new Map();

  // One plucked tone, rendered once per string and pluck position and then reused. The buffer's sample
  // rate is chosen so one period is exactly the delay line plus the half sample the averaging adds,
  // which keeps every string in tune.
  function tone(i, at) {
    const key = i * 10 + Math.round(Math.min(0.5, at) * 4); // three pluck positions per string are enough
    if (tones.has(key)) return tones.get(key);
    const hz = NOTES[i], N = Math.round(44100 / hz), rate = hz * (N + 0.5), len = Math.round(rate * 3.2); // the averaging adds half a sample
    const buf = audio.createBuffer(1, len, rate), y = buf.getChannelData(0);
    const cut = Math.max(1, Math.round(N * Math.max(0.08, Math.min(0.5, at)))); // where it is plucked shapes the tone
    let lp = 0;
    for (let n = 0; n < N; n++) { lp += 0.5 * (Math.random() * 2 - 1 - lp); y[n] = lp; } // a soft, fingertip burst
    for (let n = N - 1; n >= cut; n--) y[n] -= y[n - cut];
    const keep = Math.pow(0.001, 1 / (hz * (2.6 + 0.35 * i))); // dies away by 60 dB in 2.6 s (high E) to 4.4 s (low E)
    for (let n = N; n < len; n++) y[n] = keep * 0.5 * (y[n - N] + (n > N ? y[n - N - 1] : 0));
    let peak = 0;
    for (let n = 0; n < len; n++) peak = Math.max(peak, Math.abs(y[n]));
    const tail = Math.round(rate * 0.4);
    for (let n = 0; n < len; n++) y[n] = (y[n] / peak) * Math.min(1, (len - n) / tail); // fades out instead of stopping
    tones.set(key, buf);
    return buf;
  }

  function sound(i, at, amp) {
    if (!soundOn || audio.state !== "running") return;
    const now = audio.currentTime, old = voices[i];
    if (old) { old.gain.gain.setTargetAtTime(0, now, 0.015); old.src.stop(now + 0.1); } // a string plays one note at a time
    const src = audio.createBufferSource(), gain = audio.createGain();
    src.buffer = tone(i, at);
    gain.gain.value = 0.22 * amp;
    src.connect(gain).connect(out);
    src.start(now);
    voices[i] = { src, gain };
  }

  function toggleSound(button) {
    if (!audio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio = new AC();
      const body = audio.createBiquadFilter(); // takes the edge off, like a wooden body
      body.type = "lowpass"; body.frequency.value = 4200;
      const limit = audio.createDynamicsCompressor(); // a fast strum stays below clipping
      out = audio.createGain();
      out.connect(body).connect(limit).connect(audio.destination);
    }
    soundOn = !soundOn;
    if (soundOn) audio.resume();
    button.setAttribute("aria-pressed", String(soundOn));
    button.querySelector(".strings__sound-label").textContent = soundOn ? "Sound on" : "Sound off";
  }

  function pluck(i, at, amp) {
    if (audio) sound(i, at, amp);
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

    const button = document.querySelector(".strings__sound");
    if (button && (window.AudioContext || window.webkitAudioContext)) {
      button.hidden = false;
      button.addEventListener("click", () => toggleSound(button));
    }
  }
  start();
})();
