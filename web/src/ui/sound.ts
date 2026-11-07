// Efectos de sonido sintetizados con WebAudio (sin archivos de audio).
type SoundKind = 'move' | 'capture' | 'check' | 'castle' | 'end';

let ctx: AudioContext | null = null;
let muted = localStorage.getItem('muted') === '1';

export function isMuted() {
  return muted;
}

export function setMuted(value: boolean) {
  muted = value;
  localStorage.setItem('muted', value ? '1' : '0');
}

function audio(): AudioContext | null {
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

// Golpe de madera: ruido filtrado con envolvente muy corta
function knock(ac: AudioContext, at: number, freq: number, gain: number, length = 0.08) {
  const buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * length), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 4);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 1.2;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(at);
}

function tone(ac: AudioContext, at: number, freq: number, duration: number, gain: number) {
  const osc = ac.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(g).connect(ac.destination);
  osc.start(at);
  osc.stop(at + duration + 0.05);
}

export function playSound(kind: SoundKind) {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.005;
  switch (kind) {
    case 'move':
      knock(ac, t, 1800, 1.4);
      break;
    case 'capture':
      knock(ac, t, 900, 1.8, 0.11);
      knock(ac, t + 0.045, 1600, 0.9);
      break;
    case 'castle':
      knock(ac, t, 1800, 1.2);
      knock(ac, t + 0.09, 1500, 1.2);
      break;
    case 'check':
      knock(ac, t, 1500, 1.3);
      tone(ac, t + 0.02, 880, 0.18, 0.08);
      break;
    case 'end':
      tone(ac, t, 523.25, 0.6, 0.08);
      tone(ac, t + 0.12, 659.25, 0.6, 0.07);
      tone(ac, t + 0.24, 783.99, 0.8, 0.07);
      break;
  }
}
