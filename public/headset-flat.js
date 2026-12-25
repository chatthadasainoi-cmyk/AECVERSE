/* ============================================================
   เดินในโลก 3D ตอนเปิดเป็นหน้าเว็บธรรมดาในแว่น (ยังไม่ได้เข้าโหมด VR)
   ในแว่นไม่มีคีย์บอร์ด และเบราว์เซอร์ส่งจอยมาเป็น "การเลื่อนหน้า" ไม่ใช่การเดิน จึงต้องแปลงเอง
     กดที่พื้น      -> เดินไปตรงนั้น (app.js เรียก floorPoint)
     ดันจอยของแว่น  -> เดิน/หัน
     จอยวงกลมบนจอ  -> mobile-world.js เปิดให้แล้วด้วย class aec-touch
   เครื่องอื่นไม่ทำอะไรเลย
   ============================================================ */
window.AecHeadset = (function () {
  'use strict';
  const on = document.documentElement.classList.contains('aec-headset');
  const flat = () => on && !lobbyActive && !VIEWER_MODE && !window.AEC_XR_ACTIVE && !!avatarModel;

  // จุดบนพื้นที่ชี้อยู่ · null = ชี้โดนอุปกรณ์ ให้เปิดข้อมูลตามเดิม
  const _n = new THREE.Vector3(), _m = new THREE.Matrix3(), _p = new THREE.Vector3();
  function floorPoint(ray, hit) {
    if (!flat()) return null;
    const feet = avatarModel.position.y - (avatarFootDrop === null ? 0.9 : avatarFootDrop);
    if (hit) {
      if (!hit.face) return null;
      _n.copy(hit.face.normal).applyMatrix3(_m.getNormalMatrix(hit.object.matrixWorld)).normalize();
      return Math.abs(_n.y) > 0.8 && Math.abs(hit.point.y - feet) < 1.5 ? hit.point : null;
    }
    const d = ray.direction.y < -0.02 ? (feet - ray.origin.y) / ray.direction.y : 0;
    return d > 0 && d < 200 ? _p.copy(ray.origin).addScaledVector(ray.direction, d) : null;
  }
  if (!on) return { floorPoint };

  // ---------- จอยของแว่น ----------
  let until = 0, held = false;
  function push(x, y) {          // y ลบ = ดันไปข้างหน้า
    cancelAutoWalk();
    const turn = Math.abs(x) > Math.abs(y);
    moveStatus.forward = !turn && y < 0; moveStatus.backward = !turn && y > 0;
    moveStatus.left = turn && x < 0; moveStatus.right = turn && x > 0;
    held = true;
    until = performance.now() + 220;      // การเลื่อนมาเป็นจังหวะ ต้องค้างไว้ข้ามช่วงว่างระหว่างจังหวะ
  }
  window.addEventListener('wheel', e => {
    if (!flat() || viewMode === 'top' || e.target !== renderer.domElement || (!e.deltaX && !e.deltaY)) return;
    e.preventDefault();
    e.stopImmediatePropagation();         // ไม่ให้กลายเป็นการซูมกล้อง
    push(e.deltaX, e.deltaY);
  }, { capture: true, passive: false });
  // จุดเกิดอยู่ไกลโรงงานหลายร้อยเมตร เริ่มข้างอุปกรณ์เหมือนใน VR (ครั้งแรกของแต่ละโมเดล)
  let placedFor = null, tries = 0;
  function arrive() {
    if (!factoryModel || placedFor === factoryModel || !window.AecVrScene) return;
    if (!AecVrScene.stats()) { if (tries++ % 60 === 0) AecVrScene.prepare(false); return; }
    placedFor = factoryModel;
    const v = AecVrScene.viewpoint(avatarModel.position);
    if (!v) return;
    cancelAutoWalk();
    avatarModel.position.set(v.point.x, v.point.y + (avatarFootDrop === null ? 0.9 : avatarFootDrop), v.point.z);
    avatarModel.rotation.y = Math.atan2(v.point.x - v.target.x, v.point.z - v.target.z);
    groundSnapped = false;
    avatarModel.updateMatrixWorld(true);        // กล้องคิดจากตำแหน่งนี้ ไม่อัปเดตก่อนจะไปตั้งที่เดิม
    gcAnchoring = true; gcHaveLast = false; gcSpeed = 0;
    resetCameraToAvatar();
  }
  addTicker(() => {
    if (flat()) {
      arrive();
      let pads = [];
      try { pads = Array.from((navigator.getGamepads && navigator.getGamepads()) || []); } catch (e) { /* ไม่อนุญาต */ }
      for (const g of pads) {
        if (!g || !g.axes || g.axes.length < 2) continue;
        const k = g.axes.length > 3 && Math.hypot(g.axes[2], g.axes[3]) > Math.hypot(g.axes[0], g.axes[1]) ? 2 : 0;
        if (Math.hypot(g.axes[k], g.axes[k + 1]) > 0.35) { push(g.axes[k], g.axes[k + 1]); break; }
      }
    }
    if (held && performance.now() > until) {
      held = false;
      moveStatus.forward = moveStatus.backward = moveStatus.left = moveStatus.right = false;
    }
  }, 'headset-flat');

  return { floorPoint };
})();
