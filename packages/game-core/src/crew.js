// The trucks of the player's quarries and the drivers hired to work them. Pure rules: no rendering,
// no clock of its own, no random numbers - the same start gives the same story.
//
// Every quarry the player owns has one truck. The player may drive it, or hire a driver who does the
// same job with the same truck: scrapes the nearest heap, takes a full load to the store, tips it.
// For every load brought to the store the driver is paid a share of what the ore is worth at its
// normal price; the coins come from the player and go into the books as a cost of mining. The ore
// still has to be flown out and sold by the player, so a hired driver saves the digging, not the trade.
//
// In a world shared by several outside agents (agent-room.js) a quarry may belong to another account
// of the economy: then that account pays the driver (Economy.quarryOwner).

import { t } from './text.js';
import { Truck, quarryLayout, mineStep, driveTo } from './truck.js';

export const DEFAULT_CREW_CONFIG = {
  wageShare: 0.3, // the driver takes this share of the normal price of the ore brought to the store
  pace: 0.6, // 1 - works like a machine; 0.6 - a bit more than half as fast as the truck can go
  storeLimit: 6000, // kg in the store at which the driver waits for the ore to be flown out (0 - no limit)
  step: 1 / 20, // s: time step of a truck driven by a hired driver
  maxSteps: 60, // steps of one truck in one tick at most (when the game is fast-forwarded)
  stuckSeconds: 90, // working time with nothing dug and nothing tipped after which the truck goes back to its place
};

// What a driver is doing: the menu turns these into words.
export const CREW_STATUS = ['idle', 'digging', 'hauling', 'full', 'unpaid', 'done', 'driven'];

export class Crew {
  // economy: the Economy; islands: the islands of the world file ({ id, north, east }).
  constructor(economy, islands, config = {}) {
    this.economy = economy;
    this.config = { ...DEFAULT_CREW_CONFIG, ...config };
    this.layouts = new Map();
    for (const q of economy.quarries) {
      const island = islands.find((i) => i.id === q.island);
      if (island && q.site) this.layouts.set(q.id, quarryLayout(q, island));
    }
    this.entries = new Map(); // quarry id -> { id, truck, hired, status, time, idle, brought, paid, loads }
    this.driven = null; // id of the quarry whose truck the player drives
    this.events = []; // { type: 'layer' | 'unpaid' | 'full', quarry, ... } for the screen; the game empties it
    this._control = {};
    this._mine = {};
    this._view = [];
  }

  reset() {
    this.entries.clear();
    this.driven = null;
    this.events.length = 0;
  }

  layout(id) {
    return this.layouts.get(id) || null;
  }

  // The truck and the driver of a quarry the player owns (null for any other quarry).
  entry(id) {
    if (!this.economy.quarryState(id) || !this.layouts.has(id)) return null;
    let e = this.entries.get(id);
    if (!e) {
      const spawn = this.layouts.get(id).spawn;
      e = { id, truck: new Truck(), hired: false, status: 'idle', time: 0, idle: 0, brought: 0, paid: 0, loads: 0 };
      e.truck.place(spawn.north, spawn.east, spawn.heading);
      this.entries.set(id, e);
    }
    return e;
  }

  truck(id) {
    return this.entry(id)?.truck || null;
  }

  // Coins the driver takes for `kg` of ore of a quarry brought to the store.
  wage(id, kg) {
    const q = this.economy.quarryById.get(id);
    if (!q) return 0;
    return Math.ceil(kg * this.economy.goodById.get(q.good).price * this.economy.config.priceFactor * this.config.wageShare);
  }

  // '' or the reason of the refusal.
  hire(id) {
    const e = this.entry(id);
    if (!e) return t('карьер не куплен');
    if (e.hired) return t('водитель уже работает');
    e.hired = true;
    e.status = 'idle';
    e.idle = 0;
    return '';
  }

  dismiss(id) {
    const e = this.entries.get(id);
    if (!e || !e.hired) return t('водителя здесь нет');
    e.hired = false;
    e.status = 'idle';
    e.truck.speed = 0;
    return '';
  }

  // The player takes the wheel of a truck (or leaves it: null). The hired driver waits meanwhile.
  setDriven(id) {
    this.driven = id || null;
  }

  // What the menu shows about the driver of a quarry.
  info(id) {
    const e = this.entry(id);
    const kg = this.economy.config.truckCapacity;
    return {
      hired: !!e?.hired,
      status: e ? (e.hired && this.driven === id ? 'driven' : e.status) : 'idle',
      brought: e ? e.brought : 0,
      paid: e ? e.paid : 0,
      loads: e ? e.loads : 0,
      wagePerLoad: this.wage(id, kg),
      wageShare: this.config.wageShare,
      storeLimit: this.config.storeLimit,
    };
  }

  tick(dt) {
    const eco = this.economy;
    // trucks of quarries that are no longer the player's are gone
    for (const id of this.entries.keys()) if (!eco.quarryState(id)) this.entries.delete(id);
    const mark = eco.events.length;
    for (const id of Object.keys(eco.owned)) {
      const e = this.entry(id);
      if (!e || !e.hired || this.driven === id) continue;
      e.time += dt * this.config.pace;
      for (let n = 0; e.time >= this.config.step && n < this.config.maxSteps; n++) {
        e.time -= this.config.step;
        this._work(e, this.config.step);
      }
      if (e.time > this.config.step * this.config.maxSteps) e.time = 0; // never an ever-growing debt of time
    }
    // what the digging said while nobody watched: only a finished layer is news
    for (let i = eco.events.length - 1; i >= mark; i--) {
      const event = eco.events[i];
      if (event.quarry === this.driven) continue; // the player's own digging: the screen takes these
      eco.events.splice(i, 1);
      if (event.type === 'layer') this.events.push(event);
    }
  }

  _status(e, status) {
    if (e.status === status) return;
    e.status = status;
    if (status === 'unpaid' || status === 'full') this.events.push({ type: status, quarry: e.id });
  }

  // One step of a hired driver.
  _work(e, dt) {
    const eco = this.economy;
    const id = e.id;
    const layout = this.layouts.get(id);
    const state = eco.quarryState(id);
    const t = e.truck;
    const load = eco.truckLoad(id);
    const left = eco.quarryLeft(id);
    const control = this._control;
    let canUnload = false;
    let goal = 'digging';
    if (load >= eco.config.truckCapacity - 0.5 || (left <= 0 && load > 0)) {
      // to the store - if there is room in it and the player can pay for the load
      if (this.config.storeLimit > 0 && state.store + load > this.config.storeLimit + 0.5) goal = 'full';
      else if (this.wage(id, load) > eco.quarryOwner(id).wallet.coins) goal = 'unpaid';
      else {
        goal = 'hauling';
        canUnload = true;
      }
    } else if (left <= 0) goal = 'done';

    if (goal === 'hauling') driveTo(t, layout.store.north, layout.store.east, { byBlade: false, stopWithin: 3 }, control);
    else if (goal === 'digging') {
      // the nearest heap with ore
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < state.heaps.length; i++) {
        if (!(state.heaps[i] > 0)) continue;
        const d = Math.hypot(layout.heaps[i].north - t.north, layout.heaps[i].east - t.east);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      driveTo(t, layout.heaps[best].north, layout.heaps[best].east, { stopWithin: 1.5 }, control);
    } else if (goal === 'done') {
      // nothing left to dig: back to the parking place by the store
      driveTo(t, layout.spawn.north, layout.spawn.east, { byBlade: false, stopWithin: 2.5 }, control);
    } else {
      // waiting with a full truck: stand still where it is
      control.drive = Math.abs(t.speed) > 0.2 ? -Math.sign(t.speed) : 0;
      control.steer = 0;
    }
    this._status(e, goal);

    const out = mineStep(t, eco, id, layout, dt, control.drive, control.steer, this._mine, canUnload);
    if (out.unloaded > 0) {
      // the owner of the quarry pays: the player, or the account that bought it
      const owner = eco.quarryOwner(id);
      const wage = this.wage(id, out.unloaded);
      owner.wallet.coins -= wage;
      eco.earned('mining', -wage, owner);
      e.brought += out.unloaded;
      e.paid += wage;
      e.loads++;
    }
    // a driver who gets nowhere (a heap in a corner the truck cannot turn into) starts again from the parking place
    if (goal === 'digging' || goal === 'hauling') {
      e.idle = out.dug > 0 || out.unloaded > 0 ? 0 : e.idle + dt;
      if (e.idle > this.config.stuckSeconds) {
        t.place(layout.spawn.north, layout.spawn.east, layout.spawn.heading);
        e.idle = 0;
      }
    } else e.idle = 0;
  }

  // The trucks for the screen: reused objects, do not keep them.
  view() {
    const eco = this.economy;
    const out = this._view;
    let n = 0;
    for (const id of Object.keys(eco.owned)) {
      const e = this.entry(id);
      if (!e) continue;
      const v = out[n] || (out[n] = {});
      n++;
      v.id = id;
      v.north = e.truck.north;
      v.east = e.truck.east;
      v.heading = e.truck.heading;
      v.speed = e.truck.speed;
      v.steer = e.truck.steer;
      v.load = eco.truckLoad(id) / eco.config.truckCapacity;
      v.hired = e.hired;
      v.working = e.hired && this.driven !== id && (e.status === 'digging' || e.status === 'hauling');
    }
    out.length = n;
    return out;
  }

  // ----- saved games -----

  serialize() {
    const entries = [...this.entries.values()].map((e) => ({
      id: e.id,
      truck: e.truck.serialize(),
      hired: e.hired,
      status: e.status,
      time: e.time,
      idle: e.idle,
      brought: e.brought,
      paid: e.paid,
      loads: e.loads,
    }));
    return JSON.parse(JSON.stringify({ entries }));
  }

  // Call after the economy has been restored: the trucks belong to the quarries it owns.
  restore(data) {
    this.reset();
    for (const saved of data?.entries || []) {
      const e = this.entry(saved.id);
      if (!e) continue;
      e.truck.restore(saved.truck);
      e.hired = !!saved.hired;
      e.status = CREW_STATUS.includes(saved.status) ? saved.status : 'idle';
      e.time = saved.time || 0;
      e.idle = saved.idle || 0;
      e.brought = saved.brought || 0;
      e.paid = saved.paid || 0;
      e.loads = saved.loads || 0;
    }
  }
}
