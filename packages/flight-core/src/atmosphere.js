// International Standard Atmosphere (troposphere, isothermal layer above 11 km).
// Pure functions, SI units.

export const G0 = 9.80665; // m/s^2
export const R_AIR = 287.05287; // J/(kg*K)
export const GAMMA_AIR = 1.4;
export const T0 = 288.15; // K
export const P0 = 101325; // Pa
export const RHO0 = 1.225; // kg/m^3
export const LAPSE = 0.0065; // K/m
const H_TROPO = 11000;
const T_TROPO = T0 - LAPSE * H_TROPO;
const P_TROPO = P0 * Math.pow(T_TROPO / T0, G0 / (R_AIR * LAPSE));

export function temperature(h) {
  return h < H_TROPO ? T0 - LAPSE * h : T_TROPO;
}

export function pressure(h) {
  if (h < H_TROPO) return P0 * Math.pow(1 - (LAPSE * h) / T0, G0 / (R_AIR * LAPSE));
  return P_TROPO * Math.exp((-G0 * (h - H_TROPO)) / (R_AIR * T_TROPO));
}

export function density(h) {
  return pressure(h) / (R_AIR * temperature(h));
}

export function speedOfSound(h) {
  return Math.sqrt(GAMMA_AIR * R_AIR * temperature(h));
}
