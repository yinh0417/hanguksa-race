/* 학생 휴대폰 화면: 입장, 닉네임과 차 고르기, 승인 기다리기, 문제 풀기, 아이템, 결과 */
(function () {
  const C = window.APP_CONFIG, G = window.GAME, A = window.ART;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const HIT_TYPES = ['balloon', 'lightning', 'caltrop', 'thunder', 'smoke']; // 친구가 던져서 맞는 아이템

  let room = null, uid = null, meta = null, questions = [], players = {}, states = {}, myP = null;
  let metaLoaded = false, playersLoaded = false, statesLoaded = false;
  let me = null, phase = 'idle', cur = null, order = [], lastIdx = -1, phaseUntil = 0;
  let loop = null, hitsOff = null, carChoice = null, noChoice = null, joinBuilt = false;
  const handled = new Set();

  // ---------- 도구 ----------
  function show(id) { $$('.screen').forEach(s => s.classList.toggle('hidden', '#' + s.id !== id)); }
  function toast(msg, ms) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), ms || 2200);
  }
  // retry: '다시 연결하기' 버튼을 눌렀을 때 할 일(없으면 버튼을 숨겨요)
  let msgRetryFn = null;
  function msg(title, text, retry) {
    $('#msgTitle').textContent = title;
    $('#msgText').textContent = text;
    msgRetryFn = retry || null;
    $('#msgRetry').classList.toggle('hidden', !retry);
    show('#sMsg');
  }
  $('#msgRetry').addEventListener('click', () => { if (msgRetryFn) msgRetryFn(); });
  // 와이파이가 약하면 대답 없이 멈춰 있을 수 있어서, 정해진 시간까지만 기다려요
  function timed(p, ms) { return Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]); }
  const pause = ms => new Promise(r => setTimeout(r, ms));
  function josa(word, withBatchim, without) {
    const c = word.charCodeAt(word.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return word + without;
    return word + ((c - 0xAC00) % 28 ? withBatchim : without);
  }
  function fmt(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function rememberLast(code) { try { localStorage.setItem('hkr-last-room', JSON.stringify({ code, at: Date.now() })); } catch (e) { /* 무시 */ } }
  function forgetLast() { try { localStorage.removeItem('hkr-last-room'); } catch (e) { /* 무시 */ } }
  function readLast() {
    try {
      const v = JSON.parse(localStorage.getItem('hkr-last-room'));
      if (v && Date.now() - v.at < 3 * 3600 * 1000) return v.code;
    } catch (e) { /* 무시 */ }
    return null;
  }
  function approved() {
    return Object.entries(players)
      .filter(([, p]) => p && p.status === 'approved')
      .map(([id, p]) => ({ uid: id, nick: p.nick, car: p.car || 0, team: p.team }));
  }
  function myRank() {
    const list = approved();
    const ranked = G.ranking(list, Object.assign({}, states, me ? { [uid]: me } : {}));
    const r = ranked.find(x => x.uid === uid);
    return { rank: r ? r.rank : list.length, n: list.length, ranked };
  }
  function blockedUntil() { return me ? Math.max(me.frozenUntil || 0, me.blindUntil || 0) : 0; }
  function save() {
    if (!me || !room) return;
    DB.set(`rooms/${room}/state/${uid}`, JSON.parse(JSON.stringify(me))).catch(e => console.warn(e));
  }

  // ---------- 입장 ----------
  // ---------- 연결 지키기 ----------
  // 휴대폰 화면이 꺼지거나 다른 앱에 다녀오면 연결이 끊긴 채 오래 머물러서:
  //  - 레이스 동안 화면이 꺼지지 않게 붙잡고(지원하는 휴대폰만)
  //  - 다시 돌아오면 연결을 새로 이어 붙이고
  //  - 끊긴 채 8초가 지나도 돌아오지 않으면 다시 이어 붙여요
  let online = true, lostAt = 0, hiddenAt = 0, wake = null;
  function keepAwake() {
    if (!navigator.wakeLock || wake || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(w => { wake = w; w.addEventListener('release', () => { wake = null; }); }).catch(() => { /* 지원하지 않으면 그냥 둬요 */ });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 3000) DB.reconnect();
    hiddenAt = 0;
    if (room) keepAwake();
  });
  setInterval(() => {
    if (!online && document.visibilityState === 'visible' && Date.now() - lostAt > 8000) { lostAt = Date.now(); DB.reconnect(); }
  }, 2000);

  async function init() {
    DB.onConnection(ok => {
      if (online && !ok) lostAt = Date.now();
      online = ok;
      $('#offline').classList.toggle('hidden', ok);
    });
    const fromUrl = (new URLSearchParams(location.search).get('room') || '').trim();
    // 홈 화면 앱은 예전 방 주소로 저장됐을 수 있어서, 주소보다 지금 열린 게임을 먼저 봐요
    const asApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (fromUrl && !asApp) { await enterRoom(fromUrl, false); watchLive().catch(() => {}); return; }
    findGame(fromUrl);
  }

  // ---------- 지금 열린 게임 찾기 ----------
  // 선생님이 게임을 열면 live 칸에 방 번호가 적혀요. 앱 아이콘·고정 링크·NFC로 들어온 학생은
  // 코드 없이 그 방으로 가고, 아직 안 열렸으면 기다렸다가 열리는 순간 저절로 들어가요.
  let waiting = false, liveFirst = null;
  function showFind(title, text) {
    $('#findCard').classList.toggle('hidden', !title);
    $('#findTitle').textContent = title || '';
    $('#findText').textContent = text || '';
    show('#sCode');
  }
  function showNotYet() {
    waiting = true;
    showFind('아직 게임이 열리지 않았어요', '선생님이 게임을 열면 저절로 들어가요. 이 화면을 켜 두세요.');
  }
  // 첫 소식을 돌려주고, 그 뒤로도 계속 지켜봐요
  function watchLive() {
    return liveFirst = liveFirst || new Promise((yes, no) => {
      DB.on('live', v => {
        const code = v && v.code ? String(v.code) : null;
        yes(code);
        if (!code) return;
        if (waiting) enterRoom(code, true);
        else if (phase === 'over' && room && code !== room) location.replace('play.html'); // 끝난 뒤 다음 게임이 열리면 이어서
      }, e => { liveFirst = null; no(e); });
    });
  }
  async function findGame(fromUrl) {
    let searching = true;
    showFind('지금 열린 게임을 찾고 있어요', '잠시만 기다려 주세요.');
    cancelFind = () => { searching = false; };
    let code = null, canWait = true;
    try {
      if (!(await timed(DB.authReady(), 8000))) await timed(DB.signInStudent(), 12000);
      code = await timed(watchLive(), 8000);
    } catch (e) { console.warn(e); canWait = /timeout/.test(e && e.message || ''); }
    if (!code) code = fromUrl || null;
    if (!code && readLast()) {
      const m = await timed(DB.get(`rooms/${readLast()}/meta`), 8000).catch(() => null);
      if (m && m.status !== 'finished') code = readLast(); else forgetLast();
    }
    if (!searching) return; // 찾는 동안 학생이 코드를 직접 넣었어요
    if (code) enterRoom(code, true);
    else if (canWait) showNotYet();
    else showFind(); // 자동 찾기를 쓸 수 없으면 예전처럼 코드만
  }
  let cancelFind = () => {};

  $('#codeForm').addEventListener('submit', e => {
    e.preventDefault();
    const code = $('#codeInput').value.replace(/\D/g, '');
    if (code.length !== 4) { $('#codeErr').textContent = '숫자 4자리를 넣어 주세요.'; return; }
    $('#codeErr').textContent = '';
    enterRoom(code, false);
  });

  // 연결이 느리면 저절로 두 번 더 해 보고, 그래도 안 되면 '다시 연결하기' 버튼을 보여 줘요
  let listening = false;
  async function enterRoom(code, quiet, tries) {
    tries = tries || 1;
    waiting = false;
    cancelFind();
    if (tries === 1) msg('게임에 연결하는 중…', '잠시만 기다려 주세요.');
    try {
      const u0 = await timed(DB.authReady(), 8000).catch(() => null);
      if (DB.mode === 'firebase' && u0 && !u0.isAnonymous) {
        msg('선생님 계정이 로그인된 브라우저예요', '학생 화면은 학생 휴대폰이나 다른 브라우저(시크릿 창)에서 열어 주세요.');
        return;
      }
      const user = await timed(DB.signInStudent(), 12000);
      uid = user.uid;
      // 방 정보와 문제를 한꺼번에 받아요
      const [m, qs] = await Promise.all([
        timed(DB.get(`rooms/${code}/meta`), 12000),
        timed(DB.get(`rooms/${code}/questions`), 12000)
      ]);
      if (!m) {
        forgetLast();
        showNotYet();
        if (!quiet) $('#codeErr').textContent = '이 코드로 열린 게임이 없어요. 큰 화면의 숫자 4자리를 다시 확인해 주세요.';
        return;
      }
      room = code;
      rememberLast(code);
      if (history.replaceState) history.replaceState(null, '', 'play.html?room=' + code);
      questions = qs || [];
      if (!listening) {
        listening = true;
        DB.on(`rooms/${code}/meta`, v => { meta = v; A.heroMode = runMode() || huntMode(); if (huntMode()) loadPrey(); metaLoaded = true; route(); });
        DB.on(`rooms/${code}/players`, v => { players = v || {}; myP = players[uid] || null; playersLoaded = true; route(); });
        DB.on(`rooms/${code}/state`, v => { states = v || {}; statesLoaded = true; route(); });
      }
      if (!loop) loop = setInterval(tick, 100);
      keepAwake();
      route(); // 다시 연결한 경우에는 새 소식을 기다리지 않고 바로 알맞은 화면으로
    } catch (e) {
      console.warn(e);
      const why = e && (e.code || e.message) || '';
      if (/admin-restricted|operation-not-allowed/.test(why)) { msg('들어가지 못했어요', '선생님께 알려 주세요: Firebase에서 익명 로그인이 꺼져 있어요.'); return; }
      if (tries < 3) {
        DB.reconnect();
        msg('연결이 느려요', `다시 연결하는 중이에요… (${tries + 1}/3)`);
        setTimeout(() => enterRoom(code, quiet, tries + 1), 1500);
        return;
      }
      msg('연결이 되지 않아요', '와이파이가 약한 것 같아요. 와이파이를 껐다 켜거나 데이터로 바꾼 뒤 아래 버튼을 눌러 주세요.', () => enterRoom(code, quiet));
    }
  }

  function route() {
    if (!room || !metaLoaded || !playersLoaded) return;
    if (!meta) {
      stopAll();
      forgetLast();
      msg('게임이 닫혔어요', '선생님이 게임을 닫았어요. 다음 게임에서 만나요!');
      return;
    }
    if (phase === 'over') return;
    if (myP && myP.status === 'kicked') {
      stopAll();
      forgetLast();
      msg('이번 게임에서 나가게 되었어요', '선생님이 이 게임에서 내보냈어요. 궁금한 점은 선생님께 말씀드려 주세요.');
      return;
    }
    if (!myP) { showJoin(); return; }
    if (myP.status === 'rejected') { try { localStorage.removeItem('hkr-me'); } catch (e) { /* 무시 */ } showJoin('선생님이 닉네임을 바꿔 달라고 했어요. 다른 닉네임으로 다시 입장해 주세요.'); return; }
    if (myP.status === 'pending') { showWait('pending'); return; }
    if (meta.status === 'lobby') { showWait('ready'); return; }
    if (meta.status === 'racing') {
      if (!statesLoaded) return;
      if (DB.now() < meta.startAt) { showWait('count'); return; }
      // 출발은 tick이 해요. 여기서 바로 하면, 다시 접속한 학생의 지난 기록(state)이 승인(players)보다 늦게 와서 0점부터 시작해요
      return;
    }
    if (meta.status === 'finished') endRace();
  }

  // 이 판에서 다른 친구가 이미 고른 출석번호
  function takenNumbers() {
    const s = new Set();
    Object.entries(players).forEach(([id, p]) => {
      if (id !== uid && p && p.no && (p.status === 'pending' || p.status === 'approved')) s.add(p.no);
    });
    return s;
  }
  // 이미 고른 친구가 있는 번호는 표시만 하고 막지 않아요.
  // (QR을 다른 앱으로 다시 찍으면 같은 학생이 새 사람으로 들어와, 막으면 자기 번호로 못 들어가요.
  //  겹친 번호는 선생님 화면에 '번호 겹침'으로 보여서 선생님이 정리해요.)
  function markTakenNumbers() {
    const taken = takenNumbers();
    $$('#noPick .no-opt').forEach(b => b.classList.toggle('taken', taken.has(+b.dataset.no)));
  }

  function showJoin(note) {
    if (!joinBuilt) {
      joinBuilt = true;
      // 닉네임 글자 수는 config.js의 maxNick 하나로 맞춰요
      $('#nickInput').maxLength = C.maxNick;
      $('#nickLabel').textContent = `닉네임 (${C.maxNick}글자까지)`;
      // 탈것이 많아서 종류별 탭을 눌러 한 종류씩 봐요
      const groups = A.GROUPS.filter(g => A.CARS.some(c => c.group === g));
      const tabs = (names, cur) => `<div class="car-tabs" role="tablist">${names.map((g, k) => `<button type="button" class="car-tab" role="tab" data-g="${k}" aria-selected="${k === cur}">${g}</button>`).join('')}</div>`;
      if (A.heroMode) { // 장애물 달리기: 역사 인물을 시대 탭으로 나눠 골라요. 처음엔 지금 단원 시대 탭
        $('#carLabel').textContent = '내 역사 인물 고르기';
        const eras = A.HERO_TABS, cur = Math.max(0, eras.findIndex(t => meta && (t.id === meta.era || t.also === meta.era)));
        $('#carPick').innerHTML = tabs(eras.map(e => e.name), cur) + eraHeroes().map(i => {
          const h = A.HEROES[i], g = eras.findIndex(e => e.id === h.e);
          return `<button type="button" class="car-opt hero-opt" role="radio" aria-checked="false" data-car="${i}" data-g="${g}" aria-label="${h.era} ${h.name}"${g !== cur ? ' hidden' : ''}>${A.carSVG(i)}<small>${h.era}</small><span>${h.name}</span></button>`;
        }).join('');
      } else
      $('#carPick').innerHTML = tabs(groups, 0) +
        A.CARS.map((c, i) => `<button type="button" class="car-opt" role="radio" aria-checked="false" data-car="${i}" data-g="${groups.indexOf(c.group)}" aria-label="${c.name}"${groups.indexOf(c.group) ? ' hidden' : ''}>${A.carSVG(i)}<span>${c.name}</span></button>`).join('');
      $$('#carPick .car-tab').forEach(t => t.addEventListener('click', () => {
        $$('#carPick .car-tab').forEach(x => x.setAttribute('aria-selected', String(x === t)));
        $$('#carPick .car-opt').forEach(o => { o.hidden = o.dataset.g !== t.dataset.g; });
        t.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      }));
      // 누르면 크게 보여 주고, '이걸로 할래요'를 눌러야 골라져요
      $$('#carPick .car-opt').forEach(b => b.addEventListener('click', () => openCarView(+b.dataset.car)));
      const max = C.studentsPerClass || 30;
      $('#noPick').innerHTML = Array.from({ length: max }, (_, i) => `<button type="button" class="no-opt" role="radio" aria-checked="false" data-no="${i + 1}">${i + 1}</button>`).join('');
      $$('#noPick .no-opt').forEach(b => b.addEventListener('click', () => {
        if (b.disabled) return;
        noChoice = +b.dataset.no;
        $$('#noPick .no-opt').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      }));
    }
    markTakenNumbers();
    if (!$('#sJoin').classList.contains('hidden') && !note) return; // 다른 친구 소식이 올 때마다 화면을 되돌리지 않아요
    fillLastMe();
    showQuick(!note && noChoice != null && !!$('#nickInput').value);
    const noteEl = $('#joinNote');
    noteEl.textContent = note || '';
    noteEl.classList.toggle('hidden', !note);
    if ($('#sJoin').classList.contains('hidden')) {
      if (note && myP) $('#nickInput').value = '';
      show('#sJoin');
    }
  }

  // ---------- 지난번 이름·번호·탈것 ----------
  // 탈것(레이스)과 역사 인물(달리기)은 따로 기억해요: 한쪽 번호가 다른 쪽에선 엉뚱한 그림이라서요
  function rememberMe(p) {
    try {
      let m = JSON.parse(localStorage.getItem('hkr-me'));
      if (!m || typeof m !== 'object') m = {};
      localStorage.setItem('hkr-me', JSON.stringify(Object.assign(m, { nick: p.nick, no: p.no, [A.heroMode ? 'hero' : 'car']: p.car })));
    } catch (e) { /* 무시 */ }
  }
  function fillLastMe() {
    let m = null;
    try { m = JSON.parse(localStorage.getItem('hkr-me')); } catch (e) { /* 무시 */ }
    if (!m || noChoice != null || carChoice != null || $('#nickInput').value) return;
    const noBtn = $(`#noPick .no-opt[data-no="${+m.no}"]`);
    if (!noBtn || G.bannedWordIn(m.nick || '')) return;
    $('#nickInput').value = Array.from(String(m.nick || '')).slice(0, C.maxNick).join('');
    noBtn.click();
    // 지난번 고른 것이 없으면(처음 하는 모드) 이름·번호만 채우고 탈것은 창에서 골라요
    const car = A.heroMode ? m.hero : m.car;
    if (Number.isInteger(car) && (A.heroMode ? A.HEROES[car] : A.CARS[car])) { viewCar = car; $('#cvPick').click(); }
    setQuick();
  }
  function setQuick() {
    const has = carChoice != null, what = A.heroMode ? '인물' : '탈것';
    $('#quickCar').innerHTML = has ? A.carSVG(carChoice) : '';
    $('#quickNick').textContent = $('#nickInput').value;
    $('#quickNo').textContent = `${noChoice}번` + (has ? ` · ${carInfo(carChoice).name}` : '');
    $('#quickPick').textContent = has ? `다른 ${what} 고르기` : `${what} 고르기`;
    $('#cpTitle').textContent = $('#quickPick').textContent;
  }
  // 고르기 목록(#carPick)을 창 안으로 옮겼다가 닫으면 제자리로 돌려놓아요
  function openCarPop() {
    $('#cpSlot').append($('#carPick'));
    $('#carPop').classList.remove('hidden');
    const on = $('#carPick .car-opt[aria-checked="true"]');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function closeCarPop() {
    if ($('#carPop').classList.contains('hidden')) return;
    $('#carLabel').after($('#carPick'));
    $('#carPop').classList.add('hidden');
  }
  $('#quickPick').addEventListener('click', openCarPop);
  $('#cpClose').addEventListener('click', closeCarPop);
  $('#carPop').addEventListener('click', e => { if (e.target === $('#carPop')) closeCarPop(); });
  function showQuick(on) {
    $('#quickJoin').classList.toggle('hidden', !on);
    $('#joinForm').classList.toggle('hidden', on);
    $('#quickGo').disabled = false;
    $('#quickGo').textContent = '입장하기';
    $('#quickEdit').textContent = A.heroMode ? '이름·번호·인물 바꾸기' : '이름·번호·탈것 바꾸기';
  }
  $('#quickEdit').addEventListener('click', () => showQuick(false));
  $('#quickGo').addEventListener('click', () => {
    if (carChoice == null) { openCarPop(); return; }
    $('#quickGo').disabled = true;
    $('#quickGo').textContent = '들어가는 중…';
    $('#joinForm').dispatchEvent(new Event('submit', { cancelable: true }));
  });

  // ---------- 탈것 크게 보기 ----------
  let viewCar = null;
  // 탈것(레이스) 또는 역사 인물(달리기)의 이름과 묶음
  function eraHeroes() {
    const KINGDOMS = ['고구려', '백제', '신라', '통일 신라', '발해'];
    // 탭 차례로, 탭 안에서는 나라(고구려·백제·신라·통일 신라·발해) 차례, 그다음 태어난 해 차례. e가 없는 인물은 빠져요
    const at = i => A.HERO_TABS.findIndex(t => t.id === A.HEROES[i].e), land = i => KINGDOMS.indexOf(A.HEROES[i].era);
    return A.HEROES.map((h, i) => i).filter(i => at(i) >= 0).sort((a, b) => at(a) - at(b) || land(a) - land(b) || A.HEROES[a].b - A.HEROES[b].b);
  }
  const carInfo = i => A.heroMode ? { group: A.hero(i).era, name: A.hero(i).name } : A.CARS[i];
  const runMode = () => !!meta && meta.mode === 'run';
  const huntMode = () => !!meta && meta.mode === 'hunt'; // 몬스터 사냥
  function openCarView(i) {
    viewCar = i;
    const c = carInfo(i);
    $('#cvGroup').textContent = c.group;
    $('#cvName').textContent = c.name;
    $('#cvCar').innerHTML = A.carSVG(i);
    $('#cvPick').textContent = carChoice === i ? '골랐어요 ✓' : '이걸로 할래요';
    $('#carView').classList.remove('hidden');
    $('#cvPick').focus({ preventScroll: true });
  }
  function closeCarView() { $('#carView').classList.add('hidden'); viewCar = null; }
  // 같은 종류 안에서 앞뒤로 넘겨 봐요
  function stepCarView(d) {
    const same = A.heroMode ? eraHeroes().filter(i => A.HEROES[i].e === A.HEROES[viewCar].e) :A.CARS.map((c, i) => i).filter(i => A.CARS[i].group === A.CARS[viewCar].group);
    openCarView(same[(same.indexOf(viewCar) + d + same.length) % same.length]);
  }
  $('#cvPrev').addEventListener('click', () => stepCarView(-1));
  $('#cvNext').addEventListener('click', () => stepCarView(1));
  $('#cvBack').addEventListener('click', closeCarView);
  $('#cvPick').addEventListener('click', () => {
    carChoice = viewCar;
    $$('#carPick .car-opt').forEach(x => x.setAttribute('aria-checked', String(+x.dataset.car === carChoice)));
    // 다른 종류에서 넘겨 고른 경우에도 그 종류 탭을 보여 줘요
    const pick = $(`#carPick .car-opt[data-car="${carChoice}"]`);
    if (pick && pick.hidden) $(`#carPick .car-tab[data-g="${pick.dataset.g}"]`).click();
    closeCarView();
    if (!$('#carPop').classList.contains('hidden')) { closeCarPop(); setQuick(); }
  });
  $('#carView').addEventListener('click', e => { if (e.target === $('#carView')) closeCarView(); });
  document.addEventListener('keydown', e => {
    if (viewCar == null) { if (e.key === 'Escape') closeCarPop(); return; }
    if (e.key === 'Escape') closeCarView();
    if (e.key === 'ArrowLeft') stepCarView(-1);
    if (e.key === 'ArrowRight') stepCarView(1);
  });

  // 닉네임 금칙어: 입력하는 동안 바로 알려 주고 입장 버튼을 막습니다
  const BANNED_MSG = '사용할 수 없는 말이 들어 있어요. 친구가 기분 나쁘지 않은 닉네임으로 바꿔 주세요.';
  $('#nickInput').addEventListener('input', () => {
    const bad = G.bannedWordIn($('#nickInput').value);
    $('#joinErr').textContent = bad ? BANNED_MSG : '';
    $('#nickInput').classList.toggle('bad', !!bad);
    $('#joinForm button[type=submit]').disabled = !!bad;
  });

  // 입장이 안 되는 까닭을 크게 보여 주고, 고쳐야 할 칸으로 화면을 옮겨 줘요
  function joinError(text, target) {
    showQuick(false);
    const err = $('#joinErr');
    err.textContent = text;
    err.classList.remove('shake');
    void err.offsetWidth;
    err.classList.add('shake');
    (target || err).scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (target) { target.classList.remove('need'); void target.offsetWidth; target.classList.add('need'); }
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(120);
  }
  let joining = false;
  $('#joinForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (joining) return;
    const nick = $('#nickInput').value.trim();
    if (!nick) { joinError('닉네임을 적어 주세요.', $('#nickInput')); return; }
    if (Array.from(nick).length > C.maxNick) { joinError(`닉네임은 ${C.maxNick}글자까지 쓸 수 있어요.`, $('#nickInput')); return; }
    if (G.bannedWordIn(nick)) { joinError(BANNED_MSG, $('#nickInput')); return; }
    if (noChoice == null) { joinError('내 출석번호를 골라 주세요.', $('#noPick')); return; }
    if (carChoice == null) { joinError('탈것을 하나 골라 주세요.', $('#carPick')); return; }
    $('#joinErr').textContent = '';
    const btn = $('#joinForm button[type=submit]');
    joining = true;
    btn.disabled = true;
    btn.textContent = '들어가는 중…';
    keepAwake();
    const entry = { nick, no: noChoice, car: carChoice, status: 'pending', joinedAt: DB.now() };
    // 와이파이가 약하면 저장이 끝나지 않고 멈춰 있을 수 있어서 10초까지만 기다려요
    const save = () => timed(DB.set(`rooms/${room}/players/${uid}`, entry), 10000);
    const denied = ex => /permission/i.test(ex && (ex.code || ex.message) || '');
    let done = false, lastErr = null;
    // 느려서 실패하면 연결을 새로 이어 붙이고 저절로 두 번 더 해 봐요(같은 자리에 다시 쓰니 두 번 들어가지 않아요)
    for (let k = 1; k <= 3 && !done; k++) {
      if (k > 1) { btn.textContent = `연결이 느려서 다시 시도하는 중… (${k}/3)`; DB.reconnect(); await pause(1200); }
      try {
        // 휴대폰이 잠깐 잠겼다 깨면 로그인이 바뀌거나 만료될 수 있어서, 지금 로그인으로 다시 맞춰요
        uid = (await timed(DB.signInStudent(), 10000)).uid;
        try { await save(); }
        catch (ex) {
          if (!denied(ex)) throw ex;
          await timed(DB.refreshAuth(), 8000);
          try { await save(); }
          catch (ex2) {
            // 그래도 거절되면 로그인이 망가진 것이라, 새 접속 번호로 다시 로그인해서 한 번 더 해 봐요
            if (!denied(ex2)) throw ex2;
            await timed(DB.signOut(), 5000);
            uid = (await timed(DB.signInStudent(), 10000)).uid;
            await save();
          }
        }
        done = true;
      } catch (ex) {
        console.warn(ex);
        lastErr = ex;
        if (!/timeout|network|disconnect/i.test(ex && (ex.code || ex.message) || '')) break;
      }
    }
    if (done) {
      // 저장은 됐는데 목록 소식이 늦게 오면 멈춘 것처럼 보여서, 내 자리를 바로 반영해 기다리기 화면으로 넘어가요
      players[uid] = entry;
      myP = entry;
      rememberMe(entry);
      route();
    } else {
      const why = lastErr && (lastErr.code || lastErr.message) || '';
      joinError(why === 'timeout'
        ? '인터넷 연결이 약해서 들어가지 못했어요. 와이파이를 껐다 켜거나 데이터로 바꾼 뒤 다시 눌러 주세요.'
        : `입장하지 못했어요. 다시 눌러 주세요. 계속 안 되면 선생님께 알려 주세요. (${why || '알 수 없는 오류'})`);
    }
    joining = false;
    btn.disabled = !!G.bannedWordIn($('#nickInput').value);
    btn.textContent = '입장하기';
  });

  function showWait(kind) {
    $('#waitCar').innerHTML = A.carSVG(myP.car || 0);
    $('#waitNick').textContent = myP.nick;
    const t = {
      pending: ['선생님 승인을 기다리고 있어요', '큰 화면에 내 차가 나타나면 승인된 거예요.'],
      ready: ['승인됐어요!', huntMode() ? '휴대폰을 옆으로 돌리면 넓은 화면으로 사냥할 수 있어요. 안 돌아가면 화면 회전 잠금을 풀어 주세요.' : '큰 화면을 보며 출발 신호를 기다려요.'],
      count: ['곧 출발해요!', huntMode() ? '선사 시대부터 걸어서 탐험해요. 몬스터를 만나 문제를 맞히면 다음 시대로 가는 문이 열려요.' : runMode() ? '정답이면 장애물을 뛰어넘고, 틀리면 목숨(♥)이 줄어요.' : '정답을 맞히면 앞으로 가고, 아이템을 받아요.']
    }[kind];
    $('#waitTitle').textContent = t[0];
    $('#waitText').textContent = t[1];
    $('#waitCount').classList.toggle('hidden', kind !== 'count');
    show('#sWait');
  }

  // ---------- 레이스 ----------
  function startRace() {
    const saved = states[uid] || {};
    me = Object.assign({ pos: 0, correct: 0, wrong: 0, timeouts: 0, shield: false, hold: null, finishedAt: null, movedAt: null, frozenUntil: 0, blindUntil: 0 }, runMode() ? { lives: 3 } : {}, saved);
    const q = {};
    if (saved.q) Object.keys(saved.q).forEach(k => { if (saved.q[k]) q[k] = saved.q[k]; });
    me.q = q;
    if (huntMode() && !me.xy) me.xy = EXPLORE.startAt();
    if (!questions.length) { msg('문제가 없어요', '선생님께 문제 세트를 확인해 달라고 말해 주세요.'); return; }
    show('#sRace');
    $('#sRace').classList.toggle('hunt', huntMode());
    buildMini();
    listenHits();
    renderItem();
    if (!states[uid]) save();
    if (me.finishedAt) { finished(); return; }
    const open = me.openQ;
    if (open != null && questions[open]) nextQuestion(open); else goNext();
  }
  // 다음 문제로. 사냥에서는 싸우던 몬스터가 없으면 지도로 돌아가요(이무기 총공격 때는 바로 문제)
  function goNext() {
    if (huntMode() && !me.mon && !inFinal(DB.now())) openMap(); else nextQuestion();
  }

  // 가장 적게 나온 문제부터 냅니다. 나온 횟수(s)를 내 기록에 저장하므로
  // 휴대폰이 다시 연결되거나 새로고침되어도 5문제가 골고루 나옵니다.
  // 아직 덜 맞힌 문제부터 냅니다(맞힌 횟수가 적은 것 → 그중 나온 횟수가 적은 것).
  // 그래서 모든 문제를 한 번씩 맞혀야 같은 문제가 다시 나오고, 시간이 지나 넘어간 문제도 나중에 다시 나와요.
  function pickQuestion() {
    const n = questions.length;
    const score = k => { const s = me.q[k] || {}; return (s.c || 0) * 1000 + (s.s || 0); };
    const last = me.lastQ == null ? -1 : me.lastQ;
    const ks = [...Array(n).keys()].filter(k => n === 1 || k !== last);
    const min = Math.min(...ks.map(score));
    const cand = ks.filter(k => score(k) === min);
    return cand[Math.floor(Math.random() * cand.length)];
  }

  function nextQuestion(resume) {
    // 다시 연결된 경우, 화면에 떠 있던(아직 답하지 않은) 문제를 그대로 이어서 냅니다
    const i = resume != null ? resume : pickQuestion();
    lastIdx = i;
    // 새 문제면 틀린 기록(지운 선지, 틀린 횟수)을 비워요. 다시 연결돼서 이어 풀 때는 그대로 둬요.
    if (resume == null) { const st = stat(i); st.s = (st.s || 0) + 1; me.tried = []; me.miss = 0; me.peek = false; }
    me.lastQ = i;
    me.openQ = i;
    save();
    const q = questions[i];
    const limit = G.timeLimit(q);
    const start = Math.max(DB.now(), blockedUntil());
    cur = { i, q, limit, deadline: start + limit, order: q.type === 'mc' ? G.shuffle([0, 1, 2, 3]) : null };
    phase = 'question';
    renderQuestion();
  }

  function renderQuestion() {
    const q = cur.q;
    const tried = me.tried || [], miss = me.miss || 0;
    $('#qType').textContent = (huntMode() && stat(cur.i).w && !stat(cur.i).c ? '되살아난 문제 · ' : '') + (q.type === 'ox' ? 'O/X 문제' : q.type === 'sa' ? '단답형 문제 · 직접 써요' : '4지선다 문제') + (miss ? ' · 다시 도전!' : '');
    $('#qText').textContent = q.q;
    // 그림: O/X·단답형은 문제 카드 오른쪽, 4지선다는 선지마다
    const qPic = q.type === 'mc' ? '' : window.PICS.forQuestion(q);
    $('#qPic').innerHTML = qPic;
    $('#qCard').classList.toggle('has-pic', !!qPic);
    const choicePics = q.type === 'mc' ? window.PICS.forChoices(q.choices) : [];
    const box = $('#answers');
    box.className = 'answers ' + (q.type === 'ox' ? 'is-ox' : q.type === 'sa' ? 'is-sa' : 'is-mc');
    if (q.type === 'sa') {
      const len = String(q.answer).replace(/\s/g, '').length;
      box.innerHTML = `<form class="sa-form" autocomplete="off">
        ${miss >= 2 ? `<p class="sa-hint reveal">정답은 <b>${escapeHtml(q.answer)}</b> <span>그대로 써 봐요</span></p>`
          : me.peek ? `<p class="sa-hint">${C.items.mapae.icon} 힌트 <b>${escapeHtml(String(q.answer).charAt(0) + G.choHint(String(q.answer).slice(1)))}</b> <span>${len}글자</span></p>`
          : C.saHint !== false ? `<p class="sa-hint">힌트 <b>${escapeHtml(G.choHint(q.answer))}</b> <span>${len}글자</span></p>` : ''}
        <input class="sa-input" type="text" maxlength="30" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="정답을 써요" aria-label="정답 입력">
        <button class="ans sa-submit" type="submit">제출</button>
      </form>`;
      const input = box.querySelector('.sa-input');
      typeOnly(input);
      box.querySelector('.sa-form').addEventListener('submit', e => {
        e.preventDefault();
        if (!input.value.trim()) { input.focus(); return; }
        answer(input.value, input);
      });
      setTimeout(() => input.focus(), 50);
      updateStatus(true);
      return;
    }
    if (q.type === 'ox') {
      const off = v => (tried.includes(v) ? ' tried" disabled aria-disabled="true' : '');
      box.innerHTML = `<button class="ans ox-o${off('O')}" data-v="O" aria-label="O, 맞다">O</button><button class="ans ox-x${off('X')}" data-v="X" aria-label="X, 틀리다">X</button>`;
    } else {
      // 틀린 선지는 흐리게 지워 두고 남은 것 중에서 다시 골라요
      box.innerHTML = cur.order.map((k, pos) => `<button class="ans mc mc${pos}${tried.includes(k) ? ' tried" disabled aria-disabled="true' : ''}" data-v="${k}"><b>${pos + 1}</b><span>${escapeHtml(q.choices[k])}</span><i class="ch-pic" aria-hidden="true">${choicePics[k]}</i></button>`).join('');
    }
    box.querySelectorAll('.ans').forEach(b => b.addEventListener('click', () => answer(b.dataset.v, b)));
    updateStatus(true);
  }
  // 단답형은 직접 쳐서 낱말을 익히도록 붙여넣기·끌어다 놓기를 막아요.
  // 키보드의 클립보드 추천처럼 여러 글자가 한꺼번에 들어오는 것도 되돌려요(한글 조합 입력은 그대로).
  function typeOnly(input) {
    let prev = input.value;
    const block = e => { e.preventDefault(); toast('단답형은 직접 입력해 주세요. 붙여넣기는 할 수 없어요.'); };
    input.addEventListener('paste', block);
    input.addEventListener('drop', block);
    input.addEventListener('beforeinput', e => { if (/^insertFrom(Paste|Drop|Yank)/.test(e.inputType || '')) block(e); });
    input.addEventListener('input', e => {
      if (!e.isComposing && e.inputType === 'insertText' && input.value.length - prev.length >= 4) {
        input.value = prev;
        toast('단답형은 직접 입력해 주세요. 붙여넣기는 할 수 없어요.');
        return;
      }
      prev = input.value;
    });
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  function stat(i) { return me.q[i] || (me.q[i] = { c: 0, w: 0, t: 0 }); }

  // 막판 역전 구간: 끝나기 finalSeconds초 전부터
  function inFinal(now) {
    if (!C.finalSeconds || !meta || !meta.endAt) return false;
    const left = G.raceClock(meta, now).left;
    return left > 0 && left <= C.finalSeconds * 1000;
  }
  // 쿨링 타임 중인지
  function paused(now) { return !!(meta && meta.startAt && G.raceClock(meta, now).paused); }
  // 선두 맞바람: 시간이 흐른 만큼의 칸 + leadCells까지만 갈 수 있어요(1등이 너무 일찍 골인해 기다리지 않게, 쉬는 시간은 빼고 셈)
  function paceCap(now) {
    if (!C.leadCells || !meta || !meta.startAt || !meta.endAt) return C.finishCells;
    const clock = G.raceClock(meta, now);
    const f = Math.max(0, Math.min(1, clock.elapsed / clock.total));
    return Math.floor(C.finishCells * f) + C.leadCells;
  }
  // 실제로 간 칸 수를 돌려줘요. free = 맞바람을 받지 않아요(아이템·부스터)
  function move(n, now, free) {
    if (me.finishedAt) return 0;
    const before = me.pos || 0;
    const want = Math.min(C.finishCells, before + n);
    me.pos = free ? want : Math.min(want, Math.max(before, paceCap(now)));
    if (me.pos < want) me.windAt = now;
    if (me.pos > before) me.movedAt = now;
    if (me.pos >= C.finishCells) { me.finishedAt = now; me.fx = { type: 'finish', at: now }; }
    return me.pos - before;
  }
  // 아이템으로 받은 n칸은 맞바람과 상관없이 바로 가요. 화면에 보여 줄 말을 돌려줘요
  function gain(n, now) {
    return `앞으로 ${move(n, now, true)}칸 더 가요`;
  }

  // 아이템을 쓰면 1초 동안 화면 가득 큰 글자와 내 탈것이 달려 나가는 장면을 보여 줘요
  // 장면이 떠 있는 동안과 닫힌 뒤 잠깐(FX_GRACE)은 답 버튼을 누른 것으로 치지 않아요(가려진 채 잘못 눌러 오답 벌칙을 받지 않게)
  const FX_SHOW = 1100, FX_GRACE = 400;
  let fxTimer = null, fxBusyUntil = 0;
  // opt.kind 'block': 방패·부적이 친구 공격을 막아 내는 장면(opt.incoming: 날아온 아이템 아이콘)
  function itemFx(type, sub, opt) {
    opt = opt || {};
    const it = C.items[type] || {};
    const kind = opt.kind || (type === 'shield' ? 'shield' : ['star', 'ginseng', 'mapae'].includes(type) ? 'star' : ['boost1', 'boost2', 'turbo', 'yut', 'warp'].includes(type) ? 'boost' : 'throw');
    const pop = $('#fxPop');
    pop.className = `fx-pop ${kind} fx-${type}`;
    $('#fxTitle').textContent = opt.title || `${it.icon || ''} ${it.name || ''} ${kind === 'throw' ? '발사!' : '사용!'}`;
    $('#fxSub').textContent = sub || it.desc || '';
    $('#fxCar').innerHTML = A.carSVG((myP && myP.car) || 0) + (kind === 'shield' || kind === 'block' ? '<i class="dome"></i>' : '');
    $('#fxProj').innerHTML = projHTML(kind, type, opt.incoming);
    $('#fxLines').innerHTML = kind === 'boost' ? Array.from({ length: 9 }, (_, i) => `<i style="top:${8 + i * 10}%;width:${30 + (i * 37) % 45}%;animation-delay:${(i * 0.07).toFixed(2)}s"></i>`).join('') : '';
    void pop.offsetWidth; // 애니메이션을 처음부터 다시
    pop.classList.add('go');
    clearTimeout(fxTimer);
    fxTimer = setTimeout(() => pop.classList.add('hidden'), FX_SHOW);
    fxBusyUntil = Date.now() + FX_SHOW + FX_GRACE;
    buzz(kind === 'throw' ? [40, 30, 40] : 60);
  }
  // 휴대폰 진동(화면을 한 번이라도 누른 뒤에만 브라우저가 허락해요)
  function buzz(p) { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(p); }

  // 아이템마다 날아가는 모습: 신기전(불꼬리 로켓 3발과 폭발), 물풍선(포물선을 그리며 날아가 터짐),
  // 마름쇠(뒤로 흩뿌림), 비격진천뢰(큰 충격파), 막기(날아온 아이템이 방패에 튕겨 나감)
  function projHTML(kind, type, incoming) {
    if (kind === 'block') return `<span class="incoming">${incoming || ''}</span>`;
    if (kind !== 'throw') return '';
    const icon = (C.items[type] || {}).icon || '';
    if (type === 'lightning') return [0, 1, 2].map(i => `<span class="rk" style="--i:${i}">${icon}</span>`).join('') + '<i class="boom"></i>';
    if (type === 'balloon') return '<span class="wb"></span>' + Array.from({ length: 8 }, (_, i) => `<b class="drop" style="--a:${i * 45}deg"></b>`).join('') + '<i class="splash"></i>';
    if (type === 'caltrop') return Array.from({ length: 5 }, (_, i) => `<span class="sp" style="--x:${-34 - i * 18}px;--y:${18 + (i % 2) * 16}px;--r:${i * 80 + 40}deg;--d:${(i * 0.06).toFixed(2)}s">${icon}</span>`).join('');
    if (type === 'thunder') return '<i class="shock"></i><i class="shock s2"></i><span class="bang">' + icon + '</span>';
    if (type === 'smoke') return Array.from({ length: 6 }, (_, i) => `<span class="puff" style="--i:${i}">${icon}</span>`).join('');
    return `<span class="wb"></span>`;
  }

  let lastGain = ''; // 방금 아이템으로 간 칸을 알려 주는 말(아이템 장면 아래 글씨)
  function applyItem(item, now) {
    const it = C.items[item];
    me.fx = { type: item, at: now };
    if (item === 'boost1' || item === 'boost2') { lastGain = gain(item === 'boost1' ? 1 : 2, now); return `${it.icon} ${it.name}! ${lastGain}`; }
    if (item === 'shield') { me.shield = true; return `${it.icon} ${josa(it.name, '을', '를')} 얻었어요`; }
    if (item === 'ginseng') { me.ginseng = true; return `${it.icon} ${josa(it.name, '을', '를')} 먹었어요. 다음 오답 벌칙이 없어요`; }
    if (item === 'yut') {
      const [name, n] = G.rollYut();
      lastGain = `${josa(name, '이', '가')} 나왔어요! ${gain(n, now)}`;
      me.fx = { type: item, at: now, n };
      return `${it.icon} ${lastGain}`;
    }
    me.hold = item;
    me.holdAt = now;
    return `${it.icon} ${josa(it.name, '을', '를')} 얻었어요. 아래 버튼을 눌러요!`;
  }

  // 부스터로 n칸을 1초에 1칸씩 저절로 달려요(천리마 부스터, 연속 정답 보너스)
  function startRun(n, now) {
    me.turboLeft = (me.turboLeft || 0) + n;
    if (!(me.turboNext > now)) me.turboNext = now + 250;
    me.turboUntil = Math.max(me.turboUntil || 0, now) + n * 1000;
  }

  function answer(v, btn) {
    if (phase !== 'question' || !cur) return;
    const now = DB.now();
    if (now < blockedUntil() || paused(now) || Date.now() < fxBusyUntil) return;
    const q = cur.q;
    const ok = q.type === 'ox' ? v === q.answer : q.type === 'sa' ? G.checkShort(q, v) : Number(v) === q.answer;
    if (q.type === 'sa') btn.readOnly = true;
    const st = stat(cur.i);
    if (huntMode()) { if (ok) huntRight(btn, st, now); else { st.w++; me.wrong++; huntWrong('아쉬워요!', now); } return; }
    if (ok) {
      st.c++;
      me.openQ = null;
      me.correct++;
      // 한 번에 맞힌 문제가 이어지면 연속 정답 보너스(2연속 +2칸, 3연속부터 +3칸)
      const first = !(me.miss > 0);
      me.streak = first ? (me.streak || 0) + 1 : 0;
      const bonus = first ? G.comboBonus(me.streak) : 0;
      // 달리기: 5문제 연속 정답마다 목숨 하나 회복(최대 3개)
      const heal = runMode() && me.streak > 0 && me.streak % 5 === 0 && me.lives < 3;
      if (heal) me.lives++;
      const r = myRank();
      const step = inFinal(now) ? 2 : 1; // 역전 구간에서는 정답 하나에 2칸
      const went = move(step, now);
      let sub = went ? `앞으로 ${went}칸${step > 1 ? ' (역전 구간)' : ''}` : '🌬️ 선두 맞바람! 친구들이 따라올 때까지 제자리예요';
      // 선두 맞바람에 걸리면 연속 정답 부스터는 쉬어요(연속 기록은 이어져요). 아이템은 맞바람과 상관없이 바로 가요
      const atCap = !me.finishedAt && (me.pos || 0) >= paceCap(now);
      let windy = atCap;
      if (!me.finishedAt) {
        const got = G.rollGoodItem(r.rank, r.n, { holding: !!me.hold, hasShield: !!me.shield, hasGinseng: !!me.ginseng });
        sub = applyItem(got, now);
        if (['boost1', 'boost2', 'yut'].includes(got)) windy = false; // 아이템으로 앞으로 갔으니 맞바람 알림은 띄우지 않아요
        else if (windy && !went) sub = '친구들이 따라올 때까지 제자리예요 · ' + sub;
        if (bonus && !atCap) {
          startRun(bonus, now);
          me.fx = { type: 'combo', at: now, n: me.streak };
          itemFx('turbo', `부스터로 ${bonus}칸 더 달려요`, { kind: 'boost', title: `🔥 ${me.streak}연속 정답!` });
        }
        // 바로 효과가 나는 아이템은 쓰는 장면을 보여 줘요(연속 정답 장면이 먼저)
        else if (got === 'boost1' || got === 'boost2') itemFx(got, lastGain);
        else if (got === 'shield') itemFx(got, '친구의 공격을 1번 막아요');
        else if (got === 'ginseng') itemFx(got, '다음 오답 벌칙을 1번 막아요');
        else if (got === 'yut') itemFx(got, lastGain, { title: `${C.items.yut.icon} 윷 던지기!` });
      }
      save();
      btn.classList.add('right');
      flash('good', heal ? `정답! ❤️ 목숨 회복 ${RUNVIEW.hearts(me.lives)}` : windy ? '정답! 🌬️ 선두 맞바람' : bonus ? `정답! 🔥 ${me.streak}연속` : '정답!', sub);
      renderItem();
      phase = 'feedback';
      phaseUntil = now + 900;
    } else {
      // 틀리면 다음 문제로 넘어가지 않고, 맞힐 때까지 같은 문제를 다시 풀어요(정답은 알려 주지 않아요)
      st.w++;
      me.wrong++;
      me.miss = (me.miss || 0) + 1;
      if (q.type !== 'sa') me.tried = (me.tried || []).concat(q.type === 'mc' ? Number(v) : v);
      me.openQ = cur.i;
      me.streak = 0;
      cur.retry = true;
      const guard = now < (me.guardUntil || 0);
      if (guard || me.ginseng) {
        // 도깨비 부적·인삼: 벌칙 없이 바로 다시 풀어요
        if (!guard) me.ginseng = false;
        save();
        btn.classList.add('wrong');
        renderMarks();
        flash('good', guard ? `${C.items.star.icon} 부적이 벌칙을 막았어요` : `${C.items.ginseng.icon} 인삼 덕분에 벌칙이 없어요`, '다시 풀어 봐요');
        phase = 'penalty';
        phaseUntil = now + 1200;
        cur.deadline += 1200;
        updateStatus(true);
        return;
      }
      if (runMode()) {
        // 달리기: 장애물에 쾅! 목숨 하나가 줄고 잠깐 비틀거려요. 목숨이 다 떨어지면 쓰러졌다가 목숨 1개로 다시 일어나요
        me.lives = (me.lives == null ? 3 : me.lives) - 1;
        const down = me.lives <= 0;
        if (down) me.lives = 1;
        const wait = (down ? C.runDownSeconds || 8 : C.penaltySeconds) * 1000;
        cur.deadline += wait;
        me.frozenUntil = Math.max(me.frozenUntil || 0, now + wait);
        me.fx = { type: down ? 'down' : 'crash', at: now };
        save();
        btn.classList.add('wrong');
        phase = 'penalty';
        phaseUntil = now + wait;
        updateStatus(true);
        return;
      }
      const bad = G.rollBadItem();
      const until = now + C.penaltySeconds * 1000;
      cur.deadline += C.penaltySeconds * 1000; // 벌칙 시간은 문제 푸는 시간에서 빼지 않아요
      if (bad === 'fuel') me.frozenUntil = Math.max(me.frozenUntil || 0, until);
      else me.blindUntil = Math.max(me.blindUntil || 0, until);
      me.fx = { type: bad, at: now };
      save();
      btn.classList.add('wrong');
      phase = 'penalty';
      phaseUntil = until;
    }
    updateStatus(true);
  }

  function timeout(now) {
    stat(cur.i).t++;
    me.openQ = null;
    me.timeouts++;
    if (huntMode()) { huntWrong('시간이 지났어요', now); return; }
    me.streak = 0;
    save();
    flash('time', '시간이 지났어요', '이 문제는 나중에 다시 나와요');
    phase = 'feedback';
    phaseUntil = now + 700;
  }

  // ---------- 몬스터 사냥 ----------
  const PREY = { dokkaebi: '잊힘 도깨비불', eoduksini: '어둑시니', gumiho: '구미호', hyeonmu: '현무', geumdwaeji: '금돼지', bulgae: '불개', dalgyal: '달걀귀신', yagwanggwi: '야광귀', bulgasari: '불가사리', duoksini: '두억시니', gangcheori: '강철이', imugi: '이무기' };
  const TEAM = { blue: '청팀', white: '백팀' };
  const monId = () => (me.mon && me.mon.id) || (me.mon && me.mon.k === 'big' ? 'eoduksini' : 'dokkaebi');
  let preyLoaded = false;
  function loadPrey() { // 기다리는 동안 첫 시대의 그림을 미리 받아 둬요
    if (preyLoaded) return;
    preyLoaded = true;
    const e = G.HUNT_ERAS[0];
    G.HUNT_ERAS.forEach(x => { new Image().src = `img/weapons/${x.w}.webp`; });
    [`maps/${e.map}`, `monsters/${e.small}`, `monsters/${e.big}`, 'monsters/imugi'].forEach(f => { new Image().src = `img/${f}.webp`; });
  }
  const preyImg = id => `<img src="img/monsters/${id}.webp" alt="">`;
  // 탐험: 시대 지도를 걸어 다니다 몬스터와 마주치면 문제가 나와요(explore.js)
  let world = null;
  function openMap() {
    cur = null;
    phase = 'map';
    if (!world) world = EXPLORE.create($('#sRace'), {
      hero: (myP && myP.car) || 0,
      onMeet(k, id) {
        if (phase !== 'map' || paused(DB.now())) return;
        if (!inFinal(DB.now())) me.mon = { k, hp: k === 'big' ? C.hunt.bigHp : 1, id };
        closeMap();
        fxBusyUntil = Date.now() + 400; // 걷던 손가락이 바로 뜬 보기를 누르지 않게
        nextQuestion();
      },
      onGate(xy) {
        if (!G.huntTravel(me)) return;
        me.xy = xy;
        me.fx = { type: 'travel', at: DB.now() };
        save();
        updateStatus(true);
      },
      onMove(xy) { me.xy = xy; DB.set(`rooms/${room}/state/${uid}/xy`, xy).catch(e => console.warn(e)); }
    });
    $('#sRace').classList.add('on-map');
    world.open(me);
    updateStatus(true);
  }
  function closeMap() { if (world) world.close(); $('#sRace').classList.remove('on-map'); }
  function huntRight(btn, st, now) {
    const q = cur.q, boss = inFinal(now);
    st.c++;
    const before = G.huntLevel(me).lv;
    me.correct++;
    me.openQ = null;
    const name = PREY[monId()], r = G.huntHit(me, true, boss), up = G.huntLevel(me).lv > before;
    me.movedAt = now;
    me.fx = { type: r.kill ? 'slay' : 'hunt', at: now, k: r.k, pts: r.pts, sp: r.special };
    save();
    btn.classList.add('right');
    // 맞힌 용어가 그대로 필살기 이름이 돼요(긴 문장이면 '정답!')
    const word = q.type === 'ox' ? '' : String(q.type === 'sa' ? q.answer : q.choices[q.answer]);
    const sp = r.special ? '필살기! ' : '', say = () => flash('good', word && word.length <= 12 ? word + '!' : '정답!',
      sp + (boss ? '이무기에게 명중!' : r.kill ? (r.k === 'big' ? `우두머리 ${josa(name, '을', '를')} 이겼어요 +${r.pts}점` : `${josa(name, '을', '를')} 잡았어요 +${r.pts}점`) : `명중! +${r.pts}점, ${me.mon.hp}번 더 맞혀요`));
    const wait = r.special ? CUTIN : 0;
    phase = 'feedback';
    phaseUntil = now + 1100 + (r.special ? wait + 400 : 0) + (up ? 900 : 0);
    updateStatus(true);
    if (r.special) { cutin(); setTimeout(say, wait); } else say();
    strike(r.kill, r.special, wait);
    if (up) levelUp(wait + 850);
  }
  // 몬스터가 떨어지듯 나타나 숨 쉬듯 움직여요
  function appear() {
    const m = $('#haMon');
    if (m.dataset.k === 'big') { // 우두머리 등장 알림
      const e = haFx('div', 'ha-up ha-chief', `<b>${PREY[monId()]} 등장!</b><span>${G.huntEra(me).name} 우두머리</span>`);
      e.animate([{ opacity: 0, transform: 'scale(1.6)' }, { opacity: 1, transform: 'none', offset: .15 }, { opacity: 1, transform: 'none', offset: .8 }, { opacity: 0, transform: 'none' }], { duration: 1500, easing: 'ease-out', fill: 'both' }).onfinish = () => e.remove();
      buzz(80);
    }
    m.animate([{ transform: 'translateY(-60%) scale(1.4)', opacity: 0 }, { transform: 'none', opacity: 1, offset: .7 }, { transform: 'scale(1.06, .94)', offset: .85 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
    m.firstChild.animate([{ transform: 'none' }, { transform: 'scale(1.03, 1.05)' }], { duration: 1400, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
  }
  // 공격: 몬스터 앞까지 달려가 베고 돌아와요. 1.1초(정답 알림이 떠 있는 동안) 안에 끝나요
  const SLASH = '<svg viewBox="0 0 330 190"><path d="M5 178Q170 150 325 8Q205 176 5 178Z"/><path d="M40 60Q180 84 300 180Q160 124 40 60Z"/></svg>';
  function strike(kill, special, wait) {
    const mon = $('#haMon'), hero = $('#haHero'), arena = $('#mini');
    if (!mon || !hero) return;
    const a = hero.getBoundingClientRect(), b = mon.getBoundingClientRect(), o = arena.getBoundingClientRect();
    const dx = Math.max(0, b.left - a.right + a.width * .3), w = G.huntEra(me).w, hit = special ? HUNTFX.HIT - 40 : 290;
    if (special) HUNTFX.fire(arena, w, { x: a.left - o.left + a.width * .75, y: a.top - o.top + a.height * .5 }, { x: b.left - o.left + b.width / 2, y: b.top - o.top + b.height / 2 }, { delay: wait, size: a.height * .62 });
    if (special && w !== 'dagger') hero.animate([{ transform: 'none' }, { transform: 'translateX(-10%) rotate(-5deg)', offset: .3 }, { transform: 'translateX(9%) rotate(4deg)', offset: .5 }, { transform: 'none' }], { duration: 800, delay: wait, easing: 'ease-in-out' });
    else hero.animate([{ transform: 'none' }, { transform: 'translateX(-12%) scale(.97)', offset: .12 }, { transform: `translate(${dx}px, -8%) scale(1.06)`, offset: .32 }, { transform: `translate(${dx}px, -8%) scale(1.06)`, offset: .55 }, { transform: 'none' }], { duration: 850, delay: wait, easing: 'ease-in-out' });
    (!special ? [0] : w === 'dagger' ? [0, 1, 2] : []).forEach(i => { // 동검 필살기는 세 번 베요
      const cut = haFx('i', 'ha-cut' + (kill || special ? ' kill' : ''), SLASH);
      cut.style.cssText = `left:${b.left - o.left - b.width * .15}px;top:${b.top - o.top}px;width:${b.width * 1.3}px;height:${b.height}px;rotate:${[0, 64, -38][i]}deg`;
      cut.animate([{ opacity: 1, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, clipPath: 'inset(0 0 0 0)', offset: .4 }, { opacity: 0, clipPath: 'inset(0 0 0 70%)' }], { duration: 420, delay: wait + 260 + i * 110, easing: 'ease-out', fill: 'both' }).onfinish = () => cut.remove();
    });
    mon.animate(kill ? [{ transform: 'none', opacity: 1, filter: 'brightness(1)' }, { transform: 'translateX(8%) scale(1.08)', opacity: 1, filter: 'brightness(2.4)', offset: .25 }, { transform: 'translateY(-16%) scale(1.14)', opacity: 0, filter: 'brightness(2.4)' }]
      : [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'translateX(9%) skewX(-5deg)', filter: 'brightness(2.4)' }, { transform: 'translateX(-5%)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: kill ? 800 : 400, delay: wait + hit, easing: 'ease-out', fill: kill ? 'forwards' : 'none' }).onfinish = e => { if (kill) setTimeout(() => e.target.cancel(), 200); };
    arena.animate([{ transform: 'none' }, { transform: 'translate(6px, -4px)' }, { transform: 'translate(-6px, 4px)' }, { transform: 'none' }], { duration: 260, delay: wait + hit + 10, iterations: special ? 2 : 1 });
  }
  // 사냥 장면 위에 잠깐 얹는 효과 하나
  function haFx(tag, cls, html) {
    const e = document.createElement(tag);
    e.className = cls;
    e.innerHTML = html || '';
    $('#mini').appendChild(e);
    return e;
  }
  // 필살기: 내 인물이 크게 지나가는 띠를 보여 준 뒤에 베요
  const CUTIN = 650;
  function cutin() {
    const e = haFx('div', 'ha-cutin', `<img src="${$('#haHero').src}" alt=""><b><img src="img/weapons/${G.huntEra(me).w}.webp" alt=""><span><small>필살기!</small>${G.huntEra(me).skill}</span></b>`), t = { duration: CUTIN + 100, fill: 'both' };
    e.animate([{ clipPath: 'inset(50% 0)' }, { clipPath: 'inset(0)', offset: .2 }, { clipPath: 'inset(0)', offset: .8 }, { clipPath: 'inset(50% 0)' }], t).onfinish = () => e.remove();
    e.firstChild.animate([{ transform: 'translateX(-60%)' }, { transform: 'none', offset: .3 }, { transform: 'translateX(8%)' }], t);
    e.lastChild.animate([{ transform: 'translateX(60%)', opacity: 0 }, { transform: 'none', opacity: 1, offset: .35 }, { transform: 'translateX(-4%)', opacity: 1 }], t);
    buzz([30, 40, 90]);
  }
  // 레벨 업: 빛기둥이 솟고 새 레벨과 칭호가 떠올라요
  function levelUp(delay) {
    const L = G.huntLevel(me), beam = haFx('i', 'ha-beam'), e = haFx('div', 'ha-up', `<b>레벨 업!</b><span>Lv.${L.lv} ${L.title}</span>`), t = { duration: 1150, delay, fill: 'both', easing: 'ease-out' };
    beam.animate([{ opacity: 0, transform: 'scaleY(0)' }, { opacity: 1, transform: 'none', offset: .25 }, { opacity: 0, transform: 'scaleX(.3)' }], t).onfinish = () => beam.remove();
    e.animate([{ opacity: 0, transform: 'translateY(40%) scale(.7)' }, { opacity: 1, transform: 'none', offset: .25 }, { opacity: 1, transform: 'none', offset: .8 }, { opacity: 0, transform: 'translateY(-30%)' }], t).onfinish = () => e.remove();
  }
  // 반격: 몬스터가 달려들어 내 인물을 치고, 이무기가 아니면 달아나요. 점수는 줄지 않아요
  const COUNTER = 600; // 이만큼 보여 준 뒤 정답을 띄워요
  function counter(boss) {
    const hero = $('#haHero'), mon = $('#haMon'), hurt = haFx('i', 'ha-hurt');
    const a = hero.getBoundingClientRect(), b = mon.getBoundingClientRect(), dx = Math.min(0, a.right - b.left - a.width * .3);
    mon.animate([{ transform: 'none' }, { transform: 'translateX(8%) scale(1.04)', offset: .1 }, { transform: `translate(${dx}px, -6%) scale(1.15)`, offset: .26 }, { transform: `translate(${dx}px, -6%) scale(1.15)`, offset: .36 }, { transform: 'none', opacity: 1, offset: .62 }, boss ? { transform: 'none' } : { transform: 'translate(120%, -10%) scale(.7)', opacity: 0 }], { duration: 1300 }).onfinish = () => { if (!boss && arenaKey !== 'imugi') { arenaKey = ''; mon.innerHTML = ''; } };
    hero.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(-22%) rotate(-12deg)', opacity: .35 }, { transform: 'translateX(-22%) rotate(-12deg)', opacity: 1 }, { transform: 'translateX(-10%) rotate(-5deg)', opacity: .35 }, { transform: 'none', opacity: 1 }], { duration: 620, delay: 340, easing: 'ease-out' });
    hurt.animate([{ opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: 0 }], { duration: 700, delay: 320, fill: 'both' }).onfinish = () => hurt.remove();
    $('#mini').animate([{ transform: 'none' }, { transform: 'translate(-9px, 5px)' }, { transform: 'translate(8px, -5px)' }, { transform: 'none' }], { duration: 280, delay: 340 });
    buzz([0, 340, 120]);
  }
  // 틀리면 정답을 잠깐 보여 주고 다음 문제로 넘어가요. 이 문제는 나중에 되살아나요(pickQuestion이 덜 맞힌 문제부터 내요)
  function huntWrong(title, now) {
    const boss = inFinal(now), who = boss ? '이무기' : PREY[monId()];
    G.huntHit(me, false, boss);
    me.openQ = null;
    save();
    const box = $('#answers');
    box.className = 'answers is-key';
    box.innerHTML = `<div class="key-card" role="status"><small>${escapeHtml(title)} 정답은</small><b>${escapeHtml(G.conceptCards([cur.q])[0].a)}</b><span>${josa(who, '이', '가')} 반격하고 ${boss ? '버텨요' : '달아났어요'}. 이 문제는 나중에 되살아나요</span></div>`;
    box.firstChild.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 200, delay: COUNTER, fill: 'backwards', easing: 'ease-out' });
    phase = 'feedback';
    phaseUntil = now + COUNTER + C.hunt.answerSeconds * 1000;
    updateStatus(true);
    counter(boss);
  }
  // 사냥 장면: 내 인물과 지금 몬스터, 체력. 세로에서는 위쪽 작은 창, 가로에서는 화면 가득(play.css)
  function buildArena() {
    const h = A.hero((myP && myP.car) || 0);
    $('#mini').setAttribute('aria-label', '내 인물이 몬스터와 싸우는 모습');
    $('#mini').innerHTML = `<div class="ha-ember" aria-hidden="true">${'<i></i>'.repeat(8)}</div><div id="haMon"></div><img id="haHero" src="img/heroes/${h.id}.png" alt=""><div id="haMe"><b></b><i><u></u></i></div><div id="haHp"><b></b><i><u></u></i></div>`;
  }
  let arenaKey = '';
  const specialCharge = () => (me.streak || 0) % C.hunt.specialEvery; // 필살기까지 쌓인 연속 정답
  function renderHunt() {
    const now = DB.now(), boss = inFinal(now), list = approved(), all = Object.assign({}, states, { [uid]: me });
    const k = boss ? 'boss' : me.mon ? me.mon.k : '', id = boss ? 'imugi' : k ? monId() : '';
    // 방금 잡은 몬스터는 사라지는 장면이 끝난 뒤에 지워요
    if (phase !== 'feedback' || boss) {
      if (arenaKey !== id) { arenaKey = id; $('#haMon').innerHTML = id ? preyImg(id) : ''; $('#haMon').dataset.k = k; if (id) appear(); }
    }
    const b = boss ? G.huntBoss(list, all) : { max: k === 'big' ? C.hunt.bigHp : 1, left: k ? me.mon.hp : 0 };
    $('#haHp').classList.toggle('hidden', !k);
    if (k) { $('#haHp b').textContent = (k === 'big' ? '우두머리 ' : '') + PREY[id] + (boss ? ' (반 전체)' : ''); $('#haHp u').style.width = b.left / b.max * 100 + '%'; }
    // 레벨과 칭호. 칭호가 오르면 인물의 빛깔이 바뀌고, 필살기가 준비되면 금빛이 돼요
    const L = G.huntLevel(me);
    $('#haMe b').textContent = `Lv.${L.lv} ${L.title}`;
    $('#haMe u').style.width = L.fill * 100 + '%';
    $('#mini').dataset.tier = L.tier;
    $('#mini').classList.toggle('ready', phase === 'question' && specialCharge() === C.hunt.specialEvery - 1);
    renderMarks();
    const sc = G.huntScore(list, all);
    $('#stScene').textContent = boss ? '이무기 총공격! 청팀·백팀이 힘을 합쳐요' : `청팀 ${sc.blue} : ${sc.white} 백팀`;
    $('#stRank').textContent = me.pos || 0;
    $('#rankBox > span').textContent = '점';
    $('#stN').textContent = TEAM[myP.team] || '';
    $('#rankBox').dataset.team = myP.team || '';
    const e = G.huntEra(me);
    showScene(e.scene[1], e.scene[0]);
    // 같은 시대를 걷는 친구들
    if (phase === 'map') world.friends(list.filter(p => p.uid !== uid && (states[p.uid] || {}).xy && (states[p.uid].era || 0) === (me.era || 0)).map(p => ({ uid: p.uid, nick: p.nick, lv: G.huntLevel(states[p.uid]).lv, hero: p.car, team: p.team, xy: states[p.uid].xy })));
  }

  function listenHits() {
    if (hitsOff) return;
    hitsOff = DB.on(`rooms/${room}/hits/${uid}`, hits => {
      if (!hits || !me) return;
      Object.keys(hits).forEach(k => {
        if (handled.has(k)) return;
        handled.add(k);
        const h = hits[k] || {};
        DB.remove(`rooms/${room}/hits/${uid}/${k}`);
        if (me.finishedAt || phase === 'over') return;
        const now = DB.now();
        const type = HIT_TYPES.includes(h.type) ? h.type : 'balloon';
        const it = C.items[type] || C.items.balloon;
        if (now < (me.guardUntil || 0)) {
          me.fx = { type: 'block', at: now };
          itemFx('star', `${h.nick || '친구'}의 ${josa(it.name, '을', '를')} 막아 냈어요`, { kind: 'block', title: `${C.items.star.icon} 부적 덕분에 끄떡없어요!`, incoming: it.icon });
        } else if (me.shield) {
          me.shield = false;
          me.fx = { type: 'block', at: now };
          itemFx('shield', `${h.nick || '친구'}의 ${josa(it.name, '을', '를')} 막아 냈어요`, { kind: 'block', title: `${C.items.shield.icon} 방패로 막았어요!`, incoming: it.icon });
        } else {
          const before = Math.max(now, blockedUntil());
          if (type === 'smoke') me.blindUntil = Math.max(me.blindUntil || 0, now) + C.hitSeconds * 1000; // 봉화 연기: 문제가 가려져요
          else me.frozenUntil = Math.max(me.frozenUntil || 0, now) + (type === 'thunder' ? 2 : C.hitSeconds) * 1000;
          const added = Math.max(0, blockedUntil() - before);
          if (phase === 'question' && cur) cur.deadline += added;
          me.fx = { type, at: now, by: h.nick || '친구' };
        }
        save();
        renderItem();
      });
    });
  }

  // ---------- 아이템 크게 보기 ----------
  // 아래 아이템 버튼을 누르면 크게 보여 줘요. 공격 아이템은 맞힐 친구를 직접 골라요.
  // 아무것도 안 누르면 잠깐 뒤 저절로 닫히고, 아이템은 그대로 손에 남아요
  const PICK_ONE = ['balloon', 'lightning', 'caltrop', 'smoke']; // 친구 한 명을 골라 쓰는 아이템
  const VIEW_SECONDS = 12;
  let viewTimer = null;
  function itemViewOpen() { return !$('#itemView').classList.contains('hidden'); }
  function openItemView() {
    if (!me || !me.hold) return;
    const type = me.hold, it = C.items[type], pick = PICK_ONE.includes(type);
    $('#ivIcon').textContent = it.icon;
    $('#ivName').textContent = it.name;
    $('#ivDesc').textContent = it.desc;
    let hint = '';
    if (pick) {
      // 순위를 비밀로 하는 동안에는 등수를 빼고 이름순으로 보여 줘요
      const secret = G.rankSecret(meta, DB.now());
      const friends = myRank().ranked.filter(x => x.uid !== uid && !x.finishedAt);
      if (secret) friends.sort((a, b) => String(a.nick).localeCompare(String(b.nick), 'ko'));
      $('#ivList').innerHTML = friends.map(f => `<button type="button" class="iv-friend" data-uid="${escapeHtml(f.uid)}"><b>${secret ? '?' : f.rank + '등'}</b><span class="iv-car">${A.carSVG(f.car || 0)}</span><span class="iv-nick">${escapeHtml(f.nick || '친구')}</span></button>`).join('');
      hint = friends.length ? '누구에게 쓸지 골라요' : '지금은 맞힐 친구가 없어요. 나중에 써 봐요';
    } else {
      $('#ivList').innerHTML = '';
      if (type === 'thunder') hint = '나보다 앞선 친구 모두에게 날아가요';
    }
    $('#ivHint').textContent = hint;
    $('#ivList').classList.toggle('hidden', !pick);
    $('#ivUse').classList.toggle('hidden', pick);
    $('#itemView').classList.remove('hidden');
    const bar = $('#ivTimer');
    bar.style.setProperty('--d', VIEW_SECONDS + 's');
    bar.classList.remove('go'); void bar.offsetWidth; bar.classList.add('go');
    clearTimeout(viewTimer);
    viewTimer = setTimeout(closeItemView, VIEW_SECONDS * 1000);
    $('#ivBack').focus({ preventScroll: true });
  }
  function closeItemView() { clearTimeout(viewTimer); $('#itemView').classList.add('hidden'); }
  $('#itemBtn').addEventListener('click', openItemView);
  $('#ivBack').addEventListener('click', closeItemView);
  $('#ivUse').addEventListener('click', () => useItem(false));
  $('#ivList').addEventListener('click', e => {
    const b = e.target.closest('.iv-friend');
    if (b) useItem(false, b.dataset.uid);
  });
  $('#itemView').addEventListener('click', e => { if (e.target === $('#itemView')) closeItemView(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && itemViewOpen()) closeItemView(); });

  // 들고 있는 아이템 쓰기. auto = 시간이 지나 저절로 쓰는 경우(쓸 수 없으면 조용히 조금 뒤 다시 해 봐요)
  // pickUid = 크게 보기에서 고른 친구. 쓰지 못하면 false를 돌려줘요
  function useItem(auto, pickUid) {
    if (!me || !me.hold || phase === 'over' || phase === 'done' || phase === 'idle' || paused(DB.now())) return false;
    const type = me.hold, now = DB.now();
    const done = () => { me.hold = null; me.holdAt = null; save(); renderItem(); closeItemView(); };
    if (type === 'turbo') {
      // 천리마 부스터: 3초 동안 1초마다 1칸씩, 모두 3칸 저절로 달려요
      startRun(3, now);
      me.fx = { type: 'turbo', at: now };
      done();
      itemFx('turbo', '3초 동안 3칸 질주해요');
      return true;
    }
    if (type === 'star') {
      me.guardUntil = now + 8000;
      me.fx = { type: 'star', at: now };
      done();
      itemFx('star', '8초 동안 무적이에요');
      return true;
    }
    if (type === 'warp') {
      // 축지법: 나보다 앞에 있는 친구 중 가장 가까운 친구 자리까지 순간 이동(최대 6칸)
      const ahead = myRank().ranked.filter(x => x.uid !== uid && x.pos > (me.pos || 0));
      // 저절로 쓸 때 앞에 아무도 없으면(내가 1등) 2칸만 앞으로 가요
      if (!ahead.length && !auto) { toast(G.rankSecret(meta, now) ? '지금은 쓸 수 없어요. 조금 뒤에 다시 눌러 보세요.' : '지금은 앞에 친구가 없어요. 조금 뒤에 다시 눌러 보세요.'); return false; }
      const t = ahead.length ? ahead.reduce((a, b) => (b.pos < a.pos ? b : a)) : null;
      const gap = t ? Math.min(6, t.pos - (me.pos || 0)) : 2;
      const g = gain(gap, now);
      me.fx = { type: 'warp', at: now };
      done();
      itemFx('warp', t ? `${t.nick} 쪽으로 순간 이동! ${g}` : `앞에 아무도 없어요. ${g}`);
      updateStatus(true);
      if (me.finishedAt) finished();
      return true;
    }
    if (type === 'mapae') {
      // 암행어사 마패: 지금 문제의 틀린 보기를 지워요(4지선다 2개, O/X 1개, 단답형은 첫 글자 공개)
      if (phase !== 'question' || !cur) { if (!auto) toast('문제가 나오면 눌러 주세요.'); return false; }
      const q = cur.q;
      if (q.type === 'sa') me.peek = true;
      else {
        const wrong = (q.type === 'ox' ? ['O', 'X'] : [0, 1, 2, 3]).filter(v => v !== q.answer && !(me.tried || []).includes(v));
        me.tried = (me.tried || []).concat(G.shuffle(wrong).slice(0, q.type === 'ox' ? 1 : 2));
      }
      me.fx = { type: 'mapae', at: now };
      done();
      itemFx('mapae', q.type === 'sa' ? '정답 첫 글자를 알려 줘요' : '틀린 보기를 지웠어요');
      renderQuestion();
      return true;
    }
    const r = myRank();
    let found;
    if (PICK_ONE.includes(type) && !auto) {
      found = r.ranked.find(x => x.uid === pickUid && x.uid !== uid && !x.finishedAt) || null;
      if (!found) { toast('그 친구는 벌써 결승선에 들어왔어요. 다른 친구를 골라 주세요.'); openItemView(); return false; }
    } else found = G.attackTarget(type, uid, r.ranked);
    const targets = Array.isArray(found) ? found : found ? [found] : [];
    if (!targets.length && !auto) { toast(G.rankSecret(meta, now) ? '지금은 쓸 수 없어요. 조금 뒤에 다시 눌러 보세요.' : '지금은 맞힐 친구가 없어요. 조금 뒤에 다시 눌러 보세요.'); return false; }
    if (!targets.length) {
      // 저절로 쓸 때 맞힐 친구가 없으면 버리지 않고 1칸 앞으로 가요
      const g = gain(1, now);
      me.fx = { type: 'boost1', at: now };
      done();
      itemFx(type, `맞힐 친구가 없어요. ${g}`, { kind: 'boost' });
      updateStatus(true);
      if (me.finishedAt) finished();
      return true;
    }
    me.fx = { type: 'throw', at: now, item: type };
    done();
    Promise.all(targets.map(t => DB.push(`rooms/${room}/hits/${t.uid}`, { type, from: uid, nick: myP.nick, at: DB.now() })))
      .then(() => itemFx(type, targets.length > 1 ? (G.rankSecret(meta, DB.now()) ? "앞선 친구들에게 쾅!" : `앞선 친구 ${targets.length}명에게 쾅!`) : `${targets[0].nick}에게 날아갔어요`))
      .catch(e => console.warn(e));
    return true;
  }

  function renderItem() {
    const btn = $('#itemBtn');
    if (me && me.hold) {
      const it = C.items[me.hold];
      // 누르지 않으면 몇 초 뒤 저절로 써요. 아래 막대가 줄어들며 남은 시간을 보여 줘요
      const auto = (C.autoItemSeconds || 0) * 1000;
      const left = auto ? Math.max(0, (me.holdAt || DB.now()) + auto - DB.now()) : 0;
      const how = PICK_ONE.includes(me.hold) ? '눌러서 맞힐 친구를 골라요' : '눌러서 크게 보고 써요';
      btn.innerHTML = `<span class="ib-icon">${it.icon}</span><span><b>내 아이템 · ${it.name}</b><small>${how}${auto ? ' · 안 누르면 저절로 써요' : ''}</small></span>${auto ? `<i class="ib-auto" style="--d:${(left / 1000).toFixed(1)}s"></i>` : ''}`;
      btn.dataset.item = me.hold;
      btn.classList.remove('hidden');
    } else { btn.classList.add('hidden'); closeItemView(); }
    renderMarks();
  }
  // 지금 걸려 있는 내 효과: 부적(무적), 부스터 질주, 방패
  let lastMarks = '';
  function renderMarks() {
    const now = DB.now(), marks = [];
    if (me && now < (me.guardUntil || 0)) marks.push(`${C.items.star.icon} 무적 ${Math.ceil((me.guardUntil - now) / 1000)}초`);
    if (me && me.turboLeft > 0) marks.push(`${C.items.turbo.icon} 질주 중 (${me.turboLeft}칸 남음)`);
    if (me && me.shield) marks.push(`${C.items.shield.icon} ${C.items.shield.name} 있음`);
    if (me && me.ginseng) marks.push(`${C.items.ginseng.icon} ${C.items.ginseng.name} 있음`);
    if (me && huntMode()) {
      const n = specialCharge(), max = C.hunt.specialEvery;
      marks.push(n === max - 1 ? '🔥 다음 정답은 필살기!' : `필살기 ${'◆'.repeat(n)}${'◇'.repeat(max - n)}`);
    } else if (me && me.streak >= 2) marks.push(`🔥 ${me.streak}연속 정답 중`);
    if (me && inFinal(now) && !huntMode()) marks.push('⚡ 역전 구간: 정답 2칸');
    if (me && now - (me.windAt || 0) < 5000) marks.push('🌬️ 선두 맞바람');
    const text = marks.join(' · ');
    if (text === lastMarks) return;
    lastMarks = text;
    $('#shieldMark').classList.toggle('hidden', !text);
    $('#shieldMark').textContent = text;
  }

  let lastStatus = '';
  function updateStatus(force) {
    if (!me) return;
    if (huntMode()) { renderHunt(); return; }
    const r = myRank();
    renderMini();
    const e = G.era(meta && meta.era);
    const secret = G.rankSecret(meta, DB.now()); // 끝나기 전 잠깐은 순위를 비밀로 해요
    if (secret && !lastSecret) { closeItemView(); if (C.hideRankSeconds !== C.finalSeconds) toast("🤫 이제부터 순위는 비밀이에요"); }
    lastSecret = secret;
    const s = `${me.pos}|${secret ? "?" : r.rank}|${r.n}|${G.sceneIndex(me.pos)}`;
    if (!force && s === lastStatus) return;
    lastStatus = s;
    // 오른쪽 위: 참여 인원 중 지금 몇 등인지. 올라서면 가운데에 크게 알려 줘요
    $('#stRank').textContent = secret ? '?' : r.rank;
    $('#stN').textContent = secret ? '비밀' : `/ ${r.n}명`;
    const box = $('#rankBox');
    box.dataset.rank = !secret && r.rank <= 3 ? r.rank : '';
    if (!secret && lastRank && r.rank !== lastRank && phase !== 'done' && phase !== 'over') {
      box.classList.remove('up', 'down');
      void box.offsetWidth;
      box.classList.add(r.rank < lastRank ? 'up' : 'down');
      rankPop(lastRank, r.rank);
    }
    lastRank = r.rank;
    $('#stScene').textContent = `지금 지나는 곳: ${e.scenes[G.sceneIndex(me.pos)]} (${me.pos}/${C.finishCells}칸)`;
    showScene(G.sceneIndex(me.pos));
  }
  // 배경: 지금 지나는 곳의 단원 장면을 화면 가득(문제 카드는 그 위에)
  function showScene(k, id) {
    const e = G.era(id || (meta && meta.era)), key = e.id + k;
    const bg = $('#stuBg');
    if (bg.dataset.key !== key) {
      bg.dataset.key = key;
      bg.innerHTML = A.sceneSVG(e.id, k);
      bg.classList.remove('in');
      void bg.offsetWidth;
      bg.classList.add('in');
    }
  }

  // 순위가 오르거나 떨어지면 위쪽에 얇은 띠로 잠깐 보여 줘요(문제를 가리지 않게). 잇달아 바뀌면 처음 순위와 비교해 합쳐서 보여 줘요
  let lastRank = 0, lastFinal = false, lastSecret = false, popTimer = null, popBase = 0, popRank = 0, popWaiting = false;
  function rankPop(from, to) {
    const el = $('#rankPop');
    if (el.classList.contains('hidden') && !popWaiting) popBase = from;
    popRank = to;
    if (popWaiting) return;
    popWaiting = true;
    // 아이템·연속 정답 장면이 떠 있으면 끝난 뒤에 보여 줘요
    setTimeout(() => {
      popWaiting = false;
      const d = popBase - popRank;
      if (!d || G.rankSecret(meta, DB.now())) return;
      $('#rankPopTag').textContent = d > 0 ? '순위 상승!' : '순위 하락';
      $('#rankPopNo').textContent = `${popRank}등${d > 0 ? '!' : ''}`;
      $('#rankPopUp').textContent = d > 0 ? `▲ ${d}계단 올라섰어요` : `▼ ${-d}계단 밀렸어요`;
      el.dataset.rank = d > 0 && popRank <= 3 ? popRank : '';
      el.className = 'rank-pop' + (d < 0 ? ' down' : '');
      void el.offsetWidth;
      el.classList.add('go');
      clearTimeout(popTimer);
      popTimer = setTimeout(() => el.classList.add('hidden'), 1800);
    }, $('#fxPop').classList.contains('hidden') ? 0 : 1000);
  }

  // 왼쪽 위 작은 화면: 큰 화면과 같은 코스에 모든 친구의 위치를 점으로 보여 줘요(영상 통화 작은 창처럼)
  const MINI_W = 480, MINI_H = 300;
  let miniGeo = null, miniSig = '';
  function buildMini() {
    if (huntMode()) { buildArena(); miniGeo = null; return; }
    if (runMode() && window.RUNVIEW) { // 달리기: 내 인물이 달리고, 문제마다 앞에 장애물이 나와요
      $('#mini').setAttribute('aria-label', '내 인물이 달리는 모습');
      RUNVIEW.mini($('#mini'), () => me && { uid, hero: (myP && myP.car) || 0, pos: me.pos || 0, lives: me.lives, fx: me.fx, frozenUntil: me.frozenUntil, waiting: phase === 'question', now: DB.now(), meta });
      miniGeo = null;
      return;
    }
    if (!window.TRACKS) return;
    miniGeo = TRACKS.build((meta && meta.track) || 'oval', MINI_W, MINI_H, { x: 0, y: 0, w: MINI_W, h: MINI_H });
    miniSig = '';
    // 친구들까지 다 보이면 정신없어서 내 위치만: 깜빡이는 빨간 점 위에 내가 고른 탈것이 통통 달려요
    const car = A.carSVG((myP && myP.car) || 0).replace('<svg class="car-svg"', '<svg class="mini-car" x="-56" y="-70" width="112" height="80"');
    $('#mini').innerHTML = `<svg viewBox="0 0 ${MINI_W} ${MINI_H}" preserveAspectRatio="xMidYMid slice">${miniGeo.svg(1)}` +
      `<g class="mini-me" id="miniMe"><circle r="24" class="mini-me-ring"/><circle r="15" class="mini-me-dot"/><g class="mini-me-flip"><g class="mini-bob">${car}</g></g></g></svg><span class="mini-live">내 위치</span>`;
  }
  function renderMini() {
    if (!miniGeo || !me) return;
    const pos = me.finishedAt ? C.finishCells : Math.min(me.pos || 0, C.finishCells);
    if (pos === miniSig) return;
    miniSig = pos;
    const pt = miniGeo.at(miniGeo.sAt(pos / C.finishCells), 0);
    const el = document.getElementById('miniMe');
    el.style.transform = `translate(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px)`;
    // 길이 왼쪽으로 가는 곳에서는 탈것도 왼쪽을 보게 뒤집어요
    el.querySelector('.mini-me-flip').style.transform = Math.cos(pt.t) < -0.2 ? 'scaleX(-1)' : '';
  }

  let flashTimer = null;
  function flash(kind, title, sub) {
    const el = $('#flash');
    el.className = 'flash ' + kind;
    el.innerHTML = `<b>${escapeHtml(title)}</b>${sub ? `<span>${escapeHtml(sub)}</span>` : ''}`;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => el.classList.add('hidden'), 1500);
  }

  function showOverlay(now, until) {
    const ov = $('#overlay');
    const fx = me.fx || {};
    let kind, icon, title, sub;
    if (fx.type === 'smoke' && now < (me.blindUntil || 0)) {
      kind = 'smoke'; icon = C.items.smoke.icon;
      title = `${fx.by || '친구'}의 ${C.items.smoke.name}에 앞이 안 보여요!`;
      sub = '연기가 걷히면 이어서 풀어요';
    } else if (HIT_TYPES.includes(fx.type) && now < (me.frozenUntil || 0)) {
      const it = C.items[fx.type];
      kind = 'hit'; icon = it.icon;
      title = `${fx.by || '친구'}의 ${it.name}에 ${fx.type === 'balloon' ? '갇혔어요' : fx.type === 'caltrop' ? '바퀴가 찔렸어요' : '맞았어요'}!`;
      sub = '조금만 기다리면 풀려요';
    } else if (fx.type === 'crash' || fx.type === 'down') { // 장애물 달리기
      kind = 'hit'; icon = fx.type === 'down' ? '💫' : '💥';
      title = fx.type === 'down' ? '목숨을 다 써서 쓰러졌어요!' : `장애물에 쾅! 목숨 ${RUNVIEW.hearts(me.lives)}`;
      sub = fx.type === 'down' ? '조금 쉬고 목숨 1개로 다시 일어나 달려요' : '같은 문제를 다시 풀어 장애물을 넘어요';
    } else if (now < (me.blindUntil || 0)) {
      kind = 'ink'; icon = C.items.ink.icon; title = `${C.items.ink.name}! 앞이 안 보여요`; sub = '틀렸어요. 끝나면 같은 문제를 다시 풀어요';
    } else {
      kind = 'fuel'; icon = C.items.fuel.icon; title = `${C.items.fuel.name}! 엔진이 멈췄어요`; sub = '틀렸어요. 끝나면 같은 문제를 다시 풀어요';
    }
    ov.className = 'overlay ' + kind;
    // 내 탈것이 연기를 뿜으며 멈추고(오염 연료), 먹물을 뒤집어쓰고(먹물), 맞은 아이템마다 다르게 당해요
    // (물풍선: 물방울 막에 갇혀 둥둥, 신기전·비격진천뢰: 폭발에 빙글 돌며 어질어질, 마름쇠: 바퀴가 찔려 덜컹)
    const fxKey = kind === 'hit' ? fx.type : kind;
    if (ov.dataset.fx !== fxKey || !$('#ovCar').innerHTML) { ov.dataset.fx = fxKey; $('#ovCar').innerHTML = A.carSVG((myP && myP.car) || 0); }
    $('#ovIcon').textContent = icon;
    $('#ovTitle').textContent = title;
    $('#ovSub').textContent = sub;
    $('#ovCount').textContent = Math.ceil((until - now) / 1000);
  }
  function hideOverlay() { $('#overlay').classList.add('hidden'); }

  function finished() {
    phase = 'done';
    cur = null;
    hideOverlay();
    closeItemView();
    $('#doneCar').innerHTML = A.carSVG(myP.car || 0);
    $('#doneTitle').textContent = '골인! 🏁';
    $('#doneRank').textContent = '마지막 친구를 기다리고 있습니다';
    $('#doneStat').textContent = `정답 ${me.correct}개, 오답 ${me.wrong}개`;
    show('#sDone');
  }

  function endRace() {
    if (phase === 'over') return;
    phase = 'over';
    closeMap();
    hideOverlay();
    closeItemView();
    $('#coolPop').classList.add('hidden');
    const r = me ? myRank() : null;
    $('#doneCar').innerHTML = A.carSVG((myP && myP.car) || 0);
    $('#doneTitle').textContent = !huntMode() ? '레이스 끝!' : G.huntBoss(approved(), states).left ? '사냥 끝!' : '이무기를 물리쳤어요!';
    $('#doneRank').textContent = r && myP && myP.status === 'approved' ? '순위는 큰 화면 시상대에서 확인해요' : '';
    $('#doneStat').textContent = me ? (huntMode() ? `Lv.${G.huntLevel(me).lv} ${G.huntLevel(me).title}, ${G.huntEra(me).name}까지 탐험했어요. 내 점수 ${me.pos || 0}점, 잡은 몬스터 ${me.kills || 0}마리, 이긴 우두머리 ${[...(me.chief || 0).toString(2)].filter(b => b === '1').length}마리, ` : '') + `정답 ${me.correct}개, 오답 ${me.wrong}개` : '이번 레이스는 끝났어요.';
    show('#sDone');
  }

  function stopAll() {
    clearInterval(loop);
    loop = null;
    if (hitsOff) { hitsOff(); hitsOff = null; }
    phase = 'over';
  }

  // ---------- 쿨링 타임 ----------
  let lastTickAt = 0, coolShown = false;
  // 쉬는 동안 흐른 시간(span)만큼 문제 시간·벌칙·부적·부스터·아이템 자동 사용 시계를 뒤로 미뤄요
  function holdTimers(span, now) {
    if (!me) return;
    const from = now - span;
    ['frozenUntil', 'blindUntil', 'guardUntil', 'turboNext', 'turboUntil'].forEach(k => { if (me[k] > from) me[k] += span; });
    if (me.hold && me.holdAt) me.holdAt += span;
    if (cur) cur.deadline += span;
    if (phaseUntil > from) phaseUntil += span;
  }
  function showCool(clock) {
    if (!coolShown) {
      coolShown = true;
      $('#coolCards').innerHTML = G.conceptCards(questions).map(c => `<li><p>${escapeHtml(c.q)}</p><strong>${escapeHtml(c.a)}</strong></li>`).join('');
      $('#coolPop').classList.remove('hidden');
      $('#coolPop').scrollTop = 0;
      if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(80);
    }
    $('#coolCount').textContent = Math.ceil(clock.coolLeft / 1000);
  }
  function hideCool() {
    coolShown = false;
    $('#coolPop').classList.add('hidden');
    if (me) save();
    if (phase === 'map') world.open(me);
  }

  function tick() {
    if (!meta || !myP) return;
    const now = DB.now();
    if (meta.status === 'racing' && now < meta.startAt) {
      if (myP.status === 'approved') {
        if ($('#sWait').classList.contains('hidden') || $('#waitCount').classList.contains('hidden')) showWait('count');
        $('#waitCount').textContent = Math.ceil((meta.startAt - now) / 1000);
        if (huntMode() && myP.team) $('#waitTitle').textContent = `나는 ${TEAM[myP.team]}!`;
      }
      return;
    }
    if (meta.status === 'racing' && phase === 'idle' && myP.status === 'approved' && statesLoaded) startRace();
    if (phase === 'idle' || phase === 'over') return;
    if (meta.status === 'finished' || (meta.endAt && now >= meta.endAt)) { endRace(); return; }
    const clock = G.raceClock(meta, now);
    $('#stTime').textContent = fmt(clock.left);
    // 쿨링 타임: 게임을 멈추고(문제 시간·벌칙·부스터·아이템 시계도 함께 멈춤) 핵심 개념을 다시 봐요
    const span = meta.coolAt && lastTickAt ? Math.max(0, Math.min(now, meta.coolUntil) - Math.max(lastTickAt, meta.coolAt)) : 0;
    lastTickAt = now;
    if (span) holdTimers(span, now);
    if (clock.paused) { closeItemView(); if (phase === 'map' && !coolShown) world.close(); showCool(clock); return; }
    if (coolShown) hideCool();
    // 막판 역전 구간이 시작되면 크게 알리고, 시간을 빨갛게
    const fin = inFinal(now);
    if (fin !== lastFinal) {
      lastFinal = fin;
      $('#sRace').classList.toggle('final', fin);
      if (fin && huntMode()) itemFx('turbo', '반 전체가 힘을 합쳐 물리쳐요', { kind: 'boost', title: '이무기 총공격!' });
      else if (fin && phase !== 'done') itemFx("turbo", `남은 ${C.finalSeconds}초! 정답 하나에 2칸씩 가요${C.hideRankSeconds === C.finalSeconds ? " · 🤫 순위는 이제 비밀" : ""}`, { kind: "boost", title: "⚡ 역전 구간 시작!" });
    }
    if (phase === 'done') return;

    // 천리마 부스터: 문제를 푸는 동안에도 차가 저절로 달려요(맞아서 멈추면 그동안은 쉬어요)
    if (me.turboLeft > 0 && now >= (me.turboNext || 0) && !me.finishedAt) {
      if (now < (me.frozenUntil || 0)) me.turboNext = me.frozenUntil;
      else {
        me.turboLeft--;
        me.turboNext = now + 1000;
        me.turboUntil = Math.max(me.turboUntil || 0, me.turboLeft ? now + 1100 : now + 600);
        move(1, now, true);
        save();
        updateStatus(true);
        if (me.finishedAt) { me.fx = { type: 'finish', at: now }; save(); finished(); return; }
      }
    }

    renderMarks();

    // 받은 아이템을 한동안 누르지 않으면 저절로 써요(못 쓰면 2초 뒤 다시)
    if (me.hold && C.autoItemSeconds > 0) {
      if (!me.holdAt) me.holdAt = now;
      if (now >= me.holdAt + C.autoItemSeconds * 1000 && !useItem(true)) { me.holdAt = now - (C.autoItemSeconds - 2) * 1000; renderItem(); }
    }

    const block = blockedUntil();
    if (now < block) showOverlay(now, block); else hideOverlay();
    updateStatus(); // 벌칙·정답 알림 중에도 순위 표시를 맞춰요(순위 비공개가 바로 적용되게)

    if (phase === 'feedback' || phase === 'penalty') {
      if (now >= phaseUntil && now >= block) {
        if (me.finishedAt) finished();
        else if (cur && cur.retry) { cur.retry = false; phase = 'question'; renderQuestion(); } // 틀린 문제 다시 풀기
        else goNext();
      }
      return;
    }
    if (phase === 'map') {
      if (fin) { closeMap(); nextQuestion(); } // 이무기 총공격: 어디에 있든 바로 싸우러 가요
      return;
    }
    if (phase === 'question' && cur) {
      const left = cur.deadline - now;
      const bar = $('#qBar');
      bar.style.width = Math.max(0, Math.min(1, left / cur.limit)) * 100 + '%';
      bar.classList.toggle('hurry', left < 5000);
      if (now >= block && left <= 0) timeout(now);
    }
  }

  init();
})();
