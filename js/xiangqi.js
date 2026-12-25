// A small Xiangqi move generator for the AlphaBing page (alphabing/index.html) and its perft worker
// (js/alphabing-worker.js). Plain script: it sets self.Xiangqi in a window and in a worker alike.
//
// The board is a list of 90 points, row by row from Black's side (index = row * 9 + column), like the
// one-dimensional board in AlphaBing. Red pieces are positive numbers, Black's negative. Legal moves come
// from trying each pseudo-legal move and checking whether the mover's general is then attacked, which is
// simpler than AlphaBing's attack data but gives the same moves.

(function (scope) {
  "use strict";

  const K = 1, A = 2, E = 3, H = 4, R = 5, C = 6, P = 7; // general, advisor, elephant, horse, chariot, cannon, soldier
  const RED = 1, BLACK = -1;
  const NAMES = { 1: "General", 2: "Advisor", 3: "Elephant", 4: "Horse", 5: "Chariot", 6: "Cannon", 7: "Soldier" };
  const GLYPHS = { 1: ["帥", "將"], 2: ["仕", "士"], 3: ["相", "象"], 4: ["馬", "馬"], 5: ["車", "車"], 6: ["炮", "砲"], 7: ["兵", "卒"] };

  const row = (i) => (i / 9) | 0, col = (i) => i % 9;
  const on = (r, c) => r >= 0 && r < 10 && c >= 0 && c < 9;
  const inPalace = (r, c, side) => c >= 3 && c <= 5 && (side === RED ? r >= 7 && r <= 9 : r >= 0 && r <= 2);
  const ownHalf = (r, side) => (side === RED ? r >= 5 : r <= 4);

  const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  // Horse jumps with the point that blocks them (the first step of the jump).
  const HORSE = [[-2, -1, -1, 0], [-2, 1, -1, 0], [2, -1, 1, 0], [2, 1, 1, 0], [-1, -2, 0, -1], [1, -2, 0, -1], [-1, 2, 0, 1], [1, 2, 0, 1]];

  // FEN-like layout: rows from Black's side, Red in capitals.
  const LETTERS = { k: K, a: A, b: E, e: E, n: H, h: H, r: R, c: C, p: P };
  function parse(fen) {
    const [rows, turn] = fen.trim().split(/\s+/);
    const board = new Int8Array(90);
    rows.split("/").forEach((line, r) => {
      let c = 0;
      for (const ch of line) {
        if (/\d/.test(ch)) { c += +ch; continue; }
        const t = LETTERS[ch.toLowerCase()];
        board[r * 9 + c] = ch === ch.toUpperCase() ? t : -t;
        c++;
      }
    });
    return { board, side: turn === "b" ? BLACK : RED };
  }
  const START = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w";

  // Every move the piece patterns allow, ignoring whether the own general is left in danger.
  // A move is from * 90 + to.
  function pseudo(board, side, out) {
    out.length = 0;
    for (let i = 0; i < 90; i++) {
      const p = board[i];
      if (!p || (p > 0) !== (side > 0)) continue;
      pieceMoves(board, i, out);
    }
    return out;
  }

  function pieceMoves(board, i, out) {
    const p = board[i], side = p > 0 ? RED : BLACK, t = p * side, r = row(i), c = col(i);
    const add = (rr, cc) => { const j = rr * 9 + cc, q = board[j]; if (!q || (q > 0) !== (side > 0)) out.push(i * 90 + j); };
    if (t === K) {
      for (const [dr, dc] of ORTHO) if (inPalace(r + dr, c + dc, side)) add(r + dr, c + dc);
    } else if (t === A) {
      for (const [dr, dc] of DIAG) if (inPalace(r + dr, c + dc, side)) add(r + dr, c + dc);
    } else if (t === E) {
      for (const [dr, dc] of DIAG) {
        const rr = r + 2 * dr, cc = c + 2 * dc;
        if (on(rr, cc) && ownHalf(rr, side) && !board[(r + dr) * 9 + c + dc]) add(rr, cc);
      }
    } else if (t === H) {
      for (const [dr, dc, lr, lc] of HORSE) {
        const rr = r + dr, cc = c + dc;
        if (on(rr, cc) && !board[(r + lr) * 9 + c + lc]) add(rr, cc);
      }
    } else if (t === R || t === C) {
      for (const [dr, dc] of ORTHO) {
        let rr = r + dr, cc = c + dc, screen = false;
        while (on(rr, cc)) {
          const q = board[rr * 9 + cc];
          if (!screen) {
            if (!q) out.push(i * 90 + rr * 9 + cc);
            else if (t === R) { if ((q > 0) !== (side > 0)) out.push(i * 90 + rr * 9 + cc); break; }
            else screen = true; // the cannon needs exactly one piece to jump over
          } else if (q) {
            if ((q > 0) !== (side > 0)) out.push(i * 90 + rr * 9 + cc);
            break;
          }
          rr += dr; cc += dc;
        }
      }
    } else if (t === P) {
      const f = side === RED ? -1 : 1;
      if (on(r + f, c)) add(r + f, c);
      if (!ownHalf(r, side)) { if (c > 0) add(r, c - 1); if (c < 8) add(r, c + 1); }
    }
  }

  // Is the general of `side` attacked? Chariots and cannons along the lines, the other general on an open
  // file (the two generals may never face each other), horses whose blocking point is free, and soldiers.
  function inCheck(board, side) {
    const king = side * K;
    let k = -1;
    for (let i = 0; i < 90; i++) if (board[i] === king) { k = i; break; }
    if (k < 0) return true;
    const r = row(k), c = col(k), foe = -side;
    for (const [dr, dc] of ORTHO) {
      let rr = r + dr, cc = c + dc, seen = 0;
      while (on(rr, cc)) {
        const q = board[rr * 9 + cc];
        if (q) {
          if (seen === 0) { if (q === foe * R || (q === foe * K && dc === 0)) return true; seen = 1; }
          else { if (q === foe * C) return true; break; }
        }
        rr += dr; cc += dc;
      }
    }
    // A horse at h reaches the general if the point next to h, towards the general along the long leg, is free.
    for (const [dr, dc] of HORSE) {
      const hr = r + dr, hc = c + dc;
      if (!on(hr, hc) || board[hr * 9 + hc] !== foe * H) continue;
      const lr = Math.abs(dr) === 2 ? hr - Math.sign(dr) : hr, lc = Math.abs(dc) === 2 ? hc - Math.sign(dc) : hc;
      if (!board[lr * 9 + lc]) return true;
    }
    const f = foe === RED ? -1 : 1; // the direction enemy soldiers walk
    if (on(r - f, c) && board[(r - f) * 9 + c] === foe * P) return true;
    for (const dc of [-1, 1]) if (on(r, c + dc) && board[r * 9 + c + dc] === foe * P && !ownHalf(r, foe)) return true;
    return false;
  }

  // Legal moves: pseudo-legal ones that do not leave the own general attacked.
  function legal(board, side, out, tmp) {
    tmp = pseudo(board, side, tmp || []);
    out.length = 0;
    for (const m of tmp) {
      const from = (m / 90) | 0, to = m % 90, cap = board[to];
      board[to] = board[from]; board[from] = 0;
      if (!inCheck(board, side)) out.push(m);
      board[from] = board[to]; board[to] = cap;
    }
    return out;
  }

  // Perft: the number of leaves of the full move tree to a given depth.
  function perft(board, side, depth) {
    const buf = [], tmp = [];
    legal(board, side, buf, tmp);
    if (depth === 1) return buf.length;
    const moves = buf.slice();
    let n = 0;
    for (const m of moves) {
      const from = (m / 90) | 0, to = m % 90, cap = board[to];
      board[to] = board[from]; board[from] = 0;
      n += perft(board, -side, depth - 1);
      board[from] = board[to]; board[to] = cap;
    }
    return n;
  }

  // Zobrist keys: one random 64-bit number (two 32-bit halves) per piece and point, plus one for the side to move.
  let seed = 0x9E3779B9;
  const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
  const ZOB = new Uint32Array(15 * 90 * 2);
  for (let i = 0; i < ZOB.length; i++) ZOB[i] = rand();
  const SIDE_KEY = [rand(), rand()];
  const zi = (p, i) => ((p + 7) * 90 + i) * 2;
  function zobrist(board, side) {
    let hi = 0, lo = 0, ops = 0;
    for (let i = 0; i < 90; i++) if (board[i]) { const z = zi(board[i], i); hi ^= ZOB[z]; lo ^= ZOB[z + 1]; ops++; }
    if (side === BLACK) { hi ^= SIDE_KEY[0]; lo ^= SIDE_KEY[1]; ops++; }
    return { hi: hi >>> 0, lo: lo >>> 0, ops };
  }
  // LaZo: update the old key with the changes only (moved piece out and in, a captured piece out, side to move).
  function lazo(key, piece, from, to, captured) {
    let { hi, lo } = key, ops = 0;
    const x = (z) => { hi ^= ZOB[z]; lo ^= ZOB[z + 1]; ops++; };
    x(zi(piece, from)); x(zi(piece, to));
    if (captured) x(zi(captured, to));
    hi ^= SIDE_KEY[0]; lo ^= SIDE_KEY[1]; ops++;
    return { hi: hi >>> 0, lo: lo >>> 0, ops };
  }

  scope.Xiangqi = { K, A, E, H, R, C, P, RED, BLACK, NAMES, GLYPHS, START, parse, pseudo, pieceMoves, legal, inCheck, perft, zobrist, lazo, row, col };
})(typeof self !== "undefined" ? self : globalThis);
