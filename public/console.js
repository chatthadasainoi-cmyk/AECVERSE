/* ============================================================
   AEC VERSE — ตัวควบคุมหน้า Console.html (หน้าหลักแบบ Ops-console)

   หลักการ:
   - โลก 3D (index.html) อยู่ใน iframe ซ้าย โหลดครั้งเดียว สลับแท็บแล้วไม่รีโหลด
   - หน้าอื่น (ใบสั่งงาน/เหตุฉุกเฉิน/...) เปิดใน iframe แผงขวา โดยซ่อนเมนูข้าง+หัวเว็บของหน้านั้น
     เพราะหน้านี้มีให้แล้ว — ไฟล์หน้าเดิมไม่ต้องแก้ ยังเปิดตรงๆ ได้เหมือนเดิมทุกหน้า
   - ทุก iframe เป็นโดเมนเดียวกัน จึงใส่ CSS เข้าไปได้ตรงๆ หลังโหลด
   - ตำแหน่งปัจจุบันเก็บใน #hash: กดรีเฟรช/ย้อนกลับของเบราว์เซอร์แล้วอยู่หน้าเดิม
   ============================================================ */
(function () {
  const ROUTES = {
    metaverse: { title: 'Metaverse', mode: 'world' },
    twin:      { title: 'Digital Twin', file: 'Digitaltwin.html', mode: 'full', own3d: true },
    workorder: { title: 'ใบสั่งงาน', file: 'WorkOrder.html' },
    emergency: { title: 'เหตุฉุกเฉิน', file: 'Emergency.html' },
    analytics: { title: 'วิเคราะห์ข้อมูล', file: 'Analytics.html' },
    reports:   { title: 'รายงาน', file: 'Reports.html' },
    knowledge: { title: 'แบบทดสอบความรู้', file: 'KnowledgeAdmin.html' },
    avatar:    { title: 'อวาตาร์', file: 'Avatar.html' },
    settings:  { title: 'ตั้งค่า', file: 'Settings.html' },
  };
  // ไฟล์ -> แท็บ (ใช้ตอนหน้าในแผงลิงก์ไปหน้าอื่นเอง จะได้ย้ายแท็บตาม)
  const FILE_TO_ROUTE = { 'Dashboard.html': 'metaverse' };
  Object.keys(ROUTES).forEach(k => { if (ROUTES[k].file) FILE_TO_ROUTE[ROUTES[k].file] = k; });

  const $ = id => document.getElementById(id);
  const body = document.body;
  const worldFrame = $('world-frame');
  const pageFrame = $('page-frame');
  const panel = $('panel');
  const work = $('work');

  let current = null;
  let expanded = false;

  // ---------------- แจ้งสั้นๆ ----------------
  let toastTimer = 0;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function docOf(frame) {
    try { return frame.contentDocument; } catch (e) { return null; }   // ข้ามโดเมน = ไม่แตะ
  }
  function fileOf(frame) {
    try {
      const loc = frame.contentWindow.location;
      if (!loc || loc.href === 'about:blank') return null;
      return { file: loc.pathname.split('/').pop() || 'index.html', search: loc.search };
    } catch (e) { return null; }
  }
  function nudgeWorldResize() {
    // canvas ของโลก 3D ปรับขนาดตาม event resize — iframe เปลี่ยนขนาดเองบางทีไม่ยิงให้
    setTimeout(() => { try { worldFrame.contentWindow.dispatchEvent(new Event('resize')); } catch (e) {} }, 60);
  }

  // ---------------- โลก 3D ----------------
  const WORLD_CSS = [
    // แผงขวาเปิดอยู่ = ซ่อนรายการชิ้นส่วนของโลก ไม่ให้มีแผงขวาซ้อนสองชั้น
    'body.aec-console-page #right-col{display:none !important;}',
    // แถบแจ้งเหตุย้ายไปอยู่ใต้หัวเว็บของ Console ที่เดียว (ตัวในโลกยังทำงาน แค่ไม่แสดง)
    '#alert-banner,#emergency-banner{display:none !important;}',
    // ปุ่มมุมกล้องในโลกซ้ำกับปุ่ม 3D/มุมบน/มุมคน บนแถบหัวโลกของหน้านี้ — ใช้ของแถบหัวอย่างเดียว
    '#view-dock{display:none !important;}',
  ].join('\n');

  function worldLoaded() { return worldFrame.getAttribute('src') !== 'about:blank'; }
  function loadWorld() {
    if (!worldLoaded()) {
      worldFrame.setAttribute('src', 'index.html');
      $('worldOff').style.display = 'none';
    }
  }
  function unloadWorld() {
    if (worldLoaded()) {
      worldFrame.setAttribute('src', 'about:blank');
      $('worldOff').style.display = 'flex';
      toast('ปิดโลก 3D ชั่วคราวระหว่างเปิด Digital Twin — กลับมาที่ METAVERSE แล้วจะโหลดใหม่');
    }
  }
  function syncWorldClass() {
    const d = docOf(worldFrame);
    if (d && d.body) d.body.classList.toggle('aec-console-page', body.dataset.mode !== 'world');
  }
  function onWorldLoad() {
    const d = docOf(worldFrame);
    if (!d || !d.head || !worldLoaded()) return;
    // โลก 3D เด้งไปหน้า Login (session หมดอายุ) -> ไปทั้งเว็บ ไม่ใช่ฟอร์มล็อกอินจิ๋วในกรอบโลก
    const wf = fileOf(worldFrame);
    if (wf && wf.file === 'Login.html') { window.location.href = 'Login.html?next=Console.html'; return; }
    if (!d.getElementById('aec-console-world-css')) {
      const s = d.createElement('style');
      s.id = 'aec-console-world-css';
      s.textContent = WORLD_CSS;
      d.head.appendChild(s);
    }
    syncWorldClass();
  }
  worldFrame.addEventListener('load', onWorldLoad);
  // โลกโหลดเสร็จก่อนสคริปต์นี้ทำงาน (เช่น จาก cache) -> event load ผ่านไปแล้ว ต้องเรียกเอง
  { const d0 = docOf(worldFrame); if (d0 && d0.readyState === 'complete' && fileOf(worldFrame)) onWorldLoad(); }

  // ---------------- หน้าในแผงขวา ----------------
  function pageCss() {
    const base = [
      'html.aecfx::before{display:none !important;}',          // ม่านเปลี่ยนหน้าสีมืด — ในแผงไม่ต้องมี
      '.sidebar,.topbar{display:none !important;}',             // เมนูข้าง/หัวเว็บของหน้าเดิม — Console มีให้แล้ว
      '.app-shell{min-height:100vh !important;}',
      '.page-content{padding:16px 18px 28px !important;}',
      window.AecPhone ? window.AecPhone.pageCss : '',           // จอเล็ก (mobile-shell.js)
    ];
    if (window.AecTheme && window.AecTheme.isDark()) {
      // โหมดมืด: ใช้สีมืดเดิมของหน้านั้น เปลี่ยนแค่ปุ่มให้เป็นน้ำเงินโลโก้
      base.push(
        ':root{color-scheme:dark;}',
        '.btn.primary{background:#2F74D0 !important;color:#fff !important;}.btn.primary:hover{background:#2562B5 !important;}',
        '.tab.active{background:#2F74D0 !important;color:#fff !important;}',
        '#rpm-open{background:transparent !important;border:1px solid #2F74D0 !important;color:#7DB2FB !important;}'
      );
    } else {
      base.push(
        ':root{',
        '--bg-0:#F7F5F5;--bg-1:#FFFFFF;--panel:#FFFFFF;--panel-2:#F3F2F2;',
        '--border:#E3E0E0;--border-soft:#ECE9E9;',
        '--text-0:#1B1F24;--text-1:#4B5460;--text-2:#6B7280;',
        '--blue:#1F63BE;--blue-soft:rgba(31,99,190,0.10);',
        '--green:#15803D;--green-soft:rgba(21,128,61,0.10);',
        '--yellow:#B45309;--yellow-soft:rgba(180,83,9,0.10);',
        '--red:#B91C1C;--red-soft:rgba(185,28,28,0.10);',
        '--purple:#7E22CE;--purple-soft:rgba(126,34,206,0.10);',
        '--cyan:#0E7490;--cyan-soft:rgba(14,116,144,0.10);',
        '}',
        'body{background:#F7F5F5 !important;color:#1B1F24;font-family:"IBM Plex Sans Thai",system-ui,sans-serif;}',
        // ui-polish ใส่เงาดำหนาตอน hover สำหรับพื้นมืด — บนพื้นขาวให้เบาลง
        '.btn:hover,.btn-sm:hover,.panel-action-btn:hover{box-shadow:0 4px 12px rgba(20,26,34,0.12) !important;}',
        'tbody tr:hover{background:#F6F3F3 !important;}',
        // ปุ่มหลักสีเดียว ไม่ไล่ฟ้า-เขียว
        '.btn.primary{background:#1F63BE !important;color:#fff !important;}.btn.primary:hover{background:#174E99 !important;}',
        '#rpm-open{background:#fff !important;border:1px solid #1F63BE !important;color:#174E99 !important;}',
        '.tab.active{background:#1F63BE !important;color:#fff !important;}',
        'iframe,.acr-frame{background:#EEF1F2 !important;}'
      );
    }
    return base.join('\n');
  }
  function styleEmbedded() {
    const d = docOf(pageFrame);
    if (!d || !d.head) return;
    let s = d.getElementById('aec-console-embed-css');
    if (!s) {
      s = d.createElement('style');
      s.id = 'aec-console-embed-css';
      d.head.appendChild(s);
    }
    // สลับสีทันที ไม่ให้ปุ่ม/ช่องเลือกค้างสีเดิมระหว่าง transition
    const still = d.createElement('style');
    still.textContent = '*{transition:none !important}';
    d.head.appendChild(still);
    s.textContent = pageCss();
    if (d.body) void d.body.offsetHeight;
    setTimeout(() => still.remove(), 50);
  }

  pageFrame.addEventListener('load', () => {
    const info = fileOf(pageFrame);
    if (!info) return;
    // หมดเวลาล็อกอิน / ไม่มีสิทธิ์ -> หน้านั้นพาไปหน้าอื่น ให้ไปทั้งเว็บ ไม่ใช่ค้างอยู่ในแผงเล็ก
    if (info.file === 'Login.html') { window.location.href = 'Login.html?next=Console.html'; return; }
    const r = FILE_TO_ROUTE[info.file];
    if (!r) { window.location.href = info.file + info.search; return; }
    styleEmbedded();
    $('loading').classList.add('done');
    if (r !== current) {
      // หน้าในแผงลิงก์ไปหน้าอื่นเอง -> ขยับแท็บตาม (ไม่โหลดหน้าซ้ำ)
      history.replaceState(null, '', '#' + r);
      applyRoute(r, { skipLoad: true });
    }
  });

  function loadPage(file) {
    const want = file;
    const now = fileOf(pageFrame);
    if (now && now.file === want) return;
    $('loading').classList.remove('done');
    pageFrame.setAttribute('src', want);
  }

  // ---------------- สลับแท็บ ----------------
  function setMode(mode) {
    body.dataset.mode = mode;
    syncWorldClass();
    nudgeWorldResize();
  }

  function applyRoute(name, opts) {
    opts = opts || {};
    if (!ROUTES[name]) name = 'metaverse';
    const r = ROUTES[name];
    current = name;

    document.querySelectorAll('#tabs .tab').forEach(t => {
      if (t.dataset.route === name) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
    document.title = 'AEC VERSE — ' + r.title;
    $('panelTitle').textContent = r.title;

    if (r.mode === 'world') {
      loadWorld();
      expanded = false;
      setMode('world');
      // ปล่อยหน้าในแผงทิ้ง ไม่ให้กินเครื่อง/ต่อ socket ค้างไว้เบื้องหลัง
      if (pageFrame.getAttribute('src') !== 'about:blank') pageFrame.setAttribute('src', 'about:blank');
      return;
    }

    if (r.own3d) unloadWorld(); else loadWorld();
    const full = r.mode === 'full' || expanded;
    setMode(full ? 'full' : 'split');
    $('expandBtn').style.display = r.mode === 'full' ? 'none' : '';
    $('expandBtn').setAttribute('aria-pressed', String(expanded));
    $('popBtn').href = r.file;
    if (!opts.skipLoad) loadPage(r.file);
  }

  function go(name) {
    closeMe();
    if (('#' + name) === location.hash) applyRoute(name);
    else location.hash = name;              // -> hashchange -> applyRoute
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-route]');
    if (b) { e.preventDefault(); go(b.dataset.route); }
  });
  window.addEventListener('hashchange', () => applyRoute(location.hash.slice(1)));

  $('closeBtn').addEventListener('click', () => go('metaverse'));
  $('expandBtn').addEventListener('click', () => {
    expanded = !expanded;
    applyRoute(current, { skipLoad: true });
  });
  window.addEventListener('aec-shell-theme', styleEmbedded);   // ปุ่มอยู่ใน shell-theme.js

  // ---------------- เส้นแบ่งลากปรับขนาด ----------------
  const split = $('split');
  const MIN_PANEL = 320, MIN_WORLD = 340;
  function setPanelWidth(px) {
    const rect = work.getBoundingClientRect();
    const max = rect.width - MIN_WORLD - 40;
    const w = Math.max(MIN_PANEL, Math.min(max, px));
    work.style.setProperty('--panel-w', w + 'px');
    panel.style.setProperty('--panel-w', w + 'px');
    split.setAttribute('aria-valuenow', String(Math.round(w)));
    return w;
  }
  function savePanelWidth() {
    const w = panel.getBoundingClientRect().width;
    try { localStorage.setItem('aec_console_panel_w', String(Math.round(w))); } catch (e) {}
  }
  try {
    const saved = parseInt(localStorage.getItem('aec_console_panel_w'), 10);
    if (saved > 0) panel.style.setProperty('--panel-w', saved + 'px');
  } catch (e) {}

  split.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    split.setPointerCapture(e.pointerId);
    body.classList.add('dragging');
    const right = work.getBoundingClientRect().right - parseFloat(getComputedStyle(work).paddingRight);
    const move = ev => { setPanelWidth(right - ev.clientX - split.offsetWidth / 2); };
    const up = () => {
      body.classList.remove('dragging');
      split.removeEventListener('pointermove', move);
      split.removeEventListener('pointerup', up);
      split.removeEventListener('pointercancel', up);
      savePanelWidth();
      nudgeWorldResize();
    };
    split.addEventListener('pointermove', move);
    split.addEventListener('pointerup', up);
    split.addEventListener('pointercancel', up);
  });
  split.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const w = panel.getBoundingClientRect().width;
    setPanelWidth(w + (e.key === 'ArrowLeft' ? 40 : -40));
    savePanelWidth();
    nudgeWorldResize();
  });
  split.addEventListener('dblclick', () => {
    panel.style.removeProperty('--panel-w');
    try { localStorage.removeItem('aec_console_panel_w'); } catch (e) {}
    nudgeWorldResize();
  });

  // ---------------- แถบเตือนเหตุฉุกเฉิน ----------------
  // อ่านสถานะจากแถบเดิมในโลก 3D (ตัวที่ app.js คุมอยู่แล้ว) แล้วแสดงที่นี่แทน — ไม่แตะ logic เดิม
  let alarmKind = null;
  function readBanner(d, id, textId) {
    const el = d.getElementById(id);
    if (!el || el.style.display === 'none') return null;
    const t = d.getElementById(textId);
    return (t && t.textContent.trim()) || '';
  }
  function pollAlarm() {
    const d = worldLoaded() ? docOf(worldFrame) : null;
    let kind = null, text = '';
    if (d) {
      const roll = readBanner(d, 'emergency-banner', 'emergency-banner-text');
      const alert = readBanner(d, 'alert-banner', 'alert-banner-text');
      if (alert !== null) { kind = 'alert'; text = alert || 'มีการแจ้งเหตุฉุกเฉิน'; }
      else if (roll !== null) { kind = 'roll'; text = roll || 'เรียกรวมพลฉุกเฉิน'; }
    }
    const bar = $('alarm');
    if (!kind) { if (alarmKind) { bar.classList.remove('show'); alarmKind = null; } return; }
    if ($('alarmText').textContent !== text) $('alarmText').textContent = text;
    if (kind !== alarmKind) {
      alarmKind = kind;
      $('alarmTag').textContent = kind === 'alert' ? 'ALERT' : 'รวมพล';
      $('alarmOpen').style.display = kind === 'alert' ? '' : 'none';
      $('alarmAction').textContent = kind === 'alert' ? 'ปิดแถบ' : 'ยกเลิกการเรียกรวมพล';
      bar.classList.add('show');
    }
  }
  $('alarmOpen').addEventListener('click', () => go('emergency'));
  $('alarmAction').addEventListener('click', () => {
    const w = worldFrame.contentWindow, d = docOf(worldFrame);
    if (alarmKind === 'roll') { try { w.cancelEmergency(); } catch (e) { toast('ยกเลิกไม่สำเร็จ ลองอีกครั้ง'); } }
    else if (d) { const b = d.getElementById('alert-banner'); if (b) b.style.display = 'none'; }
    pollAlarm();
  });
  setInterval(pollAlarm, 700);

  // ---------------- บัญชี ----------------
  const meBtn = $('meBtn'), meMenu = $('meMenu');
  function closeMe() { meMenu.hidden = true; meBtn.setAttribute('aria-expanded', 'false'); }
  meBtn.addEventListener('click', e => {
    e.stopPropagation();
    const open = meMenu.hidden;
    meMenu.hidden = !open;
    meBtn.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', e => { if (!e.target.closest('.me')) closeMe(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMe(); });
  $('logoutBtn').addEventListener('click', async () => {
    try { await supabaseClient.auth.signOut(); } catch (e) {}
    window.location.href = 'Login.html';
  });

  async function fillMe() {
    try {
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (!session) return;
      const email = session.user.email || '';
      const name = (session.user.user_metadata && session.user.user_metadata.display_name) || email;
      $('meEmail').textContent = name;
      meBtn.textContent = (name || '?').slice(0, 2).toUpperCase();
    } catch (e) {}
  }

  // ---------------- บันทึกอวาตาร์แล้ว -> โหลดโลกใหม่ให้สวมร่างใหม่ ----------------
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'aec_avatar_saved') return;
    if (!worldLoaded()) return;
    try { worldFrame.contentWindow.location.reload(); }
    catch (err) { worldFrame.setAttribute('src', 'index.html'); }
    toast('บันทึกตัวละครแล้ว — กำลังโหลดโลก 3D ใหม่ กดเริ่มสำรวจเพื่อสวมร่างใหม่');
  });

  // ---------------- เริ่ม ----------------
  if (window.AecViewTabs) AecViewTabs.mount($('viewTabs'), worldFrame);
  applyRoute(location.hash.slice(1) || 'metaverse');

  if (typeof guardAdminOnly === 'function') {
    guardAdminOnly(['admin', 'engineer']).then(ok => {
      if (!ok) return;
      $('meRole').textContent = window.AEC_MY_ROLE === 'admin' ? 'ผู้ดูแลระบบ' : 'วิศวกร';
      fillMe();
    });
  }

  window.AecConsole = { go, toast, current: () => current };
})();
