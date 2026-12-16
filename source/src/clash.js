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
  const discOf = n => { n = String(n || '');
    if (/kerb|curb|بلدور|رصيف|sidewalk|edge.?of|road.?edge/i.test(n)) return 'kerb';
    if (/landscap|planting|تشجير|لاند|green.?area|softscape|grass|tree/i.test(n)) return 'land';
    if (/build|plot|parcel|\blot\b|مبنى|مباني|قطع|عقار|villa|فيلا|fence|سور|house/i.test(n)) return 'bld';
    if (/storm|rain|سيول|امطار|أمطار|catch|culvert|\bsw[_-]|drain/i.test(n)) return 'storm';
    if (/sewer|waste|ww[_-]|ss[_-]|swr|صرف|foul|gravity|manhole|inspection/i.test(n)) return 'sewer';
    if (/irrig|\bri\b|ري |tse|treated/i.test(n)) return 'irrig';
    if (/light|lt[_-]|إنارة|انارة|pole|عمود/i.test(n)) return 'light';
    if (/tele|comm|fib(er|re)|stc|اتصال|\bict\b|telco|mobily|zain/i.test(n)) return 'tele';
    if (/\bgas\b|غاز/i.test(n)) return 'gas';
    if (/power|elec|كهرب|\blv\b|\bmv\b|\bhv\b|cable|كيبل|كابل|feeder|pillar|panel|لوحة|substation|rmu|transformer|e[_-]/i.test(n)) return 'power';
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
  const CLR0 = { 'water|sewer': 3, 'water|storm': 1.5, 'water|irrig': 0.5, 'water|power': 1, 'water|light': 0.6, 'water|tele': 0.5, 'water|gas': 1, 'sewer|storm': 1, 'sewer|irrig': 1, 'sewer|power': 1, 'sewer|light': 0.6, 'sewer|tele': 0.5, 'sewer|gas': 1, 'storm|power': 1, 'storm|tele': 0.5, 'storm|gas': 1, 'irrig|power': 0.5, 'power|light': 0.3, 'power|tele': 0.3, 'power|gas': 1, 'light|tele': 0.3, 'tele|gas': 0.5, '*': 0.5 };
  const P0 = { vert: 0.45, vertAny: 0.3, onLine: 0.5, structGap: 1, hydPanel: 3, panelFront: 1.5, kerb: 0.3, minRun: 4, crossAng: 45 };
  const cfg = () => { try { return Object.assign({ clr: Object.assign({}, CLR0), p: Object.assign({}, P0) }, JSON.parse(GV.store.get('gv_clashcfg') || '{}')); } catch (e) { return { clr: Object.assign({}, CLR0), p: Object.assign({}, P0) }; } };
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
  const RE = { si: /^(start_?pipe_?elevation|startpipeelevation|us_?(pipe_?)?il|us_?inv(ert)?(_?level)?|start_?inv(ert)?(_?level)?|start_?il|upstream_?invert)$/i, ei: /^(end_?pipe_?elevation|endpipeelevation|ds_?(pipe_?)?il|ds_?inv(ert)?(_?level)?|end_?inv(ert)?(_?level)?|end_?il|downstream_?invert)$/i, dia: /^(diameter|dia|nominal_?dia(meter)?|size|pipe_?size|قطر)$/i, depth: /^(depth|cover|عمق|burial_?depth|laying_?depth)$/i, gl: /^(ground_?elevation|gl|ground_?level|cover_?level)$/i, id: /^(facilityid|facility_?id|asset_?id|name|label|tag|id|objectid)$/i };
  const fid = (l, f) => { const p = f.properties || {}; const k = Object.keys(p).find(x => RE.id.test(x)); return l.name + (k ? ' #' + p[k] : ''); };

  /* ---------- the checker ---------- */
  let lastKeys = new Set(), mk = null;
  function run(pid, quiet) {
    const C = cfg(); const M = members(pid); if (!M.length) { if (!quiet) GV.toast('ضيف طبقات للمشروع الأول'); return null; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; M.forEach(({ l }) => l.features.forEach(f => { const g = wg(f); if (!g) return; const w = c => { if (typeof c[0] === 'number') { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else c.forEach(w); }; w(g.coordinates); }));
    O = [(x0 + x1) / 2, (y0 + y1) / 2]; O[2] = Math.cos(O[1] * Math.PI / 180) * 111320;
    const LN = [], PT = [], ZN = [], KB = [];
    M.forEach(({ l }) => { const d = l.disc || discOf(l.name), role = l.prole || 'auto', st = l.stage || 'design';
      l.features.forEach(f => { const g = wg(f); if (!g) return;
        if ((d === 'land' || d === 'bld' || d === 'road') && role !== 'skip') { ringsOf(g).forEach(r => ZN.push({ l, f, d, r: r.map(toM) })); if (d === 'land' || d === 'road') { /* edges of open landscape/road lines are kerbs too */ } if (!ringsOf(g).length && /Line/.test(g.type) && d !== 'bld') linesOf(g).forEach(c => KB.push({ l, f, d, c: c.map(toM) })); return; }
        if (d === 'kerb') { linesOf(g).forEach(c => KB.push({ l, f, d, c: c.map(toM) })); ringsOf(g).forEach(r => KB.push({ l, f, d, c: r.map(toM) })); return; }
        if (role === 'skip') return;
        if (g.type === 'Point' || g.type === 'MultiPoint') { const c = g.type === 'Point' ? g.coordinates : g.coordinates[0]; if (f.properties && f.properties.Text != null) return; PT.push({ l, f, d, st, t: typeOf(l, f), p: toM(c) }); return; }
        linesOf(g).forEach(c => { if (c.length < 2) return; const m = c.map(toM); let L = 0; const cum = [0]; for (let i = 1; i < m.length; i++) { L += Math.hypot(m[i][0] - m[i - 1][0], m[i][1] - m[i - 1][1]); cum.push(L); }
          const p = f.properties || {}; const dia = pick(p, RE.dia); LN.push({ l, f, d, st, c: m, cum, L, si: pick(p, RE.si), ei: pick(p, RE.ei), dia: dia ? (dia > 20 ? dia / 1000 : dia) : null, depth: pick(p, RE.depth), cable: d === 'power' || d === 'light' || d === 'tele' }); }); }); });
    const out = []; const add = (sev, code, msg, ll, a, b) => out.push({ sev, code, msg, ll: toLL(ll), a: a ? fid(a.l, a.f) : '', b: b ? fid(b.l, b.f) : '', key: code + '|' + (a ? fid(a.l, a.f) : '') + '|' + (b ? fid(b.l, b.f) : '') + '|' + Math.round(ll[0]) + ',' + Math.round(ll[1]) });
    // segment grid of network lines
    const SG = new Grid(10); LN.forEach((o, oi) => { for (let i = 1; i < o.c.length; i++) SG.add(o.c[i - 1][0], o.c[i - 1][1], o.c[i][0], o.c[i][1], [oi, i]); });
    const levelAt = (o, i, t) => { if (o.si == null || o.ei == null || !o.L) return null; const s = (o.cum[i - 1] + t * (o.cum[i] - o.cum[i - 1])) / o.L; return o.si + (o.ei - o.si) * s; };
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
          if (iw != null && is != null) { const crownS = is + (S.dia || 0); const gap = iw - crownS; if (iw < is) add('err', 'WUNDER', 'خط ' + nm(W) + ' جاي تحت خط ' + nm(S) + ' عند التقاطع (قاع ' + nm(W) + ' ' + iw.toFixed(2) + ' / قاع ' + nm(S) + ' ' + is.toFixed(2) + ') — المية لازم تعدّي فوق', P, W, S);
            else if (gap < C.p.vert) add('err', 'VGAP', 'المسافة الرأسية بين ' + nm(W) + ' و' + nm(S) + ' عند التقاطع ' + gap.toFixed(2) + ' م — أقل من ' + C.p.vert + ' م', P, W, S);
            else add('info', 'XOK', 'تقاطع ' + nm(W) + ' فوق ' + nm(S) + ' بمسافة ' + gap.toFixed(2) + ' م ✓', P, W, S); }
          else add('warn', 'XNOLV', 'تقاطع ' + nm(W) + ' مع ' + nm(S) + ' ومفيش مناسيب — اتأكد إن المية فوق بـ ' + C.p.vert + ' م على الأقل', P, W, S); }
        else if (ia != null && ib != null && !A.cable && !B.cable) { const top = ia > ib ? A : B, bot = top === A ? B : A; const gap = Math.max(ia, ib) - (Math.min(ia, ib) + (bot.dia || 0)); if (gap < C.p.vertAny) add('err', 'VGAP', 'تقاطع ' + nm(A) + ' و' + nm(B) + ' والمسافة الرأسية ' + gap.toFixed(2) + ' م — أقل من ' + C.p.vertAny + ' م', P, A, B); }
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
      run_.forEach((r, bi) => { const B = LN[bi]; if (r.n * step < C.p.minRun) return; add(r.min < r.lim / 2 ? 'err' : 'warn', 'PAR', 'خط ' + DISC[A.d].replace(/^\S+\s/, '') + ' ماشي جنب خط ' + DISC[B.d].replace(/^\S+\s/, '') + ' بمسافة ' + r.min.toFixed(2) + ' م لمسافة ~' + (r.n * step) + ' م — الحد الأدنى ' + r.lim + ' م', r.p, A, B); }); });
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
        if (z.d === 'land') add('warn', 'LAND', nmA + ' داخل اللاندسكيب', A.p, A, z); else if (z.d === 'bld') add('err', 'BLD', nmA + ' داخل حدود مبنى/قطعة', A.p, A, z); });
    });
    // 4) network lines through buildings
    LN.forEach(A => { if (!NETS.includes(A.d)) return; const hit = new Set(); for (let i = 1; i < A.c.length; i++) { const L = Math.hypot(A.c[i][0] - A.c[i - 1][0], A.c[i][1] - A.c[i - 1][1]); for (let s = 0; s <= L; s += 2) { const p = [A.c[i - 1][0] + (A.c[i][0] - A.c[i - 1][0]) * s / (L || 1), A.c[i - 1][1] + (A.c[i][1] - A.c[i - 1][1]) * s / (L || 1)];
      ZG.near(p[0], p[1], 0).forEach(zi => { const z = ZN[zi]; if (z.d !== 'bld' || hit.has(zi) || p[0] < z.bb[0] || p[0] > z.bb[2] || p[1] < z.bb[1] || p[1] > z.bb[3] || !inRing(p, z.r)) return; hit.add(zi); add('err', 'LBLD', 'خط ' + DISC[A.d].replace(/^\S+\s/, '') + ' داخل حدود مبنى/قطعة', p, A, z); }); } } });
    // 5) shop drawing / as-built drifting from the design
    const byD = {}; LN.concat(PT.map(p => Object.assign({ c: [p.p] }, p))).forEach(o => { (byD[o.d + '|' + o.st] = byD[o.d + '|' + o.st] || []).push(o); });
    Object.keys(byD).filter(k => !/\|design$/.test(k)).forEach(k => { const d = k.split('|')[0]; const D = byD[d + '|design']; if (!D) return; const DG = new Grid(10); D.forEach((o, oi) => { if (o.c.length === 1) DG.add(o.c[0][0], o.c[0][1], o.c[0][0], o.c[0][1], [oi, 0]); else for (let i = 1; i < o.c.length; i++) DG.add(o.c[i - 1][0], o.c[i - 1][1], o.c[i][0], o.c[i][1], [oi, i]); });
      byD[k].forEach(o => { const pts = o.c.length === 1 ? o.c : o.c.filter((p, i) => i === 0 || i === o.c.length - 1); pts.forEach(p => { let best = Infinity; DG.near(p[0], p[1], 3).forEach(([oi, i]) => { const q = D[oi]; const dd = i === 0 ? Math.hypot(p[0] - q.c[0][0], p[1] - q.c[0][1]) : segD(p, q.c[i - 1], q.c[i])[0]; if (dd < best) best = dd; }); if (best > 1) add('warn', 'DRIFT', (STAGE[o.st] || o.st) + ' ' + DISC[d].replace(/^\S+\s/, '') + ' بعيد عن التصميم ' + (best === Infinity ? 'أكتر من 3' : best.toFixed(2)) + ' م', p, o, null); }); }); });
    // de-duplicate, mark new
    const uniq = new Map(); out.forEach(r => { if (!uniq.has(r.key)) uniq.set(r.key, r); }); const R = [...uniq.values()];
    const prev = lastKeys; R.forEach(r => { r.isNew = prev.size > 0 && !prev.has(r.key); }); lastKeys = new Set(R.map(r => r.key));
    R.sort((a, b) => ({ err: 0, warn: 1, info: 2 })[a.sev] - ({ err: 0, warn: 1, info: 2 })[b.sev]);
    GV.clashLast = { pid, R, at: new Date(), n: { L: LN.length, P: PT.length, Z: ZN.length, K: KB.length } };
    draw(R); return GV.clashLast;
  }
  function draw(R) {
    if (mk) GV.map.removeLayer(mk); mk = L.layerGroup().addTo(GV.map);
    R.filter(r => r.sev !== 'info').forEach(r => { const c = r.sev === 'err' ? '#e53935' : '#fb8c00'; L.circleMarker([r.ll[1], r.ll[0]], { radius: r.isNew ? 11 : 8, color: c, weight: r.isNew ? 4 : 2.5, fill: true, fillOpacity: 0.15 }).bindTooltip((r.sev === 'err' ? '⛔ ' : '⚠️ ') + r.msg).addTo(mk); });
  }
  GV.runClash = run;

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
    r1.append(ps, nm, nb); s1.appendChild(r1); b.appendChild(s1);
    if (!pid) { b.appendChild(el('p', 'muted small', 'اعمل مشروع (مثلاً "مشروع الفرسان")، وبعدين ضيف عليه كل الكاد والداتا: التصميم، الشوب دروينج، المنفذ، لكل الشبكات واللاندسكيب والبلدورة والمباني.')); GV.openSheet('#clashSheet'); return; }
    const P = list.find(p => p.id === pid);
    // 2) drawings in the project
    const s2 = el('div', 'step'); s2.appendChild(el('b', null, '2 · اللوحات والطبقات اللي في المشروع'));
    s2.appendChild(el('div', 'muted small', 'علّم الطبقات اللي تبع المشروع، والبرنامج بيعرف الشبكة لوحده من الاسم — صحّحها لو غلط. البلدورة واللاندسكيب والمباني بتتفحص كحدود.'));
    const A = allLayers(); const rows = el('div', 'cklist'); rows.style.maxHeight = '320px';
    A.forEach(({ l, s }) => { const r = el('div', 'clash-row'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = l.proj === pid;
      const ds = el('select'); Object.keys(DISC).forEach(k => opt(ds, k, DISC[k])); ds.value = l.disc || discOf(l.name + ' ' + s.name);
      const st = el('select'); Object.keys(STAGE).forEach(k => opt(st, k, STAGE[k])); st.value = l.stage || (/shop|شوب/i.test(s.name) ? 'shop' : /as.?built|منفذ|asbuilt/i.test(s.name) ? 'asbuilt' : 'design');
      const set = () => { l.proj = cb.checked ? pid : (l.proj === pid ? null : l.proj); l.disc = ds.value; l.stage = st.value; if (GV.onDirty) GV.onDirty(); };
      cb.onchange = set; ds.onchange = set; st.onchange = set;
      const n = el('span', null); n.append(el('b', null, l.name), el('small', 'muted', ' ' + s.name + ' · ' + l.features.length.toLocaleString('en')));
      r.append(cb, n, ds, st); rows.appendChild(r); });
    const r2 = el('div', 'mp-btns'); const al = el('button', 'chip', 'علّم الكل'); al.onclick = () => { rows.querySelectorAll('input[type=checkbox]').forEach(c => { if (!c.checked) { c.checked = true; c.onchange(); } }); };
    const addF = el('button', 'chip done', '📂 ضيف كاد / داتا للمشروع'); addF.onclick = () => { GV._pickPending = added => { (added || []).forEach(src => src.layers.forEach(l => { l.proj = pid; l.disc = discOf(l.name + ' ' + src.name); l.stage = /shop|شوب/i.test(src.name) ? 'shop' : /as.?built|منفذ/i.test(src.name) ? 'asbuilt' : 'design'; })); if (GV.onDirty) GV.onDirty(); render(); setTimeout(() => go(true), 300); }; GV.pickData(); };
    r2.append(addF, al); s2.append(r2, rows); b.appendChild(s2);
    // 3) rules
    const C = cfg(); const s3 = el('details', 'step'); s3.appendChild(el('summary', null, '3 · المسافات والقواعد (قيم افتراضية — عدّلها حسب مواصفات المشروع)'));
    const g3 = el('div', 'clash-cfg'); const inp = (lab, get, set) => { const r = el('label', 'sty-r'); const i = el('input'); i.type = 'number'; i.step = 0.05; i.value = get(); i.onchange = () => { set(+i.value); GV.store.set('gv_clashcfg', JSON.stringify(C)); }; r.append(el('span', null, lab), i); g3.appendChild(r); };
    inp('المية فوق الصرف/السيول عند التقاطع بـ (م)', () => C.p.vert, v => C.p.vert = v); inp('أي تقاطع تاني — مسافة رأسية (م)', () => C.p.vertAny, v => C.p.vertAny = v);
    inp('حنفية الحريق بعيد عن لوحة الكهربا (م)', () => C.p.hydPanel, v => C.p.hydPanel = v); inp('مساحة قدام اللوحة (م)', () => C.p.panelFront, v => C.p.panelFront = v);
    inp('عنصرين من شبكتين مختلفتين (م)', () => C.p.structGap, v => C.p.structGap = v); inp('عنصر فوق خط شبكة تانية (م)', () => C.p.onLine, v => C.p.onLine = v);
    inp('بُعد العنصر عن خط البلدورة (م)', () => C.p.kerb, v => C.p.kerb = v); inp('أقل طول للتوازي عشان يتحسب (م)', () => C.p.minRun, v => C.p.minRun = v); inp('أقل زاوية تقاطع (°)', () => C.p.crossAng, v => C.p.crossAng = v);
    g3.appendChild(el('b', 'sty-h', 'أقل مسافة أفقية بين خطين ماشيين جنب بعض (م)'));
    Object.keys(C.clr).forEach(k => inp(k === '*' ? 'أي شبكتين تانيين' : k.split('|').map(x => DISC[x].replace(/^\S+\s/, '')).join(' ↔ '), () => C.clr[k], v => C.clr[k] = v));
    const rs = el('button', 'chip', '↺ القيم الافتراضية'); rs.onclick = () => { GV.store.set('gv_clashcfg', ''); render(); }; g3.appendChild(rs);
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
  let filt = 'all';
  function showRes() {
    const box = $('#clashRes'); if (!box) return; box.textContent = ''; const q = GV.clashLast; if (!q || q.pid !== active()) return;
    const e = q.R.filter(x => x.sev === 'err'), w = q.R.filter(x => x.sev === 'warn'), inf = q.R.filter(x => x.sev === 'info');
    box.appendChild(el('div', 'step', '')); const h = box.lastChild; h.appendChild(el('b', null, 'النتيجة: ⛔ ' + e.length + ' تعارض · ⚠️ ' + w.length + ' تنبيه · ✓ ' + inf.length + ' سليم'));
    h.appendChild(el('div', 'muted small', 'اتفحص ' + q.n.L + ' خط · ' + q.n.P + ' عنصر · ' + q.n.Z + ' حدود (لاندسكيب/مباني) · ' + q.n.K + ' خط بلدورة'));
    const fb = el('div', 'qc-filt'); [['all', 'الكل'], ['new', '🆕 الجديد بس'], ['err', '⛔ التعارضات'], ['warn', '⚠️ التنبيهات'], ['info', '✓ السليم']].forEach(([k, t]) => { const c = el('button', 'chip' + (filt === k ? ' on' : ''), t); c.onclick = () => { filt = k; showRes(); }; fb.appendChild(c); });
    const xl = el('button', 'chip', '⬇️ Excel'); xl.onclick = async () => { const rows = [['الحالة', 'النوع', 'الوصف', 'العنصر الأول', 'العنصر التاني', 'جديد؟', 'Lon', 'Lat']].concat(q.R.map(r => [r.sev === 'err' ? 'تعارض' : r.sev === 'warn' ? 'تنبيه' : 'سليم', r.code, r.msg, r.a, r.b, r.isNew ? 'جديد' : '', +r.ll[0].toFixed(7), +r.ll[1].toFixed(7)])); await GV.saveFile('تعارضات_' + ((PJ().find(p => p.id === q.pid) || {}).name || 'project') + '.xlsx', await GV.xlsx([{ name: 'التعارضات', rows }])); };
    fb.appendChild(xl); h.appendChild(fb);
    const sel = q.R.filter(r => filt === 'all' ? r.sev !== 'info' : filt === 'new' ? r.isNew && r.sev !== 'info' : r.sev === filt);
    const lst = el('div', 'clash-list'); sel.slice(0, 400).forEach(r => { const it = el('div', 'clash-it ' + r.sev); it.append(el('span', null, (r.sev === 'err' ? '⛔ ' : r.sev === 'warn' ? '⚠️ ' : '✓ ') + (r.isNew ? '🆕 ' : '') + r.msg), el('small', 'muted', r.a + (r.b ? ' ↔ ' + r.b : '')));
      it.onclick = () => { GV.map.setView([r.ll[1], r.ll[0]], Math.max(GV.map.getZoom(), 19)); sh.classList.add('min'); setTimeout(() => sh.classList.remove('min'), 2500); }; lst.appendChild(it); });
    if (!sel.length) lst.appendChild(el('p', 'muted', filt === 'new' ? 'مفيش حاجة جديدة من آخر فحص 👍' : 'مفيش 👍'));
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
  const css = document.createElement('style'); css.textContent = '.clash-row{display:grid;grid-template-columns:auto 1fr 130px 120px;gap:6px;align-items:center;padding:5px 0;border-bottom:1px solid var(--line)}.clash-row select{min-width:0}.clash-list{max-height:420px;overflow:auto}.clash-it{padding:8px 10px;border-radius:10px;margin:4px 0;background:var(--bg);cursor:pointer;display:flex;flex-direction:column;gap:2px;border-inline-start:4px solid #999}.clash-it.err{border-color:#e53935}.clash-it.warn{border-color:#fb8c00}.clash-it.info{border-color:#43a047}#clashSheet.min .sh-body{display:none}';
  document.head.appendChild(css);
  GV.discOf = discOf; GV.DISC = DISC; GV.clashType = typeOf;
})();
