/* 큰 화면 소리: 브라우저에서 바로 만드는 효과음, 노랫말 있는 노래(mp3)와 예전 배경 음악 */
(function () {
  let ctx = null, master = null, bgmTimer = null;
  let muted = false;
  try { muted = localStorage.getItem('hkr-muted') === '1'; } catch (e) { /* 저장 공간을 못 쓰면 소리 켬 */ }

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      // 아이폰이 무음 모드여도 배경 음악이 들리게(지원하는 iOS만)
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 무시 */ }
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
    }
    // 아이폰은 전화·다른 앱 소리에 끊기면 'interrupted'가 돼요. 돌고 있지 않으면 늘 다시 깨워요
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, start, dur, type, vol) {
    const c = ensure();
    if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, c.currentTime + start);
    g.gain.setValueAtTime(0.0001, c.currentTime + start);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, c.currentTime + start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
    o.connect(g); g.connect(master);
    o.start(c.currentTime + start);
    o.stop(c.currentTime + start + dur + 0.05);
  }
  function sweep(f1, f2, dur, type, vol) {
    const c = ensure();
    if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sawtooth';
    o.frequency.setValueAtTime(f1, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(f2, c.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.15, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(g); g.connect(master);
    o.start(); o.stop(c.currentTime + dur + 0.05);
  }

  const FX = {
    count: () => tone(660, 0, 0.18, 'square', 0.2),
    go: () => { tone(880, 0, 0.12); tone(1175, 0.12, 0.3); },
    boost1: () => sweep(300, 900, 0.25, 'triangle', 0.2),
    boost2: () => { sweep(300, 1200, 0.3, 'triangle', 0.22); sweep(400, 1400, 0.3, 'square', 0.06); },
    shield: () => { tone(988, 0, 0.1, 'triangle'); tone(1319, 0.08, 0.2, 'triangle'); },
    block: () => { tone(1568, 0, 0.08, 'square', 0.15); tone(1175, 0.06, 0.15, 'square', 0.12); },
    balloon: () => { sweep(900, 200, 0.18, 'sine', 0.3); tone(140, 0.12, 0.25, 'triangle', 0.25); },
    lightning: () => { sweep(2000, 80, 0.45, 'sawtooth', 0.25); },
    turbo: () => { sweep(200, 1600, 0.6, 'sawtooth', 0.12); sweep(300, 1800, 0.6, 'triangle', 0.2); },
    star: () => { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, i * 0.06, 0.12, 'triangle', 0.14)); },
    caltrop: () => { tone(1800, 0, 0.05, 'square', 0.15); sweep(700, 150, 0.25, 'sawtooth', 0.15); },
    thunder: () => { sweep(120, 40, 0.6, 'sawtooth', 0.3); sweep(2400, 100, 0.35, 'square', 0.12); },
    fuel: () => sweep(220, 70, 0.4, 'sawtooth', 0.12),
    ink: () => sweep(500, 120, 0.3, 'sine', 0.2),
    finish: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.1, 0.22, 'square', 0.16)); },
    end: () => { [1175, 988, 784, 1047].forEach((f, i) => tone(f, i * 0.16, 0.3, 'triangle', 0.22)); },
    join: () => tone(1047, 0, 0.12, 'triangle', 0.15),
    firework: () => { sweep(300, 1500, 0.22, 'triangle', 0.06); tone(1760 + Math.random() * 600, 0.22, 0.08, 'square', 0.04); },
    tick: () => { tone(1568, 0, 0.05, 'square', 0.12); tone(784, 0.06, 0.05, 'square', 0.08); }
  };

  // ---------- 배경 음악 (대기실, 레이스) ----------
  // 음원 파일 없이 브라우저가 그 자리에서 만드는 K-pop 걸그룹 댄스풍 창작곡이라 저작권 문제가 없습니다.
  //  - 대기실과 레이스 모두 10곡(118~130BPM): 묵직한 베이스, 탁 튀는 스네어, 금관 신스 후렴, "헤이!" 함성, 댄스 브레이크
  //  - 대기실에 상큼 팝 10곡, 레이스에 감성 EDM 10곡을 더해 모두 20곡씩(아래 POP_SONGS, EDM_SONGS)
  //  - 레이스는 6BPM 더 빠르게, 마지막 30초는 더 빨라지고 하이햇이 촘촘해지며 마디 끝에 손뼉 연타
  const m = n => 440 * Math.pow(2, (n - 69) / 12);
  let song = null, hot = 0, nextTime = 0, step = 0, noiseBuf = null, bus = null;

  function at(freq, time, dur, type, vol, attack) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(vol, time + (attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(g); g.connect(bus);
    o.start(time); o.stop(time + dur + 0.05);
  }
  function kick(time, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, time);
    o.frequency.exponentialRampToValueAtTime(42, time + 0.11);
    g.gain.setValueAtTime(vol || 0.55, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
    o.connect(g); g.connect(bus);
    o.start(time); o.stop(time + 0.22);
  }
  function noiseBuffer() {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
  }
  function noise(time, dur, vol, cutoff, type) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuffer();
    f.type = type || 'highpass'; f.frequency.value = cutoff;
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(time); s.stop(time + dur + 0.02);
  }
  function clap(time, vol) {
    [0, 0.012, 0.024].forEach(d => noise(time + d, 0.09, vol, 1200, 'bandpass'));
  }
  function bell(n, time, vol) {
    at(m(n), time, 0.5, 'sine', vol);
    at(m(n + 12), time, 0.25, 'sine', vol * 0.35);
  }

  // ---------- 곡 만들기 ----------
  // 화음 진행, 리듬(그루브), 베이스와 신스 자리, 멜로디 씨앗(seed)을 정하면 곡 하나가 됩니다.
  // 모두 이 프로그램이 만든 창작곡이라 저작권 걱정이 없습니다.
  const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  function chordOf(name) {
    const mt = /^([A-G][#b]?)(.*)$/.exec(name);
    const root = 48 + NOTE[mt[1]];
    const iv = { m: [0, 3, 7], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], 7: [0, 4, 7, 10], '': [0, 4, 7] }[mt[2]] || [0, 4, 7];
    return { bass: root - 12, notes: iv.map(x => root + 12 + x) };
  }
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // 화음에 맞는 음으로 멜로디를 만들고, 3마디째는 1마디를 되풀이해 귀에 남게 합니다
  function makeHook(chords, seed, rhythm) {
    const r = rng(seed), hook = {}, bars = [];
    for (let b = 0; b < 4; b++) {
      const tones = chords[b].notes.map(n => n + 12);
      let last = tones[0];
      bars[b] = rhythm.map(() => {
        const n = r() < 0.72 ? tones[Math.floor(r() * tones.length)] : last + (r() < 0.5 ? 2 : -2);
        last = n;
        return n;
      });
    }
    bars[2] = bars[0].map(n => n + (chords[2].notes[0] - chords[0].notes[0]));
    bars.forEach((ns, b) => rhythm.forEach((st, k) => { hook[b * 16 + st] = ns[k]; }));
    return hook;
  }
  // ---------- K-pop 댄스 소리 재료 ----------
  // 펌핑 화음: 박자마다 소리가 '훅' 빨려 들었다가 부풀어 오르는 출렁임(사이드체인 느낌)
  function pumpChord(notes, time, sd, vol, cutoff) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff || 2400, time); f.Q.value = 1.2;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(vol, time + sd * 1.3);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, time + sd * 3.2);
    g.gain.exponentialRampToValueAtTime(0.0001, time + sd * 3.95);
    f.connect(g); g.connect(bus);
    notes.forEach(n => [-12, 0, 12].forEach(det => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(m(n), time); o.detune.value = det;
      o.connect(f); o.start(time); o.stop(time + sd * 4);
    }));
  }
  // 톡톡 튀는 플럭(아르페지오용)
  function pluck(n, time, vol, wave) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = wave || 'square'; o.frequency.setValueAtTime(m(n), time);
    f.type = 'lowpass'; f.frequency.setValueAtTime(4200, time); f.frequency.exponentialRampToValueAtTime(500, time + 0.16);
    g.gain.setValueAtTime(vol, time); g.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    o.connect(f); f.connect(g); g.connect(bus);
    o.start(time); o.stop(time + 0.2);
  }
  // 빌드업 상승음: 쉬익- 하고 점점 높아지는 소리
  function riser(time, dur) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuffer(); s.loop = true;
    f.type = 'bandpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(400, time); f.frequency.exponentialRampToValueAtTime(9000, time + dur);
    g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(0.09, time + dur * 0.95); g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(time); s.stop(time + dur + 0.02);
  }
  function crash(time) { noise(time, 1.4, 0.07, 4500); }
  // 묵직한 베이스: 아래를 받치는 사인파 + 살짝 거친(찌그러뜨린) 톱니파. glide: 808처럼 음이 미끄러져 내려가요
  let grit = null;
  function gritBus() {
    if (!grit) {
      grit = ctx.createWaveShaper();
      const c = new Float32Array(1024);
      for (let k = 0; k < c.length; k++) c[k] = Math.tanh((k / 511.5 - 1) * 3);
      grit.curve = c;
      const g = ctx.createGain(); g.gain.value = 0.55;
      grit.connect(g); g.connect(bus);
    }
    return grit;
  }
  function heavyBass(n, time, dur, vol, glide) {
    const sub = ctx.createOscillator(), sg = ctx.createGain();
    sub.type = 'sine'; sub.frequency.setValueAtTime(m(n), time);
    if (glide) sub.frequency.exponentialRampToValueAtTime(m(n - 5), time + dur);
    sg.gain.setValueAtTime(vol * 1.6, time); sg.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    sub.connect(sg); sg.connect(bus); sub.start(time); sub.stop(time + dur + 0.05);
    const saw = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    saw.type = 'sawtooth'; saw.frequency.setValueAtTime(m(n + 12), time);
    f.type = 'lowpass'; f.frequency.setValueAtTime(1400, time); f.frequency.exponentialRampToValueAtTime(260, time + dur);
    g.gain.setValueAtTime(vol, time); g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    saw.connect(f); f.connect(g); g.connect(gritBus()); saw.start(time); saw.stop(time + dur + 0.05);
  }
  // 탁 튀는 스네어: 몸통(짧은 톤) + 쉭 소리
  function snare(time, vol) {
    noise(time, 0.17, vol, 1800, 'bandpass');
    noise(time, 0.06, vol * 0.6, 5000);
    at(190, time, 0.08, 'triangle', vol * 0.9);
  }
  // 금관처럼 빵! 하고 터지는 신스 훅
  function brass(n, time, dur, vol, wave) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(700, time); f.frequency.exponentialRampToValueAtTime(3800, time + 0.04); f.frequency.exponentialRampToValueAtTime(1300, time + dur);
    g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(vol, time + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    f.connect(g); g.connect(bus);
    [[wave || 'sawtooth', -7], ['square', 7]].forEach(([w, det]) => {
      const o = ctx.createOscillator();
      o.type = w; o.frequency.setValueAtTime(m(n), time); o.detune.value = det;
      o.connect(f); o.start(time); o.stop(time + dur + 0.05);
    });
  }
  // "헤이!" 하고 외치는 듯한 짧은 함성
  function hey(time, vol) {
    noise(time, 0.13, vol, 950, 'bandpass');
    noise(time + 0.005, 0.11, vol * 0.7, 2300, 'bandpass');
    at(330, time, 0.1, 'sawtooth', vol * 0.25);
  }

  // ---------- 곡 짜임(16마디) ----------
  // 1~4 벌스: 킥·스네어·묵직한 베이스로 그루브, 플럭이 살짝
  // 5~6 프리코러스: 4박 킥, 아르페지오, 상승음, 6마디째 스네어 연타
  // 7~14 코러스: 심벌과 함께 터지는 베이스, 펌핑 화음, 금관 신스 후렴, "헤이!" 함성
  // 15~16 댄스 브레이크: 반으로 느려진 북, 촘촘히 구르는 하이햇, 808처럼 미끄러지는 베이스, 신스 끊어 치기
  // groove(베이스 리듬): bounce, drive, swing, tropical
  const BASS = {
    bounce: [0, 3, 6, 10, 12],
    drive: [0, 2, 3, 6, 8, 10, 11, 14],
    swing: [0, 3, 7, 8, 11, 14],
    tropical: [0, 3, 6, 8, 11, 14]
  };
  function makeSong(def) {
    const chords = def.prog.map(chordOf), bassSteps = BASS[def.groove];
    const hook = makeHook(chords, def.seed, def.rhythm);
    const plk = def.groove === 'tropical' ? 'triangle' : 'square';
    return {
      name: def.name, bpm: def.bpm, bpmHot: def.hot || def.bpm + 10,
      step(s, t, sd) {
        const bar = Math.floor(s / 16) % 16, i = s % 16, ch = chords[bar % 4], h = hook[s % 64];
        const part = bar < 4 ? 'verse' : bar < 6 ? 'pre' : bar < 14 ? 'chorus' : 'break';
        if (part === 'break') {
          // 댄스 브레이크(반으로 느려진 느낌)
          if (i === 0 || i === 3 || i === 10) kick(t, 0.62);
          if (i === 8) { snare(t, 0.26); hey(t, 0.1); }
          noise(t, 0.025, 0.035, 8500);
          if (i >= 12 || (bar === 15 && i >= 8)) noise(t + sd / 2, 0.02, 0.03, 9000);   // 하이햇 구르기
          if (i === 0 || i === 10) heavyBass(ch.bass, t, sd * (i === 0 ? 9 : 6), 0.1, true);
          if (i === 0 || i === 6 || i === 11) ch.notes.forEach(n => brass(n + 12, t, 0.16, 0.022, def.lead));
          if (bar === 15 && i === 8) riser(t, sd * 8);
          return;
        }
        // 북
        const lastPre = bar === 5;
        if (part === 'verse') { if (i === 0 || i === 8 || i === def.kickExtra) kick(t, 0.55); }
        else if (i % 4 === 0 && !(lastPre && i >= 12)) kick(t, part === 'chorus' ? 0.62 : 0.5);
        if (i === 4 || i === 12) { snare(t, part === 'chorus' ? 0.24 : 0.18); if (part === 'chorus') clap(t, 0.16); }
        if (lastPre && i >= 8) snare(t, 0.05 + (i - 8) * 0.025);
        if (bar === 4 && i === 0) riser(t, sd * 32);
        if (bar === 6 && i === 0) crash(t);
        // 하이햇
        if (part === 'chorus') { if (i % 4 === 2) noise(t, 0.08, 0.07, 6500); else noise(t, 0.025, 0.03, 8500); }
        else if (i % 2 === 0) noise(t, 0.025, 0.035, 8500);
        if (hot && i >= 12 && bar % 2 === 1) clap(t, 0.12);   // 마지막 30초: 마디 끝 손뼉 연타
        // 베이스
        if (bassSteps.includes(i) && !(lastPre && i >= 8)) heavyBass(ch.bass + (i % 8 === 6 ? 12 : 0), t, sd * 1.7, part === 'chorus' ? 0.1 : 0.075);
        if (part === 'chorus') {
          if (i % 4 === 0) pumpChord(ch.notes, t, sd, 0.032, def.cutoff);
          if (h) { brass(h, t, sd * 1.6, 0.045, def.lead); at(m(h + 12), t, sd * 1.2, 'sine', 0.025); }
          if (def.chant && i === 14 && bar % 2 === 1) hey(t, 0.12);
        } else if (part === 'pre') {
          pluck(ch.notes[i % ch.notes.length] + (i >= 8 ? 24 : 12), t, 0.04, plk);
        } else if (i % 4 === 3) pluck(ch.notes[(i >> 2) % ch.notes.length] + 12, t, 0.035, plk);
      }
    };
  }

  // ---------- 상큼 팝(대기실): 통통 튀는 걸그룹 팝 느낌 ----------
  // 맑은 종소리 멜로디 + "아·이·오" 같은 짧은 목소리 소리(보컬 찹), 손가락 튕기는 소리, 통통 튀는 킥
  const VOWEL = { a: [800, 1200], i: [300, 2300], o: [450, 800], e: [520, 1850], u: [350, 900] };
  function chop(n, time, dur, vol, vowel) {
    const [f1, f2] = VOWEL[vowel] || VOWEL.a, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(m(n) * 0.94, time); o.frequency.exponentialRampToValueAtTime(m(n), time + 0.035); // 살짝 끌어올리는 귀여운 발음
    g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(vol, time + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    [[f1, 9, 1], [f2, 12, 0.55]].forEach(([fq, q, lv]) => {
      const f = ctx.createBiquadFilter(), fg = ctx.createGain();
      f.type = 'bandpass'; f.frequency.value = fq; f.Q.value = q; fg.gain.value = lv * 5;
      o.connect(f); f.connect(fg); fg.connect(g);
    });
    g.connect(bus); o.start(time); o.stop(time + dur + 0.05);
  }
  function snap(time, vol) { noise(time, 0.05, vol, 2600, 'bandpass'); noise(time, 0.02, vol * 0.7, 7000); }
  function glock(n, time, vol) { at(m(n), time, 0.35, 'sine', vol); at(m(n) * 2.76, time, 0.12, 'sine', vol * 0.3); }
  function softPad(notes, time, dur, vol) {
    notes.forEach(n => [[0, 'triangle'], [7, 'sine']].forEach(([det, w]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = w; o.frequency.setValueAtTime(m(n), time); o.detune.value = det;
      g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(vol, time + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      o.connect(g); g.connect(bus); o.start(time); o.stop(time + dur + 0.05);
    }));
  }
  function makePop(def) {
    const chords = def.prog.map(chordOf), hook = makeHook(chords, def.seed, def.rhythm), vow = def.vowels || ['a', 'i', 'o', 'e'];
    return {
      name: def.name, tag: '상큼 팝', bpm: def.bpm, bpmHot: def.bpm + 10,
      step(s, t, sd) {
        const bar = Math.floor(s / 16) % 16, i = s % 16, ch = chords[bar % 4], h = hook[s % 64];
        const part = bar < 4 ? 'verse' : bar < 6 ? 'pre' : bar < 14 ? 'chorus' : 'bridge';
        // 북: 벌스는 통통, 후렴은 튀는 바운스(0·3·6·10·13), 브리지는 비워 두고 손가락 소리만
        if (part === 'verse' && (i === 0 || i === 7 || i === 10)) kick(t, 0.5);
        if (part === 'pre' && i % 4 === 0 && !(bar === 5 && i >= 12)) kick(t, 0.5);
        if (part === 'chorus' && [0, 3, 6, 10, 13].includes(i)) kick(t, 0.58);
        if (part === 'bridge' && bar === 15 && i >= 8 && i % 2 === 0) kick(t, 0.3 + (i - 8) * 0.04);
        if (i === 4 || i === 12) { if (part === 'chorus') { clap(t, 0.16); snare(t, 0.12); } else snap(t, 0.12); }
        if (bar === 5 && i >= 8) snare(t, 0.05 + (i - 8) * 0.022);
        if (bar === 4 && i === 0) riser(t, sd * 32);
        if (bar === 6 && i === 0) crash(t);
        if (i % 2 === 0) noise(t, 0.02, part === 'chorus' ? 0.04 : 0.03, 9000);
        // 베이스: 동글동글한 소리로 통통
        if (part !== 'bridge' && [0, 3, 6, 8, 11, 14].includes(i)) heavyBass(ch.bass + (i === 6 || i === 14 ? 12 : 0), t, sd * 1.4, part === 'chorus' ? 0.08 : 0.06);
        if (part === 'bridge' && i === 0) heavyBass(ch.bass, t, sd * 12, 0.07, true);
        // 화음: 부드러운 패드, 후렴은 박자마다 출렁
        if (i === 0 && part !== 'chorus') softPad(ch.notes, t, sd * 16, part === 'bridge' ? 0.03 : 0.022);
        if (part === 'chorus' && i % 4 === 0) pumpChord(ch.notes, t, sd, 0.022, 2000);
        if (part === 'chorus' && i % 4 === 2) ch.notes.forEach(n => pluck(n + 12, t, 0.016, 'triangle'));
        // 멜로디: 종소리 + 보컬 찹(후렴), 벌스는 종소리만 살짝, 프리는 반짝이 아르페지오
        if (part === 'chorus' && h) { glock(h + 12, t, 0.05); chop(h, t, sd * 1.5, 0.05, vow[(s >> 1) % vow.length]); }
        else if (part === 'verse' && h && i % 4 !== 1) glock(h + 12, t, 0.028);
        else if (part === 'pre') glock(ch.notes[i % ch.notes.length] + 24, t, 0.026);
        else if (part === 'bridge' && h && i < 12) chop(h, t, sd * 2, 0.05, vow[i % vow.length]);
        if (hot && i >= 12 && bar % 2 === 1) clap(t, 0.12);
      }
    };
  }

  // ---------- 감성 EDM(레이스): 심장이 두근거리는 멜로딕 하우스 ----------
  // 1~4 잔잔한 부분: 부드러운 패드와 메아리치는 플럭 멜로디, 심장 박동처럼 "쿵쿵" 하는 킥
  // 5~8 빌드업: 네 박 킥, 점점 촘촘해지는 스네어, 쉬익 상승음, 화음 필터가 열려요
  // 9~16 드롭: 슈퍼소우 화음이 박자마다 출렁, 엇박 베이스, 메아리치는 리드 멜로디, 손뼉과 열린 하이햇
  let echo = null, echoIn = null;
  function echoBus(sd) { // 점 8분음표 메아리
    if (!echo) {
      echoIn = ctx.createGain(); echo = ctx.createDelay(1.5);
      const fb = ctx.createGain(), wet = ctx.createGain(), lp = ctx.createBiquadFilter();
      fb.gain.value = 0.38; wet.gain.value = 0.45; lp.type = 'lowpass'; lp.frequency.value = 3200;
      echoIn.connect(echo); echo.connect(lp); lp.connect(fb); fb.connect(echo); lp.connect(wet); wet.connect(bus);
    }
    echo.delayTime.setValueAtTime(Math.min(1.4, sd * 3), ctx.currentTime);
    return echoIn;
  }
  function superSaw(notes, time, sd, vol, cutoff) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, time); f.Q.value = 0.9;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(vol, time + sd * 1.4);
    g.gain.exponentialRampToValueAtTime(vol * 0.55, time + sd * 3.2);
    g.gain.exponentialRampToValueAtTime(0.0001, time + sd * 3.95);
    f.connect(g); g.connect(bus);
    notes.forEach(n => [-22, -9, 0, 9, 22].forEach(det => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(m(n), time); o.detune.value = det;
      o.connect(f); o.start(time); o.stop(time + sd * 4);
    }));
  }
  function sawPluck(n, time, vol, sd) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain(), out = echoBus(sd);
    f.type = 'lowpass'; f.frequency.setValueAtTime(5200, time); f.frequency.exponentialRampToValueAtTime(700, time + 0.22);
    g.gain.setValueAtTime(vol, time); g.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);
    f.connect(g); g.connect(bus); g.connect(out);
    [-8, 8].forEach(det => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(m(n), time); o.detune.value = det; o.connect(f); o.start(time); o.stop(time + 0.32); });
  }
  function heartbeat(time, vol) { // 심장 박동 "쿵" (부드럽고 낮게)
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.frequency.setValueAtTime(90, time); o.frequency.exponentialRampToValueAtTime(38, time + 0.14);
    f.type = 'lowpass'; f.frequency.value = 220;
    g.gain.setValueAtTime(vol, time); g.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
    o.connect(f); f.connect(g); g.connect(bus); o.start(time); o.stop(time + 0.25);
  }
  function makeEdm(def) {
    const chords = def.prog.map(chordOf), hook = makeHook(chords, def.seed, def.rhythm);
    return {
      name: def.name, tag: '감성 EDM', bpm: def.bpm, bpmHot: def.bpm + 8,
      step(s, t, sd) {
        const bar = Math.floor(s / 16) % 16, i = s % 16, ch = chords[bar % 4], h = hook[s % 64];
        const part = bar < 4 ? 'calm' : bar < 8 ? 'build' : 'drop';
        if (part === 'calm') {
          if (i === 0 || i === 3 || i === 8 || i === 11) heartbeat(t, i % 8 === 0 ? 0.5 : 0.32); // 쿵쿵, 쿵쿵
          if (i === 0) softPad(ch.notes, t, sd * 16, 0.028);
          if (h) sawPluck(h, t, 0.03, sd);
          if (i % 4 === 2) noise(t, 0.02, 0.018, 9500);
          return;
        }
        if (part === 'build') {
          const k = bar - 4;                                   // 0~3
          if (i % 4 === 0 && !(bar === 7 && i >= 12)) kick(t, 0.5 + k * 0.03);
          const roll = k < 2 ? 4 : k < 3 ? 2 : 1;              // 스네어가 점점 촘촘하게
          if (i % roll === 0 && !(bar === 7 && i >= 14)) snare(t, 0.06 + (k * 16 + i) / 64 * 0.16);
          if (bar === 4 && i === 0) riser(t, sd * 64);
          if (i % 4 === 0) superSaw(ch.notes, t, sd, 0.016 + k * 0.004, 600 + (k * 16 + i) * 55);  // 필터가 조금씩 열려요
          if (h && k < 3) sawPluck(h, t, 0.03, sd);
          if (i % 2 === 0) noise(t, 0.02, 0.025, 9000);
          if (i === 0) heavyBass(ch.bass, t, sd * 4, 0.06);
          return;
        }
        // 드롭
        if (bar === 8 && i === 0) crash(t);
        if (i % 4 === 0) kick(t, 0.64);
        if (i === 4 || i === 12) clap(t, 0.16);
        if (i % 4 === 2) noise(t, 0.09, 0.07, 6500); else if (i % 2 === 1) noise(t, 0.02, 0.025, 9000);
        if (i % 4 === 2 || (def.roll && i === 15)) heavyBass(ch.bass + (i === 14 ? 12 : 0), t, sd * 1.6, 0.1);
        if (i % 4 === 0) superSaw(ch.notes, t, sd, 0.03, 3600);
        if (h) { sawPluck(h + 12, t, 0.045, sd); at(m(h), t, sd * 1.4, 'sine', 0.02); }
        if (hot && i >= 12 && bar % 2 === 1) clap(t, 0.12);   // 마지막 30초: 마디 끝 손뼉 연타
      }
    };
  }

  // K-pop 걸그룹 댄스풍 창작곡 10곡. 레이스에서 적힌 것보다 조금 더 빠르게(마지막 30초는 더더 빠르게) 틀어요.
  const SONGS = [
    { name: '네온 스타트',     groove: 'bounce',   prog: ['Am', 'F', 'C', 'G'],     bpm: 124, seed: 101, rhythm: [0, 3, 6, 8, 10, 14], chant: true, kickExtra: 10 },
    { name: '레이저 점프',     groove: 'drive',    prog: ['Fm', 'Db', 'Ab', 'Eb'],  bpm: 128, seed: 113, rhythm: [0, 2, 6, 8, 12], chant: true, kickExtra: 6 },
    { name: '소다 팝',         groove: 'swing',    prog: ['D', 'A', 'Bm', 'G'],     bpm: 122, seed: 127, rhythm: [0, 3, 6, 10, 12, 14], lead: 'square', kickExtra: 10 },
    { name: '은하수 질주',     groove: 'drive',    prog: ['Em', 'C', 'G', 'D'],     bpm: 128, seed: 131, rhythm: [0, 4, 6, 8, 12], chant: true, cutoff: 3000, kickExtra: 6 },
    { name: '트로피컬 웨이브', groove: 'tropical', prog: ['F', 'C', 'Dm', 'Bb'],    bpm: 118, seed: 149, rhythm: [0, 3, 6, 8, 11, 14], lead: 'square', kickExtra: 11 },
    { name: '하이파이브',      groove: 'bounce',   prog: ['Bbm', 'Gb', 'Db', 'Ab'], bpm: 126, seed: 157, rhythm: [0, 2, 6, 8, 10, 14], chant: true, kickExtra: 10 },
    { name: '펀치 라인',       groove: 'drive',    prog: ['Gm', 'Eb', 'Bb', 'F'],   bpm: 130, seed: 163, rhythm: [0, 3, 6, 8, 11], chant: true, kickExtra: 6 },
    { name: '별빛 비트',       groove: 'swing',    prog: ['A', 'E', 'F#m', 'D'],    bpm: 124, seed: 173, rhythm: [0, 2, 4, 8, 10, 12], kickExtra: 10 },
    { name: '파워 업',         groove: 'drive',    prog: ['Cm', 'Ab', 'Eb', 'Bb'],  bpm: 126, seed: 181, rhythm: [0, 3, 8, 11, 14], chant: true, cutoff: 3200, kickExtra: 6 },
    { name: '무지개 댄스',     groove: 'tropical', prog: ['C', 'Am', 'F', 'G'],     bpm: 120, seed: 191, rhythm: [0, 2, 6, 8, 12, 14], lead: 'square', kickExtra: 11 }
  ];
  // 대기실에 더한 상큼 팝 창작곡 10곡: 밝은 장조, 종소리 멜로디와 보컬 찹, 통통 튀는 킥
  const POP_SONGS = [
    { name: '젤리 하트',   type: 'pop', prog: ['C', 'G', 'Am', 'F'],     bpm: 122, seed: 211, rhythm: [0, 2, 4, 8, 10, 12, 14], vowels: ['a', 'i', 'a', 'o'] },
    { name: '딸기 우유',   type: 'pop', prog: ['F', 'C', 'Dm', 'Bb'],    bpm: 120, seed: 223, rhythm: [0, 3, 6, 8, 10, 14], vowels: ['u', 'a', 'i', 'a'] },
    { name: '반짝 마법',   type: 'pop', prog: ['G', 'D', 'Em', 'C'],     bpm: 126, seed: 227, rhythm: [0, 2, 6, 8, 12, 14], vowels: ['a', 'e', 'i', 'o'] },
    { name: '체리 블링',   type: 'pop', prog: ['D', 'Bm', 'G', 'A'],     bpm: 124, seed: 229, rhythm: [0, 3, 4, 8, 11, 12], vowels: ['i', 'i', 'a', 'e'] },
    { name: '코튼 캔디',   type: 'pop', prog: ['Eb', 'Bb', 'Cm', 'Ab'],  bpm: 118, seed: 233, rhythm: [0, 2, 4, 6, 8, 12], vowels: ['o', 'a', 'u', 'a'] },
    { name: '레몬 사이다', type: 'pop', prog: ['A', 'E', 'F#m', 'D'],    bpm: 128, seed: 239, rhythm: [0, 3, 6, 10, 12, 14], vowels: ['a', 'i', 'e', 'a'] },
    { name: '두근 스텝',   type: 'pop', prog: ['Bb', 'F', 'Gm', 'Eb'],   bpm: 124, seed: 241, rhythm: [0, 2, 6, 8, 10, 12], vowels: ['u', 'u', 'a', 'i'] },
    { name: '말랑 데이',   type: 'pop', prog: ['C', 'Am', 'F', 'G'],     bpm: 120, seed: 251, rhythm: [0, 4, 6, 8, 12, 14], vowels: ['a', 'o', 'a', 'e'] },
    { name: '별사탕 팡팡', type: 'pop', prog: ['E', 'B', 'C#m', 'A'],    bpm: 126, seed: 257, rhythm: [0, 2, 3, 8, 10, 11], vowels: ['i', 'a', 'i', 'o'] },
    { name: '구름 산책',   type: 'pop', prog: ['F', 'Am', 'Bb', 'C'],    bpm: 116, seed: 263, rhythm: [0, 3, 6, 8, 12], vowels: ['o', 'u', 'a', 'a'] }
  ];
  // 레이스에 더한 감성 EDM 창작곡 10곡: 단조 화음, 메아리치는 플럭 멜로디, 심장 박동 킥으로 시작해 드롭에서 터져요
  const EDM_SONGS = [
    { name: '심장 박동',   type: 'edm', prog: ['Am', 'F', 'C', 'G'],     bpm: 126, seed: 307, rhythm: [0, 3, 6, 8, 10, 13] },
    { name: '오로라 드롭', type: 'edm', prog: ['Fm', 'Db', 'Ab', 'Eb'],  bpm: 124, seed: 311, rhythm: [0, 2, 4, 7, 8, 12] },
    { name: '새벽 질주',   type: 'edm', prog: ['Em', 'C', 'G', 'D'],     bpm: 128, seed: 313, rhythm: [0, 3, 6, 8, 11, 14], roll: true },
    { name: '빛의 속도',   type: 'edm', prog: ['Cm', 'Ab', 'Eb', 'Bb'],  bpm: 128, seed: 317, rhythm: [0, 2, 6, 8, 10, 14], roll: true },
    { name: '네온 레인',   type: 'edm', prog: ['Bm', 'G', 'D', 'A'],     bpm: 122, seed: 331, rhythm: [0, 3, 4, 8, 11, 12] },
    { name: '파도 너머',   type: 'edm', prog: ['Dm', 'Bb', 'F', 'C'],    bpm: 124, seed: 337, rhythm: [0, 4, 6, 8, 12, 14] },
    { name: '얼음 불꽃',   type: 'edm', prog: ['Gm', 'Eb', 'Bb', 'F'],   bpm: 126, seed: 347, rhythm: [0, 2, 3, 8, 10, 11], roll: true },
    { name: '마지막 바퀴', type: 'edm', prog: ['C#m', 'A', 'E', 'B'],    bpm: 128, seed: 349, rhythm: [0, 3, 6, 10, 12, 14], roll: true },
    { name: '블루 라이트', type: 'edm', prog: ['F#m', 'D', 'A', 'E'],    bpm: 124, seed: 353, rhythm: [0, 2, 6, 8, 12, 13] },
    { name: '하늘 끝까지', type: 'edm', prog: ['Am', 'G', 'F', 'G'],     bpm: 126, seed: 359, rhythm: [0, 3, 6, 8, 10, 14] }
  ];
  // 노랫말 있는 새 노래가 앞에 와요. 예전 곡은 목록에 남기되 꺼 둬요(음악 목록에서 다시 켤 수 있어요)
  const hits = kind => (window.HITS ? window.HITS.LIST : []).filter(d => d.kind === kind);
  const old = list => list.map(s => Object.assign({ old: hits('lobby').length > 0 }, s));
  const PLAYLIST = {
    lobby: hits('lobby').concat(old(POP_SONGS)),
    race: hits('race').concat(old(SONGS.map(s => Object.assign({}, s, { bpm: s.bpm + 6, hot: s.bpm + 16 })).concat(EDM_SONGS)))
  };
  const TAG = { pop: '상큼 팝', edm: '감성 EDM' };
  const makerOf = def => (def.type === 'pop' ? makePop : def.type === 'edm' ? makeEdm : makeSong);
  // 선생님이 켜 둔 곡만 무작위 재생에 넣습니다 (노트북에 기억)
  function enabledList(kind) {
    try {
      const v = JSON.parse(localStorage.getItem('hkr-songs2-' + kind));
      if (Array.isArray(v) && v.length === PLAYLIST[kind].length) return v.map(x => !!x);
    } catch (e) { /* 무시 */ }
    return PLAYLIST[kind].map(s => !s.old);
  }
  function setSongEnabled(kind, k, on) {
    const en = enabledList(kind);
    en[k] = !!on;
    try { localStorage.setItem('hkr-songs2-' + kind, JSON.stringify(en)); } catch (e) { /* 무시 */ }
  }
  function pickIndex(kind, force) {
    const list = PLAYLIST[kind], en = enabledList(kind);
    let last = -1;
    try { last = +localStorage.getItem('hkr-last-song2-' + kind); } catch (e) { /* 무시 */ }
    let pool = list.map((_, k) => k).filter(k => en[k]);
    if (!pool.length) pool = list.map((_, k) => k);
    const fresh = pool.filter(k => k !== last);
    const from = fresh.length ? fresh : pool;
    const k = force != null ? force : from[Math.floor(Math.random() * from.length)];
    try { localStorage.setItem('hkr-last-song2-' + kind, String(k)); } catch (e) { /* 무시 */ }
    return k;
  }

  // ---------- 노랫말 있는 노래(mp3) 틀기 ----------
  // 파일 끝에 처음 부분이 조금 겹쳐 있어서, LEAD만큼 건너뛴 자리에서 되풀이하면 이음매가 없어요
  const LEAD = 0.12, HOT_RATE = 1.06;
  let src = null, ask = 0, base = 0, since = 0, planned = null, level = null, bins = null;
  function load(def) {
    const ac = window.AbortController ? new AbortController() : null, stopAt = ac && setTimeout(() => ac.abort(), 15000);
    return fetch(def.file, ac ? { signal: ac.signal } : {}).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).finally(() => clearTimeout(stopAt));
  }
  // 대기실에 있는 동안 레이스 첫 곡을 미리 받아 둬서, 출발하자마자 나와요
  function plan(kind) {
    if (planned && planned.kind === kind) return;
    const k = pickIndex(kind), def = PLAYLIST[kind][k];
    planned = { kind, k, buf: def.file ? load(def).catch(() => null) : null };
  }
  async function playFile(def, ready) {
    const my = ask, kind = songKind;
    let buf = null;
    try { buf = (ready && await ready) || await load(def); } catch (e) { /* 아래에서 예전 곡으로 */ }
    if (my !== ask) return;                       // 받는 사이에 다른 곡으로 바뀌었거나 멈췄어요
    if (!buf) {                                    // 인터넷이 끊겨 못 받으면 파일이 필요 없는 예전 곡을 틀어요
      const k = PLAYLIST[kind].findIndex(s => !s.file);
      if (k >= 0) playMade(k);
      return;
    }
    src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true; src.loopStart = LEAD; src.loopEnd = LEAD + window.HITS.bars * 240 / def.bpm;
    src.playbackRate.value = hot ? HOT_RATE : 1;
    if (!level) { level = ctx.createAnalyser(); level.fftSize = 256; bins = new Uint8Array(level.frequencyBinCount); bus.connect(level); }
    src.connect(bus);
    base = -0.03; since = ctx.currentTime + 0.03;  // mp3 앞의 짧은 빈틈만큼 노랫말을 늦춰요
    src.start(since);
    if (kind === 'lobby') plan('race');
  }
  function playMade(k) {
    const def = PLAYLIST[songKind][k];
    songIdx = k; song = makerOf(def)(def); step = 0;
    nextTime = ctx.currentTime + 0.05;
    bgmTimer = setInterval(pump, 25);
    if (songKind === 'lobby') plan('race');
  }
  const songPos = () => base + Math.max(0, ctx.currentTime - since) * (src ? src.playbackRate.value : 1);

  let songKind = null, songIdx = -1;
  function pump() {
    const sd = 60 / (hot ? song.bpmHot : song.bpm) / 4;
    // 다른 앱에 다녀와 한참 밀렸으면, 밀린 박자를 한꺼번에 쏟지 않고 지금부터 이어요
    if (nextTime < ctx.currentTime - 0.3) nextTime = ctx.currentTime + 0.05;
    while (nextTime < ctx.currentTime + 0.12) {
      song.step(step, nextTime, sd);
      nextTime += sd;
      step++;
    }
  }
  function startBgm(kind, force) {
    kind = kind || 'race';
    if (bgmTimer && songKind === kind && force == null) return;
    if (!ensure()) return;
    stopBgm();
    if (!bus) { bus = ctx.createGain(); bus.gain.value = 0.8; bus.connect(master); }
    songKind = kind; hot = 0;
    const ready = force == null && planned && planned.kind === kind && enabledList(kind)[planned.k] ? planned : null;
    const k = ready ? ready.k : pickIndex(kind, force), def = PLAYLIST[kind][k];
    if (planned && planned.kind === kind) planned = null;
    if (!def.file) { playMade(k); return; }
    songIdx = k; song = { name: def.name }; bgmTimer = -1;   // -1: 파일로 트는 중(박자를 재는 타이머가 없어요)
    playFile(def, ready && ready.buf);
  }
  function stopBgm() {
    clearInterval(bgmTimer); bgmTimer = null; hot = 0; songKind = null; ask++;
    if (src) { try { src.stop(); } catch (e) { /* 이미 멈춤 */ } src.disconnect(); src = null; }
  }
  window.SOUND = {
    play(name) { if (!muted && FX[name]) FX[name](); },
    unlock: ensure,
    startBgm, stopBgm,
    setIntensity(v) {
      v = v ? 1 : 0;
      if (v === hot) return;
      if (src) { base = songPos(); since = ctx.currentTime; src.playbackRate.value = v ? HOT_RATE : 1; }
      hot = v;
    },
    // 대기실 화면이 음악에 맞춰 움직이게: 박 안에서의 위치(0~1)와 지금 부르는 노랫말
    beat() {
      if (!src || !ctx || ctx.currentTime < since) return null;
      const d = PLAYLIST[songKind][songIdx], pos = Math.max(0, songPos()) / (15 / d.bpm), s = Math.floor(pos);
      return { phase: (pos % 4) / 4, bar: Math.floor(s / 16), lyric: window.HITS.lyric(d, s) };
    },
    levels() { if (!src || !level) return null; level.getByteFrequencyData(bins); return bins; },
    // 중계 해설이 말하는 동안 배경 음악을 줄여요
    // 해설하는 동안 배경음악을 확 줄여요(0.8 → 0.1). 말이 끝나면 0.7초 기다렸다 천천히 돌아와서, 다음 말이 이어지면 줄어든 채로 있어요
    duck(v) {
      if (!bus || !ctx) return;
      const g = bus.gain, t = ctx.currentTime;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
      if (v) g.setTargetAtTime(0.1, t, 0.08); else g.setTargetAtTime(0.8, t + 0.7, 0.35);
    },
    nowPlaying: () => (bgmTimer && song ? song.name : null),
    // 선생님 화면의 음악 목록
    playlist: kind => {
      const en = enabledList(kind);
      return PLAYLIST[kind].map((s, k) => ({ name: s.name, tag: s.tag || (TAG[s.type] || 'K-pop 댄스'), bpm: s.bpm, old: !!s.old, enabled: en[k], playing: !!bgmTimer && songKind === kind && songIdx === k }));
    },
    setSongEnabled,
    playSong: (kind, k) => startBgm(kind, k),
    nextSong() {
      if (!bgmTimer || !songKind) return;
      const kind = songKind;
      stopBgm();
      startBgm(kind);
    },
    currentKind: () => (bgmTimer ? songKind : null),
    isMuted: () => muted,
    toggle() {
      muted = !muted;
      try { localStorage.setItem('hkr-muted', muted ? '1' : '0'); } catch (e) { /* 무시 */ }
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    }
  };
})();
