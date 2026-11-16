// Ocean waves: one description shared by the physics (wave height under a point) and by the
// ocean shader, so what the simulation touches is what the player sees.
// Each wave: direction (rad, measured from north towards east), length (m), amplitude (m).

export const WAVES = [
  { dir: 0.6, length: 61, amplitude: 0.42 },
  { dir: 1.3, length: 37, amplitude: 0.24 },
  { dir: -0.4, length: 23, amplitude: 0.13 },
  { dir: 2.2, length: 13, amplitude: 0.07 },
];

const G = 9.81;

const compiled = WAVES.map((w) => {
  const k = (2 * Math.PI) / w.length;
  return { kn: Math.cos(w.dir) * k, ke: Math.sin(w.dir) * k, omega: Math.sqrt(G * k), amplitude: w.amplitude };
});

// Height of the sea surface (m above mean sea level) at a point and time.
export function waveHeight(north, east, time) {
  let h = 0;
  for (let i = 0; i < compiled.length; i++) {
    const w = compiled[i];
    h += w.amplitude * Math.sin(w.kn * north + w.ke * east - w.omega * time);
  }
  return h;
}

// GLSL: the same sum of waves. `p` is (east, north) in metres. Returns the height and its gradient.
export const WAVES_GLSL = `
const int WAVE_COUNT = ${compiled.length};
const vec4 WAVES[${compiled.length}] = vec4[${compiled.length}](
${compiled.map((w) => `  vec4(${w.ke.toFixed(6)}, ${w.kn.toFixed(6)}, ${w.omega.toFixed(6)}, ${w.amplitude.toFixed(4)})`).join(',\n')}
);
// xy: gradient (d/dEast, d/dNorth), z: height
vec3 seaWaves(vec2 p, float time, float fade) {
  vec3 r = vec3(0.0);
  for (int i = 0; i < WAVE_COUNT; i++) {
    vec4 w = WAVES[i];
    float phase = dot(w.xy, p) - w.z * time;
    float a = w.w * fade;
    r.z += a * sin(phase);
    r.xy += a * cos(phase) * w.xy;
  }
  return r;
}
`;
