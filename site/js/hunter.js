/* 몬스터 사냥: 선생님 큰 화면(규칙은 rules.js의 hunt…)
   탐험하는 동안: 선사 시대부터 독립운동까지 시대 지도 여덟 칸에 학생들이 지금 있는 자리를 보여 줘요
   이무기 총공격: 왼쪽 청팀·오른쪽 백팀 인물이 가운데 이무기를 공격해요
   움직임은 element.animate로 해요(이 노트북은 '움직임 줄이기'가 켜져 있어도 효과가 보이게) */
(function () {
  const G = window.GAME, A = window.ART;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function create(host) {
    const el = document.createElement('div');
    el.className = 'hunt-view';
    el.innerHTML = `<div class="hv-score"><span class="blue">청팀 <b>0</b></span><i></i><span class="white"><b>0</b> 백팀</span></div>
      <div class="hv-boss hidden"><b>이무기</b><span><u></u></span></div><div class="hv-field"></div>
      <div class="hv-team blue"></div><div class="hv-team white"></div><div class="hv-map">${G.HUNT_ERAS.map((e, i) => `<section data-i="${i}" style="background-image:url(img/maps/${e.map}.webp)"><h3>${i + 1}. ${e.name}<small></small></h3><img class="hv-mm" src="img/monsters/${e.small}.webp" alt=""><img class="hv-mm big" src="img/monsters/${e.big}.webp" alt=""></section>`).join('')}</div>`;
    host.appendChild(el);
    const $ = s => el.querySelector(s), field = $('.hv-field'), seen = {};
    let roster = '';

    function drawTeams(list) {
      const sig = list.map(p => p.uid + p.team + p.hero).join('|');
      if (sig === roster) return;
      roster = sig;
      ['blue', 'white'].forEach(t => {
        const mine = list.filter(p => p.team === t), box = $('.hv-team.' + t), cols = mine.length > 8 ? 3 : 2;
        box.style.setProperty('--cols', cols);
        box.style.setProperty('--rows', Math.max(3, Math.ceil(mine.length / cols)));
        box.innerHTML = mine.map(p => `<div class="hv-p" data-uid="${esc(p.uid)}"><span>${esc(p.nick)}</span><img src="img/heroes/${A.hero(p.hero).id}-back.png" alt=""></div>`).join('');
      });
    }
    function drawScene() {
      if (field.firstChild) return;
      field.innerHTML = '<div class="hv-m" style="left:33.5%;top:24%;width:33%"><img src="img/monsters/imugi.webp" alt=""></div>';
      field.firstChild.animate([{ transform: 'none' }, { transform: 'translateY(-10px)' }], { duration: 1300, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      field.firstChild.firstChild.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: .7 }, { transform: 'none', opacity: 1 }], { duration: 1100, easing: 'ease-out' });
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
          w.el.innerHTML = `<span>${esc(p.nick)}</span><img src="img/heroes/${A.hero(p.hero).id}.png" alt="">`;
        }
        w.el.className = 'hv-w ' + (p.team || '');
        if (w.era !== era) {
          if (w.era >= 0) w.el.animate([{ opacity: 0, scale: '2.2' }, { opacity: 1, scale: '1' }], { duration: 700, easing: 'ease-out' });
          w.era = era; w.x = xy[0]; w.y = xy[1];
          rooms[era].appendChild(w.el);
          if (era && first[era] == null) { first[era] = p.uid; rooms[era].querySelector('small').textContent = `첫 도착 ${p.nick}`; }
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
    // 탐험 중 정답: 그 학생 머리 위로 점수가 떠올라요
    function score(p, fx) {
      const w = walk[p.uid];
      if (!w || !fx.pts) return;
      const n = document.createElement('b');
      n.className = 'hv-pts ' + p.team;
      n.textContent = '+' + fx.pts;
      w.el.appendChild(n);
      w.el.querySelector('img').animate([{ transform: 'none' }, { transform: 'translateY(-26%) scale(1.25)' }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
      n.animate([{ transform: 'translate(-50%, 0) scale(.6)', opacity: 0 }, { transform: 'translate(-50%, -40%) scale(1.1)', opacity: 1, offset: .2 }, { transform: 'translate(-50%, -170%)', opacity: 0 }], { duration: 1200, easing: 'ease-out' }).onfinish = () => n.remove();
    }
    // 이무기 총공격 때 한 학생의 명중: 빛이 날아가 몬스터에 맞고 점수가 떠올라요. 정답 낱말은 보여 주지 않아요(아직 푸는 친구가 볼 수 있어서)
    function attack(p, fx) {
      const from = [...el.querySelectorAll('.hv-p')].find(d => d.dataset.uid === p.uid);
      const to = field.querySelector('.hv-m');
      if (!from || !to) return;
      const o = el.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const x1 = a.left + a.width / 2 - o.left, y1 = a.top + a.height * .5 - o.top;
      const x2 = b.left + b.width * (.35 + Math.random() * .3) - o.left, y2 = b.top + b.height * (.35 + Math.random() * .3) - o.top;
      from.lastChild.animate([{ transform: 'none' }, { transform: `translate(${p.team === 'blue' ? 22 : -22}%, -12%) scale(1.12)` }, { transform: 'none' }], { duration: 450, easing: 'ease-out' });
      const shot = document.createElement('i');
      shot.className = 'hv-shot ' + p.team;
      el.appendChild(shot);
      shot.animate([{ transform: `translate(${x1}px, ${y1}px) scale(.6)` }, { transform: `translate(${x2}px, ${y2}px) scale(1.2)` }], { duration: 380, easing: 'ease-in', fill: 'forwards' }).onfinish = () => {
        shot.remove();
        to.firstChild.animate([{ transform: 'none', filter: 'brightness(1)' }, { transform: 'translateX(8px)', filter: 'brightness(1.9)' }, { transform: 'translateX(-6px)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: 300 });
        const n = document.createElement('b');
        n.className = 'hv-pts ' + p.team;
        n.textContent = '+' + fx.pts;
        n.style.left = x2 + 'px';
        n.style.top = y2 + 'px';
        el.appendChild(n);
        n.animate([{ transform: 'translate(-50%, -50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%, -90%) scale(1.15)', opacity: 1, offset: .2 }, { transform: 'translate(-50%, -220%)', opacity: 0 }], { duration: 1100, easing: 'ease-out' }).onfinish = () => n.remove();
      };
    }

    return {
      // list: [{ uid, nick, hero, team, fx }] / opts: { now, boss(이무기 총공격 때인지), states }
      frame(list, opts) {
        el.classList.toggle('boss', !!opts.boss);
        if (opts.boss) { drawTeams(list); drawScene(); } else drawMap(list, opts.states);
        const sc = G.huntScore(list, opts.states);
        ['blue', 'white'].forEach(t => { const b = $(`.hv-score .${t} b`); if (b.textContent !== String(sc[t])) b.textContent = sc[t]; });
        $('.hv-boss').classList.toggle('hidden', !opts.boss);
        if (opts.boss) { const b = G.huntBoss(list, opts.states); $('.hv-boss u').style.width = b.left / b.max * 100 + '%'; }
        list.forEach(p => {
          const fx = p.fx || {};
          if (!fx.at || seen[p.uid] === fx.at) return;
          seen[p.uid] = fx.at;
          if (opts.now - fx.at < 3000) (opts.boss ? attack : score)(p, fx);
        });
      },
      destroy() { el.remove(); }
    };
  }
  window.HUNTVIEW = { create };
})();
