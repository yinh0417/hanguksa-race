/* 대기실 '용사의 전당': 들어온 학생이 양옆 자리를 채우고, 방금 들어온 학생은 가운데 차원문에 크게 나와요.
   노래가 나오면 박자에 맞춰 빛이 뛰고 노랫말이 나와요. */
(function () {
  const $ = s => document.querySelector(s), A = window.ART;
  const COLORS = ['#2fe6d0', '#f6c965'];
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let seen = null, heroUid = null, running = false, parts = [], pulse = 0, lastPhase = 1, shownBar = '';

  // 양옆에 두 칸씩, 한 반 최대 인원(30명)만큼. 마지막 줄에 둘만 남으면 안쪽 두 칸에 놓아요
  function render(list, opt) {
    const box = $('#lbApproved'), want = Math.max((window.APP_CONFIG || {}).studentsPerClass || 30, list.length), first = seen === null;
    while (box.children.length > want) box.lastChild.remove();
    while (box.children.length < want) {
      const d = document.createElement('div'), i = box.children.length;
      d.className = 'slot'; d.style.gridRow = Math.floor(i / 4) + 1;
      box.append(d);
    }
    [...box.children].forEach((d, i) => { d.style.gridColumn = want % 4 === 2 && i >= want - 2 ? [2, 4][i - want + 2] : [1, 2, 4, 5][i % 4]; });
    box.style.setProperty('--rows', Math.ceil(want / 4));
    const fresh = [];
    [...box.children].forEach((d, i) => {
      const p = list[i], key = p ? [p.uid, p.nick, p.no, p.car, opt.dup(p.no) ? 1 : 0].join('|') : '';
      if (d.dataset.key === key) return;
      d.dataset.key = key;
      d.className = 'slot' + (p ? ' on' : '');
      d.innerHTML = p ? `<div class="slot-car">${A.carSVG(p.car)}</div><div class="slot-txt"><small>${p.no ? p.no + '번' : ''}${opt.dup(p.no)}</small><span class="slot-nick">${opt.esc(p.nick)}</span></div><button class="kick-x" data-kick="${p.uid}" title="${opt.esc(p.nick)} 강퇴" aria-label="${opt.esc(p.nick)} 강퇴">강퇴</button>` : '';
      if (p && !first && !seen.has(p.uid)) fresh.push(d);
    });
    seen = new Set(list.map(p => p.uid));
    fresh.forEach(d => { d.classList.add('new'); burst(d); });
    const p = list[list.length - 1], key = p ? p.uid + p.nick + p.car : '';
    if (key !== heroUid) {
      heroUid = key;
      $('#lbHero').innerHTML = p
        ? `<span class="hero-car">${A.heroMode ? A.carSVG(p.car) : A.quarterSVG(p.car)}</span><b>${opt.esc(p.nick)}</b><em>${p.no ? p.no + '번 ' : ''}${A.heroMode ? A.hero(p.car).name : A.CARS[p.car % A.CARS.length].name} 입장!</em>`
        : '<b class="wait">첫 번째 용사를<br>기다려요</b>';
      if (fresh.length) { $('#lbHero').classList.remove('in'); void $('#lbHero').offsetWidth; $('#lbHero').classList.add('in'); }
    }
    if (!running) { running = true; requestAnimationFrame(frame); }
  }
  const reset = () => { seen = null; heroUid = null; parts = []; $('#lbApproved').innerHTML = ''; };

  function burst(el) {
    if (still.matches) return;
    const r = el.getBoundingClientRect(), s = $('#lbFx').getBoundingClientRect();
    for (let k = 0; k < 14 && parts.length < 160; k++) {
      const a = Math.random() * 6.3, v = 2 + Math.random() * 5;
      parts.push({ x: r.left + r.width / 2 - s.left, y: r.top + r.height / 2 - s.top, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, l: 1, d: 0.024, s: 2 + Math.random() * 3, c: COLORS[k % 2], fall: true });
    }
  }
  function frame() {
    const view = $('#vLobby');
    if (view.classList.contains('hidden')) { running = false; parts = []; return; } // 레이스로 넘어가면 쉬어요
    requestAnimationFrame(frame);
    const cv = $('#lbFx'), g = cv.getContext('2d'), W = cv.clientWidth, H = cv.clientHeight, now = performance.now();
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    g.clearRect(0, 0, W, H);
    const beat = SOUND.beat(), quiet = still.matches;
    if (beat) { if (beat.phase < lastPhase) pulse = 1; lastPhase = beat.phase; pulse *= 0.9; } else pulse = 0.35 + 0.25 * Math.sin(now / 700);
    view.style.setProperty('--p', quiet ? 0 : pulse.toFixed(3));
    lyric(beat && beat.lyric, beat && beat.bar);
    g.globalCompositeOperation = 'lighter';
    // 차원문을 도는 마법진: 바깥 눈금이 소리에 맞춰 튀어나와요
    const hr = $('#lbHero').getBoundingClientRect(), s = cv.getBoundingClientRect(), lv = SOUND.isMuted() ? null : SOUND.levels();
    const x = hr.left + hr.width / 2 - s.left, y = hr.top + hr.height * 0.46 - s.top, r = Math.min(H * 0.25, W * 0.36), a = quiet ? 0 : now / 5200;
    g.lineWidth = 2; g.globalAlpha = 0.7;
    for (let k = 0; k < 60; k++) {
      const v = lv ? lv[k % 30 + 2] : 30 + (quiet ? 0 : 24 * Math.sin(now / 420 + k)), t = k / 60 * Math.PI * 2 + a, l = r + 8 + v / 255 * r * 0.34;
      g.strokeStyle = COLORS[k % 2]; g.beginPath(); g.moveTo(x + Math.cos(t) * r, y + Math.sin(t) * r); g.lineTo(x + Math.cos(t) * l, y + Math.sin(t) * l); g.stroke();
    }
    if (!quiet && parts.length < 70 && Math.random() < 0.45) parts.push({ x: Math.random() * W, y: H + 6, vx: (Math.random() - 0.5) * 0.6, vy: -(0.6 + Math.random() * 1.6), l: 1, d: 0.0045, s: 1 + Math.random() * 2.4, c: COLORS[Math.random() < 0.5 ? 0 : 1] });
    parts = parts.filter(p => (p.l -= p.d) > 0);
    parts.forEach(p => { p.x += p.vx; p.y += p.vy; if (p.fall) p.vy += 0.14; g.globalAlpha = p.l; g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.s, 0, 7); g.fill(); });
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  // 소리를 꺼 두면 노랫말도 쉬어요
  function lyric(L, bar) {
    const el = $('#lbLyric'), on = !!(L && L.text.length) && !SOUND.isMuted();
    el.classList.toggle('on', on); $('#vLobby').classList.toggle('sung', on);
    if (!on) return;
    const key = bar + L.text.join('');
    if (key !== shownBar) { shownBar = key; el.innerHTML = L.text.map(x => `<s>${x}</s>`).join(''); }
    [...el.children].forEach((c, k) => { c.className = k === L.hit ? 'hit' : k < L.hit ? 'done' : ''; });
  }
  window.LOBBY = { render, reset };
})();
