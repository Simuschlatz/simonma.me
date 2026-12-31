// AlphaBing card: one turn of the engine as one continuous shot.
//   moves     every piece of the side to move fans out into its legal moves
//   split     the moves fly off the board, which fades, and become the inner ring of two round trees
//   search    alpha-beta (left) goes round its moves in order and cuts most replies off; MCTS (right) grows
//             unevenly, deep where it looks promising
//   pick      each search marks its move, which flies back to the returning board and becomes an arrow
//   sum       the two ratings of each candidate are added up, and the higher total wins
//   play      the move is played, the opponent replies, and the next turn begins
// Three turns, then the loop starts over. The position, the legal moves, the alpha-beta tree (order, branches
// searched and cut) and its ratings are recorded from a real search four moves deep with AlphaBing's own
// evaluation and move ordering (local/alphabing-card/record.mjs). The MCTS tree, its picks and its ratings are drawn, not computed.
// draw(t) depends only on t, so any moment of the loop can be drawn on its own.

(function () {
  "use strict";

  const root = document.getElementById("alphabing");
  if (!root) return;
  const canvas = root.querySelector(".frames__canvas"), ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Data ---------- */

  // start: the 90 points row by row from Black's side, Red positive (as in js/xiangqi.js). A move is from * 90 + to.
  // Per turn: the legal moves in search order, how many replies alpha-beta searched after each and how many there
  // were (seen, all), how many answers it searched after every third of those replies (answers), the picks and
  // alpha-beta's rating of both, the move played and the reply.
  const DATA = {"start":[-5,0,-3,-2,-1,-2,-3,-5,0,0,0,0,0,0,0,0,0,0,0,-6,-4,0,0,0,-4,-6,0,-7,0,-7,0,-7,0,0,0,-7,0,0,0,0,0,0,-7,0,0,0,0,7,0,0,0,0,0,0,7,0,0,0,7,0,7,0,7,0,6,0,0,6,0,4,0,0,0,0,0,0,0,0,0,0,0,5,4,3,2,1,2,3,5,0],"turns": [
    {"moves":[7945,6061,7726,4268,4905,5269,5451,5633,7533,7636,7816,7901,6286,6290,7443,7445,5815,5806,5797,5788,5833,5823,5825,5826,6106,6096,6095,6098,7362,7353,7999,7990,7981,7972,7963,7954,8009],"seen":[31,33,38,2,4,38,2,4,4,38,4,2,2,2,37,37,2,2,2,4,2,8,8,8,2,2,2,2,1,1,4,4,4,4,1,4,2],"all":[31,33,38,38,38,38,38,38,38,38,38,38,38,38,37,37,37,36,35,34,39,39,39,39,38,38,38,38,38,38,37,36,35,34,33,32,39],"answers":[[30,1,1,1,1,1,1,1,1,1,1],[36,2,2,1,1,1,2,2,2,1,1],[37,35,14,14,14,14,14,14,3,14,1,14,14],[39],[38,38],[39,39,16,16,16,16,16,16,3,16,1,16,16],[39],[38,38],[4,35],[3,36,15,15,15,15,15,15,3,15,1,15,15],[38,37],[39],[37],[40],[35,2,3,9,4,1,3,3,6,3,9,9,1],[38,2,3,10,4,1,3,1,6,3,10,10,1],[38],[37],[41],[37,39],[44],[32,3,2],[33,3,2],[37,2,3],[42],[42],[37],[43],[44],[35],[44,44],[37,37],[37,37],[42,42],[30],[41,41],[33]],"ab":7445,"mcts":7954,"scores":[-7,-14],"play":7954,"reply":2276},
    {"moves":[3067,6061,3091,3095,7726,4268,4905,5269,5451,5633,7533,7636,7816,7901,6298,6286,6290,7443,7445,5815,5806,5797,5788,5833,5823,5825,5826,6106,6096,6095,6098,3085,3076,3103,3112,3121,3130,3139,3148,3093,3092,7362,7353],"seen":[33,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,2,5,1,1],"all":[33,31,8,42,36,36,36,36,36,36,36,36,36,36,36,36,36,35,35,35,34,33,32,37,37,37,37,36,36,36,36,33,33,37,38,39,40,41,42,40,42,36,36],"answers":[[30,1,1,1,1,1,1,1,1,1,1],[38],[30],[30],[28],[32],[31],[32],[32],[31],[28],[29],[30],[31],[32],[28],[32],[28],[31],[31],[30],[34],[30],[34],[25],[26],[30],[35],[36],[30],[37],[30],[30],[30],[30],[30],[30],[28],[30],[36],[42,19],[38],[27]],"ab":3067,"mcts":3093,"scores":[1,-16],"play":3067,"reply":2167},
    {"moves":[6061,7726,4268,4905,5269,5451,5633,7533,7636,7816,7901,6298,6286,6290,7443,7445,5815,5806,5797,5788,5833,5823,5825,5826,6106,6096,6095,6098,7362,7353],"seen":[27,33,2,5,33,2,5,5,33,5,2,2,2,2,32,32,3,3,3,5,3,9,9,9,2,2,3,2,1,1],"all":[27,33,33,33,33,33,33,33,33,33,33,33,33,33,32,32,32,31,30,29,34,34,34,34,33,33,33,33,33,33],"answers":[[29,1,1,3,1,1,1,1,1],[30,15,14,14,14,1,14,14,14,14,14],[32],[31,31],[32,17,16,16,16,1,16,16,16,16,16],[32],[31,16],[4,15],[3,16,15,15,15,1,15,15,15,15,15],[31,17],[31],[32],[29],[32],[28,1,1,28,8,5,2,5,2,8,8],[31,1,1,31,9,5,2,5,2,9,9],[31],[30],[34],[30,17],[37],[25,1,1],[26,1,1],[30,1,1],[35],[35],[30],[36],[37],[28]],"ab":7445,"mcts":5788,"scores":[1,-10],"play":7445,"reply":283}
  ]};
  // MCTS's ratings of the two candidates (alpha-beta's pick, its own), as bar lengths. Drawn.
  const MCTS_RATING = [[0.12, 0.42], [0.18, 0.34], [0.2, 0.3]];
  const GLYPHS = { 1: "帥", 2: "仕", 3: "相", 4: "馬", 5: "車", 6: "炮", 7: "兵", "-1": "將", "-2": "士", "-3": "象", "-4": "馬", "-5": "車", "-6": "砲", "-7": "卒" };

  /* ---------- Timeline of a turn: start and length in seconds ---------- */

  const T = { moves: [0.5, 2.2], split: [3.5, 1.5], search: [4.9, 5.6], pick: [10.6, 0.5], back: [11.6, 1.2], arrow: [12.4, 0.6], sum: [13.1, 1.6], slide: [16.2, 0.8], play: [17, 0.8], reply: [18.3, 0.8] };
  const TURN = 19.6, LOOP = TURN * DATA.turns.length, STILL = 10.5; // STILL is the moment shown with reduced motion

  /* ---------- Helpers ---------- */

  const css = getComputedStyle(document.documentElement);
  const C = {}; // colours, filled in start()
  const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
  const mix = (a, b, f) => a + (b - a) * f;
  const ramp = (t, from, len) => Math.max(0, Math.min(1, (t - from) / len));
  const ease = (f) => f * f * f * (10 + f * (6 * f - 15)); // gentle start and stop
  const phase = (t, name) => ramp(t, T[name][0], T[name][1]);
  const from = (m) => (m / 90) | 0, to = (m) => m % 90;
  function random(seed) { // the same tree on every visit
    let a = seed;
    return () => { a = (a + 0x6D2B79F5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  }

  /* ---------- Turns: boards and trees ---------- */

  const boards = [DATA.start];
  const after = (board, m) => { const b = board.slice(); b[to(m)] = b[from(m)]; b[from(m)] = 0; return b; };
  DATA.turns.forEach((turn) => boards.push(after(after(boards[boards.length - 1], turn.play), turn.reply)));

  // Both trees are round: a node has an angle (a, in turns, clockwise from the top) and a level (its ring).
  // Alpha-beta: one branch for every three replies searched and one for every twelve answers to them (all of
  // them would fill the card). The replies that were cut keep some of their room, so the tree has gaps there.
  function pruned(turn) {
    const EDGE = 1.2, fans = turn.answers.map((list) => list.map((n) => Math.ceil(n / 12))), stubs = turn.moves.map((m, k) => Math.min(5, Math.ceil((turn.all[k] - turn.seen[k]) / 7)));
    const rooms = fans.map((list, k) => EDGE + stubs[k] * 0.8 + list.reduce((sum, n) => sum + n, 0)), all = rooms.reduce((sum, n) => sum + n, 0);
    let at = 0;
    return turn.moves.map((m, k) => {
      const node = { m, at: at / all, a: (at + rooms[k] / 2) / all, room: rooms[k] / all, kids: [], cut: [] };
      let y = at + EDGE / 2;
      fans[k].forEach((n) => { node.kids.push({ a: (y + n / 2) / all, leaves: Array.from({ length: n }, (_, i) => (y + i + 0.5) / all) }); y += n; });
      for (let i = 0; i < stubs[k]; i++) node.cut.push((y + 0.8 * (i + 0.7)) / all);
      at += rooms[k];
      return node;
    });
  }

  // MCTS, drawn: simulations walk down the tree, mostly to the branches visited before, and each adds a node.
  function grown(turn, seed) {
    const rand = random(seed), order = turn.moves.slice().sort((a, b) => from(a) - from(b) || a - b);
    const top = { d: 0, kids: [], visits: 0, born: 0 };
    order.forEach((m) => top.kids.push({ m, d: 1, kids: [], visits: 0, born: 0, up: top, prior: m === turn.mcts ? 1 : m === turn.ab ? 0.6 : Math.pow(rand(), 7) * 0.8 }));
    const all = top.kids.slice(), sims = [], SIMS = 210;
    for (let s = 0; s < SIMS; s++) {
      let node = top;
      const walk = [top];
      for (;;) {
        if (node.d === 7) break;
        const open = node.d ? 1 + Math.floor(Math.sqrt(node.visits) * 0.5) : node.kids.length;
        if (node.d && node.kids.length < open) {
          const kid = { d: node.d + 1, kids: [], visits: 0, born: s / SIMS, up: node, prior: 0.25 + 0.75 * rand() };
          node.kids.push(kid); all.push(kid); walk.push(kid); kid.visits++;
          break;
        }
        node = node.kids.reduce((best, k) => (k.prior * Math.sqrt(node.visits + 1) / (1 + k.visits) + 0.5 * k.prior > best.prior * Math.sqrt(node.visits + 1) / (1 + best.visits) + 0.5 * best.prior ? k : best));
        walk.push(node);
      }
      walk.forEach((n) => { if (n !== walk[walk.length - 1] || n.d === 7 || n.visits === 0) n.visits++; });
      sims.push({ at: s / SIMS, walk });
    }
    let y = 0;
    const rows = (n) => { if (!n.kids.length) { n.a = y + 0.5; y += 1; return; } n.kids.forEach(rows); n.a = n.kids.reduce((sum, k) => sum + k.a, 0) / n.kids.length; };
    top.kids.forEach((n) => { y += 0.7; rows(n); y += 0.7; });
    all.forEach((n) => { n.a /= y; for (let q = n; q.d; q = q.up) n.top = q; });
    all.forEach((n) => { n.shows = n.d === 1 ? 0 : Math.max(n.born, n.up.shows + 0.035); }); // a node waits for its parent
    sims.forEach((s) => { s.at = Math.max(s.at, s.walk[s.walk.length - 1].shows); });
    return { all, sims, end: Math.max(...all.map((n) => n.shows)) + 0.07, first: new Map(top.kids.map((n) => [n.m, n])), most: Math.max(...top.kids.map((n) => n.visits)) };
  }
  const left = DATA.turns.map(pruned), right = DATA.turns.map((turn, k) => grown(turn, 11 + k));

  /* ---------- Layout ---------- */

  let W = 0, H = 0, px = 1, big = null, aside = 0, A = null, B = null;

  function layout() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h || (w === W && h === H && dpr === px)) return false;
    canvas.width = W = w; canvas.height = H = h; px = dpr;
    big = { x: W / 2, y: (H - 16 * px) / 2, cell: Math.min((H - 44 * px) / 9.9, (W - 40 * px) / 8.9) };
    aside = Math.min(76 * px, W / 2 - 4.45 * big.cell - 10 * px); // how far the board moves left to make room for the ratings
    // The two trees: centre and radius.
    const r = Math.min(W / 4 - 9 * px, (H - 36 * px) / 2), y = (H - 18 * px) / 2;
    A = { x: W / 4 + px, y, r }; B = { x: (3 * W) / 4 - px, y, r };
    return true;
  }
  const ringA = [0, 0.36, 0.7, 1], ringB = (d) => (d ? 0.3 + (0.7 * (d - 1)) / 6 : 0); // radius of each level
  const polar = (tree, a, r) => { const w = 2 * Math.PI * (a - 0.25); return { x: tree.x + Math.cos(w) * r * tree.r, y: tree.y + Math.sin(w) * r * tree.r }; };
  const point = (b, i) => ({ x: b.x + ((i % 9) - 4) * b.cell, y: b.y + (((i / 9) | 0) - 4.5) * b.cell });

  /* ---------- Drawing ---------- */

  const dot = (x, y, r, style) => { ctx.fillStyle = style; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  const ring = (x, y, r, width, style) => { ctx.strokeStyle = style; ctx.lineWidth = width * px; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); };
  // A branch leaves its node outwards and arrives outwards; `f` is how much of it has grown.
  function curve(tree, a0, r0, a1, r1) {
    const m = (r0 + r1) / 2;
    return [polar(tree, r0 ? a0 : a1, r0), polar(tree, r0 ? a0 : a1, m), polar(tree, a1, m), polar(tree, a1, r1)];
  }
  function along(c, f) {
    const g = 1 - f, a = g * g * g, b = 3 * g * g * f, d = 3 * g * f * f, e = f * f * f;
    return { x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x, y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y };
  }
  function branch(tree, a0, r0, a1, r1, f = 1) {
    if (f <= 0) return;
    const c = curve(tree, a0, r0, a1, r1);
    ctx.moveTo(c[0].x, c[0].y);
    if (f >= 1) { ctx.bezierCurveTo(c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y); return; }
    for (let k = 1; k <= 8; k++) { const p = along(c, (f * k) / 8); ctx.lineTo(p.x, p.y); }
  }
  function stroke(style, width, path) { ctx.strokeStyle = style; ctx.lineWidth = width * px; ctx.beginPath(); path(); ctx.stroke(); }
  function text(s, x, y, color, alpha, align, size) {
    ctx.font = `${(size || 11) * px}px "IBM Plex Mono", monospace`;
    ctx.textAlign = align; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = rgba(color, alpha); ctx.fillText(s, x, y);
  }

  function drawGrid(b, alpha) {
    const x = (c) => b.x + (c - 4) * b.cell, y = (r) => b.y + (r - 4.5) * b.cell;
    ctx.strokeStyle = rgba(C.line, alpha); ctx.lineWidth = 0.8 * px;
    ctx.beginPath();
    for (let r = 0; r < 10; r++) { ctx.moveTo(x(0), y(r)); ctx.lineTo(x(8), y(r)); }
    for (let c = 0; c < 9; c++) {
      if (c === 0 || c === 8) { ctx.moveTo(x(c), y(0)); ctx.lineTo(x(c), y(9)); continue; }
      ctx.moveTo(x(c), y(0)); ctx.lineTo(x(c), y(4)); ctx.moveTo(x(c), y(5)); ctx.lineTo(x(c), y(9)); // the river stays open
    }
    for (const r of [0, 7]) { ctx.moveTo(x(3), y(r)); ctx.lineTo(x(5), y(r + 2)); ctx.moveTo(x(5), y(r)); ctx.lineTo(x(3), y(r + 2)); }
    ctx.stroke();
  }
  // Red pieces are light discs, black ones dark discs with a light rim, so the sides also differ without colour.
  function drawPiece(p, x, y, cell, alpha = 1) {
    const r = 0.43 * cell;
    ctx.globalAlpha = alpha;
    dot(x, y, r, p > 0 ? C.piece : C.black);
    if (p < 0) ring(x, y, r - 0.5 * px, 1, C.piece);
    ctx.font = `600 ${1.16 * r}px "Noto Serif SC", "Songti SC", serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = p > 0 ? C.red : C.piece;
    ctx.fillText(GLYPHS[p], x, y + 0.05 * r);
    ctx.globalAlpha = 1;
  }

  // The board, with a move under way: the mover slides and a captured piece fades as it arrives.
  function drawBoard(b, k, t, alpha) {
    const turn = DATA.turns[k], played = t >= T.reply[0];
    const board = played ? after(boards[k], turn.play) : boards[k], m = played ? turn.reply : turn.play, f = ease(phase(t, played ? "reply" : "play"));
    drawGrid(b, alpha);
    for (let i = 0; i < 90; i++) {
      if (!board[i] || (f && i === from(m))) continue;
      const p = point(b, i);
      drawPiece(board[i], p.x, p.y, b.cell, alpha * (i === to(m) ? 1 - ramp(f, 0.7, 0.3) : 1));
    }
    if (!f) return;
    const a = point(b, from(m)), z = point(b, to(m));
    ring(a.x, a.y, 0.2 * b.cell, 1, rgba(C.muted, 0.8 * f)); // where it came from
    drawPiece(board[from(m)], mix(a.x, z.x, f), mix(a.y, z.y, f), b.cell);
  }

  // Every legal move as a line from its piece, with a dot where it lands.
  const reach = (turn, m, t) => { const files = turn.order || (turn.order = [...new Set(turn.moves.map(from))].sort((a, b) => (a % 9) - (b % 9) || a - b)); return ease(ramp(t, T.moves[0] + (files.indexOf(from(m)) / files.length) * (T.moves[1] - 0.7), 0.7)); };
  function drawMoves(b, k, t) {
    const turn = DATA.turns[k], fade = 1 - ramp(t, T.split[0], 0.5);
    if (t < T.moves[0] || !fade) return;
    ctx.strokeStyle = rgba(C.text, 0.55 * fade); ctx.lineWidth = 1 * px;
    ctx.beginPath();
    turn.moves.forEach((m) => {
      const f = reach(turn, m, t), a = point(b, from(m)), z = point(b, to(m)), d = Math.hypot(z.x - a.x, z.y - a.y), s = (0.46 * b.cell) / d;
      if (f <= s) return;
      ctx.moveTo(mix(a.x, z.x, s), mix(a.y, z.y, s)); ctx.lineTo(mix(a.x, z.x, f), mix(a.y, z.y, f));
    });
    ctx.stroke();
  }
  // The dots land on the board, then each flies out twice, into both trees.
  function drawSeeds(b, k, t) {
    const turn = DATA.turns[k];
    if (t < T.moves[0] || t >= T.split[0] + T.split[1]) return;
    left[k].forEach((n, i) => {
      const z = point(b, to(n.m)), shown = ramp(reach(turn, n.m, t), 0.85, 0.15), r = 2.3 * px;
      if (!shown) return;
      const f = ease(ramp(t, T.split[0] + (0.4 * i) / turn.moves.length, 1.1));
      if (!f) { if (boards[k][to(n.m)]) ring(z.x, z.y, 0.5 * b.cell, 1.3, rgba(C.text, shown)); else dot(z.x, z.y, r * shown, rgba(C.text, 1)); return; }
      for (const p of [polar(A, n.a, ringA[1]), polar(B, right[k].first.get(n.m).a, ringB(1))]) dot(mix(z.x, p.x, f), mix(z.y, p.y, f), mix(r, 1.3 * px, f), rgba(C.text, mix(1, 0.75, f)));
    });
  }
  // The position both searches start from, and its first moves.
  function drawRoots(k, t, shown) {
    const grow = ease(ramp(t, T.split[0] + 0.7, 0.8)), quiet = dimmed(t);
    stroke(rgba(C.text, 0.2 * shown * quiet), 0.6, () => {
      left[k].forEach((n) => branch(A, 0, 0, n.a, ringA[1], grow));
      right[k].first.forEach((n) => branch(B, 0, 0, n.a, ringB(1), grow));
    });
  }
  const dimmed = (t) => mix(1, 0.3, ease(ramp(t, T.pick[0], 0.6))); // everything but the picks steps back
  const settled = (t) => (t >= T.split[0] + T.split[1] ? 1 : 0); // the flying dots have arrived

  // Left: the search goes round the moves in order. Each opens its replies and their answers; once one reply
  // refutes the move, the rest are cut, and only their stubs stay. What was searched last is the brightest.
  function drawPruned(k, t, shown) {
    const nodes = left[k], turn = DATA.turns[k], now = t - T.search[0], quiet = dimmed(t);
    nodes.forEach((n, i) => {
      const age = now - 0.85 * T.search[1] * (0.6 * n.at + 0.4 * (i / nodes.length)), mine = n.m === turn.ab ? 1 : quiet;
      if (age <= 0) { dot(...at(A, n.a, ringA[1]), 1.3 * px, rgba(C.text, 0.6 * shown * settled(t))); return; }
      const fresh = 1 - ease(ramp(age, 0.3, 1.1)), glow = shown * mine * (n.m === turn.ab ? Math.max(fresh, 1 - ramp(quiet, 0.3, 0.7)) * 0.4 + 0.6 : 0.6 + 0.4 * fresh);
      if (n.cut.length) {
        const drop = ease(ramp(age, 0.4, 0.5)), end = mix(ringA[2], ringA[1] + 0.13, drop);
        stroke(rgba(C.muted, mix(0.8, 0.45, drop) * shown * mine), 0.6, () => n.cut.forEach((a) => branch(A, n.a, ringA[1], mix(a, mix(n.a, a, 0.8), drop), end, ease(ramp(age, 0, 0.3)))));
      }
      const step = (j) => (0.35 * j) / n.kids.length;
      stroke(rgba(C.warm, glow), 1.3, () => branch(A, 0, 0, n.a, ringA[1], ease(ramp(age, 0, 0.2))));
      stroke(rgba(C.warm, 0.9 * glow), 0.8, () => n.kids.forEach((q, j) => branch(A, n.a, ringA[1], q.a, ringA[2], ease(ramp(age, 0.05 + step(j), 0.35)))));
      stroke(rgba(C.warm, 0.62 * glow), 0.6, () => n.kids.forEach((q, j) => { const f = ease(ramp(age, 0.35 + step(j), 0.4)); if (f) q.leaves.forEach((a) => branch(A, q.a, ringA[2], a, ringA[3], f)); }));
      n.kids.forEach((q, j) => { if (age > 0.35 + step(j)) dot(...at(A, q.a, ringA[2]), 0.95 * px, rgba(C.warm, glow)); });
      dot(...at(A, n.a, ringA[1]), 1.6 * px, rgba(C.warm, glow));
    });
    dot(A.x, A.y, 3 * px, rgba(C.text, shown * mix(1, 0.6, 1 - quiet)));
  }
  const at = (tree, a, r) => { const p = polar(tree, a, r); return [p.x, p.y]; };

  // Right: small lights run out along the tree, and where each ends a node appears. Busy branches grow thicker.
  function drawGrown(k, t, shown) {
    const tree = right[k], turn = DATA.turns[k], run = phase(t, "search") * tree.end, quiet = dimmed(t);
    const alpha = (n) => shown * (n.top.m === turn.mcts ? 1 : quiet), line = (n) => [B, n.up.a || 0, ringB(n.d - 1), n.a, ringB(n.d)];
    const weight = (n) => Math.sqrt(n.visits / tree.most) * Math.min(1, 0.35 + 0.65 * ramp(run, n.shows, 1.05 - n.shows));
    tree.all.forEach((n) => {
      const f = n.d === 1 ? (n.visits ? Math.min(1, run * 12) : 0) : ease(ramp(run, n.shows, 0.05));
      if (f) stroke(rgba(C.cool, (0.4 + 0.5 * weight(n)) * alpha(n)), 0.6 + 2 * weight(n), () => branch(...line(n), f));
    });
    tree.all.forEach((n) => {
      const lit = n.visits > 0 && run > n.shows, a = n.d === 1 ? settled(t) : ramp(run, n.shows + 0.035, 0.03);
      if (a) dot(...at(B, n.a, ringB(n.d)), (n.d === 1 ? 1.3 : 1.1) * px + (lit ? 1.7 * weight(n) * px : 0), rgba(lit ? C.cool : C.text, (lit ? 0.95 : 0.5) * a * alpha(n)));
    });
    dot(B.x, B.y, 3 * px, rgba(C.text, shown * mix(1, 0.6, 1 - quiet)));
    if (run >= tree.end) return;
    tree.sims.forEach((s, i) => {
      if (i % 4) return; // every fourth is enough to see where the search goes
      const age = (run - s.at) / 0.1 + 0.6;
      if (age <= 0 || age >= 1) return;
      const h = age * (s.walk.length - 1), j = Math.min(s.walk.length - 2, Math.floor(h));
      if (j < 0) return;
      const p = along(curve(...line(s.walk[j + 1])), h - j);
      dot(p.x, p.y, 1.8 * px, rgba(C.text, Math.sin(Math.PI * age) * shown));
    });
  }

  // Each search marks its move, which flies back to the board and becomes an arrow. The one not played fades.
  function drawPicks(b, k, t) {
    const turn = DATA.turns[k], on = ease(phase(t, "pick")), gone = 1 - ramp(t, T.slide[0] - 0.1, 0.4);
    if (!on || !gone) return;
    const won = ramp(t, T.sum[0] + T.sum[1], 0.4), f = ease(phase(t, "back")), arrow = ease(phase(t, "arrow"));
    const n = left[k].find((x) => x.m === turn.ab), q = right[k].first.get(turn.mcts);
    [[polar(A, n.a, ringA[1]), C.warm, turn.ab], [polar(B, q.a, ringB(1)), C.cool, turn.mcts]].forEach(([p, color, m]) => {
      const z = point(b, from(m)), x = mix(p.x, z.x, f), y = mix(p.y, z.y, f), lost = m === turn.play ? 1 : 1 - 0.75 * won;
      if (f < 1) dot(x, y, 3 * px * on, rgba(color, 1 - ramp(f, 0.75, 0.25)));
      ring(x, y, mix(5.5 * px, 0.5 * b.cell, f) * on, 1.4, rgba(color, on * lost * gone));
      if (arrow) drawArrow(b, m, arrow, color, lost * gone);
    });
  }
  function drawArrow(b, m, f, color, alpha) {
    const a = point(b, from(m)), z = point(b, to(m)), d = Math.hypot(z.x - a.x, z.y - a.y), ux = (z.x - a.x) / d, uy = (z.y - a.y) / d;
    const x = mix(a.x, z.x, f), y = mix(a.y, z.y, f), s = 4.5 * px;
    if (f * d < 0.6 * b.cell) return;
    ctx.strokeStyle = rgba(color, alpha); ctx.lineWidth = 2 * px; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(a.x + ux * 0.5 * b.cell, a.y + uy * 0.5 * b.cell); ctx.lineTo(x, y);
    ctx.moveTo(x - s * (ux - 0.7 * uy), y - s * (uy + 0.7 * ux)); ctx.lineTo(x, y); ctx.lineTo(x - s * (ux + 0.7 * uy), y - s * (uy - 0.7 * ux));
    ctx.stroke();
    ctx.lineCap = "butt"; ctx.lineJoin = "miter";
  }

  // The candidates' ratings beside the board: alpha-beta's part, then MCTS's on top of it.
  function drawSum(b, k, t) {
    const turn = DATA.turns[k], f = phase(t, "sum") * T.sum[1], shown = 1 - ramp(t, T.slide[0] - 0.1, 0.4);
    if (!f || !shown) return;
    const won = ease(ramp(t, T.sum[0] + T.sum[1], 0.4)), x0 = b.x + 4.45 * b.cell + 30 * px, full = Math.min(110 * px, W - 24 * px - x0), h = 8 * px, step = 26 * px;
    const parts = [turn.ab, turn.mcts].map((m, i) => [0.5 + turn.scores[i] / 60, MCTS_RATING[k][i]]), longest = Math.max(...parts.map((p) => p[0] + p[1])); // scaled to fit
    [[turn.ab, C.warm], [turn.mcts, C.cool]].forEach(([m, mark], i) => {
      const y = b.y + (i - 0.5) * step - h / 2, wa = (parts[i][0] / longest) * full * ease(ramp(f, 0.1, 0.6)), wb = (parts[i][1] / longest) * full * ease(ramp(f, 0.75, 0.7));
      const alpha = shown * (m === turn.play ? 1 : 1 - 0.65 * won);
      ring(x0 - 11 * px, y + h / 2, 3.6 * px, 1.4, rgba(mark, alpha * ramp(f, 0, 0.3)));
      ctx.fillStyle = rgba(C.warm, alpha); ctx.fillRect(x0, y, wa, h);
      ctx.fillStyle = rgba(C.cool, alpha); ctx.fillRect(x0 + wa, y, wb, h);
      if (m === turn.play && won) { ctx.strokeStyle = rgba(C.text, won * shown); ctx.lineWidth = px; ctx.strokeRect(x0 - 3 * px, y - 3 * px, wa + wb + 6 * px, h + 6 * px); }
    });
  }

  function draw(time) {
    const k = Math.min(DATA.turns.length - 1, Math.floor(time / TURN)), t = time - k * TURN;
    ctx.clearRect(0, 0, W, H);
    // The board is there at both ends of the turn; the trees have the card to themselves in between.
    const returned = t > T.search[0], b = { x: big.x - (returned ? aside * (1 - ease(phase(t, "slide"))) : 0), y: big.y, cell: big.cell };
    const board = returned ? ease(ramp(t, T.back[0] + 0.3, 0.8)) : 1 - ease(ramp(t, T.split[0] + 0.1, 0.8));
    const shown = ramp(t, T.split[0] + 0.7, 0.4) * (1 - ease(ramp(t, T.back[0], 0.7)));
    if (shown) { drawRoots(k, t, shown); drawPruned(k, t, shown); drawGrown(k, t, shown); }
    if (board) drawBoard(b, k, t, board);
    drawMoves(b, k, t);
    drawPicks(b, k, t);
    drawSum(b, k, t);
    drawSeeds(b, k, t);
    const y = H - 9 * px, say = (from, till) => Math.min(ramp(t, from, 0.25), 1 - ramp(t, till - 0.2, 0.2));
    text("Legal moves", 14 * px, y, C.muted, say(0.5, 3.7), "left");
    text("Alpha-beta", A.x, y, C.warm, say(4.7, 11.9), "center");
    text("MCTS", B.x, y, C.cool, say(4.7, 11.9), "center");
    text("Ratings added up", 14 * px, y, C.text, say(13, 16.4), "left");
    text("Move played", 14 * px, y, C.text, say(16.9, 18.3), "left");
    text("The opponent replies", 14 * px, y, C.muted, say(18.3, TURN), "left");
    canvas.style.opacity = String(Math.min(ramp(time, 0, 0.3), 1 - ramp(time, LOOP - 0.5, 0.4)));
  }

  /* ---------- Start ---------- */

  function start() {
    // Safari can run this script before the stylesheet has arrived, so wait until its colours exist.
    if (!css.getPropertyValue("--panel-accent")) { setTimeout(start, 30); return; }
    const hex = (name) => css.getPropertyValue(name).trim(), rgb = (name) => hex(name).match(/\w\w/g).map((h) => parseInt(h, 16));
    Object.assign(C, { warm: rgb("--panel-accent"), cool: rgb("--panel-forecast"), text: rgb("--panel-text"), muted: rgb("--panel-muted"), line: rgb("--panel-line"), piece: hex("--panel-piece"), red: hex("--panel-piece-red"), black: hex("--panel-piece-black") });
    root.classList.add("is-live");
    const pace = window.Calm ? window.Calm(root.closest(".card")) : () => 1; // slows to a stop while another card is read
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
    // The still has to be redrawn once its fonts are there.
    if (reduceMotion) Promise.all([document.fonts.load('11px "IBM Plex Mono"'), document.fonts.load('600 16px "Noto Serif SC"', Object.values(GLYPHS).join(""))]).then(() => { layout(); draw(STILL); }, () => {});
  }
  start();
})();
