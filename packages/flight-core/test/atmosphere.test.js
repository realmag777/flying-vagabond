import test from 'node:test';
import assert from 'node:assert/strict';
import { temperature, pressure, density, speedOfSound } from '../src/index.js';

// Reference rows of the International Standard Atmosphere (ISO 2533 / US Standard Atmosphere 1976).
const ISA = [
  // altitude m, temperature K, pressure Pa, density kg/m3
  [0, 288.15, 101325, 1.225],
  [1000, 281.65, 89874.6, 1.11164],
  [2000, 275.15, 79495.2, 1.00649],
  [3000, 268.65, 70108.5, 0.909122],
  [5000, 255.65, 54019.9, 0.736116],
  [11000, 216.65, 22632.1, 0.363918],
];

const close = (actual, expected, rel) => assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * rel, `${actual} vs ${expected}`);

test('ISA temperature, pressure and density match the standard table', () => {
  for (const [h, t, p, rho] of ISA) {
    close(temperature(h), t, 1e-5);
    close(pressure(h), p, 2e-4);
    close(density(h), rho, 2e-4);
  }
});

test('speed of sound at sea level is 340.3 m/s', () => {
  close(speedOfSound(0), 340.294, 1e-4);
});

test('the layer above 11 km is isothermal and pressure keeps falling', () => {
  assert.equal(temperature(12000), temperature(11000));
  assert.ok(pressure(12000) < pressure(11000));
});
