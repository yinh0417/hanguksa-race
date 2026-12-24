/* 몬스터 사냥: 휴대폰 탐험 지도. 시대 땅을 걸어 다니다 몬스터와 마주치면 onMeet, 열린 '시대의 문'에 닿으면 onGate를 불러요.
   지도 자리는 0~1000. 규칙과 시대 목록은 rules.js(HUNT_ERAS) */
(function () {
  const G = window.GAME, A = window.ART;
  const SPEED = 270, MEET = 62, GATE = { x: 500, y: 185 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const inX = v => clamp(v, 120, 880), inY = v => clamp(v, 200, 850);
  const startAt = () => [Math.round(280 + Math.random() * 440), Math.round(720 + Math.random() * 120)]; // 모두 한곳에 겹치지 않게

  // opts: { hero, onMeet(kind, id), onGate([x, y]), onMove([x, y]) }
  function create(host, opts) {
    const el = document.createElement('div');
    el.id = 'huntMap';
    el.innerHTML = `<div class="hm-world"><div class="hm-gate"><i></i><b></b></div></div>
      <div class="hm-top"><b class="hm-era"></b><span class="hm-dots">${G.HUNT_ERAS.map(() => '<i></i>').join('')}</span><span class="hm-goal"></span></div>
      <div class="hm-stick hidden"><i></i></div><p class="hm-tip">화면을 끌거나 가고 싶은 곳을 눌러 걸어가요</p><p class="hm-turn">휴대폰을 옆으로 돌리면 넓은 화면으로 사냥해요</p><div class="hm-card hidden" role="status"></div>`;
    host.appendChild(el);
    const $ = s => el.querySelector(s), world = $('.hm-world'), stick = $('.hm-stick'), card = $('.hm-card');
    const heroId = A.hero(opts.hero).id, img = id => `img/heroes/${id}.png`; // 사냥에서는 늘 정면(뒷모습은 장애물 달리기에서만)
    const meEl = document.createElement('div');
    meEl.className = 'hm-p me';
    meEl.innerHTML = `<span></span><img src="${img(heroId)}" alt="내 인물">`;
    world.appendChild(meEl);

    let S = null, x = 500, y = 860, mons = [], friends = {}, target = null, drag = null, keys = {}, busy = 0, idle = 0, sentAt = 0, sent = [0, 0], last = 0, raf = 0, on = false, eraShown = -1;

    function spawn(k) {
      const e = G.huntEra(S), id = e[k], m = { k, id, t: 0, dx: 0, dy: 0 };
      do { m.x = 160 + Math.random() * 680; m.y = 290 + Math.random() * 520; } while (Math.hypot(m.x - x, m.y - y) < 300);
      m.el = document.createElement('div');
      m.el.className = 'hm-m ' + k;
      m.el.innerHTML = `<span>${k === 'big' ? '우두머리 · 3문제 50점'.replace('3', window.APP_CONFIG.hunt.bigHp).replace('50', window.APP_CONFIG.hunt.hit * window.APP_CONFIG.hunt.bigHp + window.APP_CONFIG.hunt.bigBonus) : '1문제 · ' + window.APP_CONFIG.hunt.hit + '점'}</span><img src="img/monsters/${id}.webp" alt="">`;
      m.el.lastChild.animate([{ transform: 'none' }, { transform: 'translateY(-9px) scale(1.03)' }], { duration: 700 + Math.random() * 400, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      world.appendChild(m.el);
      mons.push(m);
    }
    function enterEra() {
      const e = G.huntEra(S);
      eraShown = S.era || 0;
      world.style.backgroundImage = `url(img/maps/${e.map}.webp)`;
      mons.forEach(m => m.el.remove());
      mons = [];
      ['small', 'small', 'small', 'big'].forEach(spawn);
      $('.hm-era').textContent = e.name;
      el.querySelectorAll('.hm-dots i').forEach((d, i) => { d.className = (i < eraShown ? 'done' : i === eraShown ? 'now' : '') + ((S.chief || 0) >> i & 1 ? ' won' : ''); });
      const next = G.HUNT_ERAS[eraShown + 1];
      $('.hm-gate').classList.toggle('hidden', !next);
      if (next) { $('.hm-gate b').textContent = next.name; new Image().src = `img/maps/${next.map}.webp`; }
      say(e.name, e.come, 2200);
    }
    let cardT = 0;
    function say(title, sub, ms) {
      card.innerHTML = '<b></b><span></span>';
      card.firstChild.textContent = title;
      card.lastChild.textContent = sub || '';
      card.classList.remove('hidden');
      card.animate([{ opacity: 0, transform: 'translate(-50%, 12px) scale(.94)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 260, easing: 'ease-out' });
      clearTimeout(cardT);
      cardT = setTimeout(() => card.classList.add('hidden'), ms);
    }

    // 걷기: 화면을 끌면 그 방향으로, 톡 누르면 그 자리로, 컴퓨터에서는 화살표 키로
    const scale = () => Math.max(el.clientWidth / 1000, el.clientHeight / 1000); // 지도의 긴 쪽이 화면에 꼭 맞게
    let cam = { x: 0, y: 0 };
    el.addEventListener('pointerdown', ev => { drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, vx: 0, vy: 0, moved: false }; try { el.setPointerCapture(ev.pointerId); } catch (e) { /* 무시 */ } });
    el.addEventListener('pointermove', ev => {
      if (!drag || ev.pointerId !== drag.id) return;
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y, d = Math.hypot(dx, dy);
      if (d < 12 && !drag.moved) return;
      drag.moved = true;
      target = null;
      const f = Math.min(1, d / 46);
      drag.vx = dx / (d || 1) * f; drag.vy = dy / (d || 1) * f;
      stick.classList.remove('hidden');
      stick.style.transform = `translate(${drag.x}px, ${drag.y}px)`;
      stick.firstChild.style.transform = `translate(${drag.vx * 34}px, ${drag.vy * 34}px)`;
    });
    const up = ev => {
      if (!drag || ev.pointerId !== drag.id) return;
      if (!drag.moved && ev.type === 'pointerup') { const r = el.getBoundingClientRect(), k = scale(); target = { x: inX((ev.clientX - r.left + cam.x) / k), y: inY((ev.clientY - r.top + cam.y) / k) }; }
      drag = null;
      stick.classList.add('hidden');
      stick.style.transform = stick.firstChild.style.transform = ''; // 가로 화면에서는 왼쪽 아래 제자리로(play.css)
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    const KEY = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const key = ev => { if (!on || !KEY[ev.key]) return; ev.preventDefault(); keys[ev.key] = ev.type === 'keydown'; if (keys[ev.key]) target = null; };
    addEventListener('keydown', key);
    addEventListener('keyup', key);

    function step(t) {
      raf = requestAnimationFrame(step);
      const dt = Math.min(.05, (t - last) / 1000 || 0);
      last = t;
      if (!on || !S) return;
      const k = scale(), W = el.clientWidth, H = el.clientHeight;
      let vx = 0, vy = 0;
      if (!busy) {
        if (drag && drag.moved) { vx = drag.vx; vy = drag.vy; }
        else {
          Object.keys(KEY).forEach(n => { if (keys[n]) { vx += KEY[n][0]; vy += KEY[n][1]; } });
          const d = target ? Math.hypot(target.x - x, target.y - y) : 0;
          if (target && d < 8) target = null;
          else if (target) { vx = (target.x - x) / d; vy = (target.y - y) / d; }
          const n = Math.hypot(vx, vy);
          if (n > 1) { vx /= n; vy /= n; }
        }
      }
      const walking = Math.hypot(vx, vy) > .05;
      idle = walking ? 0 : idle + dt;
      x = inX(x + vx * SPEED * dt);
      y = inY(y + vy * SPEED * dt);
      if (walking) $('.hm-tip').classList.add('hidden');
      put(meEl, x, y, k, walking ? Math.sin(t / 75) * 5 + vx * 5 : 0, walking ? Math.abs(Math.sin(t / 75)) * 7 : 0);

      // 몬스터: 어슬렁거리다 가까워지면 다가와요. 가만히 서 있으면 먼저 찾아와요(문제를 쉬지 않고 풀게)
      if (!busy) mons.forEach(m => {
        const dx = x - m.x, dy = y - m.y, d = Math.hypot(dx, dy) || 1;
        let sp;
        if (d < 230 || idle > 4) { m.dx = dx / d; m.dy = dy / d; sp = idle > 4 ? 240 : 95; }
        else { m.t -= dt; if (m.t <= 0) { m.t = 1 + Math.random() * 2; const a = Math.random() * 7; m.dx = Math.cos(a); m.dy = Math.sin(a); } sp = 45; }
        m.x = clamp(m.x + m.dx * sp * dt, 140, 860);
        m.y = clamp(m.y + m.dy * sp * dt, 270, 850);
      });
      mons.forEach(m => put(m.el, m.x, m.y, k));
      Object.values(friends).forEach(f => { f.x += (f.tx - f.x) * Math.min(1, dt * 2.2); f.y += (f.ty - f.y) * Math.min(1, dt * 2.2); put(f.el, f.x, f.y, k); });

      const open = G.huntGateOpen(S);
      $('.hm-gate').classList.toggle('open', open);
      $('.hm-gate').style.transform = `translate(${GATE.x * k}px, ${GATE.y * k}px) translate(-50%, -80%)`;
      const left = window.APP_CONFIG.hunt.gateKills - (S.gate || 0);
      const goal = !G.HUNT_ERAS[(S.era || 0) + 1] ? '마지막 시대예요. 몬스터를 더 잡아요!' : open ? '문이 열렸어요! 위로 올라가요 ↑' : `몬스터 ${left}마리를 잡으면 문이 열려요`;
      if ($('.hm-goal').textContent !== goal) $('.hm-goal').textContent = goal;

      cam = { x: clamp(x * k - W / 2, 0, Math.max(0, 1000 * k - W)), y: clamp(y * k - H * .56, 0, Math.max(0, 1000 * k - H)) };
      world.style.width = world.style.height = 1000 * k + 'px';
      world.style.transform = `translate(${-cam.x}px, ${-cam.y}px)`;

      if (t - sentAt > 1500 && Math.hypot(x - sent[0], y - sent[1]) > 30) { sentAt = t; sent = [Math.round(x), Math.round(y)]; opts.onMove(sent); }
      if (busy) return;
      if (open && Math.hypot(x - GATE.x, y - GATE.y) < 75) { [x, y] = startAt(); opts.onGate([x, y]); target = null; sentAt = 0; enterEra(); return; }
      const hit = mons.find(m => Math.hypot(m.x - x, m.y - y) < MEET + (m.k === 'big' ? 18 : 0));
      if (hit) meet(hit);
    }
    function put(node, px, py, k, rot, hop) {
      node.style.transform = `translate(${(px * k).toFixed(1)}px, ${(py * k - (hop || 0)).toFixed(1)}px) translate(-50%, -88%) rotate(${(rot || 0).toFixed(1)}deg)`;
      node.style.zIndex = Math.round(py);
    }
    // 마주침: 번쩍하고 전투로
    function meet(m) {
      const mine = busy = Date.now();
      target = null;
      el.animate([{ filter: 'none' }, { filter: 'brightness(2)' }, { filter: 'none' }, { filter: 'brightness(2)' }, { filter: 'none' }], { duration: 480 });
      m.el.lastChild.animate([{ transform: 'none' }, { transform: 'scale(1.7)' }], { duration: 480, easing: 'ease-in' });
      setTimeout(() => {
        if (busy !== mine || !on) return;
        m.el.remove();
        mons = mons.filter(o => o !== m);
        spawn(m.k);
        opts.onMeet(m.k, m.id);
      }, 480);
    }

    return {
      open(state) {
        S = state;
        const L = G.huntLevel(S);
        meEl.firstChild.textContent = `Lv.${L.lv} ${L.title}`;
        el.querySelectorAll('.hm-dots i').forEach((d, i) => d.classList.toggle('won', !!((S.chief || 0) >> i & 1))); // 우두머리를 이긴 시대는 별
        on = true; busy = 0; idle = 0; drag = null; keys = {}; target = null;
        stick.classList.add('hidden');
        el.classList.remove('hidden');
        if (S.xy) { x = S.xy[0]; y = S.xy[1]; }
        if (eraShown !== (S.era || 0)) enterEra();
        else mons.forEach(m => { if (Math.hypot(m.x - x, m.y - y) < 260) { m.x = clamp(x + (m.x < 500 ? 1 : -1) * 340, 160, 840); m.y = clamp(1050 - y, 290, 820); } }); // 돌아오자마자 또 부딪치지 않게
        if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
      },
      close() { on = false; if (S) S.xy = [Math.round(x), Math.round(y)]; el.classList.add('hidden'); cancelAnimationFrame(raf); raf = 0; },
      say,
      // 같은 시대에 있는 친구 몇 명을 함께 보여 줘요: [{ uid, nick, lv, hero, team, xy }]
      friends(list) {
        const keep = {};
        list.slice(0, 5).forEach(p => {
          let f = friends[p.uid];
          if (!f) {
            f = { x: p.xy[0], y: p.xy[1], el: document.createElement('div') };
            f.el.className = 'hm-p ' + (p.team || '');
            f.el.innerHTML = `<span></span><img src="${img(A.hero(p.hero).id)}" alt="">`;
            world.appendChild(f.el);
          }
          f.tx = p.xy[0]; f.ty = p.xy[1];
          if (f.lv !== p.lv) { f.lv = p.lv; f.el.firstChild.textContent = `Lv.${p.lv} ${p.nick}`; }
          keep[p.uid] = f;
        });
        Object.keys(friends).forEach(u => { if (!keep[u]) friends[u].el.remove(); });
        friends = keep;
      },
      get at() { return { x, y, mons: mons.map(m => ({ k: m.k, x: m.x, y: m.y })) }; }
    };
  }
  window.EXPLORE = { create, startAt };
})();
