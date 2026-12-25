/* ธีมสว่างของหน้าที่ฝังอยู่ใน Visitor.html / Console.html (โลก 3D, Digital Twin, ตัวละคร)
   ดูจากหน้าต่างบนสุด จึงใช้ได้แม้ฝังซ้อนสองชั้น — เปิดหน้าตรงๆ หรือจากหน้าแบบเดิมยังเป็นธีมมืดเหมือนเดิม
   ใส่ class "aec-light" ที่ <html> แล้วยิง event "aec-theme" เวลากดสลับโหมดสว่าง/มืด */
(function () {
  // true = สว่าง, false = มืด, null = ไม่ได้ฝังอยู่ในหน้าหลัก (ใช้หน้าตาเดิม)
  function isLight() {
    try {
      if (window.top === window && window.AEC_HEADSET) return localStorage.getItem('aec_console_theme') !== 'dark';   // ในแว่นโลกเป็นหน้าเต็ม
      if (window.top === window) return null;
      const host = window.top.location.pathname.split('/').pop();
      if (host !== 'Visitor.html' && host !== 'Console.html') return null;
      return localStorage.getItem('aec_console_theme') !== 'dark';
    } catch (e) {}
    return null;
  }
  function apply() {
    const light = isLight();
    document.documentElement.classList.toggle('aec-light', light === true);
    document.documentElement.classList.toggle('aec-dark', light === false);
    window.dispatchEvent(new Event('aec-theme'));
  }
  apply();
  // storage ยิงข้ามเฟรมในโดเมนเดียวกัน -> ปุ่มสลับโหมดของหน้าหลักมีผลกับโลก 3D ทันทีโดยไม่ต้องโหลดใหม่
  window.addEventListener('storage', e => { if (e.key === 'aec_console_theme') apply(); });
})();
