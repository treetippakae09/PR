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

/* ---------- คะแนนที่คิดจากหลายชิ้นงาน (ต้องตรงกับ calcItem_ ใน Code.gs) ---------- */
const METHOD_LABEL = {
  direct: 'กรอกคะแนนตรง',
  sum: 'รวมคะแนนทุกชิ้น',
  avg: 'เฉลี่ยทุกชิ้น',
  scale: 'รวมแล้วเทียบเป็นคะแนนเต็ม',
};
const r2 = v => Math.round(v * 100) / 100;

// ts = { รหัสชิ้นงาน: คะแนน } → คะแนนของคะแนนย่อย (null = ยังไม่มีชิ้นไหนได้คะแนน)
function calcItem(it, ts) {
  const done = it.tasks.filter(t => ts[t.id] !== undefined && ts[t.id] !== null && ts[t.id] !== '');
  if (!done.length) return null;
  const sum = done.reduce((a, t) => a + Number(ts[t.id]), 0);
  const maxSum = done.reduce((a, t) => a + t.max_score, 0);
  let v;
  if (it.method === 'sum') v = sum;
  else if (it.method === 'avg') v = done.reduce((a, t) => a + Number(ts[t.id]) / t.max_score, 0) / done.length * it.max_score;
  else v = maxSum ? sum / maxSum * it.max_score : 0;
  return r2(v);
}

// อธิบายวิธีคิดแบบทั่วไป (ไม่มีคะแนน) เช่น "(ใบงาน 1 + ใบงาน 2) ÷ 2"
function describeMethod(it) {
  const names = it.tasks.map(t => t.title || '?');
  const maxSum = it.tasks.reduce((a, t) => a + (Number(t.max_score) || 0), 0);
  if (it.method === 'sum') return `${names.join(' + ')} (เต็ม ${fmt(maxSum)})`;
  if (it.method === 'avg') {
    const same = it.tasks.every(t => Number(t.max_score) === Number(it.max_score));
    return same ? `(${names.join(' + ')}) ÷ ${names.length}` : `เฉลี่ยร้อยละของ ${names.length} ชิ้น แล้วเทียบเป็นเต็ม ${fmt(it.max_score)}`;
  }
  if (it.method === 'scale') return `(${names.join(' + ')}) ÷ ${fmt(maxSum)} × ${fmt(it.max_score)}`;
  return '';
}

// แสดงวิธีคิดพร้อมตัวเลขจริงของนักเรียน → [บรรทัด, ...]
function explainItem(it) {
  const done = it.tasks.filter(t => t.score !== null && t.score !== undefined);
  if (!done.length) return ['ยังไม่มีชิ้นงานที่ได้คะแนน'];
  const nums = done.map(t => fmt(t.score));
  const sum = r2(done.reduce((a, t) => a + t.score, 0));
  const maxSum = done.reduce((a, t) => a + t.max_score, 0);
  const ts = {};
  done.forEach(t => { ts[t.id] = t.score; });
  const result = calcItem(it, ts);
  const lines = [];
  if (it.method === 'sum') {
    lines.push(`รวมคะแนนทุกชิ้น: ${nums.join(' + ')} = ${fmt(result)}`);
  } else if (it.method === 'scale') {
    lines.push(`รวมคะแนนทุกชิ้น: ${nums.join(' + ')} = ${fmt(sum)} จากเต็ม ${fmt(maxSum)}`);
    lines.push(`เทียบเป็นเต็ม ${fmt(it.max_score)}: ${fmt(sum)} ÷ ${fmt(maxSum)} × ${fmt(it.max_score)} = ${fmt(result)}`);
  } else {
    const m = done[0].max_score;
    const same = done.every(t => t.max_score === m);
    if (same) {
      const avg = r2(sum / done.length);
      lines.push(`เฉลี่ย: (${nums.join(' + ')}) ÷ ${done.length} = ${fmt(avg)}${m !== it.max_score ? ` จากเต็ม ${fmt(m)}` : ''}`);
      if (m !== it.max_score) lines.push(`เทียบเป็นเต็ม ${fmt(it.max_score)}: ${fmt(avg)} ÷ ${fmt(m)} × ${fmt(it.max_score)} = ${fmt(result)}`);
    } else {
      lines.push(`เฉลี่ยร้อยละ: (${done.map(t => `${fmt(t.score)}/${fmt(t.max_score)}`).join(' + ')}) ÷ ${done.length} × ${fmt(it.max_score)} = ${fmt(result)}`);
    }
  }
  const waiting = it.tasks.length - done.length;
  if (waiting) lines.push(`* ยังไม่นับอีก ${waiting} ชิ้นที่ครูยังไม่ได้ให้คะแนน`);
  if (done.some(t => t.score === 0)) lines.push('* ชิ้นที่ได้ 0 คือยังไม่ส่ง — ส่งงานแล้วคะแนนจะเพิ่มขึ้น 💪');
  return lines;
}
