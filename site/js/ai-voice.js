/*
 * 중계 해설 AI 목소리(Supertonic 3, 남자 3): 브라우저 안에서 문장을 사람 같은 목소리로 만들어요
 *  - 모델(약 400MB)은 허깅페이스에서 처음 한 번 받아 브라우저에 저장해요. 다음부터는 저장된 걸 써요
 *  - 그래픽 카드로 빠르게 계산할 수 있는 컴퓨터(WebGPU)에서만 써요. 휴대폰·느린 컴퓨터·받기 실패면
 *    지금처럼 브라우저 목소리로 해설해요(caster.js가 AIVOICE.ready()를 보고 골라요)
 *  - localStorage 'hkr-aivoice'를 '0'으로 두면 쓰지 않아요
 *  - 계산은 일꾼(ai-voice-worker.js)이 따로 해요. 화면에서 계산하면 레이스 그림이 1~3초씩 멈췄어요
 */

const BASE = 'https://huggingface.co/supertone-oss-archive/supertonic-3/resolve/aafc6e32416a594460b32413efc49d7fe4ce6d46';
const VOICE = 'M3', SPEED = 1.15, STEPS = 6;

let worker = null, rate = 44100, ok = false, ctx = null, src = null, chain = Promise.resolve(), seq = 0;
const waits = new Map();
// 일꾼에게 일을 맡기고 답을 기다려요
function ask(msg) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    waits.set(id, { resolve, reject });
    worker.postMessage({ ...msg, id });
  });
}
const made = new Map(); // 같은 문장은 다시 만들지 않아요

// 해설 문장을 목소리 모델에 맞게: 늘이는 물결(~)은 쉼표로, 이모지·기호는 빼요
const clean = t => String(t).replace(/~/g, ',').replace(/[^\p{L}\p{N}\s.,!?]/gu, '').replace(/\s+/g, ' ').trim();

function audio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
// 한 번에 하나씩 만들어요(모델은 동시에 두 문장을 계산하지 못해요)
function make(text) {
  const t = clean(text);
  if (made.has(t)) return made.get(t);
  const p = chain = chain.then(async () => {
    const { pcm } = await ask({ type: 'make', text: t, steps: STEPS, speed: SPEED });
    const c = audio();
    const buf = c.createBuffer(1, pcm.length, rate);
    buf.copyToChannel(pcm, 0);
    return buf;
  });
  made.set(t, p);
  p.catch(() => made.delete(t));
  if (made.size > 120) made.delete(made.keys().next().value);
  return p;
}
function play(buf, onend) {
  stop();
  const c = audio();
  const s = c.createBufferSource(), g = c.createGain();
  g.gain.value = 1.1;
  s.buffer = buf; s.connect(g); g.connect(c.destination);
  s.onended = () => { if (src === s) src = null; if (onend) onend(); };
  src = s; s.start();
  return buf.duration;
}
function stop() {
  const s = src; src = null;
  if (s) { s.onended = null; try { s.stop(); } catch (e) { /* 이미 끝남 */ } }
}

async function init() {
  try { if (localStorage.getItem('hkr-aivoice') === '0') return; } catch (e) { /* 무시 */ }
  if (!navigator.gpu || !window.caches || matchMedia('(pointer: coarse)').matches) return; // 휴대폰·태블릿·WebGPU 없음
  worker = new Worker(new URL('./ai-voice-worker.js' + new URL(import.meta.url).search, import.meta.url) /* 배포 버전(?v=)을 그대로 붙여 옛 일꾼이 남지 않게 */, { type: 'module' });
  worker.onmessage = ({ data: m }) => {
    const w = waits.get(m.id); if (!w) return;
    waits.delete(m.id);
    if (m.ok) w.resolve(m); else w.reject(new Error(m.err));
  };
  worker.onerror = e => { ok = false; waits.forEach(w => w.reject(e)); waits.clear(); };
  ({ sampleRate: rate } = await ask({ type: 'init', base: BASE, voice: VOICE }));
  // 처음 몇 문장은 문장 길이마다 그래픽 카드 준비가 새로 붙어 느려요(화면이 바쁠 때는 10초 가까이). 두 문장으로 몸을 풀고 재요
  await make('네.');
  await make('자, 시작합니다.');
  const t0 = performance.now();
  await make('자, 출발했습니다!');
  const ms = performance.now() - t0;
  ok = ms < 5000;
  console.log(`[AI 해설 목소리] ${ok ? '준비 끝' : '너무 느려서 쓰지 않음'} (시험 문장 ${Math.round(ms)}ms)`);
}
['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => { if (ctx) audio(); }, { passive: true }));

window.AIVOICE = { ready: () => ok, make, play, stop, name: '남자 3 (Supertonic)' };
// 페이지가 다 뜬 다음에 천천히 받아요
const go = () => setTimeout(() => init().catch(e => { ok = false; console.warn('[AI 해설 목소리] 쓰지 못해요, 브라우저 목소리로 해설해요', e); }), 1500);
if (document.readyState === 'complete') go(); else addEventListener('load', go);
