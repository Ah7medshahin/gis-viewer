/* 🧊 3D underground view — a "digital twin" of the project: the satellite basemap where the project really is, every
   network glowing at its real depth inside a cut-away soil block, flow moving through the pipes, the clashes pulsing in
   red with their vertical separation measured, a live dashboard (lengths, clashes, depth gauge, compass, mini-map), an
   automatic cinematic tour, a tunnel walk beside any line and video recording of all of it (HUD included). */
(function () {
  'use strict';
  const GV = window.GV; const { $, el } = GV;
  const COL = { water: 0x22d3ee, sewer: 0xc2702a, storm: 0x2dd4bf, irrig: 0xc084fc, power: 0xff3b3b, light: 0xfde047, tele: 0xfb923c, gas: 0xfacc15, other: 0xcbd5e1, land: 0x4ade80, kerb: 0xe2e8f0, bld: 0x94a3b8, road: 0x64748b };
  const COLL = { water: 0x0369a1, sewer: 0x9a3412, storm: 0x047857, irrig: 0x7e22ce, power: 0xdc2626, light: 0xa16207, tele: 0xc2410c, gas: 0xa16207, other: 0x334155 }; // darker set for light (street) basemaps
  const DEPTH = { water: 1.2, sewer: 2.5, storm: 2.0, irrig: 0.9, power: 0.9, light: 0.7, tele: 0.6, gas: 1.0, other: 1.0 };
  const DIA0 = { water: 0.16, sewer: 0.25, storm: 0.6, irrig: 0.1, power: 0.08, light: 0.05, tele: 0.1, gas: 0.1, other: 0.1 };
  const UNDO = []; // attribute / flip edits made from the 3D view (newest last)
  const AR = { water: 'مياه', sewer: 'صرف صحي', storm: 'سيول', irrig: 'ري', power: 'كهرباء', light: 'إنارة', tele: 'اتصالات', gas: 'غاز', other: 'أخرى' };
  const TAG = { WUNDER: 'مياه تحت صرف', VGAP: 'فاصل رأسي قليل', XNOLV: 'تقاطع من غير مناسيب', XCABLE: 'كيبل بيقاطع خط', XANG: 'زاوية تقاطع', PAR: 'خطين قريبين', HYDPNL: 'حنفية جنب لوحة', PNLFRONT: 'قدام اللوحة', STRUCT: 'عنصرين فوق بعض', ONLINE: 'عنصر فوق خط', KERB: 'على البلدورة', LAND: 'في اللاندسكيب', BLD: 'جوه مبنى', LBLD: 'خط جوه مبنى', DRIFT: 'بعيد عن التصميم', COVER: 'غطا الماسورة', HYDKERB: 'حنفية بعيدة عن الطريق', HYDBLD: 'حنفية قريبة من مبنى', GLDIFF: 'منسوب أرض مختلف', BADLV: 'مناسيب مش منطقية' };
  const hex = c => '#' + c.toString(16).padStart(6, '0');
  const num = v => { if (v == null || v === '') return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
  const pick = (p, re) => { const k = Object.keys(p || {}).find(x => re.test(x)); return k ? num(p[k]) : null; };
  const pickS = (p, re) => { const k = Object.keys(p || {}).find(x => re.test(x)); return k ? p[k] : null; };
  const RE = { si: /^(start_?pipe_?elevation|startpipeelevation|us_?(pipe_?)?il|us_?inv(ert)?(_?level)?|start_?inv(ert)?(_?level)?|start_?il|upstream_?invert)$/i, ei: /^(end_?pipe_?elevation|endpipeelevation|ds_?(pipe_?)?il|ds_?inv(ert)?(_?level)?|end_?inv(ert)?(_?level)?|end_?il|downstream_?invert)$/i, sg: /^(start_?pipe_?ground_?elevation|startpipegroundelevation|us_?gl|start_?gl|us_?ground(_?level)?)$/i, eg: /^(end_?pipe_?ground_?elevation|endpipegroundelevation|ds_?gl|end_?gl|ds_?ground(_?level)?)$/i, dia: /^(diameter|dia|nominal_?dia(meter)?|size|pipe_?size|قطر)$/i, gl: /^(ground_?elevation|groundelevation|ground_?level|cover_?level|gl|rim(_?level)?|rim_?elevation)$/i, il: /^(elevation|invert_?level|invert|il|inv|invert_?elevation|bottom_?elevation)$/i, depth: /^(depth|عمق|burial_?depth|laying_?depth)$/i, id: /^(facilityid|facility_?id|asset_?id|name|label|tag|id)$/i, mat: /^(material|mat|pipe_?material|خامة)$/i };
  const discOf = n => (GV.discOf ? GV.discOf(n) : 'other');
  const discL = l => (GV.discStrong && GV.discStrong(l.name)) || l.disc || discOf(l.name);
  const ease = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  let R = null;
  const gapTxt = g => g >= 0 ? 'فاصل رأسي ' + g.toFixed(2) + ' م' : 'متداخلين ' + (-g).toFixed(2) + ' م';

  /* ---------- satellite basemap mosaic (Esri World Imagery + road names) ---------- */
  const t2lon = (x, z) => x / Math.pow(2, z) * 360 - 180;
  const t2lat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return 180 / Math.PI * Math.atan(Math.sinh(n)); };
  const lon2t = (lon, z) => Math.floor((lon + 180) / 360 * Math.pow(2, z));
  const lat2t = (lat, z) => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * Math.pow(2, z));
  const loadImg = u => new Promise(res => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = u; });
  async function mosaic(bb, maxTiles, tpls) {
    let z = 19, x0, x1, y0, y1;
    for (; z > 3; z--) { x0 = lon2t(bb[0], z); x1 = lon2t(bb[2], z); y0 = lat2t(bb[3], z); y1 = lat2t(bb[1], z); if ((x1 - x0 + 1) * (y1 - y0 + 1) <= maxTiles) break; }
    const nx = x1 - x0 + 1, ny = y1 - y0 + 1; const cv = document.createElement('canvas'); cv.width = nx * 256; cv.height = ny * 256; const c = cv.getContext('2d'); c.fillStyle = '#1b2a2f'; c.fillRect(0, 0, cv.width, cv.height);
    const jobs = []; let ok = 0;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      jobs.push(loadImg(tpls[0].replace('{z}', z).replace('{y}', y).replace('{x}', x)).then(i => { if (i) { c.drawImage(i, (x - x0) * 256, (y - y0) * 256); ok++; } }));
    }
    await Promise.all(jobs);
    for (const tp of tpls.slice(1)) { if (!ok) break; const j2 = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) j2.push(loadImg(tp.replace('{z}', z).replace('{y}', y).replace('{x}', x)).then(i => { if (i) c.drawImage(i, (x - x0) * 256, (y - y0) * 256); })); await Promise.all(j2); }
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
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const nets = layers.filter(l => !/^(land|kerb|bld|road)$/.test(discL(l)));
    (nets.length ? nets : layers).forEach(l => l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g) return; const w = c => { if (typeof c[0] === 'number') { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else c.forEach(w); }; w(g.coordinates); }));
    if (!isFinite(x0)) return null;
    const O = [(x0 + x1) / 2, (y0 + y1) / 2], kx = Math.cos(O[1] * Math.PI / 180) * 111320;
    const XZ = c => [(c[0] - O[0]) * kx, -(c[1] - O[1]) * 110540];
    const surf = opt.surface; const ex = opt.ex || 1;
    const gls = []; layers.forEach(l => l.features.slice(0, 3000).forEach(f => { const p = f.properties || {}; [pick(p, RE.gl), pick(p, RE.sg), pick(p, RE.eg)].forEach(v => { if (v != null && v > -500 && v < 9000 && v !== 0) gls.push(v); }); }));
    if (surf) for (let i = 0; i < 9; i++) { const v = surf.sample(x0 + (x1 - x0) * (i % 3 + 0.5) / 3, y0 + (y1 - y0) * (Math.floor(i / 3) + 0.5) / 3); if (v != null) gls.push(v); }
    gls.sort((a, b) => a - b); const datum = gls.length ? gls[Math.floor(gls.length / 2)] : null;
    // levels written on manholes / chambers / any point (cover = natural ground, invert = bottom): pipes without their own ground or invert fields take them from here
    const MHP = []; const MHB = new Map(), MB = 30;
    if (datum != null) layers.forEach(l => l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g || g.type !== 'Point') return; const p = f.properties || {}; let gl0 = pick(p, RE.gl), il0 = pick(p, RE.il); const dp0 = pick(p, RE.depth);
      const ok = v => v != null && v > datum - 25 && v < datum + 10; if (!ok(gl0)) gl0 = null; if (!ok(il0)) il0 = null; if (il0 == null && gl0 != null && dp0 != null && dp0 > 0 && dp0 < 15) il0 = gl0 - dp0; if (gl0 == null && il0 == null) return;
      const xz = XZ(g.coordinates); const o = { x: xz[0], z: xz[1], gl: gl0, il: il0, d: discL(l) }; MHP.push(o); const k = Math.floor(xz[0] / MB) + ',' + Math.floor(xz[1] / MB); (MHB.get(k) || MHB.set(k, []).get(k)).push(o); }));
    const mhNear = (x, z, d, lim) => { let b = null; const bi = Math.floor(x / MB), bj = Math.floor(z / MB); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) (MHB.get((bi + a) + ',' + (bj + c)) || []).forEach(o => { if (d && o.d !== d) return; const dd = Math.hypot(o.x - x, o.z - z); if (dd < lim && (!b || dd < b.dd)) b = Object.assign({ dd }, o); }); return b; };
    const glIDW = (x, z) => { if (!MHP.length) return null; const bi = Math.floor(x / MB), bj = Math.floor(z / MB); let c2 = []; for (let r = 0; r < 12 && c2.length < 6; r++) { c2 = []; for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) (MHB.get((bi + a) + ',' + (bj + c)) || []).forEach(o => { if (o.gl != null) c2.push(o); }); }
      if (!c2.length) return null; const n = c2.map(o => [Math.hypot(o.x - x, o.z - z), o.gl]).sort((a, b) => a[0] - b[0]).slice(0, 6); if (n[0][0] < 0.5) return n[0][1]; let sw = 0, sz = 0; n.forEach(([dd, v]) => { const w = 1 / (dd * dd); sw += w; sz += w * v; }); return sz / sw; };
    const groundAt = (lon, lat, fb) => { if (surf && datum != null) { const v = surf.sample(lon, lat); if (v != null) return v - datum; } if (fb != null && datum != null) return fb - datum; if (datum != null) { const xz = XZ([lon, lat]); const v = glIDW(xz[0], xz[1]); if (v != null) return v - datum; } return 0; };
    const pickables = [], byDisc = {}; const add = (d, o) => { (byDisc[d] = byDisc[d] || []).push(o); S.add(o); };
    const mat = (d, extra) => new T.MeshStandardMaterial(Object.assign({ color: COL[d] || COL.other, roughness: 0.45, metalness: 0.2, emissive: COL[d] || COL.other, emissiveIntensity: d === 'water' ? 0.35 : 0.22 }, extra || {}));
    const cyl = new T.CylinderGeometry(1, 1, 1, 18, 1, true), sph = new T.SphereGeometry(1, 14, 10), box = new T.BoxGeometry(1, 1, 1), up = new T.Vector3(0, 1, 0);
    const segs = [], structs = {}, paths = [], conns = []; let minY = 0;
    layers.forEach(l => { const d = discL(l); if (/^(land|kerb|bld|road)$/.test(d)) return;
      l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g) return; const p = f.properties || {};
        if (/LineString/.test(g.type)) { const parts = g.type === 'LineString' ? [g.coordinates] : g.coordinates; const dia = pick(p, RE.dia); const r0 = Math.max(0.025, (dia ? (dia > 20 ? dia / 1000 : dia) : DIA0[d] || 0.1) / 2); const r = r0 * ex;
          let si = pick(p, RE.si), ei = pick(p, RE.ei), sg = pick(p, RE.sg), eg = pick(p, RE.eg); const dep = pick(p, RE.depth); const okL = v => v != null && datum != null && v > datum - 25 && v < datum + 10; if (!okL(si) || !okL(ei)) { si = null; ei = null; } if (!okL(sg)) sg = null; if (!okL(eg)) eg = null;
          let lvSrc = si != null ? 'pipe' : null, glSrc = sg != null && eg != null ? 'pipe' : null;
          { const cs = g.type === 'LineString' ? g.coordinates : g.coordinates.flat(); const a = XZ(cs[0]), b = XZ(cs[cs.length - 1]); const mA = mhNear(a[0], a[1], d, 3), mB = mhNear(b[0], b[1], d, 3);
            if (si == null && mA && mB && mA.il != null && mB.il != null && !/lateral|service|hc|connection|وصل/i.test(l.name)) { si = mA.il; ei = mB.il; lvSrc = 'mh'; }
            if (sg == null && mA && mA.gl != null) sg = mA.gl; if (eg == null && mB && mB.gl != null) eg = mB.gl; if (!glSrc && sg != null && eg != null) glSrc = 'mh'; }
          parts.forEach(c => { if (c.length < 2) return; let L = 0; const cum = [0]; for (let i = 1; i < c.length; i++) { const a = XZ(c[i - 1]), b = XZ(c[i]); L += Math.hypot(b[0] - a[0], b[1] - a[1]); cum.push(L); }
            const est = !(si != null && ei != null && datum != null) && dep == null; const gys = [];
            const pts = c.map((q, i) => { const t = L ? cum[i] / L : 0; const xz = XZ(q); let y; const gl = groundAt(q[0], q[1], sg != null && eg != null ? sg + (eg - sg) * t : null); gys.push(gl);
              if (si != null && ei != null && datum != null) y = si + (ei - si) * t - datum + r0;
              else y = gl - (dep != null ? dep : DEPTH[d] || 1);
              minY = Math.min(minY, y - r); return new T.Vector3(xz[0], y, xz[1]); });
            const flowRev = (d === 'sewer' || d === 'storm') && si != null && ei != null && ei > si;
            const id = String(pickS(p, RE.id) || ''); const path = { pts: flowRev ? pts.slice().reverse() : pts, gys: flowRev ? gys.slice().reverse() : gys, d, l, f, id, dia, mat: pickS(p, RE.mat), L, r, r0, est, si, ei, src: si != null && ei != null && datum != null ? (lvSrc === 'mh' ? 'من قاع المناهل اللي في طرفيه' : 'من مناسيب القاع في الداتا') + (glSrc === 'mh' ? ' · الأرض من غطا المناهل' : glSrc === 'pipe' ? ' · الأرض من الماسورة' : surf ? ' · الأرض من السطح' : MHP.length ? ' · الأرض متوسط غطا المناهل حواليه' : '') : dep != null ? 'من حقل العمق في الداتا' : 'تقديري (مفيش مناسيب في الداتا)', lvSrc, glSrc };
            if ((d === 'sewer' || d === 'storm') && si != null && ei != null && L > 0 && r0 > 0.02) { const S = Math.abs(si - ei) / L, D = r0 * 2; path.S = S; path.v = S > 0 ? (1 / 0.013) * Math.pow(D / 4, 2 / 3) * Math.sqrt(S) : 0; path.Q = path.v * Math.PI * D * D / 4; }
            { const hr = GV.hydroOf && GV.hydroOf(f); if (hr && hr.v != null) { path.v = hr.v; path.hyd = hr; } }
            paths.push(path); for (let i = 1; i < pts.length; i++) segs.push({ a: pts[i - 1], b: pts[i], r, d, path, est, ga: gys[i - 1], gb: gys[i] }); }); }
        else if (g.type === 'Point') { if (p.Text != null) return; const xz = XZ(g.coordinates); const t = GV.clashType ? GV.clashType(l, f) : 'struct';
          const ok = v => v != null && datum != null && v > datum - 25 && v < datum + 10; let gl0 = pick(p, RE.gl), il = pick(p, RE.il); if (!ok(gl0)) gl0 = null; if (!ok(il)) il = null; const dp0 = pick(p, RE.depth); if (il == null && gl0 != null && dp0 != null && dp0 > 0 && dp0 < 15) il = gl0 - dp0; const gy = groundAt(g.coordinates[0], g.coordinates[1], gl0);
          if (t === 'struct' || t === 'box') { if (il == null) return; const yy = il - datum; minY = Math.min(minY, yy); (structs[d + '|fit'] = structs[d + '|fit'] || []).push({ x: xz[0], z: xz[1], y0: yy, y1: yy + 0.35, w: 0.22, l, f, t: 'fit', d }); return; }
          let bottom = il != null && datum != null ? il - datum : gy - (t === 'manhole' ? (DEPTH[d] || 1.5) + 0.3 : DEPTH[d] || 1), top = gy;
          if (t === 'hydrant') { bottom = gy - 0.3; top = gy + 0.9; } else if (t === 'panel') { bottom = gy; top = gy + 1.4; } else if (t === 'pole') { bottom = gy; top = gy + 8; }
          const w = t === 'manhole' ? 0.6 : t === 'panel' ? 0.5 : t === 'pole' ? 0.12 : 0.28 * Math.max(1, ex / 2);
          minY = Math.min(minY, bottom); (structs[d + '|' + t] = structs[d + '|' + t] || []).push({ x: xz[0], z: xz[1], y0: Math.min(bottom, top - 0.2), y1: top, w, l, f, t, d }); } }); });
    // flow direction of lines without levels: water mains from the feed point outwards (or from the hydraulic run), house connections by the end that touches a main
    { const isLat = P => /lateral|service|hc|connection|وصل|house/i.test(P.l.name); const rev = P => { P.pts.reverse(); P.gys.reverse(); };
      const key = q => Math.round(q.x * 2) + ',' + Math.round(q.z * 2);
      const WM = paths.filter(P => P.d === 'water' && !isLat(P)); if (WM.length) { const adj = new Map(); const add = (k, P) => { if (!adj.has(k)) adj.set(k, []); adj.get(k).push(P); }; WM.forEach(P => { add(key(P.pts[0]), P); add(key(P.pts[P.pts.length - 1]), P); });
        const hyd = GV.hydroLast && GV.hydroLast.kind === 'water'; if (hyd) WM.forEach(P => { const h = GV.hydroOf && GV.hydroOf(P.f); if (h && h.Q < 0) rev(P); P.dirSrc = 'من التحليل الهيدروليكي'; });
        else { let src = null; WM.forEach(P => [0, P.pts.length - 1].forEach(i => { const k = key(P.pts[i]); if ((adj.get(k) || []).length === 1 && (!src || (P.dia || 0) > src.d)) src = { k, d: P.dia || 0 }; }));
          if (src) { const dist = new Map([[src.k, 0]]); const qq = [src.k]; while (qq.length) { const k = qq.shift(); (adj.get(k) || []).forEach(P => { const a = key(P.pts[0]), b = key(P.pts[P.pts.length - 1]); const o = a === k ? b : a; if (!dist.has(o)) { dist.set(o, dist.get(k) + 1); qq.push(o); } }); }
            WM.forEach(P => { const a = dist.get(key(P.pts[0])), b = dist.get(key(P.pts[P.pts.length - 1])); if (a != null && b != null && b < a) rev(P); P.dirSrc = 'تقديري: من نقطة التغذية (طرف أكبر خط) لبرا'; }); } } }
      const mains = paths.filter(P => !isLat(P)); const G = new Map(); const cell = 5; mains.forEach(P => { for (let i = 1; i < P.pts.length; i++) { const a = P.pts[i - 1], b = P.pts[i]; for (let x = Math.floor(Math.min(a.x, b.x) / cell); x <= Math.floor(Math.max(a.x, b.x) / cell); x++) for (let z = Math.floor(Math.min(a.z, b.z) / cell); z <= Math.floor(Math.max(a.z, b.z) / cell); z++) { const k = x + ',' + z; if (!G.has(k)) G.set(k, []); G.get(k).push([P, a, b]); } } });
      const nearMain = (q, d) => { let best = { d: Infinity, P: null, p: null }; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) (G.get((Math.floor(q.x / cell) + i) + ',' + (Math.floor(q.z / cell) + j)) || []).forEach(([P, a, b]) => { if (P.d !== d) return; const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz; const t = L2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / L2)) : 0; const dd = Math.hypot(q.x - a.x - t * dx, q.z - a.z - t * dz); if (dd < best.d) best = { d: dd, P, p: a.clone().lerp(b, t) }; }); return best; };
      const dMain = (q, d) => { let best = Infinity; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) (G.get((Math.floor(q.x / cell) + i) + ',' + (Math.floor(q.z / cell) + j)) || []).forEach(([P, a, b]) => { if (P.d !== d) return; const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz; const t = L2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / L2)) : 0; best = Math.min(best, Math.hypot(q.x - a.x - t * dx, q.z - a.z - t * dz)); }); return best; };
      paths.filter(isLat).forEach(P => { P.lat = true; if ((P.d === 'sewer' || P.d === 'storm') && P.si != null && P.ei != null) { P.dirSrc = 'من مناسيب القاع'; return; } const d0 = dMain(P.pts[0], P.d), d1 = dMain(P.pts[P.pts.length - 1], P.d); if (!isFinite(d0) && !isFinite(d1)) return;
        const mainFirst = d0 <= d1; const want = P.d === 'water' ? mainFirst : !mainFirst; if (!want) rev(P); P.dirSrc = P.d === 'water' ? 'من الخط الرئيسي للبيت' : P.d === 'storm' ? 'من المصيدة للخط الرئيسي' : 'من البيت للخط الرئيسي'; });
      // gravity connections with no levels of their own: the end at the main takes the main's real level there, the other end rises at 1% (never above 0.8 m cover)
      paths.filter(P => P.lat && P.est && (P.d === 'sewer' || P.d === 'storm') && P.pts.length > 1).forEach(P => { const last = P.pts[P.pts.length - 1]; const nm = nearMain(last, P.d); if (!nm.P || nm.d > 3 || nm.P.est) return;
        const yEnd = nm.p.y - nm.P.r0 + P.r0 + Math.min(nm.P.r0, 0.1); let L = 0; const cum = [0]; for (let i = 1; i < P.pts.length; i++) { L += Math.hypot(P.pts[i].x - P.pts[i - 1].x, P.pts[i].z - P.pts[i - 1].z); cum.push(L); }
        P.pts.forEach((q, i) => { const y = Math.min(P.gys[i] - 0.8 - P.r0, yEnd + 0.01 * (L - cum[i])); q.y = Math.max(y, yEnd); minY = Math.min(minY, q.y - P.r); });
        P.est = false; P.estPart = true; P.src = 'آخرها من منسوب الخط الرئيسي اللي داخلة عليه · أولها تقديري (ميل 1% وغطا 0.8 م)'; segs.forEach(sg => { if (sg.path === P) sg.est = false; }); });
      // wrong flow direction (gravity networks with real invert levels):
      //  · a main whose water ends at a point no pipe leaves from (dead end that is not the network's lowest end) = counter slope
      //  · a flat main (start invert = end invert)
      //  · a connection (catch basin / house) whose inverts send water away from the main
      { const gm = mains.filter(P => (P.d === 'sewer' || P.d === 'storm') && P.si != null && P.ei != null && !P.est); const NB = new Map(), nodes = [];
        const nodeOf = q => { const gx = Math.round(q.x), gz = Math.round(q.z); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L2 = NB.get((gx + a) + ',' + (gz + b)); if (L2) for (const n of L2) if (Math.hypot(n.x - q.x, n.z - q.z) < 1.0) return n; } const n = { x: q.x, z: q.z, inn: [], out: [], lv: Infinity, id: nodes.length }; nodes.push(n); const k = gx + ',' + gz; (NB.get(k) || NB.set(k, []).get(k)).push(n); return n; };
        gm.forEach(P => { const up = nodeOf(P.pts[0]), dn = nodeOf(P.pts[P.pts.length - 1]); up.out.push(P); dn.inn.push(P); up.lv = Math.min(up.lv, Math.max(P.si, P.ei)); dn.lv = Math.min(dn.lv, Math.min(P.si, P.ei)); P.n0 = up; P.n1 = dn; });
        const par = nodes.map((n, i) => i); const fd = i => par[i] === i ? i : (par[i] = fd(par[i])); gm.forEach(P => { par[fd(P.n0.id)] = fd(P.n1.id); });
        const cmin = new Map(); nodes.forEach(n => { const r = fd(n.id); cmin.set(r, Math.min(cmin.has(r) ? cmin.get(r) : Infinity, n.lv)); });
        nodes.forEach(n => { n.cm = cmin.get(fd(n.id)); });
        nodes.forEach(n => { if (n.out.length || !n.inn.length) return; if (n.lv <= cmin.get(fd(n.id)) + 0.3) return; n.inn.forEach(P => { P.bad = P.bad || 'المية بتنزل لنقطة مفيش خط بيطلع منها — ميل عكسي أو مناسيب غلط'; }); });
        gm.forEach(P => { if (Math.abs(P.si - P.ei) < 0.001) P.bad = P.bad || 'الخط ميله صفر — المية مش هتجري فيه'; });
        paths.filter(P => P.lat && (P.d === 'sewer' || P.d === 'storm') && P.si != null && P.ei != null).forEach(P => { const d0 = dMain(P.pts[0], P.d), d1 = dMain(P.pts[P.pts.length - 1], P.d); if (isFinite(d0) && isFinite(d1) && d0 + 0.5 < d1) P.bad = P.d === 'storm' ? 'التوصيلة نازلة ناحية المصيدة مش ناحية الخط — مناسيبها معكوسة' : 'التوصيلة نازلة ناحية البيت مش ناحية الخط — مناسيبها معكوسة'; }); }
      // connection points: where each house connection meets its main, and where 3+ main lines meet
      paths.filter(P => P.lat).forEach(P => { const e = P.d === 'water' ? P.pts[0] : P.pts[P.pts.length - 1]; const m = nearMain(e, P.d); if (m.d > 2) return; m.P.nConn = (m.P.nConn || 0) + 1; conns.push({ p: e.clone(), kind: 'lat', d: P.d, P, M: m.P }); });
      const deg = new Map(); mains.forEach(P => [P.pts[0], P.pts[P.pts.length - 1]].forEach(q => { const k = key(q); const o = deg.get(k) || { n: 0, p: q, d: P.d, L: [] }; o.n++; o.L.push(P); deg.set(k, o); })); deg.forEach(o => { if (o.n >= 3) conns.push({ p: o.p.clone(), kind: 'tee', d: o.d, L: o.L }); }); }
    // pipes: instanced cylinders + joint spheres, grouped by network
    const m4 = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), sc = new T.Vector3();
    const bySeg = {}; segs.forEach(s => { const k = s.d + (s.path.lat ? '|l' : '|m') + (s.est ? '|e' : ''); (bySeg[k] = bySeg[k] || []).push(s); });
    Object.keys(bySeg).forEach(k => { const [d, lm] = k.split('|'), est = /\|e$/.test(k), lat = lm === 'l'; const A = bySeg[k]; const M = mat(d, est ? { emissiveIntensity: 0.08, roughness: 0.9 } : {}); if (est) M.color.multiplyScalar(0.55); if (lat) { M.color.lerp(new T.Color(0xffffff), 0.4); M.emissive.copy(M.color); } const gk = lat ? d + '_lat' : d; const im = new T.InstancedMesh(cyl, M, A.length);
      A.forEach((s, i) => { v.subVectors(s.b, s.a); const len = v.length() || 0.001; q.setFromUnitVectors(up, v.clone().normalize()); sc.set(s.r, len, s.r); m4.compose(s.a.clone().add(s.b).multiplyScalar(0.5), q, sc); im.setMatrixAt(i, m4); });
      im.userData = { kind: 'pipe', items: A }; add(gk, im); pickables.push(im);
      const J = new T.InstancedMesh(sph, M, A.length); A.forEach((s, i) => { m4.compose(s.b, q.identity(), sc.set(s.r, s.r, s.r)); J.setMatrixAt(i, m4); }); add(gk, J); });
    Object.keys(structs).forEach(k => { const [d, t] = k.split('|'); const A = structs[k]; const geo = t === 'panel' ? box : new T.CylinderGeometry(1, 1, 1, 18); const M = mat(d); if (t === 'hydrant') { M.color.set(0xff1744); M.emissive.set(0xff1744); } if (t === 'manhole') { M.color.set(0x9ca3af); M.emissive.set(0x9ca3af); M.emissiveIntensity = 0.08; M.roughness = 0.95; M.metalness = 0; }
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
    const oM = new T.MeshStandardMaterial({ color: 0x55605f, transparent: true, opacity: 0.92, side: T.DoubleSide, depthWrite: false, roughness: 1 }); const outer = new T.Mesh(gG.clone(), oM); outer.scale.set(span * 5, 1, span * 5); outer.position.y = -Math.max(0.3, span / 4000); outer.renderOrder = 4; S.add(outer);
    const fitPlane = (mesh, m) => { const a = XZ([m.bb[0], m.bb[1]]), b = XZ([m.bb[2], m.bb[3]]); mesh.scale.set(b[0] - a[0], 1, a[1] - b[1]); mesh.position.x = (a[0] + b[0]) / 2; mesh.position.z = (a[1] + b[1]) / 2; const t = new T.CanvasTexture(m.cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; mesh.material.map = t; mesh.material.color.set(0xffffff); mesh.material.needsUpdate = true; };
    const llOf = (X, Z) => [X / kx + O[0], -Z / 110540 + O[1]];
    const B0 = {}; const sat = (async () => { const mx = Math.max(bw, bd) * 0.3 + 40, a = llOf(ex0 - mx, ez1 + mx), b = llOf(ex1 + mx, ez0 - mx); const tp = opt.tpls; const m = await mosaic([a[0], a[1], b[0], b[1]], 144, tp); if (m) fitPlane(ground, m); B0.mos = m; const H = span * 2.5, c = llOf(-H, H), d2 = llOf(H, -H); const m2 = await mosaic([c[0], c[1], d2[0], d2[1]], 36, tp.slice(0, 1)); if (m2) fitPlane(outer, m2); return m; })();
    // context on the ground: kerbs, landscape, buildings
    layers.forEach(l => { const d = discL(l); if (!/^(land|kerb|bld|road)$/.test(d)) return;
      l.features.forEach(f => { const g = f.wgs && f.wgs.geometry; if (!g) return; const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map(p => p[0]) : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
        rings.forEach(r => { if (r.length < 2) return; const pts = r.map(c => { const xz = XZ(c); return new T.Vector3(xz[0], groundAt(c[0], c[1]) + 0.06, xz[1]); });
          if (d === 'bld' && /Polygon/.test(g.type)) { const sh = new T.Shape(pts.map(p => new T.Vector2(p.x, -p.z))); const eg = new T.ExtrudeGeometry(sh, { depth: 4, bevelEnabled: false }); eg.rotateX(-Math.PI / 2); const m = new T.Mesh(eg, new T.MeshStandardMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.35 })); m.position.y = pts[0].y; add(d, m); }
          else if (d === 'land' && /Polygon/.test(g.type)) { const sh = new T.Shape(pts.map(p => new T.Vector2(p.x, -p.z))); const sg = new T.ShapeGeometry(sh); sg.rotateX(-Math.PI / 2); const m = new T.Mesh(sg, new T.MeshBasicMaterial({ color: COL.land, transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false })); m.position.y = pts[0].y + 0.05; m.renderOrder = 6; add(d, m); }
          else { const ln = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: COL[d] || 0xffffff })); ln.renderOrder = 7; add(d, ln); } }); }); });
    // map overlay: every line as a crisp screen-space line on top of the ground (readable from far, like the 2D map)
    const X = window.THREE_X; const ovl = [];
    if (X && X.LineSegments2) { const byD = {}; segs.forEach(sg => { const k = sg.d + (sg.path.lat ? '|lat' : ''); (byD[k] = byD[k] || []).push(sg); });
      Object.keys(byD).forEach(k => { const d = k.split('|')[0], lat = /\|lat$/.test(k); const pos = []; byD[k].forEach(sg => pos.push(sg.a.x, sg.ga + 0.15, sg.a.z, sg.b.x, sg.gb + 0.15, sg.b.z)); const g = new X.LineSegmentsGeometry(); g.setPositions(pos);
        const m = new X.LineMaterial({ color: lat ? new T.Color(COL[d] || 0xffffff).lerp(new T.Color(0xffffff), 0.45) : (COL[d] || 0xffffff), linewidth: lat ? 1.6 : 3.2, transparent: true, opacity: 1, depthTest: false, depthWrite: false }); const o = new X.LineSegments2(g, m); o.userData.d = lat ? d + '_lat' : d; o.renderOrder = 20; o.frustumCulled = false; S.add(o); ovl.push(o); (byDisc[o.userData.d] = byDisc[o.userData.d] || []).push(o); });
      const mh = Object.values(structs).flat().filter(x => x.t === 'manhole'); if (mh.length) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(mh.flatMap(x => [x.x, x.y1 + 0.2, x.z]), 3)); const o = new T.Points(g, new T.PointsMaterial({ color: 0xe5e7eb, size: 5, sizeAttenuation: false, depthTest: false, transparent: true })); o.renderOrder = 21; S.add(o); ovl.push(o); } }
    if (conns.length) { const sg = new T.SphereGeometry(1, 12, 8); const cm = new T.MeshStandardMaterial({ color: 0xfde047, emissive: 0xfde047, emissiveIntensity: 0.6 }); const im = new T.InstancedMesh(sg, cm, conns.length); conns.forEach((c, i) => { const r = c.kind === 'tee' ? 0.32 : 0.2; m4.compose(c.p, q.identity(), new T.Vector3(r, r, r)); im.setMatrixAt(i, m4); }); im.userData = { kind: 'conn', items: conns }; S.add(im); pickables.push(im); (byDisc.conn = byDisc.conn || []).push(im);
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(conns.flatMap(c => [c.p.x, 0.4, c.p.z]), 3)); const o = new T.Points(g, new T.PointsMaterial({ color: 0xfde047, size: 7, sizeAttenuation: false, depthTest: false, transparent: true })); o.renderOrder = 24; o.userData.d = 'conn'; S.add(o); ovl.push(o); }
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
    // real crossings between lines of different networks (from the data), with their vertical relation
    const crossings = []; { const cell = 10, G = new Map(); segs.forEach((sg, i) => { const ka = Math.floor(Math.min(sg.a.x, sg.b.x) / cell), kb = Math.floor(Math.max(sg.a.x, sg.b.x) / cell), la = Math.floor(Math.min(sg.a.z, sg.b.z) / cell), lb = Math.floor(Math.max(sg.a.z, sg.b.z) / cell); for (let x = ka; x <= kb; x++) for (let z = la; z <= lb; z++) { const k = x + ',' + z; if (!G.has(k)) G.set(k, []); G.get(k).push(i); } });
      const seen = new Set(); G.forEach(ids => { for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const A = segs[ids[i]], Bq = segs[ids[j]]; if (A.d === Bq.d || A.path === Bq.path) continue; const key = Math.min(ids[i], ids[j]) + '|' + Math.max(ids[i], ids[j]); if (seen.has(key)) continue;
        const d1x = A.b.x - A.a.x, d1z = A.b.z - A.a.z, d2x = Bq.b.x - Bq.a.x, d2z = Bq.b.z - Bq.a.z, den = d1x * d2z - d1z * d2x; if (Math.abs(den) < 1e-9) continue; const t = ((Bq.a.x - A.a.x) * d2z - (Bq.a.z - A.a.z) * d2x) / den, u = ((Bq.a.x - A.a.x) * d1z - (Bq.a.z - A.a.z) * d1x) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue; seen.add(key);
        const yA = A.a.y + t * (A.b.y - A.a.y), yB = Bq.a.y + u * (Bq.b.y - Bq.a.y), gA = A.ga + t * (A.gb - A.ga); const top = yA >= yB ? { s: A, y: yA } : { s: Bq, y: yB }, bot = yA >= yB ? { s: Bq, y: yB } : { s: A, y: yA };
        crossings.push({ p: new T.Vector3(A.a.x + t * d1x, (yA + yB) / 2, A.a.z + t * d1z), top, bot, gap: (top.y - top.s.path.r0) - (bot.y + bot.s.path.r0), gy: gA, est: A.est || Bq.est }); } }); }
    // stats for the dashboard
    const lenBy = {}; paths.forEach(P => { lenBy[P.d] = (lenBy[P.d] || 0) + P.L; });
    return { conns, ovl, B0, crossings, structs: Object.values(structs).flat(), S, ground, outer, soil, frame, fg, flow, fl, at, pickables, paths, segs, byDisc, clashes, span, datum, O, kx, XZ, llOf, sat, lenBy, box: { x0: ex0, x1: ex1, z0: ez0, z1: ez1, depth: depthB, c: bc }, counts: { segs: segs.length, structs: Object.values(structs).reduce((a, b) => a + b.length, 0), err: CL.filter(r => r.sev === 'err').length, warn: CL.filter(r => r.sev === 'warn').length } };
  }

  /* ---------- the viewer: 3D scene + 2D map on the open basemap + live cross-section + attributes, like Pro / Civil 3D ---------- */
  const gapTxt2 = g => g >= 0 ? g.toFixed(2) + ' م' : 'متداخلين ' + (-g).toFixed(2) + ' م';
  const velCol = v => v == null ? null : v < 0.6 ? 0x60a5fa : v > 3 ? 0xff3b3b : 0x4ade80;
  function open(layers, meta) {
    const fmtL = m => m >= 1000 ? (m / 1000).toFixed(2) + ' كم' : Math.round(m) + ' م';
    if (!window.THREE) return GV.showMsg('مكتبة العرض الثلاثي مش محمّلة');
    const ls = (layers || []).filter(l => l.features && l.features.length && l.leaf); if (!ls.length) return GV.toast('مفيش طبقات للعرض');
    meta = meta || {}; close(); const T = window.THREE, X = window.THREE_X;
    if (meta.pid && GV.runClash && (!GV.clashLast || GV.clashLast.pid !== meta.pid)) try { GV.runClash(meta.pid, true); } catch (e) { }
    const set = Object.assign({ ex: 1, ground: 0.9, labels: true, flow: true, flowMode: 'net', bloom: false, place: true, showTitle: true, recLayout: 'app' }, (() => { try { return JSON.parse(GV.store.get('gv_3dset') || '{}'); } catch (e) { return {}; } })());
    const saveSet = () => GV.store.set('gv_3dset', JSON.stringify(set));
    let tpls = GV.baseTpl ? GV.baseTpl() : []; if (!tpls.length) tpls = ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'];
    // ---------- layout ----------
    const wrap = el('div', 'v3d'); wrap.id = 'v3d'; document.body.appendChild(wrap);
    const top = el('div', 'v3-top'); const main = el('div', 'v3-main'); const side = el('div', 'v3-side'); const play = el('div', 'v3-play'); wrap.append(top, main, side, play);
    const cv = el('canvas', 'v3d-cv'); const ov = el('canvas', 'v3d-ov'); main.append(cv, ov);
    const mapBox = el('div', 'v3-pane'); mapBox.innerHTML = '<div class="v3-ph"><b>🗺 انت فين على الخريطة</b><small></small></div>'; const mapCv = el('canvas', 'v3-map'); mapBox.appendChild(mapCv);
    const secBox = el('div', 'v3-pane'); secBox.innerHTML = '<div class="v3-ph"><b>📐 قطاع عرضي عند النقطة الصفرا</b><small>كل شبكة على عمقها — مين فوق مين</small></div>'; const secCv = el('canvas', 'v3-sec'); secBox.appendChild(secCv);
    const attBox = el('div', 'v3-pane v3-att'); side.append(mapBox, secBox, attBox);
    $('#busy').classList.add('show'); $('#busyText').textContent = 'ببني المشهد الثلاثي…';
    let B; try { B = build(ls, { ex: set.ex, tpls, surface: GV.surfaces && GV.surfaces.length ? GV.surfaces[GV.surfaces.length - 1] : null }); } finally { $('#busy').classList.remove('show'); }
    if (!B) { wrap.remove(); return GV.toast('الطبقات مفيهاش إحداثيات'); }
    mapBox.querySelector('small').textContent = GV.baseName ? GV.baseName() : '';
    const ren = new T.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: true }); ren.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); ren.toneMapping = T.ACESFilmicToneMapping; ren.toneMappingExposure = 1.05;
    const cam = new T.PerspectiveCamera(50, 1, 0.1, 20000);
    const ctl = new window.THREE_Orbit(cam, cv); ctl.enableDamping = true; ctl.dampingFactor = 0.08; ctl.maxPolarAngle = Math.PI * 0.98; ctl.screenSpacePanning = true;
    // like CAD / Civil 3D: wheel = zoom toward the cursor, press the wheel and drag = pan, left drag = orbit, right drag = pan too
    ctl.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.PAN, RIGHT: T.MOUSE.PAN }; ctl.zoomToCursor = true; ctl.panSpeed = 1.2; ctl.minDistance = 0.4;
    cv.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
    // wheel close to the target: keep going forward through the scene instead of getting stuck
    cv.addEventListener('wheel', e => { if (!ctl.enabled) return; const d = cam.position.distanceTo(ctl.target); if (e.deltaY < 0 && d < 1.6) { const f = new T.Vector3(); cam.getWorldDirection(f); const st = Math.min(4, 0.6 + Math.abs(e.deltaY) / 120); cam.position.addScaledVector(f, st); ctl.target.addScaledVector(f, st); } }, { passive: true });
    const comp = new X.EffectComposer(ren); comp.addPass(new X.RenderPass(B.S, cam)); const bloom = new X.UnrealBloomPass(new T.Vector2(512, 512), 0.4, 0.4, 0.92); comp.addPass(bloom); comp.addPass(new X.OutputPass());
    const sz = Math.max(B.box.x1 - B.box.x0, B.box.z1 - B.box.z0), C0 = B.box.c;
    const HOME = { pos: new T.Vector3(C0.x + sz * 0.55, sz * 0.55 + 20, C0.z + sz * 0.75), tgt: new T.Vector3(C0.x, -1, C0.z) };
    cam.position.copy(HOME.pos); ctl.target.copy(HOME.tgt); ctl.update();
    let pname = ''; try { const pid0 = meta.pid || (ls.find(l => l.proj) || {}).proj; pname = (JSON.parse(GV.store.get('gv_projects') || '[]').find(p => p.id === pid0) || {}).name || ''; } catch (e) { }
    R = { pinsOn: true, wrap, ren, cam, ctl, comp, bloom, B, ov, set, title: GV.store.get('gv_3dtitle') || pname || 'عرض الشبكات تحت الأرض', cap: '', walk: null, rec: null, sel: null, tour: null, place: '', ci: -1, tcard: null, t0: performance.now(), vt: 0, anims: [], paused: false };
    if (set.place) { const ll = B.llOf(C0.x, C0.z); placeName(ll[0], ll[1]).then(n => { if (R) R.place = n; }); }
    B.sat.then(m => { if (!R) return; if (!m) GV.toast('الخريطة الخلفية مش متاحة دلوقتي (محتاجة نت) — العرض شغال من غيرها', 5000); drawMapBase(); });
    // depth facts from the data, per network
    const D = {}; B.paths.forEach(P => { const o = D[P.d] = D[P.d] || { min: Infinity, max: -Infinity, est: 0, real: 0, L: 0 }; P.pts.forEach((q, i) => { const dv = P.gys[i] - (q.y - P.r0); o.min = Math.min(o.min, dv); o.max = Math.max(o.max, dv); }); o[P.est ? 'est' : 'real'] += P.L; o.L += P.L; });
    const depthLine = d => { const o = D[d]; if (!o) return ''; return (AR[d] || d) + ' ' + fmtL(o.L) + ' — عمق القاع ' + o.min.toFixed(1) + '–' + o.max.toFixed(1) + ' م' + (o.est && !o.real ? ' (تقديري)' : o.est ? ' (جزء تقديري)' : ''); };
    // probe: where the cross-section is cut (yellow line from the ground down)
    const probe = new T.Group(); const pl = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1, 8), new T.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85 })); probe.add(pl);
    const pr = new T.Mesh(new T.TorusGeometry(0.9, 0.05, 8, 40), new T.MeshBasicMaterial({ color: 0xfde047 })); pr.rotation.x = Math.PI / 2; probe.add(pr);
    const plane = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })); probe.add(plane); const pe = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(1, 1)), new T.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.55 })); plane.add(pe); B.S.add(probe);
    R.gCur = set.ground;
    const setG = o => { B.ground.material.opacity = o; B.outer.material.opacity = Math.min(o, 0.95); };
    ren.sortObjects = false; B.S.fog = new T.Fog(0x2a1c10, 1e7, 2e7); let below = false;
    const applySet = () => { R.gCur = set.ground; B.flow.visible = set.flow; flowColors(); };
    function flowColors() { const ca = B.flow.geometry.attributes.color; const tc = new T.Color(); B.fl.forEach((o, i) => { const vc = set.flowMode === 'vel' ? velCol(o.P.v) : null; tc.set(vc != null ? vc : (COL[o.P.d] || 0xffffff)); if (vc == null) tc.lerp(new T.Color(0xffffff), 0.45); ca.array[i * 3] = tc.r; ca.array[i * 3 + 1] = tc.g; ca.array[i * 3 + 2] = tc.b; }); ca.needsUpdate = true; }
    applySet();

    /* ----- top toolbar (Pro-like) ----- */
    const grp = (t) => { const g = el('div', 'v3-g'); const i = el('div', 'v3-gi'); g.append(i, el('small', null, t)); top.appendChild(g); return i; };
    const tb = (g, ic, t, fn, tip) => { const b = el('button', 'v3b'); b.innerHTML = '<span>' + ic + '</span><small>' + t + '</small>'; b.title = tip || t; b.onclick = fn; g.appendChild(b); return b; };
    const gNav = grp('التنقل'), gNet = grp('الشبكات (اضغط عشان تخفي/تظهر)'), gView = grp('العرض'), gAn = grp('التحليل'), gOut = grp('الفيديو');
    const NM = d => d === 'conn' ? 'نقاط الربط' : /_lat$/.test(d) ? 'توصيلات ' + (AR[d.replace('_lat', '')] || '') : (AR[d] || ({ land: 'لاندسكيب', kerb: 'بلدورة', bld: 'مباني', road: 'طرق' })[d] || d);
    const NI = d => d === 'conn' ? '🔗' : /_lat$/.test(d) ? '🏠' : ({ water: '💧', sewer: '🟤', storm: '🌧', irrig: '🌱', power: '⚡', light: '💡', tele: '📡', gas: '🔥', land: '🌳', kerb: '▭', bld: '🏢', road: '🛣' })[d] || '▪';
    Object.keys(B.byDisc).sort((a, b) => (a === 'conn') - (b === 'conn')).forEach(d => { const b = tb(gNet, NI(d), NM(d), () => { const on = b.classList.contains('off'); b.classList.toggle('off', !on); B.byDisc[d].forEach(o => o.visible = on); R.hidden = R.hidden || {}; R.hidden[d] = !on; }, 'اخفي/اظهر ' + NM(d)); b.style.setProperty('--nc', d === 'conn' ? '#fde047' : hex(COL[d.replace('_lat', '')] || 0xffffff)); b.classList.add('net'); });
    tb(gNav, '🛰️', 'من فوق', () => { pauseTour(); groundTo(set.ground); flyRT(HOME.pos, HOME.tgt); }, 'منظر من فوق على الخريطة');
    tb(gNav, '🧭', 'اتجاه السريان', () => { pauseTour(); set.flow = true; applySet(); fB.classList.add('on'); groundTo(set.ground); const bx = B.box; const w0 = Math.max(bx.x1 - bx.x0, bx.z1 - bx.z0); flyRT(new T.Vector3(C0.x, w0 * 1.15 + 30, C0.z + w0 * 0.12), new T.Vector3(C0.x, 0, C0.z), 1600); R.flowLegend = true; }, 'منظر من فوق للشبكة كلها بأسهم اتجاه السريان');
    tb(gNav, '⛏️', 'تحت الأرض', () => { pauseTour(); groundTo(0.15); flyRT(new T.Vector3(C0.x + sz * 0.35, -B.box.depth * 0.35, C0.z + sz * 0.45), new T.Vector3(C0.x, -B.box.depth * 0.55, C0.z)); });
    tb(gNav, '⏮', 'المنهول اللي قبله', () => { pauseTour(); jumpNode(-1); }, 'روح للمنهول/النقطة اللي ورا (B)');
    tb(gNav, '⏭', 'المنهول اللي بعده', () => { pauseTour(); jumpNode(1); }, 'روح للمنهول/النقطة اللي قدامك (N)');
    tb(gNav, '🚶', 'نفق', () => { pauseTour(); GV.toast('دوس على أي ماسورة أو كيبل وهمشي جنبه', 4000); R.pickWalk = true; }, 'امشي جنب خط تحت الأرض');
    const gT = tb(gView, '🌍', 'الأرض', () => { set.ground = set.ground > 0.5 ? 0.15 : 0.9; groundTo(set.ground); saveSet(); }, 'الأرض شفافة / ظاهرة');
    const fB = tb(gView, '💧', 'السريان', () => { set.flow = !set.flow; saveSet(); applySet(); fB.classList.toggle('on', set.flow); }, 'حركة السريان جوه الشبكات'); fB.classList.toggle('on', set.flow);
    const vB = tb(gView, '⚡', 'سرعة', () => { set.flowMode = set.flowMode === 'vel' ? 'net' : 'vel'; saveSet(); applySet(); vB.classList.toggle('on', set.flowMode === 'vel'); }, 'لوّن السريان بالسرعة (مانينج) بدل لون الشبكة'); vB.classList.toggle('on', set.flowMode === 'vel');
    tb(gView, '⚙️', 'إعدادات', () => { pan.style.display = pan.style.display === 'none' ? '' : 'none'; });
    const cB = tb(gAn, '⚠️', 'التعارضات', () => { pauseTour(); nextClash(1); }, 'روح للتعارض اللي بعده'); if (!B.clashes.length) cB.disabled = true;
    const xB = tb(gAn, '✚', 'التقاطعات', () => { pauseTour(); nextCross(1); }, 'روح للتقاطع اللي بعده بين شبكتين'); if (!B.crossings.length) xB.disabled = true;
    tb(gAn, '📋', 'الملخص', () => { R.sel = null; renderAtt(); });
    const fB2 = hasHyd() ? tb(gAn, '🧯', 'الحريق', () => { const on = !R.fireOn; const FR = fireOverlay(on); fB2.classList.toggle('on', !!(on && FR)); if (FR) GV.toast('🧯 ' + fireSummary(FR).txt, 3500); }, 'تغطية حنفيات الحريق على الأرض') : null;
    const rb = tb(gOut, '⏺', 'سجّل', () => R.rec ? stopRec() : startRec(), 'سجّل اللي على الشاشة فيديو');
    const stB = tb(gOut, '🏷', 'العنوان', () => { set.showTitle = set.showTitle === false; saveSet(); stB.classList.toggle('on', set.showTitle); const c2 = pan.querySelector('input[type=checkbox]'); void c2; }, 'إظهار / إخفاء عنوان المشروع (والمكان) في العرض والفيديو'); stB.classList.toggle('on', set.showTitle !== false);
    tb(gOut, '❔', 'إزاي؟', () => { help.style.display = ''; });
    tb(gOut, '✕', 'اقفل', close); { const v = el('small', 'v3-ver', window.GV_APPV || ''); top.appendChild(v); }
    /* ----- player ----- */
    // the main line of the hydraulic run as one continuous path (start → end, in the flow direction)
    // the main line from the levels themselves: lowest outlet, then upstream along the line that drains the most network
    function waterTrunk() { const W = B.paths.filter(P => P.d === 'water' && !P.lat && P.pts.length > 1); if (!W.length) return null; const key = p => Math.round(p.x * 2) + ',' + Math.round(p.z * 2); const OUT = new Map(), INN = new Map(); W.forEach(P => { const u = key(P.pts[0]), d = key(P.pts[P.pts.length - 1]); if (!OUT.has(u)) OUT.set(u, []); OUT.get(u).push(P); INN.set(d, (INN.get(d) || 0) + 1); });
      let cur = W.filter(P => !INN.get(key(P.pts[0]))).sort((a, b) => (b.dia || 0) - (a.dia || 0))[0]; if (!cur) return null; const list = [cur], seen = new Set([cur]); for (let k = 0; k < 5000; k++) { const c = (OUT.get(key(cur.pts[cur.pts.length - 1])) || []).filter(Q => !seen.has(Q)); if (!c.length) break; cur = c.reduce((a, Q) => ((Q.dia || 0) > (a.dia || 0) || ((Q.dia || 0) === (a.dia || 0) && Q.L > a.L)) ? Q : a); seen.add(cur); list.push(cur); } R.trunkKind = 'water'; return list.map(P => P.f); }
    function gravityTrunk() { const G = B.paths.filter(P => (P.d === 'sewer' || P.d === 'storm') && !P.est && !/lateral|service|hc|connection|وصل/i.test(P.l.name) && P.pts.length > 1); if (!G.length) return waterTrunk();
      const key = p => Math.round(p.x * 2) + ',' + Math.round(p.z * 2); const IN = new Map(), OUT = new Map(); G.forEach(P => { P._u = key(P.pts[0]); P._d = key(P.pts[P.pts.length - 1]); if (!IN.has(P._d)) IN.set(P._d, []); IN.get(P._d).push(P); if (!OUT.has(P._u)) OUT.set(P._u, []); OUT.get(P._u).push(P); });
      const memo = new Map(), busy = new Set(); const up = P => { if (memo.has(P)) return memo.get(P); if (busy.has(P)) return 0; busy.add(P); let v = P.L; (IN.get(P._u) || []).forEach(Q => { if (Q !== P) v += up(Q); }); busy.delete(P); memo.set(P, v); return v; };
      const sinks = G.filter(P => !(OUT.get(P._d) || []).length); const pool = sinks.length ? sinks : G; const E = pool.reduce((a, P) => { const y = P.pts[P.pts.length - 1].y; return !a || y < a.y - 0.05 || (Math.abs(y - a.y) <= 0.05 && up(P) > up(a.P)) ? { P, y } : a; }, null).P;
      const list = [E], seen = new Set([E]); let cur = E; for (let k = 0; k < 5000; k++) { const c = (IN.get(cur._u) || []).filter(Q => !seen.has(Q)); if (!c.length) break; const b = c.reduce((a, Q) => up(Q) > up(a) ? Q : a); seen.add(b); list.unshift(b); cur = b; } return list.map(P => P.f); }
    const TR = (() => { const tf = meta.trunk || (GV.hydroLast && GV.hydroLast.story ? GV.hydroLast.story.trunk.map(p => p.f) : null) || gravityTrunk(); if (!tf || !tf.length) return null; const rv = meta.trunkRev || (GV.hydroLast && GV.hydroLast.kind === 'water' ? GV.hydroLast.story.trunk.map(p => p.Q < 0) : []);
      const segs = []; tf.forEach((f, i) => { const P = B.paths.find(p => p.f === f); if (!P) return; let pts = P.pts, gys = P.gys; if (rv[i]) { pts = pts.slice().reverse(); gys = gys.slice().reverse(); } segs.push({ P, pts, gys }); }); if (!segs.length) return null;
      const pts = [], gys = []; segs.forEach(sg => { sg.s0 = 0; sg.pts.forEach((q, k) => { if (pts.length && k === 0 && pts[pts.length - 1].distanceTo(q) < 0.5) return; pts.push(q); gys.push(sg.gys[k]); }); });
      const V = Object.assign({}, segs[0].P, { pts, gys, id: 'الخط الرئيسي', segs }); V.cum = [0]; for (let i = 1; i < pts.length; i++) V.cum.push(V.cum[i - 1] + pts[i].distanceTo(pts[i - 1])); V.L3 = V.cum[V.cum.length - 1]; V.L = V.L3; V.r = Math.max(...segs.map(x => x.P.r)); V.r0 = Math.max(...segs.map(x => x.P.r0));
      let acc = 0; segs.forEach(sg => { sg.s0 = acc; let l = 0; for (let i = 1; i < sg.pts.length; i++) l += sg.pts[i].distanceTo(sg.pts[i - 1]); acc += l; sg.s1 = acc; }); return V; })();
    const TRI = (() => { if (!TR) return null; const lv = (P, i) => P.pts[i].y - P.r0 + (B.datum || 0); const s0 = TR.segs[0], e0 = TR.segs[TR.segs.length - 1]; const si = lv(s0.P, 0), ei = lv(e0.P, e0.P.pts.length - 1); const sd = TR.gys[0] - (TR.pts[0].y - TR.r0), ed = TR.gys[TR.gys.length - 1] - (TR.pts[TR.pts.length - 1].y - TR.r0);
      const abs = B.datum != null; return { startTxt: (abs ? 'منسوب القاع ' + si.toFixed(2) + ' · ' : '') + 'العمق ' + sd.toFixed(2) + ' م · ' + (s0.P.id || s0.P.l.name), endTxt: (abs ? 'منسوب القاع ' + ei.toFixed(2) + ' · ' : '') + 'العمق ' + ed.toFixed(2) + ' م · ' + (e0.P.id || e0.P.l.name) + (abs ? ' · الفرق ' + (si - ei).toFixed(2) + ' م' : '') }; })();
    const WT = R.trunkKind === 'water' || (GV.hydroLast && GV.hydroLast.kind === 'water' && !meta.trunk); if (TR) { R.pins = [{ p: TR.pts[0], gy: TR.gys[0], t: WT ? '🚰 نقطة التغذية — الميه بتدخل من هنا' : '🟢 بداية الشبكة', c: '#22c55e' }, { p: TR.pts[TR.pts.length - 1], gy: TR.gys[TR.gys.length - 1], t: WT ? '🏁 آخر الخط الرئيسي' : '🏁 نهاية الشبكة — أوطى نقطة', c: '#ef4444' }];
      if (X.LineSegments2) { const pos = []; for (let i = 1; i < TR.pts.length; i++) pos.push(TR.pts[i - 1].x, TR.gys[i - 1] + 0.3, TR.pts[i - 1].z, TR.pts[i].x, TR.gys[i] + 0.3, TR.pts[i].z); const g = new X.LineSegmentsGeometry(); g.setPositions(pos); const m = new X.LineMaterial({ color: 0x38bdf8, linewidth: 7, transparent: true, depthTest: false, depthWrite: false }); R.trunkLine = new X.LineSegments2(g, m); R.trunkLine.renderOrder = 22; R.trunkLine.frustumCulled = false; R.trunkLine.visible = false; R.trunkN = TR.pts.length - 1; B.S.add(R.trunkLine); B.ovl.push(R.trunkLine); } }
    // flow arrows on the ground (seen from above): bright dots running along every main line in the flow direction
    const gfl = (() => { const L = B.paths.filter(P => P.L3 > 1 && /sewer|storm|water|irrig/.test(P.d)); const items = []; let bud = 6000;
      L.sort((a, b) => (a.lat ? 1 : 0) - (b.lat ? 1 : 0) || b.L - a.L).forEach(P => { const n = P.lat ? 1 : Math.min(60, Math.max(P.bad ? 3 : 1, Math.round(P.L3 / 14))); for (let i = 0; i < n && bud > 0; i++, bud--) items.push({ P, j: i, s: P.L3 * (i + 0.5) / n, k: P.lat ? 0.95 : 1, g: P.lat ? P.d + '_lat' : P.d }); }); if (!items.length) return null;
      // a flat arrow lying on the ground, pointing along the flow; same size on screen whatever the zoom
      const sh = new T.Shape(); sh.moveTo(1.4, 0); sh.lineTo(-0.7, 0.85); sh.lineTo(-0.25, 0); sh.lineTo(-0.7, -0.85); sh.closePath(); const ag = new T.ShapeGeometry(sh); ag.rotateX(-Math.PI / 2);
      const am = new T.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide }); const o = new T.InstancedMesh(ag, am, items.length); o.renderOrder = 25; o.frustumCulled = false;
      const tc = new T.Color(); items.forEach((it, i) => { tc.set(COL[it.P.d] || 0xffffff); if (it.P.lat) tc.lerp(new T.Color(0xffffff), 0.55); else tc.offsetHSL(0, 0.15, 0.08); o.setColorAt(i, tc); }); o.instanceColor.needsUpdate = true;
      B.S.add(o); B.ovl.push(o); o.userData.d = 'flowArrows';
      // outline under every arrow (dark on satellite / white on a street map) so arrows read on any basemap
      const sh2 = new T.Shape(); sh2.moveTo(1.85, 0); sh2.lineTo(-0.98, 1.18); sh2.lineTo(-0.45, 0); sh2.lineTo(-0.98, -1.18); sh2.closePath(); const ag2 = new T.ShapeGeometry(sh2); ag2.rotateX(-Math.PI / 2); ag2.translate(-0.12, -0.01, 0);
      const om = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, side: T.DoubleSide }); const oo = new T.InstancedMesh(ag2, om, items.length); oo.instanceMatrix = o.instanceMatrix; oo.renderOrder = 24; oo.frustumCulled = false; { const ix = B.S.children.indexOf(o); B.S.children.splice(ix, 0, oo); oo.parent = B.S; }
      const gyAt = (P, s) => { let i = 1; while (i < P.cum.length - 1 && P.cum[i] < s) i++; const t = (s - P.cum[i - 1]) / ((P.cum[i] - P.cum[i - 1]) || 1); return P.gys[i - 1] + t * (P.gys[i] - P.gys[i - 1]); };
      const M4 = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), SC = new T.Vector3(), UP = new T.Vector3(0, 1, 0), Z = new T.Matrix4().makeScale(0, 0, 0);
      const recolor = light => { const hc = new T.Color(light ? 0xffffff : 0x000000), yc = new T.Color(0xffe600); items.forEach((it, i) => { tc.set((light ? COLL : COL)[it.P.d] || 0xffffff); if (it.P.lat) tc.lerp(new T.Color(light ? 0x000000 : 0xffffff), light ? 0.15 : 0.35); else if (!light) tc.offsetHSL(0, 0.15, 0.08); if (it.P.bad) tc.set(0xff1f1f); o.setColorAt(i, tc); oo.setColorAt(i, it.P.bad ? yc : hc); }); o.instanceColor.needsUpdate = true; oo.instanceColor.needsUpdate = true; oo.userData.op = light ? 0.95 : 0.85; };
      return { o, oo, items, recolor, step: (dt, D, cp) => { items.forEach((it, i) => { if (R.hidden && R.hidden[it.g]) { o.setMatrixAt(i, Z); return; } const P = it.P;
        // every arrow keeps the same size on screen and arrows thin out with distance: zoom in and the short catch-basin / house connections show their own arrows
        const a0 = B.at(P, it.s); const dist = cp ? Math.hypot(a0.x - cp.x, gyAt(P, it.s) - cp.y, a0.z - cp.z) : D; const stride = Math.max(1, Math.round(dist / 140));
        if (!it.P.bad && (it.P.lat ? dist > 380 : it.j % stride)) { o.setMatrixAt(i, Z); return; } const k0 = Math.max(0.16, dist * 0.0105) * (it.P.bad ? 1.35 + 0.35 * Math.sin(performance.now() / 160) : 1); it.s = (it.s + dt * (P.lat ? 1.2 : 6)) % P.L3; const a = B.at(P, it.s), b = B.at(P, Math.min(P.L3 - 0.01, it.s + 0.6)); let dx = b.x - a.x, dz = b.z - a.z; if (dx * dx + dz * dz < 1e-8) { const c = B.at(P, Math.max(0, it.s - 0.6)); dx = a.x - c.x; dz = a.z - c.z; }
        Q.setFromAxisAngle(UP, Math.atan2(-dz, dx)); const k = Math.min(k0 * it.k, P.lat && !P.bad ? Math.max(0.35, P.L3 * 0.22) : 1e9); SC.set(k, 1, k); V.set(a.x, gyAt(P, it.s) + 0.45, a.z); M4.compose(V, Q, SC); o.setMatrixAt(i, M4); }); o.instanceMatrix.needsUpdate = true; } }; })();
    // colours that read on the chosen basemap: bright lines with a dark edge on satellite, deep colours with a white edge on a light street map
    const X3 = window.THREE_X; const applyBase = light => { B.light = light;
      B.ovl.forEach(o => { if (!o.material || !o.material.isLineMaterial || o.userData.halo) return; const d0 = String(o.userData.d || ''); const lat = /_lat$/.test(d0), d = d0.replace('_lat', '');
        const c = new T.Color((light ? COLL : COL)[d] || (light ? 0x334155 : 0xffffff)); if (lat) c.lerp(new T.Color(light ? 0x000000 : 0xffffff), light ? 0.12 : 0.45); o.material.color.copy(c);
        let h = o.userData.haloObj; if (!h && X3) { const hm = new X3.LineMaterial({ color: 0x000000, linewidth: o.material.linewidth + 3, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false }); hm.resolution.copy(o.material.resolution); h = new X3.LineSegments2(o.geometry, hm); h.userData.halo = true; h.userData.d = o.userData.d; h.renderOrder = 19; h.frustumCulled = false; { const ix = B.S.children.indexOf(o); B.S.children.splice(ix, 0, h); h.parent = B.S; } o.userData.haloObj = h; B.ovl.push(h); }
        if (h) { h.material.color.set(light ? 0xffffff : 0x000000); h.userData.op = light ? 0.9 : 0.7; } });
      B.ovl.forEach(o => { if (o.isPoints && o.userData.d !== 'conn') o.material.color.set(light ? 0x1f2937 : 0xe5e7eb); if (o.isPoints && o.userData.d === 'conn') o.material.color.set(light ? 0xb45309 : 0xfde047); });
      if (gfl) gfl.recolor(light); };
    applyBase(/شوارع|street|osm/i.test(GV.baseName ? GV.baseName() : ''));
    if (B.sat && B.sat.then) B.sat.then(m => { if (!m || !m.cv) return; try { const t = document.createElement('canvas'); t.width = t.height = 32; const x = t.getContext('2d'); x.drawImage(m.cv, 0, 0, 32, 32); const px = x.getImageData(0, 0, 32, 32).data; let s2 = 0, n = 0; for (let i = 0; i < px.length; i += 4) { if (!px[i + 3]) continue; s2 += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; n++; } if (n) applyBase(s2 / n > 150); } catch (e) { } });
    const CH = chapters();
    const pp = el('button', 'v3p-main', '▶ شغّل الفيلم'); const pv = el('button', 'v3p-b', '⏮'), nx = el('button', 'v3p-b', '⏭'); const chips = el('div', 'v3p-ch'); const recT = el('label', 'v3p-rec'); const recC = el('input'); recC.type = 'checkbox'; recT.append(recC, el('span', null, '🎥 سجّله فيديو'));
    CH.forEach((c, i) => { const b = el('button', 'v3p-c', (i + 1) + '. ' + c.t); b.onclick = () => gotoCh(i); chips.appendChild(b); c.btn = b; });
    play.append(pv, pp, nx, chips, recT);
    pp.onclick = () => { if (!R.tour) startTour(0); else if (R.paused) resume(); else pauseTour(); };
    pv.onclick = () => gotoCh(Math.max(0, (R.tour ? R.tour.i : 0) - 1)); nx.onclick = () => gotoCh(Math.min(CH.length - 1, (R.tour ? R.tour.i : -1) + 1));
    const updPlay = () => { pp.textContent = !R.tour ? '▶ شغّل الفيلم' : R.paused ? '▶ كمّل' : '⏸ وقف'; CH.forEach((c, i) => c.btn.classList.toggle('on', !!R.tour && R.tour.i === i)); };
    /* ----- settings ----- */
    const pan = el('div', 'v3d-pan'); pan.style.display = 'none'; main.appendChild(pan);
    const row = (lab, inp) => { const r = el('label', 'v3r'); r.append(el('span', null, lab), inp); pan.appendChild(r); return inp; };
    const ti = row('عنوان العرض', el('input')); ti.value = R.title; ti.oninput = () => { R.title = ti.value; GV.store.set('gv_3dtitle', ti.value); };
    const rl = row('شكل الفيديو', el('select')); [['app', 'زي الأبلكيشن — الخريطة والقطاع جنب العرض (عرض 1920)'], ['full', 'العرض ملء الشاشة + الخريطة والقطاع صغيرين في الأركان'], ['clean', 'العرض بس — من غير خريطة ولا قطاع']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; rl.appendChild(o); }); rl.value = set.recLayout || 'app'; rl.onchange = () => { set.recLayout = rl.value; saveSet(); };
    const stC = row('إظهار عنوان المشروع (على الشاشة وفي الفيديو)', el('input')); stC.type = 'checkbox'; stC.checked = set.showTitle !== false; stC.onchange = () => { set.showTitle = stC.checked; saveSet(); stB.classList.toggle('on', set.showTitle); };
    const ci = row('تعليق على الشاشة', el('input')); ci.placeholder = 'يظهر تحت ويتسجل في الفيديو'; ci.oninput = () => { R.userCap = ci.value; };
    const gs = row('شفافية الأرض', el('input')); gs.type = 'range'; gs.min = 0; gs.max = 1; gs.step = 0.05; gs.value = set.ground; gs.oninput = () => { set.ground = +gs.value; applySet(); saveSet(); };
    const exS = row('تكبير الأقطار', el('select')); [1, 2, 3, 5].forEach(k => { const o = el('option', null, '×' + k + (k === 1 ? ' (الحجم الحقيقي)' : '')); o.value = k; exS.appendChild(o); }); exS.value = set.ex; exS.onchange = () => { set.ex = +exS.value; saveSet(); open(ls, meta); };
    const tg = (lab, k, fn) => { const c = el('input'); c.type = 'checkbox'; c.checked = set[k]; c.onchange = () => { set[k] = c.checked; saveSet(); if (fn) fn(); applySet(); }; row(lab, c); };
    tg('أسماء وأعماق على المواسير', 'labels'); tg('توهج (Glow)', 'bloom'); tg('اسم المنطقة في العرض', 'place');
    pan.appendChild(el('b', 'v3h', 'الشبكات (اضغط عشان تخفي/تظهر)'));
    const nl = el('div', 'v3nets'); Object.keys(B.byDisc).forEach(d => { const c = el('button', 'v3net on'); c.innerHTML = '<i style="background:' + hex(COL[d] || 0xffffff) + '"></i>' + (AR[d] || ({ land: 'لاندسكيب', kerb: 'بلدورة', bld: 'مباني', road: 'طرق' })[d] || d); c.onclick = () => { const on = !c.classList.contains('on'); c.classList.toggle('on', on); B.byDisc[d].forEach(o => o.visible = on); R.hidden = R.hidden || {}; R.hidden[d] = !on; }; nl.appendChild(c); }); pan.appendChild(nl);
    const help = el('div', 'v3d-help'); help.innerHTML = '<b>🧊 العرض الثلاثي — إزاي تقراه</b>'
      + '<div>🖱 <b>الحركة زي الكاد:</b> عجلة الماوس = زوم ناحية الماوس (ولو قربت بتكمل لقدام) · <b>اضغط العجلة واسحب</b> = تحريك · كليك شمال واسحب = لف · كليك يمين واسحب = تحريك · <b>دبل كليك</b> على أي حاجة = روح لها.</div>'
      + '<div>⌨️ <b>الكيبورد:</b> W/S أو ↑/↓ قدام وورا · A/D أو ←/→ يمين وشمال · E/Q طلوع ونزول · Shift أسرع · <b>N</b> المنهول اللي بعده · <b>B</b> اللي قبله · مسافة = تشغيل/إيقاف الفيلم.</div>'
      + '<div>🟡 <b>الخط الأصفر</b> في المشهد هو مكان <b>القطاع</b>. اللوحة «قطاع عرضي» على الجنب بترسم الأرض من فوق وتحتها كل شبكة بيقطعها القطاع ده على عمقها الحقيقي، والمسافة بين كل شبكة والتانية. كل ما تتحرك القطاع بيتحدث.</div>'
      + '<div>🗺 <b>الخريطة</b> هي نفس الخريطة الخلفية اللي فاتحها. النقطة الصفرا انت، والمثلث اتجاه نظرك. <b>دوس على أي مكان فيها</b> وهتروحله.</div>'
      + '<div>👆 <b>دوس على أي ماسورة</b>: بياناتها كلها بتظهر تحت، وعمقها في البداية والنهاية، والشبكات اللي بتقاطعها مين فوق مين وبكام متر.</div>'
      + '<div>▶ <b>الفيلم</b> متقسم فصول. ⏸ توقفه في أي وقت، تلف بنفسك وتفتح التفاصيل، وبعدين ▶ كمّل من نفس المكان. ⏮ ⏭ للفصل اللي قبله أو بعده. علّم «🎥 سجّله فيديو» قبل التشغيل عشان يطلع MP4.</div>'
      + '<div>💧 <b>السريان</b>: النقط الماشية جوه الخطوط هي اتجاه السريان. في الصرف والسيول الاتجاه والسرعة محسوبين من مناسيب القاع والقطر (معادلة مانينج، n = 0.013). ⚡ بيلونها: 🔵 أقل من 0.6 م/ث (ترسيب) · 🟢 كويس · 🔴 أكتر من 3 م/ث.</div>'
      + '<div>👻 المواسير <b>الباهتة</b> عمقها تقديري لأن الداتا مفيهاش مناسيب، والمكتوب جنبها «تقديري».</div>';
    const hx = el('button', 'chip done', 'تمام، فهمت'); hx.onclick = () => { help.style.display = 'none'; GV.store.set('gv_3dhelp3', '1'); }; help.appendChild(hx); main.appendChild(help); if (GV.store.get('gv_3dhelp3')) help.style.display = 'none';
    const sp = el('div', 'v3d-speed'); sp.innerHTML = '<span>سرعة المشي</span>'; const spI = el('input'); spI.type = 'range'; spI.min = 0.5; spI.max = 12; spI.step = 0.5; spI.value = 3; sp.appendChild(spI); const ex2 = el('button', 'chip', 'اخرج من النفق'); ex2.onclick = () => endWalk(); sp.appendChild(ex2); sp.style.display = 'none'; main.appendChild(sp); R.spI = spI;

    /* ----- picking ----- */
    const ray = new T.Raycaster(); const mouse = new T.Vector2(); let down = null;
    function pickScreen(cx, cy, w, h) { const v = new T.Vector3(); const pj = (x, y, z) => { v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) return null; return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; };
      const above = cam.position.y > 12; let best = null; const take = (d, o, lim) => { if (d <= lim && (!best || d - (o.bonus || 0) < best.d - (best.bonus || 0))) best = Object.assign({ d }, o); };
      const hid = g => R.hidden && R.hidden[g];
      // points first (they sit on top of the lines): manholes, catch basins, fittings, connection points
      (B.structs || []).forEach(it => { if (hid(it.d)) return; const ys = [it.y1 != null ? it.y1 : 0]; if (above) ys.push((it.gy != null ? it.gy : it.y1 || 0) + 0.2); ys.forEach(y => { const q = pj(it.x, y, it.z); if (q) take(Math.hypot(q[0] - cx, q[1] - cy), { kind: 'struct', it, p: new T.Vector3(it.x, y, it.z), bonus: 5 }, 11); }); });
      if (!hid('conn')) (B.conns || []).forEach(c => { const q = pj(c.p.x, above ? 0.4 : c.p.y, c.p.z); if (q) take(Math.hypot(q[0] - cx, q[1] - cy), { kind: 'conn', c, bonus: 4 }, 10); });
      // then pipes: distance from the click to each piece of line on the screen (the ground overlay from above, the pipe itself underground)
      const segD = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; const t = L2 ? Math.max(0, Math.min(1, ((cx - a[0]) * dx + (cy - a[1]) * dy) / L2)) : 0; return [Math.hypot(cx - a[0] - t * dx, cy - a[1] - t * dy), t]; };
      B.paths.forEach(P => { if (hid(P.lat ? P.d + '_lat' : P.d) || hid(P.d)) return; for (let i = 1; i < P.pts.length; i++) { const A = P.pts[i - 1], Bq = P.pts[i];
          const sets = [[pj(A.x, A.y, A.z), pj(Bq.x, Bq.y, Bq.z)]]; if (above) sets.push([pj(A.x, P.gys[i - 1] + 0.15, A.z), pj(Bq.x, P.gys[i] + 0.15, Bq.z)]);
          sets.forEach(([a, b]) => { if (!a || !b) return; const [d, t] = segD(a, b); take(d, { kind: 'pipe', P, p: A.clone().lerp(Bq, t), bonus: P.lat ? 0 : 0.5 }, 14); }); } });
      return best; }
    cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; if (R.tour && !R.paused) pauseTour(); });
    cv.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const r = cv.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mouse, cam);
      const hits = ray.intersectObjects(B.pickables.filter(o => o.visible !== false && (!o.parent || o.parent.visible !== false)), false); const hc = hits.find(x => x.object.userData.kind === 'clash');
      if (hc) { const c = B.clashes.find(c => c.r === hc.object.userData.r); if (c) { focusClash(c, true); return; } }
      // easy picking: the nearest manhole / catch basin / connection point / pipe on the screen (a few pixels around the click), whatever arrow or dot is drawn on top
      const sp = pickScreen(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
      if (sp) { if (sp.kind === 'pipe') { if (R.pickWalk) { R.pickWalk = false; startWalk(sp.P); return; } selPath(sp.P, sp.p); return; } if (sp.kind === 'conn') { R.sel = { kind: 'conn', c: sp.c, p: sp.c.p.clone() }; renderAtt(); return; } R.sel = { kind: 'struct', it: sp.it, p: sp.p }; renderAtt(); return; }
      const hit = hits[0]; if (!hit) { if (R.sel) { R.sel = null; renderAtt(); } return; } // click on empty ground = nothing selected
      const ud = hit.object.userData;
      const it = ud.items[hit.instanceId]; if (!it) return;
      if (R.pickWalk && ud.kind === 'pipe') { R.pickWalk = false; startWalk(it.path); return; }
      if (ud.kind === 'pipe') { selPath(it.path, hit.point); return; }
      if (ud.kind === 'conn') { const c = it; R.sel = { kind: 'conn', c, p: c.p.clone() }; renderAtt(); return; }
      R.sel = { kind: 'struct', it, p: hit.point.clone() }; renderAtt(); });
    function selPath(P, pt) { R.sel = { kind: 'pipe', P, p: (pt || P.pts[Math.floor(P.pts.length / 2)]).clone() }; renderAtt(); }

    /* ----- attributes pane (HTML) ----- */
    const tr = (k, v, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th>' + k + '</th><td>' + v + '</td></tr>';
    const escA = v => esc(v).replace(/"/g, '&quot;');
    // every attribute as an editable box: change a value, press Enter (or leave the box) and the 3D view rebuilds with it
    const editTable = (p, ro) => { let t = '<b class="v3h">كل البيانات ' + (ro ? '<small>(ملف أصلي — للقراية بس)</small>' : '<small>— عدّل أي قيمة واضغط Enter</small>') + '</b><table class="v3t v3e">';
      Object.keys(p).filter(k => !/^(shape|globalid|objectid|fid)/i.test(k)).forEach(k => { const v = p[k] == null ? '' : p[k]; t += '<tr><th>' + esc(k) + '</th><td>' + (ro ? esc(v) : '<input class="v3in" data-k="' + escA(k) + '" value="' + escA(v) + '">') + '</td></tr>'; }); return t + '</table>'; };
    const esc = v => String(v == null ? '' : v).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    const roL = l => { const src = GV.sources.find(s2 => s2.layers.indexOf(l) >= 0); return !!(l._readonly || (src && GV.superseded && GV.superseded(src))); };
    const cloneJ = o => o == null ? o : JSON.parse(JSON.stringify(o));
    function reopen(f) { const st = { pos: cam.position.clone(), tgt: ctl.target.clone(), f }; setTimeout(() => open(R.layers, Object.assign({}, R.meta, { resume: st })), 30); }
    function editFeat(t, fn, msg) { if (roL(t.l)) return GV.toast('ده ملف أصلي للقراية بس — اشتغل على نسخة الشغل'); UNDO.push({ f: t.f, l: t.l, p: cloneJ(t.f.properties), g: cloneJ(t.f.geometry), w: cloneJ(t.f.wgs) }); if (UNDO.length > 30) UNDO.shift();
      fn(); GV.rebuild && GV.rebuild(t.l); GV.onDirty && GV.onDirty(); GV.toast('✓ ' + msg + ' — العرض بيتحدّث…', 1800); reopen(t.f); }
    // flip a line: geometry reversed both in its own CRS and in WGS; start/end coordinate fields follow the geometry.
    // flow=true → level fields stay in their fields, so they land on the opposite ends and the water runs the other way (manhole ids up/down swap too)
    // flow=false → every start/end pair swaps as well, so only the drawing direction changes
    function pairsOf(p) { const keys = Object.keys(p); const PRE = [['upstream', 'downstream'], ['start', 'end'], ['from', 'to'], ['us', 'ds'], ['up', 'down']]; const done = new Set(), out = [];
      keys.forEach(k => { if (done.has(k)) return; for (const [a, b] of PRE) { const m = k.match(new RegExp('^(' + a + ')(.*)$', 'i')); if (!m || !m[2] || /^[a-z]/.test(m[2]) && m[1] === m[1].toLowerCase() && a.length <= 2) continue; const pre = m[1], rest = m[2]; const cp = (pre === pre.toUpperCase() ? b.toUpperCase() : pre[0] === pre[0].toUpperCase() ? b[0].toUpperCase() + b.slice(1) : b) + rest; if (!(cp in p)) continue;
        const isXY = /^_?(pipe_?)?(x|y)(_?coord(inate)?s?)?$|^_?(x|y)_?coordinates?_?$|easting|northing|^(x|y)coordinate$/i.test(rest), isId = /mh|manhole|node|junction|chamber|_id$|^id$/i.test(rest) && !/level|elev|il$|inv/i.test(rest);
        out.push([k, cp, isXY, isId]); done.add(k); done.add(cp); break; } }); return out; }
    const swapP = (p, k, cp) => { const t = p[k]; p[k] = p[cp]; p[cp] = t; };
    function flipFeat(f, flow) { const rv = g => { if (!g) return; if (g.type === 'LineString') g.coordinates.reverse(); else if (g.type === 'MultiLineString') { g.coordinates.reverse(); g.coordinates.forEach(c => c.reverse()); } };
      rv(f.geometry); if (f.wgs) rv(f.wgs.geometry); const p = f.properties || {}; pairsOf(p).forEach(([k, cp, isXY]) => { if (isXY || !flow) swapP(p, k, cp); }); }
    function swapLevels(f) { const p = f.properties || {}; pairsOf(p).forEach(([k, cp, isXY, isId]) => { if (!isXY && !isId) swapP(p, k, cp); }); }
    let hlObj = null, hlKey = null;
    function updHL() { const S0 = R.sel; const key = S0 ? (S0.kind === 'pipe' ? S0.P : S0.kind === 'struct' ? S0.it : S0.kind === 'conn' ? S0.c : S0) : null; if (key === hlKey) return; hlKey = key;
      if (hlObj) { hlObj.forEach(o => { B.S.remove(o); o.geometry && o.geometry.dispose && o.geometry.dispose(); }); hlObj = null; } if (!S0 || !X) return; hlObj = [];
      const addL = (pos, col, lw, op) => { const g = new X.LineSegmentsGeometry(); g.setPositions(pos); const m = new X.LineMaterial({ color: col, linewidth: lw, transparent: true, opacity: op, depthTest: false, depthWrite: false }); m.resolution.set(main.clientWidth, main.clientHeight); const o = new X.LineSegments2(g, m); o.renderOrder = 40; o.frustumCulled = false; B.S.add(o); hlObj.push(o); };
      if (S0.kind === 'pipe') { const P = S0.P, pos = [], pg = []; for (let i = 1; i < P.pts.length; i++) { const a = P.pts[i - 1], b = P.pts[i]; pos.push(a.x, a.y, a.z, b.x, b.y, b.z); pg.push(a.x, P.gys[i - 1] + 0.2, a.z, b.x, P.gys[i] + 0.2, b.z); }
        addL(pg, 0x000000, 11, 0.6); addL(pg, 0xffe600, 6, 1); addL(pos, 0xffe600, 5, 0.9); }
      else { const p = S0.kind === 'conn' ? S0.c.p : S0.kind === 'struct' ? new T.Vector3(S0.it.x, S0.it.y1 != null ? S0.it.y1 : 0, S0.it.z) : S0.p; if (!p) return; const R0 = 1.6, pos = []; for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, b = (i + 1) / 32 * Math.PI * 2; pos.push(p.x + Math.cos(a) * R0, p.y + 0.3, p.z + Math.sin(a) * R0, p.x + Math.cos(b) * R0, p.y + 0.3, p.z + Math.sin(b) * R0); }
        addL(pos, 0x000000, 9, 0.6); addL(pos, 0xffe600, 5, 1); } }
    // 🩺 why is the flow wrong? compares the pipe's own levels, the manholes at its two ends and what the network around it expects
    const RE_MHI = /^(invert(_?level)?|inv(_?lvl)?|il|bottom(_?level)?|sump(_?level)?)$/i, RE_MHID = /^(mh_?id|manhole_?(id|no)|id|node_?id|name|asset_?id|facilityid)$/i, RE_MHA = /^(manhole_?anno|mh_?anno|anno(tation)?|label|mh_?no|mh_?name)$/i;
    const RE_US = /^(us|up|upstream|start|from)_?(mh|manhole|node)_?(id|no)?$/i, RE_DS = /^(ds|down|downstream|end|to)_?(mh|manhole|node)_?(id|no)?$/i;
    function diag(P, depth) { const p = P.f.properties || {}; const g = (P.f.wgs || {}).geometry; if (!g) return null; const cs = g.type === 'LineString' ? g.coordinates : g.coordinates.flat(); const xzS = B.XZ(cs[0]), xzE = B.XZ(cs[cs.length - 1]);
      const near = xz => { let b = null; (B.structs || []).forEach(it => { if (it.t === 'fit') return; const d = Math.hypot(it.x - xz[0], it.z - xz[1]); if (d < 2.5 && (!b || d < b.d)) b = { d, it }; }); if (!b) return null; const q = b.it.f.properties || {}; const kI = Object.keys(q).find(k => RE_MHI.test(k)), kId = Object.keys(q).find(k => RE_MHID.test(k) && q[k] != null && q[k] !== '') || Object.keys(q).find(k => RE_MHA.test(k) && q[k] != null && q[k] !== '');
        return { it: b.it, inv: kI != null && q[kI] !== '' && q[kI] != null && isFinite(+q[kI]) ? +q[kI] : null, id: kId ? String(q[kId] == null ? '' : q[kId]) : '' }; };
      const mS = near(xzS), mE = near(xzE); const rev = P.ei != null && P.si != null && P.ei > P.si; const nS = rev ? P.n1 : P.n0, nE = rev ? P.n0 : P.n1;
      const kU = Object.keys(p).find(k => RE_US.test(k)), kD = Object.keys(p).find(k => RE_DS.test(k)); const usId = kU ? String(p[kU] || '') : '', dsId = kD ? String(p[kD] || '') : '';
      // where should the water go? toward the end that carries on into the network
      const cont = n => n ? n.out.filter(q => q !== P).length > 0 || (n.inn.filter(q => q !== P).length > 0 && n.lv <= n.cm + 0.3) : false; const deg = n => n ? n.out.concat(n.inn).filter(q => q !== P).length : 0;
      let expect = null; if (cont(nE) && !cont(nS)) expect = 'SE'; else if (cont(nS) && !cont(nE)) expect = 'ES'; else if (deg(nS) === 0 && deg(nE) > 0) expect = 'SE'; else if (deg(nE) === 0 && deg(nS) > 0) expect = 'ES';
      const verdicts = []; const ok = v => v != null && isFinite(v);
      // pipe levels written against the opposite ends?
      const straight = ok(P.si) && ok(P.ei) && mS && mE && ok(mS.inv) && ok(mE.inv) ? Math.abs(P.si - mS.inv) + Math.abs(P.ei - mE.inv) : null, crossed = straight != null ? Math.abs(P.si - mE.inv) + Math.abs(P.ei - mS.inv) : null;
      const idsCrossed = usId && dsId && mS && mE && mS.id && mE.id && usId === mE.id && dsId === mS.id; const idsStraight = usId && dsId && mS && mE && usId === mS.id && dsId === mE.id;
      const lvCrossed = crossed != null && crossed + 0.1 < straight && crossed < 0.6;
      if (idsCrossed) verdicts.push(['line', 'الخط مرسوم بالعكس: أرقام المناهل (من/إلى)' + (lvCrossed ? ' ومناسيب البداية والنهاية' : '') + ' مكتوبة للطرف التاني من الرسم.', 'دوس «🔁 اقلب الخط (الأتربيوت زي ما هي)».', null, null, 'flow']);
      else if (lvCrossed && idsStraight) verdicts.push(['swap', 'الرسم صح وأرقام المناهل صح، بس منسوب البداية والنهاية في الماسورة متبدلين: منسوب ' + (mS.id || 'منهول البداية') + ' مكتوب في خانة النهاية والعكس (قاع المناهل بيأكد كده).', 'دوس «🔄 بدّل منسوب البداية والنهاية».', null, null, 'swap']);
      else if (lvCrossed) verdicts.push(['swap', 'مناسيب الماسورة معكوسة بالنسبة لقاع المناهل اللي في طرفيها: يا إما الخط مرسوم بالعكس، يا إما منسوب البداية والنهاية متبدلين.', 'لو الرسم صح: «🔄 بدّل منسوب البداية والنهاية» · لو الرسم بالعكس: «🔁 اقلب الخط».', null, null, 'both']);
      // pipe's own level far from the manhole it sits in (typo)
      [[P.si, mS, 'البداية'], [P.ei, mE, 'النهاية']].forEach(([v, m, w]) => { if (!ok(v) || !m || !ok(m.inv)) return; const dv = v - m.inv; if (Math.abs(dv) > 0.6 && !(crossed != null && crossed < straight)) verdicts.push(['pipe', 'منسوب الماسورة في ' + w + ' (' + v.toFixed(2) + ') بعيد عن قاع المنهول ' + (m.id || '') + ' (' + m.inv.toFixed(2) + ') بـ ' + dv.toFixed(2) + ' م — غالبًا رقم مكتوب غلط.', 'عدّل منسوب الماسورة في ' + w + ' من خانات البيانات تحت.']); });
      // manhole inverts against the direction the network expects
      if (expect && mS && mE && ok(mS.inv) && ok(mE.inv)) { const up = expect === 'SE' ? mS : mE, dn = expect === 'SE' ? mE : mS; if (up.inv <= dn.inv) verdicts.push(['mh', 'قاع المنهول ' + (up.id || 'اللي فوق') + ' (' + up.inv.toFixed(2) + ') أوطى من أو زي قاع المنهول ' + (dn.id || 'اللي تحت') + ' (' + dn.inv.toFixed(2) + ') — والشبكة محتاجة المية تمشي من الأول للتاني. يعني مناسيب المناهل نفسها غلط (أو التصميم محتاج مراجعة).', 'راجع منسوب قاع المناهل — دوس على المنهول وعدّل INVERT_LEVEL.', expect === 'SE' ? [mS, mE] : [mE, mS]]); }
      if (!verdicts.length && expect && ok(P.si) && ok(P.ei)) { const upV = expect === 'SE' ? P.si : P.ei, dnV = expect === 'SE' ? P.ei : P.si; if (upV <= dnV) verdicts.push(['pipe', 'مناسيب الماسورة نفسها بتقول المية تمشي عكس الشبكة (' + upV.toFixed(2) + ' ← ' + dnV.toFixed(2) + ')' + (mS && mE ? '' : ' — ومفيش مناهل عند الأطراف أقارن بيها') + '.', 'راجع US/DS أو START/END مناسيب الماسورة.']); }
      // nothing wrong in this pipe itself? the water reaches a manhole whose outgoing pipe is the one drawn backwards
      if (!verdicts.length && !(depth > 1) && P.n1) { const others = P.n1.inn.filter(q => q !== P && q.bad); for (const q of others) { const Dq = diag(q, (depth || 0) + 1); const vq = Dq && Dq.verdicts.find(v => v[0] === 'line' || v[0] === 'swap'); if (vq) { verdicts.push(['next', 'الخط ده سليم: المية بتوصل صح للمنهول اللي في آخره، بس الخط اللي المفروض يطلّعها منه' + (q.id ? ' (' + q.id + ')' : '') + (vq[0] === 'line' ? ' مرسوم بالعكس' : ' مناسيبه متبدلة') + '، فالمنهول بقى مفيهوش خروج.', 'صلّح الخط التاني ده — والخط ده هيتصلح لوحده.', null, q]); break; } } }
      return { mS, mE, usId, dsId, expect, verdicts, idsStraight }; }
    function diagHTML(P) { if (P.lat || P.si == null) return ''; const D = diag(P); if (!D) return ''; const f2 = v => v == null || !isFinite(v) ? '—' : (+v).toFixed(2);
      let t = '<div class="v3dg"><b>🩺 المشكلة فين؟</b><table class="v3t">';
      t += tr('منهول البداية (أول الرسم)', D.mS ? esc(D.mS.id || '—') + ' · قاع ' + f2(D.mS.inv) : 'مفيش منهول هنا');
      t += tr('منهول النهاية (آخر الرسم)', D.mE ? esc(D.mE.id || '—') + ' · قاع ' + f2(D.mE.inv) : 'مفيش منهول هنا');
      t += tr('منسوب الماسورة', 'البداية ' + f2(P.si) + ' · النهاية ' + f2(P.ei)); if (D.usId || D.dsId) t += tr('مكتوب في الماسورة', 'من ' + esc(D.usId || '—') + ' ← إلى ' + esc(D.dsId || '—'));
      t += tr('الشبكة محتاجة', D.expect === 'SE' ? 'المية تمشي من أول الرسم لآخره' : D.expect === 'ES' ? 'المية تمشي من آخر الرسم لأوله' : 'مش واضح من الخطوط اللي حواليه') + '</table>';
      const NM = { swap: '🔄 المشكلة في مناسيب الماسورة (متبدلة)', line: '✏️ المشكلة في اتجاه الخط', pipe: '📏 المشكلة في مناسيب الماسورة', mh: '🕳 المشكلة في مناسيب المناهل', next: '➡️ المشكلة في الخط اللي بعده' };
      if (D.verdicts.length) D.verdicts.forEach((v, i) => { t += '<div class="v3dv v3dv-' + v[0] + '"><b>' + NM[v[0]] + '</b><span>' + esc(v[1]) + '</span><small>👉 ' + esc(v[2]) + '</small>' + (v[3] ? '<div class="v3-act">' + v[3].map((m, j) => '<button class="chip" data-gomh="' + B.structs.indexOf(m.it) + '">' + (j ? '⬇ ' : '⬆ ') + 'روح للمنهول ' + esc(m.id || '') + '</button>').join('') + '</div>' : '') + (v[4] ? '<div class="v3-act"><button class="chip" data-gop="' + B.paths.indexOf(v[4]) + '">روح للخط ده</button></div>' : '') + (v[5] && !roL(P.l) ? '<div class="v3-act">' + (v[5] !== 'flow' ? '<button class="chip done" data-swapil="1">🔄 بدّل منسوب البداية والنهاية</button>' : '') + (v[5] !== 'swap' ? '<button class="chip done" data-flip="flow">🔁 اقلب الخط</button>' : '') + '</div>' : '') + '</div>'; });
      else t += '<div class="v3dv"><span>مش قادر أحدد السبب بالداتا اللي موجودة — ممكن يكون فيه خط ناقص بيكمّل الشبكة من الطرف ده، أو المناهل مش مربوطة بالماسورة.</span></div>';
      return t + '</div>'; }
    function renderAtt() { updHL(); const S0 = R.sel; let h = '';
      if (!S0) { h = '<div class="v3-ph"><b>📋 ملخص المشروع (من الداتا)</b></div><table class="v3t">'; Object.keys(D).forEach(d => { h += tr('<i class="v3dot" style="background:' + hex(COL[d]) + '"></i>' + (AR[d] || d), fmtL(D[d].L) + '<br><small>عمق القاع ' + D[d].min.toFixed(2) + ' ← ' + D[d].max.toFixed(2) + ' م' + (D[d].est ? (D[d].real ? ' · جزء تقديري' : ' · تقديري') : '') + '</small>'); });
        h += tr('✚ تقاطعات بين شبكات', B.crossings.length + (B.crossings.length ? '<br><small>أقل فاصل رأسي: ' + Math.min(...B.crossings.map(c => c.gap)).toFixed(2) + ' م</small>' : '')); h += tr('⛔ تعارضات', B.counts.err + ' · ⚠️ ' + B.counts.warn + ' تنبيه'); h += tr('منسوب المرجع (سطح الأرض)', B.datum != null ? B.datum.toFixed(2) : 'مفيش مناسيب أرض'); h += '</table><div class="muted small">دوس على أي عنصر في المشهد عشان تشوف بياناته.</div>'; }
      else if (S0.kind === 'pipe') { const P = S0.P, p = P.f.properties || {}, n = P.pts.length - 1; const dS = P.gys[0] - (P.pts[0].y - P.r0), dE = P.gys[n] - (P.pts[n].y - P.r0);
        h = '<div class="v3-ph" style="border-color:' + hex(COL[P.d]) + '"><b>' + (AR[P.d] || P.d) + (P.id ? ' — ' + esc(P.id) : '') + '</b><small>' + esc(P.l.name) + '</small></div>' + (P.bad ? '<div style="margin:6px 0;padding:7px 9px;border-radius:9px;background:rgba(255,31,31,.15);border:1px solid #ff1f1f;color:#fecaca;font-size:12.5px;line-height:1.6">⚠ ' + esc(P.bad) + '</div>' + diagHTML(P) : '') + '<div class="v3-act"><button class="chip" data-a="walk">🚶 امشي جنبه</button><button class="chip" data-a="zoom">🔍 قرّب</button></div><table class="v3t">';
        h += tr('القطر', P.dia ? 'Ø ' + P.dia : '—') + (P.mat ? tr('الخامة', esc(P.mat)) : '') + tr('الطول', P.L.toFixed(2) + ' م');
        h += tr('عمق القاع', 'البداية ' + dS.toFixed(2) + ' م · النهاية ' + dE.toFixed(2) + ' م', P.est ? 'est' : '');
        if (P.si != null) h += tr('منسوب القاع', P.si.toFixed(2) + ' ← ' + P.ei.toFixed(2));
        if (P.S != null) h += tr('الميل', (P.S * 100).toFixed(2) + ' %' + (P.S < 0.003 ? ' <b class="bad">ضعيف</b>' : '')) + tr('السرعة (مانينج، مليانة)', P.v.toFixed(2) + ' م/ث ' + (P.v < 0.6 ? '<b class="bad">أقل من 0.6 — ترسيب</b>' : P.v > 3 ? '<b class="bad">أكتر من 3</b>' : '✓')) + tr('السعة وهي مليانة', (P.Q * 1000).toFixed(1) + ' لتر/ث');
        if (P.hyd) { const H = P.hyd; h += tr('💧 من التحليل الهيدروليكي', H.qd != null ? 'تصرف تصميمي ' + H.qd.toFixed(2) + ' ل/ث · d/D ' + (H.dD != null ? H.dD.toFixed(2) : 'مليان') + ' · سرعة ' + (H.v != null ? H.v.toFixed(2) : '—') + ' م/ث' : 'تصرف ' + Math.abs(H.Qls || 0).toFixed(2) + ' ل/ث · سرعة ' + (H.v != null ? H.v.toFixed(2) : '—') + ' م/ث'); }
        h += tr('مصدر العمق', P.src, P.est ? 'est' : ''); if (P.dirSrc) h += tr('اتجاه السريان', P.dirSrc); if (P.nConn) h += tr('🔗 توصيلات منزلية عليه', P.nConn + ' توصيلة');
        const xs = B.crossings.filter(c => c.top.s.path === P || c.bot.s.path === P);
        if (xs.length) { h += '</table><b class="v3h">✚ بيقاطع (' + xs.length + ')</b><table class="v3t">'; xs.slice(0, 20).forEach((c, i) => { const other = c.top.s.path === P ? c.bot.s.path : c.top.s.path, above = c.top.s.path === P; h += tr('<i class="v3dot" style="background:' + hex(COL[other.d]) + '"></i>' + (AR[other.d] || '') + ' ' + esc(other.id || other.l.name), (above ? '⬆ فوقه' : '⬇ تحته') + ' بفاصل <b' + (c.gap < 0.3 ? ' class="bad"' : '') + '>' + gapTxt2(c.gap) + '</b> <button class="chip sm" data-x="' + B.crossings.indexOf(c) + '">روح</button>'); }); }
        h += '</table>'; if (/LineString/.test(((P.f.wgs || {}).geometry || {}).type || '') && !roL(P.l)) h += '<div class="v3-act v3-flip"><button class="chip" data-flip="flow">🔁 اقلب الخط (الأتربيوت زي ما هي)</button><button class="chip" data-flip="draw">↔ اقلب الخط والمناسيب معاه</button></div><small class="v3fh">🔁 الرسم بيتقلب والأتربيوت (مناسيب البداية/النهاية وأرقام المناهل) تفضل زي ما هي فتروح للطرف التاني — ده اللي يصلّح خط مرسوم بالعكس · ↔ الرسم والمناسيب بيتقلبوا مع بعض فالسريان مبيتغيرش (لظبط اتجاه الرسم بس)</small>';
        h += editTable(p, roL(P.l)); }
      else if (S0.kind === 'conn') { const c = S0.c; h = '<div class="v3-ph" style="border-color:#fde047"><b>🔗 ' + (c.kind === 'lat' ? 'نقطة ربط توصيلة منزلية' : 'نقطة تفرع (' + c.L.length + ' خطوط)') + '</b><small>' + (AR[c.d] || '') + '</small></div><table class="v3t">' + (c.kind === 'lat' ? tr('التوصيلة', esc(c.P.id || c.P.l.name) + (c.P.dia ? ' · Ø' + c.P.dia : '')) + tr('على الخط', esc(c.M.id || c.M.l.name) + (c.M.dia ? ' · Ø' + c.M.dia : '')) + tr('اتجاه السريان', c.d === 'water' ? 'من الخط للبيت' : c.d === 'storm' ? 'من المصيدة للخط' : 'من البيت للخط') : c.L.map(P => tr('خط', esc(P.id || P.l.name) + (P.dia ? ' · Ø' + P.dia : ''))).join('')) + tr('العمق', Math.max(0, -c.p.y).toFixed(2) + ' م') + '</table>'; }
      else if (S0.kind === 'struct') { const it = S0.it, p = it.f.properties || {}; h = '<div class="v3-ph" style="border-color:' + hex(COL[it.d] || 0xffffff) + '"><b>' + esc(it.l.name) + '</b><small>' + (AR[it.d] || '') + '</small></div><table class="v3t">' + tr('العمق', Math.max(0, -it.y0).toFixed(2) + ' م'); h += '</table>' + editTable(p, roL(it.l)); }
      else if (S0.kind === 'clash') { const c = S0.c; h = '<div class="v3-ph" style="border-color:' + hex(c.col) + '"><b>' + (c.r.sev === 'err' ? '⛔ تعارض' : '⚠️ تنبيه') + ' ' + (B.clashes.indexOf(c) + 1) + ' من ' + B.clashes.length + '</b><small>' + (TAG[c.r.code] || '') + '</small></div><p>' + esc(c.r.msg) + '</p><table class="v3t">' + tr('العنصر الأول', esc(c.r.a)) + (c.r.b ? tr('العنصر التاني', esc(c.r.b)) : '') + (c.gap != null ? tr('الفاصل في العرض', gapTxt2(c.gap)) : '') + '</table>'; c.two.forEach(o => { h += '<button class="chip" data-p="' + B.paths.indexOf(o.s.path) + '">' + (AR[o.s.d] || '') + ' ' + esc(o.s.path.id || o.s.path.l.name) + ' — بياناته</button> '; }); }
      else if (S0.kind === 'cross') { const c = S0.c; h = '<div class="v3-ph"><b>✚ تقاطع ' + (B.crossings.indexOf(c) + 1) + ' من ' + B.crossings.length + '</b><small>' + (c.est ? 'فيه عمق تقديري' : 'من مناسيب الداتا') + '</small></div><table class="v3t">' + tr('⬆ فوق', '<i class="v3dot" style="background:' + hex(COL[c.top.s.d]) + '"></i>' + (AR[c.top.s.d] || '') + ' ' + esc(c.top.s.path.id || c.top.s.path.l.name) + '<br><small>عمق القاع ' + (c.gy - (c.top.y - c.top.s.path.r0)).toFixed(2) + ' م</small>') + tr('⬇ تحت', '<i class="v3dot" style="background:' + hex(COL[c.bot.s.d]) + '"></i>' + (AR[c.bot.s.d] || '') + ' ' + esc(c.bot.s.path.id || c.bot.s.path.l.name) + '<br><small>عمق القاع ' + (c.gy - (c.bot.y - c.bot.s.path.r0)).toFixed(2) + ' م</small>') + tr('الفاصل الرأسي الصافي', '<b' + (c.gap < 0.3 ? ' class="bad"' : '') + '>' + gapTxt2(c.gap) + '</b>') + '</table>' + [c.top, c.bot].map(o => '<button class="chip" data-p="' + B.paths.indexOf(o.s.path) + '">' + (AR[o.s.d] || '') + ' — بياناته</button>').join(' '); }
      if (UNDO.length && S0) h = '<div class="v3-act"><button class="chip" data-undo="1">↩ رجّع آخر تعديل</button></div>' + h;
      attBox.innerHTML = h;
      const tgtF = S0 && (S0.kind === 'pipe' ? { f: S0.P.f, l: S0.P.l } : S0.kind === 'struct' ? { f: S0.it.f, l: S0.it.l } : null);
      if (tgtF) { attBox.querySelectorAll('input.v3in').forEach(inp => { const go = () => { const k = inp.dataset.k, p = tgtF.f.properties || (tgtF.f.properties = {}); const old = p[k]; let v = inp.value.trim();
          const numLike = typeof old === 'number' || (old != null && old !== '' && isFinite(+old) && !/^0\d/.test(String(old))); let nv = v === '' ? null : numLike && isFinite(+v.replace(',', '.')) ? +v.replace(',', '.') : v; if (String(nv == null ? '' : nv) === String(old == null ? '' : old)) return;
          editFeat(tgtF, () => { p[k] = nv; }, 'اتعدل ' + k); };
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } else if (e.key === 'Escape') { inp.value = (tgtF.f.properties || {})[inp.dataset.k] == null ? '' : tgtF.f.properties[inp.dataset.k]; inp.blur(); } e.stopPropagation(); });
        inp.addEventListener('keyup', e => e.stopPropagation()); inp.addEventListener('change', go); });
        attBox.querySelectorAll('[data-swapil]').forEach(b => b.onclick = () => editFeat(tgtF, () => swapLevels(tgtF.f), 'اتبدّل منسوب البداية والنهاية'));
        attBox.querySelectorAll('[data-gop]').forEach(b => b.onclick = () => { const q = B.paths[+b.dataset.gop]; if (!q) return; selPath(q); const m = q.pts[Math.floor(q.pts.length / 2)]; flyRT(new T.Vector3(m.x + 14, (q.gys[0] || 0) + 22, m.z + 14), m.clone()); });
        attBox.querySelectorAll('[data-gomh]').forEach(b => b.onclick = () => { const it = B.structs[+b.dataset.gomh]; if (!it) return; R.sel = { kind: 'struct', it, p: new T.Vector3(it.x, it.y1 || 0, it.z) }; renderAtt(); flyRT(new T.Vector3(it.x + 8, (it.y1 || 0) + 10, it.z + 8), new T.Vector3(it.x, it.y1 || 0, it.z)); });
        attBox.querySelectorAll('[data-flip]').forEach(b => b.onclick = () => editFeat(tgtF, () => flipFeat(tgtF.f, b.dataset.flip === 'flow'), b.dataset.flip === 'flow' ? 'اتقلب اتجاه السريان' : 'اتعكس اتجاه الرسم')); }
      { const ub = attBox.querySelector('[data-undo]'); if (ub) ub.onclick = () => { const u = UNDO.pop(); if (!u) return; u.f.properties = u.p; u.f.geometry = u.g; u.f.wgs = u.w; GV.rebuild && GV.rebuild(u.l); GV.onDirty && GV.onDirty(); GV.toast('↩ رجعت آخر تعديل'); reopen(u.f); }; }
      attBox.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { if (b.dataset.a === 'walk') startWalk(S0.P); else { const q = S0.p; flyRT(new T.Vector3(q.x + 6, q.y + 4, q.z + 6), q.clone()); } });
      attBox.querySelectorAll('[data-x]').forEach(b => b.onclick = () => focusCross(B.crossings[+b.dataset.x], true));
      attBox.querySelectorAll('[data-p]').forEach(b => b.onclick = () => selPath(B.paths[+b.dataset.p])); }
    renderAtt();

    /* ----- clocks & camera moves: the film runs on its own clock, so ⏸ freezes it exactly where it is ----- */
    const SKIP = { skip: 1 };
    const anim = (ms, fn) => new Promise((res, rej) => { const a = { t0: R.vt, ms, fn, res, rej }; R.anims.push(a); });
    const fly = (pos, tgt, ms) => { let p0, t0; return anim(ms || 1800, k => { if (!p0) { p0 = cam.position.clone(); t0 = ctl.target.clone(); } const e = ease(k); cam.position.lerpVectors(p0, pos, e); ctl.target.lerpVectors(t0, tgt, e); }); };
    const orbit = (c, rad, h, a0, a1, ms) => anim(ms, k => { const a = a0 + (a1 - a0) * k; cam.position.set(c.x + Math.cos(a) * rad, c.y + h, c.z + Math.sin(a) * rad); ctl.target.copy(c); });
    const waitV = ms => anim(ms, () => { });
    function flyRT(pos, tgt, ms) { const p0 = cam.position.clone(), t0 = ctl.target.clone(), t1 = performance.now(); ms = ms || 1400; return new Promise(res => { R.rt = now => { const k = Math.min(1, (now - t1) / ms), e = ease(k); cam.position.lerpVectors(p0, pos, e); ctl.target.lerpVectors(t0, tgt, e); if (k >= 1) { R.rt = null; res(); } }; }); }
    function groundTo(v, ms) { const a = R.gCur, t1 = performance.now(); ms = ms || 1200; R.gFade = now => { const k = Math.min(1, (now - t1) / ms); R.gCur = a + (v - a) * ease(k); if (k >= 1) R.gFade = null; }; }
    function focusClash(c, manual) { R.ci = B.clashes.indexOf(c); R.sel = { kind: 'clash', c, p: c.pos.clone() }; renderAtt(); groundTo(Math.min(set.ground, 0.2)); const d = 7; const pos = new T.Vector3(c.pos.x + d, c.pos.y + d * 0.5, c.pos.z + d * 0.8); return manual ? flyRT(pos, c.pos.clone()) : fly(pos, c.pos.clone(), 1800); }
    function crossPose(c) { const dir = c.top.s.b.clone().sub(c.top.s.a); dir.y = 0; dir.normalize(); const side = new T.Vector3(-dir.z, 0, dir.x); return { pos: c.p.clone().addScaledVector(dir, -7).addScaledVector(side, 2.5).add(new T.Vector3(0, 1.8, 0)), tgt: c.p.clone() }; }
    function focusCross(c, manual) { R.xi = B.crossings.indexOf(c); R.sel = { kind: 'cross', c, p: c.p.clone() }; renderAtt(); groundTo(Math.min(set.ground, 0.15)); const q = crossPose(c); return manual ? flyRT(q.pos, q.tgt) : fly(q.pos, q.tgt, 1800); }
    function nextClash(dir) { if (!B.clashes.length) return; R.ci = ((R.ci + dir) % B.clashes.length + B.clashes.length) % B.clashes.length; focusClash(B.clashes[R.ci], true); }
    function nextCross(dir) { if (!B.crossings.length) return; R.xi = (((R.xi == null ? -1 : R.xi) + dir) % B.crossings.length + B.crossings.length) % B.crossings.length; focusCross(B.crossings[R.xi], true); }
    /* ----- moving around like in CAD: next manhole, keyboard, double-click ----- */
    const nodePts = (() => { const L = B.structs.filter(x => x.t === 'manhole' || x.t === 'valve' || x.t === 'box').map(x => ({ p: new T.Vector3(x.x, x.y0 + 0.3, x.z), lab: (AR[x.d] || '') + ' — ' + x.l.name, it: x })); if (L.length < 2) B.paths.forEach(P => [P.pts[0], P.pts[P.pts.length - 1]].forEach(q => { if (!L.some(o => o.p.distanceTo(q) < 0.5)) L.push({ p: q.clone(), lab: 'طرف خط ' + (AR[P.d] || ''), P }); })); return L; })();
    function jumpNode(dir) { if (!nodePts.length) return; const f = new T.Vector3(); cam.getWorldDirection(f); f.y = 0; if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize(); f.multiplyScalar(dir); const F0 = ctl.target.clone();
      let best = null, bs = Infinity; nodePts.forEach(o => { const v = o.p.clone().sub(F0); v.y = 0; const d = v.length(); if (d < 1) return; const cos = v.dot(f) / d; if (cos < 0.5) return; const sc = d * (2 - cos); if (sc < bs) { bs = sc; best = o; } });
      if (!best) { GV.toast(dir > 0 ? 'مفيش منهول قدامك في الاتجاه ده — لف الكاميرا' : 'مفيش منهول وراك', 3000); return; }
      const off = cam.position.clone().sub(ctl.target); const len = Math.min(Math.max(off.length(), 5), 12); off.setLength(len); if (cam.position.y < 0) off.y = Math.max(off.y, 0.6); flyRT(best.p.clone().add(off), best.p.clone(), 900);
      if (best.it) { R.sel = { kind: 'struct', it: best.it, p: best.p.clone() }; renderAtt(); } else GV.toast(best.lab, 2000); }
    const keys = new Set(); const onKey = e => { if (/INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || '')) return; const k = e.key.toLowerCase(); if (e.type === 'keydown') { if (k === 'escape' && R.sel) { R.sel = null; renderAtt(); return; } if (k === 'n') { pauseTour(); jumpNode(1); return; } if (k === 'b') { pauseTour(); jumpNode(-1); return; } if (k === ' ' ) { e.preventDefault(); pp.click(); return; } keys.add(k); if (/^(w|a|s|d|q|e|arrowup|arrowdown|arrowleft|arrowright)$/.test(k)) { e.preventDefault(); pauseTour(); } } else keys.delete(k); };
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); R.onKey = onKey;
    function keyMove(dt) { if (!keys.size || !ctl.enabled) return; const f = new T.Vector3(); cam.getWorldDirection(f); f.y = 0; if (f.lengthSq() < 1e-6) return; f.normalize(); const r = new T.Vector3(-f.z, 0, f.x); const sp = (keys.has('shift') ? 12 : 4) * dt; const m = new T.Vector3();
      if (keys.has('w') || keys.has('arrowup')) m.add(f); if (keys.has('s') || keys.has('arrowdown')) m.sub(f); if (keys.has('d') || keys.has('arrowright')) m.add(r); if (keys.has('a') || keys.has('arrowleft')) m.sub(r); if (keys.has('e')) m.y += 1; if (keys.has('q')) m.y -= 1;
      if (m.lengthSq()) { m.normalize().multiplyScalar(sp); cam.position.add(m); ctl.target.add(m); } }
    cv.addEventListener('dblclick', e => { const r = cv.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mouse, cam); let hit = ray.intersectObjects(B.pickables, false)[0]; let pt = hit && hit.point; if (!pt) { const pl0 = new T.Plane(new T.Vector3(0, 1, 0), 1.2); pt = new T.Vector3(); if (!ray.ray.intersectPlane(pl0, pt)) return; } pauseTour(); endWalk(); const off = cam.position.clone().sub(ctl.target); off.setLength(Math.min(Math.max(off.length() * 0.6, 4), 15)); flyRT(pt.clone().add(off), pt.clone(), 800); });
    /* ----- tunnel walk (advances on the film clock) ----- */
    function startWalk(P) { if (P.pts.length < 2) return; R.walk = { P, s: 0 }; ctl.enabled = false; sp.style.display = ''; groundTo(0.12); selPath(P); }
    function endWalk() { R.walk = null; sp.style.display = 'none'; ctl.enabled = true; }

    /* ----- fire hydrants: coverage on the ground (from the fire-coverage analysis) ----- */
    function hasHyd() { try { return !!(GV.fireDetect && GV.fireDetect(layers).hyd.length && B.paths.some(P => P.d === 'water')); } catch (e) { return false; } }
    function fireData() { if (GV.fireLast && GV.fireLast.hyd && GV.fireLast.hyd.some(h => layers.indexOf(h.l) >= 0)) return GV.fireLast; try { return GV.fireAuto ? GV.fireAuto(layers) : null; } catch (e) { GV.toast('تحليل الحنفيات: ' + (e.message || e)); return null; } }
    function fireOverlay(on) { if (R.fireG) { B.S.remove(R.fireG); R.fireG.traverse(o => { o.geometry && o.geometry.dispose(); }); R.fireG = null; } R.firePins = null; R.fireOn = false; if (!on) return null;
      const FR = fireData(); if (!FR) { GV.toast('مفيش حنفيات حريق في الطبقات اللي في العرض'); return null; } R.fire = FR;
      // ground level near any point: from the nearest pipe point
      const PG = []; B.paths.forEach(P => P.pts.forEach((q, i) => { if (i % 2 === 0 || i === P.pts.length - 1) PG.push([q.x, q.z, P.gys[i]]); }));
      const gyAt2 = (x, z) => { let b = null, bd = Infinity; for (let i = 0; i < PG.length; i += 1) { const d = (PG[i][0] - x) ** 2 + (PG[i][1] - z) ** 2; if (d < bd) { bd = d; b = PG[i]; } } return b ? b[2] : 0; };
      const P3 = (x, y, up) => { const q = B.XZ(FR.LL(x, y)); return new T.Vector3(q[0], gyAt2(q[0], q[1]) + (up || 0.25), q[1]); };
      const G = new T.Group(); const S2 = FR.S; const lim0 = S2.R;
      const lineSet = (pos, col, w, op) => { if (!pos.length || !X) return; const g = new X.LineSegmentsGeometry(); g.setPositions(pos); const m = new X.LineMaterial({ color: col, linewidth: w, worldUnits: true, transparent: true, opacity: op, depthTest: false, depthWrite: false }); m.resolution.set(main.clientWidth, main.clientHeight); const o = new X.LineSegments2(g, m); o.renderOrder = 18; o.frustumCulled = false; G.add(o); };
      const pos = { ok: [], weak: [] };
      FR.hyd.forEach(h => { if (h.st === 'bad') return; const arr = pos[h.st]; if (S2.mode === 'circle') { for (let i = 0; i < 48; i++) { const a = i / 48 * 6.283, b = (i + 1) / 48 * 6.283; const u = P3(h.x + Math.cos(a) * lim0, h.y + Math.sin(a) * lim0), v = P3(h.x + Math.cos(b) * lim0, h.y + Math.sin(b) * lim0); arr.push(u.x, u.y, u.z, v.x, v.y, v.z); } return; }
        if (!h.D) return; const lim = lim0 - h.sn.d; FR.segs.forEach(sg => { const da = h.D.dist[sg.a.i], db = h.D.dist[sg.b.i]; if (da > lim && db > lim) return; const ta = da <= lim ? Math.min(1, (lim - da) / sg.L) : 0, tb = db <= lim ? Math.min(1, (lim - db) / sg.L) : 0; const put = (x1, y1, x2, y2) => { const u = P3(x1, y1), v = P3(x2, y2); arr.push(u.x, u.y, u.z, v.x, v.y, v.z); };
          if (ta + tb >= 1) put(sg.a.x, sg.a.y, sg.b.x, sg.b.y); else { if (ta > 0) put(sg.a.x, sg.a.y, sg.a.x + (sg.b.x - sg.a.x) * ta, sg.a.y + (sg.b.y - sg.a.y) * ta); if (tb > 0) put(sg.b.x, sg.b.y, sg.b.x + (sg.a.x - sg.b.x) * tb, sg.b.y + (sg.a.y - sg.b.y) * tb); } }); });
      const wBand = S2.mode === 'circle' ? 3 : Math.max(6, S2.frontMax * 0.7); lineSet(pos.ok, 0x22c55e, wBand, 0.3); lineSet(pos.weak, 0xf59e0b, wBand, 0.34); if (S2.mode === 'circle') { lineSet(pos.ok, 0x22c55e, 1.5, 0.9); }
      // houses: uncovered red, weak orange
      const ptsG = (list, col, sz) => { if (!list.length) return; const a = []; list.forEach(d => { const v = P3(d.x, d.y, 0.6); a.push(v.x, v.y, v.z); }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(a, 3)); const m = new T.PointsMaterial({ color: col, size: sz, sizeAttenuation: false, depthTest: false, transparent: true }); const o = new T.Points(g, m); o.renderOrder = 22; o.frustumCulled = false; G.add(o); };
      ptsG(FR.dem.filter(d => d.st === 'none'), 0xef4444, 7); ptsG(FR.dem.filter(d => d.st === 'weak'), 0xf59e0b, 6);
      // suggested hydrants: cyan posts
      FR.sugg.forEach(sg => { const v = P3(sg.x, sg.y, 0); const m = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 2.2, 14), new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 })); m.position.set(v.x, v.y + 1.1, v.z); G.add(m); });
      B.S.add(G); R.fireG = G; R.fireOn = true;
      const ST = { ok: '#22c55e', weak: '#f59e0b', bad: '#ef4444' };
      R.firePins = FR.hyd.map(h => ({ p: P3(h.x, h.y, 1.2), c: ST[h.st], t: '🧯 ' + h.id + (h.pres != null ? ' · ' + h.pres.toFixed(1) + ' بار' : ''), h })).concat(FR.sugg.map((sg, i) => ({ p: P3(sg.x, sg.y, 2.4), c: '#38bdf8', t: '➕ حنفية مقترحة ' + (i + 1) + ' · ' + sg.n + ' بيت', sg })));
      return FR; }
    // 🔥 + 💧 close-up: a fire near the hydrant, the hose stream reaches it (or falls short) and the flames die down
    const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
    function fxClear() { (R.fxObjs || []).forEach(o => { B.S.remove(o); o.geometry && o.geometry.dispose(); }); R.fxObjs = []; R.fx = []; }
    function particles(n, size, color, blend) { const g = new T.BufferGeometry(); const a = new Float32Array(n * 3).fill(0); const c = new Float32Array(n * 3); g.setAttribute('position', new T.BufferAttribute(a, 3)); g.setAttribute('color', new T.BufferAttribute(c, 3));
      const m = new T.PointsMaterial({ size, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: blend || T.AdditiveBlending, sizeAttenuation: true }); const o = new T.Points(g, m); o.frustumCulled = false; o.renderOrder = 30; B.S.add(o); (R.fxObjs = R.fxObjs || []).push(o); return o; }
    // nozzle → fire target; reach from the hydrant's pressure; returns a state object the chapter watches
    function fireScene(nozzle, target, presBar, good, kFlow) { kFlow = kFlow == null ? 1 : kFlow; fxClear(); R.fx = []; const st = { fire: 1, spraying: false, reach: 0, hit: false };
      const dir = target.clone().sub(nozzle); dir.y = 0; const dist = dir.length(); dir.normalize();
      // stream: exit speed from the pressure (v = √(2gh), losses ~35%) at 25°, reach = v²·sin2θ/g
      const h = Math.max(0, (presBar || 0) * 10.2 * 0.65); const v0 = Math.sqrt(2 * 9.81 * h) * (good ? 1 : Math.max(0.3, Math.min(0.8, kFlow))); /* a small main can't feed the hydrant: less water, weaker jet */ st.reach = v0 * v0 / 9.81; // aim the jet so it lands on the fire (launched from the nozzle height); too weak → the best it can do (45°)
      const h0 = nozzle.y - target.y, Dt = dist; const yAt = t2 => v0 > 0 ? h0 + Dt * Math.tan(t2) - 9.81 * Dt * Dt / (2 * v0 * v0 * Math.cos(t2) ** 2) : -1; let th = Math.PI / 4;
      if (yAt(Math.PI / 4) >= 0) { let lo = -0.5, hi = Math.PI / 4; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (yAt(m) < 0) lo = m; else hi = m; } th = (lo + hi) / 2; }
      const NF = 700, fire = particles(NF, 1.1, 0xffffff); const fp = fire.geometry.attributes.position.array, fc = fire.geometry.attributes.color.array; const fl = [];
      for (let i = 0; i < NF; i++) fl.push({ life: Math.random(), x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
      const NS = 320, smoke = particles(NS, 2.6, 0xffffff, T.NormalBlending); const sp = smoke.geometry.attributes.position.array, sc = smoke.geometry.attributes.color.array; const sm = []; for (let i = 0; i < NS; i++) sm.push({ life: Math.random(), x: 0, y: -999, z: 0 });
      const NW = 2600, water = particles(NW, 0.36, 0xffffff); const wp = water.geometry.attributes.position.array, wc = water.geometry.attributes.color.array; const wa = []; for (let i = 0; i < NW; i++) wa.push({ on: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, t: 0 });
      const splash = particles(300, 0.6, 0xffffff); const pp = splash.geometry.attributes.position.array, pc = splash.geometry.attributes.color.array; const spl = []; for (let i = 0; i < 300; i++) spl.push({ t: 9, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0 });
      const side = new T.Vector3(-dir.z, 0, dir.x); let wi = 0, si = 0;
      R.fx.push(dt => {
        // flames: born around the fire base, rise, shrink, colour yellow → orange → dark red
        const I = st.fire; for (let i = 0; i < NF; i++) { const p = fl[i]; p.life += dt * (1.6 + Math.random()); if (p.life >= 1) { p.life = Math.random() * 0.2; const r = Math.random() * 2.2 * Math.max(0.15, I); const a = Math.random() * 6.283; p.x = target.x + Math.cos(a) * r; p.z = target.z + Math.sin(a) * r; p.y = target.y; p.vx = (Math.random() - 0.5) * 0.6; p.vz = (Math.random() - 0.5) * 0.6; p.vy = (2.5 + Math.random() * 2.5) * (0.4 + 0.6 * I); }
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const k = p.life; const on = I > 0.02 && Math.random() < 0.15 + 0.85 * I; fp[i * 3] = p.x; fp[i * 3 + 1] = on ? p.y : -999; fp[i * 3 + 2] = p.z; fc[i * 3] = 1; fc[i * 3 + 1] = Math.max(0, 0.85 - k * 0.9); fc[i * 3 + 2] = Math.max(0, 0.25 - k * 0.6); }
        fire.geometry.attributes.position.needsUpdate = true; fire.geometry.attributes.color.needsUpdate = true;
        // smoke: thicker as the fire is being put out (steam), fades after
        const smk = st.spraying ? 0.9 : 0.35 * I; for (let i = 0; i < NS; i++) { const p = sm[i]; p.life += dt * 0.35; if (p.life >= 1) { p.life = 0; if (Math.random() < smk) { p.x = target.x + (Math.random() - 0.5) * 2; p.z = target.z + (Math.random() - 0.5) * 2; p.y = target.y + 1.5; } else p.y = -999; } p.y += dt * 1.6; p.x += dt * 0.5; const gcol = st.spraying ? 0.85 : 0.35; sp[i * 3] = p.x; sp[i * 3 + 1] = p.y; sp[i * 3 + 2] = p.z; sc[i * 3] = sc[i * 3 + 1] = sc[i * 3 + 2] = gcol * (1 - p.life) * 0.55; }
        smoke.geometry.attributes.position.needsUpdate = true; smoke.geometry.attributes.color.needsUpdate = true;
        // water: a jet from the nozzle, gravity bends it down; drops that land near the fire cool it
        if (st.spraying) { const rate = Math.round(1500 * (good ? 1 : Math.max(0.35, kFlow)) * dt); /* drops per second; the pool holds ~1.7 s of flight */ for (let k = 0; k < rate; k++) { const p = wa[wi]; wi = (wi + 1) % NW; const spread = 0.045; const dx = dir.x + side.x * (Math.random() - 0.5) * spread * 2, dz = dir.z + side.z * (Math.random() - 0.5) * spread * 2; const vv = v0 * (0.985 + Math.random() * 0.03); p.on = true; p.vx = dx * vv * Math.cos(th); p.vz = dz * vv * Math.cos(th); p.vy = vv * Math.sin(th) * (0.99 + Math.random() * 0.02); p.t = Math.random() * dt; } } // exact ballistic path (no step error at low frame rates); spawn spread inside the frame
        for (let i = 0; i < NW; i++) { const p = wa[i]; if (!p.on) { wp[i * 3 + 1] = -999; continue; } p.t += dt; p.x = nozzle.x + p.vx * p.t; p.z = nozzle.z + p.vz * p.t; p.y = nozzle.y + p.vy * p.t - 4.905 * p.t * p.t;
          if (p.y <= target.y) { p.on = false; const dd = Math.hypot(p.x - target.x, p.z - target.z); if (dd < 2.6) { st.hit = true; st.fire = Math.max(0, st.fire - 0.00012); } const q = spl[si]; si = (si + 1) % spl.length; q.t = 0; q.x = p.x; q.y = target.y + 0.05; q.z = p.z; q.vx = (Math.random() - 0.5) * 2; q.vz = (Math.random() - 0.5) * 2; q.vy = 1 + Math.random() * 1.5; }
          wp[i * 3] = p.x; wp[i * 3 + 1] = p.y; wp[i * 3 + 2] = p.z; wc[i * 3] = 0.55; wc[i * 3 + 1] = 0.85; wc[i * 3 + 2] = 1; }
        water.geometry.attributes.position.needsUpdate = true; water.geometry.attributes.color.needsUpdate = true;
        for (let i = 0; i < spl.length; i++) { const q = spl[i]; q.t += dt; if (q.t > 0.6) { pp[i * 3 + 1] = -999; continue; } q.vy -= 9.81 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; pp[i * 3] = q.x; pp[i * 3 + 1] = Math.max(target.y, q.y); pp[i * 3 + 2] = q.z; const f = 1 - q.t / 0.6; pc[i * 3] = 0.6 * f; pc[i * 3 + 1] = 0.85 * f; pc[i * 3 + 2] = f; }
        splash.geometry.attributes.position.needsUpdate = true; splash.geometry.attributes.color.needsUpdate = true; });
      st.dist = dist; st.th = th; st.v0 = v0; R._fst = st; return st; }
    async function fireDemo(FR, h, pn) { // pn.p = hydrant top (3D)
      const base = pn.p.clone(); base.y -= 1.2; const sm0 = FR.dem.filter(d => d.st !== 'none' && d.by.some(b => b[0] === h)).sort((a, b) => Math.abs(a.by[0][1] - 35) - Math.abs(b.by[0][1] - 35))[0];
      let tgt; if (sm0) { const q = B.XZ(FR.LL(sm0.x, sm0.y)); tgt = new T.Vector3(q[0], base.y, q[1]); } else tgt = base.clone().add(new T.Vector3(14, 0, 6));
      const d0 = tgt.clone().sub(base); d0.y = 0; const L0 = d0.length(); const dist = Math.min(Math.max(L0, 10), 22); d0.normalize(); tgt = base.clone().add(d0.clone().multiplyScalar(dist)); tgt.y = base.y;
      const nozzle = base.clone().add(d0.clone().multiplyScalar(1.2)); nozzle.y = base.y + 1.1; const good = h.st === 'ok';
      const kF = good ? 1 : h.dia != null && h.dia < FR.S.minD ? Math.pow(h.dia / FR.S.minD, 2) : h.pres != null ? Math.max(0.3, h.pres / FR.S.pmin * 0.6) : 0.5; const st = fireScene(nozzle, tgt, h.pres != null ? h.pres : (good ? 3 : 0.8), good, kF);
      const side = new T.Vector3(-d0.z, 0, d0.x); const camP = base.clone().add(d0.clone().multiplyScalar(dist * 0.45)).add(side.multiplyScalar(dist * 0.9)); camP.y = base.y + Math.max(5, dist * 0.45); const look = base.clone().lerp(tgt, 0.5); look.y = base.y + 1.5;
      groundTo(0.95, 800); R.cap = '🔥 حريق على بعد ' + Math.round(dist) + ' م من الحنفية ' + h.id; await fly(camP, look, 2400); await waitV(1800);
      st.spraying = true; R.cap = '💧 فتحنا الحنفية ' + h.id + ': ' + (good ? (h.pres != null ? 'ضغطها وقت الحريق ' + h.pres.toFixed(1) + ' بار · ' : '') : (h.dia != null && h.dia < FR.S.minD ? 'الخط ' + h.dia + ' مم مش قادر يغذيها بتصرف الحريق كله · ' : 'الضغط قليل · ')) + 'المية بتوصل لحد ~' + Math.round(st.reach) + ' م والحريق على ' + Math.round(dist) + ' م';
      const t0 = R.vt; while (R.vt - t0 < 9000 && st.fire > 0.02) await waitV(250);
      if (st.fire <= 0.05) { st.fire = 0; R.cap = good ? '✅ الحريق اتطفى — الحنفية ' + h.id + ' شغالة كويس ومغطية المكان ده' : '⚠️ الحريق اتطفى بالعافية وفي وقت أطول — الحنفية ' + h.id + ' ضعيفة'; await waitV(2600); }
      else { R.cap = '⚠️ المية مش كفاية توصل للحريق' + (st.reach < st.dist ? ' (بتوصل ' + Math.round(st.reach) + ' م والحريق على ' + Math.round(st.dist) + ' م)' : '') + ' — ' + (h.iss[0] || 'الحنفية ضعيفة'); await waitV(3200); }
      st.spraying = false; await waitV(1200); fxClear(); }
    const fireSummary = FR => { const n = FR.dem.length || 1, W = { houses: 'بيت', plots: 'قطعة', street: 'نقطة' }[FR.demKind]; const ok = FR.hyd.filter(h => h.st === 'ok').length; return { pc: Math.round(100 * FR.cnt.ok / n), W, ok, txt: FR.hyd.length + ' حنفية (' + ok + ' شغالة) · ' + Math.round(100 * FR.cnt.ok / n) + '% من ال' + (W === 'بيت' ? 'بيوت' : 'منطقة') + ' متغطي' + (FR.cnt.none ? ' · ' + FR.cnt.none + ' ' + W + ' من غير حنفية' : '') }; };

    /* ----- the film: chapters built from the data ----- */
    function chapters() {
      const nets = Object.keys(B.lenBy).filter(d => AR[d]); const P0 = B.paths.slice().sort((a, b) => b.L - a.L)[0];
      const xs = B.crossings.slice().sort((a, b) => a.gap - b.gap).slice(0, 8); const cls = B.clashes.filter(c => !/^(WUNDER|VGAP|XNOLV|XCABLE|XOK)$/.test(c.r.code)).sort((a, b) => (a.r.sev === 'err' ? 0 : 1) - (b.r.sev === 'err' ? 0 : 1)).slice(0, 6);
      const L = [
        { t: 'مكان المشروع', run: async () => { R.sel = null; renderAtt(); R.gCur = 1; cam.position.set(C0.x, sz * 3 + 250, C0.z + sz * 0.6 + 60); ctl.target.set(C0.x, 0, C0.z);
            R.tcard = { a: R.title, b: (R.place && set.place ? '📍 ' + R.place + ' · ' : '') + 'الخريطة: ' + (GV.baseName ? GV.baseName() : ''), t: performance.now() }; await fly(new T.Vector3(C0.x, sz * 1.1 + 60, C0.z + sz * 0.9 + 30), new T.Vector3(C0.x, 0, C0.z), 6000); R.tcard = null; } },
        ...(TR ? [
          { t: 'اتجاه السريان', run: async () => { R.sel = null; renderAtt(); groundTo(set.ground, 800); const s0 = TR.pts[0], e0 = TR.pts[TR.pts.length - 1]; const mid = s0.clone().add(e0).multiplyScalar(0.5); const span2 = Math.max(80, s0.distanceTo(e0), sz * 0.7);
              R.pinsOn = true; R.trunkGrow = 0; R.cap = 'من فوق: النقط المنورة بتجري في اتجاه السريان — الميه بتبدأ من 🟢 وبتنتهي عند 🏁 · ' + (R.trunkKind === 'water' ? 'التوصيلات المنزلية: من الخط للبيت' : B.paths.some(P => P.lat && P.d === 'storm') && !B.paths.some(P => P.lat && P.d === 'sewer') ? 'توصيلات المصايد: من المصيدة للخط' : 'التوصيلات المنزلية: من البيت للخط');
              await fly(new T.Vector3(mid.x, span2 * 0.9 + 40, mid.z + span2 * 0.55), new T.Vector3(mid.x, 0, mid.z), 3500);
              R.cap = '🟢 البداية: ' + TRI.startTxt; await anim(5000, k => { R.trunkGrow = k * 0.5; });
              R.cap = 'الخط الرئيسي (' + Math.round(TR.L3) + ' م · ' + TR.segs.length + ' خط) — ' + (R.trunkKind === 'water' ? 'الميه ماشية فيه بالضغط من نقطة التغذية' : 'الميه ماشية عليه لتحت بالجاذبية'); await anim(5000, k => { R.trunkGrow = 0.5 + k * 0.5; });
              R.cap = '🏁 النهاية: ' + TRI.endTxt; await waitV(3500); } },
          { t: 'النزول عند البداية', run: async () => { const a = TR.pts[0]; const q = TR.pts[Math.min(3, TR.pts.length - 1)]; const dir = q.clone().sub(a); dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0); dir.normalize();
              R.cap = R.trunkKind === 'water' ? '🚰 هنا نقطة التغذية — هننزل تحت الأرض عندها' : '🟢 ده أول الشبكة — هننزل تحت الأرض عند النقطة دي'; await fly(a.clone().addScaledVector(dir, -14).setY(25), new T.Vector3(a.x, 0, a.z), 3000);
              groundTo(0.12, 2000); R.cap = '⬇ بننزل: ' + TRI.startTxt; await fly(a.clone().addScaledVector(dir, -7).add(new T.Vector3(0, 1.2, 0)), a.clone(), 3500); await waitV(1500); } },
          { t: 'المشي مع السريان', run: async () => { startWalk(TR); R.walk.speed = Math.max(3, TR.L3 / 45); while (R.walk && R.walk.s < TR.L3 - 0.3) await waitV(200); endWalk(); } },
          { t: R.trunkKind === 'water' ? 'آخر الشبكة' : 'أوطى نقطة', run: async () => { const e = TR.pts[TR.pts.length - 1]; R.cap = '🏁 وصلنا لآخر الشبكة — ' + TRI.endTxt; await fly(e.clone().add(new T.Vector3(5, 1.5, 5)), e.clone(), 2000); await waitV(2500);
              groundTo(set.ground, 2500); R.cap = R.trunkKind === 'water' ? '⬆ بنطلع لفوق: هنا آخر الخط الرئيسي — من هنا الميه بتتوزع على التوصيلات' : '⬆ بنطلع لفوق: النقطة دي هي أوطى نقطة في الشبكة'; await fly(new T.Vector3(e.x + 25, 45, e.z + 25), new T.Vector3(e.x, 0, e.z), 4000);
              R.tcard = { a: '🏁 هنا الشبكة بتنتهي', b: TRI.endTxt + '  ·  اتحركنا ' + Math.round(TR.L3) + ' م من البداية', t: performance.now() }; await waitV(4500); R.tcard = null; } }
        ] : []),
        { t: 'الشبكات الموجودة', run: async () => { for (const d of nets) { R.cap = '● ' + depthLine(d); await (nets.indexOf(d) === 0 ? orbit(new T.Vector3(C0.x, 0, C0.z), sz * 0.85 + 20, sz * 0.5 + 12, Math.PI * 0.5, Math.PI * 0.5 + 0.9 / nets.length, 4200) : orbit(new T.Vector3(C0.x, 0, C0.z), sz * 0.85 + 20, sz * 0.5 + 12, Math.PI * 0.5 + 0.9 * nets.indexOf(d) / nets.length, Math.PI * 0.5 + 0.9 * (nets.indexOf(d) + 1) / nets.length, 4200)); } } },
        { t: 'تحت الأرض — القطاع', run: async () => { groundTo(0.12, 2000); R.cap = 'تحت الأرض: الخط الأصفر هو القطاع — شوف لوحة القطاع على الجنب: كل شبكة على عمقها ومين فوق مين'; if (!P0) return; const a = P0.pts[0], b = P0.pts[P0.pts.length - 1]; const dir = b.clone().sub(a); dir.y = 0; dir.normalize(); const side = new T.Vector3(-dir.z, 0, dir.x);
            await fly(a.clone().addScaledVector(dir, -8).addScaledVector(side, 3).setY(0.5), a.clone().setY(a.y), 3000); const n = 6; for (let i = 1; i <= n; i++) { const q = B.at(P0, P0.L3 * i / n); await fly(q.clone().addScaledVector(dir, -8).addScaledVector(side, 3).setY(0.5), q.clone(), 2600); } } },
        { t: 'التقاطعات', skip: !xs.length, run: async () => { for (const c of xs) { R.cap = (AR[c.top.s.d] || '') + ' ' + (c.top.s.path.id || '') + ' فوق ' + (AR[c.bot.s.d] || '') + ' ' + (c.bot.s.path.id || '') + ' — الفاصل ' + gapTxt2(c.gap) + (c.gap < 0.3 ? ' ⛔' : '') + (c.est ? ' (فيه عمق تقديري)' : ''); await focusCross(c); const q = crossPose(c); const a0 = Math.atan2(q.pos.z - c.p.z, q.pos.x - c.p.x), rad = Math.hypot(q.pos.x - c.p.x, q.pos.z - c.p.z); await orbit(c.p, rad, q.pos.y - c.p.y, a0, a0 + 0.5, 3500); } } },
        { t: 'التعارضات', skip: !cls.length, run: async () => { for (const c of cls) { R.cap = (c.r.sev === 'err' ? '⛔ ' : '⚠️ ') + c.r.msg; await focusClash(c); const a0 = Math.atan2(cam.position.z - c.pos.z, cam.position.x - c.pos.x), rad = Math.hypot(cam.position.x - c.pos.x, cam.position.z - c.pos.z); await orbit(c.pos, rad, cam.position.y - c.pos.y, a0, a0 + 0.6, 4200); } } },
        { t: 'نفق جنب ' + (P0 ? (AR[P0.d] || '') : 'الخط'), skip: !P0, run: async () => { R.cap = 'نفق جنب ' + (AR[P0.d] || '') + ' ' + (P0.id || P0.l.name) + (P0.v != null ? ' — السرعة ' + P0.v.toFixed(2) + ' م/ث' : ''); startWalk(P0); R.walk.speed = Math.max(3, P0.L3 / 10); while (R.walk && R.walk.s < P0.L3 - 0.3) await waitV(200); endWalk(); } },
        { t: '🧯 حنفيات الحريق', skip: !hasHyd(), run: async () => { R.sel = null; renderAtt(); R.cap = 'بنحسب تغطية حنفيات الحريق…'; await waitV(50); const FR = fireOverlay(true); fB2 && fB2.classList.toggle('on', !!FR); if (!FR) return; const sm = fireSummary(FR); const S2 = FR.S; const W = sm.W, Wp = W === 'بيت' ? 'البيوت' : W === 'قطعة' ? 'القطع' : 'النقط';
            const readMs = t => Math.max(3200, String(t).length * 60); const say = async (t, extra) => { R.cap = t; await waitV(readMs(t) + (extra || 0)); };
            const slide = async (a, rows, step) => { R.cap = ''; R.tcard = { a, rows, t: performance.now(), step: step || 1500, force: true }; await waitV(900 + rows.length * (step || 1500) + rows.reduce((x, r) => x + r.length, 0) * 35 + 1500); R.tcard = null; await waitV(400); };
            const hOk = FR.hyd.filter(h => h.st === 'ok'), hW = FR.hyd.filter(h => h.st === 'weak'), hB = FR.hyd.filter(h => h.st === 'bad'); const crit = FR.hyd.filter(h => (h.only || 0) >= 10); const n = FR.dem.length || 1; const pct = v => Math.round(100 * v / n) + '%';
            const after = FR.coverAfter != null ? Math.round(100 * (FR.cnt.ok + FR.coverAfter) / n) : null;
            // 1. why hydrants matter
            await slide('🧯 حنفيات الحريق — ليه بنفحصها؟', ['حنفية الحريق نقطة على شبكة المياه، الدفاع المدني بيركّب فيها الخرطوم وقت الحريق.', 'عشان تنفع لازم 3 حاجات مع بعض: تكون قريبة من ' + Wp + '، وعلى خط مياه كبير كفاية، والضغط فيها يفضل كويس وهي بتسحب مية كتير.', 'هنمشي على الحاجات دي واحدة واحدة على المشروع ده، ونشوف في الآخر التوزيع منطقي ولا لأ.']);
            // 2. the criteria and why
            await slide('📏 المعايير اللي بنقيس بيها', ['مدى الخرطوم ' + S2.R + ' م ' + (S2.mode === 'circle' ? 'في دايرة حوالين الحنفية' : 'ماشي على الشارع — لأن الخرطوم بيتسحب في الشارع ومبيعديش من فوق البيوت') + '.', 'أقل قطر للخط اللي عليه الحنفية ' + S2.minD + ' مم — الخط الأصغر مبيقدرش يدي تصرف الحريق.', 'تصرف الحريق ' + S2.fireQ + ' لتر/ث (حوالي ' + Math.round(S2.fireQ * 60) + ' لتر في الدقيقة) — ده اللي الحنفية بتسحبه وهي شغالة.', 'أقل ضغط متبقي ' + S2.pmin + ' بار وهي بتسحب التصرف ده — أقل من كده المية مش هتطلع بقوة كفاية. الضغط اتحسب بالحل الهيدروليكي للشبكة كلها.']);
            // 3. the map
            groundTo(0.9, 1500); await fly(new T.Vector3(C0.x + sz * 0.15, sz * 1.3 + 60, C0.z + sz * 0.55), new T.Vector3(C0.x, 0, C0.z), 2600);
            await say('🗺 ده المشروع من فوق: الشرايط الخضرا هي الشوارع اللي الخرطوم يوصلها من حنفية شغالة كويس');
            await say('🟠 البرتقاني: شوارع بتوصلها حنفية ضعيفة بس · 🔴 النقط الحمرا: ' + Wp + ' اللي مفيش حنفية توصلها · 🔵 العمدان الزرقا: أماكن مقترحة لحنفيات جديدة');
            await orbit(new T.Vector3(C0.x, 0, C0.z), sz * 0.9 + 40, sz * 0.75 + 40, Math.PI * 0.35, Math.PI * 0.75, 6500);
            // 4. the numbers
            await slide('📊 الأرقام', [FR.hyd.length + ' حنفية في المشروع: ' + hOk.length + ' شغالة كويس' + (hW.length ? '، ' + hW.length + ' ضعيفة' : '') + (hB.length ? '، ' + hB.length + ' مش شغالة' : '') + '.', 'التغطية: ' + pct(FR.cnt.ok) + ' من ' + Wp + ' (' + FR.cnt.ok + ' ' + W + ') عليها حنفية شغالة في المدى' + (FR.cnt.weak ? '، و' + pct(FR.cnt.weak) + ' عليها حنفية ضعيفة بس' : '') + '.', FR.cnt.none ? FR.cnt.none + ' ' + W + ' (' + pct(FR.cnt.none) + ') مفيش أي حنفية توصلهم — دول أخطر حاجة في الفحص.' : 'مفيش ' + W + ' من غير حنفية.', crit.length ? crit.length + ' حنفية هي الوحيدة اللي مغطية 10 ' + W + ' أو أكتر — لو واحدة منهم عطلت المنطقة تبقى من غير حماية.' : 'مفيش منطقة معتمدة على حنفية واحدة بس.'].concat(FR.spacing.length ? [FR.spacing.length + ' مرة فيه حنفيتين قريبين من بعض أقل من ' + S2.minSp + ' م — تكرار ممكن ننقل واحدة منهم لمكان محتاجها.'] : []), 1700);
            // 5. a good hydrant, close up: water out, fire out
            const good = hOk.slice().sort((a, b) => (b.cover || 0) - (a.cover || 0))[0];
            if (good) { const pn = R.firePins.find(q => q.h === good); await fly(pn.p.clone().add(new T.Vector3(9, 6, 9)), pn.p.clone(), 2200);
              await say('🔎 دي الحنفية ' + good.id + ': على خط قطره ' + (good.dia ? good.dia + ' مم' : 'غير معروف') + ' وبتغطي ' + (good.cover || 0) + ' ' + W + (good.pres != null ? ' — ضغطها وهي بتسحب ' + S2.fireQ + ' لتر/ث بيبقى ' + good.pres.toFixed(1) + ' بار' : ''));
              await fireDemo(FR, good, pn);
              await say('💡 ليه نجحت؟ ' + (good.pres != null ? 'الضغط ' + good.pres.toFixed(1) + ' بار أكبر من ' + S2.pmin + ' المطلوب، ' : '') + 'والخط ' + (good.dia || '') + ' مم كفاية يدي التصرف، فالمية وصلت للحريق وطفته'); }
            // 6. a weak one, same test
            const weak = hW[0] || hB[0]; if (weak) { const pn = R.firePins.find(q => q.h === weak); await fly(pn.p.clone().add(new T.Vector3(9, 6, 9)), pn.p.clone(), 2200);
              await say('⚠️ دلوقتي نفس التجربة عند الحنفية ' + weak.id + ': ' + weak.iss.join(' · '));
              await fireDemo(FR, weak, pn);
              await say('💡 الحل: ' + (weak.dia != null && weak.dia < S2.minD ? 'نوصّل الحنفية بخط ' + S2.minD + ' مم أو أكبر، أو نكبّر الخط اللي هي عليه' : 'نراجع ضغط الشبكة عند الحنفية دي (مصدر التغذية / أقطار الخطوط اللي قبلها)')); }
            // 7. the rest of the problem hydrants
            for (const h of hW.concat(hB).filter(x => x !== weak).slice(0, 3)) { const pn = R.firePins.find(q => q.h === h); await fly(pn.p.clone().add(new T.Vector3(45, 60, 45)), pn.p.clone(), 2200); await say((h.st === 'bad' ? '⛔ ' : '⚠️ ') + 'الحنفية ' + h.id + ': ' + h.iss.join(' · ')); }
            // 8. hydrants nothing else backs up
            for (const h of crit.slice(0, 2)) { const pn = R.firePins.find(q => q.h === h); await fly(pn.p.clone().add(new T.Vector3(50, 65, 50)), pn.p.clone(), 2200); await say('🎯 الحنفية ' + h.id + ' هي الوحيدة اللي مغطية ' + h.only + ' ' + W + ' هنا — لازم تفضل شغالة دايمًا، ويستحسن حنفية تانية تساندها'); }
            // 9. where new hydrants should go
            const sg3 = FR.sugg.slice(0, 4); for (let i = 0; i < sg3.length; i++) { const pn = R.firePins.find(q => q.sg === sg3[i]); await fly(pn.p.clone().add(new T.Vector3(55, 75, 55)), pn.p.clone(), 2200); await say('➕ حنفية مقترحة ' + (i + 1) + ': المنطقة دي مفيهاش حنفية في المدى. حنفية هنا على الخط ' + (sg3[i].dia ? sg3[i].dia + ' مم' : '') + ' هتغطي ' + sg3[i].n + ' ' + W + ' — اخترنا المكان اللي بيغطي أكبر عدد ممكن'); }
            // 10. verdict + what to do
            await fly(new T.Vector3(C0.x, sz * 1.5 + 70, C0.z + sz * 0.35), new T.Vector3(C0.x, 0, C0.z), 2400);
            const verdict = sm.pc >= 95 && !hB.length ? '✅ التوزيع منطقي: تقريبًا كل ' + Wp + ' عليها حنفية شغالة في المدى.' : sm.pc >= 80 ? '⚠️ التوزيع مقبول، بس فيه فجوات أو حنفيات ضعيفة محتاجة معالجة.' : '⛔ التوزيع فيه مشكلة: جزء كبير من ' + Wp + ' من غير تغطية حنفية شغالة.';
            const recs = [verdict, 'التغطية دلوقتي ' + sm.pc + '%' + (FR.sugg.length && after != null ? ' — ولو اتضافت ' + FR.sugg.length + ' حنفية في الأماكن الزرقا توصل ' + after + '%.' : '.')];
            if (hW.length || hB.length) recs.push('نعالج ' + (hW.length + hB.length) + ' حنفية ضعيفة/مش شغالة: خط أكبر أو مراجعة الضغط.'); if (FR.spacing.length) recs.push('نراجع الحنفيات المكررة (' + FR.spacing.length + ') — ممكن ننقل واحدة لمكان فاضي بدل ما نضيف جديدة.'); if (crit.length) recs.push('نهتم بصيانة الحنفيات اللي لوحدها مغطية مناطق (' + crit.length + ').');
            recs.push('المعايير (المدى، القطر، التصرف، الضغط) بتتعدل من أداة الحريق حسب اشتراطات الدفاع المدني للمشروع.');
            await slide('📋 الخلاصة والتوصيات', recs, 1600); } },
        { t: 'الملخص', run: async () => { R.cap = ''; R.sel = null; renderAtt(); groundTo(0.5, 2500); await fly(new T.Vector3(C0.x + sz * 0.7, sz * 0.7 + 25, C0.z + sz * 0.9), new T.Vector3(C0.x, -1, C0.z), 3500);
            R.tcard = { a: 'الملخص', b: nets.map(depthLine).join('  ·  ') + '  ·  ✚ ' + B.crossings.length + ' تقاطع  ·  ⛔ ' + B.counts.err + ' تعارض  ·  ⚠️ ' + B.counts.warn + ' تنبيه', t: performance.now() }; await waitV(6000); R.tcard = null; } }
      ]; return L.filter(c => !c.skip); }
    async function startTour(i) { endWalk(); help.style.display = 'none'; pan.style.display = 'none'; const my = R.tour = { i, alive: true, jump: null }; R.paused = false; ctl.enabled = false; if (recC.checked) startRec(); updPlay();
      while (my.alive && my.i < CH.length) { const c = CH[my.i]; updPlay(); R.chTitle = (my.i + 1) + '/' + CH.length + ' · ' + c.t; R.chT = performance.now(); R.cap = '';
        try { await c.run(); } catch (e) { if (e !== SKIP) { console.error(e); break; } }
        if (!my.alive) return; if (my.jump != null) { my.i = my.jump; my.jump = null; continue; } my.i++; }
      if (R.tour === my) { R.tour = null; R.chTitle = ''; R.cap = ''; ctl.enabled = true; updPlay(); if (R.rec && recC.checked) stopRec(); } }
    function gotoCh(i) { if (!R.tour) return startTour(i); R.tour.jump = i; R.paused = false; R.rt = null; ctl.enabled = false; endWalk(); R.tcard = null; const as = R.anims; R.anims = []; as.forEach(a => a.rej(SKIP)); updPlay(); }
    function pauseTour() { if (!R.tour || R.paused) return; R.paused = true; R.pose = { pos: cam.position.clone(), tgt: ctl.target.clone() }; ctl.enabled = true; updPlay(); }
    function resume() { if (!R.paused) return; const q = R.pose; ctl.enabled = false; flyRT(q.pos, q.tgt, 700).then(() => { R.paused = false; updPlay(); }); }

    /* ----- recording (3D + HUD + map + section composed) ----- */
    function startRec() { if (R.rec) return; const rc = document.createElement('canvas'); if (set.recLayout === 'app') { const W0 = 1920, colW0 = Math.round(W0 * 0.245), w30 = W0 - colW0 - 42; let H0 = Math.round(w30 * cv.height / cv.width + 28); H0 = Math.max(720, Math.min(1400, H0)); rc.width = W0; rc.height = H0 - H0 % 2; } else { const w = cv.width, h = cv.height; rc.width = w - w % 2; rc.height = h - h % 2; } const rx = rc.getContext('2d'); const st = rc.captureStream(60);
      const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']; const mt = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)); if (!mt) return GV.showMsg('المتصفح ده مش بيدعم تسجيل الفيديو');
      const mr = new MediaRecorder(st, { mimeType: mt, videoBitsPerSecond: 16e6 }); const chunks = []; mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = async () => { const blob = new Blob(chunks, { type: mt }); const ext = /mp4/.test(mt) ? 'mp4' : 'webm'; await GV.saveFile((R && R.title || 'عرض ثلاثي') + '_' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.' + ext, new Uint8Array(await blob.arrayBuffer())); GV.toast('✅ اتحفظ الفيديو (' + ext + ')', 5000); };
      R.rec = { mr, rc, rx, t: performance.now() }; mr.start(500); rb.classList.add('rec'); rb.querySelector('small').textContent = 'وقّف'; }
    // the video frame: like the app (map + section column beside the 3D view), or the 3D view filling the frame (with or without small insets)
    function composeRec(now) { const rx = R.rec.rx, W = rx.canvas.width, H = rx.canvas.height;
      if (set.recLayout !== 'app') { rx.drawImage(cv, 0, 0, W, H); hud(rx, W, H, now, true); return; }
      const s = W / 1920, pad = 14 * s, colW = Math.round(W * 0.245), x3 = colW + pad * 2, w3 = W - x3 - pad, h3 = H - pad * 2;
      rx.fillStyle = '#071019'; rx.fillRect(0, 0, W, H);
      // 3D view (cover-fit) + its overlays, clipped to its box
      rx.save(); rr(rx, x3, pad, w3, h3, 14 * s); rx.clip(); const sc = Math.min(w3 / cv.width, h3 / cv.height), dw = cv.width * sc, dh = cv.height * sc, ox = x3 + (w3 - dw) / 2, oy = pad + (h3 - dh) / 2; rx.drawImage(cv, ox, oy, dw, dh);
      rx.translate(ox, oy); R._composing = true; hud(rx, dw, dh, now, true); R._composing = false; rx.restore();
      rx.strokeStyle = 'rgba(103,232,249,.25)'; rx.lineWidth = 1.5 * s; rr(rx, x3, pad, w3, h3, 14 * s); rx.stroke();
      // side column: the same two panels as in the app
      const card = (y, hh, t, sub, src) => { rx.fillStyle = 'rgba(10,26,38,.96)'; rr(rx, pad, y, colW, hh, 14 * s); rx.fill(); rx.strokeStyle = 'rgba(103,232,249,.22)'; rx.stroke(); rx.fillStyle = '#22d3ee'; rx.fillRect(pad + colW - 4 * s, y + 14 * s, 3 * s, 40 * s);
        rx.direction = 'rtl'; rx.textAlign = 'right'; rx.textBaseline = 'middle'; rx.fillStyle = '#fff'; rx.font = Fn(s, 21, true); rx.fillText(t, pad + colW - 18 * s, y + 26 * s); rx.fillStyle = '#5eead4'; rx.font = Fn(s, 14); rx.fillText(sub, pad + colW - 18 * s, y + 50 * s);
        const by = y + 68 * s, bh = hh - 80 * s, bw = colW - 24 * s; const k = Math.min(bw / src.width, bh / src.height), iw = src.width * k, ih = src.height * k; rx.save(); rr(rx, pad + 12 * s, by, bw, bh, 10 * s); rx.clip(); rx.fillStyle = '#0b1a26'; rx.fillRect(pad + 12 * s, by, bw, bh); rx.drawImage(src, pad + 12 * s + (bw - iw) / 2, by + (bh - ih) / 2, iw, ih); rx.restore(); };
      const h1 = (h3 - pad) * 0.5; card(pad, h1, '🗺 انت فين على الخريطة', GV.baseName ? GV.baseName() : '', mapCv); card(pad * 2 + h1, h3 - h1 - pad, '📐 قطاع عرضي عند النقطة الصفرا', 'كل شبكة على عمقها — مين فوق مين', secCv);
      // whole-frame finish: soft vignette, fade in at the start, short dip at chapter changes, fade out at the end
      const g2 = rx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.5, W / 2, H / 2, Math.max(W, H) * 0.8); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,.28)'); rx.fillStyle = g2; rx.fillRect(0, 0, W, H);
      let fa = 0; const t1 = now - R.rec.t; if (t1 < 700) fa = 1 - t1 / 700; if (R._chT && now - R._chT < 420 && t1 > 700) fa = Math.max(fa, 0.5 * (1 - (now - R._chT) / 420)); if (R.rec.end) fa = Math.max(fa, Math.min(1, (now - R.rec.end) / 650)); if (fa > 0) { rx.fillStyle = 'rgba(0,0,0,' + fa.toFixed(3) + ')'; rx.fillRect(0, 0, W, H); } }
    function stopRec() { if (!R.rec || R.rec.end) return; const rc0 = R.rec; rc0.end = performance.now(); rb.querySelector('small').textContent = '…'; setTimeout(() => { try { rc0.mr.stop(); } catch (e) { } if (R && R.rec === rc0) R.rec = null; rb.classList.remove('rec'); rb.querySelector('small').textContent = 'سجّل'; }, 750); }

    /* ----- live cross-section through the probe, perpendicular to the view ----- */
    const fwd = new T.Vector3(), rgt = new T.Vector3();
    function section(F) { cam.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize(); rgt.set(-fwd.z, 0, fwd.x); const W = 7; const out = [];
      B.segs.forEach(sg => { if (R.hidden && R.hidden[sg.d]) return; const da = (sg.a.x - F.x) * fwd.x + (sg.a.z - F.z) * fwd.z, db = (sg.b.x - F.x) * fwd.x + (sg.b.z - F.z) * fwd.z; if (da * db > 0 || da === db) return; const t = da / (da - db); const p = sg.a.clone().lerp(sg.b, t); const off = (p.x - F.x) * rgt.x + (p.z - F.z) * rgt.z; if (Math.abs(off) > W) return; const gy = sg.ga + t * (sg.gb - sg.ga); out.push({ sg, p, off, gy, cy: p.y, P: sg.path }); });
      const seen = new Map(); out.forEach(o => { const k = o.P; if (!seen.has(k) || Math.abs(o.off) < Math.abs(seen.get(k).off)) seen.set(k, o); }); return { items: [...seen.values()].sort((a, b) => b.cy - a.cy), W, fwd: fwd.clone(), rgt: rgt.clone() }; }
    function drawSection(c, w, h, sec, s) { c.clearRect(0, 0, w, h); c.fillStyle = '#071421'; c.fillRect(0, 0, w, h); const W = sec.W; const it = sec.items; const gy0 = it.length ? it.reduce((a, o) => a + o.gy, 0) / it.length : 0;
      let Dm = 2.5; it.forEach(o => { Dm = Math.max(Dm, o.gy - o.cy + o.P.r0 + 0.6); }); Dm = Math.ceil(Dm * 2) / 2; const L = 46 * s, Rr = w - 14 * s, Tp = 26 * s, Bt = h - 22 * s; const X0 = off => L + (Rr - L) * (off + W) / (2 * W), Y0 = dep => Tp + (Bt - Tp) * dep / Dm; const pxm = (Bt - Tp) / Dm;
      // soil
      const g = c.createLinearGradient(0, Tp, 0, Bt); g.addColorStop(0, '#5c4a32'); g.addColorStop(1, '#2a1e12'); c.fillStyle = g; c.fillRect(L, Tp, Rr - L, Bt - Tp); c.fillStyle = '#3a3a3d'; c.fillRect(L, Tp, Rr - L, Math.max(2, 0.12 * pxm));
      c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 1; c.font = Math.round(10 * s) + 'px Tahoma'; c.fillStyle = '#94a3b8'; c.textAlign = 'right'; c.textBaseline = 'middle'; const stp = Dm > 6 ? 1 : 0.5;
      for (let d = 0; d <= Dm + 1e-6; d += stp) { const y = Y0(d); c.beginPath(); c.moveTo(L, y); c.lineTo(Rr, y); c.stroke(); c.fillText(d.toFixed(stp < 1 ? 1 : 0) + ' م', L - 4 * s, y); }
      for (let o = -W; o <= W; o += 1) { const x = X0(o); c.beginPath(); c.moveTo(x, Bt); c.lineTo(x, Bt + 3 * s); c.stroke(); }
      c.strokeStyle = '#facc15'; c.lineWidth = 2 * s; c.beginPath(); c.moveTo(L, Tp); c.lineTo(Rr, Tp); c.stroke(); c.fillStyle = '#facc15'; c.textAlign = 'left'; c.font = 'bold ' + Math.round(11 * s) + 'px Tahoma'; c.fillText('سطح الأرض' + (B.datum != null ? ' (' + (gy0 + B.datum).toFixed(2) + ')' : ''), L + 4 * s, Tp - 10 * s);
      c.setLineDash([4 * s, 4 * s]); c.strokeStyle = 'rgba(250,204,21,.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(X0(0), Tp); c.lineTo(X0(0), Bt); c.stroke(); c.setLineDash([]);
      c.textAlign = 'center'; c.fillStyle = '#94a3b8'; c.font = Math.round(10 * s) + 'px Tahoma'; c.fillText('← ' + W + ' م     المسافة يمين وشمال النقطة     ' + W + ' م →', (L + Rr) / 2, h - 8 * s);
      if (!it.length) { c.fillStyle = '#cbd5e1'; c.font = Math.round(12 * s) + 'px Tahoma'; c.fillText('مفيش شبكات بيقطعها القطاع هنا — قرّب من الخطوط', (L + Rr) / 2, (Tp + Bt) / 2); return; }
      const lab = []; it.forEach((o, i) => { const dep = o.gy - o.cy; const x = X0(o.off), y = Y0(dep); const rp = Math.max(4 * s, o.P.r0 * pxm); const col = hex(COL[o.P.d] || 0xffffff);
        c.beginPath(); c.arc(x, y, rp, 0, 7); if (o.P.est) { c.setLineDash([3 * s, 3 * s]); c.strokeStyle = col; c.lineWidth = 2 * s; c.stroke(); c.setLineDash([]); c.fillStyle = col + '44'; c.fill(); } else { c.fillStyle = col; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1; c.stroke(); }
        const inv = o.gy - (o.cy - o.P.r0); lab.push({ x, y, rp, col, t: (AR[o.P.d] || '') + (o.P.dia ? ' Ø' + o.P.dia : '') + ' · قاع ' + inv.toFixed(2) + ' م' + (o.P.est ? ' (تقديري)' : ''), o }); });
      // vertical gaps between neighbours (sorted top → bottom)
      for (let i = 1; i < it.length; i++) { const A = it[i - 1], Bq = it[i]; const gap = (A.cy - A.P.r0) - (Bq.cy + Bq.P.r0); const xa = X0(A.off), xb = X0(Bq.off); if (Math.abs(A.off - Bq.off) > 3) continue; const x = (xa + xb) / 2 + 18 * s; const y1 = Y0(A.gy - A.cy + A.P.r0), y2 = Y0(Bq.gy - Bq.cy - Bq.P.r0); c.strokeStyle = gap < 0.3 ? '#ff4d6d' : '#e2e8f0'; c.lineWidth = 1.3 * s; c.beginPath(); c.moveTo(x, y1); c.lineTo(x, y2); c.stroke(); [y1, y2].forEach(yy => { c.beginPath(); c.moveTo(x - 4 * s, yy); c.lineTo(x + 4 * s, yy); c.stroke(); }); c.fillStyle = gap < 0.3 ? '#ff4d6d' : '#fff'; c.font = 'bold ' + Math.round(11 * s) + 'px Tahoma'; c.textAlign = 'left'; c.fillText('↕ ' + gapTxt2(gap), x + 6 * s, (y1 + y2) / 2); }
      // labels on the side, no overlap
      c.font = 'bold ' + Math.round(11 * s) + 'px Tahoma'; let lastY = -1e9; lab.sort((a, b) => a.y - b.y).forEach(l => { let ly = Math.max(l.y, lastY + 16 * s); lastY = ly; const right = l.x < (L + Rr) / 2; const lx = right ? Math.min(Rr - 4 * s, l.x + l.rp + 70 * s) : Math.max(L + 4 * s, l.x - l.rp - 70 * s); c.strokeStyle = l.col; c.lineWidth = 1; c.beginPath(); c.moveTo(l.x, l.y); c.lineTo(lx, ly); c.stroke(); c.textAlign = right ? 'right' : 'left'; const tw = c.measureText(l.t).width + 8 * s; c.fillStyle = 'rgba(7,20,33,.85)'; c.fillRect(right ? lx - tw : lx, ly - 8 * s, tw, 16 * s); c.fillStyle = l.col; c.fillText(l.t, right ? lx - 4 * s : lx + 4 * s, ly); }); }
    /* ----- 2D map on the open basemap ----- */
    const MB = { cv: document.createElement('canvas') };
    function mapView() { const bx = B.box, m = 0.25 * sz + 8; return { x0: bx.x0 - m, x1: bx.x1 + m, z0: bx.z0 - m, z1: bx.z1 + m }; }
    function drawMapBase() { const V = mapView(); const N = 600; const c = MB.cv; c.width = c.height = N; const x = c.getContext('2d'); x.fillStyle = '#0c1a22'; x.fillRect(0, 0, N, N); const k = N / Math.max(V.x1 - V.x0, V.z1 - V.z0); MB.k = k; MB.V = V;
      const mos = B.B0.mos; if (mos) { const a = B.XZ([mos.bb[0], mos.bb[3]]), b = B.XZ([mos.bb[2], mos.bb[1]]); x.drawImage(mos.cv, (a[0] - V.x0) * k, (a[1] - V.z0) * k, (b[0] - a[0]) * k, (b[1] - a[1]) * k); x.fillStyle = 'rgba(6,18,29,.25)'; x.fillRect(0, 0, N, N); }
      x.lineCap = 'round'; B.paths.forEach(P => { x.strokeStyle = '#000'; x.lineWidth = 6; x.globalAlpha = 0.5; x.beginPath(); P.pts.forEach((p, i) => i ? x.lineTo((p.x - V.x0) * k, (p.z - V.z0) * k) : x.moveTo((p.x - V.x0) * k, (p.z - V.z0) * k)); x.stroke(); x.globalAlpha = 1; x.strokeStyle = hex(COL[P.d] || 0xffffff); x.lineWidth = 3.5; if (P.est) x.setLineDash([8, 6]); x.stroke(); x.setLineDash([]); });
      B.crossings.forEach(c2 => { x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc((c2.p.x - V.x0) * k, (c2.p.z - V.z0) * k, 6, 0, 7); x.stroke(); });
      B.clashes.forEach(c2 => { x.fillStyle = hex(c2.col); x.beginPath(); x.arc((c2.pos.x - V.x0) * k, (c2.pos.z - V.z0) * k, 6, 0, 7); x.fill(); }); }
    drawMapBase();
    function drawMap(c, w, h, s, F) { c.clearRect(0, 0, w, h); const N = MB.cv.width, sc = Math.min(w, h) / N, ox = (w - N * sc) / 2, oy = (h - N * sc) / 2; c.drawImage(MB.cv, ox, oy, N * sc, N * sc); const V = MB.V, k = MB.k * sc; const P = (X, Z) => [ox + (X - V.x0) * k, oy + (Z - V.z0) * k]; MB.toXZ = (px, py) => [(px - ox) / k + V.x0, (py - oy) / k + V.z0];
      // section line
      const a = P(F.x - sec0.rgt.x * sec0.W, F.z - sec0.rgt.z * sec0.W), b = P(F.x + sec0.rgt.x * sec0.W, F.z + sec0.rgt.z * sec0.W); c.strokeStyle = '#fde047'; c.lineWidth = 3 * s; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
      // camera + view cone
      const cp = P(cam.position.x, cam.position.z), f = P(F.x, F.z); const ang = Math.atan2(f[1] - cp[1], f[0] - cp[0]); c.fillStyle = 'rgba(253,224,71,.18)'; c.beginPath(); c.moveTo(cp[0], cp[1]); c.arc(cp[0], cp[1], 60 * s, ang - 0.45, ang + 0.45); c.closePath(); c.fill();
      c.fillStyle = '#fde047'; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.arc(cp[0], cp[1], 7 * s, 0, 7); c.fill(); c.stroke(); c.font = 'bold ' + Math.round(11 * s) + 'px Tahoma'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText('انت هنا', cp[0], cp[1] - 14 * s);
      c.fillStyle = '#fff'; c.font = 'bold ' + Math.round(12 * s) + 'px Tahoma'; c.fillText('N ▲', w - 22 * s, 16 * s);
      // scale bar
      const sm = [5, 10, 20, 50, 100, 200, 500].find(v => v * k > 50 * s) || 500; c.fillStyle = '#fff'; c.fillRect(10 * s, h - 14 * s, sm * k, 3 * s); c.textAlign = 'left'; c.font = Math.round(10 * s) + 'px Tahoma'; c.fillText(sm + ' م', 10 * s, h - 22 * s); }
    mapCv.addEventListener('click', e => { if (!MB.toXZ) return; const r = mapCv.getBoundingClientRect(); const px = (e.clientX - r.left) * mapCv.width / r.width, py = (e.clientY - r.top) * mapCv.height / r.height; const [x, z] = MB.toXZ(px, py); pauseTour(); endWalk(); const t = new T.Vector3(x, -1.2, z); const d = cam.position.clone().sub(ctl.target); d.y = 0; if (d.lengthSq() < 1) d.set(6, 0, 6); d.setLength(9); flyRT(t.clone().add(d).setY(Math.max(cam.position.y, 1.5)), t); });

    /* ----- HUD over the 3D view ----- */
    const v3 = new T.Vector3(); const proj = p => { v3.copy(p).project(cam); return v3.z < 1 ? [(v3.x + 1) / 2, (1 - v3.y) / 2] : null; };
    const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    const Fn = (s, px, b) => (b ? 'bold ' : '') + Math.round(px * s) + 'px "Segoe UI", Tahoma, system-ui, sans-serif';
    const wrapTxt = (c, t, maxW) => { const out = []; let line = ''; String(t).split(' ').forEach(w => { const tt = line ? line + ' ' + w : w; if (c.measureText(tt).width > maxW && line) { out.push(line); line = w; } else line = tt; }); if (line) out.push(line); return out; };
    let sec0 = { items: [], W: 7, rgt: new T.Vector3(1, 0, 0), fwd: new T.Vector3(0, 0, -1) };
    function hud(c, w, h, now, rec) { if (!rec) c.clearRect(0, 0, w, h); const s = Math.max(0.6, Math.min(w, h * 16 / 9) / 1280); c.direction = 'rtl'; c.textBaseline = 'middle'; const time = (now - R.t0) / 1000;
      // depth tags on the pipes the section cuts (the same ones as the section panel)
      if (set.labels && !R.tcard) { const used = []; sec0.items.slice(0, 8).forEach(o => { const pp = proj(o.p); if (!pp) return; const X0 = pp[0] * w, Y0 = pp[1] * h; if (X0 < 0 || X0 > w || Y0 < 0 || Y0 > h) return; const inv = o.gy - (o.cy - o.P.r0);
        const t = (o.P.lat ? '🏠 توصيلة ' : '') + (AR[o.P.d] || '') + (o.P.id ? ' ' + o.P.id : '') + ' · عمق ' + inv.toFixed(2) + ' م' + (o.P.est ? ' (تقديري)' : ''); c.font = Fn(s, 13, true); const tw = c.measureText(t).width + 18 * s; let ly = Y0 - 40 * s; if (R.moving) { if (used.length >= 3) return; } else { while (used.some(u => Math.abs(u[0] - X0) < (u[2] + tw) / 2 && Math.abs(u[1] - ly) < 26 * s)) ly -= 28 * s; } used.push([X0, ly, tw]);
        const col = hex(COL[o.P.d]); c.strokeStyle = col; c.lineWidth = 1.4 * s; c.beginPath(); c.moveTo(X0, Y0); c.lineTo(X0, ly + 11 * s); c.stroke(); c.fillStyle = col; c.beginPath(); c.arc(X0, Y0, 4 * s, 0, 7); c.fill(); c.fillStyle = 'rgba(6,18,29,.85)'; rr(c, X0 - tw / 2, ly - 12 * s, tw, 24 * s, 8 * s); c.fill(); c.strokeStyle = col; c.stroke(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(t, X0, ly); }); }
      // start / end of the network
      if (R.pins && !R.tcard) R.pins.forEach(pn => { const top = new T.Vector3(pn.p.x, Math.max(pn.gy, pn.p.y) + 0.5, pn.p.z); const pp = proj(top), pb = proj(pn.p); if (!pp) return; const X0 = pp[0] * w, Y0 = pp[1] * h; if (X0 < -50 || X0 > w + 50 || Y0 < -50 || Y0 > h + 50) return; c.font = Fn(s, 15, true); const tw = c.measureText(pn.t).width + 24 * s; const ly = Y0 - 56 * s;
        c.strokeStyle = pn.c; c.lineWidth = 2.5 * s; c.beginPath(); c.moveTo(X0, Y0); c.lineTo(X0, ly + 14 * s); c.stroke(); if (pb) { c.setLineDash([4 * s, 4 * s]); c.beginPath(); c.moveTo(X0, Y0); c.lineTo(pb[0] * w, pb[1] * h); c.stroke(); c.setLineDash([]); }
        c.fillStyle = pn.c; c.beginPath(); c.arc(X0, Y0, 6 * s, 0, 7); c.fill(); c.fillStyle = 'rgba(6,18,29,.92)'; rr(c, X0 - tw / 2, ly - 14 * s, tw, 28 * s, 14 * s); c.fill(); c.strokeStyle = pn.c; c.lineWidth = 2 * s; c.stroke(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(pn.t, X0, ly); });
      if (R.fireOn && R.firePins && !R.tcard) { const used3 = []; R.firePins.map(pn => ({ pn, d: pn.p.distanceTo(cam.position) })).sort((a, b) => a.d - b.d).slice(0, 14).forEach(({ pn }) => { const pp = proj(pn.p); if (!pp) return; const X0 = pp[0] * w, Y0 = pp[1] * h; if (X0 < 0 || X0 > w || Y0 < 0 || Y0 > h) return;
          c.font = Fn(s, 12, true); const tw = c.measureText(pn.t).width + 18 * s; const ly = Y0 - 26 * s; if (used3.some(u => Math.abs(u[0] - X0) < (u[1] + tw) / 2 && Math.abs(u[2] - ly) < 22 * s)) return; used3.push([X0, tw, ly]);
          c.fillStyle = pn.c; c.beginPath(); c.arc(X0, Y0, 4.5 * s, 0, 7); c.fill(); c.strokeStyle = pn.c; c.lineWidth = 1.5 * s; c.beginPath(); c.moveTo(X0, Y0); c.lineTo(X0, ly + 10 * s); c.stroke(); c.fillStyle = 'rgba(6,18,29,.9)'; rr(c, X0 - tw / 2, ly - 11 * s, tw, 22 * s, 11 * s); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(pn.t, X0, ly); }); }
      // clash tags
      if (!R.tcard) { const used2 = []; B.clashes.map(k => ({ k, d: k.pos.distanceTo(cam.position) })).sort((a, b) => a.d - b.d).slice(0, 5).forEach(({ k }) => { if (R.hidden && k.two.some(o => R.hidden[o.s.d])) return; const pp = proj(k.pos); if (!pp) return; const X0 = pp[0] * w, Y0 = pp[1] * h; if (X0 < 0 || X0 > w || Y0 < 0 || Y0 > h) return;
        c.font = Fn(s, 12, true); const t1 = (k.r.sev === 'err' ? '⛔ ' : '⚠️ ') + (TAG[k.r.code] || 'تعارض'); const tw = c.measureText(t1).width + 16 * s; const ly = Y0 + 34 * s; if (used2.some(u => Math.abs(u[0] - X0) < (u[1] + tw) / 2 && Math.abs(u[2] - ly) < 24 * s)) return; used2.push([X0, tw, ly]); c.fillStyle = 'rgba(40,4,10,.85)'; rr(c, X0 - tw / 2, ly - 11 * s, tw, 22 * s, 11 * s); c.fill(); c.strokeStyle = hex(k.col); c.stroke(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(t1, X0, ly); }); }
      // title + chapter (top right)
      // chapter name slides in from the side when it changes; the project title only when it is switched on
      if (R.chTitle !== R._chPrev) { R._chPrev = R.chTitle; R._chT = now; }
      { const showT = set.showTitle !== false && R.title; const kc = R.chTitle ? Math.min(1, (now - (R._chT || 0)) / 450) : 0; const ec = 1 - Math.pow(1 - kc, 3);
        if (showT || R.chTitle) { c.textAlign = 'right'; c.font = Fn(s, 20, true); const tw0 = showT ? c.measureText(R.title).width : 0; c.font = Fn(s, 13, true); const tw1 = R.chTitle ? c.measureText('▶ ' + R.chTitle).width : 0; const tw = Math.max(tw0, tw1, 180 * s) + 34 * s;
          const bh = (showT ? 42 : 0) + (R.chTitle ? (showT ? 22 : 36) : 0); c.fillStyle = 'rgba(6,18,29,.78)'; rr(c, w - tw - 14 * s, 12 * s, tw, bh * s, 10 * s); c.fill();
          if (showT) { c.font = Fn(s, 20, true); c.fillStyle = '#fff'; c.fillText(R.title, w - 30 * s, 33 * s); }
          if (R.chTitle) { c.save(); c.globalAlpha = ec; c.font = Fn(s, showT ? 13 : 16, true); c.fillStyle = '#67e8f9'; c.fillText('▶ ' + R.chTitle, w - 30 * s + (1 - ec) * 40 * s, (showT ? 58 : 30) * s); c.fillStyle = '#22d3ee'; c.fillRect(w - 30 * s - tw1 * ec, (showT ? 68 : 42) * s, tw1 * ec, 2 * s); c.restore(); } } }
      // compass + depth of the camera (top left)
      const az = Math.atan2(cam.position.x - ctl.target.x, cam.position.z - ctl.target.z); const ccx = 44 * s, ccy = 44 * s, cr = 24 * s; c.fillStyle = 'rgba(6,18,29,.78)'; c.beginPath(); c.arc(ccx, ccy, cr + 7 * s, 0, 7); c.fill(); c.save(); c.translate(ccx, ccy); c.rotate(az); c.fillStyle = '#ef4444'; c.beginPath(); c.moveTo(0, -cr); c.lineTo(6 * s, 0); c.lineTo(-6 * s, 0); c.fill(); c.fillStyle = '#e2e8f0'; c.beginPath(); c.moveTo(0, cr); c.lineTo(6 * s, 0); c.lineTo(-6 * s, 0); c.fill(); c.font = Fn(s, 11, true); c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText('N', 0, -cr + 9 * s); c.restore();
      const camD = -cam.position.y; c.font = Fn(s, 12, true); c.textAlign = 'left'; c.fillStyle = camD > 0 ? '#22d3ee' : '#fde047'; c.fillText(camD > 0 ? '⬇ الكاميرا تحت الأرض ' + camD.toFixed(1) + ' م' : '⬆ الكاميرا فوق الأرض ' + (-camD).toFixed(0) + ' م', 80 * s, 44 * s);
      // legend
      const lg = Object.keys(B.byDisc).filter(d => AR[d] && !(R.hidden && R.hidden[d])); c.font = Fn(s, 12, true); let lw = 16 * s; lg.forEach(d => lw += c.measureText(AR[d]).width + 28 * s); const ly0 = h - 40 * s; c.fillStyle = 'rgba(6,18,29,.78)'; rr(c, w - lw - 14 * s, ly0, lw, 26 * s, 8 * s); c.fill(); let xx = w - 22 * s; c.textAlign = 'right';
      lg.forEach(d => { c.fillStyle = hex(COL[d]); c.beginPath(); c.arc(xx - 5 * s, ly0 + 13 * s, 5 * s, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillText(AR[d], xx - 14 * s, ly0 + 13 * s); xx -= c.measureText(AR[d]).width + 28 * s; });
      if (set.flow && set.flowMode === 'vel') { c.font = Fn(s, 11, true); c.textAlign = 'left'; const items = [['#60a5fa', 'أقل من 0.6 م/ث'], ['#4ade80', '0.6–3 م/ث'], ['#ff3b3b', 'أكتر من 3 م/ث']]; let x2 = 14 * s; c.fillStyle = 'rgba(6,18,29,.78)'; rr(c, 10 * s, ly0, 330 * s, 26 * s, 8 * s); c.fill(); items.forEach(([cl, t]) => { c.fillStyle = cl; c.beginPath(); c.arc(x2 + 6 * s, ly0 + 13 * s, 5 * s, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillText(t, x2 + 14 * s, ly0 + 13 * s); x2 += c.measureText(t).width + 30 * s; }); }
      if (set.flow && cam.position.y > 15 && gfl) { const nets2 = [...new Set(gfl.items.map(it => it.g))].filter(g => !(R.hidden && R.hidden[g])); c.font = Fn(s, 12.5, true); const rows = nets2.map(g => { const lat = /_lat$/.test(g), d = g.replace('_lat', ''); const col = new T.Color((B.light ? COLL : COL)[d] || 0xffffff); if (B.light) { if (lat) col.lerp(new T.Color(0xffffff), 0.3); } else if (lat) col.lerp(new T.Color(0xffffff), 0.55); else col.offsetHSL(0, 0.15, 0.08); return ['#' + col.getHexString(), (lat ? 'توصيلات ' : '') + (AR[d] || d) + ' — ' + (lat ? (d === 'water' ? 'من الخط للبيت' : d === 'storm' ? 'من المصيدة للخط' : 'من البيت للخط') + (cam.position.distanceTo(ctl.target) > 380 ? ' (قرّب عشان تظهر)' : '') : (d === 'water' ? 'من التغذية لبرا' : 'لتحت بالجاذبية'))]; });
        { const nb = B.paths.filter(P => P.bad && !(R.hidden && R.hidden[P.lat ? P.d + '_lat' : P.d])).length; if (nb) rows.push(['#ff1f1f', '⚠ ' + nb + ' خط اتجاه سريانه غلط — الأسهم الحمرا اللي بتنور']); }
        const bw = Math.max(...rows.map(r => c.measureText(r[1]).width)) + 60 * s, bh = (36 + rows.length * 22) * s, bx = 14 * s, by = 96 * s; c.fillStyle = 'rgba(6,18,29,.85)'; rr(c, bx, by, bw, bh, 10 * s); c.fill(); c.fillStyle = '#67e8f9'; c.textAlign = 'right'; c.fillText('➤ اتجاه السريان', bx + bw - 12 * s, by + 16 * s);
        rows.forEach((r, i) => { const y = by + (38 + i * 22) * s; c.save(); c.translate(bx + 22 * s, y); c.fillStyle = r[0]; c.beginPath(); c.moveTo(9 * s, 0); c.lineTo(-6 * s, 6 * s); c.lineTo(-2 * s, 0); c.lineTo(-6 * s, -6 * s); c.closePath(); c.fill(); c.restore(); c.fillStyle = '#e2e8f0'; c.fillText(r[1], bx + bw - 12 * s, y); }); }
      // caption
      const cap = R.walk ? (R.cap ? R.cap + ' — ' : '🚶 ') + Math.round(R.walk.s) + ' / ' + Math.round(R.walk.P.L3) + ' م' : (R.cap || R.userCap);
      if (cap !== R._capPrev) { R._capPrev = cap; R._capT = now; }
      if (cap && !R.tcard) { const kk = Math.min(1, (now - (R._capT || 0)) / 380), ek = 1 - Math.pow(1 - kk, 3); c.save(); c.globalAlpha = ek; c.font = Fn(s, 19, true); c.textAlign = 'center'; const L2 = wrapTxt(c, cap, w * 0.62); L2.forEach((t, i) => { const tw2 = c.measureText(t).width + 36 * s, y = h - (78 + (L2.length - 1 - i) * 34) * s + (1 - ek) * 16 * s; c.fillStyle = 'rgba(0,0,0,.72)'; rr(c, w / 2 - tw2 / 2, y - 16 * s, tw2, 32 * s, 8 * s); c.fill(); c.fillStyle = '#22d3ee'; c.fillRect(w / 2 - tw2 / 2 + 8 * s, y + 13 * s, (tw2 - 16 * s) * ek, 2 * s); c.fillStyle = '#fff'; c.fillText(t, w / 2, y); }); c.restore(); }
      if (R.paused) { c.font = Fn(s, 14, true); c.textAlign = 'center'; c.fillStyle = 'rgba(253,224,71,.95)'; rr(c, w / 2 - 170 * s, 12 * s, 340 * s, 30 * s, 15 * s); c.fill(); c.fillStyle = '#111'; c.fillText('⏸ الفيلم واقف — لف براحتك ودوس على أي حاجة', w / 2, 27 * s); }
      // title card
      if (R.tcard && R.tcard.rows) { const T0 = R.tcard; const k = Math.min(1, (now - T0.t) / 600); c.save(); c.globalAlpha = k; c.fillStyle = 'rgba(2,10,18,.86)'; c.fillRect(0, 0, w, h);
        const pw = Math.min(w * 0.86, 980 * s); c.font = Fn(s, 17); const lines = []; T0.rows.forEach((r, i) => { const L2 = wrapTxt(c, r, pw - 70 * s); L2.forEach((t, j) => lines.push([i, j, t])); });
        const ph = (96 + lines.length * 30 + T0.rows.length * 10) * s; const px = (w - pw) / 2, py = Math.max(20 * s, (h - ph) / 2); c.fillStyle = 'rgba(10,26,38,.96)'; rr(c, px, py, pw, ph, 18 * s); c.fill(); c.strokeStyle = '#22d3ee'; c.lineWidth = 2 * s; c.stroke();
        c.textAlign = 'right'; c.direction = 'rtl'; c.fillStyle = '#fff'; c.font = Fn(s, 30, true); c.fillText(T0.a, px + pw - 30 * s, py + 46 * s); c.fillStyle = '#22d3ee'; c.fillRect(px + pw - 30 * s - 120 * s, py + 70 * s, 120 * s, 3 * s);
        let y = py + 104 * s, last = -1; c.font = Fn(s, 17); lines.forEach(([i, j, t]) => { const appear = Math.min(1, Math.max(0, (now - T0.t - 500 - i * (T0.step || 1400)) / 450)); if (i !== last) { y += 10 * s; last = i; } if (appear > 0) { c.globalAlpha = k * appear; c.fillStyle = j === 0 ? '#e2e8f0' : '#cbd5e1'; if (j === 0) { c.fillStyle = '#22d3ee'; c.beginPath(); c.arc(px + pw - 34 * s, y - 1 * s, 4 * s, 0, 7); c.fill(); c.fillStyle = '#e2e8f0'; } c.fillText(t, px + pw - 48 * s + (1 - appear) * 20 * s, y); } y += 30 * s; }); c.restore(); }
      else if (R.tcard && (set.showTitle !== false || R.tcard.force)) { const k = Math.min(1, (now - R.tcard.t) / 900); c.globalAlpha = k; c.fillStyle = 'rgba(2,10,18,.55)'; c.fillRect(0, h * 0.34, w, h * 0.32); c.textAlign = 'center'; c.font = Fn(s, 42, true); c.fillStyle = '#fff'; c.fillText(R.tcard.a, w / 2, h * 0.44); c.font = Fn(s, 17); c.fillStyle = '#7dd3fc'; wrapTxt(c, R.tcard.b, w * 0.8).forEach((t, i) => c.fillText(t, w / 2, h * 0.52 + i * 28 * s)); c.globalAlpha = 1; }
      // in the video: the map and the section as insets
      if (rec && set.recLayout === 'full') { const iw = 330 * s, ih = 250 * s; const by = h - ih - 90 * s; [[mapCv, 14 * s, '🗺 مكانك على الخريطة'], [secCv, w - iw - 14 * s, '📐 القطاع عند الخط الأصفر']].forEach(([cv2, x, t]) => { c.fillStyle = 'rgba(6,18,29,.9)'; rr(c, x - 4 * s, by - 26 * s, iw + 8 * s, ih + 30 * s, 10 * s); c.fill(); c.drawImage(cv2, x, by, iw, ih); c.fillStyle = '#67e8f9'; c.font = Fn(s, 12, true); c.textAlign = 'right'; c.fillText(t, x + iw - 4 * s, by - 12 * s); }); }
      if (rec && !R._composing) { const g2 = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.75); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,.35)'); c.fillStyle = g2; c.fillRect(0, 0, w, h);
        let fa = 0; const t1 = now - R.rec.t; if (t1 < 700) fa = 1 - t1 / 700; if (R._chT && now - R._chT < 420 && t1 > 700) fa = Math.max(fa, 0.55 * (1 - (now - R._chT) / 420)); if (R.rec.end) fa = Math.max(fa, Math.min(1, (now - R.rec.end) / 650)); if (fa > 0) { c.fillStyle = 'rgba(0,0,0,' + fa.toFixed(3) + ')'; c.fillRect(0, 0, w, h); } }
      if (R.rec && !rec) { c.fillStyle = Math.sin(time * 6) > 0 ? '#ef4444' : 'rgba(239,68,68,.4)'; c.beginPath(); c.arc(w / 2 - 40 * s, h - 20 * s, 6 * s, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = Fn(s, 12, true); c.textAlign = 'left'; const sec = Math.floor((now - R.rec.t) / 1000); c.fillText('REC ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'), w / 2 - 30 * s, h - 20 * s); }
      c.font = Fn(s, 10); c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,.5)'; c.fillText('GIS Viewer 3D · Basemap © Esri', 12 * s, h - 8 * s); }

    /* ----- loop ----- */
    const ox = ov.getContext('2d'), mx = mapCv.getContext('2d'), sx = secCv.getContext('2d'); let last = performance.now();
    const size = () => { const w = main.clientWidth, h = main.clientHeight; ren.setSize(w, h, false); comp.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); ov.width = cv.width; ov.height = cv.height; B.ovl.forEach(o => o.material.resolution && o.material.resolution.set(w, h)); if (R.trunkLine) R.trunkLine.material.resolution.set(w, h); const dpr = Math.min(2, window.devicePixelRatio || 1); [mapCv, secCv].forEach(k => { k.width = Math.max(300, k.clientWidth * dpr); k.height = Math.max(220, k.clientHeight * dpr); }); };
    window.addEventListener('resize', size); R.size = size; size();
    const fArr = B.flow.geometry.attributes.position; let fr = 0;
    const loop = now => { if (!R || R.wrap !== wrap) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; const time = (now - R.t0) / 1000; fr++;
      if (R.gFade) R.gFade(now); if (R.rt) R.rt(now); keyMove(dt);
      if (R.fx && R.fx.length && !R.paused) R.fx.slice().forEach(f => f(dt));
      if (!R.paused && !R.rt) { R.vt += dt * 1000; const as = R.anims.slice(); as.forEach(a => { const k = Math.min(1, (R.vt - a.t0) / a.ms); a.fn(k); if (k >= 1) { R.anims.splice(R.anims.indexOf(a), 1); a.res(); } }); }
      let F;
      if (R.walk && R.walk.P.segs) { const sg = R.walk.P.segs.find(x => R.walk.s <= x.s1) || R.walk.P.segs[R.walk.P.segs.length - 1]; const H = sg.P.hyd; const k = R.walk.P.segs.indexOf(sg) + 1; const dep = sg.P.gys[0] - (sg.P.pts[0].y - sg.P.r0);
        R.cap = '➡️ خط ' + k + ' من ' + R.walk.P.segs.length + ' · ' + (sg.P.id || '') + (sg.P.dia ? ' · Ø' + sg.P.dia : '') + (H ? (H.qd != null ? ' · تصرف ' + H.qd.toFixed(1) + ' ل/ث · d/D ' + (H.dD != null ? H.dD.toFixed(2) : 'مليان') : ' · تصرف ' + Math.abs(H.Qls || 0).toFixed(1) + ' ل/ث') + ' · ' + (H.v != null ? H.v.toFixed(2) : '—') + ' م/ث' + (H.st === 'err' ? ' ⛔' : H.st === 'warn' ? ' ⚠️' : ' ✅') : '') + ' · عمق القاع ' + dep.toFixed(1) + ' م' + (sg.P.nConn ? ' · 🔗 ' + sg.P.nConn + ' توصيلة منزلية' : ''); if (R.sel == null || R.sel.P !== sg.P) { R.sel = { kind: 'pipe', P: sg.P, p: sg.pts[0].clone() }; renderAtt(); } }
      if (R.walk) { const W = R.walk, P = W.P; if (!R.paused) W.s = Math.min(P.L3, W.s + dt * (W.speed || +R.spI.value)); const p = B.at(P, Math.min(W.s, P.L3 - 0.01)), q2 = B.at(P, Math.min(P.L3 - 0.001, W.s + 0.5)); const dir = q2.clone().sub(p); dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0); dir.normalize(); const side = new T.Vector3(-dir.z, 0, dir.x);
        if (!R.paused) { const eye = p.clone().addScaledVector(side, 1.4 + P.r).add(new T.Vector3(0, 0.5 + P.r, 0)).addScaledVector(dir, -2.6); cam.position.lerp(eye, 0.12); const look = B.at(P, Math.min(P.L3 - 0.001, W.s + 6)); ctl.target.lerp(look, 0.12); cam.lookAt(ctl.target); } else ctl.update(); F = p; }
      else { if (ctl.enabled) ctl.update(); else cam.lookAt(ctl.target); F = ctl.target; }
      // probe & section at the point we look at
      { const k = cam.position.x.toFixed(2) + ',' + cam.position.y.toFixed(2) + ',' + cam.position.z.toFixed(2) + ',' + F.x.toFixed(2) + ',' + F.z.toFixed(2); if (k !== R.poseK) { R.poseK = k; R.lastMove = now; } R.moving = now - (R.lastMove || 0) < 350; }
      if (!R.secT || (!R.moving && R.secT < R.lastMove) || now - R.secT > 500) { sec0 = section(F); R.secT = now; R.secDirty = true; }
      { const below = cam.position.y < -0.2; const op = below ? 0 : Math.max(0, Math.min(1, (cam.position.y - 12) / 60)); B.ovl.forEach(o => { o.visible = op > 0.02 && !(R.hidden && R.hidden[o.userData.d]); o.material.opacity = op * (o.userData.op || 1); });
        if (R.trunkLine) { const g2 = R.trunkGrow != null ? R.trunkGrow : (R.pinsOn ? 1 : 0); R.trunkLine.visible = op > 0.02 && g2 > 0; R.trunkLine.geometry.instanceCount = Math.max(1, Math.round(R.trunkN * Math.min(1, g2))); }
        if (gfl) { gfl.o.visible = op > 0.02 && set.flow; gfl.oo.visible = gfl.o.visible; gfl.oo.material.opacity = op * (gfl.oo.userData.op || 0.8); if (gfl.o.visible) gfl.step(dt, cam.position.distanceTo(ctl.target), cam.position); } }
      const gyF = sec0.items.length ? sec0.items[0].gy : 0; const depP = Math.max(2.5, ...sec0.items.map(o => o.gy - o.cy + 1)); pl.scale.set(1, depP, 1); pl.position.set(0, -depP / 2, 0); probe.position.set(F.x, gyF + 0.05, F.z); plane.scale.set(sec0.W * 2, depP, 1); plane.position.set(0, -depP / 2, 0); plane.rotation.y = Math.atan2(sec0.rgt.x, sec0.rgt.z) - Math.PI / 2;
      if (set.flow) { B.fl.forEach((o, i) => { if (!R.paused || !R.tour) o.s += dt * (/power|light|tele/.test(o.P.d) ? 6 : o.P.v != null ? Math.max(0.4, Math.min(4, o.P.v)) * 1.3 : 1.6); const p = B.at(o.P, o.s); fArr.array[i * 3] = p.x; fArr.array[i * 3 + 1] = p.y; fArr.array[i * 3 + 2] = p.z; }); fArr.needsUpdate = true; }
      B.clashes.forEach((k, i) => { const ph = (time * 0.8 + i * 0.37) % 1; const sc1 = 0.6 + ph * 2.4; k.ring.scale.set(sc1, sc1, sc1); k.ring.material.opacity = 0.95 * (1 - ph); });
      { const dd = cam.position.distanceTo(ctl.target); const nr = Math.min(5, Math.max(0.05, dd / 3000)); if (Math.abs(nr - cam.near) / cam.near > 0.2) { cam.near = nr; cam.far = Math.max(20000, sz * 30); cam.updateProjectionMatrix(); } }
      { if (!below && cam.position.y < -0.4) below = true; else if (below && cam.position.y > 0.1) below = false; setG(below ? Math.min(R.gCur, 0.28) : R.gCur); B.S.fog.near = below ? 25 : 1e7; B.S.fog.far = below ? 300 : 2e7; }
      bloom.enabled = set.bloom; comp.render();
      if (fr % 3 === 0 || R.rec) { const s2 = Math.min(2, window.devicePixelRatio || 1) * 0.9; drawMap(mx, mapCv.width, mapCv.height, s2, F); if (R.secDirty || R.rec) { drawSection(sx, secCv.width, secCv.height, sec0, s2); R.secDirty = false; } }
      hud(ox, ov.width, ov.height, now, false);
      if (R.rec) composeRec(now);
      R.raf = requestAnimationFrame(loop); };
    R.raf = requestAnimationFrame(loop);
    R.api = { startTour, gotoCh, pauseTour, resume, focusClash, focusCross, nextClash, startWalk, selPath, B, CH, section: () => sec0 };
    R.api.fireDemo = async () => { const FR = R.fire || fireOverlay(true); if (!FR) return; const h = FR.hyd.find(x => x.st === 'ok') || FR.hyd[0]; const pn = R.firePins.find(q => q.h === h); await fireDemo(FR, h, pn); };
    R.layers = layers; R.meta = Object.assign({}, meta); delete R.meta.resume;
    if (meta.resume) { const rs = meta.resume; cam.position.copy(rs.pos); ctl.target.copy(rs.tgt); ctl.update(); help.style.display = 'none'; const P = B.paths.find(q => q.f === rs.f); if (P) selPath(P); else { for (const s3 of B.structs) if (s3.f === rs.f) { R.sel = { kind: 'struct', it: s3, p: new T.Vector3(s3.x, s3.y1 || 0, s3.z) }; renderAtt(); break; } } }
    GV._v3d = R;
  }
  function close() { if (!R) return; try { (R.fxObjs || []).forEach(o => o.geometry && o.geometry.dispose()); } catch (e) { } if (R.onKey) { window.removeEventListener('keydown', R.onKey); window.removeEventListener('keyup', R.onKey); } if (R.rec) try { R.rec.mr.stop(); } catch (e) { } if (R.tour) R.tour.alive = false; cancelAnimationFrame(R.raf); window.removeEventListener('resize', R.size); try { R.ren.dispose(); } catch (e) { } R.wrap.remove(); R = null; GV._v3d = null; }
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
  const css = document.createElement('style'); css.textContent = [
    '.v3d{position:fixed;inset:0;z-index:5000;background:#06121d;color:#e2e8f0;font-family:"Segoe UI",Tahoma,system-ui,sans-serif;display:grid;grid-template-columns:1fr 380px;grid-template-rows:auto 1fr auto;grid-template-areas:"top top" "main side" "play side";direction:rtl}',
    '.v3-top{grid-area:top;display:flex;gap:2px;padding:4px 8px;background:#0a1a27;border-bottom:1px solid #1d3a4d;overflow-x:auto}',
    '.v3-g{display:flex;flex-direction:column;align-items:center;padding:0 6px;border-inline-start:1px solid #1d3a4d}.v3-g:first-child{border:0}.v3-gi{display:flex;gap:2px}.v3-g>small{font-size:10px;color:#5f8296;margin-top:1px}',
    '.v3b{display:flex;flex-direction:column;align-items:center;gap:0;min-width:54px;padding:4px 4px 2px;border:0;border-radius:8px;background:transparent;color:#e2e8f0;cursor:pointer}.v3b span{font-size:19px;line-height:1.15}.v3b small{font-size:11px;white-space:nowrap}.v3b:hover{background:rgba(103,232,249,.13)}.v3b.on{background:rgba(34,211,238,.22);box-shadow:inset 0 -2px 0 #22d3ee}.v3b:disabled{opacity:.35}.v3b.rec{background:#b91c1c;animation:recb 1s infinite}@keyframes recb{50%{opacity:.65}}',
    '.v3-ver{align-self:center;margin-inline-start:auto;color:#5f8296;font-size:11px}.v3b.net{box-shadow:inset 0 -3px 0 var(--nc)}.v3b.net.off{opacity:.35;box-shadow:none;text-decoration:line-through}',
    '.v3-main{grid-area:main;position:relative;min-height:0;overflow:hidden}.v3d-cv,.v3d-ov{position:absolute;inset:0;width:100%;height:100%}.v3d-ov{pointer-events:none}',
    '.v3-side{grid-area:side;display:flex;flex-direction:column;gap:6px;padding:6px;background:#081723;border-inline-start:1px solid #1d3a4d;min-height:0;overflow:auto}',
    '.v3-pane{background:#0b1f2e;border:1px solid #1d3a4d;border-radius:10px;overflow:hidden;flex:none}.v3-ph{display:flex;flex-direction:column;padding:6px 10px;border-bottom:1px solid #1d3a4d;border-inline-start:3px solid #22d3ee}.v3-ph b{font-size:13px}.v3-ph small{font-size:11px;color:#7aa0b4}',
    '.v3-map{display:block;width:100%;aspect-ratio:1.25;cursor:crosshair}.v3-sec{display:block;width:100%;aspect-ratio:1.3}',
    '.v3-att{flex:1 0 auto;padding-bottom:8px}.v3-att p{margin:8px 10px;line-height:1.6;font-size:13px}.v3-act{display:flex;gap:6px;padding:8px 10px}.v3-att .chip{margin:4px 6px}',
    '.v3dg{margin:8px 0;padding:8px;border-radius:10px;border:1px solid #f59e0b;background:rgba(245,158,11,.08)}.v3dg>b{display:block;margin-bottom:4px;color:#fcd34d}.v3dv{margin-top:8px;padding:7px 9px;border-radius:9px;background:rgba(255,255,255,.05);display:flex;flex-direction:column;gap:3px;font-size:12.5px;line-height:1.6}.v3dv b{color:#fff}.v3dv small{color:#a7f3d0}.v3dv-line{border-inline-start:3px solid #38bdf8}.v3dv-pipe{border-inline-start:3px solid #f97316}.v3dv-mh{border-inline-start:3px solid #ef4444}.v3dv-next{border-inline-start:3px solid #a78bfa}.v3dv-swap{border-inline-start:3px solid #facc15}'
    + '.v3in{width:100%;box-sizing:border-box;background:#0b1720;border:1px solid #2b4656;color:#e6f2f8;border-radius:6px;padding:4px 6px;font:inherit;font-size:12.5px;direction:auto}.v3in:focus{outline:none;border-color:#22d3ee;box-shadow:0 0 0 2px rgba(34,211,238,.25)}.v3-flip{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.v3fh{display:block;color:#8fb3c6;font-size:11px;line-height:1.5;margin:4px 0}'
    + '.v3t{width:100%;border-collapse:collapse;font-size:12.5px}.v3t th{width:42%;text-align:start;color:#8fb3c6;font-weight:600;padding:5px 10px;vertical-align:top;border-bottom:1px solid #12293a}.v3t td{padding:5px 10px;border-bottom:1px solid #12293a;word-break:break-word}.v3t tr.est td{color:#fbbf24}.v3t .bad{color:#ff6b81}.v3t small{color:#8fb3c6}.v3dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-inline-end:5px}.v3h{display:block;padding:8px 10px 2px;color:#67e8f9;font-size:13px}.chip.sm{padding:1px 8px;font-size:11px}',
    '.v3-play{grid-area:play;display:flex;align-items:center;gap:6px;padding:6px 10px;background:#0a1a27;border-top:1px solid #1d3a4d;overflow-x:auto}',
    '.v3p-main{background:linear-gradient(135deg,#0891b2,#22d3ee);color:#00151f;font-weight:700;border:0;border-radius:20px;padding:8px 18px;cursor:pointer;white-space:nowrap}.v3p-b{background:#12293a;color:#fff;border:0;border-radius:50%;width:34px;height:34px;cursor:pointer;flex:none}',
    '.v3p-ch{display:flex;gap:4px;flex:1;overflow-x:auto}.v3p-c{background:#0e2333;color:#9fbccc;border:1px solid #1d3a4d;border-radius:16px;padding:5px 11px;font-size:12px;white-space:nowrap;cursor:pointer}.v3p-c.on{background:#22d3ee;color:#00151f;border-color:#22d3ee;font-weight:700}',
    '.v3p-rec{display:flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap;cursor:pointer}',
    '.v3d-pan{position:absolute;top:10px;left:10px;width:min(360px,92%);max-height:80%;overflow:auto;background:rgba(6,18,29,.96);border:1px solid rgba(103,232,249,.45);border-radius:12px;padding:12px;z-index:4}.v3r{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.07)}.v3r input:not([type=checkbox]),.v3r select{width:55%;background:#0b2233;color:#fff;border:1px solid #29506a;border-radius:8px;padding:5px 8px}.v3nets{display:flex;flex-wrap:wrap;gap:6px}.v3net{border:1px solid #29506a;background:#0b2233;color:#94a3b8;border-radius:20px;padding:4px 10px;cursor:pointer;opacity:.5}.v3net.on{color:#fff;opacity:1}.v3net i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-inline-end:6px}',
    '.v3d-help{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:min(600px,94%);max-height:92%;overflow:auto;background:rgba(6,18,29,.97);border:1px solid #67e8f9;border-radius:16px;padding:18px;z-index:5;display:flex;flex-direction:column;gap:9px;line-height:1.65;font-size:14px;box-shadow:0 0 40px rgba(34,211,238,.25)}.v3d-help b{color:#fff}',
    '.v3d-speed{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);background:rgba(6,18,29,.9);border-radius:12px;padding:6px 12px;display:flex;gap:8px;align-items:center;z-index:3}',
    '@media (max-width:900px){.v3d{grid-template-columns:1fr;grid-template-rows:auto 52vh auto 1fr;grid-template-areas:"top" "main" "play" "side"}.v3-side{border:0;border-top:1px solid #1d3a4d}.v3-side{flex-direction:column}.v3-map{aspect-ratio:1.6}.v3-sec{aspect-ratio:1.6}}'
  ].join('');
  document.head.appendChild(css);
})();
