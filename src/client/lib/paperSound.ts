import { paperFrictionParams } from '../../shared/readerGesture.ts';

let context: AudioContext | null = null;

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  if (context.state === 'suspended') void context.resume();
  return context;
}

/**
 * 用短噪声 + 带通滤波合成纸张摩擦声，音色随翻页进度略微变亮。
 * 没有任何外部音频文件，浏览器不支持 WebAudio 时静默跳过。
 */
export function playPaperTurn(progress = 1): void {
  const ctx = ensureContext();
  if (!ctx) return;
  const { duration, gain, filterHz, q } = paperFrictionParams(progress);
  const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    const decay = Math.pow(1 - i / length, 2.4);
    data[i] = (Math.random() * 2 - 1) * decay;
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterHz;
  filter.Q.value = q;

  const volume = ctx.createGain();
  const now = ctx.currentTime;
  volume.gain.setValueAtTime(0.0001, now);
  volume.gain.exponentialRampToValueAtTime(gain, now + 0.018);
  volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  source.connect(filter).connect(volume).connect(ctx.destination);
  source.start(now);
  source.stop(now + duration);
}
