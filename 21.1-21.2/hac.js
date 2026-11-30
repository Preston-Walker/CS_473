/* Hierarchical agglomerative clustering, clustering metrics and seeded data generators.
   Exposes window.HAC. No dependencies. */
(function () {
  'use strict';

  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

  function distanceMatrix(pts) {
    const n = pts.length, D = [];
    for (let i = 0; i < n; i++) {
      D.push(new Float64Array(n));
      for (let j = 0; j < n; j++) D[i][j] = dist(pts[i], pts[j]);
    }
    return D;
  }

  /* Agglomerative clustering on a distance matrix D (array of rows).
     linkage: 'single' | 'complete' | 'average'.
     Returns merges in order: { a, b, id, height, size } where leaves are 0..n-1 and
     merge k creates cluster n+k. Also returns snapshots of the cluster-distance matrix
     if keepSnapshots (used by the small worked example). */
  function agglomerate(D, linkage, keepSnapshots) {
    const n = D.length;
    const d = D.map((r) => Array.from(r));
    const active = new Map();            // row index -> cluster id
    const size = new Array(n).fill(1);
    for (let i = 0; i < n; i++) active.set(i, i);
    const merges = [], snaps = [];
    const snapshot = () => {
      const rows = [...active.keys()];
      return { rows, ids: rows.map((r) => active.get(r)), d: rows.map((i) => rows.map((j) => d[i][j])) };
    };
    while (active.size > 1) {
      const rows = [...active.keys()];
      let best = Infinity, bi = -1, bj = -1;
      for (let x = 0; x < rows.length; x++) {
        for (let y = x + 1; y < rows.length; y++) {
          const v = d[rows[x]][rows[y]];
          if (v < best - 1e-12) { best = v; bi = rows[x]; bj = rows[y]; }
        }
      }
      if (keepSnapshots) snaps.push(Object.assign(snapshot(), { pick: [bi, bj] }));
      const id = n + merges.length, ni = size[bi], nj = size[bj];
      merges.push({ a: active.get(bi), b: active.get(bj), id, height: best, size: ni + nj });
      // Lance–Williams update: row bi becomes the merged cluster, row bj is retired.
      for (const k of rows) {
        if (k === bi || k === bj) continue;
        let v;
        if (linkage === 'single') v = Math.min(d[bi][k], d[bj][k]);
        else if (linkage === 'complete') v = Math.max(d[bi][k], d[bj][k]);
        else v = (ni * d[bi][k] + nj * d[bj][k]) / (ni + nj);
        d[bi][k] = d[k][bi] = v;
      }
      size[bi] = ni + nj;
      active.set(bi, id);
      active.delete(bj);
    }
    if (keepSnapshots) snaps.push(Object.assign(snapshot(), { pick: null }));
    return { n, merges, snaps };
  }

  /* Cut the tree into k clusters: apply the first n-k merges. Labels are 0..k-1,
     numbered in order of each cluster's smallest leaf index so colours stay stable. */
  function cut(tree, k) {
    const { n, merges } = tree;
    const parent = Array.from({ length: 2 * n }, (_, i) => i);
    const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    const upto = Math.max(0, Math.min(merges.length, n - k));
    for (let m = 0; m < upto; m++) {
      parent[find(merges[m].a)] = merges[m].id;
      parent[find(merges[m].b)] = merges[m].id;
    }
    const map = new Map(), labels = new Array(n);
    for (let i = 0; i < n; i++) {
      const r = find(i);
      if (!map.has(r)) map.set(r, map.size);
      labels[i] = map.get(r);
    }
    return labels;
  }

  /* Leaf order and x-positions for drawing a dendrogram without crossings. */
  function layout(tree) {
    const { n, merges } = tree;
    const kids = new Map();
    merges.forEach((m) => kids.set(m.id, [m.a, m.b]));
    const root = n === 1 ? 0 : merges[merges.length - 1].id;
    const order = [];
    (function walk(v) {
      if (v < n) { order.push(v); return; }
      const [a, b] = kids.get(v); walk(a); walk(b);
    })(root);
    const x = new Map();
    order.forEach((leaf, i) => x.set(leaf, i));
    merges.forEach((m) => x.set(m.id, (x.get(m.a) + x.get(m.b)) / 2));
    return { order, x };
  }

  /* ---------- evaluation (Murphy §21.1.1) ---------- */
  function contingency(clusters, classes) {
    const K = Math.max(...clusters) + 1, C = Math.max(...classes) + 1;
    const T = Array.from({ length: K }, () => new Array(C).fill(0));
    clusters.forEach((k, i) => T[k][classes[i]]++);
    return T;
  }
  const choose2 = (m) => (m * (m - 1)) / 2;
  function metrics(clusters, classes) {
    const N = clusters.length;
    const T = contingency(clusters, classes);
    const rowSum = T.map((r) => r.reduce((s, v) => s + v, 0));
    const colSum = T[0].map((_, j) => T.reduce((s, r) => s + r[j], 0));
    const purity = T.reduce((s, r) => s + Math.max(...r), 0) / N;
    const sameBoth = T.flat().reduce((s, v) => s + choose2(v), 0);
    const sameCluster = rowSum.reduce((s, v) => s + choose2(v), 0);
    const sameClass = colSum.reduce((s, v) => s + choose2(v), 0);
    const total = choose2(N);
    const TP = sameBoth, FP = sameCluster - TP, FN = sameClass - TP, TN = total - TP - FP - FN;
    const rand = (TP + TN) / total;
    let I = 0;
    for (let i = 0; i < T.length; i++) for (let j = 0; j < T[i].length; j++) {
      const v = T[i][j];
      if (v) I += (v / N) * Math.log((v * N) / (rowSum[i] * colSum[j]));
    }
    const H = (arr) => -arr.reduce((s, v) => s + (v ? (v / N) * Math.log(v / N) : 0), 0);
    const Hc = H(rowSum), Hy = H(colSum);
    const nmi = Hc + Hy > 0 ? I / ((Hc + Hy) / 2) : 1;
    return { T, rowSum, colSum, purity, TP, FP, FN, TN, total, rand, I, Hc, Hy, nmi };
  }

  /* ---------- seeded synthetic data ---------- */
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s += 0x6d2b79f5; let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }

  const datasets = {
    blobs(seed) {
      const r = rng(seed || 7), P = [], Y = [];
      const cs = [[-2.2, -1.2], [2.0, -1.4], [0.1, 2.1]];
      cs.forEach((c, k) => { for (let i = 0; i < 30; i++) { P.push([c[0] + 0.65 * gauss(r), c[1] + 0.65 * gauss(r)]); Y.push(k); } });
      return { P, Y, k: 3 };
    },
    moons(seed) {
      const r = rng(seed || 11), P = [], Y = [];
      for (let i = 0; i < 45; i++) {
        const t = Math.PI * (i / 44);
        P.push([2 * Math.cos(t) - 1 + 0.12 * gauss(r), 2 * Math.sin(t) - 0.4 + 0.12 * gauss(r)]); Y.push(0);
        P.push([2 * Math.cos(t + Math.PI) + 1 + 0.12 * gauss(r), 2 * Math.sin(t + Math.PI) + 0.4 + 0.12 * gauss(r)]); Y.push(1);
      }
      return { P, Y, k: 2 };
    },
    bridge(seed) {
      const r = rng(seed || 5), P = [], Y = [];
      for (let i = 0; i < 35; i++) { P.push([-2.6 + 0.6 * gauss(r), 0.6 * gauss(r)]); Y.push(0); }
      for (let i = 0; i < 35; i++) { P.push([2.6 + 0.6 * gauss(r), 0.6 * gauss(r)]); Y.push(1); }
      for (let i = 0; i < 9; i++) { const x = -1.3 + (2.6 * (i + 0.5)) / 9; P.push([x + 0.05 * gauss(r), 0.05 * gauss(r)]); Y.push(x < 0 ? 0 : 1); }
      return { P, Y, k: 2 };
    },
    uneven(seed) {
      const r = rng(seed || 3), P = [], Y = [];
      for (let i = 0; i < 60; i++) { P.push([-1.4 + 1.25 * gauss(r), 0.2 + 1.25 * gauss(r)]); Y.push(0); }
      for (let i = 0; i < 14; i++) { P.push([2.9 + 0.3 * gauss(r), 1.9 + 0.3 * gauss(r)]); Y.push(1); }
      for (let i = 0; i < 14; i++) { P.push([2.7 + 0.3 * gauss(r), -1.9 + 0.3 * gauss(r)]); Y.push(2); }
      return { P, Y, k: 3 };
    },
  };

  window.HAC = { dist, distanceMatrix, agglomerate, cut, layout, metrics, contingency, datasets, rng, gauss };
})();
