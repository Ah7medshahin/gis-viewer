/* 🧊 3D underground view — a "digital twin" of the project: the satellite basemap where the project really is, every
   network glowing at its real depth inside a cut-away soil block, flow moving through the pipes, the clashes pulsing in
   red with their vertical separation measured, a live dashboard (lengths, clashes, depth gauge, compass, mini-map), an
   automatic cinematic tour, a tunnel walk beside any line and video recording of all of it (HUD included). */
(function () {
  'use strict';
  const GV = window.GV; const { $, el } = GV;
  const COL = { water: 0x22d3ee, sewer: 0xf59e0b, storm: 0x2dd4bf, irrig: 0xc084fc, power: 0xff3b3b, light: 0xfde047, tele: 0xfb923c, gas: 0xfacc15, other: 0xcbd5e1, land: 0x4ade80, kerb: 0xe2e8f0, bld: 0x94a3b8, road: 0x64748b };
  const DEPTH = { water: 1.2, sewer: 2.5, storm: 2.0, irrig: 0.9, power: 0.9, light: 0.7, tele: 0.6, gas: 1.0, other: 1.0 };
  const DIA0 = { water: 0.16, sewer: 0.25, storm: 0.6, irrig: 0.1, power: 0.08, light: 0.05, tele: 0.1, gas: 0.1, other: 0.1 };
  const AR = { water: 'مياه', sewer: 'صرف صحي', storm: 'سيول', irrig: 'ري', power: 'كهرباء', light: 'إنارة', tele: 'اتصالات', gas: 'غاز', other: 'أخرى' };
  const TAG = { WUNDER: 'مياه تحت صرف', VGAP: 'فاصل رأسي قليل', XNOLV: 'تقاطع من غير مناسيب', XCABLE: 'كيبل بيقاطع خط', XANG: 'زاوية تقاطع', PAR: 'خطين قريبين', HYDPNL: 'حنفية جنب لوحة', PNLFRONT: 'قدام اللوحة', STRUCT: 'عنصرين فوق بعض', ONLINE: 'عنصر فوق خط', KERB: 'على البلدورة', LAND: 'في اللاندسكيب', BLD: 'جوه مبنى', LBLD: 'خط جوه مبنى', DRIFT: 'بعيد عن التصميم', COVER: 'غطا الماسورة', HYDKERB: 'حنفية بعيدة عن الطريق', HYDBLD: 'حنفية قريبة من مبنى' };
  const hex = c => '#' + c.toString(16).padStart(6, '0');
  const num = v => { if (v == null || v === '') return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
  const pick = (p, re) => { const k = Object.keys(p || {}).find(x => re.test(x)); return k ? num(p[k]) : null; };
  const pickS = (p, re) => { const k = Object.keys(p || {}).find(x => re.test(x)); return k ? p[k] : null; };
  const RE = { si: /^(start_?pipe_?elevation|startpipeelevation|us_?(pipe_?)?il|us_?inv(ert)?(_?level)?|start_?inv(ert)?(_?level)?|start_?il|upstream_?invert)$/i, ei: /^(end_?pipe_?elevation|endpipeelevation|ds_?(pipe_?)?il|ds_?inv(ert)?(_?level)?|end_?inv(ert)?(_?level)?|end_?il|downstream_?invert)$/i, sg: /^(start_?pipe_?ground_?elevation|startpipegroundelevation|us_?gl|start_?gl|us_?ground(_?level)?)$/i, eg: /^(end_?pipe_?ground_?elevation|endpipegroundelevation|ds_?gl|end_?gl|ds_?ground(_?level)?)$/i, dia: /^(diameter|dia|nominal_?dia(meter)?|size|pipe_?size|قطر)$/i, gl: /^(ground_?elevation|groundelevation|ground_?level|cover_?level|gl|rim(_?level)?|rim_?elevation)$/i, il: /^(elevation|invert_?level|invert|il|inv|invert_?elevation|bottom_?elevation)$/i, depth: /^(depth|عمق|burial_?depth|laying_?depth)$/i, id: /^(facilityid|facility_?id|asset_?id|name|label|tag|id)$/i, mat: /^(material|mat|pipe_?material|خامة)$/i };
  const discOf = n => (GV.discOf ? GV.discOf(n) : 'other');
  const ease = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  let R = null;
  const gapTxt = g => g >= 0 ? 'فاصل رأسي ' + g.toFixed(2) + ' م' : 'متداخلين ' + (-g).toFixed(2) + ' م';

  /* ---------- satellite basemap mosaic (Esri World Imagery + road names) ---------- */
  const t2lon = (x, z) => x / Math.pow(2, z) * 360 - 180;
  const t2lat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return 180 / Math.PI * Math.atan(Math.sinh(n)); };
  const lon2t = (lon, z) => Math.floor((lon + 180) / 360 * Math.pow(2, z));
  const lat2t = (lat, z) => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * Math.pow(2, z));
  const loadImg = u => new Promise(res => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = u; });
  async function mosaic(bb, maxTiles, labels) {
    let z = 19, x0, x1, y0, y1;
    for (; z > 3; z--) { x0 = lon2t(bb[0], z); x1 = lon2t(bb[2], z); y0 = lat2t(bb[3], z); y1 = lat2t(bb[1], z); if ((x1 - x0 + 1) * (y1 - y0 + 1) <= maxTiles) break; }
    const nx = x1 - x0 + 1, ny = y1 - y0 + 1; const cv = document.createElement('canvas'); cv.width = nx * 256; cv.height = ny * 256; const c = cv.getContext('2d'); c.fillStyle = '#1b2a2f'; c.fillRect(0, 0, cv.width, cv.height);
    const jobs = []; let ok = 0;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      jobs.push(loadImg('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + z + '/' + y + '/' + x).then(i => { if (i) { c.drawImage(i, (x - x0) * 256, (y - y0) * 256); ok++; } }));
    }
    await Promise.all(jobs);
    if (labels && ok) { const j2 = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) j2.push(loadImg('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/' + z + '/' + y + '/' + x).then(i => { if (i) c.drawImage(i, (x - x0) * 256, (y - y0) * 256); })); await Promise.all(j2); }
    return ok ? { cv, bb: [t2lon(x0, z), t2lat(y1 + 1, z), t2lon(x1 + 1, z), t2lat(y0, z)], z } : null;
  }
  async function placeName(lon, lat) {
    try { const r = await fetch('https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=json&langCode=ar&location=' + lon + ',' + lat); const j = await r.json(); const a = j.address || {}; return [a.Neighborhood || a.District, a.City, a.CountryCode === 'SAU' ? 'السعودية' : a.CountryCode].filter(Boolean).join('، '); } catch (e) { return ''; }
  }

  /* ---------- textures drawn in code ---------- */
  function soilTex(T, depth) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const c = cv.getContext('2d'); const H = 512, m = H / depth;
    const band = (a, b, c1, c2) => { const g = c.createLinearGradient(0, a * m, 0, b * m); g.addColorStop(0, c1); g.addColorStop(1, c2); c.fillStyle = g; c.fillRect(0, a * m, 256, (b - a) * m + 1); };
    band(0, 0.12, '#2b2b2e', '#3a3a3d'); band(0.12, 0.45, '#8d8778', '#7a7465'); band(0.45, 1.6, '#b08a5a', '#9a7448'); band(1.6, depth, '#7a5532', '#4a321d');
    for (let i = 0; i < 2600; i++) { const y = Math.random() * H, r = y < 0.45 * m ? 1.6 : 1.1; c.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '0,0,0' : '255,240,210') + ',' + (0.08 + Math.random() * 0.15) + ')'; c.beginPath(); c.arc(Math.random() * 256, y, Math.random() * r + 0.3, 0, 7); c.fill(); }
    const t = new T.CanvasTexture(cv); t.wrapS = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; return t;
  }
  function glowTex(T) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'); const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); return new T.CanvasTexture(cv); }
  function skyTex(T) { const cv = document.createElement('canvas'); cv.width = 2; cv.height = 256; const c = cv.getContext('2d'); const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#0b1d33'); g.addColorStop(0.55, '#123049'); g.addColorStop(1, '#06121d'); c.fillStyle = g; c.fillRect(0, 0, 2, 256); const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; return t; }

  /* ---------- the scene ---------- */
  function build(layers, opt) {
    const T = window.THREE; const S = new T.Scene(); S.background = skyTex(T);
    S.add(new T.HemisphereLight(0xdbeafe, 0x2a1d10, 1.4)); const dl = new T.DirectionalLight(0xffffff, 1.6); dl.position.set(60, 140, 40); S.add(dl); const dl2 = new T.DirectionalLight(0x88ccff, 0.6); dl2.position.set(-60, -40, -80); S.add(dl2);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const nets = layers.filter(l => !/^(land|kerb|bld|road)$/.test(l.disc || discOf(l.name)));
    (nets.length ? nets : layers).forEach(l => l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g) return; const w = c => { if (typeof c[0] === 'number') { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else c.forEach(w); }; w(g.coordinates); }));
    if (!isFinite(x0)) return null;
    const O = [(x0 + x1) / 2, (y0 + y1) / 2], kx = Math.cos(O[1] * Math.PI / 180) * 111320;
    const XZ = c => [(c[0] - O[0]) * kx, -(c[1] - O[1]) * 110540];
    const surf = opt.surface; const ex = opt.ex || 1;
    const gls = []; layers.forEach(l => l.features.slice(0, 3000).forEach(f => { const p = f.properties || {}; [pick(p, RE.gl), pick(p, RE.sg), pick(p, RE.eg)].forEach(v => { if (v != null && v > -500 && v < 9000 && v !== 0) gls.push(v); }); }));
    if (surf) for (let i = 0; i < 9; i++) { const v = surf.sample(x0 + (x1 - x0) * (i % 3 + 0.5) / 3, y0 + (y1 - y0) * (Math.floor(i / 3) + 0.5) / 3); if (v != null) gls.push(v); }
    gls.sort((a, b) => a - b); const datum = gls.length ? gls[Math.floor(gls.length / 2)] : null;
    const groundAt = (lon, lat, fb) => { if (surf && datum != null) { const v = surf.sample(lon, lat); if (v != null) return v - datum; } return fb != null && datum != null ? fb - datum : 0; };
    const pickables = [], byDisc = {}; const add = (d, o) => { (byDisc[d] = byDisc[d] || []).push(o); S.add(o); };
    const mat = (d, extra) => new T.MeshStandardMaterial(Object.assign({ color: COL[d] || COL.other, roughness: 0.3, metalness: 0.35, emissive: COL[d] || COL.other, emissiveIntensity: d === 'water' ? 0.75 : 0.55 }, extra || {}));
    const cyl = new T.CylinderGeometry(1, 1, 1, 18, 1, true), sph = new T.SphereGeometry(1, 14, 10), box = new T.BoxGeometry(1, 1, 1), up = new T.Vector3(0, 1, 0);
    const segs = [], structs = {}, paths = []; let minY = 0;
    layers.forEach(l => { const d = l.disc || discOf(l.name); if (/^(land|kerb|bld|road)$/.test(d)) return;
      l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g) return; const p = f.properties || {};
        if (/LineString/.test(g.type)) { const parts = g.type === 'LineString' ? [g.coordinates] : g.coordinates; const dia = pick(p, RE.dia); const r0 = Math.max(0.025, (dia ? (dia > 20 ? dia / 1000 : dia) : DIA0[d] || 0.1) / 2); const r = r0 * ex;
          const si = pick(p, RE.si), ei = pick(p, RE.ei), sg = pick(p, RE.sg), eg = pick(p, RE.eg), dep = pick(p, RE.depth);
          parts.forEach(c => { if (c.length < 2) return; let L = 0; const cum = [0]; for (let i = 1; i < c.length; i++) { const a = XZ(c[i - 1]), b = XZ(c[i]); L += Math.hypot(b[0] - a[0], b[1] - a[1]); cum.push(L); }
            const pts = c.map((q, i) => { const t = L ? cum[i] / L : 0; const xz = XZ(q); let y;
              if (si != null && ei != null && datum != null) y = si + (ei - si) * t - datum + r0;
              else { const gl = groundAt(q[0], q[1], sg != null && eg != null ? sg + (eg - sg) * t : null); y = gl - (dep != null ? dep : DEPTH[d] || 1); }
              minY = Math.min(minY, y - r); return new T.Vector3(xz[0], y, xz[1]); });
            const flowRev = (d === 'sewer' || d === 'storm') && si != null && ei != null && ei > si;
            const id = String(pickS(p, RE.id) || ''); const path = { pts: flowRev ? pts.slice().reverse() : pts, d, l, f, id, dia, mat: pickS(p, RE.mat), L, r, r0, depth: datum != null && si != null ? null : (dep != null ? dep : DEPTH[d]) };
            paths.push(path); for (let i = 1; i < pts.length; i++) segs.push({ a: pts[i - 1], b: pts[i], r, d, path }); }); }
        else if (g.type === 'Point') { if (p.Text != null) return; const xz = XZ(g.coordinates); const t = GV.clashType ? GV.clashType(l, f) : 'struct';
          const gl0 = pick(p, RE.gl), il = pick(p, RE.il); const gy = groundAt(g.coordinates[0], g.coordinates[1], gl0);
          let bottom = il != null && datum != null ? il - datum : gy - (t === 'manhole' ? (DEPTH[d] || 1.5) + 0.3 : DEPTH[d] || 1), top = gy;
          if (t === 'hydrant') { bottom = gy - 0.3; top = gy + 0.9; } else if (t === 'panel') { bottom = gy; top = gy + 1.4; } else if (t === 'pole') { bottom = gy; top = gy + 8; }
          const w = t === 'manhole' ? 0.6 * Math.max(1, ex / 2) : t === 'panel' ? 0.5 : t === 'pole' ? 0.12 : 0.28 * Math.max(1, ex / 2);
          minY = Math.min(minY, bottom); (structs[d + '|' + t] = structs[d + '|' + t] || []).push({ x: xz[0], z: xz[1], y0: Math.min(bottom, top - 0.2), y1: top, w, l, f, t, d }); } }); });
    // pipes: instanced cylinders + joint spheres, grouped by network
    const m4 = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), sc = new T.Vector3();
    const bySeg = {}; segs.forEach(s => (bySeg[s.d] = bySeg[s.d] || []).push(s));
    Object.keys(bySeg).forEach(d => { const A = bySeg[d]; const M = mat(d, d === 'water' ? { transparent: true, opacity: 0.88 } : {}); const im = new T.InstancedMesh(cyl, M, A.length);
      A.forEach((s, i) => { v.subVectors(s.b, s.a); const len = v.length() || 0.001; q.setFromUnitVectors(up, v.clone().normalize()); sc.set(s.r, len, s.r); m4.compose(s.a.clone().add(s.b).multiplyScalar(0.5), q, sc); im.setMatrixAt(i, m4); });
      im.userData = { kind: 'pipe', items: A }; add(d, im); pickables.push(im);
      const J = new T.InstancedMesh(sph, M, A.length); A.forEach((s, i) => { m4.compose(s.b, q.identity(), sc.set(s.r, s.r, s.r)); J.setMatrixAt(i, m4); }); add(d, J); });
    Object.keys(structs).forEach(k => { const [d, t] = k.split('|'); const A = structs[k]; const geo = t === 'panel' ? box : new T.CylinderGeometry(1, 1, 1, 18); const M = mat(d); if (t === 'hydrant') { M.color.set(0xff1744); M.emissive.set(0xff1744); } if (t === 'manhole') { M.transparent = true; M.opacity = 0.55; M.emissiveIntensity = 0.25; }
      const im = new T.InstancedMesh(geo, M, A.length); A.forEach((s, i) => { const h = Math.max(0.2, s.y1 - s.y0); m4.compose(new T.Vector3(s.x, s.y0 + h / 2, s.z), q.identity(), new T.Vector3(t === 'panel' ? 0.9 : s.w, h, t === 'panel' ? 0.4 : s.w)); im.setMatrixAt(i, m4); });
      im.userData = { kind: 'struct', items: A }; add(d, im); pickables.push(im); });
    // extent of the networks → the soil block
    let ex0 = Infinity, ez0 = Infinity, ex1 = -Infinity, ez1 = -Infinity; segs.forEach(s => [s.a, s.b].forEach(p => { ex0 = Math.min(ex0, p.x); ex1 = Math.max(ex1, p.x); ez0 = Math.min(ez0, p.z); ez1 = Math.max(ez1, p.z); })); Object.values(structs).flat().forEach(s => { ex0 = Math.min(ex0, s.x); ex1 = Math.max(ex1, s.x); ez0 = Math.min(ez0, s.z); ez1 = Math.max(ez1, s.z); });
    if (!isFinite(ex0)) { ex0 = -20; ex1 = 20; ez0 = -20; ez1 = 20; }
    const mg = 6; ex0 -= mg; ex1 += mg; ez0 -= mg; ez1 += mg; const depthB = Math.max(3, -minY + 1.2);
    const bw = ex1 - ex0, bd = ez1 - ez0, bc = new T.Vector3((ex0 + ex1) / 2, -depthB / 2, (ez0 + ez1) / 2);
    const st = soilTex(T, depthB); st.repeat.set(Math.max(1, Math.round(Math.max(bw, bd) / 8)), 1);
    const soil = new T.Mesh(new T.BoxGeometry(bw, depthB, bd), [0, 1, 2, 3, 4, 5].map(i => i === 2 ? new T.MeshBasicMaterial({ visible: false }) : i === 3 ? new T.MeshStandardMaterial({ color: 0x24160b, side: T.BackSide, roughness: 1 }) : new T.MeshStandardMaterial({ map: st, side: T.BackSide, roughness: 0.95 })));
    soil.position.copy(bc); S.add(soil);
    const fg = new T.GridHelper(Math.max(bw, bd), Math.round(Math.max(bw, bd) / 5), 0x1fb6c9, 0x15414a); fg.position.set(bc.x, -depthB + 0.02, bc.z); fg.scale.set(bw / Math.max(bw, bd), 1, bd / Math.max(bw, bd)); fg.material.transparent = true; fg.material.opacity = 0.5; S.add(fg);
    const frame = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(bw, depthB, bd)), new T.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.85 })); frame.position.copy(bc); S.add(frame);
    // ground: satellite (filled in async), semi transparent
    const span = Math.max(bw, bd) * 2.6 + 120;
    const gM = new T.MeshStandardMaterial({ color: 0x9aa6a8, transparent: true, opacity: 0.92, side: T.DoubleSide, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
    const gG = new T.PlaneGeometry(1, 1); gG.rotateX(-Math.PI / 2); const ground = new T.Mesh(gG, gM); ground.scale.set(span, 1, span); ground.renderOrder = 5; S.add(ground);
    const oM = new T.MeshStandardMaterial({ color: 0x55605f, transparent: true, opacity: 0.92, side: T.DoubleSide, depthWrite: false, roughness: 1 }); const outer = new T.Mesh(gG.clone(), oM); outer.scale.set(span * 5, 1, span * 5); outer.position.y = -0.06; outer.renderOrder = 4; S.add(outer);
    const fitPlane = (mesh, m) => { const a = XZ([m.bb[0], m.bb[1]]), b = XZ([m.bb[2], m.bb[3]]); mesh.scale.set(b[0] - a[0], 1, a[1] - b[1]); mesh.position.x = (a[0] + b[0]) / 2; mesh.position.z = (a[1] + b[1]) / 2; const t = new T.CanvasTexture(m.cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; mesh.material.map = t; mesh.material.color.set(0xffffff); mesh.material.needsUpdate = true; };
    const llOf = (X, Z) => [X / kx + O[0], -Z / 110540 + O[1]];
    const sat = (async () => { const h = span / 2, a = llOf(-h, h), b = llOf(h, -h); const m = await mosaic([a[0], a[1], b[0], b[1]], 64, opt.roads !== false); if (m) fitPlane(ground, m); const H = span * 2.5, c = llOf(-H, H), d2 = llOf(H, -H); const m2 = await mosaic([c[0], c[1], d2[0], d2[1]], 36, false); if (m2) fitPlane(outer, m2); return !!m; })();
    // context on the ground: kerbs, landscape, buildings
    layers.forEach(l => { const d = l.disc || discOf(l.name); if (!/^(land|kerb|bld|road)$/.test(d)) return;
      l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g) return; const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map(p => p[0]) : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
        rings.forEach(r => { if (r.length < 2) return; const pts = r.map(c => { const xz = XZ(c); return new T.Vector3(xz[0], groundAt(c[0], c[1]) + 0.06, xz[1]); });
          if (d === 'bld' && /Polygon/.test(g.type)) { const sh = new T.Shape(pts.map(p => new T.Vector2(p.x, -p.z))); const eg = new T.ExtrudeGeometry(sh, { depth: 4, bevelEnabled: false }); eg.rotateX(-Math.PI / 2); const m = new T.Mesh(eg, new T.MeshStandardMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.35 })); m.position.y = pts[0].y; add(d, m); }
          else if (d === 'land' && /Polygon/.test(g.type)) { const sh = new T.Shape(pts.map(p => new T.Vector2(p.x, -p.z))); const sg = new T.ShapeGeometry(sh); sg.rotateX(-Math.PI / 2); const m = new T.Mesh(sg, new T.MeshBasicMaterial({ color: COL.land, transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false })); m.position.y = pts[0].y + 0.05; m.renderOrder = 6; add(d, m); }
          else { const ln = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: COL[d] || 0xffffff })); ln.renderOrder = 7; add(d, ln); } }); }); });
    // flow particles
    const fl = []; let budget = 6000; paths.slice().sort((a, b) => b.L - a.L).forEach(P => { if (P.L < 1 || budget <= 0) return; const n = Math.min(60, Math.max(2, Math.round(P.L / (/power|light|tele/.test(P.d) ? 3 : 4)))); for (let i = 0; i < n && budget > 0; i++, budget--) fl.push({ P, s: P.L * i / n }); });
    const fGeo = new T.BufferGeometry(); const fPos = new Float32Array(fl.length * 3), fCol = new Float32Array(fl.length * 3); const tc = new T.Color();
    fl.forEach((o, i) => { tc.set(COL[o.P.d] || 0xffffff).lerp(new T.Color(0xffffff), 0.45); fCol[i * 3] = tc.r; fCol[i * 3 + 1] = tc.g; fCol[i * 3 + 2] = tc.b; o.cum = null; });
    fGeo.setAttribute('position', new T.BufferAttribute(fPos, 3)); fGeo.setAttribute('color', new T.BufferAttribute(fCol, 3));
    const flow = new T.Points(fGeo, new T.PointsMaterial({ size: Math.max(0.18, 0.12 * ex), map: glowTex(T), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true })); flow.renderOrder = 9; S.add(flow);
    paths.forEach(P => { P.cum = [0]; for (let i = 1; i < P.pts.length; i++) P.cum.push(P.cum[i - 1] + P.pts[i].distanceTo(P.pts[i - 1])); P.L3 = P.cum[P.cum.length - 1]; });
    const at = (P, s) => { s = ((s % P.L3) + P.L3) % P.L3; let i = 1; while (i < P.cum.length - 1 && P.cum[i] < s) i++; const t = (s - P.cum[i - 1]) / ((P.cum[i] - P.cum[i - 1]) || 1); return P.pts[i - 1].clone().lerp(P.pts[i], t); };
    // clashes in 3D: where the involved pipes are at that point, their vertical gap, a pulsing ring, a light beam and red sleeves
    const CL = GV.clashLast && GV.clashLast.R ? GV.clashLast.R.filter(r => r.sev !== 'info') : []; const clashes = [];
    const segNear = (x, z, rad) => { const out = []; segs.forEach(s => { const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, L2 = dx * dx + dz * dz; const t = L2 ? Math.max(0, Math.min(1, ((x - s.a.x) * dx + (z - s.a.z) * dz) / L2)) : 0; const px = s.a.x + t * dx, pz = s.a.z + t * dz; const dd = Math.hypot(x - px, z - pz); if (dd < rad) out.push({ s, dd, y: s.a.y + t * (s.b.y - s.a.y), p: new T.Vector3(px, s.a.y + t * (s.b.y - s.a.y), pz) }); }); return out; };
    const ringG = new T.TorusGeometry(1, 0.06, 8, 48), beamG = new T.CylinderGeometry(0.08, 0.08, 1, 8, 1, true);
    CL.slice(0, 300).forEach(r => { const xz = XZ(r.ll); const N = segNear(xz[0], xz[1], 1.6); const best = {}; N.forEach(o => { if (!best[o.s.d] || o.dd < best[o.s.d].dd) best[o.s.d] = o; }); const two = Object.values(best).sort((a, b) => b.y - a.y);
      const col = r.sev === 'err' ? 0xff1f3d : 0xff9100; const y = two.length ? two.reduce((a, o) => a + o.y, 0) / two.length : -1;
      const g = new T.Group(); g.position.set(xz[0], y, xz[1]);
      const ring = new T.Mesh(ringG, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false })); ring.rotation.x = Math.PI / 2; g.add(ring);
      const ring2 = ring.clone(); ring2.material = ring.material.clone(); g.add(ring2);
      const beam = new T.Mesh(beamG, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, blending: T.AdditiveBlending, depthWrite: false })); beam.scale.set(1, 6 - y, 1); beam.position.y = (6 - y) / 2; g.add(beam);
      two.slice(0, 2).forEach(o => { const dir = o.s.b.clone().sub(o.s.a).normalize(); const sl = new T.Mesh(cyl, new T.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, transparent: true, opacity: 0.55, side: T.DoubleSide, depthWrite: false })); sl.quaternion.setFromUnitVectors(up, dir); sl.scale.set(o.s.r * 1.7 + 0.04, 2.2, o.s.r * 1.7 + 0.04); sl.position.copy(o.p).sub(g.position); g.add(sl); });
      let gap = null; if (two.length >= 2 && /^(WUNDER|VGAP|XOK|XNOLV|XCABLE)$/.test(r.code)) { const A = two[0], B = two[1]; gap = (A.y - A.s.r) - (B.y + B.s.r); const dm = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0, A.y - A.s.r - y, 0), new T.Vector3(0, B.y + B.s.r - y, 0)]), new T.LineBasicMaterial({ color: 0xffffff })); g.add(dm); }
      g.userData = { kind: 'clash', r }; ring.userData = g.userData; S.add(g); pickables.push(ring); clashes.push({ r, g, ring, ring2, pos: new T.Vector3(xz[0], y, xz[1]), gap, two, col }); });
    // stats for the dashboard
    const lenBy = {}; paths.forEach(P => { lenBy[P.d] = (lenBy[P.d] || 0) + P.L; });
    return { S, ground, outer, soil, frame, fg, flow, fl, at, pickables, paths, segs, byDisc, clashes, span, datum, O, kx, XZ, llOf, sat, lenBy, box: { x0: ex0, x1: ex1, z0: ez0, z1: ez1, depth: depthB, c: bc }, counts: { segs: segs.length, structs: Object.values(structs).reduce((a, b) => a + b.length, 0), err: CL.filter(r => r.sev === 'err').length, warn: CL.filter(r => r.sev === 'warn').length } };
  }

  /* ---------- the viewer ---------- */
  function open(layers, meta) {
    if (!window.THREE) return GV.showMsg('مكتبة العرض الثلاثي مش محمّلة');
    const ls = (layers || []).filter(l => l.features && l.features.length && l.leaf); if (!ls.length) return GV.toast('مفيش طبقات للعرض');
    meta = meta || {}; close(); const T = window.THREE, X = window.THREE_X;
    if (meta.pid && GV.runClash && (!GV.clashLast || GV.clashLast.pid !== meta.pid)) try { GV.runClash(meta.pid, true); } catch (e) { }
    const set = Object.assign({ ex: 3, ground: 0.92, labels: true, flow: true, bloom: true, roads: true, place: true }, (() => { try { return JSON.parse(GV.store.get('gv_3dset') || '{}'); } catch (e) { return {}; } })());
    const saveSet = () => GV.store.set('gv_3dset', JSON.stringify(set));
    const wrap = el('div', 'v3d'); wrap.id = 'v3d'; document.body.appendChild(wrap);
    const cv = el('canvas', 'v3d-cv'); const ov = el('canvas', 'v3d-ov'); wrap.append(cv, ov);
    $('#busy').classList.add('show'); $('#busyText').textContent = 'ببني المشهد الثلاثي…';
    let B; try { B = build(ls, { ex: set.ex, roads: set.roads, surface: GV.surfaces && GV.surfaces.length ? GV.surfaces[GV.surfaces.length - 1] : null }); } finally { $('#busy').classList.remove('show'); }
    if (!B) { wrap.remove(); return GV.toast('الطبقات مفيهاش إحداثيات'); }
    const ren = new T.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true }); ren.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); ren.toneMapping = T.ACESFilmicToneMapping; ren.toneMappingExposure = 1.05;
    const cam = new T.PerspectiveCamera(50, 1, 0.1, 20000);
    const ctl = new window.THREE_Orbit(cam, cv); ctl.enableDamping = true; ctl.dampingFactor = 0.08; ctl.maxPolarAngle = Math.PI * 0.98; ctl.screenSpacePanning = true;
    const comp = new X.EffectComposer(ren); comp.addPass(new X.RenderPass(B.S, cam)); const bloom = new X.UnrealBloomPass(new T.Vector2(512, 512), 0.75, 0.55, 0.72); comp.addPass(bloom); comp.addPass(new X.OutputPass());
    const sz = Math.max(B.box.x1 - B.box.x0, B.box.z1 - B.box.z0);
    const HOME = { pos: new T.Vector3(B.box.c.x + sz * 0.55, sz * 0.55 + 20, B.box.c.z + sz * 0.75), tgt: new T.Vector3(B.box.c.x, -1, B.box.c.z) };
    cam.position.copy(HOME.pos); ctl.target.copy(HOME.tgt); ctl.update();
    const pname = (ls.find(l => l.proj) && GV.store.get('gv_projects') && (JSON.parse(GV.store.get('gv_projects')).find(p => p.id === ls.find(l => l.proj).proj) || {}).name) || '';
    R = { wrap, ren, cam, ctl, comp, bloom, B, ov, set, title: GV.store.get('gv_3dtitle') || pname || 'عرض الشبكات تحت الأرض', cap: '', walk: null, rec: null, sel: null, tour: null, place: '', ci: -1, tcard: null, t0: performance.now() };
    if (set.place) { const ll = B.llOf(B.box.c.x, B.box.c.z); placeName(ll[0], ll[1]).then(n => { if (R) R.place = n; }); }
    B.sat.then(ok => { if (!ok && R) GV.toast('الخريطة الجوية مش متاحة دلوقتي (محتاجة نت) — العرض شغال من غيرها', 5000); });
    const applySet = () => { B.ground.material.opacity = set.ground; B.outer.material.opacity = Math.min(set.ground, 0.92); B.flow.visible = set.flow; };
    applySet();
    // ---------- UI ----------
    const bar = el('div', 'v3d-bar'); wrap.appendChild(bar);
    const btn = (ic, t, fn, tip) => { const b = el('button', 'v3b'); b.innerHTML = '<span>' + ic + '</span><small>' + t + '</small>'; if (tip) b.title = tip; b.onclick = fn; bar.appendChild(b); return b; };
    const tb = btn('🎬', 'فيلم تلقائي', () => tour(false), 'جولة سينمائية كاملة على المشروع والتعارضات');
    const trb = btn('🎥', 'سجّل الفيلم', () => tour(true), 'نفس الجولة وبتتحفظ فيديو MP4 في الآخر');
    btn('🛰️', 'من فوق', () => { stopTour(); groundTo(set.ground); fly(HOME.pos, HOME.tgt); }, 'منظر الخريطة الجوية ومكان المشروع');
    btn('⛏️', 'تحت الأرض', () => { stopTour(); groundTo(0.18); fly(new T.Vector3(B.box.c.x + sz * 0.35, -B.box.depth * 0.35, B.box.c.z + sz * 0.45), new T.Vector3(B.box.c.x, -B.box.depth * 0.55, B.box.c.z)); }, 'الأرض بتشف والكاميرا بتنزل جوه البلوك');
    btn('🚶', 'نفق', () => { stopTour(); GV.toast('دوس على أي ماسورة أو كيبل وهمشي جنبه', 4000); R.pickWalk = true; }, 'امشي جنب خط تحت الأرض');
    const cb = btn('⚠️', 'التعارضات', () => { stopTour(); nextClash(1); }, 'روح للتعارض اللي بعده'); if (!B.clashes.length) cb.disabled = true;
    const rb = btn('⏺', 'سجّل الشاشة', () => R.rec ? stopRec() : startRec(), 'سجّل أي حاجة بتعملها في العرض');
    btn('⚙️', 'إعدادات', () => { pan.style.display = pan.style.display === 'none' ? '' : 'none'; });
    btn('❔', 'إزاي؟', () => { help.style.display = ''; });
    btn('✕', 'اقفل', close);
    R.rb = rb;
    // settings panel
    const pan = el('div', 'v3d-pan'); pan.style.display = 'none'; wrap.appendChild(pan);
    const row = (lab, inp) => { const r = el('label', 'v3r'); r.append(el('span', null, lab), inp); pan.appendChild(r); return inp; };
    const ti = row('عنوان العرض', el('input')); ti.value = R.title; ti.oninput = () => { R.title = ti.value; GV.store.set('gv_3dtitle', ti.value); };
    const ci = row('تعليق على الشاشة', el('input')); ci.placeholder = 'يظهر تحت ويتسجل في الفيديو'; ci.oninput = () => { R.cap = ci.value; };
    const gs = row('شفافية الأرض', el('input')); gs.type = 'range'; gs.min = 0; gs.max = 1; gs.step = 0.05; gs.value = set.ground; gs.oninput = () => { set.ground = +gs.value; applySet(); saveSet(); };
    const exS = row('تكبير الأقطار', el('select')); [1, 2, 3, 5, 10].forEach(k => { const o = el('option', null, '×' + k); o.value = k; exS.appendChild(o); }); exS.value = set.ex; exS.onchange = () => { set.ex = +exS.value; saveSet(); open(ls, meta); };
    const tg = (lab, k, fn) => { const c = el('input'); c.type = 'checkbox'; c.checked = set[k]; c.onchange = () => { set[k] = c.checked; saveSet(); if (fn) fn(); applySet(); }; row(lab, c); };
    tg('أسماء وبيانات على المواسير', 'labels'); tg('حركة السريان جوه الخطوط', 'flow'); tg('توهج (Glow)', 'bloom'); tg('أسماء الشوارع على الخريطة', 'roads', () => open(ls, meta)); tg('اسم المنطقة في العرض', 'place');
    pan.appendChild(el('b', 'v3h', 'الشبكات (اضغط عشان تخفي/تظهر)'));
    const nl = el('div', 'v3nets'); Object.keys(B.byDisc).forEach(d => { const c = el('button', 'v3net on'); c.innerHTML = '<i style="background:' + hex(COL[d] || 0xffffff) + '"></i>' + (AR[d] || ({ land: 'لاندسكيب', kerb: 'بلدورة', bld: 'مباني', road: 'طرق' })[d] || d); c.onclick = () => { const on = !c.classList.contains('on'); c.classList.toggle('on', on); B.byDisc[d].forEach(o => o.visible = on); R.hidden = R.hidden || {}; R.hidden[d] = !on; }; nl.appendChild(c); }); pan.appendChild(nl);
    const help = el('div', 'v3d-help'); help.innerHTML = '<b>🧊 العرض الثلاثي — إزاي تستخدمه</b><div>🎬 <b>فيلم تلقائي</b>: دوسة واحدة والبرنامج يعمل جولة كاملة: مكان المشروع على الخريطة ← نظرة عامة ← ينزل تحت الأرض ← يلف على كل تعارض ويشرحه ← يمشي في نفق جنب أطول خط ← ملخص.</div><div>🎥 <b>سجّل الفيلم</b>: نفس الجولة وتتحفظ فيديو MP4 لوحدها في الآخر.</div><div>🖱️ <b>بإيدك</b>: اسحب = لف · عجلة الماوس = زوم · كليك يمين واسحب = تحريك. على الموبايل: صباع = لف، صباعين = زوم وتحريك.</div><div>👆 <b>اضغط على أي ماسورة</b> تظهر بياناتها، وعلى الحلقة الحمرا يظهر التعارض.</div><div>⚙️ من الإعدادات: شفافية الأرض، تكبير الأقطار، إخفاء شبكة، العنوان والتعليق اللي يظهر في الفيديو.</div>';
    const hx = el('button', 'chip done', 'تمام، فهمت'); hx.onclick = () => { help.style.display = 'none'; GV.store.set('gv_3dhelp', '1'); }; help.appendChild(hx); wrap.appendChild(help); if (GV.store.get('gv_3dhelp')) help.style.display = 'none';
    const sp = el('div', 'v3d-speed'); sp.innerHTML = '<span>سرعة المشي</span>'; const spI = el('input'); spI.type = 'range'; spI.min = 0.5; spI.max = 12; spI.step = 0.5; spI.value = 3; sp.appendChild(spI); const ps = el('button', 'chip', '⏸'); ps.onclick = () => { if (R.walk) { R.walk.pause = !R.walk.pause; ps.textContent = R.walk.pause ? '▶' : '⏸'; } }; const ex2 = el('button', 'chip', 'اخرج من النفق'); ex2.onclick = () => endWalk(); sp.append(ps, ex2); sp.style.display = 'none'; wrap.appendChild(sp); R.sp = sp; R.spI = spI;
    // ---------- picking ----------
    const ray = new T.Raycaster(); const mouse = new T.Vector2(); let down = null;
    cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; if (R.tour && !R.tour.rec) stopTour(); });
    cv.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const r = cv.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mouse, cam);
      const hit = ray.intersectObjects(B.pickables.filter(o => o.visible !== false && (!o.parent || o.parent.visible !== false)), false)[0]; if (!hit) { R.sel = null; return; }
      const ud = hit.object.userData; if (ud.kind === 'clash') { const c = B.clashes.find(c => c.r === ud.r); if (c) focusClash(c); return; }
      const it = ud.items[hit.instanceId]; if (!it) return;
      if (R.pickWalk && ud.kind === 'pipe') { R.pickWalk = false; startWalk(it.path); return; }
      if (ud.kind === 'pipe') return selPath(it.path, hit.point);
      const p = it.f.properties || {}; const keys = Object.keys(p).filter(k => p[k] != null && p[k] !== '' && !/^(shape|objectid|globalid|fid)/i.test(k)).slice(0, 7);
      R.sel = { t: '● ' + it.l.name, c: COL[it.d] || 0xffffff, lines: keys.map(k => k + ': ' + p[k]), p: hit.point.clone() }; });
    function selPath(P, pt) { const p = P.f.properties || {}; const keys = Object.keys(p).filter(k => p[k] != null && p[k] !== '' && !/^(shape|objectid|globalid|fid|start_?pipe|end_?pipe)/i.test(k)).slice(0, 4);
      R.sel = { t: (AR[P.d] || P.d) + ' — ' + P.l.name, c: COL[P.d], p: pt || P.pts[Math.floor(P.pts.length / 2)].clone(), lines: [P.id ? 'الرقم: ' + P.id : '', P.dia ? 'القطر: Ø' + P.dia : '', P.mat ? 'الخامة: ' + P.mat : '', 'الطول: ' + P.L.toFixed(1) + ' م', 'العمق عند النقطة: ' + Math.max(0, -(pt || P.pts[0]).y).toFixed(2) + ' م'].filter(Boolean).concat(keys.map(k => k + ': ' + p[k])) }; }
    // ---------- camera moves ----------
    function fly(pos, tgt, ms) { const p0 = cam.position.clone(), t0 = ctl.target.clone(); const t1 = performance.now(); ms = ms || 1600; return new Promise(res => { R.flyTo = now => { const k = Math.min(1, (now - t1) / ms), e = ease(k); cam.position.lerpVectors(p0, pos, e); ctl.target.lerpVectors(t0, tgt, e); if (k >= 1) { R.flyTo = null; res(); } }; }); }
    function groundTo(v, ms) { const a = B.ground.material.opacity, t1 = performance.now(); ms = ms || 1200; R.gFade = now => { const k = Math.min(1, (now - t1) / ms); const o = a + (v - a) * ease(k); B.ground.material.opacity = o; B.outer.material.opacity = Math.min(o, 0.92); if (k >= 1) R.gFade = null; }; }
    function orbit(center, rad, h, a0, a1, ms) { const t1 = performance.now(); return new Promise(res => { R.flyTo = now => { const k = Math.min(1, (now - t1) / ms); const a = a0 + (a1 - a0) * k; cam.position.set(center.x + Math.cos(a) * rad, center.y + h, center.z + Math.sin(a) * rad); ctl.target.copy(center); if (k >= 1) { R.flyTo = null; res(); } }; }); }
    const wait = ms => new Promise(r => setTimeout(r, ms));
    function focusClash(c, quick) { R.ci = B.clashes.indexOf(c); groundTo(Math.min(set.ground, 0.25)); const d = 7 + (c.two.length ? 0 : 3); R.sel = clashCard(c); return fly(new T.Vector3(c.pos.x + d, c.pos.y + d * 0.55, c.pos.z + d * 0.8), c.pos.clone(), quick ? 1000 : 1700); }
    function clashCard(c) { return { k: c, t: (c.r.sev === 'err' ? '⛔ تعارض' : '⚠️ تنبيه') + ' ' + (R.ci + 1) + ' من ' + B.clashes.length + ' — ' + (TAG[c.r.code] || ''), c: c.col, p: c.pos.clone(), lines: [c.r.msg].concat(c.gap != null ? ['في العرض: ' + gapTxt(c.gap) + ' (من سطح الماسورة لسطح التانية)'] : []).concat([c.r.a + (c.r.b ? ' ↔ ' + c.r.b : '')]) }; }
    function nextClash(dir) { if (!B.clashes.length) return; const order = B.clashes; R.ci = ((R.ci + dir) % order.length + order.length) % order.length; focusClash(order[R.ci]); }
    // ---------- tunnel walk ----------
    function startWalk(P) { if (P.pts.length < 2) return; R.walk = { P, s: 0, pause: false }; ctl.enabled = false; sp.style.display = ''; groundTo(0.15); selPath(P); }
    function endWalk() { R.walk = null; sp.style.display = 'none'; ctl.enabled = true; }
    // ---------- cinematic tour ----------
    async function tour(rec) {
      stopTour(); endWalk(); help.style.display = 'none'; pan.style.display = 'none'; const my = R.tour = { rec, alive: true }; const live = () => R && R.tour === my && my.alive;
      bar.classList.add('dim'); if (rec) startRec(true);
      const c = B.box.c, nets = Object.keys(B.lenBy).filter(d => AR[d]);
      const totals = nets.map(d => AR[d] + ' ' + fmtL(B.lenBy[d])).join(' · ');
      // 1) where is the project
      R.sel = null; B.ground.material.opacity = 0.95; B.outer.material.opacity = 0.92; cam.position.set(c.x, sz * 3 + 250, c.z + sz * 0.6 + 60); ctl.target.set(c.x, 0, c.z);
      R.tcard = { a: R.title, b: (R.place && set.place ? '📍 ' + R.place + ' · ' : '') + new Date().toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' }), t: performance.now() };
      await fly(new T.Vector3(c.x, sz * 1.1 + 60, c.z + sz * 0.9 + 30), new T.Vector3(c.x, 0, c.z), 5500); if (!live()) return; R.tcard = null;
      // 2) overview orbit above ground
      R.cap = 'نظرة عامة على المشروع: ' + totals; await orbit(new T.Vector3(c.x, 0, c.z), sz * 0.85 + 20, sz * 0.55 + 15, Math.PI * 0.5, Math.PI * 0.95, 6500); if (!live()) return;
      // 3) under the ground
      R.cap = 'بننزل تحت الأرض: كل شبكة على عمقها الحقيقي، والنقط المنورة هي اتجاه السريان'; groundTo(0.15, 2200);
      await fly(new T.Vector3(c.x + sz * 0.45, -B.box.depth * 0.3, c.z + sz * 0.5), new T.Vector3(c.x, -B.box.depth * 0.55, c.z), 3500); if (!live()) return;
      await orbit(new T.Vector3(c.x, -B.box.depth * 0.5, c.z), sz * 0.55 + 6, B.box.depth * 0.2, Math.atan2(sz * 0.5, sz * 0.45), Math.atan2(sz * 0.5, sz * 0.45) + Math.PI * 0.55, 6000); if (!live()) return;
      // 4) every clash (errors first, up to 8)
      const list = B.clashes.slice().sort((a, b) => (a.r.sev === 'err' ? 0 : 1) - (b.r.sev === 'err' ? 0 : 1)).slice(0, 8);
      if (list.length) { R.cap = 'فحص التعارضات: ⛔ ' + B.counts.err + ' تعارض · ⚠️ ' + B.counts.warn + ' تنبيه'; await wait(1800); if (!live()) return; }
      for (const k of list) { R.cap = ''; await focusClash(k); if (!live()) return; const a0 = Math.atan2(cam.position.z - k.pos.z, cam.position.x - k.pos.x), rad = Math.hypot(cam.position.x - k.pos.x, cam.position.z - k.pos.z); R.focus = k; await orbit(k.pos, rad, cam.position.y - k.pos.y, a0, a0 + Math.PI * 0.6, 5200); R.focus = null; if (!live()) return; }
      R.sel = null;
      // 5) tunnel beside the longest line
      const P = B.paths.slice().sort((a, b) => b.L - a.L)[0];
      if (P) { R.cap = 'جولة في نفق جنب ' + (AR[P.d] || '') + ' ' + (P.id || P.l.name); startWalk(P); R.walk.speed = Math.max(3, P.L3 / 9); const t1 = performance.now(); while (live() && R.walk && R.walk.s < R.walk.P.L3 - 0.5 && performance.now() - t1 < 11000) await wait(100); endWalk(); if (!live()) return; }
      // 6) summary
      R.cap = ''; R.sel = null; groundTo(0.55, 2500); await fly(new T.Vector3(c.x + sz * 0.7, sz * 0.7 + 25, c.z + sz * 0.9), new T.Vector3(c.x, -1, c.z), 3500); if (!live()) return;
      R.tcard = { a: 'الملخص', b: totals + (B.clashes.length ? '  ·  ⛔ ' + B.counts.err + ' تعارض  ·  ⚠️ ' + B.counts.warn + ' تنبيه' : '  ·  ✅ مفيش تعارضات'), t: performance.now() };
      await wait(4500); R.tcard = null; if (!live()) return;
      R.tour = null; bar.classList.remove('dim'); if (rec) stopRec(); }
    function stopTour() { if (!R.tour) return; const was = R.tour; R.tour = null; was.alive = false; R.flyTo = null; R.tcard = null; R.cap = ci.value; R.focus = null; bar.classList.remove('dim'); if (R.walk) endWalk(); if (was.rec && R.rec) stopRec(); }
    // ---------- recording ----------
    function startRec(auto) { if (R.rec) return; const w = cv.width, h = cv.height; const rc = document.createElement('canvas'); rc.width = w - w % 2; rc.height = h - h % 2; const rx = rc.getContext('2d'); const st = rc.captureStream(30);
      const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']; const mt = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)); if (!mt) return GV.showMsg('المتصفح ده مش بيدعم تسجيل الفيديو');
      const mr = new MediaRecorder(st, { mimeType: mt, videoBitsPerSecond: 10e6 }); const chunks = []; mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = async () => { const blob = new Blob(chunks, { type: mt }); const ext = /mp4/.test(mt) ? 'mp4' : 'webm'; await GV.saveFile((R && R.title || 'عرض ثلاثي') + '_' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.' + ext, new Uint8Array(await blob.arrayBuffer())); GV.toast('✅ اتحفظ الفيديو (' + ext + ')', 5000); };
      R.rec = { mr, rc, rx, t: performance.now() }; mr.start(500); rb.classList.add('rec'); rb.querySelector('small').textContent = 'وقّف'; trb.disabled = true; }
    function stopRec() { if (!R.rec) return; R.rec.mr.stop(); R.rec = null; rb.classList.remove('rec'); rb.querySelector('small').textContent = 'سجّل الشاشة'; trb.disabled = false; }
    // ---------- HUD (drawn on a canvas → identical on screen and in the video) ----------
    const fmtL = m => m >= 1000 ? (m / 1000).toFixed(2) + ' كم' : Math.round(m) + ' م';
    const mini = (() => { const c = document.createElement('canvas'); c.width = c.height = 360; const x = c.getContext('2d'); const bx = B.box, k = 320 / Math.max(bx.x1 - bx.x0, bx.z1 - bx.z0); const mx = X0 => 20 + (X0 - bx.x0) * k, mz = Z0 => 20 + (Z0 - bx.z0) * k; x.lineCap = 'round';
      B.paths.forEach(P => { x.strokeStyle = hex(COL[P.d] || 0xffffff); x.lineWidth = /sewer|storm/.test(P.d) ? 3 : 2; x.beginPath(); P.pts.forEach((p, i) => i ? x.lineTo(mx(p.x), mz(p.z)) : x.moveTo(mx(p.x), mz(p.z))); x.stroke(); });
      B.clashes.forEach(c => { x.fillStyle = hex(c.col); x.beginPath(); x.arc(mx(c.pos.x), mz(c.pos.z), 5, 0, 7); x.fill(); }); return { c, mx, mz }; })();
    const v3 = new T.Vector3(); const proj = p => { v3.copy(p).project(cam); return v3.z < 1 ? [(v3.x + 1) / 2, (1 - v3.y) / 2] : null; };
    const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    const panel = (c, x, y, w, h, s, accent) => { c.save(); c.fillStyle = 'rgba(6,18,29,.72)'; rr(c, x, y, w, h, 10 * s); c.fill(); c.strokeStyle = accent || 'rgba(103,232,249,.55)'; c.lineWidth = 1.2 * s; c.stroke(); c.strokeStyle = accent || '#67e8f9'; c.lineWidth = 2.5 * s; const L = 14 * s; [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]].forEach(([a, b, dx, dy]) => { c.beginPath(); c.moveTo(a, b + dy * L); c.lineTo(a, b); c.lineTo(a + dx * L, b); c.stroke(); }); c.restore(); };
    const F = (s, px, b) => (b ? 'bold ' : '') + Math.round(px * s) + 'px "Segoe UI", Tahoma, system-ui, sans-serif';
    const wrapTxt = (c, t, maxW) => { const out = []; let line = ''; String(t).split(' ').forEach(w => { const tt = line ? line + ' ' + w : w; if (c.measureText(tt).width > maxW && line) { out.push(line); line = w; } else line = tt; }); if (line) out.push(line); return out; };
    function hud(c, w, h, now) {
      c.clearRect(0, 0, w, h); const s = Math.max(0.6, Math.min(w, h * 16 / 9) / 1280); c.direction = 'rtl'; c.textBaseline = 'middle';
      const time = (now - R.t0) / 1000;
      // labels in the scene: pipes nearby
      if (set.labels && !R.tcard) { const cand = []; B.paths.forEach(P => { if (P.L < 3 || (R.hidden && R.hidden[P.d])) return; const m = P.pts[Math.floor(P.pts.length / 2)].clone(); if (P.pts.length === 2) m.lerpVectors(P.pts[0], P.pts[1], 0.5); const d = m.distanceTo(cam.position); cand.push({ P, m, d }); }); cand.sort((a, b) => a.d - b.d);
        let n = 0; const used = []; c.font = F(s, 13); for (const o of cand) { if (n >= 7 || o.d > sz * 1.4 + 40) break; const pp = proj(o.m); if (!pp) continue; const X0 = pp[0] * w, Y0 = pp[1] * h; if (X0 < 0 || X0 > w || Y0 < 0 || Y0 > h) continue;
          const t = (AR[o.P.d] || '') + (o.P.dia ? ' Ø' + o.P.dia : '') + (o.P.id ? ' · ' + o.P.id : '') + ' · عمق ' + Math.max(0, -o.m.y).toFixed(1) + 'م'; const tw = c.measureText(t).width + 16 * s; const lx = X0, ly = Y0 - 46 * s;
          if (used.some(u => Math.abs(u[0] - lx) < (u[2] + tw) / 2 && Math.abs(u[1] - ly) < 26 * s)) continue; used.push([lx, ly, tw]); n++;
          c.strokeStyle = hex(COL[o.P.d]); c.lineWidth = 1.3 * s; c.beginPath(); c.moveTo(X0, Y0); c.lineTo(lx, ly + 11 * s); c.stroke(); c.fillStyle = hex(COL[o.P.d]); c.beginPath(); c.arc(X0, Y0, 3 * s, 0, 7); c.fill();
          c.fillStyle = 'rgba(6,18,29,.8)'; rr(c, lx - tw / 2, ly - 11 * s, tw, 22 * s, 6 * s); c.fill(); c.strokeStyle = hex(COL[o.P.d]); c.stroke(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(t, lx, ly); } }
      // clash tags: small one-line tags (the full explanation shows in the card when one is opened)
      if (!R.tcard) { const L = B.clashes.map(k => ({ k, d: k.pos.distanceTo(cam.position) })).sort((a, b) => a.d - b.d).slice(0, 6); const used2 = [];
        L.forEach(({ k }) => { if (R.hidden && k.two.some(o => R.hidden[o.s.d])) return; if (R.sel && R.sel.k === k) return; const pp = proj(k.pos); if (!pp) return; const X0 = pp[0] * w, Y0 = pp[1] * h; if (X0 < 0 || X0 > w || Y0 < 0 || Y0 > h) return;
          c.font = F(s, 12.5, true); const t1 = (k.r.sev === 'err' ? '⛔ ' : '⚠️ ') + (k.gap != null ? gapTxt(k.gap) : (TAG[k.r.code] || 'تعارض')); const tw = c.measureText(t1).width + 18 * s; const lx = X0, ly = Y0 - 58 * s;
          if (used2.some(u => Math.abs(u[0] - lx) < (u[2] + tw) / 2 + 4 * s && Math.abs(u[1] - ly) < 28 * s)) return; used2.push([lx, ly, tw]);
          c.strokeStyle = hex(k.col); c.lineWidth = 1.4 * s; c.beginPath(); c.moveTo(X0, Y0); c.lineTo(lx, ly + 12 * s); c.stroke();
          c.fillStyle = 'rgba(40,4,10,.85)'; rr(c, lx - tw / 2, ly - 12 * s, tw, 24 * s, 12 * s); c.fill(); c.strokeStyle = hex(k.col); c.stroke(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(t1, lx, ly); }); }
      // title (top right)
      c.textAlign = 'right'; c.font = F(s, 22, true); const tw = Math.max(c.measureText(R.title).width, 220 * s) + 36 * s; panel(c, w - tw - 16 * s, 14 * s, tw, 64 * s, s); c.fillStyle = '#fff'; c.fillText(R.title, w - 34 * s, 38 * s);
      c.font = F(s, 12); c.fillStyle = '#7dd3fc'; c.fillText(((R.place && set.place) ? '📍 ' + R.place + '  ·  ' : '') + 'عرض ثلاثي تحت الأرض', w - 34 * s, 62 * s);
      // stats (right)
      const nets = Object.keys(B.lenBy).filter(d => AR[d]); const sy = 90 * s, sh = (52 + nets.length * 26 + 40) * s, swd = 250 * s; panel(c, w - swd - 16 * s, sy, swd, sh, s);
      c.font = F(s, 13, true); c.fillStyle = '#67e8f9'; c.fillText('أطوال الشبكات', w - 34 * s, sy + 20 * s); const mxL = Math.max(1, ...nets.map(d => B.lenBy[d]));
      nets.forEach((d, i) => { const y = sy + (46 + i * 26) * s; c.fillStyle = hex(COL[d]); c.font = F(s, 12, true); c.textAlign = 'right'; c.fillText(AR[d], w - 34 * s, y); c.textAlign = 'left'; c.fillStyle = '#e2e8f0'; c.font = F(s, 12); c.fillText(fmtL(B.lenBy[d]), w - swd + 2 * s, y);
        const bl = swd - 190 * s, bx0 = w - swd + 70 * s, bwid = bl * B.lenBy[d] / mxL; c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(bx0, y - 4 * s, bl, 8 * s); c.fillStyle = hex(COL[d]); c.fillRect(bx0 + bl - bwid, y - 4 * s, bwid, 8 * s); });
      c.textAlign = 'right'; const cy = sy + sh - 22 * s; c.font = F(s, 13, true); c.fillStyle = B.counts.err ? '#ff4d6d' : '#4ade80'; c.fillText(B.clashes.length ? '⛔ ' + B.counts.err + ' تعارض   ⚠️ ' + B.counts.warn + ' تنبيه' : '✅ مفيش تعارضات', w - 34 * s, cy);
      // depth gauge (left)
      const gx = 26 * s, gy = 120 * s, gh = 220 * s; panel(c, gx - 10 * s, gy - 30 * s, 74 * s, gh + 56 * s, s); c.textAlign = 'center'; c.font = F(s, 11, true); c.fillStyle = '#67e8f9'; c.fillText('العمق', gx + 27 * s, gy - 14 * s);
      const D = Math.ceil(B.box.depth); const yOf = m => gy + gh * Math.min(1, Math.max(0, (m + 3) / (D + 3))); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1 * s; c.beginPath(); c.moveTo(gx + 40 * s, gy); c.lineTo(gx + 40 * s, gy + gh); c.stroke();
      c.font = F(s, 10); c.textAlign = 'right'; for (let m = -3; m <= D; m++) { const y = yOf(m); c.strokeStyle = m === 0 ? '#facc15' : 'rgba(255,255,255,.4)'; c.beginPath(); c.moveTo(gx + 34 * s, y); c.lineTo(gx + 46 * s, y); c.stroke(); if (m % (D > 6 ? 2 : 1) === 0) { c.fillStyle = m === 0 ? '#facc15' : '#cbd5e1'; c.fillText(m === 0 ? 'الأرض' : (m > 0 ? '-' : '+') + Math.abs(m), gx + 30 * s, y); } }
      const camD = -cam.position.y; const cyy = yOf(Math.min(D, Math.max(-3, camD))); c.fillStyle = camD > 0 ? '#22d3ee' : '#fde047'; c.beginPath(); c.moveTo(gx + 48 * s, cyy); c.lineTo(gx + 58 * s, cyy - 6 * s); c.lineTo(gx + 58 * s, cyy + 6 * s); c.fill();
      c.textAlign = 'center'; c.font = F(s, 11, true); c.fillText(camD > 0 ? 'تحت ' + camD.toFixed(1) + 'م' : 'فوق ' + (-camD).toFixed(0) + 'م', gx + 27 * s, gy + gh + 14 * s);
      // compass (top left)
      const az = Math.atan2(cam.position.x - ctl.target.x, cam.position.z - ctl.target.z); const ccx = 60 * s, ccy = 58 * s, cr = 30 * s; c.fillStyle = 'rgba(6,18,29,.72)'; c.beginPath(); c.arc(ccx, ccy, cr + 8 * s, 0, 7); c.fill(); c.strokeStyle = 'rgba(103,232,249,.6)'; c.lineWidth = 1.5 * s; c.stroke();
      c.save(); c.translate(ccx, ccy); c.rotate(az); c.fillStyle = '#ef4444'; c.beginPath(); c.moveTo(0, -cr); c.lineTo(7 * s, 0); c.lineTo(-7 * s, 0); c.fill(); c.fillStyle = '#e2e8f0'; c.beginPath(); c.moveTo(0, cr); c.lineTo(7 * s, 0); c.lineTo(-7 * s, 0); c.fill(); c.font = F(s, 12, true); c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText('N', 0, -cr - 1 * s); c.restore();
      // mini-map (bottom left)
      const ms = 150 * s, mxp = 16 * s, myp = h - ms - 86 * s; panel(c, mxp, myp, ms, ms, s); c.save(); rr(c, mxp, myp, ms, ms, 10 * s); c.clip(); c.globalAlpha = 0.95; c.drawImage(mini.c, mxp, myp, ms, ms); c.restore();
      const k2 = ms / 360; const px = mxp + mini.mx(cam.position.x) * k2, pz = myp + mini.mz(cam.position.z) * k2, tx = mxp + mini.mx(ctl.target.x) * k2, tz = myp + mini.mz(ctl.target.z) * k2; c.strokeStyle = '#fde047'; c.lineWidth = 2 * s; c.beginPath(); c.moveTo(Math.min(mxp + ms, Math.max(mxp, px)), Math.min(myp + ms, Math.max(myp, pz))); c.lineTo(tx, tz); c.stroke(); c.fillStyle = '#fde047'; c.beginPath(); c.arc(Math.min(mxp + ms, Math.max(mxp, px)), Math.min(myp + ms, Math.max(myp, pz)), 5 * s, 0, 7); c.fill();
      // legend (bottom right)
      const lg = Object.keys(B.byDisc).filter(d => AR[d] && !(R.hidden && R.hidden[d])); c.font = F(s, 12, true); let lw = 20 * s; lg.forEach(d => lw += c.measureText(AR[d]).width + 30 * s); if (B.clashes.length) lw += 70 * s; const lx0 = w - lw - 16 * s, ly0 = h - 120 * s; panel(c, lx0, ly0, lw, 30 * s, s); let xx = w - 26 * s; c.textAlign = 'right';
      lg.forEach(d => { c.fillStyle = hex(COL[d]); c.beginPath(); c.arc(xx - 5 * s, ly0 + 15 * s, 5 * s, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillText(AR[d], xx - 14 * s, ly0 + 15 * s); xx -= c.measureText(AR[d]).width + 30 * s; }); if (B.clashes.length) { c.fillStyle = '#ff1f3d'; c.beginPath(); c.arc(xx - 5 * s, ly0 + 15 * s, 5 * s, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillText('تعارض', xx - 14 * s, ly0 + 15 * s); }
      // selected element card (with leader)
      if (R.sel && !R.tcard) { const S0 = R.sel; c.font = F(s, 12); const ls2 = S0.lines.flatMap(t => wrapTxt(c, t, 300 * s)).slice(0, 8); const bw = 330 * s, bh = (40 + ls2.length * 19) * s, bx = 90 * s, by = 120 * s; const pp = proj(S0.p);
        if (pp) { c.strokeStyle = hex(S0.c); c.lineWidth = 1.5 * s; c.beginPath(); c.moveTo(pp[0] * w, pp[1] * h); c.lineTo(bx + bw, by + bh / 2); c.stroke(); c.fillStyle = hex(S0.c); c.beginPath(); c.arc(pp[0] * w, pp[1] * h, (4 + 2 * Math.sin(time * 5)) * s, 0, 7); c.fill(); }
        panel(c, bx, by, bw, bh, s, hex(S0.c)); c.textAlign = 'right'; c.font = F(s, 15, true); c.fillStyle = hex(S0.c); c.fillText(S0.t, bx + bw - 14 * s, by + 20 * s); c.font = F(s, 12); c.fillStyle = '#e2e8f0'; ls2.forEach((t, i) => c.fillText(t, bx + bw - 14 * s, by + (42 + i * 19) * s)); }
      // caption (subtitle)
      const cap = R.walk ? (R.cap ? R.cap + ' — ' : '🚶 ') + Math.round(R.walk.s) + ' / ' + Math.round(R.walk.P.L3) + ' م · عمق ' + Math.max(0, -R.walk.cur.y).toFixed(2) + ' م' : R.cap;
      if (cap && !R.tcard) { c.font = F(s, 20, true); c.textAlign = 'center'; const L2 = wrapTxt(c, cap, w * 0.6); L2.forEach((t, i) => { const tw2 = c.measureText(t).width + 40 * s, y = h - (150 + (L2.length - 1 - i) * 36) * s; c.fillStyle = 'rgba(0,0,0,.62)'; rr(c, w / 2 - tw2 / 2, y - 17 * s, tw2, 34 * s, 8 * s); c.fill(); c.fillStyle = '#fff'; c.fillText(t, w / 2, y); }); }
      // title card
      if (R.tcard) { const k = Math.min(1, (now - R.tcard.t) / 900); c.globalAlpha = k; c.fillStyle = 'rgba(2,10,18,.45)'; c.fillRect(0, h * 0.36, w, h * 0.28); c.textAlign = 'center'; c.font = F(s, 46, true); c.fillStyle = '#fff'; c.fillText(R.tcard.a, w / 2, h * 0.46); c.font = F(s, 20); c.fillStyle = '#7dd3fc'; wrapTxt(c, R.tcard.b, w * 0.8).forEach((t, i) => c.fillText(t, w / 2, h * 0.54 + i * 30 * s)); c.strokeStyle = '#67e8f9'; c.lineWidth = 2 * s; c.beginPath(); c.moveTo(w / 2 - 160 * s * k, h * 0.5); c.lineTo(w / 2 + 160 * s * k, h * 0.5); c.stroke(); c.globalAlpha = 1; }
      // rec dot + attribution
      if (R.rec) { c.fillStyle = Math.sin(time * 6) > 0 ? '#ef4444' : 'rgba(239,68,68,.4)'; c.beginPath(); c.arc(120 * s, 58 * s, 7 * s, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = F(s, 12, true); c.textAlign = 'left'; const sec = Math.floor((now - R.rec.t) / 1000); c.fillText('REC ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'), 132 * s, 58 * s); }
      c.font = F(s, 10); c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText('GIS Viewer 3D  ·  Imagery © Esri', 16 * s, h - 12 * s);
    }
    // ---------- loop ----------
    const ox = ov.getContext('2d'); let last = performance.now();
    const size = () => { const w = wrap.clientWidth, h = wrap.clientHeight; ren.setSize(w, h, false); comp.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); ov.width = cv.width; ov.height = cv.height; };
    window.addEventListener('resize', size); R.size = size; size();
    const fArr = B.flow.geometry.attributes.position;
    const loop = now => { if (!R || R.wrap !== wrap) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; const time = (now - R.t0) / 1000;
      if (R.gFade) R.gFade(now);
      if (R.flyTo) R.flyTo(now);
      if (R.walk) { const W = R.walk, P = W.P; if (!W.pause) W.s = Math.min(P.L3, W.s + dt * (W.speed || +R.spI.value)); const p = B.at(P, Math.min(W.s, P.L3 - 0.01)), q2 = B.at(P, Math.min(P.L3 - 0.001, W.s + 0.5)); const dir = q2.clone().sub(p); dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0); dir.normalize(); W.cur = p; const side = new T.Vector3(-dir.z, 0, dir.x); const eye = p.clone().addScaledVector(side, 1.4 + P.r).add(new T.Vector3(0, 0.45 + P.r, 0)).addScaledVector(dir, -2.6); cam.position.lerp(eye, 0.12); const look = B.at(P, Math.min(P.L3 - 0.001, W.s + 6)); ctl.target.lerp(look, 0.12); cam.lookAt(ctl.target); if (W.s >= P.L3) W.pause = true; }
      else ctl.update();
      if (set.flow) { B.fl.forEach((o, i) => { o.s += dt * (/power|light|tele/.test(o.P.d) ? 6 : 1.6); const p = B.at(o.P, o.s); fArr.array[i * 3] = p.x; fArr.array[i * 3 + 1] = p.y; fArr.array[i * 3 + 2] = p.z; }); fArr.needsUpdate = true; }
      B.clashes.forEach((k, i) => { const ph = (time * 0.8 + i * 0.37) % 1; const sc1 = 0.6 + ph * 2.4; k.ring.scale.set(sc1, sc1, sc1); k.ring.material.opacity = 0.95 * (1 - ph); const sc2 = 0.9 + 0.15 * Math.sin(time * 4); k.ring2.scale.set(sc2, sc2, sc2); k.ring2.material.opacity = 0.9; });
      B.frame.material.opacity = 0.55 + 0.3 * Math.sin(time * 1.5);
      bloom.enabled = set.bloom; comp.render(); hud(ox, ov.width, ov.height, now);
      if (R.rec) { R.rec.rx.drawImage(cv, 0, 0); R.rec.rx.drawImage(ov, 0, 0); }
      R.raf = requestAnimationFrame(loop); };
    R.raf = requestAnimationFrame(loop);
    R.api = { tour, stopTour, focusClash, nextClash, startWalk, fly, B };
    GV._v3d = R;
  }
  function close() { if (!R) return; if (R.rec) try { R.rec.mr.stop(); } catch (e) { } if (R.tour) R.tour.alive = false; cancelAnimationFrame(R.raf); window.removeEventListener('resize', R.size); try { R.ren.dispose(); } catch (e) { } R.wrap.remove(); R = null; GV._v3d = null; }
  GV.open3D = open;
  /* ---------- launcher: which data ---------- */
  const sh = el('div', 'sheet panel right'); sh.id = 'v3dSheet';
  sh.innerHTML = '<div class="grab"></div><div class="sh-head"><h2>🧊 عرض ثلاثي تحت الأرض</h2><button class="icon-btn" data-close>✕</button></div><div class="sh-body" id="v3dBody"></div>';
  document.body.appendChild(sh); sh.querySelector('[data-close]').onclick = () => sh.classList.remove('open');
  const ST = { mode: 'all', group: null, layers: null };
  function launcher() { const b = $('#v3dBody'); b.textContent = '';
    const pid = GV.store.get('gv_proj'); let pn = ''; try { pn = (JSON.parse(GV.store.get('gv_projects') || '[]').find(p => p.id === pid) || {}).name || ''; } catch (e) { }
    const pl = pid ? GV.sources.flatMap(s => s.layers).filter(l => l.proj === pid && l.features.length && l.leaf) : [];
    if (pl.length) { const pr = el('button', 'open-btn', '🏗 اعرض مشروع «' + pn + '» (' + pl.length + ' طبقة)'); pr.onclick = () => { sh.classList.remove('open'); open(pl, { pid }); }; b.appendChild(pr); b.appendChild(el('p', 'muted small', 'أو اختار داتا تانية:')); }
    b.appendChild(GV.dataPicker ? GV.dataPicker(ST, launcher) : el('span'));
    const go = el('button', pl.length ? 'chip done' : 'open-btn', '🧊 اعرض ثلاثي'); go.onclick = () => { const ls = GV.pickedLayers ? GV.pickedLayers(ST) : []; sh.classList.remove('open'); open(ls); }; b.appendChild(go);
    b.appendChild(el('p', 'muted small', 'العرض بيحط المشروع على الخريطة الجوية في مكانه الحقيقي، وتحتها بلوك تربة مقطوع فيه كل الشبكات على عمقها (من حقول المناسيب أو سطح الأرض لو فاتحه، وإلا عمق نموذجي لكل شبكة). التعارضات من فحص المشروع بتظهر حلقات حمرا بتنبض. دوس 🎬 للجولة التلقائية أو 🎥 عشان تطلع فيديو.'));
    GV.openSheet('#v3dSheet'); }
  GV.open3DLauncher = launcher;
  { const t = [...document.querySelectorAll('#toolsSheet .tool b')].find(b => b.textContent === 'المشروع وفحص التعارضات'); if (t) { const bt = el('button', 'tool'); bt.innerHTML = '<span>🧊</span><b>عرض ثلاثي تحت الأرض</b><small>الخريطة الجوية · الشبكات بعمقها · فيلم تلقائي</small>'; bt.onclick = launcher; t.parentNode.parentNode.insertBefore(bt, t.parentNode.nextSibling); } }
  const css = document.createElement('style'); css.textContent = '.v3d{position:fixed;inset:0;z-index:5000;background:#06121d;font-family:"Segoe UI",Tahoma,system-ui,sans-serif}.v3d-cv,.v3d-ov{position:absolute;inset:0;width:100%;height:100%}.v3d-ov{pointer-events:none}'
    + '.v3d-bar{position:absolute;bottom:12px;left:50%;transform:translateX(-50%);display:flex;gap:4px;padding:6px;border-radius:16px;background:rgba(6,18,29,.82);border:1px solid rgba(103,232,249,.4);direction:rtl;z-index:3;max-width:calc(100vw - 16px);overflow-x:auto;transition:opacity .4s}.v3d-bar.dim{opacity:.25}.v3d-bar.dim:hover{opacity:1}'
    + '.v3b{display:flex;flex-direction:column;align-items:center;gap:1px;min-width:62px;padding:6px 6px 4px;border:0;border-radius:11px;background:transparent;color:#e2e8f0;cursor:pointer}.v3b span{font-size:20px;line-height:1.1}.v3b small{font-size:11px;white-space:nowrap}.v3b:hover{background:rgba(103,232,249,.15)}.v3b:disabled{opacity:.35}.v3b.rec{background:#b91c1c;animation:recb 1s infinite}@keyframes recb{50%{opacity:.65}}'
    + '.v3d-pan{position:absolute;bottom:84px;left:50%;transform:translateX(-50%);width:min(380px,94vw);max-height:60vh;overflow:auto;background:rgba(6,18,29,.94);color:#e2e8f0;border:1px solid rgba(103,232,249,.45);border-radius:14px;padding:12px;direction:rtl;z-index:4}.v3r{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.07)}.v3r input:not([type=checkbox]),.v3r select{width:55%;background:#0b2233;color:#fff;border:1px solid #29506a;border-radius:8px;padding:5px 8px}.v3h{display:block;margin:10px 0 6px;color:#67e8f9}.v3nets{display:flex;flex-wrap:wrap;gap:6px}.v3net{border:1px solid #29506a;background:#0b2233;color:#94a3b8;border-radius:20px;padding:4px 10px;cursor:pointer;opacity:.5}.v3net.on{color:#fff;opacity:1}.v3net i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-inline-end:6px}'
    + '.v3d-help{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:min(520px,92vw);background:rgba(6,18,29,.96);color:#e2e8f0;border:1px solid #67e8f9;border-radius:16px;padding:18px;direction:rtl;z-index:5;display:flex;flex-direction:column;gap:9px;line-height:1.6;box-shadow:0 0 40px rgba(34,211,238,.25)}.v3d-help b{color:#fff}'
    + '.v3d-speed{position:absolute;left:50%;bottom:92px;transform:translateX(-50%);background:rgba(6,18,29,.85);color:#fff;border-radius:12px;padding:6px 12px;display:flex;gap:8px;align-items:center;direction:rtl;z-index:3}';
  document.head.appendChild(css);
})();
