/* ============================================================
   หน้าหลักบนมือถือ — ใช้ร่วมกันทั้ง Visitor.html (ผู้ใช้) และ Console.html (แอดมิน)
   สร้างเมนูล่างจากแท็บเดิม (#tabs) การกดใช้ data-route ตัวเดียวกัน จึงไม่ต้องแก้ตัวสลับหน้า
   โหลดก่อน visitor.js / console.js เพราะสองไฟล์นั้นใช้ AecPhone.pageCss กับหน้าที่ฝังไว้
   ============================================================ */
(function () {
  'use strict';
  const QUERY = '(max-width:900px),(max-height:500px) and (pointer:coarse)';

  // หน้าที่ฝังออกแบบไว้สำหรับจอกว้าง — จอเล็กให้เรียงคอลัมน์เดียว ตารางเลื่อนในกรอบตัวเอง
  const pageCss = '@media (max-width:760px){'
    + 'html,body{overflow-x:hidden}'
    // ย่อทั้งหน้า 12% เฟรม 3D ข้างในคงขนาดเดิม ช่องกรอกคิดเผื่อให้ยังได้ 16px จริง (เล็กกว่านี้ iPhone ซูมเอง)
    + '.page-content{zoom:.88;padding:12px 12px 20px !important}.page-content iframe{zoom:1.1364}'
    + '.g2,.g3,.g8-4,.g7-5,.g12-3,.g12-8-4,.g12-4-8{grid-template-columns:minmax(0,1fr) !important}'
    + '.g4{grid-template-columns:repeat(2,minmax(0,1fr)) !important}'
    + '.grid>*,.card{min-width:0}'
    + '.card{overflow-wrap:anywhere}'
    + '.card:has(>table){overflow-x:auto}.card>table{min-width:640px}'
    + '.tabs{display:flex !important;flex-wrap:nowrap !important;overflow-x:auto;scrollbar-width:none;max-width:100%}.tabs::-webkit-scrollbar{display:none}'
    + '.tabs .tab{flex:0 0 auto;white-space:nowrap;min-height:36px;display:flex;align-items:center}'
    + '.search-box{width:100% !important;min-height:40px}'
    + '.btn,.btn-sm{min-height:38px}'
    + 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),select,textarea{font-size:16px !important}.page-content :is(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),select,textarea){font-size:18.2px !important}'
    + '.step-flow{display:grid !important;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 8px}.step-flow .arrow{display:none}.step-flow .step{min-width:0}'
    // ภาพหัวหน้าแรก: ข้อความเดิมลอยทับภาพ จอแคบแล้วล้น -> ให้ภาพอยู่บน ข้อความอยู่ล่าง
    + '.scene-box>svg{height:120px !important;display:block}'
    + '.scene-box>svg+div{position:static !important;max-width:none !important;margin-top:14px}'
    + '.scene-box>svg+div>div:last-child{flex-wrap:wrap}'
    // Digital Twin: ฉากเกือบเต็มจอ เหลือขอบล่างให้นิ้วเลื่อนลงไปอ่านต่อได้
    + '#twinFrame,iframe[src*="mode=viewer"]{height:calc(100vh - 68px) !important;min-height:260px !important}'
    + '}'
    + '@media (min-width:761px) and (max-height:500px) and (pointer:coarse){.page-content{zoom:.88}.page-content iframe{zoom:1.1364}.page-content :is(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),select,textarea){font-size:18.2px !important}}@media (max-height:500px) and (pointer:coarse){.page-content{padding:10px 12px 20px !important}#twinFrame,iframe[src*="mode=viewer"]{height:calc(100vh - 40px) !important;min-height:220px !important}}';

  window.AecPhone = { pageCss, isPhone: () => !!(window.matchMedia && window.matchMedia(QUERY).matches) };

  const ICON = {
    home: '<path d="M3 11l9-8 9 8M5.5 9.5V20h13V9.5M10 20v-6h4v6"/>',
    metaverse: '<path d="M12 2.5l8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3zM3.5 7.3L12 12l8.5-4.7M12 12v9.5"/>',
    twin: '<path d="M4 20V10l5-3v13M9 20h11V6l-6-2v16M4 20h16M17 10h.01M17 14h.01"/>',
    process: '<circle cx="5" cy="6" r="2.2"/><circle cx="19" cy="12" r="2.2"/><circle cx="5" cy="18" r="2.2"/><path d="M7.2 6H13a3 3 0 013 3v0M7.2 18H13a3 3 0 003-3"/>',
    knowledge: '<rect x="4.5" y="3" width="15" height="18" rx="2"/><path d="M8.5 9l1.5 1.5L13 7.5M8.5 15.5h7"/>',
    avatar: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0115 0"/>',
    workorder: '<rect x="4.5" y="4" width="15" height="17" rx="2"/><path d="M9 4V2.5h6V4M8.5 10h7M8.5 14h7M8.5 18h4"/>',
    emergency: '<path d="M12 3.5L2.5 20h19zM12 10v4.5M12 17.2h.01"/>',
    analytics: '<path d="M4 20V4M4 20h16M8.5 16v-5M13 16V7M17.5 16v-3"/>',
    reports: '<path d="M6 2.5h8l4.5 4.5v14.5H6zM14 2.5V7h4.5M9 12h6M9 16h6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    more: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="M18 6L6 18M6 6l12 12"/>'
  };
  const SHORT = { metaverse: 'โลก 3D', twin: 'Digital Twin' };
  const PRIMARY = { user: ['home', 'metaverse', 'twin', 'knowledge'], admin: ['metaverse', 'twin', 'workorder', 'emergency'] };
  const svg = k => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[k] + '</svg>';

  const tabs = document.getElementById('tabs');
  const body = document.body;
  const tabList = [...tabs.querySelectorAll('.tab[data-route]')].map(t => ({ route: t.dataset.route, label: t.textContent.trim() }));
  const isAdminShell = !tabList.some(t => t.route === 'home');
  const primary = PRIMARY[isAdminShell ? 'admin' : 'user'];
  const rest = tabList.filter(t => !primary.includes(t.route));
  rest.push({ route: 'settings', label: isAdminShell ? 'ตั้งค่า' : 'ตั้งค่าแชทและเสียง' });

  const closeSheets = () => {
    body.classList.remove('sheet-more', 'sheet-side');
    moreBtn.setAttribute('aria-expanded', 'false');
  };
  function button(route, label, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    if (cls) b.className = cls;
    b.dataset.route = route;
    b.innerHTML = svg(route) + '<span></span>';
    b.lastChild.textContent = label;
    return b;
  }
  function sheetHead(title) {
    const h = document.createElement('div');
    h.className = 'sheet-h';
    h.innerHTML = '<b></b><button type="button" aria-label="ปิด">' + svg('close') + '</button>';
    h.firstChild.textContent = title;
    h.lastChild.addEventListener('click', closeSheets);
    return h;
  }

  // ---------- เมนูล่าง ----------
  const nav = document.createElement('nav');
  nav.className = 'mnav';
  nav.setAttribute('aria-label', 'เมนูหลัก');
  primary.forEach(r => {
    const t = tabList.find(x => x.route === r);
    if (t) nav.appendChild(button(r, SHORT[r] || t.label));
  });
  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.innerHTML = svg('more') + '<span>เพิ่มเติม</span>';
  moreBtn.setAttribute('aria-expanded', 'false');
  nav.appendChild(moreBtn);

  const sheet = document.createElement('div');
  sheet.className = 'msheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'เมนูเพิ่มเติม');
  sheet.appendChild(sheetHead('เพิ่มเติม'));
  rest.forEach(t => sheet.appendChild(button(t.route, t.label, 'row')));

  const shade = document.createElement('div');
  shade.className = 'mshade';
  shade.addEventListener('click', closeSheets);
  document.querySelector('.work').after(nav, shade, sheet);

  moreBtn.addEventListener('click', () => {
    const open = !body.classList.contains('sheet-more');
    closeSheets();
    body.classList.toggle('sheet-more', open);
    moreBtn.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', e => { if (e.target.closest('[data-route],[data-walk],#mainBtn,#altBtn')) closeSheets(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });

  // แท็บเดิมเป็นตัวบอกว่าอยู่หน้าไหน เมนูล่างแค่ทำตาม
  function syncCurrent() {
    const cur = tabs.querySelector('.tab[aria-current="page"]');
    const route = cur ? cur.dataset.route : '';
    [nav, sheet].forEach(box => box.querySelectorAll('[data-route]').forEach(b => {
      if (b.dataset.route === route) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }));
    if (route && rest.some(t => t.route === route)) moreBtn.setAttribute('aria-current', 'page');
    else moreBtn.removeAttribute('aria-current');
  }
  new MutationObserver(syncCurrent).observe(tabs, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  syncCurrent();

  // ---------- ภารกิจ (เฉพาะฝั่งผู้ใช้): การ์ดข้างโลก 3D กลายเป็นแผ่นเลื่อน ----------
  const side = document.getElementById('side');
  if (side) {
    side.prepend(sheetHead('ภารกิจและสถานะ'));
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'missionBtn';
    const count = document.getElementById('count');
    const label = () => {
      const m = /[0-9]+\/[0-9]+/.exec(count.textContent);
      b.textContent = 'ภารกิจ' + (m ? ' ' + m[0] : '');
    };
    new MutationObserver(label).observe(count, { childList: true, characterData: true, subtree: true });
    label();
    b.addEventListener('click', () => { closeSheets(); body.classList.add('sheet-side'); });
    document.querySelector('.world-bar').appendChild(b);
  }

  // ---------- โลก 3D บอกว่าเริ่มเดินแล้ว / กลับหน้าเริ่ม ----------
  const world = document.getElementById('world-frame');
  function setPlaying(on) {
    if (body.classList.contains('playing') === on) return;
    body.classList.toggle('playing', on);
    closeSheets();
    setTimeout(() => { try { world.contentWindow.dispatchEvent(new Event('resize')); } catch (e) { /* โลกปิดอยู่ */ } }, 60);
  }
  window.addEventListener('message', e => {
    if (e.origin === location.origin && e.source === world.contentWindow && e.data) {
      if (e.data.type === 'aec_world_state') setPlaying(!!e.data.playing);
      if (e.data.type === 'aec_world_covered') body.classList.toggle('covered', !!e.data.covered);
    }
  });
  world.addEventListener('load', () => { setPlaying(false); body.classList.remove('covered'); });
})();
