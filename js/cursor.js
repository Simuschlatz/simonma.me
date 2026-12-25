// Custom cursor for mouse and trackpad: a small orange dot exactly at the pointer and a thin grey ring that
// follows with a short lag. The dot is the system cursor, set as an image in the CSS, so it never lags behind
// the hand however busy the page is; this script draws only the ring. The ring shrinks over links, opens over a pendulum weight, turns into a pick over
// the guitar strings and swells with the heartbeat when you press in the hero. Touch screens and reduced
// motion keep the normal cursor.

(function () {
  "use strict";

  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const root = document.documentElement;
  const part = (name, parent) => {
    const el = document.createElement("div");
    el.className = name;
    el.setAttribute("aria-hidden", "true");
    parent.appendChild(el);
    return el;
  };
  const ring = part("cursor cursor-ring", document.body);
  const shape = part("cursor-ring__shape", ring);
  const ripple = part("cursor-ring__ripple", ring);

  let x = 0, y = 0, rx = 0, ry = 0, shown = false, running = false, last = 0;

  // What the pointer is over decides the ring's shape.
  function kind(el) {
    if (!el || !el.closest) return "";
    if (el.closest("a, button, input, label, summary, .xq__hit")) return "link";
    if (el.hasAttribute("data-drag") && el.style.cursor) return el.style.cursor === "grabbing" ? "grabbing" : "grab";
    if (el.id === "strings") return "pick";
    if (root.dataset.vessel && !el.closest("main .section, .footer__inner")) return root.dataset.vessel; // over a 3D vessel, or turning the tree (js/hero3d.js)
    if (el.closest(".card__media, .pastime, .fig__panel, .demo")) return "panel"; // dark panels: a light ring in both themes
    return "";
  }
  function look(el) {
    const on = kind(el);
    if (ring.dataset.on !== on) ring.dataset.on = on;
  }
  function show(on) {
    if (on === shown) return;
    shown = on;
    ring.classList.toggle("is-on", on);
  }

  // The ring eases towards the pointer and stops asking for frames once it has arrived.
  function frame(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    const k = 1 - Math.exp(-dt / 0.025); // closes most of the gap within about 60 ms
    rx += (x - rx) * k;
    ry += (y - ry) * k;
    if (Math.hypot(x - rx, y - ry) < 0.1) { rx = x; ry = y; }
    ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
    if (rx !== x || ry !== y) requestAnimationFrame(frame);
    else { running = false; last = 0; }
  }

  window.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") { show(false); return; }
    x = e.clientX; y = e.clientY;
    if (!shown) { rx = x; ry = y; ring.style.transform = `translate3d(${x}px, ${y}px, 0)`; }
    root.classList.add("has-cursor"); // only now, so there is never a moment without any cursor
    look(e.target);
    show(true);
    if (!running) { running = true; requestAnimationFrame(frame); }
  }, { passive: true });

  window.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch") { show(false); return; }
    ring.classList.add("is-pressed");
    // Same timing as the heartbeat a press adds in the hero: up in 0.2 s, then a slow fade.
    if (e.button === 0 && e.target.closest(".hero") && !e.target.closest("a, button")) {
      ripple.animate(
        [{ transform: "scale(1)", opacity: 0.8 }, { transform: "scale(1.7)", opacity: 0.45, offset: 0.3 }, { transform: "scale(2.3)", opacity: 0 }],
        { duration: 650, easing: "cubic-bezier(0.2, 0.6, 0.3, 1)" },
      );
    }
  });
  const release = () => ring.classList.remove("is-pressed");
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  root.addEventListener("mouseleave", () => show(false));
  // Scrolling moves the page under a still pointer. One look per frame is enough, and in a frame the layout is ready.
  let peek = false;
  window.addEventListener("scroll", () => {
    if (!shown || peek) return;
    peek = true;
    requestAnimationFrame(() => { peek = false; look(document.elementFromPoint(x, y)); });
  }, { passive: true });
  // The 3D hero marks when the pointer is on a vessel or turning the tree, without the pointer moving.
  new MutationObserver(() => { if (shown) look(document.elementFromPoint(x, y)); }).observe(root, { attributes: true, attributeFilter: ["data-vessel"] });
})();
