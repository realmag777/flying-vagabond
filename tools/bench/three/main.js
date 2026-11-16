// Benchmark variant: Three.js (WebGLRenderer, WebGL2).
import * as THREE from 'three';
import * as S from '../shared/scene.js';
import { createHarness, VIEW } from '../shared/harness.js';

const harness = createHarness('three-webgl2');
THREE.ColorManagement.enabled = false;

const tGen0 = performance.now();
const data = S.buildScene();
const sceneGenMs = performance.now() - tGen0;

const tInit0 = performance.now();
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setPixelRatio(1);
renderer.setSize(VIEW.width, VIEW.height, false);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const fogColor = new THREE.Color(S.FOG.color[0], S.FOG.color[1], S.FOG.color[2]);
scene.background = fogColor;
scene.fog = new THREE.FogExp2(fogColor, S.FOG.density);
const sun = new THREE.DirectionalLight(0xffffff, S.LIGHT.diffuse * Math.PI);
sun.position.set(S.LIGHT.dir[0], S.LIGHT.dir[1], S.LIGHT.dir[2]);
scene.add(sun);
scene.add(new THREE.AmbientLight(0xffffff, S.LIGHT.ambient * Math.PI));

const camera = new THREE.PerspectiveCamera(S.CAMERA.fovDeg, VIEW.width / VIEW.height, S.CAMERA.near, S.CAMERA.far);
const material = new THREE.MeshLambertMaterial({ vertexColors: true });

function geometryOf(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.colors, 4, true));
  g.setIndex(new THREE.BufferAttribute(m.indices, 1));
  g.computeBoundingSphere();
  return g;
}

function staticMesh(m) {
  const mesh = new THREE.Mesh(geometryOf(m), material);
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  return mesh;
}

const chunkMeshes = data.chunks.map((chunk) =>
  chunk.lods.map((lod) => {
    const mesh = staticMesh(lod);
    mesh.visible = false;
    return mesh;
  }),
);
const chunkLod = new Int8Array(data.chunks.length).fill(-1);

staticMesh(data.runway);
staticMesh(data.water);

const treeGeometry = geometryOf(data.treeMesh);
for (const cell of data.trees) {
  const inst = new THREE.InstancedMesh(treeGeometry, material, cell.count);
  inst.instanceMatrix.array.set(cell.matrices);
  inst.instanceMatrix.needsUpdate = true;
  inst.matrixAutoUpdate = false;
  inst.boundingSphere = new THREE.Sphere(new THREE.Vector3(cell.center[0], cell.center[1], cell.center[2]), cell.radius);
  scene.add(inst);
}

const aircraft = new THREE.Mesh(geometryOf(data.aircraft), material);
aircraft.matrixAutoUpdate = false;
scene.add(aircraft);

const cloudGeometry = new THREE.BufferGeometry();
cloudGeometry.setAttribute('position', new THREE.BufferAttribute(data.cloud.positions, 3));
cloudGeometry.setIndex(new THREE.BufferAttribute(data.cloud.indices, 1));
const cloudMaterial = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() } },
  vertexShader: `
    varying vec3 vWorld;
    void main() {
      vWorld = position;
      gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform float uTime;
    uniform vec3 uCam;
    varying vec3 vWorld;
    ${S.CLOUD_GLSL}
    void main() {
      gl_FragColor = cloudColor(vWorld, uCam, uTime);
    }`,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const clouds = new THREE.Mesh(cloudGeometry, cloudMaterial);
clouds.frustumCulled = false;
clouds.matrixAutoUpdate = false;
scene.add(clouds);

renderer.compile(scene, camera);
const engineInitMs = performance.now() - tInit0;
harness.ready(
  { engine: `three ${THREE.REVISION}`, api: 'webgl2', sceneGenMs: Math.round(sceneGenMs), engineInitMs: Math.round(engineInitMs) },
  renderer.getContext(),
);

const pos = [0, 0, 0];
const target = [0, 0, 0];

function frame(now) {
  requestAnimationFrame(frame);
  const t = harness.begin(now);
  S.cameraAt(t, pos, target);
  camera.position.set(pos[0], pos[1], pos[2]);
  camera.lookAt(target[0], target[1], target[2]);
  S.aircraftMatrix(t, aircraft.matrix.elements);
  aircraft.matrixWorldNeedsUpdate = true;
  for (let k = 0; k < chunkMeshes.length; k++) {
    const lod = S.lodFor(data.chunks[k].center, pos);
    if (lod !== chunkLod[k]) {
      if (chunkLod[k] >= 0) chunkMeshes[k][chunkLod[k]].visible = false;
      chunkMeshes[k][lod].visible = true;
      chunkLod[k] = lod;
    }
  }
  cloudMaterial.uniforms.uTime.value = t;
  cloudMaterial.uniforms.uCam.value.set(pos[0], pos[1], pos[2]);
  renderer.render(scene, camera);
  harness.end(renderer.info.render.calls, renderer.info.render.triangles);
}
requestAnimationFrame(frame);
