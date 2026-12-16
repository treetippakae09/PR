/* โหมดทดลอง: จำลองเซิร์ฟเวอร์ในเบราว์เซอร์ (ทำงานเหมือน apps-script/Code.gs) ใช้เมื่อยังไม่ได้ใส่ API_URL */
const Demo = (() => {
  const KEY = 'scorecard_demo_db_v4';

  function seed() {
    const names = ['ด.ช.กล้า ใจดี', 'ด.ญ.ขวัญใจ รักเรียน', 'ด.ช.คุณภัทร มีสุข', 'ด.ญ.จันทร์เพ็ญ สดใส', 'ด.ช.ชยพล ยิ้มแย้ม', 'ด.ญ.ณิชา แสงทอง'];
    const students = names.map((n, i) => ({
      student_id: String(10001 + i), name: n, grade: 'ป.4', room: i < 3 ? '1' : '2', no: String((i % 3) + 1),
    }));
    const t = i => new Date(Date.now() + i).toISOString();
    const both = ['ป.4/1', 'ป.4/2'];
    const subjects = [
      { id: 'S1', name: 'คณิตศาสตร์', classes: both, created_at: t(1) },
      { id: 'S2', name: 'วิทยาศาสตร์', classes: both, created_at: t(2) },
      { id: 'S3', name: 'ภาษาอังกฤษ', classes: ['ป.4/1'], created_at: t(3) },
      { id: 'S4', name: 'ภาษาไทย', classes: both, created_at: t(4) },
    ];
    const items = [
      { id: 'I1', subject_id: 'S1', title: 'แบบฝึกหัดบทที่ 1', max_score: 10 },
      { id: 'I2', subject_id: 'S1', title: 'สอบกลางภาค', max_score: 30 },
      { id: 'I3', subject_id: 'S1', title: 'งานกลุ่ม', max_score: 10 },
      { id: 'I4', subject_id: 'S2', title: 'โครงงานพืชผัก', max_score: 20 },
      { id: 'I5', subject_id: 'S2', title: 'สอบย่อย', max_score: 10 },
      { id: 'I6', subject_id: 'S3', title: 'สอบคำศัพท์', max_score: 10 },
      { id: 'I7', subject_id: 'S4', title: 'เขียนเรียงความ', max_score: 15 },
    ].map((x, i) => Object.assign(x, { created_at: t(10 + i) }));
    const raw = {
      10001: [9, 26, 8, 18, 7, 8, null], 10002: [7, 21, 9, 15, 6, 10, 12], 10003: [4, 13, 6, 11, 5, 5, 9],
      10004: [10, 28, 10, 19, 9, null, 14], 10005: [6, 17, 7, null, 4, null, 8], 10006: [8, 24, 8, 16, null, null, 11],
    };
    items.forEach(it => Object.assign(it, { method: 'direct', tasks: [], note: '' }));
    items[2].note = 'ส่งรูปผลงานกลุ่มให้ครูทางไลน์ห้อง ภายในวันศุกร์นี้';
    raw[10003][2] = 0; // ไม่ส่งงานกลุ่ม
    const scores = [];
    Object.keys(raw).forEach(sid => raw[sid].forEach((sc, i) => {
      if (sc !== null) scores.push({ student_id: sid, item_id: items[i].id, score: sc, task_scores: {} });
    }));
    // คะแนนย่อยที่คิดจากหลายชิ้นงาน: ใบงาน 3 ชิ้น → เฉลี่ยเป็นเต็ม 10
    const ws = {
      id: 'I8', subject_id: 'S1', title: 'ใบงาน', max_score: 10, method: 'avg', note: '', created_at: t(30),
      tasks: [
        { id: 'T1', title: 'ใบงาน 1 เศษส่วน', max_score: 10, note: '' },
        { id: 'T2', title: 'ใบงาน 2 ทศนิยม', max_score: 10, note: 'ทำใบงานหน้า 24 ในหนังสือ แล้ววางที่โต๊ะครู' },
        { id: 'T3', title: 'ใบงาน 3 โจทย์ปัญหา', max_score: 10, note: 'แก้ข้อ 3-5 ให้แสดงวิธีทำ แล้วส่งใน Google Classroom' },
      ],
    };
    items.push(ws);
    const wsRaw = { 10001: [9, 7, 0], 10002: [8, 9, 10], 10003: [6, 0, 0], 10004: [10, 10, 9], 10005: [7, 8, 6], 10006: [9, 0, 8] };
    Object.keys(wsRaw).forEach(sid => {
      const ts = { T1: wsRaw[sid][0], T2: wsRaw[sid][1], T3: wsRaw[sid][2] };
      scores.push({ student_id: sid, item_id: 'I8', score: calc(ws, ts), task_scores: ts });
    });
    return { students, subjects, items, scores, password: 'teacher1234', tokens: [] };
  }

  const load = () => { let db = null; try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) {} return db || seed(); };
  const save = db => localStorage.setItem(KEY, JSON.stringify(db));
  const clean = v => (v === null || v === undefined ? '' : String(v).trim());
  const blank = v => v === '' || v === null || v === undefined;
  const fail = (msg, code) => { const e = new Error(msg); e.code = code; throw e; };
  const newId = p => p + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  // คิดคะแนนจากชิ้นงาน (นับเฉพาะชิ้นที่มีคะแนนแล้ว) — เหมือน calcItem_ ใน Code.gs
  function calc(it, ts) {
    const done = it.tasks.filter(t => t.id in ts && !blank(ts[t.id]));
    if (!done.length) return null;
    const sum = done.reduce((a, t) => a + Number(ts[t.id]), 0);
    const maxSum = done.reduce((a, t) => a + t.max_score, 0);
    let v;
    if (it.method === 'sum') v = sum;
    else if (it.method === 'avg') v = done.reduce((a, t) => a + Number(ts[t.id]) / t.max_score, 0) / done.length * it.max_score;
    else v = maxSum ? sum / maxSum * it.max_score : 0;
    return Math.round(v * 100) / 100;
  }
  const subjectsOf = db => db.subjects.map(s => Object.assign({}, s, { items: db.items.filter(i => i.subject_id === s.id) }));

  function route(req, db) {
    const a = req.action;
    if (a === 'lookup') {
      const sid = clean(req.studentId);
      if (!sid) fail('กรุณากรอกรหัสประจำตัวนักเรียน');
      const st = db.students.find(s => s.student_id === sid);
      if (!st) fail('ไม่พบรหัสประจำตัวนี้ ลองตรวจสอบอีกครั้งนะ');
      const cls = `${st.grade}/${st.room}`;
      const mine = {};
      db.scores.forEach(r => { if (r.student_id === sid) mine[r.item_id] = r; });
      return {
        student: st,
        subjects: subjectsOf(db).filter(s => s.classes.includes(cls)).map(s => ({
          id: s.id, name: s.name,
          items: s.items.map(i => {
            const r = mine[i.id], ts = (r && r.task_scores) || {};
            return {
              id: i.id, title: i.title, max_score: i.max_score, method: i.method, note: i.note,
              score: r && !blank(r.score) ? r.score : null,
              tasks: i.tasks.map(t => ({ id: t.id, title: t.title, max_score: t.max_score, note: t.note, score: t.id in ts ? ts[t.id] : null })),
            };
          }),
        })),
      };
    }
    if (a === 'login') {
      if (String(req.password || '') !== db.password) fail('รหัสผ่านไม่ถูกต้อง');
      const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
      db.tokens.push(token);
      return { token };
    }
    if (!db.tokens.includes(req.token)) fail('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่', 'AUTH');

    switch (a) {
      case 'logout': db.tokens = db.tokens.filter(t => t !== req.token); return true;
      case 'bootstrap': return { students: db.students, subjects: subjectsOf(db) };
      case 'upsertStudents': {
        const list = req.students || [];
        if (!list.length) fail('ไม่มีข้อมูลนักเรียน');
        let added = 0, updated = 0;
        list.forEach((raw, idx) => {
          const s = { student_id: clean(raw.student_id), name: clean(raw.name), grade: clean(raw.grade), room: clean(raw.room), no: clean(raw.no) };
          const where = list.length > 1 ? ` (แถวที่ ${idx + 1})` : '';
          if (!s.student_id) fail('ไม่มีรหัสประจำตัว' + where);
          if (!s.name) fail('ไม่มีชื่อนักเรียน' + where);
          if (!s.grade || !s.room) fail('ต้องระบุชั้นและห้อง' + where);
          const i = db.students.findIndex(x => x.student_id === s.student_id);
          if (i >= 0) { db.students[i] = s; updated++; } else { db.students.push(s); added++; }
        });
        return { added, updated, students: db.students };
      }
      case 'deleteStudent':
        db.students = db.students.filter(s => s.student_id !== req.studentId);
        db.scores = db.scores.filter(s => s.student_id !== req.studentId);
        return { students: db.students };
      case 'saveSubject': {
        const i = req.subject || {};
        const s = { id: clean(i.id), name: clean(i.name), classes: (i.classes || []).map(clean).filter(Boolean) };
        if (!s.name) fail('กรุณาระบุชื่อวิชา');
        if (!s.classes.length) fail('กรุณาเลือกห้องเรียนอย่างน้อย 1 ห้อง');
        const k = db.subjects.findIndex(x => x.id === s.id);
        if (k >= 0) { s.created_at = db.subjects[k].created_at; db.subjects[k] = s; }
        else { s.id = newId('S'); s.created_at = new Date().toISOString(); db.subjects.push(s); }
        return { subjects: subjectsOf(db), id: s.id };
      }
      case 'deleteSubject': {
        const ids = new Set(db.items.filter(i => i.subject_id === req.id).map(i => i.id));
        db.subjects = db.subjects.filter(s => s.id !== req.id);
        db.items = db.items.filter(i => i.subject_id !== req.id);
        db.scores = db.scores.filter(r => !ids.has(r.item_id));
        return { subjects: subjectsOf(db) };
      }
      case 'saveItem': {
        const i = req.item || {};
        const method = ['direct', 'sum', 'avg', 'scale'].includes(i.method) ? i.method : 'direct';
        const it = {
          id: clean(i.id), subject_id: clean(i.subject_id), title: clean(i.title), max_score: Number(i.max_score),
          method, note: clean(i.note),
          tasks: method === 'direct' ? [] : (i.tasks || []).map(t => ({ id: clean(t.id) || newId('T'), title: clean(t.title), max_score: Number(t.max_score), note: clean(t.note) })),
        };
        if (!db.subjects.some(s => s.id === it.subject_id)) fail('ไม่พบวิชานี้ (อาจถูกลบไปแล้ว)');
        if (!it.title) fail('กรุณาระบุชื่อคะแนนย่อย');
        if (method !== 'direct') {
          if (!it.tasks.length) fail('เพิ่มชิ้นงานอย่างน้อย 1 ชิ้น');
          it.tasks.forEach((t, n) => {
            if (!t.title) fail(`ชิ้นงานที่ ${n + 1} ยังไม่มีชื่อ`);
            if (!(t.max_score > 0)) fail(`คะแนนเต็มของ "${t.title}" ต้องมากกว่า 0`);
          });
          if (method === 'sum') it.max_score = it.tasks.reduce((a, t) => a + t.max_score, 0);
        }
        if (!(it.max_score > 0)) fail('คะแนนเต็มต้องมากกว่า 0');
        const k = db.items.findIndex(x => x.id === it.id);
        if (k >= 0) {
          it.created_at = db.items[k].created_at; it.subject_id = db.items[k].subject_id;
          const keep = Object.fromEntries(it.tasks.map(t => [t.id, t]));
          db.scores.forEach(r => {
            if (r.item_id !== it.id) return;
            if (method === 'direct') {
              if (r.score > it.max_score) fail(`มีนักเรียนได้คะแนนเกิน ${it.max_score} — แก้คะแนนก่อนลดคะแนนเต็ม`);
              r.task_scores = {};
              return;
            }
            const ts = r.task_scores || {};
            Object.keys(ts).forEach(id => {
              if (!keep[id]) delete ts[id];
              else if (ts[id] > keep[id].max_score) fail(`มีนักเรียนได้คะแนน "${keep[id].title}" เกิน ${keep[id].max_score} — แก้คะแนนก่อนลดคะแนนเต็ม`);
            });
            r.task_scores = ts;
            r.score = calc(it, ts);
          });
          db.scores = db.scores.filter(r => !(r.item_id === it.id && blank(r.score)));
          db.items[k] = it;
        } else { it.id = newId('I'); it.created_at = new Date().toISOString(); db.items.push(it); }
        return { subjects: subjectsOf(db), id: it.id };
      }
      case 'deleteItem':
        db.items = db.items.filter(i => i.id !== req.id);
        db.scores = db.scores.filter(r => r.item_id !== req.id);
        return { subjects: subjectsOf(db) };
      case 'getScores': {
        const subj = subjectsOf(db).find(s => s.id === req.subjectId);
        if (!subj) fail('ไม่พบวิชานี้ (อาจถูกลบไปแล้ว)');
        const ids = new Set(subj.items.map(i => i.id));
        const map = {};
        db.scores.forEach(r => {
          if (!ids.has(r.item_id)) return;
          const m = (map[r.student_id] = map[r.student_id] || {});
          if (!blank(r.score)) m[r.item_id] = r.score;
          Object.keys(r.task_scores || {}).forEach(k => { m[r.item_id + '|' + k] = r.task_scores[k]; });
        });
        return { scores: map };
      }
      case 'saveScores': {
        const subj = subjectsOf(db).find(s => s.id === req.subjectId);
        if (!subj) fail('ไม่พบวิชานี้ (อาจถูกลบไปแล้ว)');
        let saved = 0;
        (req.scores || []).forEach(x => {
          const it = subj.items.find(i => i.id === x.itemId);
          if (!it) fail(`ไม่พบคะแนนย่อยนี้ในวิชา ${subj.name} (อาจถูกลบไปแล้ว)`);
          let row = db.scores.find(r => r.student_id === x.studentId && r.item_id === it.id);
          if (!row) { row = { student_id: x.studentId, item_id: it.id, score: '', task_scores: {} }; db.scores.push(row); }
          const sc = Number(x.score);
          if (it.method === 'direct') {
            if (!blank(x.score) && (isNaN(sc) || sc < 0 || sc > it.max_score)) fail(`คะแนน "${it.title}" ของรหัส ${x.studentId} ต้องอยู่ระหว่าง 0 ถึง ${it.max_score}`);
            row.score = blank(x.score) ? '' : sc;
          } else {
            const t = it.tasks.find(t => t.id === x.taskId);
            if (!t) fail(`ไม่พบชิ้นงานนี้ใน "${it.title}" (อาจถูกลบไปแล้ว)`);
            if (!blank(x.score) && (isNaN(sc) || sc < 0 || sc > t.max_score)) fail(`คะแนน "${t.title}" ของรหัส ${x.studentId} ต้องอยู่ระหว่าง 0 ถึง ${t.max_score}`);
            row.task_scores = row.task_scores || {};
            if (blank(x.score)) delete row.task_scores[t.id]; else row.task_scores[t.id] = sc;
            row.score = calc(it, row.task_scores);
          }
          saved++;
        });
        db.scores = db.scores.filter(r => !blank(r.score) || Object.keys(r.task_scores || {}).length);
        return { saved };
      }
      case 'changePassword':
        if (String(req.oldPassword || '') !== db.password) fail('รหัสผ่านเดิมไม่ถูกต้อง');
        if (!req.newPassword || String(req.newPassword).length < 6) fail('รหัสผ่านใหม่ต้องยาวอย่างน้อย 6 ตัวอักษร');
        db.password = String(req.newPassword);
        return true;
    }
    fail('ไม่รู้จักคำสั่ง: ' + a);
  }

  return {
    handle(req) {
      return new Promise((resolve, reject) => setTimeout(() => {
        const db = load();
        try {
          const out = route(req, db);
          save(db);
          resolve(JSON.parse(JSON.stringify(out)));
        } catch (e) { reject(e); }
      }, 250));
    },
    reset() { localStorage.removeItem(KEY); },
  };
})();
