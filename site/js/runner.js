/*
 * 달리기 모드 장면(캔버스): 인물들이 길 끝(북쪽)으로 달려가는 뒷모습, 문제마다 앞에 전투 장애물이 나타나요
 *  - 정답(칸이 늘면): 장애물을 넘거나 비켜요 / 오답(fx 'crash'): 맞거나 걸려 목숨이 줄어요 / 목숨이 다 떨어지면(fx 'down') 쓰러졌다가 다시 일어나요
 *  - 시대 여행(STAGES): 한 판 동안 선사 시대부터 일제 강점기 독립운동까지 배경 장면이 차례로 바뀌고, 장애물도 그 시대 무기로 바뀌어요
 *  - 장애물은 시대의 무기예요(ERA_HAZ): 땅 — 녹각(나무 말뚝 울타리)·마름쇠·철조망 / 하늘 — 화살 비·투석기 돌·화포 포탄·신기전·비격진천뢰·총알
 *  - RUNVIEW.create(host): 선생님 큰 화면(반 전체) / RUNVIEW.mini(host, get): 학생 휴대폰 왼쪽 위(나 혼자)
 *  - 판 규칙(칸·순위·아이템)은 레이스와 같아요. 이 파일은 그리기만 해요
 */
(function () {
  const A = window.ART;
  const imgs = {};
  const heroImg = i => {
    const k = A.hero(i).id + '-back';
    if (!imgs[k]) { imgs[k] = new Image(); imgs[k].src = 'img/heroes/' + k + '.png'; }
    return imgs[k];
  };
  const HAZ = ['stakes', 'caltrop', 'wire', 'arrows', 'stone', 'cannon', 'fire', 'bomb', 'bullet'];
  const FLY = { arrows: 1, stone: 1, cannon: 1, fire: 1, bomb: 1, bullet: 1 };
  // 단원 시대(rules.js ERAS의 id)마다 그 시대에 실제로 쓰인 무기만 나와요
  const ERA_HAZ = {
    e1: ['stakes', 'arrows', 'stone'],                 // 선사·고조선·여러 나라: 목책·돌화살·돌
    e2: ['stakes', 'caltrop', 'arrows', 'stone'],      // 삼국·남북국: 포차(투석기)·화살
    e3: ['caltrop', 'arrows', 'stone', 'cannon'],      // 고려: 귀주 대첩 화살, 고려 말 최무선 화포
    e4: ['caltrop', 'arrows', 'fire', 'bomb'],         // 조선 전기: 신기전·비격진천뢰(임진왜란)
    e5: ['stakes', 'arrows', 'cannon', 'bomb'],        // 조선 후기: 화포·비격진천뢰
    e6: ['stakes', 'cannon', 'bullet'],                // 개항기: 양요의 함포, 동학 농민 운동의 총
    e7a: ['wire', 'bullet'], e7b: ['wire', 'bullet'],  // 일제 강점기: 철조망과 총알
    e8: ['wire', 'bullet', 'cannon'], e9: ['wire', 'bullet', 'cannon'] // 현대(6·25 전쟁)
  };
  ERA_HAZ.pre = ['stone', 'arrows'];                  // 구석기·신석기: 돌팔매·돌화살
  ERA_HAZ.war3 = ['stakes', 'caltrop', 'arrows', 'stone']; // 삼국 통일 전쟁: 목책·마름쇠·화살·포차 돌
  ERA_HAZ.later3 = ['caltrop', 'arrows', 'stone'];    // 후삼국

  // ---------- 시대 여행: 한 판(쉬는 시간 빼고) 동안 이 차례로 한 번 지나가요 ----------
  // 판의 시작·끝 시각(meta)으로만 정해서 선생님 큰 화면과 학생 휴대폰이 따로 주고받지 않아도 같은 시대예요
  // [그림 파일(img/scenes), 시대 이름, 장면 이름, 무기(ERA_HAZ)]
  const sc = (id, k) => window.GAME.era(id).scenes[k];
  const STAGES = [
    ['e1-1', '선사 시대', sc('e1', 0), 'pre'], ['e1-2', '선사 시대', sc('e1', 1), 'pre'], ['e1-3', '선사 시대', sc('e1', 2), 'e1'],
    ['e1-4', '고조선', sc('e1', 3), 'e1'], ['e1-5', '여러 나라의 성장', sc('e1', 4), 'e1'],
    ['e2-1', '삼국 시대', sc('e2', 0), 'e2'], ['e2-2', '삼국 시대', sc('e2', 1), 'e2'], ['e2-3', '삼국 시대', sc('e2', 2), 'e2'],
    ['war3-1', '삼국 통일 전쟁', '황산벌 전투', 'war3'], ['war3-2', '삼국 통일 전쟁', '매소성 전투(나당 전쟁)', 'war3'],
    ['e2-4', '남북국 시대', sc('e2', 3), 'e2'], ['e2-5', '남북국 시대', sc('e2', 4), 'e2'],
    ['later3-1', '후삼국 시대', '후백제·후고구려·신라의 대립', 'later3'], ['later3-2', '후삼국 시대', '일리천 전투와 고려의 통일', 'later3'],
    ...[['e3', '고려 시대'], ['e4', '조선 전기'], ['e5', '조선 후기'], ['e6', '개항기와 대한제국'], ['e7a', '일제 강점기 독립운동']]
      .flatMap(([id, name]) => [0, 1, 2, 3, 4].map(k => [id + '-' + (k + 1), name, sc(id, k), id]))
  ].map(([img, era, name, haz], i) => ({ i, img, era, name, haz }));
  function stage(meta, now) {
    let f = 0;
    if (meta && meta.startAt && meta.endAt) { const ck = window.GAME.raceClock(meta, now); f = ck.total > 0 ? ck.elapsed / ck.total : 0; }
    return STAGES[Math.max(0, Math.min(STAGES.length - 1, Math.floor(f * STAGES.length)))];
  }
  let SET = ERA_HAZ.e2;
  const useStage = (meta, now) => { const s = stage(meta, now); SET = ERA_HAZ[s.haz]; return s; };
  const NAME = { stakes: '녹각', caltrop: '마름쇠', wire: '철조망', arrows: '화살 비', stone: '투석기 돌', cannon: '화포 포탄', fire: '신기전', bomb: '비격진천뢰', bullet: '총알' };
  const hash = s => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
  const PASS = 850, HIT = 1100;
  const clamp = v => Math.max(0, Math.min(1, v));

  // ---------- 그림 조각 ----------
  function drawStakes(c, x, y, s) { // 녹각: 받침 통나무에 뾰족한 말뚝을 X자로 엇갈려 박은 나무 울타리
    c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = 'round';
    const log = (x1, y1, x2, y2, w) => {
      c.strokeStyle = '#2b190c'; c.lineWidth = w + 4; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      c.strokeStyle = '#a8713a'; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    };
    for (const bx of [-40, 0, 40]) for (const g of [-1, 1]) {
      log(bx - g * 18, 4, bx + g * 18, -46, 6);
      c.fillStyle = '#f1dfb6'; c.beginPath(); c.arc(bx + g * 18, -46, 3.5, 0, 7); c.fill(); // 깎은 끝
    }
    log(-60, -16, 60, -16, 9);
    c.restore();
  }
  function drawCaltrops(c, x, y, s) { // 마름쇠: 땅에 뿌린 쇠 가시
    c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = 'round';
    [[-46, -6], [-18, -14], [12, -4], [42, -12], [-32, 6], [26, 8], [-2, 10]].forEach(([px, py]) => {
      const legs = [[-11, 5], [11, 5], [0, -2], [0, -15]];
      [['#15171c', 7], ['#a9b2c2', 3]].forEach(([col, w]) => {
        c.strokeStyle = col; c.lineWidth = w;
        legs.forEach(([lx, ly]) => { c.beginPath(); c.moveTo(px, py); c.lineTo(px + lx, py + ly); c.stroke(); });
      });
    });
    c.restore();
  }
  function drawWire(c, x, y, s) { // 철조망: X자 나무 기둥 사이에 가시철사
    c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = 'round';
    [-52, 52].forEach(px => [-1, 1].forEach(g => {
      c.strokeStyle = '#2b190c'; c.lineWidth = 9; c.beginPath(); c.moveTo(px - g * 12, 4); c.lineTo(px + g * 12, -40); c.stroke();
      c.strokeStyle = '#8a5a2b'; c.lineWidth = 5; c.beginPath(); c.moveTo(px - g * 12, 4); c.lineTo(px + g * 12, -40); c.stroke();
    }));
    [-30, -14].forEach(wy => {
      c.strokeStyle = '#1a1c21'; c.lineWidth = 4; c.beginPath();
      for (let k = 0; k <= 12; k++) c.lineTo(-52 + k * (104 / 12), wy + (k % 2 ? -5 : 5));
      c.stroke();
      c.strokeStyle = '#b9c0cc'; c.lineWidth = 2; c.stroke();
      for (let k = 1; k < 12; k += 2) { const bx = -52 + k * (104 / 12); c.strokeStyle = '#d7dce4'; c.lineWidth = 2; c.beginPath(); c.moveTo(bx - 4, wy - 8); c.lineTo(bx + 4, wy + 2); c.moveTo(bx + 4, wy - 8); c.lineTo(bx - 4, wy + 2); c.stroke(); }
    });
    c.restore();
  }
  function drawBall(c, x, y, r, fuse) { // 화포 쇠 포탄(fuse: 비격진천뢰 — 심지에 불꽃)
    c.save();
    c.fillStyle = fuse ? '#4a3a2a' : '#25282e'; c.strokeStyle = '#0d0e11'; c.lineWidth = Math.max(1.5, r * 0.12);
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(x - r * 0.35, y - r * 0.35, r * 0.25, 0, 7); c.fill();
    if (fuse) {
      c.strokeStyle = '#d9b26a'; c.lineWidth = Math.max(1, r * 0.15); c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x + r * 0.4, y - r * 1.5, x + r * 0.2, y - r * 1.8); c.stroke();
      const f = 0.7 + 0.3 * Math.sin(performance.now() / 50);
      c.fillStyle = '#ffb020'; c.beginPath(); c.arc(x + r * 0.2, y - r * 1.85, r * 0.35 * f, 0, 7); c.fill();
      c.fillStyle = '#fff1a8'; c.beginPath(); c.arc(x + r * 0.2, y - r * 1.85, r * 0.16 * f, 0, 7); c.fill();
    }
    c.restore();
  }
  function drawBullet(c, x, y, ang, len) { // 총알: 빛나는 꼬리를 단 작은 탄환
    c.save(); c.translate(x, y); c.rotate(ang); c.lineCap = 'round';
    const g = c.createLinearGradient(-len, 0, 0, 0); g.addColorStop(0, 'rgba(255,240,180,0)'); g.addColorStop(1, 'rgba(255,240,180,.9)');
    c.strokeStyle = g; c.lineWidth = Math.max(2, len * 0.09); c.beginPath(); c.moveTo(-len, 0); c.lineTo(0, 0); c.stroke();
    c.fillStyle = '#d9a640'; c.strokeStyle = '#4a3410'; c.lineWidth = 1.2;
    c.beginPath(); c.ellipse(0, 0, len * 0.14, len * 0.07, 0, 0, 7); c.fill(); c.stroke();
    c.restore();
  }
  function spark(c, x, y, r, a) { // 총알이 맞은 자리 불꽃(피 표현 없이)
    if (a <= 0) return;
    c.save(); c.globalAlpha = a; c.strokeStyle = '#fff1a8'; c.lineWidth = Math.max(2, r * 0.12); c.lineCap = 'round';
    for (let k = 0; k < 8; k++) { const ang = k * Math.PI / 4; c.beginPath(); c.moveTo(x + Math.cos(ang) * r * 0.3, y + Math.sin(ang) * r * 0.3); c.lineTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r); c.stroke(); }
    c.restore();
  }
  function drawArrow(c, x, y, ang, len, fire) { // 화살(fire: 신기전 — 화약통과 불꽃)
    c.save(); c.translate(x, y); c.rotate(ang); c.lineCap = 'round';
    c.strokeStyle = '#2b190c'; c.lineWidth = Math.max(2, len * 0.075); c.beginPath(); c.moveTo(-len, 0); c.lineTo(0, 0); c.stroke();
    c.strokeStyle = '#b07a3e'; c.lineWidth = Math.max(1, len * 0.04); c.beginPath(); c.moveTo(-len, 0); c.lineTo(0, 0); c.stroke();
    c.fillStyle = '#d5dae3'; c.strokeStyle = '#1d2027'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(len * 0.2, 0); c.lineTo(-len * 0.02, -len * 0.08); c.lineTo(-len * 0.02, len * 0.08); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#f6f2e6';
    c.beginPath(); c.moveTo(-len, 0); c.lineTo(-len * 0.8, -len * 0.1); c.lineTo(-len * 0.7, 0); c.lineTo(-len * 0.8, len * 0.1); c.closePath(); c.fill();
    if (fire) {
      c.fillStyle = '#9b1c1c'; c.fillRect(-len * 0.34, -len * 0.07, len * 0.24, len * 0.14);
      const f = 0.8 + 0.2 * Math.sin(performance.now() / 40);
      c.fillStyle = '#ffb020'; c.beginPath(); c.moveTo(-len * 0.34, 0); c.lineTo(-len * (0.34 + 0.32 * f), -len * 0.09); c.lineTo(-len * (0.34 + 0.2 * f), 0); c.lineTo(-len * (0.34 + 0.32 * f), len * 0.09); c.closePath(); c.fill();
      c.fillStyle = '#fff1a8'; c.beginPath(); c.moveTo(-len * 0.34, 0); c.lineTo(-len * (0.34 + 0.16 * f), -len * 0.04); c.lineTo(-len * (0.34 + 0.16 * f), len * 0.04); c.closePath(); c.fill();
    }
    c.restore();
  }
  function drawStone(c, x, y, r, rot) { // 투석기 돌
    c.save(); c.translate(x, y); c.rotate(rot);
    c.fillStyle = '#868892'; c.strokeStyle = '#24262b'; c.lineWidth = Math.max(1.5, r * 0.12);
    c.beginPath();
    for (let k = 0; k < 9; k++) { const a = k * Math.PI * 2 / 9, rr = r * (0.82 + 0.18 * ((k * 37) % 5) / 4); c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#62646c'; c.beginPath(); c.arc(-r * 0.3, -r * 0.2, r * 0.22, 0, 7); c.fill(); c.beginPath(); c.arc(r * 0.35, r * 0.28, r * 0.16, 0, 7); c.fill();
    c.restore();
  }
  function puff(c, x, y, r, a, col) { // 흙먼지·연기
    if (a <= 0) return;
    c.save(); c.globalAlpha = a; c.fillStyle = col;
    for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(x + Math.cos(k * 1.7) * r * 0.75, y + Math.sin(k * 1.7) * r * 0.3 - r * 0.15, r * (0.32 + 0.08 * (k % 3)), 0, 7); c.fill(); }
    c.restore();
  }
  function blast(c, x, y, r, a) { // 신기전 폭발
    if (a <= 0) return;
    c.save(); c.globalAlpha = a;
    [['#ff6a1a', 1], ['#ffb020', 0.7], ['#fff1a8', 0.38]].forEach(([col, k]) => {
      c.fillStyle = col; c.beginPath();
      for (let i = 0; i < 16; i++) { const ang = i * Math.PI / 8, rr = r * k * (i % 2 ? 0.6 : 1); c.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); }
      c.closePath(); c.fill();
    });
    c.restore();
  }
  function word(c, text, x, y, size, fill) { // 쿵! 퍽! 펑!
    c.save(); c.font = `900 ${Math.round(size)}px "Pretendard", "Malgun Gothic", sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round';
    c.lineWidth = Math.max(3, size * 0.18); c.strokeStyle = '#3a0d0d'; c.strokeText(text, x, y);
    c.fillStyle = fill || '#ffd23f'; c.fillText(text, x, y); c.restore();
  }
  function hearts(n) { return '♥'.repeat(Math.max(0, n)) + '♡'.repeat(Math.max(0, 3 - n)); }

  // ---------- 장애물 하나 (문제 하나) ----------
  // mode: 'wait'(문제 푸는 중) | 'pass'(정답, ph 0~1) | 'hit'(오답, ph 0~1) | 'down'(쓰러져 쉬는 중)
  // 발 위치 (x, y), 키 h, reach = 땅 장애물이 기다리는 거리(화면 위쪽으로 몇 px), side = 날아오는 것이 떨어질 쪽(±1)
  // layer 'under' = 인물보다 먼저 그려요(앞쪽 땅), 'over' = 인물 위에(날아오는 것·맞은 효과)
  function hazard(c, z, x, y, h, reach, layer) {
    const { type, mode, ph, side } = z, s = h / 140;
    if (!FLY[type]) {
      // 땅: 앞에서 기다리다가 정답이면 발밑을 지나 뒤(화면 아래)로 흘러가요. 오답이면 바로 앞에 걸려 멈춰요
      const d = mode === 'pass' ? 1 - 1.75 * ph : mode === 'hit' ? Math.max(0.16, 1 - 3.5 * ph) : mode === 'down' ? 0.16 : 1;
      const gy = y - d * reach, sc = s * (1 - Math.max(0, d) * 0.35);
      if ((layer === 'under') === (d > 0)) ({ stakes: drawStakes, caltrop: drawCaltrops, wire: drawWire })[type](c, x, gy, sc);
      if (layer === 'over' && mode === 'hit' && ph > 0.22) {
        const q = (ph - 0.22) / 0.78;
        puff(c, x, y - h * 0.05, h * 0.35, 0.7 * (1 - q), type === 'stakes' ? '#c79a5e' : '#d8d2c4');
        if (q < 0.75) word(c, { stakes: '쿵!', caltrop: '앗, 따가!', wire: '앗, 걸렸다!' }[type], x + h * 0.32, y - h * 0.78, h * 0.2);
      }
      return;
    }
    // 하늘: 먼 앞쪽 하늘에서 날아와요. 정답이면 옆으로 비켜 땅에 떨어지고, 오답이면 몸에 맞아요
    const sx = x - side * h * 0.1, sy = y - h * 1.75;
    const land = { x: x + side * h * 0.55, y: y - h * 0.06 }, body = { x: x, y: y - h * 0.55 };
    const T = type === 'bullet' ? (mode === 'pass' ? 0.3 : 0.18) : mode === 'pass' ? 0.55 : 0.32;
    const arc = type === 'bullet' ? h * 0.05 : h * 0.45; // 총알은 거의 곧게 날아와요
    if (mode === 'wait') {
      if (layer === 'under') { // 조준 표시: 발밑의 붉은 과녁
        const p = 0.5 + 0.5 * Math.sin(performance.now() / 140);
        c.save(); c.strokeStyle = `rgba(255, 70, 70, ${0.55 + 0.4 * p})`; c.lineWidth = Math.max(2, h * 0.03); c.setLineDash([h * 0.06, h * 0.04]);
        c.beginPath(); c.ellipse(x, y, h * (0.34 + 0.04 * p), h * 0.09, 0, 0, 7); c.stroke(); c.restore();
      } else {
        const bob = Math.sin(performance.now() / 200) * h * 0.04;
        if (type === 'stone') drawStone(c, sx, sy + bob, h * 0.1, performance.now() / 300);
        else if (type === 'cannon' || type === 'bomb') drawBall(c, sx, sy + bob, h * 0.09, type === 'bomb');
        else if (type === 'bullet') for (let k = -1; k <= 1; k++) drawBullet(c, sx + k * h * 0.16, sy + bob, Math.PI / 2, h * 0.22);
        else for (let k = -1; k <= 1; k++) drawArrow(c, sx + k * h * 0.16, sy + bob + Math.abs(k) * h * 0.06, Math.PI / 2, h * 0.28, type === 'fire');
        word(c, '!', x, y - h * 1.08, h * 0.24, '#ff5a5a');
      }
      return;
    }
    const to = mode === 'pass' ? land : body;
    if (mode !== 'down' && ph < T) { // 날아오는 중
      const k = ph / T, px = sx + (to.x - sx) * k, py = sy + (to.y - sy) * k - Math.sin(k * Math.PI) * arc;
      const vx = to.x - sx, vy = (to.y - sy) - Math.cos(k * Math.PI) * Math.PI * arc, ang = Math.atan2(vy, vx);
      if (layer === 'under' && (type === 'stone' || type === 'cannon' || type === 'bomb')) { c.fillStyle = `rgba(0,0,0,${0.15 + 0.25 * k})`; c.beginPath(); c.ellipse(to.x, mode === 'pass' ? to.y : y, h * 0.2 * k, h * 0.05 * k, 0, 0, 7); c.fill(); }
      if (layer === 'over') {
        if (type === 'stone') drawStone(c, px, py, h * (0.07 + 0.08 * k), ph * 12);
        else if (type === 'cannon' || type === 'bomb') {
          if (type === 'cannon') for (let i = 1; i <= 4; i++) puff(c, px - Math.cos(ang) * h * 0.1 * i, py - Math.sin(ang) * h * 0.1 * i, h * 0.06, 0.12 * (5 - i), '#bdbdbd');
          drawBall(c, px, py, h * (0.06 + 0.06 * k), type === 'bomb');
        } else if (type === 'bullet') {
          for (let i = -1; i <= 1; i++) drawBullet(c, px + i * h * 0.14, py + Math.abs(i) * h * 0.05, ang, h * (0.25 + 0.2 * k));
        } else {
          if (type === 'fire') for (let i = 1; i <= 5; i++) puff(c, px - Math.cos(ang) * h * 0.09 * i, py - Math.sin(ang) * h * 0.09 * i, h * 0.06, 0.12 * (6 - i), '#cfcfcf');
          const n = type === 'fire' ? 2 : 3;
          for (let i = 0; i < n; i++) drawArrow(c, px + (i - (n - 1) / 2) * h * 0.13, py + (i % 2) * h * 0.06, ang, h * (0.18 + 0.12 * k), type === 'fire');
        }
      }
      return;
    }
    const q = mode === 'down' ? 1 : (ph - T) / (1 - T); // 떨어진 뒤 0→1
    if (mode === 'pass' || (mode === 'down' && (type === 'stone' || type === 'cannon'))) { // 옆 땅에 떨어진 것
      const L = mode === 'down' ? { x: x + side * h * 0.45, y: y } : land;
      if (type === 'bomb') { // 비격진천뢰: 옆에 떨어져 잠깐 뒤 터져요
        if (layer === 'under' && q < 0.35) drawBall(c, L.x, L.y - h * 0.07, h * 0.1, true);
        if (layer === 'over' && q >= 0.35) { blast(c, L.x, L.y - h * 0.15, h * 0.4, 1 - (q - 0.35) / 0.65); if (q < 0.8) word(c, '펑!', L.x, L.y - h * 0.5, h * 0.2, '#ffefa0'); }
        return;
      }
      if (type === 'bullet') { // 빗나간 총알이 땅에 튀어요
        if (layer === 'over') for (let i = 0; i < 3; i++) puff(c, L.x + (i - 1) * h * 0.18, L.y - i * h * 0.04, h * 0.12, 0.6 * (1 - q), '#d8cdb5');
        return;
      }
      if (layer === 'under') {
        if (type === 'stone') { drawStone(c, L.x, L.y - h * 0.08, h * 0.12, 0.6); }
        else if (type === 'cannon') { drawBall(c, L.x, L.y - h * 0.08, h * 0.1, false); }
        else if (type === 'arrows') for (let i = -1; i <= 1; i++) drawArrow(c, L.x + i * h * 0.1, L.y - h * 0.02 + (i & 1) * h * 0.03, 1.1 + i * 0.12, h * 0.22, false);
        else puff(c, L.x, L.y - h * 0.05, h * 0.18, 0.6 * (1 - q), '#3b3b3b');
      } else {
        puff(c, L.x, L.y, h * 0.3, 0.6 * (1 - q * 1.6), type === 'fire' ? '#ff9a3c' : '#d8cdb5');
      }
      return;
    }
    if (layer !== 'over') return;
    // 맞았어요
    if (type === 'bullet') {
      spark(c, x + side * h * 0.08, y - h * 0.6, h * 0.22 * (0.6 + 0.4 * q), 1 - q);
      if (q < 0.8) word(c, '탕!', x + h * 0.32, y - h * 0.88, h * 0.24, '#ffefa0');
    } else if (type === 'bomb') {
      blast(c, x, y - h * 0.45, h * 0.5 * (0.6 + 0.4 * q), 1 - q);
      puff(c, x, y - h * 0.75, h * 0.4, 0.55 * (1 - q), '#555');
      if (q < 0.8) word(c, '콰광!', x + h * 0.32, y - h * 0.9, h * 0.22, '#ffefa0');
    } else if (type === 'stone' || type === 'cannon') {
      if (type === 'cannon') blast(c, x, y - h * 0.4, h * 0.3, Math.max(0, 1 - q * 2.5));
      puff(c, x, y - h * 0.3, h * 0.5, 0.75 * (1 - q), '#cfc6b3');
      const by = y - h * 0.08 - Math.max(0, 1 - q * 3) * h * 0.4;
      if (type === 'cannon') drawBall(c, x + side * h * 0.38, by, h * 0.1, false); else drawStone(c, x + side * h * 0.38, by, h * 0.12, 0.6 + q);
      if (q < 0.8) word(c, type === 'cannon' ? '쾅!' : '쿵!', x + h * 0.3, y - h * 0.85, h * 0.24);
    } else if (type === 'arrows') {
      drawArrow(c, x + h * 0.12, y - h * 0.62, 1.2, h * 0.28, false); // 등에 꽂힌 화살(옷에 걸린 것처럼)
      if (q < 0.8) word(c, '퍽!', x + h * 0.32, y - h * 0.85, h * 0.24);
    } else {
      blast(c, x, y - h * 0.5, h * 0.42 * (0.6 + 0.4 * q), 1 - q);
      puff(c, x, y - h * 0.75, h * 0.35, 0.5 * (1 - q), '#555');
      if (q < 0.8) word(c, '펑!', x + h * 0.32, y - h * 0.88, h * 0.24, '#ffefa0');
    }
  }
  // 인물의 움직임: 땅은 뛰어넘고, 하늘은 옆으로 비켜요. 맞으면 흔들려요
  function motion(z, h) {
    if (!z) return { lift: 0, dx: 0, rot: 0 };
    const { type, mode, ph, side } = z;
    if (mode === 'pass') {
      if (!FLY[type]) return { lift: Math.sin(clamp((ph - 0.12) / 0.7) * Math.PI) * h * 0.5, dx: 0, rot: 0 };
      const k = Math.sin(clamp(ph / 0.8) * Math.PI);
      return { lift: k * h * 0.12, dx: -side * k * h * 0.34, rot: -side * k * 0.14 };
    }
    if (mode === 'hit') {
      const t0 = type === 'bullet' ? 0.18 : FLY[type] ? 0.32 : 0.22;
      if (ph < t0) return { lift: 0, dx: 0, rot: 0 };
      const q = (ph - t0) / (1 - t0);
      return { lift: 0, dx: Math.sin(q * 40) * h * 0.06 * (1 - q), rot: -0.25 * Math.sin(q * Math.PI) };
    }
    return { lift: 0, dx: 0, rot: 0 };
  }

  // 인물 하나(뒷모습): 발 위치(x, y), 키 h, mv = motion(), st = { t, down, seed }
  function drawRunner(c, r, x, y, h, mv, st) {
    const img = heroImg(r.hero);
    const bob = st.down ? 0 : Math.abs(Math.sin(st.t * 9 + st.seed)) * h * 0.05;
    const rot = st.down ? 0 : mv.rot; // 쓰러짐은 눕히지 않고 주저앉혀요(전투 장면에서 죽은 것처럼 보이지 않게)
    c.fillStyle = 'rgba(0,0,0,.32)';
    c.beginPath(); c.ellipse(x + mv.dx, y, h * 0.26 * (1 - mv.lift / h * 0.6), h * 0.06, 0, 0, Math.PI * 2); c.fill();
    c.save();
    c.translate(x + mv.dx, y - mv.lift - bob);
    c.rotate(rot);
    if (st.down) { c.globalAlpha = 0.7; c.scale(1.08, 0.8); }
    if (img.complete && img.naturalWidth) c.drawImage(img, -h / 2, -h, h, h);
    c.restore();
    if (st.down) { c.font = `${Math.round(h * 0.22)}px sans-serif`; c.textAlign = 'center'; c.fillText('💫', x + Math.sin(st.t * 5) * h * 0.12, y - h * 0.9); }
  }

  // 길(돌길): 지평선(hy)에서 아래로 넓어지고, 가로줄이 화면 쪽으로 흘러와 앞으로 달리는 느낌을 줘요
  // 어두운 청회색이라 알록달록한 인물이 잘 보이고, 양쪽 밝은 테두리로 길과 배경이 갈려요
  function drawRoad(c, W, H, hy, t, moving) {
    const topW = W * 0.16, botW = W * 1.25;
    const g = c.createLinearGradient(0, hy, 0, H);
    g.addColorStop(0, 'rgba(96, 104, 120, .93)'); g.addColorStop(1, 'rgba(52, 58, 72, .95)');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(W / 2 - topW / 2, hy); c.lineTo(W / 2 + topW / 2, hy); c.lineTo(W / 2 + botW / 2, H); c.lineTo(W / 2 - botW / 2, H); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(245, 232, 196, .85)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(W / 2 - topW / 2, hy); c.lineTo(W / 2 - botW / 2, H); c.moveTo(W / 2 + topW / 2, hy); c.lineTo(W / 2 + botW / 2, H); c.stroke();
    c.strokeStyle = 'rgba(255, 255, 255, .13)';
    for (let k = 0; k < 10; k++) {
      const f = (((k / 10) + (moving ? t * 0.5 : 0)) % 1 + 1) % 1, p = f * f, y = hy + (H - hy) * p, w = topW + (botW - topW) * p;
      c.lineWidth = 1 + p * 5;
      c.beginPath(); c.moveTo(W / 2 - w / 2, y); c.lineTo(W / 2 + w / 2, y); c.stroke();
    }
    return y => topW + (botW - topW) * ((y - hy) / (H - hy)); // 이 높이에서 길 너비
  }

  // 정답(칸 증가)·오답(fx)을 보고 지금 장애물 장면을 정해요
  function tracker() {
    const mem = {};
    return (r, now, waiting, down) => {
      const m = mem[r.uid] || (mem[r.uid] = { pos: r.pos, jumpAt: 0, fxAt: (r.fx && r.fx.at) || 0, crashAt: 0, n: 0, passType: 'stakes', passSide: 1, tn: -1, type: '' });
      // 장애물 하나는 나타날 때 정해 두어요(기다리는 사이 시대가 바뀌어도 눈앞 장애물이 갑자기 바뀌지 않게)
      const cur = () => { if (m.tn !== m.n) { m.tn = m.n; m.type = SET[(hash(r.uid) + m.n) % SET.length]; } return m.type; }, side = () => ((hash(r.uid) >> 3) + m.n) % 2 ? 1 : -1;
      if (r.pos > m.pos) { m.jumpAt = now; m.passType = cur(); m.passSide = side(); m.n++; } // 넘은 장애물을 기억하고 다음 문제로
      m.pos = r.pos;
      if (r.fx && r.fx.at && r.fx.at !== m.fxAt) {
        m.fxAt = r.fx.at;
        if (r.fx.type === 'crash' || r.fx.type === 'down') m.crashAt = now;
      }
      if (now - m.jumpAt < PASS) return { type: m.passType, side: m.passSide, mode: 'pass', ph: (now - m.jumpAt) / PASS };
      if (now - m.crashAt < HIT) return { type: cur(), side: side(), mode: 'hit', ph: (now - m.crashAt) / HIT };
      if (down) return { type: cur(), side: side(), mode: 'down', ph: 1 };
      if (waiting) return { type: cur(), side: side(), mode: 'wait', ph: 0 };
      return null;
    };
  }

  function canvasIn(host, cls) {
    const cv = document.createElement('canvas');
    cv.className = cls;
    host.appendChild(cv);
    return cv;
  }
  function fit(cv) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    return { c, W, H };
  }

  // ---------- 선생님 큰 화면 ----------
  // 꼭짓점 대형(뒷모습, 북쪽으로 달려가요): 1등이 길 끝 쪽 꼭짓점, 2·3등이 그 뒤 양옆에 크게,
  // 4등부터는 사이를 띄우고 줄마다 한 명씩 늘며 화면 쪽으로 작게 서요(겹치지 않게)
  // list: [{ uid, nick, hero, pos, lives, fx, frozenUntil, done }] / opts: { now, secret }
  function create(host) {
    const cv = canvasIn(host, 'run-canvas');
    const track = tracker(), t0 = performance.now();
    return {
      frame(list, opts) {
        const { c, W, H } = fit(cv);
        const now = opts.now, t = (performance.now() - t0) / 1000;
        useStage(opts.meta, now);
        const hy = H * 0.24;
        const roadW = drawRoad(c, W, H, hy, t, true);
        if (!list.length) return;
        // 순위 차례(순위 비밀 동안은 섞어서 자리로 순위를 알 수 없게)
        const order = list.slice().sort(opts.secret ? (a, b) => hash(a.uid) - hash(b.uid)
          : (a, b) => (b.done - a.done) || (b.pos - a.pos) || (a.uid < b.uid ? -1 : 1));
        let rows = 0;
        for (let k = 0, n = 0; n < order.length; k++) { n += k + 1; rows = k + 1; }
        const slots = [];
        order.forEach((r, i) => {
          let k = 0, first = 0;
          while (first + k + 1 <= i) { first += k + 1; k++; }
          const j = i - first, m = Math.min(k + 1, order.length - first); // 이 줄의 몇 번째, 이 줄 사람 수
          const top3 = i < 3 && !opts.secret;
          const q = k < 2 ? k * 0.12 : 0.34 + 0.66 * (rows > 3 ? (k - 2) / (rows - 3) : 0); // 0 꼭짓점 → 1 맨 뒷줄
          const y = hy + (H * 0.86 - hy) * (0.3 + 0.7 * q);
          const h = H * (k < 2 ? 0.25 : 0.1 + 0.07 * q);
          // 선두 둘째 줄은 망토·소매가 넓은 그림도 겹치지 않게 길 밖까지 조금 벌려요
          const x = W / 2 + (j - (m - 1) / 2) * (k === 1 ? h * 1.15 : Math.min(roadW(y) * 0.9 / Math.max(m, 1), h * 0.95));
          slots.push({ r, x, y, h, top3, i });
        });
        // 먼 쪽부터 그려요
        slots.sort((a, b) => a.y - b.y).forEach(({ r, x, y, h, top3, i }) => {
          const down = r.fx && r.fx.type === 'down' && now < (r.frozenUntil || 0);
          const z = track(r, now, false, down), mv = motion(z, h);
          if (z) hazard(c, z, x, y, h, h * 0.7, 'under');
          if (top3) { c.fillStyle = 'rgba(255, 214, 64, .45)'; c.beginPath(); c.ellipse(x, y, h * 0.42, h * 0.11, 0, 0, Math.PI * 2); c.fill(); }
          drawRunner(c, r, x, y, h, mv, { t, down, seed: hash(r.uid) % 7 });
          if (z) hazard(c, z, x, y, h, h * 0.7, 'over');
          // 이름표는 선두 10명만(겹치지 않게), 나머지는 하트만
          const fs = Math.max(10, Math.round(h * (top3 ? 0.1 : 0.13)));
          const far = opts.secret || i >= 10;
          c.textAlign = 'center';
          c.font = `bold ${fs}px "Pretendard", "Malgun Gothic", sans-serif`;
          const label = far ? '' : (top3 ? ['🥇 ', '🥈 ', '🥉 '][i] : '') + (r.done && !opts.secret ? '🏁 ' : '') + r.nick;
          const tw = c.measureText(label).width + fs;
          const ty = y - h * 0.86 - mv.lift - fs * 0.2;
          if (!far) {
            c.fillStyle = top3 ? 'rgba(120, 70, 0, .88)' : 'rgba(15, 18, 30, .78)';
            c.beginPath(); c.roundRect(x - tw / 2, ty - fs * 2.1, tw, fs * 2.2, fs * 0.4); c.fill();
            c.fillStyle = '#fff'; c.fillText(label, x, ty - fs * 1.05);
          }
          c.font = `${fs}px sans-serif`; c.lineWidth = 3; c.strokeStyle = 'rgba(20, 10, 14, .8)';
          const hs = hearts(down ? 0 : r.lives == null ? 3 : r.lives);
          c.strokeText(hs, x, ty - fs * 0.05); c.fillStyle = '#ff5a6e'; c.fillText(hs, x, ty - fs * 0.05);
        });
      },
      destroy() { cv.remove(); }
    };
  }

  // ---------- 학생 휴대폰 왼쪽 위: 나 혼자 달려요(뒤에서 따라가며 봐요) ----------
  // get() => { uid, hero, pos, lives, fx, frozenUntil, waiting(문제가 떠 있음), now }
  function mini(host, get) {
    host.innerHTML = '';
    const cv = canvasIn(host, 'run-mini');
    const track = tracker(), t0 = performance.now();
    let raf = 0;
    function loop() {
      raf = requestAnimationFrame(loop);
      if (!cv.isConnected) { cancelAnimationFrame(raf); return; }
      const r = get();
      if (!r) return;
      const { c, W, H } = fit(cv);
      if (!W) return;
      const t = (performance.now() - t0) / 1000, now = r.now;
      const down = r.fx && r.fx.type === 'down' && now < (r.frozenUntil || 0);
      const stopped = down || now < (r.frozenUntil || 0);
      const hy = H * 0.34, st = useStage(r.meta, now);
      c.fillStyle = '#9fd3f0'; c.fillRect(0, 0, W, hy);
      c.fillStyle = '#7fb069'; c.fillRect(0, hy, W, H);
      drawRoad(c, W, H, hy, stopped ? 0 : t, !stopped);
      // 지금 지나는 시대 이름(배경 그림은 휴대폰 데이터를 아끼려고 큰 화면에만)
      c.textAlign = 'right'; c.font = `bold ${Math.round(H * 0.075)}px "Pretendard", "Malgun Gothic", sans-serif`;
      c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,.85)'; c.strokeText(st.era, W - 8, H * 0.12);
      c.fillStyle = '#16324f'; c.fillText(st.era, W - 8, H * 0.12);
      // 인물은 작게 아래쪽에: 앞에서 기다리는 장애물이 머리 위로 보여요
      const h = H * 0.4, x = W / 2, y = H * 0.97;
      const z = track(r, now, r.waiting, down), mv = motion(z, h);
      if (z) hazard(c, z, x, y, h, (y - hy) * 0.85, 'under');
      drawRunner(c, r, x, y, h, mv, { t, down, seed: 1 });
      if (z) hazard(c, z, x, y, h, (y - hy) * 0.85, 'over');
      c.textAlign = 'left';
      c.font = `${Math.round(H * 0.12)}px sans-serif`;
      c.fillStyle = '#ff3d55';
      c.fillText(hearts(down ? 0 : r.lives == null ? 3 : r.lives), 8, H * 0.15);
      if (down) {
        c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = `bold ${Math.round(H * 0.11)}px sans-serif`;
        c.fillText(`${Math.ceil((r.frozenUntil - now) / 1000)}초 뒤 다시 일어나요`, W / 2, H * 0.3);
      }
    }
    loop();
  }

  window.RUNVIEW = { create, mini, hearts, stage, STAGES, draw: { hazard, motion, drawRunner, drawRoad, HAZ, ERA_HAZ, NAME } }; // draw: 장애물 미리보기(run-preview)용
})();
