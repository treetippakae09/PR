/* ตัวเชื่อมต่อ API + ฟังก์ชันช่วยที่ใช้ร่วมกันทุกหน้า */
const IS_DEMO = !window.APP_CONFIG.API_URL;

const API = {
  async call(action, payload = {}) {
    const req = Object.assign({ action }, payload);
    if (IS_DEMO) return Demo.handle(req);
    let res;
    try {
      // ใช้ text/plain เพื่อไม่ให้เบราว์เซอร์ส่ง preflight (Apps Script ไม่รองรับ)
      res = await fetch(window.APP_CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(req),
      });
    } catch (e) {
      throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
    }
    let json;
    try { json = await res.json(); }
    catch (e) { throw new Error('เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ (ตรวจสอบ API_URL และการ Deploy)'); }
    if (!json.ok) {
      const err = new Error(json.error || 'เกิดข้อผิดพลาด');
      err.code = json.code;
      throw err;
    }
    return json.data;
  },
};

/* ---------- ตัวช่วย ---------- */
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmt(n) {
  if (n === null || n === undefined || isNaN(n)) return '-';
  return Number.isInteger(n) ? String(n) : (Math.round(n * 100) / 100).toString();
}

// ธีมสีเดียว: ใช้เฉดอ่อนของสีหลักสลับกัน
const PALETTE = ['var(--c100)', 'var(--c200)', 'var(--c300)', 'var(--c400)'];
function colorFor(text) {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

const SUBJECT_ICONS = [
  [/คณิต|math/i, '🔢'], [/วิทย|sci/i, '🔬'], [/ไทย/i, '📖'], [/อังกฤษ|eng/i, '🔤'],
  [/สังคม|ประวัติ|หน้าที่/i, '🌏'], [/ศิลป|art|ดนตรี|นาฏ/i, '🎨'], [/พละ|สุข|กีฬา/i, '⚽'],
  [/คอม|วิทยาการคำนวณ|เทคโน|com/i, '💻'], [/การงาน|อาชีพ/i, '🛠️'], [/จีน|ญี่ปุ่น|เกาหลี/i, '🈶'],
];
function iconFor(subject) {
  for (const [re, ic] of SUBJECT_ICONS) if (re.test(subject)) return ic;
  return '📚';
}

function mood(pct) {
  if (pct === null || isNaN(pct)) return { emoji: '⏳', text: 'รอคะแนน', cls: 'wait' };
  if (pct >= 80) return { emoji: '🌟', text: 'เยี่ยมมาก!', cls: 'great' };
  if (pct >= 65) return { emoji: '😄', text: 'ดีมาก', cls: 'good' };
  if (pct >= 50) return { emoji: '🙂', text: 'ผ่านแล้ว', cls: 'ok' };
  return { emoji: '💪', text: 'สู้ๆ นะ', cls: 'low' };
}

function toast(msg, type = 'ok') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3000);
}

function classKey(grade, room) { return `${grade}/${room}`; }

function sortClasses(list) {
  return list.slice().sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
}

document.addEventListener('DOMContentLoaded', () => {
  $$('[data-school]').forEach(el => { el.textContent = window.APP_CONFIG.SCHOOL_NAME; });
  if (IS_DEMO) {
    const b = document.createElement('div');
    b.className = 'demo-banner';
    b.innerHTML = '🧪 <b>โหมดทดลอง</b> — ข้อมูลเก็บในเบราว์เซอร์นี้เท่านั้น ใส่ API_URL ใน js/config.js เพื่อเชื่อม Google Sheet · รหัสครูทดลอง <b>teacher1234</b> · รหัสนักเรียนทดลอง <b>10001</b>';
    document.body.prepend(b);
  }
});
