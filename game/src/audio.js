// Synthesised WebAudio: engine hum that follows speed, drift hiss, item
// jingles, firework booms and a gentle pentatonic festival loop. No audio
// files, nothing loaded. Starts on the first user gesture; M mutes.

export function createAudio() {
  let ctx = null, master = null, engineOsc = null, engineOsc2 = null;
  let engineGain = null, engineFilter = null, driftGain = null;
  let musicTimer = null, noteIdx = 0, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);

    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 700;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 70;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 35;
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(g2); g2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);

    // Drift hiss: filtered noise, gain driven by the game.
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf; noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.8;
    driftGain = ctx.createGain(); driftGain.gain.value = 0;
    noise.connect(bp); bp.connect(driftGain); driftGain.connect(master);
    noise.start();
    engineOsc.start(); engineOsc2.start();
    startMusic();
    return true;
  }

  function tone(freq, dur, type = 'triangle', vol = 0.22, slideTo = null, delay = 0) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, vol, freqFrom, freqTo) {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freqFrom, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t0 + dur);
    const gain = ctx.createGain(); gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(master);
    src.start(t0);
  }

  // Pentatonic gamelan-ish loop, quiet under the engine.
  const MELODY = [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33,
                  523.25, 659.25, 783.99, 1046.5, 880.0, 783.99, 659.25, 587.33];
  const BASS = [130.81, 196.0, 146.83, 196.0];
  function startMusic() {
    if (musicTimer) return;
    musicTimer = setInterval(() => {
      if (!ctx || muted) return;
      const i = noteIdx++;
      tone(MELODY[i % MELODY.length], 0.34, 'triangle', 0.055);
      if (i % 4 === 0) tone(BASS[(i / 4) % BASS.length | 0], 0.9, 'sine', 0.09);
      if (i % 8 === 4) tone(1567.98, 0.2, 'sine', 0.03);
    }, 285);
  }

  return {
    unlock() { ensure(); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },
    // speed01: 0..1 of top speed; revving during the countdown.
    engine(speed01, boosting, active) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const rpm = 62 + speed01 * 210 + (boosting ? 46 : 0);
      engineOsc.frequency.setTargetAtTime(rpm, t, 0.05);
      engineOsc2.frequency.setTargetAtTime(rpm / 2, t, 0.05);
      engineFilter.frequency.setTargetAtTime(500 + speed01 * 1500, t, 0.08);
      engineGain.gain.setTargetAtTime(active ? 0.055 + speed01 * 0.05 : 0, t, 0.1);
    },
    drift(on) {
      if (!ctx) return;
      driftGain.gain.setTargetAtTime(on ? 0.075 : 0, ctx.currentTime, 0.06);
    },
    sfx(name) {
      if (!ctx || muted) return;
      switch (name) {
        case 'count': tone(440, 0.16, 'square', 0.16); break;
        case 'go': tone(880, 0.5, 'square', 0.2); tone(1318.5, 0.5, 'triangle', 0.14); break;
        case 'pickup': tone(987.77, 0.12, 'triangle', 0.2); tone(1318.5, 0.16, 'triangle', 0.2, null, 0.07); break;
        case 'itemReady': tone(1567.98, 0.18, 'triangle', 0.18); break;
        case 'boost': noiseBurst(0.55, 0.3, 500, 2600); tone(392, 0.45, 'sawtooth', 0.07, 1046.5); break;
        case 'launch': noiseBurst(0.4, 0.22, 900, 3400); break;
        case 'boom': noiseBurst(0.5, 0.5, 1600, 90); tone(98, 0.45, 'sine', 0.4, 41); break;
        case 'spin': tone(784, 0.55, 'triangle', 0.2, 196); break;
        case 'shield': tone(1046.5, 0.3, 'sine', 0.2); tone(1567.98, 0.3, 'sine', 0.12, null, 0.08); break;
        case 'shieldBreak': tone(1567.98, 0.3, 'triangle', 0.22, 523.25); break;
        case 'star': [1046.5, 1318.5, 1567.98, 2093].forEach((f, i) => tone(f, 0.22, 'triangle', 0.16, null, i * 0.07)); break;
        case 'oil': tone(220, 0.25, 'sine', 0.2, 110); break;
        case 'wall': noiseBurst(0.14, 0.28, 700, 160); break;
        case 'lap': tone(783.99, 0.16, 'triangle', 0.18); tone(1046.5, 0.24, 'triangle', 0.18, null, 0.11); break;
        case 'finish': [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => tone(f, 0.34, 'triangle', 0.2, null, i * 0.14)); break;
        case 'click': tone(659.25, 0.07, 'triangle', 0.14); break;
        case 'driftTier': tone(1318.5, 0.12, 'sine', 0.13); break;
      }
    },
  };
}
