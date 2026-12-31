// Calm for the project cards: while the pointer rests on one card, the animations of the other two ease to a stop
// where they are, and pick up again when it leaves, so the card being read is the only thing moving. Nothing else
// changes. Only with a mouse and the cards side by side (see .cards in css/style.css).
//
// Calm(card) returns a function for that card's loop: called once a frame with the seconds since the last one, it
// gives the speed to run at, from 1 down to 0. Plain script, loaded before the scripts of the cards.

(function () {
  "use strict";

  const WAIT = 0.35, HOLD = 0.2, EASE = 0.7; // seconds: before it starts, before it ends, to slow down or speed up
  const beside = window.matchMedia("(hover: hover) and (min-width: 1080px)");
  let read = null, next = null, timer = 0; // the card being read, and the one the pointer is on

  function point(card) {
    if (card === next) return;
    next = card;
    clearTimeout(timer);
    if (card !== read) timer = setTimeout(() => { read = next; }, 1000 * (card ? WAIT : HOLD));
  }

  window.Calm = function (card) {
    card.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") point(card); });
    card.addEventListener("pointerleave", () => { if (next === card) point(null); });
    let f = 1;
    return (dt) => {
      const rest = read && read !== card && beside.matches;
      f = Math.max(0, Math.min(1, f + (rest ? -dt : dt) / EASE));
      return f * f * (3 - 2 * f);
    };
  };
})();
