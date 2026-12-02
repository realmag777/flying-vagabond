// Music by the situation and the sounds of nature, on top of the synthesised sounds of the craft.
//
// Music: one piece per mood ("calm" in flight, "danger" with pirates about, "race" on a ring
// course). Moods cross-fade; every piece loops by fading into its own beginning, so a piece that was
// not written as a loop still has no click at the seam. Nature: birds near the ground on a green
// island (a recorded loop) and the surf near the water (made from noise here). Under water
// everything is muffled. A file that is missing is simply not played.

export const DEFAULT_SOUNDTRACK_CONFIG = {
  musicVolume: 0.42,
  ambienceVolume: 0.5,
  fadeSeconds: 2.5, // between moods
  loopFadeSeconds: 3, // a piece into its own beginning
  dangerHoldSeconds: 6, // the tense music stays this long after the danger is gone
  birdsHeight: 180, // m above the ground where the birds fade out
  surfHeight: 90, // m above the water where the surf fades out
  fallsDistance: 900, // m from a waterfall where its roar fades out
};

// What should be heard, from what the game knows. Pure, so that it can be tested without sound.
// info: { started, danger, racing, agl, overLand, green, nearWater, underwater, air (1 at sea level .. 0 in space) }
export function pickSound(info, config = DEFAULT_SOUNDTRACK_CONFIG, out = {}) {
  out.mood = !info.started ? null : info.danger ? 'danger' : info.racing ? 'race' : 'calm';
  const low = (limit) => Math.max(0, Math.min(1, 1.15 - info.agl / limit));
  const air = Math.max(0, Math.min(1, (info.air - 0.6) / 0.3)); // no birds and no surf where there is no air
  out.birds = info.started && info.overLand && info.green && !info.underwater ? low(config.birdsHeight) * air : 0;
  out.surf = info.started && info.nearWater && !info.underwater ? low(config.surfHeight) * air : 0;
  // a waterfall: loud at its foot, gone at the edge of its range (info.fall: metres to the nearest one, or -1)
  const near = info.fall >= 0 ? Math.max(0, 1 - info.fall / config.fallsDistance) : 0;
  out.falls = info.started && !info.underwater ? near * near * air : 0;
  out.muffled = !!info.underwater;
  return out;
}

export class Soundtrack {
  // audio: the GameAudio of the game (owns the context and the master volume); def: data/audio.json.
  constructor(audio, def, base = 'audio/') {
    this.audio = audio;
    this.def = def;
    this.base = base;
    this.config = { ...DEFAULT_SOUNDTRACK_CONFIG, ...(def.config || {}) };
    this.enabled = true;
    this.forced = undefined; // developer lever: a mood to play whatever happens (undefined - by the situation)
    this.mood = null;
    this.buffers = {}; // file -> AudioBuffer (or null while loading / when missing)
    this.voices = {}; // mood -> { gain, sources: [{ node, gain, ends }], next }
    this.loaded = [];
    this.missing = [];
    this._dangerLeft = 0;
    this._want = {};
    this.started = false;
  }

  // Called once the audio context exists (after the first key or click).
  start() {
    const ctx = this.audio.ctx;
    if (this.started || !ctx) return;
    this.started = true;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    // "wide open": as high as the sound card allows (half of its sample rate)
    this.open = Math.min(20000, ctx.sampleRate / 2 - 200);
    this.filter.frequency.value = this.open;
    this.filter.connect(this.audio.master);
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = this.config.musicVolume;
    this.musicGain.connect(this.filter);
    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = this.config.ambienceVolume;
    this.ambienceGain.connect(this.filter);
    for (const [mood, entry] of Object.entries(this.def.music || {})) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.musicGain);
      this.voices[mood] = { gain, entry, sources: [], next: 0, on: false };
      this._load(entry.file);
    }
    // birds: a recorded loop
    this.birds = ctx.createGain();
    this.birds.gain.value = 0;
    this.birds.connect(this.ambienceGain);
    const birds = this.def.ambience?.birds;
    if (birds)
      this._load(birds.file).then((buffer) => {
        if (!buffer) return;
        const node = ctx.createBufferSource();
        node.buffer = buffer;
        node.loop = true;
        node.connect(this.birds);
        node.start();
      });
    // surf: noise through a low filter, swelling slowly like waves on a beach
    const length = ctx.sampleRate * 3;
    const noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 2468;
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      smooth += (seed / 2147483648 - 1 - smooth) * 0.25; // a little darker than white noise
      data[i] = smooth * 2;
    }
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 900;
    this.surfSwell = ctx.createGain();
    this.surfSwell.gain.value = 0.5;
    this.surf = ctx.createGain();
    this.surf.gain.value = 0;
    source.connect(surfFilter).connect(this.surfSwell).connect(this.surf).connect(this.ambienceGain);
    // a waterfall: the same noise, fuller and steady
    const fallsFilter = ctx.createBiquadFilter();
    fallsFilter.type = 'bandpass';
    fallsFilter.frequency.value = 520;
    fallsFilter.Q.value = 0.35;
    this.falls = ctx.createGain();
    this.falls.gain.value = 0;
    source.connect(fallsFilter).connect(this.falls).connect(this.ambienceGain);
    source.start();
    // the swell: a slow wave on the gain (two of them, so that it does not repeat too plainly)
    for (const [rate, depth] of [
      [0.11, 0.3],
      [0.047, 0.2],
    ]) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const amount = ctx.createGain();
      amount.gain.value = depth;
      lfo.connect(amount).connect(this.surfSwell.gain);
      lfo.start();
    }
  }

  async _load(file) {
    if (file in this.buffers) return this.buffers[file];
    this.buffers[file] = null;
    try {
      const response = await fetch(this.base + file);
      if (!response.ok) throw new Error(String(response.status));
      const buffer = await this.audio.ctx.decodeAudioData(await response.arrayBuffer());
      this.buffers[file] = buffer;
      this.loaded.push(file);
      return buffer;
    } catch {
      this.missing.push(file);
      return null;
    }
  }

  // Starts one pass of a piece, fading in over `fade` seconds.
  _play(voice, fade) {
    const ctx = this.audio.ctx;
    const buffer = this.buffers[voice.entry.file];
    if (!buffer) return false;
    const now = ctx.currentTime;
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    const gain = ctx.createGain();
    const level = voice.entry.volume ?? 1;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level, now + fade);
    node.connect(gain).connect(voice.gain);
    node.start(now);
    const loopFade = Math.min(this.config.loopFadeSeconds, buffer.duration / 4);
    // this pass fades out at its end while the next one fades in
    gain.gain.setValueAtTime(level, now + buffer.duration - loopFade);
    gain.gain.linearRampToValueAtTime(0.0001, now + buffer.duration);
    node.stop(now + buffer.duration + 0.05);
    voice.next = now + buffer.duration - loopFade;
    voice.sources.push({ node, gain, ends: now + buffer.duration });
    return true;
  }

  // info: see pickSound; dt: seconds since the last call (real time).
  update(info, dt) {
    if (!this.started) return;
    const ctx = this.audio.ctx;
    const c = this.config;
    const now = ctx.currentTime;
    // the tense music does not stop the very second the pirates are gone
    if (info.danger) this._dangerLeft = c.dangerHoldSeconds;
    else this._dangerLeft = Math.max(0, this._dangerLeft - dt);
    const want = pickSound({ ...info, danger: info.danger || this._dangerLeft > 0 }, c, this._want);
    let mood = this.forced !== undefined ? this.forced : want.mood;
    if (!this.enabled) mood = null;
    // a mood whose piece is missing falls back to the calm one
    if (mood && !this.buffers[this.voices[mood]?.entry.file]) mood = this.buffers[this.voices.calm?.entry.file] ? 'calm' : null;
    this.mood = mood;
    for (const [name, voice] of Object.entries(this.voices)) {
      const on = name === mood;
      if (on !== voice.on) {
        voice.on = on;
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
        voice.gain.gain.linearRampToValueAtTime(on ? 1 : 0, now + c.fadeSeconds);
        if (on && !voice.sources.length) this._play(voice, 0.05);
        if (!on) voice.offAt = now + c.fadeSeconds + 0.2;
      }
      if (voice.on && voice.sources.length && now >= voice.next) this._play(voice, Math.min(c.loopFadeSeconds, 3));
      // a piece that has faded out stops, so that it starts from its beginning next time
      if (!voice.on && voice.sources.length && now >= voice.offAt) {
        for (const s of voice.sources) {
          try {
            s.node.stop();
          } catch {
            // already stopped
          }
        }
        voice.sources.length = 0;
      }
      while (voice.sources.length && voice.sources[0].ends < now) voice.sources.shift();
    }
    const follow = (param, value, rate) => param.setTargetAtTime(value, now, rate);
    follow(this.musicGain.gain, c.musicVolume, 0.2);
    follow(this.ambienceGain.gain, this.enabled ? c.ambienceVolume : 0, 0.2);
    follow(this.birds.gain, want.birds * (this.def.ambience?.birds?.volume ?? 1), 0.6);
    follow(this.surf.gain, want.surf * 0.5, 0.6);
    follow(this.falls.gain, want.falls * 1.1, 0.4);
    follow(this.filter.frequency, want.muffled ? 420 : this.open, 0.15);
  }
}
