/* นำเข้าไฟล์ Excel (รายชื่อนักเรียน / คะแนนของแต่ละวิชา) แล้วบันทึกลงชีตอัตโนมัติ — ใช้ไลบรารี SheetJS */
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
   * นำเข้าคะแนนของวิชา (อยู่ในหน้าวิชา)
   *  - 1 คอลัมน์ = 1 คะแนนย่อย (กรอกตรง) หรือ 1 ชิ้นงานในกลุ่ม (เช่น ใบงาน 1, ใบงาน 2 → กลุ่ม "ใบงาน")
   *  - กลุ่มเลือกวิธีคิดได้: รวม / เฉลี่ย / รวมแล้วเทียบเต็ม · คะแนน 0 = ไม่ส่งงาน
   * ===================================================== */
  const SC = { wb: null, det: null, cols: [], subjectId: null };
  const lc = v => String(v || '').trim().toLowerCase();
  const stripMax = h => h.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const curSubject = () => S.subjects.find(s => s.id === SC.subjectId);
  const isMulti = it => it.method && it.method !== 'direct';
  const SUMMARY_RE = /^(รวม|เฉลี่ย|คะแนนรวม|ค่าเฉลี่ย|สรุป|total|sum|avg|average)/i;

  // "คณิต - ใบงาน > ใบงาน 1 (10)" → { group: "ใบงาน", title: "ใบงาน 1" }
  function parseHeader(header) {
    let t = stripMax(header);
    const dash = t.indexOf(' - ');
    if (dash > 0) t = t.slice(dash + 3).trim();
    const gt = t.indexOf('>');
    if (gt > 0) return { group: t.slice(0, gt).trim(), title: t.slice(gt + 1).trim() };
    return { group: '', title: t };
  }
  function guessMax(header, maxVal) {
    const mm = header.match(/\(\s*(?:เต็ม\s*)?(\d+(?:\.\d+)?)\s*(?:คะแนน)?\s*\)|เต็ม\s*(\d+(?:\.\d+)?)/);
    return mm ? Number(mm[1] || mm[2]) : Math.max(1, Math.ceil(maxVal || 0));
  }
  // ชื่อตัดเลขท้าย: "ใบงาน 3" → "ใบงาน", "งานที่2" → "งานที่"
  const stemOf = t => t.replace(/[\s._#-]*\d+\s*$/, '').trim();

  // เดาว่าคอลัมน์นี้คืออะไร → { sel, group, title, max }
  function suggest(subj, c, stems) {
    const { group, title } = parseHeader(c.h);
    const max = guessMax(c.h, c.maxVal);
    if (group) {
      const gi = subj.items.find(i => isMulti(i) && lc(i.title) === lc(group));
      const t = gi && gi.tasks.find(t => lc(t.title) === lc(title));
      if (t) return { sel: `t:${gi.id}:${t.id}` };
      return { sel: '__task', group, title, max };
    }
    const direct = subj.items.find(i => !isMulti(i) && lc(i.title) === lc(title));
    if (direct) return { sel: `i:${direct.id}` };
    const tasks = [];
    subj.items.filter(isMulti).forEach(i => i.tasks.forEach(t => { if (lc(t.title) === lc(title)) tasks.push([i, t]); }));
    if (tasks.length === 1) return { sel: `t:${tasks[0][0].id}:${tasks[0][1].id}` };
    if (SUMMARY_RE.test(title)) return { sel: '', title, max, summary: true };
    const stem = stemOf(title);
    if (stem && stem !== title && stems[lc(stem)] >= 2) return { sel: '__task', group: stem, title, max };
    return { sel: '__item', title, max };
  }

  // ทุกครั้งที่เปิดหน้าวิชา: ผูกช่องวางไฟล์และปุ่มแม่แบบใหม่
  T.onDetail.push(subj => {
    if (SC.subjectId !== subj.id) { SC.wb = null; SC.det = null; SC.cols = []; }
    SC.subjectId = subj.id;
    setupDrop($('#dzSubj'), async file => {
      if (!needLib()) return;
      try {
        SC.wb = await readWorkbook(file);
        $('#dzSubj .dz-name').textContent = '📎 ' + file.name;
        fillSheetSelect($('#subjSheetWrap'), $('#subjSheet'), SC.wb);
        parseScores();
      } catch (e) { toast('อ่านไฟล์ไม่ได้: ' + e.message, 'err'); }
    });
    $('#subjSheet').addEventListener('change', parseScores);
    $('#tplSubj').addEventListener('click', () => downloadTemplate(subj.id));
  });

  function parseScores() {
    const subj = curSubject();
    const box = $('#subjImpPreview');
    if (!subj || !box || !SC.wb) return;
    const det = detect(sheetRows(SC.wb, $('#subjSheet').value));
    SC.det = det;
    if (!det) { box.innerHTML = `<div class="alert" style="margin-top:14px">ไม่พบหัวคอลัมน์ "รหัสประจำตัว" ในไฟล์ — ลองดาวน์โหลดแม่แบบไปใช้</div>`; return; }

    const known = new Map(S.students.map(s => [s.student_id, s]));
    const idents = new Set(Object.values(det.map));
    const ids = det.data.map(r => cell(r, det.map.id)).filter(Boolean);
    const unknown = [...new Set(ids.filter(id => !known.has(id)))];

    SC.cols = det.header.map((h, j) => ({ h, j })).filter(c => c.h && !idents.has(c.j)).map(c => {
      const vals = det.data.map(r => cell(r, c.j)).filter(v => v !== '');
      const nums = vals.map(toNum).filter(n => !isNaN(n));
      return Object.assign(c, { count: nums.length, zeros: nums.filter(n => n === 0).length, maxVal: nums.length ? Math.max(...nums) : 0, notNum: vals.length - nums.length });
    }).filter(c => c.count > 0);

    if (!SC.cols.length) { box.innerHTML = `<div class="alert" style="margin-top:14px">ไม่พบคอลัมน์ที่มีคะแนนเป็นตัวเลขในไฟล์</div>`; return; }

    const stems = {};
    SC.cols.forEach(c => { const p = parseHeader(c.h); const st = stemOf(p.title); if (!p.group && st && st !== p.title) stems[lc(st)] = (stems[lc(st)] || 0) + 1; });

    const directOpts = subj.items.filter(i => !isMulti(i)).map(it => `<option value="i:${esc(it.id)}">${esc(it.title)} (เต็ม ${fmt(it.max_score)})</option>`).join('');
    const taskOpts = subj.items.filter(isMulti).map(it => `<optgroup label="ชิ้นงานใน ${esc(it.title)}">${it.tasks.map(t => `<option value="t:${esc(it.id)}:${esc(t.id)}">${esc(t.title)} (เต็ม ${fmt(t.max_score)})</option>`).join('')}</optgroup>`).join('');
    const groupNames = [...new Set(subj.items.filter(isMulti).map(i => i.title))];

    box.innerHTML = `
      <div class="chips" style="margin:16px 0 10px">
        <span class="chip">นักเรียนในไฟล์ ${ids.length} คน</span>
        <span class="chip tag-new">พบในระบบ ${ids.length - unknown.length} คน</span>
        ${unknown.length ? `<span class="chip tag-bad" title="${esc(unknown.join(', '))}">ไม่พบรหัส ${unknown.length} คน (จะข้าม)</span>` : ''}
        <span class="chip">คอลัมน์คะแนน ${SC.cols.length}</span>
      </div>
      ${unknown.length ? `<p class="small muted" style="margin:0 0 10px">รหัสที่ไม่พบ: ${esc(unknown.slice(0, 15).join(', '))}${unknown.length > 15 ? ' …' : ''} — เพิ่มนักเรียนก่อนถ้าต้องการบันทึกคะแนนของคนเหล่านี้</p>` : ''}
      <datalist id="impGroupList">${groupNames.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <p class="small" style="margin:0 0 10px"><b>① แต่ละคอลัมน์คืออะไร</b> — ชิ้นงานที่ใส่ <b>ชื่อกลุ่มเดียวกัน</b> จะถูกรวมเป็นคะแนนย่อยเดียว · คอลัมน์ที่เป็นผลรวม/ค่าเฉลี่ยในไฟล์ไม่ต้องนำเข้า ระบบคิดให้เอง</p>
      ${SC.cols.map((c, i) => {
        const g = suggest(subj, c, stems);
        c.suggest = g;
        return `
        <div class="map-row" data-i="${i}">
          <div>
            <b>📑 ${esc(c.h)}</b>
            <div class="small muted">มีคะแนน ${c.count} คน · สูงสุด ${fmt(c.maxVal)}${c.zeros ? ` · <b style="color:var(--c700)">ได้ 0 = ไม่ส่ง ${c.zeros} คน</b>` : ''}${c.notNum ? ` · ไม่ใช่ตัวเลข ${c.notNum} ช่อง (จะข้าม)` : ''}${g.summary ? ' · ดูเหมือนคอลัมน์สรุป' : ''}</div>
          </div>
          <select class="input map-sel">
            <option value="">— ไม่นำเข้า —</option>
            <option value="__item">➕ คะแนนย่อยใหม่ (กรอกตรง)</option>
            <option value="__task">🧩 ชิ้นงานในกลุ่ม…</option>
            ${directOpts ? `<optgroup label="คะแนนย่อยที่มีอยู่">${directOpts}</optgroup>` : ''}
            ${taskOpts}
          </select>
          <div class="grid-form new-fields">
            <div class="field f-group"><label>ชื่อกลุ่ม (คะแนนย่อย)</label><input class="input nf-group" list="impGroupList" value="${esc(g.group || '')}" placeholder="เช่น ใบงาน"></div>
            <div class="field"><label class="lb-title">ชื่อ</label><input class="input nf-title" value="${esc(g.title || parseHeader(c.h).title)}"></div>
            <div class="field"><label>คะแนนเต็ม</label><input class="input nf-max" type="number" min="0.01" step="any" value="${g.max || guessMax(c.h, c.maxVal)}"></div>
          </div>
        </div>`;
      }).join('')}
      <div id="impGroups"></div>
      <div class="row" style="margin-top:14px">
        <button class="btn mint" type="button" id="subjImpBtn">💾 บันทึกคะแนนลงชีต</button>
        <button class="btn white" type="button" id="subjImpClear">ยกเลิก</button>
      </div>`;

    $$('.map-row', box).forEach((row, i) => { $('.map-sel', row).value = SC.cols[i].suggest.sel; });
    syncMapRows();
    if (!box.dataset.bound) { // ผูกครั้งเดียวต่อกล่อง
      box.dataset.bound = '1';
      box.addEventListener('change', e => { if (e.target.matches('.map-sel, .g-method')) syncMapRows(); });
      box.addEventListener('input', e => {
        if (e.target.matches('.nf-group, .nf-title, .nf-max')) renderGroups();
        else if (e.target.matches('.g-max')) updateGroupFormula(e.target.closest('.imp-group'));
      });
    }
    $('#subjImpClear').addEventListener('click', clearScores);
    $('#subjImpBtn').addEventListener('click', () => {
      if (!T.confirmLeave()) return;
      T.busy($('#subjImpBtn'), runScoreImport);
    });
  }

  function syncMapRows() {
    $$('#subjImpPreview .map-row').forEach(row => {
      const v = $('.map-sel', row).value;
      $('.new-fields', row).classList.toggle('hidden', v !== '__item' && v !== '__task');
      $('.f-group', row).classList.toggle('hidden', v !== '__task');
      $('.lb-title', row).textContent = v === '__task' ? 'ชื่อชิ้นงาน' : 'ชื่อคะแนนย่อย';
    });
    renderGroups();
  }

  // ② กลุ่มชิ้นงาน: เลือกวิธีคิดคะแนน (กลุ่มใหม่) หรือเพิ่มเข้าคะแนนย่อยเดิม
  function renderGroups() {
    const subj = curSubject();
    const wrap = $('#impGroups');
    if (!subj || !wrap) return;
    const prev = {};
    $$('.imp-group', wrap).forEach(g => { prev[g.dataset.name] = { method: $('.g-method', g) && $('.g-method', g).value, max: $('.g-max', g) && $('.g-max', g).value }; });
    const groups = {};
    $$('#subjImpPreview .map-row').forEach(row => {
      if ($('.map-sel', row).value !== '__task') return;
      const name = $('.nf-group', row).value.trim();
      if (!name) return;
      (groups[lc(name)] = groups[lc(name)] || { name, tasks: [] }).tasks.push({ title: $('.nf-title', row).value.trim(), max_score: Number($('.nf-max', row).value) || 0 });
    });
    const list = Object.values(groups);
    if (!list.length) { wrap.innerHTML = ''; return; }
    wrap.innerHTML = `<p class="small" style="margin:16px 0 10px"><b>② กลุ่มชิ้นงาน — คิดคะแนนอย่างไร</b> (นักเรียนจะเห็นวิธีคิดนี้)</p>` + list.map(g => {
      const exist = subj.items.find(i => isMulti(i) && lc(i.title) === lc(g.name));
      if (exist) {
        return `<div class="imp-group" data-name="${esc(g.name)}"><b>🧩 ${esc(exist.title)}</b> · เพิ่ม ${g.tasks.length} ชิ้นงานเข้าคะแนนย่อยเดิม (${esc(METHOD_LABEL[exist.method])} · เต็ม ${fmt(exist.max_score)})</div>`;
      }
      const p = prev[g.name] || {};
      const method = p.method || 'avg';
      const sumMax = g.tasks.reduce((a, t) => a + t.max_score, 0);
      const max = method === 'sum' ? sumMax : (Number(p.max) || (g.tasks[0] && g.tasks[0].max_score) || 10);
      const f = describeMethod({ method, max_score: max, tasks: g.tasks });
      return `<div class="imp-group" data-name="${esc(g.name)}">
        <div><b>🧩 ${esc(g.name)}</b> <span class="small muted">· ${g.tasks.length} ชิ้นงาน (คะแนนย่อยใหม่)</span></div>
        <div class="grid-form" style="margin-top:8px">
          <div class="field"><label>วิธีคิดคะแนน</label><select class="input g-method">
            <option value="avg" ${method === 'avg' ? 'selected' : ''}>เฉลี่ยทุกชิ้น</option>
            <option value="sum" ${method === 'sum' ? 'selected' : ''}>รวมคะแนนทุกชิ้น</option>
            <option value="scale" ${method === 'scale' ? 'selected' : ''}>รวมแล้วเทียบเป็นคะแนนเต็ม</option>
          </select></div>
          <div class="field"><label>คะแนนเต็มของ "${esc(g.name)}"</label><input class="input g-max ${method === 'sum' ? 'locked' : ''}" type="number" min="0.01" step="any" value="${max}" ${method === 'sum' ? 'readonly' : ''}></div>
        </div>
        <div class="formula">🧮 ${esc(g.name)} = ${esc(f)}</div>
      </div>`;
    }).join('');
  }

  function groupTasks(name) {
    return $$('#subjImpPreview .map-row').filter(row => $('.map-sel', row).value === '__task' && lc($('.nf-group', row).value) === lc(name))
      .map(row => ({ title: $('.nf-title', row).value.trim(), max_score: Number($('.nf-max', row).value) || 0 }));
  }
  function updateGroupFormula(box) {
    if (!box || !$('.g-method', box)) return;
    const f = describeMethod({ method: $('.g-method', box).value, max_score: Number($('.g-max', box).value) || 0, tasks: groupTasks(box.dataset.name) });
    $('.formula', box).textContent = `🧮 ${box.dataset.name} = ${f}`;
  }

  async function runScoreImport() {
    const det = SC.det;
    let subj = curSubject();
    const known = new Map(S.students.map(s => [s.student_id, s]));

    // 1) อ่านการจับคู่ของแต่ละคอลัมน์
    const jobs = [];
    for (const row of $$('#subjImpPreview .map-row')) {
      const c = SC.cols[Number(row.dataset.i)];
      const sel = $('.map-sel', row).value;
      if (!sel) continue;
      const job = { col: c, sel };
      if (sel === '__item' || sel === '__task') {
        job.title = $('.nf-title', row).value.trim();
        job.max = Number($('.nf-max', row).value);
        job.group = $('.nf-group', row).value.trim();
        if (!job.title) throw new Error(`คอลัมน์ "${c.h}": กรุณากรอกชื่อ`);
        if (!(job.max > 0)) throw new Error(`คอลัมน์ "${c.h}": คะแนนเต็มต้องมากกว่า 0`);
        if (sel === '__task' && !job.group) throw new Error(`คอลัมน์ "${c.h}": กรุณาใส่ชื่อกลุ่มของชิ้นงาน`);
      }
      jobs.push(job);
    }
    if (!jobs.length) throw new Error('ยังไม่ได้เลือกคอลัมน์ที่จะนำเข้า');
    const picked = jobs.map(j => j.sel).filter(v => v.includes(':'));
    if (picked.some((v, i) => picked.indexOf(v) !== i)) throw new Error('มีหลายคอลัมน์เลือกช่องคะแนนเดียวกัน');

    const report = [];
    // 2) ห้องของนักเรียนในไฟล์ที่วิชานี้ยังไม่มี → เพิ่มให้วิชา
    const fileClasses = [...new Set(det.data.map(r => known.get(cell(r, det.map.id))).filter(Boolean).map(s => classKey(s.grade, s.room)))];
    const missing = fileClasses.filter(c => !subj.classes.includes(c));
    if (missing.length) {
      const r = await T.call('saveSubject', { subject: Object.assign({}, subj, { classes: subj.classes.concat(missing) }) });
      S.subjects = r.subjects; subj = curSubject();
      report.push(`➕ เพิ่มห้อง ${missing.join(', ')} ให้วิชานี้`);
    }

    // 3) สร้างคะแนนย่อยใหม่ (กรอกตรง)
    for (const job of jobs.filter(j => j.sel === '__item')) {
      const r = await T.call('saveItem', { item: { subject_id: subj.id, title: job.title, max_score: job.max, method: 'direct' } });
      S.subjects = r.subjects; subj = curSubject();
      job.target = { itemId: r.id, max: job.max, label: job.title };
      report.push(`➕ สร้างคะแนนย่อย "${job.title}"`);
    }

    // 4) สร้าง/เพิ่มกลุ่มชิ้นงาน
    const groups = {};
    jobs.filter(j => j.sel === '__task').forEach(j => { (groups[lc(j.group)] = groups[lc(j.group)] || { name: j.group, jobs: [] }).jobs.push(j); });
    for (const g of Object.values(groups)) {
      const exist = subj.items.find(i => isMulti(i) && lc(i.title) === lc(g.name));
      const box = $$('#impGroups .imp-group').find(x => lc(x.dataset.name) === lc(g.name));
      let item;
      if (exist) {
        item = Object.assign({}, exist, { tasks: exist.tasks.concat(g.jobs.map(j => ({ title: j.title, max_score: j.max, note: '' }))) });
      } else {
        const method = box && $('.g-method', box) ? $('.g-method', box).value : 'avg';
        const max = box && $('.g-max', box) ? Number($('.g-max', box).value) : g.jobs[0].max;
        item = { subject_id: subj.id, title: g.name, method, max_score: max, note: '', tasks: g.jobs.map(j => ({ title: j.title, max_score: j.max, note: '' })) };
      }
      const r = await T.call('saveItem', { item });
      S.subjects = r.subjects; subj = curSubject();
      const saved = subj.items.find(i => i.id === r.id);
      const fresh = saved.tasks.slice(saved.tasks.length - g.jobs.length); // ชิ้นงานที่เพิ่งเพิ่ม (ต่อท้าย)
      g.jobs.forEach((j, k) => { j.target = { itemId: saved.id, taskId: fresh[k].id, max: fresh[k].max_score, label: `${saved.title} › ${fresh[k].title}` }; });
      report.push(`🧩 ${exist ? 'เพิ่มชิ้นงานเข้า' : 'สร้างกลุ่ม'} "${saved.title}" (${METHOD_LABEL[saved.method]} · ${g.jobs.length} ชิ้น)`);
    }

    // 5) คอลัมน์ที่จับคู่กับของเดิม
    jobs.filter(j => j.sel.includes(':')).forEach(j => {
      const [kind, itemId, taskId] = j.sel.split(':');
      const it = subj.items.find(i => i.id === itemId);
      if (!it) throw new Error(`ไม่พบคะแนนย่อยของคอลัมน์ "${j.col.h}"`);
      if (kind === 't') {
        const t = it.tasks.find(x => x.id === taskId);
        j.target = { itemId, taskId, max: t.max_score, label: `${it.title} › ${t.title}` };
      } else j.target = { itemId, max: it.max_score, label: it.title };
    });

    // 6) รวมคะแนนทั้งหมดแล้วบันทึกครั้งเดียว
    const scores = [];
    let zeros = 0;
    jobs.forEach(j => {
      const entries = det.data
        .map(r => ({ sid: cell(r, det.map.id), v: cell(r, j.col.j) }))
        .filter(x => x.sid && x.v !== '' && known.has(x.sid) && !isNaN(toNum(x.v)));
      const valid = entries.filter(x => { const n = toNum(x.v); return n >= 0 && n <= j.target.max; });
      valid.forEach(x => {
        const n = toNum(x.v);
        if (n === 0) zeros++;
        scores.push({ studentId: x.sid, itemId: j.target.itemId, taskId: j.target.taskId, score: n });
      });
      const over = entries.length - valid.length;
      report.push(`✅ ${j.target.label}: ${valid.length} คน${over ? ` · ข้าม ${over} คน (เกิน ${fmt(j.target.max)} หรือติดลบ)` : ''}`);
    });
    if (scores.length) await T.call('saveScores', { subjectId: subj.id, scores });

    clearScores();
    T.renderAll(); // วาดหน้าวิชาใหม่ + โหลดตารางคะแนนและงานค้างล่าสุด
    $('#impBox').classList.remove('hidden');
    $('#subjImpPreview').innerHTML = `<div class="alert" style="margin-top:14px;font-weight:600">🎉 นำเข้าคะแนนเรียบร้อย (รวม ${scores.length} ช่อง${zeros ? ` · ไม่ส่งงาน ${zeros} ช่อง ดูได้ที่ "งานค้าง" ด้านล่าง` : ''})${report.map(l => `<div>${esc(l)}</div>`).join('')}</div>`;
    toast('นำเข้าคะแนนเรียบร้อย 🎉');
  }

  function clearScores() {
    SC.wb = null; SC.det = null; SC.cols = [];
    if ($('#subjImpPreview')) $('#subjImpPreview').innerHTML = '';
    if ($('#dzSubj')) $('#dzSubj .dz-name').textContent = '';
    if ($('#subjSheetWrap')) $('#subjSheetWrap').classList.add('hidden');
  }

  // แม่แบบ: รายชื่อห้องที่เลือก + 1 คอลัมน์ต่อ 1 คะแนนย่อย/ชิ้นงาน (มีคะแนนเดิมให้แล้ว)
  function downloadTemplate(subjectId) {
    if (!needLib()) return;
    const subj = S.subjects.find(s => s.id === subjectId);
    const cls = T.gridClass();
    T.busy($('#tplSubj'), async () => {
      const students = S.students.filter(s => classKey(s.grade, s.room) === cls)
        .sort((a, b) => (Number(a.no) || 9999) - (Number(b.no) || 9999) || a.student_id.localeCompare(b.student_id));
      const scores = subj.items.length ? ((await T.call('getScores', { subjectId: subj.id })).scores || {}) : {};
      const cols = [];
      subj.items.forEach(it => {
        if (isMulti(it)) it.tasks.forEach(t => cols.push({ h: `${it.title} > ${t.title} (${fmt(t.max_score)})`, key: it.id + '|' + t.id }));
        else cols.push({ h: `${it.title} (${fmt(it.max_score)})`, key: it.id });
      });
      const header = ['เลขที่', 'รหัสประจำตัว', 'ชื่อ-สกุล'].concat(cols.map(c => c.h));
      if (!cols.length) header.push('งานที่ 1 (10)');
      const aoa = [header].concat(students.map(s => [s.no, s.student_id, s.name].concat(cols.map(c => (scores[s.student_id] || {})[c.key] ?? ''))));
      download(aoa, `คะแนน-${subj.name}-${cls.replace(/\//g, '-')}.xlsx`, [8, 16, 30].concat(header.slice(3).map(h => Math.max(14, h.length + 2))));
      toast('ดาวน์โหลดแม่แบบแล้ว ✏️ กรอกคะแนน (0 = ไม่ส่ง) แล้วนำกลับมาอัปโหลดได้เลย');
    });
  }
})();
