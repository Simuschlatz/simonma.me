// Shared by every project page: the menu's backdrop, and links that lead into a closed toggle.
// A page's own figures live in js/<name>-page.js (js/alphabing.js for AlphaBing).

(function () {
  "use strict";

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
})();
