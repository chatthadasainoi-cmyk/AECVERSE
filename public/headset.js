/* ============================================================
   แว่น VR ที่เปิดเว็บด้วยเบราว์เซอร์ในตัว (Quest, Pico ฯลฯ)
   โหลดใน <head> ของ index.html และ Visitor.html

   ในแว่น โลก 3D ต้องเป็นหน้าเต็มของตัวเองเสมอ ไม่ซ้อนอยู่ในกรอบของหน้าหลัก
   - Visitor.html  เปิด Metaverse = ย้ายทั้งหน้าไป index.html (visitor.js)
   - หน้าอื่นที่ฝัง index.html (Console.html) = กรอบนั้นกลายเป็นปุ่มเปิดโลก (vr-door.html)
   ============================================================ */
(function () {
  'use strict';
  const on = /OculusBrowser|Quest|Pico|Wolvic|Firefox Reality|VIVE|VR Browser|Mobile VR/i.test(navigator.userAgent);
  window.AEC_HEADSET = on;
  if (!on) return;
  const q = new URLSearchParams(location.search);
  const world = /(^|\/)index\.html$/.test(location.pathname);
  if (!world || q.get('mode') === 'viewer') return;
  if (window.self !== window.top) { location.replace('vr-door.html' + location.search); return; }

  // ---------- โลกแบบหน้าเต็ม: งานที่ปกติ Visitor.html ทำให้จากข้างนอก ----------
  const guest = q.get('guest') === '1';
  document.addEventListener('DOMContentLoaded', () => {
    const foot = document.getElementById('lobby-status');
    if (foot) {
      const a = document.createElement('a');
      a.id = 'lobby-home';
      a.href = guest ? 'Login.html' : 'Visitor.html#home';
      a.textContent = guest ? 'กลับหน้าเข้าสู่ระบบ' : 'กลับหน้าหลัก';
      foot.insertAdjacentElement('afterend', a);
    }
    if (!guest) setInterval(saveTour, 2000);
  });

  // จำจุดที่เดินไปดูแล้วลงบัญชี ช่องเดียวกับที่ visitor.js ใช้ (ใบประกาศดูจาก virtualTourVisited)
  let saving = false, saved = -1, finished = false, emptyDone = false, openedAt = 0;
  async function saveTour() {
    const m = window.aecMissions;
    if (!m || saving || finished || !m.ready()) return;
    openedAt = openedAt || Date.now();
    const list = m.list(), reached = m.reached();
    const none = !list.length && !emptyDone && Date.now() - openedAt > 8000;      // รอจุดจาก server ก่อน
    if (reached.length === saved && !none) return;
    if (!list.length && !none) return;
    const c = window.aecSupabaseClient && window.aecSupabaseClient();
    if (!c) return;
    saving = true;
    try {
      const { data } = await c.auth.getUser();
      const meta = data && data.user && data.user.user_metadata;
      if (!meta) return;
      const viewed = Object.assign({}, meta.tourViewed), tasks = Object.assign({}, meta.onboardingTasks);
      const fresh = reached.filter(id => !viewed[id]);
      fresh.forEach(id => { viewed[id] = true; });
      const all = list.every(x => viewed[x.id]);
      const patch = {};
      if (fresh.length) patch.tourViewed = viewed;
      if (all && !(tasks.virtualTourVisited && tasks.tourMissionsDone)) {
        tasks.virtualTourVisited = tasks.tourMissionsDone = true;
        patch.onboardingTasks = tasks;
      }
      if (Object.keys(patch).length) {
        const { error } = await c.auth.updateUser({ data: patch });
        if (error) return;                                           // รอบหน้าลองใหม่
      }
      if (none) { emptyDone = true; return; }                        // จุดอาจถูกปักทีหลัง ยังต้องจำต่อ
      saved = reached.length;
      finished = all;
    } catch (e) { console.warn('[HEADSET] บันทึกจุดที่ดูแล้วไม่สำเร็จ:', e); }
    finally { saving = false; }
  }
})();
