/* ภาษา TH/EN และปุ่มดูรหัสผ่าน ของหน้า Signup / ForgotPassword / ResetPassword
   แต่ละหน้าประกาศ I18N ของตัวเองก่อนโหลดไฟล์นี้ · จำภาษาไว้ที่ aec_lang ค่าเดียวกับหน้า Login */
let LANG = 'th';
try { if (localStorage.getItem('aec_lang') === 'en') LANG = 'en'; } catch (e) {}
const t = key => (I18N[LANG] && I18N[LANG][key]) || I18N.th[key] || key;

function syncEyes() {
  document.querySelectorAll('[data-eye]').forEach(b => {
    const shown = document.getElementById(b.dataset.eye).type === 'text';
    b.setAttribute('aria-pressed', String(shown));
    b.setAttribute('aria-label', LANG === 'en' ? (shown ? 'Hide password' : 'Show password') : (shown ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'));
  });
}
function togglePwd(id) {
  const el = document.getElementById(id);
  el.type = el.type === 'password' ? 'text' : 'password';
  syncEyes();
}
function setLang(lang) {
  LANG = lang === 'en' ? 'en' : 'th';
  try { localStorage.setItem('aec_lang', LANG); } catch (e) {}
  document.documentElement.lang = LANG;
  document.title = t('title');
  // ปุ่มที่กำลังทำงาน (disabled) โชว์สถานะอยู่ อย่าเขียนทับ
  document.querySelectorAll('[data-i18n]').forEach(el => { if (!el.disabled) el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.getElementById('langTh').setAttribute('aria-pressed', String(LANG === 'th'));
  document.getElementById('langEn').setAttribute('aria-pressed', String(LANG === 'en'));
  syncEyes();
}
setLang(LANG);
