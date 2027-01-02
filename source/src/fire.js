// Fire hydrant coverage: which houses / plots a hydrant can reach in a fire, whether each hydrant can really deliver
// (main diameter + residual pressure while it runs at fire flow, solved on the water network), spacing between hydrants,
// the places with no hydrant or only weak ones, and where a new hydrant would close the biggest gap.
(function () {
  'use strict';
  const GV = window.GV; if (!GV) return; const { $, el } = GV;
  const num = v => { if (v == null || v === '') return null; const n = +String(v).replace(',', '.'); return isFinite(n) ? n : null; };
  const discOf = n => (GV.discOf ? GV.discOf(n) : 'other');
  const discL = l => (GV.discStrong && GV.discStrong(l.name)) || l.disc || discOf(l.name);
  const allLayers = () => GV.sources.flatMap(s => s.layers).filter(l => l.features && l.features.length);
  const geomOf = f => f.wgs && f.wgs.geometry;
  const gtype = l => { const f = l.features.find(f => geomOf(f)); return f ? geomOf(f).type : ''; };
  const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
  const fmt = (v, d) => v == null || !isFinite(v) ? '—' : (+v).toLocaleString('en', { maximumFractionDigits: d == null ? 1 : d });
  const RE_HYD = /hydrant|fire|حريق|حنفي|طفاي|(^|[^a-z])f\.?h([^a-z]|$)/i;
  const RE_LAT = /lateral|service|hc|connection|وصل|house/i;
  const RE_PLOT = /parcel|plot|lot|قطع|قطعة|building|مبان|مبنى|villa|فلل|فيلا|block|بلوك/i;
  const RE_DIA = /^(diameter|dia|nominal_?dia(meter)?|size|pipe_?size|innerdiameter|outerdiameter|dn|قطر)$/i;
  const RE_ID = /^(facilityid|asset_?id|hydrant_?id|fh_?id|id|name|label|tag)$/i;
  const pick = (p, re) => { const k = Object.keys(p || {}).find(x => re.test(x) && p[x] != null && p[x] !== ''); return k ? p[k] : null; };
  const isHydF = f => { const p = f.properties || {}; return Object.keys(p).some(k => /type|kind|class|subtype|desc|نوع/i.test(k) && RE_HYD.test(String(p[k] || ''))); };

  /* ---------- data ---------- */
  function detect(only) {
    const ls = only ? only.filter(l => l.features && l.features.length) : allLayers(); const hyd = [], mains = [], plots = [];
    ls.forEach(l => { const t = gtype(l), d = discL(l);
      if (/Point/.test(t) && (RE_HYD.test(l.name) || (d === 'water' && l.features.some(isHydF)))) hyd.push(l);
      if (/LineString/.test(t) && d === 'water') mains.push(l);
      if (/Polygon/.test(t) && RE_PLOT.test(l.name)) plots.push(l); });
    return { hyd, mains, plots };
  }

  /* ---------- analysis ---------- */
  function analyse(S) {
    const t0 = performance.now(); const H = GV._hydro; if (!H) throw new Error('محرك التحليل الهيدروليكي مش محمّل.');
    const lineLs = S.mains; if (!lineLs.length) throw new Error('محتاج طبقة خطوط شبكة المياه.');
    const mainLs = lineLs.filter(l => !RE_LAT.test(l.name));
    const latLs = lineLs.filter(l => RE_LAT.test(l.name));
    // metric frame
    let o = null; lineLs.some(l => l.features.some(f => { const g = geomOf(f); if (g && /LineString/.test(g.type)) { o = g.type === 'LineString' ? g.coordinates[0] : g.coordinates[0][0]; return true; } return false; }));
    if (!o) throw new Error('مفيش خطوط مياه.');
    const kx = Math.cos(o[1] * Math.PI / 180) * 111320, ky = 110540; const XY = c => [(c[0] - o[0]) * kx, (c[1] - o[1]) * ky]; const LL = (x, y) => [o[0] + x / kx, o[1] + y / ky];
    // ---- street graph = water mains, split into segments; nodes snapped at 0.5 m
    const nodes = [], NB = new Map(); const nodeAt = (x, y) => { const gx = Math.round(x), gy = Math.round(y); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L2 = NB.get((gx + a) + ',' + (gy + b)); if (L2) for (const n of L2) if (Math.hypot(n.x - x, n.y - y) < 0.6) return n; } const n = { i: nodes.length, x, y, adj: [] }; nodes.push(n); const k = gx + ',' + gy; (NB.get(k) || NB.set(k, []).get(k)).push(n); return n; };
    const segs = []; // {a, b (nodes), L, D, pipe}
    const gLines = mainLs.length ? mainLs : lineLs;
    gLines.forEach(l => l.features.forEach((f, fi) => { const g = geomOf(f); if (!g || !/LineString/.test(g.type)) return; const p = f.properties || {}; let D = num(pick(p, RE_DIA)); if (D != null && D < 20) D *= 1000; // mm
      const id = String(pick(p, RE_ID) || (l.name + ' #' + (fi + 1))); const parts = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
      parts.forEach(c => { for (let i = 1; i < c.length; i++) { const u = XY(c[i - 1]), v = XY(c[i]); const L = Math.hypot(v[0] - u[0], v[1] - u[1]); if (L < 0.01) continue; const a = nodeAt(u[0], u[1]), b = nodeAt(v[0], v[1]); if (a === b) continue; const s = { a, b, L, D, id, l, f }; segs.push(s); a.adj.push([b, L, s]); b.adj.push([a, L, s]); } }); }));
    if (!segs.length) throw new Error('مفيش خطوط رئيسية في شبكة المياه.');
    // spatial index of segments for snapping points onto the street
    const SB = 40, sIdx = new Map(); segs.forEach((s, i) => { const x0 = Math.min(s.a.x, s.b.x), x1 = Math.max(s.a.x, s.b.x), y0 = Math.min(s.a.y, s.b.y), y1 = Math.max(s.a.y, s.b.y); for (let gx = Math.floor(x0 / SB); gx <= Math.floor(x1 / SB); gx++) for (let gy = Math.floor(y0 / SB); gy <= Math.floor(y1 / SB); gy++) { const k = gx + ',' + gy; (sIdx.get(k) || sIdx.set(k, []).get(k)).push(i); } });
    const snap = (x, y, lim) => { let best = null; const bi = Math.floor(x / SB), bj = Math.floor(y / SB); for (let r = 0; r <= Math.ceil(lim / SB) + 1; r++) { for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; (sIdx.get((bi + a) + ',' + (bj + b)) || []).forEach(i => { const s = segs[i]; const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y; const t = Math.max(0, Math.min(1, ((x - s.a.x) * dx + (y - s.a.y) * dy) / (dx * dx + dy * dy))); const px = s.a.x + t * dx, py = s.a.y + t * dy; const d = Math.hypot(x - px, y - py); if (d <= lim && (!best || d < best.d)) best = { s, t, d, px, py }; }); } if (best && best.d < r * SB) break; } return best; };
    // ---- hydrants
    const hyd = [];
    S.hyd.forEach(l => { const all = !l.features.some(isHydF) || RE_HYD.test(l.name); l.features.forEach((f, fi) => { const g = geomOf(f); if (!g || !/Point/.test(g.type)) return; if (!all && !isHydF(f)) return; const c = g.type === 'Point' ? g.coordinates : g.coordinates[0]; const p = f.properties || {};
      const xy = XY(c); if (hyd.some(h => Math.hypot(h.x - xy[0], h.y - xy[1]) < 1)) return; const sn = snap(xy[0], xy[1], S.leadMax); hyd.push({ id: String(pick(p, RE_ID) || ('H' + (hyd.length + 1))), l, f, ll: c, x: xy[0], y: xy[1], sn, dia: null, pres: null, st: 'ok', iss: [] }); }); });
    if (!hyd.length) throw new Error('ملقتش حنفيات حريق. علّم على طبقة الحنفيات (W_FIREHYDRANT أو نقط نوعها Fire Hydrant).');
    // ---- demand points: house connection ends (laterals that are not hydrant leads), plot centroids, or points along the mains
    const dem = []; let demKind = '';
    if (S.plots.length) { demKind = 'plots'; S.plots.forEach(l => l.features.forEach(f => { const g = geomOf(f); if (!g || !/Polygon/.test(g.type)) return; const ring = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0]; let sx = 0, sy = 0; ring.forEach(c => { const q = XY(c); sx += q[0]; sy += q[1]; }); dem.push({ x: sx / ring.length, y: sy / ring.length, f, l }); })); }
    else if (latLs.length) { demKind = 'houses'; latLs.forEach(l => l.features.forEach(f => { const g = geomOf(f); if (!g || !/LineString/.test(g.type) || isHydF(f)) return; const c = g.type === 'LineString' ? g.coordinates : g.coordinates.flat(); const a = XY(c[0]), b = XY(c[c.length - 1]); const sa = snap(a[0], a[1], 3), sb = snap(b[0], b[1], 3); const far = sa && (!sb || sa.d <= sb.d) ? b : a; if (hyd.some(h => Math.hypot(h.x - far[0], h.y - far[1]) < 3)) return; dem.push({ x: far[0], y: far[1], f, l }); })); }
    if (!dem.length) { demKind = 'street'; segs.forEach(s => { const n = Math.max(1, Math.round(s.L / 20)); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; dem.push({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t }); } }); }
    dem.forEach(d => { d.sn = snap(d.x, d.y, S.frontMax); d.by = []; });
    // ---- network distance from each hydrant (Dijkstra along the streets)
    const dijkstra = (src, limit) => { const dist = new Float64Array(nodes.length).fill(Infinity), prev = new Int32Array(nodes.length).fill(-1); const heap = [];
      const push = (d, n) => { heap.push([d, n]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
      src.forEach(([n, d]) => { if (d < dist[n.i]) { dist[n.i] = d; push(d, n); } });
      while (heap.length) { const [d, n] = pop(); if (d > dist[n.i] || d > limit) continue; n.adj.forEach(([m, L]) => { const nd = d + L; if (nd < dist[m.i]) { dist[m.i] = nd; prev[m.i] = n.i; push(nd, m); } }); } return { dist, prev }; };
    const along = (D, sn) => { const s = sn.s; return Math.min(D.dist[s.a.i] + s.L * sn.t, D.dist[s.b.i] + s.L * (1 - sn.t)); };
    hyd.forEach(h => { if (!h.sn) { h.st = 'bad'; h.iss.push('بعيد عن أي خط مياه (أكتر من ' + S.leadMax + ' م) — مش متوصل'); return; } const s = h.sn.s; h.dia = s.D; h.D = dijkstra([[s.a, s.L * h.sn.t], [s.b, s.L * (1 - h.sn.t)]], S.R + S.frontMax + 50); });
    // ---- can each hydrant deliver? main size + residual pressure with the fire flow drawn (water network solver)
    let solved = 0, solveErr = '';
    if (S.hydraulic) { const W0 = Object.assign({}, H.cfgW(), { demand: S.demand, peak: 1, srcP: S.srcP }); if (S.srcLL) W0.srcLL = S.srcLL;
      hyd.forEach(h => { if (!h.sn) return; try { const W = Object.assign({}, W0, { extra: [{ ll: LL(h.sn.px, h.sn.py), q: S.fireQ / 1000 }] }); const r = H.water(lineLs, W); if (!r || !W.extra[0].node) return; const nd = W.extra[0].node; if (nd.pr != null) { h.pres = nd.pr / 10.197; solved++; } } catch (e) { solveErr = e.message || String(e); } }); }
    hyd.forEach(h => { if (h.st === 'bad') return; if (h.dia != null && h.dia < S.minD) { h.st = 'weak'; h.iss.push('على خط قطره ' + fmt(h.dia, 0) + ' مم — أقل من ' + S.minD + ' مم، مش هيدي تصرف حريق كفاية'); }
      if (h.pres != null) { if (h.pres < 0) { h.st = 'bad'; h.iss.push('الضغط بيوصل صفر وقت الحريق (' + fmt(h.pres, 2) + ' بار) — الحنفية مش هتشتغل'); } else if (h.pres < S.pmin) { h.st = h.st === 'bad' ? 'bad' : 'weak'; h.iss.push('الضغط المتبقي وقت الحريق ' + fmt(h.pres, 2) + ' بار — أقل من ' + S.pmin + ' بار'); } } });
    // ---- coverage of every house / plot
    dem.forEach(d => { hyd.forEach(h => { if (h.st === 'bad') return; let dd;
        if (S.mode === 'circle') dd = Math.hypot(h.x - d.x, h.y - d.y); else { if (!d.sn || !h.D) return; dd = along(h.D, d.sn) + d.sn.d + h.sn.d; }
        if (dd <= S.R) d.by.push([h, dd]); }); d.by.sort((a, b) => a[1] - b[1]); d.st = !d.by.length ? 'none' : d.by.some(([h]) => h.st === 'ok') ? 'ok' : 'weak'; });
    hyd.forEach(h => { h.cover = dem.filter(d => d.by.some(b => b[0] === h)).length; h.only = dem.filter(d => d.by.length === 1 && d.by[0][0] === h).length; });
    // ---- spacing between neighbouring hydrants (along the street)
    const spacing = []; hyd.forEach((h, i) => { if (!h.D) return; let best = null; hyd.forEach((g, j) => { if (i === j || !g.sn) return; const d = along(h.D, g.sn) + g.sn.d + h.sn.d; if (isFinite(d) && (!best || d < best.d)) best = { g, d }; }); h.nn = best; });
    hyd.forEach(h => { if (h.nn && h.nn.d < S.minSp && !spacing.some(q => q.a === h.nn.g && q.b === h)) spacing.push({ kind: 'close', a: h, b: h.nn.g, d: h.nn.d }); });
    // ---- gaps: clusters of uncovered points → suggested new hydrant on the nearest main
    const un = dem.filter(d => d.st === 'none'); const gaps = [];
    // candidates every ~25 m on the mains (big enough mains first); greedy: take the spot that covers most uncovered houses, repeat
    const cand = []; const bigOK = segs.some(s => s.D == null || s.D >= S.minD); segs.forEach(s => { if (bigOK && s.D != null && s.D < S.minD) return; const n = Math.max(1, Math.round(s.L / 25)); for (let k = 0; k <= n; k++) { const t = k / n; cand.push({ s, t, x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t }); } });
    const left = new Set(un.filter(d => d.sn || S.mode === 'circle')); const sugg = [];
    const covers = c => { const out = []; if (S.mode === 'circle') { left.forEach(d => { if (Math.hypot(d.x - c.x, d.y - c.y) <= S.R) out.push(d); }); return out; } if (!c.D) c.D = dijkstra([[c.s.a, c.s.L * c.t], [c.s.b, c.s.L * (1 - c.t)]], S.R + 10); left.forEach(d => { const dd = along(c.D, d.sn) + d.sn.d; if (dd <= S.R) out.push(d); }); return out; };
    const near = cand.filter(c => un.some(d => Math.hypot(d.x - c.x, d.y - c.y) < S.R + S.frontMax));
    for (let it = 0; it < 40 && left.size >= S.minGap; it++) { let best = null; near.forEach(c => { const cv = covers(c); if (!best || cv.length > best.cv.length) best = { c, cv }; }); if (!best || best.cv.length < S.minGap) break;
      best.cv.forEach(d => left.delete(d)); const c = best.c; sugg.push({ n: best.cv.length, pts: best.cv, x: c.x, y: c.y, ll: LL(c.x, c.y), dia: c.s.D, onMain: c.s.id }); gaps.push(best.cv); }
    const coverAfter = un.length - left.size;
    const cnt = { ok: dem.filter(d => d.st === 'ok').length, weak: dem.filter(d => d.st === 'weak').length, none: un.length };
    return { hyd, dem, demKind, segs, nodes, spacing, gaps, sugg, coverAfter, cnt, S, LL, XY, snap, dijkstra, along, solved, solveErr, ms: Math.round(performance.now() - t0) };
  }

  /* ---------- map drawing ---------- */
  let R = null, cvs = null, fireSim = null, raf = null, clickOn = false;
  const map = () => GV.map;
  function overlay() { if (cvs) return cvs; cvs = document.createElement('canvas'); cvs.className = 'fire-cv'; map().getContainer().appendChild(cvs);
    const size = () => { const s = map().getSize(), d = window.devicePixelRatio || 1; cvs.width = s.x * d; cvs.height = s.y * d; cvs.style.width = s.x + 'px'; cvs.style.height = s.y + 'px'; draw(); };
    size(); map().on('resize', size); map().on('move zoom', () => { if (!raf) draw(); }); return cvs; }
  const COL = { ok: '#22c55e', weak: '#f59e0b', bad: '#ef4444', none: '#ef4444' };
  function draw() { if (!cvs) return; const g = cvs.getContext('2d'), d = window.devicePixelRatio || 1; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, cvs.width, cvs.height); if (!R) return;
    const pt = (x, y) => { const ll = R.LL(x, y); return map().latLngToContainerPoint([ll[1], ll[0]]); }; const a0 = pt(0, 0), a1 = pt(100, 0); const ppm = Math.hypot(a1.x - a0.x, a1.y - a0.y) / 100; const z = map().getZoom();
    // coverage zones
    g.save(); g.globalAlpha = 0.22; g.lineCap = 'round'; g.lineJoin = 'round';
    R.hyd.forEach(h => { if (h.st === 'bad') return; g.fillStyle = g.strokeStyle = COL[h.st];
      if (R.S.mode === 'circle') { const c = pt(h.x, h.y); g.beginPath(); g.arc(c.x, c.y, R.S.R * ppm, 0, 6.3); g.fill(); }
      else if (h.D) { g.lineWidth = Math.max(2, 2 * R.S.frontMax * ppm); g.beginPath(); R.segs.forEach(s => { const da = h.D.dist[s.a.i], db = h.D.dist[s.b.i]; const lim = R.S.R - h.sn.d; if (da > lim && db > lim) return; // the part of the street inside the reach
          const ta = da <= lim ? Math.min(1, (lim - da) / s.L) : 0, tb = db <= lim ? Math.min(1, (lim - db) / s.L) : 0; if (ta + tb >= 1) { const p = pt(s.a.x, s.a.y), q = pt(s.b.x, s.b.y); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); } else { if (ta > 0) { const p = pt(s.a.x, s.a.y), q = pt(s.a.x + (s.b.x - s.a.x) * ta, s.a.y + (s.b.y - s.a.y) * ta); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); } if (tb > 0) { const p = pt(s.b.x, s.b.y), q = pt(s.b.x + (s.a.x - s.b.x) * tb, s.b.y + (s.a.y - s.b.y) * tb); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); } } });
        if (h.sn) { const p = pt(h.x, h.y), q = pt(h.sn.px, h.sn.py); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); } g.stroke(); } });
    g.restore();
    // houses / plots
    const rr = Math.max(1.6, Math.min(4, ppm * 2.5)); R.dem.forEach(dd => { if (dd.st === 'ok' && z < 16) return; const p = pt(dd.x, dd.y); g.fillStyle = dd.st === 'ok' ? 'rgba(34,197,94,.8)' : dd.st === 'weak' ? '#f59e0b' : '#ef4444'; g.beginPath(); g.arc(p.x, p.y, dd.st === 'none' ? rr + 1 : rr, 0, 6.3); g.fill(); });
    // spacing problems
    g.setLineDash([6, 5]); g.lineWidth = 2; R.spacing.forEach(s2 => { const p = pt(s2.a.x, s2.a.y), q = pt(s2.b.x, s2.b.y); g.strokeStyle = '#a78bfa'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }); g.setLineDash([]);
    // suggested hydrants
    const tt = performance.now() / 500; R.sugg.forEach((sg, i) => { const p = pt(sg.x, sg.y); const r0 = 9 + 3 * Math.sin(tt + i); g.strokeStyle = '#38bdf8'; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, r0, 0, 6.3); g.stroke(); g.fillStyle = '#0c4a6e'; g.beginPath(); g.arc(p.x, p.y, 7, 0, 6.3); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+', p.x, p.y + 0.5); if (z >= 15) { g.direction = 'rtl'; g.font = 'bold 11px sans-serif'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.8)'; const t = 'حنفية مقترحة ' + (i + 1); g.strokeText(t, p.x, p.y - 17); g.fillStyle = '#bae6fd'; g.fillText(t, p.x, p.y - 17); g.direction = 'ltr'; } });
    // hydrants
    R.hyd.forEach(h => { const p = pt(h.x, h.y); g.fillStyle = COL[h.st]; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(p.x, p.y - 9); g.lineTo(p.x + 7, p.y + 5); g.lineTo(p.x - 7, p.y + 5); g.closePath(); g.fill(); g.stroke();
      if (z >= 17) { g.direction = 'rtl'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.8)'; g.direction = 'ltr'; g.strokeText(h.id, p.x, p.y + 17); g.fillStyle = '#fff'; g.fillText(h.id, p.x, p.y + 17); if (h.pres != null) { g.direction = 'rtl'; const t2 = fmt(h.pres, 1) + ' بار'; g.strokeText(t2, p.x, p.y + 30); g.fillStyle = h.pres < R.S.pmin ? '#fca5a5' : '#bbf7d0'; g.fillText(t2, p.x, p.y + 30); } g.direction = 'ltr'; } });
    // fire test
    if (fireSim) { const F = fireSim; const k = Math.min(1, (performance.now() - F.t) / 1400); const p0 = pt(F.x, F.y);
      if (F.path && F.path.length > 1) { const L = F.path.length - 1, upto = k * L; g.strokeStyle = F.ok ? '#38bdf8' : '#f59e0b'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i <= Math.floor(upto); i++) { const q = pt(F.path[i][0], F.path[i][1]); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); } if (upto < L) { const i = Math.floor(upto), f0 = upto - i; const a = F.path[i], b = F.path[i + 1]; const q = pt(a[0] + (b[0] - a[0]) * f0, a[1] + (b[1] - a[1]) * f0); g.lineTo(q.x, q.y); } g.stroke(); }
      const fl = 14 + 4 * Math.sin(performance.now() / 90); g.font = fl + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🔥', p0.x, p0.y); }
  }
  const loop = () => { draw(); raf = (R && (R.sugg.length || fireSim)) ? requestAnimationFrame(loop) : null; };
  function startLoop() { if (!raf) raf = requestAnimationFrame(loop); }
  function clearAll() { R = null; fireSim = null; if (raf) cancelAnimationFrame(raf); raf = null; draw(); const lg = $('#fireLeg'); if (lg) lg.remove(); setClick(false); }
  function legend() { let lg = $('#fireLeg'); if (lg) lg.remove(); lg = el('div', 'hy-leg'); lg.id = 'fireLeg';
    lg.innerHTML = '<b>🧯 تغطية حنفيات الحريق</b><span><i style="background:#22c55e"></i>حنفية شغالة كويس ومنطقتها</span><span><i style="background:#f59e0b"></i>حنفية ضعيفة (قطر صغير / ضغط قليل)</span><span><i style="background:#ef4444"></i>حنفية مش شغالة · بيت/قطعة مش متغطية</span><span><i style="background:#38bdf8;border-radius:50%"></i>مكان مقترح لحنفية جديدة</span><span><i style="background:#a78bfa"></i>حنفيتين قريبين من بعض أوي</span>';
    const x = el('button', 'icon-btn small', '✕'); x.onclick = clearAll; lg.appendChild(x); document.body.appendChild(lg); }
  // click on the map: a fire here — which hydrant reaches it, along which street, with what pressure
  function fireAt(e) { if (!R || !clickOn) return; const q = R.XY([e.latlng.lng, e.latlng.lat]); const sn = R.snap(q[0], q[1], 250); if (!sn) { GV.toast('المكان ده بعيد عن الشوارع اللي فيها شبكة'); return; }
    let best = null; R.hyd.forEach(h => { if (h.st === 'bad' || !h.sn) return; let d; if (R.S.mode === 'circle') d = Math.hypot(h.x - q[0], h.y - q[1]); else { const D = R.dijkstra([[h.sn.s.a, h.sn.s.L * h.sn.t], [h.sn.s.b, h.sn.s.L * (1 - h.sn.t)]], 5000); d = R.along(D, sn) + sn.d + h.sn.d; h._D5 = D; } if (isFinite(d) && (!best || d - (h.st === 'ok' ? 0 : 30) < best.d - (best.h.st === 'ok' ? 0 : 30))) best = { h, d }; });
    if (!best) return GV.toast('مفيش حنفية شغالة توصل للمكان ده');
    const h = best.h; let path = [[h.x, h.y], [h.sn.px, h.sn.py]];
    if (R.S.mode !== 'circle' && h._D5) { const D = h._D5; const s = sn.s; const endA = D.dist[s.a.i] + s.L * sn.t <= D.dist[s.b.i] + s.L * (1 - sn.t) ? s.a : s.b; const chain = []; let n = endA.i; while (n >= 0 && chain.length < 5000) { chain.push(R.nodes[n]); n = D.prev[n]; } chain.reverse(); chain.forEach(nd => path.push([nd.x, nd.y])); path.push([sn.px, sn.py]); }
    path.push([q[0], q[1]]); const ok = best.d <= R.S.R && h.st === 'ok';
    fireSim = { x: q[0], y: q[1], path, ok, t: performance.now() }; startLoop();
    const msg = (ok ? '✅ ' : best.d <= R.S.R ? '⚠️ ' : '❌ ') + 'أقرب حنفية: ' + h.id + ' على بعد ' + fmt(best.d, 0) + ' م' + (R.S.mode === 'circle' ? '' : ' على الشارع') + (h.pres != null ? ' · ضغطها وقت الحريق ' + fmt(h.pres, 2) + ' بار' : '') + (h.dia ? ' · على خط ' + fmt(h.dia, 0) + ' مم' : '') + (best.d > R.S.R ? ' — أبعد من مدى الخرطوم (' + R.S.R + ' م)، المكان ده مش متغطي' : h.st !== 'ok' ? ' — الحنفية ضعيفة: ' + h.iss.join(' · ') : ' — متغطي كويس');
    L.popup({ maxWidth: 320 }).setLatLng(e.latlng).setContent('<div dir="rtl" style="line-height:1.7">🔥 <b>حريق هنا</b><br>' + esc(msg) + '</div>').openOn(map()); }
  // while "try a fire" is on, the click is ours (the app's own identify/select won't eat it)
  const capClick = ev => { if (!clickOn || ev.button !== 0) return; if (ev.target.closest && ev.target.closest('.leaflet-control,.leaflet-popup,.hy-leg,button,.sheet')) return; ev.stopPropagation(); ev.preventDefault(); fireAt({ latlng: map().mouseEventToLatLng(ev) }); };
  let capOn = false;
  function setClick(on) { clickOn = on; if (on && !capOn) { map().getContainer().addEventListener('click', capClick, true); capOn = true; } else if (!on && capOn) { map().getContainer().removeEventListener('click', capClick, true); capOn = false; } const b = $('#fireClick'); if (b) { b.classList.toggle('on', on); b.textContent = on ? '🔥 دوس على الخريطة في أي مكان… (دوس هنا للإلغاء)' : '🔥 جرّب حريق في أي مكان'; } map().getContainer().style.cursor = on ? 'crosshair' : ''; }

  /* ---------- panel ---------- */
  const sh = el('div', 'sheet panel right'); sh.id = 'fireSheet';
  sh.innerHTML = '<div class="grab"></div><div class="sh-head"><h2>🧯 تغطية حنفيات الحريق</h2><button class="icon-btn" data-close>✕</button></div><div class="sh-body" id="fireBody"></div>';
  document.body.appendChild(sh); sh.querySelector('[data-close]').onclick = () => sh.classList.remove('open');
  const DEF = { R: 90, mode: 'street', frontMax: 35, leadMax: 30, minD: 150, fireQ: 16.7, pmin: 1.4, srcP: 4, demand: 20, minSp: 30, minGap: 3, hydraulic: true };
  const cfg = () => { try { return Object.assign({}, DEF, JSON.parse(GV.store.get('gv_fire') || '{}')); } catch (e) { return Object.assign({}, DEF); } };
  const saveCfg = S => { const u = {}; Object.keys(DEF).forEach(k => { if (S[k] !== DEF[k]) u[k] = S[k]; }); GV.store.set('gv_fire', JSON.stringify(u)); };
  const PK = { hyd: null, mains: null, plots: null };
  function render() {
    const b = $('#fireBody'); b.textContent = ''; const S = cfg(); const det = detect(); const ls = allLayers();
    ['hyd', 'mains', 'plots'].forEach(k => { if (PK[k]) PK[k] = PK[k].filter(l => ls.indexOf(l) >= 0); if (!PK[k] || (!PK[k].length && det[k].length)) PK[k] = det[k].slice(); });
    b.appendChild(el('div', 'muted small', 'كل حنفية بتغطي البيوت اللي الخرطوم يوصلها منها ماشي على الشارع. البرنامج بيشوف كل حنفية تقدر تدي مية فعلًا وقت الحريق ولا لأ (قطر الخط والضغط المتبقي وهي شغالة)، وبيطلّع الأماكن اللي مفيهاش حنفية أو الحنفية اللي عندها ضعيفة، ويقترح أماكن لحنفيات جديدة.'));
    const step = t => { const d = el('details', 'step'); d.open = true; d.appendChild(el('summary', null, t)); b.appendChild(d); return d; };
    const pickList = (title, key, hint, filt) => { const d = step(title); const box = el('div', 'cklist fire-ck'); const rows = ls.filter(filt).sort((a, c) => (PK[key].indexOf(c) >= 0) - (PK[key].indexOf(a) >= 0));
      if (!rows.length) box.appendChild(el('div', 'muted small', 'مفيش طبقات مناسبة مفتوحة.')); rows.slice(0, 60).forEach(l => { const lab = el('label', 'ck'); const c = el('input'); c.type = 'checkbox'; c.checked = PK[key].indexOf(l) >= 0; c.onchange = () => { if (c.checked) PK[key].push(l); else PK[key] = PK[key].filter(x => x !== l); };
        lab.append(c, el('span', null, l.name), el('small', 'muted', ' · ' + l.features.length.toLocaleString('en'))); box.appendChild(lab); }); d.appendChild(box); if (hint) d.appendChild(el('div', 'muted small', hint)); };
    pickList('1 · حنفيات الحريق (' + PK.hyd.length + ')', 'hyd', 'طبقة الحنفيات (W_FIREHYDRANT) أو أي طبقة نقط فيها نوع Fire Hydrant.', l => /Point/.test(gtype(l)));
    pickList('2 · شبكة المياه (' + PK.mains.length + ')', 'mains', 'الخطوط الرئيسية هي الشوارع اللي الخرطوم بيمشي عليها، والتوصيلات المنزلية بتحدد مكان كل بيت.', l => /LineString/.test(gtype(l)));
    pickList('3 · القطع / المباني (اختياري)', 'plots', 'لو فاتح طبقة القطع أو المباني، بيتقاس على كل قطعة. من غيرها بيتقاس على كل توصيلة منزلية (بيت).', l => /Polygon/.test(gtype(l)));
    const s4 = step('4 · المعايير'); const gr = el('div', 'hy-grid');
    const inp = (lab, k, why, st) => { const r = el('label', 'hy-f'); const i = el('input'); i.type = 'number'; i.step = st || 'any'; i.value = S[k]; i.onchange = () => { S[k] = +i.value; saveCfg(S); }; r.append(el('span', null, lab), i); if (why) r.appendChild(el('small', 'muted', why)); gr.appendChild(r); };
    { const r = el('label', 'hy-f'); const s2 = el('select'); [['street', 'على الشارع (الخرطوم ماشي مع الشارع)'], ['circle', 'دايرة (مسافة مباشرة)']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; s2.appendChild(o); }); s2.value = S.mode; s2.onchange = () => { S.mode = s2.value; saveCfg(S); }; r.append(el('span', null, 'طريقة قياس المدى'), s2, el('small', 'muted', 'على الشارع أدق: الخرطوم مبيعديش من فوق البيوت')); gr.appendChild(r); }
    inp('مدى الخرطوم (م)', 'R', 'أبعد مسافة من الحنفية لأي بيت — عادة 90–120 م حسب اشتراطات الدفاع المدني/الكود');
    inp('عرض البيوت على الشارع (م)', 'frontMax', 'البيت بيتحسب متغطي لو على بعد كده من الشارع اللي فيه الخط');
    inp('أقل قطر خط للحنفية (مم)', 'minD', 'الحنفية على خط أصغر من كده مش هتدي تصرف حريق (عادة 150 مم)');
    inp('تصرف الحريق (لتر/ث)', 'fireQ', '1000 لتر/دقيقة ≈ 16.7 لتر/ث — الحنفية بتسحبه وإحنا بنحسب الضغط');
    inp('أقل ضغط متبقي (بار)', 'pmin', 'الضغط في الحنفية وهي شغالة — NFPA بتطلب 1.4 بار (20 psi)');
    inp('ضغط المصدر (بار)', 'srcP', 'ضغط الشبكة عند نقطة التغذية'); inp('استهلاك الشبكة العادي (لتر/ث)', 'demand', 'الاستهلاك اللي شغال وقت الحريق');
    inp('أقل مسافة بين حنفيتين (م)', 'minSp', 'أقرب من كده يبقى تكرار'); inp('أقل عدد بيوت لاقتراح حنفية', 'minGap', 'فجوة أصغر من كده مش بنقترح لها حنفية');
    { const r = el('label', 'hy-f'); const c = el('input'); c.type = 'checkbox'; c.checked = S.hydraulic; c.onchange = () => { S.hydraulic = c.checked; saveCfg(S); }; r.append(el('span', null, 'احسب الضغط وقت الحريق لكل حنفية (هيدروليك)'), c); gr.appendChild(r); }
    s4.appendChild(gr);
    const go = el('button', 'open-btn', '▶ حلّل التغطية'); b.appendChild(go); const out = el('div'); b.appendChild(out);
    go.onclick = () => { $('#busy').classList.add('show'); $('#busyText').textContent = 'بحسب تغطية الحنفيات…';
      setTimeout(() => { try { R = analyse(Object.assign({}, S, { hyd: PK.hyd, mains: PK.mains, plots: PK.plots })); GV.fireLast = R; overlay(); legend(); draw(); startLoop(); results(out); }
        catch (e) { GV.showMsg('التحليل موقف:\n' + (e.message || e)); } finally { $('#busy').classList.remove('show'); } }, 30); };
    if (R) results(out);
    GV.openSheet('#fireSheet');
  }
  function results(out) {
    out.textContent = ''; const r = R, S = r.S, n = r.dem.length || 1; const pc = v => fmt(100 * v / n, 0) + '%';
    const W = { houses: 'بيت', plots: 'قطعة', street: 'نقطة على الشارع' }[r.demKind];
    const hOk = r.hyd.filter(h => h.st === 'ok').length, hW = r.hyd.filter(h => h.st === 'weak').length, hB = r.hyd.filter(h => h.st === 'bad').length;
    const cards = el('div', 'hy-cards'); const card = (t, v, cl) => { const d = el('div', 'hy-card ' + (cl || '')); d.append(el('b', null, v), el('small', null, t)); cards.appendChild(d); };
    card(W + ' متغطي كويس', pc(r.cnt.ok), 'ok'); card('متغطي بحنفية ضعيفة بس', pc(r.cnt.weak), r.cnt.weak ? 'warn' : ''); card(W + ' مش متغطي', pc(r.cnt.none), r.cnt.none ? 'err' : 'ok'); card('حنفيات شغالة', hOk + ' / ' + r.hyd.length, hB || hW ? 'warn' : 'ok'); card('حنفيات مقترحة', r.sugg.length, r.sugg.length ? 'err' : 'ok');
    out.appendChild(cards);
    // verdict
    const sc = (r.cnt.ok + 0.5 * r.cnt.weak) / n; const verdict = sc >= 0.95 && !hB ? ['ok', '✅ التوزيع منطقي: تقريبًا كل ' + W + ' عليه حنفية شغالة في المدى.'] : sc >= 0.8 ? ['warn', '⚠️ التوزيع مقبول بس فيه فجوات أو حنفيات ضعيفة محتاجة معالجة.'] : ['err', '⛔ التوزيع فيه مشكلة: جزء كبير من ' + (W === 'بيت' ? 'البيوت' : 'المنطقة') + ' من غير تغطية حنفية شغالة.'];
    const vb = el('div', 'note ' + verdict[0]); vb.style.fontWeight = '700'; vb.textContent = verdict[1]; out.appendChild(vb);
    const nv = el('div', 'hy-story'); nv.appendChild(el('b', 'sty-h', '📖 القراية'));
    const row = (h, t) => { const d = el('div', 'hy-st'); d.append(el('b', null, h), el('span', null, t)); nv.appendChild(d); };
    row('🧯 الحنفيات', r.hyd.length + ' حنفية: ' + hOk + ' شغالة كويس' + (hW ? ' · ' + hW + ' ضعيفة' : '') + (hB ? ' · ' + hB + ' مش شغالة' : '') + '.' + (S.hydraulic ? (r.solved ? ' الضغط وقت الحريق اتحسب لـ ' + r.solved + ' حنفية وهي بتسحب ' + fmt(S.fireQ, 1) + ' لتر/ث.' : ' الضغط مااتحسبش' + (r.solveErr ? ' (' + r.solveErr + ')' : '') + '.') : ''));
    row('📏 المدى', 'كل حنفية بتغطي لحد ' + S.R + ' م ' + (S.mode === 'circle' ? 'في دايرة' : 'ماشي على الشارع') + ' — والمناطق الملونة على الخريطة هي اللي بتوصلها.');
    row('🏠 التغطية', fmt(r.cnt.ok, 0) + ' ' + W + ' متغطي بحنفية شغالة' + (r.cnt.weak ? '، ' + fmt(r.cnt.weak, 0) + ' متغطي بحنفية ضعيفة بس' : '') + (r.cnt.none ? '، و' + fmt(r.cnt.none, 0) + ' ' + W + ' مفيش حنفية توصله (النقط الحمرا).' : '.'));
    const lonely = r.hyd.filter(h => h.only >= 10); if (lonely.length) row('🎯 حنفيات مهمة', lonely.length + ' حنفية هي الوحيدة اللي مغطية 10 ' + W + ' أو أكتر — لو واحدة منهم عطلت المنطقة دي تبقى من غير حماية.');
    if (r.spacing.length) row('↔ التكرار', r.spacing.length + ' حنفية قريبة من حنفية تانية أقل من ' + S.minSp + ' م — ممكن يكون تكرار.');
    row('➕ المقترح', r.sugg.length ? 'بـ ' + r.sugg.length + ' حنفية جديدة بس (في الأماكن الزرقا) التغطية توصل ' + fmt(100 * (r.cnt.ok + r.coverAfter) / n, 0) + '%. كل واحدة متحطة في المكان اللي بيغطي أكبر عدد ' + (W === 'بيت' ? 'بيوت' : W) + ' مش متغطية، على خط قطره ' + S.minD + ' مم أو أكبر.' : 'مفيش فجوات تستاهل حنفية جديدة.');
    out.appendChild(nv);
    const ctl = el('div', 'mp-btns'); const fb = el('button', 'chip done'); fb.id = 'fireClick'; fb.onclick = () => { setClick(!clickOn); if (clickOn) sh.classList.remove('open'); }; ctl.appendChild(fb); setClick(clickOn);
    const xl = el('button', 'chip', '⬇️ النتايج Excel'); xl.onclick = async () => { const sheets = [
        { name: 'الحنفيات', rows: [['الحنفية', 'Lon', 'Lat', 'الحالة', 'قطر الخط مم', 'الضغط وقت الحريق بار', 'بيوت بيغطيها', 'هي الوحيدة لـ', 'أقرب حنفية م', 'الملاحظات']].concat(r.hyd.map(h => [h.id, +h.ll[0].toFixed(7), +h.ll[1].toFixed(7), { ok: 'شغالة', weak: 'ضعيفة', bad: 'مش شغالة' }[h.st], h.dia || '', h.pres == null ? '' : +h.pres.toFixed(2), h.cover || 0, h.only || 0, h.nn ? Math.round(h.nn.d) : '', h.iss.join(' · ')])) },
        { name: 'الحنفيات المقترحة', rows: [['#', 'Lon', 'Lat', 'بيغطي', 'على الخط', 'قطره مم']].concat(r.sugg.map((s2, i) => [i + 1, +s2.ll[0].toFixed(7), +s2.ll[1].toFixed(7), s2.n, s2.onMain || '', s2.dia || ''])) },
        { name: 'المعايير', rows: [['المعيار', 'القيمة'], ['المدى م', S.R], ['الطريقة', S.mode === 'circle' ? 'دايرة' : 'على الشارع'], ['أقل قطر مم', S.minD], ['تصرف الحريق ل/ث', S.fireQ], ['أقل ضغط بار', S.pmin], ['ضغط المصدر بار', S.srcP]] }];
      await GV.saveFile('تغطية_حنفيات_الحريق_' + new Date().toISOString().slice(0, 10) + '.xlsx', await GV.xlsx(sheets)); };
    const cl = el('button', 'chip', '✕ امسح من الخريطة'); cl.onclick = () => { clearAll(); out.textContent = ''; }; ctl.append(xl, cl); out.appendChild(ctl);
    const lst = (title, items, mk) => { if (!items.length) return; out.appendChild(el('b', 'sty-h', title)); const box = el('div', 'hy-list'); items.slice(0, 150).forEach((it, i) => box.appendChild(mk(it, i))); out.appendChild(box); };
    const go = (x, y, z) => { const ll = r.LL(x, y); sh.classList.remove('open'); map().setView([ll[1], ll[0]], z || 18); };
    lst('➕ أماكن مقترحة لحنفيات جديدة (' + r.sugg.length + ')', r.sugg, (s2, i) => { const x = el('button', 'hy-row err'); x.style.borderInlineStartColor = '#38bdf8'; x.innerHTML = '<b>حنفية مقترحة ' + (i + 1) + '</b><small>هتغطي ' + s2.n + ' ' + W + ' مش متغطي' + (s2.dia ? ' · على خط ' + fmt(s2.dia, 0) + ' مم' + (s2.dia < S.minD ? ' ⚠️ الخط صغير — محتاج تكبير أو توصيلة من خط أكبر' : '') : '') + '</small>'; x.onclick = () => go(s2.x, s2.y, 18); return x; });
    lst('⚠️ حنفيات ضعيفة أو مش شغالة (' + (hW + hB) + ')', r.hyd.filter(h => h.st !== 'ok'), h => { const x = el('button', 'hy-row ' + (h.st === 'bad' ? 'err' : 'warn')); x.innerHTML = '<b>' + esc(h.id) + '</b><small>' + esc(h.iss.join(' · ')) + '</small>'; x.onclick = () => go(h.x, h.y, 19); return x; });
    lst('↔ حنفيات قريبة أوي من بعض (' + r.spacing.length + ')', r.spacing, s2 => { const x = el('button', 'hy-row'); x.style.borderInlineStartColor = '#a78bfa'; x.innerHTML = '<b>' + esc(s2.a.id) + ' ↔ ' + esc(s2.b.id) + '</b><small>' + fmt(s2.d, 0) + ' م بس بينهم</small>'; x.onclick = () => go(s2.a.x, s2.a.y, 19); return x; });
    lst('🧯 كل الحنفيات', r.hyd.slice().sort((a, c) => c.cover - a.cover), h => { const x = el('button', 'hy-row' + (h.st === 'ok' ? '' : h.st === 'bad' ? ' err' : ' warn')); if (h.st === 'ok') x.style.borderInlineStartColor = '#22c55e'; x.innerHTML = '<b>' + esc(h.id) + '</b><small>بتغطي ' + (h.cover || 0) + ' ' + W + (h.only ? ' (هي الوحيدة لـ ' + h.only + ')' : '') + (h.pres != null ? ' · ' + fmt(h.pres, 2) + ' بار وقت الحريق' : '') + (h.dia ? ' · خط ' + fmt(h.dia, 0) + ' مم' : '') + '</small>'; x.onclick = () => go(h.x, h.y, 19); return x; });
    out.appendChild(el('div', 'note', 'المعايير قابلة للتعديل فوق حسب اشتراطات المشروع/الدفاع المدني. القياس بيعتبر الخطوط الرئيسية هي الشوارع. ' + (r.demKind === 'street' ? '⚠️ مفيش توصيلات منزلية ولا قطع، فاتقاس على نقط كل 20 م على الشارع. ' : '') + 'اتحسب في ' + r.ms + ' ms.'));
  }
  // for the 3D view / film: find hydrants among given layers, run the analysis with the saved settings
  GV.fireDetect = ls => detect(ls);
  GV.fireAuto = ls => { const d = detect(ls); if (!d.hyd.length || !d.mains.length) return null; const S = cfg(); const r = analyse(Object.assign({}, S, { hyd: d.hyd, mains: d.mains, plots: d.plots })); GV.fireLast = r; return r; };
  GV.openFire = render; GV._fire = { fireAt, st: () => ({ clickOn, has: !!R }) };
  const bt = el('button', 'tool'); bt.innerHTML = '<span>🧯</span><b>تغطية حنفيات الحريق</b><small>المناطق اللي كل حنفية بتغطيها · الضغط وقت الحريق · الفجوات والمقترح</small>'; bt.onclick = () => GV.openFire();
  { const t = [...document.querySelectorAll('#toolsSheet .tool b')].find(b => b.textContent === 'المشروع وفحص التعارضات'); if (t) t.parentNode.parentNode.insertBefore(bt, t.parentNode); }
  const css = document.createElement('style'); css.textContent = '.fire-cv{position:absolute;inset:0;z-index:451;pointer-events:none}.fire-ck{max-height:170px;overflow:auto}#fireLeg i{display:inline-block;width:14px;height:10px;border-radius:3px;margin-inline-end:4px;vertical-align:middle}.note.ok{border-color:#22c55e}.note.warn{border-color:#f59e0b}.note.err{border-color:#ef4444}#fireClick.on{background:#7f1d1d;color:#fff}';
  document.head.appendChild(css);
})();
