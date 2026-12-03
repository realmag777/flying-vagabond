// The hangar: which craft the player owns, how each is upgraded, which one is flown now - and the
// shop that sells them for coins. Pure game logic, like the missions.
//
// An upgrade is not special code: it changes numbers of the aircraft file before the flight core
// compiles it (engine thrust or power, brake force, landing gear strength, cargo capacity).

// What a craft can do, taken from its file: { floats, vtol, capacity (kg), dive, space }.
import { t } from './text.js';

export function kitOf(json) {
  const game = json.game || {};
  return {
    floats: !!game.floats || (json.gear || []).some((p) => p.type === 'float'),
    vtol: !!json.rotor,
    capacity: game.capacity ?? 100,
    dive: !!game.dive,
    space: !!game.space,
  };
}

// Returns a copy of the aircraft file with the upgrades of the given levels applied.
// levels: { upgradeId: level (0 = stock) }; catalog: the shop file.
export function applyUpgrades(json, levels, catalog) {
  const out = structuredClone(json);
  out.game = { capacity: 100, ...(out.game || {}) };
  for (const upgrade of catalog.upgrades) {
    const level = Math.min(levels?.[upgrade.id] || 0, upgrade.levels.length);
    if (level <= 0) continue;
    const factor = upgrade.levels[level - 1].factor;
    switch (upgrade.id) {
      case 'engine':
        if (out.hull) out.hull.thrustMax *= factor;
        else if (out.rotor) out.rotor.thrustFactor = (out.rotor.thrustFactor || 1) * factor;
        else if (out.engine.type === 'turbine') out.engine.thrustMaxN *= factor;
        else out.engine.powerMaxW *= factor;
        break;
      case 'brakes':
        out.tire = { ...out.tire, brakeFactor: (out.tire?.brakeFactor || 1) * factor };
        break;
      case 'gear':
        out.limits.touchdownVsMax *= factor;
        out.limits.structureImpactMax *= factor;
        out.limits.gearLoadMax *= factor;
        break;
      case 'cargo':
        out.game.capacity = Math.round(out.game.capacity * factor);
        break;
      default:
    }
  }
  return out;
}

export class Hangar {
  // catalog: data/shop.json; aircraftList: the aircraft files; wallet: anything with a `coins` number
  // (the mission system).
  constructor(catalog, aircraftList, wallet) {
    this.catalog = catalog;
    this.wallet = wallet;
    this.files = new Map(aircraftList.map((a) => [a.id, a]));
    this.items = catalog.aircraft.filter((item) => this.files.has(item.id));
    this.byId = new Map(this.items.map((item) => [item.id, item]));
    this.guns = catalog.weapons || [];
    this.reset();
  }

  reset() {
    this.owned = {}; // aircraft id -> { levels: { upgradeId: level } }
    this.cards = {}; // aircraft id -> play time (s) until which a reward card lends the craft
    this.clock = 0; // play time, s: advanced by the game while flying
    this.weapons = {}; // gun id -> true for the guns that were bought
    this.weapon = null; // the gun mounted now (it moves from craft to craft with the player)
    for (const item of this.items) if (item.price === 0) this.owned[item.id] = { levels: {} };
    this.current = this.items.find((item) => this.owned[item.id])?.id || this.items[0].id;
  }

  // ----- queries -----

  owns(id) {
    return !!this.owned[id];
  }

  // Seconds a reward card still lends this craft for (0 = no card).
  cardLeft(id) {
    return Math.max(0, (this.cards[id] || 0) - this.clock);
  }

  // The craft can be flown: bought, or lent by a card that has not run out.
  usable(id) {
    return this.owns(id) || this.cardLeft(id) > 0;
  }

  price(id) {
    return this.byId.get(id)?.price ?? Infinity;
  }

  level(id, upgradeId) {
    return this.owned[id]?.levels[upgradeId] || 0;
  }

  // Upgrades that make sense for this craft.
  upgradesFor(id) {
    const json = this.files.get(id);
    const hasBrakes = (json.gear || []).some((p) => p.brake);
    return this.catalog.upgrades.filter((u) => (u.id !== 'brakes' || hasBrakes) && !(this.byId.get(id).noUpgrades || []).includes(u.id));
  }

  // Price of the next level of an upgrade, or null when it is at its top (or the craft is not owned).
  upgradePrice(id, upgradeId) {
    const upgrade = this.catalog.upgrades.find((u) => u.id === upgradeId);
    if (!upgrade || !this.owns(id)) return null;
    const level = this.level(id, upgradeId);
    if (level >= upgrade.levels.length) return null;
    return Math.round(upgrade.levels[level].price * (this.byId.get(id).upgradeCost || 1));
  }

  // The aircraft file as it is flown: with the upgrades the player has bought.
  aircraftJson(id = this.current) {
    return applyUpgrades(this.files.get(id), this.owned[id]?.levels, this.catalog);
  }

  kit(id = this.current) {
    return { ...kitOf(this.aircraftJson(id)), weapon: !!this.weapon };
  }

  // The guns of the shop with what the player has: [{ id, name, text, price, owned, mounted, affordable }].
  weaponList() {
    return this.guns.map((w) => ({ ...w, owned: !!this.weapons[w.id], mounted: this.weapon === w.id, affordable: this.wallet.coins >= w.price }));
  }

  buyWeapon(id) {
    const w = this.guns.find((x) => x.id === id);
    if (!w) return t('такого оружия нет');
    if (this.weapons[id]) return t('уже куплено');
    if (this.wallet.coins < w.price) return t('не хватает {0} монет', w.price - this.wallet.coins);
    this.wallet.coins -= w.price;
    this.weapons[id] = true;
    this.weapon = id; // a new gun is mounted at once
    return '';
  }

  mountWeapon(id) {
    if (!this.weapons[id]) return t('это оружие не куплено');
    this.weapon = id;
    return '';
  }

  // Everything the hangar screen shows.
  list() {
    return this.items.map((item) => {
      const json = this.aircraftJson(item.id);
      const kit = kitOf(json);
      return {
        id: item.id,
        name: json.name,
        text: item.text || json.description || '',
        price: item.price,
        owned: this.owns(item.id),
        cardLeft: this.cardLeft(item.id),
        current: item.id === this.current,
        affordable: this.wallet.coins >= item.price,
        kit,
        tags: item.tags || [],
        topSpeedKmh: item.topSpeedKmh || 0, // measured: tools/aircraft/top-speed.mjs
        upgrades: this.upgradesFor(item.id).map((u) => ({
          id: u.id,
          name: u.name,
          text: u.text,
          level: this.level(item.id, u.id),
          max: u.levels.length,
          price: this.upgradePrice(item.id, u.id),
        })),
      };
    });
  }

  // ----- commands: each returns '' or the reason of the refusal -----

  buy(id) {
    const item = this.byId.get(id);
    if (!item) return t('такого аппарата нет');
    if (this.owns(id)) return t('уже куплен');
    if (this.wallet.coins < item.price) return t('не хватает {0} монет', item.price - this.wallet.coins);
    this.wallet.coins -= item.price;
    this.owned[id] = { levels: {} };
    return '';
  }

  buyUpgrade(id, upgradeId) {
    if (!this.owns(id)) return t('сначала купи аппарат');
    const price = this.upgradePrice(id, upgradeId);
    if (price === null) return t('улучшение уже на максимуме');
    if (this.wallet.coins < price) return t('не хватает {0} монет', price - this.wallet.coins);
    this.wallet.coins -= price;
    this.owned[id].levels[upgradeId] = this.level(id, upgradeId) + 1;
    return '';
  }

  select(id) {
    if (!this.byId.has(id)) return t('такого аппарата нет');
    if (!this.usable(id)) return t('аппарат не куплен');
    this.current = id;
    return '';
  }

  // A reward card: the craft can be flown for `seconds` of play time without buying it.
  lend(id, seconds) {
    if (!this.byId.has(id)) return false;
    this.cards[id] = Math.max(this.cards[id] || 0, this.clock) + seconds;
    return true;
  }

  // Advances the play time. Returns the id of the current craft if its card has just run out.
  tick(dt) {
    const before = this.usable(this.current);
    this.clock += dt;
    return before && !this.usable(this.current) ? this.current : null;
  }

  // ----- saving -----

  serialize() {
    return {
      owned: structuredClone(this.owned),
      cards: { ...this.cards },
      clock: this.clock,
      current: this.current,
      weapons: { ...this.weapons },
      weapon: this.weapon,
    };
  }

  restore(data) {
    this.reset();
    if (!data) return;
    for (const id of Object.keys(data.owned || {})) if (this.byId.has(id)) this.owned[id] = { levels: { ...(data.owned[id].levels || {}) } };
    for (const id of Object.keys(data.cards || {})) if (this.byId.has(id)) this.cards[id] = data.cards[id];
    this.clock = data.clock || 0;
    for (const id of Object.keys(data.weapons || {})) if (this.guns.some((w) => w.id === id)) this.weapons[id] = true;
    this.weapon = this.weapons[data.weapon] ? data.weapon : Object.keys(this.weapons)[0] || null;
    if (this.byId.has(data.current) && this.usable(data.current)) this.current = data.current;
  }
}
