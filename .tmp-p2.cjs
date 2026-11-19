// One-off patch: the rocket model, space above the sky, the Moon seen from afar. Deleted after use.
const fs = require('fs');
const edit = (file, pairs) => {
  let t = fs.readFileSync(file, 'utf8');
  for (const [a, b] of pairs) {
    if (!t.includes(a)) throw new Error(file + ': not found: ' + a.slice(0, 70));
    t = t.replace(a, b);
  }
  fs.writeFileSync(file, t);
};

// ---------------------------------------------------------------- game
edit('packages/client/src/game.js', [
  ["import { createSky, createOcean, createClouds } from './render/environment.js';", "import { createSky, createOcean, createClouds, createStars, createFarBody } from './render/environment.js';"],
  ['    this.clouds = createClouds();\n', '    this.clouds = createClouds();\n    this.stars = createStars();\n    this.farBodies = []; // round bodies shown as a plain ball from far away (the Moon)\n'],
  ['      this.sky,\n      this.land,', '      this.sky,\n      this.stars,\n      this.land,'],
  [
    '    this.stats.islands = this.islands.length;',
    `    if (def.look === 'moon') {
      const ball = createFarBody(def.size * 0.46);
      ball.position.set(def.east, def.altitude || 0, -def.north);
      this.scene.add(ball);
      this.farBodies.push(ball);
    }
    this.stats.islands = this.islands.length;`,
  ],
  [
    '    this.sky.position.copy(this.camera.position);\n    this.ocean.userData.follow(this.camera);\n    this.clouds.userData.follow(this.camera);\n    this._updateLand();\n    // settlements',
    `    // the air thins out with height: the sky darkens, the haze goes, the stars come out
    globals.uAir.value = Math.exp(-Math.max(0, this.camera.position.y) / 7000);
    this.stars.userData.update(this.camera, globals.uAir.value);
    for (let i = 0; i < this.farBodies.length; i++) this.farBodies[i].visible = this.farBodies[i].position.distanceTo(this.camera.position) > 9000;
    this.sky.position.copy(this.camera.position);
    this.ocean.userData.follow(this.camera);
    this.clouds.userData.follow(this.camera);
    this._updateLand();
    // settlements`,
  ],
  ['      rotor: !!sim.ac.rotor,', "      lever: sim.ac.rotor ? (sim.ac.rotor.vacuum ? 'ТЯГА' : 'ШАГ') : 'ГАЗ',"],
]);
edit('packages/client/src/ui/hud.js', [["    bar(0, info.rotor ? 'ШАГ' : 'ГАЗ', s.controls.throttle,", "    bar(0, info.lever || 'ГАЗ', s.controls.throttle,"]]);
edit('packages/client/src/main.js', [
  ["import dragonfly from '../../../data/aircraft/dragonfly.json';", "import dragonfly from '../../../data/aircraft/dragonfly.json';\nimport comet from '../../../data/aircraft/comet.json';"],
  ['aircraftList: [vagabond, trainer, mule, swift, dragonfly, falcon],', 'aircraftList: [vagabond, trainer, mule, swift, dragonfly, falcon, comet],'],
]);
edit('packages/client/src/ui/overlays.js', [
  [
    "          tip.textContent = 'Вертолёт: W — вверх,",
    "          if (a.rotor.vacuum) {\n            tip.textContent = 'Ракета: W — вверх, S — вниз (до торможения), X — висеть. Стрелки — наклон. До Луны 30 км вверх: облетай её сбоку и садись сверху.';\n            return;\n          }\n          tip.textContent = 'Вертолёт: W — вверх,",
  ],
]);
console.log('space patched');
