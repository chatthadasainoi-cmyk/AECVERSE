/* ============================================================
   AEC VERSE — โหมด VR (WebXR)
   สวมแว่นแล้วเดินสำรวจโรงงานได้จริง ใช้ WebXR Device API ที่ Three.js r128
   รองรับอยู่แล้ว จึงไม่ต้องเปลี่ยนเอนจิ้นหรือ export ใหม่

   สามอย่างที่ต้องมีตามหลักการ VR บนเว็บ:
     1. ทางเข้าโหมด VR              -> ตรวจเจอแว่นแล้วปุ่ม "เริ่มสำรวจ" พาเข้า VR เลย ไม่มีปุ่มแยก
     2. เรนเดอร์สองตา (stereoscopic) -> renderer.xr.enabled + setAnimationLoop
     3. คอนโทรลเลอร์                 -> ดันจอยข้างไหนก็เดิน จอยขวาโยกข้างหันตัว
        ไก (นิ้วชี้) = ดูข้อมูลอย่างเดียว · ปุ่มบีบ (นิ้วกลาง) = วาร์ปอย่างเดียว
        มือเปล่า/แว่นใส่มือถือ -> จีบหรือแตะค้างเดินหน้า สั้นๆ เหมือนไก · จอยบลูทูธใช้ได้ด้วย

   ทำเป็นไฟล์แยกและไม่แตะโค้ดเดิมเลยนอกจากบรรทัดเดียวในลูปวาดภาพ
   ถ้าไฟล์นี้โหลดไม่สำเร็จหรือเครื่องไม่รองรับ VR ทุกอย่างยังทำงานเหมือนเดิมทุกประการ

   ต้องเปิดผ่าน HTTPS เท่านั้น (WebXR บังคับ) ซึ่ง Railway ให้อยู่แล้ว
   ============================================================ */
window.AecVR = (function () {

  let dolly = null;          // "แท่นยืน" ของผู้เล่นในโลก VR — ขยับอันนี้ = ผู้เล่นเคลื่อนที่
  let session = null;
  let controllers = [];
  let marker = null;         // วงกลมบอกจุดที่จะวาร์ปไป
  let aimHit = null;         // จุดที่ลำแสงชนอยู่ตอนนี้
  let aimMesh = null;        // ชิ้นส่วนที่ลำแสงชน — ใช้ตอนจิ้มดูข้อมูล
  let ready = false;

  const SPEED = 5;           // หน่วยต่อวินาที ตอนดันอนาล็อกสุด (จอปกติ 7.2 ในแว่นช้ากว่านิดเพื่อไม่ให้เวียนหัว)
  const WARP_MAX = 40;       // วาร์ปได้ไกลสุดกี่เมตร
  const GAZE_HOLD_MS = 350;  // แว่นใส่มือถือ: แตะค้างเกินนี้ = เดินหน้า
  let turnLatch = false;     // โยกอนาล็อกขวาหนึ่งครั้ง = หันหนึ่งครั้ง
  let padLatch = false, menuLatch = false;
  const DEADZONE = 0.15;     // ปัดค่าอนาล็อกที่สั่นเองรอบๆ ศูนย์ทิ้ง

  const _fwd = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _rayOrigin = new THREE.Vector3();
  const _rayDir = new THREE.Vector3();
  const _head = new THREE.Vector3();       // หัวผู้ใช้ในโลก (อัปเดตทุกเฟรม)
  const _mat = new THREE.Matrix4();

  function say(text, color) {
    if (typeof mpAppendChat === 'function') mpAppendChat({ name: '🥽 VR', color: color || '#a855f7', text });
  }

  // ---------- ปุ่มเข้า VR ----------
  function injectStyle() {
    if (document.getElementById('aec-vr-style')) return;
    const s = document.createElement('style');
    s.id = 'aec-vr-style';
    s.textContent = `
      #vr-enter{position:absolute;top:14px;right:14px;z-index:70;display:none;align-items:center;gap:7px;
        padding:9px 14px;border-radius:10px;cursor:pointer;font-family:inherit;font-size:12px;font-weight:800;
        background:#1F63BE;color:#fff;border:none;box-shadow:0 4px 14px rgba(20,26,34,.22);}
      #vr-enter:hover{background:#174E99;}
      #vr-enter.on{display:inline-flex;}
      #vr-enter.busy{opacity:.6;cursor:default;}
      #vr-hint{position:absolute;top:56px;right:14px;z-index:70;display:none;max-width:250px;
        padding:9px 12px;border-radius:9px;background:rgba(4,7,12,.9);border:1px solid var(--border,#1c2531);
        color:var(--text-1,#9aa7b8);font-size:10.5px;line-height:1.65;}
      #vr-hint.on{display:block;}
      #lobby-flat{display:none;margin-top:10px;min-height:40px;padding:0 10px;border:0;background:none;cursor:pointer;
        font-family:inherit;font-size:12.5px;font-weight:600;color:#7DB2FB;text-decoration:underline;text-underline-offset:3px;}
      #lobby-flat.on{display:block;}
      html.aec-light #lobby-flat{color:#174E99;}
      #lobby-home{display:inline-flex;align-items:center;min-height:44px;margin-top:8px;padding:0 12px;font-size:13.5px;font-weight:600;color:#7DB2FB;text-underline-offset:3px;}
      html.aec-light #lobby-home{color:#174E99;}
      #vr-gate{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(6,9,14,.6);}
      #vr-gate[hidden]{display:none;}
      #vr-gate .vg-card{width:min(420px,100%);padding:26px 24px 20px;border-radius:12px;background:#141A23;border:1px solid #2A3442;color:#EEF2F7;font-family:inherit;}
      #vr-gate h2{margin:0 0 10px;font-size:20px;line-height:1.4;}
      #vr-gate p{margin:0 0 10px;font-size:15px;line-height:1.7;color:#C3CCD8;}
      #vr-gate small{display:block;margin:0 0 14px;font-size:12px;line-height:1.5;color:#8E9AAA;overflow-wrap:anywhere;}
      #vr-gate button{display:block;width:100%;min-height:48px;margin-top:10px;border-radius:9px;border:1px solid #3A4656;background:none;color:inherit;font:600 15px/1.3 inherit;font-family:inherit;cursor:pointer;}
      #vr-gate button.go{background:#2F74D0;border-color:#2F74D0;color:#fff;}
      #vr-gate [hidden]{display:none;}
      html.aec-light #vr-gate .vg-card{background:#fff;border-color:#D9DEE5;color:#1B1F24;}
      html.aec-light #vr-gate p{color:#4A5563;}
      html.aec-light #vr-gate small{color:#6B7280;}
      html.aec-light #vr-gate button{border-color:#C9D0D9;}
      html.aec-light #vr-gate button.go{background:#1F63BE;border-color:#1F63BE;}
      #vr-report{margin-top:6px;font-size:11.5px;line-height:1.6;opacity:.85;overflow-wrap:anywhere;}
    `;
    document.head.appendChild(s);
  }

  function mountButton() {
    injectStyle();
    const host = document.getElementById('canvas-container');
    if (!host || document.getElementById('vr-enter')) return;
    const btn = document.createElement('button');
    btn.id = 'vr-enter';
    btn.type = 'button';
    btn.innerHTML = '<span>เข้าโหมด VR</span>';
    host.appendChild(btn);
    const hint = document.createElement('div');
    hint.id = 'vr-hint';
    hint.textContent = 'กำลังแสดงในแว่น VR วิธีบังคับขึ้นเป็นป้ายอยู่ตรงหน้าในแว่น';
    host.appendChild(hint);
    btn.addEventListener('click', toggle);

    // เจอแว่น -> ปุ่ม "เริ่มสำรวจ" เข้า VR ให้เลย เหลือลิงก์เล็กไว้เผื่ออยากดูบนจอธรรมดา
    // (เบราว์เซอร์บังคับให้ต้องกดหนึ่งครั้งก่อนเข้า VR เสมอ เข้าเองตอนเปิดหน้าไม่ได้)
    const foot = document.getElementById('lobby-status');
    if (foot) {
      const flat = document.createElement('button');
      flat.id = 'lobby-flat';
      flat.type = 'button';
      flat.textContent = 'เข้าแบบจอธรรมดา';
      foot.insertAdjacentElement('afterend', flat);
      flat.addEventListener('click', () => {
        if (!document.getElementById('lobby-start')?.disabled) startWorld({ flat: true });
      });
    }

    // ปุ่มมุมขวาเหลือไว้เฉพาะ Digital Twin ซึ่งไม่มีหน้าเริ่มให้กด
    // ปุ่มโผล่เฉพาะเครื่องที่เข้าโหมด VR ได้จริงเท่านั้น
    // บนคอมทั่วไปที่ไม่มีแว่น ปุ่มนี้ไม่มีประโยชน์อะไรเลย มีแต่เกะกะมุมจอ
    //
    // ที่เคยเจอว่าใส่แว่นแล้วไม่มีปุ่ม สาเหตุจริงคือหน้าเว็บถูกฝังใน iframe ที่ไม่ได้
    // ให้สิทธิ์ xr-spatial-tracking เบราว์เซอร์เลยตอบว่าไม่รองรับทั้งที่แว่นรองรับ
    // แก้ที่ต้นเหตุไปแล้ว (ให้สิทธิ์ครบทั้งสี่หน้า) จึงไม่ต้องโชว์ปุ่มค้างไว้อีก
    refreshSupport();

    // แว่นอาจถูกเสียบทีหลัง หรือสิทธิ์เพิ่งถูกให้ — เช็คซ้ำเมื่อกลับมาที่แท็บนี้
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSupport(); });
    if (navigator.xr && navigator.xr.addEventListener) {
        try { navigator.xr.addEventListener('devicechange', refreshSupport); } catch (e) { /* บางเบราว์เซอร์ไม่มี */ }
    }
  }

  // แว่นที่เปิดเบราว์เซอร์ในตัว (ไม่ได้ต่อคอม) แรงพอๆ กับมือถือ ต้องใช้โมเดลฉบับเบาตั้งแต่โหลด
  const isStandalone = () => !!window.AEC_HEADSET;      // headset.js

  // มือถือ Android ตอบว่า "รองรับ VR" ด้วย (แบบสอดในกล่องกระดาษ) ถ้าเชื่อตามนั้นคนใช้มือถือจะถูกพาเข้า VR หมด
  // จึงนับเฉพาะเบราว์เซอร์ในแว่น กับคอมที่ต่อแว่นอยู่ — อยากใช้มือถือใส่แว่นให้เปิดด้วย ?vr=1
  function isHeadsetDevice() {
    let q = location.search;
    try { q += window.top.location.search; } catch (e) { /* ฝังข้ามโดเมน */ }
    if (/[?&]vr=1/.test(q)) return true;
    const ua = navigator.userAgent;
    if (isStandalone()) return true;
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return false;
    return !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);   // มือถือที่เปิด "เว็บไซต์เดสก์ท็อป"
  }

  // ตรวจว่าเครื่องนี้เข้า VR ได้ไหม แล้วปรับข้อความบนปุ่มให้ตรงความจริง
  let vrSupported = null;      // null = ยังไม่รู้ผล
  function refreshSupport() {
    const btn = document.getElementById('vr-enter');
    const show = yes => {
      vrSupported = !!yes;
      // ไม่รองรับ = ไม่ต้องมีปุ่ม
      if (btn) btn.classList.toggle('on', vrSupported && typeof VIEWER_MODE !== 'undefined' && VIEWER_MODE);
      document.getElementById('lobby-flat')?.classList.toggle('on', vrSupported && !isStandalone());
      return vrSupported;
    };
    if (!navigator.xr || !navigator.xr.isSessionSupported || !isHeadsetDevice()) return Promise.resolve(show(false));
    return navigator.xr.isSessionSupported('immersive-vr').then(show).catch(() => show(false));
  }


  // ---------- แท่นยืนของผู้เล่น ----------
  // ในโหมด VR ตำแหน่งกล้องถูกแว่นกำหนดเอง เราแตะ camera.position ตรงๆ ไม่ได้
  // วิธีมาตรฐานคือเอากล้องไปไว้ในกลุ่ม แล้วขยับกลุ่มแทน
  // ตอนอยู่โหมดปกติ กลุ่มนี้อยู่ที่จุดกำเนิดและไม่หมุน กล้องจึงทำงานเหมือนเดิมทุกอย่าง
  function ensureDolly() {
    if (dolly) return dolly;
    dolly = new THREE.Group();
    dolly.name = 'vr-dolly';
    scene.add(dolly);
    dolly.add(camera);
    return dolly;
  }

  function makeMarker() {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.38, 32),
      new THREE.MeshBasicMaterial({ color: 0xF59E0B, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);
    g.visible = false;
    scene.add(g);
    return g;
  }

  // ---------- ป้ายข้อมูลที่ข้อมือ ----------
  // ใน VR ไม่มีเมาส์และไม่มีแผงข้อมูลบนจอให้ดู (แผงเดิมเป็น HTML อยู่นอกฉาก 3D
  // ซึ่งในโหมด VR มองไม่เห็นเลย) จึงต้องวาดข้อมูลเป็นวัตถุในฉากแล้วติดไว้กับคอนโทรลเลอร์
  // เหมือนดูนาฬิกาข้อมือ — ยกมือขึ้นดูได้ทุกเมื่อ ไม่ต้องหันไปหาจอ
  // ผืนผ้าใบใหญ่ ตัวหนังสือจึงคมและใส่ข้อมูลได้ครบทั้งชุด
  // ของเดิม 512x320 เล็กเกินจนต้องตัดคำอธิบายทิ้งด้วย "…" และโชว์ขั้นตอนได้ข้อเดียว
  const PANEL_W = 1024, PANEL_H = 768;
  let panel = null, panelCtx = null, panelTex = null;

  function makeWristPanel() {
    const cv = document.createElement('canvas');
    cv.width = PANEL_W; cv.height = PANEL_H;
    panelCtx = cv.getContext('2d');
    panelTex = new THREE.CanvasTexture(cv);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.255),
      new THREE.MeshBasicMaterial({
        map: panelTex, transparent: true, side: THREE.DoubleSide,
        // depthTest ปิด = วาดทับทุกอย่าง ไม่ถูกท่อบัง
        // depthWrite ต้องปิดตามด้วย ไม่งั้นป้ายจะเขียนค่าความลึกของตัวเอง (ซึ่งใกล้ตามาก)
        // ลงบัฟเฟอร์ แล้วไปบังของที่วาดทีหลังจนฉากหายเป็นแถบ
        depthTest: false, depthWrite: false
      })
    );
    mesh.renderOrder = 999;      // ให้อยู่หน้าสุดเสมอ
    mesh.visible = false;
    return mesh;
  }

  // ตัดข้อความไทยขึ้นบรรทัดใหม่ — วัดความกว้างจริงทีละตัว
  // ภาษาไทยไม่มีช่องว่างระหว่างคำ ตัดตามช่องว่างอย่างเดียวจะได้บรรทัดยาวล้นขอบ
  function wrapText(ctx, text, maxW, maxLines) {
    const out = [];
    let line = '';
    for (const ch of String(text || '')) {
      if (ch === '\n') { out.push(line); line = ''; if (out.length >= maxLines) break; continue; }
      const next = line + ch;
      if (ctx.measureText(next).width > maxW && line) {
        out.push(line);
        line = ch;
        if (out.length >= maxLines) break;
      } else line = next;
    }
    if (line && out.length < maxLines) out.push(line);
    if (out.length === maxLines && line) out[maxLines - 1] = out[maxLines - 1].slice(0, -1) + '…';
    return out;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // วาดข้อมูลลงป้าย — ต้องได้ครบทั้งชุด ไม่ใช่ตัดทิ้งด้วย "…"
  // วิธี: ลองย่อขนาดตัวหนังสือลงทีละขั้น จนกว่าทุกอย่างจะลงพอดีในกรอบ
  // ข้อมูลสั้นก็ได้ตัวใหญ่อ่านสบาย ข้อมูลยาวก็ยังได้อ่านครบ ไม่หายไปไหน
  const PAD = 46;                       // ขอบใน
  const SCALES = [1, 0.9, 0.8, 0.72, 0.64, 0.56, 0.5, 0.45, 0.4];

  // จัดหน้าเป็นรายการบรรทัดพร้อมสไตล์ คืน null ถ้าเกินกรอบ (จะได้ลองย่อลงอีกขั้น)
  function layoutPanel(c, info, k) {
    const maxW = PANEL_W - PAD * 2;
    const lines = [];
    let y = PAD;

    const put = (text, font, color, lh, gapBefore, indent) => {
      c.font = font;
      const rows = wrapText(c, text, maxW - (indent || 0), 999);
      y += gapBefore || 0;
      for (const r of rows) {
        lines.push({ text: r, font, color, x: PAD + (indent || 0), y });
        y += lh;
      }
    };

    put(info.title || 'ชิ้นส่วน', 'bold ' + Math.round(44 * k) + 'px "Sora", system-ui, sans-serif',
        '#eef2f7', Math.round(54 * k), 0, 22);

    const divider = { rule: true, y: y + Math.round(10 * k) };
    lines.push(divider);
    y += Math.round(26 * k);

    put(info.desc || 'ยังไม่มีข้อมูลความปลอดภัยของชิ้นนี้',
        Math.round(30 * k) + 'px system-ui, sans-serif', '#b8c4d4', Math.round(40 * k), 0, 22);

    const steps = Array.isArray(info.steps) ? info.steps.filter(Boolean) : [];
    if (steps.length) {
      put('ขั้นตอนการทำงาน', 'bold ' + Math.round(26 * k) + 'px system-ui, sans-serif',
          '#8fb8ff', Math.round(38 * k), Math.round(26 * k), 22);
      steps.forEach((st, i) => {
        put((i + 1) + '. ' + st, Math.round(27 * k) + 'px system-ui, sans-serif',
            '#dbe4f0', Math.round(36 * k), Math.round(6 * k), 34);
      });
    }

    return y <= PANEL_H - PAD ? lines : null;
  }

  function drawWristPanel(info) {
    if (!panelCtx) return;
    const c = panelCtx;
    c.clearRect(0, 0, PANEL_W, PANEL_H);

    c.fillStyle = 'rgba(10,15,23,0.97)';
    roundRect(c, 6, 6, PANEL_W - 12, PANEL_H - 12, 26);
    c.fill();
    c.strokeStyle = info.accent || '#3b82f6';
    c.lineWidth = 5;
    c.stroke();

    // แถบสีบอกระดับความสำคัญ อ่านได้จากหางตาโดยไม่ต้องอ่านตัวหนังสือ
    c.fillStyle = info.accent || '#3b82f6';
    roundRect(c, 6, 6, 16, PANEL_H - 12, 8);
    c.fill();

    c.textBaseline = 'top';
    let lines = null;
    for (const k of SCALES) {
      lines = layoutPanel(c, info, k);
      if (lines) break;
    }
    // ยาวเกินจริงๆ แม้ย่อสุดแล้ว — ใช้ขนาดเล็กสุดแล้ววาดเท่าที่กรอบรับไหว
    if (!lines) lines = layoutPanel(c, info, SCALES[SCALES.length - 1]) || [];

    for (const l of lines) {
      if (l.rule) {
        c.fillStyle = 'rgba(148,163,184,0.28)';
        c.fillRect(PAD + 22, l.y, PANEL_W - PAD * 2 - 22, 2);
        continue;
      }
      if (l.y > PANEL_H - PAD) break;
      c.font = l.font;
      c.fillStyle = l.color;
      c.fillText(l.text, l.x, l.y);
    }
    panelTex.needsUpdate = true;
  }

  // สีขอบตามระดับความสำคัญที่ตั้งไว้ในข้อมูลชิ้นส่วน (colorClass เดียวกับแผงบนจอ)
  const ACCENT = { 'tag-red': '#ef4444', 'tag-yellow': '#f59e0b', 'tag-green': '#22c55e', 'tag-blue': '#3b82f6' };

  // จิ้มชิ้นส่วนแล้วขึ้นข้อมูล — ใช้ข้อมูลชุดเดียวกับการคลิกบนจอทุกประการ
  function showPartInfo(mesh, controller) {
    if (!mesh) return;
    // สร้างป้ายเมื่อต้องใช้ ไม่ผูกกับการเข้าโหมด VR
    // จะได้เรียกทดสอบจากคอนโซลบนจอปกติได้ด้วยโดยไม่ต้องมีแว่น
    if (!panel) panel = makeWristPanel();

    let data = null, key = 'default';
    try {
      key = typeof resolveDatabaseKey === 'function' ? resolveDatabaseKey(mesh, mesh.name) : 'default';
      data = (typeof workflowDatabase !== 'undefined') ? (workflowDatabase[key] || workflowDatabase.default) : null;
    } catch (e) { /* ไม่มีข้อมูลก็ยังโชว์ชื่อชิ้นได้ */ }

    const title = (data && data.name) || mesh.name || 'ชิ้นส่วน';

    // วาดป้าย VR ก่อนเสมอ แล้วค่อยไปยุ่งกับแผงบนจอ
    // ถ้าแผงบนจอพังขึ้นมา (มันเป็นโค้ดคนละส่วน แตะ DOM หลายจุด) ป้ายในแว่นต้อง
    // เปลี่ยนตามไปแล้ว ไม่งั้นจะกลายเป็น "จิ้มได้ครั้งเดียว" — ป้ายค้างข้อมูลชิ้นแรกตลอด
    drawWristPanel({
      title,
      desc: data && data.desc,
      steps: data && Array.isArray(data.steps) ? data.steps : [],
      accent: ACCENT[(data && data.colorClass) || 'tag-blue']
    });

    // ติดป้ายไว้กับมือที่จิ้ม — ยกขึ้นมาดูเหมือนดูนาฬิกา
    // วางไว้ "เหนือและเยื้องมาทางตัว" ไม่ใช่ปลายลำแสง ป้ายจะได้ไม่บังเป้าที่กำลังเล็ง
    const host = controller || controllers[0];
    helpUntil = 0;
    if (host && panel) {
      const inHand = host.visible;       // จอยบลูทูธไม่มีมือในแว่น -> ลอยป้ายไว้ตรงหน้าในฉาก
      if (panel.parent !== (inHand ? host : scene)) (inHand ? host : scene).add(panel);
      panel.scale.setScalar(1);
      if (!inHand) {
        panel.position.set(_head.x + _fwd.x, _head.y - 0.05, _head.z + _fwd.z);
        panel.rotation.set(0, Math.atan2(-_fwd.x, -_fwd.z), 0);
        panel.scale.setScalar(2);
      } else if (host.userData.gaze) {          // แว่นใส่มือถือไม่มีคอนโทรลเลอร์ -> ลอยป้ายไว้ตรงหน้า
        panel.position.set(0, -0.05, -0.8);
        panel.rotation.set(0, 0, 0);
      } else {
        panel.position.set(0, 0.17, 0.03);
        panel.rotation.set(-Math.PI / 3, 0, 0);
      }
      panel.visible = true;
    }

    // เรียกตัวเลือกชิ้นส่วนของระบบเดิมด้วย เพื่อให้ไฮไลท์และป้ายบนจอตรงกัน
    // ส่ง force ไว้ เพราะการจิ้มซ้ำชิ้นเดิมใน VR ควรเป็นการ "ดูอีกที" ไม่ใช่ปิดป้ายทิ้ง
    try {
      if (typeof selectPart === 'function') selectPart(mesh, '🥽 จิ้มเลือกใน VR', { force: true });
    } catch (err) {
      console.warn('[VR] แผงข้อมูลบนจอทำงานไม่สำเร็จ แต่ป้ายในแว่นยังใช้ได้:', err);
    }

    if (session && window.AecVrScene) window.AecVrScene.highlight(mesh);
    say('ดูข้อมูล: ' + title);
  }

  function hideWristPanel() {
    helpUntil = 0;
    if (panel) panel.visible = false;
    if (window.AecVrScene) window.AecVrScene.highlight(null);
  }

  // ---------- วิธีบังคับ ----------
  // คำแนะนำเดิมส่งเข้าแชทซึ่งเป็น HTML คนใส่แว่นมองไม่เห็น จึงขึ้นเป็นป้ายลอยตรงหน้าตอนเริ่ม
  // แล้วบอกด้วยว่าเจอคอนโทรลเลอร์หรือยัง หายไปเมื่อเริ่มเดินหรือกดไก
  let helpUntil = 0, helpKey = '', frames = 0;   // เฟรมแรกๆ แว่นยังไม่บอกตำแหน่งหัวที่ถูกต้อง
  function describeInputs() {
    const src = Array.from((session && session.inputSources) || []);
    const TAP = 'ชี้พื้น: วาร์ปไปตรงนั้น · ชี้อุปกรณ์: ดูข้อมูล';
    if (src.some(hasStick)) return { key: 'pad' + src.length, desc: 'เจอคอนโทรลเลอร์แล้ว ' + src.length + ' ข้าง', steps: ['ดันจอยไปข้างหน้า: เดินไปทางที่หันหน้า', 'จอยขวาโยกซ้าย-ขวา: หันตัว', 'ปุ่มไก (นิ้วชี้): ชี้อุปกรณ์แล้วกด เพื่อดูข้อมูล', 'ปุ่มบีบ (นิ้วกลาง): ชี้พื้นแล้วกด เพื่อวาร์ปไปตรงนั้น', 'ปุ่ม A หรือ X: เปิดป้ายนี้อีกครั้ง'] };
    if (outsidePad()) return { key: 'bt', desc: 'เจอจอยบลูทูธแล้ว', steps: ['ดันจอยไปข้างหน้า: เดินไปทางที่หันหน้า', 'ปุ่ม A: มองอุปกรณ์แล้วกด เพื่อดูข้อมูล', 'ปุ่ม B: มองพื้นแล้วกด เพื่อวาร์ปไปตรงนั้น'] };
    if (!src.length) return { key: 'none', desc: 'ยังไม่พบคอนโทรลเลอร์ กดปุ่มใดก็ได้บนคอนโทรลเลอร์ให้ตื่น หรือยกมือขึ้นให้แว่นเห็น', steps: [] };
    if (src.some(isHand)) return { key: 'hand', desc: 'กำลังใช้มือเปล่า', steps: ['จีบนิ้วค้างไว้: เดินไปทางที่หันหน้า', 'จีบนิ้วสั้นๆ ' + TAP] };
    return { key: 'gaze', desc: 'บังคับด้วยปุ่มเดียว', steps: ['กดค้าง: เดินไปทางที่หันหน้า', 'กดสั้นๆ มองพื้น: วาร์ป · มองอุปกรณ์: ดูข้อมูล'] };
  }
  const _goal = new THREE.Vector3();
  function updateHelp(dt) {
    if (!helpUntil) return;
    if (performance.now() > helpUntil) { hideWristPanel(); return; }
    const d = describeInputs();
    if (d.key !== helpKey) {
      if (helpKey === 'none') helpUntil = performance.now() + 60000;   // เพิ่งเจอคอนโทรลเลอร์ ให้เวลาอ่าน
      helpKey = d.key;
      drawWristPanel({ title: 'วิธีบังคับใน VR', desc: d.desc, steps: d.steps });
    }
    if (frames <= 5) return;
    // ป้ายอยู่นิ่งให้อ่าน แต่ถ้าหันหรือเดินจนพ้นสายตา ให้ตามมาอยู่ตรงหน้า
    const dx = _goal.x - _head.x, dz = _goal.z - _head.z, far = Math.hypot(dx, dz);
    if (!panel.visible || far > 2.4 || far < 0.7 || (dx * _fwd.x + dz * _fwd.z) / far < 0.8 || Math.abs(_goal.y - _head.y + 0.1) > 0.5) {
      _goal.set(_head.x + _fwd.x * 1.5, _head.y - 0.1, _head.z + _fwd.z * 1.5);
    }
    if (!panel.visible) {
      if (panel.parent !== scene) scene.add(panel);
      panel.position.copy(_goal);
      panel.scale.setScalar(3);
      panel.visible = true;
    }
    panel.position.lerp(_goal, 1 - Math.exp(-6 * dt));
    panel.rotation.set(0, Math.atan2(_head.x - panel.position.x, _head.z - panel.position.z), 0);
  }
  function showHelp() { helpKey = ''; panel.visible = false; helpUntil = performance.now() + 90000; }

  // ---------- คอนโทรลเลอร์ ----------
  function setupControllers() {
    // three คืนคอนโทรลเลอร์ตัวเดิมทุกครั้ง ถ้าผูก event ซ้ำตอนเข้า VR รอบสอง
    // ปล่อยไกครั้งเดียวจะทำงานสองรอบ รอบหลังเป้าว่างแล้วจึงปิดป้ายที่เพิ่งเปิดทันที
    if (controllers.length) return;
    for (let i = 0; i < 2; i++) {
      const c = renderer.xr.getController(i);
      c.userData.index = i;
      // เส้นเล็งยิงออกจากหัวคอนโทรลเลอร์ ให้ผู้ใช้รู้ว่ากำลังชี้ไปทางไหน
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -6)]),
        new THREE.LineBasicMaterial({ color: 0x549CFC, transparent: true, opacity: 0.6 })
      );
      line.name = 'aim';
      c.add(line);
      // ด้ามจับเล็กๆ ให้เห็นว่ามืออยู่ตรงไหน (three ซ่อนให้เองเมื่อแว่นไม่เห็นคอนโทรลเลอร์)
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.12), new THREE.MeshBasicMaterial({ color: 0x1F63BE }));
      body.name = 'body';
      body.position.z = 0.05;
      body.raycast = () => {};
      c.add(body);
      c.addEventListener('connected', e => { c.userData.gaze = !!(e.data && e.data.targetRayMode === 'gaze'); });
      // คอนโทรลเลอร์แยกปุ่มกัน: ไก = ดูข้อมูล ปุ่มบีบ (grip) = วาร์ป เห็นวงส้มที่พื้นระหว่างบีบค้าง
      // มือเปล่า/แว่นปุ่มเดียวมีให้กดแค่อย่างเดียว ('tap') จึงยังดูจากสิ่งที่ชี้
      c.addEventListener('selectstart', e => {
        c.userData.gaze = !!(e.data && e.data.targetRayMode === 'gaze');
        c.userData.holdWalk = !hasStick(e.data);   // มือเปล่า/แว่นปุ่มเดียว ไม่มีอนาล็อก -> กดค้างเพื่อเดิน
        c.userData.aiming = c.userData.holdWalk ? 'tap' : 'info';   // ทับการบีบที่ค้างอยู่ = ยกเลิกวาร์ป
        c.userData.pressedAt = performance.now();
      });
      c.addEventListener('selectend', () => {
        // แว่นใส่มือถือ: แตะค้าง = เดินหน้า ปล่อยแล้วจบ ไม่นับเป็นการจิ้มดูข้อมูล
        const walked = isGazeWalking(c), act = c.userData.aiming === 'tap' ? tap : inspect;
        // เก็บเป้าไว้ก่อน แล้วล้างสถานะให้เรียบร้อยทันที
        // ถ้าปล่อยให้ล้างทีหลังแล้วโค้ดตรงกลางพลาดขึ้นมา สถานะจะค้าง
        // และการจิ้มครั้งต่อไปจะไม่ทำงาน — กลายเป็น "จิ้มได้ครั้งเดียว"
        c.userData.aiming = null;
        if (walked) { clearAim(); return; }
        // เล็งใหม่ตอนปล่อย: ผลที่เล็งไว้อาจเก่าไปเสี้ยววินาที หรือกดเร็วจนยังไม่ทันได้เล็ง
        guard('ไก', () => { setRay(c); act(c); });
        clearAim();
      });
      // มือที่กำคอนโทรลเลอร์มักเผลอบีบตอนกดไก -> ถ้ากดไกอยู่หรือกดไปแล้วระหว่างบีบ จะไม่วาร์ป
      c.addEventListener('squeezestart', () => { if (!c.userData.aiming) c.userData.aiming = 'warp'; });
      c.addEventListener('squeezeend', () => {
        if (c.userData.aiming !== 'warp') return;
        c.userData.aiming = null;
        guard('ปุ่มบีบ', () => { setRay(c); warpAlong(); });
        clearAim();
      });
      dolly.add(c);
      controllers.push(c);
    }
  }

  function clearAim() {
    if (marker) marker.visible = false;
    aimHit = null; aimMesh = null; nextCastAt = 0;
  }

  // ดูข้อมูลอย่างเดียว: ชี้พื้นหรือที่ว่าง = ปิดป้าย ไม่มีทางวาร์ป
  function inspect(c) {
    const hit = cast();
    if (isPart(hit)) showPartInfo(hit.mesh, c);
    else hideWristPanel();
  }
  function warpAlong() {
    const to = warpPoint(cast());
    if (to) warp(to);
  }
  // ปุ่มเดียวทำสองอย่าง (มือเปล่า): พื้น = วาร์ป อุปกรณ์ = ดูข้อมูล ที่ว่าง = ปิดป้าย
  function tap(c) {
    const hit = cast(), to = floorTarget(hit);
    if (to) warp(to);
    else if (hit && hit.mesh) showPartInfo(hit.mesh, c);
    else hideWristPanel();
  }
  function warp(to) {
    teleport(to.x, to.z, to.y);
    diag.warps++;
    if (helpUntil) helpUntil = Math.min(helpUntil, performance.now() + 4000);
  }

  // ---------- บันทึกอาการ ----------
  // แต่ละส่วนพังแยกกัน: ฉากเบาพังแล้วยังต้องเดินได้ และเก็บสาเหตุไว้บอกตอนถอดแว่น
  let diag = { warps: 0, moved: 0, err: '' };
  function guard(label, fn) {
    try { return fn(); } catch (err) {
      if (!diag.err) console.error('[VR] ' + label + ':', err);
      diag.err = diag.err || label + ': ' + (err && err.message || err);
    }
  }
  function noteInputs() {
    const src = Array.from(session.inputSources || []);
    if (src.length) diag.inputs = src.map(q => (q.handedness || '') + ' ' + ((q.profiles && q.profiles[0]) || q.targetRayMode) + ' ' + (q.gamepad ? q.gamepad.axes.length : 'ไม่มีจอย')).join(', ');
    else if (outsidePad()) diag.inputs = 'บลูทูธ ' + outsidePad().id;
  }
  // เดินหรือวาร์ปได้แล้วไม่ต้องบอกอะไร · ขยับไม่ได้เลย = ขึ้นบรรทัดเดียวที่หน้าเริ่มให้ถ่ายรูปส่งมาได้
  function reportTrouble() {
    let el = document.getElementById('vr-report');
    const secs = (performance.now() - diag.at) / 1000;
    const bad = secs > 5 && (diag.err || (!diag.warps && diag.moved < 0.5));
    if (!bad) { if (el) el.remove(); return; }
    const after = document.getElementById('lobby-flat');
    if (!after) return;
    if (!el) { el = document.createElement('div'); el.id = 'vr-report'; after.insertAdjacentElement('afterend', el); }
    el.textContent = (diag.warps || diag.moved >= 0.5 ? 'VR รอบล่าสุดมีบางส่วนขัดข้อง' : 'VR รอบล่าสุดยังขยับไม่ได้') + ' ถ่ายรูปบรรทัดนี้ส่งผู้ดูแล: ' + [diag.inputs || 'ไม่พบคอนโทรลเลอร์', Math.round(frames / secs) + ' ภาพ/วินาที', diag.err].filter(Boolean).join(' · ');
  }

  // ---------- การเคลื่อนที่ ----------
  // ท่าของหัวในเฟรมนี้: getCamera() อัปเดต camera ให้ตรงกับแว่น
  // camera.position = ตำแหน่งหัวเทียบกับแท่นยืน, camera.matrixWorld = ตำแหน่งจริงในโลก
  // (ห้ามเรียก getWorldDirection กับกล้อง VR ของ three r128 มันเขียนทับท่าของแว่นในเฟรมนั้น)
  function readHead() {
    renderer.xr.getCamera(camera);
    const e = camera.matrixWorld.elements;
    _head.set(e[12], e[13], e[14]);
    _fwd.set(-e[8], 0, -e[10]);
    if (_fwd.lengthSq() < 1e-6) return false;   // ก้ม/เงยตรงเป๊ะ ไม่มีทิศหน้า
    _fwd.normalize();
    return true;
  }

  function teleport(x, z, y) {
    // ผู้ใช้อาจยืนไม่ตรงกลางห้อง — หักระยะนั้นออก ให้ "หัว" ไปโผล่ตรงจุดที่เล็ง
    readHead();
    dolly.position.x += x - _head.x;
    dolly.position.z += z - _head.z;
    if (typeof y === 'number') {
      dolly.position.y = floorY = y;
    }
    dolly.updateMatrixWorld(true);
    readHead();
    syncAvatar();
  }

  // หันทีละ 30 องศารอบหัวผู้ใช้ — หมุนลื่นๆ ทำให้เวียนหัว
  const snapTurn = dir => turnBy(-dir * Math.PI / 6);
  function turnBy(a) {
    const dx = dolly.position.x - _head.x, dz = dolly.position.z - _head.z;
    const c = Math.cos(a), s = Math.sin(a);
    dolly.position.x = _head.x + dx * c + dz * s;
    dolly.position.z = _head.z - dx * s + dz * c;
    dolly.rotation.y += a;
    dolly.updateMatrixWorld(true);
  }

  // ให้ตัวละครในโลกตามตำแหน่งและทิศของคนใส่แว่น คนอื่นจะได้เห็นว่าเราอยู่ตรงไหน
  function syncAvatar() {
    if (typeof avatarModel === 'undefined' || !avatarModel) return;
    avatarModel.position.x = _head.x;
    avatarModel.position.z = _head.z;
    avatarModel.position.y = dolly.position.y + footDrop();
    avatarModel.rotation.y = Math.atan2(-_fwd.x, -_fwd.z);
    avatarModel.visible = false;      // ไม่งั้นจะมองเห็นข้างในหัวตัวเอง (คนอื่นยังเห็นเราตามปกติ)
  }

  // จุดหมุนของตัวละครอยู่เหนือฝ่าเท้า ส่วนแท่นยืนต้องอยู่ระดับพื้น ไม่งั้นคนใส่แว่นจะลอย
  const footDrop = () => (typeof avatarFootDrop !== 'undefined' && avatarFootDrop !== null ? avatarFootDrop : 0.9);

  // ยืนตามระดับพื้นจริง ขึ้นลงนุ่มๆ · ใช้ตารางช่องของฉากเบา จึงทำทุกเฟรมได้
  const DOWN = new THREE.Vector3(0, -1, 0);
  let floorY = null, searchedStart = false, placed = false;
  // จุดเกิดอยู่นอกขอบโรงงาน บนจอยังเห็นภาพรวม แต่ในแว่นจะลอยอยู่กลางที่ว่าง -> พาไปยืนบนพื้นที่ใกล้ที่สุด
  function nearestFloor() {
    const y = dolly.position.y + 12;
    const at = (x, z) => { _rayOrigin.set(x, y, z); const h = window.AecVrScene.ray(_rayOrigin, DOWN, 30); return h && h.up > 0.8 ? h : null; };
    for (let r = 4; r <= 600; r += 5) {
      for (let k = 0; k < 24; k++) {
        const dx = Math.cos(k * Math.PI / 12), dz = Math.sin(k * Math.PI / 12);
        // ต้องเป็นลานจริงต่อเนื่องอย่างน้อย 20 หน่วย ไม่ใช่ขอบบางๆ ของฐาน
        const run = [0, 5, 10, 15, 20].map(d => at(_head.x + dx * (r + d), _head.z + dz * (r + d)));
        if (run.every(h => h && Math.abs(h.point.y - run[0].point.y) < 1.5)) return run[2].point;
      }
    }
    return null;
  }
  // ลายตารางจางๆ รอบเท้า: พื้นโรงงานเป็นสีเรียบ ถ้าไม่มีลาย เดินแล้วจะดูเหมือนไม่ขยับ
  let grid = null;
  function makeGrid() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    g.strokeStyle = '#17324F'; g.lineWidth = 5;
    g.strokeRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    const geo = new THREE.PlaneGeometry(56, 56, 14, 14).rotateX(-Math.PI / 2), p = geo.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
      geo.attributes.uv.setXY(i, p.getX(i) / 2, p.getZ(i) / 2);
      col.push(1, 1, 1, Math.max(0, 1 - Math.hypot(p.getX(i), p.getZ(i)) / 27));      // จางหายไปรอบนอก
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false }));
    m.name = 'vr-grid';
    m.raycast = () => {};
    scene.add(m);
    return m;
  }
  function moveGrid() {
    if (!grid) grid = makeGrid();
    grid.visible = floorY !== null;
    if (!grid.visible) return;
    // ขยับทีละช่องพอดี ลายจึงอยู่กับพื้น ไม่เลื่อนตามคน · เยื้อง 0.5 ไม่ให้มีจุดยอดอยู่ใต้ตาพอดี (การ์ดจอบางตัวทิ้งทั้งแผ่น)
    grid.position.set(Math.round(_head.x / 2) * 2 + 0.5, floorY + 0.03, Math.round(_head.z / 2) * 2 + 0.5);
  }

  // เริ่มข้างอุปกรณ์ หันหน้าเข้าหา · ใครเดินบนจอไปใกล้อุปกรณ์ไว้แล้ว เริ่มตรงที่ยืนอยู่
  function placeAtStart() {
    const v = window.AecVrScene.viewpoint(_head);
    if (!v) return;
    teleport(v.point.x, v.point.z, v.point.y);
    turnBy(Math.atan2(_head.x - v.target.x, _head.z - v.target.z) - Math.atan2(-_fwd.x, -_fwd.z));
    readHead(); syncAvatar();
    showHelp();
  }
  function followGround(dt) {
    if (!window.AecVrScene || frames < 4) return;
    if (!placed && window.AecVrScene.stats()) { placed = true; placeAtStart(); }
    const first = floorY === null, from = first ? dolly.position.y : floorY;
    _rayOrigin.set(_head.x, from + (first ? 2.5 : 1.2), _head.z);
    const hit = window.AecVrScene.ray(_rayOrigin, DOWN, first ? 7 : 4.2);
    if (!hit) {                                        // ไม่มีพื้นใต้เท้า อยู่ระดับเดิมไปก่อน
      if (first && !searchedStart && window.AecVrScene.stats()) { searchedStart = true; const p = nearestFloor(); if (p) { teleport(p.x, p.z, p.y); showHelp(); } }
      return;
    }
    if (hit.up < 0.4) return;                          // ผิวชันเกินจะยืน (ห้ามมองทะลุไปหาชั้นล่าง จะตกลงไปใต้พื้น)
    floorY = hit.point.y;
    dolly.position.y = first ? floorY : THREE.MathUtils.damp(dolly.position.y, floorY, 12, dt);
  }

  // มือเปล่าของแว่นบางรุ่นรายงานว่ามีจอยสี่แกนทั้งที่ไม่มี ดูชื่อรุ่นด้วย ไม่งั้นจีบนิ้วค้างแล้วไม่เดิน
  function isHand(src) { return !!(src && (src.hand || (src.profiles || []).some(p => /hand/i.test(p)))); }
  function hasStick(src) { return !!(src && !isHand(src) && src.gamepad && src.gamepad.axes && src.gamepad.axes.length >= 2); }
  // จอยบลูทูธที่ต่อกับมือถือหรือคอม ไม่ได้มากับแว่น จึงไม่อยู่ในรายการของแว่น
  function outsidePad() {
    let list = [];
    try { list = Array.from((navigator.getGamepads && navigator.getGamepads()) || []); } catch (e) { /* เบราว์เซอร์ไม่ให้ */ }
    return list.find(g => g && g.connected && g.axes && g.axes.length >= 2 && !(g.hand)) || null;
  }
  function readStick(src) {
    const gp = src && src.gamepad;
    if (!gp || !gp.axes) return null;
    // มาตรฐาน xr-standard: [2],[3] คืออนาล็อก [0],[1] คือแผ่นสัมผัส บางรุ่นมีแต่แผ่นสัมผัส -> ใช้คู่ที่ถูกดันอยู่
    let x = gp.axes[0] || 0, y = gp.axes[1] || 0;
    if (gp.axes.length > 3 && Math.hypot(gp.axes[2], gp.axes[3]) >= Math.hypot(x, y)) { x = gp.axes[2]; y = gp.axes[3]; }
    if (Math.abs(x) < DEADZONE && Math.abs(y) < DEADZONE) return null;
    return { x, y };
  }

  function isGazeWalking(c) {
    return !!(c.userData.holdWalk && c.userData.aiming && performance.now() - c.userData.pressedAt > GAZE_HOLD_MS);
  }

  // เดินชนผนังหรือถังแล้วหยุด ไม่ทะลุเข้าไปข้างใน (อยู่ข้างในอยู่แล้วก็เดินได้ และวาร์ปออกได้เสมอ)
  function walled(dx, dz) {
    const len = Math.hypot(dx, dz);
    if (!len || !window.AecVrScene) return false;
    _rayDir.set(dx / len, 0, dz / len);
    return [0.9, 1.5].some(h => {
      _rayOrigin.set(_head.x, dolly.position.y + h, _head.z);
      const hit = window.AecVrScene.ray(_rayOrigin, _rayDir, len + 0.5);
      return !!hit && hit.up < 0.5;
    });
  }

  function updateLocomotion(dt) {
    if (!session) return;
    const sources = Array.from(session.inputSources || []);
    const pads = sources.filter(hasStick);
    let mx = 0, my = 0, turn = 0, menu = false;
    for (const src of pads) {
      const stick = readStick(src), b = src.gamepad.buttons || [];
      if ((b[4] && b[4].pressed) || (b[5] && b[5].pressed)) menu = true;      // A/X/B/Y
      if (!stick) continue;
      // จอยไหนดันไปข้างหน้าก็เดิน · จอยขวาโยกข้าง = หันตัว (ถือข้างเดียวก็หันได้)
      if (src.handedness === 'right') {
        if (Math.abs(stick.x) > 0.6 && Math.abs(stick.x) > Math.abs(stick.y)) turn = Math.sign(stick.x);
        else if (Math.abs(stick.y) > Math.abs(my)) my = stick.y;
      } else { mx = stick.x; if (Math.abs(stick.y) > Math.abs(my)) my = stick.y; }
    }
    const pad = !mx && !my && !turn ? outsidePad() : null;
    if (pad) {
      const on = i => !!(pad.buttons[i] && pad.buttons[i].pressed), ax = i => (Math.abs(pad.axes[i] || 0) > 0.2 ? pad.axes[i] : 0);
      mx = ax(0) || (on(15) ? 1 : 0) - (on(14) ? 1 : 0);
      my = ax(1) || (on(13) ? 1 : 0) - (on(12) ? 1 : 0);
      if (pad.axes.length >= 4 && Math.abs(ax(2)) > 0.6) turn = Math.sign(ax(2));
      const press = on(0) ? 1 : on(1) ? 2 : 0;
      if (press && !padLatch) guard('จอยบลูทูธ', () => { headRay(); if (press === 1) inspect(controllers[0]); else warpAlong(); });
      padLatch = !!press;
    }
    if (menu && !menuLatch) { if (helpUntil) hideWristPanel(); else showHelp(); }
    menuLatch = menu;
    if (turn && !turnLatch) { snapTurn(turn); readHead(); }
    turnLatch = !!turn;
    if (controllers.some(isGazeWalking)) my = -1;
    // แว่นที่ต่อคอม: เดินด้วยคีย์บอร์ดได้ด้วย เผื่อคอนโทรลเลอร์ไม่ติด
    if (!mx && !my && typeof moveStatus !== 'undefined') {
      mx = (moveStatus.right ? 1 : 0) - (moveStatus.left ? 1 : 0);
      my = (moveStatus.backward ? 1 : 0) - (moveStatus.forward ? 1 : 0);
    }
    if (!mx && !my) return;
    if (helpUntil) helpUntil = Math.min(helpUntil, performance.now() + 2500);
    // เดินตามทิศที่ "หันหน้าอยู่จริง" ไม่ใช่ทิศของแท่นยืน — ผู้ใช้หันหัวไปทางไหนก็เดินทางนั้น
    _right.set(-_fwd.z, 0, _fwd.x);            // ขวามือของทิศหน้าบนระนาบพื้น
    const step = SPEED * dt;
    let dx = (_fwd.x * -my + _right.x * mx) * step;
    let dz = (_fwd.z * -my + _right.z * mx) * step;
    if (walled(dx, dz)) {                       // ชนเฉียงๆ ให้ไถลไปตามผนัง ไม่ใช่หยุดกึก
      if (!walled(dx, 0)) dz = 0; else if (!walled(0, dz)) dx = 0; else return;
    }
    dolly.position.x += dx; dolly.position.z += dz;
    _head.x += dx; _head.z += dz;
    diag.moved += Math.hypot(dx, dz);
    syncAvatar();
  }

  function setRay(c) {
    _mat.identity().extractRotation(c.matrixWorld);
    _rayOrigin.setFromMatrixPosition(c.matrixWorld);
    _rayDir.set(0, 0, -1).applyMatrix4(_mat).normalize();
  }

  const cast = () => (window.AecVrScene ? window.AecVrScene.ray(_rayOrigin, _rayDir, 60) : null);

  function headRay() {
    _rayOrigin.copy(_head);
    const e = camera.matrixWorld.elements;
    _rayDir.set(-e[8], -e[9], -e[10]).normalize();
  }

  // ไกชี้ "พื้น" หรือเปล่า: ผิวราบที่อยู่ระดับเดียวกับที่ยืน (ฝาถังหรือหลังคาที่สูงกว่านับเป็นอุปกรณ์)
  function floorTarget(hit) {
    const p = warpPoint(hit);
    return p && Math.abs(p.y - dolly.position.y) < 1.5 ? p : null;
  }

  // สิ่งที่ชี้เป็นอุปกรณ์ไหม: ไม่ใช่ผิวราบระดับเท้า (ฝาหรือฐานเครื่องเตี้ยๆ ที่สูงกว่าพื้นยังนับเป็นอุปกรณ์)
  const isPart = hit => !!(hit && hit.mesh) && !(hit.up > 0.8 && Math.abs(hit.point.y - dolly.position.y) < 0.3);

  // จุดวาร์ป: พื้นผิวที่หงายขึ้น หรือพื้นระดับที่ยืนอยู่ — เล็งผนังวาร์ปไม่ได้
  function warpPoint(hit) {
    let floor = null;
    if (_rayDir.y < -0.02) {
      const d = (dolly.position.y - _rayOrigin.y) / _rayDir.y;
      if (d > 0 && d < WARP_MAX) floor = { d, p: _rayOrigin.clone().addScaledVector(_rayDir, d) };
    }
    if (hit && hit.distance < WARP_MAX && (!floor || hit.distance < floor.d)) {
      return hit.up > 0.6 ? hit.point.clone() : null;
    }
    return floor && floor.p;
  }

  let nextCastAt = 0;
  function updateAim() {
    if (!marker) return;
    const c = controllers.find(k => k.userData.aiming);
    // ลำแสงกับด้ามจับเห็นตลอด ไม่ต้องกดก่อนถึงจะรู้ว่ามืออยู่ไหน (แว่นใส่มือถือไม่มีมือ จึงไม่ต้องมี)
    controllers.forEach(k => {
      const l = k.getObjectByName('aim'), b = k.getObjectByName('body');
      l.visible = b.visible = !k.userData.gaze;
      if (k !== c) l.material.color.setHex(0x549CFC);
      if (k !== c) l.material.opacity = 0.4;
    });
    if (!c || isGazeWalking(c)) { clearAim(); return; }
    const t0 = performance.now();
    if (t0 < nextCastAt) return;                 // ใช้ผลเดิมไปก่อน
    setRay(c);
    const hit = cast();
    nextCastAt = performance.now() + (performance.now() - t0) * 4;   // เครื่องช้ายิ่งเว้นนาน
    // ส้ม = ปล่อยแล้ววาร์ป ฟ้า = ปล่อยแล้วดูข้อมูล
    const mode = c.userData.aiming;
    aimHit = mode === 'info' ? null : mode === 'tap' ? floorTarget(hit) : warpPoint(hit);
    aimMesh = !aimHit && mode !== 'warp' && isPart(hit) ? hit.mesh : null;
    const line = c.getObjectByName('aim').material;
    line.color.setHex(aimHit ? 0xF59E0B : 0x549CFC);
    line.opacity = aimHit || aimMesh ? 0.95 : 0.4;   // เส้นเข้ม = ปล่อยแล้วมีผล
    marker.visible = !!aimHit;
    if (aimHit) marker.position.set(aimHit.x, aimHit.y + 0.02, aimHit.z);
  }

  // เรียกจากลูปวาดภาพหลักทุกเฟรม
  let lastAt = 0;
  function update() {
    if (!session || !renderer.xr.isPresenting) return;
    // จับเวลาเอง: ลูปหลักตัดไว้ที่ 50 ms ต่อภาพ แว่นที่วาดช้ากว่านั้นจะเดินช้าลงตามจนเหมือนไม่ขยับ
    const now = performance.now(), dt = Math.min((now - lastAt) / 1000 || 0.016, 0.25);
    lastAt = now;
    frames++;
    guard('ฉาก', () => { if (window.AecVrScene) window.AecVrScene.tick(); });
    guard('เดิน', () => { if (readHead()) { syncAvatar(); updateLocomotion(dt); } });
    guard('ป้าย', () => updateHelp(dt));
    guard('เล็ง', updateAim);
    guard('พื้น', () => { followGround(dt); moveGrid(); });
    if (frames % 60 === 0) guard('รายงาน', noteInputs);
  }

  // ---------- เข้า/ออกโหมด VR ----------
  let entering = false;
  let ticket = 0;                 // เปลี่ยนเลข = ผู้ใช้เลิกรอแล้ว ถ้าแว่นอนุญาตทีหลังให้ปิดทิ้ง

  // ---------- หน้าขออนุญาต ----------
  // บอกทุกครั้งว่ากำลังรออะไร และเข้าไม่ได้เพราะอะไร ในแว่นไม่มีทางเลือก "เดินบนจอ" (มีเฉพาะคอมที่ต่อแว่น)
  let gateTimer = 0;
  function gate(title, text, tech, buttons) {
    let el = document.getElementById('vr-gate');
    if (!el) {
      el = document.createElement('div');
      el.id = 'vr-gate';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-labelledby', 'vr-gate-t');
      document.body.appendChild(el);
    }
    clearTimeout(gateTimer);
    el.hidden = false;
    el.innerHTML = '<div class="vg-card"><h2 id="vr-gate-t"></h2><p></p><small></small></div>';
    const card = el.firstChild;
    card.children[0].textContent = title;
    card.children[1].textContent = text;
    card.children[2].textContent = tech || '';
    card.children[2].hidden = !tech;
    buttons.forEach(([label, act, main]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (main) b.className = 'go';
      b.addEventListener('click', act);
      card.appendChild(b);
    });
    return card;
  }
  function closeGate() {
    clearTimeout(gateTimer);
    const el = document.getElementById('vr-gate');
    if (el) el.hidden = true;
  }
  function goFlat() {
    ticket++;
    entering = false;
    closeGate();
    if (!session) renderer.xr.enabled = false;
    const b = document.getElementById('lobby-start');
    if (lobbyActive) { if (b) b.disabled = false; startWorld({ flat: true }); }
    const v = document.getElementById('vr-enter');
    if (v) v.classList.remove('busy');
  }
  const FLAT = ['เดินบนจอธรรมดาแทน', goFlat];
  function gateAsking() {
    const text = 'ถ้าแว่นขึ้นหน้าต่างถาม ให้กด "อนุญาต" (Allow) แล้วโลก 3D จะล้อมรอบตัวคุณ';
    gate('กำลังเข้าโหมด VR', text, '', []);
    gateTimer = setTimeout(() => {
      if (!entering) return;
      report('waiting', null);
      gate('กำลังเข้าโหมด VR', text, 'รอนานแล้วยังไม่มีอะไรขึ้น ลองโหลดหน้านี้ใหม่แล้วกดเข้าอีกครั้ง', [['โหลดหน้านี้ใหม่', () => location.reload(), true]].concat(isStandalone() ? [] : [FLAT]));
    }, 10000);
  }
  function gateFailed(err, granted) {
    const name = (err && err.name) || '';
    const text = !navigator.xr ? 'เบราว์เซอร์นี้ไม่มีโหมด VR ในแว่น Quest ให้เปิดเว็บด้วย Meta Quest Browser'
      : granted ? 'แว่นอนุญาตแล้ว แต่เริ่มภาพในแว่นไม่สำเร็จ ลองอีกครั้ง ถ้ายังไม่ได้ให้ปิดแท็บอื่นแล้วโหลดหน้านี้ใหม่'
      : name === 'InvalidStateError' ? 'มีหน้า VR อื่นเปิดค้างอยู่ ปิดแท็บอื่นในแว่นก่อน แล้วลองอีกครั้ง'
      : 'แว่นยังไม่อนุญาตให้เว็บนี้ใช้ VR ถ้าเคยกดไม่อนุญาตไว้ ให้กดไอคอนข้างช่องที่อยู่เว็บ เปิดสิทธิ์ VR (Virtual reality) แล้วลองอีกครั้ง';
    const buttons = [['ลองเข้า VR อีกครั้ง', () => { closeGate(); enter(); }, true]];
    if (isStandalone()) buttons.push(['โหลดหน้านี้ใหม่', () => location.reload()]);
    else buttons.push(FLAT);
    gate('ยังเข้าโหมด VR ไม่ได้', text, 'สาเหตุจากแว่น: ' + (name ? name + ' · ' : '') + ((err && err.message) || 'ไม่ทราบ'), buttons);
  }

  // ส่งผลการเข้า VR ไปที่ log ของ server — บนแว่นเปิดดู console ไม่ได้ ไม่มีชื่อหรือบัญชีผู้ใช้ติดไป
  function report(stage, err, note) {
    if (!isStandalone()) return;
    const ua = navigator.userActivation;
    try {
      fetch('/api/vr-report', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        stage, error: err ? (err.name || '') + ': ' + (err.message || err) : '', note: note || '',
        framed: window.self !== window.top, xr: !!navigator.xr, supported: vrSupported, active: ua ? ua.isActive : null }) }).catch(() => {});
    } catch (e) { /* แค่ log */ }
  }

  // ขอแบบเต็มก่อน ถ้าแว่นไม่รับ (เช่นไม่ให้ใช้มือเปล่า) ขอแบบน้อยที่สุดอีกครั้ง
  async function askSession() {
    if (!navigator.xr || !navigator.xr.requestSession) throw new Error('ไม่มี WebXR');
    try {
      return await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    } catch (first) {
      if (first && first.name === 'InvalidStateError') throw first;
      try { return await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] }); }
      catch (e) { throw first; }
    }
  }
  let startedFromLobby = false;   // ถอดแว่น/ออกจาก VR แล้วกลับไปหน้าเริ่ม กดเริ่มสำรวจอีกครั้งก็เข้า VR ใหม่ได้
  async function enter() {
    if (entering || session) return;
    entering = true;
    const fromLobby = typeof lobbyActive !== 'undefined' && lobbyActive;
    const lobbyBtn = fromLobby ? document.getElementById('lobby-start') : null;
    if (lobbyBtn) lobbyBtn.disabled = true;
    let s = null, failed = null, granted = false;
    const mine = ++ticket;
    gateAsking();
    const btn = document.getElementById('vr-enter');
    if (btn) btn.classList.add('busy');
    try {
      ensureDolly();
      if (!marker) marker = makeMarker();
      if (!panel) panel = makeWristPanel();
      renderer.xr.enabled = true;
      // แว่นไร้สาย: ลดความละเอียดลงเล็กน้อย แลกกับภาพที่ลื่น (ต้องตั้งก่อนเริ่ม session)
      renderer.xr.setFramebufferScaleFactor(isStandalone() ? 0.85 : 1);

      s = await askSession();
      if (mine !== ticket) { const late = s; s = null; late.end().catch(() => {}); return; }
      granted = true;
      s.addEventListener('end', onEnded);
      // ลำดับสำคัญ: ต้องตั้งลูปก่อน setSession — three หยุดลูปของหน้าจอให้เองตอนเริ่ม session
      // ถ้าตั้งทีหลังจะมีสองลูปวิ่งพร้อมกัน (จอ + แว่น) ภาพในแว่นกระตุก
      window.AEC_XR_ACTIVE = true;             // ลูปวาดภาพหลักจะหยุดใช้ requestAnimationFrame
      renderer.setAnimationLoop(animate);
      setupControllers();                      // ก่อน setSession ไม่งั้นอาจพลาดตอนแว่นแจ้งว่ามีคอนโทรลเลอร์
      await renderer.xr.setSession(s);
      session = s;
      // ขอบภาพที่ตามองไม่ชัดอยู่แล้ววาดหยาบลงได้ (เบราว์เซอร์ที่ไม่รองรับจะข้ามไปเอง)
      try { const layer = s.renderState.baseLayer; if (layer && 'fixedFoveation' in layer) layer.fixedFoveation = 1; } catch (e) { /* ไม่รองรับ */ }
      // ช่องกรอกชื่อยังรับแป้นพิมพ์อยู่ ทำให้ปุ่มเดินไม่ทำงาน
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();

      // กดจากหน้าเริ่ม: ตั้งชื่อเล่น ปิดหน้าเริ่ม ไม่ต้องขอเต็มจอ
      startedFromLobby = fromLobby;
      if (fromLobby && typeof leaveLobby === 'function') {
        const nick = (document.getElementById('lobby-nickname')?.value || '').trim().slice(0, 20);
        if (nick && typeof mpSocket !== 'undefined' && mpSocket && mpSocket.connected) mpSocket.emit('set_nickname', nick);
        if (nick && typeof supabaseClient !== 'undefined') {
          Promise.resolve(supabaseClient.auth.updateUser({ data: { display_name: nick } })).catch(() => {});
        }
        leaveLobby();
      }
      if (typeof cancelAutoWalk === 'function') cancelAutoWalk();

      // เริ่มยืนตรงจุดที่ตัวละครอยู่ตอนนั้น
      if (typeof avatarModel !== 'undefined' && avatarModel) {
        dolly.position.set(avatarModel.position.x, avatarModel.position.y - footDrop(), avatarModel.position.z);
      }
      dolly.updateMatrixWorld(true);
      floorY = null; searchedStart = false; placed = false; frames = 0;
      lastAt = performance.now();
      diag = { warps: 0, moved: 0, err: '', at: lastAt };
      if (typeof groundPlane !== 'undefined') groundPlane.visible = false;   // แผ่นใสไว้รับเมาส์ ในแว่นกินแรงการ์ดจอเปล่าๆ
      showHelp();
      camera.position.set(0, 0, 0);            // ตำแหน่งหัวมาจากแว่น ไม่ใช่จากโค้ดเรา
      camera.rotation.set(0, 0, 0);

      closeGate();
      report('entered', null);
      document.getElementById('vr-hint')?.classList.add('on');
      if (btn) { btn.classList.remove('busy'); btn.querySelector('span').textContent = 'ออกจากโหมด VR'; }
      say('เข้าโหมด VR แล้ว — ดันจอยเพื่อเดิน · จอยขวาโยกข้างหันตัว · ไกดูข้อมูลอุปกรณ์ · ปุ่มบีบวาร์ป');
    } catch (err) {
      if (btn) btn.classList.remove('busy');
      if (s) { try { await s.end(); } catch (e) { /* ปิดไปแล้ว */ } }   // ปิดค้างไว้จะกดเข้าใหม่ไม่ได้
      console.warn('[VR] เข้าโหมด VR ไม่สำเร็จ:', err);
      say('เข้าโหมด VR ไม่สำเร็จ: ' + (err && err.message ? err.message : 'ไม่ทราบสาเหตุ'), '#ef4444');
      if (!s) renderer.xr.enabled = false;
      failed = err || new Error('ไม่ทราบสาเหตุ');
    } finally {
      if (mine === ticket) { entering = false; if (lobbyBtn) lobbyBtn.disabled = false; }
    }
    if (failed && mine === ticket) { report(granted ? 'start-failed' : 'refused', failed); gateFailed(failed, granted); }
  }

  function onEnded() {
    if (!window.AEC_XR_ACTIVE) return;
    if (session) {
      guard('รายงาน', reportTrouble);
      report('left', diag.err || null, Math.round((performance.now() - diag.at) / 1000) + 's ' + frames + 'f moved ' + Math.round(diag.moved) + ' warps ' + diag.warps);
    }
    session = null;
    window.AEC_XR_ACTIVE = false;
    renderer.setAnimationLoop(null);
    renderer.xr.enabled = false;
    if (marker) marker.visible = false;
    if (grid) grid.visible = false;
    hideWristPanel();
    if (window.AecVrScene) window.AecVrScene.leave();
    if (typeof groundPlane !== 'undefined') groundPlane.visible = true;
    if (typeof groundSnapped !== 'undefined') groundSnapped = false;   // จอปกติต้องหาระดับพื้นของที่ใหม่เอง
    controllers.forEach(c => { c.visible = false; });      // three จะเปิดกลับเองเมื่อแว่นรายงานตำแหน่งมือ
    // คืนกล้องให้โค้ดเดิมคุมต่อ — โค้ดเดิมสั่ง camera.position เป็นพิกัดโลก
    // ถ้าปล่อยแท่นยืนค้างไว้ที่อื่น กล้องจะเพี้ยนไปทั้งระบบ
    if (dolly) { dolly.position.set(0, 0, 0); dolly.rotation.set(0, 0, 0); dolly.updateMatrixWorld(true); }
    controllers.forEach(c => { c.userData.aiming = null; });
    if (typeof avatarModel !== 'undefined' && avatarModel) avatarModel.visible = typeof viewMode === 'undefined' || viewMode !== 'first';
    document.getElementById('vr-hint')?.classList.remove('on');
    const btn = document.getElementById('vr-enter');
    if (btn) btn.querySelector('span').textContent = 'เข้าโหมด VR';
    if (typeof resetCameraToAvatar === 'function') resetCameraToAvatar();
    window.dispatchEvent(new Event('resize'));        // ขนาดจออาจเปลี่ยนไประหว่างใส่แว่น
    if (typeof setTourChrome === 'function') setTourChrome();
    if (typeof animate === 'function') animate();     // กลับไปวาดด้วย requestAnimationFrame ตามเดิม
    say('ออกจากโหมด VR แล้ว', '#94a3b8');
    if (startedFromLobby && typeof returnToLobby === 'function') returnToLobby();
    startedFromLobby = false;
  }

  // startWorld() ถามก่อนเริ่ม: ปุ่ม "เริ่มสำรวจ" ควรเข้า VR ไหม
  const takesStart = () => ready && !session && !entering && vrSupported === true;

  async function toggle() {
    if (session) { session.end().catch(() => {}); return; }
    if (typeof lobbyActive !== 'undefined' && lobbyActive && document.getElementById('lobby-start')?.disabled) return;
    if (isStandalone()) { enter(); return; }
    // เช็คสดทุกครั้งที่กด สิทธิ์อาจเพิ่งถูกให้หลังโหลดหน้าไปแล้ว
    const okNow = await refreshSupport();
    if (okNow) { enter(); return; }
    // ปกติปุ่มจะหายไปเองแล้วถ้าเข้าไม่ได้ — มาถึงตรงนี้แปลว่าสิทธิ์เพิ่งหลุดไประหว่างทาง
    say('เครื่องนี้เข้าโหมด VR ไม่ได้ — ต้องเปิดผ่านเบราว์เซอร์ในแว่น (เช่น Meta Quest Browser) และหน้าเว็บต้องเป็น HTTPS', '#ef4444');
  }

  function init() {
    if (ready) return;
    if (typeof renderer === 'undefined' || typeof scene === 'undefined' || typeof camera === 'undefined') return;
    if (typeof PREVIEW_MODE !== 'undefined' && PREVIEW_MODE) return;   // ภาพตัวอย่างหน้า Login
    ready = true;
    ensureDolly();
    mountButton();
    // เตรียมการ์ดจอให้พร้อมใช้กับแว่นตั้งแต่ก่อนโหลดโมเดล ไม่ต้องไปสลับตอนเพิ่งเข้า VR
    if (isStandalone()) {
      const gl = renderer.getContext();
      if (gl.makeXRCompatible) gl.makeXRCompatible().catch(e => report('gpu', e));
    }
    // เจอแว่นแล้ว: เตรียมฉากเบาไว้ก่อน กดเริ่มแล้วจะได้เข้าทันที
    setInterval(() => { if (vrSupported && !session && !entering && window.AecVrScene) window.AecVrScene.prepare(!isStandalone()); }, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  return { init, isStandalone, takesStart, enter, toggle, update, showPartInfo, hideWristPanel, isActive: () => !!session };
})();
