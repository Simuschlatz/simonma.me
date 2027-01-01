// Double-pendulum card: the chaos map (js/chaos-map.js), one pendulum per pixel, next to the pendulum picked on it.
// It loops: about 30 s of simulated time, a short hold on the finished picture, then it starts again.
// Without JavaScript or with reduced motion the card shows a still of the map instead (assets/img/chaos-map.png).

(function () {
  "use strict";

  const RAD = Math.PI / 180;
  const deg = (a) => `${Math.round(a / RAD)}°`.replace("-", "−");

  function fit(canvas) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h || (canvas.width === w && canvas.height === h)) return false;
    canvas.width = w; canvas.height = h;
    // The rest of the card is a link, so the map takes clicks only on its square (see box in js/chaos-map.js), with
    // a small margin for the cross at its edge and for a click that just misses.
    if (canvas.matches(".chaos__grid")) {
      const x = canvas.clientWidth, y = canvas.clientHeight, side = Math.min(x, y - 8);
      canvas.style.clipPath = `inset(0 ${Math.max(0, x - side - 7)}px ${Math.max(0, y - side - 15)}px 0)`;
    }
    return true;
  }

  function startCard() {
    const root = document.getElementById("pendulum");
    if (!root || !window.ChaosMap) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // the still stays
    // Safari can run this script before the stylesheet has arrived, so wait until its colours exist.
    const css = getComputedStyle(document.documentElement);
    if (!css.getPropertyValue("--panel-accent")) { setTimeout(startCard, 30); return; }
    const color = (name) => css.getPropertyValue(name).trim();
    const C = { accent: color("--panel-accent"), forecast: color("--panel-forecast"), text: color("--panel-text"), dim: color("--panel-dim") }; // black panel in both themes
    const $ = (k) => root.querySelector(`[data-map="${k}"]`);
    const hint = $("hover");

    root.classList.add("is-live");
    const map = window.ChaosMap({
      grid: root.querySelector(".chaos__grid"), view: root.querySelector(".chaos__view"), colors: C,
      n: window.innerWidth < 600 ? 72 : 88, end: 30, hold: 3, budget: 4, playing: true,
      onTime: (t) => { $("time").textContent = `t = ${t.toFixed(1)} s`; },
      onHover: (a) => {
        hint.textContent = a ? `θ₁ ${deg(a[0])}, θ₂ ${deg(a[1])}` : "Click any pixel";
        hint.classList.toggle("lab__hint", !a);
      },
      onPick: (a) => { $("pick").textContent = `Start ${deg(a[0])}, ${deg(a[1])}`; },
    });

    const pace = window.Calm ? window.Calm(root.closest(".card")) : () => 1; // slows to a stop while another card is read (js/calm.js)
    let visible = true, last = 0;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; }).observe(root);
    }
    function loop(now) {
      requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0, rate = pace(dt);
      last = now;
      if (!visible) return;
      map.playing = rate > 0; // at rest it only redraws if its size changes
      map.frame(dt * rate, fit);
    }
    requestAnimationFrame(loop);
  }

  startCard();
})();
