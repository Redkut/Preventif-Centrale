import { describe, expect, it } from 'vitest';
import { createSeedData } from '../../data/seedData';
import { parseAndValidateImportJson } from '../../data/storage';
import { MaintenanceOverride, MaintenanceTierType } from '../../types/nocibe';
import { removeOverride, saveOverride } from '../completion';

const base = () => {
  const r = parseAndValidateImportJson(JSON.stringify(createSeedData()));
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
// GTG 3 : en marche, base de cycle 68 287 h, compteur 81 029 h
const gtg = (d: ReturnType<typeof base>) => d.equipments.find((e) => e.id === 'gtg_3')!;
const done = (tierType: MaintenanceTierType, counter = 80000): MaintenanceOverride => ({
  id: 'gtg_3_2027_3', equipmentKey: 'gtg_3', year: 2027, month: 3, cellType: 'DONE',
  label: 'OK', note: '', tierType, completionCounterHours: counter,
  gammeLabel: tierType === 'MAJOR' ? 'Overhaul 24 000 h (Majeur)' : 'Entretien 3 000 h (Mineur)',
});

describe('saisie « Déjà effectué »', () => {
  it('un Overhaul (fin de cycle) déplace le compteur de dernière révision majeure', () => {
    expect(gtg(saveOverride(base(), done('MAJOR'))).lastMajorHours).toBe(80000);
  });
  it('un entretien mineur ne le déplace pas', () => {
    const e = gtg(saveOverride(base(), done('MINOR')));
    expect(e.lastMajorHours).toBe(68287);
    expect(e.lastMaintenanceCounterHours).toBe(80000);
  });
  it('un second enregistrement ne compte pas deux fois', () => {
    const once = saveOverride(base(), done('MAJOR'));
    const twice = saveOverride(once, done('MAJOR'));
    expect(gtg(twice)).toEqual(gtg(once));
  });
  it('la suppression annule, même après rechargement', () => {
    const start = base();
    const reloaded = parseAndValidateImportJson(JSON.stringify(saveOverride(start, done('MAJOR'))));
    if (!reloaded.ok) throw new Error(reloaded.error);
    const e = gtg(removeOverride(reloaded.data, 'gtg_3_2027_3'));
    expect(e.lastMajorHours).toBe(68287);
    expect(e.baseCountBeforeLastMajor ?? {}).toEqual(gtg(start).baseCountBeforeLastMajor ?? {});
  });
  it('ne revient pas en arrière si un entretien plus récent existe', () => {
    const first = saveOverride(base(), done('MAJOR'));
    const second = saveOverride(first, { ...done('MINOR', 80050), id: 'gtg_3_2027_4', month: 4 });
    expect(gtg(removeOverride(second, 'gtg_3_2027_3'))).toEqual(gtg(second));
  });
  it('accepte un compteur supérieur au compteur actuel et met à jour le compteur actuel', () => {
    const start = base();
    const after = saveOverride(start, done('MAJOR', 99999));
    expect(gtg(after).currentHours).toBe(99999);
    expect(gtg(after).lastMajorHours).toBe(99999);
    expect(gtg(removeOverride(after, 'gtg_3_2027_3')).currentHours).toBe(gtg(start).currentHours);
  });
  it('refuse à l’import un historique d’annulation invalide', () => {
    const d = base();
    d.overrides.push({ ...done('MAJOR'), undo: {} as never });
    expect(parseAndValidateImportJson(JSON.stringify(d)).ok).toBe(false);
  });
});
