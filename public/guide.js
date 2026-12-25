/* ============================================================
   AEC VERSE — Tour Guide แนะนำเครื่องมือในโลก 3D
   พาดูทีละอย่าง: ส่องไฟที่ปุ่มจริงบนจอ พร้อมคำอธิบายสั้นๆ ข้างปุ่ม
   เปิดเองครั้งแรกหลังกด "เริ่มสำรวจ" เปิดซ้ำได้จากปุ่ม "?" / แถบล่าง / เมนูบนมือถือ

   เพิ่มขั้นใหม่: เติมใน STEPS
     at     = ปุ่มที่ส่องไฟ (หลายอันได้ จะครอบรวมกัน) ไม่มี = การ์ดกลางจอ
     host   = ปุ่มอยู่ในหน้าหลักที่ครอบโลก 3D ไว้ ไม่ได้อยู่ในหน้านี้
     panel  = แผงข้างที่ต้องเปิดก่อน
     when   = เงื่อนไขที่จะแสดงขั้นนี้
   ปุ่มที่ผู้ใช้คนนั้นไม่มีสิทธิ์เห็นจะถูกข้ามให้เอง ไม่ต้องเขียนเงื่อนไขซ้ำ
   ============================================================ */
window.AecGuide = (function () {
  'use strict';
  const root = document.documentElement;
  const $ = s => document.querySelector(s);
  const isAdmin = () => !!window.AEC_IS_ADMIN;
  const phone = () => root.classList.contains('aec-phone');
  const touch = () => root.classList.contains('aec-touch');
  const playing = () => root.classList.contains('aec-playing');
  const LEFT = 'left-col', RIGHT = 'right-col';

  const STEPS = [
    { id: 'welcome', title: 'พาดูเครื่องมือ',
      text: () => 'ใช้เวลาประมาณหนึ่งนาที กด "ถัดไป" เพื่อดูทีละอย่าง หรือกด "สารบัญ" เพื่อเลือกเฉพาะเรื่องที่อยากรู้' },
    { id: 'walk', title: 'เดิน', when: () => playing() && !touch(), keys: ['W', 'A', 'S', 'D'],
      text: () => 'กดค้างเพื่อเดินและหันตัว กด Space เพื่อกระโดด ลากเมาส์เพื่อหมุนกล้อง และเลื่อนล้อเมาส์เพื่อซูม' },
    { id: 'stick', title: 'เดิน', when: () => playing() && touch(), at: ['#mobile-joystick-zone'],
      text: () => 'ลากวงกลมนี้ไปทางที่อยากเดิน ใช้อีกนิ้วลากบนฉากเพื่อหมุนกล้อง และกางสองนิ้วเพื่อซูม' },
    { id: 'actions', title: 'ดูข้อมูลและกระโดด', when: () => playing() && touch(), at: ['#btn-mobile-interact', '#btn-mobile-jump'],
      text: () => 'เดินเข้าใกล้อุปกรณ์แล้วกด "ดูข้อมูล" เพื่ออ่านรายละเอียด' },
    { id: 'view', title: 'เปลี่ยนมุมกล้อง', host: true, at: ['#viewTabs'], alt: '#view-dock',
      text: () => '3D คือกล้องตามหลังตัวละคร มุมบนเห็นผังทั้งโรงงาน ส่วนมุมคนมองผ่านสายตาตัวละคร' },
    { id: 'mission', title: 'ภารกิจ', host: true, at: ['#missionBtn', '.side [aria-labelledby="hMission"]'], any: true,
      text: () => 'บอกว่าต้องไปดูจุดไหนบ้าง และดูไปแล้วกี่จุด' },
    { id: 'click', title: 'ดูข้อมูลอุปกรณ์',
      text: () => (touch() ? 'แตะ' : 'คลิก') + 'อุปกรณ์ในฉากได้เลย แม้อยู่ไกล จะมีป้ายบอกหน้าที่และข้อควรระวัง ในป้ายมีปุ่มให้ตัวละครเดินไปหา และปุ่มลองใช้งาน' },
    { id: 'menu', title: 'เมนูเครื่องมือ', at: ['#pm-btn'], when: phone,
      text: () => 'เครื่องมือ รายการจุด แชท ไมค์ และคู่มือนี้ อยู่ในปุ่มนี้ทั้งหมด' },
    { id: 'model', title: 'โมเดลโรงงาน', panel: [LEFT, 'dashboard'], at: ['#tab-dashboard'],
      text: () => isAdmin() ? 'อัปโหลดโมเดลใหม่ เลือกตัวที่เคยอัปโหลดไว้ และบันทึกทั้งฉากเก็บเป็นไฟล์สำรอง ทุกคนในโลกจะเห็นตามทันที'
        : 'ดูรายการโมเดลที่เคยอัปโหลดไว้' },
    { id: 'move', title: 'จัดตำแหน่งโมเดล', panel: [LEFT, 'transform-panel'], at: ['#btn-toggle-lock'],
      text: () => 'โมเดลล็อกอยู่เพื่อกันขยับพลาด กดปลดล็อกก่อน แล้วลากแกนสีในฉากหรือใส่ตัวเลขด้านล่างเพื่อย้าย หมุน และปรับขนาด' },
    { id: 'surface', title: 'มองทะลุโมเดล', panel: [LEFT, 'transform-panel'], at: ['#mode-solid', '#mode-wireframe', '#mode-xray'],
      text: () => 'Solid คือแบบปกติ Wireframe เห็นเป็นเส้นโครง X-Ray มองทะลุเข้าไปข้างใน เปลี่ยนแค่บนจอของคุณ' },
    { id: 'layers', title: 'เลเยอร์ความปลอดภัย', panel: [LEFT, 'safety-panel'], at: ['#layer-exzone', '#layer-setback', '#layer-lightning', '#layer-ppe', '#layer-tags'], row: '.layer-row',
      text: () => 'ติ๊กเพื่อแสดงพื้นที่เสี่ยงติดไฟ ระยะร่น รัศมีป้องกันฟ้าผ่า และเขตที่ต้องสวม PPE ทับบนโรงงาน' },
    { id: 'measure', title: 'วัดระยะ', panel: [LEFT, 'safety-panel'], at: ['#btn-measure-panel'],
      text: () => 'กดปุ่มนี้แล้ว' + (touch() ? 'แตะ' : 'คลิก') + 'สองจุดในฉาก จะได้ระยะจริงเป็นเมตร' },
    { id: 'place', title: 'ปักจุดในฉาก', panel: [LEFT, 'safety-panel'], at: ['#btn-place-marker', '#btn-place-zone', '#btn-place-sos'],
      text: () => 'เลือกชนิดจุดแล้ว' + (touch() ? 'แตะ' : 'คลิก') + 'ตำแหน่งในฉาก มีจุดทั่วไป เขตระยะปลอดภัย และจุดรวมพลฉุกเฉิน' },
    { id: 'parts', title: 'ค้นหาชิ้นส่วน', panel: [RIGHT, 'details-panel'], at: ['#mesh-filter'], row: '.mesh-filter-box',
      text: () => 'พิมพ์ชื่อเพื่อหาอุปกรณ์ แล้วกดชื่อในรายการเพื่อเปิดข้อมูลของชิ้นนั้น' },
    { id: 'markers', title: 'จุดที่ปักไว้', panel: [RIGHT, 'marker-list-panel'], at: ['#marker-filter'], row: '.mesh-filter-box',
      text: () => 'ค้นหาจุดแล้วกด "เดินไป" ตัวละครจะเดินไปเอง' + (isAdmin() ? ' ผู้ดูแลย้ายจุด แก้ไข และลบได้จากรายการเดียวกัน' : '') },
    { id: 'sos', title: 'เรียกรวมพลฉุกเฉิน', panel: [RIGHT, 'marker-list-panel'], at: ['#btn-call-emergency'],
      text: () => 'กดแล้วตัวละครของทุกคนในโลกจะเดินไปจุดรวมพลพร้อมกัน ต้องปักจุดฉุกเฉินไว้ก่อน' },
    { id: 'talk', title: 'คุยกับคนอื่น', at: ['#hud-voice', '#hud-chat'], any: true, when: () => !phone() && !window.AEC_GUEST,
      text: () => 'กด V เพื่อเปิดหรือปิดไมค์ และกด / เพื่อพิมพ์แชท คนที่อยู่ใกล้กันจะได้ยินเสียงชัดกว่า' },
    { id: 'exit', title: 'จบการเยี่ยมชม', at: ['#tour-exit'], when: playing,
      text: () => 'ดูครบแล้วกดปุ่มนี้เพื่อออกจากโลก 3D' },
    { id: 'end', title: 'พร้อมใช้งานแล้ว',
      text: () => 'อยากดูอีกครั้ง ' + (phone() ? 'เปิดเมนูแล้วเลือก "คู่มือการใช้งาน"' : 'กดปุ่ม ? ที่มุมซ้ายล่างของฉาก') }
  ];

  let overlay = null, card, ring, list = [], cur = 0, timer = null, lit = [], saved = null, waiting = null;
  const hostEls = new Map();   // ปุ่มของหน้าหลักถูกซ่อนตอนการ์ดบังฉาก (มือถือ) จึงต้องหาไว้ตั้งแต่ก่อนเปิด

  // ---------- หาปุ่ม ----------
  function hostDoc() {
    try { return window.parent !== window ? window.parent.document : null; } catch (e) { return null; }
  }
  const shown = el => !!el && el.getClientRects().length > 0;
  // ปุ่มในแผงที่ยังปิดอยู่วัดขนาดไม่ได้ จึงดูแค่ว่าถูกซ่อนด้วยสิทธิ์หรือไม่
  function allowed(el) {
    for (let n = el; n && !n.classList.contains('panel') && !n.classList.contains('side-tabs'); n = n.parentElement) {
      if (n.style.display === 'none') return false;
    }
    return !!el;
  }
  // คืน { host, els } หรือ null ถ้าขั้นนี้ไม่มีอะไรให้ชี้
  function targets(step) {
    if (!step.at) return { els: [] };
    if (step.host && hostEls.has(step.id)) return hostEls.get(step.id);
    if (step.host) {
      const d = hostDoc();
      const els = d ? step.at.map(s => d.querySelector(s)).filter(shown) : [];
      if (els.length) return { host: true, els: step.any ? els.slice(0, 1) : els };
      const own = step.alt && $(step.alt);
      return shown(own) ? { els: [own] } : null;
    }
    const els = step.at.map($).filter(step.panel ? allowed : shown).map(e => step.row ? e.closest(step.row) || e : e);
    return els.length ? { els } : null;
  }

  // ---------- เปิดแผงที่ต้องใช้ แล้วคืนของเดิมตอนจบ ----------
  function colHidden(id) { return document.getElementById(id).style.display === 'none'; }
  function toggleCol(id) { if (window.toggleSideCol) window.toggleSideCol(id === LEFT ? 'left' : 'right'); }
  function remember() {
    const tab = id => { const t = document.querySelector('#' + id + ' .side-tab.active'); return t && t.dataset.target; };
    saved = { left: tab('left-tabs'), right: tab('right-tabs'), hidden: [LEFT, RIGHT].filter(colHidden), sections: [] };
  }
  function clickTab(target) {
    const t = document.querySelector('.side-tab[data-target="' + target + '"]');
    if (t && !t.classList.contains('active')) t.click();
  }
  function showPanel(step, els) {
    const mob = window.AecMobile;
    if (!step.panel) { if (phone() && mob) mob.closeDrawers(); return; }
    const [col, target] = step.panel;
    if (phone() && mob) mob.openDrawer(col);
    else if (colHidden(col)) toggleCol(col);
    clickTab(target);
    const sec = els[0] && els[0].closest('.pnl-sec');
    if (sec && !sec.classList.contains('open')) { sec.classList.add('open'); saved.sections.push(sec); }
    if (els[0]) els[0].scrollIntoView({ block: 'center' });
  }
  function restore() {
    if (!saved) return;
    if (window.AecMobile && phone()) window.AecMobile.closeDrawers();
    if (saved.left) clickTab(saved.left);
    if (saved.right) clickTab(saved.right);
    saved.hidden.forEach(id => { if (!colHidden(id)) toggleCol(id); });
    saved.sections.forEach(s => s.classList.remove('open'));
    saved = null;
  }

  // ---------- หน้าตา ----------
  function injectStyle() {
    if (document.getElementById('aec-guide-style')) return;
    const s = document.createElement('style');
    s.id = 'aec-guide-style';
    s.textContent = `
      #aec-guide-overlay{--tg:#2F74D0;position:fixed;inset:0;z-index:9998;display:none;overflow:hidden;font-family:inherit;}
      html.aec-light #aec-guide-overlay{--tg:#1F63BE;}
      #aec-guide-overlay.open{display:block;}
      #aec-guide-overlay.plain{background:rgba(6,9,14,.5);}
      #aec-guide-overlay.outside{background:rgba(6,9,14,.25);}
      .tg-ring{position:absolute;border-radius:10px;border:2px solid var(--tg);pointer-events:none;
        box-shadow:0 0 0 3px rgba(255,255,255,.85),0 0 0 9999px rgba(6,9,14,.55);
        transition:left .22s ease,top .22s ease,width .22s ease,height .22s ease;}
      .plain .tg-ring,.outside .tg-ring{display:none;}
      .tg-card{position:absolute;width:min(330px,calc(100vw - 24px));box-sizing:border-box;padding:16px;border-radius:12px;
        background:var(--panel,#0e131c);border:1px solid var(--border,#1c2531);color:var(--text-0,#eef2f7);
        box-shadow:0 16px 44px rgba(0,0,0,.35);}
      .tg-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:-6px -8px 4px 0;}
      .tg-n{font-size:12px;color:var(--text-2,#8a96a6);font-variant-numeric:tabular-nums;}
      .tg-card button{font-family:inherit;cursor:pointer;}
      .tg-x{width:34px;height:34px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--text-2,#8a96a6);
        display:flex;align-items:center;justify-content:center;}
      .tg-x:hover{color:var(--text-0,#eef2f7);background:var(--panel-2,#131a25);}
      .tg-card h3{margin:0 0 6px;font-size:16px;font-weight:700;line-height:1.4;color:var(--text-0,#eef2f7);}
      .tg-card p{margin:0;font-size:13.5px;line-height:1.65;color:var(--text-1,#b4becb);}
      .tg-keys{display:flex;gap:6px;margin:0 0 10px;}
      .tg-keys kbd{min-width:30px;height:30px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;
        border:1px solid var(--border,#1c2531);border-bottom-width:3px;border-radius:6px;background:var(--panel-2,#131a25);
        font:700 12.5px inherit;font-family:inherit;color:var(--text-0,#eef2f7);}
      .tg-foot{display:flex;align-items:center;gap:8px;margin-top:14px;}
      .tg-foot .sp{flex:1;}
      .tg-foot button{height:36px;padding:0 14px;border-radius:8px;font-size:13px;font-weight:600;white-space:nowrap;
        background:transparent;border:1px solid var(--border,#1c2531);color:var(--text-0,#eef2f7);}
      .tg-foot .tg-toc{padding:0 6px;border-color:transparent;color:var(--text-1,#b4becb);text-decoration:underline;text-underline-offset:3px;}
      .tg-foot .tg-next{background:var(--tg);border-color:var(--tg);color:#fff;}
      .tg-card button:focus-visible{outline:2px solid var(--tg);outline-offset:2px;}
      .tg-foot button[hidden]{display:none;}
      .tg-list{margin:4px 0 0;padding:0;list-style:none;max-height:min(330px,52vh);overflow-y:auto;overscroll-behavior:contain;}
      .tg-list button{display:block;width:100%;min-height:38px;padding:0 10px;border:0;border-radius:7px;background:transparent;
        font-size:13.5px;text-align:left;color:var(--text-0,#eef2f7);}
      .tg-list button:hover{background:var(--panel-2,#131a25);}
      .tg-list button[aria-current]{font-weight:700;color:var(--tg);}
      html:not(.aec-light) .tg-list button[aria-current]{color:#7DB2FB;}
      html.aec-phone .tg-card{width:min(286px,calc(100vw - 32px));padding:12px 13px;}
      html.aec-phone .tg-card h3{font-size:14px;margin-bottom:4px;}
      html.aec-phone .tg-card p{font-size:12.5px;line-height:1.55;}
      html.aec-phone .tg-foot{margin-top:10px;gap:6px;}
      html.aec-phone .tg-foot button{height:32px;padding:0 11px;font-size:12px;}
      html.aec-phone .tg-foot .tg-toc{padding:0 4px;}
      html.aec-phone .tg-list button{min-height:34px;font-size:12.5px;}
      @media (max-height:430px){.tg-card{padding:12px 14px;}.tg-card p{font-size:12.5px;line-height:1.55;}.tg-foot{margin-top:10px;}.tg-card h3{font-size:14.5px;margin-bottom:3px;}}
      @media (prefers-reduced-motion:reduce){.tg-ring{transition:none;}}

      .agd-fab{position:absolute;bottom:12px;left:12px;z-index:34;width:26px;height:26px;border-radius:50%;cursor:pointer;
        display:flex;align-items:center;justify-content:center;background:rgba(14,19,28,.7);border:1px solid #1c2531;color:#8a96a6;
        font-size:12px;font-weight:800;font-family:inherit;opacity:.75;transition:opacity .15s,color .15s,border-color .15s;}
      .agd-fab:hover,.agd-fab:focus-visible{opacity:1;color:#eef2f7;border-color:#33475e;background:rgba(28,37,49,.92);}
      .agd-fab::after{content:'พาดูเครื่องมือ';position:absolute;bottom:calc(100% + 7px);left:0;white-space:nowrap;
        background:#111826;border:1px solid #1c2531;border-radius:7px;padding:5px 9px;font-size:11px;font-weight:600;color:#9aa7b8;
        opacity:0;visibility:hidden;transition:opacity .14s,visibility .14s;pointer-events:none;}
      .agd-fab:hover::after,.agd-fab:focus-visible::after{opacity:1;visibility:visible;}
      @media (hover:none){.agd-fab::after{display:none;}}`;
    document.head.appendChild(s);
  }

  function build() {
    if (overlay) return;
    injectStyle();
    overlay = document.createElement('div');
    overlay.id = 'aec-guide-overlay';
    overlay.innerHTML = '<div class="tg-ring"></div>'
      + '<div class="tg-card" role="dialog" aria-modal="true" aria-labelledby="tg-title">'
      + '<div class="tg-top"><span class="tg-n"></span><button type="button" class="tg-x" aria-label="ปิด">'
      + '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>'
      + '<h3 id="tg-title"></h3><div class="tg-body" aria-live="polite"></div>'
      + '<div class="tg-foot"><button type="button" class="tg-toc">สารบัญ</button><span class="sp"></span>'
      + '<button type="button" class="tg-prev">ย้อนกลับ</button><button type="button" class="tg-next"></button></div></div>';
    document.body.appendChild(overlay);
    ring = overlay.querySelector('.tg-ring');
    card = overlay.querySelector('.tg-card');
    overlay.querySelector('.tg-x').addEventListener('click', close);
    overlay.querySelector('.tg-prev').addEventListener('click', () => go(cur - 1, -1));
    overlay.querySelector('.tg-next').addEventListener('click', () => go(cur + 1, 1));
    overlay.querySelector('.tg-toc').addEventListener('click', contents);
    window.addEventListener('resize', () => { if (isOpen()) place(); });
  }

  const isOpen = () => !!overlay && overlay.classList.contains('open');
  // ระหว่างแนะนำ ปุ่มคีย์บอร์ดเป็นของการ์ดนี้ ไม่ให้ตัวละครเดิน/กระโดดอยู่ข้างหลัง
  window.addEventListener('keydown', e => {
    if (!isOpen()) return;
    e.stopImmediatePropagation();
    const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (move) { e.preventDefault(); if (cur + move >= 0 && cur + move < list.length) go(cur + move, move); }
  }, true);

  function unlight() { lit.forEach(([el, o, off]) => { el.style.outline = o; el.style.outlineOffset = off; }); lit = []; }

  // ---------- ไปขั้นที่ i (dir = ทิศที่จะข้ามไปต่อถ้าขั้นนั้นไม่มีอะไรให้ชี้แล้ว) ----------
  function go(i, dir) {
    if (i >= list.length) return close();
    if (i < 0) return;
    const step = list[i], t = targets(step);
    if (!t) return go(i + (dir || 1), dir || 1);
    unlight();
    cur = i;
    showPanel(step, t.els);
    if (t.host) {
      t.els.forEach(el => {
        lit.push([el, el.style.outline, el.style.outlineOffset]);
        el.style.outline = '3px solid #2F74D0'; el.style.outlineOffset = '2px';
      });
    }
    overlay.toggleAttribute('data-host', !!t.host);      // mobile-world.js: อย่าเพิ่งซ่อนปุ่มของหน้าหลัก กำลังชี้มันอยู่
    overlay.classList.toggle('plain', !t.els.length);
    overlay.classList.toggle('outside', !!t.host);
    card.querySelector('.tg-n').textContent = (i + 1) + ' / ' + list.length;
    card.querySelector('h3').textContent = step.title;
    const body = card.querySelector('.tg-body');
    body.textContent = '';
    if (step.keys) {
      const k = document.createElement('div');
      k.className = 'tg-keys';
      step.keys.forEach(x => { const b = document.createElement('kbd'); b.textContent = x; k.appendChild(b); });
      body.appendChild(k);
    }
    const p = document.createElement('p');
    p.textContent = step.text() + (window.AEC_GUEST && step.panel ? ' (ใช้ได้หลังเข้าสู่ระบบ)' : '');
    body.appendChild(p);
    card.querySelector('.tg-foot').style.display = '';
    card.querySelector('.tg-prev').hidden = i === 0;
    const next = card.querySelector('.tg-next');
    next.textContent = i === list.length - 1 ? 'เริ่มใช้งาน' : 'ถัดไป';
    next.focus({ preventScroll: true });
    place();
  }

  function contents() {
    unlight();
    if (window.AecMobile && phone()) window.AecMobile.closeDrawers();
    overlay.removeAttribute('data-host');
    overlay.classList.remove('outside');
    overlay.classList.add('plain');
    card.querySelector('h3').textContent = 'สารบัญ';
    card.querySelector('.tg-n').textContent = '';
    card.querySelector('.tg-foot').style.display = 'none';
    const ul = document.createElement('ul');
    ul.className = 'tg-list';
    list.forEach((s, i) => {
      if (s.id === 'welcome' || s.id === 'end') return;
      const li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button';
      b.textContent = s.title;
      if (i === cur) b.setAttribute('aria-current', 'step');
      b.addEventListener('click', () => go(i, 1));
      li.appendChild(b); ul.appendChild(li);
    });
    const body = card.querySelector('.tg-body');
    body.textContent = '';
    body.appendChild(ul);
    place();
  }

  // ---------- วางวงส่องไฟกับการ์ด ----------
  function place() {
    const W = window.innerWidth, H = window.innerHeight, M = 12, GAP = 14;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const put = (x, y) => {
      card.style.left = Math.round(Math.max(M, Math.min(x, W - cw - M))) + 'px';
      card.style.top = Math.round(Math.max(M, Math.min(y, H - ch - M))) + 'px';
    };
    if (overlay.classList.contains('outside')) return put((W - cw) / 2, phone() ? H - ch - 24 : 24);
    if (overlay.classList.contains('plain')) return put((W - cw) / 2, (H - ch) / 2);
    const t = targets(list[cur]);
    const rs = t ? t.els.map(e => e.getBoundingClientRect()).filter(r => r.width) : [];
    if (!rs.length) { overlay.classList.add('plain'); return put((W - cw) / 2, (H - ch) / 2); }
    const l = Math.max(2, Math.min(...rs.map(r => r.left)) - 5), r = Math.min(W - 2, Math.max(...rs.map(r => r.right)) + 5);
    const a = Math.max(2, Math.min(...rs.map(r => r.top)) - 5), b = Math.min(H - 2, Math.max(...rs.map(r => r.bottom)) + 5);
    Object.assign(ring.style, { left: l + 'px', top: a + 'px', width: (r - l) + 'px', height: (b - a) + 'px' });
    const midY = (a + b) / 2 - ch / 2, midX = (l + r) / 2 - cw / 2;
    if (W - r >= cw + GAP + M) put(r + GAP, midY);
    else if (l >= cw + GAP + M) put(l - GAP - cw, midY);
    else if (a >= ch + GAP + M) put(midX, a - GAP - ch);
    else if (H - b >= ch + GAP + M) put(midX, b + GAP);
    else put(midX, a > H - b ? M : H);
  }

  // ---------- เปิด/ปิด ----------
  function open() {
    if (isOpen() || window.AEC_XR_ACTIVE) return;
    clearInterval(waiting);
    build();
    remember();
    hostEls.clear();
    list = STEPS.filter(s => {
      const t = (!s.when || s.when()) && targets(s);
      if (t && t.host) hostEls.set(s.id, t);
      return !!t;
    });
    overlay.classList.add('open');
    go(0, 1);
    timer = setInterval(() => { if (window.AEC_XR_ACTIVE) close(); else place(); }, 250);   // ปุ่มขยับ/แผงเปลี่ยนขนาดระหว่างดู
  }
  function close() {
    if (!isOpen()) return;
    clearInterval(timer);
    unlight();
    overlay.classList.remove('open');
    overlay.removeAttribute('data-host');
    restore();
    try { localStorage.setItem('aec_guide_hidden', '1'); } catch (e) { /* โหมดส่วนตัว */ }   // ดูหรือข้ามไปแล้ว ไม่ต้องเปิดเองอีก
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // ปุ่ม "?" มุมซ้ายล่างของฉาก — เปิดดูซ้ำได้เสมอ
  function mountFab() {
    if ($('.agd-fab')) return;
    injectStyle();
    const host = document.getElementById('canvas-container') || document.body;
    const fab = document.createElement('button');
    fab.className = 'agd-fab';
    fab.type = 'button';
    fab.textContent = '?';
    fab.setAttribute('aria-label', 'พาดูเครื่องมือ');
    if (host === document.body) fab.style.position = 'fixed';
    fab.addEventListener('click', open);
    host.appendChild(fab);
  }

  // เปิดให้เองครั้งแรก หลังกดเริ่มสำรวจแล้ว (ก่อนหน้านั้นปุ่มควบคุมยังไม่ขึ้น ไม่มีอะไรให้ชี้)
  function autoOpenOnce() {
    mountFab();
    try { if (localStorage.getItem('aec_guide_hidden') === '1') return; } catch (e) { /* โหมดส่วนตัว */ }
    let since = 0;
    waiting = setInterval(() => {
      const busy = !playing() || window.AEC_XR_ACTIVE;
      since = busy ? 0 : since + 1;
      if (since >= 5) open();                             // ราว 2.5 วินาที ให้กล้องเข้าที่ก่อน
    }, 500);
  }

  return { open, close, autoOpenOnce, mountFab, refresh() {}, STEPS };
})();
