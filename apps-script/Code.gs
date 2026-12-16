/**
 * ระบบประกาศคะแนน — Google Apps Script (ตัวกลางระหว่างเว็บไซต์กับ Google Sheet)
 *
 * วิธีติดตั้ง (ดูรายละเอียดใน README.md):
 *   1. เปิด Google Sheet > ส่วนขยาย > Apps Script แล้ววางโค้ดนี้แทนของเดิม
 *   2. เลือกฟังก์ชัน setup แล้วกด "เรียกใช้" (อนุญาตสิทธิ์ครั้งแรก)
 *   3. ทำให้ใช้งานได้ > การทำให้ใช้งานได้รายการใหม่ > เว็บแอป
 *        - เรียกใช้ในฐานะ: ฉัน
 *        - ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน
 *   4. คัดลอก URL ที่ลงท้ายด้วย /exec ไปใส่ในไฟล์ js/config.js ของเว็บไซต์
 */

/***** ตั้งค่า *****/
const SPREADSHEET_ID = '15qqtFgPMT2bcConGeJ1TpGoMRgWjyg_3V5ZpL8pxDqk';
const DEFAULT_PASSWORD = 'teacher1234'; // รหัสครูเริ่มต้น — เข้าเว็บแล้วเปลี่ยนที่แท็บ "ตั้งค่า"
const TOKEN_SECONDS = 6 * 60 * 60;      // เข้าสู่ระบบครูได้นาน 6 ชั่วโมง

// โครงสร้างชีต: text = เลขคอลัมน์ที่บังคับเป็นข้อความ (กันเลข 0 นำหน้าหาย)
const SCHEMA = {
  Students:    { cols: ['student_id', 'name', 'grade', 'room', 'no'], text: [1, 2, 3, 4, 5] },
  Assessments: { cols: ['id', 'subject', 'title', 'max_score', 'classes', 'created_at'], text: [1, 2, 3, 5] },
  Scores:      { cols: ['student_id', 'assessment_id', 'score', 'updated_at'], text: [1, 2] },
};

/** เรียกครั้งแรกครั้งเดียว: สร้างชีตและตั้งรหัสครูเริ่มต้น */
function setup() {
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
  if (!a) return { message: 'API ระบบประกาศคะแนนพร้อมใช้งาน' };

  // ---- สำหรับนักเรียน (ไม่ต้องล็อกอิน) ----
  if (a === 'lookup') return lookup_(req.studentId);

  // ---- ล็อกอินครู ----
  if (a === 'login') return login_(req.password);

  // ---- ต่อจากนี้ต้องเป็นครู ----
  requireTeacher_(req.token);
  switch (a) {
    case 'logout':           CacheService.getScriptCache().remove('t_' + req.token); return true;
    case 'bootstrap':        return { students: students_(), assessments: assessments_() };
    case 'upsertStudents':   return withLock_(() => upsertStudents_(req.students));
    case 'deleteStudent':    return withLock_(() => deleteStudent_(req.studentId));
    case 'saveAssessment':   return withLock_(() => saveAssessment_(req.assessment));
    case 'deleteAssessment': return withLock_(() => deleteAssessment_(req.id));
    case 'getScores':        return getScores_(req.assessmentId);
    case 'saveScores':       return withLock_(() => saveScores_(req.assessmentId, req.scores));
    case 'changePassword':   return changePassword_(req.oldPassword, req.newPassword);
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
  const myScores = {};
  rows_('Scores').forEach(r => { if (r.student_id === sid) myScores[r.assessment_id] = num_(r.score); });

  const items = assessments_()
    .filter(a => a.classes.indexOf(myClass) !== -1)
    .map(a => ({
      id: a.id, subject: a.subject, title: a.title, max_score: a.max_score,
      score: myScores.hasOwnProperty(a.id) ? myScores[a.id] : null,
    }));
  return { student: st, items: items };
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

/***** ครู: จัดการนักเรียน *****/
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

/***** ครู: รายการคะแนน (เช่น สอบกลางภาค, งานชิ้นที่ 1) *****/
function assessments_() {
  return rows_('Assessments').filter(a => a.id).map(a => ({
    id: a.id,
    subject: a.subject,
    title: a.title,
    max_score: num_(a.max_score) || 0,
    classes: String(a.classes || '').split(',').map(x => x.trim()).filter(Boolean),
    created_at: a.created_at ? new Date(a.created_at).toISOString() : '',
  }));
}

function saveAssessment_(input) {
  input = input || {};
  const a = {
    id: clean_(input.id),
    subject: clean_(input.subject),
    title: clean_(input.title),
    max_score: num_(input.max_score),
    classes: (Array.isArray(input.classes) ? input.classes : []).map(clean_).filter(Boolean),
  };
  if (!a.subject) throw new Error('กรุณาระบุชื่อวิชา');
  if (!a.title) throw new Error('กรุณาระบุชื่อรายการคะแนน');
  if (!(a.max_score > 0)) throw new Error('คะแนนเต็มต้องมากกว่า 0');
  if (!a.classes.length) throw new Error('กรุณาเลือกห้องเรียนอย่างน้อย 1 ห้อง');

  const all = assessments_();
  const i = all.findIndex(x => x.id === a.id);
  if (i >= 0) {
    a.created_at = all[i].created_at;
    all[i] = a;
  } else {
    a.id = 'A' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    a.created_at = new Date().toISOString();
    all.push(a);
  }
  writeAll_('Assessments', all.map(x => Object.assign({}, x, { classes: x.classes.join(',') })));
  return { assessments: assessments_(), id: a.id };
}

function deleteAssessment_(id) {
  const aid = clean_(id);
  writeAll_('Assessments', assessments_().filter(a => a.id !== aid)
    .map(x => Object.assign({}, x, { classes: x.classes.join(',') })));
  writeAll_('Scores', rows_('Scores').filter(r => r.assessment_id !== aid));
  return { assessments: assessments_() };
}

/***** ครู: กรอกคะแนน *****/
function getScores_(assessmentId) {
  const aid = clean_(assessmentId);
  const map = {};
  rows_('Scores').forEach(r => { if (r.assessment_id === aid) map[r.student_id] = num_(r.score); });
  return { scores: map };
}

function saveScores_(assessmentId, scores) {
  const aid = clean_(assessmentId);
  const a = assessments_().find(x => x.id === aid);
  if (!a) throw new Error('ไม่พบรายการคะแนนนี้ (อาจถูกลบไปแล้ว)');
  if (!Array.isArray(scores)) throw new Error('ข้อมูลคะแนนไม่ถูกต้อง');

  const all = rows_('Scores');
  const index = {};
  all.forEach((r, i) => { index[r.student_id + '|' + r.assessment_id] = i; });
  const now = new Date().toISOString();
  const remove = {};
  let saved = 0;

  scores.forEach(item => {
    const sid = clean_(item.studentId);
    if (!sid) return;
    const key = sid + '|' + aid;
    const blank = item.score === '' || item.score === null || item.score === undefined;
    if (blank) { if (index.hasOwnProperty(key)) remove[index[key]] = true; return; }
    const sc = num_(item.score);
    if (isNaN(sc) || sc < 0 || sc > a.max_score) {
      throw new Error('คะแนนของรหัส ' + sid + ' ต้องอยู่ระหว่าง 0 ถึง ' + a.max_score);
    }
    const row = { student_id: sid, assessment_id: aid, score: sc, updated_at: now };
    if (index.hasOwnProperty(key)) all[index[key]] = row;
    else { index[key] = all.length; all.push(row); }
    saved++;
  });

  writeAll_('Scores', all.filter((_, i) => !remove[i]));
  return { saved: saved };
}

/***** ตัวช่วยจัดการชีต *****/
function sheet_(name) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    const cols = SCHEMA[name].cols;
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#ffe58a');
    sh.setFrozenRows(1);
    SCHEMA[name].text.forEach(c => sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'));
  }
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
