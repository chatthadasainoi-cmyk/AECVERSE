/* ปุ่ม Google แบบที่ล็อกอินกันตรงบนโดเมนของเรา (ใช้ทั้ง Login และ Signup)
   ปุ่มเดิมเด้งผ่าน <รหัสโปรเจกต์>.supabase.co หน้าเลือกบัญชีของ Google จึงโชว์ชื่อนั้น
   แบบนี้ Google คุยกับหน้าเว็บเราโดยตรง จึงโชว์ชื่อเว็บเราแทน บัญชีผู้ใช้ยังเป็นบัญชีเดิม

   เปิดใช้เมื่อ server มี env GOOGLE_CLIENT_ID เท่านั้น (ต้องเพิ่มโดเมนเว็บใน Google Cloud Console ก่อน)
   ยังไม่ได้ตั้ง หรือโหลดสคริปต์ของ Google ไม่ได้ = ปุ่มเดิมทำงานเหมือนเดิม */
window.AecGoogle = (function () {
  'use strict';
  let opt = null, slot = null, ready = false;

  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  function loadScript(src) {
    return new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = src; s.async = true; s.onload = ok; s.onerror = () => fail(new Error('โหลดปุ่ม Google ไม่สำเร็จ'));
      document.head.appendChild(s);
    });
  }

  function render() {
    if (!ready) return;
    const width = Math.min(400, Math.round(slot.parentElement.clientWidth || 320));
    slot.textContent = '';
    window.google.accounts.id.renderButton(slot, {
      type: 'standard', size: 'large', shape: 'rectangular', logo_alignment: 'center', width,
      theme: document.documentElement.classList.contains('dark') ? 'filled_black' : 'outline',
      text: opt.signup ? 'signup_with' : 'signin_with',
      locale: document.documentElement.lang === 'en' ? 'en' : 'th'
    });
    if (slot.childElementCount) opt.button.style.display = 'none';     // ปุ่มใหม่ขึ้นจริงแล้วค่อยเก็บปุ่มเดิม
  }

  async function mount(options) {
    opt = options;
    try {
      const { clientId } = await fetch('/api/auth/google').then(r => r.json());
      if (!clientId) return false;
      // ส่งค่าที่ hash แล้วให้ Google ค่าจริงให้ Supabase ตรวจ กันเอา token เก่ามาใช้ซ้ำ
      const nonce = hex(crypto.getRandomValues(new Uint8Array(24)));
      const hashed = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce)));
      await loadScript('https://accounts.google.com/gsi/client');
      slot = document.createElement('div');
      slot.style.cssText = 'display:flex;justify-content:center;min-height:40px;color-scheme:light;';
      opt.button.after(slot);
      window.google.accounts.id.initialize({
        client_id: clientId, nonce: hashed, ux_mode: 'popup', auto_select: false,
        callback: async res => {
          try {
            const { error } = await supabaseClient.auth.signInWithIdToken({ provider: 'google', token: res.credential, nonce });
            if (error) { opt.onError(error); return; }
            window.location.href = opt.next();
          } catch (err) { opt.onError(err); }
        }
      });
      ready = true;
      render();
      window.addEventListener('aec-shell-theme', render);
      new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      return true;
    } catch (err) {
      console.warn('[GOOGLE] ใช้ปุ่มแบบเดิม:', err && err.message);
      ready = false;
      if (slot) slot.remove();
      opt.button.style.display = '';
      return false;
    }
  }
  return { mount };
})();
