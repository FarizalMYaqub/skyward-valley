// All sound is synthesised with WebAudio — no audio files. A puttering
// engine (oscillator + filtered noise), wind that grows with speed, a
// two-note ring chime, UI clicks and a soft crash thud.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    const noiseLen = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i += 1) data[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(ctx.destination);
    wind.start();
    started = true;
    return true;
  }

  function blip(freq, dur, type = 'sine', gain = 0.12, when = 0) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    setMuted(v) {
      muted = v;
      if (muted && engineGain) {
        engineGain.gain.value = 0;
        windGain.gain.value = 0;
      }
    },
    get muted() { return muted; },
    /** Called every frame while flying. */
    engine(throttle, speed) {
      if (!started || muted) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + throttle * 95, t, 0.1);
      engineGain.gain.setTargetAtTime(0.02 + throttle * 0.075, t, 0.15);
      windGain.gain.setTargetAtTime(Math.min(0.11, speed / 700), t, 0.2);
    },
    silence() {
      if (!started) return;
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    },
    ring() {
      blip(880, 0.18, 'sine', 0.14);
      blip(1318, 0.28, 'sine', 0.12, 0.09);
    },
    takeoff() {
      blip(523, 0.16, 'triangle', 0.1);
      blip(784, 0.22, 'triangle', 0.1, 0.1);
    },
    landed() {
      blip(523, 0.2, 'triangle', 0.12);
      blip(659, 0.2, 'triangle', 0.12, 0.14);
      blip(784, 0.4, 'triangle', 0.12, 0.28);
    },
    crash() {
      if (!ensure() || muted) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.45);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.3, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    },
    stall() {
      blip(392, 0.12, 'square', 0.05);
    },
    click() {
      blip(660, 0.06, 'triangle', 0.08);
    },
  };
}
