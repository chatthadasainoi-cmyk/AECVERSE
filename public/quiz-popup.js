/* ============================================================
   AEC VERSE — แบบทดสอบความรู้แบบ popup ในโลก 3D
   เปิดทับโลก 3D แทนการพาไปหน้า PublicKnowledge.html ผู้ใช้จึงไม่เสียโลกที่โหลดไว้

   ใช้ API ชุดเดียวกับหน้า PublicKnowledge.html ทุกอย่าง:
     GET  /api/knowledge-settings      กติกา + เปิด/ปิด
     POST /api/knowledge-quiz/start    server ออกชุดข้อสอบ (ไม่มีเฉลยติดมา)
     POST /api/knowledge-quiz/submit   server ตรวจให้คะแนน
   หน้านี้ไม่เห็นเฉลยก่อนส่งเหมือนเดิม และไม่ได้แก้ logic ฝั่ง server

   ระหว่างเปิด: app.js เช็ค AecQuiz.isOpen() แล้วไม่รับปุ่มบังคับตัวละคร
   และฟัง 'aec:quiz-open' เพื่อปล่อยปุ่มที่กดค้างอยู่
   กลับไปใช้หน้าเดิมได้ด้วย ?quiz=page
   ============================================================ */
(function () {
  'use strict';

  const DEFAULT_TOPIC = 'ความปลอดภัยเบื้องต้นในโรงงานก๊าซชีวภาพ (Biogas Plant Basic Safety)';
  const LETTERS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ', 'ช', 'ซ'];
  const PAGE_URL = 'PublicKnowledge.html';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let root = null, card = null;
  let open = false, phase = '', settings = null, paper = null, current = 0, answers = [];
  let timerId = null, deadline = 0, submitting = false, lastResult = null, lastFocus = null;
  let user = null, displayName = '';

  // ---------- Supabase / token: ใช้ตัวเดียวกับ app.js ----------
  function sb() {
    if (typeof window.aecSupabaseClient === 'function') return window.aecSupabaseClient();
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;   // eslint-disable-line no-undef
    return null;
  }
  async function getSession() {
    const c = sb();
    if (!c) return null;
    try { const { data } = await c.auth.getSession(); return data && data.session; } catch (e) { return null; }
  }

  // ---------- โครง DOM + CSS (สร้างครั้งเดียวตอนเปิดครั้งแรก) ----------
  const CSS = `
#aec-quiz{position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:24px;
  background:rgba(10,14,20,.55);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  font-family:'IBM Plex Sans Thai','Noto Sans Thai','Sarabun',system-ui,sans-serif;color:#1B1F24;opacity:0;transition:opacity .18s ease}
#aec-quiz.on{display:flex}
#aec-quiz.show{opacity:1}
#aec-quiz *{box-sizing:border-box}
#aec-quiz .aq-card{width:min(720px,100%);max-height:min(860px,calc(100vh - 48px));display:flex;flex-direction:column;background:#F4F5F7;
  border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,.35);overflow:hidden;transform:translateY(8px) scale(.985);transition:transform .2s ease}
#aec-quiz.show .aq-card{transform:none}
#aec-quiz .aq-head{display:flex;align-items:center;gap:12px;padding:12px 16px;background:#fff;border-bottom:1px solid #E1E4E8;position:relative}
#aec-quiz .aq-x{width:34px;height:34px;border-radius:8px;border:1px solid #D5D9DF;background:#fff;color:#1B1F24;font-size:16px;cursor:pointer;flex-shrink:0}
#aec-quiz .aq-x:hover{background:#F0F2F5}
#aec-quiz .aq-title{font-weight:700;font-size:15px;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#aec-quiz .aq-time{font-size:13px;color:#4B5460;white-space:nowrap}
#aec-quiz .aq-time b{font-variant-numeric:tabular-nums;color:#1B1F24}
#aec-quiz .aq-time.warn b{color:#B42318}
#aec-quiz .aq-bar{position:absolute;left:0;bottom:-1px;height:3px;background:#1F63BE;transition:width .25s ease}
#aec-quiz .aq-body{padding:24px 28px;overflow:auto;flex:1}
#aec-quiz .aq-step{font-size:13px;color:#4B5460;margin-bottom:6px}
#aec-quiz .aq-q{font-size:20px;font-weight:700;line-height:1.5;margin:0 0 18px}
#aec-quiz .aq-opts{display:flex;flex-direction:column;gap:10px}
#aec-quiz .aq-opt{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:13px 16px;border-radius:10px;border:1px solid #D5D9DF;
  background:#fff;font:inherit;font-size:15px;color:#1B1F24;cursor:pointer;transition:border-color .15s,background .15s}
#aec-quiz .aq-opt:hover{border-color:#8A96A3}
#aec-quiz .aq-opt[aria-checked="true"]{border-color:#1F63BE;background:#E6EEF9;box-shadow:inset 0 0 0 1px #1F63BE}
#aec-quiz .aq-opt .aq-radio{width:16px;height:16px;border-radius:50%;border:1.5px solid #8A96A3;flex-shrink:0;position:relative}
#aec-quiz .aq-opt[aria-checked="true"] .aq-radio{border-color:#1F63BE}
#aec-quiz .aq-opt[aria-checked="true"] .aq-radio::after{content:'';position:absolute;inset:3px;border-radius:50%;background:#1F63BE}
#aec-quiz .aq-opt .aq-l{font-weight:700;width:16px;flex-shrink:0}
#aec-quiz .aq-nav{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:22px}
#aec-quiz .aq-btn{font:inherit;font-size:14px;font-weight:600;padding:10px 18px;border-radius:9px;cursor:pointer;border:1px solid #D5D9DF;background:#fff;color:#1B1F24}
#aec-quiz .aq-btn:hover{background:#F0F2F5}
#aec-quiz .aq-btn.primary{background:#1F63BE;border-color:#1F63BE;color:#fff}
#aec-quiz .aq-btn.primary:hover{background:#174E99}
#aec-quiz .aq-btn:disabled{opacity:.45;cursor:not-allowed}
#aec-quiz .aq-btn:focus-visible,#aec-quiz .aq-opt:focus-visible,#aec-quiz .aq-x:focus-visible{outline:3px solid #1E5FB4;outline-offset:2px}
#aec-quiz .aq-facts{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 18px}
#aec-quiz .aq-fact{background:#fff;border:1px solid #E1E4E8;border-radius:9px;padding:8px 12px;min-width:100px}
#aec-quiz .aq-fact span{display:block;font-size:12px;color:#4B5460}
#aec-quiz .aq-fact b{font-size:15px}
#aec-quiz label.aq-lbl{display:block;font-size:13px;font-weight:600;margin-bottom:6px}
#aec-quiz input.aq-in{width:100%;font:inherit;font-size:15px;padding:10px 12px;border-radius:9px;border:1px solid #C7CDD4;background:#fff;color:#1B1F24}
#aec-quiz input.aq-in:focus{outline:none;border-color:#1F63BE;box-shadow:0 0 0 3px rgba(31,99,190,.18)}
#aec-quiz .aq-err{min-height:18px;margin-top:8px;font-size:13px;color:#B42318}
#aec-quiz .aq-note{font-size:13px;color:#4B5460;line-height:1.6}
#aec-quiz .aq-center{text-align:center;padding:24px 8px}
#aec-quiz .aq-score{display:flex;align-items:center;gap:18px;margin-bottom:14px}
#aec-quiz .aq-ring{width:88px;height:88px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;flex-shrink:0;
  border:4px solid #15803D;background:#E8F5EC}
#aec-quiz .aq-ring.bad{border-color:#B45309;background:#FDF3E4}
#aec-quiz .aq-ring b{font-size:20px}
#aec-quiz .aq-ring span{font-size:11px;color:#4B5460}
#aec-quiz .aq-badge{display:inline-block;font-size:13px;font-weight:700;padding:3px 10px;border-radius:999px;background:#E8F5EC;color:#15803D}
#aec-quiz .aq-badge.bad{background:#FDECEC;color:#B42318}
#aec-quiz .aq-list{display:flex;flex-direction:column;gap:6px;margin-top:12px}
#aec-quiz .aq-item{display:flex;gap:10px;align-items:flex-start;font-size:14px;padding:9px 12px;border-radius:8px;background:#fff;border:1px solid #E1E4E8}
#aec-quiz .aq-item i{font-style:normal;font-weight:700;width:18px;flex-shrink:0;color:#15803D}
#aec-quiz .aq-item.wrong i{color:#B42318}
#aec-quiz .aq-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}
#aec-quiz .aq-actions .aq-btn{flex:1;min-width:160px}
#aec-quiz .aq-link{color:#1E5FB4;font-weight:600;background:none;border:0;padding:0;font:inherit;font-size:13px;cursor:pointer;text-decoration:underline}
@media (max-width:600px){#aec-quiz{padding:0}#aec-quiz .aq-card{max-height:100vh;height:100%;border-radius:0}#aec-quiz .aq-body{padding:14px}#aec-quiz .aq-q{font-size:15.5px}}
@media (prefers-reduced-motion:reduce){#aec-quiz,#aec-quiz .aq-card,#aec-quiz .aq-bar{transition:none}}
`;

  function build() {
    if (root) return;
    const st = document.createElement('style');
    st.id = 'aec-quiz-css';
    st.textContent = CSS;
    document.head.appendChild(st);
    root = document.createElement('div');
    root.id = 'aec-quiz';
    root.innerHTML = `
      <div class="aq-card" role="dialog" aria-modal="true" aria-labelledby="aq-title">
        <div class="aq-head">
          <button type="button" class="aq-x" data-act="close" aria-label="ปิดแบบทดสอบ">✕</button>
          <div class="aq-title" id="aq-title">แบบทดสอบความรู้ความปลอดภัย</div>
          <div class="aq-time" id="aq-time" hidden>เหลือเวลา <b id="aq-clock">0:00</b></div>
          <div class="aq-bar" id="aq-bar" style="width:0"></div>
        </div>
        <div class="aq-body" id="aq-body"></div>
      </div>`;
    document.body.appendChild(root);
    card = root.querySelector('.aq-card');
    root.addEventListener('click', onClick);
    // ปุ่มคีย์บอร์ดจัดการที่ตัวฟังระดับ window (ท้ายไฟล์) ที่เดียว
    // คลิกพื้นหลังมืด = ไม่ปิด (กันกดพลาดระหว่างทำข้อสอบ) ปิดได้ทางปุ่ม ✕ หรือ Esc เท่านั้น
  }

  const $ = id => document.getElementById(id);
  const body = html => { $('aq-body').innerHTML = html; $('aq-body').scrollTop = 0; };
  function setBar(pct) { $('aq-bar').style.width = Math.max(0, Math.min(100, pct)) + '%'; }
  function focusFirst() {
    const el = card.querySelector('[data-autofocus]') || card.querySelector('.aq-body button:not([disabled]), .aq-body input') || card.querySelector('.aq-x');
    if (el) el.focus({ preventScroll: true });
  }

  // ---------- เปิด / ปิด ----------
  async function openQuiz(opts) {
    build();
    phase = opts && (opts.phase === 'pre' || opts.phase === 'post') ? opts.phase : '';
    $('aq-title').textContent = phase === 'post' ? 'แบบทดสอบหลังเยี่ยมชม' : phase === 'pre' ? 'แบบทดสอบก่อนเยี่ยมชม' : 'แบบทดสอบความรู้ความปลอดภัย';
    paper = null; lastResult = null; answers = []; current = 0;
    stopTimer(); $('aq-time').hidden = true; setBar(0);
    lastFocus = document.activeElement;
    open = true;
    root.classList.add('on');
    requestAnimationFrame(() => root.classList.add('show'));
    window.dispatchEvent(new CustomEvent('aec:quiz-open'));
    body('<div class="aq-center aq-note">กำลังโหลดแบบทดสอบ…</div>');
    focusFirst();
    await loadIntro();
  }

  function closeQuiz(force) {
    if (!open) return;
    if (!force && paper && !submitting) {
      if (!window.confirm('ยังไม่ได้ส่งคำตอบ ถ้าปิดตอนนี้คำตอบที่ทำไว้จะไม่ถูกส่ง\nต้องการปิดแบบทดสอบหรือไม่?')) return;
    }
    stopTimer();
    paper = null;
    open = false;
    root.classList.remove('show');
    setTimeout(() => { if (!open) root.classList.remove('on'); }, 180);
    window.dispatchEvent(new CustomEvent('aec:quiz-close'));
    try { if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); } catch (e) { /* โฟกัสคืนไม่ได้ก็ข้าม */ }
  }

  // ไปหน้าแบบทดสอบเต็มหน้า (ทั้งหน้า ไม่ใช่แค่ใน iframe)
  function goPage(hash) {
    const url = PAGE_URL + (phase ? '?phase=' + phase : '') + (hash || '');
    try { window.top.location.href = new URL(url, location.href).href; }
    catch (e) { location.href = url; }
  }

  // ---------- หน้าแรก: กติกา + ชื่อ ----------
  async function loadIntro() {
    const session = await getSession();
    if (!open) return;
    if (!session) {
      body(`<div class="aq-center">
        <p class="aq-q" style="font-size:18px">ต้องเข้าสู่ระบบก่อนทำแบบทดสอบ</p>
        <p class="aq-note">ระบบต้องผูกผลสอบกับบัญชีของคุณ</p>
        <div class="aq-actions"><button type="button" class="aq-btn" data-act="close">กลับไปที่โลก 3D</button>
        <button type="button" class="aq-btn primary" data-act="page" data-autofocus>เปิดหน้าแบบทดสอบ</button></div></div>`);
      focusFirst();
      return;
    }
    user = session.user;
    const md = (user && user.user_metadata) || {};
    displayName = md.display_name || md.full_name || md.name || '';
    try { settings = await fetch('/api/knowledge-settings').then(r => r.json()); }
    catch (e) { settings = null; }
    if (!open) return;
    if (!settings) {
      body(`<div class="aq-center"><p class="aq-q" style="font-size:18px">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ</p>
        <div class="aq-actions"><button type="button" class="aq-btn" data-act="close">ปิด</button>
        <button type="button" class="aq-btn primary" data-act="retry" data-autofocus>ลองอีกครั้ง</button></div></div>`);
      focusFirst();
      return;
    }
    renderIntro();
  }

  function renderIntro() {
    const s = settings || {};
    const a = s.availability || { open: false, reason: 'disabled' };
    const topic = s.topic || DEFAULT_TOPIC;
    // แอดมินทำได้เสมอ — แต่ popup ไม่รู้ว่าเป็นแอดมินหรือไม่ จึงปล่อยให้ server ตัดสินตอนกดเริ่ม
    if (!a.open) {
      const why = { before: 'ยังไม่ถึงเวลาเปิดทำแบบทดสอบ', after: 'หมดช่วงเวลาทำแบบทดสอบแล้ว' }[a.reason] || 'แบบทดสอบยังไม่เปิดให้ทำในขณะนี้';
      body(`<div class="aq-center">
        <p class="aq-q" style="font-size:18px">${esc(why)}</p>
        <p class="aq-note">สอบถามเจ้าหน้าที่หน้างาน หรือรอผู้ดูแลระบบเปิดแบบทดสอบ</p>
        <div class="aq-actions"><button type="button" class="aq-btn" data-act="close" data-autofocus>กลับไปเดินชมต่อ</button>
        <button type="button" class="aq-btn" data-act="start">ลองเริ่ม (สำหรับผู้ดูแล)</button></div>
        <div class="aq-err" id="aq-err"></div></div>`);
      focusFirst();
      return;
    }
    const facts = [
      ['เกณฑ์ผ่าน', s.passRule === 'perQuestion' ? 'ถูกทุกข้อ' : (s.passingScore ?? 70) + '%'],
      ['จำนวนข้อ', s.questionCount > 0 ? s.questionCount + ' ข้อ' : 'ทุกข้อในคลัง'],
      ['เวลา', s.timeLimitMin > 0 ? s.timeLimitMin + ' นาที' : 'ไม่จำกัด'],
      ['ทำได้', s.maxAttempts > 0 ? s.maxAttempts + ' ครั้ง' : 'ไม่จำกัดครั้ง']
    ];
    body(`
      <div class="aq-step">หัวข้อ</div>
      <p class="aq-q" style="font-size:18px;margin-bottom:4px">${esc(topic)}</p>
      <div class="aq-facts">${facts.map(([l, v]) => `<div class="aq-fact"><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('')}</div>
      <label class="aq-lbl" for="aq-name">ชื่อ-นามสกุล (ใช้บนใบประกาศ)</label>
      <input class="aq-in" id="aq-name" type="text" autocomplete="name" value="${esc(displayName)}" placeholder="กรอกชื่อของคุณ">
      <div class="aq-err" id="aq-err"></div>
      <div class="aq-nav">
        <button type="button" class="aq-btn" data-act="close">ไว้ทีหลัง</button>
        <button type="button" class="aq-btn primary" data-act="start" data-autofocus>เริ่มทำแบบทดสอบ</button>
      </div>`);
    focusFirst();
  }

  // ---------- เริ่ม: ขอชุดข้อสอบจาก server ----------
  async function start() {
    const nameEl = $('aq-name');
    if (nameEl) displayName = nameEl.value.trim();
    const err = $('aq-err');
    const btn = card.querySelector('[data-act="start"]');
    if (btn) btn.disabled = true;
    if (err) err.textContent = '';
    const session = await getSession();
    if (!session) { if (err) err.textContent = 'ต้องเข้าสู่ระบบก่อนทำแบบทดสอบ'; if (btn) btn.disabled = false; return; }
    try {
      const res = await fetch('/api/knowledge-quiz/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({ phase })
      });
      const b = await res.json().catch(() => ({}));
      if (!open) return;
      if (!res.ok) {
        if (err) err.textContent = b.error || 'เริ่มทำแบบทดสอบไม่สำเร็จ';
        if (btn) btn.disabled = false;
        return;
      }
      paper = b;
      current = 0;
      answers = new Array(paper.questions.length).fill(null);
      startTimer(paper.timeLimitMin);
      renderQuestion();
    } catch (e) {
      if (err) err.textContent = 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ';
      if (btn) btn.disabled = false;
    }
  }

  // ---------- จับเวลา: หมดเวลาแล้วส่งเท่าที่ทำได้ ----------
  function startTimer(limitMin) {
    stopTimer();
    if (!limitMin || limitMin <= 0) { $('aq-time').hidden = true; return; }
    $('aq-time').hidden = false;
    deadline = Date.now() + limitMin * 60000;
    const tick = () => {
      const left = Math.max(0, deadline - Date.now());
      // ปัดขึ้น: เหลือ 0.4 วินาทียังโชว์ 0:01 ไม่ใช่ 0:00 ค้างก่อนส่งจริง
      const secs = Math.ceil(left / 1000), m = Math.floor(secs / 60), s = secs % 60;
      $('aq-clock').textContent = m + ':' + String(s).padStart(2, '0');
      $('aq-time').classList.toggle('warn', left <= 60000);
      if (left <= 0) { stopTimer(); submit(true); }
    };
    tick();
    timerId = setInterval(tick, 1000);
  }
  function stopTimer() { if (timerId) clearInterval(timerId); timerId = null; }

  // ---------- คำถาม ----------
  function renderQuestion() {
    const item = paper.questions[current], total = paper.questions.length;
    setBar(((current + 1) / total) * 100);
    const last = current === total - 1;
    body(`
      <div class="aq-step">คำถามที่ ${current + 1} จาก ${total}</div>
      <p class="aq-q" id="aq-qtext">${esc(item.q)}</p>
      <div class="aq-opts" role="radiogroup" aria-labelledby="aq-qtext">
        ${item.options.map((o, i) => `<button type="button" class="aq-opt" role="radio" data-opt="${i}" aria-checked="${answers[current] === i}"
          tabindex="${(answers[current] === i || (answers[current] === null && i === 0)) ? 0 : -1}">
          <span class="aq-radio"></span><span class="aq-l">${LETTERS[i] || i + 1}</span><span>${esc(o)}</span></button>`).join('')}
      </div>
      <div class="aq-nav">
        <button type="button" class="aq-btn" data-act="prev" ${current === 0 ? 'style="visibility:hidden"' : ''}>← ก่อนหน้า</button>
        <button type="button" class="aq-btn primary" data-act="next" ${answers[current] === null ? 'disabled' : ''}>${last ? 'ส่งคำตอบ' : 'ถัดไป →'}</button>
      </div>`);
  }
  function choose(i, keepFocus) {
    answers[current] = i;
    card.querySelectorAll('.aq-opt').forEach(b => {
      const on = +b.dataset.opt === i;
      b.setAttribute('aria-checked', on);
      b.tabIndex = on ? 0 : -1;
      if (on && keepFocus) b.focus({ preventScroll: true });
    });
    const next = card.querySelector('[data-act="next"]');
    if (next) next.disabled = false;
  }
  function next() {
    if (!paper || answers[current] === null) return;
    if (current < paper.questions.length - 1) { current++; renderQuestion(); focusOption(); }
    else submit(false);
  }
  function prev() { if (paper && current > 0) { current--; renderQuestion(); focusOption(); } }
  function focusOption() { const b = card.querySelector('.aq-opt[tabindex="0"]'); if (b) b.focus({ preventScroll: true }); }

  // ---------- ส่งคำตอบ ----------
  async function submit(auto) {
    if (submitting || !paper) return;
    submitting = true;
    stopTimer();
    const btn = card.querySelector('[data-act="next"]');
    if (btn) { btn.disabled = true; btn.textContent = 'กำลังส่ง…'; }
    try {
      const session = await getSession();
      const res = await fetch('/api/knowledge-quiz/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: 'Bearer ' + session.access_token } : {}) },
        body: JSON.stringify({ paperId: paper.paperId, answers })
      });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) {
        paper = null;
        body(`<div class="aq-center"><p class="aq-q" style="font-size:18px">ส่งคำตอบไม่สำเร็จ</p>
          <p class="aq-note">${esc(b.error || 'ลองเริ่มทำใหม่อีกครั้ง')}</p>
          <div class="aq-actions"><button type="button" class="aq-btn" data-act="close">ปิด</button>
          <button type="button" class="aq-btn primary" data-act="retry" data-autofocus>เริ่มใหม่</button></div></div>`);
        focusFirst();
        return;
      }
      paper = null;
      showResult(b, auto);
    } catch (e) {
      // เน็ตหลุด: ยังเก็บคำตอบไว้ให้กดส่งซ้ำได้
      if (btn) { btn.disabled = false; btn.textContent = 'ส่งคำตอบอีกครั้ง'; }
      const nav = card.querySelector('.aq-nav');
      if (nav && !$('aq-err')) nav.insertAdjacentHTML('beforebegin', '<div class="aq-err" id="aq-err">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ ลองกดส่งอีกครั้ง</div>');
    } finally {
      submitting = false;
    }
  }

  // ---------- ผลสอบ ----------
  function showResult(r, auto) {
    lastResult = r;
    $('aq-time').hidden = true;
    setBar(100);
    // เส้นทางผู้เยี่ยมชม (Visitor.html): จำว่าทำแบบทดสอบก่อนชมแล้ว / ผ่านแบบทดสอบหลังชมแล้ว
    // เขียนทีเดียวรวมกัน — ถ้าเรียกแยกพร้อมกัน ตัวหลังจะเขียนทับตัวแรกหาย
    const tasks = [];
    if (r.passed) tasks.push('knowledgeCheckPassed');
    if (phase === 'pre') tasks.push('preTestDone');
    if (phase === 'post' && r.passed) tasks.push('postTestPassed');
    if (tasks.length) markTask(tasks);
    if (r.certEligible) saveCertUrl();
    try {
      window.top.postMessage({ type: 'aec_quiz_result', phase, passed: !!r.passed, certEligible: !!r.certEligible }, location.origin);
    } catch (e) { /* ไม่ได้อยู่ในหน้าแม่ที่ฟังอยู่ ก็ไม่เป็นไร */ }
    const retryOk = !(r.maxAttempts > 0 && r.attemptsUsed >= r.maxAttempts);
    const actions = `<div class="aq-actions">
      ${retryOk ? '<button type="button" class="aq-btn" data-act="retry">ทำอีกครั้ง</button>' : ''}
      <button type="button" class="aq-btn primary" data-act="close" data-autofocus>กลับไปเดินชมต่อ</button></div>
      <p class="aq-note" style="margin-top:14px">ดูประวัติทั้งหมดได้ที่ <button type="button" class="aq-link" data-act="page">หน้าแบบทดสอบ</button></p>`;

    if (!r.showResult) {
      body(`<div class="aq-center"><p class="aq-q" style="font-size:18px">ส่งคำตอบแล้ว</p>
        <p class="aq-note">ระบบบันทึกคำตอบเรียบร้อย ผู้ดูแลระบบตั้งค่าไม่ให้แสดงผลสอบ</p>${actions}</div>`);
      focusFirst();
      return;
    }
    const notes = [];
    if (auto || r.timedOut) notes.push('หมดเวลา ระบบส่งคำตอบเท่าที่ทำไว้ให้อัตโนมัติ');
    notes.push(r.passed ? 'คุณมีความรู้พื้นฐานด้านความปลอดภัยเพียงพอสำหรับการเข้าเยี่ยมชมโรงงาน'
      : 'แนะนำให้ทบทวนข้อมูลความปลอดภัยเพิ่มเติม หรือสอบถามเจ้าหน้าที่หน้างาน');
    if (r.maxAttempts > 0) notes.push(`ทำไปแล้ว ${r.attemptsUsed}/${r.maxAttempts} ครั้ง`);
    const topics = [...new Set((r.detail || []).map(d => d.topic).filter(Boolean))];

    let cert = '';
    if (r.certEligible) cert = `<div class="aq-item" style="margin-top:14px;align-items:center;justify-content:space-between">
        <span><b>คุณได้รับใบประกาศนียบัตรแล้ว</b></span><button type="button" class="aq-btn primary" data-act="cert">เปิดใบประกาศ</button></div>`;
    else if (r.certBlockedByTour) cert = `<p class="aq-note" style="margin-top:14px">อีกนิดเดียวก็ได้ใบประกาศ ต้องเข้าชม Virtual Tour ให้ครบก่อน</p>`;

    body(`
      <div class="aq-score">
        <div class="aq-ring${r.passed ? '' : ' bad'}"><b>${r.showScore ? `${r.score}/${r.total}` : (r.passed ? 'ผ่าน' : 'ไม่ผ่าน')}</b><span>คะแนน</span></div>
        <div><span class="aq-badge${r.passed ? '' : ' bad'}">${r.passed ? 'ผ่านเกณฑ์' : 'ไม่ผ่านเกณฑ์'}</span>
          <p class="aq-note" style="margin:8px 0 0">${notes.map(esc).join(' · ')}</p></div>
      </div>
      <div class="aq-list">${(r.detail || []).map(d => `<div class="aq-item${d.correct ? '' : ' wrong'}"><i>${d.correct ? '✓' : '✕'}</i><span>${esc(d.q)}</span></div>`).join('')}</div>
      ${cert}${actions}`);
    focusFirst();
    if (r.certEligible && r.autoDownloadCert) setTimeout(openCert, 800);

    if (r.saveResult) saveHistory({
      name: displayName || (user && user.email) || 'ไม่ระบุชื่อ',
      date: new Date().toISOString(),
      score: r.score, total: r.total, percent: r.percent, passed: r.passed,
      mainTopic: r.topic || (settings && settings.topic) || DEFAULT_TOPIC,
      topics
    }, r.attemptsUsed);
  }

  // ประวัติ + เช็กลิสต์ เก็บใน user_metadata เหมือนหน้า PublicKnowledge.html (รูปแบบข้อมูลเดียวกัน)
  async function saveHistory(record, attemptsUsed) {
    const c = sb();
    if (!c) return;
    try {
      const session = await getSession();
      if (!session) return;
      const old = (session.user.user_metadata && session.user.user_metadata.quizHistory) || [];
      const patch = { quizHistory: [record, ...old].slice(0, 10) };
      if (Number.isFinite(attemptsUsed)) patch.quizAttempts = attemptsUsed;
      await c.auth.updateUser({ data: patch });
    } catch (e) { console.warn('[QUIZ] บันทึกประวัติไม่สำเร็จ:', e); }
  }
  async function markTask(taskIds) {
    const c = sb();
    if (!c) return;
    const ids = [].concat(taskIds);
    try {
      const session = await getSession();
      if (!session) return;
      const cur = session.user.user_metadata?.onboardingTasks || {};
      if (ids.every(id => cur[id])) return;
      const next = { ...cur };
      ids.forEach(id => { next[id] = true; });
      await c.auth.updateUser({ data: { onboardingTasks: next } });
    } catch (e) { /* ไม่ใช่ฟีเจอร์หลัก */ }
  }
  // เก็บลิงก์ใบประกาศไว้ในบัญชี — หน้า Visitor.html เปิดซ้ำ/ดาวน์โหลดใหม่ได้ภายหลัง
  async function saveCertUrl() {
    const c = sb();
    const url = certUrl();
    if (!c || !url) return;
    try {
      const session = await getSession();
      if (session) await c.auth.updateUser({ data: { certUrl: url } });
    } catch (e) { /* ไม่ใช่ฟีเจอร์หลัก */ }
  }
  function openCert() {
    const url = certUrl();
    if (url) window.open(url, '_blank');
  }
  function certUrl() {
    const r = lastResult;
    if (!r || !r.certEligible) return '';
    // สร้างครั้งเดียวต่อผลสอบ — ลิงก์ที่เปิดกับที่เก็บไว้ต้องเป็นเลขที่ใบเดียวกัน
    if (!r.certLink) r.certLink = 'Certificate.html'
      + '?name=' + encodeURIComponent(displayName || (user && user.email) || 'ผู้เข้ารับการอบรม')
      + '&course=' + encodeURIComponent(r.certTemplate || r.topic || DEFAULT_TOPIC)
      + '&signer=' + encodeURIComponent(r.certSigner || 'Super Administrator')
      + '&score=' + encodeURIComponent(r.percent + '%')
      + '&date=' + encodeURIComponent(new Date().toISOString())
      + '&id=' + encodeURIComponent('KC-' + Date.now().toString(36).toUpperCase());
    return r.certLink;
  }

  // ---------- การกด ----------
  function onClick(e) {
    const opt = e.target.closest('.aq-opt');
    if (opt) { choose(+opt.dataset.opt, false); return; }
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'close') closeQuiz(false);
    else if (act === 'start') start();
    else if (act === 'next') next();
    else if (act === 'prev') prev();
    else if (act === 'retry') { paper = null; body('<div class="aq-center aq-note">กำลังโหลด…</div>'); loadIntro(); }
    else if (act === 'cert') openCert();
    else if (act === 'page') { closeQuiz(true); goPage(); }
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeQuiz(false); return; }
    // ลูกศรเลือกตัวเลือก (แบบ radio group)
    const opt = e.target.closest && e.target.closest('.aq-opt');
    if (opt && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) {
      e.preventDefault();
      const n = card.querySelectorAll('.aq-opt').length, d = /Down|Right/.test(e.key) ? 1 : -1;
      choose((+opt.dataset.opt + d + n) % n, true);
      return;
    }
    if (e.key === 'Enter' && opt) { e.preventDefault(); choose(+opt.dataset.opt, true); next(); return; }
    if (e.key === 'Enter' && e.target.id === 'aq-name') { e.preventDefault(); start(); return; }
    // วนโฟกัสอยู่ในกล่อง (Tab ไม่หลุดไปที่ปุ่มของโลก 3D ข้างหลัง)
    if (e.key === 'Tab') {
      const f = [...card.querySelectorAll('button:not([disabled]), input')].filter(el => !el.closest('[hidden]') && el.tabIndex !== -1 && el.style.visibility !== 'hidden');
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  // ปุ่มที่กดใน popup ต้องไม่ไหลไปถึงตัวควบคุมของโลก 3D (app.js ฟังที่ window)
  ['keydown', 'keyup'].forEach(t => window.addEventListener(t, e => {
    if (!open) return;
    if (root && root.contains(e.target)) { if (t === 'keydown') onKey(e); }
    else if (t === 'keydown' && e.key === 'Escape') { e.preventDefault(); closeQuiz(false); }
    else if (t === 'keydown' && e.key === 'Tab') { e.preventDefault(); focusFirst(); }
    if (t === 'keydown') e.stopImmediatePropagation();   // keyup ปล่อยผ่าน ปุ่มเดินจะได้ไม่ค้าง
  }, true));

  window.AecQuiz = {
    open: openQuiz,
    close: () => closeQuiz(true),
    isOpen: () => open
  };
})();
