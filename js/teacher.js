/* หน้าครู: วิชา → คะแนนย่อย → กรอกคะแนน, จัดการนักเรียน */
(() => {
  const TOKEN_KEY = 'scorecard_teacher_token';
  const S = { token: sessionStorage.getItem(TOKEN_KEY), students: [], subjects: [], current: null, editingStudent: null };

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
    finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = html; } }
  }

  const sortStudents = list => list.slice().sort((a, b) =>
    classKey(a.grade, a.room).localeCompare(classKey(b.grade, b.room), 'th', { numeric: true }) ||
    (Number(a.no) || 9999) - (Number(b.no) || 9999) ||
    a.student_id.localeCompare(b.student_id, 'th', { numeric: true }));

  function allClasses() {
    const set = new Set(S.students.map(s => classKey(s.grade, s.room)));
    S.subjects.forEach(s => s.classes.forEach(c => set.add(c)));
    return sortClasses([...set]);
  }
  const subjectById = id => S.subjects.find(s => s.id === id);
  const totalMax = s => s.items.reduce((x, i) => x + i.max_score, 0);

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
    S.subjects = data.subjects;
    $('#loginView').classList.add('hidden');
    $('#appView').classList.remove('hidden');
    renderAll();
  }

  function renderAll() {
    renderDatalists();
    renderStudents();
    renderSubjects();
    (window.TeacherApp ? window.TeacherApp.onRender : []).forEach(fn => fn());
  }

  $('#refreshBtn').addEventListener('click', async () => {
    if (!confirmLeave()) return;
    try { await loadAll(); toast('โหลดข้อมูลล่าสุดแล้ว'); } catch (e) { if (e.code !== 'AUTH') toast(e.message, 'err'); }
  });

  /* ---------- แท็บ ---------- */
  $$('.tab').forEach(t => t.addEventListener('click', () => {
    if (t.dataset.tab !== 'subjects' && !confirmLeave()) return;
    if (t.dataset.tab !== 'subjects') dirty.clear();
    switchTab(t.dataset.tab);
  }));
  function switchTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    $$('.panel').forEach(p => p.classList.toggle('hidden', p.id !== 'tab-' + name));
  }

  function renderDatalists() {
    const grades = [...new Set(S.students.map(s => s.grade))];
    $('#gradeList').innerHTML = sortClasses(grades).map(g => `<option value="${esc(g)}">`).join('');
    const names = [...new Set(S.subjects.map(s => s.name))];
    $('#subjectList').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
  }

  /* =====================================================
   * แท็บ: วิชาและคะแนน
   * ===================================================== */
  function showView(v) {
    $('#subjListView').classList.toggle('hidden', v !== 'list');
    $('#subjFormView').classList.toggle('hidden', v !== 'form');
    $('#subjDetailView').classList.toggle('hidden', v !== 'detail');
  }
  const inForm = () => !$('#subjFormView').classList.contains('hidden');

  function renderSubjects() {
    renderSubjGrid();
    if (inForm()) return; // กำลังกรอกฟอร์มวิชาอยู่ ไม่เปลี่ยนหน้า
    if (S.current && subjectById(S.current)) renderDetail();
    else { S.current = null; showView('list'); }
  }

  // ----- รายการวิชา -----
  function renderSubjGrid() {
    if (!S.subjects.length) {
      $('#subjGrid').innerHTML = `<div class="card empty" style="grid-column:1/-1">
        <div class="big">📚</div><h3>ยังไม่มีวิชา</h3>
        <p class="muted">เริ่มจากสร้างวิชา แล้วเพิ่มคะแนนย่อย เช่น งานชิ้นที่ 1, สอบกลางภาค</p>
        <button class="btn pink" type="button" data-new-subj>➕ สร้างวิชาแรก</button></div>`;
      return;
    }
    $('#subjGrid').innerHTML = S.subjects.map(s => `
      <button type="button" class="card subj-card" data-open="${esc(s.id)}">
        <div class="subj-card-head" style="background:${colorFor(s.name)}">
          <span class="ic">${iconFor(s.name)}</span>
          <h3>${esc(s.name)}</h3>
        </div>
        <div class="subj-card-body">
          <div class="chips">${sortClasses(s.classes).map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
          <div class="muted small" style="margin-top:10px">🧩 ${s.items.length} คะแนนย่อย · เต็มรวม <b>${fmt(totalMax(s))}</b></div>
          <div class="subj-open">เปิดวิชา →</div>
        </div>
      </button>`).join('');
  }

  $('#newSubjBtn').addEventListener('click', () => openSubjForm(null));
  $('#subjGrid').addEventListener('click', e => {
    if (e.target.closest('[data-new-subj]')) return openSubjForm(null);
    const card = e.target.closest('[data-open]');
    if (card) openSubject(card.dataset.open);
  });

  function openSubject(id) {
    S.current = id;
    dirty.clear();
    renderDetail();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ----- ฟอร์มวิชา -----
  function renderClassPicker(box, selected = []) {
    const classes = allClasses();
    if (!classes.length) {
      box.innerHTML = '<p class="muted small">ยังไม่มีห้องเรียน — เพิ่มนักเรียนที่แท็บ "นักเรียน" ก่อน แล้วห้องจะขึ้นมาให้เลือก</p>';
      return;
    }
    const byGrade = {};
    classes.forEach(c => { const g = c.slice(0, c.lastIndexOf('/')); (byGrade[g] = byGrade[g] || []).push(c); });
    box.innerHTML = Object.keys(byGrade).map(g => `
      <div class="class-group">
        <span class="gname">${esc(g)}</span>
        <button type="button" class="btn sm white" data-allgrade="${esc(g)}">เลือกทั้งชั้น</button>
        <div class="chips" style="margin-top:8px">
          ${byGrade[g].map(c => `<label class="chip check-chip"><input type="checkbox" value="${esc(c)}" data-grade="${esc(g)}" ${selected.includes(c) ? 'checked' : ''}>${esc(c)}</label>`).join('')}
        </div>
      </div>`).join('');
  }
  $('#sjClasses').addEventListener('click', e => {
    const b = e.target.closest('[data-allgrade]');
    if (!b) return;
    const boxes = $$('#sjClasses input').filter(i => i.dataset.grade === b.dataset.allgrade);
    const allOn = boxes.every(i => i.checked);
    boxes.forEach(i => { i.checked = !allOn; });
  });

  function openSubjForm(subject) {
    if (!confirmLeave()) return;
    dirty.clear();
    $('#sjForm').reset();
    $('#sjId').value = subject ? subject.id : '';
    $('#sjName').value = subject ? subject.name : '';
    $('#sjFormTitle').textContent = subject ? 'แก้ไขวิชา: ' + subject.name : 'สร้างวิชาใหม่';
    renderClassPicker($('#sjClasses'), subject ? subject.classes : []);
    showView('form');
    $('#sjName').focus();
  }

  $('#sjCancel').addEventListener('click', () => {
    if (S.current && subjectById(S.current)) renderDetail();
    else showView('list');
  });

  $('#sjForm').addEventListener('submit', async e => {
    e.preventDefault();
    const subject = { id: $('#sjId').value, name: $('#sjName').value.trim(), classes: $$('#sjClasses input:checked').map(i => i.value) };
    if (!subject.classes.length) return toast('เลือกห้องเรียนอย่างน้อย 1 ห้อง', 'err');
    await busy($('#sjSave'), async () => {
      const r = await call('saveSubject', { subject });
      S.subjects = r.subjects;
      S.current = r.id;
      showView('detail');
      renderAll();
      toast(subject.id ? 'แก้ไขวิชาแล้ว ✨' : 'สร้างวิชาแล้ว 🎉 เพิ่มคะแนนย่อยได้เลย');
      if (!subject.id && $('#itTitle')) $('#itTitle').focus();
    });
  });

  // ----- หน้าวิชา -----
  const dirty = new Set(); // key = "รหัสนักเรียน|รหัสคะแนนย่อย|รหัสชิ้นงาน"
  const confirmLeave = () => !dirty.size || confirm('มีคะแนนที่ยังไม่ได้บันทึก ต้องการทิ้งการเปลี่ยนแปลงหรือไม่?');
  window.addEventListener('beforeunload', e => { if (dirty.size) { e.preventDefault(); e.returnValue = ''; } });
  let gridClass = '';
  let gridScores = {}; // คะแนนล่าสุดของวิชาที่เปิดอยู่ (จาก getScores)
  const isMulti = it => it.method && it.method !== 'direct';
  const methodOptions = sel => [
    ['direct', '✏️ กรอกคะแนนตรง'],
    ['sum', '🧩 หลายชิ้นงาน — รวมคะแนน'],
    ['avg', '🧩 หลายชิ้นงาน — เฉลี่ย'],
    ['scale', '🧩 หลายชิ้นงาน — รวมแล้วเทียบเต็ม'],
  ].map(([v, l]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${l}</option>`).join('');

  function renderDetail() {
    const s = subjectById(S.current);
    if (!s) { S.current = null; showView('list'); return; }
    const classes = sortClasses(s.classes);
    if (!classes.includes(gridClass)) gridClass = classes[0] || '';
    showView('detail');

    $('#subjDetailView').innerHTML = `
      <div class="row" style="margin-bottom:14px">
        <button class="btn white sm" type="button" data-act="back">← วิชาทั้งหมด</button>
      </div>

      <div class="card subj-banner" style="--tint:${colorFor(s.name)}">
        <span class="ic">${iconFor(s.name)}</span>
        <div style="flex:1;min-width:0">
          <h2>${esc(s.name)}</h2>
          <div class="chips" style="margin-top:6px">${classes.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
        </div>
        <div class="row">
          <button class="btn white sm" type="button" data-act="edit-subj">✏️ แก้ไขวิชา</button>
          <button class="btn white sm" type="button" data-act="del-subj">🗑️ ลบวิชา</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span class="bubble">🧩</span> คะแนนย่อยในวิชา <span class="muted small" style="font-family:Mali;font-weight:600">· เต็มรวม ${fmt(totalMax(s))}</span></div>
        <div class="item-list">
          ${s.items.map((it, i) => `
            <div class="item-pill">
              <span class="n">${i + 1}</span>
              <span class="t">${esc(it.title)}</span>
              ${isMulti(it) ? `<span class="m">${esc(METHOD_LABEL[it.method].replace('คะแนนเต็ม', 'เต็ม'))} ${it.tasks.length} ชิ้น</span>` : ''}
              <span class="m">เต็ม ${fmt(it.max_score)}</span>
              <button type="button" class="mini" data-act="edit-item" data-id="${esc(it.id)}" title="แก้ไข">✏️</button>
              <button type="button" class="mini" data-act="del-item" data-id="${esc(it.id)}" title="ลบ">✕</button>
            </div>`).join('') || '<p class="muted" style="margin:0">ยังไม่มีคะแนนย่อย — เพิ่มด้านล่างได้เลย เช่น "สอบกลางภาค" เต็ม 20 หรือ "ใบงาน" ที่คิดจากหลายชิ้นงาน</p>'}
        </div>
        <form id="itemForm" class="item-editor" autocomplete="off">
          <div class="ie-title" id="itFormTitle">➕ เพิ่มคะแนนย่อย</div>
          <input type="hidden" id="itId">
          <div class="ie-row">
            <div class="field"><label for="itTitle">ชื่อคะแนนย่อย</label><input id="itTitle" class="input" placeholder="เช่น สอบกลางภาค, ใบงาน" required></div>
            <div class="field"><label for="itMethod">ได้คะแนนจาก</label><select id="itMethod" class="input">${methodOptions('direct')}</select></div>
            <div class="field"><label for="itMax">คะแนนเต็ม</label><input id="itMax" class="input" type="number" min="0.01" step="any" placeholder="เช่น 10" required></div>
          </div>
          <div class="field" id="itNoteWrap">
            <label for="itNote">📝 โน้ตถึงนักเรียนที่ค้างส่ง (ได้ 0) — แก้อย่างไร / ส่งอย่างไร</label>
            <input id="itNote" class="input" placeholder="เช่น ส่งในกูเกิลคลาสรูมภายในวันศุกร์ (เว้นว่างได้)">
          </div>
          <div id="itTasksBox" class="tasks-box hidden">
            <div class="small" style="margin-bottom:8px"><b>ชิ้นงาน</b> <span class="muted">· กรอกคะแนนแยกทีละชิ้น ระบบคิดคะแนนให้ และนักเรียนจะเห็นวิธีคิด · ได้ 0 = ค้างส่ง</span></div>
            <div id="itTasks"></div>
            <button class="btn white sm" type="button" data-act="add-task">➕ เพิ่มชิ้นงาน</button>
            <div class="formula" id="itFormula"></div>
          </div>
          <div class="row">
            <button class="btn mint" id="itSave" type="submit">➕ เพิ่มคะแนนย่อย</button>
            <button class="btn white hidden" id="itCancel" type="button">ยกเลิก</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="row" style="margin-bottom:12px">
          <div class="card-title" style="margin:0"><span class="bubble">✏️</span> กรอกคะแนน</div>
          <span class="spacer"></span>
          <label class="small" for="gridClass"><b>ห้อง</b></label>
          <select id="gridClass" class="input" style="width:auto">${classes.map(c => `<option ${c === gridClass ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
          <button class="btn white sm" type="button" data-act="toggle-import">📊 นำเข้าจาก Excel</button>
        </div>
        <div id="impBox" class="imp-box hidden">
          <div class="row" style="margin-bottom:6px">
            <b>📊 นำเข้าคะแนนวิชา${esc(s.name)} จากไฟล์ Excel</b>
            <span class="spacer"></span>
            <button class="btn white sm" type="button" id="tplSubj">⬇️ ดาวน์โหลดแม่แบบห้อง ${esc(gridClass)}</button>
          </div>
          <p class="muted small" style="margin:0">ไฟล์ต้องมีคอลัมน์ <code>รหัสประจำตัว</code> · 1 คอลัมน์ = 1 คะแนนย่อย หรือ 1 ชิ้นงาน เช่น <code>สอบกลางภาค (20)</code>
            · ชิ้นงานหลายคอลัมน์ เช่น <code>ใบงาน 1</code> <code>ใบงาน 2</code> ระบบจะจับรวมเป็นกลุ่มเดียวให้ แล้วเลือกได้ว่าจะ รวม / เฉลี่ย / เทียบสัดส่วน
            · ใส่ <b>0</b> = นักเรียนไม่ส่งงาน (ขึ้นเป็นงานค้าง) · ช่องว่างไม่ลบคะแนนเดิม</p>
          <label class="dropzone" id="dzSubj">
            <input type="file" accept=".xlsx,.xls,.csv" hidden>
            <span class="dz-ic">📊</span>
            <b>ลากไฟล์คะแนนมาวาง หรือคลิกเพื่อเลือกไฟล์</b>
            <span class="small muted dz-name"></span>
          </label>
          <div class="grid-form hidden" id="subjSheetWrap" style="margin-top:12px">
            <div class="field"><label for="subjSheet">ชีตในไฟล์</label><select id="subjSheet" class="input"></select></div>
          </div>
          <div id="subjImpPreview"></div>
        </div>
        <div id="gridArea"></div>
      </div>

      <div class="card" id="pendingCard"></div>`;
    resetItemForm();
    loadGrid();
    (window.TeacherApp ? window.TeacherApp.onDetail : []).forEach(fn => fn(s));
  }

  // ----- ฟอร์มคะแนนย่อย (มีชิ้นงานหรือไม่ก็ได้) -----
  function taskRowHtml(t = {}) {
    return `<div class="task-row" data-id="${esc(t.id || '')}">
      <span class="task-no"></span>
      <input class="input t-title" placeholder="ชื่อชิ้นงาน เช่น ใบงาน 1" value="${esc(t.title || '')}">
      <input class="input t-max" type="number" min="0.01" step="any" placeholder="เต็ม" value="${t.max_score ?? ''}">
      <input class="input t-note" placeholder="📝 โน้ตถ้าค้างส่ง (เว้นว่างได้)" value="${esc(t.note || '')}">
      <button type="button" class="mini" data-act="del-task" title="ลบชิ้นงาน">✕</button>
    </div>`;
  }

  function readItemForm() {
    return {
      id: $('#itId').value,
      subject_id: S.current,
      title: $('#itTitle').value.trim(),
      method: $('#itMethod').value,
      max_score: Number($('#itMax').value),
      note: $('#itNote').value.trim(),
      tasks: $('#itMethod').value === 'direct' ? [] : $$('#itTasks .task-row').map(r => ({
        id: r.dataset.id, title: $('.t-title', r).value.trim(), max_score: Number($('.t-max', r).value), note: $('.t-note', r).value.trim(),
      })),
    };
  }

  function syncItemForm() {
    const multi = $('#itMethod').value !== 'direct';
    $('#itTasksBox').classList.toggle('hidden', !multi);
    $('#itNoteWrap').classList.toggle('hidden', multi);
    if (multi && !$$('#itTasks .task-row').length) $('#itTasks').innerHTML = taskRowHtml() + taskRowHtml();
    $$('#itTasks .task-row').forEach((r, i) => { $('.task-no', r).textContent = i + 1; });
    const it = readItemForm();
    const isSum = it.method === 'sum';
    $('#itMax').readOnly = isSum;
    $('#itMax').classList.toggle('locked', isSum);
    if (isSum) $('#itMax').value = it.tasks.reduce((a, t) => a + (t.max_score || 0), 0) || '';
    if (multi) {
      if (!it.max_score && it.tasks[0] && it.tasks[0].max_score && it.method !== 'sum') $('#itMax').placeholder = String(it.tasks[0].max_score);
      const f = describeMethod(Object.assign(it, { max_score: Number($('#itMax').value) || 0 }));
      $('#itFormula').innerHTML = `🧮 นักเรียนจะเห็นวิธีคิด: <b>${esc(it.title || 'คะแนนนี้')} = ${esc(f)}</b>`;
    }
  }

  function resetItemForm() {
    if (!$('#itemForm')) return;
    $('#itemForm').reset();
    $('#itId').value = '';
    $('#itTasks').innerHTML = '';
    $('#itFormTitle').textContent = '➕ เพิ่มคะแนนย่อย';
    $('#itSave').innerHTML = '➕ เพิ่มคะแนนย่อย';
    $('#itCancel').classList.add('hidden');
    syncItemForm();
  }

  function fillItemForm(it) {
    $('#itId').value = it.id;
    $('#itTitle').value = it.title;
    $('#itMethod').value = it.method || 'direct';
    $('#itMax').value = it.max_score;
    $('#itNote').value = it.note || '';
    $('#itTasks').innerHTML = (it.tasks || []).map(taskRowHtml).join('');
    $('#itFormTitle').textContent = '✏️ แก้ไข: ' + it.title;
    $('#itSave').innerHTML = '💾 บันทึกการแก้ไข';
    $('#itCancel').classList.remove('hidden');
    syncItemForm();
    $('#itemForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('#itTitle').focus();
  }

  $('#subjDetailView').addEventListener('input', e => { if (e.target.closest('#itemForm')) syncItemForm(); });
  $('#subjDetailView').addEventListener('change', e => { if (e.target.id === 'itMethod') syncItemForm(); });

  // มีคะแนนที่กรอกไว้แล้วของคะแนนย่อย/ชิ้นงานนี้ไหม
  const hasScores = key => Object.values(gridScores).some(m => Object.prototype.hasOwnProperty.call(m, key));

  $('#subjDetailView').addEventListener('click', async e => {
    if (e.target.id === 'itCancel') return resetItemForm();
    if (e.target.closest('#scSave')) return saveGrid();
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const s = subjectById(S.current);
    const act = btn.dataset.act;
    if (act === 'back') {
      if (!confirmLeave()) return;
      dirty.clear(); S.current = null; showView('list');
    } else if (act === 'toggle-import') {
      $('#impBox').classList.toggle('hidden');
    } else if (act === 'edit-subj') {
      openSubjForm(s);
    } else if (act === 'del-subj') {
      if (!confirm(`ลบวิชา "${s.name}"?\nคะแนนย่อย ${s.items.length} รายการ และคะแนนทั้งหมดในวิชานี้จะถูกลบ`)) return;
      await busy(btn, async () => {
        const r = await call('deleteSubject', { id: s.id });
        S.subjects = r.subjects; S.current = null; dirty.clear();
        showView('list'); renderAll();
        toast('ลบวิชาแล้ว');
      });
    } else if (act === 'edit-item') {
      fillItemForm(s.items.find(x => x.id === btn.dataset.id));
    } else if (act === 'add-task') {
      $('#itTasks').insertAdjacentHTML('beforeend', taskRowHtml());
      syncItemForm();
      $$('#itTasks .t-title').pop().focus();
    } else if (act === 'del-task') {
      const row = btn.closest('.task-row');
      if (row.dataset.id && hasScores($('#itId').value + '|' + row.dataset.id) &&
        !confirm('ชิ้นงานนี้มีคะแนนที่กรอกไว้แล้ว ถ้าลบ คะแนนของชิ้นนี้จะหายไป (มีผลเมื่อกดบันทึก) ต้องการลบหรือไม่?')) return;
      row.remove();
      syncItemForm();
    } else if (act === 'del-item') {
      const it = s.items.find(x => x.id === btn.dataset.id);
      if (!confirm(`ลบคะแนนย่อย "${it.title}"?\nคะแนนที่กรอกไว้ในช่องนี้จะถูกลบทั้งหมด`)) return;
      if (!confirmLeave()) return;
      await busy(btn, async () => {
        const r = await call('deleteItem', { id: it.id });
        S.subjects = r.subjects; dirty.clear();
        renderAll();
        toast('ลบคะแนนย่อยแล้ว');
      });
    } else if (act === 'edit-note') {
      const box = btn.closest('.pend-note');
      box.innerHTML = `<input class="input pn-input" value="${esc(box.dataset.note)}" placeholder="เช่น แก้ข้อ 3 แล้วส่งในกูเกิลคลาสรูม">
        <button class="btn mint sm" type="button" data-act="save-note">💾 บันทึกโน้ต</button>`;
      $('.pn-input', box).focus();
    } else if (act === 'save-note') {
      const box = btn.closest('.pend-note');
      const it = s.items.find(x => x.id === box.dataset.item);
      const note = $('.pn-input', box).value.trim();
      const payload = Object.assign({}, it, { tasks: it.tasks.map(t => Object.assign({}, t)) });
      if (box.dataset.task) payload.tasks.find(t => t.id === box.dataset.task).note = note;
      else payload.note = note;
      if (!confirmLeave()) return;
      await busy(btn, async () => {
        const r = await call('saveItem', { item: payload });
        S.subjects = r.subjects; dirty.clear();
        renderAll();
        toast('บันทึกโน้ตแล้ว 📝 นักเรียนที่ค้างงานนี้จะเห็นโน้ต');
      });
    }
  });

  $('#subjDetailView').addEventListener('submit', async e => {
    if (e.target.id !== 'itemForm') return;
    e.preventDefault();
    const item = readItemForm();
    const old = item.id ? subjectById(S.current).items.find(x => x.id === item.id) : null;
    if (old && !isMulti(old) && item.method !== 'direct' && hasScores(old.id) &&
      !confirm(`"${old.title}" มีคะแนนที่กรอกตรงไว้แล้ว ถ้าเปลี่ยนเป็นคิดจากชิ้นงาน คะแนนเดิมจะถูกลบ แล้วต้องกรอกคะแนนทีละชิ้นใหม่\nต้องการเปลี่ยนหรือไม่?`)) return;
    if (!confirmLeave()) return;
    await busy($('#itSave'), async () => {
      const r = await call('saveItem', { item });
      S.subjects = r.subjects; dirty.clear();
      renderAll();
      toast(item.id ? 'แก้ไขคะแนนย่อยแล้ว ✨' : `เพิ่ม "${item.title}" แล้ว 🎉`);
      if (!item.id && $('#itTitle')) $('#itTitle').focus();
    });
  });

  $('#subjDetailView').addEventListener('change', e => {
    if (e.target.id !== 'gridClass') return;
    if (!confirmLeave()) { e.target.value = gridClass; return; }
    dirty.clear();
    gridClass = e.target.value;
    if ($('#tplSubj')) $('#tplSubj').textContent = '⬇️ ดาวน์โหลดแม่แบบห้อง ' + gridClass;
    loadGrid();
  });

  // ----- ตารางกรอกคะแนน: คะแนนย่อยแบบกรอกตรง = 1 ช่อง, แบบหลายชิ้นงาน = ช่องละชิ้น + ช่องผลคิด -----
  async function loadGrid() {
    const s = subjectById(S.current);
    const area = $('#gridArea');
    if (!s || !area) return;
    if (!s.items.length) {
      area.innerHTML = '<div class="empty"><div class="big">🧩</div><p>เพิ่มคะแนนย่อยด้านบนก่อน แล้วตารางกรอกคะแนนจะขึ้นมาที่นี่</p></div>';
      $('#pendingCard').classList.add('hidden');
      return;
    }
    const cls = gridClass;
    const list = sortStudents(S.students.filter(st => classKey(st.grade, st.room) === cls));
    if (!list.length) {
      area.innerHTML = `<div class="empty"><div class="big">🐣</div><p>ห้อง ${esc(cls)} ยังไม่มีนักเรียน — เพิ่มที่แท็บ "นักเรียน"</p></div>`;
      $('#pendingCard').classList.add('hidden');
      return;
    }
    area.innerHTML = '<p class="center"><span class="spin" style="display:inline-block;width:22px;height:22px;border:3px solid var(--ink);border-top-color:transparent;border-radius:50%;animation:spin .7s linear infinite"></span></p>';
    let scores;
    try { scores = (await call('getScores', { subjectId: s.id })).scores || {}; }
    catch (err) { area.innerHTML = `<div class="alert">${esc(err.message)}</div>`; return; }
    if (S.current !== s.id || gridClass !== cls || !$('#gridArea')) return; // เปลี่ยนหน้าระหว่างโหลด
    gridScores = scores;
    dirty.clear();

    const has = (m, k) => Object.prototype.hasOwnProperty.call(m, k);
    const input = (sid, it, t, mine) => {
      const key = t ? it.id + '|' + t.id : it.id;
      const v = has(mine, key) ? mine[key] : '';
      const max = t ? t.max_score : it.max_score;
      return `<td class="center"><input class="score-input ${v === 0 ? 'zero' : ''}" type="number" inputmode="decimal" step="any" min="0" max="${max}"
        data-sid="${esc(sid)}" data-item="${esc(it.id)}" data-task="${t ? esc(t.id) : ''}" data-max="${max}" data-orig="${esc(v)}" value="${esc(v)}"
        aria-label="${esc(t ? t.title : it.title)}"></td>`;
    };

    $('#gridArea').innerHTML = `
      <p class="muted small" style="margin-top:0">💡 Enter = ลงไปช่องถัดไป · วางคะแนนทั้งคอลัมน์จาก Excel ลงช่องแรกได้ · เว้นว่าง = ยังไม่มีคะแนน · <b>ใส่ 0 = ไม่ส่งงาน</b> (ขึ้นเป็นงานค้าง) · ช่อง 🧮 และรวม คิดให้อัตโนมัติ</p>
      <div class="table-wrap"><table class="grid-table">
        <thead>
          <tr>
            <th class="num" rowspan="2">เลขที่</th><th rowspan="2">ชื่อ-สกุล</th>
            ${s.items.map(it => isMulti(it)
              ? `<th class="center grp" colspan="${it.tasks.length + 1}">${esc(it.title)}<div class="th-sub">${esc(METHOD_LABEL[it.method])} · เต็ม ${fmt(it.max_score)}</div></th>`
              : `<th class="center" rowspan="2">${esc(it.title)}<div class="th-sub">เต็ม ${fmt(it.max_score)}</div></th>`).join('')}
            <th class="center" rowspan="2">รวม<div class="th-sub">เต็ม ${fmt(totalMax(s))}</div></th>
          </tr>
          <tr>${s.items.filter(isMulti).map(it => it.tasks.map(t => `<th class="center sub">${esc(t.title)}<div class="th-sub">เต็ม ${fmt(t.max_score)}</div></th>`).join('') +
            `<th class="center sub calc-h">🧮 ได้<div class="th-sub">เต็ม ${fmt(it.max_score)}</div></th>`).join('')}</tr>
        </thead>
        <tbody>${list.map(st => {
          const sid = st.student_id;
          const mine = scores[sid] || {};
          return `<tr data-sid="${esc(sid)}">
            <td class="num">${esc(st.no)}</td>
            <td><div class="nm">${esc(st.name)}</div><div class="muted small">${esc(sid)}</div></td>
            ${s.items.map(it => isMulti(it)
              ? it.tasks.map(t => input(sid, it, t, mine)).join('') + `<td class="center calc-cell" data-item="${esc(it.id)}">-</td>`
              : input(sid, it, null, mine)).join('')}
            <td class="center total-cell">-</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>
      <div class="save-bar">
        <span id="scStats" class="small"></span>
        <span class="spacer"></span>
        <button class="btn mint" id="scSave" type="button">💾 บันทึกคะแนน</button>
      </div>`;
    $$('#gridArea tbody tr').forEach(updateTotal);
    updateStats();
    renderPending();
  }

  const keyOf = inp => inp.dataset.sid + '|' + inp.dataset.item + '|' + inp.dataset.task;

  function validate(inp) {
    const v = inp.value.trim();
    const max = Number(inp.dataset.max);
    const bad = v !== '' && (isNaN(Number(v)) || Number(v) < 0 || Number(v) > max);
    inp.classList.toggle('bad', bad);
    inp.classList.toggle('zero', v !== '' && Number(v) === 0);
    const changed = v !== String(inp.dataset.orig);
    inp.classList.toggle('dirty', changed && !bad);
    if (changed) dirty.add(keyOf(inp)); else dirty.delete(keyOf(inp));
    return !bad;
  }

  // คะแนนของแต่ละคะแนนย่อยในแถว (คิดจากชิ้นงานถ้ามี) → { itemId: คะแนน|null }
  function rowItemScores(tr) {
    const s = subjectById(S.current);
    const out = {};
    const val = i => { const v = i.value.trim(); return v === '' || isNaN(Number(v)) ? null : Number(v); };
    s.items.forEach(it => {
      const ins = $$(`.score-input[data-item="${CSS.escape(it.id)}"]`, tr);
      if (isMulti(it)) {
        const ts = {};
        ins.forEach(i => { const v = val(i); if (v !== null) ts[i.dataset.task] = v; });
        out[it.id] = calcItem(it, ts);
      } else out[it.id] = ins[0] ? val(ins[0]) : null;
    });
    return out;
  }
  function rowTotal(tr) {
    const vals = Object.values(rowItemScores(tr)).filter(v => v !== null);
    return vals.length ? r2(vals.reduce((x, y) => x + y, 0)) : null;
  }
  function updateTotal(tr) {
    const sc = rowItemScores(tr);
    $$('.calc-cell', tr).forEach(c => { const v = sc[c.dataset.item]; c.textContent = v === null ? '-' : fmt(v); });
    const t = rowTotal(tr);
    $('.total-cell', tr).textContent = t === null ? '-' : fmt(t);
  }
  function updateStats() {
    const s = subjectById(S.current);
    const rows = $$('#gridArea tbody tr');
    const totals = rows.map(rowTotal).filter(t => t !== null);
    const avg = totals.length ? totals.reduce((x, y) => x + y, 0) / totals.length : null;
    const el = $('#scStats');
    if (el && s) el.innerHTML = `มีคะแนนแล้ว <b>${totals.length}/${rows.length}</b> คน · คะแนนรวมเฉลี่ย <b>${avg === null ? '-' : fmt(avg)}</b>/${fmt(totalMax(s))}` +
      (dirty.size ? ` · <b style="color:var(--c700)">ยังไม่บันทึก ${dirty.size} ช่อง</b>` : '');
  }

  // ----- งานค้างของห้องที่เลือก (คะแนน 0 ที่บันทึกแล้ว) -----
  function renderPending() {
    const s = subjectById(S.current);
    const card = $('#pendingCard');
    if (!s || !card) return;
    const names = {};
    S.students.forEach(st => { names[st.student_id] = st; });
    const zeroes = {}; // key "item|task" → [รหัสนักเรียน]
    $$('#gridArea .score-input').forEach(i => {
      if (i.dataset.orig !== '' && Number(i.dataset.orig) === 0) (zeroes[i.dataset.item + '|' + i.dataset.task] = zeroes[i.dataset.item + '|' + i.dataset.task] || []).push(i.dataset.sid);
    });
    const works = [];
    s.items.forEach(it => {
      if (isMulti(it)) it.tasks.forEach(t => { if (zeroes[it.id + '|' + t.id]) works.push({ it, t, sids: zeroes[it.id + '|' + t.id] }); });
      else if (zeroes[it.id + '|']) works.push({ it, t: null, sids: zeroes[it.id + '|'] });
    });
    const count = works.reduce((a, w) => a + w.sids.length, 0);
    card.classList.remove('hidden');
    card.innerHTML = `
      <div class="card-title"><span class="bubble">📌</span> งานค้าง ห้อง ${esc(gridClass)} <span class="muted small" style="font-family:Mali;font-weight:600">· นักเรียนที่ได้ 0 คะแนน (ไม่ส่งงาน)</span></div>
      ${works.length ? `<p class="small muted" style="margin-top:0">ค้างทั้งหมด ${count} งาน · นักเรียนจะเห็นรายการนี้พร้อมโน้ตเมื่อเข้าดูคะแนน · ใส่คะแนนใหม่เมื่อส่งแล้ว งานจะหายจากรายการเอง</p>` : ''}
      ${works.map(w => {
        const note = w.t ? w.t.note : w.it.note;
        return `<div class="pend-work">
          <div class="pw-head">
            <b>${esc(w.it.title)}${w.t ? ` › ${esc(w.t.title)}` : ''}</b>
            <span class="chip tag-bad">ค้าง ${w.sids.length} คน</span>
          </div>
          <div class="chips">${w.sids.map(sid => names[sid]).filter(Boolean).map(st => `<span class="chip">${st.no ? esc(st.no) + '. ' : ''}${esc(st.name)}</span>`).join('')}</div>
          <div class="pend-note" data-item="${esc(w.it.id)}" data-task="${w.t ? esc(w.t.id) : ''}" data-note="${esc(note || '')}">
            <span>📝 ${note ? esc(note) : '<span class="muted">ยังไม่มีโน้ต — บอกนักเรียนว่าต้องแก้/ส่งอย่างไร</span>'}</span>
            <button class="btn white sm" type="button" data-act="edit-note">✏️ ${note ? 'แก้โน้ต' : 'เขียนโน้ต'}</button>
          </div>
        </div>`;
      }).join('') || '<div class="empty" style="padding:10px"><div class="big">🎉</div><p style="margin:0">ห้องนี้ไม่มีงานค้างในวิชานี้</p></div>'}`;
  }

  const columnOf = inp => $$('#gridArea .score-input').filter(i => i.dataset.item === inp.dataset.item && i.dataset.task === inp.dataset.task);

  $('#subjDetailView').addEventListener('input', e => {
    if (!e.target.classList.contains('score-input')) return;
    validate(e.target);
    updateTotal(e.target.closest('tr'));
    updateStats();
  });

  // Enter = ลงไปแถวถัดไปในคอลัมน์เดียวกัน (สุดคอลัมน์แล้วไปคอลัมน์ถัดไป)
  $('#subjDetailView').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.classList.contains('score-input')) return;
    e.preventDefault();
    const col = columnOf(e.target);
    let next = col[col.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
    if (!next && !e.shiftKey) {
      const firstRow = $$('#gridArea tbody tr')[0];
      const cols = $$('.score-input', firstRow);
      const at = cols.findIndex(i => i.dataset.item === e.target.dataset.item && i.dataset.task === e.target.dataset.task);
      if (cols[at + 1]) next = cols[at + 1];
    }
    if (next) { next.focus(); next.select(); } else $('#scSave').focus();
  });

  $('#subjDetailView').addEventListener('paste', e => {
    if (!e.target.classList.contains('score-input')) return;
    const text = (e.clipboardData || window.clipboardData).getData('text');
    const lines = text.split(/\r?\n/).map(l => l.split('\t')[0].trim());
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    if (lines.length < 2) return; // วางค่าเดียวตามปกติ
    e.preventDefault();
    const col = columnOf(e.target);
    let i = col.indexOf(e.target), n = 0;
    lines.forEach(v => { if (col[i]) { col[i].value = v; validate(col[i]); updateTotal(col[i].closest('tr')); i++; n++; } });
    updateStats();
    toast(`วางคะแนน ${n} ช่องแล้ว อย่าลืมกดบันทึก`);
  });

  async function saveGrid() {
    const s = subjectById(S.current);
    const inputs = $$('#gridArea .score-input');
    if (!inputs.map(validate).every(Boolean)) return toast('มีคะแนนที่ไม่ถูกต้อง (ช่องสีแดง) — ต้องไม่เกินคะแนนเต็มและไม่ติดลบ', 'err');
    if (!dirty.size) return toast('ไม่มีอะไรเปลี่ยนแปลง');
    const changes = inputs.filter(i => dirty.has(keyOf(i))).map(i => ({
      studentId: i.dataset.sid, itemId: i.dataset.item, taskId: i.dataset.task || undefined,
      score: i.value.trim() === '' ? '' : Number(i.value),
    }));
    await busy($('#scSave'), async () => {
      await call('saveScores', { subjectId: s.id, scores: changes });
      inputs.forEach(i => {
        i.dataset.orig = i.value.trim(); i.classList.remove('dirty');
        const m = (gridScores[i.dataset.sid] = gridScores[i.dataset.sid] || {});
        const k = i.dataset.task ? i.dataset.item + '|' + i.dataset.task : i.dataset.item;
        if (i.value.trim() === '') delete m[k]; else m[k] = Number(i.value);
      });
      dirty.clear();
      updateStats();
      renderPending();
      toast(`บันทึกคะแนน ${changes.length} ช่องแล้ว 🎉`);
    });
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
      const wasEdit = !!S.editingStudent;
      resetStudentForm();
      if (!wasEdit) { $('#stGrade').value = s.grade; $('#stRoom').value = s.room; $('#stId').focus(); }
      renderAll();
      toast(wasEdit ? 'แก้ไขข้อมูลแล้ว ✨' : `เพิ่ม ${s.name} แล้ว 🎉`);
    });
  });

  // ----- เพิ่มหลายคน (วางจาก Excel) -----
  function parseBulk() {
    const grade = $('#bulkGrade').value.trim();
    const room = $('#bulkRoom').value.trim();
    return $('#bulkText').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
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
  window.TeacherApp = { S, call, busy, renderAll, switchTab, onRender: [], onDetail: [], reloadGrid: () => loadGrid(), gridClass: () => gridClass, confirmLeave, isMulti };

  /* ---------- เริ่มต้น ---------- */
  if (S.token) loadAll().catch(err => { if (err.code !== 'AUTH') { toast(err.message, 'err'); showLogin(); } });
  else showLogin();
})();
