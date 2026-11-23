// After the land has changed: lifts the rings of the air courses so that every ring and the straight
// way between two rings stay clear of the ground. Rewrites data/missions/cargo.json.
//   node tools/world/lift-gates.mjs [clearance=40] [course id: only this one]
import { readFileSync, writeFileSync } from 'node:fs';
import { generateIsland } from '../../packages/client/src/world/terrain-gen.js';
import { ArchipelagoWorld } from '../../packages/client/src/world/archipelago-world.js';

const worldDef = JSON.parse(readFileSync('data/worlds/archipelago.json', 'utf8'));
const file = 'data/missions/cargo.json';
const cargo = JSON.parse(readFileSync(file, 'utf8'));
const world = new ArchipelagoWorld(worldDef);
for (const island of worldDef.islands) world.addIsland(island, generateIsland(island));
const clearance = Number(process.argv[2] || 40);
const only = process.argv[3];
const ground = (n, e, altitude) => world.heightAt(n, e, altitude);

for (const m of cargo.missions) {
  if (m.kind !== 'course' || (only && m.id !== only) || m.gates.some((g) => g.altitude < 0)) continue; // under water: not our business
  const radius = (g) => g.radius || cargo.config.gateRadius || 45;
  let changed = false;
  for (let pass = 0; pass < 40; pass++) {
    let worst = 0;
    for (let i = 0; i < m.gates.length; i++) {
      const g = m.gates[i];
      // the ring itself
      let need = 0;
      for (let k = 0; k < 9; k++) {
        const a = (k / 8) * Math.PI * 2;
        const r = k === 8 ? 0 : radius(g);
        need = Math.max(need, ground(g.north + Math.cos(a) * r, g.east + Math.sin(a) * r, g.altitude + 2000) + radius(g) + clearance - g.altitude);
      }
      // the way to the next ring
      const next = m.gates[i + 1];
      if (next)
        for (let s = 1; s < 40; s++) {
          const t = s / 40;
          const lack =
            ground(g.north + (next.north - g.north) * t, g.east + (next.east - g.east) * t, 5000) +
            clearance -
            (g.altitude + (next.altitude - g.altitude) * t);
          if (lack > 0) {
            need = Math.max(need, lack);
            next.altitude = Math.ceil((next.altitude + lack * t) / 10) * 10;
            changed = true;
          }
        }
      if (need > 0) {
        g.altitude = Math.ceil((g.altitude + need) / 10) * 10;
        changed = true;
        worst = Math.max(worst, need);
      }
    }
    if (worst <= 0) break;
  }
  if (changed) console.log(`${m.id}: rings now at ${m.gates.map((g) => g.altitude).join(', ')} m`);
}
writeFileSync(file, JSON.stringify(cargo, null, 2) + '\n');
