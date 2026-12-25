// Double-pendulum physics and the statistics from the IA, shared by the pendulum card (js/pendulum.js),
// the project page (js/pendulum-page.js) and its worker (js/pendulum-worker.js). Plain script: it sets
// self.Pendulum in a window and in a worker alike.
// Setup as in the IA: L1 = L2 = 1 m, m1 = m2 = 1 kg, g = 9.81 m/s², RK4 with h = 0.001 s.

(function (scope) {
  "use strict";

  const G = 9.81;

  // Browsers round Math.sin differently, and chaos turns that into different numbers and test results.
  // This version uses only arithmetic that is exact by standard, so every browser gets the same run.
  // Do not swap it for Math.sin.
  const P1 = 1.5707963267341256, P2 = 6.077100506506192e-11;
  function wave(x, shift) {
    const n = Math.round(x / (Math.PI / 2)), r = x - n * P1 - n * P2, z = r * r, k = (((n + shift) % 4) + 4) % 4;
    const v = k % 2
      ? 1 - z / 2 * (1 - z / 12 * (1 - z / 30 * (1 - z / 56 * (1 - z / 90 * (1 - z / 132 * (1 - z / 182 * (1 - z / 240)))))))
      : r * (1 - z / 6 * (1 - z / 20 * (1 - z / 42 * (1 - z / 72 * (1 - z / 110 * (1 - z / 156 * (1 - z / 210)))))));
    return k < 2 ? v : -v;
  }
  const sin = (x) => wave(x, 0), cos = (x) => wave(x, 1);

  // Angular accelerations (Lagrange equations with equal unit lengths and masses), written into K.
  const K = new Float64Array(2);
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

  // One explicit Euler step, for the comparison on the project page.
  function eulerStep(y, h) {
    accel(y[0], y[1], y[2], y[3]);
    const a1 = K[0], a2 = K[1];
    y[0] += h * y[1]; y[2] += h * y[3];
    y[1] += h * a1; y[3] += h * a2;
  }

  // Total energy in joules (zero with both arms horizontal at the pivot's height).
  function energy(y) {
    const c = cos(y[2] - y[0]);
    const kinetic = 0.5 * (2 * y[1] * y[1] + y[3] * y[3] + 2 * y[1] * y[3] * c);
    return kinetic - G * (2 * cos(y[0]) + cos(y[2]));
  }

  // A single pendulum (1 m, 1 kg), the non-chaotic comparison: y = [θ, ω].
  function singleStep(y, h) {
    const f = (t) => -G * sin(t);
    const t = y[0], w = y[1], q = h / 2;
    const k1 = f(t), m2 = w + q * k1;
    const k2 = f(t + q * w), m3 = w + q * k2;
    const k3 = f(t + q * m2), m4 = w + h * k3;
    const k4 = f(t + h * m3);
    y[0] = t + (h / 6) * (w + 2 * m2 + 2 * m3 + m4);
    y[1] = w + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
  }

  // The IA's run: 5000 s (5,000,000 RK4 steps of 0.001 s) from a start at rest, angles in degrees. It keeps
  // ω₂ (the single pendulum's ω) every 0.5 s, which covers every sampling interval, and every 0.02 s over the
  // first 60 s for drawing. It yields its progress every 100,000 steps, so a caller can spread it out.
  function* run(deg1, deg2, single) {
    const STEPS = 5000000, RAD = Math.PI / 180, w = single ? 1 : 3;
    const y = single ? [deg1 * RAD, 0] : [deg1 * RAD, 0, deg2 * RAD, 0];
    const samples = new Float64Array(10000), trace = new Float64Array(3001);
    samples[0] = trace[0] = y[w];
    for (let i = 1; i < STEPS; i++) {
      if (single) singleStep(y, 0.001); else step(y, 0.001);
      if (i % 20 === 0 && i <= 60000) trace[i / 20] = y[w];
      if (i % 500 === 0) samples[i / 500] = y[w];
      if (i % 100000 === 0) yield i / STEPS;
    }
    return { samples, trace };
  }

  /* ---------- Numbers and tests ---------- */

  // Linear map from the sample range onto 0..255 (the IA's φ).
  function linear(samples) {
    let lo = Infinity, hi = -Infinity;
    for (const s of samples) { if (s < lo) lo = s; if (s > hi) hi = s; }
    const span = hi - lo || 1;
    return samples.map((s) => Math.min(255, Math.floor(((s - lo) / span) * 256)));
  }

  // Histogram equalisation (the IA's ψ): rank / n, scaled to 0..255. The result is uniform whatever goes in.
  function equalise(samples) {
    const n = samples.length, out = new Array(n);
    Array.from(samples, (_, i) => i).sort((i, j) => samples[i] - samples[j] || i - j)
      .forEach((i, rank) => { out[i] = Math.floor((rank / n) * 256); });
    return out;
  }

  // Autocorrelation R(k) for k = 1..lags.
  function autocorrelation(v, lags) {
    const n = v.length;
    let mean = 0;
    for (let i = 0; i < n; i++) mean += v[i];
    mean /= n;
    const x = new Float64Array(n);
    let r0 = 0;
    for (let i = 0; i < n; i++) { x[i] = v[i] - mean; r0 += x[i] * x[i]; }
    r0 = r0 || 1;
    const out = [];
    for (let k = 1; k <= lags; k++) {
      let r = 0;
      for (let i = 0; i + k < n; i++) r += x[i] * x[i + k];
      out.push(r / r0);
    }
    return out;
  }

  // Regularised upper incomplete gamma Q(a, x), for the χ² p-value (series and continued fraction).
  function lnGamma(z) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let x = z, y = z, t = x + 5.5;
    t -= (x + 0.5) * Math.log(t);
    let s = 1.000000000190015;
    for (const k of c) s += k / ++y;
    return -t + Math.log((2.5066282746310005 * s) / x);
  }
  function gammaQ(a, x) {
    if (x <= 0) return 1;
    const gln = lnGamma(a);
    if (x < a + 1) {
      let sum = 1 / a, del = sum, ap = a;
      for (let i = 0; i < 500; i++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-14) break; }
      return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
    }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 500; i++) {
      const an = -i * (i - a);
      b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-14) break;
    }
    return Math.exp(-x + a * Math.log(x) - gln) * h;
  }

  // χ² goodness of fit against uniform over 16 bins of 16 values each, as in the IA.
  function chiSquared(values, bins = 16) {
    const counts = new Array(bins).fill(0), width = 256 / bins;
    for (const v of values) counts[Math.floor(v / width)]++;
    const e = values.length / bins;
    const chi2 = counts.reduce((s, o) => s + ((o - e) * (o - e)) / e, 0);
    return { chi2, p: gammaQ((bins - 1) / 2, chi2 / 2), counts };
  }

  // Everything the IA reports for one sequence of numbers in 0..255.
  function analyse(values, lags = 30) {
    const r = autocorrelation(values, lags), bound = 1.96 / Math.sqrt(values.length);
    const { chi2, p } = chiSquared(values);
    return { n: values.length, chi2, p, r, bound, out: r.filter((x) => Math.abs(x) > bound).length };
  }

  // MT19937 seeded like NumPy's legacy np.random.seed(int); randint(0, 256) keeps the low 8 bits.
  function mt19937(seed) {
    const mt = new Uint32Array(624);
    let i = 624;
    mt[0] = seed >>> 0;
    for (let k = 1; k < 624; k++) {
      const p = mt[k - 1] ^ (mt[k - 1] >>> 30);
      mt[k] = (Math.imul(1812433253, p) + k) >>> 0;
    }
    function twist() {
      for (let k = 0; k < 624; k++) {
        const y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff);
        mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      i = 0;
    }
    return function next() {
      if (i >= 624) twist();
      let y = mt[i++];
      y ^= y >>> 11;
      y ^= (y << 7) & 0x9d2c5680;
      y ^= (y << 15) & 0xefc60000;
      y ^= y >>> 18;
      return y >>> 0;
    };
  }

  scope.Pendulum = { G, sin, cos, accel, K, step, eulerStep, energy, singleStep, run, linear, equalise, autocorrelation, chiSquared, analyse, mt19937 };
})(typeof self !== "undefined" ? self : globalThis);
