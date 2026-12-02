/* Interactive demos for the 21.4–21.5 (mixture models, spectral clustering) companion page.
   Depends on cluster.js (window.CL). */
(function () {
  'use strict';
  const CL = window.CL;
  const $ = (id) => document.getElementById(id);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ================= theme + drawing helpers ================= */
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
  const PK = ['k1', 'k2', 'k3', 'k4', 'k5', 'k8', 'k7'];
  const pal = (k) => C[PK[k % PK.length]];
  const palA = (k, a) => rgba(PK[k % PK.length], a);
  function blend(r) {
    let R = 0, G = 0, B = 0;
    r.forEach((w, k) => { const c = C.rgb[PK[k % PK.length]]; R += w * c[0]; G += w * c[1]; B += w * c[2]; });
    return `rgb(${R | 0},${G | 0},${B | 0})`;
  }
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
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }
  function canvasPoint(cv, e) {
    const b = cv.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }
  const clock = (h) => {
    const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    return mm === 60 ? `${hh + 1}:00` : `${hh}:${String(mm).padStart(2, '0')}`;
  };
  const money = (v) => '$' + v.toFixed(2);
  const f2 = (v) => v.toFixed(2);
  const sci = (v) => (v === 0 ? '0' : Math.abs(v) >= 1e-3 ? v.toFixed(4) : v.toExponential(2).replace('e', '×10^').replace(/\^([-+]?\d+)/, (_, p) => `<sup>${+p}</sup>`));
  const argmax = (a) => a.reduce((b, v, i) => (v > a[b] ? i : b), 0);

  /* axis frame: returns mapping helpers */
  function frame(canvas, xr, yr, o) {
    o = o || {};
    const { ctx, w, h } = fit(canvas);
    const m = { l: o.l == null ? 46 : o.l, r: o.r == null ? 12 : o.r, t: o.t == null ? 10 : o.t, b: o.b == null ? 34 : o.b };
    const sx = (v) => m.l + ((v - xr[0]) / (xr[1] - xr[0])) * (w - m.l - m.r);
    const sy = (v) => h - m.b - ((v - yr[0]) / (yr[1] - yr[0])) * (h - m.t - m.b);
    const inv = (px, py) => [xr[0] + ((px - m.l) / (w - m.l - m.r)) * (xr[1] - xr[0]), yr[0] + ((h - m.b - py) / (h - m.t - m.b)) * (yr[1] - yr[0])];
    if (!o.bare) {
      ctx.font = font(11);
      ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.fillStyle = C.muted;
      (o.xt || []).forEach((v) => {
        const x = sx(v);
        ctx.beginPath(); ctx.moveTo(x, m.t); ctx.lineTo(x, h - m.b); ctx.stroke();
        ctx.textAlign = 'center'; ctx.fillText(o.xf ? o.xf(v) : v, x, h - m.b + 15);
      });
      (o.yt || []).forEach((v) => {
        const y = sy(v);
        ctx.beginPath(); ctx.moveTo(m.l, y); ctx.lineTo(w - m.r, y); ctx.stroke();
        ctx.textAlign = 'right'; ctx.fillText(o.yf ? o.yf(v) : v, m.l - 6, y + 4);
      });
      if (o.xl) { ctx.textAlign = 'right'; ctx.fillText(o.xl, w - m.r, h - 3); }
      if (o.yl) { ctx.save(); ctx.translate(11, m.t); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'right'; ctx.fillText(o.yl, 0, 0); ctx.restore(); }
    }
    return { ctx, w, h, sx, sy, inv, m };
  }
  function drawEll(F, mu, S, nsd, color, lw, dash, fill) {
    const e = CL.ellipse(S), ctx = F.ctx;
    const c = Math.cos(e.angle), s = Math.sin(e.angle);
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const t = (i / 64) * Math.PI * 2;
      const u = nsd * e.a * Math.cos(t), v = nsd * e.b * Math.sin(t);
      const x = F.sx(mu[0] + c * u - s * v), y = F.sy(mu[1] + s * u + c * v);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    ctx.setLineDash(dash || []); ctx.strokeStyle = color; ctx.lineWidth = lw || 1.5; ctx.stroke(); ctx.setLineDash([]);
  }
  function drawGMM(F, P, opts) {
    opts = opts || {};
    P.mu.forEach((m, k) => {
      drawEll(F, m, P.Sigma[k], 2, palA(k, 0.55), 1.2, [4, 4]);
      drawEll(F, m, P.Sigma[k], 1, pal(k), 2, null, opts.fill ? palA(k, 0.07) : null);
      const x = F.sx(m[0]), y = F.sy(m[1]);
      F.ctx.strokeStyle = C.ink; F.ctx.lineWidth = 2.5;
      F.ctx.beginPath(); F.ctx.moveTo(x - 6, y - 6); F.ctx.lineTo(x + 6, y + 6); F.ctx.moveTo(x + 6, y - 6); F.ctx.lineTo(x - 6, y + 6); F.ctx.stroke();
      F.ctx.strokeStyle = pal(k); F.ctx.lineWidth = 1.5; F.ctx.stroke();
    });
  }
  function shadeRegions(F, P, step) {
    step = step || 6;
    const ctx = F.ctx;
    for (let px = F.m.l; px < F.w - F.m.r; px += step) {
      for (let py = F.m.t; py < F.h - F.m.b; py += step) {
        const x = F.inv(px + step / 2, py + step / 2);
        let bk = 0, bv = -Infinity;
        for (let k = 0; k < P.pi.length; k++) {
          const v = Math.log(P.pi[k]) + CL.logN2(x, P.mu[k], P.Sigma[k]);
          if (v > bv) { bv = v; bk = k; }
        }
        ctx.fillStyle = palA(bk, 0.07);
        ctx.fillRect(px, py, step, step);
      }
    }
  }
  function segInit(id, cb) {
    const el = $(id);
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      cb(b.dataset.v);
    }));
  }

  /* café axes */
  const CAFE = CL.cafe(11);
  const CX = [5.5, 19.6], CY = [0.5, 16.5];
  const cafeFrame = (cv, o) => frame(cv, CX, CY, Object.assign({ xt: [6, 8, 10, 12, 14, 16, 18], yt: [2, 6, 10, 14], xf: (v) => v + ':00', yf: (v) => '$' + v, xl: 'arrival time →', yl: 'avg spend →' }, o || {}));
  const typeSigma = (t) => [t.sd[0] ** 2, t.rho * t.sd[0] * t.sd[1], t.rho * t.sd[0] * t.sd[1], t.sd[1] ** 2];
  const TRUE_P = {
    pi: CL.TYPES.map((t) => t.n / 200),
    mu: CL.TYPES.map((t) => t.mu.slice()),
    Sigma: CL.TYPES.map(typeSigma),
  };
  const describe = (m) => (m[0] < 10 ? 'early commuters' : m[0] < 13.6 ? 'the lunch crowd' : 'afternoon studiers');

  /* ================= hero ================= */
  const hero = (function () {
    const cv = $('heroCanvas');
    const init = { pi: [1 / 3, 1 / 3, 1 / 3], mu: [[10, 4], [11, 7], [9.5, 9]], Sigma: [[1.5, 0, 0, 1.5], [1.5, 0, 0, 1.5], [1.5, 0, 0, 1.5]] };
    const frames = [];
    let P = CL.copyP(init);
    for (let t = 0; t < 40; t++) {
      const E = CL.eStep(CAFE.X, P);
      frames.push({ P: CL.copyP(P), R: E.R, ll: E.ll });
      P = CL.mStep(CAFE.X, E.R);
    }
    let i = 0, timer = null;
    function draw() {
      const f = frames[i];
      const F = cafeFrame(cv, { l: 40 });
      CAFE.X.forEach((x, n) => dot(F.ctx, F.sx(x[0]), F.sy(x[1]), 3.2, blend(f.R[n])));
      drawGMM(F, f.P);
      $('heroTxt').textContent = `EM iteration ${i} · log-likelihood ${f.ll.toFixed(1)}`;
    }
    function play() {
      clearInterval(timer);
      if (reduceMotion) { i = frames.length - 1; draw(); return; }
      i = 0; draw();
      timer = setInterval(() => { if (i >= frames.length - 1) { clearInterval(timer); return; } i++; draw(); }, 450);
    }
    $('heroReplay').addEventListener('click', play);
    play();
    return { draw };
  })();

  /* ================= §2 generative story ================= */
  const gen = (function () {
    const cv = $('genCanvas'), pts = [];
    const r = CL.rng(5);
    $('genLegend').innerHTML = CL.TYPES.map((t, k) => `<span><i style="background:${pal(k)}"></i>${t.name} (π = ${TRUE_P.pi[k].toFixed(2)})</span>`).join('');
    function sample() {
      let u = r(), k = 0;
      while (k < 2 && u > TRUE_P.pi[k]) { u -= TRUE_P.pi[k]; k++; }
      const t = CL.TYPES[k], a = r.n(), b = r.n();
      const x = [t.mu[0] + t.sd[0] * a, t.mu[1] + t.sd[1] * (t.rho * a + Math.sqrt(1 - t.rho * t.rho) * b)];
      pts.push({ x, k });
      return { x, k };
    }
    function draw(last) {
      const F = cafeFrame(cv);
      drawGMM(F, TRUE_P);
      pts.forEach((p, i) => dot(F.ctx, F.sx(p.x[0]), F.sy(p.x[1]), p === last ? 6 : 3.4, pal(p.k), p === last ? C.ink : null, 2));
    }
    $('genOne').addEventListener('click', () => {
      const s = sample();
      draw(pts[pts.length - 1]);
      $('genTxt').innerHTML = `Rolled z = <b>${CL.TYPES[s.k].name}</b> (probability ${TRUE_P.pi[s.k].toFixed(2)}), then drew <b>x</b> = (${clock(s.x[0])}, ${money(s.x[1])}) from that type's Gaussian.`;
    });
    $('genMany').addEventListener('click', () => {
      for (let i = 0; i < 50; i++) sample();
      draw();
      $('genTxt').innerHTML = `${pts.length} customers so far. Colours show the hidden type, which is exactly what we <b>won't</b> get to see in real data.`;
    });
    $('genClear').addEventListener('click', () => { pts.length = 0; draw(); $('genTxt').innerHTML = 'Press <b>Generate</b>: we roll for a type, then sample a customer from that type\'s Gaussian.'; });
    draw();
    return { draw: () => draw() };
  })();

  /* ================= §3 EM by hand ================= */
  const byhand = (function () {
    const X = CL.TINY.X, names = CL.TINY.names, N = X.length, iF = 5;
    const P0 = { pi: [0.5, 0.5], mu: [X[0].slice(), X[9].slice()], Sigma: [[4, 0, 0, 4], [4, 0, 0, 4]] };
    const th = [CL.copyP(P0)], Es = [];
    for (let t = 0; t < 60; t++) {
      const E = CL.eStep(X, th[t]);
      Es.push(E);
      const P = CL.mStep(X, E.R, 0.01);
      th.push(P);
      if (t > 1 && Math.abs(E.ll - Es[t - 1].ll) < 1e-7) break;
    }
    const lls = th.map((P) => CL.eStep(X, P).ll); // ll of θ(t)
    const T = Es.length; // converged iteration count
    const SHOW = [0, 1, 2, 3, 4, 5, T];
    let cur = 0;
    const steps = $('emSteps');
    steps.innerHTML = SHOW.map((s, i) => `<li><button type="button" data-i="${i}">${i === 0 ? 'Initialise' : i === SHOW.length - 1 ? 'Converged (iter ' + s + ')' : 'Iteration ' + s}</button></li>`).join('');
    steps.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { cur = +b.dataset.i; render(); }));

    const matS = (S) => `<span class="mat">[${f2(S[0])} ${f2(S[1])}; ${f2(S[2])} ${f2(S[3])}]</span>`;
    const vec = (m) => `(${f2(m[0])}, ${f2(m[1])})`;

    function render() {
      const t = SHOW[cur];
      steps.querySelectorAll('li').forEach((li, i) => { li.classList.toggle('on', i === cur); li.classList.toggle('done', i < cur); });
      const Pold = t === 0 ? th[0] : th[t - 1], Pnew = th[t];
      const E = t === 0 ? CL.eStep(X, th[0]) : Es[t - 1];
      /* plot */
      const F = frame($('emCanvas'), [5.5, 18.5], [1.5, 14.5], { xt: [6, 8, 10, 12, 14, 16, 18], yt: [2, 4, 6, 8, 10, 12, 14], xf: (v) => v + ':00', yf: (v) => '$' + v, xl: 'arrival time →', yl: 'avg spend →' });
      drawGMM(F, Pold);
      if (t > 0) {
        Pnew.mu.forEach((m, k) => {
          drawEll(F, m, Pnew.Sigma[k], 1, palA(k, 0.5), 1.2, [2, 3]);
          const a = Pold.mu[k];
          F.ctx.strokeStyle = palA(k, 0.7); F.ctx.lineWidth = 1.5;
          F.ctx.beginPath(); F.ctx.moveTo(F.sx(a[0]), F.sy(a[1])); F.ctx.lineTo(F.sx(m[0]), F.sy(m[1])); F.ctx.stroke();
          dot(F.ctx, F.sx(m[0]), F.sy(m[1]), 3.5, pal(k));
        });
      }
      X.forEach((x, n) => {
        dot(F.ctx, F.sx(x[0]), F.sy(x[1]), n === iF ? 9 : 7.5, t === 0 && cur === 0 ? C.grey : blend(E.R[n]), C.card, 2);
        F.ctx.fillStyle = C.ink; F.ctx.font = font(12, 700); F.ctx.textAlign = 'left';
        F.ctx.fillText(names[n], F.sx(x[0]) + 10, F.sy(x[1]) - 6);
      });
      /* ll chart */
      const lmin = Math.min(...lls.slice(0, T + 1)), lmax = Math.max(...lls.slice(0, T + 1));
      const G = frame($('emLL'), [0, T], [lmin - 1, lmax + 1], { xt: Array.from({ length: T + 1 }, (_, i) => i).filter((i) => T < 12 || i % 2 === 0), yt: [Math.ceil(lmin), Math.floor(lmax)], b: 28, xl: 'iteration', l: 40 });
      G.ctx.strokeStyle = C.green; G.ctx.lineWidth = 2; G.ctx.beginPath();
      for (let i = 0; i <= T; i++) { const x = G.sx(i), y = G.sy(lls[i]); i ? G.ctx.lineTo(x, y) : G.ctx.moveTo(x, y); }
      G.ctx.stroke();
      for (let i = 0; i <= T; i++) dot(G.ctx, G.sx(i), G.sy(lls[i]), i === t ? 5.5 : 2.5, i === t ? C.amber : C.green);

      /* E table */
      const lik = E.logp.map((r) => r.map(Math.exp));
      let h = '<thead><tr><th>Cust.</th><th>time</th><th>spend</th>';
      if (t > 0) h += '<th>π<sub>1</sub>𝒩<sub>1</sub></th><th>π<sub>2</sub>𝒩<sub>2</sub></th><th>r<sub>n1</sub></th><th>r<sub>n2</sub></th>';
      h += '</tr></thead><tbody>';
      X.forEach((x, n) => {
        h += `<tr${n === iF ? ' class="rowhl"' : ''}><th>${names[n]}</th><td>${clock(x[0])}</td><td>${money(x[1])}</td>`;
        if (t > 0) {
          h += `<td>${sci(lik[n][0])}</td><td>${sci(lik[n][1])}</td>`;
          h += `<td><span class="rcell" style="--w:${(E.R[n][0] * 100).toFixed(0)}%;--c:${pal(0)}">${E.R[n][0].toFixed(3)}</span></td>`;
          h += `<td><span class="rcell" style="--w:${(E.R[n][1] * 100).toFixed(0)}%;--c:${pal(1)}">${E.R[n][1].toFixed(3)}</span></td>`;
        }
        h += '</tr>';
      });
      $('emTable').innerHTML = h + '</tbody>';

      /* M panel */
      let m = '<div class="table-scroll"><table class="ctab mtab"><thead><tr><th>k</th><th>N<sub>k</sub></th><th>π<sub>k</sub></th><th>μ<sub>k</sub> (hour, $)</th><th>Σ<sub>k</sub></th></tr></thead><tbody>';
      const Ps = t === 0 ? th[0] : Pnew;
      Ps.pi.forEach((p, k) => {
        const Nk = t === 0 ? '—' : f2(Pnew.Nk[k]);
        m += `<tr><th style="color:${pal(k)}">${k + 1}</th><td>${Nk}</td><td>${f2(p)}</td><td>${vec(Ps.mu[k])}</td><td>${matS(Ps.Sigma[k])}</td></tr>`;
      });
      m += '</tbody></table></div>';
      if (t > 0) {
        const sx = [0, 0];
        X.forEach((x, n) => { sx[0] += E.R[n][0] * x[0]; sx[1] += E.R[n][0] * x[1]; });
        m += `<p class="fine">e.g. N<sub>1</sub> = Σ<sub>n</sub> r<sub>n1</sub> = ${f2(Pnew.Nk[0])}, so π<sub>1</sub> = ${f2(Pnew.Nk[0])}/10 = ${f2(Pnew.pi[0])}; and <b>μ</b><sub>1</sub> = Σ<sub>n</sub> r<sub>n1</sub><b>x</b><sub>n</sub> / N<sub>1</sub> = (${f2(sx[0])}, ${f2(sx[1])}) / ${f2(Pnew.Nk[0])} = ${vec(Pnew.mu[0])}. A ridge of 0.01 is added to each Σ<sub>k</sub>'s diagonal.</p>`;
      } else {
        m += '<p class="fine">Initial guess, not yet fitted.</p>';
      }
      $('emM').innerHTML = m;

      /* title + narrative */
      const rF = E.R[iF][0];
      if (cur === 0) {
        $('emTitle').textContent = 'Step 0 · Initialise θ(0)';
        $('emNarr').innerHTML = 'Guess a starting point: centre cluster 1 on customer <b>A</b> and cluster 2 on customer <b>J</b>, give both a round covariance 4<b>I</b> (a standard deviation of 2 hours, and $2, in every direction), and equal weights π = (0.5, 0.5). Any reasonable guess works. Picking actual data points as centres is common (K-means++ does it cleverly).';
      } else {
        const llOld = lls[t - 1], llNew = lls[t];
        const last = cur === SHOW.length - 1;
        $('emTitle').textContent = last ? `Converged after ${t} iterations` : `Iteration ${t} · E-step with θ(${t - 1}), M-step gives θ(${t})`;
        $('emNarr').innerHTML = (last ? 'The parameters and responsibilities have stopped changing. ' : '') +
          `<b>E-step:</b> A–E sit firmly in cluster 1 and G–J in cluster 2, while customer <b>F</b> is split <b>${(rF * 100).toFixed(0)}% / ${((1 - rF) * 100).toFixed(0)}%</b>. ` +
          `<b>M-step:</b> each cluster is refit as a weighted Gaussian: cluster 1's mean moves to ${clock(Pnew.mu[0][0])}, ${money(Pnew.mu[0][1])} and cluster 2's to ${clock(Pnew.mu[1][0])}, ${money(Pnew.mu[1][1])}. ` +
          `Log-likelihood: ${llOld.toFixed(3)} → <b>${llNew.toFixed(3)}</b>.`;
      }

      /* F by hand */
      if (cur === 0) {
        $('emF').innerHTML = '<p><strong>Follow customer F</strong> (11:30, $7.50), who sits between the morning and afternoon groups. Step forward to see their responsibility computed by hand.</p>';
      } else {
        const x = X[iF];
        const parts = [0, 1].map((k) => {
          const d2 = CL.mahal2(x, Pold.mu[k], Pold.Sigma[k]), det = CL.det2(Pold.Sigma[k]);
          const Nv = Math.exp(-0.5 * d2) / (2 * Math.PI * Math.sqrt(det));
          return { d2, det, Nv, a: Pold.pi[k] * Nv };
        });
        const tot = parts[0].a + parts[1].a;
        $('emF').innerHTML = `<p><strong>Customer F by hand, iteration ${t}.</strong> For each cluster, compute the squared Mahalanobis distance d² = (<b>x</b>−<b>μ</b><sub>k</sub>)<sup>T</sup><b>Σ</b><sub>k</sub><sup>−1</sup>(<b>x</b>−<b>μ</b><sub>k</sub>), then 𝒩 = exp(−d²/2) / (2π√|Σ<sub>k</sub>|):</p>
          <ul>${parts.map((p, k) => `<li><span class="c-k${k + 1}">Cluster ${k + 1}:</span> d² = ${f2(p.d2)}, |Σ<sub>${k + 1}</sub>| = ${f2(p.det)}, 𝒩 = ${sci(p.Nv)}, × π<sub>${k + 1}</sub> = ${f2(Pold.pi[k])} → <b>${sci(p.a)}</b></li>`).join('')}</ul>
          <p>r<sub>F1</sub> = ${sci(parts[0].a)} / (${sci(parts[0].a)} + ${sci(parts[1].a)}) = <b>${(parts[0].a / tot).toFixed(3)}</b>. Note that the raw densities are tiny. Only their <em>ratio</em> matters, which is why real code works with log-densities and the log-sum-exp trick.</p>`;
      }
    }
    render();
    return { draw: render };
  })();

  /* ================= §4 full café ================= */
  const full = (function () {
    const X = CAFE.X;
    let seed = 2, P, E, iter, timer = null, probe = null;
    function reset() {
      stop();
      P = CL.initGMM(X, 3, seed++); iter = 0; E = CL.eStep(X, P);
      render();
    }
    function step() { P = CL.mStep(X, E.R); E = CL.eStep(X, P); iter++; render(); }
    function stop() { clearInterval(timer); timer = null; $('fullPlay').setAttribute('aria-pressed', 'false'); $('fullPlay').textContent = 'Play'; }
    function render() {
      const F = cafeFrame($('fullCanvas'));
      shadeRegions(F, P, 7);
      X.forEach((x, n) => dot(F.ctx, F.sx(x[0]), F.sy(x[1]), 3.4, blend(E.R[n])));
      drawGMM(F, P);
      const z = E.R.map(argmax);
      const acc = CL.bestMatchAccuracy(z, CAFE.y, 3);
      const unsure = E.R.filter((r) => Math.max(...r) < 0.9).length;
      $('fullStats').innerHTML = `<div><span>EM iterations</span><b>${iter}</b></div><div><span>log-likelihood</span><b>${E.ll.toFixed(1)}</b></div><div><span>agreement with hidden types (best relabelling)</span><b>${(acc * 100).toFixed(0)}%</b></div><div><span>customers with max r<sub>nk</sub> &lt; 0.9 (genuinely unsure)</span><b>${unsure}</b></div>`;
      $('fullInterp').innerHTML = '<table class="ctab"><thead><tr><th></th><th>share π<sub>k</sub></th><th>typical time</th><th>typical spend</th><th>reads like</th></tr></thead><tbody>' +
        P.mu.map((m, k) => {
          const sdH = Math.sqrt(P.Sigma[k][0]), sdS = Math.sqrt(P.Sigma[k][3]);
          return `<tr><th><i class="sw" style="background:${pal(k)}"></i></th><td>${(P.pi[k] * 100).toFixed(0)}%</td><td>${clock(m[0])} ± ${Math.round(sdH * 60)} min</td><td>${money(m[1])} ± ${sdS.toFixed(1)}</td><td>${describe(m)}</td></tr>`;
        }).join('') + '</tbody></table>';
      if (probe) {
        dot(F.ctx, F.sx(probe[0]), F.sy(probe[1]), 8, C.card, C.ink, 2.5);
        const r = CL.eStep([probe], P).R[0];
        $('fullNew').innerHTML = `<p><strong>New customer:</strong> ${clock(probe[0])}, ${money(probe[1])}</p>` +
          r.map((v, k) => `<div class="rrow"><i class="sw" style="background:${pal(k)}"></i><span class="rbar"><span style="width:${(v * 100).toFixed(1)}%;background:${pal(k)}"></span></span><b>${(v * 100).toFixed(1)}%</b></div>`).join('') +
          `<p class="fine">${Math.max(...r) > 0.95 ? 'A confident assignment.' : 'A genuinely mixed case. A hard method would hide this uncertainty.'}</p>`;
      }
    }
    $('fullStep').addEventListener('click', () => { stop(); step(); });
    $('fullPlay').addEventListener('click', () => {
      if (timer) { stop(); return; }
      $('fullPlay').setAttribute('aria-pressed', 'true'); $('fullPlay').textContent = 'Pause';
      timer = setInterval(() => { const old = E.ll; step(); if (Math.abs(E.ll - old) < 1e-4 || iter > 300) stop(); }, reduceMotion ? 30 : 260);
    });
    $('fullReset').addEventListener('click', reset);
    $('fullCanvas').addEventListener('click', (e) => {
      const [px, py] = canvasPoint($('fullCanvas'), e);
      const f = cafeFrame($('fullCanvas'));
      probe = f.inv(px, py);
      render();
    });
    reset();
    return { draw: render, getP: () => P };
  })();

  /* ---- K-means limit ---- */
  const sig = (function () {
    const X = CAFE.X, N = X.length;
    const mean = [0, 0], sd = [0, 0];
    X.forEach((x) => { mean[0] += x[0] / N; mean[1] += x[1] / N; });
    X.forEach((x) => { sd[0] += (x[0] - mean[0]) ** 2 / N; sd[1] += (x[1] - mean[1]) ** 2 / N; });
    sd[0] = Math.sqrt(sd[0]); sd[1] = Math.sqrt(sd[1]);
    const Z = X.map((x) => [(x[0] - mean[0]) / sd[0], (x[1] - mean[1]) / sd[1]]);
    const ref = CL.bestGMM(X, 3, 4, 3);
    const Mz = ref.P.mu.map((m) => [(m[0] - mean[0]) / sd[0], (m[1] - mean[1]) / sd[1]]);
    const s2of = (v) => Math.pow(10, -2.5 + (3 * v) / 100);
    function render() {
      const s2 = s2of(+$('sigSlider').value);
      $('sigOut').textContent = s2 < 0.01 ? s2.toExponential(1) : s2.toFixed(3);
      const R = Z.map((z) => {
        const l = Mz.map((m) => -((z[0] - m[0]) ** 2 + (z[1] - m[1]) ** 2) / (2 * s2));
        const s = CL.logSumExp(l);
        return l.map((v) => Math.exp(v - s));
      });
      const F = cafeFrame($('sigCanvas'), { b: 30 });
      // Voronoi shading in standardised space
      const ctx = F.ctx, st = 7;
      for (let px = F.m.l; px < F.w - F.m.r; px += st) for (let py = F.m.t; py < F.h - F.m.b; py += st) {
        const x = F.inv(px + st / 2, py + st / 2), z = [(x[0] - mean[0]) / sd[0], (x[1] - mean[1]) / sd[1]];
        const k = argmax(Mz.map((m) => -((z[0] - m[0]) ** 2 + (z[1] - m[1]) ** 2)));
        ctx.fillStyle = palA(k, 0.06); ctx.fillRect(px, py, st, st);
      }
      X.forEach((x, n) => dot(ctx, F.sx(x[0]), F.sy(x[1]), 3.4, blend(R[n])));
      ref.P.mu.forEach((m, k) => dot(ctx, F.sx(m[0]), F.sy(m[1]), 6, pal(k), C.ink, 2));
      const avgMax = R.reduce((s, r) => s + Math.max(...r), 0) / N;
      const unsure = R.filter((r) => Math.max(...r) < 0.9).length;
      const hardAgree = R.filter((r, n) => argmax(r) === argmax(Mz.map((m) => -((Z[n][0] - m[0]) ** 2 + (Z[n][1] - m[1]) ** 2)))).length;
      $('sigStats').innerHTML = `<div><span>average max r<sub>nk</sub></span><b>${avgMax.toFixed(3)}</b></div><div><span>unsure (max r &lt; 0.9)</span><b>${unsure}</b></div><div><span>same as nearest centre</span><b>${hardAgree}/${N}</b></div>`;
    }
    $('sigSlider').addEventListener('input', render);
    render();
    return { draw: render };
  })();

  /* ================= §5 restarts ================= */
  const restarts = (function () {
    let K = 3, base = 1;
    const box = $('rsThumbs');
    box.innerHTML = Array.from({ length: 6 }, (_, i) => `<figure><canvas id="rs${i}" height="150" aria-label="Restart ${i + 1}: a GMM fit to the café data"></canvas><figcaption id="rsc${i}"></figcaption></figure>`).join('');
    let fits = [];
    function compute() {
      fits = Array.from({ length: 6 }, (_, i) => CL.fitGMM(CAFE.X, K, base * 1000 + i * 37 + K, { iters: 300 }));
    }
    function render() {
      const best = Math.max(...fits.map((f) => f.ll));
      fits.forEach((f, i) => {
        const F = cafeFrame($('rs' + i), { bare: true, l: 4, r: 4, t: 4, b: 4 });
        CAFE.X.forEach((x, n) => dot(F.ctx, F.sx(x[0]), F.sy(x[1]), 2.2, blend(f.R[n])));
        f.P.mu.forEach((m, k) => drawEll(F, m, f.P.Sigma[k], 1.5, pal(k), 1.6));
        const isBest = f.ll > best - 0.05;
        $('rsc' + i).innerHTML = `run ${i + 1}: log-lik <b class="${isBest ? 'c-green' : 'c-amber'}">${f.ll.toFixed(1)}</b>${isBest ? ' ✔ best' : ''}`;
      });
      const distinct = [...new Set(fits.map((f) => f.ll.toFixed(1)))];
      let txt;
      if (distinct.length === 1) {
        const commuterColour = fits.map((f) => argmax(f.P.mu.map((m) => -m[0])));
        const names = ['blue', 'pink', 'teal', 'gold', 'purple'];
        txt = `All six runs reached the <b>same</b> log-likelihood (${distinct[0]}), but the commuters got colour ${commuterColour.map((c) => names[c]).join(', ')} across runs 1–6. Same solution, shuffled names: <b>label switching</b>.`;
      } else {
        txt = `The runs ended at <b>${distinct.length} different</b> log-likelihoods (${distinct.join(', ')}). The lower ones are <b>local optima</b>; keep the best of several restarts.`;
      }
      $('rsTxt').innerHTML = txt;
    }
    segInit('rsK', (v) => { K = +v; compute(); render(); });
    $('rsAgain').addEventListener('click', () => { base++; compute(); render(); });
    compute(); render();
    return { draw: render };
  })();

  /* ================= §6 BIC ================= */
  const bicLab = (function () {
    const X = CAFE.X, N = X.length, Ks = [1, 2, 3, 4, 5, 6, 7];
    const res = Ks.map((K) => { const f = CL.bestGMM(X, K, 5, 7); return { K, f, ll: f.ll, D: CL.gmmParams(K), bic: CL.bic(f.ll, K, N) }; });
    const bestI = argmax(res.map((r) => -r.bic));
    $('bicTable').innerHTML = '<thead><tr><th>K</th><th>log-lik</th><th>D<sub>K</sub></th><th>penalty D<sub>K</sub> log N</th><th>BIC</th></tr></thead><tbody>' +
      res.map((r, i) => `<tr><th>${r.K}</th><td>${r.ll.toFixed(1)}</td><td>${r.D}</td><td>${(r.D * Math.log(N)).toFixed(1)}</td><td class="${i === bestI ? 'hl' : ''}">${r.bic.toFixed(1)}</td></tr>`).join('') + '</tbody>';
    const b = res[bestI];
    $('bicTxt').innerHTML = `BIC is smallest at <b>K = ${b.K}</b>: ${b.K === 3 ? 'exactly the three customer types we planted. ' : ''}The fitted clusters read like ${b.f.P.mu.slice().sort((p, q) => p[0] - q[0]).map((m) => `<b>${describe(m)}</b> (~${clock(m[0])}, ${money(m[1])})`).join(', ')}. That's the answer to the owner's question (pipeline steps 4–5).`;
    function render() {
      const all = res.flatMap((r) => [r.bic, -2 * r.ll]);
      const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.08;
      const yt = [];
      for (let v = Math.ceil((lo - pad) / 100) * 100; v <= hi + pad; v += 100) yt.push(v);
      const F = frame($('bicCanvas'), [0.6, 7.4], [lo - pad, hi + pad], { xt: Ks, yt, xl: 'number of clusters K', l: 48 });
      const line = (vals, col, dash) => {
        F.ctx.setLineDash(dash || []); F.ctx.strokeStyle = col; F.ctx.lineWidth = 2.2; F.ctx.beginPath();
        vals.forEach((v, i) => { const x = F.sx(Ks[i]), y = F.sy(v); i ? F.ctx.lineTo(x, y) : F.ctx.moveTo(x, y); });
        F.ctx.stroke(); F.ctx.setLineDash([]);
      };
      line(res.map((r) => -2 * r.ll), C.muted, [5, 4]);
      line(res.map((r) => r.bic), C.green);
      res.forEach((r, i) => dot(F.ctx, F.sx(r.K), F.sy(r.bic), i === bestI ? 7 : 3.5, i === bestI ? C.amber : C.green));
      const P = cafeFrame($('bicPick'), { b: 26 });
      X.forEach((x, n) => dot(P.ctx, P.sx(x[0]), P.sy(x[1]), 2.6, blend(b.f.R[n])));
      drawGMM(P, b.f.P);
    }
    render();
    return { draw: render };
  })();

  /* ================= §7 Bernoulli mixture ================= */
  const bmm = (function () {
    const B = CL.BASKETS, X = B.X, I = CL.ITEMS;
    const init = { pi: [0.5, 0.5], mu: [[0.6, 0.5, 0.4, 0.6, 0.4, 0.4], [0.4, 0.5, 0.6, 0.4, 0.6, 0.6]] };
    const st = CL.fitBMM(X, 2, init, 40);
    const SHOW = [0, 1, 2, 3, st.length - 1];
    let cur = 0;
    const steps = $('bmSteps');
    steps.innerHTML = SHOW.map((s, i) => `<li><button type="button" data-i="${i}">${i === 0 ? 'Initialise' : i === SHOW.length - 1 ? 'Converged (iter ' + s + ')' : 'Iteration ' + s}</button></li>`).join('');
    steps.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { cur = +b.dataset.i; render(); }));
    function render() {
      const t = SHOW[cur], S = st[t];
      steps.querySelectorAll('li').forEach((li, i) => { li.classList.toggle('on', i === cur); li.classList.toggle('done', i < cur); });
      let h = '<thead><tr><th></th>' + I.map((n) => `<th class="it">${n}</th>`).join('') + '<th>r<sub>n1</sub></th></tr></thead><tbody>';
      X.forEach((x, n) => {
        const r = S.E.R[n][0];
        h += `<tr${n === 0 ? ' class="rowhl"' : ''}><th>${B.names[n]}</th>` + x.map((v) => `<td>${v ? '●' : '<span class="dim">·</span>'}</td>`).join('') +
          `<td><span class="rcell" style="--w:${(r * 100).toFixed(0)}%;--c:${pal(0)}">${r.toFixed(2)}</span></td></tr>`;
      });
      $('bmTable').innerHTML = h + '</tbody>';
      $('bmProto').innerHTML = '<thead><tr><th></th><th>π<sub>k</sub></th>' + I.map((n) => `<th class="it">${n}</th>`).join('') + '</tr></thead><tbody>' +
        S.P.mu.map((m, k) => `<tr><th style="color:${pal(k)}">k=${k + 1}</th><td>${S.P.pi[k].toFixed(2)}</td>` +
          m.map((v) => `<td class="heat" style="background:${palA(k, (0.08 + 0.85 * v).toFixed(2))};color:${v > 0.55 ? C.card : C.ink}">${v.toFixed(2)}</td>`).join('') + '</tr>').join('') + '</tbody>';
      const x = X[0];
      const terms = S.P.mu.map((m) => m.map((p, d) => (x[d] ? p : 1 - p)));
      const lik = terms.map((tt) => tt.reduce((a, b) => a * b, 1));
      const a = lik.map((l, k) => l * S.P.pi[k]);
      $('bmWork').innerHTML = `<p><strong>Basket B1 by hand</strong> (espresso + pastry only). Multiply μ<sub>kd</sub> for items bought and 1 − μ<sub>kd</sub> for items not bought:</p><ul>` +
        terms.map((tt, k) => `<li><span class="c-k${k + 1}">k = ${k + 1}:</span> ${tt.map((v) => v.toFixed(2)).join(' × ')} = ${lik[k].toFixed(4)}; × π<sub>${k + 1}</sub> → <b>${a[k].toFixed(4)}</b></li>`).join('') +
        `</ul><p>r<sub>B1,1</sub> = ${a[0].toFixed(4)} / (${a[0].toFixed(4)} + ${a[1].toFixed(4)}) = <b>${(a[0] / (a[0] + a[1])).toFixed(3)}</b></p>`;
      $('bmTxt').innerHTML = cur === 0
        ? 'We start with only a slight hint: cluster 1 leans toward espresso and pastry, cluster 2 toward tea, sandwiches and salad. EM sharpens this.'
        : `Log-likelihood ${S.E.ll.toFixed(2)}. ` + (cur === SHOW.length - 1
          ? 'The prototypes are now clear: <span class="c-k1">cluster 1</span> is the <b>coffee-and-pastry</b> crowd (espresso ≈ 0.75, pastry ≈ 0.75), and <span class="c-k2">cluster 2</span> is the <b>tea-and-lunch</b> crowd (tea, sandwich, salad ≈ 0.75). Lattes show up in both groups (≈ 0.50 vs 0.25), so they are only weak evidence either way. A combo deal per prototype basket is the obvious promotion.'
          : 'Responsibilities sharpen as the prototypes separate.');
    }
    render();
    return { draw: render };
  })();

  /* ================= §8a toy graph ================= */
  const toy = (function () {
    const G = CL.TOYGRAPH;
    function render() {
      const w = +$('toySlider').value / 100;
      $('toyOut').textContent = w.toFixed(2);
      const W = CL.toyW(w);
      const { L } = CL.laplacian(W, 'un');
      const E = CL.eigSym(L);
      let fv;
      if (w < 1e-9) fv = [-1, -1, -1, 1, 1, 1].map((v) => v / Math.sqrt(6));
      else { fv = E.vectors[1].slice(); if (fv[0] > 0) fv = fv.map((v) => -v); }
      const lam2 = w < 1e-9 ? 0 : E.values[1];
      /* draw */
      const { ctx, w: cw, h } = fit($('toyCanvas'));
      const px = (p) => [30 + p[0] * (cw - 60), 20 + (1 - p[1]) * (h - 40)];
      G.edges.forEach(([i, j, ew]) => {
        const v = i === 2 && j === 3 ? w : ew;
        if (v <= 0) return;
        const a = px(G.pos[i]), b = px(G.pos[j]);
        ctx.strokeStyle = i === 2 && j === 3 ? C.amber : C.grey; ctx.lineWidth = 0.6 + 4 * v;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      });
      const mx = Math.max(...fv.map(Math.abs));
      G.pos.forEach((p, i) => {
        const [x, y] = px(p), k = fv[i] < 0 ? 0 : 1, a = 0.25 + 0.75 * Math.abs(fv[i]) / mx;
        dot(ctx, x, y, 17, C.card); dot(ctx, x, y, 17, palA(k, a), C.ink, 1.5);
        ctx.fillStyle = a > 0.6 ? C.card : C.ink; ctx.font = font(13, 700); ctx.textAlign = 'center'; ctx.fillText(G.names[i], x, y + 4.5);
        ctx.fillStyle = C.muted; ctx.font = font(11); ctx.fillText(fv[i].toFixed(2), x, y + (p[1] > 0.5 ? -24 : 32));
      });
      /* tables */
      $('toyL').innerHTML = '<tr><th></th>' + G.names.map((n) => `<th>${n}</th>`).join('') + '</tr>' +
        L.map((row, i) => `<tr><th>${G.names[i]}</th>` + row.map((v, j) => `<td class="${i === j ? 'upd' : (i === 2 && j === 3) || (i === 3 && j === 2) ? 'min' : Math.abs(v) < 1e-12 ? 'diag' : ''}">${Math.abs(v) < 1e-12 ? '0' : (+v.toFixed(2)).toString()}</td>`).join('') + '</tr>').join('');
      const vals = w < 1e-9 ? [0, 0, 3, 3, 3, 3] : E.values;
      $('toyEig').innerHTML = '<tr><th></th>' + vals.map((_, i) => `<th>λ<sub>${i + 1}</sub></th>`).join('') + '</tr>' +
        '<tr><th>λ</th>' + vals.map((v, i) => `<td class="${i === 1 ? 'min' : ''}">${Math.abs(v) < 5e-10 ? '0' : v.toFixed(3)}</td>`).join('') + '</tr>' +
        '<tr><th>node</th>' + G.names.map((n) => `<th>${n}</th>`).join('') + '</tr>' +
        '<tr><th>v<sub>2</sub></th>' + fv.map((v) => `<td style="color:${v < 0 ? C.k1 : C.k2};font-weight:650">${v.toFixed(3)}</td>`).join('') + '</tr>';
      const ncut = w / (6 + w);
      $('toyStats').innerHTML = `<div><span>λ<sub>2</sub></span><b>${lam2.toFixed(3)}</b></div><div><span>cut({1,2,3})</span><b>${w.toFixed(2)}</b></div><div><span>Ncut({1,2,3})</span><b>${ncut.toFixed(3)}</b></div>`;
      $('toyTxt').innerHTML = w < 1e-9
        ? 'With the bridge removed the graph has <b>two connected components</b>, so λ<sub>1</sub> = λ<sub>2</sub> = 0, and the zero-eigenvalue eigenvectors are (combinations of) the indicator vectors of {1,2,3} and {4,5,6}. Clustering is read straight off the eigenvectors.'
        : w < 0.5
          ? `A weak bridge (W<sub>34</sub> = ${w.toFixed(2)}) lifts λ<sub>2</sub> just above 0 (${lam2.toFixed(3)}), but the Fiedler vector is still almost an indicator: negative on 1–3, positive on 4–6. Its signs give the cut with Ncut = ${ncut.toFixed(3)}, the smallest possible here. This is the "nearly disconnected" case where spectral clustering shines.`
          : `As the bridge strengthens to ${w.toFixed(2)}, λ<sub>2</sub> = ${lam2.toFixed(3)} grows and the gap to λ<sub>3</sub> = ${vals[2].toFixed(3)} shrinks. The groups are less separated, though the sign split is still {1,2,3} vs {4,5,6} because the bridge is still the weakest link.`;
    }
    $('toySlider').addEventListener('input', render);
    render();
    return { draw: render };
  })();

  /* ================= §8b spectral on delivery streets ================= */
  const sp = (function () {
    const S = CL.streets(21, 160, 0.09), X = S.X;
    const SX = [-0.6, 4.9], SY = [-1.3, 3.4];
    const gm = CL.bestGMM(X, 2, 6, 4);
    const gz = gm.R.map(argmax);
    const gacc = CL.bestMatchAccuracy(gz, S.y, 2);
    let knn = 0, res = null, raf = 0;
    const sigma = () => +$('spSlider').value / 100;
    const streetFrame = (cv) => frame(cv, SX, SY, { xt: [0, 1, 2, 3, 4], yt: [-1, 0, 1, 2, 3], xl: 'km', l: 30, b: 26 });
    function compute() { res = CL.spectral(X, 2, sigma(), knn, 9); }
    function render() {
      $('spOut').textContent = sigma().toFixed(2);
      /* GMM panel */
      const A = streetFrame($('spGmm'));
      gm.P.mu.forEach((m, k) => drawEll(A, m, gm.P.Sigma[k], 1.5, palA(k, 0.8), 1.5));
      X.forEach((x, n) => dot(A.ctx, A.sx(x[0]), A.sy(x[1]), 3.3, pal(gz[n])));
      $('spGmmCap').innerHTML = `Matches the true streets for <b class="c-amber">${(gacc * 100).toFixed(0)}%</b> of addresses. The blobs cut across both streets.`;
      /* spectral panel with edges */
      const B = streetFrame($('spRes'));
      const W = res.W;
      B.ctx.lineWidth = 0.7;
      for (let i = 0; i < X.length; i++) for (let j = i + 1; j < X.length; j++) {
        if (W[i][j] < 0.35) continue;
        B.ctx.strokeStyle = rgba('grey', Math.min(0.5, W[i][j] * 0.45));
        B.ctx.beginPath(); B.ctx.moveTo(B.sx(X[i][0]), B.sy(X[i][1])); B.ctx.lineTo(B.sx(X[j][0]), B.sy(X[j][1])); B.ctx.stroke();
      }
      X.forEach((x, n) => dot(B.ctx, B.sx(x[0]), B.sy(x[1]), 3.3, pal(res.z[n])));
      const acc = CL.bestMatchAccuracy(res.z, S.y, 2);
      $('spResCap').innerHTML = `Matches the true streets for <b class="${acc > 0.97 ? 'c-green' : 'c-amber'}">${(acc * 100).toFixed(0)}%</b> of addresses. Grey lines are edges with W<sub>ij</sub> &gt; 0.35.`;
      /* embedding */
      const u1 = res.eig.vectors[0], u2 = res.eig.vectors[1];
      const pad = (a) => { const lo = Math.min(...a), hi = Math.max(...a), p = (hi - lo) * 0.12 || 0.05; return [lo - p, hi + p]; };
      const Cn = frame($('spEmb'), pad(u1), pad(u2), { xt: [], yt: [], xl: 'u₁ →', yl: 'u₂ →', l: 18, b: 20 });
      X.forEach((_, n) => dot(Cn.ctx, Cn.sx(u1[n]), Cn.sy(u2[n]), 3.3, pal(res.z[n])));
      /* eigenvalues */
      const ev = res.eig.values.slice(0, 10).map((v) => Math.max(0, v));
      const top = Math.max(0.02, ...ev) * 1.15;
      const D = frame($('spEig'), [0.3, 10.7], [0, top], { xt: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], yt: [0, +(top / 2).toFixed(3)], l: 44, b: 24 });
      const bw = (D.sx(2) - D.sx(1)) * 0.6;
      ev.forEach((v, i) => {
        D.ctx.fillStyle = i < 2 ? C.violet : C.grey;
        D.ctx.fillRect(D.sx(i + 1) - bw / 2, D.sy(v), bw, D.sy(0) - D.sy(v));
        dot(D.ctx, D.sx(i + 1), D.sy(v), 3.5, i < 2 ? C.violet : C.grey);
      });
      const nearZero = res.eig.values.filter((v) => v < 1e-4).length;
      const gap = ev[2] - ev[1];
      let msg;
      if (nearZero > 2) msg = `<b>σ is too small:</b> the graph has shattered into about ${nearZero} nearly separate pieces (${nearZero} near-zero eigenvalues), so "2 clusters" is ill-defined and the result depends on which tiny fragments get grouped.`;
      else if (acc > 0.97) msg = `<b>Works.</b> At σ = ${sigma().toFixed(2)} km, edges mostly link neighbours along the same street. λ<sub>1</sub> ≈ 0 and λ<sub>2</sub> = ${ev[1].toFixed(4)} are tiny, with a gap of ${gap.toFixed(4)} up to λ<sub>3</sub>, so the bottom two eigenvectors nearly indicate the two streets. The embedding turns two interlocking curves into two separated clumps, and K-means finishes the job.`;
      else msg = `<b>σ is too large</b> for a fully connected graph: at ${sigma().toFixed(2)} km, strong edges jump between the streets, so the graph no longer respects them. λ<sub>2</sub> = ${ev[1].toFixed(3)} is no longer near 0 and the cut slices across like the GMM. Try the <b>8-nearest-neighbour</b> graph, which only connects nearby addresses whatever σ is.`;
      $('spTxt').innerHTML = msg;
    }
    function update() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { compute(); render(); }); }
    $('spSlider').addEventListener('input', update);
    segInit('spGraph', (v) => { knn = +v; update(); });
    compute(); render();
    return { draw: render };
  })();

  /* ================= page plumbing ================= */
  const all = [hero, gen, byhand, full, sig, restarts, bicLab, bmm, toy, sp];
  function redrawAll() { all.forEach((d) => d.draw()); }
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
