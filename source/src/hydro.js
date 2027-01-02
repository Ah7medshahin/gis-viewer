/* 💧 Hydraulic analysis — like SewerCAD / WaterCAD, from the GIS data itself.
   Sewer (gravity): network topology from the line ends, flow direction from the inverts, loads accumulated downstream,
   peak factor (Harmon), full-pipe capacity (Manning), partial flow depth d/D and actual velocity, checks.
   Water (pressure): steady-state solution by the Global Gradient Algorithm (Todini–Pilati, the method EPANET uses) with
   Hazen-Williams headloss; node pressures, velocities, headloss per km, checks. */
(function () {
  'use strict';
  const GV = window.GV; const { $, el } = GV;
  const num = v => { if (v == null || v === '') return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
  const pickF = (p, re) => { const k = Object.keys(p || {}).find(x => re.test(x)); return k ? num(p[k]) : null; };
  const pickS = (p, re) => { const k = Object.keys(p || {}).find(x => re.test(x)); return k ? p[k] : null; };
  const RE = { si: /^(start_?pipe_?elevation|startpipeelevation|us_?(pipe_?)?il|us_?inv(ert)?(_?level)?|start_?inv(ert)?(_?level)?|start_?il|upstream_?invert)$/i, ei: /^(end_?pipe_?elevation|endpipeelevation|ds_?(pipe_?)?il|ds_?inv(ert)?(_?level)?|end_?inv(ert)?(_?level)?|end_?il|downstream_?invert)$/i,
    sg: /^(start_?pipe_?ground_?elevation|startpipegroundelevation|us_?gl|start_?gl|us_?ground(_?level)?)$/i, eg: /^(end_?pipe_?ground_?elevation|endpipegroundelevation|ds_?gl|end_?gl|ds_?ground(_?level)?)$/i,
    dia: /^(diameter|dia|nominal_?dia(meter)?|size|pipe_?size|قطر)$/i, len: /^(length|len|shape_?length|pipe_?length|الطول)$/i, mat: /^(material|mat|pipe_?material|خامة)$/i, id: /^(facilityid|facility_?id|asset_?id|name|label|tag|id)$/i,
    gl: /^(ground_?elevation|groundelevation|ground_?level|cover_?level|gl|rim(_?level)?|rim_?elevation|elevation|z)$/i, c: /^(c_?factor|hazen|roughness|hw_?c|cfactor)$/i };
  const discOf = n => (GV.discOf ? GV.discOf(n) : 'other');
  const fmt = (v, d) => v == null || !isFinite(v) ? '—' : (+v).toFixed(d == null ? 2 : d);
  const esc = v => String(v == null ? '' : v).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

  /* ---------- network from line layers ---------- */
  function network(layers, tol) {
    const lines = []; let o = null;
    layers.forEach(l => l.features.forEach((f, fi) => { const g = f.wgs && f.wgs.geometry; if (!g || !/LineString/.test(g.type)) return; const parts = g.type === 'LineString' ? [g.coordinates] : g.coordinates; parts.forEach(c => { if (c.length < 2) return; if (!o) o = c[0]; lines.push({ l, f, fi, c }); }); }));
    if (!o) return null; const kx = Math.cos(o[1] * Math.PI / 180) * 111320, ky = 110540; const XY = q => [(q[0] - o[0]) * kx, (q[1] - o[1]) * ky];
    const nodes = [], grid = new Map(); const cell = Math.max(tol * 2, 1);
    const nodeAt = (p, ll) => { const gx = Math.floor(p[0] / cell), gy = Math.floor(p[1] / cell); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = grid.get((gx + i) + ',' + (gy + j)); if (a) for (const n of a) if (Math.hypot(n.x - p[0], n.y - p[1]) <= tol) return n; } const n = { id: nodes.length, x: p[0], y: p[1], ll, links: [] }; nodes.push(n); const k = gx + ',' + gy; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(n); return n; };
    const pipes = lines.map((ln, i) => { const p = ln.f.properties || {}; const a = XY(ln.c[0]), b = XY(ln.c[ln.c.length - 1]); let L = 0; for (let k = 1; k < ln.c.length; k++) { const u = XY(ln.c[k - 1]), v = XY(ln.c[k]); L += Math.hypot(v[0] - u[0], v[1] - u[1]); }
      let D = pickF(p, RE.dia); if (D != null) D = D > 20 ? D / 1000 : D; const n1 = nodeAt(a, ln.c[0]), n2 = nodeAt(b, ln.c[ln.c.length - 1]);
      const P = { i, l: ln.l, f: ln.f, fi: ln.fi, c: ln.c, n1, n2, L, Lf: pickF(p, RE.len), D, si: pickF(p, RE.si), ei: pickF(p, RE.ei), sg: pickF(p, RE.sg), eg: pickF(p, RE.eg), mat: pickS(p, RE.mat), C: pickF(p, RE.c), id: String(pickS(p, RE.id) || (ln.l.name + ' #' + (ln.fi + 1))) };
      if (n1 !== n2) { n1.links.push(P); n2.links.push(P); } return P; });
    return { nodes, pipes, XY, kx, ky, o };
  }

  /* ---------- sewer ---------- */
  // partial flow in a circular pipe: y = d/D → Q/Qfull and A/Afull
  const pf = y => { const th = 2 * Math.acos(1 - 2 * y); const A = (th - Math.sin(th)) / (2 * Math.PI); const P = th / (2 * Math.PI); const R = A / P; return { q: A * Math.pow(R, 2 / 3), a: A }; };
  const dD = r => { if (r <= 0) return 0; if (r > 1.075) return null; let lo = 0, hi = 0.938; for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (pf(m).q < r) lo = m; else hi = m; } return (lo + hi) / 2; };
  function sewer(layers, S) {
    const N = network(layers, S.tol); if (!N) return null; const P = N.pipes;
    P.forEach(p => { p.L2 = S.useLenField && p.Lf ? p.Lf : p.L; let up = p.n1, dn = p.n2; p.dirSrc = 'من الرسم'; if (p.si != null && p.ei != null) { p.dirSrc = 'من المناسيب'; if (p.ei > p.si) { up = p.n2; dn = p.n1; p.flip = true; } } p.up = up; p.dn = dn; p.S = p.si != null && p.ei != null && p.L2 > 0 ? Math.abs(p.si - p.ei) / p.L2 : null; });
    // local loads (average, L/s)
    const totL = P.reduce((a, p) => a + p.L2, 0) || 1; const qpc = S.qpc * S.rf / 86400; // L/s per person
    P.forEach(p => { let q = 0; if (S.method === 'len') q = S.qkm * p.L2 / 1000; else if (S.method === 'pop') q = S.pop * qpc * p.L2 / totL; else if (S.method === 'field') { const v = num((p.f.properties || {})[S.field]) || 0; q = S.fieldKind === 'pop' ? v * qpc : v; } p.q0 = q; });
    // accumulate downstream (Kahn on the pipe graph)
    const into = new Map(); P.forEach(p => { if (!into.has(p.dn)) into.set(p.dn, []); into.get(p.dn).push(p); });
    const indeg = new Map(P.map(p => [p, (into.get(p.up) || []).length])); const Q = P.filter(p => !indeg.get(p)); const order = []; const done = new Set();
    while (Q.length) { const p = Q.shift(); order.push(p); done.add(p); P.filter(x => x.up === p.dn && !done.has(x)).forEach(x => { indeg.set(x, indeg.get(x) - 1); if (indeg.get(x) <= 0) Q.push(x); }); }
    P.forEach(p => { if (!done.has(p)) { order.push(p); p.loop = true; } });
    order.forEach(p => { p.qa = p.q0 + (into.get(p.up) || []).filter(x => x !== p).reduce((a, x) => a + (x.qa || 0), 0); });
    // peak, infiltration, hydraulics, checks
    P.forEach(p => { const popEq = p.qa / qpc / 1000; p.PF = S.pfMode === 'fixed' ? S.pf : Math.max(1.5, Math.min(4, 1 + 14 / (4 + Math.sqrt(Math.max(popEq, 0.001))))); p.qd = p.qa * p.PF * (1 + S.inf / 100);
      const iss = []; p.iss = iss;
      if (!p.D) { iss.push(['err', 'مفيش قطر']); return; }
      if (p.S == null) { iss.push(['warn', 'مفيش مناسيب قاع — مقدرتش أحسب السعة']); return; }
      if (p.S <= 0) { iss.push(['err', 'ميل صفر']); return; }
      const A = Math.PI * p.D * p.D / 4; p.Vf = (1 / S.n) * Math.pow(p.D / 4, 2 / 3) * Math.sqrt(p.S); p.Qf = p.Vf * A * 1000;
      const r = p.qd / p.Qf; p.r = r; const y = dD(r); p.dD = y; p.v = y == null ? p.qd / 1000 / A : (y > 0 ? p.qd / 1000 / (A * pf(y).a) : 0);
      if (y == null) iss.push(['err', 'الخط مليان وزيادة (Surcharge) — التصرف ' + fmt(r * 100, 0) + '% من السعة']);
      else if (y > S.dDmax) iss.push(['err', 'd/D = ' + fmt(y) + ' أكبر من ' + S.dDmax]);
      if (p.qd > 0 && p.v < S.vmin && y != null) iss.push(['warn', 'سرعة ' + fmt(p.v) + ' م/ث أقل من ' + S.vmin + ' — ترسيب']);
      if (p.v > S.vmax) iss.push(['err', 'سرعة ' + fmt(p.v) + ' م/ث أكبر من ' + S.vmax + ' — نحر']);
      if (p.Vf < S.vminFull) iss.push(['warn', 'الميل ضعيف: السرعة وهو مليان ' + fmt(p.Vf) + ' م/ث']);
      if (p.loop) iss.push(['warn', 'الخط جوه دايرة مقفولة في الاتجاهات']); });
    // structural checks: counter-slope at junctions (pipe leaving lower than the pipe arriving is fine; arriving lower than leaving = backdrop error)
    P.forEach(p => { if (p.si == null) return; const outInv = Math.max(p.si, p.ei); (into.get(p.up) || []).forEach(x => { if (x === p || x.si == null) return; const inInv = Math.min(x.si, x.ei); if (inInv < outInv - 0.005) p.iss.push(['err', 'قاع الخط الداخل ' + x.id + ' (' + fmt(inInv) + ') أوطى من قاع الخط الخارج (' + fmt(outInv) + ')']); }); });
    // a node in the middle of the network that receives flow from 2+ lines and lets nothing out = a line laid against the slope
    N.nodes.forEach(nd => { const ins = into.get(nd) || []; if (ins.length < 2 || P.some(p => p.up === nd)) return; const fl = ins.filter(p => p.flip); (fl.length ? fl : ins.filter(p => p.si != null && p.ei != null && Math.abs(p.si - p.ei) < 0.02)).forEach(p => p.iss.push(['err', 'ميل عكسي: الخط بيصرف عكس اتجاه الشبكة وبيقابل خط تاني في نقطة ملهاش مخرج'])); });
    P.forEach(p => { p.st = p.iss.some(x => x[0] === 'err') ? 'err' : p.iss.length ? 'warn' : 'ok'; });
    const outlets = N.nodes.filter(n => n.links.length && !P.some(p => p.up === n)).length; return { N, P, S, outlets, kind: 'sewer' };
  }

  /* ---------- water: Global Gradient Algorithm + Hazen-Williams ---------- */
  const CMAT = m => { m = String(m || '').toUpperCase(); return /PVC|UPVC|HDPE|PE\b|GRP|FRP/.test(m) ? 140 : /DI|DUCTILE/.test(m) ? 130 : /ST|STEEL/.test(m) ? 120 : /AC|ASBEST/.test(m) ? 120 : /CI|CAST/.test(m) ? 100 : null; };
  function water(layers, S, pts) {
    const N = network(layers, S.tol); if (!N) return null; const P = N.pipes.filter(p => p.n1 !== p.n2); const nodes = N.nodes;
    // node elevations: pipe-end ground fields → nearby point with a ground field → surface → none
    nodes.forEach(n => { const v = []; n.links.forEach(p => { const g = p.n1 === n ? p.sg : p.eg; if (g != null && g > -500) v.push(g); }); n.z = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; n.zsrc = v.length ? 'pipe' : null; });
    if (pts && pts.length) { const pp = []; pts.forEach(l => l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g || g.type !== 'Point') return; const z = pickF(f.properties, RE.gl); if (z == null) return; const q = N.XY(g.coordinates); pp.push([q[0], q[1], z]); })); nodes.forEach(n => { if (n.z != null) return; let best = null, bd = 1.5; pp.forEach(q => { const d = Math.hypot(q[0] - n.x, q[1] - n.y); if (d < bd) { bd = d; best = q; } }); if (best) { n.z = best[2]; n.zsrc = 'point'; } }); }
    const surf = GV.surfaces && GV.surfaces.length ? GV.surfaces[GV.surfaces.length - 1] : null; if (surf) nodes.forEach(n => { if (n.z == null) { const v = surf.sample(n.ll[0], n.ll[1]); if (v != null) { n.z = v; n.zsrc = 'surface'; } } });
    const noZ = nodes.filter(n => n.links.length && n.z == null).length; nodes.forEach(n => { if (n.z == null) n.z = 0; });
    // source
    let src = S.srcLL ? nodes.reduce((b, n) => { const q = N.XY(S.srcLL); const d = Math.hypot(n.x - q[0], n.y - q[1]); return !b || d < b.d ? { n, d } : b; }, null).n : null;
    if (!src) { const ends = nodes.filter(n => n.links.length === 1); const cand = (ends.length ? ends : nodes).filter(n => n.links.length); src = cand.reduce((b, n) => { const D = Math.max(...n.links.map(p => p.D || 0)); return !b || D > b.D || (D === b.D && n.z > b.n.z) ? { n, D } : b; }, null).n; }
    const H0 = src.z + S.srcP * 10.197;
    // reachable part from the source
    const seen = new Set([src]); const st = [src]; while (st.length) { const n = st.pop(); n.links.forEach(p => { const m = p.n1 === n ? p.n2 : p.n1; if (!seen.has(m)) { seen.add(m); st.push(m); } }); }
    const Pr = P.filter(p => seen.has(p.n1)); const J = nodes.filter(n => seen.has(n) && n !== src && n.links.length); const idx = new Map(J.map((n, i) => [n, i]));
    // demands: total by pipe length (half to each end)
    const totL = Pr.reduce((a, p) => a + p.L, 0) || 1; const Qt = S.demand * S.peak / 1000; const dem = new Float64Array(J.length);
    Pr.forEach(p => { p.D = p.D || 0.1; p.Cv = S.cFromMat ? (p.C || CMAT(p.mat) || S.C) : (p.C || S.C); const share = Qt * p.L / totL / 2; [p.n1, p.n2].forEach(n => { if (idx.has(n)) dem[idx.get(n)] += share; }); p.r = 10.67 * Math.max(p.L, 0.1) / (Math.pow(p.Cv, 1.852) * Math.pow(p.D, 4.87)); p.Q = Math.PI * p.D * p.D / 4 * 0.3; });
    // extra point demands (a hydrant running during a fire): added at the nearest junction
    (S.extra || []).forEach(e => { const q = N.XY(e.ll); let b = null; J.forEach((nd, i) => { const d = Math.hypot(nd.x - q[0], nd.y - q[1]); if (!b || d < b.d) b = { i, d, nd }; }); if (b) { dem[b.i] += e.q; e.node = b.nd; e.snap = b.d; } });
    const n = J.length; const H = new Float64Array(n).fill(H0); let it = 0, err = 1;
    const Hof = nd => nd === src ? H0 : H[idx.get(nd)];
    for (; it < 80 && err > 1e-6; it++) {
      // matrix (sparse, symmetric) and RHS
      const diag = new Float64Array(n), rhs = new Float64Array(n); const off = new Map(); const key = (a, b) => a < b ? a + ',' + b : b + ',' + a;
      for (let i = 0; i < n; i++) rhs[i] = -dem[i];
      Pr.forEach(p => { const aq = Math.max(Math.abs(p.Q), 1e-7); const g = 1.852 * p.r * Math.pow(aq, 0.852); const h = p.r * Math.pow(aq, 0.852) * p.Q; p.p = 1 / g; p.y = p.p * h;
        const i = idx.get(p.n1), j = idx.get(p.n2); const c = p.Q - p.y;
        if (i != null) { diag[i] += p.p; rhs[i] -= c; if (j == null) rhs[i] += p.p * Hof(p.n2); }
        if (j != null) { diag[j] += p.p; rhs[j] += c; if (i == null) rhs[j] += p.p * Hof(p.n1); }
        if (i != null && j != null) { const k = key(i, j); off.set(k, (off.get(k) || 0) + p.p); } });
      const nb = Array.from({ length: n }, () => []); off.forEach((v, k) => { const [a, b] = k.split(',').map(Number); nb[a].push([b, v]); nb[b].push([a, v]); });
      const mul = (x, out) => { for (let i = 0; i < n; i++) { let s = diag[i] * x[i]; const L = nb[i]; for (let k = 0; k < L.length; k++) s -= L[k][1] * x[L[k][0]]; out[i] = s; } };
      // preconditioned conjugate gradient
      const x = Float64Array.from(H), r = new Float64Array(n), z = new Float64Array(n), q = new Float64Array(n), Ap = new Float64Array(n); mul(x, Ap); for (let i = 0; i < n; i++) { r[i] = rhs[i] - Ap[i]; z[i] = r[i] / diag[i]; q[i] = z[i]; }
      let rz = 0; for (let i = 0; i < n; i++) rz += r[i] * z[i]; const nr0 = Math.sqrt(rhs.reduce((a, v) => a + v * v, 0)) || 1;
      for (let k = 0; k < 4 * n + 50; k++) { mul(q, Ap); let pAp = 0; for (let i = 0; i < n; i++) pAp += q[i] * Ap[i]; if (!pAp) break; const al = rz / pAp; let rn = 0; for (let i = 0; i < n; i++) { x[i] += al * q[i]; r[i] -= al * Ap[i]; rn += r[i] * r[i]; } if (Math.sqrt(rn) / nr0 < 1e-10) break; let rz2 = 0; for (let i = 0; i < n; i++) { z[i] = r[i] / diag[i]; rz2 += r[i] * z[i]; } const be = rz2 / rz; rz = rz2; for (let i = 0; i < n; i++) q[i] = z[i] + be * q[i]; }
      H.set(x); let dq = 0, sq = 0; Pr.forEach(p => { const Qn = p.Q - p.y + p.p * (Hof(p.n1) - Hof(p.n2)); dq += Math.abs(Qn - p.Q); sq += Math.abs(Qn); p.Q = Qn; }); err = dq / (sq || 1); }
    nodes.forEach(nd => { if (!seen.has(nd)) { nd.H = null; nd.pr = null; return; } nd.H = Hof(nd); nd.pr = nd.H - nd.z; nd.dem = idx.has(nd) ? dem[idx.get(nd)] * 1000 : 0; });
    Pr.forEach(p => { const A = Math.PI * p.D * p.D / 4; p.v = Math.abs(p.Q) / A; p.hl = p.r * Math.pow(Math.abs(p.Q), 1.852); p.hlkm = p.hl / Math.max(p.L, 0.1) * 1000; p.Qls = p.Q * 1000;
      const iss = []; p.iss = iss; if (p.v > S.vmax) iss.push(['err', 'سرعة ' + fmt(p.v) + ' م/ث أكبر من ' + S.vmax]); else if (p.v < S.vmin && p.v > 0) iss.push(['warn', 'سرعة ' + fmt(p.v) + ' م/ث أقل من ' + S.vmin + ' (ركود)']); if (p.hlkm > S.hlmax) iss.push(['warn', 'فقد ' + fmt(p.hlkm, 1) + ' م/كم أكبر من ' + S.hlmax]); if (!(p.D > 0)) iss.push(['err', 'مفيش قطر']);
      [p.n1, p.n2].forEach(nd => { if (nd.pr != null && nd.pr < S.pmin) iss.push(['err', 'ضغط ' + fmt(nd.pr, 1) + ' م أقل من ' + S.pmin + ' م']); else if (nd.pr != null && nd.pr > S.pmax) iss.push(['warn', 'ضغط ' + fmt(nd.pr, 1) + ' م أكبر من ' + S.pmax + ' م']); });
      p.st = iss.some(x => x[0] === 'err') ? 'err' : iss.length ? 'warn' : 'ok'; });
    P.filter(p => !seen.has(p.n1)).forEach(p => { p.iss = [['err', 'مش متوصل بالمصدر']]; p.st = 'err'; p.v = null; });
    return { N, P, S, src, H0, it, err, noZ, kind: 'water', unreached: P.length - Pr.length, nodes };
  }

  /* ---------- how the network runs: where it starts, the main line, where it ends ---------- */
  const flowCoords = (R, p) => { const rev = R.kind === 'sewer' ? p.flip : p.Q < 0; return rev ? p.c.slice().reverse() : p.c; };
  function story(R) { const P = R.P.filter(p => p.n1 !== p.n2);
    if (R.kind === 'sewer') { const outN = new Map(); P.forEach(p => { if (!P.some(x => x.up === p.dn)) outN.set(p.dn, (outN.get(p.dn) || 0) + (p.qd || 0)); });
      const outs = [...outN.entries()].sort((a, b) => b[1] - a[1]); const main = outs[0] && outs[0][0]; const heads = new Set(); P.forEach(p => { if (!P.some(x => x.dn === p.up)) heads.add(p.up); });
      const trunk = []; let nd = main; const seen = new Set(); while (nd) { const ins = P.filter(x => x.dn === nd && !seen.has(x)); if (!ins.length) break; const b = ins.reduce((a, x) => (x.qa || 0) > (a.qa || 0) ? x : a); seen.add(b); trunk.unshift(b); nd = b.up; }
      R.story = { trunk, heads: [...heads], outs: outs.map(([n, q]) => ({ n, q })), mainOut: main, start: trunk.length ? trunk[0].up : null }; }
    else { const trunk = []; let nd = R.src; const seen = new Set(); while (nd) { const outs = P.filter(p => !seen.has(p) && ((p.n1 === nd && p.Q > 0) || (p.n2 === nd && p.Q < 0))); if (!outs.length) break; const b = outs.reduce((a, x) => Math.abs(x.Q) > Math.abs(a.Q) ? x : a); seen.add(b); trunk.push(b); nd = b.Q > 0 ? b.n2 : b.n1; }
      const ns = R.nodes.filter(n => n.links.length && n.pr != null); const weak = ns.reduce((a, n) => !a || n.pr < a.pr ? n : a, null); const ends = ns.filter(n => n.links.length === 1 && n !== R.src);
      R.story = { trunk, weak, ends, start: R.src, mainOut: trunk.length ? (trunk[trunk.length - 1].Q > 0 ? trunk[trunk.length - 1].n2 : trunk[trunk.length - 1].n1) : null }; }
    return R.story; }
  function narrative(R) { const S = R.story, T = S.trunk; const Lt = T.reduce((a, p) => a + (p.L2 || p.L), 0); const ds = [...new Set(T.map(p => p.D ? Math.round(p.D * 1000) : null).filter(Boolean))]; const dTxt = ds.length ? 'Ø' + Math.min(...ds) + (ds.length > 1 ? ' لحد Ø' + Math.max(...ds) : '') : '';
    if (R.kind === 'sewer') { const last = T[T.length - 1]; return [
      ['🟢 بتبدأ منين', 'الشبكة ليها ' + S.heads.length + ' نقطة بداية (أطراف الخطوط اللي مفيش حاجة بتصب فيها). أبعد بداية للخط الرئيسي عند أول خط فيه: ' + (T[0] ? T[0].id : '—') + '.'],
      ['➡️ بتمشي إزاي', 'الميه بتنزل بالجاذبية من المنسوب العالي للواطي. كل فرع بيصب في اللي أكبر منه، والتصرف بيكبر كل ما ننزل. الخط الرئيسي طوله ' + Math.round(Lt) + ' م من ' + T.length + ' خط' + (dTxt ? '، أقطاره ' + dTxt : '') + '.'],
      ['🏁 بتنتهي فين', 'الشبكة ليها ' + S.outs.length + ' مخرج. المخرج الرئيسي بيستقبل ' + fmt(S.outs[0] && S.outs[0].q, 1) + ' لتر/ث وقت الذروة' + (last ? ' — آخر خط قبله ' + last.id + ' (d/D ' + fmt(last.dD) + '، سرعة ' + fmt(last.v) + ' م/ث)' : '') + '.' + (S.outs.length > 1 ? ' المخارج التانية ممكن تكون نهايات شبكة فعلاً أو خطوط مش متوصلة — راجعها.' : '')]]; }
    const w = S.weak; return [
      ['🚰 بتبدأ منين', 'نقطة التغذية بضغط ' + fmt(R.S.srcP, 1) + ' بار، وبتدخل الشبكة ' + fmt(Math.abs(T[0] ? T[0].Qls : 0), 1) + ' لتر/ث وقت الذروة.'],
      ['➡️ بتمشي إزاي', 'الميه بتتوزع بالضغط على كل الخطوط، والخط الرئيسي (اللي ماشي فيه أكبر تصرف) طوله ' + Math.round(Lt) + ' م' + (dTxt ? ' بأقطار ' + dTxt : '') + '. كل ما نبعد عن المصدر الضغط بيقل بسبب الاحتكاك والطلوع.'],
      ['🏁 بتنتهي فين', 'الشبكة فيها ' + S.ends.length + ' نهاية مقفولة. أضعف ضغط ' + fmt(w && w.pr, 1) + ' م (' + fmt(w && w.pr / 10.197, 2) + ' بار) — النقطة دي متعلّمة على الخريطة بـ ⚠️.']]; }
  let tourT = null, tourMk = null;
  function mapTour(R, btn) { const L = window.L, map = GV.map, T = R.story.trunk; if (tourT) { stopTour(btn); return; } if (!T.length) return; btn.textContent = '⏹ وقّف'; let i = 0;
    const step = () => { if (i >= T.length) { stopTour(btn); GV.toast('🏁 وصلنا ' + (R.kind === 'sewer' ? 'للمخرج' : 'لآخر الخط الرئيسي'), 4000); return; } const p = T[i]; const c = flowCoords(R, p); const ll = c.map(q => [q[1], q[0]]); map.flyToBounds(L.latLngBounds(ll).pad(2.5), { maxZoom: 19, duration: 0.8 });
      if (!tourMk) tourMk = L.marker(ll[0], { icon: L.divIcon({ className: 'hy-run', html: '<i></i>', iconSize: [18, 18] }), interactive: false }).addTo(grp);
      tourMk.bindTooltip('<b>' + (i + 1) + '/' + T.length + ' · ' + esc(p.id) + '</b><br>' + tip(R, p).split('<br>').slice(1).join('<br>'), { permanent: true, direction: 'top', className: 'hy-tip', offset: [0, -10] }).openTooltip();
      const t0 = performance.now(), dur = Math.max(1600, Math.min(5000, (p.L2 || p.L) * 25)); const segL = []; let tot = 0; for (let k = 1; k < ll.length; k++) { const d = map.distance(ll[k - 1], ll[k]); segL.push(d); tot += d; }
      const anim = () => { if (!tourT) return; const k = Math.min(1, (performance.now() - t0) / dur); let s = k * tot, j = 0; while (j < segL.length - 1 && s > segL[j]) { s -= segL[j]; j++; } const a = ll[j], b = ll[j + 1] || a, f = segL[j] ? s / segL[j] : 0; tourMk.setLatLng([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); if (k < 1) tourT = requestAnimationFrame(anim); else { i++; tourT = setTimeout(step, 250); } }; tourT = requestAnimationFrame(anim); };
    tourT = 1; step(); }
  function stopTour(btn) { if (tourT) { cancelAnimationFrame(tourT); clearTimeout(tourT); } tourT = null; if (tourMk) { tourMk.remove(); tourMk = null; } if (btn) btn.textContent = '▶ امشي مع السريان على الخريطة'; }

  /* ---------- results on the map ---------- */
  let grp = null, legend = null; const COLS = { ok: '#22c55e', warn: '#f59e0b', err: '#ef4444' };
  const pcol = (v, a, b) => v == null ? '#64748b' : v < a ? '#ef4444' : v > b ? '#a855f7' : '#22c55e';
  function draw(R) { clear(); const L = window.L; grp = L.layerGroup().addTo(GV.map); const map = GV.map;
    R.P.forEach(p => { if (!p.c) return; const w = Math.max(3, Math.min(9, (p.D || 0.15) * 14)); const ll = p.c.map(q => [q[1], q[0]]); const col = COLS[p.st || 'ok'];
      const pl = L.polyline(ll, { color: '#000', weight: w + 3, opacity: 0.35, interactive: false }).addTo(grp); const ln = L.polyline(ll, { color: col, weight: w, opacity: 0.95 }).addTo(grp);
      ln.bindTooltip(tip(R, p), { sticky: true, direction: 'top', className: 'hy-tip' }); ln.on('click', () => showPipe(R, p));
      // flow arrow at the middle
      const a = p.c[Math.floor((p.c.length - 1) / 2)], b = p.c[Math.floor((p.c.length - 1) / 2) + 1] || p.c[p.c.length - 1]; let ang = Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI; if (R.kind === 'sewer' ? p.flip : p.Q < 0) ang += 180;
      L.marker([(a[1] + b[1]) / 2, (a[0] + b[0]) / 2], { interactive: false, icon: L.divIcon({ className: 'hy-arr', html: '<i style="transform:rotate(' + ang + 'deg);color:' + col + '">▲</i>', iconSize: [14, 14] }) }).addTo(grp);
      const v = p.v || 0; L.polyline(flowCoords(R, p).map(q => [q[1], q[0]]), { color: '#ffffff', weight: Math.max(1.5, w / 3), opacity: 0.85, dashArray: '2 14', lineCap: 'round', interactive: false, className: 'hy-flow ' + (v > 1.5 ? 'f3' : v > 0.6 ? 'f2' : 'f1') }).addTo(grp); });
    const S = R.story || story(R); if (S.trunk.length) { L.polyline([].concat(...S.trunk.map(p => flowCoords(R, p).map(q => [q[1], q[0]]))), { color: '#38bdf8', weight: 14, opacity: 0.22, interactive: false, className: 'hy-trunk' }).addTo(grp); }
    const pin = (nd, ic, t, cls) => nd && L.marker([nd.ll[1], nd.ll[0]], { icon: L.divIcon({ className: 'hy-pin ' + cls, html: '<span>' + ic + '</span><b>' + t + '</b>', iconSize: null }), zIndexOffset: 1000 }).addTo(grp);
    if (R.kind === 'sewer') { pin(S.start, '🟢', 'بداية الخط الرئيسي', 'st'); S.outs.slice(0, 5).forEach((o, k) => pin(o.n, '🏁', (k ? 'مخرج ' + (k + 1) : 'المخرج الرئيسي') + ' · ' + fmt(o.q, 1) + ' ل/ث', k ? 'en2' : 'en')); }
    else { pin(R.src, '🚰', 'المصدر · ' + fmt(R.S.srcP, 1) + ' بار', 'st'); if (S.weak) pin(S.weak, '⚠️', 'أضعف ضغط · ' + fmt(S.weak.pr, 1) + ' م', 'en'); if (S.mainOut) pin(S.mainOut, '🏁', 'آخر الخط الرئيسي', 'en2'); }
    if (R.kind === 'water') { R.nodes.filter(n => n.links.length && n.pr != null).forEach(n => { L.circleMarker([n.ll[1], n.ll[0]], { radius: n === R.src ? 9 : 5, color: '#0b1220', weight: 1.5, fillColor: n === R.src ? '#38bdf8' : pcol(n.pr, R.S.pmin, R.S.pmax), fillOpacity: 1 }).addTo(grp).bindTooltip((n === R.src ? '🚰 المصدر — ' : '') + 'ضغط ' + fmt(n.pr, 1) + ' م (' + fmt(n.pr / 10.197, 2) + ' بار)<br>منسوب ' + fmt(n.z) + (n.zsrc ? '' : ' (مش معروف)') + '<br>طلب ' + fmt(n.dem, 2) + ' ل/ث', { direction: 'top' }); }); }
    legend = el('div', 'hy-leg'); legend.innerHTML = '<b>' + (R.kind === 'sewer' ? '💧 تحليل الصرف' : '🚰 تحليل المياه') + '</b><span><i style="background:#22c55e"></i>سليم</span><span><i style="background:#f59e0b"></i>تنبيه</span><span><i style="background:#ef4444"></i>مشكلة</span>' + (R.kind === 'water' ? '<span><i style="background:#a855f7"></i>ضغط عالي</span>' : '') + '<span>▲ اتجاه السريان</span>';
    const x = el('button', null, '✕'); x.onclick = clear; legend.appendChild(x); document.body.appendChild(legend); }
  function clear() { stopTour(); if (grp) { GV.map.removeLayer(grp); grp = null; } if (legend) { legend.remove(); legend = null; } }
  function tip(R, p) { return R.kind === 'sewer' ? '<b>' + esc(p.id) + '</b> · Ø' + fmt((p.D || 0) * 1000, 0) + '<br>تصرف ' + fmt(p.qd, 2) + ' ل/ث · سعة ' + fmt(p.Qf, 1) + ' ل/ث<br>d/D ' + fmt(p.dD) + ' · سرعة ' + fmt(p.v) + ' م/ث' + (p.iss.length ? '<br>⚠ ' + p.iss.map(x => x[1]).join(' · ') : '')
    : '<b>' + esc(p.id) + '</b> · Ø' + fmt((p.D || 0) * 1000, 0) + '<br>تصرف ' + fmt(Math.abs(p.Qls || 0), 2) + ' ل/ث · سرعة ' + fmt(p.v) + ' م/ث<br>فقد ' + fmt(p.hlkm, 1) + ' م/كم' + (p.iss.length ? '<br>⚠ ' + p.iss.map(x => x[1]).join(' · ') : ''); }
  function showPipe(R, p) { GV.openSheet('#hySheet'); const box = $('#hyPipe'); if (!box) return; box.innerHTML = '<b>' + esc(p.id) + '</b> — ' + esc(p.l.name) + '<br>' + tip(R, p) + (R.kind === 'sewer' ? '<br>ميل ' + fmt((p.S || 0) * 100) + '% · سعة السرعة وهو مليان ' + fmt(p.Vf) + ' م/ث · معامل الذروة ' + fmt(p.PF) + ' · الاتجاه ' + p.dirSrc : '<br>C = ' + p.Cv); box.scrollIntoView({ block: 'nearest' }); }

  /* ---------- results for the 3D view ---------- */
  GV.hydroOf = f => { const R = GV.hydroLast; if (!R) return null; const p = R.byF && R.byF.get(f); return p || null; };

  /* ---------- sheet ---------- */
  const sh = el('div', 'sheet panel right'); sh.id = 'hySheet';
  sh.innerHTML = '<div class="grab"></div><div class="sh-head"><h2>💧 التحليل الهيدروليكي</h2><button class="icon-btn" data-close>✕</button></div><div class="sh-body" id="hyBody"></div>';
  document.body.appendChild(sh); sh.querySelector('[data-close]').onclick = () => sh.classList.remove('open');
  const ST = { tab: 'sewer', sewer: { mode: 'layers', layers: null, group: null }, water: { mode: 'layers', layers: null, group: null } };
  const DEF = { sewer: { method: 'pop', pop: 5000, qpc: 250, rf: 0.8, qkm: 2, field: '', fieldKind: 'pop', pfMode: 'harmon', pf: 2.5, inf: 10, n: 0.013, dDmax: 0.7, vmin: 0.6, vmax: 3, vminFull: 0.6, tol: 0.5, useLenField: false },
    water: { demand: 20, peak: 1.8, srcP: 4, C: 130, cFromMat: true, pmin: 15, pmax: 70, vmin: 0.3, vmax: 2.5, hlmax: 10, tol: 0.5, srcLL: null } };
  const cfg = k => { try { return Object.assign({}, DEF[k], JSON.parse(GV.store.get('gv_hy_' + k) || '{}')); } catch (e) { return Object.assign({}, DEF[k]); } };
  const save = (k, S) => { const u = {}; Object.keys(S).forEach(x => { if (S[x] !== DEF[k][x] && x !== 'srcLL') u[x] = S[x]; }); GV.store.set('gv_hy_' + k, JSON.stringify(u)); };
  const linesOf = ls => ls.filter(l => l.features.some(f => f.wgs && /LineString/.test(f.wgs.geometry && f.wgs.geometry.type)));
  function render() { const b = $('#hyBody'); b.textContent = ''; const K = ST.tab; const S = cfg(K); if (ST.srcLL) S.srcLL = ST.srcLL;
    const tabs = el('div', 'hy-tabs'); [['sewer', '🟤 صرف / سيول (جاذبية)'], ['water', '🔵 شبكة المياه (ضغوط)']].forEach(([k, t]) => { const x = el('button', 'hy-tab' + (k === K ? ' on' : ''), t); x.onclick = () => { ST.tab = k; render(); }; tabs.appendChild(x); }); b.appendChild(tabs);
    b.appendChild(el('div', 'muted small', K === 'sewer' ? 'زي SewerCAD: البرنامج بيوصّل الخطوط من أطرافها، ويعرف اتجاه السريان من مناسيب القاع، ويجمّع التصرفات لتحت، ويحسب السعة بمانينج وعمق المية في الماسورة (d/D) والسرعة الفعلية، ويعلّم الخطوط اللي فيها مشكلة.' : 'زي WaterCAD / EPANET: حل الشبكة كلها مرة واحدة بطريقة Gradient (نفس طريقة EPANET) بمعادلة هازن-ويليامز، فيطلع الضغط عند كل نقطة والسرعة والفقد في كل خط. المحابس بتتحسب مفتوحة، ومفيش طلمبات أو خزانات وسط الشبكة.'));
    // 1) data
    const s1 = el('div', 'step'); s1.appendChild(el('b', null, '1 · الطبقات (خطوط ' + (K === 'sewer' ? 'الصرف' : 'المياه') + ')')); const pk = ST[K];
    if (!pk.layers) { pk.layers = linesOf(GV.sources.flatMap(s => s.layers).filter(l => l.features.length && (d0 => K === 'sewer' ? d0 === 'sewer' || d0 === 'storm' : d0 === K)(discOf(l.name + ' ' + ((GV.sources.find(s => s.layers.indexOf(l) >= 0) || {}).name || ''))) && !/lateral|service|hc|connection|وصل/i.test(l.name))); pk.mode = 'layers'; pk._pool = null; }
    s1.appendChild(GV.dataPicker(pk, render)); const ls = linesOf(GV.pickedLayers(pk)); s1.appendChild(el('div', 'muted small', 'هيتحلل: ' + ls.length + ' طبقة خطوط · ' + ls.reduce((a, l) => a + l.features.length, 0).toLocaleString('en') + ' خط')); b.appendChild(s1);
    // 2) parameters
    const s2 = el('details', 'step'); s2.open = true; s2.appendChild(el('summary', null, '2 · المعاملات (جاهزة بقيم شائعة — غيّر اللي يخص مشروعك)')); const g = el('div', 'hy-grid');
    const inp = (lab, k, why, step) => { const r = el('label', 'hy-f'); const i = el('input'); i.type = 'number'; i.step = step || 'any'; i.value = S[k]; i.onchange = () => { S[k] = +i.value; save(K, S); }; r.append(el('span', null, lab), i); if (why) { const q = el('small', 'muted', '💡 ' + why); r.appendChild(q); } g.appendChild(r); };
    const sel = (lab, k, opts, cb) => { const r = el('label', 'hy-f'); const s = el('select'); opts.forEach(([v, t]) => { const o = el('option', null, t); o.value = v; s.appendChild(o); }); s.value = S[k]; s.onchange = () => { S[k] = s.value; save(K, S); render(); }; r.append(el('span', null, lab), s); g.appendChild(r); };
    if (K === 'sewer') {
      sel('طريقة الأحمال', 'method', [['pop', 'عدد سكان المنطقة كلها'], ['len', 'تصرف لكل كيلو خط'], ['field', 'من حقل في الداتا (لكل خط)']]);
      if (S.method === 'pop') { inp('عدد السكان', 'pop', 'بيتوزعوا على الخطوط بنسبة أطوالها'); inp('استهلاك الفرد (لتر/يوم)', 'qpc', 'المياه اللي بيستهلكها الفرد في اليوم'); inp('معامل الرجوع للصرف', 'rf', 'نسبة المية اللي بترجع صرف — عادة 0.8'); }
      if (S.method === 'len') inp('تصرف لكل كيلو (لتر/ث/كم)', 'qkm', 'لو معندكش عدد سكان');
      if (S.method === 'field') { const fs = GV.fieldsOf ? [...new Set(ls.flatMap(l => GV.fieldsOf(l)))] : []; sel('الحقل', 'field', fs.map(f => [f, f])); sel('الحقل فيه', 'fieldKind', [['pop', 'عدد سكان'], ['q', 'تصرف لتر/ث']]); inp('استهلاك الفرد (لتر/يوم)', 'qpc'); inp('معامل الرجوع', 'rf'); }
      sel('معامل الذروة', 'pfMode', [['harmon', 'هارمون (بيقل كل ما السكان يزيدوا)'], ['fixed', 'رقم ثابت']]); if (S.pfMode === 'fixed') inp('معامل الذروة', 'pf');
      inp('رشح مياه جوفية %', 'inf', 'بيتضاف على تصرف الذروة'); inp('معامل مانينج n', 'n', '0.013 للـ PVC/UPVC و GRP — 0.015 للخرسانة القديمة');
      inp('أقصى d/D', 'dDmax', 'عمق المية لقطر الماسورة — لازم مساحة للتهوية'); inp('أقل سرعة وقت الذروة (م/ث)', 'vmin', 'تحتها الرواسب بتقعد في الخط (Self-cleansing)'); inp('أقصى سرعة (م/ث)', 'vmax', 'فوقها الماسورة بتتآكل');
      inp('أقل سرعة وهو مليان (م/ث)', 'vminFull', 'بتقيس إن الميل كفاية'); inp('مسافة توصيل الأطراف (م)', 'tol', 'أطراف الخطوط اللي أقرب من كده بتتحسب متوصلة');
    } else {
      inp('الطلب المتوسط للشبكة كلها (لتر/ث)', 'demand', 'بيتوزع على النقط بنسبة أطوال الخطوط'); inp('معامل الذروة', 'peak', 'ساعة الذروة — عادة 1.5 إلى 2.5'); inp('ضغط المصدر (بار)', 'srcP', 'الضغط عند نقطة التغذية');
      inp('C هازن-ويليامز الافتراضي', 'C', 'DI 130 · PVC/HDPE 140 · صلب 120'); { const r = el('label', 'hy-f'); const c = el('input'); c.type = 'checkbox'; c.checked = S.cFromMat; c.onchange = () => { S.cFromMat = c.checked; save(K, S); }; r.append(el('span', null, 'C من الخامة لو مكتوبة'), c); g.appendChild(r); }
      inp('أقل ضغط (م)', 'pmin', '15 م ≈ 1.5 بار'); inp('أقصى ضغط (م)', 'pmax', '70 م ≈ 7 بار'); inp('أقل سرعة (م/ث)', 'vmin'); inp('أقصى سرعة (م/ث)', 'vmax'); inp('أقصى فقد (م/كم)', 'hlmax'); inp('مسافة توصيل الأطراف (م)', 'tol');
      const r = el('div', 'hy-f'); const pb = el('button', 'chip', ST.srcLL ? '📍 المصدر متحدد — غيّره' : '📍 حدد المصدر من الخريطة'); pb.onclick = () => { sh.classList.remove('open'); GV.toast('دوس على نقطة التغذية على الخريطة', 5000); GV.pick = ll => { GV.pick = null; ST.srcLL = [ll.lng, ll.lat]; render(); GV.openSheet('#hySheet'); }; };
      r.append(el('span', null, 'نقطة التغذية'), pb, el('small', 'muted', '💡 لو محددتش: طرف أكبر خط في الشبكة')); g.appendChild(r);
    }
    s2.appendChild(g); b.appendChild(s2);
    // 3) run
    const go = el('button', 'open-btn', '▶ حلّل الشبكة'); go.disabled = !ls.length; b.appendChild(go); const out = el('div'); b.appendChild(out);
    go.onclick = () => { $('#busy').classList.add('show'); $('#busyText').textContent = 'بحلل الشبكة…'; setTimeout(() => { let R; try { const pts = GV.sources.flatMap(s => s.layers).filter(l => l.features.some(f => f.wgs && f.wgs.geometry && f.wgs.geometry.type === 'Point') && discOf(l.name) === K); R = K === 'sewer' ? sewer(ls, S) : water(ls, S, pts); } catch (e) { console.error(e); GV.showMsg('حصلت مشكلة في التحليل: ' + e.message); } finally { $('#busy').classList.remove('show'); } if (!R) return; R.byF = new Map(R.P.map(p => [p.f, p])); story(R); GV.hydroLast = R; stopTour(); draw(R); results(out, R); }, 30); };
    if (GV.hydroLast && GV.hydroLast.kind === K) results(out, GV.hydroLast);
    GV.openSheet('#hySheet'); }
  function results(out, R) { out.textContent = ''; const P = R.P; const c = { ok: 0, warn: 0, err: 0 }; P.forEach(p => c[p.st || 'ok']++);
    const cards = el('div', 'hy-cards'); const card = (t, v, cl) => { const d = el('div', 'hy-card ' + (cl || '')); d.append(el('b', null, v), el('small', null, t)); cards.appendChild(d); };
    card('خط سليم', c.ok, 'ok'); card('تنبيه', c.warn, 'warn'); card('مشكلة', c.err, 'err');
    if (R.kind === 'sewer') { const mx = P.reduce((a, p) => p.qd > (a ? a.qd : -1) ? p : a, null); card('أكبر تصرف ذروة', fmt(mx && mx.qd, 1) + ' ل/ث'); card('مخارج الشبكة', R.outlets); }
    else { const ns = R.nodes.filter(n => n.links.length && n.pr != null); card('أقل ضغط', fmt(Math.min(...ns.map(n => n.pr)), 1) + ' م'); card('أعلى ضغط', fmt(Math.max(...ns.map(n => n.pr)), 1) + ' م'); card('تكرارات الحل', R.it); }
    out.appendChild(cards);
    const notes = []; if (R.kind === 'sewer') { const noL = P.filter(p => p.S == null).length; if (noL) notes.push('⚠️ ' + noL + ' خط مفيهوش مناسيب قاع — اتحسبلهم التصرف بس من غير سعة.'); const noD = P.filter(p => !p.D).length; if (noD) notes.push('⚠️ ' + noD + ' خط مفيهوش قطر.'); }
    else { if (R.noZ) notes.push('⚠️ ' + R.noZ + ' نقطة ملهاش منسوب أرض (اتحسبت صفر) — افتح طبقة النقط أو سطح الأرض عشان الضغوط تبقى صح.'); if (R.unreached) notes.push('⛔ ' + R.unreached + ' خط مش متوصل بالمصدر.'); if (R.err > 1e-4) notes.push('⚠️ الحل مقربش كويس (خطأ ' + R.err.toExponential(1) + ') — راجع التوصيل والأقطار.'); }
    notes.forEach(t => out.appendChild(el('div', 'note', t)));
    const st = R.story || story(R); const nv = el('div', 'hy-story'); nv.appendChild(el('b', 'sty-h', '📖 الشبكة ماشية إزاي'));
    narrative(R).forEach(([h, t]) => { const r = el('div', 'hy-st'); r.append(el('b', null, h), el('span', null, t)); nv.appendChild(r); });
    const tr = el('div', 'mp-btns'); const mt = el('button', 'chip done', '▶ امشي مع السريان على الخريطة'); mt.onclick = () => { sh.classList.remove('open'); mapTour(R, mt); }; tr.appendChild(mt);
    const t3 = el('button', 'chip', '🧊 رحلة السريان ثلاثي'); t3.onclick = () => { stopTour(); sh.classList.remove('open'); GV.open3D && GV.open3D(GV.sources.flatMap(s => s.layers).filter(l => l.features.length), { trunk: st.trunk.map(p => p.f), trunkRev: st.trunk.map(p => R.kind === 'sewer' ? false : p.Q < 0) }); }; tr.appendChild(t3);
    const lst = el('details', 'hy-tr'); lst.appendChild(el('summary', null, 'خطوات الخط الرئيسي (' + st.trunk.length + ' خط) من البداية للنهاية'));
    st.trunk.forEach((p, k) => { const b = el('button', 'hy-row'); b.innerHTML = '<b>' + (k + 1) + '. ' + esc(p.id) + '</b><small>Ø' + fmt((p.D || 0) * 1000, 0) + ' · ' + (R.kind === 'sewer' ? 'تصرف ' + fmt(p.qd, 1) + ' ل/ث · d/D ' + fmt(p.dD) + ' · ' + fmt(p.v) + ' م/ث' : 'تصرف ' + fmt(Math.abs(p.Qls), 1) + ' ل/ث · ' + fmt(p.v) + ' م/ث · ضغط ' + fmt((p.Q > 0 ? p.n2 : p.n1).pr, 1) + ' م') + '</small>'; b.onclick = () => { GV.map.fitBounds(window.L.latLngBounds(p.c.map(q => [q[1], q[0]])).pad(2)); showPipe(R, p); }; lst.appendChild(b); });
    nv.append(tr, lst); out.appendChild(nv);
    const pipeBox = el('div', 'hy-pipe'); pipeBox.id = 'hyPipe'; out.appendChild(pipeBox);
    const bad = P.filter(p => p.st !== 'ok').sort((a, b) => (a.st === 'err' ? 0 : 1) - (b.st === 'err' ? 0 : 1)); out.appendChild(el('b', 'sty-h', 'الخطوط اللي فيها ملاحظات (' + bad.length + ')'));
    const tb = el('div', 'hy-list'); bad.slice(0, 300).forEach(p => { const r = el('button', 'hy-row ' + p.st); r.innerHTML = '<b>' + esc(p.id) + '</b><small>Ø' + fmt((p.D || 0) * 1000, 0) + ' · ' + p.iss.map(x => x[1]).join(' · ') + '</small>'; r.onclick = () => { const ll = p.c.map(q => [q[1], q[0]]); GV.map.fitBounds(window.L.latLngBounds(ll).pad(1.5)); showPipe(R, p); }; tb.appendChild(r); }); out.appendChild(tb);
    const acts = el('div', 'mp-btns');
    const xl = el('button', 'chip done', '⬇️ النتايج Excel'); xl.onclick = async () => { const rows = R.kind === 'sewer' ? [['الخط', 'الطبقة', 'القطر مم', 'الطول م', 'قاع البداية', 'قاع النهاية', 'الميل %', 'الاتجاه', 'تصرف متوسط ل/ث', 'معامل الذروة', 'تصرف تصميمي ل/ث', 'السعة ل/ث', 'سرعة مليان م/ث', 'Q/Qf', 'd/D', 'السرعة الفعلية م/ث', 'الحالة', 'الملاحظات']].concat(P.map(p => [p.id, p.l.name, p.D ? Math.round(p.D * 1000) : '', +p.L2.toFixed(2), p.si, p.ei, p.S != null ? +(p.S * 100).toFixed(3) : '', p.dirSrc, +p.qa.toFixed(3), +(p.PF || 0).toFixed(2), +p.qd.toFixed(3), p.Qf != null ? +p.Qf.toFixed(2) : '', p.Vf != null ? +p.Vf.toFixed(2) : '', p.r != null ? +p.r.toFixed(3) : '', p.dD != null ? +p.dD.toFixed(3) : (p.r > 1 ? 'مليان' : ''), p.v != null ? +p.v.toFixed(2) : '', { ok: 'سليم', warn: 'تنبيه', err: 'مشكلة' }[p.st], p.iss.map(x => x[1]).join(' · ')]))
        : [['الخط', 'الطبقة', 'القطر مم', 'الطول م', 'C', 'التصرف ل/ث', 'السرعة م/ث', 'الفقد م/كم', 'ضغط البداية م', 'ضغط النهاية م', 'الحالة', 'الملاحظات']].concat(P.map(p => [p.id, p.l.name, p.D ? Math.round(p.D * 1000) : '', +p.L.toFixed(2), p.Cv || '', p.Qls != null ? +p.Qls.toFixed(3) : '', p.v != null ? +p.v.toFixed(3) : '', p.hlkm != null ? +p.hlkm.toFixed(2) : '', p.n1.pr != null ? +p.n1.pr.toFixed(2) : '', p.n2.pr != null ? +p.n2.pr.toFixed(2) : '', { ok: 'سليم', warn: 'تنبيه', err: 'مشكلة' }[p.st], p.iss.map(x => x[1]).join(' · ')]));
      const sheets = [{ name: 'الخطوط', rows }]; if (R.kind === 'water') sheets.push({ name: 'النقط', rows: [['رقم', 'X', 'Y', 'المنسوب', 'مصدر المنسوب', 'الطلب ل/ث', 'الضاغط م', 'الضغط م', 'الضغط بار']].concat(R.nodes.filter(n => n.links.length).map(n => [n.id, n.ll[0], n.ll[1], +n.z.toFixed(2), n.zsrc || 'مش معروف', n.dem != null ? +n.dem.toFixed(3) : '', n.H != null ? +n.H.toFixed(2) : '', n.pr != null ? +n.pr.toFixed(2) : '', n.pr != null ? +(n.pr / 10.197).toFixed(2) : ''])) });
      sheets.push({ name: 'المعاملات', rows: [['المعامل', 'القيمة']].concat(Object.keys(R.S).filter(k => k !== 'srcLL').map(k => [k, String(R.S[k])])) });
      await GV.saveFile((R.kind === 'sewer' ? 'تحليل_الصرف_' : 'تحليل_المياه_') + new Date().toISOString().slice(0, 10) + '.xlsx', await GV.xlsx(sheets)); };
    const v3 = el('button', 'chip', '🧊 اعرض ثلاثي بالنتايج'); v3.onclick = () => { sh.classList.remove('open'); GV.open3D && GV.open3D(GV.sources.flatMap(s => s.layers).filter(l => l.features.length)); };
    const cl = el('button', 'chip', '✕ شيل الألوان من الخريطة'); cl.onclick = clear; acts.append(xl, v3, cl); out.appendChild(acts); }
  GV.openHydro = k => { if (k) ST.tab = k; render(); };
  // tool tile (lands in its own hub category through GV.addTool when the hub exists)
  const bt = el('button', 'tool'); bt.innerHTML = '<span>💧</span><b>التحليل الهيدروليكي</b><small>صرف: أحمال وسرعات و d/D · مياه: ضغوط وسرعات</small>'; bt.onclick = () => GV.openHydro();
  { const t = [...document.querySelectorAll('#toolsSheet .tool b')].find(b => b.textContent === 'المشروع وفحص التعارضات'); if (t) t.parentNode.parentNode.insertBefore(bt, t.parentNode); }
  const css = document.createElement('style'); css.textContent = '.hy-tabs{display:flex;gap:6px;margin-bottom:8px}.hy-tab{flex:1;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--bg);font-weight:600}.hy-tab.on{background:var(--accent);color:#fff;border-color:var(--accent)}'
    + '.hy-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.hy-f{display:flex;flex-direction:column;gap:3px;font-size:13px}.hy-f input,.hy-f select{padding:7px 9px;border-radius:9px;border:1px solid var(--line);background:var(--bg);color:inherit;font:inherit}.hy-f small{font-size:11px;line-height:1.4}'
    + '.hy-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px;margin:12px 0}.hy-card{padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--bg);display:flex;flex-direction:column}.hy-card b{font-size:19px}.hy-card small{font-size:11.5px;color:var(--muted)}.hy-card.ok b{color:#22c55e}.hy-card.warn b{color:#f59e0b}.hy-card.err b{color:#ef4444}'
    + '.hy-list{display:flex;flex-direction:column;gap:4px;max-height:320px;overflow:auto;margin:6px 0}.hy-row{display:flex;flex-direction:column;align-items:flex-start;text-align:start;padding:7px 10px;border-radius:9px;border:1px solid var(--line);border-inline-start:4px solid #f59e0b;background:var(--bg)}.hy-row.err{border-inline-start-color:#ef4444}.hy-row small{color:var(--muted);font-size:11.5px}'
    + '.hy-pipe:not(:empty){padding:10px;border-radius:10px;background:var(--bg);border:1px solid var(--accent);line-height:1.7;font-size:13px;margin:8px 0}'
    + '.hy-leg{position:fixed;left:64px;bottom:calc(96px + var(--sb));z-index:880;display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:8px 12px;border-radius:14px;background:var(--card);box-shadow:0 6px 20px rgba(0,0,0,.3);font-size:12.5px;max-width:calc(100vw - 80px)}.hy-leg i{display:inline-block;width:12px;height:4px;border-radius:2px;margin-inline-end:4px;vertical-align:middle}.hy-leg button{width:24px;height:24px;border-radius:50%;background:var(--bg)}'
    + '@keyframes hyf{to{stroke-dashoffset:-32}}.hy-flow{animation:hyf 1.6s linear infinite}.hy-flow.f2{animation-duration:.9s}.hy-flow.f3{animation-duration:.45s}.hy-trunk{filter:drop-shadow(0 0 6px #38bdf8)}'
    + '.hy-pin{display:flex!important;align-items:center;gap:4px;white-space:nowrap;background:rgba(9,20,26,.92);color:#fff;border:1.5px solid #22c55e;border-radius:14px;padding:3px 9px 3px 6px;font-size:12px;width:auto!important;height:auto!important;transform-origin:left center;box-shadow:0 4px 12px rgba(0,0,0,.4)}.hy-pin.en{border-color:#ef4444}.hy-pin.en2{border-color:#f59e0b}.hy-pin span{font-size:15px}'
    + '.hy-run i{display:block;width:18px;height:18px;border-radius:50%;background:#38bdf8;box-shadow:0 0 0 4px rgba(56,189,248,.35),0 0 16px #38bdf8}'
    + '.hy-story{margin:10px 0;padding:10px;border-radius:12px;border:1px solid var(--accent);background:var(--bg)}.hy-st{display:flex;flex-direction:column;gap:2px;padding:6px 0;border-bottom:1px solid var(--line);line-height:1.65;font-size:13px}.hy-st:last-of-type{border:0}.hy-tr summary{cursor:pointer;padding:6px 0;color:var(--accent);font-size:13px}.hy-tr .hy-row{border-inline-start-color:#38bdf8;margin:3px 0;width:100%}'
    + '.hy-arr i{display:block;font-size:13px;line-height:14px;text-align:center;font-style:normal;text-shadow:0 0 3px #000}.hy-tip{direction:rtl;text-align:right;line-height:1.6}';
  document.head.appendChild(css);
  GV._hydro = { sewer, water, network, cfgW: () => cfg('water') };
})();
