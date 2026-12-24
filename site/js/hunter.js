/* 몬스터 사냥: 선생님 큰 화면(규칙은 rules.js의 hunt…)
   탐험하는 동안: 선사 시대부터 독립운동까지 시대 지도 여덟 칸에 학생들이 지금 있는 자리를 보여 줘요
   이무기 총공격: 왼쪽 청팀·오른쪽 백팀 인물이 가운데 이무기를 공격해요. 필살기는 그 학생이 있는 시대의 무기가 날아가요(huntfx.js)
     이무기는 체력이 절반 아래면 화내고, 가끔 물결을 일으키고, 쓰러질 때 빛으로 흩어져요
   움직임은 element.animate로 해요(이 노트북은 '움직임 줄이기'가 켜져 있어도 효과가 보이게) */
(function () {
  const G = window.GAME, A = window.ART;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function create(host) {
    const el = document.createElement('div');
    el.className = 'hunt-view';
    el.innerHTML = `<div class="hv-score"><span class="blue">청팀 <b>0</b></span><i></i><span class="white"><b>0</b> 백팀</span></div>
      <div class="hv-boss hidden"><b>이무기 <em></em></b><span><u></u></span></div><div class="hv-field"></div>
      <div class="hv-team blue"></div><div class="hv-team white"></div><p class="hv-cry"></p><div class="hv-map">${G.HUNT_ERAS.map((e, i) => `<section data-i="${i}" style="background-image:url(img/maps/${e.map}.webp)"><h3>${i + 1}. ${e.name}<small></small></h3><img class="hv-mm" src="img/monsters/${e.small}.webp" alt=""><img class="hv-mm big" src="img/monsters/${e.big}.webp" alt=""></section>`).join('')}</div>`;
    host.appendChild(el);
    const $ = s => el.querySelector(s), field = $('.hv-field'), seen = {};
    let roster = '', rage = 0, roarAt = 0, dead = false;
    const FIN = [{ transform: 'none' }, { transform: 'translate(9px, -6px)' }, { transform: 'translate(-9px, 6px)' }, { transform: 'none' }];

    // 이름표: 이무기전에서는 Lv.3 닉네임, 지도에서는 겹치지 않게 닉네임만. 레벨이 오르면 금빛으로 커졌다 돌아와요
    function label(box, p, s, short) {
      const lv = G.huntLevel(s).lv, tag = box.querySelector('span');
      if (box.lv === lv) return;
      if (box.lv) tag.animate([{ transform: 'none', background: '#ffd36a', color: '#3a2100' }, { transform: 'translateY(-30%) scale(1.5)', background: '#ffd36a', color: '#3a2100', offset: .25 }, { transform: 'none', background: '#ffd36a', color: '#3a2100' }], { duration: 1200, easing: 'ease-out' });
      box.lv = lv;
      tag.textContent = short ? p.nick : `Lv.${lv} ${p.nick}`;
    }
    // 가운데 아래 큰 글씨 한 줄
    function cry(text) {
      const c = $('.hv-cry');
      c.textContent = text;
      c.animate([{ opacity: 0, transform: 'scale(1.8)' }, { opacity: 1, transform: 'none', offset: .12 }, { opacity: 1, transform: 'none', offset: .85 }, { opacity: 0, transform: 'none' }], { duration: 2400, easing: 'ease-out', fill: 'both' });
    }

    function drawTeams(list) {
      const sig = list.map(p => p.uid + p.team + p.hero).join('|');
      if (sig === roster) return;
      roster = sig;
      ['blue', 'white'].forEach(t => {
        const mine = list.filter(p => p.team === t), box = $('.hv-team.' + t), cols = mine.length > 8 ? 3 : 2;
        box.style.setProperty('--cols', cols);
        box.style.setProperty('--rows', Math.max(3, Math.ceil(mine.length / cols)));
        box.innerHTML = mine.map(p => `<div class="hv-p" data-uid="${esc(p.uid)}"><span></span><img src="img/heroes/${A.hero(p.hero).id}.png" alt=""></div>`).join('');
      });
    }
    function drawScene() {
      if (field.firstChild) return;
      field.innerHTML = '<div class="hv-m" style="left:33.5%;top:24%;width:33%"><img src="img/monsters/imugi.webp" alt=""></div>';
      field.firstChild.animate([{ transform: 'none' }, { transform: 'translateY(-10px)' }], { duration: 1300, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      // '이무기 총공격!' 글자(2.2초)가 걷힐 때 소용돌이에서 솟아올라요
      field.firstChild.firstChild.animate([{ transform: 'translateY(75%) scale(.35)', opacity: 0, filter: 'brightness(0)' }, { transform: 'translateY(-8%) scale(1.15)', opacity: 1, filter: 'brightness(.3)', offset: .6 }, { transform: 'scale(1.08)', filter: 'brightness(2.6)', offset: .72 }, { transform: 'none', opacity: 1, filter: 'brightness(1)' }], { duration: 1500, delay: 1700, easing: 'ease-out', fill: 'backwards' });
      wave(2700, '#b9a4ff');
      el.animate(FIN, { duration: 300, delay: 2700, iterations: 3 });
      rage = 0; dead = false; roarAt = 0;
    }
    // 이무기 둘레로 퍼지는 물결
    function wave(delay, color) {
      const w = document.createElement('i');
      w.className = 'hv-wave';
      w.style.borderColor = color;
      el.insertBefore(w, field);
      w.animate([{ transform: 'translate(-50%, -50%) scale(.1)', opacity: 1 }, { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 }], { duration: 1100, delay, easing: 'ease-out', fill: 'both' }).onfinish = () => w.remove();
    }
    // 이무기의 상태: 화내기, 물결 공격, 쓰러지기
    function boss(b, now) {
      const r = b.left / b.max, m = field.querySelector('.hv-m img');
      $('.hv-boss u').style.width = r * 100 + '%';
      $('.hv-boss em').textContent = Math.ceil(r * 100) + '%';
      if (dead) return;
      if (!b.left) { // 마지막 일격: 하얗게 빛나다 빛 조각으로 흩어져 하늘로 올라가요
        dead = true;
        el.dataset.rage = 0;
        cry('모두의 힘으로 해냈어요!');
        window.SOUND && SOUND.play('thunder');
        el.animate(FIN, { duration: 260, iterations: 4 });
        m.animate([{ transform: 'none', filter: 'brightness(1)', opacity: 1 }, { transform: 'scale(1.08)', filter: 'brightness(3)', opacity: 1, offset: .35 }, { transform: 'translateY(-45%) scale(1.25)', filter: 'brightness(4) blur(6px)', opacity: 0 }], { duration: 2000, easing: 'ease-in', fill: 'forwards' });
        for (let i = 0; i < 26; i++) {
          const s = document.createElement('i'), a = i * 2.4, d = 8 + (i * 7) % 24;
          s.className = 'hv-spark';
          s.style.cssText = `left:${50 + Math.cos(a) * d * .5}%;top:${52 + Math.sin(a) * d * .7}%`;
          el.appendChild(s);
          s.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1.3)', opacity: 1, offset: .2 }, { transform: `translate(${Math.cos(a) * 160}px, ${-260 - (i * 53) % 260}px) scale(.4)`, opacity: 0 }], { duration: 1700, delay: 500 + i * 35, easing: 'ease-out', fill: 'both' }).onfinish = () => s.remove();
        }
        [600, 900, 1200].forEach(t => wave(t, '#ffe08a'));
        return;
      }
      const lv = r <= .2 ? 2 : r <= .5 ? 1 : 0;
      if (lv > rage) {
        rage = lv;
        el.dataset.rage = lv;
        cry(lv === 2 ? '조금만 더!' : '이무기가 화났어요!');
        roarAt = 0;
      }
      if (!roarAt) roarAt = now + (rage ? 300 : 7000);
      if (now < roarAt) return;
      roarAt = now + (rage ? 6000 : 8000);
      m.animate([{ transform: 'none' }, { transform: 'scale(.94) translateY(3%)', offset: .3 }, { transform: 'scale(1.16) translateY(-3%)', filter: 'brightness(1.5)', offset: .45 }, { transform: 'none' }], { duration: 1100, easing: 'ease-in-out' });
      wave(450, rage ? '#ff6a5e' : '#8fd6ff');
      el.querySelectorAll('.hv-p img').forEach((h, i) => h.animate([{ transform: 'none' }, { transform: 'translateY(-16%) rotate(-6deg)' }, { transform: 'none' }], { duration: 420, delay: 750 + (i % 3) * 90, easing: 'ease-out' })); // 물결을 뛰어넘어요
    }
    // 시대 지도: 학생마다 지금 있는 시대 칸의 제자리로 옮겨요. 다음 시대로 가면 그 칸에 다시 나타나요
    const walk = {}, first = {}, rooms = [...el.querySelectorAll('.hv-map section')];
    rooms.forEach(sec => sec.querySelectorAll('.hv-mm').forEach((m, i) => m.animate([{ transform: 'none' }, { transform: `translate(${i ? -30 : 40}%, -12%)` }], { duration: 2600 + i * 900, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' })));
    function drawMap(list, states) {
      const count = rooms.map(() => 0);
      list.forEach((p, i) => {
        const s = states[p.uid] || {}, era = Math.min(rooms.length - 1, s.era || 0);
        // 아직 걷지 않은 학생은 아래쪽에 고르게 세워 둬요
        const xy = s.xy || [150 + (i * 137) % 700, 480 + (i * 211) % 370];
        let w = walk[p.uid];
        if (!w) {
          w = walk[p.uid] = { era: -1, el: document.createElement('div') };
          w.el.innerHTML = `<span></span><img src="img/heroes/${A.hero(p.hero).id}.png" alt="">`;
        }
        w.el.className = 'hv-w ' + (p.team || '');
        label(w.el, p, s, true);
        if (w.era !== era) {
          if (w.era >= 0) w.el.animate([{ opacity: 0, scale: '2.2' }, { opacity: 1, scale: '1' }], { duration: 700, easing: 'ease-out' });
          w.era = era; w.x = xy[0]; w.y = xy[1];
          rooms[era].appendChild(w.el);
          if (era && first[era] == null) { first[era] = p.uid; note(era, 0, `첫 도착 ${p.nick}`); }
        }
        w.x += (xy[0] - w.x) * .05; w.y += (xy[1] - w.y) * .05;
        w.el.style.left = (6 + w.x * .088).toFixed(2) + '%';
        w.el.style.top = (20 + w.y * .075).toFixed(2) + '%';
        w.el.style.zIndex = Math.round(w.y);
        count[era]++;
      });
      Object.keys(walk).forEach(u => { if (!list.some(p => p.uid === u)) { walk[u].el.remove(); delete walk[u]; } });
      rooms.forEach((sec, i) => { const g = String(1 + Math.min(1.2, count[i] * .08)); if (sec.style.flexGrow !== g) sec.style.flexGrow = g; sec.classList.toggle('empty', !count[i]); });
    }
    // 시대 칸의 작은 글씨: [첫 도착, 우두머리를 처음 이긴 학생]
    const notes = rooms.map(() => []);
    function note(era, i, text) { if (notes[era][i]) return; notes[era][i] = text; rooms[era].querySelector('small').textContent = notes[era].filter(Boolean).join(' · '); }
    // 탐험 중 정답: 그 학생 머리 위로 점수가 떠올라요. 우두머리를 이기면 그 시대 칸이 번쩍여요
    function score(p, fx) {
      const w = walk[p.uid];
      if (!w || !fx.pts) return;
      if (fx.k === 'big' && fx.type === 'slay') {
        note(w.era, 1, `우두머리 격파 ${p.nick}`);
        const m = rooms[w.era].querySelector('.hv-mm.big');
        m.animate([{ filter: 'brightness(1)', scale: '1' }, { filter: 'brightness(3)', scale: '1.25', offset: .3 }, { filter: 'brightness(1)', scale: '1' }], { duration: 700 });
      }
      const n = document.createElement('b');
      n.className = 'hv-pts ' + p.team + (fx.sp ? ' sp' : '');
      n.textContent = '+' + fx.pts;
      w.el.appendChild(n);
      w.el.querySelector('img').animate([{ transform: 'none' }, { transform: 'translateY(-26%) scale(1.25)' }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
      n.animate([{ transform: 'translate(-50%, 0) scale(.6)', opacity: 0 }, { transform: 'translate(-50%, -40%) scale(1.1)', opacity: 1, offset: .2 }, { transform: 'translate(-50%, -170%)', opacity: 0 }], { duration: 1200, easing: 'ease-out' }).onfinish = () => n.remove();
    }
    // 이무기 총공격 때 한 학생의 명중: 빛이 날아가 몬스터에 맞고 점수가 떠올라요. 정답 낱말은 보여 주지 않아요(아직 푸는 친구가 볼 수 있어서)
    function attack(p, fx, s) {
      const from = [...el.querySelectorAll('.hv-p')].find(d => d.dataset.uid === p.uid);
      const to = field.querySelector('.hv-m');
      if (!from || !to) return;
      const o = el.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const x1 = a.left + a.width / 2 - o.left, y1 = a.top + a.height * .5 - o.top;
      const x2 = b.left + b.width * (.35 + Math.random() * .3) - o.left, y2 = b.top + b.height * (.35 + Math.random() * .3) - o.top;
      from.lastChild.animate([{ transform: 'none' }, { transform: `translate(${p.team === 'blue' ? 22 : -22}%, -12%) scale(1.12)` }, { transform: 'none' }], { duration: 450, easing: 'ease-out' });
      const land = () => {
        if (!dead) to.firstChild.animate([{ transform: 'none', filter: 'brightness(1)' }, { transform: 'translateX(8px)', filter: 'brightness(1.9)' }, { transform: 'translateX(-6px)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: 300 });
        const n = document.createElement('b');
        n.className = 'hv-pts ' + p.team + (fx.sp ? ' sp' : '');
        n.textContent = '+' + fx.pts;
        n.style.left = x2 + 'px';
        n.style.top = y2 + 'px';
        el.appendChild(n);
        n.animate([{ transform: 'translate(-50%, -50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%, -90%) scale(1.15)', opacity: 1, offset: .2 }, { transform: 'translate(-50%, -220%)', opacity: 0 }], { duration: 1100, easing: 'ease-out' }).onfinish = () => n.remove();
      };
      if (fx.sp) { // 필살기: 그 시대의 무기가 날아가요(무기 이름은 답이 될 수 있어서 큰 화면에 쓰지 않아요)
        HUNTFX.fire(el, G.huntEra(s).w, { x: x1, y: y1 }, { x: x2, y: y2 }, { size: Math.max(90, b.width * .3) });
        field.animate(FIN, { duration: 260, delay: HUNTFX.HIT });
        setTimeout(land, HUNTFX.HIT);
        window.SOUND && SOUND.play('lightning');
        return;
      }
      const shot = document.createElement('i');
      shot.className = 'hv-shot ' + p.team;
      el.appendChild(shot);
      shot.animate([{ transform: `translate(${x1}px, ${y1}px) scale(.6)` }, { transform: `translate(${x2}px, ${y2}px) scale(1.2)` }], { duration: 380, easing: 'ease-in', fill: 'forwards' }).onfinish = () => {
        shot.remove();
        land();
      };
    }

    return {
      // list: [{ uid, nick, hero, team, fx }] / opts: { now, boss(이무기 총공격 때인지), states }
      frame(list, opts) {
        el.classList.toggle('boss', !!opts.boss);
        if (opts.boss) { drawTeams(list); drawScene(); el.querySelectorAll('.hv-p').forEach(d => { const p = list.find(x => x.uid === d.dataset.uid); if (p) label(d, p, opts.states[p.uid] || {}); }); } else drawMap(list, opts.states);
        const sc = G.huntScore(list, opts.states);
        ['blue', 'white'].forEach(t => { const b = $(`.hv-score .${t} b`); if (b.textContent !== String(sc[t])) b.textContent = sc[t]; });
        $('.hv-boss').classList.toggle('hidden', !opts.boss);
        if (opts.boss) boss(G.huntBoss(list, opts.states), opts.now);
        list.forEach(p => {
          const fx = p.fx || {};
          if (!fx.at || seen[p.uid] === fx.at) return;
          seen[p.uid] = fx.at;
          if (opts.now - fx.at < 3000) (opts.boss ? attack : score)(p, fx, opts.states[p.uid] || {});
        });
      },
      destroy() { el.remove(); }
    };
  }
  window.HUNTVIEW = { create };
})();
