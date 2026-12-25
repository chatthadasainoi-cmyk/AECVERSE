/* ============================================================
   AEC VERSE — เอฟเฟกต์ตอนเข้าโลก 3D
   มาจากโลโก้: เฟืองจริงฝั่งซ้ายค่อยๆ แตกเป็นลูกบาศก์ดิจิทัลฝั่งขวา
     1) โลโก้หน้าเริ่มแตกเป็นลูกบาศก์ (เริ่มจากฝั่งที่เป็นดิจิทัลอยู่แล้ว) พุ่งผ่านจอ
     2) พื้นรอบตัวขึ้นเป็นแผ่นสี่เหลี่ยมไล่ออกไป
     3) ลูกบาศก์ไหลมาประกอบเป็นตัวละคร แล้วสลายให้เห็นตัวจริง
   ราว 2 วินาที เดินและหันกล้องได้ตั้งแต่ต้น ไม่ต้องรอ

   - เห็นเฉพาะเครื่องตัวเอง ไม่ส่งอะไรผ่าน socket
   - ใช้ ticker เดิมของ app.js ไม่มีลูปที่สอง และไม่แตะ material ของตัวละคร
   - เครื่องที่ปิดภาพเคลื่อนไหวไว้ (Windows: เอฟเฟกต์ภาพเคลื่อนไหว) ได้แบบนุ่ม: ลูกบาศก์ขึ้นและสลายอยู่กับที่
     ไม่พุ่ง ไม่หมุน กล้องไม่ขยับ
   - กำลังใส่แว่น VR = ข้าม
   ============================================================ */
window.AecEnterFx = (function () {
  'use strict';
  const LOW = QUALITY === 'low';
  const BASE_FOV = camera.fov;
  const RED = '#C4140C', ORANGE = '#F28C13', BLUE = '#1F63BE', SKY = '#4A94F0';
  const calm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  let stopLogo = null, stopWorld = null;

  // นับเวลาจริง ไม่ใช้ dt ของลูป (ถูกตัดที่ 50 ms) ไม่งั้นเครื่องช้าจะเห็นเอฟเฟกต์ยืดเป็นสโลโมชัน
  // พังกลางทางต้องเก็บกวาดเสมอ ไม่งั้นตัวละครจะหายค้างอยู่
  function run(label, total, frame, cleanup) {
    let last = performance.now(), t = 0, live = true, off = null;
    const stop = () => { if (!live) return; live = false; if (off) off(); cleanup(); };
    off = addTicker(() => {
      const now = performance.now();
      t += Math.min((now - last) / 1000, 0.2);
      last = now;
      if (t >= total || window.AEC_XR_ACTIVE) { stop(); return; }
      try { frame(t); } catch (err) { console.warn('[ENTER FX]', err); stop(); }
    }, label);
    return stop;
  }

  // ---------- 1) โลโก้แตกเป็นลูกบาศก์ ----------
  const shade = (r, g, b, k) => 'rgb(' + (r * k | 0) + ',' + (g * k | 0) + ',' + (b * k | 0) + ')';
  const GRID = LOW ? 22 : 30;
  let logoPixels = null;
  // อ่านสีโลโก้ไว้ตั้งแต่อยู่หน้าเริ่ม ถ้ารออ่านตอนกดปุ่ม บางเครื่องสะดุดถึงครึ่งวินาที
  function readLogo(img) {
    const c = document.createElement('canvas');
    c.width = c.height = GRID;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, GRID, GRID);
    logoPixels = g.getImageData(0, 0, GRID, GRID).data;
  }
  {
    const img = document.querySelector('.lobby-logo');
    const read = () => { try { readLogo(img); } catch (err) { console.warn('[ENTER FX]', err); } };
    if (img && img.complete && img.naturalWidth) read(); else if (img) img.addEventListener('load', read, { once: true });
  }
  function logoCells() {
    const n = GRID, px = logoPixels, cells = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4, r = px[i], gr = px[i + 1], b = px[i + 2];
      if (px[i + 3] < 120 || Math.max(r, gr, b) - Math.min(r, gr, b) < 45) continue;   // ข้ามพื้นขาวของโลโก้
      const u = (x + 0.5) / n - 0.5, v = (y + 0.5) / n - 0.5, a = Math.atan2(v, u) + (Math.random() - 0.5) * 0.9;
      cells.push({
        x, y, u, v, cos: Math.cos(a), sin: Math.sin(a), far: 0.35 + Math.random() * 0.85, grow: 1 + Math.random() * 3.2,
        delay: (0.5 - u) * 0.42 + Math.random() * 0.1,            // ขวาไปซ้าย
        front: shade(r, gr, b, 1), side: shade(r, gr, b, 0.62), under: shade(r, gr, b, 0.42)
      });
    }
    return cells;
  }

  function burst() {
    if (window.AEC_XR_ACTIVE) return;
    const soft = calm(), img = document.querySelector('.lobby-logo');
    if (stopLogo) stopLogo();
    if (!img || !logoPixels) return;
    let box = img.getBoundingClientRect();
    if (!box.width) box = { left: innerWidth / 2 - 38, top: innerHeight / 2 - 38, width: 76, height: 76 };   // มือถือแนวนอนซ่อนโลโก้ไว้
    const n = GRID, cells = logoCells(), src = img.naturalWidth / n;
    // เก็บตำแหน่งเทียบกลางจอ: ระหว่างเล่นหน้าจะเข้าเต็มจอ ขนาดเปลี่ยนกลางทาง
    const ox = box.left + box.width / 2 - innerWidth / 2, oy = box.top + box.height / 2 - innerHeight / 2;
    const cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2147482000;pointer-events:none;';
    document.body.appendChild(cv);
    const g = cv.getContext('2d'), ratio = Math.min(window.devicePixelRatio || 1, LOW ? 1 : 1.5), DUR = soft ? 0.35 : 0.95;
    img.style.visibility = 'hidden';

    stopLogo = run('enter-logo', 1.6, t => {
      const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } else g.clearRect(0, 0, w, h);
      const cx = w / 2 + ox * ratio, cy = h / 2 + oy * ratio, size = box.width * ratio, cell = size / n, reach = Math.hypot(w, h) / 2;
      for (const c of cells) {
        const p = clamp01((t - c.delay) / DUR), x = cx + c.u * size, y = cy + c.v * size;
        if (p === 0) { g.drawImage(img, c.x * src, c.y * src, src, src, x - cell / 2, y - cell / 2, cell + 0.6, cell + 0.6); continue; }
        if (p === 1) continue;
        const e = p * p * (3 - 2 * p), go = soft ? 0 : reach * c.far * e;
        const s = cell * (soft ? 1 : 1 + c.grow * e) * (p > 0.6 ? (1 - p) / 0.4 : 1), d = s * 0.3;
        const X = x + c.cos * go - s / 2, Y = y + c.sin * go - s / 2;
        g.fillStyle = c.side;
        g.beginPath(); g.moveTo(X + s, Y); g.lineTo(X + s + d, Y + d); g.lineTo(X + s + d, Y + s + d); g.lineTo(X + s, Y + s); g.fill();
        g.fillStyle = c.under;
        g.beginPath(); g.moveTo(X, Y + s); g.lineTo(X + d, Y + s + d); g.lineTo(X + s + d, Y + s + d); g.lineTo(X + s, Y + s); g.fill();
        g.fillStyle = c.front;
        g.fillRect(X, Y, s, s);
      }
    }, () => { cv.remove(); img.style.visibility = ''; stopLogo = null; });
  }

  // ---------- 2) + 3) พื้นดิจิทัลและตัวละครประกอบร่าง ----------
  // แปลงผิวตัวละคร (ท่าปัจจุบัน) เป็นช่องลูกบาศก์ ใช้ได้กับทุกร่างรวมร่างที่ผู้ใช้นำเข้า
  function voxelize(visual, container, step) {
    container.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(container.matrixWorld).invert(), v = new THREE.Vector3(), seen = new Map(), meshes = [];
    visual.traverse(o => { if (o.isMesh && o.visible && o.geometry && o.geometry.attributes.position) meshes.push(o); });
    const per = Math.ceil((LOW ? 1400 : 2600) / Math.max(1, meshes.length));
    meshes.forEach(m => {
      const pos = m.geometry.attributes.position, idx = m.geometry.index, count = idx ? idx.count : pos.count;
      const tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let k = 0; k < per; k++) {
        // จุดสุ่มบนผิวสามเหลี่ยม (ร่างแบบกล่องมีแค่มุม ถ้าใช้เฉพาะ vertex จะเหลือแต่โครง)
        const t0 = Math.floor(Math.random() * (count / 3)) * 3;
        for (let j = 0; j < 3; j++) {
          const i = idx ? idx.getX(t0 + j) : t0 + j;
          tri[j].fromBufferAttribute(pos, i);
          if (m.isSkinnedMesh) m.boneTransform(i, tri[j]);
        }
        let a = Math.random(), b = Math.random();
        if (a + b > 1) { a = 1 - a; b = 1 - b; }
        v.copy(tri[0]).multiplyScalar(1 - a - b).addScaledVector(tri[1], a).addScaledVector(tri[2], b)
          .applyMatrix4(m.matrixWorld).applyMatrix4(inv);
        const x = Math.round(v.x / step), y = Math.round(v.y / step), z = Math.round(v.z / step);
        if (Number.isFinite(x + y + z)) seen.set(x + ',' + y + ',' + z, [x * step, y * step, z * step]);
      }
    });
    return [...seen.values()].slice(0, LOW ? 450 : 1100);
  }

  function instanced(geo, mat, count) {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.frustumCulled = false;
    m.raycast = () => {};                 // ไม่ให้บังการคลิกอุปกรณ์
    m.userData.enterFx = true;
    return m;
  }
  const paint = hex => {
    const c = new THREE.Color(hex);
    return renderer.outputEncoding === THREE.sRGBEncoding ? c.convertSRGBToLinear() : c;
  };

  function assemble() {
    if (stopWorld) stopWorld();
    if (window.AEC_XR_ACTIVE || !avatarModel || !avatarModel.userData.visual || viewMode === 'top') return;
    const soft = calm(), host = avatarModel, ud = host.userData, step = LOW ? 0.1 : 0.075;
    if (ud.mixer) ud.mixer.update(0.001);      // ในหน้าเริ่มอนิเมชันยังไม่เดิน ร่างจึงกางแขนอยู่ ให้เข้าท่ายืนก่อน
    const spots = voxelize(ud.visual, host, step);
    if (!spots.length) return;
    let lo = Infinity, hi = -Infinity;
    spots.forEach(p => { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); });
    const colors = [RED, ORANGE, BLUE, SKY].map(paint), o = new THREE.Object3D(), FLY = 0.55, FULL = 1.35, END = 2.1;

    const cubes = instanced(new THREE.BoxGeometry(step, step, step), new THREE.MeshLambertMaterial(), spots.length);
    const parts = spots.map((p, i) => {
      const h = clamp01((p[1] - lo) / Math.max(0.01, hi - lo)), a = Math.random() * Math.PI * 2, r = 1.4 + Math.random() * 2;
      const tone = h + (Math.random() - 0.5) * 0.3;               // เท้าแดง ตัวส้ม บนน้ำเงิน ไล่แบบโลโก้
      cubes.setColorAt(i, colors[tone < 0.24 ? 0 : tone < 0.46 ? 1 : tone < 0.86 ? 2 : 3]);
      return { p, h, from: soft ? p : [Math.cos(a) * r, lo + Math.random() * 2.6, Math.sin(a) * r], at: 0.05 + h * 0.55 + Math.random() * 0.15, spin: soft ? 0 : (Math.random() - 0.5) * 6 };
    });

    const TILE = LOW ? 0.62 : 0.5, R = LOW ? 3.4 : 5.2, tiles = [];
    for (let x = -R; x <= R; x += TILE) for (let z = -R; z <= R; z += TILE) {
      const d = Math.hypot(x, z);
      if (d < R && Math.random() > d / R * 0.75) tiles.push({ x, z, at: d * 0.17 + Math.random() * 0.08 });
    }
    const plane = new THREE.PlaneGeometry(TILE * 0.9, TILE * 0.9);
    plane.rotateX(-Math.PI / 2);
    const floor = instanced(plane, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false }), tiles.length);
    tiles.forEach((q, i) => { const k = Math.random(); floor.setColorAt(i, colors[k < 0.06 ? 0 : k < 0.14 ? 1 : k < 0.75 ? 2 : 3]); });

    host.add(cubes, floor);
    const dive = !soft && viewMode === 'third';

    function frame(t) {
      if (ud.visual) ud.visual.visible = t >= FULL;                // อ่านใหม่ทุกเฟรม เผื่อร่างจริงเพิ่งโหลดเสร็จกลางทาง
      parts.forEach((q, i) => {
        const e = Ease.outCubic(clamp01((t - q.at) / FLY));
        const gone = clamp01((t - FULL - q.h * 0.4) / 0.32);       // สลายจากเท้าขึ้นหัว
        const turn = soft ? 0 : (1 - e) * 1.6, c = Math.cos(turn), s = Math.sin(turn);
        const x = q.from[0] + (q.p[0] - q.from[0]) * e, z = q.from[2] + (q.p[2] - q.from[2]) * e;
        o.position.set(x * c - z * s, q.from[1] + (q.p[1] - q.from[1]) * e + (soft ? 0 : gone * 0.25), x * s + z * c);
        o.rotation.set((1 - e) * q.spin, (1 - e) * q.spin, 0);
        o.scale.setScalar(Math.max(0.0001, Math.min(1, e * 1.4) * (1 - gone)));
        o.updateMatrix();
        cubes.setMatrixAt(i, o.matrix);
      });
      cubes.instanceMatrix.needsUpdate = true;
      o.rotation.set(0, 0, 0);
      tiles.forEach((q, i) => {
        const p = clamp01((t - q.at) / 1.05);
        o.position.set(q.x, lo + 0.03, q.z);
        o.scale.setScalar(Math.max(0.0001, Math.sin(p * Math.PI)));
        o.updateMatrix();
        floor.setMatrixAt(i, o.matrix);
      });
      floor.instanceMatrix.needsUpdate = true;
      if (dive) {                                                   // พุ่งเข้าโลก: เลนส์กว้างแล้วหดกลับ ไม่แย่งตำแหน่งกล้อง
        const k = 1 - Ease.inOutCubic(clamp01(t / 1.2));
        camera.fov = BASE_FOV + 26 * k;
        camera.updateProjectionMatrix();
      }
    }
    stopWorld = run('enter-world', END, frame, () => {
      if (ud.visual) ud.visual.visible = true;
      [cubes, floor].forEach(m => { host.remove(m); m.geometry.dispose(); m.material.dispose(); if (m.dispose) m.dispose(); });
      if (camera.fov !== BASE_FOV) { camera.fov = BASE_FOV; camera.updateProjectionMatrix(); }
      stopWorld = null;
    });
    frame(0);
  }

  return { burst, assemble, playing: () => !!(stopLogo || stopWorld) };
})();
