// Flight recorder: saves the complete start state and the pilot's inputs for every physics step.
// Because the simulation is deterministic, feeding the same inputs back replays the same flight.

const FIELDS = ['pitch', 'roll', 'yaw', 'throttle', 'flaps', 'brakeLeft', 'brakeRight', 'parkingBrake', 'trim'];
const CHUNK = 240 * 60; // one minute of steps per block

export class Recorder {
  constructor() {
    this.mode = 'idle'; // 'idle' | 'recording' | 'playing'
    this.start = null;
    this.blocks = [];
    this.count = 0;
    this.cursor = 0;
    this.frame = { pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, brakeLeft: 0, brakeRight: 0, parkingBrake: 0, trim: 0 };
  }

  get seconds() {
    return this.count / 240;
  }

  get position() {
    return this.cursor / 240;
  }

  // startState: anything needed to restore the beginning (simulation, assists, settings).
  begin(startState) {
    this.mode = 'recording';
    this.start = startState;
    this.blocks = [];
    this.count = 0;
  }

  // Called once per physics step while recording, with the pilot's inputs (before the assists).
  push(controls) {
    const index = this.count % CHUNK;
    // full double precision: a rounded input would make the replay drift away from the original
    if (index === 0) this.blocks.push(new Float64Array(CHUNK * FIELDS.length));
    const block = this.blocks[this.blocks.length - 1];
    const o = index * FIELDS.length;
    for (let i = 0; i < FIELDS.length; i++) block[o + i] = controls[FIELDS[i]];
    this.count++;
  }

  stop() {
    this.mode = 'idle';
  }

  hasRecording() {
    return this.start !== null && this.count > 0;
  }

  play() {
    if (!this.hasRecording()) return null;
    this.mode = 'playing';
    this.cursor = 0;
    return this.start;
  }

  // Next recorded input, or null when the recording is over.
  next() {
    if (this.cursor >= this.count) {
      this.mode = 'idle';
      return null;
    }
    const block = this.blocks[Math.floor(this.cursor / CHUNK)];
    const o = (this.cursor % CHUNK) * FIELDS.length;
    for (let i = 0; i < FIELDS.length; i++) this.frame[FIELDS[i]] = block[o + i];
    this.cursor++;
    return this.frame;
  }
}
