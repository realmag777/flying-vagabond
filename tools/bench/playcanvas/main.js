// Benchmark variant: PlayCanvas engine (WebGL2 device).
import * as pc from 'playcanvas';
import * as S from '../shared/scene.js';
import { createHarness, VIEW } from '../shared/harness.js';

const harness = createHarness('playcanvas-webgl2');

const tGen0 = performance.now();
const data = S.buildScene();
const sceneGenMs = performance.now() - tGen0;

const tInit0 = performance.now();
const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
// AppBase with only the systems we use, so the bundle is tree-shaken as far as the engine allows.
const device = await pc.createGraphicsDevice(canvas, {
  deviceTypes: ['webgl2'],
  antialias: true,
  powerPreference: 'high-performance',
  alpha: false,
});
const options = new pc.AppOptions();
options.graphicsDevice = device;
options.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
options.resourceHandlers = [];
const app = new pc.AppBase(canvas);
app.init(options);
device.maxPixelRatio = 1;
app.setCanvasFillMode(pc.FILLMODE_NONE);
app.setCanvasResolution(pc.RESOLUTION_FIXED, VIEW.width, VIEW.height);
canvas.style.width = '100%';
canvas.style.height = '100%';

const fogColor = new pc.Color(S.FOG.color[0], S.FOG.color[1], S.FOG.color[2]);
app.scene.fog.type = pc.FOG_EXP2;
app.scene.fog.color.copy(fogColor);
app.scene.fog.density = S.FOG.density;
app.scene.ambientLight.set(S.LIGHT.ambient, S.LIGHT.ambient, S.LIGHT.ambient);

const cameraEntity = new pc.Entity('camera');
cameraEntity.addComponent('camera', {
  fov: S.CAMERA.fovDeg,
  nearClip: S.CAMERA.near,
  farClip: S.CAMERA.far,
  clearColor: fogColor,
  gammaCorrection: pc.GAMMA_SRGB,
  toneMapping: pc.TONEMAP_LINEAR,
});
app.root.addChild(cameraEntity);

const light = new pc.Entity('sun');
light.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), intensity: S.LIGHT.diffuse, castShadows: false });
// A directional light shines along its local -Y axis.
const dir = new pc.Vec3(S.LIGHT.dir[0], S.LIGHT.dir[1], S.LIGHT.dir[2]);
light.setRotation(new pc.Quat().setFromDirections(pc.Vec3.UP, dir));
app.root.addChild(light);

const material = new pc.StandardMaterial();
material.diffuse.set(1, 1, 1);
material.diffuseVertexColor = true;
material.specular.set(0, 0, 0);
material.gloss = 0;
material.useSkybox = false;
material.update();

function meshOf(m) {
  const mesh = new pc.Mesh(device);
  mesh.setPositions(m.positions);
  mesh.setNormals(m.normals);
  mesh.setColors32(m.colors);
  mesh.setIndices(m.indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

function addMesh(mesh, mat = material) {
  const entity = new pc.Entity();
  const mi = new pc.MeshInstance(mesh, mat);
  entity.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
  app.root.addChild(entity);
  return { entity, mi };
}

const chunkInstances = data.chunks.map((chunk) =>
  chunk.lods.map((lod) => {
    const { mi } = addMesh(meshOf(lod));
    mi.visible = false;
    return mi;
  }),
);
const chunkLod = new Int8Array(data.chunks.length).fill(-1);

addMesh(meshOf(data.runway));
addMesh(meshOf(data.water));

const treeMesh = meshOf(data.treeMesh);
const instancingFormat = pc.VertexFormat.getDefaultInstancingFormat(device);
for (const cell of data.trees) {
  const { mi } = addMesh(treeMesh);
  const vb = new pc.VertexBuffer(device, instancingFormat, cell.count, { data: cell.matrices });
  mi.setInstancing(vb, true);
  const aabb = new pc.BoundingBox();
  aabb.setMinMax(new pc.Vec3(cell.min[0], cell.min[1], cell.min[2]), new pc.Vec3(cell.max[0], cell.max[1], cell.max[2]));
  mi.setCustomAabb(aabb);
}

const aircraft = addMesh(meshOf(data.aircraft));

const cloudMesh = new pc.Mesh(device);
cloudMesh.setPositions(data.cloud.positions);
cloudMesh.setIndices(data.cloud.indices);
cloudMesh.update(pc.PRIMITIVE_TRIANGLES);
const cloudMaterial = new pc.ShaderMaterial({
  uniqueName: 'benchClouds',
  attributes: { aPosition: pc.SEMANTIC_POSITION },
  vertexGLSL: `
    attribute vec3 aPosition;
    uniform mat4 matrix_viewProjection;
    varying vec3 vWorld;
    void main() {
      vWorld = aPosition;
      gl_Position = matrix_viewProjection * vec4(aPosition, 1.0);
    }`,
  fragmentGLSL: `
    uniform float uTime;
    uniform vec3 uCam;
    varying vec3 vWorld;
    ${S.CLOUD_GLSL}
    void main() {
      gl_FragColor = cloudColor(vWorld, uCam, uTime);
    }`,
});
cloudMaterial.blendType = pc.BLEND_NORMAL;
cloudMaterial.depthWrite = false;
cloudMaterial.cull = pc.CULLFACE_NONE;
cloudMaterial.update();
const clouds = addMesh(cloudMesh, cloudMaterial);
clouds.mi.cull = false;

// Count draw calls ourselves: the release build does not keep profiler counters.
let calls = 0;
let tris = 0;
const deviceDraw = device.draw.bind(device);
device.draw = (primitive, indexBuffer, numInstances, ...rest) => {
  calls++;
  tris += ((primitive?.count ?? 0) / 3) * (numInstances > 0 ? numInstances : 1);
  return deviceDraw(primitive, indexBuffer, numInstances, ...rest);
};

const engineInitMs = performance.now() - tInit0;
harness.ready(
  { engine: `playcanvas ${pc.version}`, api: device.deviceType, sceneGenMs: Math.round(sceneGenMs), engineInitMs: Math.round(engineInitMs) },
  device.gl,
);

const pos = [0, 0, 0];
const target = [0, 0, 0];
const mat = new pc.Mat4();
const quat = new pc.Quat();

const engineTick = app.tick;
app.tick = (timestamp, xrFrame) => {
  const t = harness.begin(timestamp ?? performance.now());
  S.cameraAt(t, pos, target);
  cameraEntity.setPosition(pos[0], pos[1], pos[2]);
  cameraEntity.lookAt(target[0], target[1], target[2]);
  S.aircraftMatrix(t, mat.data);
  quat.setFromMat4(mat);
  aircraft.entity.setPosition(mat.data[12], mat.data[13], mat.data[14]);
  aircraft.entity.setRotation(quat);
  for (let k = 0; k < chunkInstances.length; k++) {
    const lod = S.lodFor(data.chunks[k].center, pos);
    if (lod !== chunkLod[k]) {
      if (chunkLod[k] >= 0) chunkInstances[k][chunkLod[k]].visible = false;
      chunkInstances[k][lod].visible = true;
      chunkLod[k] = lod;
    }
  }
  cloudMaterial.setParameter('uTime', t);
  cloudMaterial.setParameter('uCam', pos);
  calls = 0;
  tris = 0;
  engineTick(timestamp, xrFrame);
  harness.end(calls, Math.round(tris));
};
app.start();
