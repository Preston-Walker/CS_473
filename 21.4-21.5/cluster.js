/* Math for the 21.4–21.5 companion page: Gaussian mixtures (EM), K-means,
   BIC, mixtures of Bernoullis, and spectral clustering. Plain JS, no deps.
   Exposes window.CL (or module.exports under Node, for testing). */
(function (root) {
  'use strict';

  /* ---------- random numbers ---------- */
  function rng(seed) {
    let a = seed >>> 0;
    const u = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    u.n = () => {
      let s = 0, v = 0;
      while (s === 0) s = u();
      v = u();
      return Math.sqrt(-2 * Math.log(s)) * Math.cos(2 * Math.PI * v);
    };
    return u;
  }

  /* ---------- 2-D Gaussian ---------- */
  const det2 = (S) => S[0] * S[3] - S[1] * S[2];
  function inv2(S) {
    const d = det2(S);
    return [S[3] / d, -S[1] / d, -S[2] / d, S[0] / d];
  }
  function logN2(x, mu, S) {
    const dx = x[0] - mu[0], dy = x[1] - mu[1];
    const P = inv2(S);
    const q = dx * (P[0] * dx + P[1] * dy) + dy * (P[2] * dx + P[3] * dy);
    return -Math.log(2 * Math.PI) - 0.5 * Math.log(det2(S)) - 0.5 * q;
  }
  function mahal2(x, mu, S) {
    const dx = x[0] - mu[0], dy = x[1] - mu[1];
    const P = inv2(S);
    return dx * (P[0] * dx + P[1] * dy) + dy * (P[2] * dx + P[3] * dy);
  }
  /* ellipse axes of a 2x2 covariance: returns {a, b, angle} (std devs) */
  function ellipse(S) {
    const a = S[0], b = S[1], d = S[3];
    const tr = a + d, dt = a * d - b * b;
    const disc = Math.sqrt(Math.max(0, tr * tr / 4 - dt));
    const l1 = tr / 2 + disc, l2 = Math.max(1e-12, tr / 2 - disc);
    const ang = Math.abs(b) < 1e-12 ? (a >= d ? 0 : Math.PI / 2) : Math.atan2(l1 - a, b);
    return { a: Math.sqrt(l1), b: Math.sqrt(l2), angle: ang };
  }
  function logSumExp(arr) {
    let m = -Infinity;
    for (const v of arr) if (v > m) m = v;
    if (m === -Infinity) return m;
    let s = 0;
    for (const v of arr) s += Math.exp(v - m);
    return m + Math.log(s);
  }

  /* ---------- GMM by EM (eq. 21.27–21.31 style) ---------- */
  /* params: {pi:[K], mu:[[x,y]], Sigma:[[a,b,c,d]]} */
  function eStep(X, P) {
    const K = P.pi.length, R = [], logp = [];
    let ll = 0;
    for (const x of X) {
      const lj = [];
      for (let k = 0; k < K; k++) lj.push(Math.log(P.pi[k]) + logN2(x, P.mu[k], P.Sigma[k]));
      const lse = logSumExp(lj);
      ll += lse;
      R.push(lj.map((v) => Math.exp(v - lse)));
      logp.push(lj);
    }
    return { R, ll, logp };
  }
  function mStep(X, R, reg) {
    reg = reg == null ? 1e-3 : reg;
    const K = R[0].length, N = X.length;
    const Nk = new Array(K).fill(0), pi = [], mu = [], Sigma = [];
    for (let k = 0; k < K; k++) {
      let sx = 0, sy = 0;
      for (let n = 0; n < N; n++) { Nk[k] += R[n][k]; sx += R[n][k] * X[n][0]; sy += R[n][k] * X[n][1]; }
      const nk = Math.max(Nk[k], 1e-10);
      const m = [sx / nk, sy / nk];
      let a = 0, b = 0, d = 0;
      for (let n = 0; n < N; n++) {
        const dx = X[n][0] - m[0], dy = X[n][1] - m[1];
        a += R[n][k] * dx * dx; b += R[n][k] * dx * dy; d += R[n][k] * dy * dy;
      }
      pi.push(Nk[k] / N); mu.push(m);
      Sigma.push([a / nk + reg, b / nk, b / nk, d / nk + reg]);
    }
    return { pi, mu, Sigma, Nk };
  }
  function loglik(X, P) { return eStep(X, P).ll; }
  function copyP(P) {
    return { pi: P.pi.slice(), mu: P.mu.map((m) => m.slice()), Sigma: P.Sigma.map((s) => s.slice()) };
  }

  /* k-means++ seeding */
  function kppCenters(X, K, r) {
    const C = [X[Math.floor(r() * X.length)].slice()];
    while (C.length < K) {
      const d2 = X.map((x) => Math.min(...C.map((c) => (x[0] - c[0]) ** 2 + (x[1] - c[1]) ** 2)));
      const tot = d2.reduce((s, v) => s + v, 0);
      let u = r() * tot, i = 0;
      while (i < X.length - 1 && u > d2[i]) { u -= d2[i]; i++; }
      C.push(X[i].slice());
    }
    return C;
  }
  function dataCov(X) {
    const N = X.length;
    const m = [0, 0];
    for (const x of X) { m[0] += x[0] / N; m[1] += x[1] / N; }
    let a = 0, b = 0, d = 0;
    for (const x of X) { const dx = x[0] - m[0], dy = x[1] - m[1]; a += dx * dx / N; b += dx * dy / N; d += dy * dy / N; }
    return [a, b, b, d];
  }
  function initGMM(X, K, seed) {
    const r = rng(seed);
    const C = kppCenters(X, K, r);
    const S = dataCov(X);
    const s = 1 / K;
    return { pi: new Array(K).fill(1 / K), mu: C, Sigma: C.map(() => [S[0] * s, S[1] * s, S[2] * s, S[3] * s]) };
  }
  function fitGMM(X, K, seed, opts) {
    opts = opts || {};
    const iters = opts.iters || 200, tol = opts.tol || 1e-6, reg = opts.reg == null ? 1e-3 : opts.reg;
    let P = opts.init ? copyP(opts.init) : initGMM(X, K, seed);
    const hist = [];
    let prev = -Infinity, E;
    for (let t = 0; t < iters; t++) {
      E = eStep(X, P);
      hist.push(E.ll);
      if (E.ll - prev < tol && t > 0) break;
      prev = E.ll;
      P = mStep(X, E.R, reg);
    }
    E = eStep(X, P);
    return { P, ll: E.ll, R: E.R, hist };
  }
  function bestGMM(X, K, restarts, seed, opts) {
    let best = null;
    const runs = [];
    for (let s = 0; s < restarts; s++) {
      const f = fitGMM(X, K, (seed || 1) * 7919 + s * 104729, opts);
      runs.push(f.ll);
      if (!best || f.ll > best.ll) best = f;
    }
    best.runs = runs;
    return best;
  }
  /* number of free parameters of a full-covariance 2-D GMM */
  const gmmParams = (K, D) => { D = D || 2; return K * D + K * D * (D + 1) / 2 + (K - 1); };
  /* BIC as a loss (lower is better): -2 log p(D|θ̂) + D_m log N   (book §5.2.5) */
  const bic = (ll, K, N) => -2 * ll + gmmParams(K) * Math.log(N);

  /* ---------- K-means ---------- */
  function kmeans(X, K, seed, init) {
    const r = rng(seed || 1);
    let C = init ? init.map((c) => c.slice()) : kppCenters(X, K, r);
    let z = new Array(X.length).fill(-1), J = 0;
    for (let t = 0; t < 100; t++) {
      let changed = false; J = 0;
      for (let n = 0; n < X.length; n++) {
        let bk = 0, bd = Infinity;
        for (let k = 0; k < C.length; k++) {
          let d = 0;
          for (let j = 0; j < X[n].length; j++) d += (X[n][j] - C[k][j]) ** 2;
          if (d < bd) { bd = d; bk = k; }
        }
        if (z[n] !== bk) { z[n] = bk; changed = true; }
        J += bd;
      }
      for (let k = 0; k < C.length; k++) {
        const mem = X.filter((_, n) => z[n] === k);
        if (!mem.length) continue;
        C[k] = C[k].map((_, j) => mem.reduce((s, x) => s + x[j], 0) / mem.length);
      }
      if (!changed) break;
    }
    return { z, C, J };
  }
  function bestKmeans(X, K, restarts, seed) {
    let best = null;
    for (let s = 0; s < restarts; s++) {
      const f = kmeans(X, K, (seed || 3) * 31 + s * 977);
      if (!best || f.J < best.J) best = f;
    }
    return best;
  }

  /* ---------- Mixture of Bernoullis (§21.4.2) ---------- */
  /* P: {pi:[K], mu:[K][D]} ; X: binary rows */
  function bmmE(X, P) {
    const K = P.pi.length, R = [];
    let ll = 0;
    const logp = [];
    for (const x of X) {
      const lj = [];
      for (let k = 0; k < K; k++) {
        let s = Math.log(P.pi[k]);
        for (let d = 0; d < x.length; d++) s += x[d] ? Math.log(P.mu[k][d]) : Math.log(1 - P.mu[k][d]);
        lj.push(s);
      }
      const lse = logSumExp(lj);
      ll += lse;
      R.push(lj.map((v) => Math.exp(v - lse)));
      logp.push(lj);
    }
    return { R, ll, logp };
  }
  /* alpha, beta: Beta prior pseudo-counts (MAP estimate keeps mu off 0 and 1) */
  function bmmM(X, R, alpha, beta) {
    alpha = alpha == null ? 2 : alpha; beta = beta == null ? 2 : beta;
    const K = R[0].length, N = X.length, D = X[0].length;
    const pi = [], mu = [], Nk = [];
    for (let k = 0; k < K; k++) {
      let nk = 0;
      const s = new Array(D).fill(0);
      for (let n = 0; n < N; n++) { nk += R[n][k]; for (let d = 0; d < D; d++) s[d] += R[n][k] * X[n][d]; }
      Nk.push(nk); pi.push(nk / N);
      mu.push(s.map((v) => (v + alpha - 1) / (nk + alpha + beta - 2)));
    }
    return { pi, mu, Nk };
  }
  function fitBMM(X, K, init, iters) {
    let P = { pi: init.pi.slice(), mu: init.mu.map((m) => m.slice()) };
    const steps = [{ P, E: bmmE(X, P) }];
    for (let t = 0; t < (iters || 30); t++) {
      const E = steps[steps.length - 1].E;
      P = bmmM(X, E.R);
      const E2 = bmmE(X, P);
      steps.push({ P, E: E2 });
      if (Math.abs(E2.ll - E.ll) < 1e-9) break;
    }
    return steps;
  }

  /* ---------- symmetric eigendecomposition (cyclic Jacobi) ---------- */
  function eigSym(A0) {
    const n = A0.length;
    const A = A0.map((r) => Float64Array.from(r));
    const V = Array.from({ length: n }, (_, i) => { const r = new Float64Array(n); r[i] = 1; return r; });
    for (let sweep = 0; sweep < 60; sweep++) {
      let off = 0;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] * A[p][q];
      if (off < 1e-22) break;
      for (let p = 0; p < n - 1; p++) {
        for (let q = p + 1; q < n; q++) {
          const apq = A[p][q];
          if (Math.abs(apq) < 1e-300) continue;
          const theta = (A[q][q] - A[p][p]) / (2 * apq);
          const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
          const c = 1 / Math.sqrt(t * t + 1), s = t * c;
          for (let k = 0; k < n; k++) {
            const akp = A[k][p], akq = A[k][q];
            A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq;
          }
          for (let k = 0; k < n; k++) {
            const apk = A[p][k], aqk = A[q][k];
            A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk;
          }
          for (let k = 0; k < n; k++) {
            const vkp = V[k][p], vkq = V[k][q];
            V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq;
          }
        }
      }
    }
    const idx = Array.from({ length: n }, (_, i) => i).sort((i, j) => A[i][i] - A[j][j]);
    return {
      values: idx.map((i) => A[i][i]),
      vectors: idx.map((i) => Array.from({ length: n }, (_, k) => V[k][i])), // vectors[j] = j-th eigenvector
    };
  }

  /* ---------- spectral clustering (§21.5) ---------- */
  /* Gaussian-kernel similarity, optionally sparsified to a symmetric kNN graph */
  function affinity(X, sigma, knn) {
    const N = X.length, W = Array.from({ length: N }, () => new Array(N).fill(0));
    const D2 = Array.from({ length: N }, () => new Array(N).fill(0));
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const d = (X[i][0] - X[j][0]) ** 2 + (X[i][1] - X[j][1]) ** 2;
      D2[i][j] = D2[j][i] = d;
    }
    let keep = null;
    if (knn) {
      keep = Array.from({ length: N }, () => new Uint8Array(N));
      for (let i = 0; i < N; i++) {
        const order = D2[i].map((d, j) => [d, j]).filter((p) => p[1] !== i).sort((a, b) => a[0] - b[0]);
        for (let t = 0; t < knn; t++) { const j = order[t][1]; keep[i][j] = keep[j][i] = 1; }
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (i === j) continue;
      if (keep && !keep[i][j]) continue;
      W[i][j] = Math.exp(-D2[i][j] / (2 * sigma * sigma));
    }
    return W;
  }
  function laplacian(W, kind) {
    const N = W.length, deg = W.map((r) => r.reduce((s, v) => s + v, 0));
    const L = Array.from({ length: N }, () => new Array(N).fill(0));
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const l = (i === j ? deg[i] : 0) - W[i][j];
      L[i][j] = kind === 'sym' ? l / Math.sqrt(Math.max(deg[i], 1e-12) * Math.max(deg[j], 1e-12)) : l;
    }
    return { L, deg };
  }
  /* Ng–Jordan–Weiss: K smallest eigenvectors of L_sym, rows normalised, then K-means */
  function spectral(X, K, sigma, knn, seed) {
    const W = affinity(X, sigma, knn);
    const { L, deg } = laplacian(W, 'sym');
    const E = eigSym(L);
    const U = X.map((_, n) => {
      const row = [];
      for (let k = 0; k < K; k++) row.push(E.vectors[k][n]);
      const nr = Math.hypot(...row) || 1;
      return row.map((v) => v / nr);
    });
    const km = bestKmeans(U, K, 8, seed || 5);
    return { W, deg, eig: E, U, z: km.z };
  }

  /* ---------- clustering agreement (adjusted for permutation) ---------- */
  function bestMatchAccuracy(z, y, K) {
    const perms = [];
    const permute = (a, l) => {
      if (l === a.length) { perms.push(a.slice()); return; }
      for (let i = l; i < a.length; i++) { [a[l], a[i]] = [a[i], a[l]]; permute(a, l + 1); [a[l], a[i]] = [a[i], a[l]]; }
    };
    permute(Array.from({ length: K }, (_, i) => i), 0);
    let best = 0;
    for (const p of perms) {
      let c = 0;
      for (let n = 0; n < z.length; n++) if (p[z[n]] === y[n]) c++;
      best = Math.max(best, c / z.length);
    }
    return best;
  }

  /* ---------- datasets ---------- */
  /* The ten loyalty-card customers used in the hand-worked EM example:
     [arrival hour (24h clock), average spend in dollars] */
  const TINY = {
    names: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'],
    X: [[7.0, 4.5], [7.5, 5.5], [8.0, 4.0], [8.5, 6.0], [9.0, 5.0], [11.5, 7.5], [14.0, 11.0], [15.0, 9.0], [16.0, 12.0], [16.5, 10.0]],
  };
  /* A larger café: three hidden customer types */
  const TYPES = [
    { name: 'Commuters', mu: [7.9, 5.0], sd: [0.55, 0.9], rho: 0.2, n: 70 },
    { name: 'Lunch crowd', mu: [12.4, 11.2], sd: [0.6, 1.5], rho: 0.35, n: 60 },
    { name: 'Afternoon studiers', mu: [15.6, 7.2], sd: [1.3, 1.4], rho: 0.65, n: 70 },
  ];
  function cafe(seed) {
    const r = rng(seed || 11), X = [], y = [];
    TYPES.forEach((t, k) => {
      for (let i = 0; i < t.n; i++) {
        const a = r.n(), b = r.n();
        const u = a, v = t.rho * a + Math.sqrt(1 - t.rho * t.rho) * b;
        X.push([t.mu[0] + t.sd[0] * u, t.mu[1] + t.sd[1] * v]);
        y.push(k);
      }
    });
    return { X, y };
  }
  /* Delivery addresses: two curved streets wrapped around a park (two crescents), in km */
  function streets(seed, n, noise) {
    const r = rng(seed || 21), X = [], y = [];
    n = n || 160; noise = noise == null ? 0.09 : noise;
    for (let i = 0; i < n; i++) {
      const k = i < n / 2 ? 0 : 1;
      const t = Math.PI * r();
      let x, yy;
      if (k === 0) { x = Math.cos(t); yy = Math.sin(t); } else { x = 1 - Math.cos(t); yy = 0.45 - Math.sin(t); }
      X.push([x * 1.6 + 1.4 + noise * r.n(), yy * 1.6 + 1.3 + noise * r.n()]);
      y.push(k);
    }
    return { X, y };
  }
  /* Twelve baskets over six menu items (1 = bought on most visits) */
  const ITEMS = ['Espresso', 'Latte', 'Tea', 'Pastry', 'Sandwich', 'Salad'];
  const BASKETS = {
    names: ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10', 'B11', 'B12'],
    X: [
      [1, 0, 0, 1, 0, 0],
      [1, 1, 0, 1, 0, 0],
      [1, 0, 0, 0, 0, 0],
      [0, 1, 0, 1, 0, 0],
      [1, 1, 0, 1, 0, 0],
      [1, 0, 0, 1, 1, 0],
      [0, 0, 1, 0, 1, 1],
      [0, 0, 1, 0, 0, 1],
      [0, 1, 1, 0, 1, 1],
      [0, 0, 0, 0, 1, 1],
      [0, 0, 1, 1, 1, 1],
      [0, 0, 1, 0, 1, 0],
    ],
  };
  /* Six-point toy graph for the hand-worked Laplacian (two triangles, one weak bridge) */
  const TOYGRAPH = {
    names: ['1', '2', '3', '4', '5', '6'],
    pos: [[0.15, 0.25], [0.05, 0.75], [0.38, 0.55], [0.62, 0.45], [0.95, 0.25], [0.85, 0.75]],
    edges: [[0, 1, 1], [0, 2, 1], [1, 2, 1], [3, 4, 1], [3, 5, 1], [4, 5, 1], [2, 3, 0.1]],
  };
  function toyW(bridge) {
    const W = Array.from({ length: 6 }, () => new Array(6).fill(0));
    for (const [i, j, w] of TOYGRAPH.edges) {
      const v = i === 2 && j === 3 ? bridge : w;
      W[i][j] = W[j][i] = v;
    }
    return W;
  }

  const api = {
    rng, logN2, mahal2, ellipse, logSumExp, inv2, det2,
    eStep, mStep, loglik, copyP, initGMM, fitGMM, bestGMM, gmmParams, bic, dataCov, kppCenters,
    kmeans, bestKmeans, bmmE, bmmM, fitBMM, eigSym, affinity, laplacian, spectral, bestMatchAccuracy,
    TINY, TYPES, cafe, streets, ITEMS, BASKETS, TOYGRAPH, toyW,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CL = api;
})(typeof window !== 'undefined' ? window : this);
