/* หน้าครู: จัดการนักเรียน รายการคะแนน และกรอกคะแนน */
(() => {
  const TOKEN_KEY = 'scorecard_teacher_token';
  const S = { token: sessionStorage.getItem(TOKEN_KEY), students: [], assessments: [], scores: {}, editingStudent: null };

  /* ---------- ตัวช่วย ---------- */
  async function call(action, payload = {}) {
    try {
      return await API.call(action, Object.assign({ token: S.token }, payload));
    } catch (err) {
      if (err.code === 'AUTH') { logoutLocal(); toast(err.message, 'err'); }
      throw err;
    }
  }

  async function busy(btn, fn) {
    const html = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> กำลังบันทึก';
    try { return await fn(); }
    catch (err) { if (err.code !== 'AUTH') toast(err.message, 'err'); }
    finally { btn.disabled = false; btn.innerHTML = html; }
  }

  const sortStudents = list => list.slice().sort((a, b) =>
    classKey(a.grade, a.room).localeCompare(classKey(b.grade, b.room), 'th', { numeric: true }) ||
    (Number(a.no) || 9999) - (Number(b.no) || 9999) ||
    a.student_id.localeCompare(b.student_id, 'th', { numeric: true }));

  function allClasses() {
    const set = new Set(S.students.map(s => classKey(s.grade, s.room)));
    S.assessments.forEach(a => a.classes.forEach(c => set.add(c)));
    return sortClasses([...set]);
  }

  /* ---------- ล็อกอิน ---------- */
  function showLogin() {
    $('#appView').classList.add('hidden');
    $('#loginView').classList.remove('hidden');
    $('#pw').focus();
  }

  function logoutLocal() {
    S.token = null;
    sessionStorage.removeItem(TOKEN_KEY);
    dirty.clear();
    showLogin();
  }

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#loginBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> กำลังตรวจสอบ';
    try {
      const { token } = await API.call('login', { password: $('#pw').value });
      S.token = token;
      sessionStorage.setItem(TOKEN_KEY, token);
      $('#pw').value = '';
      await loadAll();
      toast('ยินดีต้อนรับคุณครู 👋');
    } catch (err) {
      toast(err.message, 'err');
      $('#loginForm').classList.remove('shake'); void $('#loginForm').offsetWidth; $('#loginForm').classList.add('shake');
    } finally {
      btn.disabled = false;
      btn.innerHTML = '🔑 เข้าสู่ระบบ';
    }
  });

  async function loadAll() {
    const data = await call('bootstrap');
    S.students = data.students;
    S.assessments = data.assessments;
    $('#loginView').classList.add('hidden');
    $('#appView').classList.remove('hidden');
    renderAll();
  }

  function renderAll() {
    renderDatalists();
    renderStudents();
    renderClassPicker(currentPickerSelection());
    renderAsmList();
    renderScoreSelectors();
    (window.TeacherApp ? window.TeacherApp.onRender : []).forEach(fn => fn());
  }

  $('#refreshBtn').addEventListener('click', async () => {
    if (!confirmLeave()) return;
    try { await loadAll(); toast('โหลดข้อมูลล่าสุดแล้ว'); } catch (e) { if (e.code !== 'AUTH') toast(e.message, 'err'); }
  });

  /* ---------- แท็บ ---------- */
  $$('.tab').forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));
  function switchTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    $$('.panel').forEach(p => p.classList.toggle('hidden', p.id !== 'tab-' + name));
  }

  function renderDatalists() {
    const grades = [...new Set(S.students.map(s => s.grade))];
    $('#gradeList').innerHTML = sortClasses(grades).map(g => `<option value="${esc(g)}">`).join('');
    const subjects = [...new Set(S.assessments.map(a => a.subject))];
    $('#subjectList').innerHTML = subjects.map(s => `<option value="${esc(s)}">`).join('');
  }

  /* =====================================================
   * แท็บ: นักเรียน
   * ===================================================== */
  function renderStudents() {
    const classes = sortClasses([...new Set(S.students.map(s => classKey(s.grade, s.room)))]);
    const sel = $('#stFilter');
    const cur = sel.value;
    sel.innerHTML = `<option value="">ทุกห้อง (${S.students.length} คน)</option>` +
      classes.map(c => `<option value="${esc(c)}">${esc(c)} (${S.students.filter(s => classKey(s.grade, s.room) === c).length} คน)</option>`).join('');
    if (classes.includes(cur)) sel.value = cur;

    const q = $('#stSearch').value.trim().toLowerCase();
    const list = sortStudents(S.students).filter(s =>
      (!sel.value || classKey(s.grade, s.room) === sel.value) &&
      (!q || s.name.toLowerCase().includes(q) || s.student_id.toLowerCase().includes(q)));

    if (!S.students.length) {
      $('#stTable').innerHTML = `<div class="empty"><div class="big">🐣</div><p>ยังไม่มีนักเรียน เพิ่มนักเรียนจากฟอร์มด้านบนได้เลย</p></div>`;
      return;
    }
    $('#stTable').innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th class="num">เลขที่</th><th>รหัส</th><th>ชื่อ-สกุล</th><th>ชั้น/ห้อง</th><th></th></tr></thead>
        <tbody>${list.map(s => `
          <tr>
            <td class="num">${esc(s.no)}</td>
            <td>${esc(s.student_id)}</td>
            <td>${esc(s.name)}</td>
            <td><span class="chip" style="background:${colorFor(s.grade)}">${esc(classKey(s.grade, s.room))}</span></td>
            <td class="act">
              <button class="btn sm white" data-edit="${esc(s.student_id)}" title="แก้ไข">✏️</button>
              <button class="btn sm white" data-del="${esc(s.student_id)}" title="ลบ">🗑️</button>
            </td>
          </tr>`).join('') || '<tr><td colspan="5" class="center muted">ไม่พบนักเรียนที่ค้นหา</td></tr>'}
        </tbody>
      </table></div>`;
  }

  $('#stFilter').addEventListener('change', renderStudents);
  $('#stSearch').addEventListener('input', renderStudents);

  $('#stTable').addEventListener('click', async e => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-del]');
    if (edit) {
      const s = S.students.find(x => x.student_id === edit.dataset.edit);
      if (!s) return;
      S.editingStudent = s.student_id;
      $('#stId').value = s.student_id; $('#stId').readOnly = true;
      $('#stName').value = s.name; $('#stGrade').value = s.grade; $('#stRoom').value = s.room; $('#stNo').value = s.no;
      $('#stFormTitle').textContent = 'แก้ไขข้อมูล ' + s.name;
      $('#stCancel').classList.remove('hidden');
      $('#stForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('#stName').focus();
    }
    if (del) {
      const s = S.students.find(x => x.student_id === del.dataset.del);
      if (!s || !confirm(`ลบ ${s.name} (${s.student_id}) ออกจากระบบ?\nคะแนนทั้งหมดของนักเรียนคนนี้จะถูกลบด้วย`)) return;
      await busy(del, async () => {
        const r = await call('deleteStudent', { studentId: s.student_id });
        S.students = r.students;
        renderAll();
        toast('ลบนักเรียนแล้ว');
      });
    }
  });

  function resetStudentForm() {
    S.editingStudent = null;
    $('#stForm').reset();
    $('#stId').readOnly = false;
    $('#stFormTitle').textContent = 'เพิ่มนักเรียนทีละคน';
    $('#stCancel').classList.add('hidden');
  }
  $('#stCancel').addEventListener('click', resetStudentForm);

  $('#stForm').addEventListener('submit', async e => {
    e.preventDefault();
    const s = {
      student_id: $('#stId').value.trim(), name: $('#stName').value.trim(),
      grade: $('#stGrade').value.trim(), room: $('#stRoom').value.trim(), no: $('#stNo').value.trim(),
    };
    const exists = S.students.some(x => x.student_id === s.student_id);
    if (!S.editingStudent && exists && !confirm(`รหัส ${s.student_id} มีอยู่แล้ว ต้องการแทนที่ข้อมูลเดิมหรือไม่?`)) return;
    await busy($('#stSave'), async () => {
      const r = await call('upsertStudents', { students: [s] });
      S.students = r.students;
      const keepGrade = s.grade, keepRoom = s.room;
      const wasEdit = !!S.editingStudent;
      resetStudentForm();
      if (!wasEdit) { $('#stGrade').value = keepGrade; $('#stRoom').value = keepRoom; $('#stId').focus(); }
      renderAll();
      toast(wasEdit ? 'แก้ไขข้อมูลแล้ว ✨' : `เพิ่ม ${s.name} แล้ว 🎉`);
    });
  });

  // ----- เพิ่มหลายคน -----
  function parseBulk() {
    const grade = $('#bulkGrade').value.trim();
    const room = $('#bulkRoom').value.trim();
    const rows = $('#bulkText').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    return rows.map(line => {
      const c = line.split(/\t|,|;/).map(x => x.trim()).filter(x => x !== '');
      let no = '', id, name;
      if (c.length >= 3) [no, id, name] = c;
      else [id, name] = c;
      return { student_id: id || '', name: name || '', grade, room, no };
    });
  }
  $('#bulkText').addEventListener('input', () => {
    const n = parseBulk().length;
    $('#bulkInfo').textContent = n ? `พบ ${n} คน` : '';
  });
  $('#bulkBtn').addEventListener('click', async () => {
    const list = parseBulk();
    if (!$('#bulkGrade').value.trim() || !$('#bulkRoom').value.trim()) return toast('กรุณาระบุชั้นและห้องก่อน', 'err');
    if (!list.length) return toast('ยังไม่ได้วางรายชื่อ', 'err');
    const bad = list.findIndex(s => !s.student_id || !s.name);
    if (bad >= 0) return toast(`บรรทัดที่ ${bad + 1} ข้อมูลไม่ครบ (ต้องมีรหัสและชื่อ)`, 'err');
    await busy($('#bulkBtn'), async () => {
      const r = await call('upsertStudents', { students: list });
      S.students = r.students;
      $('#bulkText').value = ''; $('#bulkInfo').textContent = '';
      renderAll();
      toast(`เพิ่มใหม่ ${r.added} คน · อัปเดต ${r.updated} คน 🎉`);
    });
  });

  /* =====================================================
   * แท็บ: รายการคะแนน
   * ===================================================== */
  function currentPickerSelection() {
    return $$('#asmClasses input:checked').map(i => i.value);
  }

  function renderClassPicker(selected = []) {
    const classes = allClasses();
    if (!classes.length) {
      $('#asmClasses').innerHTML = '<p class="muted small">ยังไม่มีห้องเรียน — เพิ่มนักเรียนที่แท็บ "นักเรียน" ก่อน แล้วห้องจะขึ้นมาให้เลือก</p>';
      return;
    }
    const byGrade = {};
    classes.forEach(c => { const g = c.slice(0, c.lastIndexOf('/')); (byGrade[g] = byGrade[g] || []).push(c); });
    $('#asmClasses').innerHTML = Object.keys(byGrade).map(g => `
      <div class="class-group">
        <span class="gname">${esc(g)}</span>
        <button type="button" class="btn sm white" data-allgrade="${esc(g)}">เลือกทั้งชั้น</button>
        <div class="chips" style="margin-top:8px">
          ${byGrade[g].map(c => `<label class="chip check-chip"><input type="checkbox" value="${esc(c)}" data-grade="${esc(g)}" ${selected.includes(c) ? 'checked' : ''}>${esc(c)}</label>`).join('')}
        </div>
      </div>`).join('');
  }

  $('#asmClasses').addEventListener('click', e => {
    const b = e.target.closest('[data-allgrade]');
    if (!b) return;
    const boxes = $$('#asmClasses input').filter(i => i.dataset.grade === b.dataset.allgrade);
    const allOn = boxes.every(i => i.checked);
    boxes.forEach(i => { i.checked = !allOn; });
  });

  function resetAsmForm() {
    $('#asmForm').reset();
    $('#asmId').value = '';
    $('#asmFormTitle').textContent = 'สร้างรายการคะแนนใหม่';
    $('#asmCancel').classList.add('hidden');
    renderClassPicker([]);
    setParts([]);
  }
  $('#asmCancel').addEventListener('click', resetAsmForm);

  // ----- รายการย่อย (ไม่บังคับ) -----
  function partRowHtml(p = {}) {
    return `<div class="part-row" data-id="${esc(p.id || '')}">
      <span class="part-no"></span>
      <input class="input p-title" placeholder="ชื่อรายการย่อย เช่น ปรนัย" value="${esc(p.title || '')}">
      <input class="input p-max" type="number" min="0.01" step="any" placeholder="เต็ม" value="${p.max_score ?? ''}">
      <button type="button" class="btn sm white p-del" title="ลบรายการย่อย">✕</button>
    </div>`;
  }
  function setParts(parts) {
    $('#asmParts').innerHTML = parts.map(partRowHtml).join('');
    syncParts();
  }
  function syncParts() {
    const rows = $$('#asmParts .part-row');
    rows.forEach((r, i) => { $('.part-no', r).textContent = i + 1; });
    const max = $('#asmMax');
    if (rows.length) {
      const sum = rows.reduce((s, r) => s + (Number($('.p-max', r).value) || 0), 0);
      max.value = sum ? fmt(sum) : '';
      max.readOnly = true;
      $('#asmMaxHint').textContent = '(รวมจากรายการย่อย)';
    } else {
      max.readOnly = false;
      $('#asmMaxHint').textContent = '';
    }
    $('#asmMax').classList.toggle('locked', rows.length > 0);
  }
  $('#addPart').addEventListener('click', () => {
    $('#asmParts').insertAdjacentHTML('beforeend', partRowHtml());
    syncParts();
    $$('#asmParts .p-title').pop().focus();
  });
  $('#asmParts').addEventListener('input', syncParts);
  $('#asmParts').addEventListener('click', e => {
    const d = e.target.closest('.p-del');
    if (!d) return;
    d.closest('.part-row').remove();
    syncParts();
  });

  $('#asmForm').addEventListener('submit', async e => {
    e.preventDefault();
    const parts = $$('#asmParts .part-row').map(r => ({
      id: r.dataset.id, title: $('.p-title', r).value.trim(), max_score: Number($('.p-max', r).value),
    }));
    const badPart = parts.findIndex(p => !p.title || !(p.max_score > 0));
    if (badPart >= 0) return toast(`รายการย่อยที่ ${badPart + 1}: กรอกชื่อและคะแนนเต็มให้ครบ`, 'err');
    const a = {
      id: $('#asmId').value, subject: $('#asmSubject').value.trim(), title: $('#asmTitle').value.trim(),
      max_score: parts.length ? parts.reduce((x, p) => x + p.max_score, 0) : Number($('#asmMax').value),
      classes: currentPickerSelection(), parts,
    };
    if (!a.classes.length) return toast('เลือกห้องเรียนอย่างน้อย 1 ห้อง', 'err');
    if (a.id) {
      const old = S.assessments.find(x => x.id === a.id) || {};
      const removed = (old.parts || []).filter(p => !parts.some(q => q.id === p.id));
      if (removed.length && !confirm(`รายการย่อย ${removed.map(p => `"${p.title}"`).join(', ')} จะถูกลบ พร้อมคะแนนที่กรอกไว้\nต้องการบันทึกหรือไม่?`)) return;
      if (!(old.parts || []).length && parts.length && !confirm('รายการนี้จะเปลี่ยนเป็นแบบมีรายการย่อย คะแนนรวมเดิมยังอยู่ แต่เมื่อกรอกคะแนนรายการย่อยของนักเรียนคนไหน คะแนนรวมของคนนั้นจะคำนวณใหม่จากรายการย่อย\nต้องการบันทึกหรือไม่?')) return;
    }
    await busy($('#asmSave'), async () => {
      const r = await call('saveAssessment', { assessment: a });
      S.assessments = r.assessments;
      const wasEdit = !!a.id;
      resetAsmForm();
      $('#asmSubject').value = a.subject; // สะดวกเวลาเพิ่มหลายรายการในวิชาเดียว
      renderAll();
      toast(wasEdit ? 'แก้ไขรายการแล้ว ✨' : 'สร้างรายการคะแนนแล้ว 🎉');
    });
  });

  function renderAsmList() {
    if (!S.assessments.length) {
      $('#asmList').innerHTML = `<div class="card empty" style="margin-top:22px"><div class="big">📝</div><p>ยังไม่มีรายการคะแนน สร้างรายการแรกจากฟอร์มด้านบนได้เลย</p></div>`;
      return;
    }
    const groups = {};
    S.assessments.forEach(a => (groups[a.subject] = groups[a.subject] || []).push(a));
    $('#asmList').innerHTML = Object.keys(groups).map(sub => `
      <h3 class="subject-group-title">${iconFor(sub)} ${esc(sub)} <span class="muted small">(${groups[sub].length} รายการ)</span></h3>
      <div class="asm-list">
        ${groups[sub].map(a => `
          <div class="card asm-card" style="border-top:12px solid ${colorFor(sub)}">
            <h3>${esc(a.title)}</h3>
            <div class="muted small">คะแนนเต็ม <b>${fmt(a.max_score)}</b>${a.parts && a.parts.length ? ` · 🧩 ${a.parts.length} รายการย่อย` : ''}</div>
            ${a.parts && a.parts.length ? `<ul class="part-list">${a.parts.map(p => `<li><span>${esc(p.title)}</span><b>${fmt(p.max_score)}</b></li>`).join('')}</ul>` : ''}
            <div class="chips" style="margin-top:8px">${a.classes.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
            <div class="row">
              <button class="btn sm pink" data-fill="${esc(a.id)}">✏️ กรอกคะแนน</button>
              <button class="btn sm white" data-aedit="${esc(a.id)}">แก้ไข</button>
              <button class="btn sm white" data-adel="${esc(a.id)}">🗑️</button>
            </div>
          </div>`).join('')}
      </div>`).join('');
  }

  $('#asmList').addEventListener('click', async e => {
    const fill = e.target.closest('[data-fill]');
    const ed = e.target.closest('[data-aedit]');
    const del = e.target.closest('[data-adel]');
    if (fill) {
      if (!confirmLeave()) return;
      dirty.clear();
      $('#scAsm').value = fill.dataset.fill;
      onAsmChange();
      switchTab('scores');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (ed) {
      const a = S.assessments.find(x => x.id === ed.dataset.aedit);
      $('#asmId').value = a.id; $('#asmSubject').value = a.subject; $('#asmTitle').value = a.title; $('#asmMax').value = a.max_score;
      renderClassPicker(a.classes);
      setParts(a.parts || []);
      $('#asmFormTitle').textContent = 'แก้ไขรายการ: ' + a.title;
      $('#asmCancel').classList.remove('hidden');
      $('#asmForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (del) {
      const a = S.assessments.find(x => x.id === del.dataset.adel);
      if (!confirm(`ลบรายการ "${a.subject} · ${a.title}"?\nคะแนนที่กรอกไว้ในรายการนี้จะถูกลบทั้งหมด`)) return;
      await busy(del, async () => {
        const r = await call('deleteAssessment', { id: a.id });
        S.assessments = r.assessments;
        renderAll();
        toast('ลบรายการแล้ว');
      });
    }
  });

  /* =====================================================
   * แท็บ: กรอกคะแนน (รองรับรายการย่อย)
   * ===================================================== */
  const dirty = new Set(); // key = "รหัส|รหัสรายการย่อย" (รายการย่อยว่าง = ไม่มีรายการย่อย)
  const confirmLeave = () => !dirty.size || confirm('มีคะแนนที่ยังไม่ได้บันทึก ต้องการทิ้งการเปลี่ยนแปลงหรือไม่?');
  window.addEventListener('beforeunload', e => { if (dirty.size) { e.preventDefault(); e.returnValue = ''; } });

  function renderScoreSelectors() {
    const sel = $('#scAsm');
    const cur = sel.value;
    if (!S.assessments.length) {
      sel.innerHTML = '<option value="">— ยังไม่มีรายการคะแนน —</option>';
      $('#scClass').innerHTML = '';
      $('#scArea').innerHTML = `<div class="empty"><div class="big">📝</div><p>สร้างรายการคะแนนก่อนที่แท็บ "รายการคะแนน"</p><button class="btn sky" id="goAsm">ไปสร้างรายการ →</button></div>`;
      $('#goAsm').addEventListener('click', () => switchTab('assessments'));
      return;
    }
    const groups = {};
    S.assessments.forEach(a => (groups[a.subject] = groups[a.subject] || []).push(a));
    sel.innerHTML = '<option value="">— เลือกรายการคะแนน —</option>' + Object.keys(groups).map(sub =>
      `<optgroup label="${esc(sub)}">${groups[sub].map(a => `<option value="${esc(a.id)}">${esc(a.title)} (เต็ม ${fmt(a.max_score)}${a.parts && a.parts.length ? ` · ${a.parts.length} รายการย่อย` : ''})</option>`).join('')}</optgroup>`).join('');
    if (S.assessments.some(a => a.id === cur)) sel.value = cur;
    onAsmChange(true);
  }

  let lastAsm = '', lastClass = '';
  $('#scAsm').addEventListener('change', () => {
    if (!confirmLeave()) { $('#scAsm').value = lastAsm; return; }
    dirty.clear();
    onAsmChange();
  });
  $('#scClass').addEventListener('change', () => {
    if (!confirmLeave()) { $('#scClass').value = lastClass; return; }
    dirty.clear();
    loadScoreTable();
  });

  function onAsmChange(keepClass) {
    const a = S.assessments.find(x => x.id === $('#scAsm').value);
    const csel = $('#scClass');
    const prev = csel.value;
    if (!a) {
      csel.innerHTML = '';
      $('#scArea').innerHTML = '<p class="muted center">👆 เลือกรายการคะแนนและห้องเรียนที่ต้องการกรอก</p>';
      lastAsm = ''; lastClass = '';
      return;
    }
    const classes = sortClasses(a.classes);
    csel.innerHTML = classes.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (keepClass && classes.includes(prev)) csel.value = prev;
    loadScoreTable();
  }

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);

  async function loadScoreTable() {
    const a = S.assessments.find(x => x.id === $('#scAsm').value);
    const cls = $('#scClass').value;
    lastAsm = $('#scAsm').value; lastClass = cls;
    if (!a || !cls) return;
    $('#scArea').innerHTML = '<p class="center"><span class="spin" style="display:inline-block;width:22px;height:22px;border:3px solid var(--ink);border-top-color:transparent;border-radius:50%;animation:spin .7s linear infinite"></span></p>';
    let res;
    try { res = await call('getScores', { assessmentId: a.id }); }
    catch (err) { $('#scArea').innerHTML = `<div class="alert">${esc(err.message)}</div>`; return; }
    if ($('#scAsm').value !== a.id || $('#scClass').value !== cls) return; // เปลี่ยนตัวเลือกระหว่างโหลด
    const scores = res.scores || {}, partScores = res.parts || {};
    dirty.clear();

    const list = sortStudents(S.students.filter(s => classKey(s.grade, s.room) === cls));
    if (!list.length) {
      $('#scArea').innerHTML = `<div class="empty"><div class="big">🐣</div><p>ห้อง ${esc(cls)} ยังไม่มีนักเรียน</p></div>`;
      return;
    }
    const parts = a.parts || [];
    const cols = parts.length ? parts : [{ id: '', title: 'คะแนน', max_score: a.max_score }];
    const head = parts.length
      ? parts.map(p => `<th class="center">${esc(p.title)}<div class="th-sub">เต็ม ${fmt(p.max_score)}</div></th>`).join('') +
        `<th class="center">รวม<div class="th-sub">เต็ม ${fmt(a.max_score)}</div></th>`
      : `<th class="center">คะแนน<div class="th-sub">เต็ม ${fmt(a.max_score)}</div></th>`;

    $('#scArea').innerHTML = `
      <div class="row" style="margin-bottom:12px">
        <span class="chip" style="background:${colorFor(a.subject)}">${iconFor(a.subject)} ${esc(a.subject)}</span>
        <span class="chip">${esc(a.title)}</span>
        <span class="chip">เต็ม ${fmt(a.max_score)}</span>
        ${parts.length ? `<span class="chip">🧩 ${parts.length} รายการย่อย</span>` : ''}
        <span class="chip">${esc(cls)}</span>
      </div>
      <p class="muted small">💡 กด Enter เพื่อลงไปช่องถัดไป · วางคะแนนทั้งคอลัมน์จาก Excel ลงช่องแรกได้เลย · เว้นว่าง = ยังไม่มีคะแนน${parts.length ? ' · คะแนนรวมคำนวณให้อัตโนมัติ' : ''}</p>
      <div class="table-wrap"><table>
        <thead><tr><th class="num">เลขที่</th><th>รหัส</th><th>ชื่อ-สกุล</th>${head}</tr></thead>
        <tbody>${list.map(s => {
          const sid = s.student_id;
          const cells = cols.map(c => {
            const v = parts.length ? (has(partScores[sid], c.id) ? partScores[sid][c.id] : '') : (has(scores, sid) ? scores[sid] : '');
            return `<td class="center"><input class="score-input" type="number" inputmode="decimal" step="any" min="0" max="${c.max_score}"
              data-sid="${esc(sid)}" data-part="${esc(c.id)}" data-max="${c.max_score}" data-orig="${esc(v)}" value="${esc(v)}"
              aria-label="${esc(c.title)} ของ ${esc(s.name)}"></td>`;
          }).join('');
          return `<tr>
            <td class="num">${esc(s.no)}</td><td>${esc(sid)}</td><td>${esc(s.name)}</td>${cells}
            ${parts.length ? '<td class="center total-cell">-</td>' : ''}
          </tr>`;
        }).join('')}</tbody>
      </table></div>
      <div class="save-bar">
        <span id="scStats" class="small"></span>
        <span class="spacer"></span>
        <button class="btn mint" id="scSave">💾 บันทึกคะแนน</button>
      </div>`;
    $$('#scArea tbody tr').forEach(updateTotal);
    updateStats(a);
  }

  const keyOf = inp => inp.dataset.sid + '|' + inp.dataset.part;

  function validate(inp) {
    const v = inp.value.trim();
    const max = Number(inp.dataset.max);
    const bad = v !== '' && (isNaN(Number(v)) || Number(v) < 0 || Number(v) > max);
    inp.classList.toggle('bad', bad);
    const changed = v !== String(inp.dataset.orig);
    inp.classList.toggle('dirty', changed && !bad);
    if (changed) dirty.add(keyOf(inp)); else dirty.delete(keyOf(inp));
    return !bad;
  }

  function rowTotal(tr) {
    const vals = $$('.score-input', tr).map(i => i.value.trim()).filter(v => v !== '' && !isNaN(Number(v))).map(Number);
    return vals.length ? vals.reduce((x, y) => x + y, 0) : null;
  }

  function updateTotal(tr) {
    const cell = $('.total-cell', tr);
    if (!cell) return;
    const t = rowTotal(tr);
    cell.textContent = t === null ? '-' : fmt(t);
  }

  function updateStats(a) {
    const rows = $$('#scArea tbody tr');
    const totals = rows.map(rowTotal).filter(t => t !== null);
    const avg = totals.length ? totals.reduce((x, y) => x + y, 0) / totals.length : null;
    const el = $('#scStats');
    if (el) el.innerHTML = `กรอกแล้ว <b>${totals.length}/${rows.length}</b> คน · เฉลี่ย <b>${avg === null ? '-' : fmt(avg)}</b>/${fmt(a.max_score)}` +
      (dirty.size ? ` · <b style="color:var(--c700)">ยังไม่บันทึก ${dirty.size} ช่อง</b>` : '');
  }

  const curAsm = () => S.assessments.find(x => x.id === $('#scAsm').value);
  const columnOf = inp => $$('#scArea .score-input').filter(i => i.dataset.part === inp.dataset.part);

  $('#scArea').addEventListener('input', e => {
    if (!e.target.classList.contains('score-input')) return;
    validate(e.target);
    updateTotal(e.target.closest('tr'));
    updateStats(curAsm());
  });

  // Enter = ลงไปแถวถัดไปในคอลัมน์เดียวกัน (สุดคอลัมน์แล้วไปคอลัมน์ถัดไป)
  $('#scArea').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.classList.contains('score-input')) return;
    e.preventDefault();
    const col = columnOf(e.target);
    let next = col[col.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
    if (!next && !e.shiftKey) {
      const partIds = [...new Set($$('#scArea .score-input').map(i => i.dataset.part))];
      const nextPart = partIds[partIds.indexOf(e.target.dataset.part) + 1];
      if (nextPart !== undefined) next = $$('#scArea .score-input').find(i => i.dataset.part === nextPart);
    }
    if (next) { next.focus(); next.select(); } else $('#scSave').focus();
  });

  $('#scArea').addEventListener('paste', e => {
    if (!e.target.classList.contains('score-input')) return;
    const text = (e.clipboardData || window.clipboardData).getData('text');
    const lines = text.split(/\r?\n/).map(l => l.split('\t')[0].trim());
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    if (lines.length < 2) return; // วางค่าเดียวตามปกติ
    e.preventDefault();
    const col = columnOf(e.target);
    let i = col.indexOf(e.target);
    let n = 0;
    lines.forEach(v => { if (col[i]) { col[i].value = v; validate(col[i]); updateTotal(col[i].closest('tr')); i++; n++; } });
    updateStats(curAsm());
    toast(`วางคะแนน ${n} ช่องแล้ว อย่าลืมกดบันทึก`);
  });

  $('#scArea').addEventListener('click', async e => {
    if (!e.target.closest('#scSave')) return;
    const a = curAsm();
    const inputs = $$('#scArea .score-input');
    if (!inputs.map(validate).every(Boolean)) return toast('มีคะแนนที่ไม่ถูกต้อง (ช่องสีแดง) — ต้องไม่เกินคะแนนเต็มและไม่ติดลบ', 'err');
    if (!dirty.size) return toast('ไม่มีอะไรเปลี่ยนแปลง');
    const val = i => (i.value.trim() === '' ? '' : Number(i.value));
    const sids = [...new Set([...dirty].map(k => k.slice(0, k.lastIndexOf('|'))))];
    const changes = sids.map(sid => {
      const mine = inputs.filter(i => i.dataset.sid === sid);
      if (a.parts && a.parts.length) {
        const parts = {};
        mine.forEach(i => { parts[i.dataset.part] = val(i); });
        return { studentId: sid, parts };
      }
      return { studentId: sid, score: val(mine[0]) };
    });
    await busy($('#scSave'), async () => {
      await call('saveScores', { assessmentId: a.id, scores: changes });
      inputs.forEach(i => { i.dataset.orig = i.value.trim(); i.classList.remove('dirty'); });
      dirty.clear();
      updateStats(a);
      toast(`บันทึกคะแนน ${changes.length} คนแล้ว 🎉`);
    });
  });

  /* =====================================================
   * แท็บ: ตั้งค่า
   * ===================================================== */
  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    if ($('#pwNew').value !== $('#pwNew2').value) return toast('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน', 'err');
    await busy(e.submitter || $('#pwForm button'), async () => {
      await call('changePassword', { oldPassword: $('#pwOld').value, newPassword: $('#pwNew').value });
      $('#pwForm').reset();
      toast('เปลี่ยนรหัสผ่านแล้ว 🔒');
    });
  });

  $('#logoutBtn').addEventListener('click', async () => {
    if (!confirmLeave()) return;
    try { await API.call('logout', { token: S.token }); } catch (e) {}
    logoutLocal();
    toast('ออกจากระบบแล้ว แล้วพบกันใหม่ 👋');
  });

  if (IS_DEMO) {
    $('#demoResetBtn').classList.remove('hidden');
    $('#demoResetBtn').addEventListener('click', () => {
      if (!confirm('ล้างข้อมูลทดลองทั้งหมดและเริ่มใหม่?')) return;
      Demo.reset();
      sessionStorage.removeItem(TOKEN_KEY);
      location.reload();
    });
  }

  // ให้ไฟล์ js/import.js เรียกใช้ได้
  window.TeacherApp = { S, call, busy, renderAll, switchTab, onRender: [] };

  /* ---------- เริ่มต้น ---------- */
  if (S.token) loadAll().catch(err => { if (err.code !== 'AUTH') { toast(err.message, 'err'); showLogin(); } });
  else showLogin();
})();
