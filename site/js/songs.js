/* 노랫말 있는 새 노래 8곡의 정보: 이름, 빠르기, 노랫말이 나오는 자리(소리는 music 폴더의 mp3).
   멜로디·노랫말·소리 모두 이 프로그램을 위해 새로 만든 창작곡이에요. 음악만들기 폴더의 compose.js로 구웠어요. */
(function () {
  const SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  const midi = s => 12 * (+s.slice(-1) + 1) + SEMI[s[0]] + (s.includes('#') ? 1 : s.length === 3 && s[1] === 'b' ? -1 : 0);
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  // "e5.2정" = 미(5옥타브)를 16분음표 2칸 길이로 '정'이라고 노래. "-.2"는 쉼표
  function bar(str) {
    let pos = 0;
    const out = str.trim().split(/\s+/).map(tok => {
      const x = /^([a-g][#b]?\d|-)\.(\d+)(.*)$/.exec(tok), o = { at: pos, len: +x[2], n: x[1] === '-' ? null : midi(x[1]), syl: x[3] };
      pos += o.len; return o;
    });
    if (pos !== 16) throw new Error('마디 길이 ' + pos + ': ' + str);
    return out.filter(o => o.n != null);
  }
  const ROOT = { C: 0, 'C#': 1, Db: 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
  function chord(name, tr) {
    const x = /^([A-G][#b]?)(.*)$/.exec(name), r = ROOT[x[1]] + tr;
    const iv = { m: [0, 3, 7], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], 7: [0, 4, 7, 10], '': [0, 4, 7] }[x[2]];
    const bass = 36 + ((r % 12) + 12) % 12;
    return { bass: bass > 43 ? bass - 12 : bass, notes: iv.map(v => { let n = 60 + r + v; while (n > 73) n -= 12; while (n < 59) n += 12; return n; }) };
  }

  /* ---------- 곡 목록 ---------- */
  // tr: 조 옮김, sig: 시그니처 소리, kick: 북 리듬, chant: 쉬는 부분의 구호, end: 되풀이할 때 바꾸는 마지막 마디
  const LIST = [
    { kind: 'lobby', name: '정답 호루라기', tag: '호루라기 일렉트로 팝', bpm: 132, tr: -5, sig: 'whistle', kick: 'four', bass: 'off', lead: 'square', chant: '정 답 정 답',
      prog: ['F', 'G', 'Em', 'Am'],
      hook: ['e5.2정 e5.2답 g5.2정 e5.2답 a5.4딩 g5.2동 -.2', 'd5.2정 d5.2답 g5.2정 d5.2답 e5.4댕 d5.2동 -.2', 'c5.2머 d5.2릿 e5.2속 g5.2에 b5.3딩 a5.3동 g5.2댕', 'a5.4맞 g5.2혀 e5.2봐 e5.4요 -.4'],
      end: 'a5.2정 a5.2답 g5.2은 e5.2바 c6.4로 a5.2나 -.2' },
    { kind: 'lobby', name: '출석 체크', tag: '박수 훵크 팝', bpm: 116, tr: -2, sig: 'clap', kick: 'bounce', bass: 'funk', lead: 'pluck', chant: '체 크 체 크',
      prog: ['Dm7', 'G', 'Cmaj7', 'Am'],
      hook: ['a4.2출 c5.2석 d5.3체 -.1 d5.2크 f5.3체 -.1 d5.2크', 'a4.2출 c5.2석 d5.3체 -.1 d5.2크 g5.3체 -.1 f5.2크', 'e5.2왔 e5.2니 g5.4왔 e5.2어 d5.2왔 c5.2지 -.2', 'a4.2손 c5.2을 e5.4들 d5.2어 c5.2봐 a4.2봐 -.2'],
      end: 'a4.2자 c5.2리 e5.2에 g5.2앉 a5.4아 g5.2라 -.2' },
    { kind: 'lobby', name: '두근두근 대기 중', tag: '심장 박동 저지 클럽', bpm: 138, tr: -2, sig: 'heart', kick: 'jersey', bass: 'long', lead: 'bell', chant: '두 근 두 근',
      prog: ['Am', 'F', 'C', 'G'],
      hook: ['a4.2두 e5.2근 a4.2두 e5.2근 d5.2두 c5.2근 d5.2두 e5.2근', 'a4.2두 f5.2근 a4.2두 f5.2근 e5.4대 c5.2기 d5.2중', 'e5.2언 e5.2제 g5.4시 e5.2작 d5.2해 c5.2지 d5.2금', 'b4.2준 d5.2비 g5.4완 e5.2료 d5.2야 -.4'],
      end: 'g5.2준 g5.2비 b5.4완 a5.2료 g5.2야 -.4' },
    { kind: 'lobby', name: '따라라 시간 여행', tag: '학교 종 퓨처 팝', bpm: 124, tr: -4, sig: 'chime', kick: 'jersey', bass: 'bounce', lead: 'bell', chant: '따 라 따 라',
      prog: ['F', 'G', 'Am', 'Em'],
      hook: ['c5.1따 c5.1라 c5.2라 a5.2따 g5.2라 e5.2따 c5.2라 d5.2따 e5.2라', 'd5.1따 d5.1라 d5.2라 b5.2따 a5.2라 g5.2따 d5.2라 e5.2따 g5.2라', 'e5.2시 a5.2간 a5.4을 g5.2거 e5.2슬 d5.2러 e5.2서', 'g5.2달 e5.2려 g5.2달 e5.2려 b4.2달 d5.2려 e5.2가 -.2'] },
    { kind: 'race', name: '달려 달려', tag: '엔진 하드 댄스', bpm: 146, tr: 0, sig: 'engine', kick: 'four', bass: 'off', lead: 'saw', chant: '달 려 달 려',
      prog: ['Am', 'F', 'G', 'Em'],
      hook: ['a4.2달 c5.1려 -.1 a4.2달 c5.1려 -.1 e5.2달 d5.2려 c5.2달 a4.2려', 'a4.2달 c5.1려 -.1 a4.2달 c5.1려 -.1 f5.2달 e5.2려 c5.2달 a4.2려', 'b4.2앞 d5.2만 g5.4보 e5.2고 d5.2달 b4.2려 -.2', 'e5.2멈 e5.2추 g5.2지 e5.2마 b4.4마 -.4'],
      end: 'e5.2끝 g5.2까 b5.4지 a5.2달 g5.2려 -.4' },
    { kind: 'race', name: '일등은 나야 나', tag: '사이렌 일렉트로 팝', bpm: 138, tr: -2, sig: 'siren', kick: 'four', bass: 'octave', lead: 'square', chant: '일 등 나 야',
      prog: ['Em', 'C', 'D', 'Bm'],
      hook: ['e5.3일 e5.3등 g5.2은 e5.2나 d5.2야 e5.4나', 'e5.3일 e5.3등 g5.2은 e5.2나 d5.2야 c5.4나', 'a5.2비 a5.2켜 f#5.2비 f#5.2켜 d5.2내 e5.2가 f#5.2간 a5.2다', 'b5.3슝 -.1 b5.3슝 -.1 a5.2슝 f#5.2슝 b4.4슝'] },
    { kind: 'race', name: '풀 액셀', tag: '경적 드럼 앤드 베이스', bpm: 168, tr: 0, sig: 'horn', kick: 'dnb', bass: 'long', lead: 'saw', chant: '부 릉 부 릉',
      prog: ['Cm', 'Ab', 'Bb', 'Gm'],
      hook: ['c5.1부 c5.1릉 -.2 c5.1부 c5.1릉 -.2 eb5.2부 c5.2릉 g5.2부 f5.2릉', 'c5.1부 c5.1릉 -.2 eb5.1부 eb5.1릉 -.2 eb5.2부 c5.2릉 ab5.2부 g5.2릉', 'f5.2꽉 f5.2잡 d5.2아 f5.2라 g5.4간 f5.2다 -.2', 'd5.2추 d5.2월 f5.2은 d5.2내 g5.4꺼 -.4'] },
    { kind: 'race', name: '마지막 역전', tag: '호루라기 축제 EDM', bpm: 134, tr: -3, sig: 'whistle', kick: 'four', bass: 'off', lead: 'saw', chant: '역 전 역 전',
      prog: ['F', 'G', 'Em', 'Am'],
      hook: ['a5.4역 g5.2전 a5.4이 c6.2야 a5.2역 g5.2전', 'b5.4이 a5.2야 g5.4다 -.2 d5.2지 g5.2금', 'g5.2뒤 g5.2집 e5.2어 g5.2뒤 b5.2집 a5.2어 g5.2봐 e5.2봐', 'a5.2끝 a5.2까 g5.2지 e5.2가 a5.6자 -.2'] }
  ];
  LIST.forEach(d => {
    const h = d.hook.map(bar).map(b => b.map(o => Object.assign(o, { n: o.n + d.tr })));
    const last = d.end ? bar(d.end).map(o => Object.assign(o, { n: o.n + d.tr })) : h[3];
    d.bars = [...h, h[0], h[1], h[2], last];
    d.chords = d.prog.map(c => chord(c, d.tr));
  });
  // 시작하자마자 후렴: 2마디 신호 → 후렴 8 → 벌스 8 → 빌드업 4 → 후렴 8 → 구호 4
  const FORM = [['intro', 2], ['hook', 8], ['verse', 8], ['build', 4], ['hook', 8], ['chant', 4]];
  const PARTS = []; FORM.forEach(([p, n]) => { for (let k = 0; k < n; k++) PARTS.push([p, k, n]); });

  function lyric(d, s) {
        const abs = Math.floor(s / 16), i = s % 16, [part, k] = PARTS[abs % PARTS.length];
        if (part === 'chant') { const ch = d.chant.split(' '); return { part, text: ch, hit: Math.floor(i / 4) }; }
        if (part !== 'hook') return { part, text: [], hit: -1 };
        const b = d.bars[k]; let hit = -1; b.forEach((o, x) => { if (o.at <= i) hit = x; });
        return { part, text: b.map(o => o.syl), hit };
      }

  const nth = {};
  LIST.forEach(d => { nth[d.kind] = (nth[d.kind] || 0) + 1; d.file = `music/${d.kind}-${nth[d.kind]}.mp3`; });
  window.HITS = { LIST, lyric, bars: PARTS.length };
})();
