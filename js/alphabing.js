// The AlphaBing project page (alphabing/index.html): the move generator on a board, perft, a search tree that
// compares minimax with alpha-beta, a small MCTS, the Alpha-Beta-Zero choice, and two charts redrawn from the
// paper. Needs js/xiangqi.js. Everything is SVG or HTML coloured by classes in css/alphabing.css, so no script
// reads colours (Safari can run scripts before the stylesheet has arrived).

(function () {
  "use strict";

  const X = window.Xiangqi;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NS = "http://www.w3.org/2000/svg";
  const fmt = (n) => n.toLocaleString("en-US");
  const sign = (v, d) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);

  function el(tag, attrs, parent, text) {
    const node = document.createElementNS(NS, tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  function html(tag, cls, parent, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  // Runs once the element first comes near the screen.
  function whenSeen(node, fn) {
    if (!("IntersectionObserver" in window)) { fn(); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
    }, { rootMargin: "0px 0px -15% 0px" });
    io.observe(node);
  }

  /* ------------------------------------------------------------------ */
  /* Menu: fades in its backdrop once the page scrolls, as on the home page */
  /* ------------------------------------------------------------------ */
  const header = document.querySelector(".site-header");
  let scrolled = null;
  const onScroll = () => {
    const s = window.scrollY > 24;
    if (s !== scrolled) header.classList.toggle("is-scrolled", (scrolled = s));
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ------------------------------------------------------------------ */
  /* Board: pseudo-legal and legal moves, and the Zobrist key with LaZo   */
  /* ------------------------------------------------------------------ */
  function startBoard() {
    const root = document.getElementById("board");
    if (!root || !X) return;
    const svg = root.querySelector(".xq");
    const field = (k) => root.querySelector(`[data-board="${k}"]`);
    const CELL = 40, M = 30;
    const px = (i) => M + X.col(i) * CELL, py = (i) => M + X.row(i) * CELL;

    const POSITIONS = {
      start: { fen: X.START, sel: -1, note: "Select a red piece to see its moves, then select a blue point to play one. You play both sides." },
      screen: { fen: "4k4/9/4c4/9/9/9/9/4R4/9/4K4 w", sel: 67, note: "The black cannon gives check by jumping over the red chariot, its only screen. So the chariot has to leave the file, unless it takes the cannon." },
      screens: { fen: "4k4/9/4c4/9/4R4/9/9/4R4/9/4K4 w", sel: 67, note: "With two screens there is no check. But if either chariot left the file, the other would become the only screen, so both have to stay on it." },
      enemy: { fen: "4k4/9/4c4/9/4r4/9/9/4R4/9/4K4 w", sel: 67, note: "The upper screen is a black chariot. Taking it would leave the red chariot as the only screen in front of the general, so that capture is illegal." },
    };

    // The grid, drawn once.
    const grid = el("g", { "aria-hidden": "true" }, svg);
    el("rect", { class: "xq__frame", x: M - 8, y: M - 8, width: 8 * CELL + 16, height: 9 * CELL + 16, rx: 4 }, grid);
    for (let r = 0; r < 10; r++) el("line", { class: "xq__line", x1: M, y1: M + r * CELL, x2: M + 8 * CELL, y2: M + r * CELL }, grid);
    for (let c = 0; c < 9; c++) {
      const x = M + c * CELL;
      if (c === 0 || c === 8) el("line", { class: "xq__line", x1: x, y1: M, x2: x, y2: M + 9 * CELL }, grid);
      else {
        el("line", { class: "xq__line", x1: x, y1: M, x2: x, y2: M + 4 * CELL }, grid);
        el("line", { class: "xq__line", x1: x, y1: M + 5 * CELL, x2: x, y2: M + 9 * CELL }, grid);
      }
    }
    for (const r0 of [0, 7]) {
      el("line", { class: "xq__line", x1: M + 3 * CELL, y1: M + r0 * CELL, x2: M + 5 * CELL, y2: M + (r0 + 2) * CELL }, grid);
      el("line", { class: "xq__line", x1: M + 5 * CELL, y1: M + r0 * CELL, x2: M + 3 * CELL, y2: M + (r0 + 2) * CELL }, grid);
    }
    el("text", { class: "xq__river", x: M + 2 * CELL, y: M + 4.5 * CELL, "text-anchor": "middle", "dominant-baseline": "central" }, grid, "楚河");
    el("text", { class: "xq__river", x: M + 6 * CELL, y: M + 4.5 * CELL, "text-anchor": "middle", "dominant-baseline": "central" }, grid, "漢界");

    const layerLast = el("g", {}, svg), layerPieces = el("g", {}, svg), layerMarks = el("g", {}, svg), layerHits = el("g", {}, svg);
    const hits = [];
    for (let i = 0; i < 90; i++) {
      hits.push(el("rect", { class: "xq__hit", x: px(i) - CELL / 2, y: py(i) - CELL / 2, width: CELL, height: CELL, rx: 6, "data-i": i }, layerHits));
    }

    let pos, key, history, sel, last, update, legalAll;
    const SIDE = (s) => (s === X.RED ? "Red" : "Black");
    const pointName = (i) => "abcdefghi"[X.col(i)] + (9 - X.row(i));
    const pieceName = (p) => `${p > 0 ? "red" : "black"} ${X.NAMES[Math.abs(p)].toLowerCase()}`;

    function load(name) {
      const P = POSITIONS[name];
      pos = X.parse(P.fen);
      key = X.zobrist(pos.board, pos.side);
      history = [];
      sel = P.sel;
      last = null;
      update = `computed from all ${key.ops - (pos.side === X.BLACK ? 1 : 0)} pieces: ${key.ops} XORs`;
      field("note").textContent = P.note;
      root.querySelectorAll("[data-fen]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fen === name)));
      render();
    }

    function targets() {
      if (sel < 0) return { legal: [], illegal: [] };
      const pseudo = [];
      X.pieceMoves(pos.board, sel, pseudo);
      const ok = new Set(legalAll.filter((m) => ((m / 90) | 0) === sel).map((m) => m % 90));
      const tos = pseudo.map((m) => m % 90);
      return { legal: tos.filter((t) => ok.has(t)), illegal: tos.filter((t) => !ok.has(t)) };
    }

    function render() {
      const b = pos.board;
      legalAll = X.legal(b, pos.side, []);
      layerLast.replaceChildren(); layerPieces.replaceChildren(); layerMarks.replaceChildren();
      if (last) for (const i of last) el("circle", { class: "xq__last", cx: px(i), cy: py(i), r: 18 }, layerLast);
      for (let i = 0; i < 90; i++) {
        const p = b[i];
        if (!p) continue;
        const g = el("g", { class: "xq__piece" + (p > 0 ? " xq__piece--red" : "") }, layerPieces);
        el("circle", { cx: px(i), cy: py(i), r: 16.5 }, g);
        el("text", { x: px(i), y: py(i) + 1 }, g, X.GLYPHS[Math.abs(p)][p > 0 ? 0 : 1]);
      }
      const check = X.inCheck(b, pos.side);
      if (check) {
        const k = b.indexOf(pos.side * X.K);
        if (k >= 0) el("circle", { class: "xq__check", cx: px(k), cy: py(k), r: 20 }, layerMarks);
      }
      const t = targets();
      if (sel >= 0) el("circle", { class: "xq__sel", cx: px(sel), cy: py(sel), r: 20 }, layerMarks);
      for (const i of t.legal) {
        if (b[i]) el("circle", { class: "xq__ring", cx: px(i), cy: py(i), r: 20 }, layerMarks);
        else el("circle", { class: "xq__dot", cx: px(i), cy: py(i), r: 6 }, layerMarks);
      }
      for (const i of t.illegal) {
        const x = px(i), y = py(i), d = b[i] ? 9 : 6;
        el("path", { class: "xq__cross", d: `M${x - d} ${y - d}L${x + d} ${y + d}M${x + d} ${y - d}L${x - d} ${y + d}` }, layerMarks);
      }

      // Keyboard: the pieces of the side to move and the selected piece's targets can be reached with Tab.
      const legalSet = new Set(t.legal);
      for (let i = 0; i < 90; i++) {
        const h = hits[i], p = b[i], own = p && (p > 0) === (pos.side > 0);
        if (own || legalSet.has(i)) {
          h.setAttribute("tabindex", "0");
          h.setAttribute("role", "button");
          h.setAttribute("aria-label", legalSet.has(i) ? `Move to ${pointName(i)}${p ? `, taking the ${pieceName(p)}` : ""}` : `${pieceName(p)} on ${pointName(i)}${i === sel ? ", selected" : ""}`);
        } else {
          h.removeAttribute("tabindex"); h.removeAttribute("role"); h.removeAttribute("aria-label");
        }
      }

      const turn = field("turn");
      const n = legalAll.length;
      turn.textContent = n === 0
        ? `${SIDE(pos.side)} has no legal moves, so ${SIDE(-pos.side)} wins`
        : `${SIDE(pos.side)}${check ? ", in check" : ""} · ${n} legal move${n === 1 ? "" : "s"}`;
      turn.classList.toggle("is-check", check);
      field("sel").textContent = sel < 0 ? "nothing"
        : `${X.NAMES[Math.abs(b[sel])]} · ${t.legal.length + t.illegal.length} by its pattern, ${t.legal.length} legal`;
      const hex = (v) => v.toString(16).toUpperCase().padStart(8, "0");
      field("key").textContent = `${hex(key.hi)}${hex(key.lo)}`;
      field("xor").textContent = update;
      field("undo").disabled = history.length === 0;
    }

    function play(from, to) {
      const b = pos.board, piece = b[from], cap = b[to];
      history.push({ board: b.slice(), side: pos.side, key, last, update });
      b[to] = piece; b[from] = 0;
      const next = X.lazo(key, piece, from, to, cap);
      const full = X.zobrist(b, -pos.side);
      const same = next.hi === full.hi && next.lo === full.lo;
      pos.side = -pos.side;
      key = next;
      last = [from, to];
      sel = -1;
      update = `LaZo: ${next.ops} XORs · rebuilding it: ${full.ops} XORs${same ? ", same key" : ""}`;
      render();
    }

    function choose(i) {
      const p = pos.board[i];
      if (sel >= 0 && targets().legal.includes(i)) { play(sel, i); return; }
      if (p && (p > 0) === (pos.side > 0)) sel = sel === i ? -1 : i;
      else {
        sel = -1;
        if (p) field("note").textContent = `It is ${SIDE(pos.side)}’s turn.`;
      }
      render();
    }

    svg.addEventListener("click", (e) => {
      const i = e.target.dataset && e.target.dataset.i;
      if (i !== undefined) choose(+i);
    });
    svg.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const i = e.target.dataset && e.target.dataset.i;
      if (i === undefined) return;
      e.preventDefault();
      choose(+i);
      // Keep the focus on the same point after the redraw.
      hits[+i].focus();
    });
    root.querySelectorAll("[data-fen]").forEach((b) => b.addEventListener("click", () => load(b.dataset.fen)));
    field("undo").addEventListener("click", () => {
      const h = history.pop();
      if (!h) return;
      pos.board.set(h.board); pos.side = h.side; key = h.key; last = h.last; update = h.update; sel = -1;
      render();
    });

    load("start");
  }

  /* ------------------------------------------------------------------ */
  /* Perft, counted in a worker                                           */
  /* ------------------------------------------------------------------ */
  function startPerft() {
    const root = document.getElementById("perft");
    if (!root || !X) return;
    const REF = [0, 44, 1920, 79666, 3290240, 133312995];
    const rows = Array.from(root.querySelectorAll("tr[data-depth]"));
    const status = root.querySelector('[data-perft="status"]');
    const run4 = root.querySelector('[data-perft="run"]'), run5 = root.querySelector('[data-perft="run5"]');
    const top = Math.log10(REF[5]);
    let worker = null, busy = false;
    try { worker = new Worker("../js/alphabing-worker.js"); } catch (e) { worker = null; }
    if (worker) worker.onerror = () => { worker = null; };

    function show(d, n, done) {
      const tr = rows[d - 1];
      tr.querySelector('[data-perft="n"]').textContent = fmt(n);
      tr.querySelector("i").style.setProperty("--w", (Math.log10(Math.max(n, 1)) / top * 100).toFixed(1) + "%");
      tr.classList.toggle("is-done", done);
      tr.classList.toggle("is-match", done && n === REF[d]);
    }

    // One depth: in the worker if there is one, otherwise here (opened as a file, where workers do not run).
    function count(d) {
      if (!worker) {
        return new Promise((resolve) => setTimeout(() => {
          const { board, side } = X.parse(X.START);
          const n = X.perft(board, side, d);
          show(d, n, true);
          resolve(n);
        }, 30));
      }
      return new Promise((resolve) => {
        worker.onmessage = (e) => {
          const m = e.data;
          show(m.depth, m.n, m.done);
          if (!m.done && m.depth === 5) status.textContent = `Counting depth 5: ${m.part} of ${m.of} first moves done.`;
          if (m.done) resolve(m.n);
        };
        worker.postMessage({ depth: d });
      });
    }

    async function run(maxDepth) {
      if (busy) return;
      busy = true;
      run4.disabled = run5.disabled = true;
      if (maxDepth === 5 && !worker) {
        status.textContent = "Depth 5 needs a web worker, which this browser blocks here.";
        maxDepth = 4;
      }
      for (let d = 1; d <= maxDepth; d++) {
        if (rows[d - 1].classList.contains("is-match")) continue;
        status.textContent = `Counting depth ${d}…`;
        await count(d);
      }
      const all = rows.slice(0, maxDepth).every((r) => r.classList.contains("is-match"));
      status.textContent = all
        ? `Every count to depth ${maxDepth} matches the reference.`
        : "A count differs from the reference.";
      busy = false;
      run4.disabled = false;
      run5.disabled = rows[4].classList.contains("is-match");
    }
    run4.addEventListener("click", () => run(4));
    run5.addEventListener("click", () => run(5));
  }

  /* ------------------------------------------------------------------ */
  /* Charts redrawn from the paper                                        */
  /* ------------------------------------------------------------------ */
  // Figure 12, right: time for perft to depth 4 for each version of the generator, read off the plot.
  function versionsChart() {
    const box = document.querySelector('[data-chart="versions"]');
    if (!box) return;
    const T = [7.8, 4.9, 4.4, 4.1, 3.9, 3.17, 3.1, 3.07, 3.05, 2.98];
    const W = 360, H = 210, L = 30, R = 14, TOP = 14, B = 34;
    const x = (i) => L + i * (W - L - R) / 9, y = (t) => TOP + (1 - t / 8) * (H - TOP - B);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Time for perft to depth 4 in each of ten versions, in seconds: ${T.join(", ")}` }, box);
    for (let t = 0; t <= 8; t += 2) {
      el("line", { class: "chart__grid", x1: L, y1: y(t), x2: W - R, y2: y(t) }, svg);
      el("text", { class: "chart__axis", x: L - 8, y: y(t) + 3, "text-anchor": "end" }, svg, t === 8 ? "8 s" : String(t));
    }
    T.forEach((_, i) => el("text", { class: "chart__axis", x: x(i), y: H - B + 16, "text-anchor": "middle" }, svg, String(i + 1)));
    el("text", { class: "chart__axis", x: W - R, y: H - 2, "text-anchor": "end" }, svg, "version");
    const cross = el("line", { class: "chart__cross", x1: 0, y1: TOP, x2: 0, y2: H - B, visibility: "hidden" }, svg);
    el("path", { class: "chart__line", d: T.map((t, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(t).toFixed(1)}`).join("") }, svg);
    const pts = T.map((t, i) => el("circle", { class: "chart__pt", cx: x(i), cy: y(t), r: 4 }, svg));
    el("text", { class: "chart__axis", x: x(0) + 8, y: y(T[0]) + 3 }, svg, "7.8 s");
    el("text", { class: "chart__axis", x: x(9), y: y(T[9]) - 10, "text-anchor": "end" }, svg, "3.0 s");
    const hit = el("rect", { class: "chart__hit", x: 0, y: 0, width: W, height: H }, svg);
    const tip = html("div", "chart__tip", box);
    tip.hidden = true;

    function point(e) {
      const r = svg.getBoundingClientRect(), sx = (e.clientX - r.left) * W / r.width;
      const i = Math.max(0, Math.min(9, Math.round((sx - L) / ((W - L - R) / 9))));
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
      pts.forEach((p, k) => { p.classList.toggle("is-on", k === i); p.setAttribute("r", k === i ? 6 : 4); });
      tip.textContent = `Version ${i + 1} · about ${T[i].toFixed(1)} s`;
      tip.style.left = (x(i) * r.width / W) + "px";
      tip.style.top = (y(T[i]) * r.height / H) + "px";
      tip.hidden = false;
    }
    function hide() {
      tip.hidden = true;
      cross.setAttribute("visibility", "hidden");
      pts.forEach((p) => { p.classList.remove("is-on"); p.setAttribute("r", 4); });
    }
    hit.addEventListener("pointermove", point);
    hit.addEventListener("pointerdown", point);
    hit.addEventListener("pointerleave", hide);
  }

  // Figure 8: positions evaluated at depth 4, read off the bars.
  const SEARCHES = [
    { label: "Minimax", v: 1.28, modes: ["minimax"] },
    { label: "Alpha-beta", v: 0.17, modes: ["ab"] },
    { label: "Sorted, m = 1", v: 0.108, modes: ["sorted"] },
    { label: "Sorted, m = 250", v: 0.065, modes: ["sorted"] },
  ];
  function searchesChart() {
    const box = document.querySelector('[data-chart="searches"]');
    if (!box) return null;
    const rows = SEARCHES.map((s) => {
      const row = html("div", "hbars__row", box);
      html("span", "", row, s.label);
      const track = html("span", "", row);
      html("i", "hbars__bar", track).style.setProperty("--w", (s.v / 1.28 * 100).toFixed(1) + "%");
      html("span", "", row, s.v >= 1 ? `≈${s.v.toFixed(2)} M` : `≈${Math.round(s.v * 1000)} k`);
      return row;
    });
    return (mode) => rows.forEach((r, i) => r.classList.toggle("is-on", SEARCHES[i].modes.includes(mode)));
  }

  /* ------------------------------------------------------------------ */
  /* Search tree: minimax, alpha-beta and alpha-beta with sorted moves    */
  /* ------------------------------------------------------------------ */
  function startTree() {
    const root = document.getElementById("tree");
    if (!root) return;
    const svg = root.querySelector(".tree");
    const countEl = root.querySelector('[data-tree="count"]');
    const highlight = searchesChart() || (() => {});
    const B = 3, D = 4, LEAVES = B ** D, SPACING = 810 / LEAVES;
    const LEVEL_Y = [16, 62, 108, 154], BASE = 222, BAR = 2.8, R = [11, 10, 9, 8];
    let seed = 20230301, tree, mode = "minimax", timer = 0, started = false;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

    function build() {
      let id = 0;
      const make = (lvl) => {
        const n = { id: id++, lvl, kids: [] };
        if (lvl === D) n.v = Math.round(rnd() * 18 - 9);
        else for (let k = 0; k < B; k++) n.kids.push(make(lvl + 1));
        return n;
      };
      const t = make(0);
      // The true minimax value, and a noisy guess of it that the sorted search orders by.
      const exact = (n) => {
        if (n.lvl === D) n.exact = n.v;
        else { const vs = n.kids.map(exact); n.exact = n.lvl % 2 === 0 ? Math.max(...vs) : Math.min(...vs); }
        n.guess = n.exact + (rnd() - 0.5) * 7;
        return n.exact;
      };
      exact(t);
      return t;
    }

    const kidsOf = (n) => {
      if (mode !== "sorted") return n.kids;
      const max = n.lvl % 2 === 0;
      return n.kids.slice().sort((a, b) => (max ? b.guess - a.guess : a.guess - b.guess));
    };

    let parts;
    function draw() {
      svg.replaceChildren();
      parts = {};
      let leaf = 0;
      const place = (n) => {
        if (n.lvl === D) { n.x = (leaf++ + 0.5) * SPACING; return; }
        const kids = kidsOf(n);
        kids.forEach(place);
        n.x = (kids[0].x + kids[kids.length - 1].x) / 2;
      };
      place(tree);
      const edges = el("g", {}, svg), nodes = el("g", {}, svg);
      el("line", { class: "tree__base", x1: 0, y1: BASE, x2: 810, y2: BASE }, edges);
      const walk = (n, parent) => {
        const p = (parts[n.id] = { n });
        if (parent) {
          const y2 = n.lvl === D ? BASE - 30 : LEVEL_Y[n.lvl] - R[n.lvl];
          p.edge = el("line", { class: "tree__edge", x1: parent.x, y1: LEVEL_Y[parent.lvl] + R[parent.lvl], x2: n.x, y2 }, edges);
        }
        if (n.lvl === D) {
          const h = Math.max(1, Math.abs(n.v) * BAR);
          p.node = el("rect", { class: "tree__leaf", x: n.x - 3, y: n.v >= 0 ? BASE - h : BASE, width: 6, height: h, rx: 1 }, nodes);
          el("title", {}, p.node, `Leaf value ${n.v}`);
        } else {
          p.node = el("g", { class: "tree__node" + (n.lvl % 2 === 0 ? " tree__node--max" : "") }, nodes);
          el("circle", { cx: n.x, cy: LEVEL_Y[n.lvl], r: R[n.lvl] }, p.node);
          p.text = el("text", { x: n.x, y: LEVEL_Y[n.lvl] + 0.5 }, p.node, "");
          kidsOf(n).forEach((c) => walk(c, n));
        }
      };
      walk(tree, null);
    }

    // The search, recorded as a list of steps for the animation.
    function search(prune) {
      const steps = [];
      const go = (n, a, b) => {
        if (n.lvl === D) { steps.push(["leaf", n]); return n.v; }
        const max = n.lvl % 2 === 0, kids = kidsOf(n);
        let v = max ? -Infinity : Infinity, bound = "";
        for (let k = 0; k < kids.length; k++) {
          steps.push(["edge", kids[k]]);
          const cv = go(kids[k], a, b);
          if (max) { v = Math.max(v, cv); a = Math.max(a, v); } else { v = Math.min(v, cv); b = Math.min(b, v); }
          if (prune && a >= b && k < kids.length - 1) {
            for (let j = k + 1; j < kids.length; j++) steps.push(["cut", kids[j]]);
            bound = max ? "≥" : "≤";
            break;
          }
        }
        n.val = v; n.bound = bound;
        steps.push(["value", n]);
        return v;
      };
      go(tree, -Infinity, Infinity);
      return steps;
    }

    function cutAll(n) {
      const p = parts[n.id];
      if (p.edge) p.edge.classList.add("is-cut");
      p.node.classList.add("is-cut");
      n.kids.forEach(cutAll);
    }

    function run() {
      cancelAnimationFrame(timer);
      draw();
      highlight(mode);
      root.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
      const steps = search(mode !== "minimax");
      let s = 0, leaves = 0, lastLeaf = 0;
      const label = () => {
        const cut = LEAVES - leaves;
        countEl.textContent = `${leaves} of ${LEAVES} leaves evaluated` + (s >= steps.length && cut ? `, ${cut} cut off` : "");
      };
      const apply = (st) => {
        const [kind, n] = st, p = parts[n.id];
        if (kind === "leaf") { p.node.classList.add("is-on"); leaves++; }
        else if (kind === "edge") p.edge.classList.add("is-on");
        else if (kind === "cut") cutAll(n);
        else if (kind === "value") p.text.textContent = n.bound + n.val;
      };
      const finish = () => {
        // The line both players choose, from the root down.
        let n = tree;
        while (n.lvl < D) {
          const next = kidsOf(n).find((c) => c.lvl === D ? c.v === n.val : c.val === n.val && !c.bound);
          if (!next) break;
          parts[next.id].edge.classList.add("is-best");
          n = next;
        }
        label();
      };
      if (reduceMotion) { steps.forEach(apply); s = steps.length; finish(); return; }
      const frame = (now) => {
        // About one leaf every 35 ms, with the steps in between applied at once.
        if (now - lastLeaf >= 35) {
          lastLeaf = now;
          while (s < steps.length) {
            const st = steps[s++];
            apply(st);
            if (st[0] === "leaf") break;
          }
          label();
        }
        if (s < steps.length) timer = requestAnimationFrame(frame);
        else finish();
      };
      timer = requestAnimationFrame(frame);
    }

    tree = build();
    draw();
    highlight(mode);
    countEl.textContent = `0 of ${LEAVES} leaves evaluated`;
    root.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.mode; started = true; run(); }));
    root.querySelector('[data-tree="new"]').addEventListener("click", () => {
      seed = (Date.now() % 2147483646) + 1;
      tree = build();
      started = true;
      run();
    });
    whenSeen(svg, () => { if (!started) { started = true; run(); } });
  }

  /* ------------------------------------------------------------------ */
  /* MCTS at one node, with toy numbers                                   */
  /* ------------------------------------------------------------------ */
  function startMcts() {
    const root = document.getElementById("mcts");
    if (!root) return;
    const table = root.querySelector(".mcts");
    const NAMES = ["a", "b", "c", "d", "e", "f"];
    const PRIOR = [0.38, 0.24, 0.14, 0.11, 0.08, 0.05];
    const TRUE = [-0.25, 0.15, 0.45, -0.05, -0.5, 0.25]; // hidden from the search
    const C_PUCT = 1.5, NOISE = 0.35;
    const tauIn = root.querySelector('[data-mcts="tau-in"]'), tauOut = root.querySelector('[data-mcts="tau"]');
    const countEl = root.querySelector('[data-mcts="count"]');
    let N, W, sims, timer = 0;

    const cells = NAMES.map((name, k) => {
      const row = html("div", "mcts__row", table);
      row.setAttribute("role", "row");
      const cell = (cls) => { const c = html("span", "mcts__cell", row); c.setAttribute("role", "cell"); if (cls) c.classList.add(cls); return c; };
      cell().textContent = name;
      const p = cell(), n = cell(), q = cell("mcts__q"), pi = cell();
      const bar = (c, kind) => ({ bar: html("i", "mcts__bar mcts__bar--" + kind, c), num: html("span", "", c) });
      return { row, p: bar(p, "p"), n: bar(n, "n"), q, pi: bar(pi, "pi"), k };
    });

    function gauss() {
      let u = 0, v = 0;
      while (!u) u = Math.random();
      while (!v) v = Math.random();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }
    function reset() {
      cancelAnimationFrame(timer);
      N = [0, 0, 0, 0, 0, 0]; W = [0, 0, 0, 0, 0, 0]; sims = 0;
      render(-1);
    }
    // Selection by Q + U, evaluation by a noisy look at the hidden value, backup into W and N.
    function simulate() {
      const total = N.reduce((a, b) => a + b, 0);
      let best = 0, bestScore = -Infinity;
      for (let k = 0; k < 6; k++) {
        const q = N[k] ? W[k] / N[k] : 0;
        const u = C_PUCT * PRIOR[k] * Math.sqrt(total) / (1 + N[k]);
        if (q + u > bestScore) { bestScore = q + u; best = k; }
      }
      const v = Math.max(-1, Math.min(1, TRUE[best] + NOISE * gauss()));
      N[best]++; W[best] += v; sims++;
      return best;
    }
    function render(picked) {
      const tau = +tauIn.value;
      tauOut.textContent = tau.toFixed(1);
      const maxN = Math.max(1, ...N);
      const powered = N.map((n) => Math.pow(n, 1 / tau)), sum = powered.reduce((a, b) => a + b, 0);
      cells.forEach((c) => {
        const k = c.k, pi = sum ? powered[k] / sum : 0;
        c.p.bar.style.setProperty("--w", PRIOR[k]);
        c.p.num.textContent = PRIOR[k].toFixed(2);
        c.n.bar.style.setProperty("--w", N[k] / maxN);
        c.n.num.textContent = String(N[k]);
        c.q.textContent = N[k] ? sign(W[k] / N[k], 2) : "–";
        c.pi.bar.style.setProperty("--w", pi);
        c.pi.num.textContent = sum ? pi.toFixed(2) : "–";
        if (k === picked) {
          c.row.classList.remove("is-picked");
          void c.row.offsetWidth; // restart the flash
          c.row.classList.add("is-picked");
          setTimeout(() => c.row.classList.remove("is-picked"), 60);
        }
      });
      const top = N.indexOf(Math.max(...N));
      countEl.textContent = sims ? `${sims} simulation${sims === 1 ? "" : "s"} · most visited: move ${NAMES[top]}` : "No simulations yet";
    }

    root.querySelector('[data-mcts="one"]').addEventListener("click", () => { cancelAnimationFrame(timer); render(simulate()); });
    root.querySelector('[data-mcts="many"]').addEventListener("click", () => {
      cancelAnimationFrame(timer);
      let left = 200;
      if (reduceMotion) { let k = -1; while (left--) k = simulate(); render(k); return; }
      const frame = () => {
        let k = -1;
        for (let i = 0; i < 2 && left > 0; i++, left--) k = simulate();
        render(k);
        if (left > 0) timer = requestAnimationFrame(frame);
      };
      timer = requestAnimationFrame(frame);
    });
    root.querySelector('[data-mcts="reset"]').addEventListener("click", reset);
    tauIn.addEventListener("input", () => render(-1));
    reset();
  }

  /* ------------------------------------------------------------------ */
  /* Alpha-Beta-Zero: V(s, a) = π × w + β for the move each search picks   */
  /* ------------------------------------------------------------------ */
  function startAbz() {
    const root = document.getElementById("abz");
    if (!root) return;
    const box = root.querySelector('[data-abz="rows"]');
    const wIn = root.querySelector('[data-abz="w-in"]'), wOut = root.querySelector('[data-abz="w"]');
    const note = root.querySelector('[data-abz="note"]');
    const LO = -10, HI = 22, at = (v) => ((v - LO) / (HI - LO) * 100).toFixed(2) + "%";
    const SCENES = {
      close: {
        rows: [{ name: "MCTS’s move", pi: 0.55, beta: 0.2 }, { name: "Alpha-beta’s move", pi: 0.15, beta: 0.6 }],
        note: "Alpha-beta rates the two moves almost the same, so as soon as w passes 1, the network’s choice is played.",
      },
      blunder: {
        rows: [{ name: "MCTS’s move", pi: 0.7, beta: -9 }, { name: "Alpha-beta’s move", pi: 0.2, beta: 0.3 }],
        note: "Alpha-beta sees that the network’s favourite loses a chariot, so its own move is played until w passes 18.6.",
      },
    };
    let scene = "close";
    const rows = [0, 1].map(() => {
      const row = html("div", "abz__row", box);
      const name = html("div", "abz__name", row);
      const formula = html("div", "", row);
      const track = html("div", "abz__track", row);
      track.style.setProperty("--zero", at(0));
      const bar = html("i", "abz__bar", track);
      return { row, name, formula, bar };
    });
    function render() {
      const w = +wIn.value, S = SCENES[scene];
      wOut.textContent = w.toFixed(1);
      const V = S.rows.map((r) => r.pi * w + r.beta);
      const win = V[0] >= V[1] ? 0 : 1;
      S.rows.forEach((r, k) => {
        const o = rows[k];
        o.row.classList.toggle("is-chosen", k === win);
        o.name.textContent = r.name;
        if (k === win) html("small", "", o.name, "is played");
        o.formula.textContent = `V = ${r.pi.toFixed(2)} × ${w.toFixed(1)} ${r.beta < 0 ? "−" : "+"} ${Math.abs(r.beta).toFixed(1)} = ${sign(V[k], 2)}`;
        const v = Math.max(LO, Math.min(HI, V[k]));
        o.bar.style.left = at(Math.min(0, v));
        o.bar.style.width = ((Math.abs(v) / (HI - LO)) * 100).toFixed(2) + "%";
      });
      note.textContent = `${S.note} Toy numbers: π is the share of MCTS visits, β the alpha-beta score in soldiers.`;
      root.querySelectorAll("[data-abz]").forEach((b) => { if (b.dataset.abz in SCENES) b.setAttribute("aria-pressed", String(b.dataset.abz === scene)); });
    }
    root.querySelectorAll("[data-abz]").forEach((b) => {
      if (b.dataset.abz in SCENES) b.addEventListener("click", () => { scene = b.dataset.abz; render(); });
    });
    wIn.addEventListener("input", render);
    render();
  }

  startBoard();
  startPerft();
  versionsChart();
  startTree();
  startMcts();
  startAbz();
})();
