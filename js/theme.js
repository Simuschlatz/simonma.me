// Light and dark mode. The inline script in <head> picks the theme before the page paints: the visitor's
// saved choice if there is one, otherwise the system setting. The buttons switch it. A choice is only
// saved while it differs from the system, so switching back to match the system follows it again.

(function () {
  "use strict";

  const root = document.documentElement;
  const system = window.matchMedia("(prefers-color-scheme: light)");
  const buttons = Array.from(document.querySelectorAll("[data-theme-toggle]"));
  if (!buttons.length || !window.siteTheme) return;

  const label = () => {
    const next = root.dataset.theme === "light" ? "dark" : "light";
    buttons.forEach((b) => b.setAttribute("aria-label", `Switch to ${next} mode`));
  };

  buttons.forEach((b) => b.addEventListener("click", () => {
    const next = root.dataset.theme === "light" ? "dark" : "light";
    try {
      if (next === (system.matches ? "light" : "dark")) localStorage.removeItem("theme");
      else localStorage.setItem("theme", next);
    } catch (e) { /* private mode: the switch still works for this visit */ root.dataset.theme = next; label(); return; }
    window.siteTheme();
  }));

  // Phones: with any touch listener on the page, iOS shows the pressed style (:active) of links and buttons.
  document.addEventListener("touchstart", () => {}, { passive: true });

  // Another tab changed it, or the system did: the attribute changes, the labels follow.
  window.addEventListener("storage", (e) => { if (e.key === "theme") window.siteTheme(); });
  // Transitions are off for the moment of the change, so every color flips together with the background.
  const flip = () => {
    root.classList.add("is-switching");
    void document.body.offsetHeight; // apply the new colors now, without transitions
    root.classList.remove("is-switching");
    label();
  };
  new MutationObserver(flip).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  label();
})();
