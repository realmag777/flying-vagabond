// Synthesised sound (Web Audio): engine, propeller, wind, stall horn, touchdown, tyre squeal and
// rolling rumble. Nothing is downloaded. The audio context starts on the first user gesture.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.6;
    this.prevWheels = 0;
    this.prevOnGround = false;
    this.windLevel = 1; // lever: loudness of the rushing air (1 = as designed)
  }

  // Must be called from a user gesture (click or key press).
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = (this.ctx = new AudioContextClass());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);

    // --- engine: two detuned sawtooth voices at the firing frequency plus a sub tone ---
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 400;
    this.engineFilter.Q.value = 1.2;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc = [];
    for (const [type, gain] of [
      ['sawtooth', 0.5],
      ['sawtooth', 0.35],
      ['square', 0.3],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(this.engineFilter);
      osc.start();
      this.engineOsc.push(osc);
    }

    // --- shared noise buffer for wind, propeller wash, tyres ---
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // fixed pseudo-random sequence: the sound is identical on every run
    let seed = 12345;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = seed / 2147483648 - 1;
    }
    const noiseVoice = (filterType, frequency, q) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      return { filter, gain };
    };
    this.wind = noiseVoice('bandpass', 500, 0.6);
    this.propWash = noiseVoice('bandpass', 180, 1.0);
    this.rumble = noiseVoice('lowpass', 90, 0.7);
    this.squeal = noiseVoice('bandpass', 1900, 9);
    this.crackle = noiseVoice('bandpass', 900, 0.5); // a burning wreck
    this.scrape = noiseVoice('bandpass', 2300, 1.6); // the blade of the quarry truck in a heap of ore

    // --- stall horn: a reedy tone ---
    this.horn = ctx.createOscillator();
    this.horn.type = 'square';
    this.horn.frequency.value = 430;
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = 'bandpass';
    hornFilter.frequency.value = 1300;
    hornFilter.Q.value = 2;
    this.horn.connect(hornFilter).connect(this.hornGain).connect(this.master);
    this.horn.start();
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = this.enabled ? v : 0;
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  // A wreck burning: level 0..1, time in seconds (the flames flicker).
  setFire(level, time) {
    if (!this.ctx) return;
    const flicker = 0.75 + 0.18 * Math.sin(time * 13) + 0.12 * Math.sin(time * 31.7);
    this.crackle.gain.gain.setTargetAtTime(level * 0.12 * flicker, this.ctx.currentTime, 0.05);
    this.crackle.filter.frequency.setTargetAtTime(700 + 500 * Math.sin(time * 7.3), this.ctx.currentTime, 0.05);
  }

  // The blade of the quarry truck scraping ore: level 0..1.
  setScrape(level) {
    if (this.ctx) this.scrape.gain.gain.setTargetAtTime(level * 0.16, this.ctx.currentTime, 0.08);
  }

  // Two or three rising notes: cargo on board (short) or cargo delivered (longer).
  chime(big) {
    const ctx = this.ctx;
    if (!ctx) return;
    const notes = big ? [523, 659, 784, 1047] : [523, 784];
    notes.forEach((freq, i) => {
      const at = ctx.currentTime + i * 0.11;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, at);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.45);
      osc.connect(g).connect(this.master);
      osc.start(at);
      osc.stop(at + 0.5);
    });
  }

  // One shot of a gun: a short dry knock.
  gun() {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(190, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(70, ctx.currentTime + 0.05);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.07);
    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  }

  // Three falling notes: pirates.
  alarm() {
    const ctx = this.ctx;
    if (!ctx) return;
    [880, 660, 880, 660].forEach((freq, i) => {
      const at = ctx.currentTime + i * 0.16;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, at);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.12, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.15);
      osc.connect(g).connect(this.master);
      osc.start(at);
      osc.stop(at + 0.16);
    });
  }

  // One-shot thump (touchdown, crash).
  thump(strength) {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(38, ctx.currentTime + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(1, strength), ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + 0.32);
  }

  // s: state snapshot; surfaceIsGrass: what the wheels roll on; cockpit: muffles outside sounds a bit.
  update(s, surfaceIsGrass, cockpit) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const smooth = (param, value, tau = 0.06) => param.setTargetAtTime(value, t, tau);

    // four cylinders, four-stroke: two firing pulses per revolution
    const firing = Math.max(8, s.rpm / 30);
    this.engineOsc[0].frequency.setTargetAtTime(firing, t, 0.04);
    this.engineOsc[1].frequency.setTargetAtTime(firing * 2.01, t, 0.04);
    this.engineOsc[2].frequency.setTargetAtTime(firing * 0.5, t, 0.04);
    const load = 0.35 + 0.65 * s.controls.throttle;
    smooth(this.engineFilter.frequency, 220 + s.rpm * 0.32 * load);
    smooth(this.engineGain.gain, (0.1 + 0.2 * load) * (cockpit ? 0.8 : 1) * (s.crashed ? 0 : 1), 0.1);
    // after a crash nothing of the flight is heard any more: no engine, no wash, no wind, no wheels
    const alive = s.crashed ? 0 : 1;
    smooth(this.propWash.gain.gain, Math.min(0.12, (s.rpm / 2700) ** 2 * 0.1) * alive);
    smooth(this.propWash.filter.frequency, 90 + s.rpm * 0.09);

    const v = s.tas;
    // the rush of the air: kept quiet (Ross: five times quieter), so that the music and the birds are heard
    smooth(this.wind.gain.gain, Math.min(0.1, (v / 70) ** 2 * 0.056) * this.windLevel * (cockpit ? 0.7 : 1) * alive);
    smooth(this.wind.filter.frequency, 300 + v * 14);

    // rolling: deeper and louder on grass
    const rolling = s.wheelsOnGround > 0 ? Math.min(1, s.groundSpeed / 30) : 0;
    smooth(this.rumble.gain.gain, rolling * (surfaceIsGrass ? 0.7 : 0.3) * alive);
    smooth(this.rumble.filter.frequency, surfaceIsGrass ? 140 : 80);

    smooth(this.hornGain.gain, s.stallWarning && !s.crashed ? 0.12 : 0, 0.02);

    // touchdown: thump scaled by the sink rate, and a short tyre squeal on asphalt
    if (s.wheelsOnGround > this.prevWheels && !this.prevOnGround) {
      const sink = Math.max(0, -s.verticalSpeed);
      this.thump(0.25 + sink * 0.3);
      if (!surfaceIsGrass && s.groundSpeed > 12) {
        this.squeal.gain.gain.cancelScheduledValues(t);
        this.squeal.gain.gain.setValueAtTime(0.16, t);
        this.squeal.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      }
    }
    this.prevWheels = s.wheelsOnGround;
    this.prevOnGround = s.onGround;
  }
}
