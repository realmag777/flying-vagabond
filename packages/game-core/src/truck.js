// The quarry truck and the layout of a quarry. Pure rules: a simple car on flat ground (the picture
// puts it on the terrain), heaps of ore it scrapes with its blade, the store where it tips its load.
//
// Coordinates are world metres (north, east); heading in radians, 0 = north, clockwise.

export const DEFAULT_TRUCK_CONFIG = {
  maxSpeed: 9, // m/s forward
  reverseSpeed: 4, // m/s backwards
  digSpeed: 3, // m/s: the blade in a heap does not let the truck go faster
  accel: 6, // m/s^2
  brake: 12, // m/s^2 when the pedal is against the motion
  coast: 3, // m/s^2 with no pedal
  wheelbase: 3.4, // m
  maxSteer: 0.6, // rad at the front wheels
  steerRate: 2.2, // rad/s: how fast the wheels turn
  bladeReach: 2.8, // m from the centre of the truck to its blade
  heapRadius: 3.6, // m: the blade this close to the middle of a heap digs it
  storeRadius: 7, // m: the circle of the store
  storeSpeed: 1.2, // m/s: slower than this in the circle - the load is tipped
  margin: 16, // m of free ground around the heaps, inside the fence
};

// Where everything of a quarry is. quarry: an entry of data/economy.json with `site`
// { north, east (metres from the centre of the island), headingDeg, spacing }; island: { north, east }.
// Rows run along the heading, columns across it; the store is behind the first row.
export function quarryLayout(quarry, island, config = DEFAULT_TRUCK_CONFIG) {
  const site = quarry.site;
  const spacing = site.spacing || 9;
  const h = ((site.headingDeg || 0) * Math.PI) / 180;
  const centre = { north: island.north + site.north, east: island.east + site.east };
  const at = (along, right) => ({
    north: centre.north + Math.cos(h) * along - Math.sin(h) * right,
    east: centre.east + Math.sin(h) * along + Math.cos(h) * right,
  });
  const heaps = [];
  for (let r = 0; r < quarry.rows; r++)
    for (let c = 0; c < quarry.cols; c++) heaps.push(at((r - (quarry.rows - 1) / 2) * spacing, (c - (quarry.cols - 1) / 2) * spacing));
  const halfRows = ((quarry.rows - 1) / 2) * spacing;
  const halfCols = ((quarry.cols - 1) / 2) * spacing;
  const storeBack = halfRows + config.margin + config.storeRadius + 2;
  const radius = Math.hypot(storeBack + config.storeRadius, halfCols) + config.margin;
  return {
    centre,
    heading: h,
    spacing,
    heaps,
    store: at(-storeBack, 0),
    spawn: { ...at(-storeBack, 12), heading: h },
    radius, // the fence: the truck stays within this distance of the centre
  };
}

export class Truck {
  constructor(config = {}) {
    this.config = { ...DEFAULT_TRUCK_CONFIG, ...config };
    this.place(0, 0, 0);
  }

  place(north, east, heading) {
    this.north = north;
    this.east = east;
    this.heading = heading;
    this.speed = 0; // m/s along the heading; negative - backwards
    this.steer = 0; // rad, angle of the front wheels
  }

  // The point the blade is at.
  blade(out = {}) {
    out.north = this.north + Math.cos(this.heading) * this.config.bladeReach;
    out.east = this.east + Math.sin(this.heading) * this.config.bladeReach;
    return out;
  }

  // Index of the heap (with ore left) the blade is in, or -1.
  heapUnder(layout, heaps) {
    const b = this.blade(this._blade || (this._blade = {}));
    const reach = this.config.heapRadius;
    let best = -1;
    let bestD = reach * reach;
    for (let i = 0; i < layout.heaps.length; i++) {
      if (!(heaps[i] > 0)) continue;
      const dn = layout.heaps[i].north - b.north;
      const de = layout.heaps[i].east - b.east;
      const d = dn * dn + de * de;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  atStore(layout) {
    return Math.hypot(this.north - layout.store.north, this.east - layout.store.east) < this.config.storeRadius;
  }

  // drive: -1..1 (pedal: forward / backwards), steer: -1..1 (left / right);
  // slowed: the blade is in a heap. The truck never leaves the fence of the layout.
  step(dt, drive, steer, layout, slowed = false) {
    const c = this.config;
    drive = Math.max(-1, Math.min(1, drive));
    steer = Math.max(-1, Math.min(1, steer));
    // the front wheels turn at a limited rate, and less at speed
    const lock = c.maxSteer / (1 + Math.abs(this.speed) * 0.08);
    const wanted = steer * lock;
    const turn = c.steerRate * dt;
    this.steer += Math.max(-turn, Math.min(turn, wanted - this.steer));
    // the pedal
    const top = slowed ? c.digSpeed : c.maxSpeed;
    const back = slowed ? Math.min(c.digSpeed, c.reverseSpeed) : c.reverseSpeed;
    if (drive > 0) this.speed += (this.speed < 0 ? c.brake : c.accel) * drive * dt;
    else if (drive < 0) this.speed += (this.speed > 0 ? c.brake : c.accel) * drive * dt;
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), c.coast * dt);
    if (this.speed > top) this.speed = Math.max(top, this.speed - c.brake * dt);
    if (this.speed < -back) this.speed = Math.min(-back, this.speed + c.brake * dt);
    // a bicycle: the heading follows the front wheels
    this.heading += (this.speed / c.wheelbase) * Math.tan(this.steer) * dt;
    if (this.heading > Math.PI) this.heading -= 2 * Math.PI;
    if (this.heading < -Math.PI) this.heading += 2 * Math.PI;
    this.north += Math.cos(this.heading) * this.speed * dt;
    this.east += Math.sin(this.heading) * this.speed * dt;
    // the fence
    if (layout) {
      const dn = this.north - layout.centre.north;
      const de = this.east - layout.centre.east;
      const d = Math.hypot(dn, de);
      if (d > layout.radius) {
        this.north = layout.centre.north + (dn / d) * layout.radius;
        this.east = layout.centre.east + (de / d) * layout.radius;
        // what is left of the speed runs along the fence
        const outward = (Math.cos(this.heading) * dn + Math.sin(this.heading) * de) / d;
        if (outward * this.speed > 0) this.speed *= Math.max(0, 1 - Math.abs(outward));
      }
    }
  }

  serialize() {
    return { north: this.north, east: this.east, heading: this.heading, speed: this.speed, steer: this.steer };
  }

  restore(data) {
    Object.assign(this, { north: 0, east: 0, heading: 0, speed: 0, steer: 0 }, data || {});
  }
}

// One step of working a quarry: drive, dig whatever the blade is in, tip the load at the store.
// Returns { heap: index of the heap being dug or -1, dug, unloaded } (kilograms).
// canUnload: false keeps the load in the truck even at the store (a hired driver who cannot be paid).
export function mineStep(truck, economy, quarryId, layout, dt, drive, steer, out = {}, canUnload = true) {
  const state = economy.quarryState(quarryId);
  const heap = state ? truck.heapUnder(layout, state.heaps) : -1;
  truck.step(dt, drive, steer, layout, heap >= 0);
  out.heap = heap;
  out.dug = heap >= 0 ? economy.dig(quarryId, heap, dt) : 0;
  out.unloaded = 0;
  if (canUnload && state && economy.truckLoad(quarryId) > 0 && truck.atStore(layout) && Math.abs(truck.speed) < truck.config.storeSpeed)
    out.unloaded = economy.unloadTruck(quarryId);
  return out;
}

// A simple driver for the tests and for hired hands later: where to push the pedal and the wheel
// to get the blade (or the truck itself) to a point. Returns { drive, steer }.
export function driveTo(truck, north, east, { byBlade = true, stopWithin = 0 } = {}, out = {}) {
  const from = byBlade ? truck.blade({}) : truck;
  const dn = north - from.north;
  const de = east - from.east;
  const distance = Math.hypot(dn, de);
  let turn = Math.atan2(de, dn) - truck.heading;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  out.distance = distance;
  out.steer = Math.max(-1, Math.min(1, turn * 2.5));
  // slow down for a sharp turn and near the goal
  const wanted = distance <= stopWithin ? 0 : Math.min(truck.config.maxSpeed, 1.5 + distance * 0.8) * (Math.abs(turn) > 1 ? 0.35 : 1);
  out.drive = Math.max(-1, Math.min(1, (wanted - truck.speed) * 0.8));
  return out;
}
