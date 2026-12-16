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

  function render({ student, items }) {
    // จัดกลุ่มตามวิชา (เรียงตามลำดับที่ครูสร้าง)
    const groups = [];
    const byName = {};
    items.forEach(it => {
      if (!byName[it.subject]) { byName[it.subject] = { subject: it.subject, items: [] }; groups.push(byName[it.subject]); }
      byName[it.subject].items.push(it);
    });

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
        <div class="card stat"><div class="n">${scored.length}<small class="muted">/${items.length}</small></div><div class="l">📝 รายการที่ได้คะแนนแล้ว</div></div>
        <div class="card stat"><div class="n">${fmt(sumScore)}<small class="muted">/${fmt(sumMax)}</small></div><div class="l">⭐ คะแนนรวม</div></div>
        <div class="card stat"><div class="n">${m.emoji}</div><div class="l">${m.text}</div></div>
      </div>`;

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
          ${g.items.map(rowHtml).join('')}
        </div>
      </article>`;
  }

  function rowHtml(it) {
    if (it.score === null) {
      return `<div class="score-row wait"><div class="top"><span class="t">${esc(it.title)}</span><span class="v">⏳ รอคะแนน <small>(เต็ม ${fmt(it.max_score)})</small></span></div><div class="bar"><i data-w="0"></i></div></div>`;
    }
    const p = it.max_score ? Math.max(0, Math.min(100, (it.score / it.max_score) * 100)) : 0;
    return `
      <div class="score-row">
        <div class="top"><span class="t">${esc(it.title)}</span><span class="v">${fmt(it.score)} <small>/ ${fmt(it.max_score)}</small></span></div>
        <div class="bar"><i class="lvl-${mood(p).cls}" data-w="${p.toFixed(1)}"></i></div>
        ${it.parts && it.parts.length ? `<div class="sub-parts">${it.parts.map(sp => `
          <div class="sp"><span>${esc(sp.title)}</span><span>${sp.score === null ? '⏳ รอคะแนน' : `<b>${fmt(sp.score)}</b>`} / ${fmt(sp.max_score)}</span></div>`).join('')}</div>` : ''}
      </div>`;
  }
})();
