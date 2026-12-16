/* นำเข้าไฟล์ Excel (รายชื่อนักเรียน / คะแนน) แล้วบันทึกลงชีตอัตโนมัติ — ใช้ไลบรารี SheetJS */
(() => {
  const T = window.TeacherApp;
  const S = T.S;

  /* ---------- อ่านไฟล์ ---------- */
  const RE = {
    id: /รหัส|เลขประจำตัว|student.?id|^id$/i,
    cls: /ชั้น\s*\/\s*ห้อง|^class$/i,
    name: /ชื่อ|name/i,
    no: /เลขที่|^no\.?$|^number$/i,
    grade: /ชั้น|grade/i,
    room: /ห้อง|room/i,
  };

  function needLib() {
    if (window.XLSX) return true;
    toast('โหลดตัวอ่านไฟล์ Excel ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วรีเฟรชหน้า', 'err');
    return false;
  }

  async function readWorkbook(file) {
    const buf = await file.arrayBuffer();
    return XLSX.read(buf, { type: 'array' });
  }

  function sheetRows(wb, name) {
    return XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: false, blankrows: false })
      .map(r => r.map(c => String(c ?? '').trim()));
  }

  // หาแถวหัวตาราง (แถวที่มีคำว่า "รหัส") ภายใน 15 แถวแรก แล้วจับคู่คอลัมน์
  function detect(rows) {
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const h = rows[i];
      const idCol = h.findIndex(c => RE.id.test(c));
      if (idCol < 0) continue;
      const map = { id: idCol };
      h.forEach((c, j) => {
        if (j === idCol || !c) return;
        if (map.cls === undefined && RE.cls.test(c)) map.cls = j;
        else if (map.name === undefined && RE.name.test(c)) map.name = j;
        else if (map.no === undefined && RE.no.test(c)) map.no = j;
        else if (map.grade === undefined && RE.grade.test(c) && !RE.room.test(c)) map.grade = j;
        else if (map.room === undefined && RE.room.test(c) && !RE.grade.test(c)) map.room = j;
      });
      return { headerRow: i, header: h, map, data: rows.slice(i + 1).filter(r => r.some(c => c !== '')) };
    }
    return null;
  }

  const cell = (r, j) => (j === undefined ? '' : String(r[j] ?? '').trim());
  const toNum = v => Number(String(v).replace(/,/g, '').trim());
  const splitClass = v => { const k = v.lastIndexOf('/'); return k > 0 ? [v.slice(0, k).trim(), v.slice(k + 1).trim()] : [v, '']; };

  function setupDrop(label, onFile) {
    const input = $('input[type=file]', label);
    input.addEventListener('change', () => { if (input.files[0]) onFile(input.files[0]); input.value = ''; });
    ['dragenter', 'dragover'].forEach(ev => label.addEventListener(ev, e => { e.preventDefault(); label.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => label.addEventListener(ev, e => { e.preventDefault(); label.classList.remove('over'); }));
    label.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) onFile(f); });
  }

  function fillSheetSelect(wrap, sel, wb) {
    sel.innerHTML = wb.SheetNames.map(n => `<option>${esc(n)}</option>`).join('');
    wrap.classList.toggle('hidden', wb.SheetNames.length < 2);
  }

  function download(aoa, filename, widths) {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = widths.map(w => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    XLSX.writeFile(wb, filename);
  }

  /* =====================================================
   * นำเข้ารายชื่อนักเรียน
   * ===================================================== */
  const ST = { wb: null, list: [] };

  setupDrop($('#dzStudents'), async file => {
    if (!needLib()) return;
    try {
      ST.wb = await readWorkbook(file);
      $('#dzStudents .dz-name').textContent = '📎 ' + file.name;
      fillSheetSelect($('#stSheetWrap'), $('#stSheet'), ST.wb);
      parseStudents();
    } catch (e) { toast('อ่านไฟล์ไม่ได้: ' + e.message, 'err'); }
  });
  $('#stSheet').addEventListener('change', parseStudents);
  $('#impGrade').addEventListener('input', () => ST.wb && parseStudents());
  $('#impRoom').addEventListener('input', () => ST.wb && parseStudents());

  function parseStudents() {
    const box = $('#impStudentsPreview');
    const det = detect(sheetRows(ST.wb, $('#stSheet').value));
    if (!det) { ST.list = []; box.innerHTML = `<div class="alert" style="margin-top:14px">ไม่พบหัวคอลัมน์ "รหัสประจำตัว" ในไฟล์ — ลองดาวน์โหลดแม่แบบไปใช้</div>`; return; }
    const m = det.map;
    const defG = $('#impGrade').value.trim(), defR = $('#impRoom').value.trim();
    const existing = new Set(S.students.map(s => s.student_id));
    const seen = new Set();

    ST.list = det.data.map((r, i) => {
      let grade = cell(r, m.grade), room = cell(r, m.room);
      const cv = cell(r, m.cls);
      if (cv) { const [g, rm] = splitClass(cv); grade = grade || g; room = room || rm; }
      if (grade.includes('/') && !room) [grade, room] = splitClass(grade);
      const s = {
        student_id: cell(r, m.id), name: cell(r, m.name),
        grade: grade || defG, room: room || defR, no: cell(r, m.no),
        line: det.headerRow + i + 2,
      };
      s.problem = !s.student_id ? 'ไม่มีรหัส' : !s.name ? 'ไม่มีชื่อ' : (!s.grade || !s.room) ? 'ไม่มีชั้น/ห้อง' : seen.has(s.student_id) ? 'รหัสซ้ำในไฟล์' : '';
      s.status = s.problem ? 'bad' : existing.has(s.student_id) ? 'upd' : 'new';
      seen.add(s.student_id);
      return s;
    });

    const ok = ST.list.filter(s => !s.problem);
    const cnt = k => ST.list.filter(s => s.status === k).length;
    const missing = [m.name === undefined && 'ชื่อ', (m.grade === undefined && m.cls === undefined && !defG) && 'ชั้น', (m.room === undefined && m.cls === undefined && !defR) && 'ห้อง'].filter(Boolean);
    const label = { new: '<span class="chip tag-new">ใหม่</span>', upd: '<span class="chip">อัปเดต</span>', bad: s => `<span class="chip tag-bad">⚠️ ${esc(s.problem)}</span>` };

    box.innerHTML = `
      <div class="chips" style="margin:16px 0 10px">
        <span class="chip">ทั้งหมด ${ST.list.length} แถว</span>
        <span class="chip tag-new">เพิ่มใหม่ ${cnt('new')}</span>
        <span class="chip">อัปเดต ${cnt('upd')}</span>
        ${cnt('bad') ? `<span class="chip tag-bad">มีปัญหา ${cnt('bad')} (จะข้าม)</span>` : ''}
      </div>
      ${missing.length ? `<div class="alert" style="margin-bottom:10px">ไม่พบคอลัมน์: ${missing.join(', ')} — ${missing.includes('ชื่อ') ? 'ตรวจหัวตารางในไฟล์' : 'กรอกชั้น/ห้องในช่องด้านบน'}</div>` : ''}
      <div class="table-wrap" style="max-height:360px;overflow:auto">
        <table>
          <thead><tr><th class="num">แถว</th><th class="num">เลขที่</th><th>รหัส</th><th>ชื่อ-สกุล</th><th>ชั้น/ห้อง</th><th>สถานะ</th></tr></thead>
          <tbody>${ST.list.map(s => `<tr>
            <td class="num muted">${s.line}</td><td class="num">${esc(s.no)}</td><td>${esc(s.student_id)}</td><td>${esc(s.name)}</td>
            <td>${s.grade && s.room ? esc(classKey(s.grade, s.room)) : '-'}</td>
            <td>${s.status === 'bad' ? label.bad(s) : label[s.status]}</td></tr>`).join('')}</tbody>
        </table>
      </div>
      <div class="row" style="margin-top:14px">
        <button class="btn mint" id="impStudentsBtn" ${ok.length ? '' : 'disabled'}>💾 บันทึกนักเรียน ${ok.length} คนลงชีต</button>
        <button class="btn white" id="impStudentsClear">ยกเลิก</button>
      </div>`;

    $('#impStudentsClear').addEventListener('click', clearStudents);
    $('#impStudentsBtn').addEventListener('click', () => T.busy($('#impStudentsBtn'), async () => {
      const payload = ok.map(({ student_id, name, grade, room, no }) => ({ student_id, name, grade, room, no }));
      const r = await T.call('upsertStudents', { students: payload });
      S.students = r.students;
      clearStudents();
      T.renderAll();
      $('#impStudentsPreview').innerHTML = `<div class="alert" style="margin-top:14px">🎉 บันทึกเรียบร้อย · เพิ่มใหม่ ${r.added} คน · อัปเดต ${r.updated} คน</div>`;
      toast(`นำเข้านักเรียน ${payload.length} คนแล้ว 🎉`);
    }));
  }

  function clearStudents() {
    ST.wb = null; ST.list = [];
    $('#impStudentsPreview').innerHTML = '';
    $('#dzStudents .dz-name').textContent = '';
    $('#stSheetWrap').classList.add('hidden');
  }

  $('#tplStudents').addEventListener('click', () => {
    if (!needLib()) return;
    download([
      ['เลขที่', 'รหัสประจำตัว', 'ชื่อ-สกุล', 'ชั้น', 'ห้อง'],
      ['1', '10001', 'ด.ช.ตัวอย่าง ใจดี', 'ป.4', '1'],
      ['2', '10002', 'ด.ญ.ตัวอย่าง รักเรียน', 'ป.4', '1'],
    ], 'แม่แบบ-รายชื่อนักเรียน.xlsx', [8, 16, 30, 8, 8]);
  });

  /* =====================================================
   * นำเข้าคะแนน
   * ===================================================== */
  const SC = { wb: null, det: null, cols: [] };

  // จับคู่หัวคอลัมน์กับรายการคะแนน → คืนค่า "รหัสรายการ" หรือ "รหัสรายการ|รหัสรายการย่อย"
  // รูปแบบหัวคอลัมน์: "วิชา - ชื่องาน (เต็ม)" หรือ "วิชา - ชื่องาน > รายการย่อย (เต็ม)"
  function matchAssessment(header) {
    const base = header.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
    const gt = base.lastIndexOf('>');
    const asmPart = gt > 0 ? base.slice(0, gt).trim() : base;
    const partName = gt > 0 ? base.slice(gt + 1).trim() : '';
    const find = name => S.assessments.find(a => `${a.subject} - ${a.title}`.toLowerCase() === name) ||
      S.assessments.find(a => a.title.toLowerCase() === name);
    const a = find(asmPart);
    if (!a) return null;
    const parts = a.parts || [];
    if (partName) {
      const p = parts.find(x => x.title.toLowerCase() === partName);
      return p ? `${a.id}|${p.id}` : null;
    }
    return parts.length ? null : a.id; // รายการที่มีรายการย่อย ต้องนำเข้าทีละรายการย่อย
  }

  function resolveTarget(value) {
    const [aid, pid] = value.split('|');
    const asm = S.assessments.find(a => a.id === aid);
    const part = pid && asm ? (asm.parts || []).find(p => p.id === pid) : null;
    return { asm, part };
  }

  function guessNew(header, maxVal) {
    let base = header.replace(/\s*\([^)]*\)\s*$/, '').trim();
    let subject = '';
    const dash = base.indexOf(' - ');
    if (dash > 0) { subject = base.slice(0, dash).trim(); base = base.slice(dash + 3).trim(); }
    const mm = header.match(/\(\s*(?:เต็ม\s*)?(\d+(?:\.\d+)?)\s*(?:คะแนน)?\s*\)|เต็ม\s*(\d+(?:\.\d+)?)/);
    const max = mm ? Number(mm[1] || mm[2]) : Math.max(1, Math.ceil(maxVal || 0));
    return { subject, title: base || header, max };
  }

  setupDrop($('#dzScores'), async file => {
    if (!needLib()) return;
    try {
      SC.wb = await readWorkbook(file);
      $('#dzScores .dz-name').textContent = '📎 ' + file.name;
      fillSheetSelect($('#scSheetWrap'), $('#scSheet'), SC.wb);
      parseScores();
    } catch (e) { toast('อ่านไฟล์ไม่ได้: ' + e.message, 'err'); }
  });
  $('#scSheet').addEventListener('change', parseScores);

  function parseScores() {
    const box = $('#impScoresPreview');
    const det = detect(sheetRows(SC.wb, $('#scSheet').value));
    SC.det = det;
    if (!det) { box.innerHTML = `<div class="alert" style="margin-top:14px">ไม่พบหัวคอลัมน์ "รหัสประจำตัว" ในไฟล์ — ลองดาวน์โหลดแม่แบบไปใช้</div>`; return; }

    const known = new Map(S.students.map(s => [s.student_id, s]));
    const idents = new Set(Object.values(det.map));
    const ids = det.data.map(r => cell(r, det.map.id)).filter(Boolean);
    const unknown = [...new Set(ids.filter(id => !known.has(id)))];

    SC.cols = det.header.map((h, j) => ({ h, j })).filter(c => c.h && !idents.has(c.j)).map(c => {
      const vals = det.data.map(r => cell(r, c.j)).filter(v => v !== '');
      const nums = vals.map(toNum).filter(n => !isNaN(n));
      return Object.assign(c, { count: nums.length, maxVal: nums.length ? Math.max(...nums) : 0, notNum: vals.length - nums.length });
    }).filter(c => c.count > 0);

    if (!SC.cols.length) { box.innerHTML = `<div class="alert" style="margin-top:14px">ไม่พบคอลัมน์ที่มีคะแนนเป็นตัวเลขในไฟล์</div>`; return; }

    const lastSubject = (S.assessments[S.assessments.length - 1] || {}).subject || '';
    const groups = {};
    S.assessments.forEach(a => (groups[a.subject] = groups[a.subject] || []).push(a));
    const asmOptions = Object.keys(groups).map(sub =>
      `<optgroup label="${esc(sub)}">${groups[sub].map(a => (a.parts && a.parts.length)
        ? a.parts.map(p => `<option value="${esc(a.id)}|${esc(p.id)}">${esc(a.title)} › ${esc(p.title)} (เต็ม ${fmt(p.max_score)})</option>`).join('')
        : `<option value="${esc(a.id)}">${esc(a.title)} (เต็ม ${fmt(a.max_score)})</option>`).join('')}</optgroup>`).join('');

    box.innerHTML = `
      <div class="chips" style="margin:16px 0 10px">
        <span class="chip">นักเรียนในไฟล์ ${ids.length} คน</span>
        <span class="chip tag-new">พบในระบบ ${ids.length - unknown.length} คน</span>
        ${unknown.length ? `<span class="chip tag-bad" title="${esc(unknown.join(', '))}">ไม่พบรหัส ${unknown.length} คน (จะข้าม)</span>` : ''}
        <span class="chip">คอลัมน์คะแนน ${SC.cols.length}</span>
      </div>
      ${unknown.length ? `<p class="small muted" style="margin:0 0 10px">รหัสที่ไม่พบ: ${esc(unknown.slice(0, 15).join(', '))}${unknown.length > 15 ? ' …' : ''} — เพิ่มนักเรียนก่อนถ้าต้องการบันทึกคะแนนของคนเหล่านี้</p>` : ''}
      <p class="small" style="margin:0 0 10px"><b>เลือกว่าแต่ละคอลัมน์จะบันทึกเป็นรายการคะแนนไหน</b></p>
      ${SC.cols.map((c, i) => {
        const match = matchAssessment(c.h);
        const g = guessNew(c.h, c.maxVal);
        return `
        <div class="map-row" data-i="${i}">
          <div>
            <b>📑 ${esc(c.h)}</b>
            <div class="small muted">มีคะแนน ${c.count} คน · สูงสุด ${fmt(c.maxVal)}${c.notNum ? ` · ไม่ใช่ตัวเลข ${c.notNum} ช่อง (จะข้าม)` : ''}</div>
          </div>
          <select class="input map-sel">
            <option value="">— ไม่นำเข้าคอลัมน์นี้ —</option>
            <option value="__new" ${match ? '' : 'selected'}>➕ สร้างรายการคะแนนใหม่</option>
            ${asmOptions}
          </select>
          <div class="grid-form new-fields ${match ? 'hidden' : ''}">
            <div class="field"><label>วิชา</label><input class="input nf-subject" list="subjectList" value="${esc(g.subject || lastSubject)}" placeholder="เช่น คณิตศาสตร์"></div>
            <div class="field"><label>ชื่อรายการ</label><input class="input nf-title" value="${esc(g.title)}"></div>
            <div class="field"><label>คะแนนเต็ม</label><input class="input nf-max" type="number" min="0.01" step="any" value="${g.max}"></div>
          </div>
        </div>`;
      }).join('')}
      <div class="row" style="margin-top:14px">
        <button class="btn mint" id="impScoresBtn">💾 บันทึกคะแนนลงชีต</button>
        <button class="btn white" id="impScoresClear">ยกเลิก</button>
      </div>
      <div id="impScoresResult"></div>`;

    $$('.map-row', box).forEach((row, i) => {
      const match = matchAssessment(SC.cols[i].h);
      if (match) $('.map-sel', row).value = match;
      $('.map-sel', row).addEventListener('change', e => $('.new-fields', row).classList.toggle('hidden', e.target.value !== '__new'));
    });
    $('#impScoresClear').addEventListener('click', clearScores);
    $('#impScoresBtn').addEventListener('click', () => T.busy($('#impScoresBtn'), runScoreImport));
  }

  async function runScoreImport() {
    const det = SC.det;
    const known = new Map(S.students.map(s => [s.student_id, s]));
    const rows = $$('#impScoresPreview .map-row');

    // ตรวจข้อมูลก่อนบันทึกจริง
    const jobs = [];
    for (const row of rows) {
      const c = SC.cols[Number(row.dataset.i)];
      const sel = $('.map-sel', row).value;
      if (!sel) continue;
      const job = { col: c, assessmentId: sel };
      if (sel === '__new') {
        job.newAsm = { subject: $('.nf-subject', row).value.trim(), title: $('.nf-title', row).value.trim(), max_score: Number($('.nf-max', row).value) };
        if (!job.newAsm.subject || !job.newAsm.title) throw new Error(`คอลัมน์ "${c.h}": กรุณากรอกวิชาและชื่อรายการ`);
        if (!(job.newAsm.max_score > 0)) throw new Error(`คอลัมน์ "${c.h}": คะแนนเต็มต้องมากกว่า 0`);
      }
      jobs.push(job);
    }
    if (!jobs.length) throw new Error('ยังไม่ได้เลือกคอลัมน์ที่จะนำเข้า');
    const dupe = jobs.map(j => j.assessmentId).filter(id => id !== '__new').find((id, i, arr) => arr.indexOf(id) !== i);
    if (dupe) throw new Error('มีหลายคอลัมน์เลือกรายการคะแนนเดียวกัน');

    const report = [];
    for (const job of jobs) {
      const entries = det.data
        .map(r => ({ sid: cell(r, det.map.id), v: cell(r, job.col.j) }))
        .filter(x => x.sid && x.v !== '' && known.has(x.sid) && !isNaN(toNum(x.v)));
      const classes = [...new Set(entries.map(x => { const s = known.get(x.sid); return classKey(s.grade, s.room); }))];
      if (!entries.length) { report.push(`⚪ ${job.col.h}: ไม่มีคะแนนของนักเรียนที่อยู่ในระบบ (ข้าม)`); continue; }

      let asm, part = null;
      let note = '';
      if (job.newAsm) {
        const r = await T.call('saveAssessment', { assessment: Object.assign({ classes, parts: [] }, job.newAsm) });
        S.assessments = r.assessments;
        asm = S.assessments.find(a => a.id === r.id);
        note = ' (สร้างรายการใหม่)';
      } else {
        ({ asm, part } = resolveTarget(job.assessmentId));
        if (!asm) throw new Error(`ไม่พบรายการคะแนนของคอลัมน์ "${job.col.h}"`);
        const missing = classes.filter(c => !asm.classes.includes(c));
        if (missing.length) {
          const r = await T.call('saveAssessment', { assessment: Object.assign({}, asm, { classes: asm.classes.concat(missing) }) });
          S.assessments = r.assessments;
          ({ asm, part } = resolveTarget(job.assessmentId));
          note = ` (เพิ่มห้อง ${missing.join(', ')} ให้รายการนี้)`;
        }
      }

      const max = part ? part.max_score : asm.max_score;
      const valid = entries.filter(x => { const n = toNum(x.v); return n >= 0 && n <= max; });
      const over = entries.length - valid.length;
      if (valid.length) {
        await T.call('saveScores', {
          assessmentId: asm.id,
          scores: valid.map(x => part ? { studentId: x.sid, parts: { [part.id]: toNum(x.v) } } : { studentId: x.sid, score: toNum(x.v) }),
        });
      }
      const name = `${asm.subject} · ${asm.title}${part ? ' › ' + part.title : ''}`;
      report.push(`✅ ${name}: บันทึก ${valid.length} คน${over ? ` · ข้าม ${over} คน (คะแนนเกิน ${fmt(max)} หรือติดลบ)` : ''}${note}`);
    }

    T.renderAll();
    const res = report.map(l => `<div>${esc(l)}</div>`).join('');
    clearScores();
    $('#impScoresPreview').innerHTML = `<div class="alert" style="margin-top:14px;font-weight:600">🎉 นำเข้าคะแนนเรียบร้อย${res}</div>`;
    toast('นำเข้าคะแนนเรียบร้อย 🎉');
  }

  function clearScores() {
    SC.wb = null; SC.det = null; SC.cols = [];
    $('#impScoresPreview').innerHTML = '';
    $('#dzScores .dz-name').textContent = '';
    $('#scSheetWrap').classList.add('hidden');
  }

  // แม่แบบคะแนน: รายชื่อห้องที่เลือก + คอลัมน์ของทุกรายการคะแนนในห้องนั้น (มีคะแนนเดิมให้แล้ว)
  function renderTplClass() {
    const sel = $('#tplClass');
    const cur = sel.value;
    const classes = sortClasses([...new Set(S.students.map(s => classKey(s.grade, s.room)))]);
    sel.innerHTML = classes.length ? classes.map(c => `<option>${esc(c)}</option>`).join('') : '<option value="">— ยังไม่มีห้อง —</option>';
    if (classes.includes(cur)) sel.value = cur;
  }
  T.onRender.push(renderTplClass);
  renderTplClass();

  $('#tplScores').addEventListener('click', () => {
    if (!needLib()) return;
    const cls = $('#tplClass').value;
    if (!cls) return toast('ยังไม่มีนักเรียนในระบบ', 'err');
    const btn = $('#tplScores');
    T.busy(btn, async () => {
      const students = S.students.filter(s => classKey(s.grade, s.room) === cls)
        .sort((a, b) => (Number(a.no) || 9999) - (Number(b.no) || 9999) || a.student_id.localeCompare(b.student_id));
      const asms = S.assessments.filter(a => a.classes.includes(cls));
      const results = await Promise.all(asms.map(a => T.call('getScores', { assessmentId: a.id })));
      // 1 คอลัมน์ต่อรายการคะแนน หรือ 1 คอลัมน์ต่อรายการย่อย
      const cols = [];
      asms.forEach((a, k) => {
        const r = results[k];
        if (a.parts && a.parts.length) {
          a.parts.forEach(p => cols.push({
            h: `${a.subject} - ${a.title} > ${p.title} (${fmt(p.max_score)})`,
            get: sid => ((r.parts || {})[sid] || {})[p.id] ?? '',
          }));
        } else {
          cols.push({ h: `${a.subject} - ${a.title} (${fmt(a.max_score)})`, get: sid => (r.scores || {})[sid] ?? '' });
        }
      });
      const header = ['เลขที่', 'รหัสประจำตัว', 'ชื่อ-สกุล'].concat(cols.map(c => c.h));
      const aoa = [header].concat(students.map(s => [s.no, s.student_id, s.name].concat(cols.map(c => c.get(s.student_id)))));
      if (!asms.length) header.push('ชื่องานใหม่ (10)');
      download(aoa, `คะแนน-${cls.replace(/\//g, '-')}.xlsx`, [8, 16, 30].concat(header.slice(3).map(h => Math.max(14, h.length + 2))));
      toast('ดาวน์โหลดแม่แบบแล้ว ✏️ กรอกคะแนนแล้วนำกลับมาอัปโหลดได้เลย');
    });
  });
})();
