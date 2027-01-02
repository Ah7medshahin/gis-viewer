/* 🧭 Interface organisation: the tools sheet rebuilt into clear categories with search and "recently used", plus general
   polish (sheet headers that don't truncate, toasts that read well on phones, tidy spacing). Runs last, after every module
   has added its own tiles, so new tools land in the right section automatically. */
(function () {
  'use strict';
  window.GV_APPV = 'v83';
  const GV = window.GV; const { $, el } = GV;
  const CATS = [
    { id: 'flow', ic: '🚀', t: 'مسارات الشغل الكاملة', d: 'من أول الملف لحد التسليم خطوة بخطوة', m: ['من الكاد لـ GIS', 'فحص وتسليم داتا GIS'] },
    { id: 'hyd', ic: '💧', t: 'التحليل الهيدروليكي', d: 'صرف وسيول: أحمال · سرعات · d/D — مياه: ضغوط — محاكاة المطر على الطرق', m: ['التحليل الهيدروليكي', 'محاكاة المطر على الطرق', 'تغطية حنفيات الحريق'] },
    { id: 'proj', ic: '🏗', t: 'المشروع والتنسيق بين الشبكات', d: 'تعارضات · عرض ثلاثي · مطابقة', m: ['المشروع وفحص التعارضات', 'عرض ثلاثي تحت الأرض', 'مطابقة الكاد والـ GIS'] },
    { id: 'out', ic: '📤', t: 'تصدير وتقارير وكميات', d: 'كل الصيغ · Excel · داشبورد', m: ['تحويل وتصدير', 'تقرير وداشبورد', 'جدول الكميات'] },
    { id: 'civ', ic: '📐', t: 'مدني ومناسيب', d: 'أسطح · DEM · كنتور · بروفايل', m: ['مناسيب من سطح', 'أسطح وراسترات المناسيب', 'بروفايل طولي'] },
    { id: 'data', ic: '🌐', t: 'بيانات وسيرفيسات', d: 'سيرفيس أونلاين · ربط · بيانات من ملفات', m: ['إضافة سيرفيس', 'بيانات من سيرفيس أو طبقة', 'بيانات من ملفات'] },
    { id: 'cad', ic: '✏️', t: 'أدوات الكاد', d: 'إصلاح · تنظيم · ليجند · جداول', m: ['إصلاح الكاد', 'تنظيم الكاد', 'ليجند الكاد', 'جدول من الكاد'] },
    { id: 'qc', ic: '🔍', t: 'فحص ومعايير', d: 'فحص حر · معايير الشبكات · السكيما', m: ['فحص حر', 'معايير الشبكات', 'بيئات العمل'] },
    { id: 'team', ic: '☁️', t: 'الحفظ والفريق', d: 'مزامنة اللابتوب والموبايل · الموقع', m: ['حفظ ومزامنة', 'الموقع والفريق'] },
    { id: 'help', ic: '🧠', t: 'مساعدة', d: 'اسأل Claude · طلب مخصص', m: ['اسأل Claude', 'طلب مخصص'] }
  ];
  const sheet = $('#toolsSheet'); if (!sheet) return; const body = sheet.querySelector('.sh-body');
  const tiles = [...sheet.querySelectorAll('.tool')];
  const nameOf = t => (t.querySelector('b') || {}).textContent || '';
  const used = () => { try { return JSON.parse(GV.store.get('gv_toolsUsed') || '{}'); } catch (e) { return {}; } };
  tiles.forEach(t => t.addEventListener('click', () => { const u = used(); u[nameOf(t)] = Date.now(); GV.store.set('gv_toolsUsed', JSON.stringify(u)); setTimeout(renderRecent, 50); }));
  // new layout
  const res = $('#btnResult'); const frag = el('div', 'tl');
  const sw = el('div', 'tl-search'); const si = el('input'); si.type = 'search'; si.placeholder = '🔎 ابحث عن أداة… (مثلاً: تعارض، كاد، تصدير، سطح)'; sw.appendChild(si); frag.appendChild(sw);
  if (res) { res.classList.add('tl-res'); frag.appendChild(res); }
  const rec = el('div', 'tl-rec'); frag.appendChild(rec);
  const open = (() => { try { return JSON.parse(GV.store.get('gv_toolsOpen') || 'null'); } catch (e) { return null; } })() || { flow: true, proj: true, out: true };
  const placed = new Set(); const secs = [];
  const mkSec = c => { const d = el('details', 'tl-sec'); d.open = !!open[c.id]; const s = el('summary'); s.innerHTML = '<span class="tl-ic">' + c.ic + '</span><span class="tl-tt"><b>' + c.t + '</b><small>' + c.d + '</small></span><span class="tl-n"></span>'; d.appendChild(s); const g = el('div', 'tl-grid'); d.appendChild(g);
    d.addEventListener('toggle', () => { open[c.id] = d.open; GV.store.set('gv_toolsOpen', JSON.stringify(open)); }); secs.push({ c, d, g }); frag.appendChild(d); return g; };
  CATS.forEach(c => { const g = mkSec(c); c.m.forEach(n => { const t = tiles.find(x => nameOf(x) === n); if (t && !placed.has(t)) { g.appendChild(t); placed.add(t); } }); });
  const rest = tiles.filter(t => !placed.has(t)); if (rest.length) { const g = mkSec({ id: 'other', ic: '🧰', t: 'أدوات تانية', d: '' }); rest.forEach(t => g.appendChild(t)); }
  secs.forEach(s => { s.d.querySelector('.tl-n').textContent = s.g.children.length; if (!s.g.children.length) s.d.remove(); });
  body.textContent = ''; body.appendChild(frag);
  tiles.forEach(t => { t.classList.add('tl-tile'); const sm = t.querySelector('small'); if (sm) t.title = nameOf(t) + ' — ' + sm.textContent; });
  function renderRecent() { const u = used(); const r = Object.keys(u).sort((a, b) => u[b] - u[a]).map(n => tiles.find(t => nameOf(t) === n)).filter(Boolean).slice(0, 4); rec.textContent = ''; if (!r.length) return; rec.appendChild(el('span', 'tl-rl', '⏱ آخر استخدام:'));
    r.forEach(t => { const c = el('button', 'chip', (t.querySelector('span') || {}).textContent + ' ' + nameOf(t)); c.onclick = () => t.click(); rec.appendChild(c); }); }
  renderRecent();
  si.addEventListener('input', () => { const q = si.value.trim(); secs.forEach(s => { let n = 0; [...s.g.children].forEach(t => { const hit = !q || t.textContent.includes(q); t.style.display = hit ? '' : 'none'; if (hit) n++; }); s.d.style.display = n ? '' : 'none'; if (q) s.d.open = true; else s.d.open = !!open[s.c.id]; }); rec.style.display = q ? 'none' : ''; });
  // modules that add a tile later still find a home
  GV.addTool = (cat, btn) => { const s = secs.find(x => x.c.id === cat) || secs[secs.length - 1]; btn.classList.add('tl-tile'); s.g.appendChild(btn); s.d.querySelector('.tl-n').textContent = s.g.children.length; tiles.push(btn); };

  /* ---------- tools hub: category cards → one category at a time ---------- */
  const hub = el('div', 'tl-hub'); const back = el('button', 'chip tl-back', '→ كل الأقسام'); back.style.display = 'none';
  frag.insertBefore(hub, secs[0].d); frag.insertBefore(back, secs[0].d);
  const showCat = id => { hub.style.display = id ? 'none' : ''; back.style.display = id ? '' : 'none'; secs.forEach(s => { const on = s.c.id === id; s.d.style.display = on ? '' : 'none'; if (on) s.d.open = true; }); if (!id) secs.forEach(s => s.d.style.display = 'none'); };
  secs.forEach(s => { if (!s.d.isConnected) return; const c = el('button', 'tl-card'); c.innerHTML = '<span class="tl-ci">' + s.c.ic + '</span><b>' + s.c.t + '</b><small>' + s.c.d + '</small><em>' + s.g.children.length + ' أدوات</em>'; c.onclick = () => showCat(s.c.id); hub.appendChild(c); });
  back.onclick = () => showCat(null); showCat(null);
  si.addEventListener('input', () => { if (si.value.trim()) { hub.style.display = 'none'; back.style.display = 'none'; } else showCat(null); });
  GV.toolsCat = id => { GV.openSheet('#toolsSheet'); showCat(id); };

  /* ---------- ribbon (desktop) — like ArcGIS Pro / Civil 3D ---------- */
  const tileBy = n => tiles.find(t => nameOf(t) === n);
  const act = x => () => { if (typeof x === 'function') return x(); const e = x[0] === '#' ? $(x) : tileBy(x); if (e) e.click(); else GV.toast('الأداة مش متاحة هنا'); };
  const RB = [
    { t: 'الرئيسية', g: [
      { t: 'ملف', b: [['📂', 'افتح ملف', '[data-open]', 1], ['🗂', 'الطبقات', '#dkLayers', 1], ['💾', 'حفظ ومزامنة', 'حفظ ومزامنة']] },
      { t: 'الخريطة', b: [['🗺', 'الخلفية', '#btnBase'], ['⛶', 'عرض الكل', '#btnZoomAll'], ['📏', 'قياس', '#btnMeasure'], ['📍', 'موقعي', '#btnLocate']] },
      { t: 'شغل كامل', b: [['🚀', 'من الكاد لـ GIS', 'من الكاد لـ GIS', 1], ['✅', 'فحص وتسليم GIS', 'فحص وتسليم داتا GIS', 1], ['🧪', 'افحص وكمّل', '#dkCheck'], ['📊', 'تقرير وتصدير', '#dkReport']] },
      { t: 'مساعدة', b: [['🧠', 'اسأل Claude', 'اسأل Claude'], ['🛠', 'طلب مخصص', 'طلب مخصص']] } ] },
    { t: 'الكاد', g: [
      { t: 'تجهيز اللوحة', b: [['🩹', 'إصلاح الكاد', 'إصلاح الكاد', 1], ['🗃', 'تنظيم الكاد', 'تنظيم الكاد', 1]] },
      { t: 'استخراج', b: [['📋', 'جدول من الكاد', 'جدول من الكاد'], ['🔖', 'ليجند الكاد', 'ليجند الكاد']] },
      { t: 'تحويل ومقارنة', b: [['🚀', 'كاد ← GIS', 'من الكاد لـ GIS', 1], ['⇄', 'مطابقة كاد/GIS', 'مطابقة الكاد والـ GIS']] } ] },
    { t: 'GIS والفحص', g: [
      { t: 'فحص', b: [['✅', 'فحص وتسليم', 'فحص وتسليم داتا GIS', 1], ['🔍', 'فحص حر', 'فحص حر'], ['📚', 'معايير الشبكات', 'معايير الشبكات']] },
      { t: 'بيانات', b: [['🧩', 'بيانات من ملفات', 'بيانات من ملفات'], ['🔗', 'ربط من طبقة', 'بيانات من سيرفيس أو طبقة'], ['🧱', 'بيئات العمل', 'بيئات العمل']] } ] },
    { t: 'المشروع والتنسيق', g: [
      { t: 'المشروع', b: [['🏗', 'المشروع والتعارضات', 'المشروع وفحص التعارضات', 1]] },
      { t: 'العرض', b: [['🧊', 'عرض ثلاثي', 'عرض ثلاثي تحت الأرض', 1]] },
      { t: 'مقارنة', b: [['⇄', 'كاد مقابل GIS', 'مطابقة الكاد والـ GIS']] } ] },
    { t: 'هيدروليك', g: [
      { t: 'صرف (جاذبية)', b: [['🟤', 'تحليل الصرف', () => GV.openHydro && GV.openHydro('sewer'), 1]] },
      { t: 'مياه (ضغوط)', b: [['🔵', 'تحليل المياه', () => GV.openHydro && GV.openHydro('water'), 1]] },
      { t: 'حريق', b: [['🧯', 'تغطية حنفيات الحريق', () => GV.openFire && GV.openFire(), 1]] },
      { t: 'سيول', b: [['🌧', 'محاكاة المطر على الطرق', () => GV.openRain && GV.openRain(), 1]] },
      { t: 'عرض', b: [['🧊', 'ثلاثي بالسريان', 'عرض ثلاثي تحت الأرض']] } ] },
    { t: 'مدني ومناسيب', g: [
      { t: 'أسطح', b: [['⛰', 'أسطح وراسترات', 'أسطح وراسترات المناسيب', 1], ['📍', 'مناسيب من سطح', 'مناسيب من سطح']] },
      { t: 'قطاعات', b: [['📈', 'بروفايل طولي', 'بروفايل طولي', 1]] },
      { t: 'عرض', b: [['🧊', 'ثلاثي تحت الأرض', 'عرض ثلاثي تحت الأرض']] } ] },
    { t: 'سيرفيسات', g: [
      { t: 'أونلاين', b: [['🌐', 'إضافة سيرفيس', 'إضافة سيرفيس', 1]] },
      { t: 'ربط البيانات', b: [['🔗', 'بيانات من سيرفيس', 'بيانات من سيرفيس أو طبقة']] } ] },
    { t: 'تصدير وتقارير', g: [
      { t: 'تصدير', b: [['📤', 'تحويل وتصدير', 'تحويل وتصدير', 1]] },
      { t: 'تقارير', b: [['📊', 'تقرير وداشبورد', 'تقرير وداشبورد', 1], ['🧮', 'جدول الكميات', 'جدول الكميات']] } ] },
    { t: 'الفريق', g: [
      { t: 'مزامنة', b: [['☁️', 'حفظ ومزامنة', 'حفظ ومزامنة', 1]] },
      { t: 'الموقع', b: [['👷', 'الموقع والفريق', 'الموقع والفريق', 1]] } ] }
  ];
  const rb = el('div', 'rb'); rb.id = 'ribbon'; const rbT = el('div', 'rb-tabs'); const rbB = el('div', 'rb-body'); const brand = el('div', 'rb-brand'); brand.innerHTML = '<span class="rb-logo">◈</span><b>GIS Viewer</b><small class="rb-ver">' + window.GV_APPV + '</small>'; rbT.appendChild(brand); rb.append(rbT, rbB);
  let cur = +(GV.store.get('gv_rbTab') || 0), mini = GV.store.get('gv_rbMini') === '1';
  const panes = RB.map((tab, i) => { const b = el('button', 'rb-tab', tab.t); b.onclick = () => { if (cur === i && !mini) { } cur = i; GV.store.set('gv_rbTab', i); mini = false; GV.store.set('gv_rbMini', '0'); paint(); }; b.ondblclick = () => { mini = !mini; GV.store.set('gv_rbMini', mini ? '1' : '0'); paint(); }; rbT.appendChild(b);
    const pane = el('div', 'rb-pane'); tab.g.forEach(g => { const G = el('div', 'rb-g'); const row = el('div', 'rb-gb'); g.b.forEach(([ic, t, x, big]) => { if (typeof x !== 'function' && x[0] !== '#' && !tileBy(x) && x !== '[data-open]') return; const bt = el('button', 'rb-b' + (big ? ' big' : '')); bt.innerHTML = '<span>' + ic + '</span><small>' + t + '</small>'; bt.title = t; bt.onclick = x === '[data-open]' ? () => $('#fileInput').click() : act(x); row.appendChild(bt); }); if (row.children.length) { G.append(row, el('div', 'rb-gt', g.t)); pane.appendChild(G); } }); rbB.appendChild(pane); return { b, pane }; });
  const sp2 = el('div', 'rb-sp'); rbT.appendChild(sp2);
  const sr = el('input', 'rb-search'); sr.type = 'search'; sr.placeholder = '🔎 ابحث عن أداة'; sr.onkeydown = e => { if (e.key === 'Enter' && sr.value.trim()) { GV.openSheet('#toolsSheet'); si.value = sr.value; si.dispatchEvent(new Event('input')); } }; rbT.appendChild(sr);
  const mn = el('button', 'rb-min', '⌃'); mn.title = 'صغّر / كبّر الشريط'; mn.onclick = () => { mini = !mini; GV.store.set('gv_rbMini', mini ? '1' : '0'); paint(); }; rbT.appendChild(mn);
  function paint() { panes.forEach((p, i) => { p.b.classList.toggle('on', i === cur); p.pane.style.display = i === cur && !mini ? '' : 'none'; }); rb.classList.toggle('mini', mini); mn.textContent = mini ? '⌄' : '⌃'; document.documentElement.style.setProperty('--rbh', (mini ? 38 : 124) + 'px'); }
  if (cur >= panes.length) cur = 0; paint(); document.body.prepend(rb); document.body.classList.add('rb-on');

  /* ---------- start screen: a welcome workspace instead of the small card in the middle ---------- */
  { const E = document.querySelector('.empty'), card = E && E.querySelector('.empty-card'); if (card) {
    const modes = card.querySelector('.modes'), close = card.querySelector('#homeClose'); const W = el('div', 'st-wrap');
    const hero = el('div', 'st-hero'); hero.innerHTML = '<div class="st-logo">◈</div><div><h1>GIS Viewer</h1><p>كاد · GIS · مدني · هيدروليك · تنسيق شبكات · ثلاثي الأبعاد — في مكان واحد</p></div>';
    const drop = el('button', 'st-drop'); drop.innerHTML = '<span class="st-di">⤓</span><b>اسحب ملفاتك هنا أو دوس عشان تفتح</b><small>DWG · DXF · GDB · SHP · GeoJSON · KML · GPKG · Excel/CSV · LandXML · TIF</small>';
    drop.onclick = () => $('#fileInput').click();
    ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); })); ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('over')));
    drop.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length && GV.handleFiles) GV.handleFiles([...e.dataTransfer.files]); });
    const left = el('div', 'st-main'); left.append(hero, drop, el('h3', 'st-h', 'ابدأ بـ')); if (modes) { modes.classList.add('st-modes'); left.appendChild(modes); }
    const right = el('div', 'st-side');
    const sec = (t) => { const d = el('div', 'st-box'); d.appendChild(el('h3', 'st-h', t)); right.appendChild(d); return d; };
    let projs = []; try { projs = JSON.parse(GV.store.get('gv_projects') || '[]'); } catch (e) { }
    const pb = sec('🏗 مشاريعك'); if (projs.length) projs.slice(0, 6).forEach(p => { const b = el('button', 'st-item'); b.innerHTML = '<b>' + p.name + '</b><small>افتح المشروع وفحص التعارضات</small>'; b.onclick = () => { GV.store.set('gv_proj', p.id); if (close) close.click(); GV.openClash && GV.openClash(); }; pb.appendChild(b); }); else pb.appendChild(el('div', 'muted small', 'لسه معملتش مشروع — من «المشروع والتنسيق» تجمع لوحات كل الشبكات في مشروع واحد.'));
    const tb = sec('⚡ أدوات بتستخدمها'); const u = used(); const rec2 = Object.keys(u).sort((a, b) => u[b] - u[a]).slice(0, 5).map(n => tiles.find(t => nameOf(t) === n)).filter(Boolean);
    (rec2.length ? rec2 : ['من الكاد لـ GIS', 'التحليل الهيدروليكي', 'عرض ثلاثي تحت الأرض'].map(n => tileBy(n)).filter(Boolean)).forEach(t => { const b = el('button', 'st-chip', (t.querySelector('span') || {}).textContent + ' ' + nameOf(t)); b.onclick = () => t.click(); tb.appendChild(b); });
    const ib = sec('🔒 شغلك في أمان'); ib.appendChild(el('div', 'muted small', 'ملفاتك الأصلية مبتتعدلش — كل الشغل على نسخة، والحفظ بيتزامن بين اللابتوب والموبايل.'));
    W.append(left, right); card.textContent = ''; card.appendChild(W); if (close) card.appendChild(close); card.classList.add('st-card'); } }

  /* ---------- general polish ---------- */
  const css = document.createElement('style'); css.textContent = [
    // tools sheet
    '.tl{display:flex;flex-direction:column;gap:8px}',
    '.tl-search{position:sticky;top:-12px;z-index:2;padding:4px 0 6px;background:var(--card)}.tl-search input{width:100%;padding:11px 14px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:inherit;font:inherit}',
    '.tl-res{align-self:stretch;justify-content:center}',
    '.tl-rec{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.tl-rec:empty{display:none}.tl-rl{font-size:12px;color:var(--muted)}',
    '.tl-sec{border:1px solid var(--line);border-radius:14px;background:var(--card);overflow:hidden}',
    '.tl-sec>summary{list-style:none;display:flex;align-items:center;gap:10px;padding:10px 12px;cursor:pointer;user-select:none}.tl-sec>summary::-webkit-details-marker{display:none}',
    '.tl-sec>summary::after{content:"‹";margin-inline-start:4px;font-size:20px;color:var(--muted);transition:transform .2s}.tl-sec[open]>summary::after{transform:rotate(-90deg)}',
    '.tl-ic{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--bg);font-size:19px;flex:none}',
    '.tl-tt{flex:1;display:flex;flex-direction:column;min-width:0}.tl-tt b{font-size:14.5px}.tl-tt small{font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.tl-n{font-size:11px;min-width:22px;height:22px;border-radius:11px;background:var(--bg);color:var(--muted);display:grid;place-items:center;padding:0 6px}',
    '.tl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;padding:0 10px 10px}',
    '.tool.tl-tile{display:grid!important;grid-template-columns:38px 1fr;grid-template-rows:auto auto;column-gap:10px;row-gap:1px;align-items:center;padding:10px 12px;border-radius:12px;min-height:62px;grid-column:auto!important;transition:transform .12s,border-color .12s,box-shadow .12s}',
    '.tool.tl-tile>span{grid-row:1/3;width:38px;height:38px;border-radius:10px;display:grid;place-items:center;background:var(--card);font-size:20px}',
    '.tool.tl-tile>b{font-size:14px;line-height:1.3}.tool.tl-tile>small{font-size:11.5px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '.tool.tl-tile:hover{border-color:var(--accent);transform:translateY(-1px);box-shadow:0 4px 14px rgba(14,124,134,.15)}',
    // headers: title gets room, buttons stay compact, nothing ends up as "ال…"
    '.sh-head{gap:6px;flex-wrap:wrap;row-gap:6px}.sh-head h2{min-width:110px;flex:1 1 140px}',
    '.sh-head .chip{padding:5px 10px;font-size:13px}',
    // toast: readable width on phones, buttons beside the text
    '#toast{width:max-content;max-width:min(92vw,560px);min-width:min(260px,88vw)}',
    // steps / cards spacing
    '.step{border-radius:14px}.step>b:first-child{display:block;margin-bottom:6px}',
    '.sh-body{scrollbar-width:thin}.sh-body::-webkit-scrollbar{width:8px}.sh-body::-webkit-scrollbar-thumb{background:var(--line);border-radius:8px}',
    'button.chip:focus-visible,.tool:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
    '.tl-hub{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}.tl-card{display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:start;padding:14px;border-radius:16px;border:1px solid var(--line);background:linear-gradient(150deg,rgba(43,179,190,.16),rgba(43,179,190,.02));transition:transform .12s,border-color .12s}.tl-card:hover{transform:translateY(-2px);border-color:var(--accent)}.tl-ci{font-size:26px;margin-bottom:4px}.tl-card b{font-size:14.5px}.tl-card small{font-size:11.5px;color:var(--muted);line-height:1.4}.tl-card em{font-style:normal;font-size:11px;color:var(--accent);margin-top:4px}.tl-back{align-self:flex-start}',
    '.rb{display:none}',
    '.empty{pointer-events:auto;background:radial-gradient(1200px 600px at 85% -10%,rgba(43,179,190,.22),transparent 60%),radial-gradient(900px 500px at 0% 110%,rgba(99,102,241,.16),transparent 60%),rgba(9,16,19,.94);backdrop-filter:blur(3px);align-items:flex-start;overflow:auto;padding:calc(var(--rbh,0px) + 28px) 18px 110px}',
    '.empty-card.st-card{max-width:1100px;width:100%;background:none!important;box-shadow:none!important;backdrop-filter:none;padding:0;text-align:start}',
    '.st-wrap{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:22px}',
    '.st-hero{display:flex;gap:16px;align-items:center;margin-bottom:18px}.st-hero h1{margin:0;font-size:30px;background:linear-gradient(90deg,#9fe3e8,#2bb3be);-webkit-background-clip:text;background-clip:text;color:transparent}.st-hero p{margin:4px 0 0;color:var(--muted);font-size:14px}',
    '.st-logo{width:58px;height:58px;border-radius:18px;display:grid;place-items:center;font-size:30px;color:#fff;background:linear-gradient(135deg,#0e7c86,#2bb3be 60%,#6366f1);box-shadow:0 10px 30px rgba(43,179,190,.35);flex:none}',
    '.st-drop{width:100%;display:flex;flex-direction:column;align-items:center;gap:6px;padding:30px 18px;border-radius:20px;border:2px dashed rgba(43,179,190,.55);background:rgba(43,179,190,.07);transition:.15s}.st-drop:hover,.st-drop.over{background:rgba(43,179,190,.16);border-color:#2bb3be;transform:translateY(-1px)}.st-di{font-size:34px;color:#2bb3be}.st-drop b{font-size:16px}.st-drop small{color:var(--muted);font-size:12px;text-align:center}',
    '.st-h{font-size:14px;color:var(--muted);margin:20px 2px 10px;font-weight:600}',
    '.modes.st-modes{grid-template-columns:repeat(4,1fr);margin:0}.st-modes .mode{align-items:flex-start;text-align:start;padding:16px 14px;border-radius:18px;background:linear-gradient(160deg,rgba(255,255,255,.05),rgba(255,255,255,.01));border:1px solid var(--line);transition:.15s}.st-modes .mode:hover{border-color:#2bb3be;transform:translateY(-2px);box-shadow:0 8px 24px rgba(0,0,0,.25)}.st-modes .mode span{font-size:28px;width:50px;height:50px;border-radius:14px;display:grid;place-items:center;background:rgba(43,179,190,.14);margin-bottom:6px}.st-modes .mode.hot{background:linear-gradient(160deg,rgba(43,179,190,.25),rgba(99,102,241,.12));border-color:#2bb3be}',
    '.st-side{display:flex;flex-direction:column;gap:12px;padding-top:6px}.st-box{padding:4px 16px 14px;border-radius:18px;border:1px solid var(--line);background:rgba(255,255,255,.03)}.st-box .st-h{margin-top:12px}',
    '.st-item{display:flex;flex-direction:column;align-items:flex-start;width:100%;text-align:start;padding:9px 12px;border-radius:12px;margin-bottom:6px;background:var(--bg);border:1px solid var(--line)}.st-item:hover{border-color:#2bb3be}.st-item small{color:var(--muted);font-size:11.5px}',
    '.st-chip{display:inline-flex;margin:0 0 6px 6px;padding:7px 12px;border-radius:20px;border:1px solid var(--line);background:var(--bg);font-size:13px}.st-chip:hover{border-color:#2bb3be}',
    '.st-card .home-x{margin-top:18px}',
    '@media (max-width:900px){.st-wrap{grid-template-columns:1fr}.modes.st-modes{grid-template-columns:1fr 1fr}.st-hero h1{font-size:24px}.st-logo{width:46px;height:46px;font-size:24px}.empty{padding-top:calc(var(--st) + 70px)}}',
    '@media (min-width:900px){.rb{display:block;position:fixed;top:0;left:0;right:0;z-index:950;background:linear-gradient(180deg,#0c1d26,#0a171e);border-bottom:1px solid #1f3640;box-shadow:0 4px 18px rgba(0,0,0,.35);color:#e3eef0;direction:rtl}',
    ' .rb-tabs{display:flex;align-items:stretch;gap:2px;padding:0 10px;height:38px}.rb-brand{display:flex;align-items:center;gap:8px;padding-inline-end:14px;margin-inline-end:6px;border-inline-end:1px solid #1f3640;font-size:15px}.rb-logo{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:linear-gradient(135deg,#0e7c86,#2bb3be);color:#fff;font-size:15px}',
    ' .rb-tab{padding:0 14px;color:#9ab4bb;font-size:13.5px;border-radius:8px 8px 0 0;margin-top:4px;position:relative}.rb-tab:hover{color:#fff;background:rgba(255,255,255,.04)}.rb-tab.on{color:#fff;background:#13262f;font-weight:700}.rb-tab.on::after{content:"";position:absolute;left:10px;right:10px;bottom:0;height:3px;border-radius:3px;background:#2bb3be}',
    ' .rb-ver{font-size:10.5px;color:#6f8d95;margin-inline-start:4px;padding:1px 6px;border:1px solid #22414b;border-radius:8px}.rb-sp{flex:1}.rb-search{align-self:center;width:200px;padding:6px 12px;border-radius:18px;border:1px solid #22414b;background:#0d2028;color:#e3eef0;font:inherit;font-size:13px}.rb-min{width:34px;color:#9ab4bb;font-size:16px}',
    ' .rb-body{background:#13262f;border-top:1px solid #1f3640}.rb-pane{display:flex;align-items:stretch;padding:6px 8px 0;height:86px;overflow-x:auto}',
    ' .rb-g{display:flex;flex-direction:column;padding:0 6px;border-inline-start:1px solid #22414b}.rb-g:first-child{border:0}.rb-gb{display:flex;gap:2px;flex:1;align-items:stretch}.rb-gt{text-align:center;font-size:11px;color:#6f8d95;padding:2px 0 4px}',
    ' .rb-b{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:64px;max-width:96px;padding:4px 6px;border-radius:8px;color:#dbe9ec}.rb-b span{font-size:20px;line-height:1}.rb-b small{font-size:11.5px;line-height:1.2;text-align:center}.rb-b.big span{font-size:26px}.rb-b:hover{background:rgba(43,179,190,.16)}.rb-b:active{background:rgba(43,179,190,.3)}',
    ' body.rb-on .top{display:none}body.rb-on .fab-col{top:calc(var(--rbh) + 12px)}body.rb-on .open-bar.dock{display:none}',
    ' body.rb-on .sheet:not(.dock){top:calc(var(--rbh) + 12px)}body.rb-on .sheet.dock{max-height:calc(100vh - var(--rbh) - 24px)}body.rb-on #layerSheet{top:calc(var(--rbh) + 12px)}body.rb-on .empty{padding-top:calc(var(--rbh) + 28px)}}',
    // Lists follow the width of their own panel (container queries), not the screen: shrink the layers panel on the laptop or open it
    // on a phone and the group / layer names wrap onto full lines, the group buttons drop to a row under the name, and sizes scale.
    '.sh-body{container-type:inline-size;container-name:shb}',
    '.lpar{border:1.5px solid var(--acc,#2bb3c0);border-radius:14px;padding:6px 8px;background:rgba(43,179,192,.06)}.lpar>.src-head .src-title b{color:var(--acc,#2bb3c0)}.lpar-in{margin-inline-start:10px;padding-inline-start:8px;border-inline-start:2px solid rgba(43,179,192,.35)}.lpar-in .lgrp{margin-bottom:8px}.lp-pick{max-height:50vh;overflow:auto;margin:8px 0}',
    '.src-title b{font-size:clamp(13px,3.6cqi,15px);white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;line-height:1.35}.lyr-name{font-size:clamp(12.5px,3.4cqi,14.5px);white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;line-height:1.35}',
    '@container shb (max-width:620px){.src-head{flex-wrap:wrap;row-gap:4px}.src-head>.src-title{flex:1 1 100%;display:flex;align-items:center;gap:6px;flex-wrap:wrap}.src-title b{flex:1 1 0;min-width:0;white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;line-height:1.35}.src-head>.icon-btn{margin-inline-start:0}.lgrp>.src-head{border-bottom:1px solid var(--line);padding-bottom:6px}.lyr-name{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;line-height:1.35}}',
    '@container shb (max-width:400px){.src-head>.icon-btn.small{width:30px;height:30px;min-width:30px;font-size:13px;padding:0}.src-head{gap:5px}.lyr{gap:7px;padding:6px}}',
    '@media (max-width:600px){.tl-hub{grid-template-columns:1fr 1fr;gap:8px}.tl-card{padding:11px}}',
    '@media (max-width:600px){.tl-grid{grid-template-columns:1fr 1fr;gap:6px;padding:0 8px 8px}.tool.tl-tile{grid-template-columns:1fr;grid-template-rows:auto auto auto;padding:9px;min-height:0}.tool.tl-tile>span{grid-row:auto;width:32px;height:32px;font-size:17px}.tool.tl-tile>small{-webkit-line-clamp:2}}'
  ].join('');
  document.head.appendChild(css);
  // the GitHub-copy toast style notice ("صفحة Claude مش بتسمح…") and others use .note-pop on phones: keep its text in one block
  const st2 = document.createElement('style'); st2.textContent = '.base-help{width:min(94vw,560px)!important;max-width:94vw!important;flex-wrap:wrap}.base-help>div{min-width:180px;flex:1 1 200px}';
  document.head.appendChild(st2);
})();
