// Sound, synthesised live with WebAudio: no audio files, nothing to load.
// A soft two-oscillator pad breathes underneath, and every event in the maze
// (shard, key, flare, a guardian's touch, the exit) has its own small motif.
// The context is only created after the first user gesture, as browsers ask.

const NOTE = { C4: 261.63, D4: 293.66, E4: 329.63, G4: 392.0, A4: 440.0, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0, C6: 1046.5 };

export function createSoundBank() {
  let ctx = null;
  let master = null;
  let muted = false;
  let padNodes = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return true;
  }

  function tone(freq, { type = 'sine', at = 0, length = 0.18, gain = 0.16, slideTo = null } = {}) {
    if (!ctx || muted) return;
    const start = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + length);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(gain, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(amp).connect(master);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  function noise({ at = 0, length = 0.25, gain = 0.12, from = 900, to = 180 } = {}) {
    if (!ctx || muted) return;
    const start = ctx.currentTime + at;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * length));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    const amp = ctx.createGain();
    amp.gain.value = gain;
    source.connect(filter).connect(amp).connect(master);
    source.start(start);
  }

  /** A slow Am–F–C–G pad, two detuned triangles per chord, very quiet. */
  function startPad() {
    if (!ctx || padNodes) return;
    const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [196, 261.63, 329.63], [164.81, 246.94, 329.63]];
    const gain = ctx.createGain();
    gain.gain.value = 0.035;
    gain.connect(master);
    const oscs = chords[0].map((freq) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start();
      return osc;
    });
    let step = 0;
    const timer = window.setInterval(() => {
      step = (step + 1) % chords.length;
      const at = ctx.currentTime;
      oscs.forEach((osc, i) => osc.frequency.linearRampToValueAtTime(chords[step][i], at + 2.4));
    }, 4200);
    padNodes = { oscs, gain, timer };
  }

  return {
    get muted() { return muted; },
    unlock() {
      if (ensure()) startPad();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    shard(combo = 0) {
      const scale = [NOTE.E5, NOTE.G5, NOTE.A5, NOTE.C6];
      tone(scale[Math.min(combo, scale.length - 1)], { type: 'sine', length: 0.22, gain: 0.14 });
      tone(scale[Math.min(combo, scale.length - 1)] * 2, { type: 'sine', length: 0.12, gain: 0.04 });
    },
    key() {
      [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) => tone(f, { at: i * 0.09, length: 0.3, gain: 0.15, type: 'triangle' }));
    },
    unlockGate() {
      noise({ length: 0.4, gain: 0.1, from: 300, to: 90 });
      tone(NOTE.G4, { at: 0.05, length: 0.5, gain: 0.12, type: 'triangle', slideTo: NOTE.C5 });
    },
    locked() {
      tone(180, { type: 'square', length: 0.12, gain: 0.05 });
      tone(150, { type: 'square', at: 0.13, length: 0.16, gain: 0.05 });
    },
    flare() {
      noise({ length: 0.55, gain: 0.16, from: 500, to: 3200 });
      tone(NOTE.A4, { length: 0.5, gain: 0.08, slideTo: NOTE.A5 });
    },
    dash() {
      noise({ length: 0.22, gain: 0.07, from: 1400, to: 500 });
    },
    hurt() {
      tone(320, { type: 'sawtooth', length: 0.35, gain: 0.12, slideTo: 90 });
      noise({ length: 0.3, gain: 0.12, from: 700, to: 120 });
    },
    guardianNear() {
      tone(98, { type: 'sine', length: 0.4, gain: 0.1 });
      tone(103.8, { type: 'sine', length: 0.4, gain: 0.08 });
    },
    heart() {
      [NOTE.G4, NOTE.C5, NOTE.E5].forEach((f, i) => tone(f, { at: i * 0.08, length: 0.28, gain: 0.12, type: 'triangle' }));
    },
    levelClear() {
      [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.G5, NOTE.C6].forEach((f, i) => tone(f, { at: i * 0.11, length: 0.42, gain: 0.15, type: 'triangle' }));
    },
    gameOver() {
      [NOTE.A4, NOTE.G4, NOTE.E4, NOTE.C4].forEach((f, i) => tone(f, { at: i * 0.22, length: 0.55, gain: 0.13, type: 'triangle' }));
    },
    tick() {
      tone(1200, { type: 'square', length: 0.05, gain: 0.03 });
    },
    step() {
      noise({ length: 0.05, gain: 0.018, from: 500, to: 260 });
    },
  };
}
