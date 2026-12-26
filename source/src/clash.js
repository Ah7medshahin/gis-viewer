/* 🏗 Projects & clash checking: a named project holds every drawing of the job (design, shop drawings, as-built) for all
   networks, each layer tagged with its discipline and role. The checker reads them like an engineer with all the sheets
   on the table: crossings (water under sewer, vertical clearance, cables needing sleeves), parallel runs too close,
   structures on top of other networks, valves / boxes on the kerb or in landscape, a hydrant in front of an electrical
   panel, lines through buildings, shop drawings drifting from the design. Every new or changed drawing is re-checked
   against what is already there. */
(function () {
  'use strict';
  const GV = window.GV; const { $, el } = GV;
  /* ---------- vocabulary ---------- */
  const DISC = { water: '💧 مياه', sewer: '🟤 صرف صحي', storm: '🌧 سيول وأمطار', irrig: '🌱 ري', power: '⚡ كهرباء', light: '💡 إنارة', tele: '📞 اتصالات', gas: '🔥 غاز', land: '🌳 لاندسكيب', kerb: '▭ بلدورة / رصيف', bld: '🏠 مباني / قطع', road: '🛣 طرق', other: '• أخرى' };
  const NETS = ['water', 'sewer', 'storm', 'irrig', 'power', 'light', 'tele', 'gas'];
  const STAGE = { design: 'تصميم', shop: 'شوب دروينج', asbuilt: 'منفذ (As-built)' };
  // GIS template prefixes (W_MAINLINE, WW_MANHOLE, E_CABLE, SW_…) decide first, so a name never falls into another network by accident
  const discStrong = n => { const b = String(n || '').split(/[\\/]/).pop().trim(); if (/^(ww|ss|swr)[_\-\s]/i.test(b)) return 'sewer'; if (/^(sw|sd|storm)[_\-\s]/i.test(b) || /^stw/i.test(b)) return 'storm'; if (/^(w|wtr|wat|wm)[_\-\s]/i.test(b)) return 'water'; if (/^(e|el|elec|lv|mv)[_\-\s]/i.test(b)) return 'power'; if (/^(t|tel|stc)[_\-\s]/i.test(b)) return 'tele'; if (/^(irr|ri|tse)[_\-\s]/i.test(b)) return 'irrig'; return null; };
  const discOf = n => { n = String(n || '');
    // GIS template prefixes first (W_MAINLINE, WW_MANHOLE, E_CABLE, SW_…) so a name never falls into another network by accident
    { const st = discStrong(n); if (st) return st; }
    if (/kerb|curb|بلدور|رصيف|sidewalk|edge.?of|road.?edge/i.test(n)) return 'kerb';
    if (/landscap|planting|تشجير|لاند|green.?area|softscape|grass|tree/i.test(n)) return 'land';
    if (/build|plot|parcel|\blot\b|مبنى|مباني|قطع|عقار|villa|فيلا|fence|سور|house/i.test(n)) return 'bld';
    if (/storm|rain|سيول|امطار|أمطار|catch|culvert|\bsw[_-]|\bstw|drain/i.test(n)) return 'storm';
    if (/sewer|waste|ww[_-]|ss[_-]|swr|صرف|foul|gravity|manhole|inspection/i.test(n)) return 'sewer';
    if (/irrig|\bri\b|ري |tse|treated/i.test(n)) return 'irrig';
    if (/light|lt[_-]|إنارة|انارة|pole|عمود/i.test(n)) return 'light';
    if (/tele|comm|fib(er|re)|stc|اتصال|\bict\b|telco|mobily|zain/i.test(n)) return 'tele';
    if (/\bgas\b|غاز/i.test(n)) return 'gas';
    if (/power|elec|كهرب|\blv\b|\bmv\b|\bhv\b|cable|كيبل|كابل|feeder|pillar|panel|لوحة|substation|rmu|transformer|(^|[^a-z])e[_-]/i.test(n)) return 'power';
    if (/water|watr|wtr|w[_-]|مياه|ميا|valve|محبس|hydrant|حريق|main.?line|lateral|potable/i.test(n)) return 'water';
    if (/road|street|asphalt|اسفلت|أسفلت|carriage|pavement|طريق|شارع/i.test(n)) return 'road';
    return 'other'; };
  const typeOf = (l, f) => { const p = f.properties || {}; const own = (p.Block || '') + ' ' + (p.FEATURETYPE || p.FeatureType || p.featuretype || p.TYPE || p.Type || '') + ' ' + (p.Layer || ''); const t0 = own.trim() ? typeOf0(own) : 'struct'; return t0 !== 'struct' ? t0 : typeOf0(l.name); };
  const typeOf0 = s => {
    if (/hydrant|\bfh\b|حريق|طفاي/i.test(s)) return 'hydrant';
    if (/panel|pillar|feeder|لوحة|rmu|kiosk|cabinet|substation|transformer|mdb/i.test(s)) return 'panel';
    if (/valve|محبس|\bgv\b|\bav\b|\bbv\b|wash.?out/i.test(s)) return 'valve';
    if (/manhole|\bmh\b|inspection|\bic\b|chamber|غرفة|منهول|catch/i.test(s)) return 'manhole';
    if (/meter|عداد|service.?box|\bsb\b|سيرفيس|box/i.test(s)) return 'box';
    if (/pole|عمود/i.test(s)) return 'pole';
    return 'struct'; };
  const TYPE_AR = { hydrant: 'حنفية حريق', panel: 'لوحة كهربا', valve: 'محبس', manhole: 'منهول/غرفة', box: 'سيرفيس بوكس/عداد', pole: 'عمود', struct: 'عنصر' };
  // minimum horizontal clearance (m) between parallel lines of two networks — defaults, editable
  // minimum horizontal clearance (m) between parallel lines of two networks — engineering standards, ready to use.
  // EXPRO = Saudi "Utilities Design Guideline" (National Manual for Projects Management): potable water ↔ sewer / storm / reclaimed
  // 3.0 m horizontal and 0.5 m vertical with the water above; potable water ↔ gas / dry utilities 1.0 m. The rest are common
  // utility-coordination practice values (marked so in the sheet).
  const CLR0 = { 'water|sewer': 3, 'water|storm': 3, 'water|irrig': 3, 'water|power': 1, 'water|light': 1, 'water|tele': 1, 'water|gas': 1, 'sewer|storm': 1, 'sewer|irrig': 1, 'sewer|power': 1, 'sewer|light': 0.6, 'sewer|tele': 0.5, 'sewer|gas': 1, 'storm|power': 1, 'storm|tele': 0.5, 'storm|gas': 1, 'irrig|power': 0.5, 'power|light': 0.3, 'power|tele': 0.3, 'power|gas': 1, 'light|tele': 0.3, 'tele|gas': 0.5, '*': 0.5 };
  const SRC_CLR = { 'water|sewer': 'EXPRO', 'water|storm': 'EXPRO', 'water|irrig': 'EXPRO (مياه غير صالحة للشرب)', 'water|power': 'EXPRO', 'water|light': 'EXPRO', 'water|tele': 'EXPRO', 'water|gas': 'EXPRO' };
  const P0 = { vertLat: 0.3, vert: 0.5, vertAny: 0.3, onLine: 0.5, structGap: 1, hydPanel: 3, panelFront: 1.5, kerb: 0.3, minRun: 4, crossAng: 45, hydKerb: 10, hydBld: 15 };
  const SRC_P = { vert: 'EXPRO 2.9.1.1', hydKerb: 'EXPRO 2.9.6.1', hydBld: 'EXPRO 2.9.6.1' };
  // minimum cover to the top of the pipe (m) — EXPRO: water 1.0 (max 2.0) · gravity sewer 1.0 · storm 1.2 · irrigation 0.9
  const COVER0 = { water: [1, 2], sewer: [1, 6], storm: [1.2, 4], irrig: [0.9, null] };
  const cfg = () => { let u = {}; try { u = JSON.parse(GV.store.get('gv_clashcfg') || '{}'); } catch (e) { } return { clr: Object.assign({}, CLR0, u.clr || {}), p: Object.assign({}, P0, u.p || {}), cover: Object.assign({}, COVER0, u.cover || {}), notes: u.notes || [] }; };
  const clrOf = (C, a, b) => { const k1 = a + '|' + b, k2 = b + '|' + a; return C.clr[k1] != null ? C.clr[k1] : C.clr[k2] != null ? C.clr[k2] : C.clr['*']; };
  /* ---------- projects ---------- */
  const PJ = () => { try { return JSON.parse(GV.store.get('gv_projects') || '[]'); } catch (e) { return []; } };
  const savePJ = a => { GV.store.set('gv_projects', JSON.stringify(a)); if (GV.onDirty) GV.onDirty(); };
  const active = () => GV.store.get('gv_proj') || '';
  GV.projState = () => ({ list: PJ(), active: active() });
  GV.projApply = st => { if (st && Array.isArray(st.list)) { GV.store.set('gv_projects', JSON.stringify(st.list)); if (st.active) GV.store.set('gv_proj', st.active); } };
  const allLayers = () => GV.sources.filter(s => s.id !== 'qc' && s.id !== 'field' && s.id !== 'clash' && !(GV.superseded && GV.superseded(s))).flatMap(s => s.layers.map(l => ({ l, s }))).filter(x => x.l.features && x.l.features.length && x.l.leaf);
  const members = pid => allLayers().filter(x => x.l.proj === pid);
  /* ---------- geometry (local metres around the project) ---------- */
  let O = null; const toM = c => [(c[0] - O[0]) * O[2], (c[1] - O[1]) * 110540]; const toLL = m => [m[0] / O[2] + O[0], m[1] / 110540 + O[1]];
  const wg = f => f.wgs && f.wgs.geometry;
  const linesOf = g => !g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
  const ringsOf = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map(p => p[0]) : g.type === 'LineString' && g.coordinates.length > 3 && g.coordinates[0][0] === g.coordinates[g.coordinates.length - 1][0] && g.coordinates[0][1] === g.coordinates[g.coordinates.length - 1][1] ? [g.coordinates] : [];
  const inRing = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (((r[i][1] > p[1]) !== (r[j][1] > p[1])) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0; return [Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy), t]; };
  const segX = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]]; const den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-12) return null; const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null; };
  class Grid { constructor(c) { this.c = c; this.m = new Map(); } add(x0, y0, x1, y1, v) { const c = this.c; for (let i = Math.floor(Math.min(x0, x1) / c); i <= Math.floor(Math.max(x0, x1) / c); i++) for (let j = Math.floor(Math.min(y0, y1) / c); j <= Math.floor(Math.max(y0, y1) / c); j++) { const k = i + ',' + j; let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(v); } }
    near(x, y, r) { const c = this.c, out = new Set(); for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((y - r) / c); j <= Math.floor((y + r) / c); j++) { const a = this.m.get(i + ',' + j); if (a) a.forEach(v => out.add(v)); } return out; } }
  const num = v => { if (v == null || v === '') return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
  const pick = (p, re) => { const k = Object.keys(p || {}).find(x => re.test(x)); return k ? num(p[k]) : null; };
  const RE = { si: /^(start_?pipe_?elevation|startpipeelevation|us_?(pipe_?)?il|us_?inv(ert)?(_?level)?|start_?inv(ert)?(_?level)?|start_?il|upstream_?invert)$/i, ei: /^(end_?pipe_?elevation|endpipeelevation|ds_?(pipe_?)?il|ds_?inv(ert)?(_?level)?|end_?inv(ert)?(_?level)?|end_?il|downstream_?invert)$/i, dia: /^(diameter|dia|nominal_?dia(meter)?|size|pipe_?size|قطر)$/i, depth: /^(depth|عمق|burial_?depth|laying_?depth|invert_?depth)$/i, cover: /^(cover|cover_?depth|soil_?cover|غطا|غطاء)$/i, od: /^(outer_?diameter|outerdiameter|od|o_?d)$/i, gl: /^(ground_?elevation|gl|ground_?level|cover_?level)$/i, sg: /^(start_?pipe_?ground_?elevation|startpipegroundelevation|us_?gl|start_?gl|us_?ground(_?level)?)$/i, eg: /^(end_?pipe_?ground_?elevation|endpipegroundelevation|ds_?gl|end_?gl|ds_?ground(_?level)?)$/i, id: /^(facilityid|facility_?id|asset_?id|name|label|tag|id|objectid)$/i };
  const fid = (l, f) => { const p = f.properties || {}; const k = Object.keys(p).find(x => RE.id.test(x)); return l.name + (k ? ' #' + p[k] : ''); };

  /* ---------- the checker ---------- */
  let lastKeys = new Set(), mk = null;
  function run(pid, quiet) {
    const C = cfg(); const M = members(pid); if (!M.length) { if (!quiet) GV.toast('ضيف طبقات للمشروع الأول'); return null; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; M.forEach(({ l }) => l.features.forEach(f => { const g = wg(f); if (!g) return; const w = c => { if (typeof c[0] === 'number') { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else c.forEach(w); }; w(g.coordinates); }));
    O = [(x0 + x1) / 2, (y0 + y1) / 2]; O[2] = Math.cos(O[1] * Math.PI / 180) * 111320;
    const LN = [], PT = [], ZN = [], KB = [];
    M.forEach(({ l }) => { const d = discStrong(l.name) || l.disc || discOf(l.name), role = l.prole || 'auto', st = l.stage || 'design';
      l.features.forEach(f => { const g = wg(f); if (!g) return;
        if ((d === 'land' || d === 'bld' || d === 'road') && role !== 'skip') { ringsOf(g).forEach(r => ZN.push({ l, f, d, r: r.map(toM) })); if (d === 'land' || d === 'road') { /* edges of open landscape/road lines are kerbs too */ } if (!ringsOf(g).length && /Line/.test(g.type) && d !== 'bld') linesOf(g).forEach(c => KB.push({ l, f, d, c: c.map(toM) })); return; }
        if (d === 'kerb') { linesOf(g).forEach(c => KB.push({ l, f, d, c: c.map(toM) })); ringsOf(g).forEach(r => KB.push({ l, f, d, c: r.map(toM) })); return; }
        if (role === 'skip') return;
        if (g.type === 'Point' || g.type === 'MultiPoint') { const c = g.type === 'Point' ? g.coordinates : g.coordinates[0]; if (f.properties && f.properties.Text != null) return; PT.push({ l, f, d, st, t: typeOf(l, f), p: toM(c) }); return; }
        linesOf(g).forEach(c => { if (c.length < 2) return; const m = c.map(toM); let L = 0; const cum = [0]; for (let i = 1; i < m.length; i++) { L += Math.hypot(m[i][0] - m[i - 1][0], m[i][1] - m[i - 1][1]); cum.push(L); }
          const p = f.properties || {}; const dia = pick(p, RE.dia), od = pick(p, RE.od); const mm = v => v ? (v > 20 ? v / 1000 : v) : null;
          const o = { l, f, d, st, c: m, cum, L, si: pick(p, RE.si), ei: pick(p, RE.ei), sg: pick(p, RE.sg), eg: pick(p, RE.eg), dia: mm(dia), od: mm(od) || mm(dia), depth: pick(p, RE.depth), cover: pick(p, RE.cover), cable: d === 'power' || d === 'light' || d === 'tele', lat: /lateral|service|hc|connection|وصل|house/i.test(l.name) };
          // levels the way they come: absolute inverts, or depths below the ground written in the invert fields, or only ground + depth/cover
          const gs = o.sg, ge = o.eg != null ? o.eg : o.sg; o.lvSrc = null;
          if (o.si != null && o.ei != null) { if (gs != null && ge != null && Math.abs(o.si) < 30 && Math.abs(o.ei) < 30 && gs > 50) { o.si = gs - Math.abs(o.si); o.ei = ge - Math.abs(o.ei); o.lvSrc = 'منسوب الأرض − العمق المكتوب في حقل القاع'; } else o.lvSrc = 'مناسيب القاع'; }
          else if (gs != null && ge != null && o.depth != null && o.depth > 0 && o.depth < 15) { o.si = gs - o.depth; o.ei = ge - o.depth; o.lvSrc = 'منسوب الأرض − عمق القاع'; }
          else if (gs != null && ge != null && o.cover != null && o.cover > 0 && o.cover < 15) { o.si = gs - o.cover - (o.od || 0); o.ei = ge - o.cover - (o.od || 0); o.lvSrc = 'منسوب الأرض − الغطا − القطر'; }
          // implausible levels (zero, typos, another datum) are not used
          if (o.si != null && gs != null && (o.si > gs + 0.5 || o.si < gs - 20)) { o.si = o.ei = null; o.badLv = true; } if (o.ei != null && ge != null && (o.ei > ge + 0.5 || o.ei < ge - 20)) { o.si = o.ei = null; o.badLv = true; }
          LN.push(o); }); }); });
    // clashes in one list; data-quality notes, design checks and advice in a separate list
    const NOTCLASH = new Set(['PAR', 'XNOLV', 'BADLV', 'GLDIFF', 'COVER', 'DRIFT', 'HYDKERB', 'XANG', 'XCABLE', 'XOK']);
    const out = [], notes = []; const add = (sev, code, msg, ll, a, b) => (NOTCLASH.has(code) ? notes : out).push({ sev, code, msg, ll: toLL(ll), ga: a && a.f && a.f.wgs ? a.f.wgs.geometry : null, gb: b && b.f && b.f.wgs ? b.f.wgs.geometry : null, a: a ? fid(a.l, a.f) : '', b: b ? fid(b.l, b.f) : '', key: code + '|' + (a ? fid(a.l, a.f) : '') + '|' + (b ? fid(b.l, b.f) : '') + '|' + Math.round(ll[0]) + ',' + Math.round(ll[1]) });
    // segment grid of network lines
    const SG = new Grid(10); LN.forEach((o, oi) => { for (let i = 1; i < o.c.length; i++) SG.add(o.c[i - 1][0], o.c[i - 1][1], o.c[i][0], o.c[i][1], [oi, i]); });
    const glAt = (o, i, t) => { if (o.sg == null) return null; const e = o.eg != null ? o.eg : o.sg; if (!o.L) return o.sg; const s = (o.cum[i - 1] + t * (o.cum[i] - o.cum[i - 1])) / o.L; return o.sg + (e - o.sg) * s; };
    const levelAt = (o, i, t) => { if (o.si == null || o.ei == null || !o.L) return null; const s = (o.cum[i - 1] + t * (o.cum[i] - o.cum[i - 1])) / o.L; return o.si + (o.ei - o.si) * s; };
    LN.filter(o => o.badLv).slice(0, 200).forEach(o => add('warn', 'BADLV', 'مناسيب خط ' + DISC[o.d].replace(/^\S+\s/, '') + ' مش منطقية مع منسوب الأرض (أعلى من الأرض أو أعمق من 20 م) — اتجاهلت في المقارنة', o.c[Math.floor(o.c.length / 2)], o, null));
    // 1) crossings
    const seenX = new Set();
    LN.forEach((A, ai) => { for (let i = 1; i < A.c.length; i++) { const a = A.c[i - 1], b = A.c[i];
      SG.near((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 1).forEach(([bi, j]) => { if (bi <= ai) return; const B = LN[bi]; if (B.d === A.d || (A.st !== B.st && A.d === B.d)) return; if (!NETS.includes(A.d) || !NETS.includes(B.d)) return;
        const r = segX(a, b, B.c[j - 1], B.c[j]); if (!r) return; const P = [a[0] + r[0] * (b[0] - a[0]), a[1] + r[0] * (b[1] - a[1])]; const k = ai + ':' + bi + ':' + Math.round(P[0]) + ':' + Math.round(P[1]); if (seenX.has(k)) return; seenX.add(k);
        const u = [b[0] - a[0], b[1] - a[1]], v = [B.c[j][0] - B.c[j - 1][0], B.c[j][1] - B.c[j - 1][1]]; const ang = Math.acos(Math.min(1, Math.abs(u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1))) * 180 / Math.PI;
        const nm = o => DISC[o.d].replace(/^\S+\s/, '');
        const ia = levelAt(A, i, r[0]), ib = levelAt(B, j, r[1]);
        const pair = [A.d, B.d].sort().join('|');
        if ((pair === 'sewer|water' || pair === 'storm|water' || pair === 'irrig|sewer')) { const W = A.d === 'water' || A.d === 'irrig' ? A : B, S = W === A ? B : A; const iw = W === A ? ia : ib, is = W === A ? ib : ia;
          if (iw != null && is != null) { const crownS = is + (S.od || 0); const gap = iw - crownS; const gW = W === A ? glAt(A, i, r[0]) : glAt(B, j, r[1]), gS = S === A ? glAt(A, i, r[0]) : glAt(B, j, r[1]);
            const dTxt = ' — قاع ' + nm(W) + ' ' + iw.toFixed(2) + (gW != null ? ' (عمق ' + (gW - iw).toFixed(2) + ' من الأرض)' : '') + ' · راسم ' + nm(S) + ' ' + crownS.toFixed(2) + (gS != null ? ' (عمق ' + (gS - crownS).toFixed(2) + ')' : '') + ' · قطر خارجي ' + nm(S) + ' ' + ((S.od || 0) * 1000).toFixed(0) + ' مم';
            if (gW != null && gS != null && Math.abs(gW - gS) > 0.5) add('warn', 'GLDIFF', 'منسوب الأرض عند التقاطع مختلف بين ' + nm(W) + ' (' + gW.toFixed(2) + ') و' + nm(S) + ' (' + gS.toFixed(2) + ') بـ ' + Math.abs(gW - gS).toFixed(2) + ' م — اتأكد إن الشبكتين على نفس المرجع (Datum) قبل ما تعتمد المسافة الرأسية', P, W, S);
            const kn = o => (o.lat ? 'توصيلة ' : 'خط ') + nm(o); const req = (W.lat || S.lat) ? C.p.vertLat : C.p.vert;
            if (iw < is) add('err', 'WUNDER', kn(W) + ' جاي تحت ' + kn(S) + ' عند التقاطع' + dTxt + ' — المية لازم تعدّي فوق', P, W, S);
            else if (gap < 0) add('err', 'VGAP', kn(W) + ' فوق ' + kn(S) + ' بس الماسورتين متداخلين ' + (-gap).toFixed(2) + ' م (قاع ' + nm(W) + ' أوطى من راسم ' + nm(S) + ')' + dTxt, P, W, S);
            }
          else add('warn', 'XNOLV', 'تقاطع ' + nm(W) + ' مع ' + nm(S) + ' ومفيش مناسيب — اتأكد إن المية فوق بـ ' + C.p.vert + ' م على الأقل', P, W, S); }
        else if (ia != null && ib != null && !A.cable && !B.cable) { const top = ia > ib ? A : B, bot = top === A ? B : A; const it = Math.max(ia, ib), ibt = Math.min(ia, ib); const gap = it - (ibt + (bot.od || 0)); const gT = top === A ? glAt(A, i, r[0]) : glAt(B, j, r[1]), gB = bot === A ? glAt(A, i, r[0]) : glAt(B, j, r[1]); if (gT != null && gB != null && Math.abs(gT - gB) > 0.5) add('warn', 'GLDIFF', 'منسوب الأرض عند التقاطع مختلف بين ' + nm(A) + ' و' + nm(B) + ' بـ ' + Math.abs(gT - gB).toFixed(2) + ' م — راجع المرجع (Datum)', P, A, B); if (gap < 0) add('err', 'VGAP', 'تقاطع ' + nm(top) + ' و' + nm(bot) + ' والماسورتين متداخلين ' + (-gap).toFixed(2) + ' م: قاع ' + nm(top) + ' (' + it.toFixed(2) + ') أوطى من راسم ' + nm(bot) + ' (' + (ibt + (bot.od || 0)).toFixed(2) + ')', P, A, B); }
        if (A.cable || B.cable) add('warn', 'XCABLE', 'كيبل ' + nm(A.cable ? A : B) + ' بيقاطع ' + nm(A.cable ? B : A) + ' — محتاج جلبة/حماية (Sleeve) وبلاطات تحذير عند التقاطع', P, A, B);
        else if (!A.cable && !B.cable && ia == null && ib == null && !/water|sewer|storm/.test(pair)) add('warn', 'XNOLV', 'تقاطع ' + nm(A) + ' مع ' + nm(B) + ' من غير مناسيب — راجع المسافة الرأسية', P, A, B);
        if (ang < C.p.crossAng) add('warn', 'XANG', 'التقاطع بين ' + nm(A) + ' و' + nm(B) + ' بزاوية ' + ang.toFixed(0) + '° — الأفضل يكون قريب من العمودي (≥ ' + C.p.crossAng + '°)', P, A, B);
      }); } });
    // 2) parallel runs closer than the clearance
    const maxC = Math.max(...Object.values(C.clr));
    LN.forEach((A, ai) => { if (!NETS.includes(A.d)) return; const run_ = new Map();
      const step = 2; for (let i = 1; i < A.c.length; i++) { const a = A.c[i - 1], b = A.c[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0; s < L; s += step) { const p = [a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L];
        SG.near(p[0], p[1], maxC).forEach(([bi, j]) => { if (bi === ai) return; const B = LN[bi]; if (B.d === A.d || !NETS.includes(B.d) || bi < ai) return; const lim = clrOf(C, A.d, B.d); const [dd] = segD(p, B.c[j - 1], B.c[j]); if (dd >= lim || dd < 0.05) return;
          const u = [b[0] - a[0], b[1] - a[1]], v = [B.c[j][0] - B.c[j - 1][0], B.c[j][1] - B.c[j - 1][1]]; const cs = Math.abs(u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1); if (cs < 0.9) return;
          const r = run_.get(bi) || { n: 0, min: 9, p, lim }; r.n++; if (dd < r.min) { r.min = dd; r.p = p; } run_.set(bi, r); }); } }
      run_.forEach((r, bi) => { const B = LN[bi]; if (r.n * step < C.p.minRun) return; if (A.lat || B.lat) return; add(r.min < r.lim / 2 ? 'err' : 'warn', 'PAR', 'خط ' + DISC[A.d].replace(/^\S+\s/, '') + ' ماشي جنب خط ' + DISC[B.d].replace(/^\S+\s/, '') + ' بمسافة ' + r.min.toFixed(2) + ' م لمسافة ~' + (r.n * step) + ' م — الحد الأدنى ' + r.lim + ' م', r.p, A, B); }); });
    // 3) structures
    const PG = new Grid(5); PT.forEach((o, i) => PG.add(o.p[0], o.p[1], o.p[0], o.p[1], i));
    const KG = new Grid(10); KB.forEach((o, oi) => { for (let i = 1; i < o.c.length; i++) KG.add(o.c[i - 1][0], o.c[i - 1][1], o.c[i][0], o.c[i][1], [oi, i]); });
    const ZG = new Grid(25); ZN.forEach((z, zi) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; z.r.forEach(p => { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); }); z.bb = [a, b, c, d]; ZG.add(a, b, c, d, zi); });
    PT.forEach((A, i) => { const nmA = TYPE_AR[A.t] + ' ' + DISC[A.d].replace(/^\S+\s/, '');
      // a. another network's structure too close / hydrant in front of a panel
      PG.near(A.p[0], A.p[1], Math.max(C.p.hydPanel, C.p.panelFront, C.p.structGap)).forEach(j => { if (j <= i) return; const B = PT[j]; if (B.d === A.d) return; const dd = Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1]); const nmB = TYPE_AR[B.t] + ' ' + DISC[B.d].replace(/^\S+\s/, '');
        if ((A.t === 'hydrant' && B.t === 'panel') || (A.t === 'panel' && B.t === 'hydrant')) { if (dd < C.p.hydPanel) add('err', 'HYDPNL', 'حنفية حريق قدام/جنب لوحة كهربا (' + dd.toFixed(2) + ' م) — لازم ' + C.p.hydPanel + ' م على الأقل', A.p, A, B); return; }
        if ((A.t === 'panel' || B.t === 'panel') && dd < C.p.panelFront) { add('err', 'PNLFRONT', nmA + ' و' + nmB + ' قريبين من بعض ' + dd.toFixed(2) + ' م — هيقفل مساحة فتح/صيانة اللوحة (' + C.p.panelFront + ' م)', A.p, A, B); return; }
        if (dd < C.p.structGap) add('err', 'STRUCT', nmA + ' و' + nmB + ' فوق بعض تقريباً (' + dd.toFixed(2) + ' م)', A.p, A, B); });
      // b. on top of another network's line
      SG.near(A.p[0], A.p[1], C.p.onLine).forEach(([bi, j]) => { const B = LN[bi]; if (B.d === A.d || !NETS.includes(B.d)) return; const [dd] = segD(A.p, B.c[j - 1], B.c[j]); if (dd < C.p.onLine) add('err', 'ONLINE', nmA + ' جاي فوق خط ' + DISC[B.d].replace(/^\S+\s/, '') + ' (' + dd.toFixed(2) + ' م)', A.p, A, B); });
      // c. on the kerb
      KG.near(A.p[0], A.p[1], C.p.kerb).forEach(([ki, j]) => { const K = KB[ki]; const [dd] = segD(A.p, K.c[j - 1], K.c[j]); if (dd < C.p.kerb) add('err', 'KERB', nmA + ' جاي على البلدورة (' + dd.toFixed(2) + ' م من خطها)', A.p, A, K); });
      // d. inside landscape / building / road
      ZG.near(A.p[0], A.p[1], 0).forEach(zi => { const z = ZN[zi]; if (A.p[0] < z.bb[0] || A.p[0] > z.bb[2] || A.p[1] < z.bb[1] || A.p[1] > z.bb[3] || !inRing(A.p, z.r)) return;
        if (z.d === 'land') add(A.t === 'hydrant' ? 'err' : 'warn', 'LAND', nmA + ' داخل اللاندسكيب' + (A.t === 'hydrant' ? ' — حنفية الحريق لازم تبقى ظاهرة ومش مستخبية في الزرع' : ''), A.p, A, z); else if (z.d === 'bld') add('err', 'BLD', nmA + ' داخل حدود مبنى/قطعة', A.p, A, z); });
    });
    // 4) network lines through buildings
    LN.forEach(A => { if (!NETS.includes(A.d)) return; const hit = new Set(); for (let i = 1; i < A.c.length; i++) { const L = Math.hypot(A.c[i][0] - A.c[i - 1][0], A.c[i][1] - A.c[i - 1][1]); for (let s = 0; s <= L; s += 2) { const p = [A.c[i - 1][0] + (A.c[i][0] - A.c[i - 1][0]) * s / (L || 1), A.c[i - 1][1] + (A.c[i][1] - A.c[i - 1][1]) * s / (L || 1)];
      ZG.near(p[0], p[1], 0).forEach(zi => { const z = ZN[zi]; if (z.d !== 'bld' || hit.has(zi) || p[0] < z.bb[0] || p[0] > z.bb[2] || p[1] < z.bb[1] || p[1] > z.bb[3] || !inRing(p, z.r)) return; hit.add(zi); add('err', 'LBLD', 'خط ' + DISC[A.d].replace(/^\S+\s/, '') + ' داخل حدود مبنى/قطعة', p, A, z); }); } } });
    // 4b) cover depth (needs invert + ground levels on the pipe)
    LN.forEach(A => { const cv = C.cover[A.d]; if (!cv || A.lat || A.si == null || A.ei == null || A.sg == null || A.eg == null) return; const dd = A.od || A.dia || 0;
      [[A.sg - (A.si + dd), A.c[0], 'البداية'], [A.eg - (A.ei + dd), A.c[A.c.length - 1], 'النهاية']].forEach(([cov, p, w]) => { if (cov < 0 || cov > 30) return;
        if (cov < cv[0]) add('err', 'COVER', 'غطا خط ' + DISC[A.d].replace(/^\S+\s/, '') + ' عند ' + w + ' ' + cov.toFixed(2) + ' م — أقل من ' + cv[0] + ' م', p, A, null);
        else if (cv[1] != null && cov > cv[1]) add('warn', 'COVER', 'خط ' + DISC[A.d].replace(/^\S+\s/, '') + ' عميق عند ' + w + ': غطا ' + cov.toFixed(2) + ' م — أكتر من ' + cv[1] + ' م', p, A, null); }); });
    // 4c) fire hydrants: within reach of the kerb, away from buildings
    const hyd = PT.filter(o => o.t === 'hydrant'); if (hyd.length && KB.length) hyd.forEach(A => { let best = Infinity; KG.near(A.p[0], A.p[1], C.p.hydKerb + 5).forEach(([ki, j]) => { const K = KB[ki]; const [dd] = segD(A.p, K.c[j - 1], K.c[j]); if (dd < best) best = dd; }); if (best > C.p.hydKerb) add('warn', 'HYDKERB', 'حنفية حريق بعيدة عن البلدورة/الطريق ' + (best === Infinity ? 'أكتر من ' + (C.p.hydKerb + 5) : best.toFixed(1)) + ' م — الحد الأقصى ' + C.p.hydKerb + ' م', A.p, A, null); });
    if (hyd.length) hyd.forEach(A => { ZG.near(A.p[0], A.p[1], C.p.hydBld).forEach(zi => { const z = ZN[zi]; if (z.d !== 'bld') return; let dmin = Infinity; for (let i = 1; i < z.r.length; i++) dmin = Math.min(dmin, segD(A.p, z.r[i - 1], z.r[i])[0]); if (dmin < C.p.hydBld && !inRing(A.p, z.r)) add('warn', 'HYDBLD', 'حنفية حريق على بعد ' + dmin.toFixed(1) + ' م من مبنى — المطلوب ' + C.p.hydBld + ' م على الأقل', A.p, A, z); }); });
    // 5) shop drawing / as-built drifting from the design
    const byD = {}; LN.concat(PT.map(p => Object.assign({ c: [p.p] }, p))).forEach(o => { (byD[o.d + '|' + o.st] = byD[o.d + '|' + o.st] || []).push(o); });
    Object.keys(byD).filter(k => !/\|design$/.test(k)).forEach(k => { const d = k.split('|')[0]; const D = byD[d + '|design']; if (!D) return; const DG = new Grid(10); D.forEach((o, oi) => { if (o.c.length === 1) DG.add(o.c[0][0], o.c[0][1], o.c[0][0], o.c[0][1], [oi, 0]); else for (let i = 1; i < o.c.length; i++) DG.add(o.c[i - 1][0], o.c[i - 1][1], o.c[i][0], o.c[i][1], [oi, i]); });
      byD[k].forEach(o => { const pts = o.c.length === 1 ? o.c : o.c.filter((p, i) => i === 0 || i === o.c.length - 1); pts.forEach(p => { let best = Infinity; DG.near(p[0], p[1], 3).forEach(([oi, i]) => { const q = D[oi]; const dd = i === 0 ? Math.hypot(p[0] - q.c[0][0], p[1] - q.c[0][1]) : segD(p, q.c[i - 1], q.c[i])[0]; if (dd < best) best = dd; }); if (best > 1) add('warn', 'DRIFT', (STAGE[o.st] || o.st) + ' ' + DISC[d].replace(/^\S+\s/, '') + ' بعيد عن التصميم ' + (best === Infinity ? 'أكتر من 3' : best.toFixed(2)) + ' م', p, o, null); }); }); });
    // de-duplicate, mark new
    const uniq = new Map(); out.forEach(r => { if (!uniq.has(r.key)) uniq.set(r.key, r); }); const R = [...uniq.values()];
    const prev = lastKeys; R.forEach(r => { r.isNew = prev.size > 0 && !prev.has(r.key); }); lastKeys = new Set(R.map(r => r.key));
    R.sort((a, b) => ({ err: 0, warn: 1, info: 2 })[a.sev] - ({ err: 0, warn: 1, info: 2 })[b.sev]);
    const un = new Map(); notes.forEach(r => { if (!un.has(r.key)) un.set(r.key, r); }); const N = [...un.values()].filter(r => r.code !== 'XOK');
    GV.clashLast = { pid, R, N, at: new Date(), n: { L: LN.length, P: PT.length, Z: ZN.length, K: KB.length } };
    draw(R); return GV.clashLast;
  }
  // short words for the label on the map
  const TAGS = { WUNDER: 'مياه تحت صرف', VGAP: 'مواسير متداخلة', PAR: 'خطين قريبين', HYDPNL: 'حنفية جنب لوحة', PNLFRONT: 'قدام اللوحة', STRUCT: 'عنصرين فوق بعض', ONLINE: 'عنصر فوق خط', KERB: 'على البلدورة', LAND: 'جوه اللاندسكيب', BLD: 'جوه مبنى', LBLD: 'خط جوه مبنى', HYDBLD: 'حنفية قريبة من مبنى', XNOLV: 'تقاطع من غير مناسيب', BADLV: 'مناسيب غلط', GLDIFF: 'منسوب أرض مختلف', COVER: 'غطا قليل', DRIFT: 'بعيد عن التصميم', HYDKERB: 'حنفية بعيدة عن الطريق', XANG: 'زاوية تقاطع', XCABLE: 'كيبل بيقاطع' };
  const shortOf = r => { const m = r.msg.match(/(-?\d+(?:\.\d+)?)\s*م\b/); return (TAGS[r.code] || r.code) + (m && !/WUNDER/.test(r.code) ? ' · ' + m[1] + ' م' : ''); };
  let lab = null;
  // the long message as short lines under each other
  const lines = m => String(m).split(/\s+—\s+|\s+·\s+|،\s+(?=بس)/).map(x => x.trim()).filter(Boolean).map(x => '<div class="cl-ln">' + x + '</div>').join('');
  function draw(R) {
    if (mk) GV.map.removeLayer(mk); mk = L.layerGroup().addTo(GV.map); if (lab) GV.map.removeLayer(lab); lab = L.layerGroup();
    R.filter(r => r.sev !== 'info').forEach(r => { const note = (GV.clashLast && GV.clashLast.N || []).indexOf(r) >= 0; const c = note ? '#38bdf8' : r.sev === 'err' ? '#e53935' : '#fb8c00';
      const cm = L.circleMarker([r.ll[1], r.ll[0]], { radius: r.isNew ? 11 : 8, color: c, weight: r.isNew ? 4 : 2.5, fill: true, fillOpacity: 0.2 }).bindTooltip('<b>' + (note ? '🛠 ' : r.sev === 'err' ? '⛔ ' : '⚠️ ') + shortOf(r) + '</b>' + lines(r.msg), { className: 'cl-tip' }).addTo(mk); cm.on('click', () => flash(r));
      // a label you can read straight off the map, without the table
      L.marker([r.ll[1], r.ll[0]], { interactive: true, icon: L.divIcon({ className: 'cl-lab', html: '<span style="border-color:' + c + '">' + (note ? '🛠 ' : r.sev === 'err' ? '⛔ ' : '⚠️ ') + shortOf(r) + '</span>', iconSize: null, iconAnchor: [-10, 12] }) }).on('click', () => flash(r)).addTo(lab); });
    const upd = () => { if (!mk || !lab) return; if (GV.map.getZoom() >= 17) { if (!GV.map.hasLayer(lab)) lab.addTo(GV.map); } else if (GV.map.hasLayer(lab)) GV.map.removeLayer(lab); };
    GV.map.off('zoomend', draw._z); draw._z = upd; GV.map.on('zoomend', upd); upd();
  }
  // select from the table (or the map) → fly there and flash the problem and the lines involved
  let fl = null, flT = null;
  function flash(r) { if (fl) GV.map.removeLayer(fl); clearTimeout(flT); fl = L.layerGroup().addTo(GV.map);
    [r.ga, r.gb].filter(Boolean).forEach((g, i) => L.geoJSON({ type: 'Feature', geometry: g }, { style: { color: i ? '#fde047' : '#22d3ee', weight: 9, opacity: 0.95, className: 'cl-flash-line' }, pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 12, color: '#fde047', weight: 4, className: 'cl-flash-line' }) }).addTo(fl));
    L.marker([r.ll[1], r.ll[0]], { interactive: false, icon: L.divIcon({ className: 'cl-ring', html: '<i></i><i></i><i></i>', iconSize: [10, 10] }) }).addTo(fl);
    L.popup({ className: 'cl-pop', offset: [0, -14], autoPan: false, maxWidth: 270, minWidth: 200 }).setLatLng([r.ll[1], r.ll[0]]).setContent('<b>' + (r.sev === 'err' ? '⛔ ' : '⚠️ ') + shortOf(r) + '</b>' + lines(r.msg) + '<div class="cl-ids">' + r.a + (r.b ? '<br>↔ ' + r.b : '') + '</div>').openOn(GV.map);
    const shp = document.querySelector('.sheet.open:not(.dock)'); const sw = shp && window.innerWidth > 760 ? shp.getBoundingClientRect().width : 0; GV.map.flyTo([r.ll[1], r.ll[0]], Math.max(GV.map.getZoom(), 19), { duration: 0.8 }); if (sw) GV.map.once('moveend', () => GV.map.panBy([sw / 2, 0], { animate: true })); flT = setTimeout(() => { if (fl) { GV.map.removeLayer(fl); fl = null; } }, 6000); }
  GV.clashFlash = flash;

  GV.runClash = run;

  /* ---------- clearances written on the drawings (CAD notes / texts) ---------- */
  const KW = { water: /water|potable|w\.?m\b|مياه|مية|ماء/i, sewer: /sewer|sanitary|waste|s\.?s\b|صرف/i, storm: /storm|drain|سيول|أمطار|امطار/i, power: /power|elec|cable|l\.?v\b|m\.?v\b|كهرب|كابل|كيبل/i, tele: /tele|comm|fib|اتصالات/i, gas: /gas|غاز/i, irrig: /irrig|tse|treated|ري\b/i, light: /light|إنارة|انارة/i };
  function scanNotes(pid) { const out = [], seen = new Set(); const re = /(clear(ance)?|separat|distance|spacing|apart|offset|min(imum)?\.?\s|فاصل|مسافة|المسافة|يبعد|بعد)/i, nre = /(\d+(?:[.,]\d+)?)\s*(mm|cm|m\b|م\b|مم|سم|متر|مللي)/gi;
    members(pid).forEach(({ l }) => l.features.forEach(f => { const p = f.properties || {}; const t = p.Text != null ? String(p.Text) : null; if (!t || t.length < 8 || !re.test(t)) return; const tt = t.replace(/\\P|\{|\}|\\[A-Za-z][^;]*;/g, ' ').replace(/\s+/g, ' ').trim(); if (seen.has(tt)) return; seen.add(tt);
      let m, vals = []; nre.lastIndex = 0; while ((m = nre.exec(tt))) { let v = parseFloat(m[1].replace(',', '.')); const u = m[2].toLowerCase(); if (/mm|مم|مللي/.test(u)) v /= 1000; else if (/cm|سم/.test(u)) v /= 100; if (v > 0 && v <= 20) vals.push(v); } if (!vals.length) return;
      const nets = Object.keys(KW).filter(k => KW[k].test(tt)); let key = null; const v = vals[0];
      if (nets.length >= 2) { const k2 = nets.slice(0, 2).join('|'), k3 = nets.slice(0, 2).reverse().join('|'); key = CLR0[k2] != null ? k2 : CLR0[k3] != null ? k3 : null; if (/vert|رأس|راس|above|below|فوق|تحت|cross|تقاطع/i.test(tt) && /water|مياه|مية/i.test(tt) && /sewer|storm|صرف|سيول/i.test(tt)) key = 'p.vert'; }
      out.push({ text: tt, val: +v.toFixed(3), key, layer: l.name }); })); return out; }
  GV.clashNotes = scanNotes;

  /* ---------- UI ---------- */
  const sh = el('div', 'sheet panel right'); sh.id = 'clashSheet';
  sh.innerHTML = '<div class="grab"></div><div class="sh-head"><h2>🏗 المشروع وفحص التعارضات</h2><button class="icon-btn" data-close>✕</button></div><div class="sh-body" id="clashBody"></div>';
  document.body.appendChild(sh); sh.querySelector('[data-close]').onclick = () => sh.classList.remove('open');
  const opt = (sel, v, t) => { const o = el('option', null, t); o.value = v; sel.appendChild(o); };
  function render() {
    const b = $('#clashBody'); b.textContent = ''; const list = PJ(); let pid = active(); if (pid && !list.some(p => p.id === pid)) pid = '';
    // 1) project
    const s1 = el('div', 'step'); s1.appendChild(el('b', null, '1 · المشروع'));
    const r1 = el('div', 'civ-g'); const ps = el('select'); opt(ps, '', list.length ? '— اختار مشروع —' : '— مفيش مشاريع لسه —'); list.forEach(p => opt(ps, p.id, p.name)); ps.value = pid; ps.onchange = () => { GV.store.set('gv_proj', ps.value); lastKeys = new Set(); render(); };
    const nm = el('input'); nm.placeholder = 'اسم مشروع جديد'; const nb = el('button', 'chip done', '➕ مشروع جديد');
    nb.onclick = () => { const n = nm.value.trim(); if (!n) return GV.toast('اكتب اسم المشروع'); const id = 'P' + Date.now().toString(36); list.push({ id, name: n, auto: true }); savePJ(list); GV.store.set('gv_proj', id); render(); };
    nm.addEventListener('keydown', e => { if (e.key === 'Enter') nb.click(); });
    const del = el('button', 'chip', '🗑 امسح المشروع'); del.disabled = !pid; del.title = 'بيمسح تعريف المشروع بس — الملفات والطبقات نفسها بتفضل زي ما هي';
    del.onclick = () => { const P0_ = list.find(p => p.id === pid); if (!P0_ || !confirm('تمسح مشروع «' + P0_.name + '»؟\nالطبقات والملفات مش هتتمسح — بس هتتشال من المشروع.')) return; GV.sources.forEach(src => src.layers.forEach(l => { if (l.proj === pid) l.proj = null; })); savePJ(list.filter(p => p.id !== pid)); GV.store.set('gv_proj', ''); if (GV.clashLast && GV.clashLast.pid === pid) { GV.clashLast = null; if (mk) { GV.map.removeLayer(mk); mk = null; } } lastKeys = new Set(); if (GV.onDirty) GV.onDirty(); GV.toast('اتمسح المشروع'); render(); };
    r1.append(ps, nm, nb, del); s1.appendChild(r1); b.appendChild(s1);
    if (!pid) { b.appendChild(el('p', 'muted small', 'اعمل مشروع (مثلاً "مشروع الفرسان")، وبعدين ضيف عليه كل الكاد والداتا: التصميم، الشوب دروينج، المنفذ، لكل الشبكات واللاندسكيب والبلدورة والمباني.')); GV.openSheet('#clashSheet'); return; }
    const P = list.find(p => p.id === pid);
    // 2) drawings in the project
    const s2 = el('div', 'step'); s2.appendChild(el('b', null, '2 · اللوحات والطبقات اللي في المشروع'));
    s2.appendChild(el('div', 'muted small', 'علّم الطبقات اللي تبع المشروع، والبرنامج بيعرف الشبكة لوحده من الاسم — صحّحها لو غلط. البلدورة واللاندسكيب والمباني بتتفحص كحدود.'));
    const A = allLayers(); const rows = el('div', 'cklist clash-groups'); rows.style.maxHeight = '380px';
    // groups as the user named them; layers outside any group are shown under their file name
    const gl = GV.groupsList ? GV.groupsList() : []; const inG = new Set(); const buckets = [];
    gl.forEach(g => { const xs = A.filter(x => g.layers.indexOf(x.l) >= 0); xs.forEach(x => inG.add(x.l)); if (xs.length) buckets.push({ name: '📁 ' + g.name, xs }); });
    const bySrc = new Map(); A.filter(x => !inG.has(x.l)).forEach(x => { if (!bySrc.has(x.s)) bySrc.set(x.s, []); bySrc.get(x.s).push(x); }); const singles = []; bySrc.forEach((xs, src) => { if (xs.length > 1) buckets.push({ name: '📄 ' + src.name, xs }); else singles.push(...xs); }); if (singles.length) buckets.push({ name: '📄 ملفات من غير جروب', xs: singles });
    const allCb = []; let lastIdx = null;
    const setL = (x, on, ds, st) => { const l = x.l; l.proj = on ? pid : (l.proj === pid ? null : l.proj); if (ds) l.disc = ds; if (st) l.stage = st; };
    const dirty = () => { if (GV.onDirty) GV.onDirty(); cnt(); };
    const cnt = () => { const n = A.filter(x => x.l.proj === pid).length; cntEl.textContent = 'في المشروع: ' + n + ' طبقة من ' + A.length; buckets.forEach(bk => { const k = bk.xs.filter(x => x.l.proj === pid).length; bk.cb.checked = k === bk.xs.length; bk.cb.indeterminate = k > 0 && k < bk.xs.length; bk.cn.textContent = k + '/' + bk.xs.length; }); };
    buckets.forEach(bk => { const det = el('details', 'clash-grp'); det.open = buckets.length <= 3; const sm = el('summary'); const gcb = el('input'); gcb.type = 'checkbox'; gcb.onclick = e => e.stopPropagation();
      gcb.onchange = () => { bk.xs.forEach(x => { setL(x, gcb.checked); x.cb.checked = gcb.checked; }); dirty(); };
      const gds = el('select'); opt(gds, '', 'الشبكة: زي ما هي'); Object.keys(DISC).forEach(k => opt(gds, k, DISC[k])); gds.onclick = e => e.stopPropagation(); gds.onchange = () => { if (!gds.value) return; bk.xs.forEach(x => { x.l.disc = gds.value; x.ds.value = gds.value; }); dirty(); };
      const gst = el('select'); opt(gst, '', 'المرحلة: زي ما هي'); Object.keys(STAGE).forEach(k => opt(gst, k, STAGE[k])); gst.onclick = e => e.stopPropagation(); gst.onchange = () => { if (!gst.value) return; bk.xs.forEach(x => { x.l.stage = gst.value; x.st.value = gst.value; }); dirty(); };
      const cn = el('small', 'muted'); bk.cb = gcb; bk.cn = cn; sm.append(gcb, el('b', null, bk.name), cn, gds, gst); det.appendChild(sm);
      bk.xs.forEach(x => { const { l, s } = x; const r = el('div', 'clash-row'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = l.proj === pid; const idx = allCb.length; allCb.push(x); x.cb = cb;
        const ds = el('select'); Object.keys(DISC).forEach(k => opt(ds, k, DISC[k])); ds.value = discStrong(l.name) || l.disc || discOf(l.name + ' ' + s.name); x.ds = ds;
        const st = el('select'); Object.keys(STAGE).forEach(k => opt(st, k, STAGE[k])); st.value = l.stage || (/shop|شوب/i.test(s.name) ? 'shop' : /as.?built|منفذ|asbuilt/i.test(s.name) ? 'asbuilt' : 'design'); x.st = st;
        // Shift = everything between the last click and this one gets the same state
        cb.onclick = e => { if (e.shiftKey && lastIdx != null) { const [i0, i1] = [Math.min(lastIdx, idx), Math.max(lastIdx, idx)]; for (let i = i0; i <= i1; i++) { allCb[i].cb.checked = cb.checked; setL(allCb[i], cb.checked, allCb[i].ds.value, allCb[i].st.value); } } else setL(x, cb.checked, ds.value, st.value); lastIdx = idx; dirty(); };
        ds.onchange = () => { l.disc = ds.value; dirty(); }; st.onchange = () => { l.stage = st.value; dirty(); };
        const n = el('span', null); n.append(el('b', null, l.name), el('small', 'muted', ' · ' + (s.name !== l.name && !/^📁/.test(bk.name) || bk.xs.length > 1 && /غير جروب/.test(bk.name) ? s.name + ' · ' : '') + l.features.length.toLocaleString('en')));
        r.append(cb, n, ds, st); det.appendChild(r); });
      rows.appendChild(det); });
    const r2 = el('div', 'mp-btns'); const cntEl = el('span', 'muted small');
    const al = el('button', 'chip', '☑️ علّم الكل'); al.onclick = () => { allCb.forEach(x => { x.cb.checked = true; setL(x, true, x.ds.value, x.st.value); }); dirty(); };
    const nn = el('button', 'chip', '⬜ إلغاء الكل'); nn.onclick = () => { allCb.forEach(x => { x.cb.checked = false; setL(x, false); }); dirty(); };
    const addF = el('button', 'chip done', '📂 ضيف كاد / داتا للمشروع'); addF.onclick = () => { GV._pickPending = added => { (added || []).forEach(src => src.layers.forEach(l => { l.proj = pid; l.disc = discOf(l.name + ' ' + src.name); l.stage = /shop|شوب/i.test(src.name) ? 'shop' : /as.?built|منفذ/i.test(src.name) ? 'asbuilt' : 'design'; })); if (GV.onDirty) GV.onDirty(); render(); setTimeout(() => go(true), 300); }; GV.pickData(); };
    r2.append(addF, al, nn, cntEl); s2.append(r2, el('div', 'muted small', '💡 دوس Shift وانت بتعلّم عشان تعلّم كل الطبقات اللي بين الاتنين مرة واحدة. ومن سطر الجروب تقدر تعلّم الجروب كله وتحدد شبكته ومرحلته مرة واحدة.'), rows); b.appendChild(s2); cnt();
    // 3) rules
    const C = cfg(); const s3 = el('details', 'step'); s3.appendChild(el('summary', null, '3 · المسافات والقواعد — جاهزة من المواصفات (مش محتاج تكتب حاجة)'));
    const g3 = el('div', 'clash-cfg');
    g3.appendChild(el('div', 'muted small', 'القيم دي متحطوطة جاهزة: اللي عليها 📘 من الدليل السعودي لتصميم المرافق (EXPRO — الدليل الوطني لإدارة المشروعات)، والباقي قيم تنسيق مرافق شائعة. ولو في لوحاتك ملاحظة فيها مسافة (زي MIN. CLEARANCE 500mm) البرنامج بيلقطها لوحده تحت. ولو المشروع له مواصفات خاصة عدّل الرقم بس.'));
    const save = () => { const u = { p: {}, clr: {}, cover: {}, notes: C.notes }; Object.keys(C.p).forEach(k => { if (C.p[k] !== P0[k]) u.p[k] = C.p[k]; }); Object.keys(C.clr).forEach(k => { if (C.clr[k] !== CLR0[k]) u.clr[k] = C.clr[k]; }); Object.keys(C.cover).forEach(k => { if (String(C.cover[k]) !== String(COVER0[k])) u.cover[k] = C.cover[k]; }); GV.store.set('gv_clashcfg', JSON.stringify(u)); };
    const inp = (lab, get, set, src, def) => { const r = el('label', 'sty-r'); const i = el('input'); i.type = 'number'; i.step = 0.05; i.value = get(); i.onchange = () => { set(+i.value); save(); i.classList.toggle('chg', +i.value !== def); }; if (def != null && get() !== def) i.classList.add('chg'); r.append(el('span', null, (src ? '📘 ' : '') + lab + (src ? ' <' + src + '>' : '')), i); r.firstChild.textContent = (src ? '📘 ' : '') + lab; if (src) r.title = 'المرجع: ' + src; g3.appendChild(r); };
    g3.appendChild(el('b', 'sty-h', 'تقاطعات'));
    g3.appendChild(el('div', 'muted small', 'التقاطع بيتحكم عليه بالترتيب: لو المياه فوق الصرف/السيول والماسورتين مش متداخلين يبقى سليم، والمسافة الصافية بتتكتب في التقرير. التعارض: المياه تحت، أو الماسورتين متداخلين.')); inp('أقل زاوية تقاطع (°)', () => C.p.crossAng, v => C.p.crossAng = v, null, P0.crossAng);
    g3.appendChild(el('b', 'sty-h', 'حنفيات الحريق واللوحات والعناصر'));
    inp('حنفية الحريق — أقصى بُعد عن البلدورة/الطريق (م)', () => C.p.hydKerb, v => C.p.hydKerb = v, SRC_P.hydKerb, P0.hydKerb); inp('حنفية الحريق — أقل بُعد عن المباني (م)', () => C.p.hydBld, v => C.p.hydBld = v, SRC_P.hydBld, P0.hydBld);
    inp('حنفية الحريق بعيد عن لوحة الكهربا (م)', () => C.p.hydPanel, v => C.p.hydPanel = v, null, P0.hydPanel); inp('مساحة قدام اللوحة (م)', () => C.p.panelFront, v => C.p.panelFront = v, null, P0.panelFront);
    inp('عنصرين من شبكتين مختلفتين (م)', () => C.p.structGap, v => C.p.structGap = v, null, P0.structGap); inp('عنصر فوق خط شبكة تانية (م)', () => C.p.onLine, v => C.p.onLine = v, null, P0.onLine); inp('بُعد العنصر عن خط البلدورة (م)', () => C.p.kerb, v => C.p.kerb = v, null, P0.kerb);
    g3.appendChild(el('b', 'sty-h', 'أقل غطا فوق الماسورة (م)'));
    Object.keys(COVER0).forEach(k => inp(DISC[k].replace(/^\S+\s/, ''), () => C.cover[k][0], v => C.cover[k] = [v, C.cover[k][1]], 'EXPRO', COVER0[k][0]));
    g3.appendChild(el('b', 'sty-h', 'أقل مسافة أفقية بين خطين ماشيين جنب بعض (م)'));
    Object.keys(C.clr).forEach(k => inp(k === '*' ? 'أي شبكتين تانيين' : k.split('|').map(x => DISC[x].replace(/^\S+\s/, '')).join(' ↔ '), () => C.clr[k], v => C.clr[k] = v, SRC_CLR[k], CLR0[k]));
    inp('أقل طول للتوازي عشان يتحسب (م)', () => C.p.minRun, v => C.p.minRun = v, null, P0.minRun);
    // values written on the project's own drawings
    const found = scanNotes(pid); const nb2 = el('div', 'clash-notes');
    nb2.appendChild(el('b', 'sty-h', '📝 مسافات لقيتها مكتوبة في لوحات المشروع' + (found.length ? ' (' + found.length + ')' : '')));
    if (!found.length) nb2.appendChild(el('div', 'muted small', 'مفيش ملاحظات فيها مسافات في الكاد بتاع المشروع — شغالين بالقيم القياسية.'));
    found.slice(0, 30).forEach(n => { const r = el('div', 'clash-note'); r.append(el('span', null, '«' + n.text.slice(0, 140) + '»'), el('small', 'muted', n.layer)); if (n.key) { const k0 = n.key; const cur = k0.startsWith('p.') ? C.p[k0.slice(2)] : C.clr[k0]; const lab = k0.startsWith('p.') ? 'المسافة الرأسية' : k0.split('|').map(x => DISC[x].replace(/^\S+\s/, '')).join(' ↔ '); const ap = el('button', 'chip' + (cur === n.val ? ' on' : ''), cur === n.val ? '✓ متطبق: ' + lab + ' = ' + n.val + ' م' : 'طبّق ' + n.val + ' م على ' + lab + ' (حالياً ' + cur + ')'); ap.onclick = () => { if (k0.startsWith('p.')) C.p[k0.slice(2)] = n.val; else C.clr[k0] = n.val; save(); render(); }; r.appendChild(ap); } nb2.appendChild(r); });
    g3.appendChild(nb2);
    const rs = el('button', 'chip', '↺ رجّع القيم القياسية'); rs.onclick = () => { GV.store.set('gv_clashcfg', ''); render(); }; g3.appendChild(rs);
    s3.appendChild(g3); b.appendChild(s3);
    // 4) run + auto
    const s4 = el('div', 'step'); const au = el('label', 'ck'); const ac = el('input'); ac.type = 'checkbox'; ac.checked = P.auto !== false; ac.onchange = () => { P.auto = ac.checked; savePJ(list); }; au.append(ac, el('span', null, 'افحص تلقائي كل ما أضيف أو أعدّل لوحة في المشروع'));
    const goB = el('button', 'open-btn', '🔍 افحص التعارضات'); goB.onclick = () => go(false); s4.append(goB, au); b.appendChild(s4);
    const res = el('div'); res.id = 'clashRes'; b.appendChild(res); showRes();
    GV.openSheet('#clashSheet');
  }
  function go(fromAuto) {
    const pid = active(); if (!pid) return; $('#busy').classList.add('show'); $('#busyText').textContent = 'بفحص التعارضات بين كل اللوحات…';
    setTimeout(() => { try { const r = run(pid); if (r) { const e = r.R.filter(x => x.sev === 'err').length, w = r.R.filter(x => x.sev === 'warn').length, nw = r.R.filter(x => x.isNew && x.sev !== 'info').length; GV.toast((fromAuto ? '🏗 فحص تلقائي: ' : '') + '⛔ ' + e + ' تعارض · ⚠️ ' + w + ' تنبيه' + (nw ? ' — منهم ' + nw + ' جديد' : ''), 6000); showRes(); } } finally { $('#busy').classList.remove('show'); } }, 30);
  }
  let filt = 'all', tab = 'clash';
  function showRes() {
    const box = $('#clashRes'); if (!box) return; box.textContent = ''; const q = GV.clashLast; if (!q || q.pid !== active()) return;
    const N = q.N || []; const LIST = tab === 'notes' ? N : q.R.filter(x => x.sev !== 'info');
    box.appendChild(el('div', 'step', '')); const h = box.lastChild;
    const tabs = el('div', 'clash-tabs'); [['clash', '⛔ التعارضات (' + q.R.filter(x => x.sev !== 'info').length + ')'], ['notes', '🛠 مشاكل الداتا والتصميم (' + N.length + ')']].forEach(([k, t]) => { const c = el('button', 'clash-tab' + (tab === k ? ' on' : ''), t); c.onclick = () => { tab = k; filt = 'all'; draw(tab === 'notes' ? N : q.R); showRes(); }; tabs.appendChild(c); }); h.appendChild(tabs);
    h.appendChild(el('div', 'muted small', tab === 'notes' ? 'حاجات مش تعارض بين شبكتين بس محتاجة مراجعة: خطوط رئيسية ماشية جنب بعض أقرب من المسافة القياسية، تقاطع من غير مناسيب، مناسيب مش منطقية، منسوب أرض مختلف بين شبكتين، أقل غطا، شوب/أزبلت بعيد عن التصميم، حنفية بعيدة عن الطريق، زاوية التقاطع، جلبة الكيبل.' : 'اتفحص ' + q.n.L + ' خط · ' + q.n.P + ' عنصر · ' + q.n.Z + ' حدود (لاندسكيب/مباني) · ' + q.n.K + ' خط بلدورة'));
    const fb = el('div', 'qc-filt'); [['all', 'الكل'], ['new', '🆕 الجديد بس']].forEach(([k, t]) => { const c = el('button', 'chip' + (filt === k ? ' on' : ''), t); c.onclick = () => { filt = k; showRes(); }; fb.appendChild(c); });
    const xl = el('button', 'chip', '⬇️ Excel'); xl.onclick = async () => { const rw = L => [['الحالة', 'النوع', 'الوصف', 'العنصر الأول', 'العنصر التاني', 'جديد؟', 'Lon', 'Lat']].concat(L.map(r => [r.sev === 'err' ? 'تعارض' : 'تنبيه', r.code, r.msg, r.a, r.b, r.isNew ? 'جديد' : '', +r.ll[0].toFixed(7), +r.ll[1].toFixed(7)])); await GV.saveFile('تعارضات_' + ((PJ().find(p => p.id === q.pid) || {}).name || '') + '_' + new Date().toISOString().slice(0, 10) + '.xlsx', await GV.xlsx([{ name: 'التعارضات', rows: rw(q.R.filter(x => x.sev !== 'info')) }, { name: 'مشاكل الداتا والتصميم', rows: rw(N) }])); };
    fb.appendChild(xl); h.appendChild(fb);
    const sel = LIST.filter(r => filt === 'new' ? r.isNew : true);
    const lst = el('div', 'clash-list'); sel.slice(0, 400).forEach(r => { const it = el('div', 'clash-it ' + r.sev); const sp = el('span'); sp.innerHTML = '<b>' + (tab === 'notes' ? '🛠 ' : r.sev === 'err' ? '⛔ ' : '⚠️ ') + (r.isNew ? '🆕 ' : '') + shortOf(r) + '</b>' + lines(r.msg); it.append(sp, el('small', 'muted', r.a + (r.b ? ' ↔ ' + r.b : '')));
      it.onclick = () => { lst.querySelectorAll('.clash-it.sel').forEach(x => x.classList.remove('sel')); it.classList.add('sel'); flash(r); }; lst.appendChild(it); });
    if (!sel.length) lst.appendChild(el('p', 'muted', tab === 'notes' ? 'مفيش مشاكل في الداتا 👍' : filt === 'new' ? 'مفيش تعارضات جديدة من آخر فحص 👍' : 'مفيش تعارضات 👍'));
    if (sel.length > 400) lst.appendChild(el('p', 'muted small', '…و' + (sel.length - 400) + ' كمان — نزّل الإكسيل'));
    box.appendChild(lst);
  }
  GV.openClash = render;
  // auto re-check when a drawing is added to / changed in the active project
  let sig = '', tmr = null;
  setInterval(() => { const pid = active(); if (!pid) return; const P = PJ().find(p => p.id === pid); if (!P || P.auto === false) return;
    const M = members(pid); const s = M.map(x => x.l.saveKey + ':' + x.l.features.length + ':' + (x.l._rev || 0)).join(',');
    if (!sig) { sig = s; return; } if (s !== sig) { sig = s; clearTimeout(tmr); tmr = setTimeout(() => go(true), 1500); } }, 3000);
  // tools tile + styles
  { const t = [...document.querySelectorAll('#toolsSheet .tool b')].find(b => b.textContent === 'إضافة سيرفيس'); if (t) { const bt = el('button', 'tool'); bt.innerHTML = '<span>🏗</span><b>المشروع وفحص التعارضات</b><small>كل الشبكات واللوحات · تقاطعات · مسافات · بلدورة · لاندسكيب</small>'; bt.onclick = render; t.parentNode.parentNode.insertBefore(bt, t.parentNode); } }
  const css = document.createElement('style'); css.textContent = '.clash-row{display:grid;grid-template-columns:auto 1fr 130px 120px;gap:6px;align-items:center;padding:5px 0;border-bottom:1px solid var(--line)}.clash-row select{min-width:0}.clash-list{max-height:420px;overflow:auto}.clash-it{padding:8px 10px;border-radius:10px;margin:4px 0;background:var(--bg);cursor:pointer;display:flex;flex-direction:column;gap:2px;border-inline-start:4px solid #999}.clash-it.err{border-color:#e53935}.clash-it.warn{border-color:#fb8c00}.clash-it.info{border-color:#43a047}#clashSheet.min .sh-body{display:none}.cl-lab span{display:inline-block;white-space:nowrap;background:rgba(9,20,26,.92);color:#fff;border:1.5px solid;border-radius:10px;padding:2px 8px;font-size:12px;font-weight:600;box-shadow:0 2px 8px rgba(0,0,0,.4);cursor:pointer}.cl-ring{position:relative}.cl-ring i{position:absolute;left:-22px;top:-22px;width:54px;height:54px;border-radius:50%;border:4px solid #fde047;animation:clr 1.2s ease-out infinite;opacity:0}.cl-ring i:nth-child(2){animation-delay:.4s}.cl-ring i:nth-child(3){animation-delay:.8s}@keyframes clr{0%{transform:scale(.3);opacity:1}100%{transform:scale(2.2);opacity:0}}.cl-flash-line{animation:clb .5s steps(2) 8}@keyframes clb{50%{opacity:.15}}.clash-it.sel{outline:2px solid #fde047}.cl-pop .leaflet-popup-content{direction:rtl;text-align:right;line-height:1.55}.cl-ln{padding:2px 0;border-bottom:1px dashed rgba(127,127,127,.3)}.cl-ln:last-of-type{border:0}.cl-ids{margin-top:4px;font-size:11px;opacity:.75}.cl-tip{direction:rtl;text-align:right;white-space:normal;width:240px;line-height:1.5}.clash-tabs{display:flex;gap:6px;margin-bottom:6px}.clash-tab{flex:1;padding:9px;border-radius:10px;border:1px solid var(--line);background:var(--bg);font-weight:600}.clash-tab.on{background:var(--accent);color:#fff;border-color:var(--accent)}.clash-grp{border:1px solid var(--line);border-radius:10px;margin:6px 0;padding:0 8px}.clash-grp>summary{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:8px 0;cursor:pointer}.clash-grp>summary b{flex:1}.clash-grp>summary select{max-width:130px}.clash-cfg input.chg{outline:2px solid #fb8c00}.clash-note{display:flex;flex-direction:column;gap:4px;padding:6px 8px;margin:4px 0;border-radius:8px;background:var(--bg)}';
  document.head.appendChild(css);
  GV.discOf = discOf; GV.discStrong = discStrong; GV.DISC = DISC; GV.clashType = typeOf;
})();
