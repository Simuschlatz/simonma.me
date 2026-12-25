// Runs the IA's 5000 s of pendulum motion off the main thread for the project page (js/pendulum-page.js).
// Message in: { seed: [θ1°, θ2°], single }. Messages out: { progress } while it runs, then { result }.

importScripts("pendulum-physics.js");

self.onmessage = (e) => {
  const { seed, single } = e.data;
  const it = self.Pendulum.run(seed[0], seed[1], single);
  let r;
  while (!(r = it.next()).done) self.postMessage({ progress: r.value });
  self.postMessage({ result: r.value });
};
