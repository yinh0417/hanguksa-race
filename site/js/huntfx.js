/* 몬스터 사냥: 시대별 무기 필살기 효과(rules.js HUNT_ERAS의 w). 학생 휴대폰(play.js)과 선생님 큰 화면(hunter.js)이 함께 써요.
   그림은 img/weapons, 모두 오른쪽 위 45도를 보고 있어요. 움직임은 element.animate로만 해요 */
(function () {
  // hold 인물 곁에 무기를 들어 보여요 / n 몇 발 / shot 날아가는 것: self(무기 그림)·bolt(쇠뇌 살)·ball(포탄)·trace(총알 빛)·ring(빛의 고리) / arc 포물선 높이 / blast 터지는 크기
  const KIND = {
    spear: { n: 1, shot: 'self', arc: .12, blast: .7 },
    dagger: { n: 1, shot: 'slash', blast: .9 },
    stone: { n: 3, shot: 'self', arc: .55, blast: .8 },
    crossbow: { hold: 1, n: 3, shot: 'bolt', arc: .05, blast: .5 },
    cannon: { hold: 1, n: 1, shot: 'ball', arc: .18, blast: 1.7 },
    rocket: { n: 5, shot: 'self', arc: .45, blast: .8 },
    musket: { hold: 1, n: 3, shot: 'trace', arc: 0, blast: .5 },
    torch: { hold: 1, n: 3, shot: 'ring', arc: 0, blast: 1.2 }
  };
  const LOOK = {
    bolt: 'width:70%;height:7%;border-radius:4px;background:linear-gradient(90deg,transparent,#e8c58a 30%,#fff)',
    ball: 'width:34%;height:34%;border-radius:50%;background:radial-gradient(circle at 35% 30%,#8a8f9e,#1b1d26 70%);box-shadow:0 0 18px 6px rgba(255,150,50,.8)',
    trace: 'width:80%;height:4%;border-radius:4px;background:linear-gradient(90deg,transparent,#ffe9a8);box-shadow:0 0 10px 2px rgba(255,220,120,.9)'
  };
  const FLY = 380, GAP = 90, HIT = 480; // 첫 발이 맞는 때(delay 뒤 HIT밀리초)

  // host 안의 a{x,y}에서 b{x,y}로. o: { delay, size 무기 크기(px) }
  function fire(host, w, a, b, o) {
    const K = KIND[w] || KIND.spear, S = o.size, delay = o.delay || 0, src = `img/weapons/${w}.webp`;
    const dir = b.x < a.x ? -1 : 1, ang = Math.atan2(b.y - a.y, Math.abs(b.x - a.x)) * 180 / Math.PI;
    const add = (x, y, css, html) => {
      const e = document.createElement('i');
      e.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:0;height:0;pointer-events:none;z-index:3;`;
      e.innerHTML = `<i style="position:absolute;display:block;translate:-50% -50%;${css}">${html || ''}</i>`;
      host.appendChild(e);
      return e;
    };
    const pic = s => `<img src="${src}" alt="" style="display:block;width:${s}px;height:${s}px;object-fit:contain;filter:drop-shadow(0 0 8px #ffd36a)">`;
    const go = (e, frames, t) => { e.animate(frames, Object.assign({ fill: 'both' }, t)).onfinish = () => e.remove(); };
    const face = turn => `scaleX(${dir}) rotate(${turn}deg)`; // 왼쪽으로 쏠 때는 거울에 비춘 모습
    if (K.hold) {
      const e = add(a.x + dir * S * .35, a.y, '', pic(S)), up = w === 'torch' ? -40 : ang + 45;
      go(e, [{ transform: face(up) + ' scale(.5)', opacity: 0 }, { transform: face(up), opacity: 1, offset: .2 }, { transform: face(up), offset: .35 }, { transform: `translateX(${-dir * S * .12}px) ` + face(up - 8), offset: .45 }, { transform: face(up), opacity: 1, offset: .8 }, { transform: face(up), opacity: 0 }], { duration: 900, delay });
    }
    for (let i = 0; i < K.n; i++) {
      const at = delay + (HIT - FLY) + i * GAP, to = { x: b.x + (i % 3 - 1) * S * .32 * (K.n > 1), y: b.y + ((i * 2) % 3 - 1) * S * .24 * (K.n > 1) };
      const dx = to.x - a.x, dy = to.y - a.y, lift = (K.arc || 0) * Math.abs(dx);
      if (K.shot === 'slash') {
        go(add(to.x, to.y, '', pic(S * 1.5)), [{ transform: `translate(${-dir * S}px, ${-S * .7}px) ` + face(-70), opacity: 0 }, { transform: `translate(${-dir * S * .6}px, ${-S * .5}px) ` + face(-40), opacity: 1, offset: .3 }, { transform: `translate(${dir * S * .3}px, ${S * .3}px) ` + face(100), opacity: 1, offset: .75 }, { transform: `translate(${dir * S * .4}px, ${S * .35}px) ` + face(110), opacity: 0 }], { duration: 560, delay: delay + 160, easing: 'ease-in' });
      } else if (K.shot === 'ring') {
        const r = Math.abs(dx) * 2 + S;
        go(add(a.x + dir * S * .35, a.y - S * .2, `width:${r}px;height:${r}px;border-radius:50%;border:${S * .07}px solid #ffe08a;box-sizing:border-box;box-shadow:0 0 30px 8px rgba(255,200,80,.7),inset 0 0 30px 8px rgba(255,200,80,.5)`), [{ transform: 'scale(.05)', opacity: 1 }, { transform: 'scale(.9)', opacity: .8, offset: .8 }, { transform: 'scale(1)', opacity: 0 }], { duration: FLY + 160, delay: at, easing: 'ease-out' });
      } else {
        const self = K.shot === 'self', s = S * (K.n > 1 ? .75 : 1.1);
        const e = self ? add(a.x, a.y, '', pic(s)) : add(a.x + dir * S * .6, a.y - S * .1, LOOK[K.shot].replace(/(\d+)%;height:(\d+)%/, (m, p, q) => `${S * p / 100}px;height:${S * q / 100}px`));
        // 포물선: 열 토막으로 나누어 가는 방향을 따라 기울여요
        const f = [], N = lift ? 10 : 1, ex = self ? dx : dx - dir * S * .6, ey = self ? dy : dy + S * .1;
        for (let j = 0; j <= N; j++) {
          const u = j / N, vy = ey - 4 * lift * (1 - 2 * u), turn = Math.atan2(vy, Math.abs(ex) || 1) * 180 / Math.PI + (self ? 45 : 0);
          f.push({ transform: `translate(${ex * u}px, ${ey * u - 4 * lift * u * (1 - u)}px) ${face(w === 'stone' ? u * 300 : turn)}`, opacity: 1 });
        }
        e.style.visibility = 'hidden';
        const an = e.animate(f, { duration: FLY, delay: at, easing: 'linear' });
        e.animate([{ visibility: 'visible' }, { visibility: 'visible' }], { duration: FLY, delay: at });
        an.onfinish = () => e.remove();
      }
      const bs = S * K.blast;
      go(add(to.x, to.y, `width:${bs}px;height:${bs}px;border-radius:50%;background:radial-gradient(circle,#fff 0,#ffe9a0 25%,#ff9d2e 50%,rgba(255,70,20,.5) 65%,transparent 72%)`), [{ transform: 'scale(.1)', opacity: 1 }, { transform: 'scale(1.15)', opacity: 1, offset: .45 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: 360, delay: delay + HIT + i * GAP, easing: 'ease-out' });
    }
  }
  window.HUNTFX = { fire, HIT };
})();
