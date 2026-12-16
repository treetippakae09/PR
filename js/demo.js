/* โหมดทดลอง: จำลองเซิร์ฟเวอร์ในเบราว์เซอร์ (ทำงานเหมือน apps-script/Code.gs) ใช้เมื่อยังไม่ได้ใส่ API_URL */
const Demo = (() => {
  const KEY = 'scorecard_demo_db_v2';

  function seed() {
    const names = ['ด.ช.กล้า ใจดี', 'ด.ญ.ขวัญใจ รักเรียน', 'ด.ช.คุณภัทร มีสุข', 'ด.ญ.จันทร์เพ็ญ สดใส', 'ด.ช.ชยพล ยิ้มแย้ม', 'ด.ญ.ณิชา แสงทอง'];
    const students = names.map((n, i) => ({
      student_id: String(10001 + i), name: n, grade: 'ป.4', room: i < 3 ? '1' : '2', no: String((i % 3) + 1),
    }));
    const now = Date.now();
    const both = ['ป.4/1', 'ป.4/2'];
    const assessments = [
      { id: 'A1', subject: 'คณิตศาสตร์', title: 'แบบฝึกหัดบทที่ 1', max_score: 10, classes: both, parts: [] },
      { id: 'A2', subject: 'คณิตศาสตร์', title: 'สอบกลางภาค', max_score: 30, classes: both,
        parts: [{ id: 'p1', title: 'ปรนัย', max_score: 20 }, { id: 'p2', title: 'อัตนัย', max_score: 10 }] },
      { id: 'A3', subject: 'วิทยาศาสตร์', title: 'โครงงานพืชผัก', max_score: 20, classes: both, parts: [] },
      { id: 'A4', subject: 'ภาษาอังกฤษ', title: 'สอบคำศัพท์', max_score: 10, classes: ['ป.4/1'], parts: [] },
      { id: 'A5', subject: 'ภาษาไทย', title: 'เขียนเรียงความ', max_score: 15, classes: both,
        parts: [{ id: 'p3', title: 'เนื้อหา', max_score: 10 }, { id: 'p4', title: 'การใช้ภาษา', max_score: 5 }] },
    ].map((a, i) => Object.assign(a, { created_at: new Date(now + i).toISOString() }));
    // คะแนนแต่ละคน: ตัวเลข = คะแนนรวม, array = คะแนนรายการย่อย
    const raw = {
      10001: [9, [18, 8], 18, 8, null], 10002: [7, [15, 6], 15, 10, [8, 4]], 10003: [4, [9, 4], 11, 5, [6, 3]],
      10004: [10, [19, 9], 19, null, [9, 5]], 10005: [6, [12, 5], null, null, [5, null]], 10006: [8, [17, 7], 16, null, [7, 4]],
    };
    const scores = [];
    Object.keys(raw).forEach(sid => raw[sid].forEach((sc, i) => {
      if (sc === null) return;
      const a = assessments[i];
      if (Array.isArray(sc)) {
        const ps = {};
        a.parts.forEach((p, k) => { if (sc[k] !== null) ps[p.id] = sc[k]; });
        scores.push({ student_id: sid, assessment_id: a.id, score: Object.values(ps).reduce((x, y) => x + y, 0), part_scores: ps });
      } else scores.push({ student_id: sid, assessment_id: a.id, score: sc, part_scores: null });
    }));
    return { students, assessments, scores, password: 'teacher1234', tokens: [] };
  }

  const load = () => { let db = null; try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) {} return db || seed(); };
  const save = db => localStorage.setItem(KEY, JSON.stringify(db));
  const clean = v => (v === null || v === undefined ? '' : String(v).trim());
  const blank = v => v === '' || v === null || v === undefined;
  const r2 = n => Math.round(n * 100) / 100;
  const fail = (msg, code) => { const e = new Error(msg); e.code = code; throw e; };
  const newId = p => p + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);

  function route(req, db) {
    const a = req.action;
    if (a === 'lookup') {
      const sid = clean(req.studentId);
      if (!sid) fail('กรุณากรอกรหัสประจำตัวนักเรียน');
      const st = db.students.find(s => s.student_id === sid);
      if (!st) fail('ไม่พบรหัสประจำตัวนี้ ลองตรวจสอบอีกครั้งนะ');
      const cls = `${st.grade}/${st.room}`;
      const mine = {};
      db.scores.forEach(r => { if (r.student_id === sid) mine[r.assessment_id] = r; });
      return {
        student: st,
        items: db.assessments.filter(x => x.classes.includes(cls)).map(x => {
          const r = mine[x.id];
          const ps = (r && r.part_scores) || {};
          return {
            id: x.id, subject: x.subject, title: x.title, max_score: x.max_score, score: r ? r.score : null,
            parts: x.parts.map(p => ({ title: p.title, max_score: p.max_score, score: p.id in ps ? ps[p.id] : null })),
          };
        }),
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
      case 'bootstrap': return { students: db.students, assessments: db.assessments };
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
      case 'saveAssessment': {
        const i = req.assessment || {};
        const x = {
          id: clean(i.id), subject: clean(i.subject), title: clean(i.title), max_score: Number(i.max_score),
          classes: (i.classes || []).map(clean).filter(Boolean),
          parts: (i.parts || []).map(p => ({ id: clean(p.id) || newId('p'), title: clean(p.title), max_score: Number(p.max_score) })),
        };
        x.parts.forEach((p, k) => {
          if (!p.title) fail(`รายการย่อยที่ ${k + 1} ยังไม่มีชื่อ`);
          if (!(p.max_score > 0)) fail(`คะแนนเต็มของรายการย่อย "${p.title}" ต้องมากกว่า 0`);
        });
        if (x.parts.length) x.max_score = r2(x.parts.reduce((s, p) => s + p.max_score, 0));
        if (!x.subject) fail('กรุณาระบุชื่อวิชา');
        if (!x.title) fail('กรุณาระบุชื่อรายการคะแนน');
        if (!(x.max_score > 0)) fail('คะแนนเต็มต้องมากกว่า 0');
        if (!x.classes.length) fail('กรุณาเลือกห้องเรียนอย่างน้อย 1 ห้อง');
        const k = db.assessments.findIndex(y => y.id === x.id);
        if (k >= 0) {
          x.created_at = db.assessments[k].created_at; db.assessments[k] = x;
          if (x.parts.length) {
            const ids = new Set(x.parts.map(p => p.id));
            db.scores = db.scores.filter(r => {
              if (r.assessment_id !== x.id || !r.part_scores) return true;
              Object.keys(r.part_scores).forEach(pid => { if (!ids.has(pid)) delete r.part_scores[pid]; });
              const vals = Object.values(r.part_scores);
              r.score = r2(vals.reduce((s, v) => s + v, 0));
              return vals.length > 0;
            });
          }
        } else { x.id = newId('A'); x.created_at = new Date().toISOString(); db.assessments.push(x); }
        return { assessments: db.assessments, id: x.id };
      }
      case 'deleteAssessment':
        db.assessments = db.assessments.filter(x => x.id !== req.id);
        db.scores = db.scores.filter(s => s.assessment_id !== req.id);
        return { assessments: db.assessments };
      case 'getScores': {
        const map = {}, parts = {};
        db.scores.forEach(r => {
          if (r.assessment_id !== req.assessmentId) return;
          map[r.student_id] = r.score;
          if (r.part_scores) parts[r.student_id] = r.part_scores;
        });
        return { scores: map, parts };
      }
      case 'saveScores': {
        const x = db.assessments.find(y => y.id === req.assessmentId);
        if (!x) fail('ไม่พบรายการคะแนนนี้ (อาจถูกลบไปแล้ว)');
        let saved = 0;
        (req.scores || []).forEach(it => {
          const k = db.scores.findIndex(r => r.student_id === it.studentId && r.assessment_id === x.id);
          let row;
          if (x.parts.length) {
            const merged = {};
            const prev = (k >= 0 && db.scores[k].part_scores) || {};
            x.parts.forEach(p => { if (p.id in prev) merged[p.id] = prev[p.id]; });
            const inp = it.parts || {};
            x.parts.forEach(p => {
              if (!(p.id in inp)) return;
              if (blank(inp[p.id])) { delete merged[p.id]; return; }
              const n = Number(inp[p.id]);
              if (isNaN(n) || n < 0 || n > p.max_score) fail(`คะแนน "${p.title}" ของรหัส ${it.studentId} ต้องอยู่ระหว่าง 0 ถึง ${p.max_score}`);
              merged[p.id] = n;
            });
            const vals = Object.values(merged);
            if (!vals.length) { if (k >= 0) db.scores.splice(k, 1); return; }
            row = { student_id: it.studentId, assessment_id: x.id, score: r2(vals.reduce((s, v) => s + v, 0)), part_scores: merged };
          } else {
            if (blank(it.score)) { if (k >= 0) db.scores.splice(k, 1); return; }
            const sc = Number(it.score);
            if (isNaN(sc) || sc < 0 || sc > x.max_score) fail(`คะแนนของรหัส ${it.studentId} ต้องอยู่ระหว่าง 0 ถึง ${x.max_score}`);
            row = { student_id: it.studentId, assessment_id: x.id, score: sc, part_scores: null };
          }
          if (k >= 0) db.scores[k] = row; else db.scores.push(row);
          saved++;
        });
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
