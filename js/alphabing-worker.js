// Perft for the AlphaBing page (js/alphabing.js), off the main thread so the page stays smooth while it counts.
// Deep counts report after every first move, so the number on the page grows as it goes.
importScripts("xiangqi.js");

self.onmessage = (e) => {
  const X = self.Xiangqi, depth = e.data.depth;
  const { board, side } = X.parse(X.START);
  if (depth < 4) { postMessage({ depth, n: X.perft(board, side, depth), done: true }); return; }
  const moves = X.legal(board, side, []);
  let n = 0;
  moves.forEach((m, k) => {
    const from = (m / 90) | 0, to = m % 90, cap = board[to];
    board[to] = board[from]; board[from] = 0;
    n += X.perft(board, -side, depth - 1);
    board[from] = board[to]; board[to] = cap;
    postMessage({ depth, n, part: k + 1, of: moves.length, done: false });
  });
  postMessage({ depth, n, done: true });
};
