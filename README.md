# simonma.me

Personal site of Simon Ma: CS at ETH Zurich, deep learning for high-dimensional time-series forecasting.

A static site with no build step: `index.html`, `css/style.css`, `js/main.js`, `js/hemocast.js`, `js/pendulum.js` and `js/chaos-map.js`. The hero's artery animation is plain canvas 2D.

The double-pendulum project has its own page, `pendulum/index.html` (served at `/pendulum/`), styled by `css/project.css` and driven by `js/pendulum-page.js`, with the 5000 s simulation in `js/pendulum-worker.js`. The physics and statistics live in `js/pendulum-physics.js`. The chaos map in `js/chaos-map.js` is shared by the page and the pendulum card on the home page.

HemoCast has its page at `hemocast/index.html` (`/hemocast/`), with `css/hemocast.css` on top of `css/project.css` and its figures in `js/hemocast-page.js`. Its text, figures, data and results (`hemocast/`, `assets/img/hemocast/`, `assets/img/hemocast-*` and the data in `js/hemocast-page.js`) are © Simon Ma, all rights reserved. No license is granted for them.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy (GitHub Pages)

1. Push to `main`.
2. In the repo, go to **Settings → Pages**. Under Source choose **Deploy from a branch**, then `main` and `/ (root)`.
3. Under **Custom domain**, enter `simonma.me` (the `CNAME` file already sets it). Turn on **Enforce HTTPS** once the certificate is issued, which usually takes under an hour.
4. At the domain registrar, add these DNS records:

| Type  | Host  | Value                  |
|-------|-------|------------------------|
| A     | @     | 185.199.108.153        |
| A     | @     | 185.199.109.153        |
| A     | @     | 185.199.110.153        |
| A     | @     | 185.199.111.153        |
| AAAA  | @     | 2606:50c0:8000::153    |
| AAAA  | @     | 2606:50c0:8001::153    |
| AAAA  | @     | 2606:50c0:8002::153    |
| AAAA  | @     | 2606:50c0:8003::153    |
| CNAME | www   | simuschlatz.github.io  |

Remove any existing "parking" A records or URL forwards for `@` first. You can check DNS with `dig simonma.me +short`.
