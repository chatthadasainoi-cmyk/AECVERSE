/* ============================================================
   AEC VERSE — โหมดตัวอย่าง (ผู้เยี่ยมชม ไม่ต้องล็อกอิน)
   เข้าจากปุ่ม "เริ่มทัวร์ตัวอย่าง" หน้า Login -> Visitor.html?guest=1 -> index.html?guest=1

   ทำได้: เดินชม เปลี่ยนมุมกล้อง อ่านข้อมูลอุปกรณ์ เดินไปจุดต่างๆ เปิดทัวร์แนะนำ
   ทำไม่ได้: แบบทดสอบ แชท ไมค์ เครื่องมือ บันทึกความคืบหน้า และหน้าอื่นทุกหน้า
   ที่นี่เป็นแค่หน้าตา ตัวกันจริงอยู่ที่ server: ไม่มี token = ส่งคำสั่งอะไรไม่ได้
   และไม่ได้รับชื่อผู้ใช้ แชท หรือการแจ้งเตือนของคนอื่น

   ใช้ไฟล์เดียวกันทั้งหน้าหลัก (Visitor.html) และในโลก 3D (index.html)
   ============================================================ */
(function () {
  'use strict';
  const root = document.documentElement;
  const inWorld = !!document.getElementById('viewer-shell');
  let box = null, lastFocus = null;

  function style() {
    const s = document.createElement('style');
    s.textContent = `
#aec-guest-ask{position:fixed;inset:0;z-index:2147483001;display:none;align-items:center;justify-content:center;padding:16px;
  background:rgba(8,12,18,.5);font-family:"IBM Plex Sans Thai","Noto Sans Thai",system-ui,sans-serif;}
#aec-guest-ask.on{display:flex;}
#aec-guest-ask .ga{width:min(330px,100%);box-sizing:border-box;padding:18px;border-radius:12px;background:#fff;color:#1B1F24;
  border:1px solid #E3E0E0;box-shadow:0 18px 50px rgba(10,14,20,.3);}
#aec-guest-ask h2{margin:0 0 6px;font-size:16px;line-height:1.45;}
#aec-guest-ask p{margin:0 0 16px;font-size:13.5px;line-height:1.65;color:#4B5460;}
#aec-guest-ask .r{display:flex;gap:8px;}
#aec-guest-ask button{flex:1;height:38px;padding:0 10px;border-radius:8px;border:1px solid #CFCACA;background:transparent;color:inherit;
  font:600 13px inherit;font-family:inherit;cursor:pointer;white-space:nowrap;}
#aec-guest-ask .go{background:#1F63BE;border-color:#1F63BE;color:#fff;}
#aec-guest-ask .stay{width:100%;margin-top:8px;border-color:transparent;color:#4B5460;font-weight:500;}
#aec-guest-ask button:focus-visible{outline:3px solid rgba(31,99,190,.45);outline-offset:2px;}
#aec-guest-ask.dark .ga{background:#0E131C;color:#EEF2F7;border-color:#1C2531;}
#aec-guest-ask.dark :is(p,.stay){color:#B4BECB;}
#aec-guest-ask.dark button{border-color:#33475E;}
#aec-guest-ask.dark .go{background:#2F74D0;border-color:#2F74D0;}
#aec-guest-ask.dark .stay{border-color:transparent;}
html.aec-guest .side-col .panel[inert]{opacity:.55;}
html.aec-guest :is(#chat-overlay,#chat-unread-badge,#pm-dot){display:none !important;}
.gs-note{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-shrink:0;margin:8px 0;padding:8px 10px;border-radius:8px;
  background:var(--panel-2,#131a25);border:1px solid var(--border,#1c2531);color:var(--text-1,#b4becb);font-size:12px;line-height:1.5;}
.gs-note button{flex-shrink:0;border:0;background:none;padding:4px 0;color:#7DB2FB;font:600 12px inherit;font-family:inherit;cursor:pointer;text-decoration:underline;text-underline-offset:3px;}
html.aec-light .gs-note button{color:#174E99;}
.lobby-guest{margin:14px 0 0;font-size:12.5px;line-height:1.6;color:#9aa7b8;}
html.aec-light .lobby-guest{color:#4B5460;}`;
    document.head.appendChild(s);
  }

  function leave(page) {
    try { window.top.location.href = page; } catch (e) { window.location.href = page; }
  }
  const login = () => leave('Login.html');
  const signup = () => leave('Signup.html');

  function build() {
    box = document.createElement('div');
    box.id = 'aec-guest-ask';
    box.innerHTML = '<div class="ga" role="dialog" aria-modal="true" aria-labelledby="ga-t" aria-describedby="ga-p">'
      + '<h2 id="ga-t"></h2><p id="ga-p"></p><div class="r"><button type="button" class="up">สมัครสมาชิก</button>'
      + '<button type="button" class="go">เข้าสู่ระบบ</button></div><button type="button" class="stay">เดินชมต่อ</button></div>';
    document.body.appendChild(box);
    box.querySelector('.up').addEventListener('click', signup);
    box.querySelector('.go').addEventListener('click', login);
    box.querySelector('.stay').addEventListener('click', close);
    box.addEventListener('click', e => { if (e.target === box) close(); });
  }
  const isOpen = () => !!box && box.classList.contains('on');
  function close() {
    if (!isOpen()) return;
    box.classList.remove('on');
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  // what = ชื่อสิ่งที่กด เช่น "แบบทดสอบ"
  function ask(what, detail) {
    if (window.AEC_XR_ACTIVE) return;              // ในแว่นไม่เห็นหน้าต่างของเว็บ
    if (!box) build();
    box.classList.toggle('dark', inWorld ? !root.classList.contains('aec-light') : root.classList.contains('dark'));
    box.querySelector('h2').textContent = what + 'ใช้ได้หลังเข้าสู่ระบบ';
    box.querySelector('p').textContent = detail || 'ตอนนี้เป็นโหมดตัวอย่าง เดินชมโรงงานและอ่านข้อมูลอุปกรณ์ได้ แต่ยังใช้เครื่องมือหรือทำแบบทดสอบไม่ได้';
    if (!isOpen()) lastFocus = document.activeElement;
    box.classList.add('on');
    window.dispatchEvent(new Event('aec:quiz-open'));   // ปล่อยปุ่มเดินที่กดค้าง (app.js ฟังอยู่แล้ว)
    box.querySelector('.go').focus({ preventScroll: true });
  }
  window.addEventListener('keydown', e => {
    if (!isOpen()) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const b = [...box.querySelectorAll('button')], i = b.indexOf(document.activeElement);
    e.preventDefault();
    b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus();
  }, true);

  window.AecGuest = { ask, close, login, signup, isOpen };

  if (!inWorld) { style(); return; }
  if (!window.AEC_GUEST) return;

  // ---------- ในโลก 3D ----------
  style();
  root.classList.add('aec-guest');
  const nick = document.getElementById('lobby-nickname');
  document.querySelector('.lobby-label').hidden = true;
  nick.hidden = true;
  nick.style.display = document.querySelector('.lobby-label').style.display = 'none';
  const note = document.createElement('p');
  note.className = 'lobby-guest';
  note.textContent = 'โหมดตัวอย่าง: เดินชมและอ่านข้อมูลอุปกรณ์ได้ ทำแบบทดสอบและใช้เครื่องมือได้หลังเข้าสู่ระบบ';
  document.getElementById('lobby-start').before(note);

  // แผงเครื่องมือ: เห็นว่ามีอะไรบ้าง แต่กดไม่ได้ (สลับแท็บดูได้)
  ['dashboard', 'transform-panel', 'safety-panel', 'details-panel', 'marker-list-panel']
    .forEach(id => { document.getElementById(id).inert = true; });
  [['left-tabs', 'เครื่องมือ'], ['right-tabs', 'รายการนี้']].forEach(([id, what]) => {
    const tabs = document.getElementById(id), n = document.createElement('div');
    n.className = 'gs-note';
    n.innerHTML = '<span>โหมดตัวอย่าง ดูได้อย่างเดียว</span><button type="button">เข้าสู่ระบบ</button>';
    n.querySelector('button').addEventListener('click', login);
    tabs.after(n);
    // แผง inert ไม่รับคลิก คลิกจึงตกมาที่คอลัมน์ -> บอกเหตุผลแทนที่จะเงียบ
    const col = tabs.parentElement;
    col.addEventListener('click', e => { if (e.target === col) ask(what); });
  });

  const lock = (names, what) => names.forEach(n => { window[n] = () => ask(what); });
  lock(['toggleMic'], 'ไมค์');
  lock(['toggleChatPanel', 'openChatInput', 'sendChat'], 'แชท');
  lock(['toggleMeasureMode'], 'เครื่องมือวัดระยะ');
  lock(['openTypeInteraction'], 'บทเรียน "ลองใช้งาน"');
  if (window.AecQuiz) window.AecQuiz.open = () => ask('แบบทดสอบ');
  document.addEventListener('click', e => {
    if (!e.target.closest('#btn-danger-mark,#btn-danger-leak')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    ask('เครื่องมือนี้');
  }, true);

  const quizBtn = document.querySelector('#tour-left-fs .tlf-go');
  if (quizBtn) quizBtn.textContent = 'จบการเยี่ยมชม';
})();
