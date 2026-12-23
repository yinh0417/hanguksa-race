/* 몬스터 사냥: 선생님 큰 화면. 왼쪽 청팀·오른쪽 백팀 인물이 가운데 몬스터를 공격해요(규칙은 rules.js의 hunt…)
   움직임은 element.animate로 해요(이 노트북은 '움직임 줄이기'가 켜져 있어도 효과가 보이게) */
(function () {
  const G = window.GAME, A = window.ART;
  // 떼로 나오는 몬스터 자리(%): 왼쪽, 위쪽, 너비
  const HORDE = [['dokkaebi', 36, 24, 9], ['dokkaebi', 55, 20, 9], ['eoduksini', 41, 38, 18], ['dokkaebi', 35, 68, 10], ['dokkaebi', 55, 70, 10]];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function create(host) {
    const el = document.createElement('div');
    el.className = 'hunt-view';
    el.innerHTML = `<div class="hv-score"><span class="blue">청팀 <b>0</b></span><i></i><span class="white"><b>0</b> 백팀</span></div>
      <div class="hv-boss hidden"><b>이무기</b><span><u></u></span></div><div class="hv-field"></div>
      <div class="hv-team blue"></div><div class="hv-team white"></div>`;
    host.appendChild(el);
    const $ = s => el.querySelector(s), field = $('.hv-field'), seen = {};
    let roster = '', scene = '';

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
    function drawScene(boss) {
      const s = boss ? 'boss' : 'horde';
      if (s === scene) return;
      scene = s;
      field.innerHTML = (boss ? [['imugi', 33.5, 24, 33]] : HORDE).map(([id, x, y, w]) => `<div class="hv-m" data-id="${id}" style="left:${x}%;top:${y}%;width:${w}%"><img src="img/monsters/${id}.webp" alt=""></div>`).join('');
      field.querySelectorAll('.hv-m').forEach((m, i) => m.animate([{ transform: 'none' }, { transform: `translateY(${boss ? -10 : -14}px)` }], { duration: 1300 + i * 170, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }));
      if (boss) field.firstChild.firstChild.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: .7 }, { transform: 'none', opacity: 1 }], { duration: 1100, easing: 'ease-out' });
    }
    // 한 학생의 명중: 빛이 날아가 몬스터에 맞고 점수가 떠올라요. 정답 낱말은 보여 주지 않아요(아직 푸는 친구가 볼 수 있어서)
    function attack(p, fx) {
      const from = [...el.querySelectorAll('.hv-p')].find(d => d.dataset.uid === p.uid);
      const id = { small: 'dokkaebi', big: 'eoduksini', boss: 'imugi' }[fx.k];
      const all = [...field.querySelectorAll(`.hv-m[data-id="${id}"]`)], to = all[Math.floor(Math.random() * all.length)];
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
        to.firstChild.animate(fx.type === 'slay'
          ? [{ transform: 'none', opacity: 1 }, { transform: 'scale(1.3) rotate(10deg)', opacity: 1, offset: .15 }, { transform: 'scale(.1) rotate(60deg)', opacity: 0, offset: .4 }, { transform: 'scale(.1)', opacity: 0, offset: .7 }, { transform: 'none', opacity: 1 }]
          : [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'translateX(8px)', filter: 'brightness(1.9)' }, { transform: 'translateX(-6px)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: fx.type === 'slay' ? 1300 : 300 });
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
        drawTeams(list);
        drawScene(opts.boss);
        const sc = G.huntScore(list, opts.states);
        ['blue', 'white'].forEach(t => { const b = $(`.hv-score .${t} b`); if (b.textContent !== String(sc[t])) b.textContent = sc[t]; });
        $('.hv-boss').classList.toggle('hidden', !opts.boss);
        if (opts.boss) { const b = G.huntBoss(list, opts.states); $('.hv-boss u').style.width = b.left / b.max * 100 + '%'; }
        list.forEach(p => {
          const fx = p.fx || {};
          if (!fx.at || seen[p.uid] === fx.at) return;
          seen[p.uid] = fx.at;
          if (opts.now - fx.at < 3000) attack(p, fx);
        });
      },
      destroy() { el.remove(); }
    };
  }
  window.HUNTVIEW = { create };
})();
