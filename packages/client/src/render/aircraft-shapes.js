// Aircraft and helicopter models built by code from the `visual` section of the aircraft file
// (our own assets: nothing to download or license). One builder makes every fixed-wing craft of the
// shop - cargo plane, racer, jet fighter - from a handful of numbers; another makes a helicopter.
//
// Model space, as in aircraft-model.js: nose towards -Z, right wing +X, up +Y, origin at the centre
// of gravity (body axes x, y, z of the flight core map to -Z, +X, -Y).
// Every model answers the same interface: { root, eye, setFloats, setCockpitView, update }.

import * as THREE from 'three';
import { MeshBuilder, createLitMaterial } from './common.js';

const GLASS = [0.1, 0.16, 0.22];
const DARK = [0.08, 0.08, 0.09];
const METAL = [0.55, 0.57, 0.6];
const lerp = (a, b, t) => a + (b - a) * t;

// Octagonal cross-section at station z.
function section(z, width, bottom, top, chamfer = 0.28) {
  const w = width / 2;
  const f = w * 0.55;
  const c = (top - bottom) * chamfer;
  return [
    [-f, top, z],
    [f, top, z],
    [w, top - c, z],
    [w, bottom + c * 0.6, z],
    [f, bottom, z],
    [-f, bottom, z],
    [-w, bottom + c * 0.6, z],
    [-w, top - c, z],
  ];
}

// Six-point airfoil section in the plane x = const, between chord fractions `from` and `to`.
function foil(x, y, zLead, chord, thickness, from = 0, to = 1) {
  const at = (t) => {
    const upper = t < 0.12 ? (t / 0.12) * 0.6 : t < 0.4 ? 0.6 + ((t - 0.12) / 0.28) * 0.4 : 1.0 - ((t - 0.4) / 0.6) * 0.88;
    const lower = t < 0.08 ? (-t / 0.08) * 0.4 : t < 0.4 ? -0.4 - ((t - 0.08) / 0.32) * 0.05 : -0.45 + ((t - 0.4) / 0.6) * 0.33;
    return [upper, lower];
  };
  const [u0, l0] = at(from);
  const [u1, l1] = at(to);
  const mid = (from + to) / 2;
  const [um, lm] = at(mid);
  const h = thickness / 2;
  return [
    [x, y + u0 * h, zLead + from * chord],
    [x, y + um * h, zLead + mid * chord],
    [x, y + u1 * h, zLead + to * chord],
    [x, y + l1 * h, zLead + to * chord],
    [x, y + lm * h, zLead + mid * chord],
    [x, y + l0 * h, zLead + from * chord],
  ];
}

// The same profile standing upright (a fin): thickness along x, height y.
function finFoil(x, y, zLead, chord, thickness, from = 0, to = 1) {
  return foil(0, 0, zLead, chord, thickness, from, to).map(([, dy, z]) => [x + dy, y, z]);
}

// How the fuselage swells along its length: [fraction of length, width, top, bottom] (1 = full size).
const PROFILES = {
  cargo: [
    [0, 0.22, 0.3, 0.55],
    [0.07, 0.72, 0.72, 0.95],
    [0.2, 1, 1, 1],
    [0.6, 1, 1, 1],
    [0.82, 0.55, 0.92, 0.42],
    [1, 0.1, 0.78, -0.4],
  ],
  racer: [
    [0, 0.34, 0.34, 0.45],
    [0.1, 0.8, 0.72, 0.85],
    [0.3, 1, 1, 1],
    [0.52, 0.95, 1, 0.95],
    [0.82, 0.48, 0.6, 0.35],
    [1, 0.08, 0.4, -0.3],
  ],
  jet: [
    [0, 0.03, 0.12, -0.05],
    [0.1, 0.38, 0.45, 0.45],
    [0.27, 0.8, 0.9, 0.9],
    [0.5, 1, 1, 1],
    [0.86, 0.95, 0.86, 0.9],
    [1, 0.7, 0.62, 0.6],
  ],
};

function mesh(builder, material) {
  return new THREE.Mesh(builder.build(), material);
}

// A part that turns about a hinge: the geometry is built around `pivot`, the mesh sits at it.
function hinged(points, pivot, color, material, caps = true) {
  const b = new MeshBuilder();
  const moved = points.map((sec) => sec.map(([x, y, z]) => [x - pivot[0], y - pivot[1], z - pivot[2]]));
  b.loft(moved, () => color, caps, caps);
  const m = mesh(b, material);
  m.position.set(pivot[0], pivot[1], pivot[2]);
  return m;
}

function wheelMesh(radius, material) {
  const b = new MeshBuilder();
  const ring = (x, r) => Array.from({ length: 10 }, (_, i) => [x, Math.cos((i / 10) * Math.PI * 2) * r, Math.sin((i / 10) * Math.PI * 2) * r]);
  b.loft([ring(-radius * 0.35, radius), ring(radius * 0.35, radius)], () => DARK);
  b.box(0, 0, 0, radius * 0.8, radius * 0.9, radius * 0.9, METAL);
  return mesh(b, material);
}

// Wheels and struts at the wheel contact points of the aircraft file; floats along the float points.
function buildGear(json, visual, material, root, attachY) {
  const r = visual.wheel || 0.25;
  const wheels = [];
  const fixed = new MeshBuilder();
  json.gear.forEach((p, index) => {
    if (p.type !== 'wheel') return;
    const x = p.pos[1];
    const yContact = -p.pos[2];
    const z = -p.pos[0];
    const w = wheelMesh(r, material);
    w.position.set(x, yContact + r, z);
    root.add(w);
    wheels.push({ mesh: w, index, base: yContact + r, travel: p.travel || 0.15 });
    // strut up to the body or the wing
    const top = attachY(x, z);
    fixed.box(x * 0.92, (yContact + r + top) / 2, z, 0.09, Math.max(0.1, top - yContact - r), 0.12, METAL);
  });
  const floatPoints = json.gear.filter((p) => p.type === 'float');
  let floats = null;
  if (floatPoints.length) {
    const fb = new MeshBuilder();
    for (const side of [-1, 1]) {
      const pts = floatPoints.filter((p) => Math.sign(p.pos[1]) === side);
      if (!pts.length) continue;
      const x = pts[0].pos[1];
      const zFront = -Math.max(...pts.map((p) => p.pos[0])) - 0.7;
      const zBack = -Math.min(...pts.map((p) => p.pos[0])) + 0.6;
      const bottom = -Math.max(...pts.map((p) => p.pos[2]));
      const top = bottom + (pts[0].height || 0.45);
      const at = (t, wide, low, high) =>
        section(lerp(zFront, zBack, t), wide, lerp(top, bottom, low), lerp(bottom, top, high)).map(([px, py, pz]) => [px + x, py, pz]);
      fb.loft([at(0, 0.1, 0.25, 0.95), at(0.12, 0.5, 0.8, 1), at(0.5, 0.6, 1, 1), at(0.85, 0.5, 0.85, 1), at(1, 0.2, 0.4, 0.95)], (s, i) =>
        i === 0 || i === 1 ? visual.accent : visual.body,
      );
      fb.box(x, (top + attachY(x, 0)) / 2, -0.9, 0.08, Math.max(0.1, attachY(x, 0) - top), 0.1, METAL);
      fb.box(x, (top + attachY(x, 0)) / 2, 0.9, 0.08, Math.max(0.1, attachY(x, 0) - top), 0.1, METAL);
    }
    floats = mesh(fb, material);
    root.add(floats);
  }
  root.add(mesh(fixed, material));
  return { wheels, floats };
}

// Propeller: blades that blur into a disc as the speed of rotation grows.
function buildProp(diameter, blades, material, discOpacity = 0.2) {
  const group = new THREE.Group();
  const b = new MeshBuilder();
  const r = diameter / 2;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const tip = [c * r, s * r, 0];
    const w = 0.09;
    b.quad(
      [-s * w, c * w, 0],
      [s * w, -c * w, 0],
      [tip[0] + s * w * 0.6, tip[1] - c * w * 0.6, 0.02],
      [tip[0] - s * w * 0.6, tip[1] + c * w * 0.6, 0.02],
      DARK,
    );
    b.quad(
      [s * w, -c * w, 0],
      [-s * w, c * w, 0],
      [tip[0] - s * w * 0.6, tip[1] + c * w * 0.6, 0.02],
      [tip[0] + s * w * 0.6, tip[1] - c * w * 0.6, 0.02],
      DARK,
    );
  }
  const bladeMesh = mesh(b, material);
  const discMaterial = new THREE.MeshBasicMaterial({
    color: 0x1a1a1c,
    transparent: true,
    opacity: discOpacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 28), discMaterial);
  group.add(bladeMesh, disc);
  let angle = 0;
  return {
    group,
    // rpm: speed of rotation; axis: 'z' for a propeller, 'y' for a rotor (the group is turned by the caller)
    spin(rpm, dt, fullBlurRpm) {
      angle = (angle + ((rpm * Math.PI) / 30) * dt) % (Math.PI * 2);
      bladeMesh.rotation.z = -angle;
      const blur = Math.min(1, Math.max(0, (rpm - fullBlurRpm * 0.3) / (fullBlurRpm * 0.7)));
      discMaterial.opacity = discOpacity * blur;
      disc.visible = blur > 0.01;
      bladeMesh.visible = blur < 0.95;
    },
  };
}

// ---------------------------------------------------------------- fixed-wing aircraft
function createPlaneModel(json) {
  const v = json.visual;
  const root = new THREE.Group();
  const material = createLitMaterial({ specular: 0.25 });
  const f = v.fuselage;
  const length = f.nose + f.tail;
  const bottomY = -f.belly;
  const topY = f.height - f.belly;
  const midY = (topY + bottomY) / 2;

  // fuselage
  const body = new MeshBuilder();
  const profile = PROFILES[v.profile] || PROFILES.racer;
  const stations = profile.map(([t, wide, up, down]) =>
    section(-f.nose + t * length, f.width * wide, lerp(midY, bottomY, down), lerp(midY, topY, up)),
  );
  body.loft(stations, (s) => (s === 0 || s === stations.length - 2 ? v.accent : v.body));
  const fuselage = mesh(body, material);
  root.add(fuselage);

  // glazing
  const glass = new MeshBuilder();
  if (v.canopy) {
    const c = v.canopy;
    const wide = f.width * 0.62;
    glass.loft(
      [
        section(c.from, wide * 0.35, topY - 0.12, topY + c.height * 0.25),
        section(lerp(c.from, c.to, 0.3), wide, topY - 0.15, topY + c.height),
        section(lerp(c.from, c.to, 0.7), wide, topY - 0.15, topY + c.height * 0.9),
        section(c.to, wide * 0.4, topY - 0.12, topY + c.height * 0.2),
      ],
      () => GLASS,
    );
  } else {
    // windscreen and a row of side windows
    const z0 = -f.nose + length * 0.17;
    glass.box(0, topY - f.height * 0.2, z0, f.width * 0.86, f.height * 0.26, 0.5, GLASS);
    for (let i = 0; i < 4; i++) {
      for (const side of [-1, 1]) glass.box(side * f.width * 0.5, topY - f.height * 0.3, z0 + 1.1 + i * 0.95, 0.04, f.height * 0.2, 0.55, GLASS);
    }
  }
  const glazing = mesh(glass, material);
  root.add(glazing);

  // wings: a fixed front part, and flaps (inboard) and ailerons (outboard) on the trailing edge
  const w = v.wing;
  const half = w.span / 2;
  const rootX = f.width * 0.32;
  const wingAt = (side, t, from, to) =>
    foil(
      side * lerp(rootX, half, t),
      w.y + w.dihedral * half * t,
      lerp(w.z, w.z + w.sweep, t),
      lerp(w.rootChord, w.tipChord, t),
      w.thickness * lerp(1, 0.55, t),
      from,
      to,
    );
  const fixedParts = new MeshBuilder();
  const moving = {};
  for (const side of [-1, 1]) {
    const sections = [wingAt(side, 0, 0, 0.72), wingAt(side, 1, 0, 0.72)];
    fixedParts.loft(side < 0 ? sections.reverse() : sections, () => v.body);
    // inboard stub of the trailing edge and the tip
    const part = (t0, t1, color) => {
      const secs = [wingAt(side, t0, 0.72, 1), wingAt(side, t1, 0.72, 1)];
      const hinge = wingAt(side, (t0 + t1) / 2, 0.72, 0.72)[0];
      return hinged(side < 0 ? secs.reverse() : secs, [hinge[0], w.y + w.dihedral * half * ((t0 + t1) / 2), hinge[2]], color, material);
    };
    moving[side < 0 ? 'flapL' : 'flapR'] = part(0.04, 0.52, v.body);
    moving[side < 0 ? 'aileronL' : 'aileronR'] = part(0.54, 0.96, v.accent);
  }
  root.add(moving.flapL, moving.flapR, moving.aileronL, moving.aileronR);

  // tailplane with elevator, fin(s) with rudder(s)
  const t = v.tail;
  const tailSweep = t.sweep ?? 0.25;
  const tailAt = (side, k, from, to) =>
    foil(side * lerp(0.05, t.span / 2, k), t.y, lerp(t.z, t.z + tailSweep, k), lerp(t.chord, t.chord * 0.6, k), 0.1, from, to);
  const elevatorB = new MeshBuilder();
  const elevatorPivot = [0, t.y, t.z + t.chord * 0.62];
  for (const side of [-1, 1]) {
    const fixed = [tailAt(side, 0, 0, 0.62), tailAt(side, 1, 0, 0.62)];
    fixedParts.loft(side < 0 ? fixed.reverse() : fixed, () => v.body);
    const secs = [tailAt(side, 0, 0.62, 1), tailAt(side, 1, 0.62, 1)].map((sec) =>
      sec.map(([x, y, z]) => [x - elevatorPivot[0], y - elevatorPivot[1], z - elevatorPivot[2]]),
    );
    elevatorB.loft(side < 0 ? secs.reverse() : secs, () => v.accent);
  }
  const elevator = mesh(elevatorB, material);
  elevator.position.set(...elevatorPivot);
  root.add(elevator);
  const rudders = [];
  const finXs = t.twin ? [-f.width * 0.42, f.width * 0.42] : [0];
  const finBase = t.twin ? topY - 0.25 : topY - 0.35;
  for (const x of finXs) {
    const finAt = (k, from, to) =>
      finFoil(x, finBase + t.finHeight * k, lerp(t.z - 0.5, t.z + tailSweep + 0.5, k), lerp(t.chord * 1.25, t.chord * 0.6, k), 0.1, from, to);
    fixedParts.loft([finAt(0, 0, 0.65), finAt(1, 0, 0.65)], () => v.body);
    const hingeLow = finAt(0, 0.65, 0.65)[0];
    const rudder = hinged([finAt(0, 0.65, 1), finAt(1, 0.65, 1)], [x, finBase, hingeLow[2]], v.accent, material);
    rudders.push(rudder);
    root.add(rudder);
  }
  root.add(mesh(fixedParts, material));

  // engine
  const e = v.engine;
  let prop = null;
  let flame = null;
  if (e.type === 'jet') {
    const nozzle = new MeshBuilder();
    nozzle.loft([section(e.z - 0.5, 0.75, e.y - 0.38, e.y + 0.38), section(e.z + 0.35, 0.6, e.y - 0.3, e.y + 0.3)], () => DARK, false, false);
    // air intakes on the sides
    for (const side of [-1, 1]) nozzle.box(side * f.width * 0.52, midY, -f.nose + length * 0.36, 0.3, f.height * 0.45, 1.6, DARK);
    root.add(mesh(nozzle, material));
    flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.3, 2.6, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.3),
      new THREE.MeshBasicMaterial({
        color: 0xffa040,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    flame.position.set(0, e.y, e.z + 0.3);
    root.add(flame);
  } else {
    const spinner = new MeshBuilder();
    spinner.loft([section(e.z - 0.45, 0.06, e.y - 0.03, e.y + 0.03), section(e.z + 0.1, 0.5, e.y - 0.25, e.y + 0.25)], () => v.accent);
    root.add(mesh(spinner, material));
    prop = buildProp(e.diameter, e.blades || 2, material);
    prop.group.position.set(0, e.y, e.z - 0.12);
    root.add(prop.group);
  }

  // landing gear: struts go up to the wing if the wheel is under it, to the body otherwise
  const gear = buildGear(json, v, material, root, (x) => (Math.abs(x) > f.width * 0.5 ? Math.min(w.y, topY) : bottomY + 0.15));

  const flapMax = Math.max(...json.controls.flapsDeg, 1);
  return {
    root,
    eye: new THREE.Vector3(...(v.eye || [0, topY, -f.nose * 0.3])),
    setFloats() {},
    setCockpitView(inside) {
      fuselage.visible = !inside;
      glazing.visible = !inside;
    },
    update(state, dt) {
      const c = state.controls;
      moving.aileronL.rotation.x = c.aileron;
      moving.aileronR.rotation.x = -c.aileron;
      const flap = ((c.flapsDeg * Math.PI) / 180) * (flapMax > 0 ? 1 : 0);
      moving.flapL.rotation.x = flap;
      moving.flapR.rotation.x = flap;
      elevator.rotation.x = c.elevator;
      for (const rudder of rudders) rudder.rotation.y = -c.rudder;
      for (const wheel of gear.wheels) {
        wheel.mesh.position.y = wheel.base + Math.min(state.gearCompression[wheel.index] || 0, wheel.travel);
        wheel.mesh.rotation.x -= (state.groundSpeed / (v.wheel || 0.25)) * dt;
      }
      if (prop) prop.spin(state.rpm, dt, 1500);
      if (flame) {
        const power = Math.max(0, c.throttle - 0.15);
        flame.visible = power > 0.02;
        flame.scale.set(0.7 + power * 0.5, 0.7 + power * 0.5, 0.25 + power * 1.1 + Math.sin(state.time * 60) * 0.04);
        flame.material.opacity = 0.25 + power * 0.5;
      }
    },
  };
}

// ---------------------------------------------------------------- helicopter
function createHelicopterModel(json) {
  const v = json.visual;
  const root = new THREE.Group();
  const material = createLitMaterial({ specular: 0.3 });
  const c = v.cabin;
  const bottomY = -c.belly;
  const topY = c.height - c.belly;
  const midY = (topY + bottomY) / 2;
  const zNose = -c.nose;
  const zBack = c.length - c.nose;

  // cabin pod: a glass nose and a solid back
  const pod = new MeshBuilder();
  pod.loft(
    [
      section(zNose, c.width * 0.3, lerp(midY, bottomY, 0.3), lerp(midY, topY, 0.15)),
      section(lerp(zNose, zBack, 0.18), c.width * 0.85, lerp(midY, bottomY, 0.85), lerp(midY, topY, 0.75)),
      section(lerp(zNose, zBack, 0.45), c.width, bottomY, topY),
      section(lerp(zNose, zBack, 0.8), c.width * 0.85, lerp(midY, bottomY, 0.8), topY),
      section(zBack, c.width * 0.3, lerp(midY, bottomY, 0.1), lerp(midY, topY, 0.7)),
    ],
    (s, i) => (s <= 1 && (i <= 2 || i === 7) ? GLASS : s === 3 ? v.accent : v.body),
  );
  const fuselage = mesh(pod, material);
  root.add(fuselage);

  // tail boom, fin, stabiliser, rotor mast
  const fixed = new MeshBuilder();
  const boomEnd = zBack + v.boom;
  const boomY = lerp(midY, topY, 0.45);
  fixed.loft([section(zBack - 0.3, 0.5, boomY - 0.25, boomY + 0.25), section(boomEnd, 0.16, boomY + 0.05, boomY + 0.25)], () => v.body);
  fixed.loft([finFoil(0, boomY - 0.5, boomEnd - 0.9, 0.9, 0.08), finFoil(0, boomY + 1.25, boomEnd - 0.3, 0.55, 0.06)], () => v.accent);
  for (const side of [-1, 1]) {
    const secs = [foil(side * 0.05, boomY + 0.1, boomEnd - 1.9, 0.5, 0.06), foil(side * 0.95, boomY + 0.1, boomEnd - 1.8, 0.4, 0.05)];
    fixed.loft(side < 0 ? secs.reverse() : secs, () => v.body);
  }
  const hubY = json.rotor.hubHeight;
  fixed.box(0, (topY + hubY) / 2, 0, 0.16, hubY - topY + 0.1, 0.16, METAL);
  fixed.box(0, topY + 0.14, 0.15, c.width * 0.55, 0.3, 1.5, v.accent); // engine cowling
  root.add(mesh(fixed, material));

  // main rotor (turns about the vertical axis) and tail rotor
  const main = buildProp(json.rotor.radius * 2, v.blades || 3, material, 0.16);
  main.group.rotation.x = -Math.PI / 2;
  main.group.position.set(0, hubY, 0);
  const tailRotor = buildProp(v.tailRotor * 2, 2, material, 0.2);
  tailRotor.group.rotation.y = Math.PI / 2;
  tailRotor.group.position.set(0.14, boomY + 0.7, boomEnd - 0.25);
  root.add(main.group, tailRotor.group);

  // skids (or wheels) from the contact points of the file
  const skids = new MeshBuilder();
  const contact = json.gear.filter((p) => p.type === 'wheel');
  for (const side of [-1, 1]) {
    const pts = contact.filter((p) => Math.sign(p.pos[1]) === side);
    if (!pts.length) continue;
    const x = pts[0].pos[1];
    const y = -pts[0].pos[2] + 0.05;
    const z0 = -Math.max(...pts.map((p) => p.pos[0])) - 0.5;
    const z1 = -Math.min(...pts.map((p) => p.pos[0])) + 0.4;
    skids.box(x, y, (z0 + z1) / 2, 0.09, 0.09, z1 - z0, DARK);
    skids.box(x, y + 0.14, z0 + 0.05, 0.09, 0.3, 0.09, DARK);
    for (const z of [lerp(z0, z1, 0.3), lerp(z0, z1, 0.75)])
      skids.box(x * 0.8, (y + bottomY + 0.1) / 2, z, 0.07, Math.max(0.1, bottomY + 0.1 - y), 0.07, METAL);
  }
  root.add(mesh(skids, material));
  const gear = buildGear(
    { ...json, gear: json.gear.map((p) => (p.type === 'wheel' ? { ...p, type: 'skid' } : p)) },
    v,
    material,
    root,
    () => bottomY + 0.1,
  );

  return {
    root,
    eye: new THREE.Vector3(...(v.eye || [-0.3, midY + 0.3, zNose + 1.2])),
    setFloats() {},
    setCockpitView(inside) {
      fuselage.visible = !inside;
    },
    update(state, dt) {
      main.spin(state.rpm, dt, 260);
      tailRotor.spin(state.rpm * 5, dt, 1300);
      if (gear.floats) gear.floats.visible = true;
    },
  };
}

// ---------------------------------------------------------------- rocket lander
function createRocketModel(json) {
  const v = json.visual;
  const root = new THREE.Group();
  const material = createLitMaterial({ specular: 0.35 });
  const body = new MeshBuilder();
  // a stubby capsule standing upright: sections are horizontal rings
  const ring = (y, r) => Array.from({ length: 10 }, (_, i) => [Math.cos((i / 10) * Math.PI * 2) * r, y, Math.sin((i / 10) * Math.PI * 2) * r]);
  body.loft(
    [ring(-0.9, 0.9), ring(-0.6, 1.25), ring(0.9, 1.25), ring(1.9, 0.8), ring(2.6, 0.12)],
    (s) => (s === 0 || s === 3 ? v.accent : v.body),
    true,
    true,
  );
  // a window band and the engine bell
  body.box(0, 0.75, -1.22, 0.9, 0.5, 0.12, GLASS);
  body.loft([ring(-0.9, 0.45), ring(-1.35, 0.75)], () => DARK, false, false);
  const fuselage = mesh(body, material);
  root.add(fuselage);
  // legs to the contact points of the file
  const legs = new MeshBuilder();
  for (const p of json.gear.filter((g) => g.type === 'wheel')) {
    const x = p.pos[1];
    const z = -p.pos[0];
    const y = -p.pos[2];
    legs.loft(
      [
        [
          [x * 0.55 - 0.07, -0.5, z * 0.55],
          [x * 0.55 + 0.07, -0.5, z * 0.55],
          [x * 0.55, -0.36, z * 0.55],
        ],
        [
          [x - 0.07, y + 0.12, z],
          [x + 0.07, y + 0.12, z],
          [x, y + 0.26, z],
        ],
      ],
      () => METAL,
    );
    legs.box(x, y + 0.06, z, 0.5, 0.12, 0.5, DARK);
  }
  root.add(mesh(legs, material));
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.6, 3.2, 12, 1, true).rotateX(Math.PI).translate(0, -1.6, 0),
    new THREE.MeshBasicMaterial({
      color: 0xffb040,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  flame.position.set(0, -1.3, 0);
  root.add(flame);
  return {
    root,
    eye: new THREE.Vector3(...(v.eye || [0, 0.6, -0.6])),
    setFloats() {},
    setCockpitView(inside) {
      fuselage.visible = !inside;
    },
    update(state) {
      // the engine burns in proportion to the thrust it gives
      const power = Math.max(0, state.thrust / (json.mass.total * 9.81 * 3));
      flame.visible = power > 0.01;
      flame.scale.set(0.6 + power, 0.2 + power * 1.6 + Math.sin(state.time * 70) * 0.04, 0.6 + power);
      flame.material.opacity = 0.35 + power * 0.5;
    },
  };
}

// ---------------------------------------------------------------- diving boat
function createSubModel(json) {
  const v = json.visual;
  const root = new THREE.Group();
  const material = createLitMaterial({ specular: 0.4 });
  const body = new MeshBuilder();
  const r = json.hull.radius;
  body.loft(
    [
      section(-4.2, 0.2, -0.1, 0.1),
      section(-3.3, r * 1.5, -r * 0.75, r * 0.75),
      section(-1, r * 2, -r, r),
      section(2, r * 2, -r, r),
      section(3.6, r * 1.1, -r * 0.5, r * 0.6),
      section(4.4, 0.15, -0.05, 0.1),
    ],
    (s) => (s === 0 || s === 4 ? v.accent : v.body),
  );
  // the tower, a glass nose and the fins
  body.loft([section(-1.4, 0.9, r - 0.1, r + 1.1), section(0.6, 0.9, r - 0.1, r + 1.0)], () => v.accent);
  body.box(0, 0.25, -3.6, r * 1.3, r * 0.9, 0.6, GLASS);
  body.box(0, 0, 3.5, 3.4, 0.08, 0.9, v.accent);
  body.box(0, 0.2, 3.5, 0.08, 2.2, 0.9, v.accent);
  body.box(0, -r - 0.12, -0.5, 0.5, 0.25, 3.2, DARK);
  const fuselage = mesh(body, material);
  root.add(fuselage);
  const screw = buildProp(1.4, 4, material, 0.25);
  screw.group.position.set(0, 0, 4.5);
  root.add(screw.group);
  return {
    root,
    eye: new THREE.Vector3(...(v.eye || [0, 0.9, -1.2])),
    setFloats() {},
    setCockpitView(inside) {
      fuselage.visible = !inside;
    },
    update(state, dt) {
      screw.spin(state.rpm, dt, 500);
    },
  };
}

// A boat that stays on the surface: a hull with a pointed bow, a wheelhouse (open, or aft on a cargo
// boat with crates on its deck), a screw. Forward is -z.
function createBoatModel(json) {
  const v = json.visual;
  const root = new THREE.Group();
  const material = createLitMaterial({ specular: 0.3 });
  const body = new MeshBuilder();
  const L = v.length;
  const B = v.beam;
  const r = json.hull.radius;
  const deck = r * 0.75;
  // the hull: narrow at the bow, full amidships, a flat transom
  body.loft(
    [
      section(-L / 2, 0.12, deck - 0.1, deck + 0.12),
      section(-L * 0.3, B * 0.75, -r * 0.7, deck),
      section(L * 0.1, B, -r, deck),
      section(L / 2, B * 0.9, -r * 0.8, deck),
    ],
    (s) => (s === 0 ? v.accent : v.body),
  );
  body.box(0, deck + 0.04, L * 0.08, B * 0.86, 0.08, L * 0.72, [0.62, 0.5, 0.36]); // planks of the deck
  if (v.cabin === 'aft') {
    // a wheelhouse at the stern, the hold forward of it full of crates
    body.box(0, deck + 1.5, L * 0.33, B * 0.7, 2.9, L * 0.16, [0.93, 0.93, 0.9]);
    body.box(0, deck + 2.2, L * 0.33 - L * 0.081, B * 0.6, 0.9, 0.06, GLASS);
    body.box(0, deck + 3.05, L * 0.33, B * 0.78, 0.14, L * 0.19, v.accent);
    body.box(B * 0.2, deck + 3.9, L * 0.37, 0.5, 1.5, 0.5, DARK); // funnel
    for (let i = 0; i < 6; i++) {
      const z = -L * 0.3 + (i % 3) * L * 0.15;
      const x = (i < 3 ? -1 : 1) * B * 0.2;
      body.box(x, deck + 0.55, z, B * 0.32, 1.0, L * 0.12, i % 2 ? [0.55, 0.38, 0.22] : v.accent);
    }
    for (const x of [-B * 0.46, B * 0.46]) body.box(x, deck + 0.35, -L * 0.05, 0.08, 0.6, L * 0.66, v.accent); // rails
  } else {
    // an open boat: a windscreen, a seat, an engine cover
    body.box(0, deck + 0.5, -L * 0.1, B * 0.7, 0.7, 0.06, GLASS);
    body.box(0, deck + 0.3, L * 0.08, B * 0.5, 0.5, L * 0.12, v.accent);
    body.box(0, deck + 0.35, L * 0.36, B * 0.55, 0.6, L * 0.16, DARK);
    for (const x of [-B * 0.43, B * 0.43]) body.box(x, deck + 0.14, L * 0.05, 0.1, 0.2, L * 0.7, v.accent);
  }
  const hullMesh = mesh(body, material);
  root.add(hullMesh);
  const screw = buildProp(Math.min(1.4, B * 0.3), 3, material, 0.22);
  screw.group.position.set(0, -r * 0.6, L / 2 + 0.2);
  root.add(screw.group);
  return {
    root,
    eye: new THREE.Vector3(...(v.eye || [0, 1.6, 0])),
    setFloats() {},
    setCockpitView() {},
    update(state, dt) {
      screw.spin(state.rpm, dt, 500);
    },
  };
}

// The model for an aircraft file; null if the file has no `visual` section (the classic model is used).
export function createShapeModel(json) {
  const kind = json.visual?.kind;
  if (kind === 'plane') return createPlaneModel(json);
  if (kind === 'heli') return createHelicopterModel(json);
  if (kind === 'rocket') return createRocketModel(json);
  if (kind === 'sub') return createSubModel(json);
  if (kind === 'boat') return createBoatModel(json);
  return null;
}
