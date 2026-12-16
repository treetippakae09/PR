/**
 * น้องประกาศ — Google Apps Script (ตัวกลางระหว่างเว็บไซต์กับ Google Sheet)
 *
 * โครงสร้าง: วิชา (ใช้กับหลายห้อง/หลายชั้น) → คะแนนย่อยในวิชา (เช่น งาน 1, สอบกลางภาค) → คะแนนของนักเรียน
 *   คะแนนย่อยแต่ละรายการ "กรอกตรง" หรือ "คิดจากหลายชิ้นงาน" ก็ได้ (รวม / เฉลี่ย / รวมแล้วเทียบสัดส่วน)
 *   คะแนน 0 = ยังไม่ส่งงาน → แสดงเป็น "งานค้าง" ให้นักเรียนเห็น พร้อมโน้ตจากครู
 *
 * วิธีติดตั้ง (ดูรายละเอียดใน README.md):
 *   1. เปิด Google Sheet > ส่วนขยาย > Apps Script แล้ววางโค้ดนี้แทนของเดิม
 *   2. เลือกฟังก์ชัน setup แล้วกด "เรียกใช้" (อนุญาตสิทธิ์ครั้งแรก)
 *   3. ทำให้ใช้งานได้ > การทำให้ใช้งานได้รายการใหม่ > เว็บแอป
 *        - เรียกใช้ในฐานะ: ฉัน
 *        - ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน
 *   4. คัดลอก URL ที่ลงท้ายด้วย /exec ไปใส่ในไฟล์ js/config.js ของเว็บไซต์
 *   (แก้โค้ดครั้งต่อไป: Deploy > Manage deployments > ✏️ > Version: New version)
 */

/***** ตั้งค่า *****/
const SPREADSHEET_ID = '15qqtFgPMT2bcConGeJ1TpGoMRgWjyg_3V5ZpL8pxDqk';
const DEFAULT_PASSWORD = 'teacher1234'; // รหัสครูเริ่มต้น — เข้าเว็บแล้วเปลี่ยนที่แท็บ "ตั้งค่า"
const TOKEN_SECONDS = 6 * 60 * 60;      // เข้าสู่ระบบครูได้นาน 6 ชั่วโมง

// โครงสร้างชีต: text = เลขคอลัมน์ที่บังคับเป็นข้อความ (กันเลข 0 นำหน้าหาย)
const SCHEMA = {
  Students: { cols: ['student_id', 'name', 'grade', 'room', 'no'], text: [1, 2, 3, 4, 5] },
  Subjects: { cols: ['id', 'name', 'classes', 'created_at'], text: [1, 2, 3] },
  Items:    { cols: ['id', 'subject_id', 'title', 'max_score', 'created_at', 'method', 'tasks', 'note'], text: [1, 2, 3, 6, 7, 8] },
  Scores:   { cols: ['student_id', 'item_id', 'score', 'updated_at', 'task_scores'], text: [1, 2, 5] },
};

/** เรียกครั้งแรกครั้งเดียว: สร้างชีตและตั้งรหัสครูเริ่มต้น */
function setup() {
  migrate_();
  Object.keys(SCHEMA).forEach(sheet_);
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TEACHER_PASSWORD')) props.setProperty('TEACHER_PASSWORD', DEFAULT_PASSWORD);
  Logger.log('ติดตั้งเรียบร้อย ✔  รหัสครูปัจจุบัน: ' + props.getProperty('TEACHER_PASSWORD'));
}

/** ลืมรหัสครู: เรียกฟังก์ชันนี้ในหน้า Apps Script เพื่อรีเซ็ตเป็นค่าเริ่มต้น */
function resetTeacherPassword() {
  PropertiesService.getScriptProperties().setProperty('TEACHER_PASSWORD', DEFAULT_PASSWORD);
  Logger.log('รีเซ็ตรหัสครูเป็น: ' + DEFAULT_PASSWORD);
}

/***** จุดรับคำขอ *****/
function doGet(e) { return respond_((e && e.parameter) || {}); }

function doPost(e) {
  let req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) {}
  return respond_(req);
}

function respond_(req) {
  let out;
  try {
    out = { ok: true, data: route_(req) };
  } catch (err) {
    out = { ok: false, error: err.message || String(err), code: err.code || '' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function route_(req) {
  const a = req.action;
  if (!a) return { message: 'API น้องประกาศพร้อมใช้งาน' };
  migrate_();

  // ---- สำหรับนักเรียน (ไม่ต้องล็อกอิน) ----
  if (a === 'lookup') return lookup_(req.studentId);

  // ---- ล็อกอินครู ----
  if (a === 'login') return login_(req.password);

  // ---- ต่อจากนี้ต้องเป็นครู ----
  requireTeacher_(req.token);
  switch (a) {
    case 'logout':         CacheService.getScriptCache().remove('t_' + req.token); return true;
    case 'bootstrap':      return { students: students_(), subjects: subjects_() };
    case 'upsertStudents': return withLock_(() => upsertStudents_(req.students));
    case 'deleteStudent':  return withLock_(() => deleteStudent_(req.studentId));
    case 'saveSubject':    return withLock_(() => saveSubject_(req.subject));
    case 'deleteSubject':  return withLock_(() => deleteSubject_(req.id));
    case 'saveItem':       return withLock_(() => saveItem_(req.item));
    case 'deleteItem':     return withLock_(() => deleteItem_(req.id));
    case 'getScores':      return getScores_(req.subjectId);
    case 'saveScores':     return withLock_(() => saveScores_(req.subjectId, req.scores));
    case 'changePassword': return changePassword_(req.oldPassword, req.newPassword);
  }
  throw new Error('ไม่รู้จักคำสั่ง: ' + a);
}

/***** นักเรียน: ดูคะแนนด้วยรหัสประจำตัว *****/
function lookup_(studentId) {
  const sid = clean_(studentId);
  if (!sid) throw new Error('กรุณากรอกรหัสประจำตัวนักเรียน');
  const st = students_().find(s => s.student_id === sid);
  if (!st) throw new Error('ไม่พบรหัสประจำตัวนี้ ลองตรวจสอบอีกครั้งนะ');

  const myClass = classKey_(st.grade, st.room);
  const mine = {};
  rows_('Scores').forEach(r => { if (r.student_id === sid) mine[r.item_id] = r; });

  const subjects = subjects_()
    .filter(s => s.classes.indexOf(myClass) !== -1)
    .map(s => ({
      id: s.id, name: s.name,
      items: s.items.map(it => {
        const row = mine[it.id];
        const ts = row ? json_(row.task_scores, {}) : {};
        return {
          id: it.id, title: it.title, max_score: it.max_score, method: it.method, note: it.note,
          score: row && !blank_(row.score) ? num_(row.score) : null,
          tasks: it.tasks.map(t => ({ id: t.id, title: t.title, max_score: t.max_score, note: t.note,
            score: ts.hasOwnProperty(t.id) ? ts[t.id] : null })),
        };
      }),
    }));
  return { student: st, subjects: subjects };
}

/***** ครู: ล็อกอิน *****/
function login_(password) {
  const real = PropertiesService.getScriptProperties().getProperty('TEACHER_PASSWORD') || DEFAULT_PASSWORD;
  if (String(password || '') !== real) {
    Utilities.sleep(800); // หน่วงเวลากันเดารหัส
    throw new Error('รหัสผ่านไม่ถูกต้อง');
  }
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('t_' + token, '1', TOKEN_SECONDS);
  return { token: token };
}

function requireTeacher_(token) {
  if (!token || !CacheService.getScriptCache().get('t_' + token)) {
    const err = new Error('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่');
    err.code = 'AUTH';
    throw err;
  }
}

function changePassword_(oldPw, newPw) {
  const props = PropertiesService.getScriptProperties();
  const real = props.getProperty('TEACHER_PASSWORD') || DEFAULT_PASSWORD;
  if (String(oldPw || '') !== real) throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
  if (!newPw || String(newPw).length < 6) throw new Error('รหัสผ่านใหม่ต้องยาวอย่างน้อย 6 ตัวอักษร');
  props.setProperty('TEACHER_PASSWORD', String(newPw));
  return true;
}

/***** ครู: นักเรียน *****/
function students_() {
  return rows_('Students').filter(s => s.student_id);
}

function upsertStudents_(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('ไม่มีข้อมูลนักเรียน');
  const all = students_();
  const byId = {};
  all.forEach((s, i) => { byId[s.student_id] = i; });
  let added = 0, updated = 0;

  list.forEach((raw, idx) => {
    const s = {
      student_id: clean_(raw.student_id),
      name: clean_(raw.name),
      grade: clean_(raw.grade),
      room: clean_(raw.room),
      no: clean_(raw.no),
    };
    const where = list.length > 1 ? ' (แถวที่ ' + (idx + 1) + ')' : '';
    if (!s.student_id) throw new Error('ไม่มีรหัสประจำตัว' + where);
    if (!s.name) throw new Error('ไม่มีชื่อนักเรียน' + where);
    if (!s.grade || !s.room) throw new Error('ต้องระบุชั้นและห้อง' + where);
    if (byId.hasOwnProperty(s.student_id)) { all[byId[s.student_id]] = s; updated++; }
    else { byId[s.student_id] = all.length; all.push(s); added++; }
  });

  writeAll_('Students', all);
  return { added: added, updated: updated, students: all };
}

function deleteStudent_(studentId) {
  const sid = clean_(studentId);
  writeAll_('Students', students_().filter(s => s.student_id !== sid));
  writeAll_('Scores', rows_('Scores').filter(r => r.student_id !== sid));
  return { students: students_() };
}

/***** ครู: วิชา *****/
function subjects_() {
  const items = rows_('Items').filter(it => it.id).map(itemOut_);
  return rows_('Subjects').filter(s => s.id).map(s => ({
    id: s.id,
    name: s.name,
    classes: String(s.classes || '').split(',').map(x => x.trim()).filter(Boolean),
    created_at: iso_(s.created_at),
    items: items.filter(it => it.subject_id === s.id),
  }));
}

function writeSubjects_(list) {
  writeAll_('Subjects', list.map(s => ({ id: s.id, name: s.name, classes: s.classes.join(','), created_at: s.created_at })));
}

function saveSubject_(input) {
  input = input || {};
  const s = {
    id: clean_(input.id),
    name: clean_(input.name),
    classes: (Array.isArray(input.classes) ? input.classes : []).map(clean_).filter(Boolean),
  };
  if (!s.name) throw new Error('กรุณาระบุชื่อวิชา');
  if (!s.classes.length) throw new Error('กรุณาเลือกห้องเรียนอย่างน้อย 1 ห้อง');

  const all = subjects_();
  const i = all.findIndex(x => x.id === s.id);
  if (i >= 0) { s.created_at = all[i].created_at; all[i] = s; }
  else { s.id = newId_('S'); s.created_at = new Date().toISOString(); all.push(s); }
  writeSubjects_(all);
  return { subjects: subjects_(), id: s.id };
}

function deleteSubject_(id) {
  const sid = clean_(id);
  const itemIds = {};
  rows_('Items').forEach(it => { if (it.subject_id === sid) itemIds[it.id] = true; });
  writeSubjects_(subjects_().filter(s => s.id !== sid));
  writeAll_('Items', rows_('Items').filter(it => it.subject_id !== sid));
  writeAll_('Scores', rows_('Scores').filter(r => !itemIds[r.item_id]));
  return { subjects: subjects_() };
}

/***** ครู: คะแนนย่อยในวิชา *****/
const METHODS_ = ['direct', 'sum', 'avg', 'scale'];

function itemOut_(it) {
  const tasks = json_(it.tasks, []);
  const method = METHODS_.indexOf(it.method) > 0 && tasks.length ? it.method : 'direct';
  return {
    id: it.id, subject_id: it.subject_id, title: it.title,
    max_score: num_(it.max_score) || 0, created_at: iso_(it.created_at),
    method: method, tasks: method === 'direct' ? [] : tasks, note: clean_(it.note),
  };
}
function itemRow_(it) {
  return { id: it.id, subject_id: it.subject_id, title: it.title, max_score: it.max_score, created_at: it.created_at,
    method: it.method, tasks: it.tasks.length ? JSON.stringify(it.tasks) : '', note: it.note };
}

/** คิดคะแนนของคะแนนย่อยจากคะแนนชิ้นงาน (นับเฉพาะชิ้นที่มีคะแนนแล้ว, 0 = ไม่ส่ง) */
function calcItem_(it, ts) {
  const done = it.tasks.filter(t => ts.hasOwnProperty(t.id) && !blank_(ts[t.id]));
  if (!done.length) return null;
  const sum = done.reduce((a, t) => a + Number(ts[t.id]), 0);
  const maxSum = done.reduce((a, t) => a + t.max_score, 0);
  let v;
  if (it.method === 'sum') v = sum;
  else if (it.method === 'avg') v = done.reduce((a, t) => a + Number(ts[t.id]) / t.max_score, 0) / done.length * it.max_score;
  else v = maxSum ? sum / maxSum * it.max_score : 0;
  return Math.round(v * 100) / 100;
}

function saveItem_(input) {
  input = input || {};
  const method = METHODS_.indexOf(input.method) !== -1 ? input.method : 'direct';
  const it = {
    id: clean_(input.id),
    subject_id: clean_(input.subject_id),
    title: clean_(input.title),
    max_score: num_(input.max_score),
    method: method,
    note: clean_(input.note),
    tasks: method === 'direct' ? [] : (Array.isArray(input.tasks) ? input.tasks : []).map(t => ({
      id: clean_(t.id) || newId_('T'), title: clean_(t.title), max_score: num_(t.max_score), note: clean_(t.note),
    })),
  };
  if (!subjects_().some(s => s.id === it.subject_id)) throw new Error('ไม่พบวิชานี้ (อาจถูกลบไปแล้ว)');
  if (!it.title) throw new Error('กรุณาระบุชื่อคะแนนย่อย');
  if (method !== 'direct') {
    if (!it.tasks.length) throw new Error('เพิ่มชิ้นงานอย่างน้อย 1 ชิ้น');
    it.tasks.forEach((t, i) => {
      if (!t.title) throw new Error('ชิ้นงานที่ ' + (i + 1) + ' ยังไม่มีชื่อ');
      if (!(t.max_score > 0)) throw new Error('คะแนนเต็มของ "' + t.title + '" ต้องมากกว่า 0');
    });
    if (method === 'sum') it.max_score = it.tasks.reduce((a, t) => a + t.max_score, 0);
  }
  if (!(it.max_score > 0)) throw new Error('คะแนนเต็มต้องมากกว่า 0');

  const all = rows_('Items').filter(x => x.id).map(itemOut_);
  const i = all.findIndex(x => x.id === it.id);
  if (i >= 0) {
    it.created_at = all[i].created_at;
    it.subject_id = all[i].subject_id;
    const scores = rows_('Scores');
    const keep = {};
    it.tasks.forEach(t => { keep[t.id] = t; });
    scores.forEach(r => {
      if (r.item_id !== it.id) return;
      if (method === 'direct') {
        if (num_(r.score) > it.max_score) throw new Error('มีนักเรียนได้คะแนนเกิน ' + it.max_score + ' — แก้คะแนนก่อนลดคะแนนเต็ม');
        r.task_scores = '';
        return;
      }
      const ts = json_(r.task_scores, {});
      Object.keys(ts).forEach(k => {
        if (!keep[k]) delete ts[k];
        else if (Number(ts[k]) > keep[k].max_score) throw new Error('มีนักเรียนได้คะแนน "' + keep[k].title + '" เกิน ' + keep[k].max_score + ' — แก้คะแนนก่อนลดคะแนนเต็ม');
      });
      r.task_scores = Object.keys(ts).length ? JSON.stringify(ts) : '';
      r.score = calcItem_(it, ts);
    });
    writeAll_('Scores', scores.filter(r => !(r.item_id === it.id && blank_(r.score))));
    all[i] = it;
  } else {
    it.id = newId_('I');
    it.created_at = new Date().toISOString();
    all.push(it);
  }
  writeAll_('Items', all.map(itemRow_));
  return { subjects: subjects_(), id: it.id };
}

function deleteItem_(id) {
  const iid = clean_(id);
  writeAll_('Items', rows_('Items').filter(it => it.id && it.id !== iid));
  writeAll_('Scores', rows_('Scores').filter(r => r.item_id !== iid));
  return { subjects: subjects_() };
}

/***** ครู: กรอกคะแนน (ทั้งวิชาในตารางเดียว) *****/
// คืน { scores: { รหัสนักเรียน: { รหัสคะแนนย่อย: คะแนน, "รหัสคะแนนย่อย|รหัสชิ้นงาน": คะแนน } } }
function getScores_(subjectId) {
  const subj = subjects_().find(s => s.id === clean_(subjectId));
  if (!subj) throw new Error('ไม่พบวิชานี้ (อาจถูกลบไปแล้ว)');
  const ids = {};
  subj.items.forEach(it => { ids[it.id] = true; });
  const map = {};
  rows_('Scores').forEach(r => {
    if (!ids[r.item_id]) return;
    const m = (map[r.student_id] = map[r.student_id] || {});
    if (!blank_(r.score)) m[r.item_id] = num_(r.score);
    const ts = json_(r.task_scores, {});
    Object.keys(ts).forEach(k => { m[r.item_id + '|' + k] = Number(ts[k]); });
  });
  return { scores: map };
}

// scores: [{ studentId, itemId, taskId?, score }]  (score ว่าง = ลบคะแนน)
function saveScores_(subjectId, scores) {
  const subj = subjects_().find(s => s.id === clean_(subjectId));
  if (!subj) throw new Error('ไม่พบวิชานี้ (อาจถูกลบไปแล้ว)');
  if (!Array.isArray(scores)) throw new Error('ข้อมูลคะแนนไม่ถูกต้อง');
  const items = {};
  subj.items.forEach(it => { items[it.id] = it; });

  const all = rows_('Scores');
  const index = {};
  all.forEach((r, i) => { index[r.student_id + '|' + r.item_id] = i; });
  const now = new Date().toISOString();
  let saved = 0;

  scores.forEach(x => {
    const sid = clean_(x.studentId), iid = clean_(x.itemId), tid = clean_(x.taskId);
    if (!sid) return;
    const it = items[iid];
    if (!it) throw new Error('ไม่พบคะแนนย่อยนี้ในวิชา ' + subj.name + ' (อาจถูกลบไปแล้ว)');
    const key = sid + '|' + iid;
    let row = index.hasOwnProperty(key) ? all[index[key]] : null;
    if (!row) { row = { student_id: sid, item_id: iid, score: '', updated_at: now, task_scores: '' }; index[key] = all.length; all.push(row); }
    const sc = num_(x.score);

    if (it.method === 'direct') {
      if (!blank_(x.score) && (isNaN(sc) || sc < 0 || sc > it.max_score)) throw new Error('คะแนน "' + it.title + '" ของรหัส ' + sid + ' ต้องอยู่ระหว่าง 0 ถึง ' + it.max_score);
      row.score = blank_(x.score) ? '' : sc;
    } else {
      const t = it.tasks.find(t => t.id === tid);
      if (!t) throw new Error('ไม่พบชิ้นงานนี้ใน "' + it.title + '" (อาจถูกลบไปแล้ว)');
      if (!blank_(x.score) && (isNaN(sc) || sc < 0 || sc > t.max_score)) throw new Error('คะแนน "' + t.title + '" ของรหัส ' + sid + ' ต้องอยู่ระหว่าง 0 ถึง ' + t.max_score);
      const ts = json_(row.task_scores, {});
      if (blank_(x.score)) delete ts[tid]; else ts[tid] = sc;
      row.task_scores = Object.keys(ts).length ? JSON.stringify(ts) : '';
      row.score = calcItem_(it, ts);
    }
    row.updated_at = now;
    saved++;
  });

  writeAll_('Scores', all.filter(r => !blank_(r.score) || !blank_(r.task_scores)));
  return { saved: saved };
}

/***** ย้ายข้อมูลจากเวอร์ชันก่อน (ชีต Assessments) มาเป็น วิชา + คะแนนย่อย — ทำครั้งเดียวอัตโนมัติ *****/
function migrate_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('SCHEMA_V3')) return;
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const old = ss.getSheetByName('Assessments');
  if (old && old.getLastRow() > 1 && !rows_('Subjects').length) {
    const head = old.getRange(1, 1, 1, old.getLastColumn()).getValues()[0].map(String);
    const col = k => head.indexOf(k);
    const data = old.getRange(2, 1, old.getLastRow() - 1, head.length).getValues();
    const subjects = [], byName = {}, items = [];
    data.forEach(r => {
      const id = clean_(r[col('id')]);
      if (!id) return;
      const name = clean_(r[col('subject')]) || 'ไม่ระบุวิชา';
      let s = byName[name];
      if (!s) { s = byName[name] = { id: newId_('S'), name: name, classes: [], created_at: new Date().toISOString() }; subjects.push(s); }
      String(r[col('classes')] || '').split(',').map(x => x.trim()).filter(Boolean)
        .forEach(c => { if (s.classes.indexOf(c) === -1) s.classes.push(c); });
      items.push({ id: id, subject_id: s.id, title: clean_(r[col('title')]), max_score: Number(r[col('max_score')]) || 0, created_at: iso_(r[col('created_at')]) });
    });
    writeSubjects_(subjects);
    writeAll_('Items', items);
    old.setName('Assessments (เก่า)');
  }
  props.setProperty('SCHEMA_V3', '1');
}

/***** ตัวช่วยจัดการชีต *****/
const SHEET_CACHE_ = {};
function sheet_(name) {
  if (SHEET_CACHE_[name]) return SHEET_CACHE_[name];
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const cols = SCHEMA[name].cols;
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.setFrozenRows(1);
  }
  // สร้าง/อัปเดตหัวตาราง (รองรับชีตจากเวอร์ชันก่อน)
  const head = sh.getRange(1, 1, 1, cols.length).getValues()[0].map(String);
  if (head.join('|') !== cols.join('|')) {
    if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#c8d2ff');
    if (sh.getLastColumn() > cols.length) {
      sh.getRange(1, cols.length + 1, sh.getMaxRows(), sh.getLastColumn() - cols.length).clearContent();
    }
    SCHEMA[name].text.forEach(c => sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'));
  }
  SHEET_CACHE_[name] = sh;
  return sh;
}

function rows_(name) {
  const sh = sheet_(name);
  const cols = SCHEMA[name].cols;
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const textCols = SCHEMA[name].text;
  return sh.getRange(2, 1, n, cols.length).getValues().map(r => {
    const o = {};
    cols.forEach((k, i) => {
      const v = r[i];
      o[k] = textCols.indexOf(i + 1) !== -1 ? clean_(v) : v;
    });
    return o;
  });
}

function writeAll_(name, list) {
  const sh = sheet_(name);
  const cols = SCHEMA[name].cols;
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, cols.length).clearContent();
  if (!list.length) return;
  SCHEMA[name].text.forEach(c => sh.getRange(2, c, list.length, 1).setNumberFormat('@'));
  sh.getRange(2, 1, list.length, cols.length)
    .setValues(list.map(o => cols.map(k => (o[k] === null || o[k] === undefined) ? '' : o[k])));
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('ระบบกำลังบันทึกข้อมูลอื่นอยู่ ลองใหม่อีกครั้ง');
  try { return fn(); } finally { lock.releaseLock(); }
}

function classKey_(grade, room) { return clean_(grade) + '/' + clean_(room); }
function clean_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function num_(v) { return v === '' || v === null || v === undefined ? NaN : Number(v); }
function blank_(v) { return v === '' || v === null || v === undefined; }
function json_(v, def) { if (!v) return def; try { return JSON.parse(v); } catch (e) { return def; } }
function iso_(v) { if (!v) return ''; const d = new Date(v); return isNaN(d.getTime()) ? String(v) : d.toISOString(); }
function newId_(prefix) { return prefix + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
