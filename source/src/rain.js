// Rain-on-roads simulation: where does storm water run on the streets, where is it caught and where does it stand?
// 1) ground surface on the roads: a loaded elevation surface, or interpolated (IDW) from every ground level found in the data
//    (manhole cover levels, pipe ground levels, spot levels, 3D points / contour vertices)
// 2) the roads become a grid; the surface is filled (priority-flood) from the catch basins and the project edge, so every drop has a way out
// 3) each cell sends its water to its lowest neighbour (D8); water is added up downhill (flow accumulation, rational method Q = C·i·A)
// 4) catch basins take water up to their inlet capacity (extra stands around them), hollows with no basin fill up (ponding), the rest leaves the project
(function () {
  'use strict';
  const GV = window.GV; if (!GV) return; const { $, el } = GV;
  const num = v => { if (v == null || v === '') return null; const n = +String(v).replace(',', '.'); return isFinite(n) ? n : null; };
  const discOf = n => (GV.discOf ? GV.discOf(n) : 'other');
  const discL = l => (GV.discStrong && GV.discStrong(l.name)) || l.disc || discOf(l.name);
  const allLayers = () => GV.sources.flatMap(s => s.layers).filter(l => l.features && l.features.length);
  const geomOf = f => f.wgs && f.wgs.geometry;
  const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
  const fmt = (v, d) => v == null || !isFinite(v) ? '—' : (+v).toLocaleString('en', { maximumFractionDigits: d == null ? 1 : d, minimumFractionDigits: 0 });

  // ground-level attribute names (never invert levels)
  const RE_GL = /^(cover_?(level|lvl|elev(ation)?)?|cl|c_?l|rim(_?(level|elev(ation)?))?|ground(_?(level|lvl|elev(ation)?))?|gl|g_?l|ngl|egl|fgl|top_?(level|elev(ation)?)|surface_?(level|elev(ation)?)|road_?(level|elev(ation)?)|spot_?(level|height)?|finished_?level|منسوب_?الارض|منسوب_?الغطاء|منسوب_?الطريق)$/i;
  const RE_SG = /^(start_?pipe_?ground_?elevation|startpipegroundelevation|us_?(gl|ground(_?level)?|cover(_?level)?)|start_?(gl|ground(_?level)?))$/i;
  const RE_EG = /^(end_?pipe_?ground_?elevation|endpipegroundelevation|ds_?(gl|ground(_?level)?|cover(_?level)?)|end_?(gl|ground(_?level)?))$/i;
  const RE_ZLAYER = /contour|كنتور|spot|level|منسوب|survey|مساح|elev|tin|topo|ngl|road_?prof/i;
  const RE_BASIN = /catch|basin|inlet|gull(y|ey)|grat|مصيد|مصائد|بالوع|كاتش|مصرف_?سطحي/i;
  const pick = (p, re) => { const k = Object.keys(p || {}).find(x => re.test(x)); return k ? num(p[k]) : null; };

  /* ---------------- data discovery ---------------- */
  // road layers: centre lines are the safest (buffered to the road width); otherwise road polygons; otherwise edges / kerbs.
  // CAD sheets carry lots of "road" layers that are not the road itself (profiles, grids, text, title blocks): those are skipped.
  const RE_RJUNK = /prof|text|txt|titl|ttlb|grid|tick|band|name|stan|diag|label|anno|view|dim|hatch|sign|mark|hump|tactile|ramp|pattern|patt|flooring|pnts|node/i;
  const RE_RCL = /cntr|centre?_?line|center|(^|[^a-z])cl([^a-z]|$)|rd[-_ ]?cl|محور/i;
  const RE_REDGE = /eop|edge.?of.?pav|asphalt|اسفلت|أسفلت|road.?edge|carriage/i;
  const roadKind = l => RE_RCL.test(l.name) ? 'cl' : RE_REDGE.test(l.name) ? 'edge' : discL(l) === 'kerb' ? 'kerb' : 'road';
  const walkG = (g, fn) => { if (!g) return; const t = g.type, c = g.coordinates; if (t === 'Point') fn(c); else if (t === 'MultiPoint' || t === 'LineString') c.forEach(fn); else if (t === 'MultiLineString' || t === 'Polygon') c.forEach(r => r.forEach(fn)); else if (t === 'MultiPolygon') c.forEach(p => p.forEach(r => r.forEach(fn))); else if (t === 'GeometryCollection') g.geometries.forEach(x => walkG(x, fn)); };
  function refBox(ls) { const ref = []; ls.forEach(l => l.features.forEach(f => walkG(geomOf(f), c => ref.push(c)))); if (ref.length < 3) return null; let a = 1e9, b = 1e9, c2 = -1e9, d = -1e9; ref.forEach(c => { if (c[0] < a) a = c[0]; if (c[1] < b) b = c[1]; if (c[0] > c2) c2 = c[0]; if (c[1] > d) d = c[1]; }); const m = 300 / 111320; return [a - m, b - m, c2 + m, d + m]; }
  const inBoxF = (box, f) => { if (!box) return true; let hit = false; walkG(geomOf(f), c => { if (!hit && c[0] >= box[0] && c[0] <= box[2] && c[1] >= box[1] && c[1] <= box[3]) hit = true; }); return hit; };
  const nearShare = (box, l) => { if (!box) return 1; const fs = l.features.filter(f => geomOf(f)); if (!fs.length) return 0; const smp = fs.length > 300 ? fs.filter((f, i) => i % Math.ceil(fs.length / 300) === 0) : fs; return smp.filter(f => inBoxF(box, f)).length / smp.length; };
  function detect() {
    const ls = allLayers(); let road = [], basin = [], lev = [];
    ls.forEach(l => { const d = discL(l); const g0 = l.features.find(f => geomOf(f)); const gt = g0 ? geomOf(g0).type : '';
      if ((d === 'road' || d === 'kerb' || RE_REDGE.test(l.name)) && !RE_RJUNK.test(l.name.split('$').pop()) && !/Point/.test(gt)) road.push(l);
      if (RE_BASIN.test(l.name) && !/LineString/.test(gt) && !/connection|line|lateral/i.test(l.name)) basin.push(l);
      if (levelCount(l) > 0) lev.push(l); });
    { const box = refBox(lev.concat(basin)); road = road.filter(l => nearShare(box, l) > 0.3); } // CAD often has alignments / profiles drawn away from the plan
    const cl = road.filter(l => roadKind(l) === 'cl'), poly = road.filter(l => l.features.some(f => geomOf(f) && /Polygon/.test(geomOf(f).type)));
    if (cl.length) road = cl; else if (poly.length) road = poly; else { const ed = road.filter(l => roadKind(l) === 'edge'); if (ed.length) road = ed; }
    return { road, basin, lev };
  }
  function levelCount(l) { let n = 0; for (const f of l.features.slice(0, 400)) { const g = geomOf(f); if (!g) continue; const p = f.properties || {};
      if (/Point/.test(g.type) && (pick(p, RE_GL) != null || zOf(g.coordinates) != null)) n++;
      else if (/LineString/.test(g.type) && (pick(p, RE_SG) != null || pick(p, RE_EG) != null)) n++;
      else if (/LineString/.test(g.type) && RE_ZLAYER.test(l.name)) n++; }
    return n; }
  const zOf = c => (Array.isArray(c) && c.length > 2 && isFinite(c[2]) && c[2] !== 0) ? +c[2] : null;

  /* ---------------- the simulation ---------------- */
  function simulate(S) {
    const t0 = performance.now();
    const roadLs = S.road, basLs = S.basin, levLs = S.lev;
    // ---- local metric frame
    const llAll = []; const pushLL = c => { if (c && isFinite(c[0]) && isFinite(c[1])) llAll.push(c); };
    const walk = (g, fn) => { if (!g) return; const t = g.type, c = g.coordinates; if (t === 'Point') fn(c); else if (t === 'MultiPoint' || t === 'LineString') c.forEach(fn); else if (t === 'MultiLineString' || t === 'Polygon') c.forEach(r => r.forEach(fn)); else if (t === 'MultiPolygon') c.forEach(p => p.forEach(r => r.forEach(fn))); else if (t === 'GeometryCollection') g.geometries.forEach(x => walk(x, fn)); };
    const maskLs = roadLs.length ? roadLs : S.fallback;
    const keepBox = refBox(levLs.concat(basLs)); const inBox = f => inBoxF(keepBox, f);
    const maskF = new Map(maskLs.map(l => [l, l.features.filter(f => geomOf(f) && inBox(f))]));
    maskLs.forEach(l => maskF.get(l).forEach(f => walk(geomOf(f), pushLL)));
    if (!llAll.length) throw new Error('مفيش طرق ولا شبكات جنب المناسيب أرسم عليها المحاكاة.');
    let lo0 = 0, la0 = 0; llAll.forEach(c => { lo0 += c[0]; la0 += c[1]; }); lo0 /= llAll.length; la0 /= llAll.length;
    const kx = Math.cos(la0 * Math.PI / 180) * 111320, ky = 110540;
    const XY = c => [(c[0] - lo0) * kx, (c[1] - la0) * ky]; const LL = (x, y) => [lo0 + x / kx, la0 + y / ky];
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18; llAll.forEach(c => { const p = XY(c); if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; });
    const pad = S.halfW + 10; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    let cs = S.cell > 0 ? S.cell : Math.max(1, Math.round(Math.sqrt((x1 - x0) * (y1 - y0) / 350000) * 2) / 2);
    while ((x1 - x0) / cs * (y1 - y0) / cs > 1.6e6) cs *= 1.25;
    const W = Math.ceil((x1 - x0) / cs), H = Math.ceil((y1 - y0) / cs), N = W * H; const A = cs * cs;
    // ---- road mask (drawn on a canvas: polygons filled, lines stroked to the road width)
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    const P = c => { const p = XY(c); return [(p[0] - x0) / cs, (y1 - p[1]) / cs]; };
    maskLs.forEach(l => { maskF.get(l).forEach(f => { const gg = geomOf(f); if (!gg) return;
      const ring = r => { r.forEach((c, i) => { const q = P(c); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); };
      const line = (r, w) => { g.lineWidth = Math.max(1, 2 * w / cs); g.beginPath(); r.forEach((c, i) => { const q = P(c); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.stroke(); };
      const rk = roadKind(l); const lw = !roadLs.length ? S.halfW + 3 : (rk === 'kerb' || rk === 'edge') ? Math.max(2.5, S.halfW * 0.6) : S.halfW;
      if (gg.type === 'Polygon') { g.beginPath(); gg.coordinates.forEach(ring); g.fill('evenodd'); }
      else if (gg.type === 'MultiPolygon') { gg.coordinates.forEach(pp => { g.beginPath(); pp.forEach(ring); g.fill('evenodd'); }); }
      else if (gg.type === 'LineString') line(gg.coordinates, lw); else if (gg.type === 'MultiLineString') gg.coordinates.forEach(r => line(r, lw)); }); });
    const img = g.getImageData(0, 0, W, H).data; const road = new Uint8Array(N); let nRoad = 0;
    for (let i = 0; i < N; i++) if (img[i * 4 + 3] > 60) road[i] = 1;
    if (roadLs.length && !roadLs.some(l => roadKind(l) === 'cl' || l.features.some(f => geomOf(f) && /Polygon/.test(geomOf(f).type)))) { // edges only → close the gap between the two sides
      const r = Math.max(1, Math.ceil(S.halfW * 0.8 / cs)); const tmp = new Uint8Array(N);
      const pass = (src, dst, dil) => { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let v = dil ? 0 : 1; for (let a = -r; a <= r && (dil ? !v : v); a++) { const ii = i + a; const s2 = ii < 0 || ii >= W ? 0 : src[j * W + ii]; if (dil ? s2 : !s2) v = dil ? 1 : 0; } dst[j * W + i] = v; } };
      const passV = (src, dst, dil) => { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let v = dil ? 0 : 1; for (let a = -r; a <= r && (dil ? !v : v); a++) { const jj = j + a; const s2 = jj < 0 || jj >= H ? 0 : src[jj * W + i]; if (dil ? s2 : !s2) v = dil ? 1 : 0; } dst[j * W + i] = v; } };
      pass(road, tmp, true); passV(tmp, road, true); pass(road, tmp, false); passV(tmp, road, false); }
    for (let i = 0; i < N; i++) if (road[i]) nRoad++;
    if (!nRoad) throw new Error('مفيش ولا خلية طريق — اتأكد من طبقة الطرق.');
    // ---- ground levels
    const pts = []; // [x, y, z]
    const addP = (c, z) => { if (z == null || !isFinite(z)) return; const p = XY(c); pts.push([p[0], p[1], z]); };
    levLs.forEach(l => { const zl = RE_ZLAYER.test(l.name) && !/^(water|sewer|storm|irrig|power|light|tele|gas)$/.test(discL(l));
      l.features.forEach(f => { const gg = geomOf(f); if (!gg) return; const p = f.properties || {};
        if (/Point/.test(gg.type)) { const z = pick(p, RE_GL); const cs2 = gg.type === 'Point' ? [gg.coordinates] : gg.coordinates; cs2.forEach(c => addP(c, z != null ? z : zOf(c))); return; }
        if (/LineString/.test(gg.type)) { const parts = gg.type === 'LineString' ? [gg.coordinates] : gg.coordinates; const sg = pick(p, RE_SG), eg = pick(p, RE_EG);
          parts.forEach(c => { if (c.length < 2) return;
            if (sg != null && eg != null) { // densify along the pipe: utility mains run under the road
              const a = XY(c[0]), b = XY(c[c.length - 1]); let Lt = 0; const cum = [0]; for (let i = 1; i < c.length; i++) { const u = XY(c[i - 1]), v = XY(c[i]); Lt += Math.hypot(v[0] - u[0], v[1] - u[1]); cum.push(Lt); }
              const step = Math.max(cs * 2, 8); for (let s = 0; s <= Lt; s += step) { let k = 1; while (k < cum.length - 1 && cum[k] < s) k++; const u = XY(c[k - 1]), v = XY(c[k]); const t = cum[k] > cum[k - 1] ? (s - cum[k - 1]) / (cum[k] - cum[k - 1]) : 0; pts.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, sg + (eg - sg) * (Lt ? s / Lt : 0)]); }
              void a; void b; }
            else { if (sg != null) addP(c[0], sg); if (eg != null) addP(c[c.length - 1], eg); if (zl) c.forEach(q => addP(q, zOf(q))); } }); } }); });
    // drop implausible levels (typos like 6775 instead of 677.5, zeros)
    let surf = S.surface || null; let usedPts = 0, dropped = 0;
    if (!surf) {
      if (pts.length < 3) throw new Error('محتاج 3 نقط منسوب على الأقل (منسوب غطا المنهولات أو منسوب أرض في الخطوط أو نقط مساحية) — أو افتح سطح أرض (DEM/TIN).');
      const zs = pts.map(p => p[2]).sort((a, b) => a - b); const med = zs[zs.length >> 1]; const q1 = zs[Math.floor(zs.length * 0.1)], q9 = zs[Math.floor(zs.length * 0.9)]; const spread = Math.max(15, (q9 - q1) * 2.5);
      for (let i = pts.length - 1; i >= 0; i--) if (Math.abs(pts[i][2] - med) > spread) { pts.splice(i, 1); dropped++; }
      // average points that sit on the same spot
      const M = new Map(); pts.forEach(p => { const k = Math.round(p[0] / 0.5) + ',' + Math.round(p[1] / 0.5); const o = M.get(k); if (o) { o[2] += p[2]; o[3]++; } else M.set(k, [p[0], p[1], p[2], 1]); });
      pts.length = 0; M.forEach(o => pts.push([o[0], o[1], o[2] / o[3]])); usedPts = pts.length;
    }
    // ---- surface on road cells
    const Z = new Float64Array(N).fill(NaN); const Dn = new Float32Array(N); // distance to the nearest level point (how much we can trust the ground there)
    if (surf) { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (!road[k]) continue; const ll = LL(x0 + (i + 0.5) * cs, y1 - (j + 0.5) * cs); const v = surf.sample(ll[0], ll[1]); if (v != null && isFinite(v)) Z[k] = v; } }
    else { const B = 40, bins = new Map(); pts.forEach((p, n) => { const k = Math.floor(p[0] / B) + ',' + Math.floor(p[1] / B); (bins.get(k) || bins.set(k, []).get(k)).push(n); });
      const near = (x, y) => { const bi = Math.floor(x / B), bj = Math.floor(y / B); let found = []; for (let r = 0; r < 40; r++) { for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const L2 = bins.get((bi + a) + ',' + (bj + b)); if (L2) L2.forEach(n => found.push(n)); } if (found.length >= 8 && r >= 1) break; } return found; };
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (!road[k]) continue; const x = x0 + (i + 0.5) * cs, y = y1 - (j + 0.5) * cs;
        const cand = near(x, y).map(n => { const p = pts[n]; return [Math.hypot(p[0] - x, p[1] - y), p[2]]; }).sort((a, b) => a[0] - b[0]).slice(0, 8);
        if (!cand.length) continue; Dn[k] = cand[0][0]; if (cand[0][0] < 0.3) { Z[k] = cand[0][1]; continue; } let sw = 0, sz = 0; cand.forEach(([d, z]) => { const w = 1 / (d * d); sw += w; sz += w * z; }); Z[k] = sz / sw; } }
    for (let k = 0; k < N; k++) if (road[k] && !isFinite(Z[k])) road[k] = 0;
    // ---- catch basins → cells
    const bas = []; const basAt = new Int32Array(N).fill(-1); const rC = Math.max(1, Math.round(S.capR / cs));
    basLs.forEach(l => l.features.forEach((f, fi) => { const gg = geomOf(f); if (!gg) return; let c = null;
      if (gg.type === 'Point') c = gg.coordinates; else if (gg.type === 'MultiPoint') c = gg.coordinates[0]; else { const arr = []; walk(gg, q => arr.push(q)); if (arr.length) c = [arr.reduce((a, q) => a + q[0], 0) / arr.length, arr.reduce((a, q) => a + q[1], 0) / arr.length]; }
      if (!c) return; const p = XY(c); if (bas.some(o => Math.hypot(o.xy[0] - p[0], o.xy[1] - p[1]) < Math.max(1.5, S.capR * 0.6))) return; const i = Math.floor((p[0] - x0) / cs), j = Math.floor((y1 - p[1]) / cs); if (i < 0 || j < 0 || i >= W || j >= H) return;
      // snap to the lowest road cell around it (a basin sits at the gutter)
      let best = -1; for (let b = -rC - 1; b <= rC + 1; b++) for (let a = -rC - 1; a <= rC + 1; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue; const kk = jj * W + ii; if (!road[kk]) continue; if (best < 0 || Z[kk] < Z[best]) best = kk; }
      if (best < 0) return; const p0 = f.properties || {}; const id = p0.CATCHBASIN_ID || p0.CB_ID || p0.ID || p0.NAME || p0.Name || (l.name + ' #' + (fi + 1));
      const b = { id: String(id), k: best, ll: c, xy: p, q: 0, cap: 0, over: 0 }; bas.push(b);
      for (let bb = -rC; bb <= rC; bb++) for (let aa = -rC; aa <= rC; aa++) { const ii = (best % W) + aa, jj = Math.floor(best / W) + bb; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue; const kk = jj * W + ii; if (road[kk] && basAt[kk] < 0 && aa * aa + bb * bb <= rC * rC) basAt[kk] = bas.length - 1; } }));
    // ---- seeds: basins + where the roads leave the drawn area
    const edge = new Uint8Array(N);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (!road[k]) continue; if (i < 2 || j < 2 || i >= W - 2 || j >= H - 2) edge[k] = 1; }
    // roads that end at the extent of the data (a road continuing out of the project) are exits too
    { const ext = (S.exitDist || 25) / cs; let rx0 = W, ry0 = H, rx1 = 0, ry1 = 0; for (let k = 0; k < N; k++) if (road[k]) { const i = k % W, j = (k / W) | 0; if (i < rx0) rx0 = i; if (i > rx1) rx1 = i; if (j < ry0) ry0 = j; if (j > ry1) ry1 = j; }
      for (let k = 0; k < N; k++) if (road[k]) { const i = k % W, j = (k / W) | 0; if (i - rx0 < ext * 0.2 || rx1 - i < ext * 0.2 || j - ry0 < ext * 0.2 || ry1 - j < ext * 0.2) edge[k] = 1; } }
    // ---- priority-flood fill (+ε) so every cell drains to a seed; hollows without a basin show as ponds
    const F = new Float64Array(N); const done = new Uint8Array(N); const heap = []; const eps = 1e-5;
    const hpush = (k, z) => { heap.push([z, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const hpop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    for (let k = 0; k < N; k++) if (road[k] && (edge[k] || basAt[k] >= 0)) { F[k] = Z[k]; done[k] = 1; hpush(k, Z[k]); }
    const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1], DD = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
    const flood = () => { while (heap.length) { const [z, k] = hpop(); const i = k % W, j = (k / W) | 0; for (let d = 0; d < 8; d++) { const ii = i + DI[d], jj = j + DJ[d]; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue; const kk = jj * W + ii; if (!road[kk] || done[kk]) continue; done[kk] = 1; F[kk] = Math.max(Z[kk], z + eps); hpush(kk, F[kk]); } } };
    flood();
    // road pieces with no basin and no exit: their lowest cell holds all their water
    const closedLow = [];
    for (;;) { let lo = -1; for (let k = 0; k < N; k++) if (road[k] && !done[k] && (lo < 0 || Z[k] < Z[lo])) lo = k; if (lo < 0) break; F[lo] = Z[lo]; done[lo] = 1; closedLow.push(lo); hpush(lo, Z[lo]); flood(); }
    // ---- D8 on the filled surface
    const rcv = new Int32Array(N).fill(-1);
    for (let k = 0; k < N; k++) { if (!road[k] || basAt[k] >= 0 || edge[k]) continue; const i = k % W, j = (k / W) | 0; let best = -1, bs = 0;
      for (let d = 0; d < 8; d++) { const ii = i + DI[d], jj = j + DJ[d]; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue; const kk = jj * W + ii; if (!road[kk]) continue; const s = (F[k] - F[kk]) / DD[d]; if (s > bs) { bs = s; best = kk; } }
      rcv[k] = best; }
    // ---- flow accumulation (rational method), high → low
    const q0 = S.C * S.i * A / 3600; // L/s per cell
    const order = []; for (let k = 0; k < N; k++) if (road[k]) order.push(k); order.sort((a, b) => F[b] - F[a]);
    const Q = new Float64Array(N); order.forEach(k => { Q[k] += q0; const r = rcv[k]; if (r >= 0) Q[r] += Q[k]; });
    // ---- ends
    const T = S.dur * 60; // s
    bas.forEach(b => { b.q = 0; }); order.forEach(k => { if (basAt[k] >= 0 && rcv[k] < 0) bas[basAt[k]].q += Q[k]; });
    // water reaching a basin's cells but not its centre cell is still that basin's
    bas.forEach(b => { b.cap = Math.min(b.q, S.capQ); b.over = Math.max(0, b.q - S.capQ); });
    const exits = []; { const seen = new Uint8Array(N); order.forEach(k => { if (!edge[k] || rcv[k] >= 0 || seen[k] || basAt[k] >= 0) return; // group neighbouring exit cells
        const grp = [k]; seen[k] = 1; for (let n = 0; n < grp.length; n++) { const c = grp[n], i = c % W, j = (c / W) | 0; for (let d = 0; d < 8; d++) { const ii = i + DI[d], jj = j + DJ[d]; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue; const kk = jj * W + ii; if (edge[kk] && !seen[kk] && basAt[kk] < 0 && road[kk]) { seen[kk] = 1; grp.push(kk); } } }
        const q = grp.reduce((a, c) => a + Q[c], 0); if (q < q0 * 3) return; const m = grp.reduce((a, c) => Q[c] > Q[a] ? c : a, grp[0]); exits.push({ k: m, q }); }); }
    // ponds: hollows that the fill had to raise (no basin inside)
    const ponds = []; let far = 0; { const seen = new Uint8Array(N); for (let k = 0; k < N; k++) { if (!road[k] || seen[k] || F[k] - Z[k] < S.minDepth) continue;
        const grp = [k]; seen[k] = 1; for (let n = 0; n < grp.length; n++) { const c = grp[n], i = c % W, j = (c / W) | 0; for (let d = 0; d < 8; d++) { const ii = i + DI[d], jj = j + DJ[d]; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue; const kk = jj * W + ii; if (road[kk] && !seen[kk] && F[kk] - Z[kk] >= S.minDepth * 0.5) { seen[kk] = 1; grp.push(kk); } } }
        const low = grp.reduce((a, c) => Z[c] < Z[a] ? c : a, grp[0]); const spill = grp.reduce((a, c) => Math.max(a, F[c]), -1e9); const cap = grp.reduce((a, c) => a + Math.max(0, F[c] - Z[c]) * A, 0);
        const qin = grp.reduce((a, c) => Math.max(a, Q[c]), 0); const vin = qin * T / 1000; // m³
        // level reached by the incoming volume
        let hi = spill, lo = Z[low], h = spill; if (vin < cap) { for (let it = 0; it < 40; it++) { h = (lo + hi) / 2; const v = grp.reduce((a, c) => a + Math.max(0, h - Z[c]) * A, 0); if (v > vin) hi = h; else lo = h; } }
        const wet = grp.filter(c => h - Z[c] > 0.005).length * A; if ((h - Z[low]) < S.minDepth) continue;
        if (!surf && Dn[low] > S.maxGap) { far++; continue; }
        ponds.push({ k: low, cells: grp, depth: h - Z[low], full: vin >= cap, cap, vin, qin, area: wet, spillDepth: spill - Z[low] }); } }
    closedLow.forEach(k => { if (!ponds.some(p => p.cells.indexOf(k) >= 0)) ponds.push({ k, cells: [k], depth: null, full: true, cap: 0, vin: Q[k] * T / 1000, qin: Q[k], area: A, closed: true }); });
    ponds.sort((a, b) => b.vin - a.vin); bas.sort((a, b) => b.q - a.q); exits.sort((a, b) => b.q - a.q);
    // highest point and the longest path from it
    let top = order[0]; const path = []; { let k = top; const seen = new Set(); while (k >= 0 && !seen.has(k) && path.length < 20000) { seen.add(k); path.push(k); k = rcv[k]; } }
    const totQ = q0 * nRoad; const capQ = bas.reduce((a, b) => a + b.cap, 0), overQ = bas.reduce((a, b) => a + b.over, 0), exQ = exits.reduce((a, e) => a + e.q, 0);
    const cellLL = k => LL(x0 + ((k % W) + 0.5) * cs, y1 - (((k / W) | 0) + 0.5) * cs);
    return { W, H, cs, A, road, Z, F, Q, rcv, order, bas, ponds, exits, path, top, nRoad, totQ, capQ, overQ, exQ, q0, T, S, usedPts, dropped, surfName: surf && surf.name, far, cellLL, ms: Math.round(performance.now() - t0), x0, y1, LL, kx, ky, lo0, la0 };
  }

  /* ---------------- drawing on the map ---------------- */
  let R = null, cvs = null, anim = null, parts = [], drops = [];
  function overlay() {
    if (cvs) return cvs; const map = GV.map; cvs = document.createElement('canvas'); cvs.className = 'rain-cv'; map.getContainer().appendChild(cvs);
    const size = () => { const s = map.getSize(); const d = window.devicePixelRatio || 1; cvs.width = s.x * d; cvs.height = s.y * d; cvs.style.width = s.x + 'px'; cvs.style.height = s.y + 'px'; };
    size(); map.on('resize', size); map.on('move zoom resize', () => { if (!anim) draw(); }); return cvs;
  }
  const qCol = (q, mx) => { const t = Math.min(1, Math.log(1 + q) / Math.log(1 + mx)); const a = [125, 211, 252], b = [29, 78, 216]; return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')'; };
  function draw(now) {
    if (!R || !cvs) return; const map = GV.map, d = window.devicePixelRatio || 1, g = cvs.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, cvs.width, cvs.height);
    const pt = ll => map.latLngToContainerPoint([ll[1], ll[0]]); const z = map.getZoom(); const pxPerM = (() => { const a = pt(R.cellLL(R.order[0])), b = map.latLngToContainerPoint([R.cellLL(R.order[0])[1], R.cellLL(R.order[0])[0] + 10 / R.kx]); return Math.hypot(b.x - a.x, b.y - a.y) / 10; })();
    // ponds
    g.fillStyle = 'rgba(239,68,68,.45)'; const cpx = Math.max(1.5, R.cs * pxPerM + 0.6);
    R.ponds.forEach(p => p.cells.forEach(k => { if (R.F[k] - R.Z[k] < 0.01) return; const q = pt(R.cellLL(k)); g.fillRect(q.x - cpx / 2, q.y - cpx / 2, cpx, cpx); }));
    // flow lines (cells with enough water)
    const mx = R.Q.reduce((a, v) => v > a ? v : a, 0); const thr = Math.max(R.q0 * 6, mx * 0.004) * (z >= 18 ? 0.4 : z >= 16 ? 1 : 3);
    g.lineCap = 'round';
    for (const k of R.order) { const r = R.rcv[k]; if (r < 0 || R.Q[k] < thr) continue; const a = pt(R.cellLL(k)), b = pt(R.cellLL(r)); if ((a.x < -20 && b.x < -20) || (a.y < -20 && b.y < -20) || (a.x > cvs.width / d + 20 && b.x > cvs.width / d + 20)) continue;
      g.strokeStyle = qCol(R.Q[k], mx); g.lineWidth = Math.min(9, 1 + Math.log(1 + R.Q[k] / R.q0) * 0.55); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
    // moving water
    if (anim) { g.fillStyle = 'rgba(224,242,254,.95)'; parts.forEach(p => { const q = pt(p.ll); g.beginPath(); g.arc(q.x, q.y, 1.8, 0, 6.3); g.fill(); });
      g.strokeStyle = 'rgba(186,230,253,.55)'; g.lineWidth = 1; drops.forEach(r => { g.beginPath(); g.moveTo(r.x, r.y); g.lineTo(r.x - 2, r.y + 9); g.stroke(); }); }
    // ends
    R.bas.forEach(b => { const q = pt(b.ll); const rr = b.q > 0.05 ? Math.min(11, 3.5 + Math.sqrt(b.q) * 0.9) : 2.5; g.beginPath(); g.arc(q.x, q.y, rr, 0, 6.3); g.fillStyle = b.over > 0.05 ? 'rgba(249,115,22,.85)' : b.q > 0.05 ? 'rgba(34,197,94,.85)' : 'rgba(148,163,184,.55)'; g.fill(); if (b.q > 0.05) { g.lineWidth = 1.2; g.strokeStyle = '#fff'; g.stroke(); } });
    R.exits.forEach(e => { const q = pt(R.cellLL(e.k)); g.font = '18px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('↗', q.x, q.y); });
    { const q = pt(R.cellLL(R.top)); g.beginPath(); g.arc(q.x, q.y, 7, 0, 6.3); g.fillStyle = '#facc15'; g.fill(); g.strokeStyle = '#111'; g.lineWidth = 2; g.stroke(); }
    if (z >= 16) { g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.direction = 'rtl'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.8)';
      R.ponds.slice(0, 40).forEach((p, n) => { const q = pt(R.cellLL(p.k)); const t = 'تجمع ' + (n + 1) + (p.depth != null ? ' (' + fmt(p.depth * 100, 0) + ' سم)' : ''); g.strokeText(t, q.x, q.y - 12); g.fillStyle = '#fecaca'; g.fillText(t, q.x, q.y - 12); }); }
  }
  function startAnim() {
    if (!R) return; stopAnim(); overlay(); const map = GV.map; const s = map.getSize();
    const roadCells = R.order; const n = Math.min(2500, Math.max(300, roadCells.length / 25));
    const spawn = () => { const k = roadCells[(Math.random() * roadCells.length) | 0]; return { k, t: 0, ll: R.cellLL(k), life: 0 }; };
    parts = Array.from({ length: n }, spawn); drops = Array.from({ length: 160 }, () => ({ x: Math.random() * s.x, y: Math.random() * s.y }));
    let last = performance.now();
    const step = now => { const dt = Math.min(0.06, (now - last) / 1000); last = now; const sz = map.getSize();
      parts.forEach((p, i) => { const r = R.rcv[p.k]; p.life += dt; if (r < 0 || p.life > 25) { if (Math.random() < 0.04 || p.life > 25) parts[i] = spawn(); return; }
        const v = 4 + Math.min(10, Math.log(1 + R.Q[p.k] / R.q0) * 1.6); p.t += dt * v / R.cs; while (p.t >= 1 && R.rcv[p.k] >= 0) { p.t -= 1; p.k = R.rcv[p.k]; }
        const a = R.cellLL(p.k), r2 = R.rcv[p.k]; if (r2 >= 0) { const b = R.cellLL(r2); p.ll = [a[0] + (b[0] - a[0]) * p.t, a[1] + (b[1] - a[1]) * p.t]; } else p.ll = a; });
      drops.forEach(r => { r.y += 520 * dt; r.x -= 110 * dt; if (r.y > sz.y) { r.y = -10; r.x = Math.random() * (sz.x + 100); } });
      draw(now); anim = requestAnimationFrame(step); };
    anim = requestAnimationFrame(step); }
  function stopAnim() { if (anim) cancelAnimationFrame(anim); anim = null; parts = []; drops = []; draw(); }
  function clearAll() { stopAnim(); R = null; if (cvs) { cvs.getContext('2d').clearRect(0, 0, cvs.width, cvs.height); } const lg = $('#rainLeg'); if (lg) lg.remove(); }
  function legend() { let lg = $('#rainLeg'); if (lg) lg.remove(); lg = el('div', 'hy-leg'); lg.id = 'rainLeg';
    lg.innerHTML = '<b>🌧 المطر على الطرق</b><span><i style="background:#facc15"></i>أعلى نقطة (البداية)</span><span><i style="background:linear-gradient(90deg,#7dd3fc,#1d4ed8)"></i>مسار المية (كل ما يغمق المية أكتر)</span><span><i style="background:#22c55e;border-radius:50%"></i>مصيدة بتاخد المية</span><span><i style="background:#f97316;border-radius:50%"></i>مصيدة مش ملاحقة (المية بتقف حواليها)</span><span><i style="background:#ef4444"></i>تجمع مياه (مفيش مصيدة)</span><span>↗ المية بتخرج برا المشروع</span>';
    const x = el('button', 'icon-btn small', '✕'); x.onclick = clearAll; lg.appendChild(x); document.body.appendChild(lg); }
  function flyTo(k, z) { const ll = R.cellLL(k); GV.map.setView([ll[1], ll[0]], Math.max(GV.map.getZoom(), z || 18)); }

  /* ---------------- panel ---------------- */
  const sh = el('div', 'sheet panel right'); sh.id = 'rainSheet';
  sh.innerHTML = '<div class="grab"></div><div class="sh-head"><h2>🌧 محاكاة المطر على الطرق</h2><button class="icon-btn" data-close>✕</button></div><div class="sh-body" id="rainBody"></div>';
  document.body.appendChild(sh); sh.querySelector('[data-close]').onclick = () => sh.classList.remove('open');
  const DEF = { i: 40, dur: 30, C: 0.9, capQ: 30, halfW: 7, capR: 3, cell: 0, minDepth: 0.03, exitDist: 25, maxGap: 80 };
  const cfg = () => { try { return Object.assign({}, DEF, JSON.parse(GV.store.get('gv_rain') || '{}')); } catch (e) { return Object.assign({}, DEF); } };
  const saveCfg = S => { const u = {}; Object.keys(DEF).forEach(k => { if (S[k] !== DEF[k]) u[k] = S[k]; }); GV.store.set('gv_rain', JSON.stringify(u)); };
  const PK = { road: null, basin: null, lev: null, surf: '' };
  function render() {
    const b = $('#rainBody'); b.textContent = ''; const S = cfg(); const det = detect(); const ls = allLayers();
    ['road', 'basin', 'lev'].forEach(k => { if (PK[k]) PK[k] = PK[k].filter(l => ls.indexOf(l) >= 0); if (!PK[k] || !PK[k].length) PK[k] = det[k].slice(); });
    b.appendChild(el('div', 'muted small', 'المطر بينزل على الطرق، وكل نقطة مية بتمشي ناحية الأوطى منها لحد ما توصل مصيدة سيول، أو تتجمع في حتة واطية ملهاش مصيدة، أو تخرج برا المشروع. مستوى الأرض بيتاخد من سطح أرض لو مفتوح، أو من مناسيب الأرض اللي في الداتا (غطا المنهولات، منسوب الأرض في الخطوط، نقط مساحية).'));
    const step = (t, open) => { const d = el('details', 'step'); d.open = open !== false; d.appendChild(el('summary', null, t)); b.appendChild(d); return d; };
    const pickList = (title, key, hint) => { const d = step(title); const box = el('div', 'cklist rain-ck');
      if (!ls.length) box.appendChild(el('div', 'muted small', 'مفيش طبقات مفتوحة.'));
      const rows = ls.slice().sort((a, b2) => (PK[key].indexOf(b2) >= 0) - (PK[key].indexOf(a) >= 0)); rows.slice(0, 80).forEach(l => { const lab = el('label', 'ck'); const c = el('input'); c.type = 'checkbox'; c.checked = PK[key].indexOf(l) >= 0; c.onchange = () => { if (c.checked) PK[key].push(l); else PK[key] = PK[key].filter(x => x !== l); };
        lab.append(c, el('span', null, l.name), el('small', 'muted', ' · ' + l.features.length.toLocaleString('en'))); box.appendChild(lab); });
      d.appendChild(box); if (hint) d.appendChild(el('div', 'muted small', hint)); return d; };
    pickList('1 · الطرق (' + PK.road.length + ' طبقة)', 'road', PK.road.length ? 'اخترت تلقائي ' + (PK.road.some(l => roadKind(l) === 'cl') ? 'محور الطريق (بيتعرض بعرض الطريق اللي في الإعدادات)' : 'حدود الطرق') + '. طبقات البروفايل والنصوص والجريد اتشالت. مضلعات الطرق بتتملي، والخطوط بتتعرض بعرض الطريق.' : '⚠️ ملقتش طبقة طرق — هعتبر الطريق ماشي فوق خطوط الشبكات (المواسير بتمشي تحت الطرق). لو عندك طبقة طرق علّم عليها.');
    pickList('2 · مصايد السيول (' + PK.basin.length + ' طبقة)', 'basin', 'كل مصيدة بتاخد المية لحد سعتها، والزيادة بتقف حواليها.');
    pickList('3 · المناسيب (' + PK.lev.length + ' طبقة)', 'lev', 'أي طبقة فيها منسوب أرض: غطا المنهولات (COVER_LEVEL)، منسوب الأرض في الخطوط، نقط مساحية، كنتور ثلاثي الأبعاد.');
    if (GV.surfaces && GV.surfaces.length) { const d = el('label', 'hy-f'); const s = el('select'); const o = el('option', null, 'من مناسيب الداتا (تلقائي)'); o.value = ''; s.appendChild(o); GV.surfaces.forEach((x, n) => { const oo = el('option', null, '🗻 ' + (x.name || ('سطح ' + (n + 1)))); oo.value = String(n); s.appendChild(oo); }); s.value = PK.surf; s.onchange = () => { PK.surf = s.value; }; d.append(el('span', null, 'سطح الأرض'), s); b.appendChild(d); }
    const s4 = step('4 · المطر والإعدادات'); const gr = el('div', 'hy-grid');
    const inp = (lab, k, why, st) => { const r = el('label', 'hy-f'); const i = el('input'); i.type = 'number'; i.step = st || 'any'; i.value = S[k]; i.onchange = () => { S[k] = +i.value; saveCfg(S); }; r.append(el('span', null, lab), i); if (why) r.appendChild(el('small', 'muted', why)); gr.appendChild(r); };
    inp('شدة المطر (مم/ساعة)', 'i', 'خد الرقم من تصميم المشروع (فترة التكرار). مطرة متوسطة 20 · قوية 40–60 · عاصفة 80+'); inp('مدة المطرة (دقيقة)', 'dur', 'بتحدد كمية المية اللي بتتجمع');
    inp('معامل الجريان C', 'C', 'نسبة المطر اللي بتجري: أسفلت 0.85–0.95'); inp('سعة المصيدة (لتر/ث)', 'capQ', 'المصيدة الواحدة بتاخد كام لتر في الثانية — من كتالوج الجريلة (عادة 20–40)');
    inp('نص عرض الطريق (م)', 'halfW', 'للطرق المرسومة خطوط: 7 م = طريق عرضه 14 م'); inp('مسافة التقاط المصيدة (م)', 'capR', 'المية اللي تعدي أقرب من كده بتدخل المصيدة');
    inp('حجم الخلية (م)', 'cell', '0 = تلقائي. أصغر = أدق وأبطأ', '0.5'); inp('أقل عمق تجمع (م)', 'minDepth', 'أقل من كده مش بنعتبره تجمع'); inp('أبعد مسافة عن نقطة منسوب (م)', 'maxGap', 'التجمعات اللي أبعد من كده عن أي منسوب مش بنحسبها (الأرض هناك تخمين)');
    s4.appendChild(gr);
    const go = el('button', 'open-btn', '▶ شغّل المحاكاة'); b.appendChild(go); const out = el('div'); b.appendChild(out);
    go.onclick = () => { $('#busy').classList.add('show'); $('#busyText').textContent = 'بحسب مسارات المية…';
      setTimeout(() => { try { const fallback = ls.filter(l => /^(water|sewer|storm)$/.test(discL(l)) && l.features.some(f => geomOf(f) && /LineString/.test(geomOf(f).type)) && !/lateral|service|hc|connection|وصل/i.test(l.name));
          R = simulate(Object.assign({}, S, { road: PK.road, basin: PK.basin, lev: PK.lev, fallback, surface: PK.surf !== '' && GV.surfaces ? GV.surfaces[+PK.surf] : null }));
          overlay(); legend(); draw(); results(out); startAnim(); }
        catch (e) { GV.showMsg('المحاكاة موقفة:\n' + (e.message || e)); }
        finally { $('#busy').classList.remove('show'); } }, 30); };
    if (R) results(out);
    GV.openSheet('#rainSheet');
  }
  function results(out) {
    out.textContent = ''; const r = R; const pct = v => { const x = 100 * v / Math.max(1e-9, r.totQ); return fmt(x, x > 0 && x < 1 ? 1 : 0) + '%'; };
    const cards = el('div', 'hy-cards'); const card = (t, v, cl) => { const d = el('div', 'hy-card ' + (cl || '')); d.append(el('b', null, v), el('small', null, t)); cards.appendChild(d); };
    card('مية نازلة على الطرق', fmt(r.totQ, 0) + ' ل/ث'); card('دخلت المصايد', pct(r.capQ), 'ok'); card('واقفة عند مصايد مش ملاحقة', pct(r.overQ), r.overQ > 0.01 ? 'warn' : ''); card('أماكن تجمع مياه', r.ponds.length, r.ponds.length ? 'err' : 'ok'); card('بتخرج برا المشروع', pct(r.exQ));
    out.appendChild(cards);
    const vol = r.totQ * r.T / 1000; const hz = r.Z[r.top];
    const nv = el('div', 'hy-story'); nv.appendChild(el('b', 'sty-h', '📖 المطر هيمشي إزاي'));
    const row = (h, t) => { const d = el('div', 'hy-st'); d.append(el('b', null, h), el('span', null, t)); nv.appendChild(d); };
    row('☔ المطرة', 'مطرة ' + fmt(r.S.i, 0) + ' مم/ساعة لمدة ' + fmt(r.S.dur, 0) + ' دقيقة على ' + fmt(r.nRoad * r.A / 10000, 2) + ' هكتار طرق ← حوالي ' + fmt(vol, 0) + ' م³ مية بتجري (' + fmt(r.totQ, 0) + ' لتر/ث).');
    row('🟡 البداية', 'أعلى نقطة في الطرق منسوبها ' + fmt(hz, 2) + ' — المية بتبدأ تجري من هناك (النقطة الصفرا) ومن كل حتة عالية حواليها.');
    row('➡️ المسار', 'المية بتمشي مع ميل الطريق ناحية الأوطى، والخطوط بتتلم على بعض: كل ما الخط الأزرق يغمق ويتخن يبقى فيه مية أكتر. أطول مسار من أعلى نقطة ' + fmt(r.path.length * r.cs, 0) + ' م.');
    const bOk = r.bas.filter(b => b.q > 0.05); const bOver = r.bas.filter(b => b.over > 0.05);
    row('🟢 المصايد', r.bas.length ? (bOk.length + ' مصيدة من ' + r.bas.length + ' بيوصلها مية وبتاخد ' + pct(r.capQ) + ' من المطر.' + (bOver.length ? ' ⚠️ ' + bOver.length + ' مصيدة المية اللي جاية لها أكتر من سعتها (' + fmt(r.S.capQ, 0) + ' ل/ث) فالباقي بيقف حواليها.' : ' كلهم ملاحقين على المطرة دي.') + (r.bas.length - bOk.length ? ' و' + (r.bas.length - bOk.length) + ' مصيدة مش بيوصلها مية تقريبًا (مكانها مش في أوطى نقطة أو المناسيب حواليها ناقصة).' : '')) : 'مفيش مصايد في الحساب — كل المية هتتجمع أو تخرج.');
    row('🔴 التجمعات', r.ponds.length ? r.ponds.length + ' مكان واطي مفيهوش مصيدة المية بتقف فيه. أكبرهم بيوصله ' + fmt(r.ponds[0].vin, 1) + ' م³' + (r.ponds[0].depth != null ? ' وعمقه بيوصل ' + fmt(r.ponds[0].depth * 100, 0) + ' سم' : '') + '. دول أماكن محتاجة مصيدة أو تعديل ميل.' : 'مفيش أماكن المية بتقف فيها (غير حوالين المصايد الغير ملاحقة لو فيه).');
    row('↗ الخروج', r.exits.length ? pct(r.exQ) + ' من المية بتخرج من ' + r.exits.length + ' مكان على حدود المشروع (طرق مكملة برا).' : 'ولا نقطة مية بتخرج برا المشروع.');
    out.appendChild(nv);
    const ctl = el('div', 'mp-btns'); const pl = el('button', 'chip done', anim ? '⏸ وقّف الحركة' : '▶ شغّل حركة المية'); pl.onclick = () => { if (anim) stopAnim(); else { sh.classList.remove('open'); startAnim(); } pl.textContent = anim ? '⏸ وقّف الحركة' : '▶ شغّل حركة المية'; };
    const fs = el('button', 'chip', '🟡 روح لأعلى نقطة'); fs.onclick = () => { sh.classList.remove('open'); flyTo(r.top, 17); };
    const xl = el('button', 'chip', '⬇️ النتايج Excel'); xl.onclick = async () => { const ll = k => r.cellLL(k);
      const sheets = [{ name: 'تجمعات المياه', rows: [['#', 'Lon', 'Lat', 'المنسوب', 'العمق سم', 'المية الواصلة م³', 'التصرف ل/ث', 'المساحة م²', 'بتتملي وتفيض']].concat(r.ponds.map((p, n) => [n + 1, +ll(p.k)[0].toFixed(7), +ll(p.k)[1].toFixed(7), +r.Z[p.k].toFixed(3), p.depth == null ? '' : +(p.depth * 100).toFixed(1), +p.vin.toFixed(2), +p.qin.toFixed(2), +p.area.toFixed(1), p.full ? 'نعم' : 'لا'])) },
        { name: 'المصايد', rows: [['المصيدة', 'Lon', 'Lat', 'المية الواصلة ل/ث', 'اللي دخلت ل/ث', 'الزيادة ل/ث']].concat(r.bas.map(b => [b.id, +b.ll[0].toFixed(7), +b.ll[1].toFixed(7), +b.q.toFixed(2), +b.cap.toFixed(2), +b.over.toFixed(2)])) },
        { name: 'الإعدادات', rows: [['المعامل', 'القيمة'], ['شدة المطر مم/س', r.S.i], ['المدة دقيقة', r.S.dur], ['C', r.S.C], ['سعة المصيدة ل/ث', r.S.capQ], ['حجم الخلية م', r.cs], ['نقط المناسيب', r.usedPts]] }];
      await GV.saveFile('محاكاة_المطر_' + new Date().toISOString().slice(0, 10) + '.xlsx', await GV.xlsx(sheets)); };
    const cl = el('button', 'chip', '✕ امسح من الخريطة'); cl.onclick = () => { clearAll(); out.textContent = ''; };
    ctl.append(pl, fs, xl, cl); out.appendChild(ctl);
    const lst = (title, items, mk) => { if (!items.length) return; out.appendChild(el('b', 'sty-h', title)); const box = el('div', 'hy-list'); items.slice(0, 200).forEach((it, n) => box.appendChild(mk(it, n))); out.appendChild(box); };
    lst('🔴 أماكن تجمع المياه (' + r.ponds.length + ')', r.ponds, (p, n) => { const x = el('button', 'hy-row err'); x.innerHTML = '<b>⚠ ' + (n + 1) + ' · منسوب ' + fmt(r.Z[p.k], 2) + '</b><small>' + (p.depth != null ? 'عمق لحد ' + fmt(p.depth * 100, 0) + ' سم · ' : '') + 'بيوصله ' + fmt(p.vin, 1) + ' م³ (' + fmt(p.qin, 1) + ' ل/ث)' + (p.full ? ' · بتتملي وتفيض للي بعدها' : '') + '</small>'; x.onclick = () => { sh.classList.remove('open'); flyTo(p.k, 19); }; return x; });
    lst('🟠 مصايد مش ملاحقة (' + bOver.length + ')', bOver, b => { const x = el('button', 'hy-row warn'); x.innerHTML = '<b>' + esc(b.id) + '</b><small>جايلها ' + fmt(b.q, 1) + ' ل/ث · بتاخد ' + fmt(b.cap, 1) + ' · الزيادة ' + fmt(b.over, 1) + ' ل/ث بتقف حواليها</small>'; x.onclick = () => { sh.classList.remove('open'); GV.map.setView([b.ll[1], b.ll[0]], 19); }; return x; });
    lst('🟢 المصايد اللي بتشتغل (' + bOk.length + ')', bOk.filter(b => !(b.over > 0.05)), b => { const x = el('button', 'hy-row'); x.style.borderInlineStartColor = '#22c55e'; x.innerHTML = '<b>' + esc(b.id) + '</b><small>بتاخد ' + fmt(b.q, 1) + ' ل/ث</small>'; x.onclick = () => { sh.classList.remove('open'); GV.map.setView([b.ll[1], b.ll[0]], 19); }; return x; });
    const notes = [];
    if (r.surfName) notes.push('🗻 مستوى الأرض من السطح: ' + r.surfName + '.');
    else { notes.push('📍 مستوى الأرض اتحسب من ' + r.usedPts + ' نقطة منسوب' + (r.dropped ? ' (واتشال ' + r.dropped + ' منسوب غلط زي رقم مكتوب غلط)' : '') + '. الدقة على قد كثافة النقط: بين المنهولات الأرض بتتحسب خط مستقيم، فميل الطريق العرضي والجتر مش ظاهرين.');
      if (r.far) notes.push('⚪ ' + r.far + ' مكان واطي تاني طلع في طرق بعيدة عن أي منسوب (أكتر من ' + fmt(r.S.maxGap, 0) + ' م) — مش محسوبين لأن الأرض هناك تخمين. افتح مناسيب للطرق دي.');
      if (r.usedPts < 40) notes.push('⚠️ نقط المناسيب قليلة — النتيجة اتجاه عام بس. افتح مناسيب الطرق (بروفايل، نقط مساحية، كنتور) أو سطح DEM عشان تبقى أدق.'); }
    notes.push('حجم الخلية ' + fmt(r.cs, 1) + ' م · ' + r.nRoad.toLocaleString('en') + ' خلية طريق · اتحسبت في ' + r.ms + ' ms.');
    notes.forEach(t => out.appendChild(el('div', 'note', t)));
  }
  GV.openRain = render; GV._rain = { simulate };
  const bt = el('button', 'tool'); bt.innerHTML = '<span>🌧</span><b>محاكاة المطر على الطرق</b><small>المطر هيمشي على الطرق إزاي · المصايد · أماكن تجمع المياه</small>'; bt.onclick = () => GV.openRain();
  { const t = [...document.querySelectorAll('#toolsSheet .tool b')].find(b => b.textContent === 'المشروع وفحص التعارضات'); if (t) t.parentNode.parentNode.insertBefore(bt, t.parentNode); }
  const css = document.createElement('style'); css.textContent = '.rain-cv{position:absolute;inset:0;z-index:450;pointer-events:none}.rain-ck{max-height:180px;overflow:auto}#rainLeg i{display:inline-block;width:14px;height:10px;border-radius:3px;margin-inline-end:4px;vertical-align:middle}';
  document.head.appendChild(css);
})();
