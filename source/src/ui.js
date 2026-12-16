/* 🧭 Interface organisation: the tools sheet rebuilt into clear categories with search and "recently used", plus general
   polish (sheet headers that don't truncate, toasts that read well on phones, tidy spacing). Runs last, after every module
   has added its own tiles, so new tools land in the right section automatically. */
(function () {
  'use strict';
  const GV = window.GV; const { $, el } = GV;
  const CATS = [
    { id: 'flow', ic: '🚀', t: 'مسارات الشغل الكاملة', d: 'من أول الملف لحد التسليم خطوة بخطوة', m: ['من الكاد لـ GIS', 'فحص وتسليم داتا GIS'] },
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
    '@media (max-width:600px){.tl-grid{grid-template-columns:1fr 1fr;gap:6px;padding:0 8px 8px}.tool.tl-tile{grid-template-columns:1fr;grid-template-rows:auto auto auto;padding:9px;min-height:0}.tool.tl-tile>span{grid-row:auto;width:32px;height:32px;font-size:17px}.tool.tl-tile>small{-webkit-line-clamp:2}}'
  ].join('');
  document.head.appendChild(css);
  // the GitHub-copy toast style notice ("صفحة Claude مش بتسمح…") and others use .note-pop on phones: keep its text in one block
  const st2 = document.createElement('style'); st2.textContent = '.base-help{width:min(94vw,560px)!important;max-width:94vw!important;flex-wrap:wrap}.base-help>div{min-width:180px;flex:1 1 200px}';
  document.head.appendChild(st2);
})();
