/* ============================================================
   โลก 3D บนมือถือ/จอสัมผัส (โหลดใน <head> ของ index.html)

   ใส่ class ที่ <html> ให้ mobile-world.css ใช้
     aec-phone   จอเล็ก (ดูจากหน้าต่างบนสุด ไม่ใช่ความกว้างของกรอบ ลากแบ่งจอบนคอมจึงไม่นับ)
     aec-touch   ใช้นิ้วเป็นหลัก -> มีจอยสติ๊กและปุ่มกระโดด
     aec-headset เปิดด้วยเบราว์เซอร์ในแว่น VR (นับเป็น aec-touch ด้วย เพราะไม่มีคีย์บอร์ดให้เดิน)
     aec-playing กด "เริ่มสำรวจ" แล้ว (app.js: setTourChrome เป็นคนใส่)

   แผงซ้าย/ขวาเปิดเป็นแผ่นเลื่อนจากปุ่มเมนูเดียว ฉาก 3D จึงได้เต็มจอเสมอ
   ============================================================ */
(function () {
  'use strict';
  const root = document.documentElement;
  if (new URLSearchParams(location.search).get('preview') === '1') return;   // ภาพตัวอย่างหน้า Login ไม่มีปุ่มใดๆ
  const mq = q => {
    try { return window.top.matchMedia(q); } catch (e) { /* ฝังข้ามโดเมน */ }
    return window.matchMedia ? window.matchMedia(q) : { matches: false };
  };
  const phone = mq('(max-width: 900px), (max-height: 500px) and (pointer: coarse)');
  const touch = mq('(pointer: coarse)');
  const headset = /OculusBrowser|Quest|Pico|Wolvic|Firefox Reality|VIVE|VR Browser|Mobile VR/i.test(navigator.userAgent);
  const isPhone = () => root.classList.contains('aec-phone');
  function apply() {
    root.classList.toggle('aec-phone', !!phone.matches);
    root.classList.toggle('aec-touch', headset || !!touch.matches);
    root.classList.toggle('aec-headset', headset);
  }
  apply();
  [phone, touch].forEach(m => { if (m.addEventListener) m.addEventListener('change', () => { apply(); window.dispatchEvent(new Event('resize')); }); });

  const $ = id => document.getElementById(id);
  const svg = d => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  let menuBtn = null, menu = null, shade = null;

  // ---------- เมนูเดียวรวมแผง แชท ไมค์ คู่มือ ----------
  function closeMenu() {
    if (!menu) return;
    menu.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
  }
  function closeDrawers() {
    document.querySelectorAll('.side-col.drawer-open').forEach(c => c.classList.remove('drawer-open'));
    if (shade) shade.hidden = true;
  }
  function openDrawer(id) {
    closeDrawers();
    $(id).classList.add('drawer-open');
    shade.hidden = false;
  }

  function build() {
    const host = $('canvas-container');
    if (!host || $('pm-btn')) return;
    const viewer = typeof VIEWER_MODE !== 'undefined' && VIEWER_MODE;

    menuBtn = document.createElement('button');
    menuBtn.id = 'pm-btn';
    menuBtn.type = 'button';
    menuBtn.setAttribute('aria-label', 'เครื่องมือในโลก 3D');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.innerHTML = svg('<path d="M4 7h16M4 12h16M4 17h16"/>') + '<i id="pm-dot" hidden></i>';

    menu = document.createElement('div');
    menu.id = 'pm-menu';
    menu.hidden = true;
    const items = [
      ['เครื่องมือและเลเยอร์', '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>', () => openDrawer('left-col')],
      ['รายการจุดและชิ้นส่วน', '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>', () => openDrawer('right-col')]
    ];
    if (!viewer) items.push(
      ['แชท', '<path d="M21 15a2 2 0 01-2 2H8l-5 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>', () => window.toggleChatPanel(true), 'chat'],
      ['เปิดไมค์', '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>', () => window.toggleMic(), 'mic']
    );
    items.push(['คู่มือการใช้งาน', '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17h.01"/>', () => window.AecGuide && window.AecGuide.open()]);
    items.forEach(([label, icon, act, key]) => {
      const b = document.createElement('button');
      b.type = 'button';
      if (key) b.dataset.k = key;
      b.innerHTML = svg(icon) + '<span></span>';
      b.lastChild.textContent = label;
      b.addEventListener('click', () => { closeMenu(); act(); });
      menu.appendChild(b);
    });
    menuBtn.addEventListener('click', () => {
      const open = menu.hidden;
      menu.hidden = !open;
      menuBtn.setAttribute('aria-expanded', String(open));
      if (!open) return;
      const chat = menu.querySelector('[data-k="chat"]'), mic = menu.querySelector('[data-k="mic"]');
      if (chat) chat.hidden = localStorage.getItem('aec_chat_enabled') === 'off';
      const v = $('hud-voice');
      if (mic && v) {
        mic.hidden = v.style.display === 'none';
        mic.querySelector('span').textContent = v.classList.contains('mic-on') ? 'ปิดไมค์' : 'เปิดไมค์';
      }
    });
    host.append(menuBtn, menu);
    document.addEventListener('pointerdown', e => {
      if (!menu.hidden && !menu.contains(e.target) && !menuBtn.contains(e.target)) closeMenu();
    }, true);

    // แผ่นเลื่อน: ใช้แผงซ้าย/ขวาเดิมทั้งชุด เพิ่มแค่หัวกับปุ่มปิด
    shade = document.createElement('div');
    shade.id = 'pm-shade';
    shade.hidden = true;
    shade.addEventListener('click', closeDrawers);
    $('viewer-shell').appendChild(shade);
    [['left-col', 'เครื่องมือและเลเยอร์'], ['right-col', 'รายการจุดและชิ้นส่วน']].forEach(([id, title]) => {
      const h = document.createElement('div');
      h.className = 'pm-head';
      h.innerHTML = '<b></b><button type="button" aria-label="ปิด">' + svg('<path d="M18 6L6 18M6 6l12 12"/>') + '</button>';
      h.firstChild.textContent = title;
      h.lastChild.addEventListener('click', closeDrawers);
      $(id).prepend(h);
    });
    // กดปุ่มที่ต้องไปแตะในฉากต่อ (ปักจุด วัดระยะ เดินไป ย้าย) -> เก็บแผ่นให้เห็นฉาก
    $('viewer-shell').addEventListener('click', e => {
      if (!isPhone()) return;
      const b = e.target.closest('#btn-measure-panel,#btn-place-marker,#btn-place-zone,#btn-place-sos,.mk-btn:not([data-act="del"]),.mesh-item');
      if (b) closeDrawers();
    });

    // ข้อความใหม่ในแชท = จุดแดงบนปุ่มเมนู
    const badge = $('chat-unread-badge'), dot = $('pm-dot');
    if (badge) {
      const sync = () => { dot.hidden = badge.style.display === 'none'; };
      new MutationObserver(sync).observe(badge, { attributes: true, attributeFilter: ['style'] });
      sync();
    }
    wireLook(host);
  }

  // ---------- หันกล้องด้วยอีกนิ้วระหว่างเดิน ----------
  // OrbitControls นับนิ้วทั้งจอ นิ้วที่อยู่บนจอยสติ๊กทำให้มันคิดว่ากำลังซูมสองนิ้ว
  // ตอนจอยถูกจับอยู่จึงกันไม่ให้มันเห็น แล้วหมุนกล้องรอบตัวละครเอง
  function wireLook(host) {
    const canvas = host.querySelector('canvas');
    if (!canvas || typeof controls === 'undefined') return;
    const last = new Map();
    const SPEED = 0.005;
    const walking = () => typeof stickHeld !== 'undefined' && stickHeld;
    const block = e => { if (walking() && e.target === canvas) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } };
    ['touchstart', 'touchmove'].forEach(t => host.addEventListener(t, block, { capture: true, passive: false }));
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') last.set(e.pointerId, [e.clientX, e.clientY]); });
    ['pointerup', 'pointercancel'].forEach(t => window.addEventListener(t, e => last.delete(e.pointerId)));
    const sph = new THREE.Spherical(), off = new THREE.Vector3();
    canvas.addEventListener('pointermove', e => {
      const p = last.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      p[0] = e.clientX; p[1] = e.clientY;
      if (!walking() || lobbyActive || !avatarModel || markerMove && markerMove.dragged) return;
      if (viewMode === 'first') {
        if (gcLook.active && gcLook.id === e.pointerId) return;     // app.js หันให้อยู่แล้ว
        avatarModel.rotation.y -= dx * SPEED;
        gcPitch = THREE.MathUtils.clamp(gcPitch - dy * SPEED, -GC_PITCH_LIMIT, GC_PITCH_LIMIT);
      } else if (viewMode === 'third') {
        gcAnchoring = false;                                          // ผู้ใช้เลือกมุมเองแล้ว ไม่ต้องดึงกลับไปหลังตัวละคร
        off.copy(camera.position).sub(controls.target);
        sph.setFromVector3(off);
        sph.theta -= dx * SPEED;
        sph.phi = THREE.MathUtils.clamp(sph.phi - dy * SPEED, Math.max(0.05, controls.minPolarAngle), Math.min(Math.PI - 0.05, controls.maxPolarAngle));
        camera.position.copy(controls.target).add(off.setFromSpherical(sph));
      }
    });
  }

  // ปุ่มมุมกล้อง/ภารกิจลอยอยู่บน iframe ของหน้าหลัก จึงทับหน้าต่างในโลกได้ -> บอกให้หลบตอนมีหน้าต่างเปิดอยู่
  const COVERS = ['type-selector-overlay', 'marker-editor-overlay', 'ati-overlay', 'aec-creator-modal', 'aec-quiz', 'aec-guest-ask', 'aec-guide-overlay', 'pm-shade'];
  let covered = false;
  if (window.parent !== window) setInterval(() => {
    const now = isPhone() && COVERS.some(id => { const el = document.getElementById(id); return !!el && !el.hasAttribute('data-host') && getComputedStyle(el).display !== 'none'; });
    if (now === covered) return;
    covered = now;
    window.parent.postMessage({ type: 'aec_world_covered', covered }, location.origin);
  }, 200);

  window.AecMobile = {
    isPhone,
    openDrawer,
    closeDrawers,
    // บนมือถือหน้าต่างแชทปิดอยู่ คำแนะนำที่ส่งเข้าแชทจึงไม่มีใครเห็น -> แสดงเป็นข้อความสั้นแทน
    hint(text) { if (isPhone() && window.AecHud) window.AecHud.toast(text, { kind: 'info', life: 4.5 }); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
