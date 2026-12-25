/* ============================================================
   ฉากเบาสำหรับแว่น VR
   โมเดลโรงงานเต็มมี 18.5 ล้านสามเหลี่ยม แว่นต้องวาดสองตา 72-90 ครั้งต่อวินาที จึงวาดไม่ทันจนภาพค้าง
   ไฟล์นี้ทำสามอย่าง:
     1. เลือกไฟล์โมเดลฉบับ VR (ชื่อชิ้นส่วนและตำแหน่งเหมือนตัวเต็มทุกชิ้น)
     2. รวมทุกชิ้นเป็นไม่กี่ก้อน ให้การ์ดจอรับคำสั่งวาดหลักสิบ แทนหลายร้อยครั้งต่อตา
     3. ยิงรังสีผ่านตารางช่อง ใช้หาพื้นและเล็งชิ้นส่วนได้ทุกเฟรมโดยไม่สะดุด
   จอปกติยังใช้โมเดลเต็มเหมือนเดิม
   ============================================================ */
window.AecVrScene = (function () {
  // โมเดลที่ทำฉบับ VR ไว้แล้ว ทุกไฟล์ในกลุ่มนี้มาจากโรงงานเดียวกัน พิกัดและชื่อชิ้นตรงกัน
  const VARIANTS = [{ match: /biogas_v2_(full|ground|lit|light)[^/]*\.glb/i, url: 'models/biogas_v2_vr.glb' }];
  const BUDGET = 500000;      // โมเดลอื่นที่ไม่มีฉบับ VR: ยุบให้เหลือไม่เกินเท่านี้
  const CHUNKS = 5;           // แบ่งฉาก 5x5 ก้อน ก้อนที่อยู่นอกสายตาไม่ต้องวาด
  const CELLS = 128;

  let group = null, builtFor = null, data = null, pending = null, detached = null, glow = null;

  const variantFor = (url, name) => (VARIANTS.find(v => v.match.test(name || '') || v.match.test(url || '')) || {}).url || null;
  // แว่นแบบไม่ต่อคอม: โหลดฉบับ VR ตั้งแต่แรก ไฟล์เต็มใหญ่เกินหน่วยความจำของแว่น
  const sourceFor = (url, name) => (window.AecVR && window.AecVR.isStandalone() && variantFor(url, name)) || url;

  const triCount = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  function meshesOf(root) {
    const out = [];
    root.traverse(c => { if (c.isMesh && !c.isSkinnedMesh && c.geometry && c.geometry.attributes.position) out.push(c); });
    return out;
  }

  // ยุบจุดที่อยู่ช่องเดียวกันเป็นจุดเดียว (ใช้กับโมเดลที่ไม่มีฉบับ VR เท่านั้น)
  function collapse(part, h) {
    const { pos, nor, idx } = part, map = new Map(), re = new Uint32Array(pos.length / 3), P = [], N = [];
    for (let i = 0; i < re.length; i++) {
      const k = (Math.round(pos[i * 3] / h) + 1e5) + (Math.round(pos[i * 3 + 1] / h) + 1e5) * 2e5 + (Math.round(pos[i * 3 + 2] / h) + 1e5) * 4e10;
      let v = map.get(k);
      if (v === undefined) { v = P.length / 3; map.set(k, v); P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); N.push(0, 0, 0); }
      N[v * 3] += nor[i * 3]; N[v * 3 + 1] += nor[i * 3 + 1]; N[v * 3 + 2] += nor[i * 3 + 2];
      re[i] = v;
    }
    const I = [];
    for (let i = 0; i < idx.length; i += 3) {
      const a = re[idx[i]], b = re[idx[i + 1]], c = re[idx[i + 2]];
      if (a !== b && b !== c && a !== c) I.push(a, b, c);
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    return { ...part, pos: P, nor: N, idx: I };
  }

  function build(model, root, nameMap) {
    dispose();
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), rel = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
    const list = meshesOf(root);
    const total = list.reduce((s, m) => s + triCount(m.geometry), 0);
    const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).length() / (root.matrixWorld.getMaxScaleOnAxis() || 1);

    let parts = [], sum = 0;
    for (const m of list) {
      const g = m.geometry, p = g.attributes.position, n = g.attributes.normal, tris = triCount(g);
      rel.multiplyMatrices(inv, m.matrixWorld); nm.getNormalMatrix(rel);
      const pos = new Float32Array(p.count * 3), nor = new Float32Array(p.count * 3), idx = new Uint32Array(tris * 3);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(rel); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
        if (n) v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); else v.set(0, 1, 0);
        nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z;
      }
      for (let i = 0; i < idx.length; i++) idx[i] = g.index ? g.index.getX(i) : i;
      const saved = typeof originalMaterials !== 'undefined' && originalMaterials.get(m.uuid);
      const mat = [].concat(saved || m.material)[0] || {};
      let part = { mesh: nameMap ? nameMap.get(m.name) : m, color: mat.color || new THREE.Color(0.6, 0.6, 0.6), clear: !!mat.transparent && mat.opacity < 0.9, pos, nor, idx };
      if (total > BUDGET && tris > 300) part = collapse(part, size / 1500);
      sum += part.idx.length / 3;
      parts.push(part);
    }
    for (let h = size / 1000, k = 0; sum > BUDGET && k < 6; k++, h *= 1.6) {
      parts = parts.map(p => (p.idx.length > 900 ? collapse(p, h) : p));
      sum = parts.reduce((s, p) => s + p.idx.length / 3, 0);
    }

    // ขอบเขตบนระนาบพื้น
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const p of parts) for (let i = 0; i < p.pos.length; i += 3) {
      x0 = Math.min(x0, p.pos[i]); x1 = Math.max(x1, p.pos[i]); z0 = Math.min(z0, p.pos[i + 2]); z1 = Math.max(z1, p.pos[i + 2]);
    }
    if (!(x1 >= x0)) return false;
    const cs = Math.max(x1 - x0, z1 - z0, 1e-3) / CELLS, nx = Math.floor((x1 - x0) / cs) + 1, nz = Math.floor((z1 - z0) / cs) + 1;

    const T = new Float32Array(sum * 9), owner = new Uint32Array(sum), start = new Uint32Array(nx * nz + 1);
    const chunks = new Map();
    let t = 0;
    parts.forEach((p, pi) => {
      const seen = new Map();
      const rgb = [p.color.r, p.color.g, p.color.b].map(c => Math.round(Math.min(1, c) * 255));
      for (let i = 0; i < p.idx.length; i += 3, t++) {
        let cx = 0, cz = 0;
        for (let k = 0; k < 3; k++) {
          const a = p.idx[i + k] * 3;
          T[t * 9 + k * 3] = p.pos[a]; T[t * 9 + k * 3 + 1] = p.pos[a + 1]; T[t * 9 + k * 3 + 2] = p.pos[a + 2];
          cx += p.pos[a] / 3; cz += p.pos[a + 2] / 3;
        }
        owner[t] = pi;
        const key = (p.clear ? 1000 : 0) + Math.min(CHUNKS - 1, Math.floor((cx - x0) / (x1 - x0 + 1e-6) * CHUNKS)) * CHUNKS + Math.min(CHUNKS - 1, Math.floor((cz - z0) / (z1 - z0 + 1e-6) * CHUNKS));
        let c = chunks.get(key);
        if (!c) chunks.set(key, c = { P: [], N: [], C: [], I: [], clear: p.clear });
        let re = seen.get(key);
        if (!re) seen.set(key, re = new Map());
        for (let k = 0; k < 3; k++) {
          const s = p.idx[i + k];
          let q = re.get(s);
          if (q === undefined) {
            q = c.P.length / 3; re.set(s, q);
            for (let d = 0; d < 3; d++) { c.P.push(p.pos[s * 3 + d]); c.N.push(Math.round(p.nor[s * 3 + d] * 127)); c.C.push(rgb[d]); }
          }
          c.I.push(q);
        }
      }
    });

    // ตารางช่อง: ช่องไหนมีสามเหลี่ยมอะไรบ้าง
    const span = i => {
      const o = i * 9;
      const a = Math.min(T[o], T[o + 3], T[o + 6]), b = Math.max(T[o], T[o + 3], T[o + 6]), c = Math.min(T[o + 2], T[o + 5], T[o + 8]), d = Math.max(T[o + 2], T[o + 5], T[o + 8]);
      return [Math.floor((a - x0) / cs), Math.min(nx - 1, Math.floor((b - x0) / cs)), Math.floor((c - z0) / cs), Math.min(nz - 1, Math.floor((d - z0) / cs))];
    };
    for (let i = 0; i < sum; i++) { const [a, b, c, d] = span(i); for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) start[z * nx + x + 1]++; }
    for (let i = 0; i < nx * nz; i++) start[i + 1] += start[i];
    const fill = start.slice(), items = new Uint32Array(start[nx * nz]);
    for (let i = 0; i < sum; i++) { const [a, b, c, d] = span(i); for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) items[fill[z * nx + x]++] = i; }
    data = { T, owner, start, items, x0, z0, cs, nx, nz, tris: sum, meshes: parts.map(p => p.mesh), boxes: parts.map(p => {
      const b = new THREE.Box3();
      for (let i = 0; i < p.pos.length; i += 3) b.expandByPoint(v.set(p.pos[i], p.pos[i + 1], p.pos[i + 2]));
      return b;
    }) };

    group = new THREE.Group();
    group.name = 'vr-lite-scene';
    group.matrixAutoUpdate = false;
    // วัสดุแบบคำนวณแสงต่อจุด ถูกกว่าวัสดุปกติหลายเท่า · DoubleSide เพราะผู้ใช้เดินเข้าไปในถังได้
    const solid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const glass = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.35, depthWrite: false });
    for (const c of chunks.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c.P), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(c.N), 3, true));
      g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(c.C), 3, true));
      g.setIndex(new THREE.BufferAttribute(c.P.length / 3 > 65535 ? new Uint32Array(c.I) : new Uint16Array(c.I), 1));
      const mesh = new THREE.Mesh(g, c.clear ? glass : solid);
      mesh.raycast = () => {};
      group.add(mesh);
    }
    builtFor = model;
    return true;
  }

  function dispose() {
    if (group) {
      if (group.parent) group.parent.remove(group);
      group.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); });
    }
    group = null; builtFor = null; data = null;
    highlight(null);
  }

  const model = () => (typeof factoryModel !== 'undefined' ? factoryModel : null);

  // เตรียมฉากเบาให้พร้อมก่อนใส่แว่น · quick = ทำเฉพาะที่ไม่กินแรงเครื่อง (เรียกตอนผู้ใช้ยังใช้จอปกติอยู่)
  function prepare(quick) {
    const m = model();
    if (!m || builtFor === m || pending) return pending || Promise.resolve();
    const url = variantFor(currentSceneModelUrl, currentSceneModelName);
    const heavy = meshesOf(m).reduce((s, c) => s + triCount(c.geometry), 0) > BUDGET;
    if (!heavy) { build(m, m, null); return Promise.resolve(); }
    if (!url) { if (!quick) build(m, m, null); return Promise.resolve(); }
    pending = new Promise((res, rej) => getLoaderForFile('vr.glb').load(url, res, undefined, rej)).then(gltf => {
      if (model() !== m) return;                       // ระหว่างโหลดมีคนเปลี่ยนโมเดล
      const names = new Map();
      meshesOf(m).forEach(c => names.set(c._original3DName || c.name, c));
      const lite = meshesOf(gltf.scene);
      if (lite.some(c => !names.has(c.name))) { if (!quick) build(m, m, null); return; }   // คนละโมเดลกัน ห้ามใช้แทน
      build(m, gltf.scene, names);
      lite.forEach(c => { c.geometry.dispose(); c.material.dispose(); });
    }).catch(err => {
      console.warn('[VR] โหลดฉากเบาไม่สำเร็จ ใช้โมเดลเดิมยุบแทน:', err);
      if (!quick && model() === m) build(m, m, null);
    }).then(() => { pending = null; });
    return pending;
  }

  // เรียกทุกเฟรมตอนอยู่ใน VR: ถอดโมเดลเต็มออกจากฉาก ใช้ฉากเบาแทน (เผื่อมีคนเปลี่ยน/ย้ายโมเดลระหว่างนั้นด้วย)
  function tick() {
    const m = model();
    if (!m) { if (group) dispose(); return; }
    if (builtFor !== m) { m.visible = false; prepare(false); }
    if (builtFor !== m || !group) return;
    if (m.parent) { m.visible = true; m.parent.remove(m); detached = m; }
    if (!group.parent) scene.add(group);
    m.updateMatrix();
    if (!group.matrix.equals(m.matrix)) { m.updateMatrixWorld(true); group.matrix.copy(m.matrix); group.matrixWorldNeedsUpdate = true; }
  }

  function leave() {
    const m = model();
    if (m) { m.visible = true; if (detached === m && !m.parent) scene.add(m); }
    detached = null;
    if (group && group.parent) group.parent.remove(group);
    highlight(null);
  }

  // ---------- ยิงรังสี ----------
  const _inv = new THREE.Matrix4(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
  // คืนสิ่งแรกที่โดน { distance, point, up, mesh } · up = หงายแค่ไหน (1 = พื้นราบ)
  function ray(origin, dir, far) {
    if (!data || !group) return null;
    const { T, start, items, x0, z0, cs, nx, nz } = data;
    _inv.copy(group.matrix).invert();
    _o.copy(origin).applyMatrix4(_inv);
    _d.copy(origin).add(dir).applyMatrix4(_inv).sub(_o);       // ไม่ปรับความยาว ระยะ t จึงเป็นหน่วยของโลกตรงๆ
    // ตัดช่วงที่อยู่นอกตาราง
    let t0 = 0, t1 = far;
    for (const [o, d, lo, hi] of [[_o.x, _d.x, x0, x0 + nx * cs], [_o.z, _d.z, z0, z0 + nz * cs]]) {
      if (Math.abs(d) < 1e-12) { if (o < lo || o > hi) return null; continue; }
      const a = (lo - o) / d, b = (hi - o) / d;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 > t1) return null;
    const clamp = (v, n) => Math.max(0, Math.min(n - 1, v));
    let cx = clamp(Math.floor((_o.x + _d.x * t0 - x0) / cs), nx), cz = clamp(Math.floor((_o.z + _d.z * t0 - z0) / cs), nz);
    const sx = Math.sign(_d.x), sz = Math.sign(_d.z);
    const next = (o, d, s, c, lo) => (Math.abs(d) < 1e-12 ? Infinity : (lo + (c + (s > 0 ? 1 : 0)) * cs - o) / d);
    let best = t1 + 1e-6, hit = -1, hitUp = 0;
    for (;;) {
      const tx = next(_o.x, _d.x, sx, cx, x0), tz = next(_o.z, _d.z, sz, cz, z0), cell = cz * nx + cx;
      for (let i = start[cell]; i < start[cell + 1]; i++) {
        const o = items[i] * 9;
        const ax = T[o], ay = T[o + 1], az = T[o + 2], e1x = T[o + 3] - ax, e1y = T[o + 4] - ay, e1z = T[o + 5] - az, e2x = T[o + 6] - ax, e2y = T[o + 7] - ay, e2z = T[o + 8] - az;
        const px = _d.y * e2z - _d.z * e2y, py = _d.z * e2x - _d.x * e2z, pz = _d.x * e2y - _d.y * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det === 0) continue;
        const f = 1 / det, qx = _o.x - ax, qy = _o.y - ay, qz = _o.z - az, u = (qx * px + qy * py + qz * pz) * f;
        if (u < 0 || u > 1) continue;
        const rx = qy * e1z - qz * e1y, ry = qz * e1x - qx * e1z, rz = qx * e1y - qy * e1x, w = (_d.x * rx + _d.y * ry + _d.z * rz) * f;
        if (w < 0 || u + w > 1) continue;
        const t = (e2x * rx + e2y * ry + e2z * rz) * f;
        if (t < 0 || t >= best) continue;
        _e1.set(e1x, e1y, e1z); _e2.set(e2x, e2y, e2z);
        hitUp = Math.abs(_n.crossVectors(_e1, _e2).normalize().y);        // โมเดลหมุนได้แค่รอบแกนตั้ง ค่านี้จึงใช้ได้เลย
        best = t; hit = items[i];
      }
      const out = Math.min(tx, tz);
      if (best <= out || out > t1) break;
      if (tx < tz) cx += sx; else cz += sz;
      if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) break;
    }
    if (hit < 0) return null;
    return { distance: best, point: origin.clone().addScaledVector(dir, best), up: hitUp, mesh: data.meshes[data.owner[hit]] || null };
  }

  // ---------- จุดเริ่ม ----------
  // จุดเกิดของโลกอยู่ห่างโรงงานหลายร้อยเมตร บนจอยังเห็นภาพรวม แต่ในแว่นคือทุ่งโล่งที่เดินแล้วภาพไม่เปลี่ยน
  // คืน { point, target } ที่ยืนเห็นอุปกรณ์ชิ้นใหญ่ตรงหน้า · null = อยู่ใกล้อุปกรณ์อยู่แล้ว หรือหาไม่ได้
  const _down = new THREE.Vector3(0, -1, 0);
  function viewpoint(from) {
    if (!data || !group) return null;
    const m = model();
    if (m) { m.updateMatrix(); group.matrix.copy(m.matrix); }      // เรียกได้ก่อนเข้า VR ตำแหน่งโมเดลจึงต้องล่าสุด
    const big = [];
    for (const local of data.boxes) {
      if (local.isEmpty()) continue;
      const b = local.clone().applyMatrix4(group.matrix), size = b.getSize(new THREE.Vector3()), wide = Math.max(size.x, size.z);
      if (size.y < 4 || wide > 70) continue;           // พื้น ถนน หรือท่อที่รวมเป็นชิ้นเดียวทั้งโรงงาน
      const at = b.getCenter(new THREE.Vector3());
      if (Math.hypot(at.x - from.x, at.z - from.z) - wide / 2 < 40) return null;
      big.push({ at, wide, top: b.max.y, bulk: size.y * wide });
    }
    // ชิ้นใหญ่ที่มีเพื่อนบ้านใหญ่ๆ เยอะ = กลางโรงงาน
    big.forEach(a => { a.score = big.reduce((n, b) => n + (Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z) < 80 ? Math.min(b.bulk, 1200) : 0), 0) + Math.min(a.bulk, 1200) * 4; });
    big.sort((a, b) => b.score - a.score);
    const o = new THREE.Vector3(), d = new THREE.Vector3();
    const floor = (x, z, top) => { const h = ray(o.set(x, top, z), _down, 80); return h && h.up > 0.8 ? h.point : null; };
    for (const a of big.slice(0, 12)) for (const gap of [12, 18, 8]) for (let k = 0; k < 24; k++) {
      const w = k * Math.PI / 12, x = a.at.x + Math.cos(w) * (a.wide / 2 + gap), z = a.at.z + Math.sin(w) * (a.wide / 2 + gap);
      const p = floor(x, z, a.top + 5);
      if (!p || p.y > a.at.y) continue;                 // บนหลังคาไม่เอา
      if (![[2, 0], [-2, 0], [0, 2], [0, -2]].every(([i, j]) => { const q = floor(x + i, z + j, a.top + 5); return q && Math.abs(q.y - p.y) < 0.4; })) continue;
      // มองตรงไปต้องไม่มีอะไรบังใกล้ๆ และเห็นของจริงในระยะไม่ไกล
      d.set(a.at.x - x, 0, a.at.z - z).normalize();
      const see = ray(o.set(x, p.y + 1.6, z), d, 60);
      if (see && see.distance > 5 && see.distance < 45) return { point: p, target: a.at };
    }
    return null;
  }

  // ชิ้นที่เลือกอยู่: ระบายทับด้วยสีฟ้า (ชิ้นที่ละเอียดมากไม่ระบาย เพราะจะดึงโมเดลเต็มกลับมาวาด)
  function highlight(mesh) {
    if (glow) { if (glow.parent) glow.parent.remove(glow); glow.material.dispose(); glow = null; }
    if (!mesh || triCount(mesh.geometry) > 30000) return;
    mesh.updateWorldMatrix(true, false);
    glow = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({
      color: 0x549CFC, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    }));
    glow.matrixAutoUpdate = false;
    glow.matrix.copy(mesh.matrixWorld);
    glow.raycast = () => {};
    scene.add(glow);
  }

  return { sourceFor, prepare, tick, leave, ray, viewpoint, highlight, stats: () => data && { tris: data.tris, draws: group.children.length } };
})();
