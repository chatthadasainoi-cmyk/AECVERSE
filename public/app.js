// ════════════════════════════════════════════════════════════════════════
// BIOGAS DIGITAL TWIN — REWORK PROTOTYPE (v2)
// ────────────────────────────────────────────────────────────────────────
// สถาปัตยกรรมใหม่: ทุกฟังก์ชันถูกประกาศ "ครั้งเดียว" เรียงลำดับตามการทำงานจริง
// ไม่มีการ monkey-patch ทับ renderer.render / buildColliders / highlightAndShowWorkflow
// ซ้ำหลายชั้นแบบเวอร์ชันเดิม (ซึ่งเป็นสาเหตุหลักที่ทำให้ระบบ "ค้าง/ติดขัด" —
// เพราะถ้าฟังก์ชันที่ถูกห่อไว้ชั้นในสุด throw error หนึ่งจุด การ render เฟรมนั้นทั้งเฟรมจะพังทันที)
// แทนที่ด้วย animate() loop เดียว เรียกแต่ละระบบย่อยผ่าน safeCall() ที่ดัก error
// ไม่ให้ระบบหนึ่งล้มแล้วลากทั้งแอปตายไปด้วย
// ════════════════════════════════════════════════════════════════════════

// ============================================================
// การเชื่อมต่อ Supabase
// ประกาศไว้บนสุดเพราะโค้ดข้างล่างหลายจุดต้องใช้ตั้งแต่ตอนเปิดหน้า
// (เดิมอยู่กลางไฟล์ ใครเรียกก่อนถึงบรรทัดนั้นจะได้ ReferenceError เงียบๆ)
// ============================================================
const SUPABASE_URL = 'https://hzlokmixfkfrmkuucfhg.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh6bG9rbWl4Zmtmcm1rdXVjZmhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI1NzA5NTUsImV4cCI6MjA5ODE0Njk1NX0.DSj0c7XN979948Iq5rGmWqI9ddcbg56OmfKFin--Luo';
const SUPABASE_BUCKET = 'models';

// อ่าน access token ของคนที่ล็อกอินอยู่
// หน้าแอดมินโหลด supabaseClient.js มาแล้วจึงมีตัวแปร supabaseClient แต่หน้าโลก 3D
// (index.html) ไม่ได้โหลดไฟล์นั้น เดิมโค้ดดูแค่ supabaseClient จึงไม่เคยได้ token ในโลก 3D
// ผลคือ server ไม่รู้ว่าเป็นใคร ไม่ส่งร่างส่วนตัวมาให้ ผู้ใช้เลยกลับไปใส่ร่างเริ่มต้นทุกครั้ง
let _aecSbFallback = null;
// client ตัวเดียวของหน้านี้ (สร้างซ้ำหลายตัวแล้ว Supabase จะเตือน Multiple GoTrueClient)
// quiz-popup.js ใช้ตัวนี้บันทึกประวัติแบบทดสอบ
window.aecSupabaseClient = function () {
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (!_aecSbFallback) {
        if (!window.supabase || typeof window.supabase.createClient !== 'function') return null;
        _aecSbFallback = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
    return _aecSbFallback;
};
// โหมดตัวอย่าง (?guest=1): เดินชมได้โดยไม่ล็อกอิน ต่อ server แบบผู้ชม ไม่ส่งอะไรออกไปเลย (ดู guest.js)
const GUEST_MODE = new URLSearchParams(location.search).get('guest') === '1' && new URLSearchParams(location.search).get('mode') !== 'viewer';
window.AEC_GUEST = GUEST_MODE;
async function aecAuthHeaders() {
    const token = await aecAccessToken();
    if (!token) throw new Error('ต้องเข้าสู่ระบบก่อน');
    return { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
}
async function aecAccessToken() {
    if (window.AEC_GUEST) return null;      // โหมดตัวอย่าง = ไม่ใช้บัญชีใดๆ
    try {
        const client = window.aecSupabaseClient();
        if (!client) return null;
        const { data } = await client.auth.getSession();
        return data?.session?.access_token || null;
    } catch (err) {
        console.warn('[AUTH] อ่าน session ไม่สำเร็จ:', err);
        return null;
    }
}

// ============================================================
// 0. UTIL
// ============================================================
function safeCall(fn, label) {
    try { fn(); } catch (err) {
        console.error(`[SAFE-CALL FAIL] ${label}:`, err);
    }
}
function $(id) { return document.getElementById(id); }
function hexToRgb(hex) {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return `${r},${g},${b}`;
}

// โหมด viewer: ไม่มี avatar/ตัวละคร — ใช้สำหรับฝัง iframe ในหน้า Digital Twin
// (Dashboard-style inspection view) แยกจากประสบการณ์ multiplayer เดิมที่ index.html
// ยังทำงานตามปกติทุกอย่างถ้าไม่มี ?mode=viewer ต่อท้าย URL
const VIEWER_MODE = new URLSearchParams(window.location.search).get('mode') === 'viewer';
if (VIEWER_MODE) {
    // watcher ดูอย่างเดียว: ไม่มีตัวละคร ไม่มีแชท/ไมค์ (server ก็บล็อกอยู่แล้ว — ซ่อน UI ให้ตรงกัน)
    ['multiplayer-panel', 'mobile-controls-container', 'hud-multiplayer', 'hud-reset-camera', 'freelook-btn', 'hud-jump', 'hud-voice', 'hud-chat', 'chat-overlay', 'view-dock']
        .forEach(id => { const el = $(id); if (el) el.style.display = 'none'; });
}
// โหมดตัวอย่างบนหน้า Login (?mode=viewer&preview=1): เห็นแค่ฉาก 3D เต็มกรอบ ไม่มี UI ใดๆ
// กล้องวนรอบโรงงานไปเรื่อยๆ (ใช้การวนชุดเดียวกับหน้าล็อบบี้) โดยไม่มีกล่องเริ่มสำรวจ/ฉากเบลอ
// ต้องติดคลาสก่อนสร้าง renderer ด้านล่าง เพื่อให้ขนาด canvas เริ่มต้นเป็นขนาดเต็มกรอบ
const PREVIEW_MODE = VIEWER_MODE && new URLSearchParams(window.location.search).get('preview') === '1';
if (PREVIEW_MODE) {
    const st = document.createElement('style');
    st.textContent = '#canvas-container{position:fixed !important;inset:0 !important;width:100vw !important;height:100vh !important;z-index:2147483000 !important;}'
        + '#canvas-container > :not(canvas){display:none !important;}'
        + 'body.aec-preview{overflow:hidden !important;}';
    document.head.appendChild(st);
    document.body.classList.add('aec-preview');
}

// ============================================================
// 1. SCENE / CAMERA / RENDERER
// ============================================================
const scene = new THREE.Scene();
// ไม่ใส่ fog แล้ว — เดิมหมอกทำให้ของไกลจางหายเป็นสีดำ พอซูมออกดูภาพรวมทั้งโรงงาน
// ฉากจะมืดลงจนดูอะไรไม่ออก ตอนนี้เห็นชัดเท่ากันทุกระยะ

const canvasContainer = $('canvas-container');
// far ต้องไกลกว่ารัศมีโดมท้องฟ้า ไม่งั้นโดมจะอยู่นอกระยะมองแล้วไม่ถูกวาดเลย (ฉากกลายเป็นสีดำ)
const camera = new THREE.PerspectiveCamera(60, canvasContainer.clientWidth / canvasContainer.clientHeight, 0.1, 6000);
camera.position.set(0, 6, 12);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(canvasContainer.clientWidth, canvasContainer.clientHeight);

// ============================================================
// การแสดงสีให้ถูกต้อง — สำคัญกับโมเดล glTF ทุกตัว
//
// glTF เก็บสีเป็น sRGB แต่ค่าเริ่มต้นของ three.js r128 คือ LinearEncoding
// ถ้าไม่ตั้งตรงนี้ โมเดลทุกตัวจะออกมามืดกว่าความเป็นจริง
// วัดจริงกับโมเดลโรงงานในแสงชุดนี้: ความสว่างเฉลี่ยของภาพ 162.1 -> 184.1 จาก 255
// ยิ่งโมเดลที่วัสดุสีเข้ม ผลยิ่งชัด (เคยวัดได้ 6.3 -> 22.1 กับโมเดลที่วัสดุเกือบดำทั้งตัว)
// ============================================================
renderer.outputEncoding = THREE.sRGBEncoding;

canvasContainer.appendChild(renderer.domElement);

const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08; // GAME FEEL ข้อ 2: นุ่มขึ้นเล็กน้อย (เดิม 0.05) — ส่วนที่เหลือของกล้องอยู่ในหัวข้อ "GAME FEEL camera"
controls.minDistance = 0.5;
controls.maxDistance = 3000; // เดิม 400 — โรงงานกว้างหลายร้อยเมตร ถอยไม่พอเห็นภาพรวม
                             // 3000 ม. ยังอยู่ในระยะที่กล้องมองเห็น (camera.far = 6000)

// แสงชุดนี้ปรับให้เข้ากับฉากท้องฟ้าสว่าง — ของเดิมตั้งไว้สำหรับพื้นหลังดำ
// พอเปลี่ยนเป็นท้องฟ้าแล้วโมเดลจะดูทึบดำตัดกับฟ้าสว่างจนดูไม่ออก
scene.add(new THREE.AmbientLight(0xffffff, 0.75));
scene.add(new THREE.HemisphereLight(0xbcd4ff, 0x6b7280, 0.85)); // สีล่างเป็นเทาโทนพื้นดิน ไม่ใช่ดำสนิท
const dirLight = new THREE.DirectionalLight(0xffffff, 1.25);
dirLight.position.set(10, 20, 10);
scene.add(dirLight);

// ============================================================
// ท้องฟ้า — โดมทรงกลมใบใหญ่ไล่สีจากขอบฟ้าขึ้นไปหาจุดสูงสุด
// วาดด้วย shader ในตัว ไม่ต้องโหลดไฟล์ภาพหรือไลบรารีเพิ่ม จึงไม่มีอะไรให้โหลดช้า
// side: BackSide = มองจากข้างในโดม, depthWrite: false = ไม่บังวัตถุอื่นในฉาก
// ============================================================
const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(4000, 32, 16),
    new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
            topColor: { value: new THREE.Color(0x2a6fb5) },     // ฟ้าเข้มด้านบน
            midColor: { value: new THREE.Color(0x8fc4e8) },     // ฟ้าอ่อนกลางท้องฟ้า
            bottomColor: { value: new THREE.Color(0xdfe9f2) },  // ขาวนวลใกล้ขอบฟ้า
            offset: { value: 120.0 },
            exponent: { value: 0.7 }
        },
        vertexShader: `
            varying vec3 vWorldPosition;
            void main() {
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorldPosition = wp.xyz;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            uniform vec3 topColor; uniform vec3 midColor; uniform vec3 bottomColor;
            uniform float offset; uniform float exponent;
            varying vec3 vWorldPosition;
            void main() {
                float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
                float t = pow(max(h, 0.0), exponent);
                // ไล่ 2 ช่วง: ขอบฟ้า -> กลางฟ้า -> ยอดฟ้า ให้ดูเป็นธรรมชาติกว่าไล่สีเดียวรวด
                vec3 col = h < 0.0 ? bottomColor : mix(mix(bottomColor, midColor, smoothstep(0.0, 0.35, t)), topColor, smoothstep(0.3, 1.0, t));
                gl_FragColor = vec4(col, 1.0);
            }`
    })
);
skyDome.frustumCulled = false;
scene.add(skyDome);


// หมายเหตุ: เดิมมี "จานพื้นสีเข้ม" (รัศมี 80) + กริด 60x60 วางไว้เป็นพื้น
// แต่มันสร้างขอบวงกลมชัดๆ ล้อมฉากไว้เหมือนกำแพงกั้น พอเปลี่ยนเป็นท้องฟ้าแล้วยิ่งเห็นขอบชัด
// จึงเอาออกทั้งคู่ ให้โมเดลโรงงานเป็นพื้นจริงและมองได้ไกลไม่มีขอบตัด
//
// แต่ยังต้องมี "ระนาบพื้น" ไว้ให้เรย์ยิงโดน (เครื่องมือวัดระยะ + คลิกวางจุดบนพื้น)
// จึงเหลือไว้เป็นระนาบใสสนิท มองไม่เห็นแต่ raycast โดน (ใช้ opacity 0 ไม่ใช่ visible:false
// เพราะวัตถุที่ visible:false จะไม่ถูกนับตอน raycast)
const groundPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 4000),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
);
groundPlane.rotation.x = -Math.PI / 2;
groundPlane.position.y = -0.02;
scene.add(groundPlane);

// GAME FEEL ข้อ 4: resize + ResizeObserver ยิงคู่กัน ถ้าขนาดและ DPR ไม่เปลี่ยนไม่ต้อง setSize ซ้ำ (setSize จัดสรร framebuffer ใหม่)
let lastFitW = 0, lastFitH = 0, lastFitPR = 0;
function fitRendererToContainer() {
    if (window.AEC_XR_ACTIVE) return; // แว่น VR คุมขนาดเอง (three ปฏิเสธ setSize ตอน presenting อยู่แล้ว)
    const w = canvasContainer.clientWidth, h = canvasContainer.clientHeight;
    if (!w || !h) return; // ยัง layout ไม่เสร็จ — ResizeObserver จะเรียกซ้ำเองเมื่อได้ขนาดจริง
    const pr = Math.min(window.devicePixelRatio || 1, 1.5); // เพดาน 1.5 ตามเดิม (บรรทัดตั้งค่าเริ่มต้นด้านบน)
    if (w === lastFitW && h === lastFitH && pr === lastFitPR) return;
    lastFitW = w; lastFitH = h; lastFitPR = pr;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr);
    renderer.setSize(w, h);
}
window.addEventListener('resize', fitRendererToContainer);
// เฝ้าดูขนาด container ตรงๆ — กันเคส canvas เกิดตอน container กว้าง 0
// (เช่นอยู่ใน iframe ที่ยังจัด layout ไม่เสร็จ) แล้วค้างเป็นจอดำถาวร
if (window.ResizeObserver) new ResizeObserver(fitRendererToContainer).observe(canvasContainer);

// ============================================================
// หน่วยแรงดัน — โรงงานก๊าซชีวภาพทำงานที่หลักมิลลิบาร์ ไม่ใช่บาร์
// ข้อมูลชิ้นส่วนบางรายการถูกพิมพ์ไว้ตั้งแต่ตอนที่ยังใช้หน่วย bar และเก็บอยู่บนเซิร์ฟเวอร์
// จึงแปลงป้ายหน่วยตอนรับข้อมูลเข้ามา ไม่ต้องไปไล่แก้ทีละรายการในฐานข้อมูล
// แปลงเฉพาะ 'ตัวเลข + bar' ที่เป็นหน่วยจริงๆ ไม่แตะคำอื่นที่บังเอิญมี bar อยู่ข้างใน
const PRESSURE_UNIT_RE = /(\d(?:[\d.,]*\d)?)\s*(mbar\b|bar\b|มิลลิบาร์|บาร์)/gi;
function fixPressureUnits(text) {
    if (typeof text !== 'string' || !text) return text;
    return text.replace(PRESSURE_UNIT_RE, (m, num, unit) => {
        if (/^m/i.test(unit) || unit.indexOf('มิลลิ') === 0) return m;   // เป็นมิลลิบาร์อยู่แล้ว
        return num + ' ' + (/^bar/i.test(unit) ? 'mbar' : 'มิลลิบาร์');
    });
}
function fixRecordUnits(rec) {
    if (!rec || typeof rec !== 'object') return rec;
    if (typeof rec.desc === 'string') rec.desc = fixPressureUnits(rec.desc);
    if (typeof rec.tagText === 'string') rec.tagText = fixPressureUnits(rec.tagText);
    if (Array.isArray(rec.steps)) rec.steps = rec.steps.map(fixPressureUnits);
    return rec;
}

// ============================================================
// 2. SAFETY DATABASE — ตามคู่มือ "Interactive Biogas Safety Standard Metaverse"
// requiresPPE: true  => จุดนี้จะมีวงกลมเตือน PPE รัศมี 15 เมตร (REQ 5)
// ============================================================
const workflowDatabase = {
    "default": {
        name: "โครงสร้างทั่วไป",
        desc: "พื้นที่ส่วนสนับสนุนและโครงสร้างทั่วไปภายในสถานประกอบการแก๊สชีวภาพ",
        tagText: "🛡️ พื้นที่ทั่วไป — โปรดปฏิบัติตามป้ายเตือนใกล้เคียง",
        colorClass: "tag-blue", requiresPPE: false,
        steps: ["🛡️ สวมใส่เครื่องตรวจวัดก๊าซรั่วพกพา (4-Gas Detector)", "🔒 ปฏิบัติตามระบบ LOTO อย่างเคร่งครัดก่อนเปิดฝาบำรุงรักษา"]
    },
    "manhole": {
        name: "ปากบ่อแมนโฮล (Manhole) — หลังคาถังหมัก",
        desc: "จุดเข้าออกของพื้นที่อับอากาศบนหลังคาถังหมัก ห้ามเปิดหรือเข้าโดยไม่ได้รับอนุญาตจากผู้ควบคุมงานเด็ดขาด",
        tagText: "⚠️ อันตราย! ที่อับอากาศ ห้ามเข้าโดยไม่ได้รับอนุญาต",
        colorClass: "tag-red", requiresPPE: true,
        steps: ["⚠️ พื้นที่อับอากาศอันตรายสูงสุด (Confined Space) ต้องมีใบอนุญาตทำงานเท่านั้น", "🪪 ต้องผ่านการอบรม Confined Space Entry และมีผู้เฝ้าระวัง (Standby Man)", "🚫 ห้ามเปิดฝาแมนโฮลโดยไม่มีการตรวจวัดก๊าซก่อนเข้า"]
    },
    "tank": {
        name: "บ่อหมักและโดมเก็บก๊าซ (Digester Tank)",
        desc: "ระบบถังหมักแบบ CSTR ปิดคลุมด้วยผ้าใบแรงดันสูง (HDPE Layer) ภายในเป็นพื้นที่ Ex-Zone 0 ที่มีก๊าซไวไฟสะสมตลอดเวลา",
        tagText: "🔴 EX-ZONE 0: พื้นที่มีก๊าซไวไฟตลอดเวลา ห้ามเกิดประกายไฟเด็ดขาด",
        colorClass: "tag-red", requiresPPE: true,
        steps: ["🔴 EX-ZONE 0: ห้ามประกายไฟ อุปกรณ์ไฟฟ้าต้องเป็นชนิด Explosion-Proof", "📏 ระยะร่น 30 เมตรจากแนวเขตที่ดินตามข้อกำหนด", "🧯 ห้ามนำแหล่งกำเนิดประกายไฟทุกชนิดเข้าใกล้พื้นที่"]
    },
    "pvrv": {
        name: "จุดเชื่อมต่อ PVRV (Pressure/Vacuum Relief Valve)",
        desc: "รอยต่อท่อระหว่างฐานหลังคาบ่อหมักกับอุปกรณ์นิรภัย PVRV ห้ามมีสิ่งกีดขวางทางออกของก๊าซเด็ดขาด",
        tagText: "❌ ห้ามติดตั้งวาล์วปิดกั้น (Isolation Valve) คั่นกลางบ่อหมักกับ PVRV โดยเด็ดขาด!",
        colorClass: "tag-red", requiresPPE: true,
        steps: ["❌ ห้ามปิดวาล์วทางออกระหว่างโดมหมักกับอุปกรณ์นิรภัย PVRV เด็ดขาด", "🔍 ตรวจสอบ PVRV ตามรอบบำรุงรักษาเพื่อป้องกันการอุดตัน", "📋 บันทึกผลตรวจสอบทุกครั้งลงในใบ Checklist"]
    },
    "flame_arrester": {
        name: "Flame Arrester — จุดดักเปลวไฟย้อนกลับ",
        desc: "อุปกรณ์ป้องกันเปลวไฟย้อนกลับเข้าสู่ระบบ ติดตั้งก่อนเข้าหอเผาก๊าซและเครื่องยนต์",
        tagText: "🔥 Flame Arrester: ป้องกันเปลวไฟย้อนกลับ ต้องล้างไส้กรองสม่ำเสมอ",
        colorClass: "tag-orange", requiresPPE: false,
        steps: ["🔥 Flame Arrester: อุปกรณ์ดักเปลวไฟย้อนกลับ ต้องถอดล้างไส้กรองตามรอบ", "📅 กำหนดรอบการตรวจสอบและล้างไส้กรองอย่างน้อยทุก 3 เดือน", "🧤 สวมถุงมือกันสารเคมีขณะถอดล้างไส้กรอง"]
    },
    "pipe": {
        name: "ระบบท่อส่งแก๊สชีวภาพ (Biogas Piping)",
        desc: "แนวเส้นท่อสำหรับส่งผ่านก๊าซมีเทนดิบผ่านจุดดักน้ำและชุดกรองเพื่อเตรียมใช้งาน",
        tagText: "ท่อก๊าซชีวภาพ (Biogas) ➡ [ความลาดเอียง 2% เพื่อดักน้ำ]",
        colorClass: "tag-orange", requiresPPE: false,
        steps: ["➡ แนวท่อต้องลาดเอียงไม่น้อยกว่า 2% มุ่งสู่ถังดักน้ำเพื่อป้องกันน้ำขังขวางทางก๊าซ", "🔧 ตรวจสอบจุดเชื่อมต่อท่อไม่ให้มีการรั่วซึมเป็นประจำ", "🟡 ทาสีท่อก๊าซชีวภาพเป็นสีเหลืองตามมาตรฐานเพื่อความชัดเจน"]
    },
    "lightning_rod": {
        name: "เสาล่อฟ้าแบบแยกอิสระ",
        desc: "ระบบป้องกันฟ้าผ่าที่ติดตั้งแยกอิสระจากโครงสร้างถังหมัก ต้องครอบคลุมรัศมีป้องกันโดมก๊าซได้ทั้งหมด 100%",
        tagText: "⚡ เสาล่อฟ้าแบบแยกอิสระ (ครอบคลุมโดมก๊าซ 100%)",
        colorClass: "tag-orange", requiresPPE: false,
        steps: ["⚡ เสาล่อฟ้าต้องคลุมรัศมีโดมเก็บก๊าซทั้งหมด 100%", "🔌 ตรวจสอบค่าความต้านทานดิน (Grounding) ตามรอบประจำปี", "📏 ระยะห่างจากโดมก๊าซต้องเป็นไปตามมาตรฐานป้องกันฟ้าผ่า"]
    },
    "loto": {
        name: "จุดทำ LOTO — ตู้ควบคุมไฟฟ้าหลัก (MCC)",
        desc: "จุดติดตั้งระบบ Lockout/Tagout บริเวณหน้าตู้ควบคุมไฟฟ้าหลัก (MCC) และพวงมาลัยวาล์วก๊าซหลัก",
        tagText: "🔒 จุดทำ LOTO: คล้องกุญแจและแขวนป้ายก่อนซ่อมบำรุง",
        colorClass: "tag-blue", requiresPPE: false,
        steps: ["🔒 คล้องกุญแจ Lockout และแขวนป้าย Tagout ก่อนเริ่มงานซ่อมบำรุงทุกครั้ง", "🪪 ผู้ปฏิบัติงานต้องถือกุญแจส่วนตัวเท่านั้น ห้ามใช้กุญแจร่วมกัน", "✅ ตรวจสอบศูนย์พลังงานเป็นศูนย์ (Zero Energy) ก่อนเริ่มงาน"]
    },
    "ppe_checkpoint": {
        name: "จุดตรวจ PPE — ทางเข้าลานบ่อหมัก",
        desc: "จุดตรวจสอบอุปกรณ์ป้องกันส่วนบุคคลก่อนเข้าพื้นที่ปฏิบัติงาน",
        tagText: "🛡️ สวมใส่เครื่องวัดก๊าซพกพา (4-Gas Detector) ก่อนเข้าพื้นที่",
        colorClass: "tag-blue", requiresPPE: false,
        steps: ["🛡️ สวมใส่เครื่องตรวจวัดก๊าซรั่วพกพา (4-Gas Detector) ก่อนเข้าพื้นที่ทุกครั้ง", "🥾 สวมรองเท้านิรภัยและหมวกนิรภัยตลอดเวลาที่อยู่ในพื้นที่", "👓 สวมแว่นตานิรภัยเมื่อปฏิบัติงานใกล้อุปกรณ์แรงดัน"]
    },
    "esd": {
        name: "ปุ่มหยุดฉุกเฉิน (ESD) — หน้าอาคารเครื่องยนต์",
        desc: "ปุ่มฉุกเฉินสีแดงติดตั้งหน้าอาคารเครื่องยนต์ ใช้สำหรับตัดการทำงานของเครื่องยนต์และวาล์วทันทีในกรณีฉุกเฉิน",
        tagText: "🚨 ESD Button: กดเพื่อตัดการทำงานเครื่องยนต์และวาล์วทันที",
        colorClass: "tag-green", requiresPPE: false,
        steps: ["🚨 ติดตั้งปุ่มหยุดฉุกเฉิน (ESD) นอกห้องเครื่องยนต์ในตำแหน่งเข้าถึงง่าย", "🔴 ทดสอบการทำงานของปุ่ม ESD ตามรอบที่กำหนด", "📢 ผู้ปฏิบัติงานทุกคนต้องทราบตำแหน่งปุ่ม ESD ใกล้ที่สุด"]
    },
    "utilization": {
        name: "ระบบใช้ประโยชน์ก๊าซ & เครื่องยนต์ (Genset)",
        desc: "อาคารติดตั้งเครื่องยนต์ผลิตกระแสไฟฟ้าจากก๊าซชีวภาพและแผงควบคุมไฟแรงดันสูง",
        tagText: "📏 ระยะห่างเครื่องยนต์: ต้องห่างจากบ่อหมักอย่างน้อย 15 เมตร",
        colorClass: "tag-green", requiresPPE: false,
        steps: ["📏 ระยะห่างอาคารเครื่องกำเนิดไฟฟ้าต้องอยู่ห่างบ่อหมักไม่น้อยกว่า 15 เมตร", "🔒 ตัดสับคัตเอาต์พร้อมลงกลอน Lockout/Tagout ก่อนเอื้อมมือซ่อมห้องเครื่อง", "🔇 ติดตั้งระบบลดเสียงดังตามมาตรฐานความปลอดภัยในการทำงาน"]
    },
    "flare": {
        name: "หอเผาก๊าซทิ้งฉุกเฉิน (Enclosed Flare)",
        desc: "ระบบเผาทำลายก๊าซชีวภาพส่วนเกินอัตโนมัติ เพื่อป้องกันแรงดันสะสมในระบบมากเกินไป",
        tagText: "📏 ระยะปลอดภัย: หอเผาก๊าซต้องห่างอาคาร/ถนนอย่างน้อย 7.5 เมตร",
        colorClass: "tag-green", requiresPPE: true,
        steps: ["📏 ตัวหอเผาต้องเว้นระยะห่างอย่างปลอดภัยจากถนนและอาคารอื่นไม่ต่ำกว่า 7.5 เมตร", "🔥 ชุดหัวจุดประกายไฟต้องเชื่อมระบบอัตโนมัติกับเซนเซอร์วัดแรงดันบ่อหมัก", "🌡️ ตรวจสอบอุณหภูมิการเผาไหม้ให้สมบูรณ์ตามมาตรฐานสิ่งแวดล้อม"]
    },
    "water_seal": {
        name: "ชุดดักไฟย้อน Water Seal",
        desc: "อุปกรณ์นิรภัยแบบซีลน้ำ ป้องกันเปลวไฟย้อนกลับเข้าระบบท่อก๊าซ ติดตั้งร่วมกับ Flame Arrester ตามหลักวิศวกรรม",
        tagText: "💧 Water Seal: รักษาระดับน้ำในซีลตามที่กำหนดเสมอ",
        colorClass: "tag-orange", requiresPPE: false,
        steps: ["💧 ตรวจสอบระดับน้ำในซีลให้อยู่ในเกณฑ์ที่กำหนดทุกกะการทำงาน", "❄️ เติมสารป้องกันการระเหย/แข็งตัวของน้ำตามฤดูกาล", "🔍 ตรวจการอุดตันและตะกอนในชุดซีลตามรอบบำรุงรักษา"]
    },
    "gas_detector": {
        name: "เครื่องตรวจจับก๊าซแบบติดตั้งถาวร (Fixed Gas Detector)",
        desc: "เซนเซอร์ตรวจจับก๊าซมีเทน/ไฮโดรเจนซัลไฟด์แบบติดตั้งประจำจุด เชื่อมสัญญาณเตือนเข้าห้องควบคุมอัตโนมัติ",
        tagText: "📡 Fixed Gas Detector: จุดตรวจจับก๊าซรั่วอัตโนมัติ 24 ชม.",
        colorClass: "tag-green", requiresPPE: false,
        steps: ["📡 สอบเทียบ (Calibrate) เซนเซอร์ตามรอบที่ผู้ผลิตกำหนด", "🔔 ทดสอบสัญญาณเตือนเข้าห้องควบคุมเป็นประจำ", "🧯 กำหนดขั้นตอนตอบโต้ทันทีเมื่อค่าก๊าซเกินเกณฑ์เตือน"]
    },
    "fire_equipment": {
        name: "อุปกรณ์ดับเพลิง (Fire Extinguisher / Hydrant)",
        desc: "จุดติดตั้งถังดับเพลิงและอุปกรณ์ผจญเพลิงประจำพื้นที่ ตามผังมาตรฐานความปลอดภัย",
        tagText: "🧯 อุปกรณ์ดับเพลิง: ห้ามมีสิ่งกีดขวางทางเข้าถึงเด็ดขาด",
        colorClass: "tag-green", requiresPPE: false,
        steps: ["🧯 ตรวจสอบแรงดันถังดับเพลิงและสภาพสายฉีดทุกเดือน", "🚧 ห้ามวางสิ่งของกีดขวางจุดติดตั้งอุปกรณ์ดับเพลิง", "🏷️ ติดป้ายบอกตำแหน่งให้มองเห็นได้จากระยะไกล"]
    }
};

const TYPE_OPTIONS = [
    { key: 'tank', icon: '🟤', label: 'บ่อหมัก / Digester Tank', color: 'tag-red' },
    { key: 'manhole', icon: '🔴', label: 'ปากบ่อ Manhole', color: 'tag-red' },
    { key: 'pvrv', icon: '🔴', label: 'วาล์วนิรภัย PVRV', color: 'tag-red' },
    { key: 'flame_arrester', icon: '🟠', label: 'Flame Arrester', color: 'tag-orange' },
    { key: 'pipe', icon: '🟠', label: 'ท่อก๊าซชีวภาพ', color: 'tag-orange' },
    { key: 'lightning_rod', icon: '🟠', label: 'เสาล่อฟ้า', color: 'tag-orange' },
    { key: 'loto', icon: '🔵', label: 'จุด LOTO / MCC', color: 'tag-blue' },
    { key: 'ppe_checkpoint', icon: '🔵', label: 'จุดตรวจ PPE', color: 'tag-blue' },
    { key: 'esd', icon: '🟢', label: 'ปุ่มฉุกเฉิน ESD', color: 'tag-green' },
    { key: 'utilization', icon: '🟢', label: 'อาคารเครื่องยนต์ Genset', color: 'tag-green' },
    { key: 'flare', icon: '🟢', label: 'หอเผาก๊าซ Flare', color: 'tag-green' },
    { key: 'water_seal', icon: '🟠', label: 'ชุดดักไฟย้อน Water Seal', color: 'tag-orange' },
    { key: 'gas_detector', icon: '🟢', label: 'เครื่องตรวจจับก๊าซถาวร', color: 'tag-green' },
    { key: 'fire_equipment', icon: '🟢', label: 'อุปกรณ์ดับเพลิง', color: 'tag-green' },
    { key: 'default', icon: '⚪', label: 'โครงสร้างทั่วไป (Default)', color: 'tag-blue' }
];
function getIconForType(typeKeyOrColorClass) {
    if (!typeKeyOrColorClass) return '🏭';
    let opt = TYPE_OPTIONS.find(o => o.key === typeKeyOrColorClass);
    if (!opt) opt = TYPE_OPTIONS.find(o => o.color === typeKeyOrColorClass);
    return opt ? opt.icon : '🏭';
}

// mapping ที่ admin กำหนดเอง: meshUUID / originalName -> typeKey
const userDefinedTypes = {};

// เดาชนิดอุปกรณ์จากชื่อ mesh — คืน null ถ้าเดาไม่ได้
function heuristicTypeFromName(name) {
    const n = (name || '').toLowerCase();
    if (!n) return null;
    if (n.includes('manhole') || n.includes('แมนโฮล')) return 'manhole';
    if (n.includes('pvrv')) return 'pvrv';
    if (n.includes('water') && n.includes('seal') || n.includes('ซีลน้ำ')) return 'water_seal';
    if (n.includes('detector') || n.includes('ตรวจจับ') || n.includes('sensor')) return 'gas_detector';
    if (n.includes('extinguisher') || n.includes('ดับเพลิง') || n.includes('hydrant')) return 'fire_equipment';
    if (n.includes('flame') || n.includes('arrester') || n.includes('ดักไฟ')) return 'flame_arrester';
    if (n.includes('lightning') || n.includes('ล่อฟ้า') || n.includes('rod')) return 'lightning_rod';
    if (n.includes('loto') || n.includes('mcc') || n.includes('ควบคุมไฟฟ้า')) return 'loto';
    if (n.includes('ppe') || n.includes('checkpoint') || n.includes('ตรวจ')) return 'ppe_checkpoint';
    if (n.includes('esd') || (n.includes('ฉุกเฉิน') && n.includes('ปุ่ม'))) return 'esd';
    if (n.includes('tank') || n.includes('ถัง') || n.includes('บ่อหมัก') || n.includes('digester')) return 'tank';
    if (n.includes('pipe') || n.includes('ท่อ') || n.includes('line')) return 'pipe';
    if (n.includes('engine') || n.includes('อาคาร') || n.includes('generator') || n.includes('utilization') || n.includes('genset')) return 'utilization';
    if (n.includes('flare') || n.includes('เผา')) return 'flare';
    return null;
}

// "ชนิดอุปกรณ์" ของชิ้นส่วน — ใช้จำแนกไอคอน/วง Ex-Zone/ระยะร่น/โดมล่อฟ้า
function resolveTypeKey(mesh, fallbackName) {
    if (!mesh) return null;
    if (userDefinedTypes[mesh.uuid]) return userDefinedTypes[mesh.uuid];
    const nameKey = mesh._original3DName || mesh.name;
    if (nameKey && userDefinedTypes[nameKey]) return userDefinedTypes[nameKey];
    return heuristicTypeFromName(nameKey || fallbackName);
}

// "ข้อมูลความปลอดภัย" ของชิ้นส่วน — ข้อมูลเฉพาะชิ้นที่ผู้ใช้เซฟ (แก้ไขเอง หรือสำเนา
// จากการกำหนด type) ชนะข้อมูลกลางของ type เสมอ — เดิมสลับกันทำให้ข้อมูลที่แก้ไว้
// "หาย" หลังรีเฟรชทั้งที่ server เก็บไว้ครบ (โดนข้อมูลกลางของ type ทับตอนแสดงผล)
function resolveDatabaseKey(mesh, fallbackName) {
    if (!mesh) return 'default';
    const nameKey = mesh._original3DName || mesh.name;
    if (nameKey && workflowDatabase[nameKey]) return nameKey;
    if (workflowDatabase[mesh.name]) return mesh.name;
    if (workflowDatabase[mesh.uuid]) return mesh.uuid;
    const typeKey = resolveTypeKey(mesh, fallbackName);
    return (typeKey && workflowDatabase[typeKey]) ? typeKey : (typeKey || 'default');
}

// ============================================================
// 3. AVATAR — สัดส่วนมนุษย์จริง (~1.75m) ประกาศครั้งเดียว ไม่มี override ซ้อน
// ============================================================
function createEngineerAvatar(helmetColor) {
    const group = new THREE.Group();
    const hex = helmetColor ? parseInt(String(helmetColor).replace('#', ''), 16) : 0xff9900;

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4c08a, roughness: 0.7 });
    const suitMat = new THREE.MeshStandardMaterial({ color: 0xff6600, roughness: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a2e, roughness: 0.8 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.3, metalness: 0.3 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x88ccff, transparent: true, opacity: 0.45 });
    const visibMat = new THREE.MeshStandardMaterial({ color: 0xffff00 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.22), skinMat);
    head.position.y = 1.62; group.add(head);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), skinMat);
    neck.position.y = 1.49; group.add(neck);

    const helmetTop = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.26), helmetMat);
    helmetTop.position.y = 1.78; group.add(helmetTop);
    const helmetBrim = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.3), helmetMat);
    helmetBrim.position.y = 1.72; group.add(helmetBrim);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.03), glassMat);
    visor.position.set(0, 1.62, -0.12); group.add(visor);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.02), eyeMat);
    eyeL.position.set(-0.05, 1.63, -0.112); group.add(eyeL);
    const eyeR = eyeL.clone(); eyeR.position.set(0.05, 1.63, -0.112); group.add(eyeR);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.5, 0.2), suitMat);
    torso.position.y = 1.14; group.add(torso);

    const stripe1 = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.05, 0.21), visibMat);
    stripe1.position.y = 1.22; group.add(stripe1);
    const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.05, 0.21), visibMat);
    stripe2.position.y = 1.08; group.add(stripe2);

    const zip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.45, 0.21), darkMat);
    zip.position.y = 1.14; group.add(zip);

    const upperArmGeo = new THREE.BoxGeometry(0.11, 0.28, 0.13);
    const lowerArmGeo = new THREE.BoxGeometry(0.1, 0.25, 0.12);
    const handGeo = new THREE.BoxGeometry(0.09, 0.1, 0.05);

    const uArmL = new THREE.Mesh(upperArmGeo, suitMat); uArmL.position.set(-0.265, 1.24, 0); group.add(uArmL);
    const lArmL = new THREE.Mesh(lowerArmGeo, suitMat); lArmL.position.set(-0.265, 0.94, 0); group.add(lArmL);
    const handL = new THREE.Mesh(handGeo, skinMat); handL.position.set(-0.265, 0.77, 0); group.add(handL);
    const asL = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.04, 0.135), visibMat); asL.position.set(-0.265, 1.14, 0); group.add(asL);

    const uArmR = new THREE.Mesh(upperArmGeo, suitMat); uArmR.position.set(0.265, 1.24, 0); group.add(uArmR);
    const lArmR = new THREE.Mesh(lowerArmGeo, suitMat); lArmR.position.set(0.265, 0.94, 0); group.add(lArmR);
    const handR = new THREE.Mesh(handGeo, skinMat); handR.position.set(0.265, 0.77, 0); group.add(handR);
    const asR = asL.clone(); asR.position.set(0.265, 1.14, 0); group.add(asR);

    const waist = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.18), darkMat);
    waist.position.y = 0.88; group.add(waist);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.05, 0.19), new THREE.MeshStandardMaterial({ color: 0x8B4513, roughness: 0.5 }));
    belt.position.y = 0.92; group.add(belt);

    const legGeo = new THREE.BoxGeometry(0.14, 0.42, 0.15);
    const legL = new THREE.Mesh(legGeo, suitMat); legL.position.set(-0.1, 0.6, 0); group.add(legL);
    const legR = new THREE.Mesh(legGeo, suitMat); legR.position.set(0.1, 0.6, 0); group.add(legR);

    const lsL = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.04, 0.155), visibMat); lsL.position.set(-0.1, 0.52, 0); group.add(lsL);
    const lsR = lsL.clone(); lsR.position.set(0.1, 0.52, 0); group.add(lsR);

    const bootGeo = new THREE.BoxGeometry(0.16, 0.1, 0.22);
    const bootL = new THREE.Mesh(bootGeo, bootMat); bootL.position.set(-0.1, 0.33, -0.03); group.add(bootL);
    const bootR = bootL.clone(); bootR.position.set(0.1, 0.33, -0.03); group.add(bootR);

    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.25, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.01; group.add(shadow);

    group.userData.armL = uArmL; group.userData.armR = uArmR;
    group.userData.lArmL = lArmL; group.userData.lArmR = lArmR;
    group.userData.legL = legL; group.userData.legR = legR;
    group.userData.walkPhase = 0;
    return group;
}

function animateEngineerWalk(g, isMoving) {
    if (!g || !g.userData.legL) return;
    if (isMoving) g.userData.walkPhase += 0.1;
    else g.userData.walkPhase *= 0.8;
    const s = Math.sin(g.userData.walkPhase) * 0.45;
    if (g.userData.armL) g.userData.armL.rotation.x = s;
    if (g.userData.armR) g.userData.armR.rotation.x = -s;
    if (g.userData.lArmL) g.userData.lArmL.rotation.x = s * 0.5;
    if (g.userData.lArmR) g.userData.lArmR.rotation.x = -s * 0.5;
    if (g.userData.legL) g.userData.legL.rotation.x = -s;
    if (g.userData.legR) g.userData.legR.rotation.x = s;
}

let avatarModel = null;
const jumpConfig = { velocity: 0, gravity: -0.012, jumpForce: 0.24, isJumping: false, groundY: 0.9 };
const defaultCameraOffset = new THREE.Vector3(0, 2.5, 5);

// ============================================================
// พื้นตามจริง (ground follow) — เดิมตัวละครยืนที่ Y คงที่ (jumpConfig.groundY) เสมอ ไม่มีการ
// raycast หาพื้นจริงเลย เดินขึ้นบันได/ทางลาดไม่ได้ ระบบนี้ยิงรังสีลงจากตัวละครทุกไม่กี่เฟรม
// เพื่อ "ไล่ตาม" ความสูงพื้นผิวจริงของโมเดล (ขั้นบันได/พื้นต่างระดับ) แบบนุ่มนวล
// calibrate ตัวเอง (groundFootOffset) ครั้งแรกที่เจอตัวละครยืนนิ่งพอดีที่ groundY มาตรฐาน
// บนพื้นผิวจริง — ถ้าไม่เจอเลยก็ปิดระบบนี้ไปเฉยๆ (fallback พฤติกรรมเดิมทุกประการ ไม่เสี่ยงพัง)
// ============================================================
const groundRayDown = new THREE.Raycaster();
const DOWN_VECTOR = new THREE.Vector3(0, -1, 0);
let dynamicGroundY = null;       // null = ยังไม่พบพื้นจริงที่เชื่อถือได้ ใช้ jumpConfig.groundY แบบเดิม
let groundFootOffset = null;     // null = ยังไม่รู้ระยะเท้า
// ระยะจากจุดหมุนของตัวละครลงไปถึงฝ่าเท้า วัดจากร่างที่สวมอยู่จริง
// เดิมไม่มีค่านี้ ใช้วิธี "ถือว่าความสูงที่ยืนอยู่ตอนนี้ถูกต้อง" แล้วล็อกไว้
// ซึ่งแปลว่าถ้าตอนเกิดตัวละครจมพื้นอยู่ มันจะจมเท่าเดิมตลอดไปทุกที่ในแมป
let avatarFootDrop = null;
// ครั้งแรกที่เจอพื้นจริงหลังโหลดโมเดล ต้องยอมให้ย้ายไปที่ระดับพื้นเลย
// ไม่งั้นติดกฎ "ขึ้นได้ทีละ 1.2 เมตร" แล้วค้างจมอยู่ใต้พื้นไม่ขึ้นมาสักที
let groundSnapped = false;
let groundRayFrame = 0;
const GROUND_RAY_THROTTLE = 4;       // เช็คทุก 4 เฟรม พอสำหรับบันได ไม่หนักเกินไปกับโมเดลใหญ่
const GROUND_RAY_MAX_RISE = 1.2;     // ก้าวขึ้นได้ทีละไม่เกินนี้ต่อการอัปเดต (~ความสูงขั้นบันได) กันเดินทะลุแล้ว "ลอย"
const GROUND_RAY_MAX_DROP = 3;       // กันตกไปพื้นชั้นล่างที่มองทะลุเห็นแต่ไม่ได้ยืนอยู่จริง

function updateDynamicGroundY() {
    if (!avatarModel || !factoryModel) { dynamicGroundY = null; return; }
    const origin = avatarModel.position.clone();
    origin.y += 1.5; // ยิงจากเหนือหัวเล็กน้อย กันกรณียืนอยู่ "ใน" เนื้อโมเดลพอดีจนยิงจากในทะลุไม่โดน
    groundRayDown.set(origin, DOWN_VECTOR);
    groundRayDown.far = 1.5 + GROUND_RAY_MAX_DROP + 1;
    const hits = groundRayDown.intersectObject(factoryModel, true);
    if (!hits.length) { dynamicGroundY = null; return; }
    const hitY = hits[0].point.y;

    // ระยะจากจุดหมุนลงไปถึงเท้า มาจากการวัดร่างจริง ไม่ใช่การเดา
    // ของเดิมคำนวณจาก "ความสูงที่ยืนอยู่ตอนนี้" ซึ่งเท่ากับยอมรับว่าท่าที่จมอยู่คือท่าที่ถูก
    // แล้วรักษาระดับที่จมนั้นไว้ทุกที่ในแมป
    if (groundFootOffset === null) {
        if (avatarFootDrop === null) { dynamicGroundY = null; return; }
        groundFootOffset = avatarFootDrop;
    }

    const candidateY = hitY + groundFootOffset;

    // ครั้งแรกที่เจอพื้นจริง ให้ย้ายไปที่ระดับพื้นได้เลยไม่ต้องไต่ทีละก้าว
    // ตำแหน่งเกิดเป็นค่าคงที่ที่เดาไว้ ซึ่งอาจอยู่ใต้พื้นจริงหลายเมตร
    if (!groundSnapped) {
        groundSnapped = true;
        dynamicGroundY = candidateY;
        avatarModel.position.y = candidateY;
        return;
    }

    if (candidateY > avatarModel.position.y + GROUND_RAY_MAX_RISE || candidateY < avatarModel.position.y - GROUND_RAY_MAX_DROP) {
        dynamicGroundY = null; // ต่างระดับเกินสมเหตุสมผลต่อเฟรม (เช่น พื้นชั้นล่างที่มองทะลุเห็น) — เมินไป
        return;
    }
    dynamicGroundY = candidateY;
}

// ============================================================
// เดินไปที่วัตถุอัตโนมัติ (ปุ่ม "🚶 เดินไปที่นี่" ในป้ายข้อมูล) — REQ ใหม่: กดจากระยะไกลได้
// เลย ไม่ต้องเดินเข้าไปชนเองก็ถึง ระบบหันหน้าเข้าเป้าหมายแล้วเดินหน้าอัตโนมัติ ยกเลิกได้ทันทีที่
// มีการบังคับเดินเอง (กันแย่งควบคุมตัวละครจากผู้เล่น)
// ============================================================
const autoWalk = { active: false, targetX: 0, targetZ: 0 };
const AUTO_WALK_STOP_DIST = 1.6;
const AUTO_WALK_TURN_ONLY_ANGLE = 0.6; // มุมห่างเป้าหมายเกินนี้ (rad) ให้หมุนตัวก่อน ยังไม่เดินหน้า กันอ้อม

// ============================================================
// 3.5 ตัวละคร FBX (Mixamo) — โหลดครั้งเดียวแล้ว clone ให้ผู้เล่นทุกคน
// character.glb (3MB) + walk_anim.glb (46KB, ตรึงสะโพกให้เดินอยู่กับที่แล้ว)
// เลือกร่างได้ที่หน้า Avatar — ค่าถูกเก็บใน user_metadata ของบัญชี
// ============================================================
// ทะเบียนร่าง + ท่าเดินที่มีให้เลือก (เลือกที่หน้า Avatar เก็บใน user_metadata ของบัญชี)
const AVATAR_MODEL_FILES = {
    character: 'avatars/character.glb',
    ch22: 'avatars/ch22.glb',
    ch07: 'avatars/ch07.glb',
    remy: 'avatars/remy.glb'
};
const WALK_ANIM_FILES = {
    catwalk: 'avatars/walk_anim.glb',
    walking: 'avatars/walking_anim.glb'
};

// ร่างที่พนักงานนำเข้าเพิ่มทีหลัง — ดึงทะเบียนจาก server ครั้งเดียวตอนเปิดโลก
// เก็บเป็น id -> url เหมือน AVATAR_MODEL_FILES เพื่อให้โค้ดที่เหลือใช้ทางเดียวกันหมด
const importedAvatarFiles = {};
const avatarCatalogReady = (async () => {
    try {
        // ส่ง token ไปด้วย ไม่งั้น server ไม่รู้ว่าเป็นใคร แล้วไม่คืนร่างส่วนตัวของเรามา
        // (ร่างที่ตัวเองสร้างจะหายไปจากโลก 3D ทั้งที่บันทึกสำเร็จแล้ว)
        const avToken = await aecAccessToken();   // ไม่มี session ก็ยังดูร่างกลางได้
        const res = await fetch('/api/avatars', avToken ? { headers: { Authorization: 'Bearer ' + avToken } } : undefined);
        if (!res.ok) return;
        const body = await res.json();
        // ต้องเก็บทั้งร่างกลางและร่างส่วนตัวของเรา — เดิมอ่านแต่ imported
        // ร่างที่ตัวเองสร้างจึงหาไม่เจอ แล้วถูกปัดกลับเป็นร่างเริ่มต้นในโลก 3D
        [...(body.imported || []), ...(body.personal || [])]
            .forEach(a => { if (a && a.id && a.url) importedAvatarFiles[a.id] = a.url; });
    } catch (err) {
        // ดึงทะเบียนไม่ได้ก็เข้าโลกได้ตามปกติ แค่ใช้ได้เฉพาะร่างที่มากับระบบ
        console.warn('[AVATAR] ดึงทะเบียนร่างที่นำเข้าไม่สำเร็จ:', err);
    }
})();

// รวมร่างที่มากับระบบกับร่างที่นำเข้าไว้ที่เดียว
const avatarUrlFor = key => AVATAR_MODEL_FILES[key] || importedAvatarFiles[key] || null;

// ผู้เล่นคนอื่นอาจใส่ร่างส่วนตัวที่ทะเบียนของเราไม่มี (ทะเบียนคืนเฉพาะร่างของเราเอง)
// ถ้าไม่ถามหา เราจะเห็นเขาเป็นร่างเริ่มต้นทั้งที่เขาใส่ร่างอื่นอยู่
// ถามเป็นราย id ที่ใช้จริงเท่านั้น และถามซ้ำไม่ได้ (จำผลไว้ทั้งกรณีเจอและไม่เจอ)
const avatarResolveTried = new Set();
async function resolveAvatarUrl(key) {
    if (!key || avatarUrlFor(key)) return avatarUrlFor(key);
    if (avatarResolveTried.has(key)) return null;
    avatarResolveTried.add(key);
    try {
        const res = await fetch('/api/avatars/resolve?ids=' + encodeURIComponent(key));
        if (!res.ok) return null;
        const body = await res.json();
        const url = body && body.urls && body.urls[key];
        if (url) { importedAvatarFiles[key] = url; return url; }
    } catch (err) { console.warn('[AVATAR] หาร่างของผู้เล่นคนอื่นไม่สำเร็จ:', err); }
    return null;
}

const _glbCache = {};
function loadGlb(url) {
    if (!_glbCache[url]) {
        _glbCache[url] = new Promise((resolve, reject) => {
            const loader = new THREE.GLTFLoader();
            if (typeof THREE.DRACOLoader === 'function') {
                const dl = new THREE.DRACOLoader();
                dl.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
                loader.setDRACOLoader(dl);
            }
            loader.load(url, resolve, undefined, reject);
        });
    }
    return _glbCache[url];
}

// จับคู่คลิปกับโครงกระดูกของโมเดล — แต่ละไฟล์จาก Mixamo ใช้ prefix กระดูกไม่เหมือนกัน
// (mixamorig / mixamorig1 / mixamorig2 / mixamorig8 ...) จึงเทียบด้วย "ชื่อกระดูกจริง"
// ที่ตัด prefix ออก เช่น mixamorig1Hips กับ mixamorig8Hips = กระดูก Hips เดียวกัน
function retargetClipToModel(clip, model) {
    const boneByCanon = {};
    model.traverse(o => {
        if (o.isBone) boneByCanon[o.name.replace(/^mixamorig\d*/, '')] = o.name;
    });
    const tracks = [];
    clip.tracks.forEach(t => {
        const dot = t.name.lastIndexOf('.');
        const nodeName = t.name.slice(0, dot), prop = t.name.slice(dot);
        const target = boneByCanon[nodeName.replace(/^mixamorig\d*/, '')];
        if (target) {
            const nt = t.clone();
            nt.name = target + prop;
            tracks.push(nt);
        }
    });
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

async function loadCharacterAssets(modelKey, animKey) {
    await avatarCatalogReady;   // ผู้เล่นอาจเลือกร่างที่นำเข้าไว้ ต้องรอทะเบียนมาก่อน
    const modelUrl = avatarUrlFor(modelKey) || AVATAR_MODEL_FILES.character;
    const animUrl = WALK_ANIM_FILES[animKey] || WALK_ANIM_FILES.catwalk;
    const [charGltf, animGltf] = await Promise.all([loadGlb(modelUrl), loadGlb(animUrl)]);
    return { scene: charGltf.scene, rawWalkClip: animGltf.animations[0] };
}

// สร้าง/เปลี่ยน "ร่าง" ภายใน container ของผู้เล่น (ตำแหน่ง/ฟิสิกส์อยู่ที่ container เสมอ)
async function setAvatarVisual(container, config, color) {
    const ud = container.userData;
    if (ud.visual) container.remove(ud.visual);
    if (ud.ring) container.remove(ud.ring);
    ud.mixer = null; ud.walkAction = null; ud.idleAction = null; ud.currentAction = null; ud.isMovingState = false;

    await avatarCatalogReady;
    const wanted = config && config.model;
    // ร่างของผู้เล่นคนอื่นที่เราไม่มีในทะเบียน — ถามเซิร์ฟเวอร์ก่อนตัดสินว่าใช้ไม่ได้
    if (wanted && wanted !== 'engineer' && !avatarUrlFor(wanted)) await resolveAvatarUrl(wanted);
    // ร่างที่นำเข้าถือว่าใช้ได้เท่ากับร่างที่มากับระบบ — เดิมเช็คเฉพาะรายการตายตัว
    // ร่างที่นำเข้าจึงถูกปัดกลับเป็น character ทุกครั้ง ทั้งที่ผู้ใช้เลือกไว้แล้ว
    const model = (wanted && avatarUrlFor(wanted)) ? wanted : (wanted === 'engineer' ? 'engineer' : 'character');
    let visual = null;
    if (model !== 'engineer' && THREE.SkeletonUtils) {
        try {
            const assets = await loadCharacterAssets(model, config && config.anim);
            visual = THREE.SkeletonUtils.clone(assets.scene);
            visual.traverse(o => { if (o.isMesh || o.isSkinnedMesh) { o.castShadow = false; o.frustumCulled = false; } });
            visual.rotation.y = Math.PI;     // Mixamo หันหน้า +Z แต่ระบบเราใช้ -Z เป็นด้านหน้า
            visual.position.y = 0.28;        // ยกเท้าให้เท่าระดับเท้าของร่าง engineer เดิม
            // แต่ละโมเดลสูง/หน่วยไม่เท่ากัน — ปรับให้ทุกร่างสูง ~1.75m เท่ากันหมด
            const h = new THREE.Box3().setFromObject(visual).getSize(new THREE.Vector3()).y;
            if (h > 0.1) visual.scale.setScalar(1.75 / h);
            // จับคู่คลิปเดินกับกระดูกของโมเดลนี้ (ไฟล์ Mixamo แต่ละไฟล์ใช้ prefix ต่างกัน)
            const walkClip = retargetClipToModel(assets.rawWalkClip, visual);
            const idleClip = THREE.AnimationUtils.subclip(walkClip, 'avatar_idle_' + model, 0, 1, 30);
            const mixer = new THREE.AnimationMixer(visual);
            ud.mixer = mixer;
            ud.walkAction = mixer.clipAction(walkClip);
            ud.idleAction = mixer.clipAction(idleClip);
            ud.idleAction.play();
            ud.currentAction = ud.idleAction;
        } catch (err) {
            console.warn('โหลดตัวละครไม่สำเร็จ — ใช้ร่าง engineer แทน:', err);
            visual = null;
        }
    }
    if (!visual) visual = createEngineerAvatar(color);
    ud.visual = visual;
    container.add(visual);

    // วัดว่าฝ่าเท้าของร่างนี้อยู่ต่ำกว่าจุดหมุนเท่าไหร่ — แต่ละร่างไม่เท่ากัน
    // ใช้ค่านี้วางตัวละครบนพื้น แทนการเดาความสูงคงที่แล้วล็อกไว้แบบเดิม
    if (container === avatarModel) {
        container.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(visual);
        if (isFinite(bb.min.y)) {
            avatarFootDrop = container.position.y - bb.min.y;
            groundFootOffset = null;    // ให้คิดใหม่จากค่าที่เพิ่งวัดได้
            groundSnapped = false;      // เปลี่ยนร่างแล้วต้องหาระดับพื้นใหม่
        }
    }

    // วงแหวนสีประจำตัวใต้เท้า — เห็นชัดทันทีว่าใครเป็นใคร (สีเดียวกับป้ายชื่อ/แชท)
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.34, 0.44, 32),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color || '#3b82f6'), transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.285;
    container.add(ring);
    ud.ring = ring;
}

// อัปเดตท่าทางต่อเฟรม: ร่าง FBX ใช้ mixer (เดิน/ยืน crossfade), ร่าง engineer ใช้แขนขาแกว่งแบบเดิม
let frameDt = 0;
const animClock = new THREE.Clock();
function updateAvatarMotion(container, isMoving) {
    const ud = container.userData;
    if (ud.mixer) {
        if (isMoving !== ud.isMovingState) {
            ud.isMovingState = isMoving;
            const next = isMoving ? ud.walkAction : ud.idleAction;
            const prev = ud.currentAction;
            if (next && prev !== next) {
                next.enabled = true;
                next.reset().play();
                if (prev) prev.crossFadeTo(next, 0.22, false);
                ud.currentAction = next;
            }
        }
        ud.mixer.update(frameDt);
    } else if (ud.visual) {
        animateEngineerWalk(ud.visual, isMoving);
    } else {
        animateEngineerWalk(container, isMoving); // เผื่อ container เก่าที่ยังเป็นร่างตรงๆ
    }
}

function createProceduralAvatar() {
    const container = new THREE.Group();
    container.position.set(0, jumpConfig.groundY, 8);
    scene.add(container);
    avatarModel = container;
    setAvatarVisual(container, { model: 'engineer' }, '#ff9900'); // ร่างชั่วคราวก่อน self_init บอก config จริง
}
if (!VIEWER_MODE) createProceduralAvatar();
if (GUEST_MODE) setTimeout(() => safeCall(() => setAvatarLabel(avatarModel, 'ผู้เยี่ยมชม', '#EEF2F7'), 'guestLabel'), 0);

function triggerAvatarJump() {
    if (avatarModel && !jumpConfig.isJumping) {
        jumpConfig.velocity = jumpConfig.jumpForce;
        jumpConfig.isJumping = true;
    }
}
function resetCameraToAvatar() {
    if (!avatarModel) return;
    camera.position.copy(defaultCameraOffset.clone().applyMatrix4(avatarModel.matrixWorld));
    controls.target.set(avatarModel.position.x, avatarModel.position.y + 0.6, avatarModel.position.z);
    controls.update();
}

// ============================================================
// 4. MOVEMENT INPUT — keyboard + mobile joystick
// ============================================================
const moveStatus = { forward: false, backward: false, left: false, right: false };
const avatarConfig = { speed: 0.12, turnSpeed: 0.045, radius: 0.35 };
let isFreeLook = VIEWER_MODE;
const freeLookSpeed = 0.2;

function isTypingInField() {
    // แบบทดสอบ popup เปิดอยู่ = ปุ่มทั้งหมดเป็นของ popup ไม่ใช่ของตัวละคร
    if (window.AecQuiz && window.AecQuiz.isOpen()) return true;
    const t = document.activeElement && document.activeElement.tagName;
    return t === 'INPUT' || t === 'TEXTAREA';
}
// เปิดแบบทดสอบตอนกำลังกดเดินค้าง -> ปล่อยปุ่มให้หมด ตัวละครจะได้ไม่เดินต่อเองข้างหลัง popup
window.addEventListener('aec:quiz-open', () => {
    moveStatus.forward = moveStatus.backward = moveStatus.left = moveStatus.right = false;
    safeCall(cancelAutoWalk, 'quiz-open cancelAutoWalk');
});

// ---------- ปุ่มควบคุมที่ผู้ใช้เปลี่ยนเองได้ (ตั้งค่าที่หน้า Settings → world-prefs.js) ----------
const BIND_DEFAULTS = { forward: 'w', backward: 's', left: 'a', right: 'd', jump: ' ', mic: 'v', chat: '/', freelook: 'f', resetcam: 'r', focus: 'g' };
// ปุ่มเทียบเท่าเดิม: ลูกศร + แป้นไทยเกษมณี (ไ=w, ห=s, ฟ=a, ก=d, ด=f, พ=r, อ=v, ฝ=/)
// จะใช้ได้เฉพาะตอนที่ผู้ใช้ "ยังไม่ได้เปลี่ยน" ปุ่มนั้นเอง ไม่งั้นปุ่มเก่าจะค้างทำงานทับปุ่มใหม่
const BIND_ALIASES = {
    forward: ['arrowup', 'ไ'], backward: ['arrowdown', 'ห'],
    left: ['arrowleft', 'ฟ'], right: ['arrowright', 'ก'],
    mic: ['อ'], chat: ['ฝ'], freelook: ['ด'], resetcam: ['พ'], focus: ['เ']
};
let userBinds = { ...BIND_DEFAULTS };
function reloadUserBinds() {
    if (window.AecWorldPrefs) userBinds = { ...BIND_DEFAULTS, ...AecWorldPrefs.loadBinds() };
}
reloadUserBinds();
// แก้ปุ่มที่หน้า Settings (คนละแท็บ) แล้วมีผลกับโลก 3D ที่เปิดค้างอยู่ทันที
window.addEventListener('storage', e => { if (e.key === 'aec_keybinds') reloadUserBinds(); });

function isBind(action, e) {
    const k = (e.key || '').toLowerCase();
    if (k === String(userBinds[action] || '').toLowerCase()) return true;
    if (userBinds[action] === BIND_DEFAULTS[action]) return (BIND_ALIASES[action] || []).includes(k);
    return false;
}

// กดปุ่มใน UI แล้วโฟกัสจะค้างอยู่ที่ปุ่มนั้น เบราว์เซอร์จึงเอา Space/Enter ไปกดปุ่มเดิมซ้ำ
// แทนที่จะเป็นคำสั่งในโลก (กระโดด/พิมพ์แชท) ผู้ใช้เลยต้องคลิกที่ว่างเพื่อ "กลับเข้า" โลก 3D ทุกครั้ง
// คืนโฟกัสให้ canvas ทันทีหลังปล่อยเมาส์ ยกเว้นตอนคลิกช่องพิมพ์ซึ่งผู้ใช้ตั้งใจโฟกัสอยู่
if (renderer && renderer.domElement) {
    renderer.domElement.tabIndex = 0;
    renderer.domElement.style.outline = 'none';
    document.addEventListener('pointerup', e => {
        if (!e.target || !e.target.closest) return;
        // ช่องพิมพ์และตัวเลือก ต้องคงโฟกัสไว้ให้ผู้ใช้พิมพ์/เลือกต่อได้
        if (e.target.closest('input, textarea, select, [contenteditable]')) return;
        // กล่องซ้อนที่เปิดอยู่ (บทเรียน/ตัวแก้จุด) มีปุ่มของตัวเอง ปล่อยให้โฟกัสอยู่ในนั้นตามปกติ
        if (e.target.closest('#ati-overlay, #chat-overlay, .modal-overlay')) return;
        const btn = e.target.closest('button');
        if (btn) btn.blur();
        renderer.domElement.focus({ preventScroll: true });
    });
}

window.addEventListener('keydown', (e) => {
    if (isTypingInField()) return;
    const key = e.key.toLowerCase();

    if (isBind('freelook', e)) {
        isFreeLook = !isFreeLook;
        if (!isFreeLook) resetCameraToAvatar();
        mpAppendChat({ name: 'ระบบกล้อง', color: '#00ffff', text: isFreeLook ? '🎥 โหมด Free Look (W A S D บินกล้องอิสระ)' : '👤 กลับสู่โหมดติดตามตัวละคร' });
        return;
    }
    if (isBind('forward', e))  { cancelAutoWalk(); moveStatus.forward = true; }
    if (isBind('backward', e)) { cancelAutoWalk(); moveStatus.backward = true; }
    if (isBind('left', e))     { cancelAutoWalk(); moveStatus.left = true; }
    if (isBind('right', e))    { cancelAutoWalk(); moveStatus.right = true; }
    if (isBind('jump', e) && !jumpConfig.isJumping && !isFreeLook) triggerAvatarJump();

    // แผงต่างๆ ยังใช้ปุ่มตายตัวเหมือนเดิม (ไม่ได้อยู่ในชุดที่ให้เปลี่ยนเอง)
    // หมายเหตุแป้นไทย (เกษมณี): H=้, M=ท, T=ะ
    if (key === 'h' || key === '้') togglePanelElement('dashboard');
    if (key === 'm' || key === 'ท') togglePanelElement('details-panel');
    if (key === 't' || key === 'ะ') togglePanelElement('transform-panel');
    if (key === 'u') togglePanelElement('multiplayer-panel');
    if (isBind('resetcam', e)) resetCameraToAvatar();
    if (isBind('mic', e)) toggleMic();                            // เปิด/ปิดไมค์
    if (isBind('chat', e)) { e.preventDefault(); openChatInput(); } // เปิดช่องพิมพ์แชท
});
window.addEventListener('keyup', (e) => {
    if (isBind('forward', e))  moveStatus.forward = false;
    if (isBind('backward', e)) moveStatus.backward = false;
    if (isBind('left', e))     moveStatus.left = false;
    if (isBind('right', e))    moveStatus.right = false;
});

function togglePanelElement(elementId) {
    const el = $(elementId);
    if (el) el.style.display = (el.style.display === 'none') ? 'block' : 'none';
}

let joystickManager = null;
let stickHeld = false;   // นิ้วอยู่บนจอยสติ๊ก (touch-world.js ใช้ตัดสินว่าอีกนิ้วคือการหันกล้อง)
function initMobileJoystick() {
    const zone = $('mobile-joystick-zone');
    if (!zone || typeof nipplejs === 'undefined') return;
    if (joystickManager) {   // สร้างใหม่ตอนหมุนจอ: ทิ้งตัวเก่าให้หมด ไม่งั้น listener ซ้อนกันและตัวละครเดินค้าง
        joystickManager.destroy();
        joystickManager = null;
        if (stickHeld) { stickHeld = false; moveStatus.forward = moveStatus.backward = moveStatus.left = moveStatus.right = false; }
    }
    zone.innerHTML = '';
    if (!zone.offsetWidth) return;   // ยังซ่อนอยู่ วัดตำแหน่งไม่ได้ — จะถูกเรียกอีกครั้งตอนเข้าโลก
    const manager = joystickManager = nipplejs.create({ zone, mode: 'static', position: { left: '50%', top: '50%' }, color: '#2F74D0', size: Math.min(110, zone.offsetWidth - 12) });
    manager.on('start', () => { stickHeld = true; });
    manager.on('move', (evt, data) => {
        if (!data.vector) return;
        cancelAutoWalk();
        const forward = data.vector.y, turn = data.vector.x, threshold = 0.2;
        moveStatus.forward = forward > threshold;
        moveStatus.backward = forward < -threshold;
        moveStatus.left = turn < -threshold;
        moveStatus.right = turn > threshold;
    });
    manager.on('end', () => { stickHeld = false; moveStatus.forward = moveStatus.backward = moveStatus.left = moveStatus.right = false; });
}
window.addEventListener('DOMContentLoaded', () => {
    initMobileJoystick();
});
window.addEventListener('resize', () => setTimeout(initMobileJoystick, 200));

// pointerdown ไม่ใช่ touchstart: ลำแสงของแว่นบางรุ่นนับเป็นเมาส์ ไม่ใช่นิ้ว
$('btn-mobile-jump')?.addEventListener('pointerdown', (e) => { e.preventDefault(); triggerAvatarJump(); });
$('btn-mobile-interact')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    interactNearestMesh();
});

// ============================================================
// 5. MODEL LOADING — factory model (local upload → Supabase, or cloud URL)
// ============================================================
let factoryModel = null;
let originalMaterials = new Map();
let currentMaterialMode = 'solid';
let initialFactoryScale = 1;
let factoryColliders = [];

const HITBOX_PADDING = 0.6; // ขยาย hitbox ให้ชนง่ายขึ้น ไม่ต้องเดินตามขอบโมเดลเป๊ะๆ
// ชิ้นที่กินพื้นที่เกินสัดส่วนนี้ของโรงงานทั้งหลัง ถือเป็นพื้น/ผนัง/โครงอาคาร
// มันครอบทุกจุดที่ผู้ใช้ยืนได้ ถ้านับเป็นการเดินชนด้วยก็จะได้ป้ายของมันตลอดเวลา
const SHELL_FOOTPRINT_RATIO = 0.6;

// รองรับโมเดลที่บีบอัดแบบ Draco (KHR_draco_mesh_compression) — จำเป็นสำหรับโมเดลโรงงาน
// ที่ export จาก CAD/BIM ซึ่งมักมีจำนวน vertex สูงมากจนไฟล์ใหญ่เกินจะโหลดตรงๆ ได้ไหว
const sharedDracoLoader = (typeof THREE.DRACOLoader === 'function') ? new THREE.DRACOLoader() : null;
if (sharedDracoLoader) sharedDracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');

function getLoaderForFile(fileName) {
    const ext = (fileName || '').split('.').pop().toLowerCase();
    if (ext === 'fbx') return new THREE.FBXLoader();
    const loader = new THREE.GLTFLoader();
    if (sharedDracoLoader) loader.setDRACOLoader(sharedDracoLoader);
    return loader;
}

// ปรับแต่ง mesh ให้เรนเดอร์เบาลง เหมาะกับโมเดลโรงงานที่มีชิ้นส่วนจำนวนมาก
function optimizeMeshForRender(mesh) {
    mesh.frustumCulled = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach(mat => {
            // material เริ่มต้นจาก loader มักเป็น FrontSide (เห็น/คลิกได้แค่ผิวด้านนอก) —
            // ผู้ใช้เดินเข้าไป "ข้างใน" ชิ้นส่วนได้จริง (เช่น เดินเข้าไปในถังหมัก หรือโมเดลที่
            // ถูกขยายสเกลใหญ่มากจนตัวละครยืนอยู่ในตัวชิ้นส่วน) ถ้าเป็น FrontSide การคลิกเลือก
            // (raycast) จากด้านในจะไม่ชนอะไรเลย เพราะไม่มีผิวด้านหน้าให้ชน จึงต้องเป็น DoubleSide เสมอ
            mat.side = THREE.DoubleSide;
            if (mat.roughness !== undefined) mat.roughness = 0.8;
            if (mat.metalness !== undefined) mat.metalness = 0.2;
        });
    }
}

function populateMeshList(root) {
    let meshCount = 0;
    const container = $('mesh-container');
    container.innerHTML = '';
    root.traverse(child => {
        if (!child.isMesh) return;
        meshCount++;
        // optimizeMeshForRender ต้องมาก่อนเสมอ (ตั้ง material.side = DoubleSide ให้คลิกเลือกได้
        // จากด้านในชิ้นส่วนด้วย) เพราะ originalMaterials เก็บสำเนาไว้ใช้ "คืนค่าตอน deselect/
        // เปลี่ยนโหมดพื้นผิว" — ถ้า clone ไปก่อนแก้ side จะได้สำเนาเก่าที่ยัง FrontSide ค้างอยู่
        // แล้วพอมีการคืนค่าทีหลัง (applyHighlight ตอน deselect, setFactoryMaterialMode) จะดึง
        // ค่า FrontSide เดิมกลับมาทับ ทำให้คลิกจากด้านในไม่ติดอีกหลังจากเคยเลือก/ยกเลิกเลือกไปแล้ว
        optimizeMeshForRender(child);
        originalMaterials.set(child.uuid, child.material.clone());
        if (!child._original3DName) child._original3DName = child.name || `Object_${meshCount}`;

        // คืนชื่อที่ผู้ใช้เคยแก้ไว้ — ข้อมูล sync มาจาก server ก่อนโมเดลโหลดเสร็จเสมอ
        // (เดิมทำเฉพาะตอนโหลดจากไฟล์ .zip ทำให้ชื่อที่แก้หายหลังรีเฟรช)
        const savedRec = workflowDatabase[child._original3DName];
        if (savedRec && savedRec.name) child.name = savedRec.name;

        const key = resolveDatabaseKey(child, child.name);
        const typeKey = resolveTypeKey(child, child.name);
        const item = document.createElement('div');
        item.className = 'mesh-item';
        item.innerText = `${getIconForType(typeKey || key)} ${child.name || child._original3DName}`;
        item.id = `mesh-item-${child.uuid}`;
        item.addEventListener('click', () => selectPart(child, '📋 คลิกจากรายการ'));
        item.addEventListener('contextmenu', (e) => { e.preventDefault(); openTypeSelector(child, child.name); });
        container.appendChild(item);
    });
    $('model-meta').innerHTML = `<span class="info-tag">ตรวจพบชิ้นส่วน: ${meshCount} รายการ</span>`;
    $('details-panel').style.display = 'block';
    return meshCount;
}

function applyTransform(t) {
    if (!factoryModel || !t) return;
    factoryModel.position.set(t.posX || 0, t.posY || 0, t.posZ || 0);
    factoryModel.rotation.y = t.rotY || 0;
    const sc = t.scale || 1;
    factoryModel.scale.set(initialFactoryScale * sc, initialFactoryScale * sc, initialFactoryScale * sc);
    syncSlidersWithModel();
    buildColliders();
}

function finalizeModelLoad(obj, opts) {
    factoryModel = obj.scene ? obj.scene : obj;
    populateMeshList(factoryModel);

    const box = new THREE.Box3().setFromObject(factoryModel);
    const size = box.getSize(new THREE.Vector3());
    initialFactoryScale = 12 / Math.max(size.x, size.y, size.z, 0.001);

    if (opts && opts.transform) {
        applyTransform(opts.transform);
    } else {
        factoryModel.scale.set(initialFactoryScale, initialFactoryScale, initialFactoryScale);
        const center = box.getCenter(new THREE.Vector3());
        factoryModel.position.set(-center.x * initialFactoryScale, 0, -center.z * initialFactoryScale);
    }

    scene.add(factoryModel);
    $('factory-status').innerText = `✓ โหลดสำเร็จ: ${opts && opts.label || ''}`;
    setFactoryMaterialMode(currentMaterialMode);
    buildColliders();
    buildProximityTags();
    buildPPEZones();
    syncSlidersWithModel();
    refreshTransformUiPermissions();
    applyFocusFromUrl();
}

// ============================================================
// 6.5 DEEP-LINK FOCUS — เปิดหน้าด้วย ?focus=<typeKey> (เช่น สแกน QR code ที่ติด
// หน้าอุปกรณ์จริงในโรงงาน) ให้ระบบเลือก/โฟกัสกล้องไปที่ชิ้นส่วนประเภทนั้นอัตโนมัติ
// ทันทีที่โมเดลโหลดเสร็จ — ทำครั้งเดียวต่อการเปิดหน้า (กันโฟกัสซ้ำตอนโมเดลรีโหลด)
// ============================================================
const FOCUS_TYPE_KEY = new URLSearchParams(window.location.search).get('focus');
let focusApplied = false;
function applyFocusFromUrl() {
    if (focusApplied || !FOCUS_TYPE_KEY || !factoryModel) return;
    let target = null;
    factoryModel.traverse(child => {
        if (target || !child.isMesh) return;
        if (resolveTypeKey(child, child.name) === FOCUS_TYPE_KEY) target = child;
    });
    if (!target) return; // โมเดลนี้ไม่มีชิ้นส่วนประเภทที่ขอ — เงียบไว้ ไม่ error
    focusApplied = true;
    selectPart(target, '🔗 เปิดจากลิงก์ / QR Code');
    const pos = new THREE.Vector3(); target.getWorldPosition(pos);
    if (avatarModel) {
        // โหมดมี avatar: พาตัวละครไปยืนใกล้ๆ จุดนั้น แทนการ teleport กล้องเฉยๆ
        avatarModel.position.set(pos.x + 2, avatarModel.position.y, pos.z + 2);
        resetCameraToAvatar();
    } else {
        // โหมด viewer (ไม่มี avatar): เลื่อนกล้อง/จุดหมุนไปที่ชิ้นส่วนนั้นตรงๆ
        controls.target.copy(pos);
        camera.position.set(pos.x + 4, pos.y + 3, pos.z + 4);
        controls.update();
    }
}

function disposeFactoryModel() {
    if (!factoryModel) return;
    disposeObjectDeep(factoryModel); // GAME FEEL ข้อ 4: ล้าง texture ด้วย (เดิมค้างบน GPU ทุกครั้งที่สลับโมเดล)
    scene.remove(factoryModel);
    factoryModel = null;
}

// ============================================================
// MODEL CACHE (IndexedDB) — เก็บไฟล์โมเดลดิบไว้ในเครื่องผู้ใช้ กันต้องดาวน์โหลดซ้ำ
// ทุกครั้งที่รีเฟรชหน้า (Supabase Storage ส่ง Cache-Control: no-cache มาให้ไฟล์ในบัคเก็ต
// models ทำให้ browser HTTP cache เชื่อถือไม่ได้ว่าจะข้ามการดาวน์โหลดจริงๆ โดยเฉพาะไฟล์
// ใหญ่ๆ หลักร้อย MB) เก็บสูงสุด MODEL_CACHE_MAX_ENTRIES ไฟล์ล่าสุด กันแคชบวมไม่จำกัด
// ============================================================
const MODEL_CACHE_DB = 'aec_model_cache';
const MODEL_CACHE_STORE = 'models';
const MODEL_CACHE_MAX_ENTRIES = 5;
// ไฟล์ที่ใหญ่กว่านี้ไม่แคช — ไฟล์ระดับนี้เสี่ยง browser out-of-memory ตอน parse อยู่แล้ว
// การเขียนสำเนาลง IndexedDB เพิ่ม (ซ้อนกับ buffer ที่กำลังป้อนให้ loader.parse()) มีแต่จะ
// เพิ่มหน่วยความจำสูงสุดตอนโหลด ทำให้พังง่ายกว่าเดิมโดยไม่ได้ประโยชน์ (ถ้าโหลดครั้งแรกพังอยู่แล้ว ก็ไม่มีทางถึงขั้นตอนแคชด้วยซ้ำ)
const MODEL_CACHE_MAX_FILE_BYTES = 120 * 1024 * 1024; // 120 MB

function openModelCacheDb() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) { reject(new Error('IndexedDB ไม่รองรับในเบราว์เซอร์นี้')); return; }
        const req = indexedDB.open(MODEL_CACHE_DB, 1);
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(MODEL_CACHE_STORE)) {
                req.result.createObjectStore(MODEL_CACHE_STORE, { keyPath: 'url' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}
async function getCachedModel(url) {
    try {
        const db = await openModelCacheDb();
        return await new Promise(resolve => {
            const req = db.transaction(MODEL_CACHE_STORE, 'readonly').objectStore(MODEL_CACHE_STORE).get(url);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        });
    } catch (err) { return null; }
}
async function putCachedModel(url, fileName, buf) {
    if (buf.byteLength > MODEL_CACHE_MAX_FILE_BYTES) return; // ดูหมายเหตุที่ MODEL_CACHE_MAX_FILE_BYTES ด้านบน
    try {
        const db = await openModelCacheDb();
        const tx = db.transaction(MODEL_CACHE_STORE, 'readwrite');
        const store = tx.objectStore(MODEL_CACHE_STORE);
        store.put({ url, fileName, buf, cachedAt: Date.now() });
        const all = await new Promise(resolve => {
            const req = store.getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => resolve([]);
        });
        if (all.length > MODEL_CACHE_MAX_ENTRIES) {
            all.sort((a, b) => a.cachedAt - b.cachedAt);
            all.slice(0, all.length - MODEL_CACHE_MAX_ENTRIES).forEach(e => store.delete(e.url));
        }
    } catch (err) { console.warn('[Model Cache] เซฟแคชไม่สำเร็จ (ไม่กระทบการใช้งานตอนนี้ แค่รอบหน้าจะโหลดจาก cloud อีกครั้ง):', err); }
}

// ตรวจขนาดไฟล์ก่อนโหลดจริงด้วย HEAD request (เบามาก ไม่ดึงเนื้อไฟล์) — ใช้ตัดสินใจว่า
// จะโหลดอัตโนมัติเลย หรือต้องรอผู้ใช้ยืนยันก่อนเพราะเสี่ยง OOM
async function checkUrlSize(url) {
    try {
        const res = await fetch(url, { method: 'HEAD' });
        const len = res.headers.get('content-length');
        return len ? parseInt(len, 10) : null;
    } catch (err) { return null; }
}

let pendingLargeModelLoad = null; // callback ที่รอผู้ใช้กด "โหลดเลย" ในกล่องเตือน
function showLargeModelPrompt(fileName, sizeBytes, onConfirm) {
    pendingLargeModelLoad = onConfirm;
    const sizeMb = (sizeBytes / 1024 / 1024).toFixed(0) + ' MB';
    $('large-model-name').innerText = fileName || 'โมเดล';
    $('large-model-size').innerText = sizeMb;
    $('canvas-large-model-prompt').style.display = 'flex';
    $('factory-status').innerText = `⏸️ รอการยืนยัน — โมเดล "${fileName}" (${sizeMb}) ใหญ่เกินกว่าจะโหลดอัตโนมัติ`;
}
window.confirmLoadLargeModel = function () {
    $('canvas-large-model-prompt').style.display = 'none';
    const fn = pendingLargeModelLoad;
    pendingLargeModelLoad = null;
    if (fn) fn();
};

// จุดเข้าโหลดโมเดลจริง (เรียกจาก self_init ตอนเข้าห้อง, load_model ตอนมีคนแชร์โมเดลใหม่,
// และตอนอัปโหลดเอง) — เช็คขนาดก่อนเสมอ ถ้าใหญ่เกิน AUTO_COMPRESS_MAX_FILE_BYTES จะไม่โหลด
// อัตโนมัติทันที (ทั้งฝั่งคนอัปโหลดเองและทุกคนในห้อง) แต่รอให้กดยืนยันก่อน — นี่คือขั้นตอนที่
// เคยทำให้เบราว์เซอร์ค้าง/แครชตอนแชร์โมเดลใหญ่แล้วระบบพยายามโหลดแสดงให้ทุกคนอัตโนมัติ
async function loadModelFromUrl(url, fileName, transform) {
    const source = modelSource(url, fileName);
    // ล้าง prompt/callback ค้างจากคำขอโหลดครั้งก่อนเสมอ กันกรณีโมเดล A ใหญ่เกินโชว์ prompt
    // ค้างไว้ แล้วมีคนแชร์โมเดล B (เล็กกว่า) มาแทนก่อนใครจะกดยืนยัน A — ไม่งั้น prompt ของ A
    // จะค้างอยู่บนจอทั้งที่ B โหลดเสร็จไปแล้วเบื้องหลัง
    $('canvas-large-model-prompt').style.display = 'none';
    pendingLargeModelLoad = null;
    const sizeBytes = await checkUrlSize(source);
    // โหมดตัวอย่างบนหน้า Login: ผู้ใช้กด ▶ ขอดูเองแล้ว และกล่องยืนยันจะถูกฉากบังมองไม่เห็น -> โหลดเลย
    if (sizeBytes && sizeBytes > AUTO_COMPRESS_MAX_FILE_BYTES && !PREVIEW_MODE) {
        showLargeModelPrompt(fileName, sizeBytes, () => loadModelFromUrlConfirmed(url, fileName, transform));
        // กล่องเตือนบนฉากอยู่ใต้ล็อบบี้ ผู้ใช้ที่ยังอยู่หน้าล็อบบี้จึงมองไม่เห็น — บอกที่ล็อบบี้ด้วย
        if (window.AecLoadUI) AecLoadUI.needConfirm(fileName, sizeBytes, () => window.confirmLoadLargeModel());
        return;
    }
    loadModelFromUrlConfirmed(url, fileName, transform);
}

// ในแว่น VR โหลดฉบับเบาของโมเดลเดียวกันแทน (vr-scene.js) เครื่องอื่นได้ไฟล์เดิม
function modelSource(url, fileName) { return window.AecVrScene ? window.AecVrScene.sourceFor(url, fileName) : url; }

function loadModelFromUrlConfirmed(url, fileName, transform) {
    const source = modelSource(url, fileName);
    currentSceneModelUrl = url;
    currentSceneModelName = fileName;
    disposeFactoryModel();
    originalMaterials.clear(); factoryColliders = [];
    const UI = window.AecLoadUI;
    if (UI) UI.begin(fileName);

    (async () => {
        let buf = null;
        const retry = () => loadModelFromUrlConfirmed(url, fileName, transform);
        const cached = source === url ? await getCachedModel(url) : null;   // ฉบับ VR ไฟล์เล็ก ให้แคชของเบราว์เซอร์ดูแล จะได้ไม่ค้างฉบับเก่า
        if (cached && cached.buf) {
            buf = cached.buf;
            $('factory-status').innerText = `⚡ โหลดจากแคชในเครื่อง (ไม่ต้องดาวน์โหลดซ้ำ)...`;
            if (UI) UI.cached();
        } else {
            $('factory-status').innerText = `⬇️ กำลังโหลดโมเดลจาก Cloud...`;
            try {
                buf = UI
                    ? await UI.fetchWithProgress(source, (got, total) => UI.download(got, total))
                    : await fetch(source).then(r => r.arrayBuffer());
            } catch (err) {
                $('factory-status').innerText = `❌ โหลดล้มเหลว`;
                console.error('ดึงไฟล์โมเดลไม่สำเร็จ:', err);
                if (UI) UI.fail('ดาวน์โหลดโมเดลไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่', retry);
                return;
            }
            if (source === url) putCachedModel(url, fileName, buf); // ไม่ await — เซฟแคชเบื้องหลัง ไม่บล็อกการแสดงผลโมเดล
        }
        currentModelRawBuffer = buf;
        currentModelRawFileName = fileName;
        const resourcePath = THREE.LoaderUtils.extractUrlBase(url);
        if (UI) { UI.parsing(); await nextPaint(); }
        getLoaderForFile(fileName || url).parse(buf, resourcePath, async obj => {
            try {
                if (UI) { UI.building(); await nextPaint(); }
                finalizeModelLoad(obj, { label: fileName, transform });
                if (UI) UI.done();
            } catch (err) {
                // เดิมถ้าขั้นนี้พลาด จะเงียบแล้วโลกว่างเปล่า ผู้ใช้ไม่รู้ว่าเกิดอะไรขึ้น
                console.error('สร้างโลกจากโมเดลไม่สำเร็จ:', err);
                $('factory-status').innerText = `❌ ประมวลผลโมเดลไม่สำเร็จ`;
                if (UI) UI.fail('ประมวลผลโมเดลไม่สำเร็จ', retry);
            }
        }, err => {
            $('factory-status').innerText = `❌ โหลดล้มเหลว`;
            console.error(err);
            if (UI) UI.fail('ไฟล์โมเดลเสียหรือเปิดไม่ได้', retry);
        });
    })();
}

function loadModelFromBlobUrl(blobUrl, fileName, transform, onDone) {
    disposeFactoryModel();
    originalMaterials.clear(); factoryColliders = [];
    $('factory-status').innerText = `⬇️ กำลังโหลดโมเดลจากไฟล์เซฟ...`;
    if (window.AecLoadUI) AecLoadUI.begin(fileName);
    getLoaderForFile(fileName).load(blobUrl, obj => {
        finalizeModelLoad(obj, { label: `${fileName} (จากไฟล์เซฟ)`, transform });
        if (window.AecLoadUI) AecLoadUI.done();
        if (onDone) onDone();
    }, xhr => {
        if (window.AecLoadUI && xhr && xhr.lengthComputable) AecLoadUI.download(xhr.loaded, xhr.total);
    }, err => {
        $('factory-status').innerText = `❌ โหลดโมเดลจากไฟล์เซฟล้มเหลว`;
        if (window.AecLoadUI) AecLoadUI.fail('โหลดโมเดลจากไฟล์เซฟไม่สำเร็จ');
        console.error(err);
    });
}

// ---------- Supabase upload (เก็บ config เดิมของผู้ใช้ไว้ ไม่แตะระบบ backend) ----------

// server ตรวจว่าเป็น admin แล้วออก URL อัปโหลดใช้ครั้งเดียวให้ ไฟล์วิ่งตรงไปที่เก็บ
// (เดิมอัปด้วย anon key ที่ฝังในหน้าเว็บ ซึ่งใครก็ก๊อปไปเขียนทับหรือลบไฟล์ได้)
async function uploadToSupabase(file) {
    const headers = await aecAuthHeaders();
    $('factory-status').innerText = `⬆️ กำลังอัปโหลด ${file.name}... (${(file.size / 1024 / 1024).toFixed(1)} MB)`;
    const ask = await fetch('/api/storage/model', { method: 'POST', headers, body: JSON.stringify({ fileName: file.name }) });
    const slot = await ask.json().catch(() => ({}));
    if (!ask.ok) throw new Error(slot.error || 'ขออัปโหลดไม่สำเร็จ');
    const res = await fetch(slot.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
    if (!res.ok) throw new Error(await res.text());
    return slot.publicUrl;
}
async function deleteFromSupabaseStorage(fileUrl) {
    if (!fileUrl) return;
    try {
        const fileName = decodeURIComponent(fileUrl.split('/').pop());
        const res = await fetch('/api/storage/models/' + encodeURIComponent(fileName), { method: 'DELETE', headers: await aecAuthHeaders() });
        if (!res.ok) console.warn('ลบไฟล์โมเดลไม่สำเร็จ:', (await res.json().catch(() => ({}))).error || res.status);
    } catch (err) { console.warn('ลบไฟล์โมเดลไม่สำเร็จ:', err); }
}

let currentSceneModelUrl = null, currentSceneModelName = null;
let currentModelRawBuffer = null, currentModelRawFileName = null;

// ---------- Model Library — เลือกโมเดลที่เคยอัปโหลดไว้ในบัคเก็ต Supabase มาใช้ซ้ำ
// ได้เลยโดยไม่ต้องอัปโหลดไฟล์จากเครื่องใหม่ (แก้ปัญหาโมเดลใหญ่ๆ เสียเวลาอัปโหลด
// ซ้ำซ้อนทุกครั้งที่อยากสลับกลับไปใช้โมเดลเดิม) ----------
window.refreshModelLibrary = async function () {
    const listEl = $('model-library-list');
    if (!listEl) return;
    listEl.innerHTML = '<div class="hint-text">กำลังโหลดรายการ...</div>';
    try {
        const res = await fetch('/api/storage/models', { headers: await aecAuthHeaders() });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || res.status);
        const modelFiles = body.files || [];
        if (!modelFiles.length) { listEl.innerHTML = '<div class="hint-text">ยังไม่มีโมเดลที่เคยอัปโหลดไว้</div>'; return; }
        listEl.innerHTML = '';
        modelFiles.forEach(f => {
            const sizeMb = f.size ? (f.size / 1024 / 1024).toFixed(1) + ' MB' : '';
            const displayName = f.name.replace(/^model_\d+_/, ''); // ตัด timestamp prefix ออกให้อ่านง่าย
            const row = document.createElement('div');
            row.className = 'model-lib-row';
            row.innerHTML = `<div style="overflow:hidden;"><div class="mlr-name">${escHtml(displayName)}</div><div class="mlr-meta">${sizeMb}</div></div>`;
            const btn = document.createElement('button');
            btn.className = 'mlr-use-btn';
            btn.textContent = 'ใช้โมเดลนี้';
            btn.addEventListener('click', () => useModelFromLibrary(f.name));
            row.appendChild(btn);
            listEl.appendChild(row);
        });
        refreshRoleUi(); // รายการเพิ่งวาดใหม่ ต้องบังคับสิทธิ์ซ้ำกับปุ่มที่เพิ่งสร้าง
    } catch (err) {
        listEl.innerHTML = '<div class="hint-text" style="color:#ef4444;">โหลดรายการไม่สำเร็จ</div>';
        console.error('[Model Library] โหลดรายการไม่สำเร็จ:', err);
    }
};
function useModelFromLibrary(fileName) {
    const url = `${SUPABASE_URL}/storage/v1/object/public/${SUPABASE_BUCKET}/${fileName}`;
    if (mpSocket && mpSocket.connected) mpSocket.emit('model_shared', { url, fileName });
    else loadModelFromUrl(url, fileName);
}

// ============================================================
// AUTO-COMPRESS ON UPLOAD — ไฟล์ .fbx/.gltf ที่อัปโหลดใหม่จะถูกแปลงเป็น .glb (binary,
// กะทัดรัดกว่า FBX/GLTF มาก) โดยอัตโนมัติก่อนอัปโหลดขึ้น Supabase — mesh/ชื่อ object
// ทุกชิ้นยังอยู่ครบเหมือนเดิม (แค่เปลี่ยน "หีบห่อ" ไฟล์ใหม่ ไม่ตัดชิ้นส่วนออก) พร้อมย่อ
// texture ที่ใหญ่เกินจำเป็นลงด้วย กันโมเดลใหม่ๆ โหลดช้า/ค้างซ้ำแบบที่เจอไปก่อนหน้า
// ============================================================
const AUTO_COMPRESS_EXTENSIONS = ['fbx', 'gltf']; // .glb บีบอัดอยู่แล้วในตัว ไม่ต้องแปลงซ้ำ
const MAX_TEXTURE_DIM = 2048; // texture ใหญ่กว่านี้ (ต่อด้าน) จะถูกย่อลงมาก่อน export
// ไฟล์ที่ใหญ่กว่านี้ "ข้าม" ขั้นตอนบีบอัด แล้วอัปโหลดไฟล์ต้นฉบับไปตรงๆ เหมือนก่อนมีฟีเจอร์นี้
// เหตุผล: เดิมการอัปโหลดเป็นแค่ส่งไบต์ดิบขึ้น Supabase ไม่ต้อง parse ในเบราว์เซอร์เลย ความเสี่ยง
// OOM มีแค่ตอน "เปิดดู" ทีหลัง แต่การบีบอัดอัตโนมัตินี้ต้อง parse ไฟล์ตั้งแต่ตอนอัปโหลดเลย —
// ถ้าไม่จำกัดขนาดไว้ จะกลายเป็นว่าไฟล์ใหญ่ๆ ที่เคยอัปโหลดสำเร็จ (แค่ค้างตอนเปิดดูทีหลัง) จะ
// พังตั้งแต่ตอนอัปโหลดแทน (ยืนยันจริงจากไฟล์ 100-200MB ที่ทำให้เบราว์เซอร์ out-of-memory
// ระหว่างขั้นตอน parse เพื่อบีบอัดนี้)
const AUTO_COMPRESS_MAX_FILE_BYTES = 80 * 1024 * 1024; // 80 MB

function parseModelBufferAsync(loader, buf, resourcePath) {
    return new Promise((resolve, reject) => { loader.parse(buf, resourcePath, resolve, reject); });
}

// ย่อ texture ที่ใหญ่เกิน maxDim ผ่าน canvas — ลดหน่วยความจำ/ขนาดไฟล์ลงมากโดยรูปทรง/
// ชิ้นส่วนของโมเดลไม่เปลี่ยน (แค่ความละเอียดพื้นผิวลดลง)
function downscaleOversizedTextures(root, maxDim) {
    const seen = new Set();
    root.traverse(child => {
        if (!child.isMesh || !child.material) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach(mat => {
            ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap'].forEach(key => {
                const tex = mat[key];
                if (!tex || !tex.image || seen.has(tex.uuid)) return;
                seen.add(tex.uuid);
                const img = tex.image;
                const w = img.width, h = img.height;
                if (!w || !h || Math.max(w, h) <= maxDim) return;
                const scale = maxDim / Math.max(w, h);
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(w * scale);
                canvas.height = Math.round(h * scale);
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                tex.image = canvas;
                tex.needsUpdate = true;
            });
        });
    });
}

function exportObjectToGlb(obj) {
    // GLTFExporter (three@0.128) เป็น parse(input, onDone, options) แค่ 3 พารามิเตอร์
    // ไม่มี onError callback แยก — ห่อด้วย try/catch เอาเองแทน
    return new Promise((resolve, reject) => {
        try {
            new THREE.GLTFExporter().parse(obj, result => {
                if (result instanceof ArrayBuffer) resolve(result);
                else reject(new Error('GLTFExporter ไม่ได้คืนค่าเป็น binary (.glb) ตามที่ตั้งค่าไว้'));
            }, { binary: true, embedImages: true });
        } catch (err) {
            reject(err instanceof Error ? err : new Error(String(err)));
        }
    });
}

// yield ให้ browser paint ข้อความสถานะก่อนเริ่มงานหนัก — parse/export ยัง block main thread
// เหมือนเดิม (Three.js loader ไม่รองรับ Web Worker) แต่อย่างน้อยผู้ใช้เห็นข้อความ "กำลัง
// บีบอัด..." ก่อนหน้าจอจะหยุดตอบสนองชั่วคราว แทนที่จะค้างเงียบๆ ไม่รู้สถานะ
// ใช้ setTimeout แทน requestAnimationFrame เพราะ rAF จะถูก browser พักการทำงานถ้าแท็บ
// ไม่ได้ active/มองเห็นอยู่ ทำให้ค้างได้ถ้าผู้ใช้สลับแท็บระหว่างอัปโหลด
function nextPaint() { return new Promise(r => setTimeout(r, 0)); }

async function autoCompressModelFile(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!AUTO_COMPRESS_EXTENSIONS.includes(ext)) return file; // .glb อยู่แล้ว ไม่ต้องแปลง
    if (file.size > AUTO_COMPRESS_MAX_FILE_BYTES) {
        // ดูหมายเหตุที่ AUTO_COMPRESS_MAX_FILE_BYTES — ไฟล์ใหญ่ระดับนี้ parse เองก็เสี่ยง OOM
        // พอกับตอนเปิดดู ไม่คุ้มที่จะเสี่ยงพังตั้งแต่ตอนอัปโหลด อัปโหลดไฟล์ต้นฉบับตรงๆ แทน
        $('factory-status').innerText = `⚠️ ไฟล์ใหญ่กว่า ${(AUTO_COMPRESS_MAX_FILE_BYTES / 1024 / 1024).toFixed(0)} MB — ข้ามขั้นตอนบีบอัดอัตโนมัติ (เสี่ยงเบราว์เซอร์ค้างตอนแปลงไฟล์) จะอัปโหลดไฟล์ต้นฉบับแทน`;
        await nextPaint();
        return file;
    }

    $('factory-status').innerText = `🗜️ กำลังบีบอัด ${file.name} เป็น .glb (ไฟล์ใหญ่อาจใช้เวลาสักครู่ อย่าปิดแท็บ)...`;
    await nextPaint();
    try {
        const buf = await file.arrayBuffer();
        const obj = await parseModelBufferAsync(getLoaderForFile(file.name), buf, '');
        const root = obj.scene ? obj.scene : obj;

        $('factory-status').innerText = `🗜️ กำลังลดขนาด texture ที่ใหญ่เกินไป...`;
        await nextPaint();
        downscaleOversizedTextures(root, MAX_TEXTURE_DIM);

        $('factory-status').innerText = `🗜️ กำลังเข้ารหัสเป็น .glb...`;
        await nextPaint();
        const glbBuffer = await exportObjectToGlb(root);

        const newName = file.name.replace(/\.(fbx|gltf)$/i, '') + '.glb';
        const glbFile = new File([glbBuffer], newName, { type: 'model/gltf-binary' });
        const savedPct = Math.round((1 - glbFile.size / file.size) * 100);
        $('factory-status').innerText = `✓ บีบอัดสำเร็จ: ${(file.size / 1024 / 1024).toFixed(1)} MB → ${(glbFile.size / 1024 / 1024).toFixed(1)} MB` +
            (savedPct > 0 ? ` (เล็กลง ${savedPct}%)` : ' (ขนาดใกล้เคียงเดิม)');
        return glbFile;
    } catch (err) {
        console.warn('[Auto-Compress] แปลงเป็น .glb ไม่สำเร็จ — จะอัปโหลดไฟล์ต้นฉบับแทน:', err);
        $('factory-status').innerText = `⚠️ บีบอัดไม่สำเร็จ (${err.message || 'ไฟล์อาจใหญ่เกินไปสำหรับเบราว์เซอร์'}) — จะอัปโหลดไฟล์ต้นฉบับแทน`;
        await nextPaint();
        return file; // fallback: อัปโหลดไฟล์เดิมไปแทน ดีกว่าอัปโหลดไม่ได้เลย
    }
}

$('factory-input')?.addEventListener('change', async function (event) {
    const files = event.target.files;
    if (!files.length) return;
    let modelFile = null;
    for (const f of files) { if (['gltf', 'glb', 'fbx'].includes(f.name.split('.').pop().toLowerCase())) { modelFile = f; break; } }
    if (!modelFile) { $('factory-status').innerText = '❌ ไม่พบไฟล์ 3D หลัก (.gltf/.glb/.fbx)'; return; }
    if (modelFile.size > MODEL_CACHE_MAX_FILE_BYTES) {
        const sizeMb = (modelFile.size / 1024 / 1024).toFixed(0);
        const proceed = confirm(
            `ไฟล์นี้ขนาด ${sizeMb} MB — ใหญ่มากสำหรับดูในเบราว์เซอร์ มีความเสี่ยงสูงที่หน้าจะค้าง/แครช (Out of Memory) ตอนบีบอัด/โหลด\n\n` +
            `ระบบจะพยายามบีบอัดเป็น .glb ให้อัตโนมัติก่อนอัปโหลด แต่ถ้าไฟล์ใหญ่เกินไปเบราว์เซอร์ก็ยังอาจแครชได้ระหว่างขั้นตอนนี้อยู่ดี\n\n` +
            `ยืนยันจะอัปโหลดไฟล์นี้ต่อเลยหรือไม่?`
        );
        if (!proceed) { $('factory-status').innerText = 'ยกเลิกอัปโหลด — ไฟล์ใหญ่เกินไป'; event.target.value = ''; return; }
    }
    try {
        modelFile = await autoCompressModelFile(modelFile); // แปลง .fbx/.gltf เป็น .glb บีบอัดก่อนอัปโหลด (ถ้าทำได้)
        currentModelRawBuffer = await modelFile.arrayBuffer();
        currentModelRawFileName = modelFile.name;
        const url = await uploadToSupabase(modelFile);
        if (mpSocket && mpSocket.connected) mpSocket.emit('model_shared', { url, fileName: modelFile.name });
        else loadModelFromUrl(url, modelFile.name);
        window.refreshModelLibrary(); // ให้ไฟล์ที่เพิ่งอัปโหลดขึ้นในคลังทันที ไม่ต้องกดรีเฟรชเอง
    } catch (err) {
        $('factory-status').innerText = `❌ อัปโหลดล้มเหลว: ${err.message}`;
    }
});

// อัตราส่วนที่แอดมินปรับ "ขนาดโมเดล (Scale)" ไว้ตอนนี้ เทียบกับขนาดตั้งต้น — วงความปลอดภัย
// ทุกชนิด (PPE zone, Ex-Zone, ระยะร่น, รัศมีฟ้าผ่า) และระยะ padding ของ hitbox ต้องคูณด้วย
// ค่านี้เสมอ ไม่งั้นตอนขยายโมเดลใหญ่ขึ้น วงพวกนี้จะยังเป็นขนาดเดิม ดูเล็กเกินไปเทียบกับโมเดล
function currentModelScaleFactor() {
    return factoryModel ? factoryModel.scale.x / initialFactoryScale : 1;
}

function buildColliders() {
    factoryColliders = [];
    // โมเดล/ตำแหน่ง/สเกลเปลี่ยน — ค่า calibrate พื้นเดิมใช้ไม่ได้แล้ว ต้องหาใหม่
    dynamicGroundY = null;
    groundFootOffset = null;
    groundSnapped = false;   // โมเดลเปลี่ยน ระดับพื้นเปลี่ยน ต้องหาใหม่
    if (!factoryModel) return;
    factoryModel.updateMatrixWorld(true);
    const padding = HITBOX_PADDING * currentModelScaleFactor();

    // ขนาดของทั้งโมเดล ใช้เทียบว่าชิ้นไหนใหญ่ระดับ "ทั้งโรงงาน"
    const whole = new THREE.Box3().setFromObject(factoryModel);
    const wholeSize = whole.getSize(new THREE.Vector3());
    const wholeFootprint = Math.max(wholeSize.x * wholeSize.z, 1e-6);

    factoryModel.traverse(child => {
        if (!child.isMesh) return;
        const box = new THREE.Box3().setFromObject(child);
        if (box.isEmpty()) return;                      // เมชเปล่า ไม่มีอะไรให้ชน
        const size = box.getSize(new THREE.Vector3());
        box.expandByScalar(padding);
        factoryColliders.push({
            uuid: child.uuid, mesh: child, box,
            // ปริมาตรใช้ตัดสินว่าชิ้นไหน "เจาะจงกว่า" เมื่อกล่องซ้อนกันหลายชั้น
            volume: Math.max(size.x * size.y * size.z, 1e-6),
            // พื้น/ผนัง/โครงอาคาร: เดินชนไม่ได้ แต่ยังคลิกเลือกดูข้อมูลได้ตามปกติ
            walkable: (size.x * size.z) / wholeFootprint < SHELL_FOOTPRINT_RATIO
        });
    });

    // ขนาดโมเดลเพิ่งถูกคำนวณใหม่ -> เพดานซูมของมุมมองบนต้องตามไปด้วย
    // เรียกที่นี่ที่เดียว ครอบคลุมทุกทางที่โมเดลเปลี่ยน (โหลดใหม่ / ย้าย / ขยาย)
    recalcTopViewRange();
}

function setFactoryMaterialMode(mode) {
    currentMaterialMode = mode;
    ['mode-solid', 'mode-wireframe', 'mode-xray'].forEach(m => { const el = $(m); if (el) el.className = `mode-btn ${m === 'mode-' + mode ? 'active' : ''}`; });
    if (!factoryModel) return;
    factoryModel.traverse(child => {
        if (!child.isMesh) return;
        const orig = originalMaterials.get(child.uuid);
        if (!orig) return;
        child.material.dispose();
        if (mode === 'solid') child.material = orig.clone();
        else if (mode === 'wireframe') child.material = new THREE.MeshStandardMaterial({ color: 0x22d3ee, wireframe: true });
        else child.material = new THREE.MeshStandardMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.18, depthWrite: false });
    });
}
window.setFactoryMaterialMode = setFactoryMaterialMode;

// ============================================================
// 6. SELECTION / INTERACTION — REQ 4 & 6
// "ชี้" (raycast click/tap) หรือ "เดินชน" (collision) เพื่อขึ้นข้อมูล
// ชี้ซ้ำที่จุดเดิม หรือเดินออกไปไกล -> ข้อมูลหายอัตโนมัติ
// ไม่มีการ "จับ/ลาก" ชิ้นส่วนใดๆ (ตามที่ระบุว่าจะทำให้ระบบซับซ้อนเกินไป)
// ============================================================
const selection = { uuid: null, key: 'default', viaWalkCollision: false };
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const PROXIMITY_RANGE = 3.0;   // ระยะขยายป้าย (ตามคู่มือ 2-3 เมตร)
const DESELECT_DISTANCE = 6;   // ระยะที่ถือว่า "เดินเลยวัตถุ" แล้วปิดป้าย

function isEditingActive() {
    const grp = $('edit-actions-group');
    return grp && grp.style.display !== 'none';
}

function applyHighlight(uuid) {
    if (!factoryModel || currentMaterialMode !== 'solid') return;
    factoryModel.traverse(child => {
        if (!child.isMesh) return;
        if (child.uuid === uuid) child.material = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x0a1f4d });
        else if (originalMaterials.has(child.uuid)) child.material = originalMaterials.get(child.uuid).clone();
    });
}

// opts.force = true -> "วาดป้ายใหม่" ไม่ใช่ "สลับเปิด/ปิด"
// จำเป็นเมื่อข้อมูลของชิ้นที่เลือกอยู่เปลี่ยนไป (เช่นเพิ่งกำหนด type ให้มัน) เพราะกติกา
// toggle ด้านล่างจะไปปิดป้ายทิ้งแทนที่จะรีเฟรช ทำให้ดูเหมือน "กด type แล้วไม่เปลี่ยน"
function selectPart(mesh, method, opts) {
    if (!mesh || !factoryModel) return;
    if (isEditingActive()) return; // ห้ามสลับชิ้นส่วนระหว่างแก้ไขข้อมูลค้างอยู่

    // REQ 6: "ชี้ซ้ำ" ที่จุดเดิม -> ปิดป้าย (toggle)
    if (!(opts && opts.force) && selection.uuid === mesh.uuid) { deselectPart(); return; }

    selection.uuid = mesh.uuid;
    // ป้ายที่เปิดจากการ "เดินชน" เท่านั้นที่ควรปิดอัตโนมัติเมื่อเดินออกห่าง (checkAutoDeselect) —
    // ป้ายที่เปิดจากการคลิก/เลือกจากลิสต์/QR ต้องค้างอยู่แม้ตัวละครอยู่ไกล ไม่งั้นคลิกวัตถุที่อยู่
    // ไกลๆ จะเห็นป้ายเปิดแวบเดียวแล้วปิดตัวเองทันทีในเฟรมถัดไป (ดูเหมือนคลิกไม่ติดอะไรเลย)
    selection.viaWalkCollision = (method === '🚶 ตัวละครเดินชนวัตถุ');
    const key = resolveDatabaseKey(mesh, mesh.name);
    selection.key = key;
    applyHighlight(mesh.uuid);

    const data = workflowDatabase[key] || workflowDatabase.default;
    renderWorkflowUI(data.name || mesh.name, data.desc, data.steps, method, data.colorClass || 'tag-blue');
    cancelLiveEdit();
    $('process-panel').style.display = 'block';
    const walkBtn = $('btn-walk-to');
    if (walkBtn) walkBtn.style.display = avatarModel ? 'inline-flex' : 'none'; // มีเฉพาะโหมด Metaverse ที่มี avatar
    const warpBtn = $('btn-warp-to');
    if (warpBtn) warpBtn.style.display = avatarModel ? 'inline-flex' : 'none';
}

// เปิดบทเรียน "ลองใช้งาน" ของ type ที่ชิ้นส่วนนี้เป็นอยู่
// ผูกกับ type ไม่ใช่กับชิ้นส่วน — กำหนด type ให้ชิ้นไหนก็ได้บทเรียนของ type นั้นทันที
function openTypeInteraction() {
    if (!window.AecTypeInteractions) return;
    const mesh = selection.uuid && factoryModel ? factoryModel.getObjectByProperty('uuid', selection.uuid) : null;
    const typeKey = mesh ? (resolveTypeKey(mesh, mesh.name) || 'default') : 'default';
    const data = workflowDatabase[selection.key] || workflowDatabase.default;
    AecTypeInteractions.open(typeKey, data.name || (mesh && mesh.name) || '');
}
window.openTypeInteraction = openTypeInteraction;

function deselectPart() {
    selection.uuid = null;
    selection.key = 'default';
    selection.viaWalkCollision = false;
    $('process-panel').style.display = 'none';
    const walkBtn = $('btn-walk-to');
    if (walkBtn) walkBtn.style.display = 'none';
    const warpBtn = $('btn-warp-to');
    if (warpBtn) warpBtn.style.display = 'none';
    if (factoryModel && currentMaterialMode === 'solid') {
        factoryModel.traverse(child => {
            if (child.isMesh && originalMaterials.has(child.uuid)) child.material = originalMaterials.get(child.uuid).clone();
        });
    }
}

// ปุ่ม "🚶 เดินไปที่นี่" ในป้ายข้อมูล — เดินอัตโนมัติเข้าหาชิ้นส่วนที่เลือกอยู่ ไม่ต้องเดินเองก็ถึง
// (มีเฉพาะโหมด Metaverse ที่มี avatar — โหมด Digital Twin viewer ไม่มีตัวละครให้เดิน)
// ============================================================
// วาร์ป — ย้ายตัวละครไปที่หมายทันที ไม่ต้องเดิน
// โรงงานกว้างหลายร้อยเมตร การเดินจากมุมหนึ่งไปอีกมุมใช้เวลานานมาก
// ============================================================
const WARP_STOP_DIST = 4;      // ไปยืนห่างจากตัวชิ้นส่วนเท่านี้ ไม่ใช่โผล่ทับกลางชิ้น

function warpToPoint(x, z, label) {
    if (!avatarModel) {
        mpAppendChat({ name: '⚡ ระบบ', color: '#94a3b8', text: 'โหมดนี้ไม่มีตัวละครให้ย้าย — เปิดในโหมด Metaverse เพื่อใช้งาน' });
        return false;
    }
    autoWalk.active = false;                       // กำลังเดินอัตโนมัติอยู่ก็ยกเลิก
    const hud = $('walk-arrow-hud'); if (hud) hud.style.display = 'none';
    const btn = $('btn-walk-to'); if (btn) btn.classList.remove('walk-active');
    if (isFreeLook) { isFreeLook = false; resetCameraToAvatar(); }

    avatarModel.position.x = x;
    avatarModel.position.z = z;
    // ที่ใหม่พื้นอาจอยู่คนละระดับกับที่เดิม สั่งให้หาระดับพื้นใหม่แล้ววางตัวลงไปเลย
    // ไม่งั้นจะติดกฎ "ขึ้น/ลงได้ทีละไม่เกินกี่เมตร" แล้วค้างลอยหรือจมอยู่
    groundSnapped = false;
    jumpConfig.velocity = 0;
    jumpConfig.isJumping = false;
    updateDynamicGroundY();
    if (dynamicGroundY !== null) avatarModel.position.y = dynamicGroundY;
    resetCameraToAvatar();
    if (label) mpAppendChat({ name: '⚡ วาร์ป', color: '#a855f7', text: `ย้ายมาที่ "${label}" แล้ว` });
    return true;
}

// วาร์ปไปหาชิ้นส่วนที่เลือกอยู่ — ไปยืนด้านที่หันหน้าเข้าหาตัวชิ้น ไม่โผล่ทับกลางชิ้น
window.warpToSelected = function () {
    if (!avatarModel || !factoryModel || !selection.uuid) return;
    const col = factoryColliders.find(c => c.uuid === selection.uuid);
    let targetPos = null, radius = WARP_STOP_DIST;
    if (col) {
        targetPos = col.box.getCenter(new THREE.Vector3());
        const sz = col.box.getSize(new THREE.Vector3());
        // ชิ้นใหญ่ต้องยืนห่างขึ้นตามขนาด ไม่งั้นวาร์ปไปโผล่ในเนื้อถัง
        radius = Math.max(WARP_STOP_DIST, Math.max(sz.x, sz.z) / 2 + 2);
    } else {
        factoryModel.traverse(c => { if (!targetPos && c.isMesh && c.uuid === selection.uuid) { targetPos = new THREE.Vector3(); c.getWorldPosition(targetPos); } });
    }
    if (!targetPos) return;
    // เข้าหาจากทิศที่ตัวละครอยู่ตอนนี้ จะได้ไม่ต้องเดาว่าด้านไหนของชิ้นเป็นทางเข้า
    const dx = avatarModel.position.x - targetPos.x;
    const dz = avatarModel.position.z - targetPos.z;
    const len = Math.hypot(dx, dz) || 1;
    const x = targetPos.x + (dx / len) * radius;
    const z = targetPos.z + (dz / len) * radius;
    if (warpToPoint(x, z)) {
        avatarModel.lookAt(targetPos.x, avatarModel.position.y, targetPos.z);   // หันหน้าเข้าหาชิ้นที่เลือก
        const name = $('process-title') ? $('process-title').innerText.replace(/^⚙️ โซน: /, '') : '';
        mpAppendChat({ name: '⚡ วาร์ป', color: '#a855f7', text: `ย้ายมาที่ "${name}" แล้ว` });
    }
};

window.warpToMarker = function (id) {
    const m = markerStore[id];
    if (m) warpToPoint(m.x, m.z, m.name);
};

function walkToSelected() {
    if (!avatarModel || !factoryModel || !selection.uuid) return;
    // ใช้จุดกึ่งกลาง "กล่องขอบเขต" ของชิ้นส่วน (เหมือนที่ระบบชนใช้) แทนจุดหมุน (pivot) ของโมเดล —
    // โมเดลที่ export จาก CAD มักตั้ง pivot ไว้มุมใดมุมหนึ่งไม่ตรงกลางชิ้นงานจริง ถ้าใช้ pivot ตรงๆ
    // ตัวละครจะเดินไปหยุดที่จุดที่ดูไม่ตรงกับรูปทรงที่ไฮไลท์ไว้บนจอ
    let targetPos = null;
    const col = factoryColliders.find(c => c.uuid === selection.uuid);
    if (col) { targetPos = col.box.getCenter(new THREE.Vector3()); }
    else {
        factoryModel.traverse(child => { if (!targetPos && child.isMesh && child.uuid === selection.uuid) { targetPos = new THREE.Vector3(); child.getWorldPosition(targetPos); } });
    }
    if (!targetPos) return;
    if (isFreeLook) { isFreeLook = false; resetCameraToAvatar(); } // เดินอัตโนมัติต้องอยู่โหมดกล้องติดตามตัวละคร
    autoWalk.active = true;
    autoWalk.targetX = targetPos.x;
    autoWalk.targetZ = targetPos.z;
    const hud = $('walk-arrow-hud'); if (hud) hud.style.display = 'flex';
    const btn = $('btn-walk-to'); if (btn) btn.classList.add('walk-active');
}
window.walkToSelected = walkToSelected;

// เดินอัตโนมัติไปยังพิกัดที่ระบุ (ไม่ต้องมีชิ้นส่วนถูกเลือก) — ใช้กับจุดที่ปักไว้
// และการเรียกรวมพลฉุกเฉิน (REQ 3)
function walkToPoint(x, z) {
    if (!avatarModel) return false;
    if (isFreeLook) { isFreeLook = false; resetCameraToAvatar(); }
    autoWalk.active = true;
    autoWalk.targetX = x;
    autoWalk.targetZ = z;
    const hud = $('walk-arrow-hud'); if (hud) hud.style.display = 'flex';
    return true;
}
window.walkToPoint = walkToPoint;

function cancelAutoWalk() {
    if (!autoWalk.active) return;
    autoWalk.active = false;
    moveStatus.forward = false;
    const hud = $('walk-arrow-hud'); if (hud) hud.style.display = 'none';
    const btn = $('btn-walk-to'); if (btn) btn.classList.remove('walk-active');
}
window.cancelAutoWalk = cancelAutoWalk;

function updateWalkArrowHud(dist, angleDiff) {
    const icon = $('walk-arrow-icon');
    if (icon) icon.style.transform = `rotate(${angleDiff}rad)`;
    const distEl = $('walk-arrow-dist');
    if (distEl) distEl.textContent = dist.toFixed(1) + ' ม.';
}

// ชี้ (คลิกเมาส์ / แตะจอ) — แยกจาก drag กล้อง โดยเช็คระยะขยับของ pointer
let pointerDownPos = null, pointerDownTime = 0;
renderer.domElement.addEventListener('pointerdown', (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY }; pointerDownTime = Date.now();
    if (markerMove) markerMove.dragged = false;
});
renderer.domElement.addEventListener('pointerup', (e) => {
    if (!pointerDownPos) return;
    const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    const elapsed = Date.now() - pointerDownTime;
    pointerDownPos = null;
    if (moved > 6 || elapsed > 600) return; // ถือว่าเป็นการลากกล้อง ไม่ใช่การชี้เลือก

    if (markerMove) { handleMarkerMoveClick(e); return; } // กำลังย้ายจุด: แตะตรงไหน = จุดไปอยู่ตรงนั้น
    if (measureMode) { handleMeasureClick(e); return; } // โหมดวัดระยะ: คลิก = ปักหมุด ไม่ใช่เลือกชิ้นส่วน
    if (radiusPickActive) { handleRadiusPickClick(e); return; }  // กำลังคลิกกำหนดรัศมีให้จุดที่แก้ไขอยู่
    if (markerPlaceMode) { handleMarkerPlaceClick(e); return; }  // โหมดคลิกวางจุด: คลิก = วางจุดตรงนั้น

    if (!factoryModel) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObject(factoryModel, true);
    // ในแว่น (แบบหน้าเว็บ) ไม่มีคีย์บอร์ด: กดที่พื้น = เดินไปตรงนั้น
    const walkTo = window.AecHeadset && AecHeadset.floorPoint(raycaster.ray, hits[0]);
    if (walkTo) { walkToPoint(walkTo.x, walkTo.z); return; }
    if (hits.length > 0) selectPart(hits[0].object, '👆 ชี้เลือกอุปกรณ์');
    else deselectPart(); // ชี้พื้นที่ว่าง -> ปิดป้าย
});

function interactNearestMesh() {
    if (!factoryModel || !avatarModel) return;
    let closest = null, minDist = 5;
    factoryModel.traverse(child => {
        if (!child.isMesh) return;
        const p = new THREE.Vector3(); child.getWorldPosition(p);
        const d = avatarModel.position.distanceTo(p);
        if (d < minDist) { minDist = d; closest = child; }
    });
    if (closest) selectPart(closest, '📱 แตะปุ่ม Interact');
}

// REQ 4: เดินชน hitbox -> ขึ้นข้อมูลทันที (ไม่บล็อกการเดิน เดินทะลุได้อิสระ)
// ระหว่างเดินอัตโนมัติไปหาชิ้นส่วนที่เลือกไว้ (walkToSelected) ห้ามให้ชิ้นส่วนอื่นที่บังเอิญ
// เดินผ่านแนวมาแย่งเปลี่ยนป้ายข้อมูล/ไฮไลท์ไปกลางทาง — ผู้ใช้กด "เดินไปที่นี่" เพราะอยากดูข้อมูล
// ของชิ้นที่เลือกไว้ตอนไปถึง ไม่ใช่ของอย่างอื่นที่บังเอิญอยู่ระหว่างทาง
function checkWalkCollision(nextX, nextZ, currentY) {
    // กล่องชนซ้อนกันได้หลายชั้นเสมอ — ปั๊มตั้งอยู่บนแท่น ในอาคาร บนพื้น
    // เดิมเอาชิ้นแรกที่เจอตามลำดับ traverse ซึ่งไม่ได้เรียงตามความใกล้เลย
    // ชิ้นใหญ่จึงชนะตลอด ผู้ใช้ยืนตรงไหนก็ได้ป้ายเดิมซ้ำๆ
    // ตอนนี้ดูให้ครบแล้วเลือกชิ้นที่เล็กที่สุด = ของที่ยืนติดอยู่จริง
    let best = null;
    for (const col of factoryColliders) {
        const targeted = autoWalk.active && col.uuid === selection.uuid;
        if (autoWalk.active && !targeted) continue;
        // ชิ้นระดับอาคารไม่นับเป็นการเดินชน ยกเว้นกรณีสั่งให้เดินไปหามันเอง
        if (!col.walkable && !targeted) continue;
        const box = col.box;
        if (nextX + avatarConfig.radius > box.min.x && nextX - avatarConfig.radius < box.max.x &&
            nextZ + avatarConfig.radius > box.min.z && nextZ - avatarConfig.radius < box.max.z &&
            currentY < box.max.y && currentY + 1.6 > box.min.y) {
            if (!best || col.volume < best.volume) best = col;
        }
    }
    if (best && selection.uuid !== best.uuid) selectPart(best.mesh, '🚶 ตัวละครเดินชนวัตถุ');
}

// REQ 6: เดินออกไปไกลจากจุดที่เลือกไว้ -> ปิดป้ายอัตโนมัติ (เฉพาะป้ายที่เปิดจากการเดินชน
// เท่านั้น — ป้ายที่เปิดจากคลิก/เลือกจากลิสต์/QR ไม่ควรปิดเองแค่เพราะตัวละครยืนอยู่ไกล)
function checkAutoDeselect() {
    if (!avatarModel || !factoryModel || !selection.uuid || !selection.viaWalkCollision) return;
    if (isEditingActive()) return;
    let pos = null;
    factoryModel.traverse(child => { if (child.isMesh && child.uuid === selection.uuid) { pos = new THREE.Vector3(); child.getWorldPosition(pos); } });
    if (!pos) return;
    if (avatarModel.position.distanceTo(pos) > DESELECT_DISTANCE) deselectPart();
}

// ============================================================
// 7. WORKFLOW UI — render / live edit / type selector
// ============================================================
function renderWorkflowUI(name, desc, stepsArray, method, colorClass) {
    $('process-panel').className = `panel floating-safety-panel ${colorClass}`;
    $('title-container').innerHTML = `
        <span id="process-title" style="font-weight:bold;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">⚙️ โซน: ${name}</span>
        <span id="detection-method" class="method-tag" style="flex-shrink:0;"></span>`;
    $('desc-view-area').innerText = desc;
    $('detection-method').innerText = method;

    const container = $('steps-view-area');
    container.innerHTML = '';
    (stepsArray || []).forEach(step => {
        const box = document.createElement('div');
        box.className = 'step-box';
        box.innerHTML = `<span class="badge">REGULATION</span><span></span>`;
        box.querySelector('span:last-child').innerText = step;
        container.appendChild(box);
    });
}

function enableLiveEdit() {
    // กันไว้อีกชั้น: ปุ่มถูกซ่อนไปแล้วก็จริง แต่ยังเรียกฟังก์ชันนี้จาก console หรือจาก
    // ปุ่มที่ค้างอยู่ก่อน server ตอบสิทธิ์ได้ — ไม่มีสิทธิ์ก็ไม่ให้เข้าโหมดแก้ไขตั้งแต่แรก
    if (!canEditData()) { mpAppendChat({ name: 'ระบบ', color: '#ef4444', text: 'บัญชีของคุณไม่มีสิทธิ์แก้ไขข้อมูล' }); return; }
    if (!selection.uuid) return;
    const data = workflowDatabase[selection.key] || workflowDatabase.default;
    const methodText = $('detection-method') ? $('detection-method').innerText : '';
    $('title-container').innerHTML = `
        <input type="text" id="input-edit-title" class="ui-edit-input" style="font-weight:bold;flex:1;" value="">
        <span id="detection-method" class="method-tag" style="flex-shrink:0;">${methodText}</span>`;
    $('input-edit-title').value = data.name;
    $('input-edit-desc').value = data.desc;
    $('input-edit-steps').value = (data.steps || []).join(', ');

    $('desc-view-area').style.display = 'none';
    $('steps-view-area').style.display = 'none';
    $('desc-edit-area').style.display = 'block';
    $('steps-edit-area').style.display = 'block';
    $('btn-edit-mode').style.display = 'none';
    $('edit-actions-group').style.display = 'flex';
}

function closeLiveEditFields() {
    $('desc-view-area').style.display = 'block';
    $('steps-view-area').style.display = 'block';
    $('desc-edit-area').style.display = 'none';
    $('steps-edit-area').style.display = 'none';
    $('btn-edit-mode').style.display = 'block';
    $('edit-actions-group').style.display = 'none';
}

function cancelLiveEdit() {
    closeLiveEditFields();
    if (selection.uuid) {
        const data = workflowDatabase[selection.key] || workflowDatabase.default;
        renderWorkflowUI(data.name, data.desc, data.steps, $('detection-method') ? $('detection-method').innerText : '', data.colorClass || 'tag-blue');
    }
}

function saveLiveEdit() {
    if (!selection.uuid) return;
    const newTitle = $('input-edit-title').value.trim();
    const newDesc = $('input-edit-desc').value.trim();
    const newSteps = $('input-edit-steps').value.split(',').map(s => s.trim()).filter(Boolean);

    let nameKey = selection.uuid;
    let requiresPPE = false;
    let colorClass = 'tag-blue';
    factoryModel.traverse(child => {
        if (child.isMesh && child.uuid === selection.uuid) {
            nameKey = child._original3DName || child.name || child.uuid;
            if (!child._original3DName) child._original3DName = nameKey;
            child.name = newTitle;
            // คงสี/สถานะ PPE จากข้อมูลเดิม (เช่น type ที่กำหนดไว้) — แก้ข้อความไม่ควรรีเซ็ตความเสี่ยง
            const existing = workflowDatabase[resolveDatabaseKey(child, newTitle)];
            if (existing) { requiresPPE = !!existing.requiresPPE; colorClass = existing.colorClass || 'tag-blue'; }
        }
    });

    const record = { name: newTitle, desc: newDesc, steps: newSteps, colorClass, requiresPPE };
    workflowDatabase[nameKey] = record;
    selection.key = nameKey;

    const listItem = $(`mesh-item-${selection.uuid}`);
    if (listItem) listItem.innerText = `${getIconForType(userDefinedTypes[selection.uuid] || userDefinedTypes[nameKey] || nameKey)} ${newTitle}`;

    renderWorkflowUI(newTitle, newDesc, newSteps, '✏️ บันทึกโดยผู้ใช้', colorClass);
    closeLiveEditFields();
    buildProximityTags();
    buildPPEZones();

    if (mpSocket && mpSocket.connected) {
        mpSocket.emit('workflow_update', { key: nameKey, name: newTitle, desc: newDesc, steps: newSteps, colorClass, requiresPPE, targetUuid: selection.uuid });
    }
}
window.enableLiveEdit = enableLiveEdit;
window.cancelLiveEdit = cancelLiveEdit;
window.saveLiveEdit = saveLiveEdit;

// ---------- Type selector modal ----------
let typeSelectorTargetMesh = null;
function openTypeSelector(mesh, meshName) {
    typeSelectorTargetMesh = mesh;
    const overlay = $('type-selector-overlay'), grid = $('type-selector-grid');
    if (!overlay || !grid) return;
    $('type-selector-mesh-name').innerText = `📦 ชิ้นส่วน: ${meshName || mesh.name || mesh.uuid.slice(0, 8)}`;
    const currentKey = resolveTypeKey(mesh, meshName) || 'default';
    const colorMap = { 'tag-red': '#ef4444', 'tag-orange': '#f97316', 'tag-blue': '#38bdf8', 'tag-green': '#22c55e' };

    grid.innerHTML = TYPE_OPTIONS.map(opt => {
        const active = opt.key === currentKey;
        const c = colorMap[opt.color] || '#38bdf8';
        return `<button onclick="assignMeshType('${opt.key}')" style="
            background:${active ? `rgba(${hexToRgb(c)},0.25)` : 'rgba(255,255,255,0.04)'};
            border:${active ? `2px solid ${c}` : '1px solid rgba(255,255,255,0.1)'};
            border-radius:10px;padding:10px 8px;cursor:pointer;text-align:left;
            color:${active ? c : '#cbd5e1'};font-size:11.5px;font-weight:${active ? 'bold' : 'normal'};line-height:1.4;">
            <span style="font-size:18px;display:block;margin-bottom:4px;">${opt.icon}</span>${opt.label}
            ${active ? '<span style="float:right;font-size:14px;">✓</span>' : ''}
        </button>`;
    }).join('');
    overlay.style.display = 'flex';
}
function closeTypeSelector() {
    const overlay = $('type-selector-overlay');
    if (overlay) overlay.style.display = 'none';
    typeSelectorTargetMesh = null;
}
function assignMeshType(typeKey) {
    // ⚠️ closeTypeSelector() ล้าง typeSelectorTargetMesh เป็น null — เดิมโค้ดครึ่งหลังของ
    // ฟังก์ชันนี้ยังอ้างตัวแปรนั้นต่อ จึงโยน TypeError กลางคัน ผลคือ selectPart ได้ null
    // (ป้ายไม่รีเฟรช) และ emit ไป server ไม่เคยถูกเรียก — ต้องไปกด "แก้ไขข้อมูล" แล้วบันทึก
    // ซ้ำอีกทีของถึงจะเปลี่ยนจริง จับ mesh ไว้เป็นตัวแปรท้องถิ่นตั้งแต่ต้นแล้วใช้ตัวนี้ตลอด
    const target = typeSelectorTargetMesh;
    if (!target) return;
    const uuid = target.uuid;
    const nameKey = target._original3DName || target.name || uuid;

    userDefinedTypes[uuid] = typeKey;
    userDefinedTypes[nameKey] = typeKey;

    const source = workflowDatabase[typeKey] || workflowDatabase.default;
    const record = { ...source };
    workflowDatabase[uuid] = record;
    workflowDatabase[nameKey] = record;

    // ส่งให้ server ก่อนงานหน้าจอเสมอ — ถ้า UI ส่วนใดพังจะได้ไม่พาการซิงก์ตกไปด้วย
    if (mpSocket && mpSocket.connected) {
        mpSocket.emit('workflow_update', {
            key: nameKey, name: record.name, desc: record.desc, steps: record.steps,
            colorClass: record.colorClass || 'tag-blue', requiresPPE: !!record.requiresPPE,
            targetUuid: uuid, assignedTypeKey: typeKey
        });
    }

    buildProximityTags();
    buildPPEZones();
    closeTypeSelector();
    selectPart(target, '🏷️ กำหนดประเภทด้วยตนเอง', { force: true });

    const opt = TYPE_OPTIONS.find(o => o.key === typeKey);
    const listItem = $(`mesh-item-${uuid}`);
    if (listItem) listItem.innerText = `${opt?.icon || '🏭'} ${target.name || typeKey}`;
    mpAppendChat({ name: '🏷️ ระบบ', color: '#00ffff', text: `กำหนด "${target.name || uuid.slice(0, 8)}" เป็น "${opt?.label || typeKey}"` });
}
function clearMeshType() {
    if (!typeSelectorTargetMesh) return;
    const uuid = typeSelectorTargetMesh.uuid;
    const nameKey = typeSelectorTargetMesh._original3DName || typeSelectorTargetMesh.name || uuid;
    // เดิมลบแค่ entry ของ uuid — entry ของ nameKey ค้างอยู่ทำให้ล้างไม่ออกจริง
    // และไม่เคยแจ้ง server เลย (คนอื่น + การรีเฟรชยังเห็น type เดิม)
    delete userDefinedTypes[uuid];
    delete userDefinedTypes[nameKey];
    delete workflowDatabase[uuid];
    delete workflowDatabase[nameKey];
    const listItem = $(`mesh-item-${uuid}`);
    if (listItem) listItem.innerText = `${getIconForType(resolveTypeKey(typeSelectorTargetMesh))} ${typeSelectorTargetMesh.name || nameKey}`;
    if (mpSocket && mpSocket.connected) mpSocket.emit('type_clear', { key: nameKey });
    const target = typeSelectorTargetMesh;
    closeTypeSelector();
    buildProximityTags();
    buildPPEZones();
    // ล้าง type แล้วป้ายที่เปิดค้างอยู่ต้องกลับไปเป็นข้อมูลกลาง ไม่ใช่ค้างข้อมูลเดิม
    if (target && selection.uuid === target.uuid) selectPart(target, '🏷️ ล้างประเภทแล้ว', { force: true });
}
$('type-selector-overlay')?.addEventListener('click', function (e) { if (e.target === this) closeTypeSelector(); });
window.openTypeSelector = openTypeSelector;
window.closeTypeSelector = closeTypeSelector;
window.assignMeshType = assignMeshType;
window.clearMeshType = clearMeshType;
window.openTypeSelectorForActive = function () {
    // กันไว้อีกชั้น: ปุ่มถูกซ่อนไปแล้วก็จริง แต่ยังเรียกฟังก์ชันนี้จาก console หรือจาก
    // ปุ่มที่ค้างอยู่ก่อน server ตอบสิทธิ์ได้ — ไม่มีสิทธิ์ก็ไม่ให้เข้าโหมดแก้ไขตั้งแต่แรก
    if (!canEditData()) { mpAppendChat({ name: 'ระบบ', color: '#ef4444', text: 'บัญชีของคุณไม่มีสิทธิ์แก้ไขข้อมูล' }); return; }
    if (!selection.uuid || !factoryModel) { mpAppendChat({ name: 'ระบบ', color: '#ef4444', text: 'กรุณาเลือกชิ้นส่วนก่อนกำหนด Type' }); return; }
    let target = null;
    factoryModel.traverse(c => { if (c.isMesh && c.uuid === selection.uuid) target = c; });
    if (target) openTypeSelector(target, target._original3DName || target.name);
};

// ============================================================
// 8. PROXIMITY TAG SYSTEM — ป้ายลอยเหนือชิ้นส่วน ขยายเมื่อเดินเข้าใกล้
// ============================================================
const proximityTags = [];

function tagColorFromClass(colorClass) {
    switch (colorClass) {
        case 'tag-red': return { bg: 'rgba(239,68,68,0.92)', border: '#ef4444' };
        case 'tag-orange': return { bg: 'rgba(249,115,22,0.92)', border: '#f97316' };
        case 'tag-green': return { bg: 'rgba(34,197,94,0.92)', border: '#22c55e' };
        default: return { bg: 'rgba(56,189,248,0.92)', border: '#38bdf8' };
    }
}
function createTagCanvas(key, expanded) {
    const data = workflowDatabase[key] || workflowDatabase.default;
    const colors = tagColorFromClass(data.colorClass);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    if (!expanded) {
        canvas.width = 96; canvas.height = 96;
        ctx.beginPath(); ctx.arc(48, 48, 38, 0, Math.PI * 2);
        ctx.fillStyle = colors.bg; ctx.fill();
        ctx.lineWidth = 4; ctx.strokeStyle = '#ffffff'; ctx.stroke();
        ctx.font = 'bold 42px Arial'; ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('!', 48, 52);
    } else {
        const text = data.tagText || data.name || '';
        const maxWidth = 520;
        const measureCtx = document.createElement('canvas').getContext('2d');
        measureCtx.font = 'bold 26px "Segoe UI", Arial, sans-serif';
        const words = text.split(' '); const lines = []; let line = '';
        for (const w of words) {
            const test = line ? line + ' ' + w : w;
            if (measureCtx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; } else line = test;
        }
        if (line) lines.push(line);
        const lineHeight = 36, padding = 24;
        canvas.width = maxWidth + padding * 2;
        canvas.height = lines.length * lineHeight + padding * 2;

        ctx.fillStyle = colors.bg;
        if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(0, 0, canvas.width, canvas.height, 14); ctx.fill(); }
        else ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.lineWidth = 3; ctx.strokeStyle = colors.border; ctx.stroke();

        ctx.font = 'bold 26px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        lines.forEach((l, i) => ctx.fillText(l, canvas.width / 2, padding + lineHeight * i + lineHeight / 2));
    }
    return canvas;
}
function buildProximitySprite(key) {
    const tex = new THREE.CanvasTexture(createTagCanvas(key, false));
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: true }));
    sprite.scale.set(0.5, 0.5, 1);
    sprite.renderOrder = 999;
    return sprite;
}
function updateSpriteTexture(sprite, key, expanded) {
    const canvas = createTagCanvas(key, expanded);
    sprite.material.map.dispose();
    sprite.material.map = new THREE.CanvasTexture(canvas);
    sprite.material.needsUpdate = true;
    if (expanded) { const aspect = canvas.width / canvas.height; sprite.scale.set(2.2 * aspect, 2.2, 1); }
    else sprite.scale.set(0.5, 0.5, 1);
}
function buildProximityTags() {
    proximityTags.forEach(t => { scene.remove(t.sprite); t.sprite.material.map.dispose(); t.sprite.material.dispose(); });
    proximityTags.length = 0;
    if (!factoryModel) return;
    if (!safetyLayers.tags) return; // ผู้ใช้ปิดชั้นป้ายเตือนไว้ในแท็บ "เลเยอร์"
    factoryModel.updateMatrixWorld(true);
    factoryModel.traverse(child => {
        if (!child.isMesh) return;
        const key = resolveDatabaseKey(child, child.name);
        if (key === 'default') return;
        const worldPos = new THREE.Vector3(); child.getWorldPosition(worldPos);
        const box = new THREE.Box3().setFromObject(child);
        const height = box.max.y - box.min.y;
        const sprite = buildProximitySprite(key);
        sprite.position.set(worldPos.x, box.max.y + Math.max(height * 0.15, 0.4), worldPos.z);
        scene.add(sprite);
        proximityTags.push({ sprite, mesh: child, key, expanded: false });
    });
}
function updateProximityTags() {
    if (!avatarModel || proximityTags.length === 0) return;
    const pos = avatarModel.position;
    proximityTags.forEach(t => {
        const expand = pos.distanceTo(t.sprite.position) <= PROXIMITY_RANGE;
        if (expand !== t.expanded) { t.expanded = expand; updateSpriteTexture(t.sprite, t.key, expand); }
    });
}

// ============================================================
// 9. PPE ZONE SYSTEM — REQ 5: วงกลมรัศมี 15 เมตรรอบอุปกรณ์ที่ต้องระวัง
// ขับเคลื่อนด้วย flag `requiresPPE` ในฐานข้อมูล (ไม่ใช่ list ตายตัว)
// เพื่อให้จุดที่ admin กำหนดประเภทเองก็ได้วงเตือนอัตโนมัติด้วย
// ============================================================
const PPE_ZONE_RADIUS = 15;
const ppeZoneObjects = []; // { ring, label, centerX, centerZ }
let ppeAlertActive = false;

function buildPPEZones() {
    ppeZoneObjects.forEach(o => { scene.remove(o.ring); scene.remove(o.label); });
    ppeZoneObjects.length = 0;
    buildExtraSafetyLayers(); // ชั้น IOC (Ex-Zone / setback / ล่อฟ้า) สร้าง-เคลียร์พร้อมกันเสมอ
    if (!factoryModel) return;
    if (!safetyLayers.ppe) return; // ผู้ใช้ปิดชั้น PPE ไว้ในแท็บ "เลเยอร์"

    const sf = currentModelScaleFactor();
    const radius = PPE_ZONE_RADIUS * sf; // วงต้องโตตามโมเดลที่แอดมินปรับขนาดไว้ ไม่งั้นดูเล็กเกินไป

    factoryModel.traverse(child => {
        if (!child.isMesh) return;
        const key = resolveDatabaseKey(child, child.name);
        const data = workflowDatabase[key];
        if (!data || !data.requiresPPE) return;

        const worldPos = new THREE.Vector3(); child.getWorldPosition(worldPos);

        const ringGeo = new THREE.RingGeometry(radius - 0.15 * sf, radius + 0.15 * sf, 64);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xffaa00, side: THREE.DoubleSide, transparent: true, opacity: 0.5 });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(worldPos.x, 0.05, worldPos.z);
        scene.add(ring);

        const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 128;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'rgba(255,170,0,0.88)';
        if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(4, 4, 504, 120, 14); ctx.fill(); } else ctx.fillRect(4, 4, 504, 120);
        ctx.font = 'bold 32px Arial'; ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🛡️ PPE Zone 15m — สวมอุปกรณ์ป้องกันก่อนเข้า', 256, 64); // ข้อความคงระยะจริงตามมาตรฐานไว้ ไม่เปลี่ยนตามภาพ
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
        label.scale.set(8, 2, 1);
        label.position.set(worldPos.x, 1.5, worldPos.z - radius + 1);
        scene.add(label);

        ppeZoneObjects.push({ ring, label, centerX: worldPos.x, centerZ: worldPos.z, radius });
    });
}
function checkPPEZones() {
    if (!avatarModel || ppeZoneObjects.length === 0) return;
    const ax = avatarModel.position.x, az = avatarModel.position.z;
    let inside = false;
    for (const z of ppeZoneObjects) {
        if (Math.hypot(ax - z.centerX, az - z.centerZ) <= z.radius) { inside = true; break; }
    }
    if (inside && !ppeAlertActive) {
        ppeAlertActive = true;
        mpAppendChat({ name: '⚠️ PPE Alert', color: '#ffaa00', text: 'คุณเข้าสู่พื้นที่อันตราย! กรุณาสวม 4-Gas Detector และ PPE ทันที' });
    } else if (!inside && ppeAlertActive) {
        ppeAlertActive = false;
        mpAppendChat({ name: '✅ ปลอดภัย', color: '#22c55e', text: 'ออกจากพื้นที่อันตรายแล้ว' });
    }
}

// ============================================================
// 9.2 MARKER SYSTEM — "กำหนดจุด" ที่ผู้ใช้ปักเอง ตั้งชื่อ+เลือกสีได้อิสระ
// ต่างจากการ "กำหนด Type" ตรงที่ไม่ต้องผูกกับประเภทอุปกรณ์ที่มีอยู่ — ใช้ทำจุดรวมพล
// ทางหนีไฟ จุดที่ต้องระวัง ฯลฯ วงกลมเรืองแสงบนพื้น + ชื่อจะโผล่เมื่อเดินเข้าใกล้
// ตำแหน่งเก็บเป็นพิกัดโลกจริง (ไม่ผูกกับ mesh) จึงยังอยู่ที่เดิมแม้เปลี่ยนโมเดล
// ============================================================
// ชุดสีเดิม (marker ที่บันทึกไว้ก่อนมีจานสี) — ของใหม่เก็บเป็น '#rrggbb' ตรงๆ
const MARKER_COLOR_HEX = {
    red: 0xef4444, orange: 0xf97316, yellow: 0xfacc15,
    green: 0x22c55e, blue: 0x38bdf8, purple: 0xa78bfa
};
function markerColorToHex(color) {
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) return parseInt(color.slice(1), 16);
    return MARKER_COLOR_HEX[color] !== undefined ? MARKER_COLOR_HEX[color] : MARKER_COLOR_HEX.blue;
}
const MARKER_LABEL_RANGE = 8;   // ระยะที่เริ่มเห็นชื่อจุด
// id -> { id, name, color, x, y, z, shape, size, radius } (ตรงกับฝั่ง server)
const markerStore = {};
// id -> { badge, label, zone, perimLabel, x, y, z, size, radius, inside }
const markerObjects = new Map();

const MARKER_SHAPES = ['circle', 'square', 'triangle'];
const normShape = s => (MARKER_SHAPES.includes(s) ? s : 'circle');
// จุดที่ปักไว้ก่อนมีระบบขนาด (ไม่มีฟิลด์ size) เคยถูกวาดด้วย currentModelScaleFactor()
// ถ้าเปลี่ยนมาใช้ 1 ดื้อๆ จุดเก่าบนโมเดลที่ถูกขยายไว้จะหดจนมองไม่เห็น จึงถอยไปใช้ค่าเดิมให้
const markerSize = m => (Number.isFinite(Number(m.size)) && Number(m.size) > 0
    ? Number(m.size)
    : currentModelScaleFactor());
const markerRadius = m => (Number.isFinite(Number(m.radius)) && Number(m.radius) > 0 ? Number(m.radius) : 0);

// REQ 8 — ระยะเส้นรอบรูปของเขตปลอดภัย
// นิยาม "รัศมี" = ระยะจากจุดศูนย์กลางถึงขอบที่ใกล้ที่สุด (inradius) เท่ากันทุกทรง
// ผู้ใช้จึงเทียบระยะปลอดภัยข้ามทรงได้ตรงๆ ว่า "ห่างจากจุดนี้อย่างน้อยกี่เมตร"
//   วงกลม   : เส้นรอบวง = 2πr
//   สี่เหลี่ยม: ด้าน = 2r  -> รอบรูป = 8r
//   สามเหลี่ยมด้านเท่า: ด้าน = 2√3·r -> รอบรูป = 6√3·r
function zonePerimeter(shape, r) {
    if (!r) return 0;
    if (shape === 'square') return 8 * r;
    if (shape === 'triangle') return 6 * Math.sqrt(3) * r;
    return 2 * Math.PI * r;
}
function zoneArea(shape, r) {
    if (!r) return 0;
    if (shape === 'square') return 4 * r * r;
    if (shape === 'triangle') return 3 * Math.sqrt(3) * r * r;
    return Math.PI * r * r;
}
// จุดมุมของทรงบนระนาบ XZ (ใช้ทั้งวาดเขตและเช็คว่าใครอยู่ในเขต)
function zoneCorners(shape, r) {
    if (shape === 'square') return [[-r, -r], [r, -r], [r, r], [-r, r]];
    if (shape === 'triangle') {
        // สามเหลี่ยมด้านเท่า circumradius = 2r, ชี้ปลายไปทาง -Z
        const R = 2 * r;
        return [0, 1, 2].map(i => {
            const a = -Math.PI / 2 + i * (Math.PI * 2 / 3);
            return [R * Math.cos(a), R * Math.sin(a)];
        });
    }
    const pts = [];
    for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return pts;
}
// อยู่ในเขตไหม — วงกลมเช็คระยะตรงๆ, ทรงเหลี่ยมใช้ ray casting บนรายการมุม
function pointInZone(shape, r, dx, dz) {
    if (!r) return false;
    if (shape === 'circle') return (dx * dx + dz * dz) <= r * r;
    const pts = zoneCorners(shape, r);
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, zi] = pts[i], [xj, zj] = pts[j];
        if ((zi > dz) !== (zj > dz) && dx < ((xj - xi) * (dz - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
}

// ป้ายลอย — รูปทรงตามที่ผู้ใช้เลือก จุดที่มีเขตปลอดภัยจะใช้สัญลักษณ์โล่แทนเครื่องหมายตกใจ
// ให้แยกออกทันทีว่าอันไหนเป็น "จุดระยะปลอดภัย" (REQ 9)
function markerBadgeSprite(colorHex, shape, hasZone, isEmergency) {
    const css = '#' + colorHex.toString(16).padStart(6, '0');
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    if (shape === 'square') {
        const s = 42;
        if (ctx.roundRect) ctx.roundRect(64 - s, 64 - s, s * 2, s * 2, 10);
        else ctx.rect(64 - s, 64 - s, s * 2, s * 2);
    } else if (shape === 'triangle') {
        ctx.moveTo(64, 14); ctx.lineTo(116, 106); ctx.lineTo(12, 106); ctx.closePath();
    } else {
        ctx.arc(64, 64, 46, 0, Math.PI * 2);
    }
    ctx.fillStyle = css; ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // สามเหลี่ยมมีพื้นที่ว่างอยู่ค่อนล่าง ต้องดันสัญลักษณ์ลงมาไม่ให้ล้นออกนอกรูป
    const cy = shape === 'triangle' ? 82 : 68;
    const glyph = isEmergency ? '🚨' : (hasZone ? '🛟' : '!');
    ctx.font = glyph === '!' ? 'bold 62px Arial' : 'bold 46px Arial';
    ctx.fillText(glyph, 64, cy);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false, transparent: true }));
    sprite.renderOrder = 1001;
    return sprite;
}

// เขตปลอดภัยที่วางราบบนพื้น: พื้นโปร่งบางๆ + เส้นขอบทึบ
// โชว์เฉพาะ Top View เท่านั้น (REQ 7) — มุมอื่นวงจะบังฉากจนดูอะไรไม่ออก
function markerZoneMesh(shape, r, colorHex) {
    const pts = zoneCorners(shape, r).map(([x, z]) => new THREE.Vector2(x, z));
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts));
    const fill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        color: colorHex, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false
    }));
    const loop = [...pts, pts[0]].map(p => new THREE.Vector3(p.x, 0, p.y));
    const edge = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(loop),
        new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 })
    );
    const group = new THREE.Group();
    // ShapeGeometry เกิดบนระนาบ XY ต้องพลิกลงมานอนบนระนาบ XZ
    fill.rotation.x = -Math.PI / 2;
    group.add(fill, edge);
    group.renderOrder = 3;
    return group;
}

function markerLabelSprite(name, colorHex) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.font = 'bold 30px "Segoe UI", Arial, sans-serif';
    const textW = Math.min(ctx.measureText(name).width, 560);
    canvas.width = Math.max(textW + 56, 160); canvas.height = 84;
    const c2 = canvas.getContext('2d');
    const css = '#' + colorHex.toString(16).padStart(6, '0');
    c2.fillStyle = 'rgba(8,12,20,0.86)';
    if (c2.roundRect) { c2.beginPath(); c2.roundRect(2, 2, canvas.width - 4, canvas.height - 4, 16); c2.fill(); }
    else c2.fillRect(0, 0, canvas.width, canvas.height);
    c2.lineWidth = 4; c2.strokeStyle = css; c2.stroke();
    c2.font = 'bold 30px "Segoe UI", Arial, sans-serif';
    c2.fillStyle = '#ffffff'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
    c2.fillText(name, canvas.width / 2, canvas.height / 2 + 1);

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false, transparent: true }));
    sprite.scale.set((canvas.width / canvas.height) * 1.5, 1.5, 1);
    sprite.renderOrder = 1000;
    return sprite;
}

function addMarkerVisual(m) {
    const colorHex = markerColorToHex(m.color);
    const shape = normShape(m.shape);
    const radius = markerRadius(m);
    // REQ 7 — ขนาดป้ายมาจากค่าที่ผู้ใช้ตั้งไว้เอง ไม่คูณ currentModelScaleFactor() อีกแล้ว
    // เปลี่ยนโมเดลหรือย่อ/ขยายโมเดลกี่ครั้ง จุดก็ยังขนาดเท่าเดิมตามที่ตั้งไว้
    const size = markerSize(m);
    const emergency = !!m.emergency;

    const badge = markerBadgeSprite(colorHex, shape, radius > 0, emergency);
    badge.scale.set(0.85 * size, 0.85 * size, 1);
    badge.position.set(m.x, m.y + 1.7 * size, m.z);
    scene.add(badge);

    const label = markerLabelSprite(m.name, colorHex);
    label.scale.multiplyScalar(size);
    label.position.set(m.x, m.y + 2.9 * size, m.z);
    label.visible = false; // โผล่เมื่อเดินเข้าใกล้เท่านั้น
    scene.add(label);

    let zone = null, perimLabel = null;
    if (radius > 0) {
        zone = markerZoneMesh(shape, radius, colorHex);
        zone.position.set(m.x, m.y + 0.05, m.z);
        zone.visible = false; // เปิดเฉพาะ Top View — updateMarkers() เป็นคนสลับให้
        scene.add(zone);

        // REQ 8 — ป้ายบอกรัศมี/เส้นรอบรูป ลอยอยู่ที่ขอบเขต อ่านได้จากมุมมองบนสุด
        perimLabel = markerLabelSprite(
            `R ${radius.toFixed(1)} ม. · รอบรูป ${zonePerimeter(shape, radius).toFixed(1)} ม.`,
            colorHex
        );
        perimLabel.scale.multiplyScalar(Math.max(1, radius / 6));
        perimLabel.position.set(m.x, m.y + 0.6, m.z + radius);
        perimLabel.visible = false;
        scene.add(perimLabel);
    }

    markerObjects.set(m.id, {
        badge, label, zone, perimLabel,
        x: m.x, y: m.y, z: m.z, size, radius, shape, emergency,
        inside: false // ตัวเราเองอยู่ในเขตนี้อยู่หรือเปล่า (ใช้ตรวจจังหวะ "เข้า/ออก")
    });
    renderMarkerList();
}

function removeMarkerVisual(id) {
    const o = markerObjects.get(id);
    if (!o) return;
    [o.badge, o.label, o.perimLabel].forEach(sprite => {
        if (!sprite) return;
        scene.remove(sprite);
        sprite.material.map?.dispose();
        sprite.material.dispose();
    });
    if (o.zone) {
        scene.remove(o.zone);
        o.zone.traverse(c => { c.geometry?.dispose(); c.material?.dispose(); });
    }
    markerObjects.delete(id);
    renderMarkerList();
}

function rebuildMarkers() {
    [...markerObjects.keys()].forEach(removeMarkerVisual);
    Object.values(markerStore).forEach(addMarkerVisual);
    if (markerMove) { removeMarkerVisual(markerMove.m.id); addMarkerVisual(markerMove.m); }   // โมเดลเพิ่งโหลดเสร็จระหว่างย้ายจุด
}

// REQ 7 — ประกาศในแชทว่าใครเข้า/ออกเขตไหน
// ตรวจจากฝั่งเราเองแล้วส่งให้ server กระจาย (server เป็นคนใส่ชื่อจริงให้ กันปลอมชื่อ)
function reportMarkerPresence(id, entered) {
    if (mpSocket && mpSocket.connected) mpSocket.emit('marker_presence', { id, entered });
}

// เรียกทุกเฟรม — โชว์ชื่อเมื่อเดินเข้าใกล้ + ป้ายเต้นเบาๆ + สลับเขตปลอดภัยตามมุมกล้อง
function updateMarkers() {
    if (markerObjects.size === 0) return;
    const pulse = 1 + Math.sin(Date.now() * 0.003) * 0.08;
    const bob = Math.sin(Date.now() * 0.0022) * 0.12;
    const pos = avatarModel ? avatarModel.position : camera.position;
    const range = MARKER_LABEL_RANGE * currentModelScaleFactor();
    const topView = viewMode === 'top';
    // จุดฉุกเฉินเต้นแรงและเร็วกว่าจุดปกติ — มองปราดเดียวต้องแยกออกจากจุดอื่นทันที
    const sos = 1 + Math.sin(Date.now() * 0.008) * 0.3;
    markerObjects.forEach((o, id) => {
        const moving = !!markerMove && markerMove.m.id === id;
        const p = o.emergency ? sos : pulse;
        o.badge.scale.set(0.85 * o.size * p, 0.85 * o.size * p, 1);
        o.badge.position.y = o.y + (1.7 + bob) * o.size; // ลอยขึ้นลงเบาๆ ให้สังเกตเห็นง่าย
        const d = Math.hypot(pos.x - o.x, pos.z - o.z);
        o.label.visible = moving || d <= range;
        if (moving) {   // ยังไม่ได้บันทึก: เห็นเขตไว้เล็ง แต่ไม่นับว่ามีคนเข้า/ออกหรือดูจุดนี้แล้ว
            if (o.zone) o.zone.visible = true;
            return;
        }
        // ภารกิจผู้เยี่ยมชม: ตัวละครเดินมาถึงระยะเห็นชื่อจุด = นับว่า "ดูแล้ว" (เก็บในเครื่อง ไม่ส่งผ่าน socket)
        if (avatarModel && !o.emergency && d <= range) missionReached.add(id);

        if (o.zone) {
            o.zone.visible = topView;
            if (o.perimLabel) o.perimLabel.visible = topView;
            // ตัวละครเท่านั้นที่นับว่า "อยู่ในเขต" — โหมด viewer ไม่มีตัวละครก็ไม่ต้องประกาศ
            if (avatarModel) {
                const nowInside = pointInZone(o.shape, o.radius, pos.x - o.x, pos.z - o.z);
                if (nowInside !== o.inside) {
                    o.inside = nowInside;
                    reportMarkerPresence(id, nowInside);
                }
            }
        }
    });
}

// ---------- ภารกิจผู้เยี่ยมชม (Visitor.html อ่านผ่าน window.aecMissions — โดเมนเดียวกัน) ----------
// ภารกิจ = จุดที่แอดมินปักไว้ (ไม่รวมจุดฉุกเฉิน) — แอดมินไม่ต้องตั้งค่าที่อื่นเพิ่ม
const missionReached = new Set();
window.aecMissions = {
    list: () => Object.values(markerStore)
        .filter(m => !m.emergency)
        .map(m => ({ id: m.id, name: m.name || 'จุดที่ปักไว้', x: m.x, z: m.z })),
    reached: () => [...missionReached],
    ready: () => !!avatarModel && !lobbyActive,
    walkTo(id) {
        const m = markerStore[id];
        if (!m || !avatarModel || lobbyActive) return false;
        return walkToPoint(m.x, m.z);
    }
};

// ---------- ตัวแก้ไขจุด (modal) ----------
let markerEditorTarget = null; // { id, x, y, z, label }
let markerEditorColor = 'blue';
let markerEditorShape = 'circle';
let markerEditorSize = 1;
let markerEditorRadius = 0;

// รัศมีเขตปลอดภัยไปได้ถึง 2,000 ม. (เท่ากับที่ server อนุญาต) แต่ค่าที่ใช้จริงบ่อยที่สุด
// คือหลักสิบ เช่น เขต PPE 15 ม. ระยะร่น 30 ม. — ถ้าลากเป็นเส้นตรง 0-2000 ขยับ 1 พิกเซล
// จะกระโดดทีละ ~10 ม. ตั้งค่าละเอียดไม่ได้เลย จึงให้หัวลากเดินแบบกำลังสอง
// ครึ่งแรกของแถบคุมช่วง 0-500 ม. ครึ่งหลังค่อยพุ่งไปจนสุด
const MARKER_RADIUS_MAX = 2000;
const MARKER_SLIDER_MAX = 1000;
// ปัดค่าให้ละเอียดตามขนาด — เขตเล็กๆ ต้องการทศนิยม ส่วนเขตหลักร้อยเมตรปัดเป็นเมตรก็พอ
// ปัดหยาบเท่ากันทั้งช่วงจะทำให้หัวลากกระตุกตอนอยู่ต้นแถบ
const roundRadius = r => r < 10 ? Math.round(r * 10) / 10
    : r < 100 ? Math.round(r * 2) / 2
    : Math.round(r);
const radiusFromSlider = v =>
    roundRadius(Math.pow(Math.min(MARKER_SLIDER_MAX, Math.max(0, Number(v) || 0)) / MARKER_SLIDER_MAX, 2)
        * MARKER_RADIUS_MAX);
const sliderFromRadius = r =>
    Math.round(Math.sqrt(Math.min(MARKER_RADIUS_MAX, Math.max(0, Number(r) || 0)) / MARKER_RADIUS_MAX)
        * MARKER_SLIDER_MAX);
let markerEditorEmergency = false;

// เปิดหน้าต่างแก้ไขจุดจากพิกัดโลกที่ระบุมาตรงๆ — ใช้ร่วมกันทั้งทางที่มาจากการ
// เลือกชิ้นส่วน และทางที่มาจากการคลิกวางจุดเองในฉาก (REQ 7)
function openMarkerEditorAt(id, x, y, z, targetText, defaultName, defaultRadius, defaultEmergency) {
    const existing = markerStore[id];
    markerEditorTarget = { id, x, y, z };
    // เก็บเป็น hex เสมอ — marker เก่าที่บันทึกเป็นชื่อสีจะถูกแปลงให้อัตโนมัติ
    const startHex = '#' + markerColorToHex(existing ? existing.color : 'blue').toString(16).padStart(6, '0');
    markerEditorColor = startHex;
    markerEditorShape = normShape(existing ? existing.shape : 'circle');
    // เดาขนาดเริ่มต้นจากมาตราส่วนโมเดลครั้งเดียวตอนสร้าง ให้มองเห็นได้เลย
    // พอกดบันทึกแล้วค่าจะถูกล็อกไว้กับจุดนั้น ไม่เปลี่ยนตามโมเดลอีก
    markerEditorSize = Math.round(Math.min(20, Math.max(0.2, markerSize(existing || {}))) * 10) / 10;
    markerEditorRadius = existing ? markerRadius(existing) : (defaultRadius || 0);
    markerEditorEmergency = existing ? !!existing.emergency : !!defaultEmergency;

    $('marker-editor-target').innerText = targetText;
    $('marker-name-input').value = existing ? existing.name : (defaultName || '');
    renderMarkerColorRow();
    mountMarkerColorWheel(startHex);
    syncMarkerEditorControls();
    $('marker-editor-overlay').style.display = 'flex';
}

window.openMarkerEditorForActive = function () {
    // กันไว้อีกชั้น: ปุ่มถูกซ่อนไปแล้วก็จริง แต่ยังเรียกฟังก์ชันนี้จาก console หรือจาก
    // ปุ่มที่ค้างอยู่ก่อน server ตอบสิทธิ์ได้ — ไม่มีสิทธิ์ก็ไม่ให้เข้าโหมดแก้ไขตั้งแต่แรก
    if (!canEditData()) { mpAppendChat({ name: 'ระบบ', color: '#ef4444', text: 'บัญชีของคุณไม่มีสิทธิ์แก้ไขข้อมูล' }); return; }
    if (!selection.uuid || !factoryModel) {
        mpAppendChat({ name: 'ระบบ', color: '#ef4444', text: 'กรุณาเลือกชิ้นส่วนก่อนกำหนดจุด' });
        return;
    }
    let mesh = null;
    factoryModel.traverse(c => { if (c.isMesh && c.uuid === selection.uuid) mesh = c; });
    if (!mesh) return;

    // ปักที่ "ฐานของชิ้นส่วน" (กึ่งกลางแกน X/Z, ต่ำสุดแกน Y) เพื่อให้เขตวางบนพื้นพอดี
    const box = new THREE.Box3().setFromObject(mesh);
    const center = box.getCenter(new THREE.Vector3());
    const id = 'm_' + (mesh._original3DName || mesh.name || mesh.uuid);
    openMarkerEditorAt(id, center.x, box.min.y, center.z,
        `📦 ${mesh.name || mesh.uuid.slice(0, 8)}`, mesh.name || '');
};

// ---------- REQ 3, 7 & 9: โหมดคลิกวางจุดเองในฉาก ----------
// 'point' = ปักจุดธรรมดา, 'zone' = จุดระยะปลอดภัย (มีรัศมีติดมาให้เลย), 'sos' = จุดรวมพลฉุกเฉิน
let markerPlaceMode = null;
const PLACE_MODE_HINT = {
    point: ['📍 ปักจุด', 'คลิกตรงไหนในฉากก็ได้เพื่อวางจุดตรงนั้นพอดี (กดปุ่มซ้ำเพื่อออก)'],
    zone: ['🛟 ระยะปลอดภัย', 'คลิกในฉากเพื่อวาง "จุดศูนย์กลาง" ของเขตระยะปลอดภัย แล้วตั้งรัศมี/รูปทรงในหน้าต่างที่เปิดขึ้น (กดปุ่มซ้ำเพื่อออก)'],
    sos: ['🚨 จุดฉุกเฉิน', 'คลิกในฉากเพื่อวางจุดรวมพลฉุกเฉิน — พอปักแล้วจะมีปุ่มเรียกให้ทุกคนเดินมาที่จุดนี้พร้อมกัน (กดปุ่มซ้ำเพื่อออก)']
};

function setMarkerPlaceMode(mode) {
    markerPlaceMode = mode;
    if (mode && measureMode) toggleMeasureMode(); // สองโหมดนี้แย่งคลิกกัน เปิดได้ทีละอย่าง
    [['point', 'btn-place-marker', 'hud-place-marker'],
    ['zone', 'btn-place-zone', 'hud-place-zone'],
    ['sos', 'btn-place-sos', 'hud-place-sos']]
        .forEach(([m, ...ids]) => ids.forEach(id => $(id)?.classList.toggle('place-on', mode === m)));
    renderer.domElement.style.cursor = mode ? 'crosshair' : '';
    if (mode && PLACE_MODE_HINT[mode]) {
        const [who, text] = PLACE_MODE_HINT[mode];
        mpAppendChat({ name: who, color: mode === 'sos' ? '#ef4444' : '#22d3ee', text });
        window.AecMobile?.hint('แตะในฉากตรงที่ต้องการวางจุด');
    }
}
window.toggleMarkerPlaceMode = function () { setMarkerPlaceMode(markerPlaceMode === 'point' ? null : 'point'); };
window.toggleZonePlaceMode = function () { setMarkerPlaceMode(markerPlaceMode === 'zone' ? null : 'zone'); };
window.toggleSosPlaceMode = function () { setMarkerPlaceMode(markerPlaceMode === 'sos' ? null : 'sos'); };

// ยิงรังสีจากตำแหน่งที่คลิกลงไปหาโมเดล/พื้น แล้วคืนพิกัดโลกที่โดน
function pickWorldPoint(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    const targets = [groundPlane];
    if (factoryModel) targets.push(factoryModel);
    const hits = raycaster.intersectObjects(targets, true);
    return hits.length ? hits[0].point.clone() : null;
}

function handleMarkerPlaceClick(e) {
    const pt = pickWorldPoint(e);
    if (!pt) return;
    const mode = markerPlaceMode;
    setMarkerPlaceMode(null); // วางแล้วออกจากโหมดทันที ไม่ให้ปักซ้ำโดยไม่ตั้งใจ
    const id = 'mp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const head = { zone: '🛟 จุดระยะปลอดภัย', sos: '🚨 จุดรวมพลฉุกเฉิน' }[mode] || '📍 จุดที่คลิก';
    const dfltName = { zone: 'จุดระยะปลอดภัย', sos: 'จุดรวมพลฉุกเฉิน' }[mode] || '';
    openMarkerEditorAt(
        id, pt.x, pt.y, pt.z,
        `${head} — X ${pt.x.toFixed(1)} / Z ${pt.z.toFixed(1)}`,
        dfltName,
        // เขตปลอดภัย/จุดฉุกเฉินต้องมีรัศมีตั้งต้นให้เห็นภาพก่อน แล้วค่อยลากปรับ
        mode === 'point' ? 0 : Math.max(3, currentModelScaleFactor() * 5),
        mode === 'sos'
    );
}

// ---------- คลิกกำหนดรัศมีจากในฉาก ----------
// กดปุ่มในหน้าต่างแก้ไข -> หน้าต่างหลบไปชั่วคราว -> คลิกจุดที่อยากให้เป็นขอบเขต
// ระยะจากจุดศูนย์กลางถึงจุดที่คลิกกลายเป็นรัศมี แล้วหน้าต่างกลับมา
let radiusPickActive = false;
window.startRadiusPick = function () {
    if (!markerEditorTarget) return;
    radiusPickActive = true;
    $('marker-editor-overlay').style.display = 'none';
    renderer.domElement.style.cursor = 'crosshair';
    window.AecMobile?.hint('แตะตรงขอบเขตที่ต้องการ');
    mpAppendChat({ name: '🛟 ระยะปลอดภัย', color: '#22d3ee', text: 'คลิกจุดที่ต้องการให้เป็น "ขอบเขต" — ระยะจากจุดศูนย์กลางถึงตรงนั้นจะกลายเป็นรัศมี' });
};
function handleRadiusPickClick(e) {
    const pt = pickWorldPoint(e);
    radiusPickActive = false;
    renderer.domElement.style.cursor = '';
    if (pt && markerEditorTarget) {
        markerEditorRadius = Math.min(MARKER_RADIUS_MAX,
            Math.max(0.5, Math.hypot(pt.x - markerEditorTarget.x, pt.z - markerEditorTarget.z)));
        syncMarkerEditorControls();
    }
    $('marker-editor-overlay').style.display = 'flex';
}

// อัปเดตหน้าตาของแผงควบคุมทั้งหมดให้ตรงกับค่าที่ถืออยู่ (ทรง/ขนาด/รัศมี/เส้นรอบรูป)
function syncMarkerEditorControls() {
    document.querySelectorAll('#marker-shape-row .marker-shape-btn').forEach(b => {
        b.classList.toggle('sel', b.dataset.shape === markerEditorShape);
    });
    const sizeSlider = $('marker-size-slider'), sizeOut = $('marker-size-value');
    if (sizeSlider) sizeSlider.value = String(markerEditorSize);
    if (sizeOut) sizeOut.textContent = markerEditorSize.toFixed(1) + '×';

    const rSlider = $('marker-radius-slider'), rOut = $('marker-radius-value');
    if (rSlider) {
        // ค่าบนแถบเป็นหน่วยตำแหน่ง ไม่ใช่เมตร — แปลงกลับก่อนเสมอ
        rSlider.value = String(sliderFromRadius(markerEditorRadius));
    }
    if (rOut) rOut.textContent = markerEditorRadius > 0 ? markerEditorRadius.toFixed(1) + ' ม.' : 'ไม่มีเขต';

    const sos = $('marker-emergency-toggle');
    if (sos) sos.classList.toggle('on', markerEditorEmergency);

    // REQ 8 — โชว์เส้นรอบรูป (และพื้นที่) ให้เห็นสดๆ ระหว่างลาก
    const perim = $('marker-perimeter-out');
    if (perim) {
        perim.textContent = markerEditorRadius > 0
            ? `เส้นรอบรูป ${zonePerimeter(markerEditorShape, markerEditorRadius).toFixed(2)} ม. · พื้นที่ ${zoneArea(markerEditorShape, markerEditorRadius).toFixed(1)} ตร.ม.`
            : 'ตั้งรัศมีมากกว่า 0 เพื่อสร้างเขตปลอดภัย';
    }
}

window.pickMarkerShape = function (shape) {
    markerEditorShape = normShape(shape);
    syncMarkerEditorControls();
};
window.toggleMarkerEmergency = function () {
    markerEditorEmergency = !markerEditorEmergency;
    syncMarkerEditorControls();
};
$('marker-size-slider')?.addEventListener('input', function () {
    markerEditorSize = Number(this.value) || 1;
    syncMarkerEditorControls();
});
$('marker-radius-slider')?.addEventListener('input', function () {
    markerEditorRadius = radiusFromSlider(this.value);
    syncMarkerEditorControls();
});

let markerWheel = null;
function mountMarkerColorWheel(hex) {
    const box = $('marker-color-wheel');
    if (!box || !window.AecColorWheel) return;
    // สร้างครั้งเดียวแล้วใช้ setHex ตอนเปิดซ้ำ — สร้างใหม่ทุกครั้งจะทิ้ง canvas/listener เก่าไว้เรื่อยๆ
    if (!markerWheel) {
        markerWheel = AecColorWheel.mount(box, hex, h => {
            markerEditorColor = h;
            renderMarkerColorRow(); // ยกเลิกไฮไลท์สีด่วนถ้าลากไปสีอื่นแล้ว
        });
    } else {
        markerWheel.setHex(hex);
    }
}

function renderMarkerColorRow() {
    const row = $('marker-color-row');
    if (!row) return;
    row.innerHTML = Object.keys(MARKER_COLOR_HEX).map(key => {
        const css = '#' + MARKER_COLOR_HEX[key].toString(16).padStart(6, '0');
        const sel = css.toLowerCase() === String(markerEditorColor).toLowerCase();
        return `<button class="marker-color-dot${sel ? ' sel' : ''}" style="background:${css};color:${css};" onclick="pickMarkerColor('${css}')" title="${key}"></button>`;
    }).join('');
}
window.pickMarkerColor = function (hex) {
    markerEditorColor = hex;
    renderMarkerColorRow();
    if (markerWheel) markerWheel.setHex(hex);
};

// ค่าทั้งหมดในหน้าต่างแก้ไข ประกอบเป็นข้อมูลจุดหนึ่งจุด
function markerFromEditor() {
    return {
        id: markerEditorTarget.id,
        name: ($('marker-name-input').value || '').trim() || 'จุดที่ทำเครื่องหมาย',
        color: markerEditorColor,
        x: markerEditorTarget.x, y: markerEditorTarget.y, z: markerEditorTarget.z,
        shape: markerEditorShape, size: markerEditorSize, radius: markerEditorRadius,
        emergency: markerEditorEmergency
    };
}

window.closeMarkerEditor = function () {
    const o = $('marker-editor-overlay');
    if (o) o.style.display = 'none';
    markerEditorTarget = null;
};

window.saveActiveMarker = function () {
    if (!markerEditorTarget) return;
    const m = markerFromEditor();
    // วาดให้เห็นทันทีโดยไม่รอ server ตอบ (ถ้าเน็ตช้าจะได้ไม่รู้สึกว่ากดแล้วไม่มีอะไรเกิดขึ้น)
    markerStore[m.id] = m;
    removeMarkerVisual(m.id);
    addMarkerVisual(m);
    if (mpSocket && mpSocket.connected) mpSocket.emit('marker_set', m);
    const zoneNote = m.radius > 0
        ? ` — เขตปลอดภัยรัศมี ${m.radius.toFixed(1)} ม. เส้นรอบรูป ${zonePerimeter(m.shape, m.radius).toFixed(1)} ม. (ดูวงได้ในมุมมอง Top View)`
        : '';
    mpAppendChat({ name: '📍 ระบบ', color: '#22d3ee', text: `ปักจุด "${m.name}" แล้ว${zoneNote}` });
    closeMarkerEditor();
};

// ---------- ย้ายจุด — ลูกศรแบบเดียวกับตอนย้ายโมเดล ----------
// ลากลูกศร หรือแตะตำแหน่งใหม่ในฉากก็ได้ ยังไม่ส่งให้คนอื่นจนกว่าจะกดบันทึก
let markerMove = null;   // { m: ข้อมูลจุดฉบับที่กำลังย้าย, fromEditor, dragged, camera }
let markerGizmo = null, markerProxy = null;

const markerIsCalling = id => !!activeEmergency && activeEmergency.markerId === id;

window.startMarkerMove = function (id) {
    if (!canEditData() || markerMove || lobbyActive || typeof THREE.TransformControls === 'undefined') return;
    const fromEditor = !!markerEditorTarget;
    const m = fromEditor ? markerFromEditor() : { ...markerStore[id] };
    if (!m.id) return;
    if (markerIsCalling(m.id)) {   // ทุกคนกำลังเดินไปพิกัดเดิมอยู่ ย้ายตอนนี้จะพาไปผิดที่
        window.AecHud?.toast('กำลังเรียกรวมพลที่จุดนี้ ยกเลิกการเรียกก่อนจึงย้ายได้', { kind: 'warn' });
        return;
    }
    if (measureMode) toggleMeasureMode();
    if (markerPlaceMode) setMarkerPlaceMode(null);
    cancelAutoWalk();
    $('marker-editor-overlay').style.display = 'none';

    m.size = markerSize(m);
    markerMove = { m, fromEditor, dragged: false, camera: null };
    removeMarkerVisual(m.id);
    addMarkerVisual(m);

    if (!markerGizmo) {
        markerProxy = new THREE.Object3D();
        scene.add(markerProxy);
        markerGizmo = new THREE.TransformControls(camera, renderer.domElement);
        markerGizmo.setSize(QUALITY === 'low' ? 1.25 : 0.95);   // จอสัมผัส: ลูกศรใหญ่ขึ้นให้นิ้วจับได้
        markerGizmo.addEventListener('dragging-changed', e => {
            if (e.value && markerMove) markerMove.dragged = true;
            controls.enabled = !e.value && controlsShouldBeEnabled();
        });
        markerGizmo.addEventListener('objectChange', () => {
            if (markerMove) placeMovingMarker(markerProxy.position);
        });
        scene.add(markerGizmo);
    }
    markerProxy.position.set(m.x, m.y, m.z);
    refreshGizmoAttachment();        // ซ่อนลูกศรของโมเดลไว้ก่อน ไม่ให้มีสองชุดซ้อนกัน
    markerGizmo.attach(markerProxy);
    markerGizmo.enabled = true;
    frameMovingMarker();
    placeMovingMarker(markerProxy.position);
    $('marker-move-bar')?.classList.add('on');
};

// กล้องปกติตามตัวละคร จุดที่อยู่ไกลจึงอาจอยู่นอกจอ -> ปลดกล้องแล้วบินไปหาจุด จบแล้วคืนมุมเดิม
function frameMovingMarker() {
    const m = markerMove.m;
    markerMove.camera = { view: viewMode, free: isFreeLook };
    if (viewMode === 'top') {
        const p = new THREE.Vector3(m.x, m.y, m.z).project(camera);
        if (Math.abs(p.x) < 0.8 && Math.abs(p.y) < 0.8) return;   // เห็นอยู่แล้ว มุมบนเล็งง่ายที่สุด
    }
    if (viewMode !== 'third') setViewMode('third');
    isFreeLook = true;
    controls.enabled = true;
    const span = Math.max(9 * m.size, markerRadius(m) * 1.4, 9);
    const dir = camera.position.clone().sub(controls.target);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const target = new THREE.Vector3(m.x, m.y + m.size, m.z);
    cameraFlyTo(target.clone().addScaledVector(dir, span).add(new THREE.Vector3(0, span * 0.75, 0)), target);
}

function placeMovingMarker(p) {
    const m = markerMove.m, o = markerObjects.get(m.id);
    m.x = p.x; m.y = p.y; m.z = p.z;
    if (o) {
        o.x = m.x; o.y = m.y; o.z = m.z;
        o.badge.position.set(m.x, m.y + 1.7 * o.size, m.z);
        o.label.position.set(m.x, m.y + 2.9 * o.size, m.z);
        if (o.zone) o.zone.position.set(m.x, m.y + 0.05, m.z);
        if (o.perimLabel) o.perimLabel.position.set(m.x, m.y + 0.6, m.z + o.radius);
    }
    const out = $('marker-move-pos');
    if (out) out.textContent = `X ${m.x.toFixed(1)}  Y ${m.y.toFixed(1)}  Z ${m.z.toFixed(1)}`;
}

function handleMarkerMoveClick(e) {
    if (markerMove.dragged) { markerMove.dragged = false; return; }   // เพิ่งปล่อยลูกศร ไม่ใช่การแตะเลือกที่ใหม่
    const pt = pickWorldPoint(e);
    if (!pt) return;
    markerProxy.position.copy(pt);
    placeMovingMarker(pt);
}

// เก็บลูกศรและคืนกล้อง (ใช้ทั้งบันทึก ยกเลิก และตอนจุดถูกคนอื่นลบไป)
function endMarkerMove() {
    const { camera: cam } = markerMove;
    markerMove = null;
    markerGizmo.enabled = false;
    markerGizmo.detach();
    $('marker-move-bar')?.classList.remove('on');
    if (cameraFlyAbort) cameraFlyAbort();
    isFreeLook = cam.free;
    if (!lobbyActive) {
        if (viewMode !== cam.view) setViewMode(cam.view);
        else if (!cam.free) resetCameraToAvatar();
        controls.enabled = controlsShouldBeEnabled();
    }
    refreshGizmoAttachment();
}

window.saveMarkerMove = function () {
    if (!markerMove) return;
    const m = markerMove.m;
    endMarkerMove();
    markerEditorTarget = null;
    markerStore[m.id] = m;
    removeMarkerVisual(m.id);
    addMarkerVisual(m);
    if (mpSocket && mpSocket.connected) mpSocket.emit('marker_set', m);
    window.AecHud?.toast(`ย้าย "${m.name}" แล้ว`, { kind: 'success' });
};

window.cancelMarkerMove = function () {
    if (!markerMove) return;
    const { m, fromEditor } = markerMove;
    endMarkerMove();
    removeMarkerVisual(m.id);
    if (markerStore[m.id]) addMarkerVisual(markerStore[m.id]);
    if (fromEditor && markerEditorTarget && !lobbyActive) $('marker-editor-overlay').style.display = 'flex';   // ค่าที่กรอกค้างไว้ยังอยู่
    else markerEditorTarget = null;
};

// จุดที่กำลังย้ายถูกคนอื่นลบไประหว่างนั้น
function markerMoveLost(id) {
    if (!markerMove || (id && markerMove.m.id !== id)) return;
    const gone = markerMove.m.id;
    endMarkerMove();
    markerEditorTarget = null;
    removeMarkerVisual(gone);
    window.AecHud?.toast('จุดนี้ถูกลบไปแล้ว', { kind: 'warn' });
}

// ลบจุดที่ปักไว้ทั้งหมด — ใช้ตอนเปลี่ยนโมเดลแล้วจุดของโมเดลเดิมค้างอยู่
// ทุกคนกดได้ (จุดเป็นของส่วนรวมเหมือนกัน) แต่ถามยืนยันก่อนเพราะกู้คืนไม่ได้
window.clearAllMarkers = function () {
    const n = Object.keys(markerStore).length;
    if (!n) { mpAppendChat({ name: '📍 ระบบ', color: '#94a3b8', text: 'ยังไม่มีจุดที่ปักไว้' }); return; }
    if (!confirm(`ลบจุดที่ปักไว้ทั้งหมด ${n} จุด?\nทุกคนในโลกจะไม่เห็นจุดเหล่านี้อีก และกู้คืนไม่ได้`)) return;

    // ลบฝั่งเราให้เห็นผลทันที ไม่ต้องรอ server ตอบ
    Object.keys(markerStore).forEach(id => delete markerStore[id]);
    [...markerObjects.keys()].forEach(removeMarkerVisual);
    if (mpSocket && mpSocket.connected) mpSocket.emit('markers_clear');
    mpAppendChat({ name: '📍 ระบบ', color: '#22d3ee', text: `ลบจุดที่ปักไว้ทั้งหมดแล้ว (${n} จุด)` });
};

window.removeActiveMarker = function () {
    if (!markerEditorTarget) return;
    const id = markerEditorTarget.id;
    if (!markerStore[id]) { closeMarkerEditor(); return; }
    delete markerStore[id];
    removeMarkerVisual(id);
    if (mpSocket && mpSocket.connected) mpSocket.emit('marker_remove', { id });
    mpAppendChat({ name: '📍 ระบบ', color: '#94a3b8', text: 'ลบจุดแล้ว' });
    closeMarkerEditor();
};

$('marker-editor-overlay')?.addEventListener('click', function (e) { if (e.target === this) closeMarkerEditor(); });

// ============================================================
// 9.3 รายการจุดที่ปักไว้ (คอลัมน์ขวา) — ค้นหาชื่อจุด เดินไปหา แก้ไข หรือลบทีละจุด
// เดิมลบได้แค่ "ล้างทั้งหมด" ซึ่งแรงเกินไปเวลาปักผิดแค่จุดเดียว
// ============================================================
const MOVE_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/></svg>';
const SHAPE_GLYPH = { circle: '⬤', square: '■', triangle: '▲' };
let markerListFilter = '';
// ชื่อจุดมาจากผู้ใช้คนอื่น ห้ามยัดเข้า innerHTML ดิบๆ
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function renderMarkerList() {
    const box = $('marker-list-container');
    if (!box) return;
    const all = Object.values(markerStore);
    // จุดฉุกเฉินขึ้นก่อนเสมอ ที่เหลือเรียงตามชื่อให้หาเจอง่าย
    all.sort((a, b) => (!!b.emergency - !!a.emergency) || String(a.name).localeCompare(String(b.name), 'th'));

    const countEl = $('marker-list-count');
    if (countEl) countEl.textContent = all.length ? `(${all.length})` : '';

    const q = markerListFilter.trim().toLowerCase();
    const list = q ? all.filter(m => String(m.name).toLowerCase().includes(q)) : all;

    if (!all.length) {
        box.innerHTML = '<div class="mesh-empty-state">ยังไม่มีจุดที่ปักไว้<br>ใช้ปุ่ม 📍 ปักจุด ในแท็บ "เลเยอร์" เพื่อเริ่ม</div>';
        return;
    }
    if (!list.length) {
        box.innerHTML = `<div class="mesh-empty-state">ไม่พบจุดที่ชื่อตรงกับ "${escHtml(markerListFilter)}"</div>`;
        return;
    }

    const editors = canEditData();
    box.innerHTML = list.map(m => {
        const css = '#' + markerColorToHex(m.color).toString(16).padStart(6, '0');
        const r = markerRadius(m);
        const meta = [
            `X ${Number(m.x).toFixed(1)} · Z ${Number(m.z).toFixed(1)}`,
            r > 0 ? `รัศมี ${r.toFixed(1)} ม. · รอบรูป ${zonePerimeter(normShape(m.shape), r).toFixed(1)} ม.` : null
        ].filter(Boolean).join(' — ');
        return `<div class="mk-item${m.emergency ? ' sos' : ''}" data-id="${escHtml(m.id)}">
            <div class="mk-row">
                <span class="mk-dot" style="color:${css};">${SHAPE_GLYPH[normShape(m.shape)]}</span>
                <span class="mk-name">${m.emergency ? '🚨 ' : ''}${escHtml(m.name)}</span>
            </div>
            <div class="mk-meta">${escHtml(meta)}</div>
            <div class="mk-actions">
                <button class="mk-btn go" data-act="go" title="ให้ตัวละครเดินไปที่จุดนี้">🚶 เดินไป</button>
                <button class="mk-btn" data-act="warp" title="ย้ายตัวละครมาที่จุดนี้ทันที">⚡ วาร์ป</button>
                ${editors ? `<button class="mk-btn edit" data-act="move" title="เลื่อนจุดนี้ไปตำแหน่งใหม่">${MOVE_ICON} ย้าย</button>
                <button class="mk-btn edit" data-act="edit" title="แก้ชื่อ/สี/รูปทรง/รัศมี">✏️ แก้ไข</button>
                <button class="mk-btn del" data-act="del" title="ลบเฉพาะจุดนี้">🗑️ ลบ</button>
                ${m.emergency ? '<button class="mk-btn sos" data-act="sos" title="สั่งให้ทุกคนเดินมาที่จุดนี้">🚨 เรียกรวมพล</button>' : ''}` : ''}
            </div>
        </div>`;
    }).join('');
}
window.renderMarkerList = renderMarkerList;

// ใช้ event delegation แทน onclick ในสตริง — id ของจุดมาจากชื่อชิ้นส่วนในไฟล์โมเดล
// ซึ่งอาจมีอัญประกาศปนมาแล้วทำให้ attribute แตก
$('marker-list-container')?.addEventListener('click', e => {
    const btn = e.target.closest('.mk-btn');
    const item = e.target.closest('.mk-item');
    if (!btn || !item) return;
    const id = item.dataset.id;
    ({ go: walkToMarker, warp: warpToMarker, move: startMarkerMove, edit: editMarkerById, del: deleteMarkerById, sos: callEmergency })[btn.dataset.act]?.(id);
});

$('marker-filter')?.addEventListener('input', function () {
    markerListFilter = this.value || '';
    renderMarkerList();
});

window.walkToMarker = function (id) {
    const m = markerStore[id];
    if (!m) return;
    if (!walkToPoint(m.x, m.z)) {
        mpAppendChat({ name: '📍 ระบบ', color: '#94a3b8', text: 'โหมดนี้ไม่มีตัวละครให้เดิน — เปิดในโหมด Metaverse เพื่อใช้งาน' });
        return;
    }
    mpAppendChat({ name: '🚶 เดินไป', color: '#22c55e', text: `กำลังเดินไปที่ "${m.name}"` });
};

window.editMarkerById = function (id) {
    const m = markerStore[id];
    if (!m) return;
    openMarkerEditorAt(id, m.x, m.y, m.z, `📍 ${m.name} — X ${Number(m.x).toFixed(1)} / Z ${Number(m.z).toFixed(1)}`, m.name);
};

// ลบทีละจุด — ที่ผู้ใช้ขอเพิ่ม เพราะเดิมมีแต่ปุ่มล้างทั้งหมด
window.deleteMarkerById = function (id) {
    const m = markerStore[id];
    if (!m) return;
    if (!confirm(`ลบจุด "${m.name}" ?\nทุกคนในโลกจะไม่เห็นจุดนี้อีก และกู้คืนไม่ได้`)) return;
    delete markerStore[id];
    removeMarkerVisual(id);
    if (mpSocket && mpSocket.connected) mpSocket.emit('marker_remove', { id });
    mpAppendChat({ name: '📍 ระบบ', color: '#94a3b8', text: `ลบจุด "${m.name}" แล้ว` });
};

// ============================================================
// 9.4 REQ 3 — เรียกรวมพลฉุกเฉิน
// กดครั้งเดียว ตัวละครของทุกคนในโลกเดินไปที่จุดฉุกเฉินเองอัตโนมัติ
// ============================================================
let activeEmergency = null; // { markerId, name, x, y, z, by } ที่ server บอกว่ากำลังเรียกอยู่

function emergencyMarkers() {
    return Object.values(markerStore).filter(m => m.emergency);
}

// เรียกรวมพล — ถ้ามีจุดฉุกเฉินหลายจุดให้เลือกจากรายการ, ถ้ามีจุดเดียวก็ใช้จุดนั้นเลย
window.callEmergency = function (id) {
    // ปุ่มหลักทำหน้าที่สลับเรียก/ยกเลิก — แต่ถ้ากดจากรายการจุด (มี id) ให้ถือว่าตั้งใจเรียกจุดนั้น
    if (activeEmergency && !id) { cancelEmergency(); return; }
    const list = emergencyMarkers();
    let target = id ? markerStore[id] : (list.length === 1 ? list[0] : null);
    if (!target && list.length > 1) {
        const names = list.map((m, i) => `${i + 1}. ${m.name}`).join('\n');
        const pick = prompt(`มีจุดฉุกเฉิน ${list.length} จุด — พิมพ์หมายเลขจุดที่ต้องการเรียกรวมพล:\n${names}`, '1');
        target = list[Number(pick) - 1];
    }
    if (!target) {
        mpAppendChat({ name: '🚨 ฉุกเฉิน', color: '#ef4444', text: 'ยังไม่มีจุดฉุกเฉินในโลกนี้ — ปักด้วยปุ่ม "🚨 ปักจุดฉุกเฉิน" ก่อน' });
        return;
    }
    if (!confirm(`เรียกรวมพลฉุกเฉินไปที่ "${target.name}" ?\nตัวละครของ "ทุกคน" ที่อยู่ในโลกตอนนี้จะถูกสั่งให้เดินไปที่จุดนั้นทันที`)) return;
    if (mpSocket && mpSocket.connected) mpSocket.emit('emergency_call', { id: target.id });
};

window.cancelEmergency = function () {
    if (mpSocket && mpSocket.connected) mpSocket.emit('emergency_cancel');
};

// รับคำสั่งจาก server แล้วสั่งตัวละครของเราเดินไปเอง + ขึ้นแถบเตือนค้างไว้
function applyEmergencyCall(call) {
    activeEmergency = call;
    if (window.AecHud) AecHud.onEmergencyCall(call); // GAME FEEL ข้อ 6: การ์ดเป้าหมาย + toast
    const banner = $('emergency-banner');
    if (banner) {
        banner.style.display = call ? 'flex' : 'none';
        if (call) $('emergency-banner-text').textContent = `เรียกรวมพลฉุกเฉิน → "${call.name}"`;
    }
    const btn = $('btn-call-emergency');
    if (btn) {
        btn.classList.toggle('calling', !!call);
        btn.textContent = call ? '🚨 ยกเลิกการเรียกรวมพล' : '🚨 เรียกรวมพลฉุกเฉิน';
    }
    if (call) {
        mpAppendChat({ name: '🚨 ฉุกเฉิน', color: '#ef4444', text: `เรียกรวมพลไปที่ "${call.name}" — พาทุกคนไปที่จุดรวมพลทันที` });
        // เดิมสั่งให้ "เดิน" ไปเอง ซึ่งโรงงานกว้างหลายร้อยเมตร กว่าจะถึงก็นาน
        // และถ้าผู้ใช้เผลอกดปุ่มเดินระหว่างทาง การเดินอัตโนมัติจะถูกยกเลิกทันที
        // แล้วก็ไม่ไปถึงจุดรวมพลเลย — ซึ่งขัดกับความหมายของการเรียกรวมพลฉุกเฉิน
        // ตอนนี้ย้ายไปที่จุดนั้นทันที ทุกคนจึงไปถึงพร้อมกันแน่นอน
        if (!warpToPoint(call.x, call.z)) return; // โหมด viewer ไม่มีตัวละคร แค่รับรู้ว่ามีการเรียก
    } else {
        mpAppendChat({ name: '🚨 ฉุกเฉิน', color: '#94a3b8', text: 'ยกเลิกการเรียกรวมพลแล้ว' });
        cancelAutoWalk();
    }
}

// ============================================================
// 9.5 SAFETY VISUALIZATION LAYERS — ชั้นแสดงผลตามแบบประเมิน IOC
// Ex-Zone 0/1/2 (ข้อ 4), ระยะปลอดภัย/ระยะร่น (ข้อ 1), รัศมีป้องกันฟ้าผ่า
// แบบ Rolling Sphere (ข้อ 5) — เปิด/ปิดแยกชั้นได้จากแท็บ "เลเยอร์"
// ============================================================
const safetyLayers = {
    exzone: localStorage.getItem('aec_layer_exzone') !== 'off',
    ppe: localStorage.getItem('aec_layer_ppe') !== 'off',
    setback: localStorage.getItem('aec_layer_setback') !== 'off',
    lightning: localStorage.getItem('aec_layer_lightning') !== 'off',
    tags: localStorage.getItem('aec_layer_tags') !== 'off'
};
// ช่องติ๊กใน index.html เขียน checked ไว้ตายตัวทั้ง 5 ตัว แต่สถานะจริงอ่านจาก localStorage
// ถ้าผู้ใช้เคยปิดชั้นไหนไว้ พอกลับเข้ามาจะเห็นช่องติ๊กอยู่ทั้งที่ชั้นนั้นปิด — ต้องซิงก์ให้ตรงกันตั้งแต่แรก
Object.entries(safetyLayers).forEach(([key, on]) => {
    const cb = $('layer-' + key);
    if (cb) cb.checked = !!on;
});
window.setSafetyLayer = function (key, on) {
    safetyLayers[key] = !!on;
    localStorage.setItem('aec_layer_' + key, on ? 'on' : 'off');
    if (key === 'tags') buildProximityTags();
    else buildPPEZones(); // สร้างชั้น IOC อื่นทั้งหมดต่อท้ายในตัวเสมอ
};

// รัศมีอ้างอิงข้อกำหนด (หน่วยเมตรในโลกจำลอง)
const EXZONE_RINGS = [
    { r: 1.5, color: 0xef4444, opacity: 0.6 },  // Zone 0 — ภายใน/ติดอุปกรณ์
    { r: 4.5, color: 0xf97316, opacity: 0.5 },  // Zone 1
    { r: 9.0, color: 0xfacc15, opacity: 0.4 }   // Zone 2
];
const EXZONE_TYPES = ['tank', 'manhole', 'pvrv'];
const SETBACK_RULES = {
    flare: { r: 7.5, label: '📏 หอเผาก๊าซ: ระยะปลอดภัย ≥ 7.5 ม.' },
    utilization: { r: 15, label: '📏 เครื่องยนต์: ห่างบ่อหมัก ≥ 15 ม.' },
    tank: { r: 30, label: '📏 บ่อหมัก: ระยะร่นแนวเขตที่ดิน ≥ 30 ม.' }
};
const LIGHTNING_SPHERE_R = 20; // Rolling Sphere Class I (เข้มงวดสุด) ≈ 20 ม.

const safetyOverlayObjects = [];
function makeGroundRing(x, z, r, color, opacity) {
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(r - 0.14, 0.05), r + 0.14, 64),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: opacity || 0.5 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.045, z);
    return ring;
}
function makeTextSprite(text, bgColor, widthUnits) {
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = bgColor || 'rgba(15,23,42,0.88)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(2, 2, 636, 92, 16); ctx.fill(); } else ctx.fillRect(2, 2, 636, 92);
    ctx.font = 'bold 32px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 320, 50);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
    const w = widthUnits || 6;
    sp.scale.set(w, w * 96 / 640, 1);
    sp.renderOrder = 998;
    return sp;
}

function buildExtraSafetyLayers() {
    safetyOverlayObjects.forEach(o => scene.remove(o));
    safetyOverlayObjects.length = 0;
    if (!factoryModel) return;
    factoryModel.updateMatrixWorld(true);
    const addObj = o => { scene.add(o); safetyOverlayObjects.push(o); };
    // วงเหล่านี้อ้างอิงระยะจริงเป็นเมตร แต่ต้องคูณด้วยอัตราส่วนสเกลของโมเดลตอนนี้เสมอ ไม่งั้น
    // พอแอดมินขยายโมเดลใหญ่ขึ้น วงจะยังเป็นขนาดเดิม ดูเล็กจิ๋วเทียบกับโมเดล (ป้ายข้อความยังโชว์
    // ระยะจริงตามมาตรฐานเดิมไว้ ไม่เปลี่ยนเลข แค่ตัววงและตำแหน่งป้ายที่ขยายตามภาพ)
    const sf = currentModelScaleFactor();

    factoryModel.traverse(child => {
        if (!child.isMesh) return;
        // จำแนกด้วย "ชนิดอุปกรณ์" โดยตรง — แม้ชิ้นส่วนจะถูกแก้ชื่อ/ข้อมูลเองไปแล้ว
        // วงยังต้องอยู่ตาม type ที่กำหนดไว้
        const key = resolveTypeKey(child, child.name);
        if (!key) return;
        const pos = new THREE.Vector3(); child.getWorldPosition(pos);

        // ---- IOC ข้อ 4: Ex-Zone 0/1/2 วงสีซ้อนกันรอบจุดเสี่ยงก๊าซไวไฟ ----
        if (safetyLayers.exzone && EXZONE_TYPES.includes(key)) {
            const outerR = EXZONE_RINGS[2].r * sf;
            EXZONE_RINGS.forEach(zone => addObj(makeGroundRing(pos.x, pos.z, zone.r * sf, zone.color, zone.opacity)));
            const label = makeTextSprite('☣️ Ex-Zone 0 / 1 / 2 — พื้นที่ก๊าซไวไฟ ห้ามประกายไฟ', 'rgba(239,68,68,0.9)', 7);
            label.position.set(pos.x, 0.7, pos.z + outerR - 0.4);
            addObj(label);
        }

        // ---- IOC ข้อ 1: วงระยะปลอดภัย/ระยะร่นตามมาตรฐาน ----
        if (safetyLayers.setback && SETBACK_RULES[key]) {
            const rule = SETBACK_RULES[key];
            const r = rule.r * sf;
            addObj(makeGroundRing(pos.x, pos.z, r, 0x38bdf8, 0.45));
            const label = makeTextSprite(rule.label, 'rgba(14,116,178,0.9)', 8);
            label.position.set(pos.x, 1.1, pos.z + r - 0.5);
            addObj(label);
        }

        // ---- IOC ข้อ 5: โดมรัศมีป้องกันฟ้าผ่า (Rolling Sphere) ครอบพื้นที่ ----
        if (safetyLayers.lightning && key === 'lightning_rod') {
            const radius = LIGHTNING_SPHERE_R * sf;
            const rodTop = new THREE.Box3().setFromObject(child).max.y;
            const dome = new THREE.Mesh(
                new THREE.SphereGeometry(radius, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
                new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })
            );
            dome.position.set(pos.x, 0, pos.z);
            addObj(dome);
            const wire = new THREE.Mesh(
                new THREE.SphereGeometry(radius, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2),
                new THREE.MeshBasicMaterial({ color: 0xa855f7, wireframe: true, transparent: true, opacity: 0.14 })
            );
            wire.position.set(pos.x, 0, pos.z);
            addObj(wire);
            addObj(makeGroundRing(pos.x, pos.z, radius, 0xa855f7, 0.4));
            const label = makeTextSprite(`⚡ รัศมีป้องกันฟ้าผ่า Rolling Sphere ≈ ${LIGHTNING_SPHERE_R} ม. (คลุมโดมก๊าซ 100%)`, 'rgba(126,58,242,0.9)', 9);
            label.position.set(pos.x, rodTop + 1.2, pos.z);
            addObj(label);
        }
    });
}

// ============================================================
// 9.6 เครื่องมือวัดระยะ (IOC ข้อ 1) — คลิก 2 จุดบนโมเดล/พื้น ได้ระยะเป็นเมตร
// ให้ผู้เชี่ยวชาญ/ผู้ใช้ตรวจสอบระยะห่างจริงในแบบจำลองเทียบกับมาตรฐานได้ทันที
// ============================================================
let measureMode = false;
let measureStart = null;
const measureObjects = [];         // เส้นวัดของเราเอง
const remoteMeasureObjects = {};   // เส้นวัดของผู้อื่น: socketId -> [objects] (ทุกคนเห็นเหมือนกัน)

// วาดชุดวัดระยะ (หมุด 2 + เส้น + ป้ายเมตร) ลง array ที่กำหนด — ใช้ทั้งของเราและของเพื่อน
function drawMeasureVisual(a, b, store, color) {
    const c = color || 0x38bdf8;
    [a, b].forEach(p => {
        const marker = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), new THREE.MeshBasicMaterial({ color: c }));
        marker.position.copy(p);
        scene.add(marker); store.push(marker);
    });
    const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([a, b]),
        new THREE.LineBasicMaterial({ color: c })
    );
    scene.add(line); store.push(line);
    const dist = a.distanceTo(b);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const label = makeTextSprite(dist.toFixed(2) + ' เมตร', 'rgba(14,116,178,0.92)', 4);
    label.position.set(mid.x, mid.y + 0.7, mid.z);
    scene.add(label); store.push(label);
    return dist;
}
function clearMeasurement() {
    measureObjects.forEach(o => scene.remove(o));
    measureObjects.length = 0;
    measureStart = null;
    // แจ้งทุกคนให้ลบเส้นวัดของเราด้วย
    if (mpSocket && mpSocket.connected) mpSocket.emit('measure_clear');
}
function clearRemoteMeasurement(id) {
    (remoteMeasureObjects[id] || []).forEach(o => scene.remove(o));
    delete remoteMeasureObjects[id];
}
window.toggleMeasureMode = function () {
    measureMode = !measureMode;
    if (measureMode && markerPlaceMode) setMarkerPlaceMode(null); // สองโหมดนี้แย่งคลิกกัน เปิดได้ทีละอย่าง
    if (!measureMode) clearMeasurement();
    ['hud-measure', 'btn-measure-panel'].forEach(id => { const b = $(id); if (b) b.classList.toggle('measure-on', measureMode); });
    if (measureMode) window.AecMobile?.hint('แตะจุดที่ 1 แล้วแตะจุดที่ 2');
    mpAppendChat({
        name: '📏 ระบบ', color: '#38bdf8',
        text: measureMode ? 'โหมดวัดระยะ: คลิกจุดที่ 1 แล้วคลิกจุดที่ 2 บนโมเดลหรือพื้น (ทุกคนในห้องเห็นเส้นวัดด้วย — กดปุ่มซ้ำเพื่อออก)' : 'ปิดโหมดวัดระยะแล้ว'
    });
};
function handleMeasureClick(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    const targets = [groundPlane];
    if (factoryModel) targets.push(factoryModel);
    const hits = raycaster.intersectObjects(targets, true);
    if (!hits.length) return;
    const pt = hits[0].point.clone();

    if (!measureStart) {
        // จุดแรก: ปักหมุดชั่วคราวรอจุดที่สอง
        const marker = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        marker.position.copy(pt);
        scene.add(marker); measureObjects.push(marker);
        measureStart = pt;
        return;
    }
    const dist = drawMeasureVisual(measureStart, pt, measureObjects);
    mpAppendChat({ name: '📏 วัดระยะ', color: '#38bdf8', text: `ระยะที่วัดได้: ${dist.toFixed(2)} เมตร` });
    // แชร์เส้นวัดให้ทุกคนในห้องเห็นเหมือนกัน
    if (mpSocket && mpSocket.connected) {
        mpSocket.emit('measure_add', {
            a: { x: measureStart.x, y: measureStart.y, z: measureStart.z },
            b: { x: pt.x, y: pt.y, z: pt.z }
        });
    }
    measureStart = null; // พร้อมวัดคู่ถัดไป
}

// ตั้งค่า checkbox ในแท็บ "เลเยอร์" ให้ตรงกับสถานะที่จำไว้
['exzone', 'ppe', 'setback', 'lightning', 'tags'].forEach(k => {
    const cb = $('layer-' + k);
    if (cb) cb.checked = safetyLayers[k];
});

// ============================================================
// 10. TRANSFORM PANEL — REQ 1 & 2: scale/position/rotation + Lock
// เฉพาะ Admin ที่ล็อกอินถูกต้องและปลดล็อกไว้เท่านั้นที่ปรับได้ ผู้ใช้ทั่วไปเห็นแบบอ่านอย่างเดียว
// ทุกการปรับ sync ผ่าน server ให้ทุกคนในห้องเห็นตรงกันแบบเรียลไทม์
//
// ช่องตัวเลข (num-*) คือค่าจริงที่ใช้กับโมเดล ไม่มีลิมิต — พิมพ์ค่าเกินช่วงของ slider
// ได้ตามปกติ, slider (param-*) เป็นแค่ตัวช่วยลากคร่าวๆ ในช่วงที่ตั้งไว้เฉยๆ ถ้าค่าจริง
// เกินช่วงนั้น thumb ของ slider จะไปสุดปลายช่วงแต่ค่าที่ใช้จริงยังถูกต้องเสมอ
// ============================================================
let isAdmin = false;
// สิทธิ์ปัจจุบันของผู้ใช้: 'admin' | 'engineer' | 'user' (server เป็นคนตัดสิน)
//   admin    = ทำได้ทุกอย่าง
//   engineer = แก้ข้อมูลความปลอดภัย + ปักจุดได้ แต่ยุ่งกับตัวโมเดลไม่ได้
//   user     = ดูอย่างเดียว
let myRole = 'user';
// server ยังไม่บอกสิทธิ์มา (self_init) — ระหว่างนี้อย่าเพิ่งซ่อนอะไร ไม่งั้นแอดมินจะเห็นแผงกระพริบ
// server ยังไม่บอกสิทธิ์มา (self_init) — ระหว่างนี้ถือว่า "ไม่มีสิทธิ์" ไว้ก่อน
// ของเดิม refreshRoleUi() คืนค่าออกไปเฉยๆ ตอนยังไม่รู้สิทธิ์ แปลว่าปุ่มของแอดมิน
// ถูกเปิดค้างไว้ตั้งแต่หน้าโหลดจนกว่า socket จะตอบ — เน็ตช้าหรือ socket ต่อไม่ติด
// ผู้ใช้ธรรมดาก็กดปุ่มแก้ไขข้อมูลได้จริง (ตรงกับที่รายงานว่า "บางที" ทำได้)
let roleResolved = false;
const canEditData = () => roleResolved && (myRole === 'admin' || myRole === 'engineer');
const canManageModel = () => roleResolved && isAdmin;

// ซ่อน/แสดงปุ่มตามสิทธิ์ — เป็นแค่ชั้นความสะดวก ตัวกันจริงอยู่ที่ server (denyAction)
//   admin    : เห็นครบทุกอย่าง
//   engineer : หน้าตาเหมือน admin ทุกประการ ยกเว้นอัปโหลด / เซฟ / โหลด / ปรับสเกล / ลบโมเดล
//   user     : ตัดแผง "โมเดล" ทิ้งทั้งแท็บ จะได้ไม่เห็นปุ่มที่กดไม่ได้แล้วงง
function refreshRoleUi() {
    const editors = canEditData();
    const manager = canManageModel();
    const show = (id, allow) => { const el = $(id); if (el) el.style.display = allow ? '' : 'none'; };

    // ปุ่มแก้ข้อมูล/ปักจุด บนป้ายข้อมูลชิ้นส่วน — admin + engineer
    ['btn-set-marker', 'btn-assign-type', 'btn-edit-mode', 'btn-clear-markers',
        'btn-place-marker', 'btn-place-zone', 'btn-place-sos', 'btn-call-emergency',
        'hud-place-marker', 'hud-place-zone', 'hud-place-sos']
        .forEach(id => show(id, editors));

    // แผง "โมเดล" ทั้งแผง (อัปโหลด + คลังโมเดล + เซฟ/โหลด) — user ไม่ต้องเห็นเลย
    // ระหว่างที่ยังไม่รู้สิทธิ์ก็ซ่อนไว้ก่อนเช่นกัน แล้วค่อยเปิดคืนถ้าเป็น admin/engineer
    if (!roleResolved || myRole === 'user') {
        show('tab-dashboard', false);
        const dash = $('dashboard');
        // แท็บแรกคือ "โมเดล" — ถ้ากำลังเปิดอยู่ต้องเด้งไปแท็บถัดไป ไม่งั้นคอลัมน์ซ้ายว่าง
        if ($('tab-dashboard')?.classList.contains('active')) window.activateLeftTab?.('transform-panel');
        if (dash) dash.style.display = 'none';
    } else {
        show('tab-dashboard', true);
    }

    // ยุ่งกับตัวโมเดลได้เฉพาะ admin — engineer เห็นแผงแต่ไม่เห็นส่วนพวกนี้
    show('model-upload-section', manager);    // อัปโหลดไฟล์ใหม่
    show('scene-io-section', manager);        // เซฟ / โหลดฉาก (.zip)
    show('model-transform-section', manager); // ล็อก + gizmo + ตำแหน่ง/หมุน/สเกล
    document.querySelectorAll('.mlr-use-btn').forEach(b => { b.style.display = manager ? '' : 'none'; });
    // ปุ่มลบโมเดลมี interval คุมอยู่แล้ว (เช็ค isAdmin) — ที่นี่แค่ปิดให้ทันทีไม่ต้องรอรอบถัดไป
    // ใช้ manager (= canManageModel()) ไม่ใช่ isAdmin เปล่าๆ — manager เป็น false ด้วยตอนที่
    // สิทธิ์ยังมาไม่ถึง จึงปิดปุ่มไว้ก่อนเสมอ ไม่ใช่เปิดค้างระหว่างรอผลตรวจ
    if (!manager) show('btn-delete-model', false);
    // รายการจุดโชว์ปุ่มแก้ไข/ลบตามสิทธิ์ ต้องวาดใหม่เมื่อรู้สิทธิ์แล้ว
    if (typeof renderMarkerList === 'function') renderMarkerList();
}
window.refreshRoleUi = refreshRoleUi;
// ซ่อนทุกอย่างที่ต้องมีสิทธิ์ไว้ตั้งแต่วินาทีแรก แล้วค่อยเปิดคืนเมื่อ server ยืนยันสิทธิ์
// (fail closed) — สำคัญกว่าการกันตาลาย เพราะช่วงก่อน self_init คือช่องที่ user กดปุ่มแอดมินได้
refreshRoleUi();
let modelLocked = true;
const SLIDER_IDS = ['param-posX', 'param-posY', 'param-posZ', 'param-rotY', 'param-scale'];
const NUMBER_IDS = ['num-posX', 'num-posY', 'num-posZ', 'num-rotY', 'num-scale'];

function syncSlidersWithModel() {
    if (!factoryModel) return;
    $('num-posX').value = factoryModel.position.x.toFixed(2);
    $('num-posY').value = factoryModel.position.y.toFixed(2);
    $('num-posZ').value = factoryModel.position.z.toFixed(2);
    $('num-rotY').value = Math.round(factoryModel.rotation.y * (180 / Math.PI));
    $('num-scale').value = (factoryModel.scale.x / initialFactoryScale).toFixed(2);
    syncSliderThumbsFromNumbers();
}
function syncSliderThumbsFromNumbers() {
    NUMBER_IDS.forEach((numId, i) => { $(SLIDER_IDS[i]).value = $(numId).value; });
}

let _lastTransformEmit = 0;
function applyTransformFromNumbers() {
    if (!factoryModel || !isAdmin || modelLocked) return;
    const px = parseFloat($('num-posX').value) || 0, py = parseFloat($('num-posY').value) || 0, pz = parseFloat($('num-posZ').value) || 0;
    const ry = (parseFloat($('num-rotY').value) || 0) * (Math.PI / 180);
    const sc = parseFloat($('num-scale').value) || 1;
    factoryModel.position.set(px, py, pz);
    factoryModel.rotation.y = ry;
    factoryModel.scale.set(initialFactoryScale * sc, initialFactoryScale * sc, initialFactoryScale * sc);
    syncSliderThumbsFromNumbers();
    buildColliders();
    buildProximityTags();
    buildPPEZones();

    const now = Date.now();
    if (mpSocket && mpSocket.connected && now - _lastTransformEmit > 60) {
        _lastTransformEmit = now;
        mpSocket.emit('model_transform_update', { posX: px, posY: py, posZ: pz, rotY: ry, scale: sc });
    }
}
// พิมพ์ในช่องตัวเลข -> ใช้ค่านั้นตรงๆ (ไม่ clamp ไม่มีลิมิต)
NUMBER_IDS.forEach(id => { $(id)?.addEventListener('input', applyTransformFromNumbers); });
// ลาก slider -> ก็อปค่าไปช่องตัวเลขก่อน แล้วค่อย apply ให้ทั้งสองฝั่งซิงก์กันเสมอ
SLIDER_IDS.forEach((id, i) => {
    $(id)?.addEventListener('input', () => {
        $(NUMBER_IDS[i]).value = $(id).value;
        applyTransformFromNumbers();
    });
});

// ---------- Gizmo 3D (THREE.TransformControls) — ลากแกนสีในฉากโดยตรงแทนการลาก slider ----------
let transformGizmo = null;
function initTransformGizmo() {
    if (transformGizmo || typeof THREE.TransformControls === 'undefined') return;
    transformGizmo = new THREE.TransformControls(camera, renderer.domElement);
    transformGizmo.setSize(0.9);
    transformGizmo.enabled = false;
    transformGizmo.visible = false;
    // ปิด OrbitControls ชั่วคราวตอนลากแกน กันกล้องหมุนพร้อมกับลากโมเดล
    transformGizmo.addEventListener('dragging-changed', e => { controls.enabled = !e.value; });
    transformGizmo.addEventListener('objectChange', () => {
        if (!factoryModel) return;
        syncSlidersWithModel(); // อ่านค่าจากโมเดลกลับเข้าช่องตัวเลข + broadcast แบบเดียวกับตอนลาก slider
        buildColliders();
        buildProximityTags();
        buildPPEZones();

        const now = Date.now();
        if (mpSocket && mpSocket.connected && now - _lastTransformEmit > 60) {
            _lastTransformEmit = now;
            const sc = factoryModel.scale.x / initialFactoryScale;
            mpSocket.emit('model_transform_update', {
                posX: factoryModel.position.x, posY: factoryModel.position.y, posZ: factoryModel.position.z,
                rotY: factoryModel.rotation.y, scale: sc
            });
        }
    });
    scene.add(transformGizmo);
}
initTransformGizmo();
window.setGizmoMode = function (mode) {
    if (!transformGizmo) return;
    transformGizmo.setMode(mode);
    ['translate', 'rotate', 'scale'].forEach(m => { $('gizmo-mode-' + m)?.classList.toggle('active', m === mode); });
};
function refreshGizmoAttachment() {
    if (!transformGizmo) return;
    const canEdit = isAdmin && !modelLocked && !!factoryModel && !markerMove;
    if (canEdit) {
        transformGizmo.attach(factoryModel);
        transformGizmo.enabled = true;
        transformGizmo.visible = true;
    } else {
        transformGizmo.enabled = false;
        transformGizmo.visible = false;
        transformGizmo.detach();
    }
}

// เปิด/ปิดการใช้งาน slider+number+gizmo ให้ตรงกับสิทธิ์ปัจจุบันเสมอ (เรียกทุกครั้งที่สถานะ admin/lock เปลี่ยน)
// สิทธิ์ admin มาจากบัญชีที่ล็อกอิน (server ตรวจให้ตอนเชื่อมต่อ) — ไม่มีช่องกรอกรหัสผ่านอีกแล้ว
function refreshTransformUiPermissions() {
    const canEdit = isAdmin && !modelLocked;
    SLIDER_IDS.forEach(id => { const el = $(id); if (el) el.disabled = !canEdit; });
    NUMBER_IDS.forEach(id => { const el = $(id); if (el) el.disabled = !canEdit; });
    refreshGizmoAttachment();

    const statusRow = $('admin-status-row');
    if (statusRow) statusRow.style.display = isAdmin ? 'flex' : 'none';

    const lockBtn = $('btn-toggle-lock');
    if (lockBtn) {
        lockBtn.style.display = isAdmin ? 'block' : 'none';
        lockBtn.innerText = modelLocked ? '🔓 ปลดล็อกเพื่อแก้ไข' : '🔒 ล็อกโมเดล';
        lockBtn.style.background = modelLocked ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.2)';
        lockBtn.style.borderColor = modelLocked ? '#22c55e' : '#ef4444';
        lockBtn.style.color = modelLocked ? '#22c55e' : '#ef4444';
    }
    const badge = $('lock-status-badge');
    if (badge) {
        if (modelLocked) {
            badge.innerText = isAdmin
                ? '🔒 โมเดลถูกล็อกไว้ — กดปลดล็อกด้านล่างเพื่อปรับตำแหน่ง'
                : '🔒 โมเดลถูกล็อกไว้ — ปรับได้เฉพาะบัญชีที่เป็น Admin';
            badge.style.background = 'rgba(239,68,68,0.12)'; badge.style.color = '#ef4444'; badge.style.border = '1px solid rgba(239,68,68,0.3)';
        } else {
            badge.innerText = isAdmin
                ? '🔓 โมเดลปลดล็อกอยู่ — คุณปรับตำแหน่งได้ ทุกคนเห็นแบบเรียลไทม์'
                : '🔓 Admin กำลังปรับตำแหน่งโมเดล — การเปลี่ยนแปลงแสดงแบบเรียลไทม์';
            badge.style.background = 'rgba(34,197,94,0.12)'; badge.style.color = '#22c55e'; badge.style.border = '1px solid rgba(34,197,94,0.3)';
        }
    }
}

window.toggleModelLock = function () {
    if (!isAdmin || !mpSocket || !mpSocket.connected) return;
    mpSocket.emit('toggle_lock');
};

// ============================================================
// 11. MULTIPLAYER — Socket.IO
// ============================================================
const remoteAvatars = {}, remoteTargets = {}, mpPlayerNames = {}, mpPlayerColors = {};
let mpMyId = null, mpMyColor = '#00ffff', mpSocket = null, _lastMoveEmit = 0;

// ร่างของผู้เล่นคนอื่นสร้างจาก config avatar ของบัญชีเขา (ส่งมากับ player data)
function setAvatarLabel(g, name, color) {
    if (g._label) { g.remove(g._label); g._label.material.map.dispose(); }
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(4, 4, 248, 56, 10); ctx.fill(); } else ctx.fillRect(4, 4, 248, 56);
    ctx.font = 'bold 24px Arial'; ctx.fillStyle = color || '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name.substring(0, 16), 128, 32);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
    sp.scale.set(1.8, 0.45, 1); sp.position.y = 2.2;
    g.add(sp); g._label = sp;
}
function addRemote(data) {
    if (remoteAvatars[data.id]) return;
    const container = new THREE.Group();
    container.position.set(data.position.x, data.position.y, data.position.z);
    scene.add(container); remoteAvatars[data.id] = container;
    setAvatarVisual(container, data.avatar, data.color || '#4d96ff');
    setAvatarLabel(container, data.name || data.id, data.color || '#fff');
    mpPlayerNames[data.id] = data.name; mpPlayerColors[data.id] = data.color;
    updateMpUI();
}
function removeRemote(id) {
    if (remoteAvatars[id]) { scene.remove(remoteAvatars[id]); delete remoteAvatars[id]; delete remoteTargets[id]; }
    delete mpPlayerNames[id]; delete mpPlayerColors[id];
    updateMpUI();
}
function updateRemoteAvatars() {
    for (const id in remoteAvatars) {
        const av = remoteAvatars[id], t = remoteTargets[id];
        if (!t) continue;
        av.position.lerp(t.pos, 0.18);
        av.rotation.y += (t.rotY - av.rotation.y) * 0.18;
        updateAvatarMotion(av, t.pos.distanceTo(av.position) > 0.01);
    }
}
function emitOwnPosition() {
    if (!mpSocket || !mpSocket.connected || !avatarModel) return;
    const now = Date.now();
    if (now - _lastMoveEmit < 50) return;
    _lastMoveEmit = now;
    mpSocket.emit('player_move', {
        position: { x: avatarModel.position.x, y: avatarModel.position.y, z: avatarModel.position.z },
        rotation: { y: avatarModel.rotation.y }
    });
}
function updateMpUI() {
    const list = $('mp-player-list');
    if (!list) return;
    const all = [mpMyId, ...Object.keys(remoteAvatars)].filter(Boolean);
    $('mp-player-count').innerText = all.length;
    list.innerHTML = all.map(id => {
        const isMe = id === mpMyId;
        const name = mpPlayerNames[id] || (isMe ? 'คุณ' : id.slice(0, 6));
        const color = mpPlayerColors[id] || '#fff';
        return `<div style="display:flex;align-items:center;gap:6px;padding:3px 0;font-size:12px;">
            <span style="width:8px;height:8px;border-radius:50%;background:${color};flex-shrink:0"></span>
            <span style="color:${color};font-weight:${isMe ? 'bold' : 'normal'}">${isMe ? '👤 ' : ''}${name}</span>
        </div>`;
    }).join('');
    renderVoiceMixer(); // รายชื่อเปลี่ยน -> แผงปรับเสียงต้องตามด้วย
}
// opts.fromPerson = true เฉพาะข้อความที่ "คนจริงพิมพ์เข้ามา" เท่านั้น
// ข้อความจากระบบ (แจ้งเข้า/ออกเขต, เตือน PPE, สถานะไมค์ ฯลฯ) มีเยอะมากและส่วนใหญ่ไม่เร่งด่วน
// ถ้าเด้งแชทขึ้นมาทุกครั้งจะกวนกลางงานจนใช้ไม่ได้ จึงให้เด้งเฉพาะข้อความจากคน
function mpAppendChat(msg, opts) {
    const log = $('chat-log');
    if (!log) return;
    const d = document.createElement('div');
    // ข้อความ alert ใช้ฟอนต์พิเศษ ให้แยกออกจากบทสนทนาปกติได้ทันทีโดยไม่ต้องอ่าน
    d.className = 'chat-msg' + (opts && opts.alert ? ' chat-alert' : '');
    const strong = document.createElement('strong');
    strong.style.color = msg.color || 'var(--text-0, #fff)';
    strong.innerText = msg.name;
    d.appendChild(strong);
    d.appendChild(document.createTextNode(' ' + msg.text));
    log.appendChild(d);
    while (log.children.length > 120) log.removeChild(log.firstChild); // กัน DOM บวมในเซสชันยาว
    log.scrollTop = log.scrollHeight;

    // ป้ายจำนวนข้อความใหม่บนปุ่มแชท เมื่อหน้าต่างแชทถูกปิดอยู่
    const overlay = $('chat-overlay');
    if (overlay && overlay.style.display === 'none') {
        chatUnread++;
        updateChatUnreadBadge();
        if (opts && opts.fromPerson) {
            // มือถือ: หน้าต่างแชทจะทับจอยสติ๊กกลางทาง จึงบอกเป็นข้อความสั้นแทน (จุดแดงบนปุ่มเมนูยังอยู่)
            if (window.AecMobile && window.AecMobile.isPhone()) window.AecMobile.hint(msg.name + ': ' + msg.text);
            else maybeAutoOpenChat();
        }
    }
}
// ชื่อผู้เล่นล็อกตามบัญชีที่ล็อกอิน — ไม่มี setMyName/set_name อีกต่อไป
window.sendChat = function () {
    const inp = $('chat-input');
    if (!inp) return;
    const text = inp.value.trim();
    if (!text || !mpSocket) return;
    mpSocket.emit('chat_message', text); inp.value = '';
};

async function initMultiplayer() {
    const dot = $('mp-dot'), txt = $('mp-status-text');
    if (typeof io === 'undefined') { txt.innerText = 'Single Player mode'; return; }

    // ตัวตนผูกกับบัญชี Supabase: ดึง access token จาก session ที่ล็อกอินไว้
    // (session เก็บใน localStorage ของ origin เดียวกัน — หน้า Login เป็นคนสร้างให้)
    const token = await aecAccessToken();
    // โหมดผู้เล่น (ไม่ใช่ viewer ใน iframe) ต้องล็อกอินก่อนเสมอ — ชื่อ/ตัวละครมาจากบัญชี
    if (!token && !VIEWER_MODE && !GUEST_MODE) { window.location.href = 'Login.html'; return; }

    const SERVER = window.RAILWAY_SERVER_URL || window.location.origin;
    mpSocket = io(SERVER, {
        transports: ['websocket', 'polling'],
        auth: { token, role: VIEWER_MODE || GUEST_MODE ? 'watcher' : 'player' }
    });
    if (GUEST_MODE) mpSocket.emit = () => mpSocket;   // ผู้เยี่ยมชมรับอย่างเดียว

    mpSocket.on('connect', () => { dot.style.background = '#22c55e'; txt.innerText = 'เชื่อมต่อแล้ว ✓'; });
    mpSocket.on('disconnect', () => { dot.style.background = '#ef4444'; txt.innerText = 'การเชื่อมต่อขาด...'; });
    mpSocket.on('connect_error', err => {
        if (err && err.message === 'AUTH_REQUIRED' && !VIEWER_MODE) { window.location.href = 'Login.html'; return; }
        dot.style.background = '#ef4444'; txt.innerText = 'เชื่อมต่อไม่สำเร็จ...';
    });
    // บัญชีเดียวกันเปิดแท็บใหม่ -> server เตะ connection เก่า (ตัวนี้) ออก
    mpSocket.on('kicked_duplicate', () => {
        txt.innerText = 'บัญชีนี้เข้าใช้งานจากแท็บ/อุปกรณ์อื่นแล้ว';
        mpAppendChat({ name: 'ระบบ', color: '#f59e0b', text: '⚠️ บัญชีนี้เชื่อมต่อจากที่อื่น — การเชื่อมต่อนี้ถูกปิด' });
    });

    mpSocket.on('self_init', data => {
        // ส่วนที่ทุก connection ได้รับ (ทั้ง player และ watcher): state กลางของห้อง
        if (data.workflowDb) {
            Object.values(data.workflowDb).forEach(fixRecordUnits);
            Object.assign(workflowDatabase, data.workflowDb);
        }
        if (data.typeAssignments) Object.assign(userDefinedTypes, data.typeAssignments);
        if (data.markers) { Object.assign(markerStore, data.markers); rebuildMarkers(); }
        // เพิ่งเข้ามาแต่มีการเรียกรวมพลค้างอยู่ — ต้องถูกนำทางไปด้วยเหมือนคนอื่น
        if (data.emergencyCall) applyEmergencyCall(data.emergencyCall);
        modelLocked = data.modelLocked !== undefined ? data.modelLocked : true;
        isAdmin = !!data.isAdmin; // สิทธิ์ admin ตรวจจากบัญชีโดย server — ไม่มีรหัสผ่านแยกแล้ว
        myRole = data.role || (isAdmin ? 'admin' : 'user');
        roleResolved = true;
        // คู่มือใช้ค่านี้ตัดสินว่าจะโชว์หัวข้อ/ปุ่มที่เป็นสิทธิ์แอดมินไหม
        window.AEC_IS_ADMIN = isAdmin;
        window.AEC_ROLE = myRole;
        if (window.AecGuide) AecGuide.refresh();
        refreshTransformUiPermissions();
        refreshRoleUi();
        if (canEditData()) window.refreshModelLibrary();   // คลังโมเดลเป็นของพนักงาน รู้สิทธิ์แล้วค่อยขอ
        updateMpAdminBadge(data.adminCount || 0);

        // ส่วนเฉพาะ player: ข้อมูลตัวละครของตัวเอง (watcher ได้ self เป็น null)
        if (data.self) {
            mpMyId = data.self.id;
            mpMyColor = data.self.color;
            mpPlayerNames[mpMyId] = data.self.name;
            mpPlayerColors[mpMyId] = mpMyColor;
            if (avatarModel) {
                avatarModel.position.set(data.self.position.x, data.self.position.y, data.self.position.z);
                setAvatarLabel(avatarModel, data.self.name, data.self.color); // ป้ายชื่อตามบัญชีเหนือหัวตัวเอง
                setAvatarVisual(avatarModel, data.self.avatar, data.self.color); // ร่างจริงตามที่ตั้งไว้ในหน้า Avatar
            }
            if (!VIEWER_MODE) data.others.forEach(p => addRemote(p));
            mpAppendChat({ name: 'ระบบ', color: '#22c55e', text: `เข้าสู่โลกในชื่อ "${data.self.name}" (ตามบัญชีของคุณ)` });
            // เติมชื่อปัจจุบันให้ในช่องล็อบบี้ ผู้ใช้จะได้เห็นว่าตอนนี้ชื่ออะไรและแก้ได้เลย
            const nickInput = $('lobby-nickname');
            if (nickInput && !nickInput.value) nickInput.value = data.self.name || '';
        }

        // เดิมตรงนี้บอกว่า "พร้อมแล้ว" ทันทีที่รู้ที่อยู่ไฟล์ ทั้งที่ยังไม่ได้ดาวน์โหลดสักไบต์
        // ใครกดเริ่มตอนนั้นจะเข้าไปเจอพื้นที่ว่าง — ตอนนี้ AecLoadUI คุมสถานะตามความจริง
        if (data.modelUrl) {
            if (window.AecLoadUI) AecLoadUI.begin(data.modelName);
            loadModelFromUrl(data.modelUrl, data.modelName, data.modelTransform);
        } else if (window.AecLoadUI) {
            AecLoadUI.empty();
        }
        updateMpUI();
    });

    // จุดที่คนอื่นปัก/ลบ — เห็นตรงกันทุกคนแบบเรียลไทม์
    mpSocket.on('marker_updated', m => {
        if (!m || !m.id) return;
        markerStore[m.id] = m;
        if (markerMove && markerMove.m.id === m.id) return;   // เรากำลังย้ายจุดนี้อยู่ อย่าดึงกลับกลางคัน
        removeMarkerVisual(m.id);
        addMarkerVisual(m);
    });
    mpSocket.on('marker_removed', ({ id }) => {
        if (!id) return;
        delete markerStore[id];
        markerMoveLost(id);
        removeMarkerVisual(id);
    });
    // server ปฏิเสธเพราะไม่มีสิทธิ์ — บอกผู้ใช้ตรงๆ ดีกว่าปล่อยให้กดแล้วเงียบ
    mpSocket.on('action_denied', ({ action }) => {
        if (window.AecHud) AecHud.toast('🔒 บัญชีของคุณไม่มีสิทธิ์' + (action ? ' "' + action + '"' : 'ทำรายการนี้'), { kind: 'warn' });
        mpAppendChat({ name: '🔒 สิทธิ์', color: '#ef4444', text: `บัญชีของคุณไม่มีสิทธิ์${action ? ' "' + action + '"' : 'ทำรายการนี้'}` });
    });

    mpSocket.on('markers_cleared', () => {
        Object.keys(markerStore).forEach(id => delete markerStore[id]);
        markerMoveLost();
        [...markerObjects.keys()].forEach(removeMarkerVisual);
    });

    // REQ 3 — มีคนกดเรียกรวมพลฉุกเฉิน: ตัวละครของเราเดินไปเองทันที
    mpSocket.on('emergency_called', call => applyEmergencyCall(call));

    mpSocket.on('emergency_cancelled', () => applyEmergencyCall(null));

    // ---------- เหตุฉุกเฉินของจริง (ส่งมาจากบทเรียน หรือประกาศจากหน้า Emergency) ----------
    // คนละอย่างกับ 'ซ้อม' ด้านบน — อันนี้ขึ้นแถบสีแดงพร้อมฟอนต์พิเศษ และเด้งในแชทด้วย
    // ค้างไว้นานกว่าการซ้อมมาก เพราะเป็นเรื่องที่ต้องมีคนมาปิด ไม่ใช่แค่รับรู้แล้วผ่านไป
    function showRealAlert(icon, headline, detail, severe) {
        const bar = $('alert-banner');
        if (bar) {
            $('alert-banner-text').textContent = icon + ' ' + headline;
            bar.style.display = 'flex';
            clearTimeout(bar._hideTimer);
            bar._hideTimer = setTimeout(() => { bar.style.display = 'none'; }, severe ? 120000 : 45000);
        }
        mpAppendChat({ name: '🚨 ALERT', color: '#ef4444', text: icon + ' ' + headline }, { alert: true });
        if (window.AecHud) AecHud.toast(icon + ' ' + headline, { kind: 'alarm' });
        if (detail) mpAppendChat({ name: '', color: '#fca5a5', text: detail }, { alert: true });
    }

    mpSocket.on('emergency_alert', d => {
        if (!d) return;
        const head = (d.severe ? 'เหตุฉุกเฉินระดับหนัก — ' : '') + (d.scenario || 'มีเหตุฉุกเฉิน');
        const from = d.source === 'lesson' ? 'ส่งจากบทเรียน "ลองใช้งาน" โดย ' : 'ส่งโดย ';
        showRealAlert(d.icon || '🚨', head, from + (d.by || 'ไม่ทราบผู้ส่ง') +
            (d.summoned ? ' · กำลังเรียกรวมพลไปที่ "' + d.assemblyName + '"' : ''), d.severe);
    });

    // ประกาศจากหน้า Emergency — เดิมโลก 3D ไม่รู้เรื่องเลย เห็นแค่ที่กระดิ่ง
    mpSocket.on('emergency_announced', d => {
        if (!d) return;
        showRealAlert('📣', d.title || 'ประกาศเหตุฉุกเฉิน', (d.body || '') + ' · ประกาศโดย ' + (d.by || 'เจ้าหน้าที่'),
            d.level === 'critical');
    });

    mpSocket.on('emergency_case_resolved', d => {
        const bar = $('alert-banner');
        if (bar) bar.style.display = 'none';
        if (window.AecHud) AecHud.toast('✅ ปิดเรื่อง "' + ((d && d.scenario) || '') + '" แล้ว', { kind: 'success' });
        mpAppendChat({ name: '🚨 ALERT', color: '#94a3b8',
            text: 'ปิดเรื่อง "' + ((d && d.scenario) || '') + '" แล้ว' + (d && d.resolvedBy ? ' โดย ' + d.resolvedBy : '') });
    });

    // REQ 7 — ประกาศในแชทว่าใครเข้า/ออกเขตของจุดไหน ทุกคนในห้องเห็นเหมือนกัน
    mpSocket.on('marker_presence_changed', d => {
        if (!d || !d.markerId) return;
        const who = d.socketId === mpMyId ? 'คุณ' : (d.name || 'ผู้ใช้');
        mpAppendChat({
            name: d.entered ? '🟢 เข้าเขต' : '⚪ ออกจากเขต',
            color: d.entered ? '#22c55e' : '#94a3b8',
            text: d.entered ? `${who} เข้าไปอยู่ในเขต "${d.markerName}" แล้ว` : `${who} ออกจากเขต "${d.markerName}" แล้ว`
        });
    });

    // มีคนเปลี่ยนชื่อเล่น (รวมถึงตัวเราเอง) — เปลี่ยนป้ายชื่อเหนือหัวให้ตรงกันทันที
    mpSocket.on('player_renamed', ({ id, name }) => {
        if (!id || !name) return;
        mpPlayerNames[id] = name;
        const isMe = id === mpMyId;
        const target = isMe ? avatarModel : remoteAvatars[id];
        if (target) setAvatarLabel(target, name, isMe ? mpMyColor : (mpPlayerColors[id] || '#fff'));
        if (isMe) mpAppendChat({ name: 'ระบบ', color: '#22c55e', text: `เปลี่ยนชื่อเล่นเป็น "${name}" แล้ว` });
        updateMpUI();
    });

    mpSocket.on('player_joined', data => {
        if (!VIEWER_MODE) addRemote(data);
        if (micOn) connectVoiceTo(data.id); // ไมค์เราเปิดค้างอยู่ -> ต่อสายหาคนที่เพิ่งเข้ามาด้วย
        mpAppendChat({ name: 'ระบบ', color: '#64748b', text: `${data.name} เข้าร่วมโลก` });
        if (window.AecHud) AecHud.toast('🟢 ' + (data.name || 'ผู้เล่น') + ' เข้าร่วมโลก', { kind: 'success' });
    });
    mpSocket.on('player_left', data => {
        const name = mpPlayerNames[data.id] || data.id;
        removeRemote(data.id);
        closeVoicePeer(data.id);
        // closeVoicePeer ไม่ลบ remoteMicOn ให้ (ตัวเฝ้าซ่อมต้องใช้ค่านี้ตัดสินใจว่าจะสร้างสายใหม่ไหม)
        // ออกจากโลกไปแล้วค่อยลบตรงนี้
        delete remoteMicOn[data.id];
        mpAppendChat({ name: 'ระบบ', color: '#64748b', text: `${name} ออกจากโลก` });
        if (window.AecHud) AecHud.toast('⚪ ' + name + ' ออกจากโลก', { kind: 'info' });
    });
    mpSocket.on('player_moved', data => {
        if (!remoteAvatars[data.id]) return;
        if (!remoteTargets[data.id]) remoteTargets[data.id] = { pos: new THREE.Vector3(), rotY: 0 };
        remoteTargets[data.id].pos.set(data.position.x, data.position.y, data.position.z);
        remoteTargets[data.id].rotY = data.rotation?.y || 0;
    });
    mpSocket.on('load_model', data => {
        mpAppendChat({ name: 'ระบบ', color: '#00ffff', text: `📦 โมเดลใหม่: ${data.fileName}` });
        modelLocked = data.modelLocked !== undefined ? data.modelLocked : true;
        refreshTransformUiPermissions();
        loadModelFromUrl(data.url, data.fileName, data.modelTransform);
    });
    mpSocket.on('model_removed', () => {
        clearFactoryModelFromScene();
        mpAppendChat({ name: '🗑️ ระบบ', color: '#ef4444', text: 'โมเดลถูกลบออกจากฉากแล้ว' });
    });
    // server ปฏิเสธการอัปโหลดทับโมเดลที่ล็อกอยู่ (กันผู้ใช้ทั่วไปแทนที่/ลบฉากของห้อง)
    mpSocket.on('model_share_rejected', data => {
        $('factory-status').innerText = '🔒 ' + (data?.reason || 'โมเดลปัจจุบันถูกล็อกอยู่ — ให้ Admin ปลดล็อกก่อน');
        mpAppendChat({ name: '🔒 ระบบ', color: '#f59e0b', text: data?.reason || 'โมเดลถูกล็อกอยู่ — อัปโหลดทับไม่ได้' });
    });
    mpSocket.on('admin_presence', data => { updateMpAdminBadge(data.adminCount); });
    mpSocket.on('lock_state', data => {
        modelLocked = data.locked;
        refreshTransformUiPermissions();
        if (window.AecHud) AecHud.toast((data.locked ? '🔒 ' : '🔓 ') + (data.by || 'ผู้ดูแล') + (data.locked ? ' ล็อก' : ' ปลดล็อก') + 'ตำแหน่งโมเดลแล้ว', { kind: data.locked ? 'warn' : 'info' });
        mpAppendChat({ name: '🔒 ระบบ', color: '#ffaa00', text: `${data.by} ${data.locked ? 'ล็อก' : 'ปลดล็อก'}ตำแหน่งโมเดลแล้ว` });
    });
    mpSocket.on('model_transform_updated', t => { applyTransform(t); buildProximityTags(); buildPPEZones(); });

    mpSocket.on('workflow_updated', data => {
        const record = fixRecordUnits({ name: data.name, desc: data.desc, steps: data.steps, colorClass: data.colorClass || 'tag-blue', requiresPPE: !!data.requiresPPE });
        workflowDatabase[data.key] = record;
        if (data.targetUuid) workflowDatabase[data.targetUuid] = record;
        if (data.assignedTypeKey) userDefinedTypes[data.key] = data.assignedTypeKey;

        if (factoryModel) {
            factoryModel.traverse(child => {
                if (!child.isMesh) return;
                if (!child._original3DName) child._original3DName = child.name;
                if (child._original3DName === data.key || child.name === data.key || child.uuid === data.key || child.uuid === data.targetUuid) {
                    child.name = data.name;
                    if (data.assignedTypeKey) userDefinedTypes[child.uuid] = data.assignedTypeKey;
                    const item = $(`mesh-item-${child.uuid}`);
                    if (item) item.innerText = `${getIconForType(data.assignedTypeKey || data.colorClass)} ${data.name}`;
                }
            });
        }
        buildProximityTags();
        buildPPEZones();

        const panel = $('process-panel');
        if (panel && panel.style.display !== 'none' && (selection.key === data.key || selection.key === data.targetUuid || selection.uuid === data.targetUuid)) {
            renderWorkflowUI(data.name, data.desc, data.steps, '✏️ อัปเดตโดยผู้เล่นอื่น', data.colorClass || 'tag-blue');
        }
        mpAppendChat({ name: 'ระบบ', color: '#ffaa00', text: `✏️ "${data.name}" ถูกแก้ไขแล้ว` });
    });

    mpSocket.on('chat_message', msg => {
        // ข้อความของตัวเองที่เซิร์ฟเวอร์สะท้อนกลับมา ไม่ต้องเด้งหน้าต่างใส่ตัวเอง
        const fromPerson = !!msg && msg.id !== mpSocket.id;
        mpAppendChat(msg, { fromPerson });
    });

    // ---------- sync การล้าง type ----------
    mpSocket.on('type_cleared', data => {
        if (!data || !data.key) return;
        delete userDefinedTypes[data.key];
        delete workflowDatabase[data.key];
        if (factoryModel) {
            factoryModel.traverse(child => {
                if (!child.isMesh) return;
                if ((child._original3DName || child.name) === data.key) {
                    delete userDefinedTypes[child.uuid];
                    delete workflowDatabase[child.uuid];
                    const item = $(`mesh-item-${child.uuid}`);
                    if (item) item.innerText = `${getIconForType(resolveTypeKey(child))} ${child.name}`;
                }
            });
        }
        buildProximityTags();
        buildPPEZones();
    });

    // ---------- sync เส้นวัดระยะ — ทุกคนในห้องเห็นเส้นเดียวกัน ----------
    mpSocket.on('measure_added', data => {
        if (!data || !data.a || !data.b || !data.id) return;
        if (!remoteMeasureObjects[data.id]) remoteMeasureObjects[data.id] = [];
        drawMeasureVisual(
            new THREE.Vector3(data.a.x, data.a.y, data.a.z),
            new THREE.Vector3(data.b.x, data.b.y, data.b.z),
            remoteMeasureObjects[data.id],
            0x22d3ee // สีต่างเล็กน้อย ให้รู้ว่าเป็นเส้นวัดของเพื่อน
        );
    });
    mpSocket.on('measure_cleared', data => { if (data && data.id) clearRemoteMeasurement(data.id); });

    // ---------- voice chat signaling + live plant data ----------
    mpSocket.on('voice_signal', handleVoiceSignal);
    mpSocket.on('voice_state', data => {
        remoteMicOn[data.id] = !!data.micOn;
        updateVoiceIndicator();
        const name = mpPlayerNames[data.id] || 'ผู้เล่น';
        if (data.micOn) {
            mpAppendChat({ name: '🎙️', color: '#22d3ee', text: `${name} เปิดไมค์` });
            renderVoiceMixer();
            // อีกฝั่งจะยิง offer มาเองก็จริง แต่ถ้า offer นั้นหายกลางทางจะเงียบไปเลย
            // สร้างสายจากฝั่งเราด้วยเป็นทางสำรอง — ถ้าชนกันก็มี perfect negotiation คุมอยู่แล้ว
            if (remoteAvatars[data.id]) connectVoiceTo(data.id);
        }
    });
    mpSocket.on('plant_update', updatePlantStrip);

    // ตัดการเชื่อมต่อ (รวมโดนเตะเพราะบัญชีซ้ำ) -> เก็บกวาดสายเสียงทั้งหมด
    mpSocket.on('disconnect', () => {
        Object.keys(voicePeers).forEach(closeVoicePeer);
        if (micOn) {
            if (micStream) micStream.getAudioTracks().forEach(t => { t.enabled = false; });
            micOn = false;
            clearTimeout(micSilenceTimer);
            stopMicMeter();   // เดิมหลุดการเชื่อมต่อแล้วแถบระดับเสียงยังวิ่งอยู่ ทั้งที่ไมค์ปิดไปแล้ว
            updateMicHudButton();
            updateVoiceIndicator();
        }
    });
}
function updateMpAdminBadge(count) {
    const el = $('mp-admin-count');
    if (el) el.innerText = count;
}
initMultiplayer();

// ============================================================
// 11.5 CHAT OVERLAY — หน้าต่างแชทลอยบน canvas
// เปิดช่องพิมพ์ด้วยปุ่ม / (ฝ) — เปิด/ปิดหน้าต่างด้วยปุ่มไอคอนแชทใน HUD
// ============================================================
let chatUnread = 0;
function updateChatUnreadBadge() {
    const b = $('chat-unread-badge');
    if (!b) return;
    b.style.display = chatUnread > 0 ? 'flex' : 'none';
    b.innerText = chatUnread > 9 ? '9+' : chatUnread;
}
// ผู้ใช้เพิ่งปิดหน้าต่างแชทไปเองเมื่อไหร่ — ถ้าเด้งกลับขึ้นมาทันทีจะกลายเป็นแย่งกับผู้ใช้
// ตั้งไว้สั้นๆ พอกลืนข้อความที่มาติดๆ กันเป็นชุดเดียว: ปิดแล้วข้อความถัดไปในชุดเดิมจะไม่เด้งซ้ำ
// แต่พอเพื่อนพิมพ์มาใหม่จริงๆ ต้องเด้งให้เสมอ — คนกดปิดเพราะอ่านจบแล้ว ไม่ใช่เพราะไม่อยากเห็นอีก
// (เคยตั้งไว้ 30 วิ ซึ่งนานเกินจนดูเหมือนระบบเด้งได้แค่ครั้งเดียวแล้วพัง)
const CHAT_AUTOOPEN_SNOOZE_MS = 3000;
let chatClosedByUserAt = 0;

function toggleChatPanel(force) {
    const overlay = $('chat-overlay');
    if (!overlay) return;
    const wasOpen = overlay.style.display !== 'none';
    const show = force !== undefined ? force : overlay.style.display === 'none';
    overlay.style.display = show ? 'flex' : 'none';
    if (show) {
        chatUnread = 0; updateChatUnreadBadge();
        const log = $('chat-log'); if (log) log.scrollTop = log.scrollHeight;
    } else if (wasOpen) {
        chatClosedByUserAt = Date.now();
    }
}

// เปิดหน้าต่างแชทให้เอง เมื่อมี "คน" พิมพ์เข้ามาตอนหน้าต่างปิดอยู่
// ตั้งใจไม่โฟกัสช่องพิมพ์ เพราะจะไปแย่งคีย์บอร์ดจากงานที่ผู้ใช้ทำค้างไว้ (เดิน WASD, พิมพ์ในช่องค้นหา)
function maybeAutoOpenChat() {
    if (VIEWER_MODE) return;                                        // โหมดจอฉาย ไม่ควรมี UI เด้ง
    if (localStorage.getItem('aec_chat_enabled') === 'off') return; // ปิดแชทไว้ทั้งระบบ
    if (localStorage.getItem('aec_chat_autoopen') === 'off') return;
    if (Date.now() - chatClosedByUserAt < CHAT_AUTOOPEN_SNOOZE_MS) return;
    toggleChatPanel(true);
    // เด้งขึ้นมาเฉยๆ กลางฉาก 3D ที่มีของเยอะ ตากวาดไม่เจอ — กะพริบขอบให้รู้ว่ามีอะไรเพิ่งโผล่
    const overlay = $('chat-overlay');
    if (overlay) {
        overlay.classList.remove('chat-just-opened');
        void overlay.offsetWidth;            // บังคับ reflow ไม่งั้นเติม class ซ้ำแล้ว animation ไม่เล่นใหม่
        overlay.classList.add('chat-just-opened');
        setTimeout(() => overlay.classList.remove('chat-just-opened'), 1400);
    }
}
function openChatInput() {
    if (VIEWER_MODE) return;
    if (localStorage.getItem('aec_chat_enabled') === 'off') return;
    toggleChatPanel(true);
    $('chat-input')?.focus();
}
window.toggleChatPanel = toggleChatPanel;
window.openChatInput = openChatInput;
$('chat-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') window.sendChat();
    if (e.key === 'Escape') e.target.blur();
});

// ============================================================
// 11.6 VOICE CHAT — WebRTC mesh: เสียงวิ่งตรงระหว่างผู้เล่น (P2P)
// server ทำหน้าที่ส่งสัญญาณ offer/answer/ICE เท่านั้น ไม่ได้ยินเสียงใคร
// กด V (อ) เพื่อเปิด/ปิดไมค์ — ตั้งค่าระบบและระดับเสียงได้ที่ Settings → Chat & Voice
// ============================================================
const VOICE_RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const voicePrefs = { voiceEnabled: true, chatEnabled: true, volume: 0.8 };
let micOn = false;
let micStream = null;
const voicePeers = {};   // peerId -> { pc, audioEl, polite, makingOffer }
const remoteMicOn = {};  // peerId -> ไมค์อีกฝ่ายเปิดอยู่มั้ย (โชว์ตัวเลขใน header แชท)

function applyChatVoicePrefs() {
    voicePrefs.voiceEnabled = localStorage.getItem('aec_voice_enabled') !== 'off';
    voicePrefs.chatEnabled = localStorage.getItem('aec_chat_enabled') !== 'off';
    const rawVol = parseInt(localStorage.getItem('aec_voice_volume') ?? '80', 10);
    voicePrefs.volume = Math.min(1, Math.max(0, (isNaN(rawVol) ? 80 : rawVol) / 100));
    spatialPrefs.enabled = localStorage.getItem('aec_spatial_voice') !== 'off';
    applyPeerVolumes(); // ระดับรวมเปลี่ยน -> ดันเข้ากราฟเสียงของทุกคน
    if (!voicePrefs.voiceEnabled && micOn) toggleMic(); // ถูกปิดจากหน้า Settings -> ดับไมค์ทันที
    if (!VIEWER_MODE) {
        const chatBtn = $('hud-chat');
        if (chatBtn) chatBtn.style.display = voicePrefs.chatEnabled ? '' : 'none';
        if (!voicePrefs.chatEnabled) toggleChatPanel(false);
        const voiceBtn = $('hud-voice');
        if (voiceBtn) voiceBtn.style.display = voicePrefs.voiceEnabled ? '' : 'none';
    }
}
// หน้า Settings แก้ค่าใน localStorage -> แท็บนี้รับ event แล้วปรับตามทันที ไม่ต้องรีเฟรช
window.addEventListener('storage', e => {
    if (!e.key || !e.key.startsWith('aec_')) return;
    applyChatVoicePrefs();
    // เปลี่ยนไมค์ที่หน้า Settings ระหว่างที่ไมค์กำลังเปิดอยู่ -> สลับให้ทันทีโดยไม่ต้องรีเฟรช
    if (e.key === 'aec_mic_device_id' && micOn) swapMicDevice();
});

// สลับไมโครโฟนกลางคันโดยไม่ตัดสายเสียงที่ต่ออยู่ — ใช้ replaceTrack จึงไม่ต้อง negotiate ใหม่
async function swapMicDevice() {
    const wanted = window.AecWorldPrefs ? AecWorldPrefs.getMicDeviceId() : '';
    if (wanted === micDeviceInUse) return;
    try {
        const old = micStream;
        micStream = await acquireMicStream();
        const track = micStream.getAudioTracks()[0];
        track.enabled = micOn;
        Object.values(voicePeers).forEach(p => {
            const sender = p.pc.getSenders().find(s => s.track && s.track.kind === 'audio');
            if (sender) sender.replaceTrack(track).catch(err => console.warn('[VOICE] replaceTrack:', err));
            else p.pc.addTrack(track, micStream);
        });
        old?.getTracks().forEach(t => t.stop());
        if (micOn) startMicMeter(micStream);
        mpAppendChat({ name: '🎙️ ระบบ', color: '#22d3ee', text: `เปลี่ยนไมโครโฟนเป็น "${track.label || 'ตัวเริ่มต้น'}" แล้ว` });
    } catch (err) {
        console.error('[VOICE] swapMicDevice:', err);
        mpAppendChat({ name: '🎙️ ระบบ', color: '#ef4444', text: err._friendly || describeMicError(err) });
    }
}

// ============================================================
// 11.65 SPATIAL VOICE — เสียงมีทิศทางและระยะจริงในโลก 3D
// เสียงของแต่ละคนถูกวางไว้ที่ "ตำแหน่งตัวละครของเขา" ในโลก ส่วนหูของเราอยู่ที่ตัวเรา
// เดินเข้าใกล้เสียงดังขึ้น เดินห่างเสียงเบาลง คนอยู่ทางซ้ายก็ได้ยินจากหูซ้ายจริงๆ
//
// กราฟเสียงต่อคน: MediaStream -> gain (ระดับเสียงรายคน) -> panner (ตำแหน่งในโลก) -> ลำโพง
//
// ⚠️ ข้อควรระวังของ Chrome: stream จาก WebRTC จะไม่มีเสียงไหลเข้า Web Audio เลย
// ถ้าไม่ผูกกับ <audio> element ด้วย จึงต้องคง element ไว้แต่ mute มันทิ้ง
// แล้วปล่อยให้เสียงจริงออกทางกราฟนี้แทน
// ============================================================
const SPATIAL_KEY = 'aec_player_audio';
const spatialPrefs = { enabled: localStorage.getItem('aec_spatial_voice') !== 'off' };
// ตั้งค่าเสียงรายคน เก็บด้วย "ชื่อผู้เล่น" ไม่ใช่ socket id เพราะ id เปลี่ยนทุกครั้งที่ต่อใหม่
// -> ปิดเสียงใครไว้ พรุ่งนี้เข้ามาก็ยังปิดอยู่
let playerAudioPrefs = {};
try { playerAudioPrefs = JSON.parse(localStorage.getItem(SPATIAL_KEY) || '{}') || {}; } catch (e) { playerAudioPrefs = {}; }
function savePlayerAudioPrefs() {
    try { localStorage.setItem(SPATIAL_KEY, JSON.stringify(playerAudioPrefs)); } catch (e) { /* โควตาเต็ม ไม่เป็นไร */ }
}
function prefsForPeer(peerId) {
    const key = mpPlayerNames[peerId] || peerId;
    if (!playerAudioPrefs[key]) playerAudioPrefs[key] = { muted: false, volume: 1 };
    return playerAudioPrefs[key];
}

let spatialCtx = null;
function ensureSpatialCtx() {
    if (spatialCtx) return spatialCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    spatialCtx = new Ctx();
    // เบราว์เซอร์เริ่ม context เป็น suspended จนกว่าจะมี gesture — ปลุกทุกครั้งที่ผู้ใช้แตะจอ
    const wake = () => spatialCtx.resume?.().catch(() => {});
    ['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, wake, { capture: true }));
    wake();
    return spatialCtx;
}

// ระดับเสียงสุดท้ายของคนคนนึง = ปิดเสียงไหม × ระดับรายคน × ระดับรวม
function peerGainValue(peerId) {
    const p = prefsForPeer(peerId);
    return p.muted ? 0 : p.volume * voicePrefs.volume;
}

function attachSpatialAudio(entry, peerId, stream) {
    const ctx = spatialPrefs.enabled ? ensureSpatialCtx() : null;
    if (!ctx) return false; // ไม่รองรับ/ปิดไว้ -> ผู้เรียกจะถอยไปใช้ <audio> ธรรมดา
    try {
        // ต่อกราฟใหม่ทุกครั้งที่ stream เปลี่ยน (renegotiate/เปลี่ยนไมค์)
        entry.src?.disconnect();
        entry.src = ctx.createMediaStreamSource(stream);
        if (!entry.gain) {
            entry.gain = ctx.createGain();
            entry.panner = ctx.createPanner();
            Object.assign(entry.panner, {
                panningModel: 'HRTF',      // จำลองการได้ยินสองหูจริง ไม่ใช่แค่ซ้าย-ขวา
                distanceModel: 'inverse',
                rolloffFactor: 1,
                coneInnerAngle: 360        // พูดแล้วได้ยินรอบทิศ ไม่ต้องหันหน้าใส่กัน
            });
            entry.gain.connect(entry.panner).connect(ctx.destination);
        }
        entry.src.connect(entry.gain);
        entry.gain.gain.value = peerGainValue(peerId);
        return true;
    } catch (err) {
        console.warn('[VOICE] ต่อเสียง 3 มิติไม่สำเร็จ ใช้เสียงธรรมดาแทน:', err);
        return false;
    }
}

function detachSpatialAudio(entry) {
    [entry.src, entry.gain, entry.panner].forEach(n => { try { n?.disconnect(); } catch (e) { } });
    entry.src = entry.gain = entry.panner = null;
}

// เรียกทุกเฟรมจาก animate() — ย้ายหูของเราและปากของทุกคนให้ตรงตำแหน่งจริงในโลก
function updateSpatialAudio() {
    if (!spatialCtx || !spatialPrefs.enabled) return;
    const me = avatarModel || camera;
    const sf = currentModelScaleFactor();
    const listener = spatialCtx.listener;

    // ระยะได้ยินต้องสเกลตามโมเดล ไม่งั้นพอโมเดลถูกขยาย 20 เท่า ยืนติดกันก็ยังเงียบ
    const ref = 4 * sf, max = 70 * sf;

    if (listener.positionX) {
        listener.positionX.value = me.position.x;
        listener.positionY.value = me.position.y;
        listener.positionZ.value = me.position.z;
    } else if (listener.setPosition) {
        listener.setPosition(me.position.x, me.position.y, me.position.z); // Safari รุ่นเก่า
    }
    // ทิศที่เราหันหน้าไป — ตัวละครใน three.js หันไปทาง -Z ของตัวเอง
    const yaw = me.rotation ? me.rotation.y : 0;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if (listener.forwardX) {
        listener.forwardX.value = fx; listener.forwardY.value = 0; listener.forwardZ.value = fz;
        listener.upX.value = 0; listener.upY.value = 1; listener.upZ.value = 0;
    } else if (listener.setOrientation) {
        listener.setOrientation(fx, 0, fz, 0, 1, 0);
    }

    Object.keys(voicePeers).forEach(peerId => {
        const entry = voicePeers[peerId];
        if (!entry.panner) return;
        const av = remoteAvatars[peerId];
        if (!av) return;
        entry.panner.refDistance = ref;
        entry.panner.maxDistance = max;
        if (entry.panner.positionX) {
            entry.panner.positionX.value = av.position.x;
            entry.panner.positionY.value = av.position.y;
            entry.panner.positionZ.value = av.position.z;
        } else if (entry.panner.setPosition) {
            entry.panner.setPosition(av.position.x, av.position.y, av.position.z);
        }
    });
}

// ---------- แผงปรับเสียงรายคน (ปิดเสียง / เร่ง-ลดเสียงทีละคน) ----------
// ชื่อผู้เล่นตั้งเองได้ ห้ามยัดเข้า innerHTML ดิบๆ
const escHtmlV = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function renderVoiceMixer() {
    const box = $('voice-mixer-list');
    if (!box) return;
    const ids = Object.keys(remoteAvatars);
    if (!ids.length) {
        box.innerHTML = '<div class="vm-empty">ยังไม่มีผู้เล่นคนอื่นในโลก</div>';
        return;
    }
    box.innerHTML = ids.map(id => {
        const p = prefsForPeer(id);
        const name = mpPlayerNames[id] || id.slice(0, 6);
        const color = mpPlayerColors[id] || '#9aa7b8';
        const talking = remoteMicOn[id] ? '🎙️' : '';
        return `<div class="vm-row" data-id="${escHtmlV(id)}">
            <button class="vm-mute${p.muted ? ' on' : ''}" data-act="mute" title="ปิด/เปิดเสียงคนนี้">${p.muted ? '🔇' : '🔊'}</button>
            <span class="vm-name" style="color:${color};">${escHtmlV(name)} ${talking}</span>
            <input class="vm-vol" type="range" min="0" max="200" step="5" value="${Math.round(p.volume * 100)}"${p.muted ? ' disabled' : ''}>
            <span class="vm-val">${Math.round(p.volume * 100)}%</span>
        </div>`;
    }).join('');
}
window.renderVoiceMixer = renderVoiceMixer;

// ชื่อผู้เล่นมาจากคนอื่น ใช้ delegation แทน onclick ในสตริง
$('voice-mixer-list')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-act="mute"]');
    const row = e.target.closest('.vm-row');
    if (!btn || !row) return;
    const p = prefsForPeer(row.dataset.id);
    p.muted = !p.muted;
    savePlayerAudioPrefs();
    applyPeerVolumes();
    renderVoiceMixer();
});
$('voice-mixer-list')?.addEventListener('input', e => {
    if (!e.target.classList.contains('vm-vol')) return;
    const row = e.target.closest('.vm-row');
    const p = prefsForPeer(row.dataset.id);
    p.volume = Number(e.target.value) / 100;   // เกิน 100% ได้ ไว้ดันเสียงคนที่ไมค์เบามาก
    row.querySelector('.vm-val').textContent = e.target.value + '%';
    savePlayerAudioPrefs();
    applyPeerVolumes();
});
window.toggleVoiceMixer = function (show) {
    const el = $('voice-mixer');
    if (!el) return;
    const open = show === undefined ? el.style.display === 'none' : show;
    el.style.display = open ? 'block' : 'none';
    if (open) renderVoiceMixer();
};
window.toggleSpatialVoice = function () {
    spatialPrefs.enabled = !spatialPrefs.enabled;
    localStorage.setItem('aec_spatial_voice', spatialPrefs.enabled ? 'on' : 'off');
    $('vm-spatial-btn')?.classList.toggle('on', spatialPrefs.enabled);
    // สลับโหมดต้องต่อกราฟใหม่ทั้งหมด — รื้อสายเสียงแล้วให้ตัวเฝ้าซ่อมสร้างใหม่ให้
    Object.keys(voicePeers).forEach(closeVoicePeer);
    mpAppendChat({
        name: '🎧 ระบบ', color: '#22d3ee',
        text: spatialPrefs.enabled
            ? 'เปิดเสียงตามตำแหน่ง — เดินเข้าใกล้ใครจะได้ยินคนนั้นดังขึ้น และรู้ว่าเสียงมาจากทางไหน'
            : 'ปิดเสียงตามตำแหน่ง — ได้ยินทุกคนดังเท่ากันหมดไม่ว่าอยู่ไกลแค่ไหน'
    });
};

// ใช้หลังเปลี่ยนค่าใน mixer — ดันค่าใหม่เข้ากราฟที่ต่ออยู่ทันที
function applyPeerVolumes() {
    Object.keys(voicePeers).forEach(peerId => {
        const entry = voicePeers[peerId];
        const g = peerGainValue(peerId);
        if (entry.gain) entry.gain.gain.value = g;
        // สายที่ไม่ได้ผ่านกราฟ 3 มิติ (fallback) คุมที่ตัว element แทน
        else if (entry.audioEl) { entry.audioEl.volume = Math.min(1, g); entry.audioEl.muted = prefsForPeer(peerId).muted; }
    });
}

// ---------- autoplay unlock: เบราว์เซอร์บล็อกการเล่นเสียงจนกว่าผู้ใช้จะแตะหน้าจอ ----------
// ฝั่ง "ผู้ฟัง" ที่ยังไม่เคยคลิก/กดคีย์ในหน้านี้จะเล่นเสียงเพื่อนไม่ได้ — เก็บ audio ที่
// ถูกบล็อกไว้ แล้วปลดล็อกทั้งหมดทันทีที่มี gesture แรก
const blockedAudioEls = new Set();
let audioUnlockArmed = false;
// ตัวปลดล็อกต้อง "ติดค้างไว้ตลอด" ไม่ใช่ once
// เดิมใช้ { once: true } คู่กับ audioUnlockArmed ที่ไม่เคยรีเซ็ต — พอปลดล็อกไปแล้วครั้งแรก
// เสียงของคนที่เปิดไมค์ "ทีหลัง" ถ้าโดนบล็อกจะค้างอยู่ใน blockedAudioEls ตลอดกาล
// เพราะไม่มีใครมาสั่ง play ให้อีกแล้ว = ได้ยินคนแรกคนเดียว ไม่ได้ยินคนถัดๆ ไป
function unlockBlockedAudio() {
    blockedAudioEls.forEach(a => {
        a.play().then(() => blockedAudioEls.delete(a)).catch(() => { /* ยังไม่ได้ ไว้รอบหน้า */ });
    });
}
function armAudioUnlock() {
    if (audioUnlockArmed) return;
    audioUnlockArmed = true;
    ['pointerdown', 'keydown', 'touchstart'].forEach(ev =>
        window.addEventListener(ev, unlockBlockedAudio, { capture: true }));
}
function tryPlayRemoteAudio(el) {
    el.play().then(() => blockedAudioEls.delete(el)).catch(() => {
        blockedAudioEls.add(el);
        armAudioUnlock();
        mpAppendChat({ name: '🔊 ระบบ', color: '#f59e0b', text: 'มีเสียงพูดเข้ามา — คลิกที่หน้าจอหนึ่งครั้งเพื่อเปิดเสียง' });
        // ผู้ใช้อาจคลิกไปแล้วก่อนหน้านี้ (มี sticky activation อยู่) ลองซ้ำอีกรอบสั้นๆ
        setTimeout(() => { if (blockedAudioEls.has(el)) el.play().then(() => blockedAudioEls.delete(el)).catch(() => {}); }, 400);
    });
}

function getVoicePeer(peerId) {
    if (voicePeers[peerId]) return voicePeers[peerId];
    const pc = new RTCPeerConnection(VOICE_RTC_CONFIG);
    // กติกา "perfect negotiation": ฝ่าย polite ยอมถอยเมื่อ offer ชนกันกลางอากาศ
    const entry = {
        // perfect negotiation ต้องมีฝ่าย polite "ฝ่ายเดียว" เท่านั้น ถ้าคำนวณจาก id ที่ยังไม่มีค่า
        // (voice_signal มาถึงก่อน self_init) จะกลายเป็น polite ทั้งคู่หรือไม่ polite ทั้งคู่ = ต่อไม่ติดถาวร
        pc, polite: String(mpMyId || (mpSocket && mpSocket.id) || '') > String(peerId), makingOffer: false,
        stuckSince: 0, rebuilds: 0,
        audioEl: null, pendingCandidates: [],
        queue: Promise.resolve(), // คิวประมวลผลสัญญาณของคู่นี้ — กันสัญญาณทับกันกลาง await
        negotiated: false, announced: false
    };
    voicePeers[peerId] = entry;

    pc.onnegotiationneeded = async () => {
        try {
            entry.makingOffer = true;
            await pc.setLocalDescription();
            mpSocket.emit('voice_signal', { to: peerId, data: { description: pc.localDescription } });
        } catch (err) { console.error('[VOICE] negotiate:', err); }
        finally { entry.makingOffer = false; }
    };
    pc.onicecandidate = e => { if (e.candidate) mpSocket.emit('voice_signal', { to: peerId, data: { candidate: e.candidate } }); };
    pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        console.log(`[VOICE] ${peerId} ice:`, state);
        const who = mpPlayerNames[peerId] || 'ผู้เล่น';
        // ยืนยันตอนต่อติดด้วย ไม่ใช่บอกเฉพาะตอนพัง — ผู้ใช้จะได้แยกออกว่าปัญหาอยู่ที่
        // "สายเสียงต่อไม่ติด" หรือ "ต่อติดแล้วแต่ไมค์ไม่มีเสียงเข้า"
        if ((state === 'connected' || state === 'completed') && !entry.announced) {
            entry.announced = true;
            mpAppendChat({ name: '🎙️ ระบบ', color: '#22c55e', text: `เชื่อมต่อสายเสียงกับ ${who} แล้ว` });
        }
        if (state === 'failed') {
            // เครือข่ายบางคู่ (NAT เข้มทั้งสองฝั่ง) ต่อ P2P ไม่ได้เพราะมีแค่ STUN — แจ้งให้รู้ตรงๆ
            entry.announced = false;
            mpAppendChat({ name: '🎙️ ระบบ', color: '#ef4444', text: `เชื่อมต่อเสียงกับ ${who} ไม่สำเร็จ (เครือข่ายปิดกั้นการเชื่อมต่อตรง)` });
            try { pc.restartIce(); } catch (err) { /* เบราว์เซอร์เก่าไม่มี restartIce */ }
        }
    };
    pc.ontrack = e => {
        if (!entry.audioEl) {
            entry.audioEl = document.createElement('audio');
            entry.audioEl.autoplay = true;
            entry.audioEl.playsInline = true; // iOS ไม่งั้นจะพยายามเปิดเป็น player เต็มจอ
            entry.audioEl.style.display = 'none';
            document.body.appendChild(entry.audioEl);
            // บางครั้ง srcObject ถูกตั้งก่อนที่ stream จะพร้อมเล่นจริง — ลองเล่นซ้ำตอนพร้อม
            entry.audioEl.addEventListener('canplay', () => tryPlayRemoteAudio(entry.audioEl));
        }
        // ใช้ stream ของ track ที่เพิ่งได้มา (บาง browser ส่ง e.streams มาว่าง)
        const stream = e.streams[0] || new MediaStream([e.track]);
        entry.audioEl.srcObject = stream;

        // ต่อเข้ากราฟเสียง 3 มิติ ถ้าทำได้ — element ยังต้องเล่นอยู่ (Chrome ต้องการ)
        // แต่ต้อง mute ทิ้ง ไม่งั้นจะได้ยินซ้อนกัน 2 ทาง ทั้งแบบมีทิศทางและแบบแบนๆ
        const spatial = attachSpatialAudio(entry, peerId, stream);
        entry.audioEl.muted = spatial;
        entry.audioEl.volume = spatial ? 0 : Math.min(1, peerGainValue(peerId));
        if (!spatial) entry.audioEl.muted = prefsForPeer(peerId).muted;
        tryPlayRemoteAudio(entry.audioEl); // autoplay อาจถูกบล็อก — จัดการ unlock ให้
        renderVoiceMixer();
    };
    if (micStream) micStream.getTracks().forEach(t => pc.addTrack(t, micStream));
    return entry;
}

function connectVoiceTo(peerId) {
    const entry = getVoicePeer(peerId);
    if (micStream) {
        if (entry.pc.getSenders().every(s => !s.track)) {
            micStream.getTracks().forEach(t => entry.pc.addTrack(t, micStream));
        }
    } else if (!entry.pc.getTransceivers().length) {
        // ไม่มีไมค์ของตัวเองแต่ยังอยากได้ยินคนอื่น — ต้องเปิดช่อง "รับอย่างเดียว" ไว้
        // ไม่งั้น pc จะไม่มี track เลย onnegotiationneeded ไม่ทำงาน แล้วสายนี้ก็ไม่เกิดขึ้นจริง
        // (เดิมฝั่งที่ปิดไมค์จึงได้ยินคนอื่นก็ต่อเมื่ออีกฝ่ายยิง offer มาให้เท่านั้น)
        entry.pc.addTransceiver('audio', { direction: 'recvonly' });
    }
    return entry;
}

function closeVoicePeer(peerId) {
    const p = voicePeers[peerId];
    if (!p) return;
    try { p.pc.close(); } catch (err) { /* ปิดซ้ำได้ ไม่เป็นไร */ }
    detachSpatialAudio(p);
    if (p.audioEl) { blockedAudioEls.delete(p.audioEl); p.audioEl.remove(); }
    delete voicePeers[peerId];
    updateVoiceIndicator();
    renderVoiceMixer();
}

// ---------- ตัวเฝ้าซ่อมสายเสียง ----------
// WebRTC ต่อไม่ติดเป็นเรื่องปกติ (ICE ล้ม, สัญญาณหาย, เน็ตสะดุด) เดิมพอสายไหนตาย
// ก็ตายถาวรจนกว่าจะรีเฟรชหน้า ซึ่งตรงกับอาการ "รีเข้าแล้วได้ยินอีกคน"
// ตัวนี้ไล่ตรวจทุก 4 วิ แล้วรื้อสายที่ตายทิ้งสร้างใหม่ให้เอง
const VOICE_REPAIR_MS = 4000;
// สายที่ต่อไม่สำเร็จภายในเวลานี้ถือว่าค้าง ต้องรื้อสร้างใหม่
// (connectionState ค้างที่ 'new'/'connecting' ได้ตลอดกาลเมื่อ offer หรือ answer หายกลางทาง
//  มันจะไม่กลายเป็น 'failed' ให้จับ ตัวซ่อมเดิมจึงมองข้ามไปเลย = ไม่ได้ยินคนนั้นจนกว่าจะรีเฟรช)
const VOICE_STUCK_MS = 12000;
const VOICE_MAX_REBUILDS = 3;   // รื้อสร้างซ้ำไม่จำกัดไม่ช่วยอะไร ถ้าเครือข่ายปิดกั้นจริงต้องใช้ TURN
function repairVoiceLinks() {
    if (!mpSocket || !mpSocket.connected) return;
    Object.keys(remoteAvatars).forEach(peerId => {
        const entry = voicePeers[peerId];
        // ต้องมีสายเมื่อฝั่งใดฝั่งหนึ่งเปิดไมค์ — ถ้าเรายังไม่มีสายเลย ให้สร้าง
        const needed = micOn || remoteMicOn[peerId];
        if (!needed) return;
        if (!entry) { connectVoiceTo(peerId); return; }

        const st = entry.pc.connectionState;
        const rebuild = why => {
            if (entry.rebuilds >= VOICE_MAX_REBUILDS) {
                if (!entry.gaveUp) {
                    entry.gaveUp = true;
                    const who = mpPlayerNames[peerId] || 'ผู้เล่น';
                    mpAppendChat({ name: '🎙️ ระบบ', color: '#ef4444', text: `ต่อสายเสียงกับ ${who} ไม่สำเร็จหลังลอง ${VOICE_MAX_REBUILDS} ครั้ง — เครือข่ายฝั่งใดฝั่งหนึ่งปิดกั้นการต่อตรง ต้องใช้ TURN server ถึงจะคุยกันได้` });
                }
                return;
            }
            const n = entry.rebuilds + 1;
            console.warn(`[VOICE] สายกับ ${peerId} ${why} — สร้างใหม่ (ครั้งที่ ${n})`);
            closeVoicePeer(peerId);
            connectVoiceTo(peerId).rebuilds = n;
        };
        if (st === 'failed' || st === 'closed') { rebuild(`ตาย (${st})`); return; }
        if (st === 'connected') { entry.stuckSince = 0; entry.rebuilds = 0; entry.gaveUp = false; }
        else {
            // 'new' / 'connecting' / 'disconnected' — ยังไม่ถึงกับพัง แต่ถ้าค้างนานเกินไปก็คือไม่ได้ยินอยู่ดี
            if (!entry.stuckSince) entry.stuckSince = Date.now();
            else if (Date.now() - entry.stuckSince > VOICE_STUCK_MS) { rebuild(`ค้างที่ '${st}' เกิน ${VOICE_STUCK_MS / 1000} วิ`); return; }
        }
        // ต่อติดแล้วแต่เสียงไม่เล่น (โดน autoplay บล็อก) — ลองสั่งเล่นซ้ำ
        if (entry.audioEl && entry.audioEl.paused && entry.audioEl.srcObject) tryPlayRemoteAudio(entry.audioEl);
    });
    // คนที่ออกจากโลกไปแล้วแต่สายยังค้าง — เก็บกวาดทิ้ง
    Object.keys(voicePeers).forEach(id => { if (!remoteAvatars[id]) closeVoicePeer(id); });
}
// โหมด viewer ไม่มีตัวละคร/ไม่มีเสียง ไม่ต้องเสียรอบ timer เปล่าๆ
if (!VIEWER_MODE) setInterval(repairVoiceLinks, VOICE_REPAIR_MS);

// สัญญาณของ "แต่ละคู่" ต้องประมวลผลทีละอันเรียงกันเสมอ
// เดิม handler เป็น async แล้วผูกกับ socket ตรงๆ พอสัญญาณมาถี่ๆ (โดยเฉพาะตอนหลายคน
// เปิดไมค์พร้อมกัน) มันจะเข้ามาทับกันกลาง await แล้ว setRemoteDescription เจอ state
// ที่ยังไม่เสร็จ -> โยน InvalidStateError ทิ้งไปเงียบๆ สายนั้นก็ตายไปเลย
// ผลคือ "ได้ยินบางคน ไม่ได้ยินบางคน" และสลับคนไปมาทุกครั้งที่รีเข้าใหม่
function handleVoiceSignal(payload) {
    if (!payload || !payload.from) return;
    const entry = getVoicePeer(payload.from);
    entry.queue = entry.queue
        .then(() => processVoiceSignal(entry, payload))
        .catch(err => console.error('[VOICE] signal:', err));
}

async function processVoiceSignal(entry, payload) {
    const pc = entry.pc;
    if (pc.signalingState === 'closed') return;
    const data = payload.data || {};

    if (data.description) {
        const offer = data.description.type === 'offer';
        const collision = offer && (entry.makingOffer || pc.signalingState !== 'stable');
        // ทั้งสองฝั่งยิง offer ชนกัน (glare): ฝ่ายไม่ polite เมิน แล้วรับ answer ของอีกฝ่ายแทน
        // ฝ่าย polite ต้องถอย local offer ของตัวเองก่อน ไม่งั้น setRemoteDescription จะ error
        if (collision && !entry.polite) return;
        if (collision) await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});

        await pc.setRemoteDescription(data.description);
        entry.negotiated = true;
        // ICE candidates ที่มาถึง "ก่อน" remote description ถูกพักไว้ — เติมเข้าตอนนี้
        // (เดิมโยนทิ้งเงียบๆ ทำให้บางคู่เชื่อมเสียงไม่ติดเลย)
        while (entry.pendingCandidates.length) {
            await pc.addIceCandidate(entry.pendingCandidates.shift()).catch(() => {});
        }
        if (offer) {
            await pc.setLocalDescription();
            mpSocket.emit('voice_signal', { to: payload.from, data: { description: pc.localDescription } });
        }
    } else if (data.candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(data.candidate).catch(() => {});
        else entry.pendingCandidates.push(data.candidate);
    }
}

// ---------- วินิจฉัยว่าทำไมเปิดไมค์ไม่ได้ ----------
// เดิมข้อความเดียวคือ "เบราว์เซอร์ไม่ได้รับอนุญาต" ซึ่งผิดในเกือบทุกกรณี
// ผู้ใช้จึงแก้เองไม่ถูกสักที — ต้องบอกสาเหตุจริงและวิธีแก้ให้ตรง
function describeMicError(err) {
    const name = err && err.name;
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        // อาจเป็นทั้ง "กดปฏิเสธ" และ "เคยบล็อกไว้ถาวร" — บอกทางแก้ทั้งสองแบบ
        return 'เบราว์เซอร์บล็อกไมโครโฟนอยู่ — กดรูปกุญแจ/ไอคอนหน้า URL แล้วเปลี่ยนสิทธิ์ "ไมโครโฟน" เป็นอนุญาต จากนั้นรีเฟรชหน้า';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return 'ไม่พบไมโครโฟนในเครื่องนี้ — เสียบไมค์/หูฟังที่มีไมค์แล้วลองใหม่';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
        return 'ไมโครโฟนถูกโปรแกรมอื่นใช้อยู่ (เช่น Zoom / Teams / Discord) — ปิดโปรแกรมนั้นก่อนแล้วลองใหม่';
    }
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
        return 'ไมโครโฟนที่เลือกไว้ในหน้า Settings ไม่มีอยู่แล้ว — เข้าไปเลือกใหม่ที่ Settings → เสียง';
    }
    if (name === 'SecurityError') {
        return 'หน้านี้ถูกนโยบายความปลอดภัยปิดกั้นการใช้ไมโครโฟน';
    }
    return `เปิดไมค์ไม่สำเร็จ (${name || 'ไม่ทราบสาเหตุ'}) — ${(err && err.message) || ''}`;
}

// deviceId ของไมค์ที่ micStream กำลังใช้อยู่จริง — ใช้เทียบว่าผู้ใช้เปลี่ยนตัวเลือกไปหรือยัง
let micDeviceInUse = '';

// ขอ stream ตามอุปกรณ์ที่ผู้ใช้เลือกไว้ (ถอยไปตัวเริ่มต้นถ้าตัวที่เลือกใช้ไม่ได้)
async function acquireMicStream() {
    // ต้องเป็น secure context เท่านั้น ไม่งั้น navigator.mediaDevices เป็น undefined
    // แล้วจะพังเป็น TypeError ซึ่งอ่านไม่ออกว่าเกิดอะไรขึ้น
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const why = window.isSecureContext
            ? 'เบราว์เซอร์นี้ไม่รองรับการใช้ไมโครโฟน'
            : 'ต้องเปิดผ่าน https:// เท่านั้น เบราว์เซอร์ไม่ยอมให้ใช้ไมโครโฟนบนหน้าที่ไม่ปลอดภัย';
        throw Object.assign(new Error(why), { name: 'UnsupportedError', _friendly: why });
    }
    const wanted = window.AecWorldPrefs ? AecWorldPrefs.getMicDeviceId() : '';
    const base = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: wanted ? { ...base, deviceId: { exact: wanted } } : base
        });
        micDeviceInUse = wanted;
        return stream;
    } catch (errDevice) {
        // ไมค์ตัวที่เลือกไว้ถูกถอดออก/ใช้ไม่ได้ -> ถอยไปใช้ตัวเริ่มต้น ดีกว่าเปิดไมค์ไม่ได้เลย
        if (!wanted) throw errDevice;
        console.warn('[VOICE] ไมค์ที่เลือกไว้ใช้ไม่ได้ ใช้ตัวเริ่มต้นแทน:', errDevice);
        const stream = await navigator.mediaDevices.getUserMedia({ audio: base });
        micDeviceInUse = '';
        mpAppendChat({ name: '🎙️ ระบบ', color: '#f59e0b', text: 'ไมโครโฟนที่เลือกไว้ใช้ไม่ได้ — เปลี่ยนไปใช้ตัวเริ่มต้นให้แล้ว' });
        return stream;
    }
}

// track ของไมค์ "ตาย" ได้ทั้งที่ตัวแปร micStream ยังไม่เป็น null เช่น ถอดหูฟัง,
// Windows ยึดอุปกรณ์ไปให้โปรแกรมอื่น, หรือเครื่อง sleep แล้วตื่น
// เดิมเราสั่ง t.enabled = true ทับ track ที่ตายแล้ว -> ปุ่มเขียว ระบบขึ้นว่า "ไมค์เปิดแล้ว"
// แต่ไม่มีเสียงออกไปหาใครเลย = อาการ "บางทีก็ไม่ติด"
function micStreamIsDead(stream) {
    if (!stream) return true;
    const tracks = stream.getAudioTracks();
    return tracks.length === 0 || tracks.every(t => t.readyState !== 'live');
}
// ทิ้ง stream เดิมให้สะอาด (คืนอุปกรณ์ให้ระบบ) ก่อนขอตัวใหม่
function dropMicStream() {
    if (!micStream) return;
    try { micStream.getTracks().forEach(t => { t.onended = null; t.stop(); }); }
    catch (err) { console.warn('[VOICE] ปิด stream เดิมไม่สำเร็จ:', err); }
    micStream = null;
    micDeviceInUse = '';
}
// อุปกรณ์หลุด "ระหว่างเปิดไมค์อยู่" ต้องรู้ทันที ไม่ใช่ปล่อยให้พูดต่อโดยไม่มีใครได้ยิน
function watchMicTrack(stream) {
    if (!stream) return;
    stream.getAudioTracks().forEach(t => {
        t.onended = () => {
            if (!micOn) return;
            console.warn('[VOICE] track ไมค์จบเอง (อุปกรณ์หลุด/ถูกยึด)');
            micOn = false;
            stopMicMeter();
            dropMicStream();
            updateMicHudButton();
            updateVoiceIndicator();
            if (mpSocket && mpSocket.connected) mpSocket.emit('voice_state', { micOn: false });
            mpAppendChat({ name: '🎙️ ระบบ', color: '#ef4444', text: 'ไมโครโฟนหลุดจากระบบ (ถูกถอด หรือโปรแกรมอื่นยึดไป) — ปิดไมค์ให้แล้ว กด V เพื่อเปิดใหม่' });
        };
    });
}

// ---------- มาตรวัดระดับเสียงไมค์ ----------
// สำคัญกว่าที่คิด: ถ้าไม่มีตัวนี้ ผู้ใช้แยกไม่ออกเลยว่า "ไมค์ไม่ทำงาน" หรือ
// "ไมค์ทำงานแต่ปลายทางไม่ได้ยิน" ซึ่งเป็นคนละปัญหาและแก้คนละทาง
let micMeterCtx = null, micMeterAnalyser = null, micMeterRaf = 0;
let micMeterPeakSeen = 0;   // พีคสูงสุดที่วัดได้ตั้งแต่เปิดไมค์รอบนี้ (ให้ตัวเฝ้าเงียบใช้)
function startMicMeter(stream) {
    stopMicMeter();
    micMeterPeakSeen = 0;
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        micMeterCtx = new Ctx();
        // context ที่ยังหลับอยู่จะอ่านได้ 0 ตลอด ผู้ใช้จะนึกว่าไมค์พังทั้งที่ไม่พัง
        micMeterCtx.resume?.().catch(err => console.warn('[VOICE] ปลุก AudioContext ไม่สำเร็จ:', err));
        const src = micMeterCtx.createMediaStreamSource(stream);
        micMeterAnalyser = micMeterCtx.createAnalyser();
        micMeterAnalyser.fftSize = 512;
        src.connect(micMeterAnalyser); // ไม่ต่อไป destination — จะกลายเป็นเสียงสะท้อนกลับหูตัวเอง
        const buf = new Uint8Array(micMeterAnalyser.frequencyBinCount);
        const bar = $('hud-voice-level');
        const tick = () => {
            micMeterRaf = requestAnimationFrame(tick);
            micMeterAnalyser.getByteTimeDomainData(buf);
            let peak = 0;
            for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] - 128));
            if (peak > micMeterPeakSeen) micMeterPeakSeen = peak;
            const level = Math.min(1, (peak / 128) * 2.2); // ขยายหน่อยให้เห็นการขยับตอนพูดเบาๆ
            if (bar) bar.style.transform = `scaleX(${level.toFixed(3)})`;
        };
        tick();
    } catch (err) {
        console.warn('[VOICE] สร้างมาตรวัดระดับเสียงไม่สำเร็จ:', err);
    }
}
function stopMicMeter() {
    if (micMeterRaf) cancelAnimationFrame(micMeterRaf);
    micMeterRaf = 0;
    try { micMeterCtx?.close(); } catch (err) { /* ปิดซ้ำได้ ไม่เป็นไร */ }
    micMeterCtx = micMeterAnalyser = null;
    const bar = $('hud-voice-level');
    if (bar) bar.style.transform = 'scaleX(0)';
}

// กันกดซ้ำระหว่างรอหน้าต่างขออนุญาตไมค์ (ค้างเป็นวินาที ผู้ใช้กด V หรือคลิกปุ่มซ้ำได้ง่ายมาก)
// เดิมสองครั้งวิ่งซ้อนกัน เปิด stream สองตัว ตัวหนึ่งค้างไม่ถูกปิด แล้วสถานะปุ่มหลุดจากสถานะจริง
let micBusy = false;
let micSilenceTimer = 0;
async function toggleMic() {
    if (micBusy) return;
    micBusy = true;
    try { await toggleMicInner(); }
    finally { micBusy = false; }
}
async function toggleMicInner() {
    if (VIEWER_MODE) return;
    if (!voicePrefs.voiceEnabled) {
        mpAppendChat({ name: '🎙️ ระบบ', color: '#f59e0b', text: 'ระบบเสียงถูกปิดไว้ — เปิดได้ที่ Settings → Chat & Voice' });
        return;
    }
    if (!mpSocket || !mpSocket.connected) {
        mpAppendChat({ name: '🎙️ ระบบ', color: '#ef4444', text: 'ยังไม่ได้เชื่อมต่อเซิร์ฟเวอร์' });
        return;
    }
    if (!micOn) {
        try {
            // เดิม stream ถูก cache ไว้ตลอด ทำให้เลือกไมค์ตัวใหม่ที่หน้า Settings แล้ว
            // ไม่มีผลจนกว่าจะรีเฟรชหน้า — ตอนนี้ถ้าตัวเลือกเปลี่ยน จะขอ stream ใหม่ให้
            const wanted = window.AecWorldPrefs ? AecWorldPrefs.getMicDeviceId() : '';
            if (micStream && wanted !== micDeviceInUse) dropMicStream();
            // stream ที่ cache ไว้อาจตายไปแล้วตั้งแต่ตอนปิดไมค์ ต้องเช็คก่อนเสมอ
            if (micStreamIsDead(micStream)) {
                if (micStream) console.warn('[VOICE] stream เดิมตายแล้ว — ขอไมค์ใหม่');
                dropMicStream();
            }
            const isNewStream = !micStream;
            if (isNewStream) micStream = await acquireMicStream();
            watchMicTrack(micStream);

            if (isNewStream) {
                // peer ที่มีอยู่แล้ว: ถ้ายังไม่เคยมี track ของเราให้ addTrack (จะ negotiate ใหม่เอง)
                // ถ้ามีอยู่แล้ว (กรณีเปลี่ยนไมค์กลางคัน) ใช้ replaceTrack — ไม่ต้อง negotiate ซ้ำ
                const newTrack = micStream.getAudioTracks()[0];
                Object.values(voicePeers).forEach(p => {
                    const sender = p.pc.getSenders().find(s => s.track && s.track.kind === 'audio');
                    if (sender) sender.replaceTrack(newTrack).catch(err => console.warn('[VOICE] replaceTrack:', err));
                    else micStream.getTracks().forEach(t => p.pc.addTrack(t, micStream));
                });
            }
            micStream.getAudioTracks().forEach(t => { t.enabled = true; });
            micOn = true;
            startMicMeter(micStream);
            Object.keys(remoteAvatars).forEach(id => connectVoiceTo(id)); // ต่อ P2P หาทุกคนที่ออนไลน์
        } catch (err) {
            console.error('[VOICE] getUserMedia:', err);
            mpAppendChat({ name: '🎙️ ระบบ', color: '#ef4444', text: err._friendly || describeMicError(err) });
            return;
        }
    } else {
        if (micStream) micStream.getAudioTracks().forEach(t => { t.enabled = false; });
        micOn = false;
        stopMicMeter();
    }
    mpSocket.emit('voice_state', { micOn });
    updateMicHudButton();
    updateVoiceIndicator();

    if (!micOn) {
        clearTimeout(micSilenceTimer);
        mpAppendChat({ name: '🎙️ ระบบ', color: '#9aa7b8', text: 'ปิดไมค์แล้ว' });
        return;
    }
    // "เปิดติดแต่ไม่มีเสียงเข้า" เป็นคนละปัญหากับ "เปิดไม่ติด" และแก้คนละทาง
    // ถ้าไม่บอก ผู้ใช้จะเหมารวมว่าไมค์พังแล้วแก้ผิดจุด
    clearTimeout(micSilenceTimer);
    micSilenceTimer = setTimeout(() => {
        if (!micOn || micMeterPeakSeen > 2) return;
        mpAppendChat({ name: '🎙️ ระบบ', color: '#f59e0b', text: 'ไมค์เปิดอยู่แต่ยังไม่มีเสียงเข้ามาเลย — เช็คว่าปุ่ม mute ที่ตัวไมค์ปิดอยู่ หรือระดับอินพุตใน Windows เป็น 0 (Settings → System → Sound → Input)' });
    }, 5000);
    // เดิมบอกว่า "ผู้เล่นทุกคนได้ยินคุณ" เสมอ ทั้งที่อาจไม่มีใครอยู่ในโลกเลย
    // ผู้ใช้จึงเข้าใจว่าไมค์พัง ทั้งที่จริงๆ แค่ไม่มีคนฟัง
    const listeners = Object.keys(remoteAvatars).length;
    const track = micStream.getAudioTracks()[0];
    mpAppendChat({
        name: '🎙️ ระบบ', color: '#22c55e',
        text: listeners
            ? `ไมค์เปิดแล้ว (${track?.label || 'ไมโครโฟน'}) — มีผู้เล่นอีก ${listeners} คนในโลกที่จะได้ยินคุณ (กด V เพื่อปิด)`
            : `ไมค์เปิดแล้ว (${track?.label || 'ไมโครโฟน'}) — ตอนนี้ยังไม่มีผู้เล่นคนอื่นอยู่ในโลก จึงยังไม่มีใครได้ยิน แถบสีเขียวบนปุ่มไมค์คือระดับเสียงที่ระบบรับได้จริง ลองพูดดูว่าขยับไหม`
    });
}
window.toggleMic = toggleMic;

function updateMicHudButton() {
    const btn = $('hud-voice');
    if (btn) btn.classList.toggle('mic-on', micOn);
    const label = $('hud-voice-label');
    if (label) label.innerText = micOn ? 'ไมค์: เปิด' : 'ไมค์';
}

function updateVoiceIndicator() {
    const el = $('chat-voice-indicator');
    if (!el) return;
    const count = Object.values(remoteMicOn).filter(Boolean).length + (micOn ? 1 : 0);
    el.innerText = count > 0 ? `🎙️ ${count}` : '';
}

// ============================================================
// 11.7 LIVE PLANT DATA STRIP — ตัวเลขโรงงานเรียลไทม์ใต้จอ 3D
// ใช้ feed 'plant_update' เดียวกับหน้า Metaverse/Analytics — ทุกจอเห็นเลขเดียวกัน
// ============================================================
// ---------- เก็บ/ดึงแผงข้าง — เคลียร์จอ 3D ให้โล่งเมื่อไม่ต้องใช้เครื่องมือ ----------
function toggleSideCol(side) {
    const col = $(side === 'left' ? 'left-col' : 'right-col');
    const btn = $(side === 'left' ? 'toggle-left-col' : 'toggle-right-col');
    if (!col) return;
    const wasHidden = col.style.display === 'none';
    col.style.display = wasHidden ? '' : 'none';
    if (btn) {
        // ลูกศรชี้ทิศที่แผงจะ "เคลื่อนไป" เมื่อกด: ซ้ายเปิดอยู่ = ◂ (เก็บออกซ้าย)
        btn.innerText = side === 'left' ? (wasHidden ? '◂' : '▸') : (wasHidden ? '▸' : '◂');
    }
    localStorage.setItem('aec_col_' + side, wasHidden ? 'show' : 'hide');
    // คอลัมน์เปลี่ยนขนาด -> ต้องคำนวณ canvas/กล้องใหม่ (handler เดิมฟัง resize อยู่แล้ว)
    window.dispatchEvent(new Event('resize'));
}
window.toggleSideCol = toggleSideCol;
['left', 'right'].forEach(s => { if (localStorage.getItem('aec_col_' + s) === 'hide') toggleSideCol(s); });

// ---------- โหมดเต็มจอ ----------
function toggleFullscreen() {
    if (document.fullscreenElement) {
        document.exitFullscreen();
    } else {
        document.documentElement.requestFullscreen().catch(() => {
            mpAppendChat({ name: 'ระบบ', color: '#ef4444', text: 'เบราว์เซอร์ไม่อนุญาตโหมดเต็มจอในหน้านี้' });
        });
    }
}
window.toggleFullscreen = toggleFullscreen;

// ย่อ/ขยายแถบข้อมูล — จำสถานะไว้ข้ามเซสชัน (ค่าเริ่มต้น: ย่อ ไม่บังฉาก)
function toggleDock() {
    const dock = $('plant-dock');
    if (!dock) return;
    dock.classList.toggle('collapsed');
    const arrow = $('dock-toggle-arrow');
    if (arrow) arrow.innerText = dock.classList.contains('collapsed') ? '▴' : '▾';
    localStorage.setItem('aec_dock_expanded', dock.classList.contains('collapsed') ? 'no' : 'yes');
}
window.toggleDock = toggleDock;
if (localStorage.getItem('aec_dock_expanded') === 'yes') toggleDock();

const prevPlantVals = {};
function updatePlantStrip(data) {
    if (!data || !data.plant) return;
    const setVal = (id, val, unit, prevKey) => {
        const el = $(id); if (!el) return;
        el.innerText = val + unit;
        const deltaEl = $(id + '-delta');
        if (deltaEl) {
            const prev = prevPlantVals[prevKey];
            if (prev !== undefined && prev !== val) {
                const diff = val - prev;
                deltaEl.innerText = (diff >= 0 ? '▲' : '▼') + Math.abs(diff).toFixed(1);
                deltaEl.className = 'strip-delta ' + (diff >= 0 ? 'up' : 'down');
            }
            prevPlantVals[prevKey] = val;
        }
    };
    setVal('strip-ch4', data.plant.ch4Percent, ' %', 'ch4');
    setVal('strip-flow', data.plant.flowRate, ' m³/h', 'flow');
    setVal('strip-eff', data.plant.efficiency, ' %', 'eff');

    // Selected Equipment: TANK-01 (ค่าจริงจาก feed เดียวกับหน้า Metaverse เดิม)
    if (data.tank1) {
        const t = data.tank1;
        const set = (id, txt) => { const el = $(id); if (el) el.innerText = txt; };
        // ค่าที่ส่งมาเป็น mbar G ตามสเปกเซนเซอร์ PT01 อยู่แล้ว แต่เดิมติดป้ายว่า bar
        // ตัวเลขจึงถูกอ่านผิดไป 1,000 เท่า — ใช้หน่วยที่มากับข้อมูลเสมอ ไม่ฮาร์ดโค้ด
        set('dock-tank-pressure', t.pressure + ' ' + (t.pressureUnit || 'mbar G'));
        set('dock-tank-temp', t.temperature + ' °C');
        set('dock-tank-ph', String(t.ph));
        set('dock-tank-level', t.level.toLocaleString() + ' m³');
    }

    if (Array.isArray(data.alerts)) {
        if (window.AecHud) AecHud.setPlantAlerts(data.alerts); // GAME FEEL ข้อ 6: มาตรความเสี่ยง
        const critical = data.alerts.some(a => a.level === 'critical');
        const warning = data.alerts.some(a => a.level === 'warning');
        const level = critical ? 'crit' : warning ? 'warn' : 'ok';

        // สถานะ TANK-01 (ใช้เกณฑ์เดียวกับหน้า Metaverse เดิม)
        const tankBadge = $('dock-tank-badge');
        if (tankBadge) {
            tankBadge.innerText = critical ? 'Critical' : warning ? 'Warning' : 'Normal';
            tankBadge.className = 'dock-badge ' + level;
        }

        const activeCount = data.alerts.filter(a => a.level !== 'normal').length;
        const cnt = $('dock-alert-count');
        if (cnt) {
            cnt.innerText = activeCount > 0 ? activeCount : '✓';
            cnt.className = 'dock-badge ' + level;
        }
        const topEl = $('dock-alert-top');
        if (topEl) topEl.innerText = activeCount > 0 ? data.alerts[0].tag : 'All Systems Normal';
        const list = $('dock-alerts-list');
        if (list) {
            list.innerHTML = '';
            data.alerts.forEach(a => {
                const cls = a.level === 'critical' ? 'crit' : a.level === 'warning' ? 'warn' : 'ok';
                const label = a.level === 'critical' ? 'Critical' : a.level === 'warning' ? 'Warning' : 'Normal';
                const row = document.createElement('div');
                row.className = 'dock-alert-row ' + cls;
                const tag = document.createElement('span');
                tag.innerText = '⚠ ' + a.tag;
                const lv = document.createElement('span');
                lv.className = 'dock-badge ' + cls;
                lv.innerText = label;
                row.appendChild(tag); row.appendChild(lv);
                list.appendChild(row);
            });
        }
    }
}

applyChatVoicePrefs();

// ============================================================
// 12. SAVE / LOAD SCENE (.zip) — เก็บไฟล์โมเดลต้นฉบับตรงๆ ไม่ผ่านการ re-export
// ============================================================
function collectPartMetadata() {
    const workflowOverrides = {}, typeAssignmentsOut = {};
    if (factoryModel) {
        factoryModel.traverse(child => {
            if (!child.isMesh) return;
            const nameKey = child._original3DName || child.name;
            if (!nameKey) return;
            if (workflowDatabase[nameKey]) workflowOverrides[nameKey] = workflowDatabase[nameKey];
            const rawType = userDefinedTypes[nameKey] || userDefinedTypes[child.uuid];
            if (rawType) typeAssignmentsOut[nameKey] = rawType;
        });
    }
    return { workflowOverrides, typeAssignments: typeAssignmentsOut };
}

window.saveScene = async function () {
    const statusEl = $('scene-save-status');
    if (!currentModelRawBuffer || !currentModelRawFileName) { statusEl.innerText = '❌ ยังไม่มีไฟล์โมเดลต้นฉบับให้บันทึก'; return; }
    if (!factoryModel) { statusEl.innerText = '❌ ยังไม่มีโมเดลในฉาก'; return; }
    try {
        statusEl.innerText = '⏳ กำลังรวมไฟล์...';
        const { workflowOverrides, typeAssignments } = collectPartMetadata();
        const transform = {
            posX: factoryModel.position.x, posY: factoryModel.position.y, posZ: factoryModel.position.z,
            rotY: factoryModel.rotation.y, scale: factoryModel.scale.x / (initialFactoryScale || 1)
        };
        const metadata = { version: 4, savedAt: new Date().toISOString(), modelFileName: currentModelRawFileName, transform, workflowOverrides, typeAssignments };

        const zip = new JSZip();
        zip.file(currentModelRawFileName, currentModelRawBuffer);
        zip.file('data.json', JSON.stringify(metadata, null, 2));
        const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });

        const fname = `biogas_scene_${Date.now()}.zip`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = fname;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        statusEl.innerText = `✅ บันทึกแล้ว: ${fname} (${Object.keys(workflowOverrides).length} ชิ้นส่วน)`;
    } catch (err) {
        console.error(err);
        statusEl.innerText = `❌ บันทึกล้มเหลว: ${err.message}`;
    }
};

function applyPartMetadata(metadata) {
    Object.assign(workflowDatabase, metadata.workflowOverrides || {});
    Object.assign(userDefinedTypes, metadata.typeAssignments || {});
    if (factoryModel) {
        factoryModel.traverse(child => {
            if (!child.isMesh) return;
            const nameKey = child._original3DName || child.name;
            if (workflowDatabase[nameKey]) child.name = workflowDatabase[nameKey].name;
            const item = $(`mesh-item-${child.uuid}`);
            if (item) item.innerText = `${getIconForType(userDefinedTypes[nameKey] || nameKey)} ${child.name}`;
        });
    }
    buildProximityTags();
    buildPPEZones();
}

async function broadcastLoadedSceneToRoom(rawBuffer, fileName, metadata) {
    // แชร์ให้ทุกคนในห้องเสมอ (เดิมจำกัดเฉพาะ admin — ขัดกับการอัปโหลดโมเดลตรง
    // ที่เปิดให้ทุกคนอยู่แล้ว ทำให้คนอื่นมองไม่เห็นฉากที่โหลดจากไฟล์เซฟ)
    if (!mpSocket || !mpSocket.connected) return;
    try {
        const statusEl = $('scene-save-status');
        statusEl.innerText = '⏳ กำลังอัปโหลดโมเดลขึ้น Cloud เพื่อแชร์ให้ผู้เล่นอื่น...';
        const modelFile = new File([rawBuffer], fileName, { type: 'application/octet-stream' });
        const publicUrl = await uploadToSupabase(modelFile);
        mpSocket.emit('model_shared', { url: publicUrl, fileName });

        const overrides = metadata.workflowOverrides || {};
        Object.keys(overrides).forEach(nameKey => {
            const d = overrides[nameKey];
            mpSocket.emit('workflow_update', { key: nameKey, name: d.name, desc: d.desc, steps: d.steps, colorClass: d.colorClass || 'tag-blue', requiresPPE: !!d.requiresPPE, assignedTypeKey: (metadata.typeAssignments || {})[nameKey] || null });
        });
        statusEl.innerText = `✅ แชร์ฉากให้ผู้เล่นในห้องแล้ว (${Object.keys(overrides).length} ชิ้นส่วน)`;
    } catch (err) {
        console.error(err);
        $('scene-save-status').innerText = `⚠️ โหลดสำเร็จ แต่แชร์ให้ผู้เล่นอื่นไม่สำเร็จ: ${err.message}`;
    }
}

window.loadScene = async function (file) {
    const statusEl = $('scene-save-status');
    try {
        statusEl.innerText = '⏳ กำลังเปิดไฟล์เซฟ...';
        const zip = await JSZip.loadAsync(file);
        const jsonEntry = zip.file('data.json');
        if (!jsonEntry) throw new Error('ไฟล์เซฟไม่ถูกต้อง (ไม่พบ data.json)');
        const metadata = JSON.parse(await jsonEntry.async('string'));

        const modelEntry = zip.file(metadata.modelFileName);
        if (!modelEntry) throw new Error(`ไม่พบไฟล์โมเดล "${metadata.modelFileName}" ในไฟล์เซฟ`);
        const modelArrayBuffer = await modelEntry.async('arraybuffer');
        const blobUrl = URL.createObjectURL(new Blob([modelArrayBuffer]));

        currentModelRawBuffer = modelArrayBuffer;
        currentModelRawFileName = metadata.modelFileName;

        statusEl.innerText = '⏳ กำลังโหลดโมเดล...';
        loadModelFromBlobUrl(blobUrl, metadata.modelFileName, metadata.transform, () => {
            applyPartMetadata(metadata);
            const partCount = Object.keys(metadata.workflowOverrides || {}).length;
            statusEl.innerText = `✅ โหลดฉากสำเร็จ (${partCount} ชิ้นส่วน)`;
            mpAppendChat({ name: '💾 ระบบ', color: '#38bdf8', text: `โหลดฉากที่บันทึกไว้แล้ว — ${partCount} ชิ้นส่วน` });
            broadcastLoadedSceneToRoom(modelArrayBuffer, metadata.modelFileName, metadata);
            URL.revokeObjectURL(blobUrl);
        });
    } catch (err) {
        console.error(err);
        statusEl.innerText = `❌ โหลดไฟล์ไม่สำเร็จ: ${err.message}`;
    }
};
$('scene-load-input')?.addEventListener('change', function (e) { const f = e.target.files[0]; if (f) window.loadScene(f); });

// ============================================================
// 13. DELETE MODEL
// ============================================================
function clearFactoryModelFromScene() {
    disposeFactoryModel();
    originalMaterials.clear();
    factoryColliders = [];
    $('mesh-container').innerHTML = '';
    $('model-meta').innerHTML = '';
    $('details-panel').style.display = 'none';
    $('process-panel').style.display = 'none';
    $('factory-status').innerText = 'สถานะ: รอการอัปโหลดโมเดล...';
    $('btn-delete-model').style.display = 'none';
    selection.uuid = null; selection.key = 'default';
    buildProximityTags();
    buildPPEZones();
}
window.deleteCurrentModel = async function () {
    if (!factoryModel && !currentSceneModelUrl) { mpAppendChat({ name: 'ระบบ', color: '#ef4444', text: 'ยังไม่มีโมเดลในฉากให้ลบ' }); return; }
    if (!isAdmin) { mpAppendChat({ name: 'ระบบ', color: '#ef4444', text: 'เฉพาะ Admin เท่านั้นที่ลบโมเดลได้' }); return; }
    if (modelLocked) { mpAppendChat({ name: '🔒 ระบบ', color: '#f59e0b', text: 'โมเดลถูกล็อกอยู่ — ปลดล็อกก่อนจึงจะลบได้ (กันลบพลาด)' }); return; }
    const urlToDelete = currentSceneModelUrl;
    clearFactoryModelFromScene();
    currentSceneModelUrl = null; currentSceneModelName = null;
    currentModelRawBuffer = null; currentModelRawFileName = null;
    if (mpSocket && mpSocket.connected) mpSocket.emit('model_removed');
    mpAppendChat({ name: '🗑️ ระบบ', color: '#ef4444', text: 'ลบโมเดลออกจากฉากแล้ว' });
    if (urlToDelete) deleteFromSupabaseStorage(urlToDelete);
};
setInterval(() => {
    const btn = $('btn-delete-model');
    if (!btn) return;
    // ปุ่มลบโผล่เฉพาะ Admin ที่ปลดล็อกโมเดลแล้วเท่านั้น — ตอนล็อกอยู่ห้ามลบ
    const shouldShow = !!factoryModel && canManageModel() && !modelLocked;
    if ((btn.style.display !== 'none') !== shouldShow) btn.style.display = shouldShow ? 'block' : 'none';
}, 500);

// ============================================================
// 13.9 WORLD LOBBY — หน้าจอก่อนเข้าโลก (โลโก้ + ตั้งชื่อเล่น + ปุ่ม Start)
// ระหว่างอยู่หน้านี้กล้องจะวนรอบแผนที่ให้ดูก่อน แล้วค่อยส่งการควบคุมให้ผู้เล่น
// โหมด viewer (Digital Twin) ไม่มีตัวละคร จึงไม่ต้องมีล็อบบี้
// ============================================================
// โหมดตัวอย่าง (หน้า Login) ใช้การวนกล้องของล็อบบี้ตลอดไป แต่ไม่แสดงกล่องล็อบบี้
let lobbyActive = !VIEWER_MODE || PREVIEW_MODE;
let lobbyAngle = 0;

if (lobbyActive) controls.enabled = false; // กัน OrbitControls แย่งคุมกล้องระหว่างวนชมแผนที่
if (VIEWER_MODE) { const el = $('world-lobby'); if (el) el.style.display = 'none'; }

function lobbyOrbitTick() {
    lobbyAngle += 0.0018;
    const target = new THREE.Vector3(0, 2, 0);
    let radius = 26;
    if (factoryModel) {
        const box = new THREE.Box3().setFromObject(factoryModel);
        const size = box.getSize(new THREE.Vector3());
        box.getCenter(target);
        radius = Math.max(size.x, size.z) * 0.85 + 10;
    }
    camera.position.set(
        target.x + Math.cos(lobbyAngle) * radius,
        target.y + radius * 0.45,
        target.z + Math.sin(lobbyAngle) * radius
    );
    camera.lookAt(target);
    controls.target.copy(target);
}

function setLobbyStatus(text) { const el = $('lobby-status'); if (el) el.textContent = text; }

// ปิดหน้าเริ่มแล้วส่งกล้องคืนให้ผู้เล่น (ใช้ทั้งปุ่ม เริ่มสำรวจ และปุ่มเข้า VR)
function leaveLobby() {
    lobbyActive = false;
    controls.enabled = (viewMode === 'third'); // เคารพมุมกล้องที่เลือกไว้ ไม่ใช่เปิดลากกล้องเสมอ
    resetCameraToAvatar();

    const lobby = $('world-lobby');
    if (lobby) {
        lobby.classList.add('lobby-hidden');
        setTimeout(() => { if (!lobbyActive) lobby.style.display = 'none'; }, 600);   // กดออกเร็วกว่านี้ หน้าเริ่มต้องไม่หายตาม
    }
}

async function startWorld(opts) {
    // เปิดจากแว่น VR: ปุ่มเดียวกันนี้พาเข้า VR เลย (เข้าไม่ได้ vr-mode.js จะเรียกกลับมาแบบ flat)
    if (!(opts && opts.flat) && window.AecVR && window.AecVR.takesStart()) { window.AecVR.enter(); return; }
    const btn = $('lobby-start');
    if (btn) btn.disabled = true;
    const nick = ($('lobby-nickname')?.value || '').trim().slice(0, 20);

    if (nick) {
        // 1) เปลี่ยนชื่อในโลกทันทีผ่าน socket — ไม่ต้องรอ Supabase และไม่ต้องต่อใหม่
        if (mpSocket && mpSocket.connected) mpSocket.emit('set_nickname', nick);
        // 2) เก็บลงบัญชีไว้ให้ครั้งหน้าเข้ามาก็ยังเป็นชื่อนี้ (ล้มเหลวก็ไม่เป็นไร ชื่อในโลกเปลี่ยนไปแล้ว)
        try {
            if (typeof supabaseClient !== 'undefined') {
                await supabaseClient.auth.updateUser({ data: { display_name: nick } });
            }
        } catch (err) {
            console.warn('[LOBBY] จำชื่อเล่นไว้ในบัญชีไม่สำเร็จ:', err);
        }
    }

    leaveLobby();

    // เข้าเต็มจอ — ต้องขอในจังหวะที่ยังนับเป็นการกดของผู้ใช้อยู่ (เรียกจากตัวจัดการคลิกนี้)
    // ถ้าถูกปฏิเสธ (นโยบายเบราว์เซอร์/iframe ไม่อนุญาต) ก็ยังเดินชมได้ตามปกติ แค่ไม่เต็มจอ
    tourMode = true;
    tourWasFullscreen = false;
    try {
        await requestTourFullscreen();
        const locked = await lockEscapeKey();
        if (!locked) {
            mpAppendChat({ name: '🖥️ ระบบ', color: '#9aa7b8', text: 'เบราว์เซอร์นี้ล็อกปุ่ม Esc ไม่ได้ (รองรับเฉพาะ Chrome/Edge บนคอมพิวเตอร์) — ถ้ากด Esc ออกไป จะมีแถบถามให้เลือกว่าจะกลับมาดูต่อหรือไปทำแบบทดสอบ' });
        }
    }
    catch (err) {
        console.warn('[TOUR] เข้าเต็มจอไม่สำเร็จ:', err);
        mpAppendChat({ name: '🖥️ ระบบ', color: '#f59e0b', text: 'เบราว์เซอร์ไม่อนุญาตให้เข้าโหมดเต็มจอ — เดินชมได้ตามปกติ กด "จบการเยี่ยมชม" เพื่อไปทำแบบทดสอบ' });
    }
    setTourChrome();   // ไม่ได้เต็มจอก็ยังมีปุ่มออก (กลับหน้าเริ่ม)
}
// ============================================================
// โหมดเยี่ยมชมเต็มจอ — กด "เริ่มสำรวจ" แล้วเข้าเต็มจอ จบแล้วออกทางปุ่มซ้ายบน
// ซึ่งพาไปทำแบบทดสอบหลังเยี่ยมชม (post-test) ต่อทันที
//
// ⚠️ เบราว์เซอร์ทุกตัวห้ามหน้าเว็บบล็อก Esc / F11 ออกจากเต็มจอ (เป็นข้อกำหนดด้าน
// ความปลอดภัย เว็บจะดักจับหน้าจอผู้ใช้ไว้ไม่ได้) และการขอเข้าเต็มจอใหม่ต้องมาจาก
// การกดของผู้ใช้เท่านั้น สั่งเองไม่ได้ — เราจึงทำได้แค่ "รู้ว่าหลุดออกมาแล้ว"
// แล้วถามต่อว่าจะกลับเข้าไปดูต่อ หรือไปทำแบบทดสอบเลย
// ============================================================
let tourWasFullscreen = false;           // รอบนี้เคยเต็มจอจริงไหม (iPhone เข้าเต็มจอไม่ได้ จะถามว่า "ออกแล้ว" ก็ไม่ถูก)
let tourMode = false;                    // อยู่ในรอบเยี่ยมชมที่เริ่มจากปุ่ม start หรือยัง
const QUIZ_AFTER_TOUR = 'PublicKnowledge.html?phase=post';

// โลก 3D ถูกฝังใน iframe เกือบตลอด (Dashboard / Virtual Tour) และงานสองอย่างนี้
// ทำจากใน iframe ไม่ได้: Keyboard Lock ต้องเรียกจากหน้าบนสุดเท่านั้น และการพาผู้ใช้
// ไปหน้าแบบทดสอบต้องเปลี่ยนทั้งหน้า ไม่ใช่แค่ในเฟรม -> ส่งให้ tour-host.js ทำแทน
const inHostFrame = window.self !== window.top;
let hostFullscreen = false;   // หน้าแม่รายงานมาว่าเต็มจออยู่มั้ย (เฟรมลูกมองเองไม่เห็น)

const isFullscreen = () => inHostFrame
    ? hostFullscreen
    : !!(document.fullscreenElement || document.webkitFullscreenElement);

function askHost(type, extra) {
    try { window.top.postMessage({ type, ...extra }, location.origin); return true; }
    catch (err) { console.warn('[TOUR] สั่งหน้าแม่ไม่สำเร็จ:', err); return false; }
}

// ---------- ล็อกปุ่ม Esc ระหว่างอยู่เต็มจอ ----------
// Keyboard Lock API เป็นทางเดียวที่เบราว์เซอร์ยอมให้หน้าเว็บดัก Esc ตอนเต็มจอได้
// (ออกแบบมาสำหรับงานแบบ kiosk / remote desktop โดยเฉพาะ) พอล็อกแล้ว Esc จะถูกส่ง
// มาให้เราแทนที่จะพาออกจากเต็มจอ — ผู้ใช้จึงต้องกดปุ่มมุมซ้ายบนเพื่อออกจริงๆ
//
// ข้อจำกัดที่แก้ไม่ได้: รองรับเฉพาะ Chrome/Edge บนเดสก์ท็อป (Firefox/Safari ไม่มี API นี้)
// และเบราว์เซอร์ยังการันตี "กด Esc ค้างไว้" ให้ออกได้เสมอ — เป็นทางหนีที่ถอดไม่ได้
// ตามข้อกำหนดความปลอดภัย เว็บจะกักหน้าจอผู้ใช้ไว้สนิทไม่ได้
let escapeLocked = false;

async function lockEscapeKey() {
    escapeLocked = false;
    if (inHostFrame) return false;   // หน้าแม่เป็นคนล็อกให้ แล้วรายงานกลับมาทาง aec_tour_state
    try {
        if (!navigator.keyboard || !navigator.keyboard.lock) return false;
        await navigator.keyboard.lock(['Escape']);
        escapeLocked = true;
        return true;
    } catch (err) {
        console.warn('[TOUR] ล็อกปุ่ม Esc ไม่สำเร็จ:', err);
        return false;
    }
}
function unlockEscapeKey() {
    escapeLocked = false;
    try { navigator.keyboard?.unlock?.(); } catch (err) { /* ไม่รองรับก็ไม่ต้องทำอะไร */ }
}

// Esc ถูกดักไว้แล้ว -> บอกทางออกที่ถูกต้องแทนที่จะเงียบจนผู้ใช้นึกว่าเครื่องค้าง
let escHintAt = 0;
function nudgeExitButton() {
    const btn = $('tour-exit');
    if (btn) { btn.classList.remove('nudge'); void btn.offsetWidth; btn.classList.add('nudge'); }
    if (Date.now() - escHintAt < 4000) return;   // กดรัวๆ ไม่ต้องขึ้นข้อความซ้ำ
    escHintAt = Date.now();
    mpAppendChat({ name: '🖥️ ระบบ', color: '#f59e0b', text: 'กำลังอยู่ในรอบเยี่ยมชม — กดปุ่มมุมซ้ายบนเพื่อจบการเยี่ยมชมและไปทำแบบทดสอบ' });
}
window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !tourMode || !isFullscreen()) return;
    e.preventDefault();
    nudgeExitButton();
}, true);

function requestTourFullscreen() {
    // อยู่ในเฟรม -> ให้หน้าแม่ขอเต็มจอ + ล็อก Esc (การกดปุ่มในเฟรมส่ง user activation
    // ขึ้นไปถึงหน้าแม่ด้วย จึงยังขอ fullscreen ได้ ถ้าหน้าแม่ทำทันที)
    if (inHostFrame) {
        askHost('aec_tour_start');
        return Promise.resolve();
    }
    const el = document.documentElement;
    const fn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!fn) return Promise.reject(new Error('เบราว์เซอร์นี้ไม่รองรับโหมดเต็มจอ'));
    return Promise.resolve(fn.call(el, { navigationUI: 'hide' }));
}

// หน้าแม่รายงานสถานะ / ส่งต่อการกด Esc ที่ดักไว้ได้
window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data) return;
    if (e.data.type === 'aec_tour_state') {
        hostFullscreen = !!e.data.fullscreen;
        escapeLocked = !!e.data.escapeLocked;
        setTourChrome();
        if (tourMode && tourWasFullscreen && !hostFullscreen) $('tour-left-fs')?.classList.add('on');
    } else if (e.data.type === 'aec_tour_esc') {
        nudgeExitButton();
    }
});

// ปุ่มออกมุมซ้ายบน: อยู่ในโลกเมื่อไรก็มีให้กดเสมอ (ไม่หายหลังกด)
//   เต็มจออยู่  -> จบการเยี่ยมชม ออกจากเต็มจอ แล้วเปิดแบบทดสอบ (popup)
//   ไม่เต็มจอ   -> กลับไปหน้าเริ่ม (ล็อบบี้ที่มีปุ่ม เริ่มสำรวจ)
function setTourChrome() {
    const btn = $('tour-exit');
    if (!btn) return;
    const fs = isFullscreen();
    if (fs) tourWasFullscreen = true;
    const playing = !lobbyActive && !VIEWER_MODE;
    btn.classList.toggle('on', playing);
    if (document.documentElement.classList.contains('aec-playing') !== playing) {
        document.documentElement.classList.toggle('aec-playing', playing);
        setTimeout(initMobileJoystick, 0);          // จอยเพิ่งโผล่/ถูกซ่อน
        if (inHostFrame) window.parent.postMessage({ type: 'aec_world_state', playing }, location.origin);   // มือถือ: หน้าแม่เก็บเมนูให้ฉากเต็มจอ
    }
    const label = fs ? 'จบการเยี่ยมชม' : 'กลับหน้าเริ่ม';
    const span = btn.querySelector('span');
    if (span && span.textContent !== label) span.textContent = label;
    btn.setAttribute('aria-label', fs ? (GUEST_MODE ? 'จบการเยี่ยมชม' : 'จบการเยี่ยมชมและไปทำแบบทดสอบ') : 'กลับไปหน้าเริ่มสำรวจ');
    if (tourMode && fs) dismissTourPrompt();
}

window.tourExitPressed = function () {
    if (isFullscreen()) { window.exitTourToQuiz(); return; }
    returnToLobby();
};

function returnToLobby() {
    cancelAutoWalk();
    tourMode = false;
    unlockEscapeKey();
    dismissTourPrompt();
    if (window.AecQuiz && window.AecQuiz.isOpen()) window.AecQuiz.close();
    lobbyActive = true;
    window.cancelMarkerMove();
    window.closeMarkerEditor();
    controls.enabled = false;           // ให้กล้องกลับไปวนชมแผนที่
    const lobby = $('world-lobby');
    if (lobby) {
        lobby.style.display = '';
        void lobby.offsetWidth;          // ให้ transition จางเข้าทำงาน
        lobby.classList.remove('lobby-hidden');
    }
    const start = $('lobby-start');
    if (start) { start.disabled = false; setTimeout(() => start.focus({ preventScroll: true }), 50); }
    setTourChrome();
}

// ผู้ใช้กดกลับเข้าเต็มจอเอง — นับเป็น user gesture จึงขอ fullscreen ได้
window.resumeTourFullscreen = function () {
    dismissTourPrompt();
    if (inHostFrame) { askHost('aec_tour_resume'); return; }
    requestTourFullscreen().catch(err => console.warn('[TOUR] กลับเข้าเต็มจอไม่สำเร็จ:', err));
};
window.dismissTourPrompt = function () { $('tour-left-fs')?.classList.remove('on'); };

// จบการเยี่ยมชม -> ออกจากเต็มจอแล้วไปหน้าแบบทดสอบ
// โลก 3D อยู่ใน iframe (same-origin) จึงต้องพาทั้งหน้าไป ไม่ใช่เปลี่ยนแค่ใน iframe
// ค่าเริ่มต้น: เปิดแบบทดสอบเป็น popup ทับโลก 3D (quiz-popup.js) ไม่ต้องโหลดหน้าใหม่
// ใส่ ?quiz=page ใน URL เพื่อกลับไปใช้แบบเดิม (ไปหน้า PublicKnowledge.html)
const QUIZ_AS_POPUP = new URLSearchParams(location.search).get('quiz') !== 'page';
window.exitTourToQuiz = async function () {
    tourMode = false;
    unlockEscapeKey();
    dismissTourPrompt();
    if (GUEST_MODE) {   // ไม่มีแบบทดสอบให้ทำ -> ออกจากเต็มจอ กลับหน้าเริ่ม แล้วชวนเข้าสู่ระบบ
        if (inHostFrame) askHost('aec_tour_end');
        else if (isFullscreen()) { try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (err) { /* ออกไปแล้ว */ } }
        returnToLobby();
        window.AecGuest.ask('แบบทดสอบ', 'จบการเยี่ยมชมตัวอย่างแล้ว เข้าสู่ระบบเพื่อทำแบบทดสอบ รับใบประกาศ และเข้าโลกเดียวกับคนอื่น');
        return;
    }
    if (QUIZ_AS_POPUP && window.AecQuiz) {
        // ออกจากเต็มจอเหมือนเดิม แต่ไม่เปลี่ยนหน้า (ในเฟรม: หน้าแม่เป็นคนออกให้)
        if (inHostFrame) askHost('aec_tour_end');
        else {
            try { if (isFullscreen()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
            catch (err) { console.warn('[TOUR] ออกจากเต็มจอไม่สำเร็จ:', err); }
        }
        setTourChrome();   // ปุ่มยังอยู่ — ออกจากเต็มจอแล้วจะเปลี่ยนเป็น กลับหน้าเริ่ม
        window.AecQuiz.open({ phase: 'post' });
        return;
    }
    // ในเฟรม: หน้าแม่ต้องเป็นคนปลดล็อก ออกจากเต็มจอ และเปลี่ยนหน้า (เฟรมทำเองไม่ได้)
    if (inHostFrame && askHost('aec_tour_exit', { url: QUIZ_AFTER_TOUR })) return;
    try { if (isFullscreen()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
    catch (err) { console.warn('[TOUR] ออกจากเต็มจอไม่สำเร็จ:', err); }
    window.location.href = QUIZ_AFTER_TOUR;
};

['fullscreenchange', 'webkitfullscreenchange'].forEach(ev =>
    document.addEventListener(ev, () => {
        if (!isFullscreen()) unlockEscapeKey();   // หลุดออกจากเต็มจอด้วยวิธีใดก็ตาม -> คืนปุ่ม Esc ให้ระบบ
        setTourChrome();
        // หลุดออกจากเต็มจอเองระหว่างยังอยู่ในรอบเยี่ยมชม -> ถามว่าจะทำอะไรต่อ
        if (tourMode && tourWasFullscreen && !isFullscreen()) $('tour-left-fs')?.classList.add('on');
    }));

$('lobby-start')?.addEventListener('click', () => startWorld());
$('lobby-nickname')?.addEventListener('keydown', e => { if (e.key === 'Enter') startWorld(); });

// ============================================================
// 14. MAIN LOOP — เรียกทุกระบบผ่าน safeCall() กัน error หนึ่งจุดลากทั้งเฟรมพัง
// ============================================================
function updateAvatarPhysics() {
    // อยู่หน้าล็อบบี้ -> กล้องหมุนชมแผนที่ไปเรื่อยๆ ยังไม่ส่งคุมให้ผู้เล่น
    if (lobbyActive) { lobbyOrbitTick(); return; }
    if (isTypingInField()) return;

    if (isFreeLook) {
        const fls = freeLookSpeed * frameDt * 60; // GAME FEEL: ต่อเฟรมที่ 60 fps -> ไม่ผูกกับอัตราเฟรม
        const camDir = new THREE.Vector3(); camera.getWorldDirection(camDir);
        const camRight = new THREE.Vector3().crossVectors(camera.up, camDir).normalize();
        if (moveStatus.forward) { camera.position.addScaledVector(camDir, fls); controls.target.addScaledVector(camDir, fls); }
        if (moveStatus.backward) { camera.position.addScaledVector(camDir, -fls); controls.target.addScaledVector(camDir, -fls); }
        if (moveStatus.left) { camera.position.addScaledVector(camRight, fls); controls.target.addScaledVector(camRight, fls); }
        if (moveStatus.right) { camera.position.addScaledVector(camRight, -fls); controls.target.addScaledVector(camRight, -fls); }
        return;
    }
    if (!avatarModel) return;

    groundRayFrame++;
    if (groundRayFrame % GROUND_RAY_THROTTLE === 0) updateDynamicGroundY();
    const effectiveGroundY = dynamicGroundY !== null ? dynamicGroundY : jumpConfig.groundY;

    if (jumpConfig.isJumping) {
        avatarModel.position.y += jumpConfig.velocity;
        jumpConfig.velocity += jumpConfig.gravity;
        if (avatarModel.position.y <= effectiveGroundY) { avatarModel.position.y = effectiveGroundY; jumpConfig.isJumping = false; }
    } else if (Math.abs(avatarModel.position.y - effectiveGroundY) > 0.02) {
        // ไล่ตามพื้นแบบนุ่มนวล (ขึ้นบันได/ทางลาด หรือร่วงตกจากขอบพื้นต่างระดับ) แทนสแนปทันที
        avatarModel.position.y += (effectiveGroundY - avatarModel.position.y) * 0.25;
    } else {
        avatarModel.position.y = effectiveGroundY;
    }

    if (autoWalk.active) {
        const dx = autoWalk.targetX - avatarModel.position.x;
        const dz = autoWalk.targetZ - avatarModel.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < AUTO_WALK_STOP_DIST) {
            cancelAutoWalk();
        } else {
            const targetAngle = Math.atan2(-dx, -dz);
            let angleDiff = targetAngle - avatarModel.rotation.y;
            angleDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff)); // normalize -pi..pi
            avatarModel.rotation.y += Math.sign(angleDiff) * Math.min(Math.abs(angleDiff), avatarConfig.turnSpeed * frameDt * 60);
            moveStatus.left = moveStatus.right = moveStatus.backward = false;
            moveStatus.forward = Math.abs(angleDiff) < AUTO_WALK_TURN_ONLY_ANGLE;
            updateWalkArrowHud(dist, angleDiff);
        }
    }

    let moveVector, isMoving;
    if (gameControlsActive()) {
        // GAME FEEL: บังคับแบบเกม (ดูหัวข้อ "avatar") — W/A/S/D เดินตามกล้อง ตัวละครหมุนนุ่มไปทางที่เดิน
        isMoving = gameControlStep(frameDt);
        moveVector = _gcMove;
    } else {
        // แบบคลาสสิก (A/D หมุนตัว) ค่าคงที่เดิมเป็น "ต่อเฟรม" ที่ 60 fps คูณ k ให้ความเร็วเท่ากันทุกอัตราเฟรม
        const k = frameDt * 60;
        if (moveStatus.left) avatarModel.rotation.y += avatarConfig.turnSpeed * k;
        if (moveStatus.right) avatarModel.rotation.y -= avatarConfig.turnSpeed * k;

        moveVector = new THREE.Vector3(0, 0, 0);
        if (moveStatus.forward) moveVector.z = -avatarConfig.speed * k;
        if (moveStatus.backward) moveVector.z = avatarConfig.speed * k;
        moveVector.applyQuaternion(avatarModel.quaternion);
        isMoving = moveVector.lengthSq() > 0;
    }
    updateAvatarMotion(avatarModel, isMoving);

    if (isMoving) {
        const nextX = avatarModel.position.x + moveVector.x;
        const nextZ = avatarModel.position.z + moveVector.z;
        const currentY = avatarModel.position.y - (groundFootOffset !== null ? groundFootOffset : jumpConfig.groundY);
        avatarModel.position.x = nextX;
        avatarModel.position.z = nextZ;
        checkWalkCollision(nextX, nextZ, currentY);
    }

    applyCameraForViewMode();
}

// ============================================================
// 13.95 VIEW MODES — 3D View / Top View / First Person
// สลับจากแท็บบนหน้า Dashboard (ส่งเข้ามาทาง postMessage เพราะโลก 3D อยู่ใน iframe)
// ============================================================
let viewMode = 'third'; // third = กล้องตามหลังตัวละคร (ค่าเริ่มต้นเดิม)

// ความสูงกล้องในโหมด Top View — เลื่อน scroll เพื่อซูมเข้า/ออกได้
// (โหมดนี้ปิด OrbitControls ไว้เพราะโค้ดเราตั้งตำแหน่งกล้องเองทุกเฟรม
//  ล้อเมาส์ของ OrbitControls จึงใช้ไม่ได้ ต้องดักล้อเองแล้วปรับความสูงแทน)
// ความสูงกล้องในมุมมองจากด้านบน — เก็บเป็น "หน่วยในโลกจริง" ตรงๆ
//
// เดิมเก็บเป็นค่าก่อนคูณสเกลโมเดล แล้วไปคูณ currentModelScaleFactor() ตอนตั้งกล้อง
// พอผมคำนวณเพดานจากกล่องขอบเขตซึ่งเป็นหน่วยหลังคูณสเกลแล้ว มันเลยถูกคูณซ้ำสองรอบ
// กล้องลอยไปไกลกว่าที่ตั้งใจหลายสิบเท่า จนเลยระยะที่กล้องมองเห็นแล้วภาพถูกตัดทิ้ง
// (ผู้ใช้เห็นเลข 38,880 ม. บนแถบทั้งที่โรงงานกว้างไม่ถึงพันเมตร)
// ใช้หน่วยเดียวกันหมดตั้งแต่ต้นจึงไม่มีทางคูณผิดอีก
const TOP_VIEW_MIN_H = 6;
let topViewHeight = 26;
let topViewAutoSet = false;        // ตั้งความสูงเริ่มต้นให้ครั้งเดียว ไม่ไปทับค่าที่ผู้ใช้ปรับเอง
let topViewFitH = 260;             // ความสูงที่พอดีเห็นทั้งโรงงาน — ใช้กับปุ่ม "เห็นทั้งผัง"
// เพดานของแถบเลื่อน = กี่เท่าของความสูงที่พอดีเห็นทั้งผัง
// ผู้ใช้ขอ 100 เท่า เพื่อถอยออกไปดูโรงงานเทียบกับพื้นที่รอบๆ ได้
// (โรงงาน 550 ม. ยืนริมผัง -> ถอยได้ถึงราวแสนห้าหมื่นเมตร)
const TOP_VIEW_MAX_MULT = 100;
let TOP_VIEW_MAX_H = 26000;

// ต้องถอยขึ้นไปสูงเท่าไหร่ถึงเห็นทั้งโรงงาน "จากตรงที่ตัวละครยืนอยู่"
// คิดจากมุมที่ไกลที่สุดของโมเดล ไม่ใช่จากจุดกึ่งกลาง เพราะกล้องมุมบนล็อกอยู่กับตัวละคร
// ถ้าตัวละครยืนริมโรงงาน ต้องถอยไกลกว่าตอนยืนกลางเกือบเท่าตัว
// นี่คือเหตุผลที่ซูมออกสุดแล้วยังเห็นไม่ครบ ทั้งที่เพดานคำนวณจากขนาดโมเดลถูกแล้ว
function fitHeightForWholePlant() {
    if (!factoryModel) return topViewFitH;
    const b = new THREE.Box3().setFromObject(factoryModel);
    if (b.isEmpty()) return topViewFitH;
    const cx = avatarModel ? avatarModel.position.x : (b.min.x + b.max.x) / 2;
    const cz = avatarModel ? avatarModel.position.z : (b.min.z + b.max.z) / 2;
    let far = 0;
    for (const x of [b.min.x, b.max.x]) {
        for (const z of [b.min.z, b.max.z]) far = Math.max(far, Math.hypot(x - cx, z - cz));
    }
    if (far <= 0) return topViewFitH;
    // ที่ความสูง h มองเห็นได้ไกล h * tan(fov/2) ในแนวตั้ง เผื่ออีก 15% ไม่ให้ชนขอบจอพอดีเป๊ะ
    return far / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.15;
}

// เรียกหลังโหลดโมเดล — อัปเดตความสูงที่พอดีและเพดานของแถบเลื่อน
function recalcTopViewRange() {
    if (!factoryModel) return;
    const b = new THREE.Box3().setFromObject(factoryModel);
    if (b.isEmpty()) return;
    const sz = b.getSize(new THREE.Vector3());
    const span = Math.max(sz.x, sz.z);
    if (span <= 0) return;

    topViewFitH = Math.max(60, fitHeightForWholePlant());
    TOP_VIEW_MAX_H = topViewFitH * TOP_VIEW_MAX_MULT;

    if (!topViewAutoSet) {
        topViewAutoSet = true;
        topViewHeight = Math.min(TOP_VIEW_MAX_H, Math.max(TOP_VIEW_MIN_H, span * 0.12));
    }
    setTopViewHeight(topViewHeight);   // ตรึงให้อยู่ในช่วงใหม่ + อัปเดตแถบเลื่อน
}

// แถบเลื่อนซูม — ล้อเมาส์อย่างเดียวช้าเกินไปกับโมเดลสเกลนี้
// ระยะจาก 6 ถึงหลายพันเมตร ถ้าเลื่อนแบบเชิงเส้นจะคุมยาก ใช้สเกลลอการิทึม
// ทำให้ทุกช่วงของแถบรู้สึกเหมือนกันหมด ลากนิดเดียวก็ออกไปได้ไกล
const topZoomToSlider = h => Math.round(1000 * Math.log(h / TOP_VIEW_MIN_H) / Math.log(TOP_VIEW_MAX_H / TOP_VIEW_MIN_H));
const sliderToTopZoom = v => TOP_VIEW_MIN_H * Math.pow(TOP_VIEW_MAX_H / TOP_VIEW_MIN_H, v / 1000);

function syncTopZoomSlider() {
    const sl = $('top-zoom-range');
    if (sl) sl.value = String(topZoomToSlider(topViewHeight));
    const lab = $('top-zoom-val');
    if (lab) lab.textContent = Math.round(topViewHeight).toLocaleString() + ' ม.';
}

// ระยะที่กล้องมองเห็นต้องตามความสูงเสมอ ไม่งั้นถอยไปแล้วภาพถูกตัดทิ้งทั้งฉาก
// และตอนถอยไปไกลมากๆ ต้องขยับระยะใกล้สุดขึ้นด้วย ไม่งั้นความละเอียดของ depth buffer
// ไม่พอ พื้นผิวที่ซ้อนกันจะกะพริบสลับกันไปมา
function syncTopViewCameraRange(h) {
    const wantFar = Math.max(6000, h * 2.5);
    // ยิ่งถอยไกล ยิ่งต้องดันระยะใกล้สุดขึ้นตาม ไม่งั้นอัตราส่วน far/near สูงจน
    // ความละเอียดของ depth buffer ไม่พอ พื้นผิวที่ซ้อนกันจะกะพริบสลับไปมา
    // ที่ความสูงระดับแสนเมตร ระยะใกล้สุด 200 ม. ไม่ตัดอะไรทิ้งเลย เพราะพื้นอยู่ไกลกว่านั้นมาก
    const wantNear = Math.min(200, Math.max(0.1, h * 0.002));
    if (camera.far < wantFar || Math.abs(camera.near - wantNear) > 1e-6) {
        camera.far = Math.max(camera.far, wantFar);
        camera.near = wantNear;
        camera.updateProjectionMatrix();
    }
}

function setTopViewHeight(h) {
    topViewHeight = Math.min(TOP_VIEW_MAX_H, Math.max(TOP_VIEW_MIN_H, h));
    syncTopViewCameraRange(topViewHeight);
    syncTopZoomSlider();
}


renderer.domElement.addEventListener('wheel', e => {
    if (viewMode !== 'top' || lobbyActive) return;
    e.preventDefault();                       // กันหน้าเว็บเลื่อนตามไปด้วย
    // เดิม 0.0012 ต้องหมุนล้อหลายสิบรอบกว่าจะออกมาเห็นทั้งผัง เร่งขึ้นให้ถึงเร็ว
    const factor = Math.exp(e.deltaY * 0.0035); // คูณแบบ exponential ให้ระยะซูมรู้สึกสม่ำเสมอทุกความสูง
    setTopViewHeight(topViewHeight * factor);
}, { passive: false });
// ต่อสายแถบเลื่อนซูมและปุ่มข้างๆ
(function () {
    const range = $('top-zoom-range');
    if (!range) return;
    range.addEventListener('input', () => setTopViewHeight(sliderToTopZoom(Number(range.value))));
    const step = mul => setTopViewHeight(topViewHeight * mul);
    $('top-zoom-in')?.addEventListener('click', () => step(0.7));
    $('top-zoom-out')?.addEventListener('click', () => step(1 / 0.7));
    // ปุ่มเดียวจบ — ถอยออกไปจนเห็นทั้งโรงงาน ไม่ต้องลากเอง
    // คิดสดจากตำแหน่งที่ตัวละครยืนอยู่ตอนนั้น ไม่ใช่ค่าที่คำนวณไว้ตอนโหลดโมเดล
    // เดินไปยืนริมโรงงานแล้วกด ต้องถอยไกลกว่าตอนยืนกลาง
    $('top-zoom-fit')?.addEventListener('click', () => {
        recalcTopViewRange();
        setTopViewHeight(fitHeightForWholePlant());
    });
})();

const FIRST_PERSON_EYE = 1.55; // ความสูงระดับสายตาของตัวละคร

function applyCameraForViewMode() {
    if (!avatarModel) return;

    if (viewMode === 'first') {
        // มุมมองบุคคลที่หนึ่ง — กล้องอยู่ที่หัวตัวละคร มองไปทางที่ตัวละครหันหน้า
        const eye = new THREE.Vector3(0, FIRST_PERSON_EYE, 0).applyMatrix4(avatarModel.matrixWorld);
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(avatarModel.quaternion);
        if (gcPitch) { forward.multiplyScalar(Math.cos(gcPitch)); forward.y = Math.sin(gcPitch); } // GAME FEEL: ก้ม-เงยจากการลากเมาส์
        camera.position.copy(eye);
        controls.target.copy(eye.clone().addScaledVector(forward, 6));
        return;
    }

    if (viewMode === 'top') {
        // มุมมองจากด้านบน — มองลงตรงๆ ที่ตัวละคร (เยื้อง z นิดเดียวกันกล้องพลิกตอนมองดิ่ง 90°)
        // topViewHeight เป็นหน่วยในโลกจริงอยู่แล้ว ไม่ต้องคูณสเกลโมเดลซ้ำ
        const h = topViewHeight;
        camera.position.set(avatarModel.position.x, avatarModel.position.y + h, avatarModel.position.z + 0.01);
        controls.target.set(avatarModel.position.x, avatarModel.position.y, avatarModel.position.z);
        return;
    }

    if (controlScheme === 'game') { gameThirdCamera(); return; } // GAME FEEL: กล้องตามโดยคงมุมที่ผู้ใช้หมุน ไม่ดีดกลับ
    const targetCamOffset = defaultCameraOffset.clone().applyMatrix4(avatarModel.matrixWorld);
    camera.position.lerp(targetCamOffset, 0.08);
    controls.target.set(avatarModel.position.x, avatarModel.position.y + 0.3, avatarModel.position.z);
}

function setViewMode(mode) {
    if (!['third', 'top', 'first'].includes(mode)) return;
    viewMode = mode;
    // มุมมองบุคคลที่หนึ่งต้องซ่อนร่างตัวเอง ไม่งั้นกล้องจะจมอยู่ในตัวโมเดลจนมองไม่เห็นอะไร
    if (avatarModel) avatarModel.visible = (mode !== 'first');
    // ปล่อยให้ลากหมุนกล้องเองได้เฉพาะโหมด 3D — อีกสองโหมดกล้องถูกล็อกตามตัวละคร
    // ถ้าเปิดไว้ผู้ใช้จะลากแล้วภาพกระตุกเพราะโค้ดเราตั้งตำแหน่งทับทุกเฟรม
    controls.enabled = (mode === 'third') && !lobbyActive;
    if (isFreeLook && mode !== 'third') isFreeLook = false; // Free Look ใช้ร่วมกับสองโหมดนี้ไม่ได้
    applyCameraForViewMode();
    syncViewDock();
    // แถบเลื่อนซูมใช้เฉพาะมุมมองจากด้านบน มุมอื่นซ่อนไว้ไม่ให้เกะกะ
    // มุมมองบนอาจดันระยะใกล้สุดของกล้องขึ้นไปไกลตอนถอยสูงมาก
    // มุมอื่นกล้องอยู่ติดตัวละคร ถ้าไม่คืนค่าจะมองไม่เห็นอะไรที่อยู่ใกล้ตัวเลย
    if (mode !== 'top' && camera.near !== 0.1) { camera.near = 0.1; camera.updateProjectionMatrix(); }
    else if (mode === 'top') syncTopViewCameraRange(topViewHeight);

    const zoomBox = $('top-zoom');
    if (zoomBox) {
        zoomBox.classList.toggle('on', mode === 'top');
        zoomBox.setAttribute('aria-hidden', mode === 'top' ? 'false' : 'true');
        if (mode === 'top') syncTopZoomSlider();
    }
    mpAppendChat({
        name: '🎥 มุมกล้อง', color: '#22d3ee',
        text: mode === 'first' ? 'มุมมองบุคคลที่หนึ่ง' : (mode === 'top' ? 'มุมมองจากด้านบน' : 'มุมมอง 3D ตามหลังตัวละคร')
    });
}
window.setViewMode = setViewMode;

// ---------- ไอคอนสลับมุมกล้องมุมขวาบนของฉาก ----------
// ไฮไลต์ตัวที่ใช้อยู่เสมอ ไม่ว่าจะถูกสั่งจากไอคอนนี้ จากแท็บบนหน้าแม่ (postMessage)
// หรือจากโค้ดอื่น — จึงเรียกจากใน setViewMode ไม่ใช่จากตัวจัดการคลิก
function syncViewDock() {
    document.querySelectorAll('#view-dock .view-dock-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.view === viewMode);
        b.setAttribute('aria-pressed', String(b.dataset.view === viewMode));
    });
}
document.querySelectorAll('#view-dock .view-dock-btn').forEach(btn => {
    btn.addEventListener('click', () => setViewMode(btn.dataset.view));
});
syncViewDock();

// รับคำสั่งสลับมุมกล้องจากหน้าที่ฝัง iframe นี้ไว้ (Dashboard)
window.addEventListener('message', e => {
    if (!e.data || e.data.type !== 'aec_view_mode') return;
    setViewMode(e.data.mode);
});

// ============================================================
// === GAME FEEL === core (ข้อ 1: tickers + dt + หยุดเมื่อแท็บซ่อน + tween ที่ยกเลิกได้)
//
// กติกา: ลูปวาดภาพมีลูปเดียวคือ animate() ด้านล่าง งานรายเฟรมทุกอย่างของเอฟเฟกต์ใหม่
// ต้องลงทะเบียนผ่าน addTicker() ห้ามเพิ่ม requestAnimationFrame หรือ setInterval แอนิเมชันเอง
// ทุก ticker ถูกเรียกผ่าน safeCall() ตัวที่พังจะไม่ลากลูปพังไปด้วย
//
// ใช้ animClock/frameDt ตัวเดิมของระบบ ไม่สร้างนาฬิกาตัวที่สอง — สองนาฬิกาจะนับเวลาไม่ตรงกัน
// และตัวที่ถูกอ่านทีหลังจะได้ delta เพี้ยน
// ============================================================

// ตัดช่วงเวลาต่อเฟรมไม่ให้เกิน 50 ms: สลับแท็บแล้วกลับมา หรือเฟรมสะดุดยาว
// จะไม่ทำให้ตัวละคร/กล้อง/tween กระโดดไปข้างหน้าทีเดียว
const MAX_FRAME_DT = 0.05;

// ทะเบียน ticker: fn(dt) ถูกเรียกทุกเฟรม (dt เป็นวินาที ผ่านการตัดแล้ว)
// ใช้ Set แล้ววนตรงๆ ได้เลย — ลบ/เพิ่มระหว่างวนปลอดภัยตามสเปกของ Set จึงไม่ต้องสำเนาอาร์เรย์ทุกเฟรม
const tickers = new Set();
const TICKER_MAX_FAILS = 5;     // พังติดกันเท่านี้ครั้งจะถอดทิ้งอัตโนมัติ กัน console ท่วมเฟรมละหลายบรรทัด
let tickerDt = 0;               // dt ของเฟรมปัจจุบัน ให้ run() อ่าน เพื่อไม่ต้องสร้างฟังก์ชันใหม่ทุกเฟรม

function addTicker(fn, label) {
    if (typeof fn !== 'function') return () => {};
    const entry = {
        fn,
        label: label || fn.name || 'ticker',
        fails: 0,
        ok: false,
        run() { this.ok = false; fn(tickerDt); this.ok = true; }
    };
    entry.runBound = () => entry.run();     // สร้างครั้งเดียวตอนลงทะเบียน ไม่สร้างใหม่ทุกเฟรม
    tickers.add(entry);
    return function removeTicker() { tickers.delete(entry); };
}

function runTickers(dt) {
    tickerDt = dt;
    for (const e of tickers) {
        safeCall(e.runBound, 'ticker:' + e.label);
        if (e.ok) { e.fails = 0; continue; }
        if (++e.fails >= TICKER_MAX_FAILS) {
            tickers.delete(e);
            console.error(`[GAME FEEL] ถอด ticker "${e.label}" ออก เพราะพังติดกัน ${TICKER_MAX_FAILS} เฟรม`);
        }
    }
}

// หยุดทำงานเมื่อแท็บถูกซ่อน (Socket.IO ยังต่ออยู่ตามปกติ เพราะไม่ได้แตะ)
// กลับมาแล้วอ่านนาฬิกาทิ้งหนึ่งครั้ง ช่วงที่หายไปจะไม่ถูกนับเป็น delta ก้อนใหญ่
let pageHidden = document.hidden;
document.addEventListener('visibilitychange', () => {
    pageHidden = document.hidden;
    if (!pageHidden) animClock.getDelta();
});

// ---------- easing + tween (ไม่พึ่งไลบรารี) ----------
const Ease = {
    outCubic: t => 1 - Math.pow(1 - t, 3),
    inOutCubic: t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
    outBack: t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
};

// key -> ฟังก์ชันยกเลิกของ tween ที่กำลังวิ่งอยู่กับ key นั้น
// เริ่ม tween ใหม่บน key เดิมจะยกเลิกอันเก่าก่อนเสมอ ไม่ซ้อนกันบน property เดียว
const activeTweens = new Map();

function tween({ key, duration = 0.6, ease = Ease.outCubic, onUpdate, onDone } = {}) {
    if (key && activeTweens.has(key)) activeTweens.get(key)();
    const total = duration > 0 ? duration : 1e-6;   // ระยะเวลา 0 หรือติดลบ = เสร็จในเฟรมถัดไป ไม่หารศูนย์
    let t = 0, live = true;
    let removeTick = null;

    function cancel() {
        if (!live) return;
        live = false;
        if (removeTick) removeTick();
        // ลบ key ก็ต่อเมื่อ key ยังชี้มาที่ tween ตัวนี้ — ถ้ามี tween ใหม่ชิง key ไปแล้ว ห้ามไปลบของใหม่
        if (key && activeTweens.get(key) === cancel) activeTweens.delete(key);
    }
    if (key) activeTweens.set(key, cancel);

    removeTick = addTicker(dt => {
        if (!live) return;
        t = Math.min(t + dt / total, 1);
        if (onUpdate) onUpdate(ease(t));
        if (t === 1) {
            cancel();                       // ปลดตัวเองก่อนเรียก onDone เผื่อ onDone เริ่ม tween ใหม่บน key เดิม
            if (onDone) onDone();
        }
    }, 'tween' + (key ? ':' + key : ''));
    return cancel;
}
// === END GAME FEEL core ===

// ============================================================
// === GAME FEEL === camera (ข้อ 2: damping + โฟกัสชิ้นส่วนด้วยการบินกล้องนุ่มๆ + กันกล้องลงใต้พื้น)
//
// - ดับเบิลคลิกชิ้นส่วน หรือกดปุ่ม "โฟกัส" (ค่าเริ่มต้น G — F ถูก Free Look ใช้อยู่) = กล้องบินไปหาชิ้นนั้น 0.8 วิ
// - ระหว่างบิน controls ถูกปิด จบแล้วคืนค่าตามโหมดมุมมองจริง (ไม่ใช่เปิดมั่วๆ)
// - โฟกัสแล้วอยู่ในสถานะ Free Look (กล้องไม่ถูกดึงกลับไปหาตัวละคร) กด Esc หรือ F เพื่อกลับ
// - ทุกอย่างเป็นภาพฝั่งเราเอง ไม่ส่งอะไรเข้า Socket.IO และไม่แตะวัสดุ/ชื่อ mesh ที่ใช้ซิงก์
// - Vector3 ที่ใช้ซ้ำสร้างครั้งเดียวตรงนี้ ในลูปไม่มีการสร้างวัตถุใหม่
// ============================================================
const CAM_FOCUS_DURATION = 0.8;          // วินาที
const CAM_MAX_POLAR = Math.PI * 0.495;   // กล้องต่ำสุด = เกือบเสมอระดับจุดหมุน (จุดหมุนอยู่ที่ตัวละคร จึงไม่ลอดใต้พื้น)
const FOCUS_MIN_DIST = 3;                // ชิ้นเล็กเท่าไรก็ไม่เข้าใกล้กว่านี้ (ม.)
const FOCUS_MAX_DIST = 40;
const FOCUS_BIG_RADIUS = 25;             // ชิ้นที่ใหญ่กว่านี้ (ท่อรวมเป็นก้อนเดียวทั้งโรงงาน) โฟกัสที่ "จุดที่ชี้" แทนจุดกึ่งกลางกล่อง
const FOCUS_BIG_DIST = 12;

const _fcFromPos = new THREE.Vector3(), _fcFromTarget = new THREE.Vector3();
const _fcToPos = new THREE.Vector3(), _fcToTarget = new THREE.Vector3();
const _fcAimPos = new THREE.Vector3(), _fcAimTarget = new THREE.Vector3();
const _fcDir = new THREE.Vector3();
const _fcBox = new THREE.Box3(), _fcSphere = new THREE.Sphere();
const _fcCenterNDC = new THREE.Vector2(0, 0);

let cameraFlyAbort = null;      // ฟังก์ชันหยุดการบินที่กำลังวิ่งอยู่ (null = ไม่ได้บิน)
let cameraFocusHeld = false;    // true = กล้องถูกล็อกอยู่ที่ชิ้นส่วนที่โฟกัส (อยู่ใน Free Look)
let cameraFocusHinted = false;

function controlsShouldBeEnabled() { return viewMode === 'third' && !lobbyActive; }

// เงื่อนไขที่ต้องหยุดบินกลางทาง: เปลี่ยนมุมมอง, กลับล็อบบี้, ผู้ใช้สลับ Free Look ออก หรือเริ่มกดเดิน
function cameraFlyShouldAbort() {
    return viewMode !== 'third' || lobbyActive || (avatarModel && !isFreeLook) ||
        moveStatus.forward || moveStatus.backward || moveStatus.left || moveStatus.right;
}

function cameraFlyTo(toPos, toTarget, onArrive) {
    if (cameraFlyAbort) cameraFlyAbort();
    // ล้างแรงเฉื่อย damping ที่ค้างอยู่ก่อนเริ่ม ไม่งั้นระหว่างบินกล้องจะถูกแรงเฉื่อยเก่าเบี่ยงออกนอกเส้นทาง
    controls.enableDamping = false; controls.update(); controls.enableDamping = true;
    _fcFromPos.copy(camera.position); _fcFromTarget.copy(controls.target);
    _fcToPos.copy(toPos); _fcToTarget.copy(toTarget);
    controls.enabled = false;

    let ended = false, stop = null;
    function finish(arrived) {
        if (ended) return;
        ended = true;
        cameraFlyAbort = null;
        controls.enabled = controlsShouldBeEnabled();
        if (arrived && onArrive) onArrive();
    }
    cameraFlyAbort = () => { if (stop) stop(); finish(false); };
    stop = tween({
        key: 'camera', duration: CAM_FOCUS_DURATION, ease: Ease.inOutCubic,
        onUpdate(k) {
            if (cameraFlyShouldAbort()) { cameraFlyAbort(); return; }
            camera.position.lerpVectors(_fcFromPos, _fcToPos, k);
            controls.target.lerpVectors(_fcFromTarget, _fcToTarget, k);
        },
        onDone() { finish(true); }
    });
}

function canFocusCamera() {
    return !!factoryModel && viewMode === 'third' && !lobbyActive &&
        !measureMode && !radiusPickActive && !markerPlaceMode && !markerMove && !isEditingActive();
}

function focusCameraOnMesh(mesh, point) {
    _fcBox.setFromObject(mesh);
    if (_fcBox.isEmpty()) return;
    _fcBox.getBoundingSphere(_fcSphere);
    let center = _fcSphere.center, dist;
    if (_fcSphere.radius > FOCUS_BIG_RADIUS) {
        if (!point) {   // กดปุ่มโดยไม่ได้ชี้เมาส์: ใช้จุดที่อยู่กลางจอแทน
            raycaster.setFromCamera(_fcCenterNDC, camera);
            const h = raycaster.intersectObject(mesh, true)[0];
            point = h ? h.point : null;
        }
        if (!point) {
            safeCall(() => mpAppendChat({ name: 'ระบบกล้อง', color: '#00ffff', text: '🎯 ชิ้นนี้ใหญ่มาก — ดับเบิลคลิกตรงจุดที่ต้องการ หรือหันกล้องให้กลางจอโดนชิ้นนั้นก่อนกดโฟกัส' }), 'focus-hint');
            return;
        }
        center = point;
        dist = FOCUS_BIG_DIST;
    } else {
        const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
        dist = THREE.MathUtils.clamp(_fcSphere.radius / Math.sin(halfFov) * 1.2, FOCUS_MIN_DIST, FOCUS_MAX_DIST);
    }
    dist = Math.max(dist, controls.minDistance);

    // คงทิศมองเดิมไว้ แต่บังคับให้กล้องอยู่สูงกว่าจุดโฟกัสเสมอ (ไม่ลอดใต้พื้น)
    _fcDir.subVectors(camera.position, controls.target);
    if (_fcDir.lengthSq() < 1e-6) _fcDir.set(1, 0.6, 1);
    _fcDir.normalize();
    _fcDir.y = Math.max(_fcDir.y, 0.25);
    _fcDir.normalize();
    _fcAimPos.copy(center).addScaledVector(_fcDir, dist);
    _fcAimTarget.copy(center);

    // ตัวละครมีอยู่ -> ใช้กลไก Free Look เดิมเพื่อหยุดกล้องตามตัวละคร (applyCameraForViewMode ดึงกล้องกลับทุกเฟรม)
    isFreeLook = true;
    cameraFocusHeld = true;
    cameraFlyTo(_fcAimPos, _fcAimTarget, null);

    if (!cameraFocusHinted) {
        cameraFocusHinted = true;
        safeCall(() => mpAppendChat({ name: 'ระบบกล้อง', color: '#00ffff', text: '🎯 โฟกัสแล้ว — กด Esc หรือ F เพื่อกลับไปตามตัวละคร' }), 'focus-hint');
    }
}

function focusSelectedPart() {
    if (!canFocusCamera() || !selection.uuid) return;
    let mesh = null;
    factoryModel.traverse(c => { if (!mesh && c.isMesh && c.uuid === selection.uuid) mesh = c; });
    if (mesh) focusCameraOnMesh(mesh, null);
}

// Esc: บินกลับไปหลังตัวละครแล้วค่อยปล่อยกลับโหมดตามตัวละคร (ไม่ดีดกล้องทันที)
function exitCameraFocus() {
    if (!cameraFocusHeld || !isFreeLook) return;
    if (cameraFlyAbort) cameraFlyAbort();
    if (!avatarModel) { cameraFocusHeld = false; return; }   // โหมด viewer ไม่มีตัวละครให้กลับไปหา
    _fcAimPos.copy(defaultCameraOffset).applyMatrix4(avatarModel.matrixWorld);
    _fcAimTarget.set(avatarModel.position.x, avatarModel.position.y + 0.3, avatarModel.position.z);
    cameraFlyTo(_fcAimPos, _fcAimTarget, () => { isFreeLook = false; cameraFocusHeld = false; });
}

// ดับเบิลคลิก = คลิก 2 ครั้ง และระบบเลือกเดิมถือว่า "ชี้ซ้ำที่เดิม = ปิดป้าย" ครั้งที่สองจึงยกเลิกการเลือกไปแล้ว
// ต้องเลือกกลับ ไม่งั้นบินไปหาชิ้นส่วนแต่ป้ายข้อมูลหาย
renderer.domElement.addEventListener('dblclick', (e) => {
    safeCall(() => {
        if (!canFocusCamera()) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNDC, camera);
        const hit = raycaster.intersectObject(factoryModel, true)[0];
        if (!hit) return;
        if (selection.uuid !== hit.object.uuid) selectPart(hit.object, '👆 ชี้เลือกอุปกรณ์', { force: true });
        focusCameraOnMesh(hit.object, hit.point);
    }, 'dblclick-focus');
});

window.addEventListener('keydown', (e) => {
    if (e.repeat || isTypingInField()) return;
    if (isBind('focus', e)) { safeCall(focusSelectedPart, 'focusSelectedPart'); return; }
    if (e.key === 'Escape') safeCall(exitCameraFocus, 'exitCameraFocus');
});

// ขอบเขตกล้อง: มุมก้ม-เงยสูงสุดไม่ให้ลอดพื้น ยกเว้นโหมดที่กล้องอยู่ระดับสายตา/ถูกแว่นคุม (จุดหมุนอยู่ระดับเดียวกับกล้อง ถ้าบีบจะยกกล้องเอง)
addTicker(() => {
    const unclamped = viewMode === 'first' || lobbyActive || window.AEC_XR_ACTIVE;
    const want = unclamped ? Math.PI : CAM_MAX_POLAR;
    if (controls.maxPolarAngle !== want) controls.maxPolarAngle = want;
    if (!isFreeLook) cameraFocusHeld = false;
}, 'camera-limits');
// === END GAME FEEL camera ===

// ============================================================
// === GAME FEEL === hover/click (ข้อ 3: ชี้แล้วรู้ว่ากดได้ + กดแล้วมีปฏิกิริยา)
//
// ออกแบบให้ "ไม่แตะวัสดุของโมเดลเลย":
//   ไฮไลต์เดิม (applyHighlight/setFactoryMaterialMode) สลับ child.material ทั้งโมเดลทุกครั้งที่เลือก
//   ถ้าไปแก้ emissive ของวัสดุ ค่าจะถูกเขียนทับหรือรั่ว -> ใช้เมชซ้อนทับของเราเอง (ใช้ geometry ร่วมกับชิ้นจริง
//   ไม่ clone) วางใน scene ไม่ใช่ใน factoryModel จึงไม่ถูก raycast/ส่งออก/ซิงก์ปนไปกับโมเดล
//
// ความเสี่ยงหลักคือ raycast: โมเดลมีท่อรวมก้อนละล้านกว่าสามเหลี่ยม ตรวจทุกการขยับเมาส์จะค้าง
//   -> ตรวจเฉพาะชิ้นเบา (<= HOVER_MAX_TRIS) ที่ความถี่จำกัด และวัดเวลาจริงของแต่ละครั้ง
//      ช้าก็ถ่างช่วงห่างออก ช้ามากติดกันก็ปิด hover ของโมเดลนั้นเอง (การคลิกเลือกเดิมไม่กระทบ)
//
// ภาพเท่านั้น: ไม่ส่งอะไรเข้า Socket.IO ไม่แตะ _original3DName ไม่แก้ชิ้นส่วนจริง (ไม่ scale/ไม่ย้าย)
// ============================================================
const QUALITY = (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ? 'low' : 'high';
const HOVER_MAX_TRIS = 100000;                          // ชิ้นที่หนักกว่านี้ไม่เข้าร่วม hover
const HOVER_INTERVAL = QUALITY === 'low' ? 0.12 : 0.066; // วินาทีระหว่างการ raycast (เริ่มต้น ~8 / ~15 ครั้งต่อวินาที)
const HOVER_SLOW_MS = 6;                                // cast ที่ช้ากว่านี้ -> ถ่างช่วงห่างเป็นสองเท่า
const HOVER_STOP_MS = 25;                               // ช้ากว่านี้ติดกัน HOVER_STOP_STRIKES ครั้ง -> ปิด hover
const HOVER_STOP_STRIKES = 3;
const HOVER_MAX_BACKOFF = 8;
const HOVER_OPACITY = 0.3;
const POP_DURATION = 0.25;
const POP_SCALE = 0.08;                                 // 1 -> 1.08 -> 1

const hoverRaycaster = new THREE.Raycaster();           // แยกจาก raycaster กลาง ไม่ไปทับสถานะของตัวเลือกชิ้น
const _hvNDC = new THREE.Vector2();
const _hvCamMat = new THREE.Matrix4();
const _hvHits = [];
const _popPivot = new THREE.Matrix4();
const _popCenter = new THREE.Vector3();

// ---------- เมชซ้อนทับ (hover ค้างอยู่ / pop ชั่วคราว) ----------
const hoverGeoPlaceholder = new THREE.BufferGeometry();
function makeOverlay(color) {
    const m = new THREE.Mesh(hoverGeoPlaceholder, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2   // ลอยเหนือผิวชิ้นจริงนิดเดียว กัน z-fight
    }));
    m.visible = false;
    m.matrixAutoUpdate = false;     // เรากำหนด matrix เอง = matrixWorld ของชิ้นที่ครอบ
    m.frustumCulled = false;
    m.renderOrder = 10;
    m.userData.gfOverlay = true;
    m.raycast = () => {};           // ไม่ให้ใครชี้โดนตัวซ้อนทับ
    scene.add(m);
    return m;
}
const hoverOverlay = makeOverlay(0x22d3ee);
const popOverlay = makeOverlay(0xbaf3ff);

// ---------- ป้ายชื่อตามเมาส์ (HTML ไม่ใช่ title ของเบราว์เซอร์) ----------
const hoverTip = document.createElement('div');
hoverTip.id = 'gf-hover-tip';
hoverTip.style.cssText = 'position:fixed;left:0;top:0;z-index:40;pointer-events:none;display:none;opacity:0;' +
    'transition:opacity 150ms;max-width:260px;padding:6px 10px;border-radius:10px;' +
    'background:rgba(15,23,42,0.82);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);' +
    'border:1px solid rgba(34,211,238,0.45);color:#e2e8f0;font-family:inherit;font-size:12px;line-height:1.4;';
const hoverTipName = document.createElement('div');
hoverTipName.style.cssText = 'font-weight:600;';
const hoverTipHint = document.createElement('div');
hoverTipHint.style.cssText = 'font-size:11px;opacity:0.7;';
hoverTipHint.textContent = 'คลิกดูข้อมูล · ดับเบิลคลิกเพื่อโฟกัส';
hoverTip.appendChild(hoverTipName);
hoverTip.appendChild(hoverTipHint);
document.body.appendChild(hoverTip);

// ---------- รายการชิ้นที่เข้าร่วม hover ----------
let hoverModel = null, hoverList = [];
const hoverByUuid = new Map();
function rebuildHoverList() {
    hoverModel = factoryModel;
    for (const ov of [hoverOverlay, popOverlay]) { ov.visible = false; ov.material.opacity = 0; ov.geometry = hoverGeoPlaceholder; }
    const cancelOldPop = activeTweens.get('gf-pop'); if (cancelOldPop) cancelOldPop();
    popSrc = null;
    hoverList = [];
    hoverByUuid.clear();
    if (!factoryModel) return;
    factoryModel.traverse(c => {
        if (!c.isMesh || c.isSkinnedMesh || c.isInstancedMesh || !c.geometry) return;
        const g = c.geometry;
        const count = g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
        const tris = count / 3;
        if (tris === 0 || tris > HOVER_MAX_TRIS) return;
        hoverList.push(c);
        hoverByUuid.set(c.uuid, c);
    });
}

// ---------- สถานะ hover ----------
let hoverMesh = null;
let hoverX = 0, hoverY = 0, hoverIn = false, hoverDirty = false, hoverButtons = 0, hoverTimer = 0;
let hoverBackoff = 1, hoverSlowStrikes = 0, hoverDisabled = false;
let hoverCursorSet = false, hoverTipW = 0, hoverTipH = 0, lastSelUuid = null, popSrc = null;

function canHover() {
    return !!factoryModel && !lobbyActive && !measureMode && !radiusPickActive && !markerPlaceMode && !markerMove &&
        !window.AEC_XR_ACTIVE && !isEditingActive();
}

function setHoverCursor(on) {
    const cv = renderer.domElement;
    if (on) { if (cv.style.cursor === '') { cv.style.cursor = 'pointer'; hoverCursorSet = true; } }
    else if (hoverCursorSet) { if (cv.style.cursor === 'pointer') cv.style.cursor = ''; hoverCursorSet = false; }
}

function hoverLabel(mesh) {
    const key = resolveDatabaseKey(mesh, mesh.name);
    const d = workflowDatabase[key];
    return (d && d.name && key !== 'default') ? d.name : (mesh._original3DName || mesh.name || 'ชิ้นส่วน');
}

function setHover(mesh) {
    hoverMesh = mesh;
    if (mesh) {
        if (hoverOverlay.geometry !== mesh.geometry) hoverOverlay.geometry = mesh.geometry;
        hoverOverlay.visible = true;
        hoverTipName.textContent = hoverLabel(mesh);
        hoverTip.style.display = 'block';
        hoverTipW = hoverTip.offsetWidth; hoverTipH = hoverTip.offsetHeight;   // อ่านขนาดตอนข้อความเปลี่ยนเท่านั้น ไม่อ่านทุกเฟรม
        hoverTip.style.opacity = '1';
        setHoverCursor(true);
    } else {
        hoverTip.style.opacity = '0';
        hoverTip.style.display = 'none';
        setHoverCursor(false);
    }
}
function clearHover() { if (hoverMesh) setHover(null); }

function adaptHoverCost(ms) {
    if (ms > HOVER_STOP_MS) { if (++hoverSlowStrikes >= HOVER_STOP_STRIKES) { hoverDisabled = true; clearHover(); } }
    else hoverSlowStrikes = 0;
    if (ms > HOVER_SLOW_MS) hoverBackoff = Math.min(hoverBackoff * 2, HOVER_MAX_BACKOFF);
    else if (ms < HOVER_SLOW_MS / 3 && hoverBackoff > 1) hoverBackoff = Math.max(1, hoverBackoff / 2);
}

function castHover() {
    if (!hoverList.length) return null;     // ไม่มีชิ้นเบาให้ตรวจ (โมเดลว่าง/ยังโหลดไม่เสร็จ) ไม่ต้องยิงเปล่า
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return hoverMesh;
    _hvNDC.set(((hoverX - rect.left) / rect.width) * 2 - 1, -((hoverY - rect.top) / rect.height) * 2 + 1);
    hoverRaycaster.setFromCamera(_hvNDC, camera);
    _hvHits.length = 0;
    const t0 = performance.now();
    hoverRaycaster.intersectObjects(hoverList, false, _hvHits);
    adaptHoverCost(performance.now() - t0);
    return _hvHits.length ? _hvHits[0].object : null;
}

// ---------- pop ตอนเลือกชิ้น: 1 -> 1.08 -> 1 (outBack ขาขึ้น, outCubic ขาลง) ----------
// ย่อ/ขยายที่เมชซ้อนทับ รอบจุดกึ่งกลางกล่องของชิ้น — ชิ้นจริงไม่ถูก scale เพราะ pivot ของชิ้นในไฟล์โมเดลไม่แน่นอน
function popBump(t) { return t < 0.4 ? Ease.outBack(t / 0.4) : 1 - Ease.outCubic((t - 0.4) / 0.6); }
function startPop(mesh) {
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    g.boundingBox.getCenter(_popCenter);
    popSrc = mesh;
    popOverlay.geometry = g;
    popOverlay.visible = true;
    tween({
        key: 'gf-pop', duration: POP_DURATION, ease: t => t,
        onUpdate(t) {
            const k = 1 + POP_SCALE * popBump(t);
            _popPivot.makeScale(k, k, k);
            const te = _popPivot.elements;
            te[12] = _popCenter.x * (1 - k); te[13] = _popCenter.y * (1 - k); te[14] = _popCenter.z * (1 - k);
            popOverlay.matrix.copy(popSrc.matrixWorld).multiply(_popPivot);
            popOverlay.matrixWorldNeedsUpdate = true;
            popOverlay.material.opacity = 0.55 * (1 - t);
        },
        onDone() { popOverlay.visible = false; popOverlay.material.opacity = 0; popSrc = null; }
    });
}

// ---------- อีเวนต์ (เก็บไว้ถอดตอน dispose) ----------
const hoverListeners = [];
function onHover(target, type, fn) { target.addEventListener(type, fn); hoverListeners.push(() => target.removeEventListener(type, fn)); }
onHover(renderer.domElement, 'pointermove', (e) => {
    if (e.pointerType === 'touch') return;          // จอสัมผัสไม่มี hover: แตะ = เลือกเลย (pop ทำงานผ่านการเลือก)
    hoverX = e.clientX; hoverY = e.clientY; hoverButtons = e.buttons; hoverIn = true; hoverDirty = true;
});
onHover(renderer.domElement, 'pointerleave', () => { hoverIn = false; clearHover(); });
onHover(renderer.domElement, 'pointerdown', () => { hoverButtons = 1; clearHover(); });   // เริ่มลากกล้อง
onHover(renderer.domElement, 'pointerup', () => { hoverButtons = 0; hoverDirty = true; });

const removeHoverTicker = addTicker((dt) => {
    if (hoverModel !== factoryModel) {              // โมเดลถูกเปลี่ยน/ยังไม่โหลด: ตั้งต้นใหม่
        clearHover(); rebuildHoverList();
        hoverDisabled = false; hoverSlowStrikes = 0; hoverBackoff = 1;
    }
    if (selection.uuid !== lastSelUuid) {           // ชิ้นถูกเลือกด้วยทางไหนก็ตาม (คลิก/รายการ/QR/เดินชน)
        lastSelUuid = selection.uuid;
        const m = lastSelUuid ? hoverByUuid.get(lastSelUuid) : null;
        if (m) startPop(m);
    }

    hoverTimer = Math.min(hoverTimer + dt, 1);
    if (hoverIn && !_hvCamMat.equals(camera.matrixWorld)) { _hvCamMat.copy(camera.matrixWorld); hoverDirty = true; }   // กล้องขยับ = ใต้เมาส์เปลี่ยน
    if (!canHover() || hoverDisabled || hoverButtons !== 0 || !hoverIn) {
        clearHover();
    } else if (hoverDirty && hoverTimer >= HOVER_INTERVAL * hoverBackoff) {
        hoverTimer = 0; hoverDirty = false;
        const m = castHover();
        if (m !== hoverMesh) setHover(m);
    }

    const mat = hoverOverlay.material;
    mat.opacity = THREE.MathUtils.damp(mat.opacity, hoverMesh ? HOVER_OPACITY : 0, 14, dt);
    if (hoverMesh) { hoverOverlay.matrix.copy(hoverMesh.matrixWorld); hoverOverlay.matrixWorldNeedsUpdate = true; }
    else if (mat.opacity < 0.01) { mat.opacity = 0; hoverOverlay.visible = false; }

    if (hoverMesh) {                                // ป้ายตามเมาส์ (ชิดขอบจอแล้วพลิกไปอีกด้าน)
        const x = hoverX + 14 + hoverTipW > window.innerWidth ? hoverX - 14 - hoverTipW : hoverX + 14;
        const y = hoverY + 18 + hoverTipH > window.innerHeight ? hoverY - 18 - hoverTipH : hoverY + 18;
        hoverTip.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    }
}, 'gf-hover');

// ปล่อยทุกอย่างที่ข้อนี้สร้าง (เรียกตอนปิดโลก/เปลี่ยนห้อง) — ไม่แตะ geometry ของโมเดล เพราะเป็นของโมเดล
function disposeHoverFeedback() {
    removeHoverTicker();
    const cancelPop = activeTweens.get('gf-pop'); if (cancelPop) cancelPop();
    hoverListeners.forEach(off => off());
    hoverListeners.length = 0;
    clearHover();
    scene.remove(hoverOverlay); scene.remove(popOverlay);
    hoverOverlay.material.dispose(); popOverlay.material.dispose();
    hoverGeoPlaceholder.dispose();
    hoverTip.remove();
    hoverList = []; hoverByUuid.clear(); hoverModel = null; popSrc = null;
}
window.AecGameFeel = Object.assign(window.AecGameFeel || {}, { disposeHover: disposeHoverFeedback });
// === END GAME FEEL hover ===

// ============================================================
// === GAME FEEL === lifecycle (ข้อ 4: dispose / resize / context-loss)
//
// - dispose: ล้าง geometry + วัสดุ + "texture" (เดิมสลับโมเดลแล้ว texture ค้างบน GPU) และปล่อย GPU ตอนปิดหน้า
//   (เฉพาะ pagehide ที่ไม่ใช่ bfcache — ถ้าหน้าถูกเก็บไว้กลับมาใช้ได้ ห้ามทำลายโลก)
// - resize: ตัวกันซ้ำอยู่ที่ fitRendererToContainer() (resize + ResizeObserver ยิงคู่กัน เดิม setSize ซ้ำ)
//   และตามการเปลี่ยน DPR (ย้ายจอ/ซูมเบราว์เซอร์)
// - context-loss: three r128 กู้ context เองได้ (render() คืนค่าเงียบๆ ระหว่างหาย) แต่ผู้ใช้เห็นจอค้างโดยไม่รู้สาเหตุ
//   และถ้า GPU หลุดซ้ำๆ (โมเดลใหญ่เกินกำลัง) จะวนไม่จบ -> แจ้งผู้ใช้ + ปุ่มโหลดใหม่ + นับครั้งที่หลุด
// ไม่แตะ Socket.IO / การล็อกโมเดล / auth — โลกฝั่งเซิร์ฟเวอร์ยังเชื่อมต่ออยู่ตามเดิมระหว่างกราฟิกหาย
// ============================================================
let worldDisposed = false;
const disposers = [];
function registerDisposer(fn, label) { disposers.push({ fn, label }); }

function disposeMaterialDeep(m) {
    if (!m) return;
    for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); }
    if (m.uniforms) for (const k in m.uniforms) { const u = m.uniforms[k]; if (u && u.value && u.value.isTexture) u.value.dispose(); }
    if (m.dispose) m.dispose();
}
// ล้างทุกอย่างใต้ root: geometry, skeleton, วัสดุ และ texture ที่วัสดุถืออยู่ (เรียกซ้ำได้ ปลอดภัย)
function disposeObjectDeep(root) {
    if (!root) return;
    root.traverse(o => {
        if (o.geometry && o.geometry.dispose) o.geometry.dispose();
        if (o.skeleton && o.skeleton.dispose) o.skeleton.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(disposeMaterialDeep);
    });
}

// ---------- context loss ----------
const CONTEXT_RELOAD_AFTER = 5;       // วินาที: กู้ไม่ได้ภายในเวลานี้ -> ขึ้นปุ่มโหลดใหม่
const CONTEXT_REPEAT_LIMIT = 3;       // หลุดครบนี้ภายใน CONTEXT_REPEAT_WINDOW วินาที = หลุดซ้ำ ไม่ใช่เหตุสุดวิสัยครั้งเดียว
const CONTEXT_REPEAT_WINDOW = 60;
let contextLost = false, contextLostFor = 0, contextLossTimes = [];
let ctxBox = null, ctxText = null, ctxBtn = null;

function ensureContextBox() {
    if (ctxBox) return;
    ctxBox = document.createElement('div');
    ctxBox.id = 'gf-context-box';
    ctxBox.setAttribute('role', 'alert');
    ctxBox.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:60;display:none;' +
        'max-width:min(420px,calc(100vw - 32px));padding:14px 18px;border-radius:14px;text-align:center;' +
        'background:rgba(15,23,42,0.88);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);' +
        'border:1px solid rgba(245,158,11,0.6);color:#e2e8f0;font-family:inherit;font-size:14px;line-height:1.5;';
    ctxText = document.createElement('div');
    ctxBtn = document.createElement('button');
    ctxBtn.type = 'button';
    ctxBtn.textContent = 'โหลดหน้าใหม่';
    ctxBtn.style.cssText = 'display:none;margin-top:10px;padding:8px 16px;border-radius:10px;border:0;cursor:pointer;' +
        'background:#f59e0b;color:#111827;font-family:inherit;font-weight:600;font-size:13px;';
    ctxBtn.addEventListener('click', () => window.location.reload());
    ctxBox.appendChild(ctxText);
    ctxBox.appendChild(ctxBtn);
    document.body.appendChild(ctxBox);
}
function showContextBox(text, withReload) {
    ensureContextBox();
    ctxText.textContent = text;
    ctxBtn.style.display = withReload ? 'inline-block' : 'none';
    ctxBox.style.display = 'block';
}
function hideContextBox() { if (ctxBox) ctxBox.style.display = 'none'; }

const MSG_LOST = '⚠️ กราฟิกขัดข้อง กำลังกู้คืนภาพ… ระบบยังเชื่อมต่ออยู่ ไม่ต้องรีเฟรช';
const MSG_STUCK = '⚠️ กู้คืนภาพไม่สำเร็จ ลองโหลดหน้าใหม่ (ข้อมูลที่บันทึกไว้แล้วไม่หาย)';
const MSG_REPEAT = '⚠️ กราฟิกขัดข้องซ้ำหลายครั้ง อาจเพราะโมเดลใหญ่เกินกำลังการ์ดจอ ลองปิดแท็บอื่นแล้วโหลดหน้าใหม่';

function onContextLost(e) {
    if (worldDisposed) return;
    e.preventDefault();             // จำเป็นต่อการกู้คืน (three ทำให้แล้ว ทำซ้ำไม่เสียหาย)
    contextLost = true; contextLostFor = 0;
    const now = Date.now();
    contextLossTimes.push(now);
    contextLossTimes = contextLossTimes.filter(t => now - t < CONTEXT_REPEAT_WINDOW * 1000);
    const repeated = contextLossTimes.length >= CONTEXT_REPEAT_LIMIT;
    showContextBox(repeated ? MSG_REPEAT : MSG_LOST, repeated);
}
function onContextRestored() {
    if (worldDisposed) return;
    contextLost = false;
    hideContextBox();
    lastFitW = 0;                   // บังคับจัดขนาดใหม่ เผื่อหน้าต่างเปลี่ยนขนาดระหว่างที่กราฟิกหาย
    fitRendererToContainer();
    safeCall(() => mpAppendChat({ name: 'ระบบกราฟิก', color: '#22c55e', text: '✅ กู้คืนภาพแล้ว' }), 'context-restored-chat');
}
renderer.domElement.addEventListener('webglcontextlost', onContextLost);
renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

const removeContextTicker = addTicker((dt) => {
    if (!contextLost) return;
    contextLostFor += dt;
    if (contextLostFor >= CONTEXT_RELOAD_AFTER && ctxBtn.style.display === 'none') showContextBox(MSG_STUCK, true);
}, 'gf-context');

// ---------- DPR (ย้ายจอที่ความละเอียดต่างกัน) ----------
let dprMq = null, dprHandler = null;
function unwatchDpr() {
    if (!dprMq || !dprHandler) return;
    if (dprMq.removeEventListener) dprMq.removeEventListener('change', dprHandler);
    else if (dprMq.removeListener) dprMq.removeListener(dprHandler);
    dprMq = null; dprHandler = null;
}
function watchDpr() {               // media query แบบ resolution ยิงครั้งเดียวต่อค่า DPR -> ต้องตั้งใหม่หลังทุกครั้งที่เปลี่ยน
    if (typeof window.matchMedia !== 'function') return;
    dprMq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
    dprHandler = () => { fitRendererToContainer(); unwatchDpr(); watchDpr(); };
    if (dprMq.addEventListener) dprMq.addEventListener('change', dprHandler);
    else if (dprMq.addListener) dprMq.addListener(dprHandler);
}
watchDpr();

// ---------- ปล่อยทั้งโลก ----------
function disposeWorld() {
    if (worldDisposed) return;
    worldDisposed = true;           // ตั้งก่อนเสมอ: animate() หยุดเรียกตัวเอง และ handler ของ context-loss เงียบ (forceContextLoss จะยิง event)
    for (let i = disposers.length - 1; i >= 0; i--) safeCall(disposers[i].fn, 'dispose:' + disposers[i].label);
    safeCall(() => activeTweens.forEach(cancel => cancel()), 'dispose:tweens');
    tickers.clear();
    unwatchDpr();
    safeCall(() => {
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
    }, 'dispose:context-listeners');
    if (ctxBox) { ctxBox.remove(); ctxBox = null; }
    safeCall(() => controls.dispose(), 'dispose:controls');
    safeCall(() => { disposeObjectDeep(scene); scene.clear(); }, 'dispose:scene');
    safeCall(() => renderer.dispose(), 'dispose:renderer');
    safeCall(() => renderer.forceContextLoss(), 'dispose:forceContextLoss');   // คืน GPU ทันที ไม่รอ GC (สำคัญตอนฝัง iframe หลายหน้า)
    safeCall(() => renderer.domElement.remove(), 'dispose:canvas');
}
registerDisposer(() => window.AecGameFeel.disposeHover(), 'hover');
window.AecGameFeel = Object.assign(window.AecGameFeel || {}, { disposeWorld, registerDisposer });
// persisted=true คือหน้าถูกเก็บเข้า bfcache เพื่อกลับมาใช้ใหม่ ห้ามทำลาย
window.addEventListener('pagehide', (e) => { if (!e.persisted) disposeWorld(); });
// === END GAME FEEL lifecycle ===

// ============================================================
// === GAME FEEL === atmosphere (ข้อ 5: tone mapping)
//
// เลือก ACESFilmic exposure 1.0 โดยวัดเป็นตัวเลขกับสูตร GLSL จริงของ three r128 ก่อน (ตัวเลขด้านล่างคำนวณด้วยสูตรเดียวกับ shader ของ three ที่ใช้งานจริง ไม่ใช่การประมาณ):
//   - ความสว่าง "ไม่มืดลง": เทากลาง 128 -> 141, 159 -> 174 ; ส่วนที่เดิมสว่างล้นเป็นขาว 255 ถูกกดลงมามีรายละเอียด (~236)
//   - ราคาที่จ่าย: สีอิ่มจัดซีดลงในจุดที่โดนแสงเต็ม (เหลืองก๊าซ sat 0.95 -> 0.61, เขียว 0.85 -> 0.54, เฉดเขียวเบี่ยง ~11-15°)
//     ยิ่งเพิ่ม exposure ยิ่งซีด (1.6 -> เหลือง 0.47) จึงไม่ให้เกิน 1.0 โดยปริยาย และเปิดสวิตช์ปิด/ปรับไว้ให้เทียบ A/B
//   - Reinhard ไม่ดีกว่า (ภาพหม่นลงชัด ขาวนวล 255 -> 202)
//
// ไม่ได้เพิ่ม fog และไม่เปิดเงา (ตั้งใจ):
//   - fog: ฉากนี้ไม่มีอะไรอยู่ "ไกลกว่าโรงงาน" ให้จางเลย (ท้องฟ้าเป็น shader ไม่รับ fog, พื้นเป็นระนาบใส) ถ้าให้ fog ไม่กระทบโมเดล
//     ต้องตั้งระยะเริ่มให้พ้นโรงงานเสมอ ซึ่งเท่ากับไม่มีผลอะไร ส่วนถ้าให้กระทบ ก็คือสิ่งที่เคยทำให้ภาพมืด/จาง
//     ตอนซูมออก (ดูคอมเมนต์ "ไม่ใส่ fog แล้ว" ด้านบน) จึงคงการตัดสินใจเดิมไว้
//   - เงา: ต้องเรนเดอร์โมเดลซ้ำอีกรอบทุกเฟรม โมเดลมี ~18.5M สามเหลี่ยม (98% ในท่อรวม 15 ก้อน) = ครึ่งหนึ่งของ fps หาย
//     ตัวละครมีเงาวงกลมใต้เท้าอยู่แล้ว
//
// r128 ฝัง tone mapping เป็น #define ตอนคอมไพล์ shader สลับตอนรันไม่ได้ฟรี ต้องสั่ง needsUpdate ให้ทุกวัสดุ
// -> ตั้งค่าตอนเริ่มจาก URL (ก่อนเฟรมแรก ไม่มีต้นทุน) และมี AecGameFeel.setToneMapping() สำหรับสลับตอนรัน (สะดุดครั้งเดียว)
//   ?tonemap=off          ปิด
//   ?tonemap=aces&exposure=0.9   เปิดและปรับ exposure (0.5-1.5)
// ============================================================
const TONE_EXPOSURE_MIN = 0.5, TONE_EXPOSURE_MAX = 1.5;
let toneMode = 'off';

function applyToneMapping(mode, exposure) {
    toneMode = (mode === 'off') ? 'off' : 'aces';
    renderer.toneMapping = toneMode === 'aces' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    const ex = Number(exposure);
    renderer.toneMappingExposure = (exposure !== undefined && exposure !== null && exposure !== '' && isFinite(ex))
        ? THREE.MathUtils.clamp(ex, TONE_EXPOSURE_MIN, TONE_EXPOSURE_MAX) : 1.0;
    if (renderer.info.render.frame > 0) {           // เคยวาดไปแล้ว: วัสดุที่คอมไพล์ไว้ต้องคอมไพล์ใหม่
        scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
    }
}

// ป้ายชื่อ/ตัวเลข/วงโซน/เส้นวัด/หมุด/เมชซ้อนทับ เป็น "UI ในฉาก" สีต้องออกตรงตามที่ตั้ง ไม่ควรถูก tone mapping กดความสว่างหรือทำให้ซีด
// มีจุดสร้างกระจายกว่า 20 จุด จึงครอบคลาสวัสดุสามชนิดนี้ให้ toneMapped=false ตั้งแต่สร้าง แทนการไล่แก้ทีละจุด
// (วัสดุของโมเดลโรงงานเป็น Standard/Physical จึงไม่ถูกแตะ; ไฟล์ที่เป็น unlit ก็ถือเป็นสีคงที่ตามเจตนาอยู่แล้ว)
function exemptMaterialFromToneMapping(name) {
    const Base = THREE[name];
    if (!Base || Base.gfUntoned) return;
    const Sub = class extends Base { constructor(params) { super(params); this.toneMapped = false; } };
    Sub.gfUntoned = true;
    THREE[name] = Sub;
}
['SpriteMaterial', 'MeshBasicMaterial', 'LineBasicMaterial'].forEach(n => safeCall(() => exemptMaterialFromToneMapping(n), 'tone-exempt:' + n));

// ของที่ถูกสร้างไปแล้วก่อนถึงตรงนี้ (เช่นเมชซ้อนทับของข้อ 3) กวาดครั้งเดียว — ข้ามโมเดลโรงงาน
(function exemptExisting(o) {
    for (const c of o.children) {
        if (c === factoryModel) continue;
        if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => {
            if (m.isSpriteMaterial || m.isMeshBasicMaterial || m.isLineBasicMaterial) m.toneMapped = false;
        });
        if (c.children.length) exemptExisting(c);
    }
})(scene);
skyDome.material.toneMapped = false;    // ท้องฟ้าเป็น shader เขียนเอง ไม่เรียกใช้ tone mapping อยู่แล้ว ปิดไว้ไม่ให้คอมไพล์ฟังก์ชันที่ไม่ได้ใช้

(function initToneMapping() {
    let mode = 'aces', exposure;
    try {
        const q = new URLSearchParams(window.location.search);
        if (q.get('tonemap') === 'off') mode = 'off';
        if (q.has('exposure')) exposure = q.get('exposure');
    } catch (e) { /* ใช้ค่าเริ่มต้น */ }
    applyToneMapping(mode, exposure);
})();

window.AecGameFeel = Object.assign(window.AecGameFeel || {}, {
    setToneMapping: applyToneMapping,
    getToneMapping: () => ({ mode: toneMode, exposure: renderer.toneMappingExposure })
});
// === END GAME FEEL atmosphere ===

// ============================================================
// === GAME FEEL === HUD (ข้อ 6: มาตรความเสี่ยง / การ์ดเป้าหมาย / toast)
//
// เป็น HTML ซ้อนบนฉาก (ไม่ใช่ข้อความ 3D) อยู่ใน canvas-container เพื่อให้ตามขนาดพื้นที่ 3D
// ตำแหน่ง: มุมขวาบนถูก view-dock/top-zoom จองไว้ และ tour-exit ใช้มุมซ้ายบนตอนเต็มจอ จึงรวมมาตรความเสี่ยง + การ์ดเป้าหมาย
// เป็นกองเดียวที่ซ้ายบน (เลื่อนลงเองเมื่อมีแบนเนอร์ฉุกเฉิน/โหมดเต็มจอ) และ toast ไว้กลางล่างเหนือ plant-dock
//
// ข้อมูลทุกอย่างมาจากของจริงที่มีอยู่แล้ว ไม่แต่งเนื้อหา:
//   - ความเสี่ยง  <- alerts ใน plant_update (critical/warning) ค่าที่แสดงไล่ตาม (damp) ไม่กระโดด
//   - เป้าหมาย    <- การเรียกรวมพล (emergency_called) ระบบยังไม่มี "สถานการณ์/เป้าหมายแบบมีเวลา" ให้ดึง จึงทำ API รองรับไว้
//                    (AecHud.setObjective({ seconds }) แสดงแถบนับถอยหลัง) แต่เนื้อหาสถานการณ์เป็นเรื่องที่ทีมต้องกำหนดเอง
//   - toast       <- เข้า/ออกโลก, ล็อกโมเดล, เหตุฉุกเฉิน, ไม่มีสิทธิ์ (ต่อสายจากตัวจัดการ socket เดิมทีละบรรทัด)
//
// เวลาของ toast/เป้าหมายนับด้วย ticker (หยุดเมื่อแท็บซ่อน) ไม่ใช้ setTimeout — toast จะไม่หมดอายุระหว่างที่ไม่มีใครเห็น
// ภาพล้วน: ไม่ส่งอะไรเข้า Socket.IO; ข้อความจากผู้เล่นอื่นใส่ด้วย textContent เท่านั้น
// โหมด viewer (ฝังใน iframe) ไม่แสดง HUD เพราะพื้นที่เล็กและไม่ใช่ประสบการณ์ผู้เล่น
// ============================================================
const HUD_TOAST_LIFE = 3;            // วินาที (ตามสเปก)
const HUD_ALARM_LIFE = 6;            // เหตุฉุกเฉิน/วิกฤตต้องให้อ่านทัน จึงค้างนานกว่า
const HUD_ANIM = 0.2;                // slide-in/out 200 ms
const HUD_TOAST_MAX = 4;
const HUD_TEXT_PERIOD = 0.25;        // อัปเดตข้อความ ~4 ครั้ง/วินาที (แถบ/สีอัปเดตทุกเฟรม)
const HUD_RISK_LAMBDA = 3;           // ความเร็วที่มาตรไล่ตามค่าจริง (~1 วินาทีถึงนิ่ง)
const HUD_ARRIVE_DIST = 8;           // ม. ถือว่าถึงจุดรวมพล
const HUD_CRIT_COOLDOWN_MS = 30000;  // วิกฤตเรื่องเดิมที่กระพริบเข้าออกเส้นเกณฑ์ ไม่เด้ง toast ซ้ำถี่กว่านี้
const HUD_KINDS = { info: '#38bdf8', success: '#22c55e', warn: '#f59e0b', alarm: '#ef4444' };
const RISK_TEXT = ['ปกติ', 'เฝ้าระวัง', 'วิกฤต'];

const hudNoop = { toast() {}, setObjective() {}, clearObjective() {}, setPlantAlerts() {}, onEmergencyCall() {}, getState: () => null };
let hudDisposed = false;
let hudStyleEl = null, hudStack = null, hudRiskEl = null, hudRiskBar = null, hudRiskLabel = null, hudRiskValue = null;
let hudObjEl = null, hudObjTitle = null, hudObjDetail = null, hudObjBar = null, hudToastBox = null;

function hudMk(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
}

// ---------- ความเสี่ยง ----------
// แถบสีตามอาการที่แย่ที่สุด จำนวนที่เกิดขึ้นขยับค่าในแถบนั้น: ปกติ ~0.08 | เฝ้าระวัง 0.50-0.62 | วิกฤต 0.75-1.0
function riskFromAlerts(alerts) {
    let crit = 0, warn = 0;
    for (let i = 0; i < alerts.length; i++) {
        if (alerts[i].level === 'critical') crit++; else if (alerts[i].level === 'warning') warn++;
    }
    if (crit) return Math.min(1, 0.75 + 0.08 * (crit - 1));
    if (warn) return Math.min(0.62, 0.5 + 0.04 * (warn - 1));
    return 0.08;
}
function riskLevelOf(v) { return v >= 0.66 ? 2 : v >= 0.33 ? 1 : 0; }
// เขียว (0) -> เหลืองอำพัน (0.5) -> แดง (1)
function riskColor(t) {
    const g = [34, 197, 94], a = [245, 158, 11], r = [239, 68, 68];
    const from = t < 0.5 ? g : a, to = t < 0.5 ? a : r, k = t < 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
    return 'rgb(' + Math.round(from[0] + (to[0] - from[0]) * k) + ',' + Math.round(from[1] + (to[1] - from[1]) * k) + ',' + Math.round(from[2] + (to[2] - from[2]) * k) + ')';
}
let riskTarget = 0.08, riskFill = 0.08, riskShown = -1, riskLevelShown = -1, plantSeen = false;
const critSeen = new Map();     // คีย์เรื่องวิกฤต -> เวลาที่แจ้งล่าสุด
let lastRiskLevel = 0;

// alert ของเครื่องมือมีค่าตัวเลขในวงเล็บท้ายข้อความ (เปลี่ยนทุกวินาที) ต้องตัดออกก่อนใช้เป็นคีย์ ไม่งั้นแจ้งซ้ำทุกรอบ
function alertKey(tag) { return String(tag).replace(/\s*\([^)]*\)\s*$/, ''); }

function hudSetPlantAlerts(alerts) {
    if (hudDisposed || !Array.isArray(alerts)) return;
    riskTarget = riskFromAlerts(alerts);
    const level = riskLevelOf(riskTarget), now = performance.now();
    if (plantSeen) {    // รอบแรกเป็นแค่ค่าตั้งต้น ไม่ toast เรื่องที่ค้างอยู่ก่อนเราเข้ามา
        for (let i = 0; i < alerts.length; i++) {
            if (alerts[i].level !== 'critical') continue;
            const key = alertKey(alerts[i].tag), last = critSeen.get(key);
            if (last === undefined || now - last > HUD_CRIT_COOLDOWN_MS) hudToast('🔴 ' + key, { kind: 'alarm' });
            critSeen.set(key, now);
        }
    } else {
        for (let i = 0; i < alerts.length; i++) if (alerts[i].level === 'critical') critSeen.set(alertKey(alerts[i].tag), now);
    }
    plantSeen = true;
    lastRiskLevel = level;
}

// ---------- toast ----------
const hudToasts = [];
function hudToast(text, opts) {
    if (hudDisposed || !hudToastBox || !text) return;
    const o = opts || {};
    const kind = HUD_KINDS[o.kind] ? o.kind : 'info';
    text = String(text).slice(0, 140);
    const key = kind + '|' + text;
    for (let i = 0; i < hudToasts.length; i++) {            // ข้อความเดิมซ้ำ -> นับ ×N และต่ออายุ ไม่เพิ่มแถว
        const t = hudToasts[i];
        if (t.key === key && !t.leaving) { t.count++; t.nEl.textContent = '×' + t.count; t.life = t.maxLife; return; }
    }
    let active = 0;
    for (let i = 0; i < hudToasts.length; i++) if (!hudToasts[i].leaving) active++;
    for (let i = 0; i < hudToasts.length && active >= HUD_TOAST_MAX; i++) {
        if (!hudToasts[i].leaving) { hudStartLeave(hudToasts[i]); active--; }
    }
    const el = hudMk('div', 'gf-panel gf-toast');
    el.style.setProperty('--k', HUD_KINDS[kind]);
    if (kind === 'alarm') el.setAttribute('role', 'alert');
    const textEl = hudMk('span', '', text), nEl = hudMk('span', 'gf-n', '');
    el.appendChild(textEl); el.appendChild(nEl);
    hudToastBox.appendChild(el);
    void el.offsetWidth;                                     // บังคับ layout หนึ่งครั้งเพื่อให้ transition slide-in เริ่มจากสถานะแรก
    el.classList.add('in');
    const life = o.life || (kind === 'alarm' ? HUD_ALARM_LIFE : HUD_TOAST_LIFE);
    hudToasts.push({ el, nEl, key, count: 1, life, maxLife: life, leaving: false });
}
function hudStartLeave(t) {
    t.leaving = true; t.life = HUD_ANIM;
    t.el.classList.remove('in'); t.el.classList.add('out');
}

// ---------- เป้าหมาย ----------
let hudObj = null, hudObjTextTimer = 0, hudObjTitleShown = '', hudObjDetailShown = '', hudObjShown = false;
function fmtClock(sec, countdown) { sec = Math.max(0, countdown ? Math.ceil(sec) : Math.floor(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

// o: { id, title, detail, seconds?, sinceEpoch?, target?: {x,z}, doneTitle?, onExpire? }
function hudSetObjective(o) {
    if (hudDisposed || !hudObjEl || !o || !o.title) return;
    let startedAt = performance.now();
    if (o.sinceEpoch) {                                       // นับต่อจากเวลาที่เซิร์ฟเวอร์เริ่ม ถ้านาฬิกาเครื่องเพี้ยนมากให้นับจากตอนนี้
        const el = Date.now() - o.sinceEpoch;
        if (el >= 0 && el < 6 * 3600 * 1000) startedAt -= el;
    }
    hudObj = { id: o.id || 'default', title: o.title, detail: o.detail || '', seconds: o.seconds > 0 ? o.seconds : 0,
        startedAt, target: o.target || null, doneTitle: o.doneTitle || '✅ ถึงจุดหมายแล้ว', onExpire: o.onExpire || null, done: false, expired: false };
    hudObjEl.classList.remove('done', 'expired');
    hudObjEl.classList.toggle('timed', !!hudObj.seconds);
    hudObjEl.classList.add('on');
    hudObjTitleShown = hudObjDetailShown = '';
    hudObjTextTimer = HUD_TEXT_PERIOD;                        // เขียนข้อความทันทีในเฟรมนี้
}
function hudClearObjective(id) {
    if (!hudObj || (id && hudObj.id !== id)) return;
    hudObj = null;
    if (hudObjEl) hudObjEl.classList.remove('on', 'done', 'expired', 'timed');
}
// ต่อกับการเรียกรวมพลของจริง (applyEmergencyCall)
function hudOnEmergencyCall(call) {
    if (call) {
        hudSetObjective({ id: 'emergency', title: '🚨 ไปที่จุดรวมพล "' + call.name + '"', detail: 'สั่งโดย ' + (call.by || 'ระบบ'),
            sinceEpoch: call.at, target: { x: call.x, z: call.z }, doneTitle: '✅ ถึงจุดรวมพลแล้ว — รอคำสั่ง' });
        hudToast('🚨 เรียกรวมพล → ' + call.name, { kind: 'alarm' });
    } else if (hudObj && hudObj.id === 'emergency') {
        hudClearObjective('emergency');
        hudToast('ยกเลิกการเรียกรวมพลแล้ว', { kind: 'info' });
    }
}

// ---------- สร้าง DOM ----------
function hudBuild() {
    hudStyleEl = hudMk('style'); hudStyleEl.id = 'gf-hud-style';
    hudStyleEl.textContent = [
        '.gf-hud{position:absolute;z-index:66;pointer-events:none;font-family:inherit;color:#e2e8f0}',
        '.gf-panel{background:rgba(11,15,23,.72);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(28,37,49,.9);border-radius:12px}',
        '.gf-low .gf-panel,.gf-low.gf-panel{background:rgba(11,15,23,.9);backdrop-filter:none;-webkit-backdrop-filter:none}',
        '#gf-stack{left:14px;top:14px;width:min(270px,calc(100% - 28px));display:flex;flex-direction:column;gap:8px;transition:top .2s}',
        '#gf-stack.below{top:70px}',
        '#tour-exit.on ~ #gf-stack{top:58px}',
        '#tour-exit.on ~ #gf-stack.below{top:100px}',
        '#gf-risk{padding:7px 11px}',
        '.gf-risk-row{display:flex;justify-content:space-between;align-items:baseline;font-size:11px;font-weight:600;letter-spacing:.2px}',
        '.gf-risk-row b{font-size:12px}',
        '.gf-bar{height:6px;border-radius:3px;background:rgba(148,163,184,.25);margin-top:6px;overflow:hidden}',
        '.gf-bar i{display:block;height:100%;width:100%;transform-origin:left;will-change:transform}',
        '#gf-objective{padding:10px 12px;opacity:0;transform:translateY(-6px);transition:opacity .2s,transform .2s,border-color .2s;display:none}',
        '#gf-objective.on{display:block}',
        '#gf-objective.show{opacity:1;transform:none}',
        '.gf-obj-title{font-size:13px;font-weight:700;line-height:1.35}',
        '.gf-obj-detail{font-size:11.5px;opacity:.78;margin-top:2px;line-height:1.4}',
        '#gf-objective .gf-bar{display:none}#gf-objective.timed .gf-bar{display:block}',
        '#gf-objective .gf-bar i{background:#38bdf8}#gf-objective.expired .gf-bar i{background:#ef4444}',
        '#gf-objective.done{border-color:rgba(34,197,94,.7)}#gf-objective.expired{border-color:rgba(239,68,68,.7)}',
        '#gf-toasts{left:50%;bottom:64px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;width:min(420px,calc(100% - 28px))}',
        '.gf-toast{padding:8px 14px;font-size:12.5px;font-weight:600;line-height:1.4;display:flex;gap:8px;align-items:baseline;border-left:3px solid var(--k);max-width:100%;opacity:0;transform:translateY(10px);transition:opacity .2s,transform .2s}',
        '.gf-toast.in{opacity:1;transform:none}.gf-toast.out{opacity:0;transform:translateY(6px)}',
        '.gf-n{opacity:.7;font-size:11px}',
        '.gf-gone{display:none!important}',
        '@media (pointer:coarse){#gf-toasts{bottom:156px}}',     // เหนือจอยสติ๊ก/ปุ่มบนมือถือ
        '@media (prefers-reduced-motion:reduce){#gf-stack,#gf-objective,.gf-toast{transition:none}}'
    ].join('\n');
    document.head.appendChild(hudStyleEl);

    const low = QUALITY === 'low' ? ' gf-low' : '';
    hudStack = hudMk('div', 'gf-hud' + low); hudStack.id = 'gf-stack';
    hudRiskEl = hudMk('div', 'gf-panel'); hudRiskEl.id = 'gf-risk';
    hudRiskEl.setAttribute('role', 'meter');
    hudRiskEl.setAttribute('aria-label', 'ระดับความเสี่ยงของโรงงาน');
    hudRiskEl.setAttribute('aria-valuemin', '0'); hudRiskEl.setAttribute('aria-valuemax', '100');
    const row = hudMk('div', 'gf-risk-row');
    hudRiskLabel = hudMk('span', '', 'ความเสี่ยงโรงงาน');
    hudRiskValue = hudMk('b', '', RISK_TEXT[0]);
    row.appendChild(hudRiskLabel); row.appendChild(hudRiskValue);
    const bar = hudMk('div', 'gf-bar'); hudRiskBar = hudMk('i'); bar.appendChild(hudRiskBar);
    hudRiskEl.appendChild(row); hudRiskEl.appendChild(bar);

    hudObjEl = hudMk('div', 'gf-panel'); hudObjEl.id = 'gf-objective';
    hudObjTitle = hudMk('div', 'gf-obj-title'); hudObjDetail = hudMk('div', 'gf-obj-detail');
    const obar = hudMk('div', 'gf-bar'); hudObjBar = hudMk('i'); obar.appendChild(hudObjBar);
    hudObjEl.appendChild(hudObjTitle); hudObjEl.appendChild(hudObjDetail); hudObjEl.appendChild(obar);

    // มาตรความเสี่ยงโรงงานไม่แสดงแล้ว (ผู้ใช้ขอตัดออก — ซ้ำกับการ์ดสถานะโรงงาน/แถบแจ้งเหตุ) ตัวแปรยังอัปเดตได้ไม่พัง
    hudStack.appendChild(hudObjEl);
    hudToastBox = hudMk('div', 'gf-hud' + low); hudToastBox.id = 'gf-toasts';
    hudToastBox.setAttribute('aria-live', 'polite');
    canvasContainer.appendChild(hudStack);
    canvasContainer.appendChild(hudToastBox);
}

let removeHudTicker = () => {}, hudLobbyShown = null, hudBelowShown = null;
function hudTick(dt) {
    const lobby = !!lobbyActive;
    if (lobby !== hudLobbyShown) {                          // หน้าล็อบบี้มีหน้าจอของมันเอง ซ่อน HUD ไว้
        hudLobbyShown = lobby;
        hudStack.classList.toggle('gf-gone', lobby); hudToastBox.classList.toggle('gf-gone', lobby);
    }

    // มาตรไล่ตามค่าจริงนุ่มๆ; แตะ DOM เฉพาะตอนค่าเปลี่ยนจริง
    riskFill = Math.abs(riskFill - riskTarget) < 0.0015 ? riskTarget : THREE.MathUtils.damp(riskFill, riskTarget, HUD_RISK_LAMBDA, dt);
    if (riskFill !== riskShown) {
        riskShown = riskFill;
        hudRiskBar.style.transform = 'scaleX(' + riskFill.toFixed(3) + ')';
        hudRiskBar.style.background = riskColor(riskFill);
    }
    const lv = riskLevelOf(riskTarget);
    if (lv !== riskLevelShown) {
        riskLevelShown = lv;
        hudRiskValue.textContent = RISK_TEXT[lv];
        hudRiskValue.style.color = riskColor(lv === 0 ? 0 : lv === 1 ? 0.5 : 1);
        hudRiskEl.setAttribute('aria-valuenow', String(Math.round(riskTarget * 100)));
        hudRiskEl.setAttribute('aria-valuetext', RISK_TEXT[lv]);
    }

    // toast: นับถอยหลังด้วย dt (หยุดเองเมื่อแท็บซ่อน)
    for (let i = hudToasts.length - 1; i >= 0; i--) {
        const t = hudToasts[i];
        t.life -= dt;
        if (t.life > 0) continue;
        if (!t.leaving) hudStartLeave(t);
        else { t.el.remove(); hudToasts.splice(i, 1); }
    }

    // เป้าหมาย
    if (hudObj) {
        const now = performance.now();
        if (hudObj.seconds) {
            const remain = hudObj.seconds - (now - hudObj.startedAt) / 1000;
            hudObjBar.style.transform = 'scaleX(' + Math.max(0, Math.min(1, remain / hudObj.seconds)).toFixed(3) + ')';
            if (remain <= 0 && !hudObj.expired && !hudObj.done) {
                hudObj.expired = true;
                hudObjEl.classList.add('expired');
                hudToast('⏱ หมดเวลา: ' + hudObj.title, { kind: 'warn' });
                if (hudObj.onExpire) safeCall(hudObj.onExpire, 'hud-onExpire');
            }
        }
        hudObjTextTimer += dt;
        if (hudObjTextTimer >= HUD_TEXT_PERIOD) {
            hudObjTextTimer = 0;
            const o = hudObj;
            let dist = -1;
            if (o.target && avatarModel) dist = Math.hypot(avatarModel.position.x - o.target.x, avatarModel.position.z - o.target.z);
            if (dist >= 0 && dist <= HUD_ARRIVE_DIST && !o.done) {
                o.done = true;
                hudObjEl.classList.add('done');
                hudToast(o.doneTitle, { kind: 'success' });
            }
            const parts = [];
            if (o.detail) parts.push(o.detail);
            if (dist >= 0 && !o.done) parts.push('ห่าง ' + Math.round(dist) + ' ม.');
            if (o.seconds && !o.done) parts.push(o.expired ? 'หมดเวลา' : 'เหลือ ' + fmtClock(o.seconds - (now - o.startedAt) / 1000, true));
            else if (!o.seconds) parts.push('ผ่านไป ' + fmtClock((now - o.startedAt) / 1000));
            const title = o.done ? o.doneTitle : o.title, detail = parts.join(' · ');
            if (title !== hudObjTitleShown) { hudObjTitleShown = title; hudObjTitle.textContent = title; }
            if (detail !== hudObjDetailShown) { hudObjDetailShown = detail; hudObjDetail.textContent = detail; }
            if (!hudObjShown) { hudObjShown = true; hudObjEl.classList.add('show'); }
        }
    } else if (hudObjShown) {
        hudObjShown = false;
        hudObjEl.classList.remove('show');
    }

    // หลบแบนเนอร์ฉุกเฉินที่ลอยกลางบน (z สูงกว่า HUD) ไม่ให้บังการ์ดเป้าหมายตอนที่ต้องใช้มันที่สุด
    hudTextBelowTimer += dt;
    if (hudTextBelowTimer >= HUD_TEXT_PERIOD) {
        hudTextBelowTimer = 0;
        const ab = document.getElementById('alert-banner'), eb = document.getElementById('emergency-banner');
        const below = !!((ab && ab.style.display !== 'none') || (eb && eb.style.display !== 'none'));
        if (below !== hudBelowShown) { hudBelowShown = below; hudStack.classList.toggle('below', below); }
    }
}
let hudTextBelowTimer = 0;

function disposeHud() {
    if (hudDisposed) return;
    hudDisposed = true;
    removeHudTicker();
    hudToasts.length = 0;
    if (hudStyleEl) hudStyleEl.remove();
    if (hudStack) hudStack.remove();
    if (hudToastBox) hudToastBox.remove();
    hudObj = null;
}

if (VIEWER_MODE) {
    window.AecHud = hudNoop;
} else {
    hudBuild();
    removeHudTicker = addTicker(hudTick, 'gf-hud');
    registerDisposer(disposeHud, 'hud');
    window.AecHud = {
        toast: hudToast, setObjective: hudSetObjective, clearObjective: hudClearObjective,
        setPlantAlerts: hudSetPlantAlerts, onEmergencyCall: hudOnEmergencyCall,
        getState: () => ({ risk: riskTarget, fill: riskFill, level: riskLevelOf(riskTarget), toasts: hudToasts.length, objective: hudObj && hudObj.id })
    };
}
// === END GAME FEEL HUD ===

// ============================================================
// === GAME FEEL === danger (ข้อ 7: เอฟเฟกต์ความอันตราย — แบบ manual ผู้ใช้เปิด/ปิดเอง)
//
// ตั้งใจให้ "ไม่ผูกกับข้อมูลโรงงานอัตโนมัติ": ไม่มีอะไรเกิดขึ้นเองจึงไม่มีทางพังจากข้อมูลที่ขาด/เพี้ยน
// ผู้ใช้เลือกชิ้นส่วน แล้วกดปุ่มในแผงข้อมูล (ทำเครื่องหมายอันตราย / จำลองก๊าซรั่ว) และเปิด-ปิดทั้งหมดได้ที่แท็บเลเยอร์
// ค่าเปิด/ปิดจำไว้ในเครื่อง (localStorage) ส่วนเครื่องหมายเป็นของเซสชันนี้ — ไม่บันทึก ไม่กระจายผ่าน Socket.IO
// (ภาพล้วนเห็นเฉพาะเครื่องตัวเอง ตามกฎของ Game Feel) AecDanger.mark(uuid) เปิดไว้ให้บทเรียน/สถานการณ์ในอนาคตเรียกใช้
//
// ไม่แตะวัสดุของโมเดล (เหมือนข้อ 3): เมชแดงซ้อนทับที่ใช้ geometry ร่วมกับชิ้นจริง กะพริบ 1.5 Hz + วงแหวนบนพื้น
// ชิ้นหนัก (> HOVER_MAX_TRIS สามเหลี่ยม เช่นท่อรวมก้อนใหญ่) ห้ามวาดซ้ำ -> ใช้วงแหวน + ก๊าซที่ "จุดกลางจอ" แทนการเรืองทั้งชิ้น
// ก๊าซ = THREE.Points ก้อนเดียวใช้ pool ตายตัว (high 300 / low 80 อนุภาค) additive ไม่สร้างวัตถุใหม่ในลูป
// ============================================================
const DANGER_KEY = 'aec_layer_danger';
const DANGER_PULSE_HZ = 1.5;
const DANGER_MAX_MARKS = 12;
const DANGER_MAX_LEAKS = 4;
const LEAK_MAX_PARTICLES = QUALITY === 'low' ? 80 : 300;
const LEAK_LIFE_MIN = 1.4, LEAK_LIFE_MAX = 2.6;

let dangerEnabled = true;
try { dangerEnabled = localStorage.getItem(DANGER_KEY) !== 'off'; } catch (e) { /* ใช้ค่าเริ่มต้น */ }

// ---------- ทรัพยากรที่ใช้ร่วมกันทุกเครื่องหมาย (สร้างครั้งเดียว) ----------
const dangerMat = new THREE.MeshBasicMaterial({
    color: 0xff2a2a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
});
const dangerRingMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
const dangerRingGeo = new THREE.RingGeometry(0.82, 1, 48);
dangerRingGeo.rotateX(-Math.PI / 2);                         // วางราบกับพื้น

function makeSoftSprite() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext && c.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
}
const leakMap = makeSoftSprite();
const LK = LEAK_MAX_PARTICLES;
const lkPos = new Float32Array(LK * 3), lkCol = new Float32Array(LK * 3), lkVel = new Float32Array(LK * 3);
const lkAge = new Float32Array(LK).fill(1), lkLife = new Float32Array(LK).fill(1);   // age >= life = ว่าง
const leakGeo = new THREE.BufferGeometry();
leakGeo.setAttribute('position', new THREE.BufferAttribute(lkPos, 3).setUsage(THREE.DynamicDrawUsage));
leakGeo.setAttribute('color', new THREE.BufferAttribute(lkCol, 3).setUsage(THREE.DynamicDrawUsage));
const leakMat = new THREE.PointsMaterial({
    size: 0.5, map: leakMap, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, sizeAttenuation: true, toneMapped: false
});
const leakPoints = new THREE.Points(leakGeo, leakMat);
leakPoints.frustumCulled = false; leakPoints.visible = false; leakPoints.raycast = () => {};
leakPoints.userData.gfOverlay = true;
scene.add(leakPoints);

// ---------- เครื่องหมาย ----------
// mark: { uuid, mesh, parent, local(Vector3), floorDrop, radius, overlay|null, ring, leak, wx, wy, wz }
const dangerMarks = [];                     // ใช้อาร์เรย์ (วนซ้ำไม่สร้าง iterator ในลูป)
const dangerByUuid = new Map();
const leakList = [];                        // ใช้ซ้ำทุกเฟรม
const dangerRay = new THREE.Raycaster();
const _dgBox = new THREE.Box3(), _dgSize = new THREE.Vector3(), _dgC = new THREE.Vector3(), _dgV = new THREE.Vector3();
const _dgNDC = new THREE.Vector2(0, 0);
let dangerModel = null, dangerT = 0, lkRR = 0, lkCursor = 0, lkSpawnAcc = 0, lkDirty = false;
let dangerSelShown = undefined, dangerLblMark = '', dangerLblLeak = '';

function dangerToast(text, kind) {
    if (window.AecHud) window.AecHud.toast(text, { kind: kind || 'info' });
    else safeCall(() => mpAppendChat({ name: 'ระบบ', color: '#f59e0b', text }), 'danger-hint');
}
function dangerFindMesh(uuid) {
    let m = hoverByUuid.get(uuid) || null;
    if (!m && factoryModel) factoryModel.traverse(c => { if (!m && c.isMesh && c.uuid === uuid) m = c; });
    return m;
}

// จุดยึด: ชิ้นเบา = กึ่งกลางกล่องของชิ้น (ตามชิ้นเมื่อโมเดลถูกย้าย/ขยาย) ; ชิ้นหนัก = จุดกลางจอที่ชี้โดนชิ้นนั้น
function dangerMakeMark(mesh) {
    const light = hoverByUuid.has(mesh.uuid);
    let parent, local = new THREE.Vector3(), floorDrop = 0, radius = 2;
    if (light) {
        const g = mesh.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        g.boundingBox.getCenter(local);
        parent = mesh;
        _dgBox.setFromObject(mesh); _dgBox.getSize(_dgSize); _dgBox.getCenter(_dgC);
        floorDrop = Math.max(0, _dgC.y - _dgBox.min.y);
        radius = THREE.MathUtils.clamp(0.7 * Math.max(_dgSize.x, _dgSize.z), 0.8, 6);
    } else {
        dangerRay.setFromCamera(_dgNDC, camera);
        const hit = dangerRay.intersectObject(mesh, false)[0];
        if (!hit) {
            dangerToast('ชิ้นนี้ใหญ่มาก — หันกล้องให้กลางจอชี้ที่ชิ้นนั้นก่อน แล้วกดอีกครั้ง', 'warn');
            return null;
        }
        parent = factoryModel;
        local.copy(hit.point);
        factoryModel.worldToLocal(local);
        radius = 3;
    }
    const mark = { uuid: mesh.uuid, mesh, parent, local, floorDrop, radius, overlay: null, ring: null, leak: false, wx: 0, wy: 0, wz: 0 };
    if (light) {
        const ov = new THREE.Mesh(mesh.geometry, dangerMat);
        ov.matrixAutoUpdate = false; ov.frustumCulled = false; ov.renderOrder = 9; ov.raycast = () => {};
        ov.userData.gfOverlay = true; ov.visible = dangerEnabled;
        scene.add(ov); mark.overlay = ov;
    }
    const ring = new THREE.Mesh(dangerRingGeo, dangerRingMat);
    ring.frustumCulled = false; ring.renderOrder = 9; ring.raycast = () => {};
    ring.userData.gfOverlay = true; ring.visible = dangerEnabled;
    scene.add(ring); mark.ring = ring;
    dangerMarks.push(mark); dangerByUuid.set(mark.uuid, mark);
    return mark;
}
function dangerRemoveMark(mark) {
    if (mark.overlay) scene.remove(mark.overlay);       // เมชซ้อนทับเท่านั้น — geometry เป็นของโมเดล ไม่ dispose
    scene.remove(mark.ring);
    const i = dangerMarks.indexOf(mark); if (i >= 0) dangerMarks.splice(i, 1);
    dangerByUuid.delete(mark.uuid);
}
function dangerClearAll() {
    while (dangerMarks.length) dangerRemoveMark(dangerMarks[dangerMarks.length - 1]);
    for (let i = 0; i < LK; i++) lkAge[i] = lkLife[i] = 1;      // เคลียร์อนุภาคที่ค้าง
    lkCol.fill(0); lkDirty = true;
    dangerRefreshButtons();
}

function dangerLeakCount() { let n = 0; for (let i = 0; i < dangerMarks.length; i++) if (dangerMarks[i].leak) n++; return n; }

function dangerMark(uuid, withLeak) {
    if (!factoryModel || !uuid) return null;
    let mark = dangerByUuid.get(uuid);
    if (!mark) {
        if (dangerMarks.length >= DANGER_MAX_MARKS) { dangerToast('ทำเครื่องหมายได้ไม่เกิน ' + DANGER_MAX_MARKS + ' จุด — ล้างบางจุดก่อน', 'warn'); return null; }
        const mesh = dangerFindMesh(uuid);
        if (!mesh) return null;
        mark = dangerMakeMark(mesh);
        if (!mark) return null;
    }
    if (withLeak && !mark.leak) {
        if (dangerLeakCount() >= DANGER_MAX_LEAKS) { dangerToast('จำลองก๊าซรั่วได้พร้อมกันไม่เกิน ' + DANGER_MAX_LEAKS + ' จุด', 'warn'); return mark; }
        mark.leak = true;
    }
    return mark;
}

function dangerSetEnabled(on) {
    dangerEnabled = !!on;
    try { localStorage.setItem(DANGER_KEY, dangerEnabled ? 'on' : 'off'); } catch (e) { /* ใช้ได้ในเซสชันนี้ */ }
    for (let i = 0; i < dangerMarks.length; i++) {
        const m = dangerMarks[i];
        m.ring.visible = dangerEnabled; if (m.overlay) m.overlay.visible = dangerEnabled;
    }
    leakPoints.visible = dangerEnabled && lkLiveCount() > 0;
    const cb = $('layer-danger'); if (cb) cb.checked = dangerEnabled;
}
function lkLiveCount() { let n = 0; for (let i = 0; i < LK; i++) if (lkAge[i] < lkLife[i]) n++; return n; }

function dangerToggleSelected() {
    if (!factoryModel || !selection.uuid) { dangerToast('เลือกชิ้นส่วนก่อน แล้วค่อยทำเครื่องหมายอันตราย', 'warn'); return; }
    const existing = dangerByUuid.get(selection.uuid);
    if (existing) { dangerRemoveMark(existing); dangerToast('ล้างเครื่องหมายอันตรายแล้ว', 'info'); dangerRefreshButtons(); return; }
    if (!dangerEnabled) dangerSetEnabled(true);
    const m = dangerMark(selection.uuid, false);
    if (m) dangerToast('⚠️ ทำเครื่องหมายอันตราย: ' + hoverLabel(m.mesh), 'warn');
    dangerRefreshButtons();
}
function dangerLeakSelected() {
    if (!factoryModel || !selection.uuid) { dangerToast('เลือกชิ้นส่วนก่อน แล้วค่อยจำลองก๊าซรั่ว', 'warn'); return; }
    const existing = dangerByUuid.get(selection.uuid);
    if (existing && existing.leak) { existing.leak = false; dangerToast('หยุดจำลองก๊าซรั่วแล้ว', 'info'); dangerRefreshButtons(); return; }
    if (!dangerEnabled) dangerSetEnabled(true);
    const m = dangerMark(selection.uuid, true);
    if (m && m.leak) dangerToast('💨 จำลองก๊าซรั่ว: ' + hoverLabel(m.mesh), 'alarm');
    dangerRefreshButtons();
}
function dangerRefreshButtons() {
    const m = selection.uuid ? dangerByUuid.get(selection.uuid) : null;
    const a = m ? '✅ ยกเลิกเครื่องหมายอันตราย' : '⚠️ ทำเครื่องหมายอันตราย';
    const b = (m && m.leak) ? '🛑 หยุดก๊าซรั่ว' : '💨 จำลองก๊าซรั่ว';
    if (a !== dangerLblMark) { dangerLblMark = a; const el = $('btn-danger-mark'); if (el) el.textContent = a; }
    if (b !== dangerLblLeak) { dangerLblLeak = b; const el = $('btn-danger-leak'); if (el) el.textContent = b; }
}

// ---------- ก๊าซรั่ว ----------
function lkSpawn(k, mark) {
    lkPos[k * 3] = mark.wx + (Math.random() - 0.5) * 0.3;
    lkPos[k * 3 + 1] = mark.wy;
    lkPos[k * 3 + 2] = mark.wz + (Math.random() - 0.5) * 0.3;
    lkVel[k * 3] = (Math.random() - 0.5) * 0.5;
    lkVel[k * 3 + 1] = 0.5 + Math.random();
    lkVel[k * 3 + 2] = (Math.random() - 0.5) * 0.5;
    lkAge[k] = 0;
    lkLife[k] = LEAK_LIFE_MIN + Math.random() * (LEAK_LIFE_MAX - LEAK_LIFE_MIN);
    lkCol[k * 3] = lkCol[k * 3 + 1] = lkCol[k * 3 + 2] = 0;
}
function stepLeaks(dt) {
    if (leakList.length) {                        // เติมช่องว่างให้อนุภาคไหลต่อเนื่อง ไม่เกินจำนวนที่ pool รับได้
        lkSpawnAcc += dt * LK / ((LEAK_LIFE_MIN + LEAK_LIFE_MAX) / 2);
        let n = Math.floor(lkSpawnAcc); lkSpawnAcc -= n;
        for (let i = 0; i < LK && n > 0; i++) {
            const k = (lkCursor + i) % LK;
            if (lkAge[k] < lkLife[k]) continue;
            lkSpawn(k, leakList[lkRR++ % leakList.length]);
            lkCursor = (k + 1) % LK; n--;
        }
    } else lkSpawnAcc = 0;

    let live = 0;
    for (let k = 0; k < LK; k++) {
        if (lkAge[k] >= lkLife[k]) continue;
        lkAge[k] += dt;
        if (lkAge[k] >= lkLife[k]) { lkCol[k * 3] = lkCol[k * 3 + 1] = lkCol[k * 3 + 2] = 0; continue; }
        const i = k * 3;
        lkVel[i + 1] *= 1 - 0.15 * dt;
        lkPos[i] += lkVel[i] * dt; lkPos[i + 1] += lkVel[i + 1] * dt; lkPos[i + 2] += lkVel[i + 2] * dt;
        const a = lkAge[k] / lkLife[k];
        const f = (a < 0.15 ? a / 0.15 : (1 - a) / 0.85) * 0.8;      // additive: สีเข้มลง = จางลง
        lkCol[i] = 1.0 * f; lkCol[i + 1] = 0.7 * f; lkCol[i + 2] = 0.3 * f;
        live++;
    }
    if (live > 0 || lkDirty) { leakGeo.attributes.position.needsUpdate = true; leakGeo.attributes.color.needsUpdate = true; lkDirty = live > 0; }
    leakPoints.visible = live > 0;
}

const DANGER_PERIOD = 1 / DANGER_PULSE_HZ;
const removeDangerTicker = addTicker((dt) => {
    if (factoryModel !== dangerModel) {           // โมเดลถูกเปลี่ยน: เครื่องหมายเดิมชี้ชิ้นที่ไม่มีแล้ว
        if (dangerModel !== null || dangerMarks.length) dangerClearAll();
        dangerModel = factoryModel;
    }
    if (selection.uuid !== dangerSelShown) { dangerSelShown = selection.uuid; dangerRefreshButtons(); }
    if (!dangerEnabled) return;
    if (!dangerMarks.length && !leakPoints.visible) return;

    dangerT = (dangerT + dt) % DANGER_PERIOD;
    const pulse = 0.5 + 0.5 * Math.sin(2 * Math.PI * DANGER_PULSE_HZ * dangerT);
    dangerMat.opacity = 0.12 + 0.38 * pulse;
    dangerRingMat.opacity = 0.25 + 0.55 * pulse;
    leakList.length = 0;
    for (let i = 0; i < dangerMarks.length; i++) {
        const m = dangerMarks[i];
        _dgV.copy(m.local).applyMatrix4(m.parent.matrixWorld);       // ตามชิ้น/โมเดลเมื่อถูกย้าย
        m.wx = _dgV.x; m.wy = _dgV.y; m.wz = _dgV.z;
        m.ring.position.set(m.wx, m.wy - m.floorDrop + 0.03, m.wz);
        const s = m.radius * (1 + 0.12 * pulse);
        m.ring.scale.set(s, 1, s);
        if (m.overlay) { m.overlay.matrix.copy(m.mesh.matrixWorld); m.overlay.matrixWorldNeedsUpdate = true; }
        if (m.leak) leakList.push(m);
    }
    stepLeaks(dt);
}, 'gf-danger');

function disposeDanger() {
    removeDangerTicker();
    dangerClearAll();
    scene.remove(leakPoints);
    dangerMat.dispose(); dangerRingMat.dispose(); leakMat.dispose();
    dangerRingGeo.dispose(); leakGeo.dispose();
    if (leakMap) leakMap.dispose();
}
registerDisposer(disposeDanger, 'danger');
window.AecDanger = {
    setEnabled: dangerSetEnabled, isEnabled: () => dangerEnabled,
    toggleSelected: dangerToggleSelected, leakSelected: dangerLeakSelected,
    mark: dangerMark, clearAll: dangerClearAll,
    count: () => dangerMarks.length, leaks: dangerLeakCount
};
dangerSetEnabled(dangerEnabled);                // ซิงก์ช่องติ๊กในแท็บเลเยอร์กับค่าที่จำไว้
// === END GAME FEEL danger ===

// ============================================================
// === GAME FEEL === avatar (การบังคับตัวละครแบบเกม — ทางเลือกคู่กับแบบคลาสสิกเดิม)
//
// แบบเดิม ("คลาสสิก"): A/D หมุนตัวด้วยมุมคงที่ต่อเฟรม W/S เดินหน้า-ถอยตามที่หัน ต้องหมุนก่อนจึงเดินเฉียงได้
//   กล้องบุคคลที่สามถูกดึงกลับไปหลังตัวละครทุกเฟรม (ลากเมาส์หมุนกล้องแล้วดีดกลับ) บุคคลที่หนึ่งมองได้แค่ A/D
// แบบ "เกม" (ค่าเริ่มต้น):
//   บุคคลที่สาม/มุมบน: W/A/S/D เดินตาม "ทิศที่กล้องมอง" ตัวละครหมุนนุ่มๆ ไปทางที่เดิน เร่ง-เบรกนุ่ม
//                      กล้องตามตัวละครโดยคงมุมที่ผู้ใช้หมุนไว้ (ลากเมาส์หมุนกล้องได้ ไม่ดีดกลับ)
//   บุคคลที่หนึ่ง:     ลากเมาส์/นิ้วเพื่อมองรอบ (ซ้าย-ขวา + ก้ม-เงย) W/S เดินหน้า-ถอย A/D เดินข้าง
//                      ไม่ใช้ pointer lock เพราะแอปนี้ต้องคลิกเลือกอุปกรณ์/แผงตลอด; ลากไม่ชนกับการคลิกเลือก (ระบบเดิมถือว่าขยับเกิน 6px = ลาก)
// เปลี่ยนแบบได้ที่หน้า Settings (aec_control_scheme) หรือ ?controls=classic / ?controls=game ต่อท้าย URL
//
// ทั้งสองแบบแก้ให้ความเร็ว "ไม่ผูกกับจำนวนเฟรม" แล้ว (เดิมคูณต่อเฟรม จอ 144 Hz เดินเร็วกว่า 60 Hz ราว 2.4 เท่า)
// ที่ 60 fps ผลเท่าเดิมทุกประการ
//
// ไม่แตะ Socket.IO: ยังส่งแค่ position + rotation.y ของตัวละครเหมือนเดิม (การหมุนนุ่มขึ้นทำให้คนอื่นเห็นหันตัวนุ่มขึ้นเอง)
// autoWalk (เดินอัตโนมัติ), warp, Free Look, กระโดด ใช้กลไกเดิมทั้งหมด
// ============================================================
const CTL_KEY = 'aec_control_scheme';
function readControlScheme() {
    try {
        const q = new URLSearchParams(window.location.search).get('controls');
        if (q === 'classic' || q === 'game') return q;
    } catch (e) { /* ใช้ค่าที่ตั้งไว้ */ }
    try { if (window.AecWorldPrefs && window.AecWorldPrefs.loadScheme) return window.AecWorldPrefs.loadScheme(); } catch (e) { /* ใช้ค่าเริ่มต้น */ }
    return 'game';
}
let controlScheme = readControlScheme();

const GC_SPEED = avatarConfig.speed * 60;     // หน่วย/วินาที = ความเร็วเดิมที่ 60 fps
const GC_ACCEL = 10, GC_DECEL = 14;           // ความเร็วไล่ตามเป้า (ยิ่งมากยิ่งกระชับ)
const GC_DIR = 16;                            // ทิศการเคลื่อนที่ไล่ตามทิศที่กด (เปลี่ยนทิศไม่กระชากทันที)
const GC_TURN = 14;                           // ตัวละครหมุนไปหาทิศที่เดิน
const GC_BACK_SCALE = 0.7;                    // ถอยหลังในบุคคลที่หนึ่งช้ากว่าเดินหน้า
const GC_LOOK_MOUSE = 0.0035, GC_LOOK_TOUCH = 0.005;   // เรเดียนต่อพิกเซล
const GC_PITCH_LIMIT = 1.25;                  // ~72 องศา กันม้วนตีลังกา
const GC_STOP_SPEED = 0.05;

let gcSpeed = 0, gcDirX = 0, gcDirZ = -1, gcMoveAngle = 0, gcPitch = 0;
let gcAnchoring = true, gcHaveLast = false, gcLastX = 0, gcLastY = 0, gcLastZ = 0;
let gcLastMode = null, gcLastLobby = null, gcLastFree = null, gcLastScheme = null;
const _gcMove = new THREE.Vector3(), _gcFwd = new THREE.Vector3(), _gcOff = new THREE.Vector3();

function gameControlsActive() { return controlScheme === 'game' && !autoWalk.active; }

// ทิศ "ข้างหน้า" ที่ใช้อ่านปุ่ม: บุคคลที่หนึ่ง = ทิศที่ตัวละครหัน ; นอกนั้น = ทิศที่กล้องมองบนระนาบพื้น
function gcForward(out) {
    if (viewMode === 'first') { out.set(-Math.sin(avatarModel.rotation.y), 0, -Math.cos(avatarModel.rotation.y)); return; }
    camera.getWorldDirection(out);
    out.y = 0;
    if (out.lengthSq() < 1e-10) out.set(0, 0, -1);       // กล้องมองตรงลง (มุมบน) -> บนจอ = -Z
    else out.normalize();
}

// คืน true ถ้าตัวละครกำลังเคลื่อนที่ ; เขียนระยะที่ต้องเดินในเฟรมนี้ลง _gcMove
function gameControlStep(dt) {
    const ix = (moveStatus.right ? 1 : 0) - (moveStatus.left ? 1 : 0);
    const iz = (moveStatus.forward ? 1 : 0) - (moveStatus.backward ? 1 : 0);
    const has = ix !== 0 || iz !== 0;
    let targetAngle = 0, scale = 1, align = 1;
    if (has) {
        gcForward(_gcFwd);
        const fx = _gcFwd.x, fz = _gcFwd.z, rx = -fz, rz = fx;
        let dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
        const len = Math.hypot(dx, dz);
        dx /= len; dz /= len;
        targetAngle = Math.atan2(-dx, -dz);                     // สูตรเดียวกับ autoWalk (ข้างหน้า = -Z หมุนด้วย rotation.y)
        if (viewMode === 'first' && iz < 0 && ix === 0) scale = GC_BACK_SCALE;
        if (gcSpeed < GC_STOP_SPEED) gcMoveAngle = targetAngle;            // เริ่มเดินจากหยุด: ไปทางที่กดทันที
        else {                                                              // กำลังเดินอยู่: ค่อยๆ เลี้ยวไปทางที่สั้นที่สุด
            // หมุนที่ "มุม" ไม่เฉลี่ยเวกเตอร์ — เป้าตรงข้ามพอดี (กลับตัว 180°) เวกเตอร์เฉลี่ยจะหดเป็นศูนย์แล้วถูก normalize กลับทิศเดิมตลอดไป
            const diff = Math.atan2(Math.sin(targetAngle - gcMoveAngle), Math.cos(targetAngle - gcMoveAngle));
            align = 0.35 + 0.65 * Math.max(0, Math.cos(diff));              // ทิศต่างมาก = ชะลอ (ตรงข้ามเหลือ 35% ของความเร็วเป้า)
            gcMoveAngle += diff * (1 - Math.exp(-GC_DIR * dt));
        }
        gcDirX = -Math.sin(gcMoveAngle); gcDirZ = -Math.cos(gcMoveAngle);
        if (viewMode !== 'first') {                             // บุคคลที่หนึ่งหันตามเมาส์ ไม่หมุนตามทิศเดิน
            const diff = Math.atan2(Math.sin(targetAngle - avatarModel.rotation.y), Math.cos(targetAngle - avatarModel.rotation.y));
            avatarModel.rotation.y += diff * (1 - Math.exp(-GC_TURN * dt));
        }
    }
    gcSpeed = THREE.MathUtils.damp(gcSpeed, has ? GC_SPEED * scale * align : 0, has ? GC_ACCEL : GC_DECEL, dt);
    if (!has && gcSpeed < GC_STOP_SPEED) gcSpeed = 0;
    _gcMove.set(gcDirX * gcSpeed * dt, 0, gcDirZ * gcSpeed * dt);
    return gcSpeed > 0;
}

// กล้องบุคคลที่สามแบบเกม: ตามตัวละครด้วยการเลื่อนตามระยะที่ตัวละครขยับ คงมุม/ระยะที่ผู้ใช้หมุนไว้
// ตอนเพิ่งเข้าโหมด (ยังไม่ได้ "จับยึด") ค่อยๆ เลื่อนไปอยู่หลังตัวละครแบบเดิมก่อน แล้วจึงเปลี่ยนเป็นตามเฉยๆ
function gameThirdCamera() {
    const a = avatarModel.position;
    if (gcAnchoring) {
        _gcOff.copy(defaultCameraOffset).applyMatrix4(avatarModel.matrixWorld);
        camera.position.lerp(_gcOff, 1 - Math.pow(1 - 0.08, frameDt * 60));
        if (camera.position.distanceToSquared(_gcOff) < 0.25) gcAnchoring = false;
    } else if (gcHaveLast) {
        camera.position.x += a.x - gcLastX; camera.position.y += a.y - gcLastY; camera.position.z += a.z - gcLastZ;
    }
    gcLastX = a.x; gcLastY = a.y; gcLastZ = a.z; gcHaveLast = true;
    controls.target.set(a.x, a.y + 0.3, a.z);
}

// ---------- มองรอบด้วยการลาก (บุคคลที่หนึ่ง) ----------
const gcLook = { active: false, id: -1, x: 0, y: 0 };
const gcListeners = [];
function gcOn(target, type, fn) { target.addEventListener(type, fn); gcListeners.push(() => target.removeEventListener(type, fn)); }
function gcEndLook(e) {
    if (!gcLook.active || (e && e.pointerId !== undefined && e.pointerId !== gcLook.id)) return;
    gcLook.active = false;
    try { if (e && renderer.domElement.releasePointerCapture) renderer.domElement.releasePointerCapture(e.pointerId); } catch (err) { /* ไม่ได้ถูก capture */ }
}
gcOn(renderer.domElement, 'pointerdown', (e) => {
    if (controlScheme !== 'game' || viewMode !== 'first' || !avatarModel || lobbyActive || isFreeLook) return;
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    gcLook.active = true; gcLook.id = e.pointerId; gcLook.x = e.clientX; gcLook.y = e.clientY;
    try { renderer.domElement.setPointerCapture(e.pointerId); } catch (err) { /* ใช้งานได้ปกติแม้ไม่ capture */ }
});
gcOn(renderer.domElement, 'pointermove', (e) => {
    if (!gcLook.active || e.pointerId !== gcLook.id || !avatarModel) return;
    const s = e.pointerType === 'touch' ? GC_LOOK_TOUCH : GC_LOOK_MOUSE;
    avatarModel.rotation.y -= (e.clientX - gcLook.x) * s;                       // ลากไปขวา = หันขวา (rotation.y ลดลง)
    gcPitch = THREE.MathUtils.clamp(gcPitch - (e.clientY - gcLook.y) * s, -GC_PITCH_LIMIT, GC_PITCH_LIMIT);   // ลากลง = ก้ม
    gcLook.x = e.clientX; gcLook.y = e.clientY;
});
gcOn(renderer.domElement, 'pointerup', gcEndLook);
gcOn(renderer.domElement, 'pointercancel', gcEndLook);

// สลับแท็บ/โฟกัสหลุดแล้วปล่อยปุ่มนอกหน้าต่าง keyup ไม่มาถึง -> ตัวละครเดินไม่หยุด (บั๊กเดิม) ล้างทุกครั้งที่หลุดโฟกัส
function gcReleaseInputs() {
    moveStatus.forward = moveStatus.backward = moveStatus.left = moveStatus.right = false;
    gcLook.active = false;
}
gcOn(window, 'blur', gcReleaseInputs);
gcOn(document, 'visibilitychange', () => { if (document.hidden) gcReleaseInputs(); });
gcOn(window, 'storage', (e) => {                // เปลี่ยนแบบในหน้า Settings (คนละแท็บ) มีผลกับโลกที่เปิดค้างอยู่
    if (e.key !== CTL_KEY) return;
    controlScheme = readControlScheme();
});

const removeAvatarTicker = addTicker(() => {
    if (viewMode !== gcLastMode || lobbyActive !== gcLastLobby || isFreeLook !== gcLastFree || controlScheme !== gcLastScheme) {
        // เปลี่ยนมุมมอง/ออกจากล็อบบี้/ออกจาก Free Look/สลับแบบ: ให้กล้องจับยึดหลังตัวละครใหม่ และเริ่มจากหยุดนิ่ง
        gcAnchoring = true; gcHaveLast = false; gcSpeed = 0;
        if (viewMode !== 'first' || controlScheme !== 'game') gcPitch = 0;
        gcLastMode = viewMode; gcLastLobby = lobbyActive; gcLastFree = isFreeLook; gcLastScheme = controlScheme;
    }
    if (autoWalk.active) gcSpeed = 0;               // ส่งไม้ให้ autoWalk (ใช้กลไกเดิม) ต่อกลับมาไม่ให้ความเร็วเก่าค้าง
}, 'gf-avatar');

function disposeAvatarControls() {
    removeAvatarTicker();
    gcListeners.forEach(off => off());
    gcListeners.length = 0;
    gcLook.active = false;
}
registerDisposer(disposeAvatarControls, 'avatar');
window.AecGameFeel = Object.assign(window.AecGameFeel || {}, {
    getControlScheme: () => controlScheme,
    setControlScheme: (s) => { if (s === 'game' || s === 'classic') controlScheme = s; }   // เฉพาะเซสชันนี้ (ถาวรให้ตั้งที่หน้า Settings)
});
// === END GAME FEEL avatar ===

function animate() {
    if (worldDisposed) return; // GAME FEEL ข้อ 4: โลกถูกปล่อยแล้ว ไม่ต้องตั้ง requestAnimationFrame ต่อ
    // ตอนอยู่ในโหมด VR ต้องให้ renderer.setAnimationLoop เป็นคนเรียกแทน
    // เพราะแว่นวาดคนละจังหวะกับจอ ถ้ายังใช้ requestAnimationFrame ภาพจะไม่ตรงกับการหันหัว
    if (!window.AEC_XR_ACTIVE) requestAnimationFrame(animate);
    frameDt = Math.min(animClock.getDelta(), MAX_FRAME_DT); // ตัดไม่ให้เกิน 50 ms กันกระโดดหลังสลับแท็บ
    // แท็บถูกซ่อน = ไม่ทำงานเอฟเฟกต์/ฟิสิกส์/วาดภาพ (rAF ยังถูกจองไว้ข้างบนแล้ว กลับมาแล้ววิ่งต่อได้)
    // ยกเว้นตอนอยู่ใน VR: แว่นเป็นคนคุมจังหวะเฟรม และ document.hidden ในโหมด immersive ต่างกันตามเบราว์เซอร์
    if (pageHidden && !window.AEC_XR_ACTIVE) return;
    if (window.AecVR) safeCall(() => AecVR.update(frameDt), 'AecVR.update');
    // ใน VR ตำแหน่งผู้เล่น พื้น และกล้อง เป็นของ vr-mode.js ทั้งหมด (ตัวหาพื้นข้างล่างยิงใส่โมเดลเต็ม ทำให้แว่นค้างทุกครั้งที่ขยับ)
    const inVr = !!window.AEC_XR_ACTIVE;
    if (!inVr) safeCall(updateAvatarPhysics, 'updateAvatarPhysics');
    safeCall(updateRemoteAvatars, 'updateRemoteAvatars');
    safeCall(updateSpatialAudio, 'updateSpatialAudio');
    safeCall(updateProximityTags, 'updateProximityTags');
    safeCall(updateMarkers, 'updateMarkers');
    safeCall(checkPPEZones, 'checkPPEZones');
    safeCall(checkAutoDeselect, 'checkAutoDeselect');
    safeCall(emitOwnPosition, 'emitOwnPosition');
    runTickers(frameDt); // === GAME FEEL === ทุก ticker/tween ทำงานตรงนี้ ก่อน controls.update เพื่อให้กล้องที่ถูก tween ถูกใช้ในเฟรมเดียวกัน
    if (!inVr) safeCall(() => controls.update(), 'controls.update');
    safeCall(() => renderer.render(scene, camera), 'renderer.render');
}
animate();

// ============================================================
// 15. IOT TELEMETRY SIMULATION (คงพฤติกรรมเดิม)
// ============================================================
setInterval(() => {
    if (!selection.uuid) return;
    let pressureVal, tempVal;
    if (selection.key === 'pipe') {
        // ช่วงค่าอ้างอิงจากสเปกเซนเซอร์ในระบบเอง: PT01/PT02 ท่อก๊าซเข้าเครื่องยนต์ 90–110 mbar G
        pressureVal = (90 + Math.random() * 20).toFixed(0) + ' mbar G';
        tempVal = (31.2 + Math.random() * 1.5).toFixed(1) + ' °C';
    } else if (selection.key === 'tank') {
        // โดมบ่อหมักทำงานที่ไม่กี่ mbar — ขีดจำกัดโดมคือ +8/-4 mbar ตามบทเรียนของ type นี้
        pressureVal = (1.5 + Math.random() * 2).toFixed(1) + ' mbar';
        tempVal = (37.5 + Math.random() * 0.8).toFixed(1) + ' °C';
    } else {
        pressureVal = '0 mbar'; tempVal = '28.5 °C';
    }
    $('iot-pressure').innerText = pressureVal;
    $('iot-temp').innerText = tempVal;
}, 1500);
