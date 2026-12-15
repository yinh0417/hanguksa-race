/*
 * AI 해설 목소리 계산 일꾼(Web Worker): 목소리 모델 계산을 화면과 다른 줄에서 돌려요
 *  - 화면(레이스·달리기 그림)이 목소리를 만드는 동안 멈추거나 버벅이지 않게 하려고 따로 떼었어요
 *  - ai-voice.js가 { id, type: 'init' | 'make' }를 보내면, 다 만든 뒤 { id, ok, ... }로 답해요
 */
import { loadTextToSpeech, loadVoiceStyle } from './supertonic.js';

let tts = null, style = null;

onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'init') {
      ({ textToSpeech: tts } = await loadTextToSpeech(`${m.base}/onnx`, { executionProviders: ['webgpu'], graphOptimizationLevel: 'all' }));
      style = await loadVoiceStyle([`${m.base}/voice_styles/${m.voice}.json`]);
      postMessage({ id: m.id, ok: true, sampleRate: tts.sampleRate });
    } else if (m.type === 'make') {
      const { wav } = await tts.call(m.text, 'ko', style, m.steps, m.speed, 0.15);
      const pcm = Float32Array.from(wav);
      postMessage({ id: m.id, ok: true, pcm }, [pcm.buffer]); // 복사하지 않고 넘겨요
    }
  } catch (e) {
    postMessage({ id: m.id, ok: false, err: String((e && e.message) || e) });
  }
};
