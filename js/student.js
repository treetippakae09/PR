/* หน้านักเรียน: ค้นหาคะแนนด้วยรหัสประจำตัว */
(() => {
  const form = $('#lookupForm');
  const input = $('#sid');
  const btn = $('#goBtn');
  const errBox = $('#err');
  const result = $('#result');
  const AVATARS = ['🐱', '🐶', '🐰', '🐼', '🦊', '🐨', '🐯', '🐸', '🐹', '🐧', '🦁', '🐻'];

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const id = input.value.trim();
    errBox.classList.add('hidden');
    if (!id) return;
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> กำลังค้นหา';
    try {
      const data = await API.call('lookup', { studentId: id });
      render(data);
    } catch (err) {
      result.classList.add('hidden');
      errBox.textContent = '🙈 ' + err.message;
      errBox.classList.remove('hidden');
      form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
    } finally {
      btn.disabled = false;
      btn.innerHTML = '🔍 ดูคะแนน';
    }
  });

  function render({ student, subjects }) {
    // 1 วิชา = 1 การ์ด, ในวิชามีคะแนนย่อยหลายรายการ
    const groups = (subjects || []).map(sj => ({ subject: sj.name, items: sj.items || [] }));
    const items = groups.reduce((all, g) => all.concat(g.items), []);

    const pending = [];
    groups.forEach(g => g.items.forEach(it => {
      const multi = it.method && it.method !== 'direct' && (it.tasks || []).length;
      if (multi) it.tasks.forEach(t => { if (t.score === 0) pending.push({ subject: g.subject, item: it.title, title: t.title, max: t.max_score, note: t.note }); });
      else if (it.score === 0) pending.push({ subject: g.subject, item: '', title: it.title, max: it.max_score, note: it.note });
    }));

    const scored = items.filter(i => i.score !== null);
    const sumScore = scored.reduce((s, i) => s + i.score, 0);
    const sumMax = scored.reduce((s, i) => s + i.max_score, 0);
    const pct = sumMax ? (sumScore / sumMax) * 100 : null;
    const m = mood(pct);
    const avatar = AVATARS[[...student.student_id].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATARS.length];

    let html = `
      <div class="card id-card">
        <div class="avatar">${avatar}</div>
        <div>
          <div class="muted small">การ์ดคะแนนของ</div>
          <h2>${esc(student.name)}</h2>
          <div class="chips">
            <span class="chip">🏫 ชั้น ${esc(student.grade)}/${esc(student.room)}</span>
            ${student.no ? `<span class="chip">🔢 เลขที่ ${esc(student.no)}</span>` : ''}
            <span class="chip">🪪 ${esc(student.student_id)}</span>
          </div>
        </div>
        <div class="ring" style="--p:${pct === null ? 0 : pct.toFixed(1)}">
          <div><b>${pct === null ? '–' : Math.round(pct) + '%'}</b><span>ภาพรวม</span></div>
        </div>
      </div>

      <div class="summary-strip">
        <div class="card stat"><div class="n">${groups.length}</div><div class="l">📚 วิชา</div></div>
        <div class="card stat"><div class="n">${scored.length}<small class="muted">/${items.length}</small></div><div class="l">📝 คะแนนย่อยที่ได้แล้ว</div></div>
        <div class="card stat"><div class="n">${fmt(sumScore)}<small class="muted">/${fmt(sumMax)}</small></div><div class="l">⭐ คะแนนรวม</div></div>
        <div class="card stat"><div class="n">${pending.length ? pending.length : '🎉'}</div><div class="l">📌 ${pending.length ? 'งานค้าง' : 'ไม่มีงานค้าง'}</div></div>
      </div>`;

    if (pending.length) {
      html += `
      <div class="card pending-card">
        <div class="card-title"><span class="bubble">📌</span> งานค้างที่ต้องส่ง ${pending.length} ชิ้น</div>
        <p class="muted small" style="margin-top:0">งานเหล่านี้ยังได้ 0 คะแนน เพราะยังไม่ได้ส่ง — ส่งแล้วคะแนนจะเพิ่มขึ้นนะ 💪</p>
        ${pending.map(p => `
          <div class="pend-item">
            <span class="pi-ic">${iconFor(p.subject)}</span>
            <div class="pi-body">
              <div><b>${esc(p.item ? p.item + ' › ' + p.title : p.title)}</b> <span class="muted small">· ${esc(p.subject)} · เต็ม ${fmt(p.max)}</span></div>
              ${p.note ? `<div class="pi-note">📝 ${esc(p.note)}</div>` : '<div class="muted small">สอบถามวิธีส่งงานกับคุณครูได้เลย</div>'}
            </div>
          </div>`).join('')}
      </div>`;
    }

    if (!groups.length) {
      html += `<div class="card empty" style="margin-top:28px"><div class="big">📭</div><h3>ยังไม่มีรายการคะแนน</h3><p class="muted">คุณครูยังไม่ได้เพิ่มคะแนนสำหรับห้องของเรา รอสักนิดนะ</p></div>`;
    } else {
      html += '<div class="subjects">' + groups.map((g, gi) => subjectCard(g, gi)).join('') + '</div>';
    }
    html += `<div class="center no-print" style="margin-top:26px"><button class="btn white" id="againBtn">🔄 ค้นหารหัสอื่น</button> <button class="btn sky" onclick="window.print()">🖨️ พิมพ์การ์ด</button></div>`;

    result.innerHTML = html;
    result.classList.remove('hidden');
    $('#how').classList.add('hidden');
    $('#againBtn').addEventListener('click', () => {
      result.classList.add('hidden');
      $('#how').classList.remove('hidden');
      input.value = '';
      input.focus();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    // แอนิเมชันหลอดคะแนน
    requestAnimationFrame(() => setTimeout(() => {
      $$('.bar > i', result).forEach(b => { b.style.width = b.dataset.w + '%'; });
    }, 60));
    result.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function subjectCard(g, i) {
    const done = g.items.filter(x => x.score !== null);
    const s = done.reduce((a, x) => a + x.score, 0);
    const mx = done.reduce((a, x) => a + x.max_score, 0);
    const fullMax = g.items.reduce((a, x) => a + x.max_score, 0);
    const pct = mx ? (s / mx) * 100 : null;
    const m = mood(pct);
    const color = colorFor(g.subject);
    return `
      <article class="card subject-card" style="animation-delay:${i * 80}ms">
        <header class="subject-head" style="background:${color}">
          <div class="ic">${iconFor(g.subject)}</div>
          <div>
            <h3>${esc(g.subject)}</h3>
            <span class="mood ${m.cls}">${m.emoji} ${m.text}</span>
          </div>
          <div class="tot"><b>${done.length ? fmt(s) : '–'}</b><div class="small">จาก ${fmt(done.length === g.items.length ? mx : fullMax)}</div></div>
        </header>
        <div class="subject-body">
          ${g.items.map(rowHtml).join('') || '<p class="muted small" style="margin:10px 0">ยังไม่มีคะแนนในวิชานี้</p>'}
        </div>
      </article>`;
  }

  // 1 คะแนนย่อย = 1 บรรทัด: ชื่อ | หลอดคะแนน | คะแนน (แบบหลายชิ้นงาน กดดูวิธีคิดได้)
  function rowHtml(it) {
    const multi = it.method && it.method !== 'direct' && (it.tasks || []).length;
    const zeroTasks = multi ? it.tasks.filter(t => t.score === 0).length : 0;
    const badge = it.score === 0 && !multi ? ' <span class="miss">❗ ค้างส่ง</span>'
      : zeroTasks ? ` <span class="miss">❗ ค้าง ${zeroTasks} ชิ้น</span>` : '';
    const title = `<span class="t">${esc(it.title)}${badge}${multi ? ' <span class="calc-hint">🧮 วิธีคิด</span>' : ''}</span>`;
    let line;
    if (it.score === null) {
      line = `${title}<div class="bar"><i data-w="0"></i></div><span class="v">⏳ รอคะแนน <small>/ ${fmt(it.max_score)}</small></span>`;
    } else {
      const p = it.max_score ? Math.max(0, Math.min(100, (it.score / it.max_score) * 100)) : 0;
      line = `${title}<div class="bar"><i class="lvl-${mood(p).cls}" data-w="${p.toFixed(1)}"></i></div><span class="v">${fmt(it.score)} <small>/ ${fmt(it.max_score)}</small></span>`;
    }
    if (!multi) return `<div class="score-row ${it.score === null ? 'wait' : ''}">${line}</div>`;
    return `
      <details class="score-detail">
        <summary class="score-row ${it.score === null ? 'wait' : ''}">${line}</summary>
        <div class="calc-box">
          <div class="calc-tasks">${it.tasks.map(t => `
            <span class="ct ${t.score === 0 ? 'zero' : ''}">${esc(t.title)}
              <b>${t.score === null ? '⏳' : t.score === 0 ? '0 ❗ไม่ส่ง' : fmt(t.score)}</b><small>/ ${fmt(t.max_score)}</small></span>`).join('')}</div>
          <div class="calc-lines">${explainItem(it).map(l => `<div>${esc(l)}</div>`).join('')}</div>
        </div>
      </details>`;
  }
})();
