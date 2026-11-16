// Benchmark variant: own minimal renderer on raw WebGL2 (no engine).
import * as S from '../shared/scene.js';
import { createHarness, VIEW } from '../shared/harness.js';

const harness = createHarness('raw-webgl2');

const tGen0 = performance.now();
const data = S.buildScene();
const sceneGenMs = performance.now() - tGen0;

const tInit0 = performance.now();
const canvas = document.createElement('canvas');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
canvas.style.width = '100%';
canvas.style.height = '100%';
document.body.appendChild(canvas);
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });

// ---------- shaders ----------
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'aPosition');
  gl.bindAttribLocation(p, 1, 'aNormal');
  gl.bindAttribLocation(p, 2, 'aColor');
  gl.bindAttribLocation(p, 3, 'aInstance');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const uniforms = {};
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const name = gl.getActiveUniform(p, i).name;
    uniforms[name] = gl.getUniformLocation(p, name);
  }
  return { p, uniforms };
}

const litVertex = (instanced) => `
in vec3 aPosition;
in vec3 aNormal;
in vec4 aColor;
${instanced ? 'in mat4 aInstance;' : 'uniform mat4 uModel;'}
uniform mat4 uViewProj;
out vec3 vColor;
out vec3 vWorld;
uniform vec3 uLightDir;
uniform vec2 uLight;
void main() {
  mat4 model = ${instanced ? 'aInstance' : 'uModel'};
  vec4 world = model * vec4(aPosition, 1.0);
  vec3 n = normalize(mat3(model) * aNormal);
  vColor = aColor.rgb * (uLight.x + uLight.y * max(dot(n, uLightDir), 0.0));
  vWorld = world.xyz;
  gl_Position = uViewProj * world;
}`;

const litFragment = `
in vec3 vColor;
in vec3 vWorld;
uniform vec4 uFog;
uniform vec3 uCam;
out vec4 outColor;
void main() {
  vec3 d = vWorld - uCam;
  float f = 1.0 - exp(-uFog.w * uFog.w * dot(d, d));
  outColor = vec4(mix(vColor, uFog.rgb, f), 1.0);
}`;

const progLit = program(litVertex(false), litFragment);
const progInst = program(litVertex(true), litFragment);
const progCloud = program(
  `
in vec3 aPosition;
uniform mat4 uViewProj;
out vec3 vWorld;
void main() {
  vWorld = aPosition;
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}`,
  `
in vec3 vWorld;
uniform float uTime;
uniform vec3 uCam;
out vec4 outColor;
${S.CLOUD_GLSL}
void main() {
  outColor = cloudColor(vWorld, uCam, uTime);
}`,
);

// ---------- geometry ----------
function buffer(target, dataArray) {
  const b = gl.createBuffer();
  gl.bindBuffer(target, b);
  gl.bufferData(target, dataArray, gl.STATIC_DRAW);
  return b;
}

function vaoOf(m, instanceMatrices) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  buffer(gl.ARRAY_BUFFER, m.positions);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  if (m.normals) {
    buffer(gl.ARRAY_BUFFER, m.normals);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    buffer(gl.ARRAY_BUFFER, m.colors);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, 0);
  }
  if (instanceMatrices) {
    buffer(gl.ARRAY_BUFFER, instanceMatrices);
    for (let c = 0; c < 4; c++) {
      gl.enableVertexAttribArray(3 + c);
      gl.vertexAttribPointer(3 + c, 4, gl.FLOAT, false, 64, c * 16);
      gl.vertexAttribDivisor(3 + c, 1);
    }
  }
  buffer(gl.ELEMENT_ARRAY_BUFFER, m.indices);
  gl.bindVertexArray(null);
  return { vao, count: m.indices.length };
}

const chunkVaos = data.chunks.map((chunk) => chunk.lods.map((lod) => vaoOf(lod)));
const runway = vaoOf(data.runway);
const water = vaoOf(data.water);
const aircraft = vaoOf(data.aircraft);
const trees = data.trees.map((cell) => ({ ...vaoOf(data.treeMesh, cell.matrices), cell }));
const clouds = vaoOf(data.cloud);

// ---------- math (column-major, allocation-free in the frame loop) ----------
const proj = new Float32Array(16);
const view = new Float32Array(16);
const viewProj = new Float32Array(16);
const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const aircraftModel = new Float32Array(16);
const planes = new Float32Array(24);

function perspective(out, fovDeg, aspect, near, far) {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
}

function lookAt(out, e, t) {
  let zx = e[0] - t[0];
  let zy = e[1] - t[1];
  let zz = e[2] - t[2];
  let l = Math.hypot(zx, zy, zz);
  zx /= l;
  zy /= l;
  zz /= l;
  let xx = zz;
  let xz = -zx;
  l = Math.hypot(xx, xz);
  xx /= l;
  xz /= l;
  const yx = zy * xz;
  const yy = zz * xx - zx * xz;
  const yz = -zy * xx;
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = 0;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * e[0] + xz * e[2]);
  out[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
  out[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
  out[15] = 1;
}

function multiply(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4];
    const b1 = b[c * 4 + 1];
    const b2 = b[c * 4 + 2];
    const b3 = b[c * 4 + 3];
    out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
}

function extractPlanes(m) {
  // Gribb-Hartmann: rows of the view-projection matrix.
  for (let i = 0; i < 6; i++) {
    const axis = i >> 1;
    const sign = i & 1 ? -1 : 1;
    const a = m[3] + sign * m[axis];
    const b = m[7] + sign * m[4 + axis];
    const c = m[11] + sign * m[8 + axis];
    const d = m[15] + sign * m[12 + axis];
    const l = Math.hypot(a, b, c);
    planes[i * 4] = a / l;
    planes[i * 4 + 1] = b / l;
    planes[i * 4 + 2] = c / l;
    planes[i * 4 + 3] = d / l;
  }
}

function sphereVisible(c, r) {
  for (let i = 0; i < 24; i += 4) {
    if (planes[i] * c[0] + planes[i + 1] * c[1] + planes[i + 2] * c[2] + planes[i + 3] < -r) return false;
  }
  return true;
}

// ---------- frame ----------
perspective(proj, S.CAMERA.fovDeg, VIEW.width / VIEW.height, S.CAMERA.near, S.CAMERA.far);
gl.viewport(0, 0, VIEW.width, VIEW.height);
gl.clearColor(S.FOG.color[0], S.FOG.color[1], S.FOG.color[2], 1);
gl.enable(gl.DEPTH_TEST);
gl.enable(gl.CULL_FACE);

const chunkDist = new Float32Array(data.chunks.length);
const order = new Uint16Array(data.chunks.length);
const pos = [0, 0, 0];
const target = [0, 0, 0];
let calls = 0;
let tris = 0;

function useLit(prog) {
  gl.useProgram(prog.p);
  gl.uniformMatrix4fv(prog.uniforms.uViewProj, false, viewProj);
  gl.uniform3f(prog.uniforms.uCam, pos[0], pos[1], pos[2]);
  gl.uniform3f(prog.uniforms.uLightDir, S.LIGHT.dir[0], S.LIGHT.dir[1], S.LIGHT.dir[2]);
  gl.uniform2f(prog.uniforms.uLight, S.LIGHT.ambient, S.LIGHT.diffuse);
  gl.uniform4f(prog.uniforms.uFog, S.FOG.color[0], S.FOG.color[1], S.FOG.color[2], S.FOG.density);
}

function draw(mesh, instances) {
  gl.bindVertexArray(mesh.vao);
  if (instances) gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0, instances);
  else gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  calls++;
  tris += (mesh.count / 3) * (instances || 1);
}

const engineInitMs = performance.now() - tInit0;
harness.ready({ engine: 'own renderer', api: 'webgl2', sceneGenMs: Math.round(sceneGenMs), engineInitMs: Math.round(engineInitMs) }, gl);

function frame(now) {
  requestAnimationFrame(frame);
  const t = harness.begin(now);
  calls = 0;
  tris = 0;
  S.cameraAt(t, pos, target);
  lookAt(view, pos, target);
  multiply(viewProj, proj, view);
  extractPlanes(viewProj);
  S.aircraftMatrix(t, aircraftModel);

  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.BLEND);
  gl.depthMask(true);
  gl.enable(gl.CULL_FACE);

  useLit(progLit);
  gl.uniformMatrix4fv(progLit.uniforms.uModel, false, identity);
  // Front-to-back order lets the depth test reject hidden fragments early.
  let visible = 0;
  for (let k = 0; k < chunkVaos.length; k++) {
    const c = data.chunks[k].center;
    if (!sphereVisible(c, data.chunks[k].radius)) continue;
    const dx = c[0] - pos[0];
    const dy = c[1] - pos[1];
    const dz = c[2] - pos[2];
    chunkDist[k] = dx * dx + dy * dy + dz * dz;
    let i = visible++;
    while (i > 0 && chunkDist[order[i - 1]] > chunkDist[k]) {
      order[i] = order[i - 1];
      i--;
    }
    order[i] = k;
  }
  for (let i = 0; i < visible; i++) {
    const k = order[i];
    draw(chunkVaos[k][S.lodFor(data.chunks[k].center, pos)]);
  }
  draw(runway);
  draw(water);
  gl.uniformMatrix4fv(progLit.uniforms.uModel, false, aircraftModel);
  draw(aircraft);

  useLit(progInst);
  for (let k = 0; k < trees.length; k++) {
    if (sphereVisible(trees[k].cell.center, trees[k].cell.radius)) draw(trees[k], trees[k].cell.count);
  }

  gl.useProgram(progCloud.p);
  gl.uniformMatrix4fv(progCloud.uniforms.uViewProj, false, viewProj);
  gl.uniform3f(progCloud.uniforms.uCam, pos[0], pos[1], pos[2]);
  gl.uniform1f(progCloud.uniforms.uTime, t);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.disable(gl.CULL_FACE);
  draw(clouds);

  harness.end(calls, Math.round(tris));
}
requestAnimationFrame(frame);
