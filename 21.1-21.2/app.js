/* Interactive demos for the 21.1–21.2 (clustering, HAC) companion page. Depends on hac.js (window.HAC). */
(function () {
  'use strict';
  const H = window.HAC;
  const $ = (id) => document.getElementById(id);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const f2 = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2));

  /* ================= drawing helpers ================= */
  let C = {};
  const TOK = ['bg', 'card', 'ink', 'muted', 'line', 'soft', 'green', 'amber', 'grey', 'violet', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8'];
  function hexRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function readTheme() {
    const s = getComputedStyle(document.documentElement);
    C = { rgb: {} };
    for (const k of TOK) { C[k] = s.getPropertyValue('--' + k).trim(); C.rgb[k] = hexRgb(C[k]); }
  }
  readTheme();
  const rgba = (k, a) => `rgba(${C.rgb[k].join(',')},${a})`;
  const PAL = () => [C.k1, C.k2, C.k3, C.k4, C.k5, C.k8, C.k7, C.k6];
  function fit(canvas) {
    if (!canvas.dataset.h) canvas.dataset.h = canvas.getAttribute('height');
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(10, canvas.clientWidth), h = +canvas.dataset.h;
    canvas.style.height = h + 'px';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }
  const font = (px, weight) => `${weight || ''} ${px}px ${getComputedStyle(document.body).fontFamily}`;
  function dot(ctx, x, y, r, fill, stroke, lw) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.2; ctx.stroke(); }
  }
  function line(ctx, x0, y0, x1, y1, color, lw, dash) {
    ctx.strokeStyle = color; ctx.lineWidth = lw || 1; ctx.setLineDash(dash || []);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
  }
  function label(ctx, text, x, y, color, opts) {
    opts = opts || {};
    ctx.font = font(opts.size || 13, opts.weight || 700);
    ctx.textAlign = opts.align || 'left'; ctx.textBaseline = opts.base || 'middle';
    if (opts.halo !== false) { ctx.lineWidth = 4; ctx.strokeStyle = opts.halo || C.bg; ctx.lineJoin = 'round'; ctx.strokeText(text, x, y); }
    ctx.fillStyle = color; ctx.fillText(text, x, y);
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  // Equal-aspect mapping from data to pixels.
  function frame(w, h, xr, yr, pad) {
    const sx = (w - 2 * pad) / (xr[1] - xr[0]), sy = (h - 2 * pad) / (yr[1] - yr[0]), s = Math.min(sx, sy);
    const ox = (w - s * (xr[1] - xr[0])) / 2, oy = (h - s * (yr[1] - yr[0])) / 2;
    return {
      X: (x) => ox + (x - xr[0]) * s, Y: (y) => h - oy - (y - yr[0]) * s,
      inv: (px, py) => [xr[0] + (px - ox) / s, yr[0] + (h - oy - py) / s],
    };
  }
  function bounds(P, m) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return [[x0 - m, x1 + m], [y0 - m, y1 + m]];
  }
  function canvasPoint(canvas, e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function segInit(id, onChange) {
    const el = $(id);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      el.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      onChange(b.dataset.v);
    });
    el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x.classList.contains('on')));
  }

  /* Dendrogram drawer shared by Lab B and Lab C. */
  function drawDendro(canvas, tree, opts) {
    const { ctx, w, h } = fit(canvas);
    const { n, merges } = tree;
    const lay = H.layout(tree);
    const padL = 54, padR = 14, padT = 16, padB = opts.leafLabels ? 34 : 18;
    const maxH = opts.maxH || Math.max(1e-9, ...merges.map((m) => m.height)) * 1.05;
    const X = (v) => padL + (n === 1 ? 0.5 : lay.x.get(v) / (n - 1)) * (w - padL - padR);
    const Y = (hh) => h - padB - (hh / maxH) * (h - padT - padB);
    // axis
    ctx.font = font(11, 400); ctx.fillStyle = C.muted; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const ticks = opts.ticks || [0, maxH / 2, maxH].map((t) => +t.toPrecision(2));
    for (const t of ticks) {
      if (t > maxH + 1e-9) continue;
      line(ctx, padL - 4, Y(t), w - padR, Y(t), rgba('line', 0.9), 1);
      ctx.fillText(f2(t), padL - 8, Y(t));
    }
    ctx.save(); ctx.translate(11, (padT + h - padB) / 2); ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center'; ctx.fillText('merge height', 0, 0); ctx.restore();
    const shown = opts.upto == null ? merges.length : opts.upto;
    const yOf = new Map();
    for (let i = 0; i < n; i++) yOf.set(i, Y(0));
    for (let m = 0; m < shown; m++) {
      const g = merges[m], y = Y(g.height);
      const col = opts.color ? opts.color(m) : C.ink;
      const lw = opts.highlight === m ? 3 : (n > 40 ? 1.3 : 2);
      const c2 = opts.highlight === m ? C.amber : col;
      line(ctx, X(g.a), yOf.get(g.a), X(g.a), y, c2, lw);
      line(ctx, X(g.b), yOf.get(g.b), X(g.b), y, c2, lw);
      line(ctx, X(g.a), y, X(g.b), y, c2, lw);
      yOf.set(g.id, y);
    }
    if (opts.leafLabels) {
      lay.order.forEach((leaf) => label(ctx, opts.leafLabels[leaf], X(leaf), h - padB + 16, C.ink, { align: 'center', size: 14 }));
    } else {
      lay.order.forEach((leaf) => dot(ctx, X(leaf), Y(0) + 6, n > 60 ? 1.8 : 2.4, opts.leafColor ? opts.leafColor(leaf) : C.muted));
    }
    if (opts.cutAt != null) {
      const y = Y(opts.cutAt);
      line(ctx, padL, y, w - padR, y, C.ink, 1.5, [6, 5]);
      label(ctx, 'cut', w - padR - 2, y - 9, C.ink, { align: 'right', size: 11 });
    }
  }

  /* ================= hero: links added shortest first ================= */
  (function hero() {
    const canvas = $('heroCanvas');
    const data = H.datasets.blobs(21);
    const P = data.P, n = P.length;
    const edges = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) edges.push([H.dist(P[i], P[j]), i, j]);
    edges.sort((a, b) => a[0] - b[0]);
    const parent = Array.from({ length: n }, (_, i) => i);
    const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    const links = [];
    let comps = n;
    for (const [, i, j] of edges) {
      if (comps === 3) break;
      const a = find(i), b = find(j);
      if (a !== b) { parent[a] = b; links.push([i, j]); comps--; }
    }
    const roots = new Map(), lab = P.map((_, i) => { const r = find(i); if (!roots.has(r)) roots.set(r, roots.size); return roots.get(r); });
    const [xr, yr] = bounds(P, 0.6);
    let t0 = null, raf = null;
    const DUR = 3200;
    function draw(progress) {
      const { ctx, w, h } = fit(canvas);
      const F = frame(w, h, xr, yr, 12);
      const shown = Math.floor(progress * links.length), done = progress >= 1;
      const pal = PAL();
      for (let k = 0; k < shown; k++) {
        const [i, j] = links[k];
        line(ctx, F.X(P[i][0]), F.Y(P[i][1]), F.X(P[j][0]), F.Y(P[j][1]), done ? pal[lab[i]] : C.grey, done ? 2 : 1.6);
      }
      for (let i = 0; i < n; i++) dot(ctx, F.X(P[i][0]), F.Y(P[i][1]), 4.2, done ? pal[lab[i]] : C.grey, C.soft, 1.5);
    }
    function frameFn(ts) {
      if (t0 == null) t0 = ts;
      const p = Math.min(1, (ts - t0) / DUR);
      draw(p);
      if (p < 1) raf = requestAnimationFrame(frameFn);
    }
    function play() {
      cancelAnimationFrame(raf); t0 = null;
      if (reduceMotion) draw(1); else raf = requestAnimationFrame(frameFn);
    }
    $('heroReplay').addEventListener('click', play);
    hero.redraw = () => draw(1);
    window.addEventListener('resize', () => draw(1));
    play();
  })();

  /* ================= Lab A: grading a clustering ================= */
  const labA = (function () {
    const canvas = $('metricCanvas');
    // Murphy Fig 21.1: cluster 1 = 5×, 1○; cluster 2 = 1×, 4○, 1◇; cluster 3 = 2×, 3◇.
    const CLASSES = [0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 2, 0, 0, 2, 2, 2];
    const START = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2];
    let assign = START.slice(), hits = [];
    const SYM = ['×', '○', '◇'];
    function symbol(ctx, cls, x, y, r) {
      const col = [C.k1, C.k2, C.k3][cls];
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'round';
      if (cls === 0) {
        ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
      } else if (cls === 1) {
        ctx.beginPath(); ctx.arc(x, y, r * 1.1, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(x, y - r * 1.35); ctx.lineTo(x + r * 1.15, y); ctx.lineTo(x, y + r * 1.35); ctx.lineTo(x - r * 1.15, y); ctx.closePath(); ctx.stroke();
      }
    }
    function draw() {
      const { ctx, w, h } = fit(canvas);
      const gap = 12, bw = (w - 4 * gap) / 3, bh = h - 2 * gap - 18;
      hits = [];
      for (let k = 0; k < 3; k++) {
        const bx = gap + k * (bw + gap), by = gap + 18;
        roundRect(ctx, bx, by, bw, bh, 16);
        ctx.fillStyle = C.card; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke();
        label(ctx, 'cluster ' + (k + 1), bx + bw / 2, gap + 6, C.muted, { align: 'center', size: 12, halo: false });
        const members = assign.map((c, i) => [c, i]).filter(([c]) => c === k).map(([, i]) => i)
          .sort((a, b) => CLASSES[a] - CLASSES[b] || a - b);
        const cols = Math.max(2, Math.min(4, Math.floor(bw / 44)));
        const cell = Math.min(44, (bw - 16) / cols);
        const r = Math.min(9, cell * 0.24);
        members.forEach((i, q) => {
          const cx = bx + (bw - cols * cell) / 2 + (q % cols + 0.5) * cell;
          const cy = by + 18 + (Math.floor(q / cols) + 0.5) * cell;
          symbol(ctx, CLASSES[i], cx, cy, r);
          hits.push({ i, x: cx, y: cy, r: cell / 2 });
        });
      }
    }
    function update() {
      const m = H.metrics(assign, CLASSES);
      const T = H.contingency(assign.concat([0, 1, 2]), CLASSES.concat([0, 0, 0])).map((row, k) => { row[0]--; return row; });
      const rows = T.map((r) => r.reduce((s, v) => s + v, 0));
      let html = '<thead><tr><th></th><th class="c-k1">×</th><th class="c-k2">○</th><th class="c-k3">◇</th><th>total</th></tr></thead><tbody>';
      T.forEach((r, k) => {
        const mx = Math.max(...r);
        html += `<tr><th>cluster ${k + 1}</th>` + r.map((v) => `<td class="${v === mx && v > 0 ? 'hl' : ''}">${v}</td>`).join('') + `<td>${rows[k]}</td></tr>`;
      });
      html += '</tbody>';
      $('ctab').innerHTML = html;
      $('mPur').textContent = m.purity.toFixed(2);
      $('mRand').textContent = m.rand.toFixed(2);
      $('mNmi').textContent = m.nmi.toFixed(2);
      const maxes = T.map((r) => Math.max(...r));
      $('purWork').innerHTML = `Here: (${maxes.join(' + ')}) / 17 = ${maxes.reduce((s, v) => s + v, 0)} / 17 = <b>${m.purity.toFixed(2)}</b>.`;
      $('pairGrid').innerHTML =
        '<div class="h"></div><div class="h">same class</div><div class="h">different class</div>' +
        `<div class="h">same cluster</div><div class="good">TP<b>${m.TP}</b></div><div class="bad">FP<b>${m.FP}</b></div>` +
        `<div class="h">different cluster</div><div class="bad">FN<b>${m.FN}</b></div><div class="good">TN<b>${m.TN}</b></div>`;
      $('randWork').innerHTML = `There are C(17, 2) = ${m.total} pairs. R = (${m.TP} + ${m.TN}) / ${m.total} = <b>${m.rand.toFixed(2)}</b>.`;
      $('nmiWork').innerHTML = `Here: I(Y; C) = ${m.I.toFixed(2)} nats, H(Y) = ${m.Hy.toFixed(2)}, H(C) = ${m.Hc.toFixed(2)}, so NMI = ${m.I.toFixed(2)} / ${((m.Hy + m.Hc) / 2).toFixed(2)} = <b>${m.nmi.toFixed(2)}</b>.`;
      draw();
    }
    canvas.addEventListener('click', (e) => {
      const [px, py] = canvasPoint(canvas, e);
      const hit = hits.find((q) => Math.hypot(q.x - px, q.y - py) <= q.r);
      if (!hit) return;
      assign[hit.i] = (assign[hit.i] + 1) % 3;
      update();
    });
    $('metricReset').addEventListener('click', () => { assign = START.slice(); update(); });
    update();
    return { draw };
  })();

  /* ================= Lab B: worked example ================= */
  const labB = (function () {
    const xs = [0, 1, 3, 8, 12], names = ['A', 'B', 'C', 'D', 'E'];
    const D = xs.map((a) => xs.map((b) => Math.abs(a - b)));
    let linkage = 'single', step = 0, tree = null, nameOf = null;
    const RULE = {
      single: (a, b) => [`min(${f2(a)}, ${f2(b)})`, Math.min(a, b)],
      complete: (a, b) => [`max(${f2(a)}, ${f2(b)})`, Math.max(a, b)],
    };
    function build() {
      tree = H.agglomerate(D, linkage, true);
      nameOf = new Map(names.map((s, i) => [i, s]));
      tree.merges.forEach((m) => nameOf.set(m.id, [...(nameOf.get(m.a) + nameOf.get(m.b))].sort().join('')));
    }
    function render() {
      const n = 5, last = tree.merges.length;
      const snap = tree.snaps[step];
      // matrix
      const ids = snap.ids, created = step > 0 ? tree.merges[step - 1].id : -1;
      let html = '<thead><tr><th></th>' + ids.map((id) => `<th>${nameOf.get(id)}</th>`).join('') + '</tr></thead><tbody>';
      snap.d.forEach((row, r) => {
        html += `<tr><th>${nameOf.get(ids[r])}</th>`;
        row.forEach((v, c) => {
          let cls = '';
          if (r === c) cls = 'diag';
          else if (snap.pick && ((snap.rows[r] === snap.pick[0] && snap.rows[c] === snap.pick[1]) || (snap.rows[r] === snap.pick[1] && snap.rows[c] === snap.pick[0]))) cls = 'min';
          else if (ids[r] === created || ids[c] === created) cls = 'upd';
          html += `<td class="${cls}">${r === c ? '–' : f2(v)}</td>`;
        });
        html += '</tr>';
      });
      $('walkMat').innerHTML = html + '</tbody>';
      // text
      let txt = '';
      if (step === 0) {
        txt = `Every point is its own cluster. The smallest distance is <b>A–B = 1</b>, so A and B merge first.`;
      } else {
        const m = tree.merges[step - 1], prev = tree.snaps[step - 1];
        const ia = prev.ids.indexOf(m.a), ib = prev.ids.indexOf(m.b);
        txt = `Merged <b>${nameOf.get(m.a)}</b> and <b>${nameOf.get(m.b)}</b> at height <b>${f2(m.height)}</b>.`;
        const parts = [];
        prev.ids.forEach((id, k) => {
          if (k === ia || k === ib) return;
          const da = prev.d[ia][k], db = prev.d[ib][k];
          let expr, val;
          if (linkage === 'average') {
            const na = tree.merges.find((q) => q.id === m.a)?.size || 1, nb = tree.merges.find((q) => q.id === m.b)?.size || 1;
            val = (na * da + nb * db) / (na + nb);
            expr = `(${na}·${f2(da)} + ${nb}·${f2(db)}) / ${na + nb}`;
          } else [expr, val] = RULE[linkage](da, db);
          parts.push(`d(${nameOf.get(m.id)}, ${nameOf.get(id)}) = ${expr} = <b>${f2(val)}</b>`);
        });
        if (parts.length) txt += ' New distances: ' + parts.join('; ') + '.';
        if (snap.pick) {
          const a = snap.ids[snap.rows.indexOf(snap.pick[0])], b = snap.ids[snap.rows.indexOf(snap.pick[1])];
          txt += ` Next smallest: <b>${nameOf.get(a)}–${nameOf.get(b)}</b>.`;
        } else txt += ' One cluster is left, so we stop.';
      }
      $('walkText').innerHTML = txt;
      $('walkTitle').textContent = step === 0 ? 'Step 0: every point on its own'
        : step === last ? `Step ${step}: done` : `Step ${step}: merge ${nameOf.get(tree.merges[step - 1].a)} + ${nameOf.get(tree.merges[step - 1].b)}`;
      $('walkCount').textContent = `${n - step} cluster${n - step === 1 ? '' : 's'}`;
      $('walkPrev').disabled = step === 0;
      $('walkNext').disabled = step === last;
      $('walkLog').innerHTML = tree.merges.map((m, i) =>
        `<li class="${i === step - 1 ? 'on' : ''}" style="${i >= step ? 'opacity:.35' : ''}">${i + 1}. ${nameOf.get(m.a)} + ${nameOf.get(m.b)} → ${nameOf.get(m.id)} at height ${f2(m.height)}</li>`).join('');
      drawLine(); drawTree();
    }
    function drawLine() {
      const canvas = $('walkLine');
      const { ctx, w, h } = fit(canvas);
      const padX = 22, X = (v) => padX + (v / 12) * (w - 2 * padX), y0 = 46;
      line(ctx, padX, y0, w - padX, y0, C.grey, 1.5);
      ctx.font = font(11, 400); ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (let t = 0; t <= 12; t++) { line(ctx, X(t), y0 - 3, X(t), y0 + 3, C.grey, 1); if (t % 2 === 0 || [1, 3].includes(t)) ctx.fillText(String(t), X(t), y0 + 7); }
      const labels = H.cut(tree, 5 - step), pal = PAL();
      const groups = new Map();
      labels.forEach((g, i) => { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(xs[i]); });
      for (const [g, v] of groups) {
        if (v.length < 2) continue;
        const a = X(Math.min(...v)) - 9, b = X(Math.max(...v)) + 9;
        roundRect(ctx, a, y0 - 26, b - a, 24, 12);
        ctx.fillStyle = rgba(['k1', 'k2', 'k3', 'k4', 'k5'][g], 0.16); ctx.fill();
        ctx.strokeStyle = pal[g]; ctx.lineWidth = 1.5; ctx.stroke();
      }
      xs.forEach((v, i) => {
        dot(ctx, X(v), y0 - 14, 6, pal[labels[i]], C.bg, 1.5);
        label(ctx, names[i], X(v), y0 + 30, C.ink, { align: 'center', size: 14 });
      });
    }
    function drawTree() {
      drawDendro($('walkDendro'), tree, {
        upto: step, highlight: step - 1, maxH: 12.6, ticks: [0, 2, 4, 6, 8, 10, 12], leafLabels: names,
      });
    }
    segInit('walkLink', (v) => { linkage = v; build(); render(); });
    $('walkNext').addEventListener('click', () => { step = Math.min(tree.merges.length, step + 1); render(); });
    $('walkPrev').addEventListener('click', () => { step = Math.max(0, step - 1); render(); });
    build(); render();
    return { draw: () => { drawLine(); drawTree(); } };
  })();

  /* ================= Lab C: linkage playground ================= */
  const labC = (function () {
    let name = 'blobs', linkage = 'average', K = 3, P = [], Y = [], tree = null, xr, yr, F = null;
    function load() {
      const d = H.datasets[name]();
      P = d.P.map((p) => p.slice()); Y = d.Y.slice(); K = d.k;
      [xr, yr] = bounds(P, 0.8);
      $('labK').value = K;
      recompute();
    }
    function recompute() {
      tree = H.agglomerate(H.distanceMatrix(P), linkage);
      render();
    }
    function render() {
      K = Math.min(+$('labK').value, P.length);
      $('labKOut').textContent = K;
      const labels = H.cut(tree, K), pal = PAL();
      const col = (g) => pal[g % pal.length];
      // scatter
      const sc = $('labScatter');
      const { ctx, w, h } = fit(sc);
      F = frame(w, h, xr, yr, 10);
      P.forEach((p, i) => dot(ctx, F.X(p[0]), F.Y(p[1]), 4.6, col(labels[i]), C.bg, 1.3));
      // dendrogram: a merge below the cut gets its cluster's colour
      const n = P.length, below = n - K;
      const leafOf = new Map();
      tree.merges.forEach((m) => leafOf.set(m.id, m.a < n ? m.a : leafOf.get(m.a)));
      const lo = below > 0 ? tree.merges[below - 1].height : 0;
      const hi = below < tree.merges.length ? tree.merges[below].height : lo * 1.04 + 1e-6;
      drawDendro($('labDendro'), tree, {
        color: (m) => (m < below ? col(labels[leafOf.get(tree.merges[m].id)]) : C.grey),
        leafColor: (leaf) => col(labels[leaf]),
        cutAt: (lo + hi) / 2,
      });
      const met = H.metrics(labels, Y);
      $('labRand').textContent = met.rand.toFixed(2);
      $('labNmi').textContent = met.nmi.toFixed(2);
      const sizes = new Array(K).fill(0); labels.forEach((g) => sizes[g]++);
      $('labMin').textContent = Math.min(...sizes) + ' point' + (Math.min(...sizes) === 1 ? '' : 's');
    }
    $('labScatter').addEventListener('click', (e) => {
      if (!F || P.length >= 220) return;
      const [px, py] = canvasPoint($('labScatter'), e);
      const q = F.inv(px, py);
      let best = 0, bd = Infinity;
      P.forEach((p, i) => { const d = H.dist(p, q); if (d < bd) { bd = d; best = i; } });
      P.push(q); Y.push(Y[best]);
      recompute();
    });
    segInit('labData', (v) => { name = v; load(); });
    segInit('labLink', (v) => { linkage = v; recompute(); });
    $('labK').addEventListener('input', render);
    $('labReset').addEventListener('click', load);
    load();
    return { draw: render };
  })();

  /* ================= page plumbing ================= */
  function redrawAll() { labA.draw(); labB.draw(); labC.draw(); }
  let rt = null;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(redrawAll, 120); });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readTheme(); redrawAll(); });

  const links = [...document.querySelectorAll('.lesson-nav a')];
  const secs = links.map((a) => document.querySelector(a.getAttribute('href')));
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  secs.forEach((s) => s && io.observe(s));
})();
