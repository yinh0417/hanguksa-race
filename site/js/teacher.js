/* 선생님 화면: 로그인, 문제 세트, 게임 열기, 대기실, 레이스(큰 화면), 결과, 다시 풀기, 반 기록 */
(function () {
  const C = window.APP_CONFIG, G = window.GAME, A = window.ART;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let sets = {};
  let pickClass = null, pickSet = null;
  // 게임 종류: race(레이스) / run(장애물 달리기) / hunt(몬스터 사냥). 고른 것은 이 노트북에 기억해요
  let pickMode = 'race';
  try { const v = localStorage.getItem('hkr-mode'); if (v === 'run' || v === 'hunt') pickMode = v; } catch (e) { /* 무시 */ }
  const runMode = () => !!meta && meta.mode === 'run';
  const huntMode = () => !!meta && meta.mode === 'hunt';
  const heroMode = () => runMode() || huntMode(); // 탈것 대신 역사 인물이 나오는 게임
  let room = null, meta = null, players = {}, states = {}, questions = [];
  let roomSubs = [];
  let tickTimer = null, finishing = false, lastCount = null, raceBuiltFor = '', lastRankSig = '';
  const seenFx = {}, revealUntil = {};
  let homeReady = false;

  // ---------- 공통 ----------
  function toast(msg, ms) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), ms || 2600);
  }
  function show(id) {
    $$('.view').forEach(v => v.classList.toggle('hidden', '#' + v.id !== id));
    window.scrollTo(0, 0);
  }
  function currentView() { const v = $$('.view').find(x => !x.classList.contains('hidden')); return v ? '#' + v.id : ''; }
  // QR은 항상 학생이 열 수 있는 실제 사이트 주소로 만듭니다(내 컴퓨터 시험 주소에서 열었더라도)
  function playUrl(code) {
    const local = location.protocol === 'file:' || /^(localhost|127.0.0.1)$/.test(location.hostname);
    const base = local && C.publicUrl ? C.publicUrl : location.href;
    return new URL('play.html?room=' + code, base).href;
  }
  function renderQR(el, text, cell) {
    if (window.qrcode) {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      el.innerHTML = qr.createSvgTag(cell || 6, 2);
    } else {
      el.innerHTML = '<p class="qr-missing">QR을 불러오지 못했어요. 입장 코드로 들어와 주세요.</p>';
    }
  }
  function eraLabel(id) { const e = G.era(id); return e.no + ' ' + e.name; }
  function denied(e) {
    console.warn(e);
    toast('저장소에 접근할 권한이 없어요. config.js의 teacherEmail과 Firebase 규칙의 이메일이 같은지 확인해 주세요.', 6000);
  }
  function fmtTime(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function fmtDate(t) {
    const d = new Date(t);
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  function pct(r) { return r == null ? '기록 없음' : Math.round(r * 100) + '%'; }

  // ---------- 새 버전 알림 ----------
  // 오래 켜 둔 선생님 화면이 옛 버전으로 게임을 열지 않게, 1분마다 새 배포가 나왔는지 봐요.
  // 첫 화면(게임 열기 탭)이나 대기실이면 바로 새로 불러오고(대기실은 새로고침해도 방과 학생이 그대로예요),
  // 레이스 중이면 끝난 뒤 새로고침하라고 알려요.
  const MY_VERSION = document.documentElement.dataset.version || 'dev';
  function newerVersion() {
    if (MY_VERSION === 'dev') return Promise.resolve('');
    return fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }).then(r => (r.ok ? r.text() : ''))
      .then(v => { v = v.trim(); return v && v !== MY_VERSION ? v : ''; }).catch(() => '');
  }
  function reloadFor(v, note) {
    let tried = '';
    try { tried = sessionStorage.getItem('hkr-reloaded-for') || ''; } catch (e) { /* 무시 */ }
    if (tried === v) return false; // 한 번 새로 불러왔는데도 그대로면 되풀이하지 않아요
    try { sessionStorage.setItem('hkr-reloaded-for', v); if (note) sessionStorage.setItem('hkr-note', note); } catch (e) { /* 무시 */ }
    location.reload();
    return true;
  }
  function checkVersion() {
    newerVersion().then(v => {
      if (!v) return;
      const atHome = !room && currentView() === '#vHome' && !$('#tab-open').classList.contains('hidden');
      const inLobby = room && meta && meta.status === 'lobby';
      if ((atHome || inLobby) && reloadFor(v)) return;
      $('#updateBar').classList.remove('hidden');
    });
  }
  setInterval(checkVersion, 60000);
  window.addEventListener('focus', checkVersion);
  $('#updateNow').addEventListener('click', () => location.reload());

  // ---------- 시작과 로그인 ----------
  async function boot() {
    if (DB.mode === 'demo') {
      $('#demoBanner').classList.remove('hidden');
      $('#btnLogout').textContent = '체험 기록 지우기';
    }
    const user = await DB.authReady();
    if (DB.mode === 'firebase' && !(user && !user.isAnonymous)) { show('#vLogin'); return; }
    enterHome();
  }

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('#loginErr').textContent = '';
    try {
      const u = await DB.signInTeacher($('#loginEmail').value.trim(), $('#loginPw').value);
      if (C.teacherEmail && (u.email || '').toLowerCase() !== C.teacherEmail.toLowerCase()) {
        await DB.signOut();
        $('#loginErr').textContent = 'config.js에 적힌 선생님 이메일과 다른 계정이에요.';
        return;
      }
      enterHome();
    } catch (err) {
      const code = err && err.code || '';
      $('#loginErr').textContent =
        /invalid-credential|wrong-password|user-not-found|invalid-email/.test(code) ? '이메일 또는 비밀번호가 맞지 않아요.' :
        /too-many-requests/.test(code) ? '여러 번 틀려서 잠시 막혔어요. 몇 분 뒤에 다시 해 주세요.' :
        /network/.test(code) ? '인터넷 연결을 확인해 주세요.' : '로그인하지 못했어요. (' + code + ')';
    }
  });

  $('#btnLogout').addEventListener('click', async () => {
    if (DB.mode === 'demo') {
      if (!confirm('체험 모드에서 만든 문제 세트와 기록을 모두 지울까요?')) return;
      DB.resetDemo();
      localStorage.removeItem('hkr-teacher-room');
      toast('체험 기록을 지웠어요.');
      return;
    }
    await DB.signOut();
    location.reload();
  });

  // ---------- 홈 ----------
  async function enterHome() {
    show('#vHome');
    if (!homeReady) initHome();
    cleanupOldRooms();
    const saved = localStorage.getItem('hkr-teacher-room');
    if (saved) {
      const m = await DB.get(`rooms/${saved}/meta`).catch(() => null);
      if (m) { attachRoom(saved); return; }
      localStorage.removeItem('hkr-teacher-room');
    }
  }

  function initHome() {
    homeReady = true;
    $$('.tab').forEach(t => t.addEventListener('click', () => selectTab(t.dataset.tab)));
    renderClassChips($('#classPick'), n => { pickClass = n; renderClassChips($('#classPick'), null, pickClass); updateOpenBtn(); }, pickClass);
    renderClassChips($('#recClassPick'), n => loadRecords(n), null);
    const showMode = () => $$('#modePick button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === pickMode)));
    showMode();
    $('#modePick').addEventListener('click', e => {
      const b = e.target.closest('button[data-mode]');
      if (!b) return;
      pickMode = b.dataset.mode;
      try { localStorage.setItem('hkr-mode', pickMode); } catch (err) { /* 무시 */ }
      showMode();
    });
    DB.on('sets', v => { sets = v || {}; renderSetPick(); renderSetList(); }, denied);
    $('#btnOpenRoom').addEventListener('click', () => {
      SOUND.unlock();
      const miss = openMissing();
      if (!miss) { createRoom(); return; }
      const hint = $('#openHint');
      hint.classList.remove('warn'); void hint.offsetWidth; hint.classList.add('warn');
      (pickClass ? $('#setPick') : $('#classPick')).scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    $('#btnNewSet').addEventListener('click', () => openEditor(null));
    const demoLink = $('#demoPlayLink');
    if (demoLink) demoLink.href = 'play.html';
  }

  function selectTab(name) {
    $$('.tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    ['open', 'sets', 'records'].forEach(n => $('#tab-' + n).classList.toggle('hidden', n !== name));
  }

  function renderClassChips(el, onPick, selected) {
    if (onPick) el._onPick = onPick;
    el.innerHTML = '';
    for (let n = 1; n <= C.classCount; n++) {
      const b = document.createElement('button');
      b.className = 'class-chip';
      b.textContent = n + '반';
      b.setAttribute('aria-pressed', String(selected === n));
      b.addEventListener('click', () => el._onPick(n));
      el.appendChild(b);
    }
  }

  // 세트 이름 앞의 책과 단원 번호로 묶어 정렬합니다. 기본은 내림차순.
  //  "한국사1 3-07 동학 농민 운동" → 한국사1 대단원 3, "2-10 4·19 혁명"(책 이름 없음) → 한국사2 대단원 2
  let setOrder = 'desc';
  try { setOrder = localStorage.getItem('hkr-set-order') || 'desc'; } catch (e) { /* 무시 */ }
  function setCode(title) {
    const m = /^\s*(?:한국사\s*([12])\s+)?(\d+)\s*-\s*(\d+)/.exec(title || '');
    return m ? [m[1] ? +m[1] : 2, +m[2], +m[3]] : null;
  }
  function sortedSets() {
    const dir = setOrder === 'asc' ? 1 : -1;
    return Object.entries(sets).map(([id, s]) => Object.assign({ id, code: setCode(s.title) }, s)).sort((a, b) => {
      if (a.code && b.code) return dir * ((a.code[0] - b.code[0]) || (a.code[1] - b.code[1]) || (a.code[2] - b.code[2]));
      if (a.code) return -1;
      if (b.code) return 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }
  // 책·대단원 제목줄을 끼워 넣으며 목록을 만듭니다
  function groupedHtml(list, itemHtml) {
    let last = null, html = '';
    list.forEach(s => {
      const unit = s.code ? `한국사${s.code[0]} 대단원 ${s.code[1]}` : '단원 번호가 없는 세트';
      if (unit !== last) { html += `<h3 class="unit-head">${unit}</h3>`; last = unit; }
      html += itemHtml(s);
    });
    return html;
  }
  function orderBtnText() { return setOrder === 'asc' ? '단원 번호 작은 순' : '단원 번호 큰 순'; }
  $$('[data-set-order]').forEach(b => {
    b.textContent = orderBtnText();
    b.addEventListener('click', () => {
      setOrder = setOrder === 'asc' ? 'desc' : 'asc';
      try { localStorage.setItem('hkr-set-order', setOrder); } catch (e) { /* 무시 */ }
      $$('[data-set-order]').forEach(x => { x.textContent = orderBtnText(); });
      renderSetPick();
      renderSetList();
    });
  });

  function renderSetPick() {
    const el = $('#setPick');
    const list = sortedSets();
    if (!list.length) {
      el.innerHTML = '<div class="empty">아직 문제 세트가 없어요. <button class="btn small primary" id="goSets">문제 세트 만들기</button></div>';
      $('#goSets').addEventListener('click', () => { selectTab('sets'); openEditor(null); });
      return;
    }
    if (pickSet && !sets[pickSet]) pickSet = null;
    el.innerHTML = groupedHtml(list, s => `
      <button class="set-card" data-id="${s.id}" aria-pressed="${s.id === pickSet}">
        <span class="era-chip">${esc(G.era(s.era).no)}</span>
        <span class="set-title">${esc(s.title)}</span>
        <span class="set-sub">${esc(G.era(s.era).name)} 배경, 문제 ${(s.questions || []).length}개</span>
      </button>`);
    $$('#setPick .set-card').forEach(b => b.addEventListener('click', () => { pickSet = b.dataset.id; renderSetPick(); updateOpenBtn(); }));
    updateOpenBtn();
  }
  // 게임 열기 버튼은 화면 아래에 늘 보이고, 반이나 세트를 안 골랐으면 무엇이 빠졌는지 알려 줘요
  function openMissing() {
    if (!pickClass) return '반을 먼저 골라 주세요.';
    if (!(pickSet && sets[pickSet])) return '문제 세트를 골라 주세요.';
    return '';
  }
  function updateOpenBtn() {
    const btn = $('#btnOpenRoom'), miss = openMissing();
    btn.disabled = false;
    btn.classList.toggle('is-off', !!miss);
    btn.setAttribute('aria-disabled', String(!!miss));
    const hint = $('#openHint');
    hint.classList.remove('warn');
    hint.textContent = miss || `${pickClass}반 · ${sets[pickSet].title}`;
  }

  function renderSetList() {
    const el = $('#setList');
    const list = sortedSets();
    if (!list.length) { el.innerHTML = '<div class="empty">아직 문제 세트가 없어요. 오른쪽 위 \'새 세트 만들기\'를 눌러 시작하세요.</div>'; return; }
    el.innerHTML = groupedHtml(list, s => `
      <div class="set-row">
        <span class="era-chip">${esc(G.era(s.era).no)}</span>
        <div class="set-row-text"><strong>${esc(s.title)}</strong><span>${esc(G.era(s.era).name)} 배경, 문제 ${(s.questions || []).length}개</span></div>
        <button class="btn small" data-edit="${s.id}">고치기</button>
        <button class="btn small danger" data-del="${s.id}">지우기</button>
      </div>`);
    $$('#setList [data-edit]').forEach(b => b.addEventListener('click', () => openEditor(b.dataset.edit)));
    $$('#setList [data-del]').forEach(b => b.addEventListener('click', () => {
      const s = sets[b.dataset.del];
      if (confirm(`'${s.title}' 세트를 지울까요?`)) DB.remove('sets/' + b.dataset.del).then(() => toast('세트를 지웠어요.'));
    }));
  }

  // ---------- 문제 세트 편집 ----------
  let edId = null, edRows = [];

  function openEditor(id) {
    edId = id;
    const s = id ? sets[id] : null;
    $('#edHeading').textContent = s ? '문제 세트 고치기' : '새 문제 세트';
    $('#edTitle').value = s ? s.title : '';
    $('#edEra').innerHTML = G.ERAS.map(e => `<option value="${e.id}">${esc(e.no + ' ' + e.name)}${A.hasArt(e.id) ? '' : ' (그림 준비 중)'}</option>`).join('');
    $('#edEra').value = s ? s.era : 'e7b';
    $('#edPaste').value = '';
    edRows = s ? (s.questions || []).map(q => G.validateRow({ type: q.type, q: q.q, choices: (q.choices || ['', '', '', '']).slice(), answer: q.answer, alt: (q.alt || []).join(', ') })) : [];
    renderEdRows();
    $('#edMsg').textContent = '';
    show('#vEditor');
  }

  function renderEdRows() {
    const el = $('#edRows');
    if (!edRows.length) { el.innerHTML = '<div class="empty">붙여넣은 문제가 여기에 나타나요.</div>'; return; }
    el.innerHTML = edRows.map((r, i) => `
      <div class="ed-row ${r.error ? 'has-err' : ''}" data-i="${i}">
        <div class="ed-row-head">
          <strong>${i + 1}번</strong>
          <select data-f="type" aria-label="${i + 1}번 유형"><option value="ox" ${r.type === 'ox' ? 'selected' : ''}>O/X</option><option value="mc" ${r.type === 'mc' ? 'selected' : ''}>4지선다</option><option value="sa" ${r.type === 'sa' ? 'selected' : ''}>단답형</option></select>
          <button class="btn small ghost" data-f="del">빼기</button>
        </div>
        <input type="text" data-f="q" value="${esc(r.q)}" placeholder="문제" aria-label="${i + 1}번 문제">
        ${r.type === 'mc' ? `<div class="ed-choices">${r.choices.map((c, k) => `<label class="ed-choice"><span>${'①②③④'[k]}</span><input type="text" data-f="c${k}" value="${esc(c)}" aria-label="${i + 1}번 보기 ${k + 1}"></label>`).join('')}</div>` : ''}
        ${r.type === 'sa' ? `<div class="ed-sa">
          <label class="ed-answer">정답 <input type="text" data-f="answer" value="${esc(r.answer || '')}" placeholder="예: 봉오동 전투" aria-label="${i + 1}번 정답"></label>
          <label class="ed-answer">함께 맞다고 할 답 <input type="text" data-f="alt" value="${esc(r.alt || '')}" placeholder="쉼표로 나눠요. 예: 봉오동" aria-label="${i + 1}번 다른 정답"></label>
          <p class="hint">띄어쓰기와 가운뎃점(·)은 달라도 맞다고 봐요.${C.saHint !== false && r.answer ? ` 학생 힌트: ${esc(G.choHint(r.answer))}` : ''}</p>
        </div>` : `<label class="ed-answer">정답
          <select data-f="answer">
            ${r.type === 'ox'
              ? ['O', 'X'].map(v => `<option value="${v}" ${r.answer === v ? 'selected' : ''}>${v}</option>`).join('')
              : [0, 1, 2, 3].map(k => `<option value="${k}" ${r.answer === k ? 'selected' : ''}>${'①②③④'[k]}</option>`).join('')}
            ${r.answer == null ? '<option value="" selected>고르기</option>' : ''}
          </select>
        </label>`}
        ${r.error ? `<p class="err">${esc(r.error)}</p>` : ''}
      </div>`).join('');
    $$('#edRows .ed-row').forEach(rowEl => {
      const i = +rowEl.dataset.i;
      rowEl.querySelectorAll('[data-f]').forEach(inp => {
        const f = inp.dataset.f;
        if (f === 'del') { inp.addEventListener('click', () => { edRows.splice(i, 1); renderEdRows(); }); return; }
        inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
          const r = edRows[i];
          if (f === 'type') { r.type = inp.value; r.answer = null; G.validateRow(r); renderEdRows(); return; }
          if (f === 'q') r.q = inp.value;
          else if (f === 'answer') r.answer = inp.value === '' ? null : (r.type === 'mc' ? +inp.value : inp.value);
          else if (f === 'alt') r.alt = inp.value;
          else if (/^c\d$/.test(f)) r.choices[+f[1]] = inp.value;
          G.validateRow(r);
          rowEl.classList.toggle('has-err', !!r.error);
          const errEl = rowEl.querySelector('.err');
          if (r.error) { if (errEl) errEl.textContent = r.error; else rowEl.insertAdjacentHTML('beforeend', `<p class="err">${esc(r.error)}</p>`); }
          else if (errEl) errEl.remove();
          if (f === 'answer' && r.type !== 'sa') renderEdRows();
        });
      });
    });
  }

  $('#edPaste').addEventListener('input', () => {
    const rows = G.parseSheet($('#edPaste').value);
    if (!rows.length) return;
    edRows = rows;
    renderEdRows();
    $('#edPaste').value = '';
    toast(`문제 ${rows.length}개를 불러왔어요.`);
  });
  $('#edCopyTpl').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(G.TEMPLATE);
      toast('양식을 복사했어요. 엑셀이나 구글 시트의 A1 칸에 붙여넣으세요.', 3500);
    } catch (e) {
      $('#edPaste').value = G.TEMPLATE;
      toast('자동 복사가 안 돼서 아래 칸에 양식을 넣었어요. 직접 복사해 주세요.', 3500);
    }
  });
  $('#edSample').addEventListener('click', () => {
    edRows = G.SAMPLE_7B.map(q => G.validateRow({ type: q.type, q: q.q, choices: (q.choices || ['', '', '', '']).slice(), answer: q.answer }));
    if (!$('#edTitle').value.trim()) $('#edTitle').value = '7-B 대중 운동과 민족 문화 수호';
    $('#edEra').value = 'e7b';
    renderEdRows();
  });
  $('#edAddRow').addEventListener('click', () => {
    if (edRows.length >= C.maxQuestions) { toast(`문제는 ${C.maxQuestions}개까지 넣을 수 있어요.`); return; }
    edRows.push(G.validateRow({ type: 'mc', q: '', choices: ['', '', '', ''], answer: null }));
    renderEdRows();
  });
  $('#edBack').addEventListener('click', () => { show('#vHome'); selectTab('sets'); });
  $('#edSave').addEventListener('click', async () => {
    const title = $('#edTitle').value.trim();
    const msg = $('#edMsg');
    edRows.forEach(G.validateRow);
    if (!title) { msg.textContent = '세트 이름을 적어 주세요.'; return; }
    if (!edRows.length) { msg.textContent = '문제를 1개 이상 넣어 주세요.'; return; }
    if (edRows.length > C.maxQuestions) { msg.textContent = `문제는 ${C.maxQuestions}개까지 넣을 수 있어요. 지금은 ${edRows.length}개예요.`; return; }
    const bad = edRows.findIndex(r => r.error);
    if (bad >= 0) { msg.textContent = `${bad + 1}번 문제를 확인해 주세요. ${edRows[bad].error}`; return; }
    const data = { title, era: $('#edEra').value, questions: edRows.map(G.cleanQuestion), updatedAt: DB.now() };
    try {
      if (edId) await DB.set('sets/' + edId, data);
      else await DB.push('sets', data);
      toast('저장했어요.');
      show('#vHome');
      selectTab('sets');
    } catch (e) { denied(e); }
  });

  // ---------- 반 기록 ----------
  let recClass = null, recList = [], recMode = 'q';
  $$('#recMode [data-mode]').forEach(b => b.addEventListener('click', () => {
    recMode = b.dataset.mode;
    $$('#recMode [data-mode]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    renderRecords();
  }));

  async function loadRecords(n) {
    recClass = n;
    renderClassChips($('#recClassPick'), null, n);
    $('#recMode').classList.remove('hidden');
    const el = $('#recList');
    el.innerHTML = '<p class="hint">불러오는 중…</p>';
    const recs = await DB.get('records/' + n).catch(e => { denied(e); return null; });
    recList = Object.values(recs || {}).sort((a, b) => b.at - a.at);
    renderRecords();
  }

  function renderRecords() {
    const el = $('#recList'), n = recClass, list = recList;
    if (!n) return;
    if (!list.length) { el.innerHTML = `<div class="empty">${n}반은 아직 기록이 없어요.</div>`; return; }
    if (recMode === 's') { renderStudents(); return; }
    el.innerHTML = list.map(r => `
      <details class="rec">
        <summary><span class="rec-date">${fmtDate(r.at)}</span><strong>${esc(r.title)}</strong><span>${r.players}명 참여</span><span class="rec-rate">평균 정답률 ${pct(r.avgRate)}</span></summary>
        <ol class="rec-qs">${(r.questions || []).map(q => `
          <li><p>${esc(q.q)}</p><p class="hint">정답 ${esc(q.answerText)}</p>
            <div class="bar"><span style="width:${q.rate == null ? 0 : Math.round(q.rate * 100)}%"></span></div>
            <p class="bar-label">정답률 ${pct(q.rate)} (${q.total}번 풀어서 ${q.c}번 맞힘)</p></li>`).join('')}
        </ol>
      </details>`).join('');
  }

  // 학생별 추수지도: 출석번호마다 틀린 문제를 단원별로 모읍니다.
  function studentReview(no) {
    const byKey = {};
    recList.slice().reverse().forEach(r => {
      const s = r.students && r.students['n' + no];
      if (!s) return;
      (r.questions || []).forEach((q, i) => {
        const st = s[i];
        if (!st) return;
        const key = r.title + '\n' + q.q;
        const it = byKey[key] || (byKey[key] = { title: r.title, q: q.q, answerText: q.answerText, c: 0, w: 0, t: 0, last: 0 });
        it.c += st.c || 0; it.w += st.w || 0; it.t += st.t || 0; it.last = Math.max(it.last, r.at);
      });
    });
    const items = Object.values(byKey).filter(it => it.w > 0 || (it.c === 0 && it.t > 0));
    items.forEach(it => { it.missed = it.c === 0; });
    items.sort((a, b) => (b.missed - a.missed) || (b.w - a.w));
    const played = recList.some(r => r.students && r.students['n' + no]);
    return { items, played };
  }

  let pickedStudent = null;
  function renderStudents() {
    const el = $('#recList');
    const cards = [];
    for (let no = 1; no <= (C.studentsPerClass || 30); no++) {
      const { items, played } = studentReview(no);
      const missed = items.filter(i => i.missed).length, fixed = items.length - missed;
      cards.push(`<button class="stu-card ${pickedStudent === no ? 'on' : ''}" data-no="${no}" ${played ? '' : 'disabled'}>
        <strong>${no}번</strong>
        ${!played ? '<span class="stu-none">기록 없음</span>'
          : items.length ? `${missed ? `<span class="stu-miss">못 맞힘 ${missed}</span>` : ''}${fixed ? `<span class="stu-fix">다시 맞힘 ${fixed}</span>` : ''}`
          : '<span class="stu-ok">모두 맞힘</span>'}
      </button>`);
    }
    el.innerHTML = `<div class="row-between"><p class="hint">번호를 누르면 그 학생이 틀린 문제가 단원별로 나와요. 끝내 못 맞힌 문제가 맨 위에 와요.</p>
        <button class="btn small" id="classExcel">반 전체 엑셀로 저장</button></div>
      <div class="stu-grid">${cards.join('')}</div><div id="stuDetail"></div>`;
    $$('#recList .stu-card').forEach(b => b.addEventListener('click', () => { pickedStudent = +b.dataset.no; renderStudents(); }));
    $('#classExcel').addEventListener('click', saveClassExcel);
    if (pickedStudent) renderStudentDetail(pickedStudent);
  }

  // ---------- 파일로 저장 ----------
  function downloadFile(name, mime, content) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`'${name}' 파일을 저장했어요. 다운로드 폴더를 확인하세요.`, 3500);
  }
  function today() { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; }

  // 반 전체: 학생별 틀린 문제를 한 줄씩 (엑셀에서 열리는 CSV, 한글 깨짐 방지 BOM 포함)
  function saveClassExcel() {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['출석번호', '단원', '문제', '정답', '상태', '틀린 횟수', '시간 초과 횟수']];
    for (let no = 1; no <= (C.studentsPerClass || 30); no++) {
      const { items, played } = studentReview(no);
      if (!played) continue;
      if (!items.length) { rows.push([no, '', '틀린 문제 없음', '', '모두 맞힘', 0, 0]); continue; }
      items.forEach(it => rows.push([no, it.title, it.q, it.answerText, it.missed ? '끝내 못 맞힘' : '틀렸다가 맞힘', it.w, it.t]));
    }
    if (rows.length === 1) { toast('아직 저장할 기록이 없어요.'); return; }
    downloadFile(`${recClass}반_추수지도_${today()}.csv`, 'text/csv;charset=utf-8', '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n'));
  }

  // 학생 한 명: 복습 쪽지를 워드 파일로 (한글 프로그램에서도 열 수 있어요)
  function saveStudentWord(no) {
    const body = `<h1>${recClass}반 ${no}번 한국사 복습</h1><p>다시 풀어 볼 문제와 정답이에요. 정답을 가리고 먼저 풀어 보세요.</p>${studentSheet(no)}`;
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>복습</title>
      <style>body{font-family:'Malgun Gothic',sans-serif;font-size:11pt} h1{font-size:18pt} h4{font-size:12pt;color:#555;margin:14pt 0 4pt} .stu-q{font-weight:bold;margin:0} .stu-a{margin:2pt 0 0;color:#0066cc} .stu-meta{margin:2pt 0 8pt;color:#777;font-size:10pt} li.missed .stu-meta{color:#d70015}</style></head><body>${body}</body></html>`;
    downloadFile(`${recClass}반_${no}번_복습_${today()}.doc`, 'application/msword', '﻿' + html);
  }

  function studentSheet(no) {
    const { items } = studentReview(no);
    if (!items.length) return `<p class="hint">${no}번 학생은 틀린 문제가 없어요.</p>`;
    const groups = {};
    items.forEach(it => { (groups[it.title] = groups[it.title] || []).push(it); });
    return Object.entries(groups).map(([title, its]) => `
      <section class="stu-unit"><h4>${esc(title)}</h4>
        <ol>${its.map(it => `
          <li class="${it.missed ? 'missed' : ''}">
            <p class="stu-q">${esc(it.q)}</p>
            <p class="stu-a">정답 ${esc(it.answerText)}</p>
            <p class="stu-meta">${it.missed ? '끝내 못 맞힘' : '틀렸다가 맞힘'}, 틀린 횟수 ${it.w}번${it.t ? `, 시간 초과 ${it.t}번` : ''}</p>
          </li>`).join('')}</ol>
      </section>`).join('');
  }

  function renderStudentDetail(no) {
    $('#stuDetail').innerHTML = `<div class="stu-detail">
      <div class="row-between"><h3>${recClass}반 ${no}번 복습 목록</h3><div class="row-gap"><button class="btn small" id="stuWord">워드 파일로 저장</button><button class="btn small" id="stuPrint">인쇄하기</button></div></div>
      ${studentSheet(no)}</div>`;
    $('#stuWord').addEventListener('click', () => saveStudentWord(no));
    $('#stuPrint').addEventListener('click', () => {
      $('#printArea').innerHTML = `<h1>${recClass}반 ${no}번 한국사 복습</h1><p class="print-sub">다시 풀어 볼 문제와 정답이에요. 정답을 가리고 먼저 풀어 보세요.</p>${studentSheet(no)}`;
      window.print();
    });
  }

  // ---------- 게임 열기 ----------
  async function createRoom() {
    const set = sets[pickSet];
    if (!set || !pickClass) return;
    $('#btnOpenRoom').disabled = true;
    try {
      let code = null;
      for (let k = 0; k < 30; k++) {
        const c = String(1000 + Math.floor(Math.random() * 9000));
        if (!(await DB.get(`rooms/${c}/meta`))) { code = c; break; }
      }
      if (!code) throw new Error('no code');
      await DB.set('rooms/' + code, {
        meta: { classNo: pickClass, setId: pickSet, title: set.title, era: set.era, track: TRACKS.pick(), mode: pickMode, status: 'lobby', createdAt: DB.now() },
        questions: set.questions
      });
      attachRoom(code);
    } catch (e) {
      denied(e);
    } finally {
      updateOpenBtn();
    }
  }

  async function cleanupOldRooms() {
    try {
      const all = await DB.get('rooms');
      const cutoff = DB.now() - 6 * 3600 * 1000;
      Object.entries(all || {}).forEach(([code, r]) => {
        if (!r.meta || (r.meta.createdAt || 0) < cutoff) DB.remove('rooms/' + code);
      });
    } catch (e) { /* 권한 문제는 다른 곳에서 알려 줍니다 */ }
  }

  function attachRoom(code) {
    detachRoom();
    room = code;
    finishing = false;
    raceBuiltFor = '';
    localStorage.setItem('hkr-teacher-room', code);
    roomSubs.push(DB.on(`rooms/${code}/meta`, m => { meta = m; onMeta(); }, denied));
    roomSubs.push(DB.on(`rooms/${code}/players`, p => { players = p || {}; onPlayers(); }, denied));
    roomSubs.push(DB.on(`rooms/${code}/state`, s => { states = s || {}; onStates(); }, denied));
    roomSubs.push(DB.on(`rooms/${code}/questions`, q => { questions = q || []; }, denied));
    if (!tickTimer) tickTimer = setInterval(tick, 150);
  }
  function detachRoom() {
    roomSubs.forEach(off => off());
    roomSubs = [];
    room = null; meta = null; players = {}; states = {}; questions = [];
    clearInterval(tickTimer); tickTimer = null;
    SOUND.stopBgm();
    LOBBY.reset();
    if (window.CASTER) CASTER.stop();
  }
  // 지금 열린 방 번호를 적어 둬요: 앱 아이콘·고정 링크로 들어온 학생이 코드 없이 이 방을 찾아요
  let liveNow;
  function setLive(code) {
    if (liveNow === code) return;
    liveNow = code;
    DB.set('live', code ? { code, at: DB.now() } : null).catch(e => console.warn('live', e));
  }
  async function closeRoom() {
    const code = room;
    setLive(null);
    detachRoom();
    localStorage.removeItem('hkr-teacher-room');
    if (code) await DB.remove('rooms/' + code);
    show('#vHome');
    selectTab('open');
  }

  function approvedList() {
    return Object.entries(players)
      .filter(([, p]) => p && p.status === 'approved')
      .map(([uid, p]) => ({ uid, nick: p.nick, car: p.car || 0, no: p.no || null, team: p.team || null, approvedAt: p.approvedAt || p.joinedAt || 0 }))
      .sort((a, b) => a.approvedAt - b.approvedAt);
  }
  // 같은 학생: 출석번호와 닉네임이 같으면 한 사람으로 봐요.
  // 와이파이가 약해 QR을 다시 찍거나 다른 앱(카메라→사파리·카카오톡)으로 열면 새 사람처럼 또 들어오기 때문이에요.
  const sameKey = p => (p && p.no ? p.no + '|' + String(p.nick || '').replace(/\s/g, '').toLowerCase() : null);
  const live = p => p && (p.status === 'pending' || p.status === 'approved');
  // uid와 같은 학생으로 들어온 다른 기록들
  function twinsOf(uid) {
    const key = sameKey(players[uid]);
    return key ? Object.keys(players).filter(id => id !== uid && live(players[id]) && sameKey(players[id]) === key) : [];
  }

  // 승인 대기·입장한 학생 중 출석번호가 겹치는 번호들 (같은 학생이 여러 번 들어온 것은 빼고, 닉네임이 다른 친구끼리만)
  function dupNumbers() {
    const keys = {}, dup = new Set();
    Object.values(players).forEach(p => {
      if (!live(p) || !p.no) return;
      (keys[p.no] = keys[p.no] || new Set()).add(sameKey(p));
    });
    Object.keys(keys).forEach(no => { if (keys[no].size > 1) dup.add(+no); });
    return dup;
  }
  const dupFlag = (no, dup) => (no && dup.has(no) ? `<b class="bad-flag dup-flag" title="같은 번호로 들어온 다른 친구가 있어요">번호 겹침</b>` : '');

  // 같은 학생이 여러 번 들어왔으면 가장 나중에 들어온 것 하나만 보여 줘요(again: 다시 들어온 횟수)
  function pendingList() {
    const all = Object.entries(players)
      .filter(([, p]) => p && p.status === 'pending')
      .map(([uid, p]) => ({ uid, nick: p.nick, car: p.car || 0, no: p.no || null, joinedAt: p.joinedAt || 0 }));
    const newer = (id, p) => { const j = players[id].joinedAt || 0; return j > p.joinedAt || (j === p.joinedAt && id > p.uid); };
    return all.filter(p => !twinsOf(p.uid).some(id => players[id].status === 'pending' && newer(id, p)))
      .map(p => Object.assign(p, { again: twinsOf(p.uid).length }))
      .sort((a, b) => a.joinedAt - b.joinedAt);
  }

  function onMeta() {
    if (!meta) {
      if (room) { setLive(null); detachRoom(); localStorage.removeItem('hkr-teacher-room'); show('#vHome'); }
      return;
    }
    A.heroMode = heroMode(); // 달리기·사냥 판에서는 탈것 그림 자리에 역사 인물이 나와요
    setLive(meta.status === 'finished' ? null : room);
    if (meta.status === 'lobby') { renderLobby(); if (currentView() !== '#vLobby') show('#vLobby'); }
    else if (meta.status === 'racing') { giveTeams(); if (currentView() !== '#vRace') { show('#vRace'); buildRace(); } autoApproveReentry(); }
    else if (meta.status === 'finished') {
      if (!['#vResults', '#vReview'].includes(currentView())) showFinish();
    }
  }
  // 이미 승인된 학생이 연결이 끊겨 다시 들어오면(같은 출석번호·닉네임) 기다리지 않게 바로 들여보내요.
  // 레이스 중에는 '재접속 QR'로 들어온 학생을 모두 승인 없이 바로 들여보내요(금칙어 닉네임만 선생님이 확인).
  // 예전 접속은 지우고, 달리던 위치와 정답 기록은 새 접속으로 옮겨요.
  const reentered = new Set();
  // 레이스 중에는 닉네임을 조금 다르게 적어도, 같은 번호에 같은 탈것이면 같은 학생으로 보고 자리를 이어받아요
  function racingTwinsOf(uid) {
    const p = players[uid], exact = twinsOf(uid);
    if (exact.length || !p || !p.no) return exact;
    return Object.keys(players).filter(id => id !== uid && players[id].status === 'approved' && players[id].no === p.no && (players[id].car || 0) === (p.car || 0));
  }
  function autoApproveReentry() {
    const t = DB.now(), upd = {}, back = [], fresh = [];
    const racing = meta && meta.status === 'racing';
    pendingList().forEach(p => {
      if (reentered.has(p.uid) || G.bannedWordIn(p.nick)) return;
      const old = racing ? racingTwinsOf(p.uid) : twinsOf(p.uid);
      const again = old.some(id => players[id].status === 'approved');
      if (!again && !racing) return;
      reentered.add(p.uid);
      Object.assign(upd, approveUpdates(p.uid, t, old));
      (again ? back : fresh).push(p.nick);
    });
    if (!back.length && !fresh.length) return false;
    const note = [back.length ? `${back.join(', ')} 학생이 다시 접속해서` : '', fresh.length ? `${fresh.join(', ')} 학생이 레이스 중에 들어와서` : ''].filter(Boolean).join(', ');
    DB.update(`rooms/${room}`, upd).then(() => toast(`${note} 바로 들여보냈어요.`)).catch(denied);
    return true;
  }

  // 몬스터 사냥: 출발하면 청팀·백팀으로 나누고, 도중에 들어온 학생은 인원이 적은 팀으로
  function giveTeams() {
    if (!huntMode() || meta.status !== 'racing') return false;
    const t = Object.entries(G.huntTeams(approvedList()));
    if (!t.length) return false;
    DB.update(`rooms/${room}`, Object.fromEntries(t.map(([uid, team]) => [`players/${uid}/team`, team]))).catch(denied);
    return true;
  }

  function onPlayers() {
    if (!meta) return;
    if (autoApproveReentry()) return; // 바뀐 목록이 다시 들어오면 그때 화면을 그려요
    if (giveTeams()) return;
    if (meta.status === 'lobby') renderLobby();
    if (meta.status === 'racing') { buildRace(); renderPendingPop(); }
    const p = pendingList().length;
    if (lastCount !== null && p > lastCount) SOUND.play('join');
    lastCount = p;
  }
  function onStates() {
    if (meta && meta.status === 'racing') { updateRace(); updateBackdrop(); }
  }

  // ---------- 대기실 ----------
  function renderLobby() {
    if (Object.keys(players).length) SOUND.startBgm('lobby');  // 학생이 처음 들어오면 음악 시작
    updateMuteBtn();
    $('#lbClass').textContent = meta.classNo + '반';
    $('#lbTitle').textContent = meta.title;
    $('#lbCode').textContent = room;
    $('#lbUrl').textContent = playUrl(room);
    const qrEl = $('#lbQR');
    if (qrEl.dataset.code !== room) { renderQR(qrEl, playUrl(room), 8); qrEl.dataset.code = room; }
    const ap = approvedList();
    $('#lbPick').textContent = heroMode() ? '인물' : '탈것';
    $('#lbCount').textContent = ap.length;
    const dup = dupNumbers();
    LOBBY.render(ap, { esc, dup: no => dupFlag(no, dup) });
    renderPendingList($('#lbPending'));
    const pend = pendingList();
    $('#lbPendCount').textContent = pend.length;
    $('#lbApproveAll').disabled = !pend.length;
    ['#lbPendBtn', '#lbApproveAll'].forEach(s => $(s).classList.toggle('gold', pend.length > 0)); // 기다리는 친구가 있으면 금빛으로
    if (!pend.length) showPendBox(false);
    $('#lbStart').textContent = huntMode() ? '사냥 시작' : '레이스 시작';
    $('#lbStart').disabled = !ap.length;
  }

  // 승인 대기: 닉네임은 선생님 화면에 그대로 보이고, 금칙어가 섞여 있으면 경고를 붙입니다
  function renderPendingList(el) {
    const pend = pendingList(), dup = dupNumbers();
    el.innerHTML = pend.length ? pend.map(p => {
      const bad = G.bannedWordIn(p.nick);
      return `<li class="pending-item ${bad ? 'is-bad' : ''}">
        <div class="mini-car">${A.carSVG(p.car)}</div>
        <span class="p-no">${p.no ? p.no + '번' : '번호 없음'}</span>
        <span class="nick-show">${esc(p.nick)}${bad ? '<b class="bad-flag">금칙어</b>' : ''}${dupFlag(p.no, dup)}${p.again ? `<b class="again-flag" title="같은 학생이 다시 접속했어요. 승인하면 예전 접속은 지워져요">다시 접속</b>` : ''}</span>
        <button class="btn small primary" data-ok="${p.uid}" ${bad ? 'disabled' : ''}>승인</button>
        <button class="btn small" data-no="${p.uid}" title="닉네임을 다시 입력하게 해요">거절</button>
        <button class="btn small danger" data-kick="${p.uid}" title="이번 게임에서 내보내요">강퇴</button>
      </li>`;
    }).join('') : '<li class="pending-empty">기다리는 친구가 없어요.</li>';
    el.querySelectorAll('[data-ok]').forEach(b => b.addEventListener('click', () => approve(b.dataset.ok)));
    el.querySelectorAll('[data-no]').forEach(b => b.addEventListener('click', () => reject(b.dataset.no)));
    el.querySelectorAll('[data-kick]').forEach(b => b.addEventListener('click', () => kick(b.dataset.kick)));
  }
  function rerenderPending() {
    if (!meta) return;
    if (meta.status === 'lobby') renderPendingList($('#lbPending'));
    else renderPendingPop();
  }
  // 승인할 때 같은 학생의 예전 접속 기록은 지워요. 이미 달리고 있었으면 그 기록(위치·정답)을 새 접속으로 옮겨요.
  function approveUpdates(uid, at, old = twinsOf(uid)) {
    const upd = { [`players/${uid}/status`]: 'approved', [`players/${uid}/approvedAt`]: at };
    const carry = old.filter(id => players[id].status === 'approved' && states && states[id])
      .sort((a, b) => (states[b].pos || 0) - (states[a].pos || 0))[0];
    if (carry && !(states && states[uid])) upd[`state/${uid}`] = states[carry];
    const team = old.map(id => players[id].team).find(Boolean);
    if (team) upd[`players/${uid}/team`] = team; // 다시 들어와도 같은 팀
    old.forEach(id => { upd[`players/${id}`] = null; upd[`state/${id}`] = null; });
    return upd;
  }
  function approve(uid) {
    return DB.update(`rooms/${room}`, approveUpdates(uid, DB.now()));
  }
  function reject(uid) {
    return DB.update(`rooms/${room}/players/${uid}`, { status: 'rejected' });
  }
  // 강퇴: 이번 게임에서 내보내고 다시 들어오지 못하게 합니다
  function kick(uid) {
    const p = players[uid];
    if (!p) return;
    if (!confirm(`'${p.nick}'${p.no ? ` (${p.no}번)` : ''} 학생을 이번 게임에서 강퇴할까요? 이 게임에는 다시 들어올 수 없어요.`)) return;
    return DB.update(`rooms/${room}/players/${uid}`, { status: 'kicked' }).then(() => toast(`${p.nick} 학생을 강퇴했어요.`));
  }
  function showPendBox(on) { $('#lbPendBox').classList.toggle('hidden', !on); $('#lbPendBtn').setAttribute('aria-expanded', String(on)); }
  $('#lbPendBtn').addEventListener('click', () => showPendBox($('#lbPendBox').classList.contains('hidden')));
  $('#lbPendClose').addEventListener('click', () => showPendBox(false));
  $('#lbApproved').addEventListener('click', e => { const b = e.target.closest('[data-kick]'); if (b) kick(b.dataset.kick); });
  $('#lbApproveAll').addEventListener('click', () => {
    const t = DB.now();
    const upd = {};
    pendingList().filter(p => !G.bannedWordIn(p.nick)).forEach((p, i) => Object.assign(upd, approveUpdates(p.uid, t + i)));
    DB.update(`rooms/${room}`, upd);
  });
  $('#lbClose').addEventListener('click', () => {
    if (confirm('게임을 닫을까요? 들어온 학생들은 처음 화면으로 돌아가요.')) closeRoom();
  });
  $('#lbStart').addEventListener('click', async () => {
    SOUND.unlock();
    // 출발 직전에 한 번 더: 옛 버전 화면이면 새로 불러온 뒤 출발을 다시 누르게 해요
    const v = await Promise.race([newerVersion(), new Promise(r => setTimeout(() => r(''), 2000))]);
    if (v && reloadFor(v, '새 버전으로 바꿨어요. 출발을 한 번 더 눌러 주세요.')) return;
    // 대기실 노래는 '레이스 중'으로 바뀌는 순간 syncBgm이 멈춰요(여기서 멈추면 잠깐 다른 노래가 켜져요)
    const startAt = DB.now() + 3600;
    const run = C.raceSeconds * 1000, cb = C.coolBreak || {};
    const upd = { status: 'racing', startAt, endAt: startAt + run };
    // 쿨링 타임: 남은 시간이 cb.left초일 때 cb.seconds초 멈추고, 멈춘 만큼 경기를 늘려요
    if (cb.seconds > 0 && cb.left > 0 && cb.left * 1000 < run) {
      upd.coolAt = startAt + run - cb.left * 1000;
      upd.coolUntil = upd.coolAt + cb.seconds * 1000;
      upd.endAt += cb.seconds * 1000;
    }
    await DB.update(`rooms/${room}/meta`, upd);
  });

  // ---------- 레이스 (큰 화면) ----------
  function buildRace() {
    if (!meta) return;
    const ap = approvedList();
    const key = meta.era + '|' + ap.map(p => p.uid).join(',');
    $('#rcClass').textContent = meta.classNo + '반';
    $('#rcTitle').textContent = meta.title;
    $('#rcCode').textContent = room;
    const mini = $('#rcQR');
    if (mini.dataset.code !== room) { renderQR(mini, playUrl(room), 6); mini.dataset.code = room; }
    $('#rcCode2').textContent = room;
    updateMuteBtn();
    renderPendingPop();
    $('#viewSeg').classList.toggle('hidden', heroMode()); // 달리기·사냥은 화면 하나
    $('#vRace').classList.toggle('hunt', huntMode());
    if (key === raceBuiltFor) return;
    const eraChanged = !raceBuiltFor.startsWith(meta.era + '|');
    raceBuiltFor = key;
    if (eraChanged) updateBackdrop(true);
    // 탈것은 옆모습(2D)과 45도 모습(3D)을 함께 넣어 두고 화면에 맞는 것만 보여요
    $('#lanes').innerHTML = ap.map(p => `
      <div class="racer" data-uid="${p.uid}">
        <span class="tag" data-uid="${p.uid}"><b class="rank-badge"></b>${esc(p.nick)}</span>
        <div class="car-box"><span class="fx-flame"></span><span class="fx-aura"></span><span class="fx-hit"></span>${A.carSVG(p.car)}${A.quarterSVG(p.car)}${A.frontSVG(p.car)}${A.rearSVG(p.car)}<span class="fx-bubble"></span><span class="fx-shield">🛡️</span><span class="fx-bolt">⚡</span></div>
      </div>`).join('');
    lastRankSig = '';
    layoutRace();
    if (geo && trackToastFor !== room) { trackToastFor = room; toast('🏁 이번 코스: ' + geo.name, 3000); }
    updateRace(true);
    startCarLoop();
  }

  // ---------- 레이스 코스 (코스 5종은 tracks.js) ----------
  // 게임을 열 때 정해진 코스(meta.track)를 그립니다. 길 뒤에는 단원 장면이 화면 가득 깔려요.
  let geo = null;
  function trackType() { return (meta && meta.track) || 'oval'; }

  // ---------- 배경: 학생들이 문제를 풀 때마다 단원의 주요 장면이 화면 가득 바뀌어요 ----------
  // 너무 자주 바뀌면 어지러워서 한 장면은 적어도 BG_HOLD 동안 보여 줍니다(①→②→…→⑤→① 차례로).
  const BG_HOLD = 5000;
  let bgIdx = -1, bgAt = 0, bgSolved = 0, bgFront = 0, bgRoom = null, bgRun = false;
  function solvedCount() {
    return Object.values(states || {}).reduce((n, s) => n + ((s && ((s.correct || 0) + (s.wrong || 0))) || 0), 0);
  }
  // 장애물 달리기는 단원과 상관없이 시대 여행 장면(RUNVIEW.STAGES의 k번째)을 보여 줘요
  function showBackdrop(k) {
    const e = G.era(meta.era), run = bgRun && RUNVIEW.STAGES[k];
    const svg = run ? A.photoSVG(run.img, run.name) : A.sceneSVG(e.id, k);
    const layers = $$('#raceBg .bg-layer');
    bgFront = 1 - bgFront;
    const el = layers[bgFront];
    el.innerHTML = svg;
    el.classList.remove('kb');
    void el.offsetWidth; // 천천히 다가가는 움직임을 처음부터 다시
    el.classList.add('kb');
    layers.forEach((l, i) => l.classList.toggle('on', i === bgFront));
    const scr = $('#bgScreen');
    scr.innerHTML = svg;
    scr.classList.remove('flip');
    void scr.offsetWidth;
    scr.classList.add('flip');
    const cap = $('#bgCaption');
    cap.innerHTML = run ? `<b class="era">${esc(run.era)}</b>${esc(run.name)}` : `<b>${'①②③④⑤'[k]}</b>${esc(e.scenes[k])}`;
    scr.dataset.caption = run ? run.era + ' ' + run.name : '①②③④⑤'[k] + ' ' + e.scenes[k]; // 경기장 서킷은 가운데 전광판 위에 장면 이름을
    cap.classList.remove('pop');
    void cap.offsetWidth;
    cap.classList.add('pop');
    bgIdx = k;
    bgAt = DB.now();
    if (run && RUNVIEW.STAGES[k + 1]) new Image().src = 'img/scenes/' + RUNVIEW.STAGES[k + 1].img + '.jpg'; // 다음 장면을 미리 받아 두어요
  }
  // 경기장 서킷: 코스 안쪽에 대형 전광판을 세우고 장면을 잘리지 않게 크게 보여 줘요
  // (안쪽 모양 = 양 끝이 반원인 직사각형, 그 안에 들어가는 가장 큰 3:2 화면)
  function placeScreen(g) {
    const el = $('#bgScreen');
    if (!g) { el.classList.add('hidden'); return; }
    const ri = g.R - g.TW / 2 - 14;
    let best = null;
    for (let h = ri * 2; h > 20; h -= 2) {
      const w = h * 1.5, half = Math.sqrt(Math.max(0, ri * ri - (h / 2) * (h / 2)));
      if (w / 2 <= g.L / 2 + half) { best = { w, h }; break; }
    }
    if (!best) { el.classList.add('hidden'); return; }
    Object.assign(el.style, { left: (g.cx - best.w / 2) + 'px', top: (g.cy - best.h / 2) + 'px', width: best.w + 'px', height: best.h + 'px' });
    el.classList.remove('hidden');
    if (bgIdx >= 0 && !el.innerHTML) el.innerHTML = A.sceneSVG(G.era(meta.era).id, bgIdx);
  }
  function updateBackdrop(reset) {
    if (!meta) return;
    if (runMode()) { // 달리기: 판 시간에 맞춰 시대 여행 장면으로
      const k = RUNVIEW.stage(meta, DB.now()).i;
      if (reset || !bgRun || bgRoom !== room || k !== bgIdx) { bgRoom = room; bgRun = true; showBackdrop(k); }
      return;
    }
    const n = solvedCount();
    if (reset || bgIdx < 0 || bgRoom !== room || bgRun) { bgRun = false; bgRoom = room; bgSolved = n; showBackdrop(0); return; }
    if (n < bgSolved) bgSolved = n; // 새 판이 시작됨
    if (n > bgSolved && DB.now() - bgAt >= BG_HOLD) { bgSolved = n; showBackdrop((bgIdx + 1) % 5); }
  }

  // ---------- 3D 화면(race3d.js)과 중계(여러 카메라) ----------
  // 위쪽의 2D·3D·중계 단추로 바꾸고, 고른 화면은 이 노트북에 기억해요
  //  3D: 45도 메인 카메라 하나로 계속 / 중계: 방송처럼 메인·선두·전체·추격·측면·항공 카메라가 번갈아 나와요
  //  (중계의 메인 카메라는 결승선 쪽에서 비춰서 다가오는 차의 앞모습이 보여요)
  let viewMode = '2d', r3 = null;
  try { const v = localStorage.getItem('hkr-race-view'); if (v === '3d' || v === 'live') viewMode = v; } catch (e) { /* 무시 */ }
  // 중계 카메라: shot(race3d.js의 카메라, aerial은 2D 지도 화면), focus(전체·선두), zoom(줌 인·아웃), len(보여 주는 시간)
  const CAMS = {
    main:      { shot: 'main', focus: 'all', zoom: 1, label: '메인 카메라', len: 9000 },
    lead:      { shot: 'main', focus: 'lead', zoomFrom: 1.05, zoom: 1.45, label: '선두 카메라', len: 7000 },
    wide:      { shot: 'main', focus: 'all', zoomFrom: 1.3, zoom: 0.85, label: '전체 카메라', len: 7000 },
    chase:     { shot: 'chase', focus: 'all', label: '추격 카메라', len: 7000 },
    chaseLead: { shot: 'chase', focus: 'lead', label: '선두 추격 카메라', len: 6000 },
    side:      { shot: 'side', focus: 'lead', label: '측면 카메라', len: 7000 },
    sideAll:   { shot: 'side', focus: 'all', label: '측면 전체 카메라', len: 6000 },
    aerial:    { shot: 'aerial', label: '항공 카메라', len: 6500 }
  };
  const director = { cam: 'main', until: 0, cutAt: 0, leadAt: 0, aerial: false, opened: '', leader: '' };
  const is3d = () => viewMode !== '2d' && !director.aerial;
  const circEl = $('#circuit');
  const camBadge = document.createElement('div');
  camBadge.className = 'cam-badge hidden';
  camBadge.setAttribute('aria-hidden', 'true');
  camBadge.innerHTML = '<i></i><span>LIVE</span><b></b>';
  const camFlash = document.createElement('div');
  camFlash.className = 'cam-flash';
  camFlash.setAttribute('aria-hidden', 'true');
  circEl.append(camBadge, camFlash);
  function showViewSeg() {
    $$('#viewSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === viewMode)));
    camBadge.classList.toggle('hidden', viewMode !== 'live');
  }
  showViewSeg();
  $('#viewSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-view]');
    if (!b || b.dataset.view === viewMode) return;
    viewMode = b.dataset.view;
    try { localStorage.setItem('hkr-race-view', viewMode); } catch (err) { /* 무시 */ }
    showViewSeg();
    director.aerial = false;
    director.cam = 'main';
    director.cutAt = DB.now();
    director.until = director.cutAt + CAMS.main.len;
    if (viewMode === '2d') leave3d();
    layoutRace();
    if (r3) r3.setShot('main', { focus: 'all', zoom: 1, cut: true, front: viewMode === 'live' });
    camBadge.querySelector('b').textContent = CAMS.main.label;
    updateRace();
    startCarLoop();
  });
  // 카메라 바꾸기: 번쩍 하고 넘어가며 왼쪽 아래 이름표가 바뀌어요
  function cutTo(name) {
    const cam = CAMS[name];
    director.cam = name;
    director.cutAt = DB.now();
    director.until = director.cutAt + cam.len * (finalOn ? 0.7 : 1); // 막판에는 더 빨리 바뀌어요
    camBadge.querySelector('b').textContent = cam.label;
    camFlash.classList.remove('go');
    void camFlash.offsetWidth;
    camFlash.classList.add('go');
    const wasAerial = director.aerial;
    director.aerial = cam.shot === 'aerial';
    if (director.aerial !== wasAerial) {
      if (director.aerial) leave3d();
      layoutRace();
      updateRace();
      startCarLoop();
    }
    if (r3 && !director.aerial) r3.setShot(cam.shot, { focus: cam.focus, zoom: cam.zoom != null ? cam.zoom : 1, zoomFrom: cam.zoomFrom, cut: true, front: true });
  }
  // 중계 감독: 출발은 뒤에서, 그다음엔 메인 카메라와 다른 카메라를 번갈아, 선두가 바뀌면 선두 카메라로
  function directorTick(now) {
    if (viewMode !== 'live' || heroMode() || !meta || meta.status !== 'racing' || !r3 && !director.aerial) return;
    if (G.raceClock(meta, now).paused) return; // 쿨링 타임에는 쉬어요
    const secret = rankSecret(now);
    if (director.opened !== room && now >= meta.startAt - 3000) { director.opened = room; cutTo('chase'); director.until = meta.startAt + 6000; return; }
    const leader = Object.keys(rankNow).find(u => rankNow[u] === 1) || '';
    // 선두가 바뀌면 선두 카메라로(이미 선두를 비추고 있거나, 방금 바꿨으면 그대로)
    if (!secret && leader && director.leader && leader !== director.leader && now - director.cutAt > 5000 && now - director.leadAt > 20000 &&
        now > meta.startAt + 15000 && !['lead', 'chaseLead', 'side'].includes(director.cam)) {
      director.leader = leader;
      director.leadAt = now;
      cutTo('lead');
      return;
    }
    if (leader) director.leader = leader;
    if (now < director.until) return;
    const pool = secret ? ['wide', 'chase', 'aerial'] : ['lead', 'wide', 'chase', 'chaseLead', 'side', 'sideAll', 'aerial'];
    const opts = pool.filter(k => k !== director.cam);
    cutTo(director.cam !== 'main' && Math.random() < 0.45 ? 'main' : opts[Math.floor(Math.random() * opts.length)]);
  }
  // ---------- 중계 해설(caster.js): 순위·역전·아이템·골인을 목소리와 자막으로 ----------
  if (window.CASTER) CASTER.attach(circEl, { muted: () => SOUND.isMuted() });
  function showCasterBtn() {
    const b = $('#rcCaster'), on = !!window.CASTER && CASTER.isOn();
    b.textContent = on ? '해설 끄기' : '해설 켜기';
    b.setAttribute('aria-pressed', String(on));
  }
  // 이 브라우저에 사람 같은 한국어 목소리가 없으면(웨일·크롬의 윈도우 기본 목소리) 한 번만 알려 드려요
  let voiceTipShown = false;
  function voiceTip() {
    if (voiceTipShown || !window.CASTER || !CASTER.isOn() || matchMedia('(pointer: coarse)').matches) return; // 휴대폰·태블릿에는 해당 없어요
    const v = CASTER.voiceInfo();
    if (!v.ready || v.natural) return;
    voiceTipShown = true;
    toast('해설 목소리가 기계처럼 들리면 이 화면을 Microsoft Edge로 열어 보세요. 사람 같은 목소리로 중계해요.', 7000);
  }
  if (window.CASTER) {
    showCasterBtn();
    $('#rcCaster').addEventListener('click', () => {
      SOUND.unlock();
      const on = CASTER.toggle();
      showCasterBtn();
      if (on && !CASTER.voiceInfo().supported) toast('이 브라우저에서는 해설 목소리가 나오지 않아요. 크롬이나 Safari로 열어 주세요.', 6000);
      else if (on && SOUND.isMuted()) toast('소리가 꺼져 있어서 자막만 나와요. 소리 켜기를 눌러 주세요.', 5000);
    });
  } else $('#rcCaster').classList.add('hidden');
  function casterTick(now) {
    if (!window.CASTER || !meta || meta.status !== 'racing' || huntMode()) return; // 사냥에는 아직 해설이 없어요
    voiceTip();
    const ap = approvedList();
    if (!ap.length) return;
    const clock = G.raceClock(meta, now);
    CASTER.update({
      key: room + ':' + meta.startAt, now, startAt: meta.startAt, left: clock.left, paused: clock.paused,
      secret: rankSecret(now), final: finalOn,
      players: G.ranking(ap, states).map(r => ({ uid: r.uid, nick: r.nick, rank: r.rank, pos: r.pos, done: !!r.finishedAt, fx: (states[r.uid] || {}).fx }))
    });
  }
  function leave3d() {
    if (r3) { r3.destroy(); r3 = null; }
    $('#circuit').classList.remove('is3d');
    $$('#lanes .racer').forEach(el => { el.style.transform = ''; el.style.zIndex = ''; el.style.visibility = ''; el.classList.remove('moving'); });
    Object.keys(shown3d).forEach(k => delete shown3d[k]);
  }
  function layout3d(circ, Wd, Ht, n, type) {
    if (!r3) {
      r3 = RACE3D.create(circ, { carsEl: $('#lanes') });
      const cam = CAMS[viewMode === 'live' ? director.cam : 'main'];
      r3.setShot(cam.shot === 'aerial' ? 'main' : cam.shot, { focus: cam.focus, zoom: cam.zoom != null ? cam.zoom : 1, front: viewMode === 'live' });
    }
    circ.classList.add('is3d');
    $$('#lanes .racer').forEach(el => { el.style.left = ''; el.style.top = ''; el.querySelector('.car-box').style.transform = ''; }); // 2D 자리·회전 지우기
    const g = r3.layout(Wd, Ht, n, { cells: C.finishCells, track: type });
    // 역사 장면 전광판: 길이 지나가지 않는 오른쪽 위
    const el = $('#bgScreen'), b = g.board;
    Object.assign(el.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
    el.classList.remove('hidden');
    if (bgIdx >= 0 && !el.innerHTML) el.innerHTML = A.sceneSVG(G.era(meta.era).id, bgIdx);
  }

  function layoutRace() {
    const circ = $('#circuit');
    if (!circ || currentView() !== '#vRace') return;
    const Wd = circ.clientWidth, Ht = circ.clientHeight;
    if (!Wd || !Ht) return;
    const n = Math.max(approvedList().length, 1), k = Math.min(n, 2); // 2줄로 달려서 탈것을 크게
    const type = trackType();
    circ.classList.toggle('is-run', heroMode());
    if (runv && runvMode !== meta.mode) { runv.destroy(); runv = null; }
    if (heroMode()) {
      if (r3) leave3d();
      if (!runv) runv = (huntMode() ? HUNTVIEW : RUNVIEW).create(circ);
      runvMode = meta.mode;
      geo = { name: huntMode() ? '몬스터 사냥' : '장애물 달리기' };
      return;
    }
    if (is3d()) {
      geo = TRACKS.build(type, Wd, Ht, { x: 0, y: 0, w: Wd, h: Ht }); // 코스 이름(geo.name)과 준비됐다는 표시로 써요
      geo.k = k;
      circ.dataset.track = type;
      layout3d(circ, Wd, Ht, n, type);
      return;
    }
    if (r3) leave3d();
    const rect = { x: 0, y: 0, w: Wd, h: Ht };
    geo = TRACKS.build(type, Wd, Ht, rect);
    geo.k = k;
    const laneW = geo.TW * 0.86 / k;
    const carH = Math.max(18, Math.min(laneW * 1.15, geo.TW * 0.56, 112));
    geo.carW = carH * 120 / 86;
    // 한 줄로 끝까지 가는 코스는 출발선 뒤에 출발 대기 줄을 만들 자리를 둡니다
    const groups = Math.ceil(n / k);
    geo.startS = geo.closed ? 0 : Math.min(geo.P * 0.15, (groups - 1) * geo.carW * 0.95 + geo.carW * 0.6);
    const svg = $('#circuitSvg');
    svg.setAttribute('viewBox', `0 0 ${Wd} ${Ht}`);
    svg.innerHTML = geo.svg(k, { bare: true });
    placeScreen(type === 'oval' ? geo : null);
    circ.dataset.track = type;
    circ.style.setProperty('--car-w', geo.carW + 'px');
    circ.style.setProperty('--tag-size', Math.max(12, Math.min(carH * 0.32, 22)) + 'px');
  }
  window.addEventListener('resize', () => { if (currentView() === '#vRace') layoutRace(); });

  // 차 위치: 목표 지점(칸)을 향해 부드럽게 따라가며 길 방향으로 회전
  const carShown = {};
  let carLoop = null;
  // 순위를 비밀로 하는 동안(쿨링 타임 뒤 남은 2분) 트랙의 차는 모두 결승선에 모여 있어요.
  // 줄 서는 순서는 들어온 순서라서 앞뒤 자리로 순위를 알 수 없어요
  function carTarget(i, uid) {
    const s = states[uid] || {};
    const pos = rankSecret(DB.now()) || s.finishedAt ? C.finishCells : Math.min(s.pos || 0, C.finishCells);
    const lane = i % geo.k, grp = Math.floor(i / geo.k);
    return { s: geo.sAt(pos / C.finishCells) - grp * geo.carW * 0.95, off: ((lane + 0.5) / geo.k - 0.5) * geo.TW * 0.86 };
  }
  // 3D: 칸 단위로 부드럽게 따라가고, 줄 세우기·카메라·그리기는 race3d.js가 해요
  const shown3d = {};
  let lastFrameAt = 0, rankNow = {};
  function moveCars3d(now) {
    const dt = lastFrameAt ? Math.min(0.1, (now - lastFrameAt) / 1000) : 0.016;
    lastFrameAt = now;
    const secret = rankSecret(DB.now());
    const cars = [];
    approvedList().forEach((p, i) => {
      const el = document.querySelector(`.racer[data-uid="${p.uid}"]`);
      if (!el) return;
      const s = states[p.uid] || {};
      const target = secret || s.finishedAt ? C.finishCells : Math.min(s.pos || 0, C.finishCells);
      const cur = shown3d[p.uid] == null || secret ? target : shown3d[p.uid] + (target - shown3d[p.uid]) * Math.min(1, dt * 5);
      shown3d[p.uid] = cur;
      const car = A.CARS[((p.car % A.CARS.length) + A.CARS.length) % A.CARS.length];
      cars.push({ el, c: cur, i, color: car.body, rank: secret ? 0 : rankNow[p.uid] || 0, moving: Math.abs(target - cur) > 0.05 });
    });
    r3.frame(cars, dt, { secret, jump: secret });
  }
  function moveCars(now) {
    if (!geo || currentView() !== '#vRace') { carLoop = null; lastFrameAt = 0; return; }
    if (runv) { runFrame(); carLoop = requestAnimationFrame(moveCars); return; }
    if (is3d() && r3) { moveCars3d(now || performance.now()); carLoop = requestAnimationFrame(moveCars); return; }
    const jump = rankSecret(DB.now()); // 결승선으로 모일 때는 달려가는 모습 없이 바로 옮겨요(가는 동안 앞뒤가 보이지 않게)
    approvedList().forEach((p, i) => {
      const el = document.querySelector(`.racer[data-uid="${p.uid}"]`);
      if (!el) return;
      const tg = carTarget(i, p.uid);
      const cur = carShown[p.uid] || (carShown[p.uid] = { s: tg.s, off: tg.off });
      cur.s += (tg.s - cur.s) * (jump ? 1 : 0.08);
      cur.off += (tg.off - cur.off) * 0.15;
      const pt = geo.at(cur.s, cur.off);
      el.style.left = pt.x.toFixed(1) + 'px';
      el.style.top = pt.y.toFixed(1) + 'px';
      const deg = pt.t * 180 / Math.PI;
      el.querySelector('.car-box').style.transform = `rotate(${deg.toFixed(1)}deg)` + (Math.cos(pt.t) < -0.01 ? ' scaleY(-1)' : '');
    });
    carLoop = requestAnimationFrame(moveCars);
  }
  // 장애물 달리기(runner.js)·몬스터 사냥(hunter.js): 칸·목숨·팀·효과를 넘겨 주면 그려요
  let runv = null, runvMode = '';
  function runFrame() {
    const now = DB.now();
    runv.frame(approvedList().map(p => {
      const s = states[p.uid] || {};
      return { uid: p.uid, nick: p.nick, hero: p.car || 0, team: p.team, pos: s.finishedAt ? C.finishCells : Math.min(s.pos || 0, C.finishCells), lives: s.lives, fx: s.fx, frozenUntil: s.frozenUntil, done: !!s.finishedAt };
    }), { now, secret: rankSecret(now), meta, states, boss: finalOn });
  }
  function startCarLoop() { if (!carLoop) carLoop = requestAnimationFrame(moveCars); }

  const FX_TEXT = {
    boost1: () => C.items.boost1.icon + ' +1',
    boost2: () => C.items.boost2.icon + ' +2',
    shield: () => C.items.shield.icon + ' 방패!',
    block: () => C.items.shield.icon + ' 막았다!',
    balloon: () => C.items.balloon.icon + ' 갇혔다!',
    lightning: () => C.items.lightning.icon + ' 맞았다!',
    turbo: () => C.items.turbo.icon + ' 질주!',
    star: () => C.items.star.icon + ' 무적!',
    caltrop: () => C.items.caltrop.icon + ' 펑크!',
    thunder: () => C.items.thunder.icon + ' 쾅!',
    fuel: () => C.items.fuel.icon,
    ink: () => C.items.ink.icon,
    yut: f => C.items.yut.icon + ' ' + (['', '도', '개', '걸', '윷', '모'][f.n] || '윷') + '!',
    ginseng: () => C.items.ginseng.icon + ' 인삼!',
    warp: () => C.items.warp.icon + ' 순간 이동!',
    mapae: () => C.items.mapae.icon + ' 마패!',
    smoke: () => C.items.smoke.icon + ' 연기!',
    combo: f => '🔥 ' + (f.n || 2) + '연속!',
    slay: () => '+' + C.hunt.hit, // 사냥에서는 소리만 나요(글자는 hunter.js가 그려요)
    finish: () => '🏁 완주!'
  };

  // 새 아이템은 비슷한 소리를 빌려 써요
  const FX_SOUND = { yut: 'boost2', warp: 'turbo', ginseng: 'shield', mapae: 'star', smoke: 'ink', combo: 'turbo', slay: 'boost1' };

  // 쿨링 타임: 큰 화면에 멈춤 안내와 핵심 개념 카드를 띄우고, 음악은 잠시 껐다가 끝나면 다시 틀어요
  let coolOn = false;
  function showCoolBoard(clock) {
    if (clock.paused !== coolOn) {
      coolOn = clock.paused;
      $('#coolBoard').classList.toggle('hidden', !coolOn);
      if (coolOn) {
        $('#cbCards').classList.toggle('many', questions.length > 9);
        $('#cbCards').innerHTML = G.conceptCards(questions).map((c, k) => `<li><b>${k + 1}</b><p>${esc(c.q)}</p><strong>${esc(c.a)}</strong></li>`).join('');
        $('#cbFoot').textContent = `쉬고 나면 남은 ${fmtTime(clock.left)}!${!C.finalSeconds ? '' : huntMode() ? ` 마지막 ${C.finalSeconds}초는 이무기 총공격이에요` : ` 마지막 ${C.finalSeconds}초는 ⚡ 역전 구간이에요`}`;
        SOUND.stopBgm();
        SOUND.play('star');
      } else {
        SOUND.play('go');
        SOUND.startBgm();
      }
    }
    if (coolOn) $('#cbCount').textContent = Math.ceil(clock.coolLeft / 1000);
  }

  function updateRace(initial) {
    if (!meta) return;
    const now = DB.now();
    const ap = approvedList();
    const ranked = G.ranking(ap, states);
    const rankOf = {};
    ranked.forEach(r => { rankOf[r.uid] = r.rank; });
    const secret = rankSecret(now);
    ap.forEach(p => {
      const racer = document.querySelector(`.racer[data-uid="${p.uid}"]`);
      if (!racer) return;
      const s = states[p.uid] || {};
      const fx = s.fx || {};
      const age = now - (fx.at || 0);
      racer.classList.toggle('trapped', now < (s.frozenUntil || 0) && (fx.type === 'balloon' || fx.type === 'lightning'));
      const spiked = now < (s.frozenUntil || 0) && (fx.type === 'caltrop' || fx.type === 'thunder');
      racer.classList.toggle('spiked', spiked);
      if (spiked) racer.querySelector('.fx-hit').textContent = C.items[fx.type].icon;
      racer.classList.toggle('turbo', now < (s.turboUntil || 0));
      racer.classList.toggle('guarded', now < (s.guardUntil || 0));
      racer.classList.toggle('smoking', now < (s.frozenUntil || 0) && fx.type === 'fuel');
      racer.classList.toggle('inked', now < (s.blindUntil || 0));
      racer.classList.toggle('shielded', !!s.shield);
      racer.classList.toggle('boosting', ['boost1', 'boost2', 'yut', 'warp'].includes(fx.type) && age < 900);
      racer.classList.toggle('struck', (fx.type === 'lightning' || fx.type === 'thunder') && age < 800);
      racer.classList.toggle('done', !!s.finishedAt && !secret); // 비밀인 동안은 골인 표시(🏁)도 숨겨요
      const r = rankOf[p.uid];
      // 이름표는 3D 화면에서 맨 위 층으로 옮겨 가니 data-uid로 찾아요
      const tag = document.querySelector(`.tag[data-uid="${p.uid}"]`);
      if (tag) {
        tag.classList.toggle('done', !!s.finishedAt && !secret);
        const badge = tag.querySelector('.rank-badge');
        badge.textContent = !secret && r <= 3 && (s.pos || s.finishedAt) ? r : '';
        badge.dataset.rank = r;
      }
      rankNow[p.uid] = !secret && r <= 3 && (s.pos || s.finishedAt) ? r : 0;
      if (fx.at && seenFx[p.uid] !== fx.at) {
        const fresh = seenFx[p.uid] !== undefined || !initial;
        seenFx[p.uid] = fx.at;
        if (fresh && age < 3000 && FX_TEXT[fx.type] && !(secret && fx.type === 'finish')) {
          const f = document.createElement('span');
          f.className = 'fx-float fx-' + fx.type;
          f.textContent = FX_TEXT[fx.type](fx);
          racer.appendChild(f);
          setTimeout(() => f.remove(), 1300);
          SOUND.play(FX_SOUND[fx.type] || fx.type);
        }
      }
    });
    const sig = secret ? 'secret' : ranked.slice(0, 10).map(r => r.uid + r.pos + (r.finishedAt ? 'f' : '')).join('|');
    if (sig === lastRankSig) return;
    lastRankSig = sig;
    $('#liveRank').classList.toggle('secret', secret);
    if (secret) { $('#liveRank').innerHTML = '<li class="lr-secret"><b>?</b><span>순위는 비밀!<br>시상대에서 공개해요</span></li>'; return; }
    $('#liveRank').innerHTML = ranked.slice(0, 10).map(r => `
      <li data-rank="${r.rank}"><span class="lr-rank">${r.rank}</span><span class="lr-car">${A.carSVG(r.car)}</span><span class="lr-nick">${esc(r.nick)}</span><span class="lr-pos">${r.finishedAt ? '🏁' : r.pos + '칸'}</span></li>`).join('');
  }

  // 끝나기 몇 초 전부터는 큰 화면에 순위를 숨겨요(시상대에서 3등, 2등, 1등 순으로 공개)
  function rankSecret(now) {
    return G.rankSecret(meta, now);
  }

  let lastCountShown = null, lastTickSec = null, finalOn = false, slainAt = 0, secretOn = false, lastSongName = null, trackToastFor = null;
  // 지금 화면에 맞는 음악이 나오게 늘 맞춰요: 대기실은 대기실 음악, 레이스는 레이스 음악, 카운트다운·쉬는 시간은 조용히.
  // 레이스 도중에 화면을 다시 열거나 다른 앱에 다녀와도 여기서 바로잡아요.
  function syncBgm(now) {
    if (meta.status === 'lobby') {
      if (Object.keys(players).length && SOUND.currentKind() !== 'lobby') SOUND.startBgm('lobby');
    } else if (meta.status === 'racing' && !finishing) {
      const quiet = now < meta.startAt || G.raceClock(meta, now).paused;
      if (quiet) { if (SOUND.currentKind()) SOUND.stopBgm(); }
      else if (SOUND.currentKind() !== 'race') SOUND.startBgm('race');
    }
  }
  function tick() {
    if (!meta || !room) return;
    const now = DB.now();
    syncBgm(now);
    const np = SOUND.nowPlaying();
    if (np && np !== lastSongName) { lastSongName = np; toast('♪ 지금 나오는 곡: ' + np, 2500); renderMusicPop(); }
    if (!np) lastSongName = null;
    if (meta.status === 'racing') {
      const cd = $('#countdown');
      if (now < meta.startAt) {
        const n = Math.ceil((meta.startAt - now) / 1000);
        if (n !== lastCountShown) { lastCountShown = n; cd.textContent = n; cd.className = 'countdown'; SOUND.play('count'); }
        $('#rcTimer').textContent = fmtTime(C.raceSeconds * 1000);
      } else {
        if (now - meta.startAt < 900) {
          if (lastCountShown !== 0) { lastCountShown = 0; cd.textContent = '출발!'; cd.classList.remove('hidden'); cd.classList.add('go'); SOUND.play('go'); SOUND.startBgm(); }
        } else if (!cd.classList.contains('hidden') && !cd.classList.contains('final-cd')) { // 큰 알림 글자(역전 구간·순위 비밀)는 제 시간만큼 둬요
          cd.classList.add('hidden');
          SOUND.startBgm();
        }
        const clock = G.raceClock(meta, now), left = clock.left;
        showCoolBoard(clock);
        $('#rcTimer').textContent = fmtTime(left);
        $('#rcTimer').classList.toggle('hurry', left < 30000);
        SOUND.setIntensity(left < 30000);
        const sec = Math.ceil(left / 1000);
        if (left > 0 && sec <= 10 && sec !== lastTickSec) { lastTickSec = sec; SOUND.play('tick'); }
        // 막판 역전 구간: 시작할 때 큰 글자로 알리고, 끝날 때까지 위쪽에 띠를 띄워요
        const fin = !!C.finalSeconds && left > 0 && left <= C.finalSeconds * 1000;
        if (fin !== finalOn) {
          finalOn = fin;
          $('#vRace').classList.toggle('final', fin);
          if (fin) {
            const cd = $('#countdown');
            cd.innerHTML = huntMode() ? '이무기 총공격!<small>청팀·백팀이 힘을 합쳐요</small>' : `⚡ 역전 구간!<small>남은 ${C.finalSeconds}초, 정답 하나에 2칸${C.hideRankSeconds === C.finalSeconds ? ' · 🤫 순위는 이제 비밀!' : ''}</small>`;
            cd.className = 'countdown final-cd';
            setTimeout(() => cd.classList.add('hidden'), 2200);
            SOUND.play('go');
          }
        }
        // 순위 숨기기가 시작될 때 크게 알려요
        const sec2 = rankSecret(now) && !clock.paused; // 쿨링 타임과 같은 때 시작하면 쉬는 시간이 끝난 뒤에 알려요
        if (sec2 !== secretOn) {
          secretOn = sec2;
          $('#vRace').classList.toggle('secret', sec2);
          if (sec2 && C.hideRankSeconds !== C.finalSeconds) { // 역전 구간과 같은 때 시작하면 그 알림에 함께 적어요
            const cd = $('#countdown');
            cd.innerHTML = `🤫 순위는 이제 비밀!<small>남은 ${fmtTime(C.hideRankSeconds * 1000)}, 시상대에서 공개해요</small>`;
            cd.className = 'countdown final-cd';
            setTimeout(() => cd.classList.add('hidden'), 2200);
            SOUND.play('count');
          }
        }
      }
      updateRace();
      updateBackdrop();
      directorTick(now);
      casterTick(now);
      const ap = approvedList();
      const allDone = ap.length > 0 && ap.every(p => states[p.uid] && states[p.uid].finishedAt);
      const slain = huntMode() && finalOn && !G.huntBoss(ap, states).left; // 이무기를 잡으면 바로 끝나요
      slainAt = slain ? slainAt || now : 0;
      if (now >= meta.endAt || (now > meta.startAt && allDone) || (slain && now - slainAt > 2600)) finishRace(); // 이무기가 쓰러지는 장면을 보고 끝나요
    }
  }

  async function finishRace() {
    if (finishing || !meta || meta.status !== 'racing') return;
    finishing = true;
    if (window.CASTER && !huntMode()) { const ap = approvedList(); CASTER.end(ap.length > 0 && ap.every(p => states[p.uid] && states[p.uid].finishedAt), rankSecret(DB.now())); }
    SOUND.stopBgm();
    SOUND.play('end');
    await DB.update(`rooms/${room}/meta`, { status: 'finished', endedAt: DB.now() });
    await saveRecord();
  }

  function studentStats(qs) {
    const out = {};
    approvedList().forEach(p => {
      if (!p.no) return;
      const st = (states[p.uid] && states[p.uid].q) || {};
      const key = 'n' + p.no;
      const prev = out[key] || qs.map(() => ({ c: 0, w: 0, t: 0 }));
      out[key] = qs.map((q, i) => {
        const s = st[i] || {};
        return { c: prev[i].c + (s.c || 0), w: prev[i].w + (s.w || 0), t: prev[i].t + (s.t || 0) };
      });
    });
    return out;
  }

  async function saveRecord() {
    const m = await DB.get(`rooms/${room}/meta`);
    if (!m || m.recordKey) return;
    const qs = questions || [];
    const stats = G.questionStats(qs, states);
    let c = 0, total = 0;
    stats.forEach(s => { c += s.c; total += s.total; });
    const rec = {
      at: DB.now(),
      title: m.title,
      era: m.era,
      setId: m.setId || '',
      players: approvedList().length,
      avgRate: total ? c / total : null,
      questions: qs.map((q, i) => ({ q: q.q, answerText: G.answerText(q), c: stats[i].c, w: stats[i].w, t: stats[i].t, total: stats[i].total, rate: stats[i].rate })),
      // 추수지도용: 출석번호별 문제마다 맞힘·틀림·시간 초과 횟수 (닉네임은 남기지 않음)
      students: studentStats(qs)
    };
    try {
      const key = await DB.push('records/' + m.classNo, rec);
      await DB.update(`rooms/${room}/meta`, { recordKey: key });
    } catch (e) { denied(e); }
  }

  $('#rcStop').addEventListener('click', () => {
    if (confirm('지금 게임을 끝내고 결과를 볼까요?')) finishRace();
  });
  function updateMuteBtn() { const t = SOUND.isMuted() ? '소리 켜기' : '소리 끄기'; $('#rcMute').textContent = t; $('#lbMute').textContent = t; }
  $('#rcMute').addEventListener('click', () => { SOUND.toggle(); updateMuteBtn(); renderMusicPop(); });
  $('#lbMute').addEventListener('click', () => { SOUND.toggle(); updateMuteBtn(); renderMusicPop(); });

  // ---------- 음악 목록 (선생님 화면 전용) ----------
  function musicKindNow() { return currentView() === '#vRace' ? 'race' : 'lobby'; }
  function renderMusicPop() {
    const pop = $('#musicPop');
    if (pop.classList.contains('hidden')) return;
    const now = musicKindNow();
    const sec = (kind, label) => `<section class="mp-sec"><h4><span>${label}</span><span class="mp-all"><button type="button" data-all="${kind}" data-v="all">전체 선택</button><button type="button" data-all="${kind}" data-v="new">새 노래만</button><button type="button" data-all="${kind}" data-v="none">전체 해제</button></span></h4><ul>${SOUND.playlist(kind).map((s, k) => `
      <li class="${s.playing ? 'playing' : ''}">
        <label><input type="checkbox" data-kind="${kind}" data-k="${k}" ${s.enabled ? 'checked' : ''}><span>${esc(s.name)}</span><small>${s.tag ? esc(s.tag) + ' · ' : ''}${s.bpm} BPM</small></label>
        ${kind === now ? `<button class="btn small" data-play="${k}" ${s.playing ? 'disabled' : ''}>${s.playing ? '나오는 중' : '틀기'}</button>` : ''}
      </li>`).join('')}</ul></section>`;
    $('#mpBody').innerHTML = sec(now, now === 'race' ? '레이스 음악' : '대기실 음악') + sec(now === 'race' ? 'lobby' : 'race', now === 'race' ? '대기실 음악' : '레이스 음악');
    $('#mpMuted').classList.toggle('hidden', !SOUND.isMuted());
    $('#mpNext').disabled = SOUND.currentKind() !== now;
    $$('#mpBody input[type=checkbox]').forEach(cb => cb.addEventListener('change', () => {
      SOUND.setSongEnabled(cb.dataset.kind, +cb.dataset.k, cb.checked);
      if (!SOUND.playlist(cb.dataset.kind).some(s => s.enabled)) toast('모든 곡을 끄면 전체 곡에서 무작위로 골라요.');
      else if (!cb.checked && SOUND.playlist(cb.dataset.kind)[+cb.dataset.k].playing) SOUND.nextSong(); // 나오는 곡을 끄면 바로 다음 곡으로
      renderMusicPop();
    }));
    // 한꺼번에 고르기: 전체 선택, 새 노래만(예전 곡은 끄기), 전체 해제
    $$('#mpBody [data-all]').forEach(b => b.addEventListener('click', () => {
      const kind = b.dataset.all, v = b.dataset.v, list = SOUND.playlist(kind);
      list.forEach((s, k) => SOUND.setSongEnabled(kind, k, v === 'all' || (v === 'new' && !s.old)));
      if (v === 'none') toast('하나도 고르지 않으면 전체 곡에서 무작위로 골라요. 들을 곡만 체크해 주세요.');
      else { const p = list.find(s => s.playing); if (p && v === 'new' && p.old) SOUND.nextSong(); }
      renderMusicPop();
    }));
    $$('#mpBody [data-play]').forEach(b => b.addEventListener('click', () => {
      SOUND.unlock();
      SOUND.playSong(now, +b.dataset.play);
      renderMusicPop();
    }));
  }
  function toggleMusicPop() {
    const pop = $('#musicPop');
    pop.classList.toggle('hidden');
    if (!pop.classList.contains('hidden') && $('#qrWrap').classList.contains('pinned')) $('#qrBtn').click(); // 휴대폰에서는 QR 창에 가려져서, 하나만 열어 둬요
    renderMusicPop();
  }
  $('#lbMusic').addEventListener('click', toggleMusicPop);
  // 재접속 QR: 마우스를 올리면 잠깐 보이고, 클릭하면 계속 띄워 둡니다
  $('#qrBtn').addEventListener('click', () => {
    const pinned = $('#qrWrap').classList.toggle('pinned');
    if (pinned) $('#musicPop').classList.add('hidden');
    $('#qrBtn').setAttribute('aria-expanded', String(pinned));
    $('#qrPinNote').textContent = pinned ? '다시 클릭하면 닫혀요' : '클릭하면 계속 띄워 둬요';
  });
  $('#rcMusic').addEventListener('click', toggleMusicPop);
  $('#mpClose').addEventListener('click', () => $('#musicPop').classList.add('hidden'));
  $('#mpNext').addEventListener('click', () => { SOUND.unlock(); SOUND.nextSong(); renderMusicPop(); });

  // 레이스 중 승인
  function renderPendingPop() {
    const n = pendingList().length;
    $('#rcPendCount').textContent = n;
    $('#rcPending').classList.toggle('hidden', !n);
    if (!n) $('#pendingPop').classList.add('hidden');
    renderPendingList($('#ppList'));
  }
  $('#rcPending').addEventListener('click', () => $('#pendingPop').classList.toggle('hidden'));
  $('#ppClose').addEventListener('click', () => $('#pendingPop').classList.add('hidden'));

  // ---------- 결과 ----------
  function showFinish() {
    coolOn = false;
    $('#coolBoard').classList.add('hidden');
    show('#vRace');
    const cd = $('#countdown');
    cd.className = 'countdown';
    cd.textContent = !huntMode() ? '경기 끝!' : G.huntBoss(approvedList(), states).left ? '사냥 끝!' : '이무기를 물리쳤어요!';
    cd.classList.remove('hidden');
    cd.classList.add('go');
    setTimeout(() => {
      cd.classList.add('hidden');
      if (meta && meta.status === 'finished') { renderResults(); show('#vResults'); }
    }, huntMode() ? 2600 : 1600);
  }

  // 시상대: 3등 → 2등 → 1등 순서로 한 명씩 올라와요(초). 1등이 올라오면 폭죽이 터지고 전체 순위가 나와요
  const REVEAL_AT = { 3: 0.6, 2: 3.2, 1: 6.4 };
  let revealTimers = [];
  function revealPodium(ranked) {
    revealTimers.forEach(clearTimeout);
    const call = $('#podiumCall');
    const at = (sec, fn) => revealTimers.push(setTimeout(fn, sec * 1000));
    const say = (text, sound) => { call.textContent = text; call.classList.remove('go'); void call.offsetWidth; call.classList.add('go'); SOUND.play(sound); };
    say(ranked[2] ? '3등은…' : ranked[1] ? '2등은…' : '1등은…', 'count');
    if (ranked[2]) at(REVEAL_AT[3] + 0.6, () => SOUND.play('finish'));
    if (ranked[1]) {
      at(REVEAL_AT[2] - 0.8, () => say('2등은…', 'count'));
      at(REVEAL_AT[2] + 0.6, () => SOUND.play('finish'));
    }
    at(REVEAL_AT[1] - 1.4, () => say('두구두구… 대망의 1등은?', 'tick'));
    at(REVEAL_AT[1] + 0.5, () => {
      say(ranked[0] ? `🏆 ${ranked[0].nick} 축하해요!` : '수고했어요!', 'end');
      if (currentView() === '#vResults') startFireworks();
    });
  }

  // 결과 화면 축하: 폭죽과 꽃가루 (약 8초)
  let fwRaf = null;
  function startFireworks() {
    if (fwRaf) cancelAnimationFrame(fwRaf);
    $$('.fireworks').forEach(c => c.remove());

    const cv = document.createElement('canvas');
    cv.className = 'fireworks';
    $('#vResults').appendChild(cv);
    const ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
    const Wd = innerWidth, Ht = innerHeight;
    cv.width = Wd * dpr; cv.height = Ht * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = ['#ff3b30', '#ffd84a', '#34c759', '#2997ff', '#af52de', '#ff9f0a', '#ffffff', '#ff6fb5'];
    const parts = [];
    const burst = () => {
      const x = Wd * (0.12 + Math.random() * 0.76), y = Ht * (0.1 + Math.random() * 0.32);
      const c = colors[Math.floor(Math.random() * colors.length)], c2 = colors[Math.floor(Math.random() * colors.length)];
      for (let i = 0; i < 70; i++) {
        const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 4.5;
        parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, c: i % 3 ? c : c2, r: 1.6 + Math.random() * 2, kind: 'spark' });
      }
      SOUND.play('firework');
    };
    for (let i = 0; i < 140; i++) {
      parts.push({ x: Math.random() * Wd, y: -Math.random() * Ht * 0.6, vx: (Math.random() - 0.5) * 1.2, vy: 1.2 + Math.random() * 1.8, life: 1, c: colors[i % colors.length], r: 4 + Math.random() * 4, kind: 'confetti', rot: Math.random() * 6 });
    }
    const t0 = performance.now();
    let lastBurst = -1000;
    const loop = now => {
      const t = now - t0;
      if (t < 6500 && t - lastBurst > 380) { burst(); if (Math.random() < 0.45) burst(); lastBurst = t; }
      ctx.clearRect(0, 0, Wd, Ht);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        if (p.kind === 'spark') { p.vy += 0.05; p.vx *= 0.985; p.vy *= 0.985; p.life -= 0.013; }
        else { p.vx += (Math.random() - 0.5) * 0.08; p.rot += 0.1; if (p.y > Ht) p.life = 0; else if (t > 7000) p.life -= 0.01; }
        p.x += p.vx; p.y += p.vy;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.fillStyle = p.c;
        if (p.kind === 'spark') { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); }
      }
      ctx.globalAlpha = 1;
      if ((t < 9000 || parts.length) && currentView() === '#vResults') fwRaf = requestAnimationFrame(loop);
      else { cv.remove(); fwRaf = null; }
    };
    fwRaf = requestAnimationFrame(loop);
  }

  // 시상대 왕관: 1등 금, 2등 은, 3등 동 (그림으로 그려서 색을 바꿔요)
  const CROWN = {
    1: { hi: '#fff3b0', mid: '#ffd23f', lo: '#d99a00', line: '#9a6a00' },
    2: { hi: '#ffffff', mid: '#d9dee6', lo: '#9aa4b2', line: '#6b7480' },
    3: { hi: '#ffd9b3', mid: '#e09656', lo: '#a85a24', line: '#6e3a14' }
  };
  function crownSVG(rank) {
    const c = CROWN[rank], id = 'crown' + rank;
    return `<svg viewBox="0 0 120 92" aria-hidden="true"><defs>
        <linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.hi}"/><stop offset=".45" stop-color="${c.mid}"/><stop offset="1" stop-color="${c.lo}"/></linearGradient>
      </defs>
      <path d="M12 70 L18 24 L40 50 L60 12 L80 50 L102 24 L108 70 Z" fill="url(#${id})" stroke="${c.line}" stroke-width="3" stroke-linejoin="round"/>
      <rect x="10" y="66" width="100" height="18" rx="6" fill="url(#${id})" stroke="${c.line}" stroke-width="3"/>
      ${[[18, 24], [60, 12], [102, 24]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="url(#${id})" stroke="${c.line}" stroke-width="3"/>`).join('')}
      <circle cx="60" cy="75" r="5.5" fill="#e2412e" stroke="${c.line}" stroke-width="2"/><circle cx="36" cy="75" r="4" fill="#2f7fd1" stroke="${c.line}" stroke-width="2"/><circle cx="84" cy="75" r="4" fill="#2f9e5b" stroke="${c.line}" stroke-width="2"/>
      <path d="M24 60 L28 36 M56 56 L60 30" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"/>
    </svg>`;
  }

  function renderResults() {
    $('#rsClass').textContent = meta.classNo + '반';
    const ranked = G.ranking(approvedList(), states);
    $('#rsHead').textContent = huntMode() ? '사냥 결과' : '레이스 결과';
    $('#huntResult').classList.toggle('hidden', !huntMode());
    if (huntMode()) {
      const sc = G.huntScore(approvedList(), states), boss = G.huntBoss(approvedList(), states);
      const kills = ranked.reduce((n, r) => n + ((states[r.uid] || {}).kills || 0), 0);
      $('#huntResult').innerHTML = `<p class="${sc.blue >= sc.white ? 'win' : ''} blue">청팀 <b>${sc.blue}</b></p><p class="mid">${sc.blue === sc.white ? '무승부!' : (sc.blue > sc.white ? '청팀' : '백팀') + ' 승리!'}<small>${boss.left ? `이무기 체력이 ${boss.left}만큼 남았어요` : '모두 함께 이무기를 물리쳤어요'} · 잡은 몬스터 ${kills}마리<br>가장 멀리 간 시대 ${G.HUNT_ERAS[Math.max(0, ...approvedList().map(p => (states[p.uid] || {}).era || 0))].name}</small></p><p class="${sc.white >= sc.blue ? 'win' : ''} white"><b>${sc.white}</b> 백팀</p>`;
    }
    const order = [1, 0, 2]; // 2위, 1위, 3위 순서로 놓기
    $('#podium').innerHTML = order.map(i => {
      const r = ranked[i];
      if (!r) return '<div class="podium-col empty"></div>';
      return `<div class="podium-col p${r.rank}" style="--d:${REVEAL_AT[r.rank]}s">
        ${r.rank <= 3 ? `<div class="podium-crown">${crownSVG(r.rank)}</div>` : ''}
        <div class="podium-car">${r.no ? `<b class="car-no">${r.no}번</b>` : ""}${A.carSVG(r.car)}</div>
        <div class="podium-nick${Array.from(r.nick).length > 6 ? ' long' : ''}">${esc(r.nick)}</div>
        <div class="podium-block"><span>${r.rank}</span><small>${['', '🥇', '🥈', '🥉'][r.rank]}</small></div>
      </div>`;
    }).join('');
    $('#allRank').innerHTML = ranked.map(r => `
      <li class="${r.rank <= 3 ? 'top' : ''}">
        <span class="ar-rank">${r.rank}위</span>
        <span class="ar-car">${r.no ? `<b class="car-no">${r.no}</b>` : ""}${A.carSVG(r.car)}</span>
        <span class="ar-nick">${esc(r.nick)}</span>
        <span class="ar-pos">${r.finishedAt ? '완주' : r.pos + (huntMode() ? '점' : '칸')}</span>
      </li>`).join('') || '<li>참여한 학생이 없어요.</li>';
    $('#resultsScroll').style.setProperty('--all', REVEAL_AT[1] + 1.6 + 's');
    $('#resultsScroll').scrollTop = 0;
    revealPodium(ranked);
  }
  $('#rsReview').addEventListener('click', () => { renderReview(); show('#vReview'); });

  // ---------- 다시 풀어 보기 ----------
  function renderReview() {
    const stats = G.questionStats(questions, states);
    const rated = stats.filter(s => s.rate != null);
    const worst = rated.length ? rated.reduce((a, b) => (b.rate < a.rate ? b : a)) : null;
    $('#reviewList').innerHTML = (questions || []).map((q, i) => {
      const st = stats[i];
      const body = q.type === 'sa'
        ? `<div class="rv-sa"><span class="rv-sa-hint">힌트 ${esc(G.choHint(q.answer))}</span><span class="rv-sa-answer">${esc(q.answer)}</span></div>`
        : q.type === 'ox'
        ? `<div class="rv-ox"><span class="ox o" data-correct="${q.answer === 'O'}">O</span><span class="ox x" data-correct="${q.answer === 'X'}">X</span></div>`
        : `<ol class="rv-choices">${q.choices.map((c, k) => `<li data-correct="${q.answer === k}"><b>${'①②③④'[k]}</b> ${esc(c)}</li>`).join('')}</ol>`;
      return `<article class="rv-card ${worst && worst.i === i ? 'worst' : ''}">
        <div class="rv-head"><span class="rv-no">${i + 1}번</span>${worst && worst.i === i ? '<span class="rv-flag">가장 많이 틀린 문제</span>' : ''}</div>
        <p class="rv-q">${esc(q.q)}</p>
        ${body}
        <div class="bar"><span style="width:${st.rate == null ? 0 : Math.round(st.rate * 100)}%"></span></div>
        <p class="bar-label">정답률 ${pct(st.rate)} (${st.total}번 풀어서 ${st.c}번 맞힘)</p>
        <button class="btn small yellow" data-reveal>정답 보기</button>
      </article>`;
    }).join('');
    $$('#reviewList [data-reveal]').forEach(b => b.addEventListener('click', () => {
      const card = b.closest('.rv-card');
      card.classList.toggle('show-answer');
      b.textContent = card.classList.contains('show-answer') ? '정답 가리기' : '정답 보기';
    }));
  }
  $('#rvBack').addEventListener('click', () => show('#vResults'));
  $('#rvEnd').addEventListener('click', () => {
    if (confirm('끝낼까요? 닉네임과 이번 판 화면은 지워지고, 반 기록(문제별 정답률)은 남아요.')) closeRoom();
  });

  // 브라우저는 화면을 눌러야 소리를 허락해요. 휴대폰은 손을 뗄 때(touchend)만 인정하고, 다른 앱에 다녀오면 다시 막혀서 누를 때마다 확인해요
  const wakeSound = () => { SOUND.unlock(); if (window.CASTER) CASTER.unlock(); };
  ['touchend', 'click', 'keydown'].forEach(t => document.addEventListener(t, wakeSound, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && room) SOUND.unlock(); });

  try {
    const note = sessionStorage.getItem('hkr-note');
    if (note) { sessionStorage.removeItem('hkr-note'); setTimeout(() => toast(note, 5000), 1500); }
  } catch (e) { /* 무시 */ }
  boot();
})();
