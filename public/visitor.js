/* ============================================================
   AEC VERSE — หน้าผู้เยี่ยมชม (Visitor.html)
   เส้นทาง 5 ขั้น + "ภารกิจของฉัน"

   ข้อมูลทั้งหมดเก็บใน user_metadata ของบัญชี (รูปแบบเดียวกับเช็กลิสต์เดิม):
     onboardingTasks.avatarSaved      ขั้น 1 (หน้า PublicAvatar เขียนให้)
     onboardingTasks.preTestDone      ขั้น 2 (quiz-popup.js เขียนให้ตอนส่งแบบทดสอบก่อนชม)
     tourViewed { <markerId>: true }  ขั้น 3 ทีละจุด (หน้านี้เขียน)
     onboardingTasks.postTestPassed   ขั้น 4 (quiz-popup.js เขียนให้ตอนสอบหลังชมผ่าน)
     certUrl / onboardingTasks.certificateReceived   ขั้น 5

   ภารกิจ = จุดที่แอดมินปักไว้ในโลก 3D (ไม่รวมจุดฉุกเฉิน) อ่านจาก window.aecMissions
   ในเฟรมโลก 3D (โดเมนเดียวกัน) — เดินเข้าใกล้จุด (ระยะที่ป้ายชื่อโผล่) = ดูแล้ว
   ============================================================ */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  // supabaseClient.js ประกาศเป็น const ระดับบนสุด (ไม่อยู่บน window) จึงต้องอ้างชื่อตรงๆ
  const sb = () => (typeof supabaseClient !== 'undefined' ? supabaseClient : window.supabaseClient); // eslint-disable-line no-undef
  const world = $('world-frame');

  let meta = {};              // user_metadata ล่าสุดที่รู้
  let missions = [];          // [{id,name}] จากโลก 3D
  let worldReady = false;     // ตัวละครเข้าโลกแล้ว (ผ่านหน้าล็อบบี้)
  let saving = Promise.resolve();
  let announcedAll = false;

  const tasks = () => meta.onboardingTasks || {};
  const viewed = () => meta.tourViewed || {};

  // ---------- เขียนข้อมูลลงบัญชี (ต่อคิวกันเขียนทับกันเอง) ----------
  function saveMeta(patch) {
    Object.assign(meta, patch);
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
    try {
      const { data } = await sb().auth.getUser();
      if (data && data.user) meta = data.user.user_metadata || {};
    } catch (e) { /* ใช้ค่าเดิม */ }
    render();
  }

  // ---------- สถานะของแต่ละขั้น ----------
  function state() {
    const v = viewed();
    const seen = missions.filter(m => v[m.id]).length;
    // ไม่มีจุดให้ดูเลย (แอดมินยังไม่ปัก) -> poll() ติ๊ก tourMissionsDone ให้หลังเข้าโลก ไม่ให้ผู้ใช้ติดค้าง
    const tourDone = missions.length > 0 ? seen === missions.length : !!tasks().tourMissionsDone;
    const s = {
      avatar: !!tasks().avatarSaved,
      pre: !!tasks().preTestDone,
      tour: tourDone,
      post: !!tasks().postTestPassed,
      cert: !!tasks().certificateReceived,
      seen, total: missions.length
    };
    s.current = ['avatar', 'pre', 'tour', 'post', 'cert'].find(k => !s[k]) || null;
    return s;
  }

  // ---------- วาดหน้าจอ ----------
  function render() {
    const s = state();

    document.querySelectorAll('#steps li').forEach(li => {
      const k = li.dataset.step;
      li.classList.toggle('done', s[k]);
      li.classList.toggle('current', s.current === k);
      const btn = li.querySelector('.step');
      const n = btn.querySelector('.n');
      n.textContent = s[k] ? '✓' : String([...li.parentNode.children].indexOf(li) + 1);
      let small = btn.querySelector('small');
      if (k === 'tour' && s.total > 0 && !s.tour) {
        if (!small) { small = document.createElement('small'); btn.appendChild(small); }
        small.textContent = s.seen + '/' + s.total;
      } else if (small) small.remove();
      const lbl = btn.querySelector('.lbl').textContent;
      btn.setAttribute('aria-label', lbl + (s[k] ? ' เสร็จแล้ว' : s.current === k ? ' กำลังทำ' : ' ยังไม่ถึง'));
      if (s.current === k) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });

    $('count').textContent = s.total ? ('ดูแล้ว ' + s.seen + '/' + s.total) : '';
    $('bar').style.width = (s.total ? Math.round(s.seen / s.total * 100) : (s.tour ? 100 : 0)) + '%';

    // คำแนะนำ: ยังไม่เข้าโลก / ยังไม่มีจุด
    const hint = $('hint');
    if (!worldReady) { hint.hidden = false; $('hintText').textContent = 'กด "เริ่มสำรวจ" ในโลก 3D ก่อน แล้วกด "เดินไปที่นี่" ตัวละครจะเดินไปเอง'; }
    else hint.hidden = true;

    // รายการภารกิจ
    const list = $('missions');
    const nextId = (missions.find(m => !viewed()[m.id]) || {}).id;
    if (!missions.length) {
      list.innerHTML = '<li class="empty">' + (worldReady
        ? 'ยังไม่มีจุดให้เดินชม — เดินสำรวจได้อิสระ หรือรอเจ้าหน้าที่ปักจุดในโลก 3D'
        : 'กำลังโหลดจุดเดินชมจากโลก 3D…') + '</li>';
    } else {
      list.innerHTML = missions.map((m, i) => {
        const done = !!viewed()[m.id];
        const cls = 'mission' + (done ? ' done' : '') + (m.id === nextId ? ' next' : '');
        return '<li class="' + cls + '">'
          + '<span class="n" aria-hidden="true">' + (done ? '✓' : (i + 1)) + '</span>'
          + '<span class="t"><b>' + esc(m.name) + '</b><span>' + (done ? 'ดูแล้ว' : m.id === nextId ? 'จุดถัดไป' : 'ยังไม่ได้ดู') + '</span></span>'
          + '<button type="button" class="go" data-walk="' + esc(m.id) + '" aria-label="เดินไปที่ ' + esc(m.name) + '">'
          + (done ? 'ไปอีกครั้ง' : 'เดินไปที่นี่') + '</button></li>';
      }).join('');
    }

    // การ์ดแบบทดสอบหลังชม
    const left = s.total - s.seen;
    $('postCard').classList.toggle('ready', s.tour && !s.post);
    $('postPill').textContent = s.post ? 'ผ่านแล้ว' : s.tour ? 'พร้อมแล้ว' : 'ล็อกอยู่';
    $('postPill').classList.toggle('ok', s.tour);
    $('postText').textContent = s.post ? 'สอบผ่านแล้ว ทำซ้ำเพื่อทบทวนได้'
      : s.tour ? 'ดูครบทุกจุดแล้ว เริ่มทำแบบทดสอบได้เลย'
      : 'เหลืออีก ' + left + ' จุด แล้วปุ่มนี้จะกดได้';
    $('postBtn').disabled = !s.tour;
    $('postBtn').textContent = s.post ? 'ทำอีกครั้ง' : 'เริ่มทำแบบทดสอบ';

    // ใบประกาศ
    $('certCard').hidden = !(s.post && meta.certUrl);
  }

  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  let toastTimer = 0;
  function toast(msg, good) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.toggle('good', !!good);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  // ---------- อ่านจากโลก 3D ----------
  function api() {
    try { return world.contentWindow && world.contentWindow.aecMissions; } catch (e) { return null; }
  }
  function poll() {
    const a = api();
    if (!a) return;
    let changed = false;
    const list = a.list();
    if (JSON.stringify(list.map(m => [m.id, m.name])) !== JSON.stringify(missions.map(m => [m.id, m.name]))) {
      missions = list; changed = true;
    }
    const ready = a.ready();
    if (ready !== worldReady) {
      worldReady = ready; changed = true;
      // เข้าโลกแล้วแต่ไม่มีจุดให้ดู -> ผ่านขั้นเดินชมไปเลย (เงียบๆ ไม่ต้องฉลอง)
      if (ready && !missions.length && !announcedAll) {
        setTimeout(() => {
          if (worldReady && !missions.length && !announcedAll) { announcedAll = true; markTasks(['virtualTourVisited', 'tourMissionsDone']); render(); }
        }, 3000);   // รอให้จุดจาก server มาก่อน กันตัดสินเร็วเกิน
      }
    }

    // เดินถึงจุดใหม่ -> ติ๊ก + บันทึก
    const v = viewed();
    const fresh = a.reached().filter(id => !v[id] && missions.some(m => m.id === id));
    if (fresh.length) {
      const next = { ...v };
      fresh.forEach(id => { next[id] = true; });
      saveMeta({ tourViewed: next });
      const name = (missions.find(m => m.id === fresh[0]) || {}).name;
      changed = true;
      const s = state();
      if (s.tour) celebrateTour();
      else toast('✓ ดู "' + name + '" แล้ว (' + s.seen + '/' + s.total + ')', true);
    }
    if (changed) render();
  }
  function celebrateTour() {
    if (announcedAll) return;
    announcedAll = true;
    // virtualTourVisited = เงื่อนไขใบประกาศแบบ "ผ่าน + เข้าชมทัวร์" ฝั่ง server
    markTasks(['virtualTourVisited', 'tourMissionsDone']);
    toast('🎉 ดูครบทุกจุดแล้ว! ปลดล็อกแบบทดสอบหลังชม', true);
    setTimeout(() => $('postBtn').focus({ preventScroll: false }), 300);
  }

  function walkTo(id) {
    const a = api();
    if (!a || !a.ready()) { toast('กด "เริ่มสำรวจ" ในโลก 3D ก่อนนะ'); return; }
    if (a.walkTo(id)) {
      const m = missions.find(x => x.id === id);
      toast('🚶 กำลังเดินไป "' + (m ? m.name : '') + '" — ตามลูกศรได้เลย');
      try { world.focus(); } catch (e) {}
    }
  }

  function openQuiz(phase) {
    let q = null;
    try { q = world.contentWindow && world.contentWindow.AecQuiz; } catch (e) {}
    if (!q) { go('knowledge'); return; }   // โลก 3D ปิดอยู่ (เช่นเปิด Digital Twin) -> ใช้หน้าแบบทดสอบในแผงแทน
    q.open({ phase });
    try { world.focus(); } catch (e) {}
  }

  // ---------- เมนูหน้าอื่น: เปิดในแผงขวา โลก 3D ไม่รีโหลด ----------
  const ROUTES = {
    missions:  { title: 'ภารกิจของฉัน' },
    plant:     { title: 'ข้อมูลโรงงาน', file: 'PublicHome.html' },
    twin:      { title: 'Digital Twin', file: 'PublicDigitalTwin.html', full: true },  // มีโลก 3D ของตัวเอง
    process:   { title: 'กระบวนการผลิต', file: 'PublicProcess.html' },
    knowledge: { title: 'แบบทดสอบ', file: 'PublicKnowledge.html' },
    avatar:    { title: 'ตั้งตัวละคร', file: 'PublicAvatar.html' },
    about:     { title: 'เกี่ยวกับเรา', file: 'PublicAboutUs.html' },
    settings:  { title: 'ตั้งค่าแชท/เสียง', file: 'PublicSettings.html' },
  };
  const FILE_TO_ROUTE = {};
  Object.keys(ROUTES).forEach(k => { if (ROUTES[k].file) FILE_TO_ROUTE[ROUTES[k].file] = k; });
  let route = 'missions';
  let worldUrl = 'index.html';
  let worldUnloaded = false;

  function loadWorld() { worldReady = false; worldUnloaded = false; world.src = worldUrl; }

  function go(name, opts) {
    if (!ROUTES[name]) name = 'missions';
    const r = ROUTES[name];
    const keepFrame = opts && opts.keepFrame;
    route = name;
    document.querySelectorAll('#menu .mtab').forEach(t => {
      if (t.dataset.route === name) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    document.body.dataset.mode = !r.file ? '' : r.full ? 'full' : 'page';
    const sheet = $('sheet'), frame = $('sheetFrame');
    if (!r.file) {
      sheet.hidden = true;
      frame.src = 'about:blank';
    } else {
      $('sheetTitle').textContent = r.title;
      frame.title = r.title;
      $('sheetPop').href = r.file;
      if (!keepFrame) frame.src = r.file;
      sheet.hidden = false;
    }
    // Digital Twin โหลดโมเดลหนักของตัวเอง -> ปิดโลกหลักไว้ก่อน กันโหลดสองชุดพร้อมกัน
    if (r.full && !worldUnloaded) { worldUnloaded = true; worldReady = false; world.src = 'about:blank'; }
    else if (!r.full && worldUnloaded) loadWorld();
    const hash = name === 'missions' ? '' : '#' + name;
    if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash);
    document.title = 'AEC VERSE — ' + r.title;
    render();
  }

  $('menu').addEventListener('click', e => {
    const b = e.target.closest('[data-route]');
    if (b) go(b.dataset.route);
  });
  window.addEventListener('hashchange', () => go(location.hash.slice(1) || 'missions'));

  // หน้าที่เปิดในแผง: ซ่อนเมนูข้าง/หัวเว็บของมันเอง + ดูว่ามันพาไปหน้าไหนต่อ
  $('sheetFrame').addEventListener('load', () => {
    let d = null, file = '';
    try {
      d = $('sheetFrame').contentDocument;
      file = (d.location.pathname.split('/').pop() || '');
    } catch (e) { return; }
    if (!file || file === 'blank') return;
    if (file === 'Login.html') { window.location.href = 'Login.html'; return; }
    // ลิงก์ในหน้าพาไปทัวร์/หน้านี้เอง -> กลับมาที่ภารกิจ (โลก 3D อยู่ด้านซ้ายแล้ว)
    if (file === 'PublicVirtualTour.html' || file === 'Visitor.html') { go('missions'); return; }
    if (FILE_TO_ROUTE[file] && FILE_TO_ROUTE[file] !== route) go(FILE_TO_ROUTE[file], { keepFrame: true });
    try {
      const st = d.createElement('style');
      // ธีมสว่าง AE&C ให้เข้ากับหน้านี้ (ตัวแปรสีชุดเดียวกับ public-portal.css)
      st.textContent = '.sidebar,.topbar,#portal-sidebar,#portal-topbar{display:none !important}'
        + 'html.aecfx::before{display:none !important}a[href="Visitor.html"]{display:none !important}'
        + '.app-shell{display:block !important}.page{margin:0 !important;width:auto !important}'
        + '.page-content{padding:14px !important}'
        + ':root{--bg-0:#F7F5F5;--bg-1:#FFFFFF;--panel:#FFFFFF;--panel-2:#F3F2F2;--panel-3:#ECE9E9;'
        + '--border:#E3E0E0;--border-soft:#ECE9E9;--text-0:#1B1F24;--text-1:#4B5460;--text-2:#6B7280;'
        + '--blue:#1D4ED8;--blue-soft:rgba(29,78,216,0.10);--green:#0F766E;--green-2:#0B5D57;--green-soft:rgba(15,118,110,0.10);'
        + '--yellow:#B45309;--yellow-soft:rgba(180,83,9,0.10);--teal:#0E7490;--teal-soft:rgba(14,116,144,0.10);'
        + '--red:#B91C1C;--red-soft:rgba(185,28,28,0.10);--purple:#7E22CE;--purple-soft:rgba(126,34,206,0.10)}'
        + 'body{background:#F7F5F5 !important;color:#1B1F24;font-family:"IBM Plex Sans Thai",system-ui,sans-serif}'
        + '.btn:hover,.btn-sm:hover{box-shadow:0 4px 12px rgba(20,26,34,0.12) !important}'
        // ภาพฉากโรงงานพื้นมืด (เช่นหัวหน้า Home) คงตัวอักษรสีสว่างไว้ ไม่งั้นอ่านไม่ออก
        + '.scene-box{--text-0:#eef2f7;--text-1:#c3ccd8;--text-2:#9aa7b8;--border:#2a3545;--panel:#0e131c;--panel-2:#111826;--green:#22c55e;color:#eef2f7}';
      d.head.appendChild(st);
    } catch (e) { /* ไม่ใช่โดเมนเดียวกัน */ }
  });
  function closeSheet() { go('missions'); }

  // ---------- กดขั้นบนแถบเส้นทาง ----------
  $('steps').addEventListener('click', e => {
    const li = e.target.closest('li[data-step]');
    if (!li) return;
    const s = state();
    switch (li.dataset.step) {
      case 'avatar': go('avatar'); break;
      case 'pre': openQuiz('pre'); break;
      case 'tour': {
        if (route !== 'missions') go('missions');
        const next = missions.find(m => !viewed()[m.id]);
        const btn = next && document.querySelector('[data-walk="' + CSS.escape(next.id) + '"]');
        (btn || $('missions')).scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (btn) btn.focus({ preventScroll: true });
        break;
      }
      case 'post':
        if (s.tour) openQuiz('post');
        else toast('ดูให้ครบก่อน เหลืออีก ' + (s.total - s.seen) + ' จุด');
        break;
      case 'cert':
        if (meta.certUrl) openCert();
        else toast(s.post ? 'ใบประกาศยังไม่เปิดใช้ ติดต่อเจ้าหน้าที่' : 'สอบหลังชมให้ผ่านก่อน แล้วรับใบประกาศได้ที่นี่');
        break;
    }
  });

  $('missions').addEventListener('click', e => {
    const b = e.target.closest('[data-walk]');
    if (b) walkTo(b.dataset.walk);
  });
  $('postBtn').addEventListener('click', () => openQuiz('post'));
  function openCert() {
    window.open(meta.certUrl, '_blank', 'noopener');
    markTasks(['certificateReceived']);
    render();
  }
  $('certBtn').addEventListener('click', openCert);
  $('sheetBack').addEventListener('click', closeSheet);

  // ข้อความจากโลก 3D / แผงย่อย
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data) return;
    if (e.data.type === 'aec_quiz_result') {
      // quiz-popup.js บันทึกผลลงบัญชีเอง — รอสักครู่แล้วอ่านใหม่
      setTimeout(reloadMeta, 1200);
      if (e.data.phase === 'post' && e.data.passed) toast('🎓 สอบผ่าน! รับใบประกาศได้ที่ขั้นที่ 5', true);
    } else if (e.data.type === 'aec_avatar_saved') {
      meta.onboardingTasks = { ...tasks(), avatarSaved: true };
      render();
      setTimeout(() => {
        closeSheet();
        loadWorld();    // โหลดโลกใหม่ให้ใส่ตัวละครที่เพิ่งบันทึก
        toast('✓ บันทึกตัวละครแล้ว กำลังโหลดโลกใหม่', true);
      }, 900);
    }
  });

  // ---------- เมนูบัญชี ----------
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
    else if (!$('sheet').hidden) closeSheet();
  });
  $('logoutBtn').addEventListener('click', async () => {
    try { await sb().auth.signOut(); } catch (e) {}
    window.location.href = 'Login.html';
  });

  // ---------- เริ่ม ----------
  (async function init() {
    let session = null;
    try { session = (await sb().auth.getSession()).data.session; } catch (e) {}
    if (!session) { window.location.href = 'Login.html?next=' + encodeURIComponent('Visitor.html'); return; }
    meta = session.user.user_metadata || {};
    const email = session.user.email || '';
    $('meEmail').textContent = meta.display_name || email || '—';
    meBtn.textContent = (meta.display_name || email || '?').trim().slice(0, 2).toUpperCase();
    announcedAll = state().tour;

    if (window.AecViewTabs) window.AecViewTabs.mount($('viewTabs'), world);
    const focus = new URLSearchParams(location.search).get('focus');
    worldUrl = 'index.html' + (focus ? '?focus=' + encodeURIComponent(focus) : '');
    const first = location.hash.slice(1);
    if (ROUTES[first] && ROUTES[first].full) go(first);   // เปิดตรงมาที่ Digital Twin ไม่ต้องโหลดโลกหลัก
    else { loadWorld(); go(first || 'missions'); }
    setInterval(poll, 700);
  })();

  // ให้ชุดทดสอบเรียกได้
  window.__visitor = { state, render, poll, go, get route() { return route; }, get meta() { return meta; } };
})();
