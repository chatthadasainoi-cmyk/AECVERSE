/* โหมดสว่าง/มืดของหน้าหลัก (Console.html และ Visitor.html ใช้ค่าเดียวกัน)
   ใส่ class "dark" ที่ <html> ของหน้าหลัก แล้วยิง "aec-shell-theme" ให้หน้าในกรอบเปลี่ยนตาม
   โลก 3D ฟังจาก event storage เอง (world-light.js) จึงไม่ต้องโหลดใหม่ */
(function () {
  const KEY = 'aec_console_theme';
  const root = document.documentElement;
  const read = () => { try { return localStorage.getItem(KEY) === 'dark'; } catch (e) { return false; } };
  function apply(dark) {
    root.classList.toggle('dark', dark);
    const b = document.getElementById('themeBtn');
    if (b) {
      const label = dark ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด';
      b.title = label; b.setAttribute('aria-label', label);
    }
    window.dispatchEvent(new Event('aec-shell-theme'));
  }
  apply(read());   // ก่อนวาดหน้า กันพื้นขาวแวบ
  document.addEventListener('DOMContentLoaded', () => {
    apply(read());
    const b = document.getElementById('themeBtn');
    if (b) b.addEventListener('click', () => {
      const dark = !root.classList.contains('dark');
      try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch (e) {}
      apply(dark);
    });
  });
  window.addEventListener('storage', e => { if (e.key === KEY) apply(read()); });
  window.AecTheme = { isDark: () => root.classList.contains('dark') };
})();
