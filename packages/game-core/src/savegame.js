// Saved games: the complete state of a flight as one plain object (JSON-safe).
//
// A save holds the simulation (position, speeds, controls, turbulence generator ...), the assists,
// the missions and the settings needed to continue exactly where the player was. Where it is kept
// (browser storage, a file, a server) is not decided here.

import { t } from './text.js';

export const SAVE_VERSION = 1;

// sim, assists, missions: the live objects; extra: { aircraftId, realism, levers, label, savedAt }.
export function makeSave({
  sim,
  assists,
  missions,
  hangar = null,
  combat = null,
  economy = null,
  aircraftId,
  realism,
  levers,
  label = '',
  savedAt = 0,
}) {
  return {
    version: SAVE_VERSION,
    savedAt,
    label,
    aircraftId,
    realism,
    levers: { ...levers },
    sim: sim.serialize(),
    assists: assists.serialize(),
    missions: missions.serialize(),
    hangar: hangar ? hangar.serialize() : null,
    combat: combat ? combat.serialize() : null,
    economy: economy ? economy.serialize() : null,
  };
}

// Why a save cannot be used, or '' if it can.
export function saveProblem(save, aircraftIds) {
  if (!save || typeof save !== 'object') return t('сохранение повреждено');
  if (save.version !== SAVE_VERSION) return t('сохранение сделано в другой версии игры');
  if (!save.sim || !save.assists || !save.missions) return t('сохранение повреждено');
  if (aircraftIds && !aircraftIds.includes(save.aircraftId)) return t('в сохранении самолёт, которого больше нет');
  return '';
}

// Puts a save back into the live objects. The aircraft must already be the one of the save.
// The assist settings are not touched: the caller applies the realism of the save first.
// The hangar (if any) must be restored by the caller BEFORE the aircraft is set: it decides the upgrades.
export function applySave(save, { sim, assists, missions }) {
  sim.restore(save.sim);
  const settings = { ...assists.settings };
  assists.restore(save.assists);
  assists.setSettings(settings);
  missions.restore(save.missions);
  sim.payload = missions.payload();
}

// One-line description for the "continue" button: "Почта на Дюны · 120 монет".
export function describeSave(save, missions) {
  const m = save.missions || {};
  const mission = missions && m.tracked ? missions.byId.get(m.tracked) : null;
  const parts = [];
  if (mission) parts.push(m.phase === 'carrying' || m.phase === 'unloading' ? t('{0} (груз на борту)', mission.title) : mission.title);
  parts.push(t('{0} монет', m.coins || 0));
  return parts.join(' · ');
}
