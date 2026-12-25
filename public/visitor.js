/* ============================================================
   AEC VERSE — หน้าหลักฝั่งผู้ใช้ (Visitor.html)

   ความคืบหน้าเก็บใน user_metadata ของบัญชี:
     onboardingTasks.avatarSaved      ตั้งตัวละคร (หน้า PublicAvatar เขียนให้)
     onboardingTasks.preTestDone      แบบทดสอบก่อนชม (quiz-popup.js)
     tourViewed { <markerId>: true }  จุดที่เดินไปดูแล้ว (หน้านี้)
     onboardingTasks.postTestPassed   แบบทดสอบหลังชมผ่าน (quiz-popup.js)
     certUrl / onboardingTasks.certificateReceived   ใบประกาศ

   ภารกิจ = จุดที่แอดมินปักไว้ในโลก 3D (ไม่รวมจุดฉุกเฉิน) อ่านจาก window.aecMissions
   ในเฟรมโลก (โดเมนเดียวกัน) — เดินเข้าใกล้จนเห็นป้ายชื่อจุด = ดูแล้ว
   ============================================================ */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  // supabaseClient.js ประกาศเป็น const ระดับบนสุด (ไม่อยู่บน window) จึงต้องอ้างชื่อตรงๆ
  const sb = () => (typeof supabaseClient !== 'undefined' ? supabaseClient : window.supabaseClient); // eslint-disable-line no-undef
  const world = $('world-frame');
  const pageFrame = $('page-frame');

  let meta = {};
  let missions = [];
  let worldReady = false;
  let saving = Promise.resolve();
  let announcedAll = false;
  let guest = false;            // โหมดตัวอย่าง (?guest=1 และยังไม่ล็อกอิน) ไม่มีบัญชี ไม่บันทึกอะไร
  let twinFocus = '';           // QR ที่ชี้ไปหน้า Digital Twin (?twin=<ชนิดอุปกรณ์>)

  const tasks = () => meta.onboardingTasks || {};
  const viewed = () => meta.tourViewed || {};
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- บันทึกลงบัญชี (ต่อคิว กันเขียนทับกันเอง) ----------
  function saveMeta(patch) {
    Object.assign(meta, patch);
    if (guest) return saving;
    saving = saving.then(async () => {
      try {
        const { data, error } = await sb().auth.updateUser({ data: patch });
        if (!error && data && data.user) meta = { ...data.user.user_metadata, ...meta };
      } catch (e) { console.warn('[VISITOR] บันทึกไม่สำเร็จ:', e); }
    });
    return saving;
  }
  function markTasks(ids) {
    const cur = tasks();
    if (ids.every(id => cur[id])) return;
    const next = { ...cur };
    ids.forEach(id => { next[id] = true; });
    return saveMeta({ onboardingTasks: next });
  }
  async function reloadMeta() {
    if (guest) return;
    try {
      const { data } = await sb().auth.getUser();
      if (data && data.user) meta = data.user.user_metadata || {};
    } catch (e) { /* ใช้ค่าเดิม */ }
    render();
  }

  // ---------- เหตุการณ์ล่าสุด (ของรอบนี้ เก็บใน sessionStorage) ----------
  const EV_KEY = 'aec_visitor_events';
  let events = [];
  try { events = JSON.parse(sessionStorage.getItem(EV_KEY) || '[]'); } catch (e) { events = []; }
  function logEvent(text) {
    const d = new Date();
    events.unshift({ t: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), text });
    events = events.slice(0, 6);
    try { sessionStorage.setItem(EV_KEY, JSON.stringify(events)); } catch (e) {}
    renderEvents();
  }
  function renderEvents() {
    $('events').innerHTML = events.length
      ? events.map(e => '<li><time>' + esc(e.t) + '</time> · ' + esc(e.text) + '</li>').join('')
      : '<li>ยังไม่มีเหตุการณ์</li>';
  }

  // ---------- สถานะเส้นทาง ----------
  const STEPS = [
    ['avatar', 'ตั้งตัวละคร'], ['pre', 'แบบทดสอบก่อนชม'], ['tour', 'เดินชมโรงงาน'],
    ['post', 'แบบทดสอบหลังชม'], ['cert', 'รับใบประกาศ']
  ];
  function state() {
    const v = viewed();
    const seen = missions.filter(m => v[m.id]).length;
    // ไม่มีจุดให้ดูเลย -> poll() ติ๊ก tourMissionsDone ให้หลังเข้าโลก ไม่ให้ผู้ใช้ติดค้าง
    const tourDone = missions.length > 0 ? seen === missions.length : !!tasks().tourMissionsDone;
    const s = {
      avatar: !!tasks().avatarSaved, pre: !!tasks().preTestDone, tour: tourDone,
      post: !!tasks().postTestPassed, cert: !!tasks().certificateReceived,
      seen, total: missions.length
    };
    s.current = STEPS.map(x => x[0]).find(k => !s[k]) || null;
    return s;
  }

  // ---------- วาดการ์ดภารกิจ ----------
  let mainAction = null, altAction = null;
  function setNext(lbl, name, msg, main, alt) {
    $('nextLbl').textContent = lbl;
    $('nextName').textContent = name || '';
    $('nextName').hidden = !name;
    $('nextMsg').textContent = msg || '';
    $('nextMsg').hidden = !msg;
    $('mainBtn').hidden = !main;
    if (main) { $('mainBtn').textContent = main[0]; mainAction = main[1]; }
    $('altBtn').hidden = !alt;
    if (alt) { $('altBtn').textContent = alt[0]; altAction = alt[1]; }
  }

  function render() {
    const s = state();
    const v = viewed();
    const next = missions.find(m => !v[m.id]);
    $('count').textContent = s.total ? ('ดูแล้ว ' + s.seen + '/' + s.total) : '';

    // บล็อกบน: สิ่งที่ควรทำต่อ
    const preAlt = !s.pre && !guest ? ['ทำแบบทดสอบก่อนชม', () => openQuiz('pre')] : null;
    if (!worldReady) {
      setNext('เริ่มต้น', '', 'กด "เริ่มสำรวจ" ในโลก 3D แล้วเลือกจุดที่จะเดินไปดู', null, preAlt);
    } else if (next) {
      setNext('จุดถัดไป · ' + (missions.indexOf(next) + 1) + ' จาก ' + s.total, next.name, '',
        ['เดินไปที่นี่', () => walkTo(next.id)], preAlt);
    } else if (!s.tour || (guest && !s.total)) {
      setNext('ภารกิจ', '', 'ยังไม่มีจุดให้เดินชม เดินสำรวจได้อิสระ', null, preAlt);
    } else if (guest) {
      setNext('ดูครบทุกจุดแล้ว', '', 'เข้าสู่ระบบเพื่อทำแบบทดสอบและรับใบประกาศ', ['เข้าสู่ระบบ', () => window.AecGuest.login()], null);
    } else if (!s.post) {
      setNext('ดูครบทุกจุดแล้ว', 'แบบทดสอบหลังชม', '', ['เริ่มทำแบบทดสอบ', () => openQuiz('post')], preAlt);
    } else if (meta.certUrl) {
      setNext('สอบผ่านแล้ว', 'ใบประกาศนียบัตร', '', ['เปิดใบประกาศ', openCert], ['ทำแบบทดสอบอีกครั้ง', () => openQuiz('post')]);
    } else {
      setNext('สอบผ่านแล้ว', '', 'ผ่านการเยี่ยมชมครบแล้ว เดินชมต่อได้ตามสบาย', null, null);
    }

    // รายการจุด
    $('missions').innerHTML = missions.map((m, i) => {
      const done = !!v[m.id];
      const cur = next && m.id === next.id;
      return '<li><button type="button" class="pt' + (done ? ' done' : '') + (cur ? ' cur' : '') + '" data-walk="' + esc(m.id) + '"'
        + ' aria-label="เดินไปที่ ' + esc(m.name) + (done ? ' (ดูแล้ว)' : '') + '">'
        + '<i aria-hidden="true">' + (done ? '✓' : '') + '</i><span>' + esc(m.name) + '</span>'
        + (cur ? '<small>ถัดไป</small>' : '') + '</button></li>';
    }).join('');
    $('missions').hidden = !missions.length;

    // ท้ายการ์ด: ขั้นที่เท่าไรของเส้นทาง + ขั้นที่ยังค้าง
    const idx = s.current ? STEPS.findIndex(x => x[0] === s.current) : 5;
    let foot = s.current
      ? '<span>ขั้นที่ ' + (idx + 1) + ' จาก 5 · ' + STEPS[idx][1] + '</span>'
      : '<span>ครบทั้ง 5 ขั้นแล้ว</span>';
    if (!s.avatar) foot += '<button type="button" class="link" data-route="avatar">ตั้งตัวละคร</button>';
    $('journey').innerHTML = foot;
  }

  // ---------- โลก 3D ----------
  function missionApi() {
    try { return world.contentWindow && world.contentWindow.aecMissions; } catch (e) { return null; }
  }
  function poll() {
    const a = missionApi();
    if (!a) { if (worldReady) { worldReady = false; render(); } return; }
    let changed = false;
    const list = a.list();
    if (JSON.stringify(list.map(m => [m.id, m.name])) !== JSON.stringify(missions.map(m => [m.id, m.name]))) {
      missions = list; changed = true;
    }
    const ready = a.ready();
    if (ready !== worldReady) {
      worldReady = ready; changed = true;
      if (ready) logEvent('เข้าสู่โลก 3D');
      if (ready && !missions.length && !announcedAll) {
        setTimeout(() => {   // รอจุดจาก server ก่อน กันตัดสินเร็วเกิน
          if (worldReady && !missions.length && !announcedAll) { announcedAll = true; markTasks(['virtualTourVisited', 'tourMissionsDone']); render(); }
        }, 3000);
      }
    }
    const v = viewed();
    const fresh = a.reached().filter(id => !v[id] && missions.some(m => m.id === id));
    if (fresh.length) {
      const nextV = { ...v };
      fresh.forEach(id => { nextV[id] = true; });
      saveMeta({ tourViewed: nextV });
      fresh.forEach(id => logEvent('ดู ' + (missions.find(m => m.id === id) || {}).name + ' แล้ว'));
      changed = true;
      if (state().tour && !announcedAll) {
        announcedAll = true;
        // virtualTourVisited = เงื่อนไขใบประกาศแบบ "ผ่าน + เข้าชมทัวร์" ฝั่ง server
        markTasks(['virtualTourVisited', 'tourMissionsDone']);
        toast(guest ? 'ดูครบทุกจุดแล้ว' : 'ดูครบทุกจุดแล้ว ทำแบบทดสอบหลังชมได้เลย');
      }
    }
    if (changed) render();
  }
  function walkTo(id) {
    const a = missionApi();
    if (!a || !a.ready()) { toast('กด "เริ่มสำรวจ" ในโลก 3D ก่อน'); return; }
    if (a.walkTo(id)) {
      const m = missions.find(x => x.id === id);
      toast('กำลังเดินไป ' + (m ? m.name : '') + ' ตามลูกศรได้เลย');
      try { world.focus(); } catch (e) {}
    }
  }
  function openQuiz(phase) {
    if (guest) { window.AecGuest.ask('แบบทดสอบ'); return; }
    let q = null;
    try { q = world.contentWindow && world.contentWindow.AecQuiz; } catch (e) {}
    if (!q) { go('knowledge'); return; }   // โลกยังไม่โหลด -> ใช้หน้าแบบทดสอบแทน
    if (route !== 'metaverse') go('metaverse');
    q.open({ phase });
  }
  function openCert() {
    if (!meta.certUrl) return;
    window.open(meta.certUrl, '_blank', 'noopener');
    markTasks(['certificateReceived']);
    render();
  }

  // ---------- หน้าต่างๆ ----------
  const ROUTES = {
    home:      { title: 'AEC VERSE', file: 'PublicHome.html', mode: 'home' },
    metaverse: { title: 'Metaverse', mode: 'world' },
    twin:      { title: 'Digital Twin', file: 'PublicDigitalTwin.html', mode: 'full', own3d: true },
    process:   { title: 'กระบวนการผลิต', file: 'PublicProcess.html' },
    knowledge: { title: 'แบบทดสอบ', file: 'PublicKnowledge.html' },
    avatar:    { title: 'ตัวละคร', file: 'PublicAvatar.html' },
    about:     { title: 'เกี่ยวกับเรา', file: 'PublicAboutUs.html' },
    settings:  { title: 'ตั้งค่าแชทและเสียง', file: 'PublicSettings.html' },
  };
  const FILE_TO_ROUTE = { 'Visitor.html': 'metaverse' };
  Object.keys(ROUTES).forEach(k => { if (ROUTES[k].file) FILE_TO_ROUTE[ROUTES[k].file] = k; });
  let route = 'home';
  let worldUrl = 'index.html';
  const worldOn = () => world.getAttribute('src') !== 'about:blank';
  function loadWorld() { if (!worldOn()) { worldReady = false; world.setAttribute('src', worldUrl); } }
  function unloadWorld() {
    if (!worldOn()) return;
    worldReady = false;
    world.setAttribute('src', 'about:blank');
    toast('ปิดโลก 3D ไว้ก่อนระหว่างเปิด Digital Twin');
  }

  function go(name, opts) {
    if (!ROUTES[name]) name = 'home';
    if (guest && name !== 'metaverse') {      // โหมดตัวอย่างเข้าได้แค่โลก 3D
      window.AecGuest.ask(name === 'home' ? 'หน้านี้' : 'หน้า "' + ROUTES[name].title + '" ');
      if (route === 'metaverse') { history.replaceState(null, '', location.pathname + location.search + '#metaverse'); return; }
      name = 'metaverse';
    }
    // แว่น VR: โลก 3D เป็นหน้าเต็มของตัวเอง ไม่ซ้อนในกรอบ (replace = กดย้อนกลับแล้วไม่วนเข้าโลกซ้ำ)
    if (name === 'metaverse' && window.AEC_HEADSET) { location.replace(worldUrl); return; }
    const r = ROUTES[name];
    route = name;
    document.querySelectorAll('#tabs .tab').forEach(t => {
      if (t.dataset.route === name) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    if (r.own3d) unloadWorld();
    if (name === 'metaverse') loadWorld();
    // หน้าอื่น: ถ้าโลกเปิดอยู่แล้วให้อยู่ข้างโลก ถ้ายังไม่เคยเปิดไม่ต้องโหลดโลกหนักๆ เพื่อหน้านี้
    document.body.dataset.mode = r.mode || (worldOn() ? 'split' : 'full');
    if (r.file) {
      $('pageTitle').textContent = r.title;
      pageFrame.title = r.title;
      $('popBtn').href = r.file;
      if (!(opts && opts.keepFrame)) {
        pageFrame.setAttribute('src', r.file + (name === 'twin' && twinFocus ? '?focus=' + encodeURIComponent(twinFocus) : ''));
        twinFocus = '';
      }
    } else if (pageFrame.getAttribute('src') !== 'about:blank') {
      pageFrame.setAttribute('src', 'about:blank');
    }
    const hash = name === 'home' ? '' : '#' + name;
    if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash);
    document.title = name === 'home' ? 'AEC VERSE' : 'AEC VERSE — ' + r.title;
    setTimeout(() => { try { world.contentWindow.dispatchEvent(new Event('resize')); } catch (e) {} }, 60);
    render();
  }
  function closePage() { go(worldOn() ? 'metaverse' : 'home'); }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-route]');
    if (!b) return;
    if (b.closest('.me-menu')) { $('meMenu').hidden = true; $('meBtn').setAttribute('aria-expanded', 'false'); }
    go(b.dataset.route);
  });
  $('homeLink').addEventListener('click', e => { e.preventDefault(); go('home'); });
  $('closeBtn').addEventListener('click', closePage);
  window.addEventListener('hashchange', () => go(location.hash.slice(1) || 'home'));

  // หน้าที่เปิดในกรอบ: ซ่อนเมนูข้าง/หัวเว็บเดิม ใช้ธีมสว่าง และตามลิงก์ที่มันพาไปหน้าอื่น
  const BASE_CSS = '.sidebar,.topbar,#portal-sidebar,#portal-topbar{display:none !important}'
    + 'html.aecfx::before{display:none !important}a[href="Visitor.html"]{display:none !important}'
    + '.app-shell{display:block !important}.page{margin:0 !important;width:auto !important}'
    + '.page-content{padding:16px 18px 28px !important}'
    + '.btn:hover,.btn-sm:hover{box-shadow:0 4px 12px rgba(20,26,34,0.12) !important}'
    + '.onboard-row.done .onboard-check{color:#fff !important}'
    + (window.AecPhone ? window.AecPhone.pageCss : '');   // จอเล็ก (mobile-shell.js)
  const LIGHT_CSS = ':root{--bg-0:#F7F5F5;--bg-1:#FFFFFF;--panel:#FFFFFF;--panel-2:#F3F2F2;--panel-3:#ECE9E9;'
    + '--border:#E3E0E0;--border-soft:#ECE9E9;--text-0:#1B1F24;--text-1:#4B5460;--text-2:#6B7280;'
    + '--blue:#1F63BE;--blue-soft:rgba(31,99,190,0.10);--green:#15803D;--green-2:#166534;--green-soft:rgba(21,128,61,0.10);'
    + '--yellow:#B45309;--yellow-soft:rgba(180,83,9,0.10);--teal:#1F63BE;--teal-soft:rgba(31,99,190,0.10);'
    + '--red:#B91C1C;--red-soft:rgba(185,28,28,0.10);--purple:#7E22CE;--purple-soft:rgba(126,34,206,0.10)}'
    + 'body{background:#F7F5F5 !important;color:#1B1F24;font-family:"IBM Plex Sans Thai",system-ui,sans-serif}'
    // ปุ่มหลักสีเดียว ไม่ไล่ฟ้า-เขียว
    + '.btn.primary{background:#1F63BE !important;color:#fff !important}.btn.primary:hover{background:#174E99 !important}'
    + '#rpm-open{background:#fff !important;border:1px solid #1F63BE !important;color:#174E99 !important}'
    + '.topic-banner{border-color:rgba(31,99,190,0.25) !important}.topic-banner .tb-title{color:#174E99 !important}'
    + '.progress{background:#ECE9E9 !important}'
    + '#twinFrame,.acr-frame{background:#EEF1F2 !important}'
    // ภาพโรงงานหัวหน้า Home: เปลี่ยนจากฉากกลางคืนเป็นโทนสว่างเดียวกับทั้งหน้า
    + '.scene-box{--green:#1F63BE;background:#E8EEF6 !important}#skyg stop:first-child{stop-color:#F6F8FB}#skyg stop:last-child{stop-color:#DEE7F2}'
    + '#pgrid path{stroke:#D9E2EE}.scene-box svg g[fill]{fill:#BFCDE0}.scene-box svg g[stroke]{stroke:#9FB4D0}'
    + '.scene-box span[style*="--green"]{color:#C4140C !important}'
    + '.thumb-card .thumb{background:#E8EEF6 !important}';
  // โหมดมืด: ใช้สีมืดเดิมของหน้านั้น เปลี่ยนแค่ปุ่ม/จุดเน้นให้เป็นน้ำเงินโลโก้
  const DARK_CSS = ':root{--blue:#5C9DF5;--teal:#7DB2FB;color-scheme:dark}'
    + '.btn.primary{background:#2F74D0 !important;color:#fff !important}.btn.primary:hover{background:#2562B5 !important}'
    + '#rpm-open{background:transparent !important;border:1px solid #2F74D0 !important;color:#7DB2FB !important}'
    + '.scene-box{--green:#7DB2FB}.scene-box span[style*="--green"]{color:#F0473D !important}';
  const pageCss = () => BASE_CSS + (window.AecTheme && window.AecTheme.isDark() ? DARK_CSS : LIGHT_CSS);
  // เปลี่ยนสีทันที ไม่ให้ปุ่มค่อยๆ ไล่จากธีมเดิม (ระหว่างไล่ พื้นปุ่มโปร่งใส อ่านไม่ออก)
  function stylePage() {
    let d = null;
    try { d = pageFrame.contentDocument; } catch (e) {}
    if (!d || !d.head || !d.body || pageFrame.getAttribute('src') === 'about:blank') return;
    let st = d.getElementById('aec-visitor-css');
    if (!st) { st = d.createElement('style'); st.id = 'aec-visitor-css'; d.head.appendChild(st); }
    const still = d.createElement('style');
    still.textContent = '*{transition:none !important}';
    d.head.appendChild(still);
    st.textContent = pageCss();
    void d.body.offsetHeight;
    setTimeout(() => still.remove(), 50);
  }
  window.addEventListener('aec-shell-theme', stylePage);
  pageFrame.addEventListener('load', () => {
    let d = null, file = '';
    try { d = pageFrame.contentDocument; file = d.location.pathname.split('/').pop() || ''; } catch (e) { return; }
    if (!file || file === 'blank') return;
    if (file === 'Login.html') { window.location.href = 'Login.html?next=Visitor.html'; return; }
    const target = FILE_TO_ROUTE[file];
    if (target && target !== route) { go(target, { keepFrame: !!ROUTES[target].file && ROUTES[target].file === file }); if (!ROUTES[target].file) return; }
    try { stylePage(); } catch (e) {}
  });

  // ---------- มุมกล้อง / เต็มจอ ----------
  let view = 'third';
  function sendView() {
    try { world.contentWindow.postMessage({ type: 'aec_view_mode', mode: view }, location.origin); } catch (e) {}
  }
  $('viewTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-view]');
    if (!b) return;
    view = b.dataset.view;
    $('viewTabs').querySelectorAll('.vtab').forEach(t => {
      t.classList.toggle('active', t === b);
      t.setAttribute('aria-pressed', String(t === b));
    });
    sendView();
  });
  world.addEventListener('load', () => { if (view !== 'third') sendView(); onWorldLoad(); });
  $('fsBtn').addEventListener('click', () => {
    const el = document.querySelector('.world');
    const fn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (fn) fn.call(el);
  });

  // ---------- แถบเหตุฉุกเฉิน: ย้ายแถบในโลก 3D มาไว้ใต้หัวเว็บที่เดียว ----------
  function onWorldLoad() {
    try {
      const d = world.contentDocument;
      if (!d || !d.head || !worldOn()) return;
      if (d.location.pathname.split('/').pop() === 'Login.html') { window.location.href = 'Login.html?next=Visitor.html'; return; }
      const s = d.createElement('style');
      // แถบแจ้งเหตุย้ายมาไว้ใต้หัวเว็บ + ปุ่มมุมกล้องในโลกซ้ำกับแถบหัวโลกของหน้านี้
      s.textContent = '#alert-banner,#emergency-banner,#view-dock{display:none !important;}';
      d.head.appendChild(s);
    } catch (e) {}
  }
  let alarmKind = null, alarmDismissed = '';
  function readBanner(d, id, textId) {
    const el = d.getElementById(id);
    if (!el || el.style.display === 'none') return null;
    const t = d.getElementById(textId);
    return (t && t.textContent.trim()) || '';
  }
  function pollAlarm() {
    let kind = null, text = '';
    try {
      const d = worldOn() ? world.contentDocument : null;
      if (d) {
        const alert = readBanner(d, 'alert-banner', 'alert-banner-text');
        const roll = readBanner(d, 'emergency-banner', 'emergency-banner-text');
        if (alert !== null) { kind = 'alert'; text = alert || 'มีการแจ้งเหตุฉุกเฉิน'; }
        else if (roll !== null) { kind = 'roll'; text = roll || 'เรียกรวมพลฉุกเฉิน — เดินตามลูกศรไปจุดรวมพล'; }
      }
    } catch (e) {}
    if (kind && kind + text === alarmDismissed) kind = null;
    if (!kind) { if (alarmKind) { $('alarm').classList.remove('show'); alarmKind = null; } return; }
    if ($('alarmText').textContent !== text) $('alarmText').textContent = text;
    if (kind !== alarmKind) {
      alarmKind = kind;
      $('alarmTag').textContent = kind === 'alert' ? 'ALERT' : 'รวมพล';
      $('alarm').classList.add('show');
      logEvent(kind === 'alert' ? 'แจ้งเหตุ: ' + text : 'เรียกรวมพลฉุกเฉิน');
    }
  }
  $('alarmClose').addEventListener('click', () => {
    alarmDismissed = alarmKind + $('alarmText').textContent;
    $('alarm').classList.remove('show');
    alarmKind = null;
  });

  // ---------- สถานะโรงงานสด ----------
  let lastLevel = '';
  window.addEventListener('portal:plant_update', e => {
    const d = e.detail || {};
    const p = d.plant || {}, t = d.tank1 || {};
    const num = (v, unit) => (typeof v === 'number' ? v + (unit ? ' ' + unit : '') : '—');
    $('sCh4').textContent = num(p.ch4Percent, '%');
    $('sFlow').textContent = num(p.flowRate, (p.units && p.units.flowRate) || 'm³/h');
    $('sPress').textContent = num(t.pressure, t.pressureUnit || 'mbar');
    $('sTemp').textContent = num(t.temperature, t.temperatureUnit || '°C');
    const bad = (d.alerts || []).filter(a => a.level === 'critical' || a.level === 'warning');
    const level = bad.some(a => a.level === 'critical') ? 'critical' : bad.length ? 'warning' : 'normal';
    $('plantState').textContent = level === 'normal' ? 'ปกติ' : 'เฝ้าระวัง ' + bad.length;
    $('plantState').classList.toggle('warn', level !== 'normal');
    if (lastLevel && level !== lastLevel) logEvent(level === 'normal' ? 'โรงงานกลับสู่สถานะปกติ' : 'โรงงาน: ' + bad[0].tag);
    lastLevel = level;
  });

  // ---------- การกด ----------
  $('mainBtn').addEventListener('click', () => mainAction && mainAction());
  $('altBtn').addEventListener('click', () => altAction && altAction());
  $('missions').addEventListener('click', e => {
    const b = e.target.closest('[data-walk]');
    if (b) walkTo(b.dataset.walk);
  });

  let toastTimer = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data) return;
    if (e.data.type === 'aec_quiz_result') {
      setTimeout(reloadMeta, 1200);   // quiz-popup.js บันทึกผลลงบัญชีเอง
      const name = e.data.phase === 'pre' ? 'แบบทดสอบก่อนชม' : e.data.phase === 'post' ? 'แบบทดสอบหลังชม' : 'แบบทดสอบ';
      logEvent(name + (e.data.passed ? ' ผ่าน' : ' ส่งแล้ว'));
    } else if (e.data.type === 'aec_avatar_saved') {
      meta.onboardingTasks = { ...tasks(), avatarSaved: true };
      logEvent('บันทึกตัวละครแล้ว');
      render();
      // โลกเปิดอยู่ -> โหลดใหม่ให้ใส่ตัวละครที่เพิ่งบันทึก
      if (worldOn()) setTimeout(() => { worldReady = false; world.setAttribute('src', worldUrl); toast('บันทึกแล้ว กำลังโหลดโลก 3D ใหม่'); }, 900);
    }
  });

  // ---------- บัญชี ----------
  const meBtn = $('meBtn'), meMenu = $('meMenu');
  meBtn.addEventListener('click', () => {
    const open = meMenu.hidden;
    meMenu.hidden = !open;
    meBtn.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', e => {
    if (!meMenu.hidden && !e.target.closest('.me')) { meMenu.hidden = true; meBtn.setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!meMenu.hidden) { meMenu.hidden = true; meBtn.setAttribute('aria-expanded', 'false'); meBtn.focus(); }
    else if (document.body.dataset.mode === 'split' || document.body.dataset.mode === 'full') closePage();
  });
  $('logoutBtn').addEventListener('click', async () => {
    try { await sb().auth.signOut(); } catch (e) {}
    window.location.href = 'Login.html';
  });

  // แอดมินที่เปิดหน้านี้ (บุ๊กมาร์กเก่า/ลิงก์ค้าง) -> พาไปหน้าผู้ดูแล
  // ยกเว้นตั้งใจดูฝั่งผู้ใช้ (?as=user จากเมนูใน Console) หรือสแกน QR มาดูจุด (?focus=)
  async function checkAdmin(token, hasFocus) {
    try {
      const res = await fetch('/api/me/role', { headers: { Authorization: 'Bearer ' + token } });
      const role = res.ok ? await res.json() : null;
      if (!role || !role.isAdmin) return;
      if (hasFocus || new URLSearchParams(location.search).get('as') === 'user') $('toConsole').hidden = false;
      else location.replace('Console.html');
    } catch (e) {}
  }

  // ---------- เริ่ม ----------
  (async function init() {
    let session = null;
    try { session = (await sb().auth.getSession()).data.session; } catch (e) {}
    const q = new URLSearchParams(location.search);
    if (!session && q.get('guest') === '1') {
      guest = true;
      document.body.classList.add('guest');
      $('guestBar').hidden = false;
      worldUrl = 'index.html?guest=1';
      go('metaverse');
      setInterval(poll, 700);
      if (typeof initPortalLiveFeed === 'function') initPortalLiveFeed(); // eslint-disable-line no-undef
      return;
    }
    // พา query เดิมไปด้วย สแกน QR แล้วต้องล็อกอินก่อน จะได้กลับมาที่อุปกรณ์เดิม
    if (!session) { window.location.href = 'Login.html?next=' + encodeURIComponent('Visitor.html' + location.search); return; }
    twinFocus = q.get('twin') || '';
    meta = session.user.user_metadata || {};
    const email = session.user.email || '';
    $('meEmail').textContent = meta.display_name || email || '—';
    meBtn.textContent = (meta.display_name || email || '?').trim().slice(0, 2).toUpperCase();
    announcedAll = state().tour;
    const focus = new URLSearchParams(location.search).get('focus');
    worldUrl = 'index.html' + (focus ? '?focus=' + encodeURIComponent(focus) : '');
    renderEvents();
    checkAdmin(session.access_token, !!focus || !!twinFocus);
    // สแกน QR มาพร้อม ?focus= หรือใส่แว่น VR -> เข้าโลกเลย ไม่งั้นเริ่มที่หน้าข้อมูลโรงงาน
    go(location.hash.slice(1) || (focus ? 'metaverse' : twinFocus ? 'twin' : window.AEC_HEADSET ? 'metaverse' : 'home'));
    setInterval(poll, 700);
    setInterval(pollAlarm, 700);
    if (typeof initPortalLiveFeed === 'function') initPortalLiveFeed(); // eslint-disable-line no-undef
  })();

  // ให้ชุดทดสอบเรียกได้
  window.__visitor = { state, render, poll, go, logEvent, get route() { return route; }, get guest() { return guest; }, get meta() { return meta; } };
})();
