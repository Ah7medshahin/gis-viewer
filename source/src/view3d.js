/* 🧊 3D underground view: every network at its real depth (from invert / ground levels, a loaded surface, or a typical
   depth per network when levels are missing), structures, kerbs, landscape and buildings on a see-through ground, and the
   clash points. Orbit around it, go under the ground, walk a "tunnel" beside any line, and record a video of the view with
   a title and captions. */
(function () {
  'use strict';
  const GV = window.GV; const { $, el } = GV;
  const COL = { water: 0x1e88e5, sewer: 0x8d6e63, storm: 0x26a69a, irrig: 0x8e24aa, power: 0xe53935, light: 0xfdd835, tele: 0xfb8c00, gas: 0xffc107, other: 0x9e9e9e, land: 0x66bb6a, kerb: 0xbdbdbd, bld: 0xb0bec5, road: 0x616161 };
  const DEPTH = { water: 1.2, sewer: 2.5, storm: 2.0, irrig: 0.6, power: 0.9, light: 0.7, tele: 0.6, gas: 1.0, other: 1.0 };
  const DIA0 = { water: 0.16, sewer: 0.25, storm: 0.6, irrig: 0.1, power: 0.08, light: 0.05, tele: 0.1, gas: 0.1, other: 0.1 };
  const AR = { water: 'مياه', sewer: 'صرف صحي', storm: 'سيول', irrig: 'ري', power: 'كهرباء', light: 'إنارة', tele: 'اتصالات', gas: 'غاز', other: 'أخرى' };
  const num = v => { if (v == null || v === '') return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
  const pick = (p, re) => { const k = Object.keys(p || {}).find(x => re.test(x)); return k ? num(p[k]) : null; };
  const RE = { si: /^(start_?pipe_?elevation|startpipeelevation|us_?(pipe_?)?il|us_?inv(ert)?(_?level)?|start_?inv(ert)?(_?level)?|start_?il)$/i, ei: /^(end_?pipe_?elevation|endpipeelevation|ds_?(pipe_?)?il|ds_?inv(ert)?(_?level)?|end_?inv(ert)?(_?level)?|end_?il)$/i, sg: /^(start_?pipe_?ground_?elevation|startpipegroundelevation|us_?gl|start_?gl|us_?ground(_?level)?)$/i, eg: /^(end_?pipe_?ground_?elevation|endpipegroundelevation|ds_?gl|end_?gl|ds_?ground(_?level)?)$/i, dia: /^(diameter|dia|nominal_?dia(meter)?|size|pipe_?size|قطر)$/i, gl: /^(ground_?elevation|groundelevation|ground_?level|cover_?level|gl|rim(_?level)?|rim_?elevation)$/i, il: /^(elevation|invert_?level|invert|il|inv|invert_?elevation|bottom_?elevation)$/i, depth: /^(depth|عمق|burial_?depth)$/i, id: /^(facilityid|facility_?id|asset_?id|name|label|tag|id)$/i };
  const discOf = n => (GV.discOf ? GV.discOf(n) : 'other');
  let R = null; // the open scene
  /* ---------- build the scene ---------- */
  function build(layers, opt) {
    const T = window.THREE; const S = new T.Scene(); S.background = new T.Color(0x0e1a1f); S.fog = new T.Fog(0x0e1a1f, 400, 2500);
    S.add(new T.HemisphereLight(0xffffff, 0x334455, 1.1)); const dl = new T.DirectionalLight(0xffffff, 0.9); dl.position.set(80, 200, 60); S.add(dl);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; layers.forEach(l => l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g) return; const w = c => { if (typeof c[0] === 'number') { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else c.forEach(w); }; w(g.coordinates); }));
    if (!isFinite(x0)) return null;
    const O = [(x0 + x1) / 2, (y0 + y1) / 2], kx = Math.cos(O[1] * Math.PI / 180) * 111320;
    const XZ = c => [(c[0] - O[0]) * kx, -(c[1] - O[1]) * 110540];
    const surf = opt.surface; const ex = opt.ex || 1;
    // datum: the typical ground level (absolute levels are shown relative to it)
    const gls = []; layers.forEach(l => l.features.slice(0, 3000).forEach(f => { const p = f.properties || {}; [pick(p, RE.gl), pick(p, RE.sg), pick(p, RE.eg)].forEach(v => { if (v != null && v > -500 && v < 9000 && v !== 0) gls.push(v); }); }));
    if (surf) { for (let i = 0; i < 9; i++) { const v = surf.sample(x0 + (x1 - x0) * (i % 3 + 0.5) / 3, y0 + (y1 - y0) * (Math.floor(i / 3) + 0.5) / 3); if (v != null) gls.push(v); } }
    gls.sort((a, b) => a - b); const datum = gls.length ? gls[Math.floor(gls.length / 2)] : null;
    const groundAt = (lon, lat, fallback) => { if (surf && datum != null) { const v = surf.sample(lon, lat); if (v != null) return v - datum; } return fallback != null && datum != null ? fallback - datum : 0; };
    const meshes = [], pickables = []; const info = new Map();
    const matFor = d => new T.MeshStandardMaterial({ color: COL[d] || COL.other, roughness: 0.45, metalness: 0.15, emissive: COL[d] || COL.other, emissiveIntensity: 0.12 });
    const cyl = new T.CylinderGeometry(1, 1, 1, 14, 1, false); const box = new T.BoxGeometry(1, 1, 1);
    const up = new T.Vector3(0, 1, 0);
    const segs = {}, structs = {}; const paths = [];
    layers.forEach(l => { const d = l.disc || discOf(l.name); if (/^(land|kerb|bld|road)$/.test(d)) return;
      l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g) return; const p = f.properties || {};
        if (/LineString/.test(g.type)) { const parts = g.type === 'LineString' ? [g.coordinates] : g.coordinates; const dia = pick(p, RE.dia); const r = Math.max(0.03, (dia ? (dia > 20 ? dia / 1000 : dia) : DIA0[d] || 0.1) / 2) * ex;
          const si = pick(p, RE.si), ei = pick(p, RE.ei), sg = pick(p, RE.sg), eg = pick(p, RE.eg), dep = pick(p, RE.depth);
          parts.forEach(c => { if (c.length < 2) return; let L = 0; const cum = [0]; for (let i = 1; i < c.length; i++) { const a = XZ(c[i - 1]), b = XZ(c[i]); L += Math.hypot(b[0] - a[0], b[1] - a[1]); cum.push(L); }
            const pts = c.map((q, i) => { const t = L ? cum[i] / L : 0; const xz = XZ(q); let y;
              if (si != null && ei != null && datum != null) y = si + (ei - si) * t - datum + r; // invert + radius = pipe centre
              else { const gl = groundAt(q[0], q[1], sg != null && eg != null ? sg + (eg - sg) * t : null); y = gl - (dep != null ? dep : DEPTH[d] || 1); }
              return new T.Vector3(xz[0], y, xz[1]); });
            const id = String(p[Object.keys(p).find(k => RE.id.test(k))] || '');
            for (let i = 1; i < pts.length; i++) (segs[d] = segs[d] || []).push({ a: pts[i - 1], b: pts[i], r, l, f });
            paths.push({ pts, d, l, f, id, dia, L }); }); }
        else if (g.type === 'Point') { if (p.Text != null) return; const xz = XZ(g.coordinates); const t = GV.clashType ? GV.clashType(l, f) : 'struct';
          const gl0 = pick(p, RE.gl), il = pick(p, RE.il); const gy = groundAt(g.coordinates[0], g.coordinates[1], gl0);
          let bottom = il != null && datum != null ? il - datum : gy - (t === 'manhole' ? (DEPTH[d] || 1.5) + 0.3 : DEPTH[d] || 1), top = gy;
          if (t === 'hydrant') { bottom = gy - 0.2; top = gy + 0.9; } else if (t === 'panel') { bottom = gy; top = gy + 1.4; } else if (t === 'pole') { bottom = gy; top = gy + 8; }
          const w = t === 'manhole' ? 0.6 * Math.max(1, ex / 2) : t === 'panel' ? 0.5 : t === 'pole' ? 0.12 : 0.25;
          (structs[d + '|' + t] = structs[d + '|' + t] || []).push({ x: xz[0], z: xz[1], y0: Math.min(bottom, top - 0.2), y1: top, w, l, f, t, d }); } }); });
    // instanced pipes
    const m4 = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), sc = new T.Vector3();
    Object.keys(segs).forEach(d => { const A = segs[d]; const im = new T.InstancedMesh(cyl, matFor(d), A.length); A.forEach((s, i) => { v.subVectors(s.b, s.a); const len = v.length() || 0.001; q.setFromUnitVectors(up, v.clone().normalize()); sc.set(s.r, len, s.r); m4.compose(s.a.clone().add(s.b).multiplyScalar(0.5), q, sc); im.setMatrixAt(i, m4); });
      im.userData = { kind: 'pipe', items: A }; S.add(im); meshes.push(im); pickables.push(im); });
    Object.keys(structs).forEach(k => { const [d, t] = k.split('|'); const A = structs[k]; const geo = t === 'panel' ? box : cyl; const mat = matFor(t === 'hydrant' ? 'power' : d); if (t === 'hydrant') mat.color.set(0xff1744);
      const im = new T.InstancedMesh(geo, mat, A.length); A.forEach((s, i) => { const h = Math.max(0.2, s.y1 - s.y0); m4.compose(new T.Vector3(s.x, s.y0 + h / 2, s.z), new T.Quaternion(), new T.Vector3(t === 'panel' ? 0.9 : s.w, h, t === 'panel' ? 0.4 : s.w)); im.setMatrixAt(i, m4); });
      im.userData = { kind: 'struct', items: A }; S.add(im); meshes.push(im); pickables.push(im); });
    // ground: the surface if there is one, else a plane — see-through, with a grid
    const span = Math.max((x1 - x0) * kx, (y1 - y0) * 110540, 50) * 1.15;
    let ground;
    if (surf && datum != null) { const N = 120; const gg = new T.PlaneGeometry(span, span, N, N); gg.rotateX(-Math.PI / 2); const pos = gg.attributes.position;
      for (let i = 0; i < pos.count; i++) { const X = pos.getX(i), Z = pos.getZ(i); const lon = X / kx + O[0], lat = -Z / 110540 + O[1]; const vv = surf.sample(lon, lat); pos.setY(i, vv != null ? vv - datum : 0); } gg.computeVertexNormals(); ground = new T.Mesh(gg, new T.MeshStandardMaterial({ color: 0xc8b78f, transparent: true, opacity: 0.35, side: T.DoubleSide, depthWrite: false })); }
    else { const gg = new T.PlaneGeometry(span, span); gg.rotateX(-Math.PI / 2); ground = new T.Mesh(gg, new T.MeshStandardMaterial({ color: 0xc8b78f, transparent: true, opacity: 0.32, side: T.DoubleSide, depthWrite: false })); }
    ground.renderOrder = 10; S.add(ground); const grid = new T.GridHelper(span, Math.round(span / 10), 0x8a9a9f, 0x40505a); grid.position.y = 0.01; grid.material.transparent = true; grid.material.opacity = 0.35; S.add(grid);
    // context on the ground: kerbs, landscape, buildings
    layers.forEach(l => { const d = l.disc || discOf(l.name); if (!/^(land|kerb|bld|road)$/.test(d)) return;
      l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g) return; const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map(p => p[0]) : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
        rings.forEach(r => { if (r.length < 2) return; const pts = r.map(c => { const xz = XZ(c); return new T.Vector3(xz[0], groundAt(c[0], c[1]) + 0.05, xz[1]); });
          if (d === 'bld' && /Polygon/.test(g.type)) { const sh = new T.Shape(pts.map(p => new T.Vector2(p.x, -p.z))); const eg = new T.ExtrudeGeometry(sh, { depth: 3, bevelEnabled: false }); eg.rotateX(-Math.PI / 2); const m = new T.Mesh(eg, new T.MeshStandardMaterial({ color: COL.bld, transparent: true, opacity: 0.25 })); m.position.y = pts[0].y; S.add(m); }
          else if (d === 'land' && /Polygon/.test(g.type)) { const sh = new T.Shape(pts.map(p => new T.Vector2(p.x, -p.z))); const sg = new T.ShapeGeometry(sh); sg.rotateX(-Math.PI / 2); const m = new T.Mesh(sg, new T.MeshBasicMaterial({ color: COL.land, transparent: true, opacity: 0.4, side: T.DoubleSide, depthWrite: false })); m.position.y = pts[0].y + 0.03; S.add(m); }
          else { const lg = new T.BufferGeometry().setFromPoints(pts); S.add(new T.Line(lg, new T.LineBasicMaterial({ color: COL[d] || 0xcccccc }))); } }); }); });
    // clash points
    const CL = GV.clashLast && GV.clashLast.R ? GV.clashLast.R.filter(r => r.sev !== 'info') : [];
    if (CL.length) { const sg = new T.SphereGeometry(0.6, 16, 12); CL.forEach(r => { const xz = XZ(r.ll); const m = new T.Mesh(sg, new T.MeshBasicMaterial({ color: r.sev === 'err' ? 0xff1744 : 0xff9100, transparent: true, opacity: 0.85 })); m.position.set(xz[0], groundAt(r.ll[0], r.ll[1]) - 1, xz[1]); m.userData = { kind: 'clash', r }; S.add(m); pickables.push(m); }); }
    return { S, ground, grid, pickables, paths, span, datum, O, kx, counts: { segs: Object.values(segs).reduce((a, b) => a + b.length, 0), structs: Object.values(structs).reduce((a, b) => a + b.length, 0), clash: CL.length } };
  }

  /* ---------- the viewer ---------- */
  function open(layers) {
    if (!window.THREE) return GV.showMsg('مكتبة العرض الثلاثي مش محمّلة');
    const ls = (layers || []).filter(l => l.features && l.features.length && l.leaf); if (!ls.length) return GV.toast('مفيش طبقات للعرض');
    close(); const T = window.THREE;
    const wrap = el('div', 'v3d'); wrap.id = 'v3d'; document.body.appendChild(wrap);
    const cv = el('canvas', 'v3d-cv'); const ov = el('canvas', 'v3d-ov'); wrap.append(cv, ov);
    const bar = el('div', 'v3d-bar'); wrap.appendChild(bar); const card = el('div', 'v3d-card'); card.style.display = 'none'; wrap.appendChild(card);
    const leg = el('div', 'v3d-leg'); wrap.appendChild(leg);
    const opt = { ex: +(GV.store.get('gv_3dex') || 3), surface: GV.surfaces && GV.surfaces.length ? GV.surfaces[GV.surfaces.length - 1] : null };
    $('#busy').classList.add('show'); $('#busyText').textContent = 'ببني المنظر الثلاثي…';
    let B; try { B = build(ls, opt); } finally { $('#busy').classList.remove('show'); } if (!B) { close(); return GV.toast('الطبقات مفيهاش إحداثيات'); }
    const ren = new T.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true }); ren.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const cam = new T.PerspectiveCamera(55, 1, 0.1, 6000); cam.position.set(B.span * 0.35, B.span * 0.3, B.span * 0.45);
    const ctl = new window.THREE_Orbit(cam, cv); ctl.target.set(0, -1.5, 0); ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI; ctl.update();
    R = { wrap, ren, cam, ctl, B, ov, card, title: GV.store.get('gv_3dtitle') || '', cap: '', walk: null, rec: null, auto: false };
    const used = new Set(ls.map(l => l.disc || discOf(l.name))); leg.innerHTML = [...used].filter(d => AR[d]).map(d => '<span><i style="background:#' + (COL[d] || 0).toString(16).padStart(6, '0') + '"></i>' + AR[d] + '</span>').join('') + (B.counts.clash ? '<span><i style="background:#ff1744"></i>تعارض</span>' : '') + '<small>' + (B.datum != null ? 'المناسيب حقيقية (منسوبة لـ ' + B.datum.toFixed(2) + ')' : 'مفيش مناسيب — أعماق نموذجية لكل شبكة') + ' · تكبير الأقطار ×' + opt.ex + '</small>';
    // toolbar
    const btn = (t, fn, title) => { const b = el('button', 'chip', t); if (title) b.title = title; b.onclick = fn; bar.appendChild(b); return b; };
    btn('✕ اقفل', close);
    const gb = btn('🌍 الأرض: شفافة', () => { const g = B.ground.material; if (g.opacity > 0.2) { g.opacity = 0.08; B.grid.visible = false; gb.textContent = '🌍 الأرض: مخفية تقريباً'; } else { g.opacity = 0.32; B.grid.visible = true; gb.textContent = '🌍 الأرض: شفافة'; } });
    btn('⬇️ تحت الأرض', () => fly(new T.Vector3(cam.position.x * 0.3, -6, cam.position.z * 0.3), new T.Vector3(0, -2, 0)), 'الكاميرا تنزل تحت مستوى الأرض');
    btn('⬆️ فوق', () => fly(new T.Vector3(B.span * 0.35, B.span * 0.3, B.span * 0.45), new T.Vector3(0, -1.5, 0)));
    btn('🚶 امشي في نفق جنب خط', () => { GV.toast('دوس على أي ماسورة أو كيبل'); R.pickWalk = true; }, 'دوس على خط والكاميرا تمشي جنبه تحت الأرض');
    const ab = btn('🔄 لف حوالين المشروع', () => { R.auto = !R.auto; ctl.autoRotate = R.auto; ctl.autoRotateSpeed = 0.8; ab.classList.toggle('on', R.auto); });
    const exS = el('select', 'chip'); [1, 2, 3, 5, 10].forEach(k => { const o = el('option', null, 'أقطار ×' + k); o.value = k; exS.appendChild(o); }); exS.value = opt.ex; exS.onchange = () => { GV.store.set('gv_3dex', exS.value); open(ls); }; bar.appendChild(exS);
    const ti = el('input'); ti.placeholder = 'عنوان العرض (بيظهر في الفيديو)'; ti.value = R.title; ti.oninput = () => { R.title = ti.value; GV.store.set('gv_3dtitle', ti.value); }; bar.appendChild(ti);
    const ci = el('input'); ci.placeholder = 'تعليق على الشاشة دلوقتي'; ci.oninput = () => { R.cap = ci.value; }; bar.appendChild(ci);
    const rb = btn('⏺ سجّل فيديو', () => R.rec ? stopRec(rb) : startRec(rb));
    const sp = el('div', 'v3d-speed'); sp.innerHTML = '<span>سرعة المشي</span>'; const spI = el('input'); spI.type = 'range'; spI.min = 0.5; spI.max = 12; spI.step = 0.5; spI.value = 3; sp.appendChild(spI); const ps = el('button', 'chip', '⏸'); ps.onclick = () => { if (R.walk) { R.walk.pause = !R.walk.pause; ps.textContent = R.walk.pause ? '▶' : '⏸'; } }; const ex2 = el('button', 'chip', 'اخرج من النفق'); ex2.onclick = () => { R.walk = null; sp.style.display = 'none'; ctl.enabled = true; }; sp.append(ps, ex2); sp.style.display = 'none'; wrap.appendChild(sp); R.sp = sp; R.spI = spI;
    // picking
    const ray = new T.Raycaster(); const mouse = new T.Vector2(); let down = null;
    cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    cv.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const r = cv.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mouse, cam);
      const hit = ray.intersectObjects(B.pickables, false)[0]; if (!hit) { card.style.display = 'none'; return; }
      const ud = hit.object.userData; if (ud.kind === 'clash') { showCard('⛔ تعارض', [ud.r.msg, ud.r.a + (ud.r.b ? ' ↔ ' + ud.r.b : '')]); return; }
      const it = ud.items[hit.instanceId]; if (!it) return; const p = it.f.properties || {};
      if (R.pickWalk && ud.kind === 'pipe') { R.pickWalk = false; const path = B.paths.find(x => x.f === it.f); if (path) startWalk(path); return; }
      const keys = Object.keys(p).filter(k => p[k] != null && p[k] !== '' && !/^(shape|objectid|globalid|fid)/i.test(k)).slice(0, 12);
      showCard((ud.kind === 'pipe' ? '━ ' : '● ') + it.l.name, keys.map(k => k + ': ' + p[k])); });
    function showCard(t, lines) { card.innerHTML = ''; card.appendChild(el('b', null, t)); lines.forEach(x => card.appendChild(el('div', 'small', String(x)))); card.style.display = ''; R.cardTxt = [t].concat(lines.slice(0, 4)); }
    // walking a tunnel beside a line
    function startWalk(path) { const P = path.pts; if (P.length < 2) return; const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
      R.walk = { P, cum, L: cum[cum.length - 1], s: 0, pause: false, path }; ctl.enabled = false; sp.style.display = ''; R.cap = R.cap || ''; showCard('🚶 ماشي جنب ' + path.l.name, [path.id ? 'الرقم: ' + path.id : '', path.dia ? 'القطر: ' + path.dia : '', 'الطول: ' + path.L.toFixed(1) + ' م', 'الشبكة: ' + (AR[path.d] || path.d)].filter(Boolean)); }
    const at = (W, s) => { s = Math.max(0, Math.min(W.L, s)); let i = 1; while (i < W.cum.length - 1 && W.cum[i] < s) i++; const t = (s - W.cum[i - 1]) / ((W.cum[i] - W.cum[i - 1]) || 1); return [W.P[i - 1].clone().lerp(W.P[i], t), W.P[i].clone().sub(W.P[i - 1]).normalize()]; };
    function fly(pos, tgt) { const p0 = cam.position.clone(), t0 = ctl.target.clone(); const t1 = performance.now(); R.flyTo = now => { const k = Math.min(1, (now - t1) / 1400), e = k * k * (3 - 2 * k); cam.position.lerpVectors(p0, pos, e); ctl.target.lerpVectors(t0, tgt, e); if (k >= 1) R.flyTo = null; }; }
    // overlay (title, caption, info) — drawn on its own canvas and into the video
    const drawOverlay = (c, w, h) => { c.clearRect(0, 0, w, h); c.direction = 'rtl'; c.textAlign = 'right'; const s = Math.max(1, w / 1280);
      if (R.title) { c.font = 'bold ' + (26 * s) + 'px system-ui, Tahoma'; const tw = c.measureText(R.title).width; c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(w - tw - 40 * s, 18 * s, tw + 24 * s, 44 * s); c.fillStyle = '#fff'; c.fillText(R.title, w - 28 * s, 50 * s); }
      const lines = []; if (R.cap) lines.push(R.cap); if (R.walk) { const d = R.walk.P[0]; lines.push('🚶 ' + R.walk.path.l.name + (R.walk.path.id ? ' · ' + R.walk.path.id : '') + ' · ' + R.walk.s.toFixed(0) + ' / ' + R.walk.L.toFixed(0) + ' م'); }
      if (lines.length) { c.font = (20 * s) + 'px system-ui, Tahoma'; lines.forEach((t, i) => { const tw = c.measureText(t).width; const y = h - (30 + (lines.length - 1 - i) * 36) * s; c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(w / 2 - tw / 2 - 14 * s, y - 26 * s, tw + 28 * s, 34 * s); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(t, w / 2, y); c.textAlign = 'right'; }); }
      if (R.rec && R.cardTxt && card.style.display !== 'none') { c.font = (16 * s) + 'px system-ui, Tahoma'; const bw = 330 * s; c.fillStyle = 'rgba(14,26,31,.85)'; c.fillRect(16 * s, 80 * s, bw, (R.cardTxt.length * 24 + 16) * s); c.fillStyle = '#fff'; c.textAlign = 'left'; R.cardTxt.forEach((t, i) => c.fillText(String(t).slice(0, 44), 28 * s, (104 + i * 24) * s)); c.textAlign = 'right'; }
      c.font = (12 * s) + 'px system-ui'; c.fillStyle = 'rgba(255,255,255,.55)'; c.textAlign = 'left'; c.fillText('GIS Viewer — 3D', 12 * s, h - 10 * s); };
    // recording
    function startRec(b) { const w = cv.width, h = cv.height; const rc = document.createElement('canvas'); rc.width = w; rc.height = h; const rx = rc.getContext('2d'); const st = rc.captureStream(30);
      const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']; const mt = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)); if (!mt) return GV.showMsg('المتصفح ده مش بيدعم تسجيل الفيديو');
      const mr = new MediaRecorder(st, { mimeType: mt, videoBitsPerSecond: 8e6 }); const chunks = []; mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = async () => { const blob = new Blob(chunks, { type: mt }); const ext = /mp4/.test(mt) ? 'mp4' : 'webm'; await GV.saveFile((R.title || 'عرض ثلاثي') + '_' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.' + ext, new Uint8Array(await blob.arrayBuffer())); GV.toast('✅ اتحفظ الفيديو (' + ext + ')', 5000); };
      R.rec = { mr, rc, rx }; mr.start(500); b.textContent = '⏹ وقف التسجيل'; b.classList.add('rec'); }
    function stopRec(b) { if (!R.rec) return; R.rec.mr.stop(); R.rec = null; b.textContent = '⏺ سجّل فيديو'; b.classList.remove('rec'); }
    // loop
    const ox = ov.getContext('2d'); let last = performance.now();
    const size = () => { const w = wrap.clientWidth, h = wrap.clientHeight; ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); ov.width = cv.width; ov.height = cv.height; };
    window.addEventListener('resize', size); R.size = size; size();
    const loop = now => { if (!R || R.wrap !== wrap) return; const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (R.flyTo) R.flyTo(now);
      if (R.walk) { const W = R.walk; if (!W.pause) W.s = Math.min(W.L, W.s + dt * +R.spI.value); const [p, dir] = at(W, W.s); const side = new T.Vector3(-dir.z, 0, dir.x).normalize(); const eye = p.clone().add(side.multiplyScalar(1.6)).add(new T.Vector3(0, 0.6, 0)).sub(dir.clone().multiplyScalar(3)); cam.position.lerp(eye, 0.15); const [p2] = at(W, W.s + 6); cam.lookAt(p2); if (W.s >= W.L) W.pause = true; }
      else ctl.update();
      ren.render(B.S, cam); drawOverlay(ox, ov.width, ov.height);
      if (R.rec) { R.rec.rx.drawImage(cv, 0, 0); R.rec.rx.drawImage(ov, 0, 0); }
      R.raf = requestAnimationFrame(loop); };
    R.raf = requestAnimationFrame(loop);
    GV.toast('🧊 ' + B.counts.segs.toLocaleString('en') + ' جزء خط · ' + B.counts.structs.toLocaleString('en') + ' عنصر' + (B.counts.clash ? ' · ' + B.counts.clash + ' تعارض' : '') + ' — اسحب عشان تلف، عجلة الماوس للزوم، كليك يمين للتحريك', 7000);
  }
  function close() { if (!R) return; if (R.rec) try { R.rec.mr.stop(); } catch (e) { } cancelAnimationFrame(R.raf); window.removeEventListener('resize', R.size); try { R.ren.dispose(); } catch (e) { } R.wrap.remove(); R = null; }
  GV.open3D = open;
  /* ---------- launcher: which data ---------- */
  const sh = el('div', 'sheet panel right'); sh.id = 'v3dSheet';
  sh.innerHTML = '<div class="grab"></div><div class="sh-head"><h2>🧊 عرض ثلاثي تحت الأرض</h2><button class="icon-btn" data-close>✕</button></div><div class="sh-body" id="v3dBody"></div>';
  document.body.appendChild(sh); sh.querySelector('[data-close]').onclick = () => sh.classList.remove('open');
  const ST = { mode: 'all', group: null, layers: null };
  function launcher() { const b = $('#v3dBody'); b.textContent = '';
    const pid = GV.store.get('gv_proj'); const pl = pid ? GV.sources.flatMap(s => s.layers).filter(l => l.proj === pid && l.features.length && l.leaf) : [];
    if (pl.length) { const pr = el('button', 'open-btn', '🏗 اعرض المشروع كله (' + pl.length + ' طبقة)'); pr.onclick = () => { sh.classList.remove('open'); open(pl); }; b.appendChild(pr); b.appendChild(el('p', 'muted small', 'أو اختار داتا تانية:')); }
    b.appendChild(GV.dataPicker ? GV.dataPicker(ST, launcher) : el('span'));
    const go = el('button', pl.length ? 'chip done' : 'open-btn', '🧊 اعرض ثلاثي'); go.onclick = () => { const ls = GV.pickedLayers ? GV.pickedLayers(ST) : []; sh.classList.remove('open'); open(ls); }; b.appendChild(go);
    b.appendChild(el('p', 'muted small', 'العمق الحقيقي بييجي من حقول المناسيب (قاع بداية/نهاية الماسورة، منسوب الأرض)، أو من سطح الأرض لو فاتحه في "أسطح وراسترات المناسيب". اللي مالوش مناسيب بيتحط على عمق نموذجي لشبكته. التعارضات من آخر فحص بتظهر كور حمرا.'));
    GV.openSheet('#v3dSheet'); }
  GV.open3DLauncher = launcher;
  { const t = [...document.querySelectorAll('#toolsSheet .tool b')].find(b => b.textContent === 'المشروع وفحص التعارضات'); if (t) { const bt = el('button', 'tool'); bt.innerHTML = '<span>🧊</span><b>عرض ثلاثي تحت الأرض</b><small>الشبكات بعمقها · نفق · فيديو</small>'; bt.onclick = launcher; t.parentNode.parentNode.insertBefore(bt, t.parentNode.nextSibling); } }
  const css = document.createElement('style'); css.textContent = '.v3d{position:fixed;inset:0;z-index:5000;background:#0e1a1f}.v3d-cv,.v3d-ov{position:absolute;inset:0;width:100%;height:100%}.v3d-ov{pointer-events:none}.v3d-bar{position:absolute;top:10px;left:10px;right:10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;direction:rtl;z-index:2}.v3d-bar input{background:rgba(0,0,0,.5);color:#fff;border:1px solid #456;border-radius:10px;padding:6px 10px;min-width:180px}.v3d-bar .chip{background:rgba(0,0,0,.55);color:#fff;border-color:#456}.v3d-bar .chip.on{background:#0e7c86}.v3d-bar .chip.rec{background:#c62828;animation:recb 1s infinite}@keyframes recb{50%{opacity:.6}}.v3d-card{position:absolute;left:14px;top:70px;max-width:340px;background:rgba(14,26,31,.9);color:#fff;border:1px solid #2e4a52;border-radius:12px;padding:10px 12px;direction:rtl;z-index:2}.v3d-leg{position:absolute;right:12px;bottom:12px;background:rgba(0,0,0,.55);color:#fff;border-radius:10px;padding:8px 10px;display:flex;flex-wrap:wrap;gap:8px;max-width:60vw;direction:rtl;font-size:12px;z-index:2}.v3d-leg i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-inline-end:4px;vertical-align:middle}.v3d-leg small{width:100%;opacity:.75}.v3d-speed{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);background:rgba(0,0,0,.6);color:#fff;border-radius:12px;padding:6px 12px;display:flex;gap:8px;align-items:center;direction:rtl;z-index:2}';
  document.head.appendChild(css);
})();
