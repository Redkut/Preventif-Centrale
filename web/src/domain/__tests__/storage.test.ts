import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSeedData } from '../../data/seedData';
import {
  importStoreJson,
  loadStoreData,
  parseAndValidateImportJson,
  resetStoreData,
  saveStoreData,
  STORAGE_KEY,
} from '../../data/storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('storage & seedData', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('incrémente STORAGE_KEY vers nocibe_planning_web_v9', () => {
    expect(STORAGE_KEY).toBe('nocibe_planning_web_v9');
  });

  it('cycle localStorage : seed initial, sauvegarde, rechargement, corruption et reset', () => {
    const initial = loadStoreData();
    expect(initial.equipments).toHaveLength(37);
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();

    const modified = {
      ...initial,
      profile: { ...initial.profile, plantName: 'NOCIBE TEST' },
    };
    saveStoreData(modified);

    const reloaded = loadStoreData();
    expect(reloaded.profile.plantName).toBe('NOCIBE TEST');

    // JSON corrompu
    localStorage.setItem(STORAGE_KEY, '{invalid json');
    const recoveredFromCorrupt = loadStoreData();
    expect(recoveredFromCorrupt.equipments).toHaveLength(37);
    expect(recoveredFromCorrupt.profile.plantName).toBe('CENTRALE ELECTRIQUE NOCIBE');

    // JSON incomplet
    localStorage.setItem(STORAGE_KEY, '{"profile":{}}');
    const recoveredFromIncomplete = loadStoreData();
    expect(recoveredFromIncomplete.equipments).toHaveLength(37);

    // Reset explicite
    saveStoreData(modified);
    const afterReset = resetStoreData();
    expect(afterReset.profile.plantName).toBe('CENTRALE ELECTRIQUE NOCIBE');
    expect(loadStoreData().profile.plantName).toBe('CENTRALE ELECTRIQUE NOCIBE');
  });

  it('isole les espaces locaux de chaque compte connecté', () => {
    const alice = loadStoreData('alice_uid');
    const bob = loadStoreData('bob_uid');

    saveStoreData({
      ...alice,
      profile: { ...alice.profile, plantName: 'CENTRALE ALICE' },
    }, 'alice_uid');
    saveStoreData({
      ...bob,
      profile: { ...bob.profile, plantName: 'CENTRALE BOB' },
    }, 'bob_uid');

    expect(loadStoreData('alice_uid').profile.plantName).toBe('CENTRALE ALICE');
    expect(loadStoreData('bob_uid').profile.plantName).toBe('CENTRALE BOB');
    expect(loadStoreData().profile.plantName).toBe('CENTRALE ELECTRIQUE NOCIBE');
    expect(localStorage.getItem(`${STORAGE_KEY}_alice_uid`)).not.toBeNull();
    expect(localStorage.getItem(`${STORAGE_KEY}_bob_uid`)).not.toBeNull();
  });

  it('importe un JSON dans le cache du compte actif sans toucher au cache anonyme', () => {
    const incoming = createSeedData();
    incoming.profile.plantName = 'IMPORT ALICE';
    const result = importStoreJson(JSON.stringify(incoming), 'alice_uid');

    expect(result.ok).toBe(true);
    expect(loadStoreData('alice_uid').profile.plantName).toBe('IMPORT ALICE');
    expect(loadStoreData().profile.plantName).toBe('CENTRALE ELECTRIQUE NOCIBE');
  });

  it('parseAndValidateImportJson restitue fidèlement un export valide et ses personnalisations', () => {
    const seed = createSeedData();
    seed.equipments[0].currentHours = 77100;
    seed.equipments[0].maintenanceTiers = [
      {
        id: 't_custom',
        intervalHours: 3500,
        gammeLabel: 'Entretien personnalisé 3 500 h',
        tierType: 'MINOR',
      },
    ];

    const res = parseAndValidateImportJson(JSON.stringify(seed));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.equipments).toHaveLength(37);
      expect(res.data.overrides).toHaveLength(3);
      expect(res.data.purchaseOrders).toHaveLength(3);
      expect(res.data.defects).toHaveLength(2);
      expect(res.data.hourReadings).toHaveLength(1);
      expect(res.data.equipments[0].currentHours).toBe(77100);
      expect(res.data.equipments[0].maintenanceTiers?.[0].intervalHours).toBe(3500);
    }
  });

  it('migre proprement un JSON v8 sans maintenanceTiers, avec Turbos 4k/8k/16k et override 81k', () => {
    const v8Like = createSeedData();
    v8Like.equipments = v8Like.equipments.map((eq) => {
      const copy = { ...eq };
      delete copy.maintenanceTiers;
      delete copy.lastMaintenanceGamme;
      delete copy.lastMaintenanceCounterHours;
      if (copy.category === 'TURBO') {
        copy.minorIntervalHours = 4000;
        copy.intermediateIntervalHours = 8000;
        copy.majorIntervalHours = 16000;
      }
      if (copy.id === 'lo_3') {
        copy.minorIntervalHours = 2500;
        copy.intermediateIntervalHours = 5000;
        copy.majorIntervalHours = 10000;
      }
      return copy;
    });
    v8Like.overrides = v8Like.overrides.map((ov) =>
      ov.id === 'gtg_3_2026_12' ? { ...ov, label: '81k' } : ov
    );

    const res = parseAndValidateImportJson(JSON.stringify(v8Like));
    expect(res.ok).toBe(true);
    if (res.ok) {
      const gtg1 = res.data.equipments.find((e) => e.id === 'gtg_1')!;
      expect(gtg1.maintenanceTiers?.map((t) => t.intervalHours)).toEqual([
        3000,
        6000,
        9000,
        12000,
        15000,
        18000,
        21000,
        24000,
      ]);

      const hfo2 = res.data.equipments.find((e) => e.id === 'hfo_2')!;
      expect(hfo2.maintenanceTiers?.map((t) => t.intervalHours)).toEqual([
        3000,
        6000,
        9000,
        12000,
      ]);

      const sdmo1 = res.data.equipments.find((e) => e.id === 'sdmo_1')!;
      expect(sdmo1.maintenanceTiers?.map((t) => t.intervalHours)).toEqual([
        2000,
        4000,
        8000,
        10000,
        12000,
        16000,
      ]);

      const turbo1 = res.data.equipments.find((e) => e.id === 'turbo_gtg_1')!;
      expect(turbo1.maintenanceTiers?.map((t) => [t.intervalHours, t.gammeLabel])).toEqual([
        [12000, 'Entretien 12 000 h'],
        [24000, 'Entretien 12 000 h'],
        [36000, 'Entretien 12 000 h'],
        [48000, 'Remplacement cartouche 48 000 h'],
      ]);
      expect(turbo1.minorIntervalHours).toBe(12000);
      expect(turbo1.majorIntervalHours).toBe(48000);

      // Préserve les intervalles personnalisés non-Turbo
      const lo3 = res.data.equipments.find((e) => e.id === 'lo_3')!;
      expect(lo3.maintenanceTiers?.map((t) => t.intervalHours)).toEqual([2500, 5000, 10000]);

      // Purge '81k' sur gtg_3_2026_12
      const gtg3Ov = res.data.overrides.find((o) => o.id === 'gtg_3_2026_12')!;
      expect(gtg3Ov.label).toBe('Révision 12 000 h (Majeur)');
    }
  });

  it('rejette proprement les JSON vides, corrompus, incomplets ou mal typés', () => {
    const seed = createSeedData();
    const invalidCases = [
      '',
      '{bad',
      '[]',
      'null',
      '42',
      JSON.stringify({ ...seed, profile: undefined }),
      JSON.stringify({ ...seed, profile: { ...seed.profile, plantName: '' } }),
      JSON.stringify({ ...seed, equipments: [] }),
      JSON.stringify({
        ...seed,
        equipments: [{ ...seed.equipments[0], category: 'UNKNOWN' }],
      }),
      JSON.stringify({ ...seed, defects: null }),
      JSON.stringify({
        ...seed,
        overrides: [{ ...seed.overrides[0], month: 13 }],
      }),
      JSON.stringify({
        ...seed,
        purchaseOrders: [{ ...seed.purchaseOrders[0], status: 'INVALID' }],
      }),
    ];

    for (const raw of invalidCases) {
      const res = parseAndValidateImportJson(raw);
      expect(res.ok).toBe(false);
    }
  });

  it('rejette sans TypeError les overrides sans label, tierType BOGUS, nombres négatifs, NaN et 1e309', () => {
    const seed = createSeedData();

    // 1. Override gtg_3_2026_12 sans label (ne doit jamais lever TypeError)
    const missingGtg3Label = structuredClone(seed);
    missingGtg3Label.overrides = missingGtg3Label.overrides.map((ov) => {
      if (ov.id === 'gtg_3_2026_12') {
        const copy = { ...ov } as Record<string, unknown>;
        delete copy.label;
        return copy as unknown as typeof ov;
      }
      return ov;
    });
    const resMissingLabel = parseAndValidateImportJson(JSON.stringify(missingGtg3Label));
    expect(resMissingLabel.ok).toBe(false);

    // 2. Override avec note non-string
    const badOvNote = structuredClone(seed);
    (badOvNote.overrides[0] as unknown as Record<string, unknown>).note = 42;
    expect(parseAndValidateImportJson(JSON.stringify(badOvNote)).ok).toBe(false);

    // 3. Équipement sans nom string
    const badEqName = structuredClone(seed);
    (badEqName.equipments[0] as unknown as Record<string, unknown>).name = null;
    expect(parseAndValidateImportJson(JSON.stringify(badEqName)).ok).toBe(false);

    // 4. maintenanceTiers avec tierType: "BOGUS"
    const bogusTierType = structuredClone(seed);
    bogusTierType.equipments[0].maintenanceTiers = [
      {
        id: 't_bogus',
        intervalHours: 6000,
        gammeLabel: 'Test 2',
        tierType: 'BOGUS' as never,
      },
    ];
    expect(parseAndValidateImportJson(JSON.stringify(bogusTierType)).ok).toBe(false);

    // 5. maintenanceTiers avec intervalHours: 1e309 (Infinity en JSON brut) ou <= 0
    const rawInfTier = JSON.stringify(seed).replace('"intervalHours":3000', '"intervalHours":1e309');
    expect(parseAndValidateImportJson(rawInfTier).ok).toBe(false);

    const zeroTier = structuredClone(seed);
    zeroTier.equipments[0].maintenanceTiers![0].intervalHours = 0;
    expect(parseAndValidateImportJson(JSON.stringify(zeroTier)).ok).toBe(false);

    // 6. Nombres négatifs, "NaN" et 1e309 sur compteurs / moyenne mensuelle
    const negAvg = structuredClone(seed);
    negAvg.equipments[0].monthlyAvgHours = -500;
    expect(parseAndValidateImportJson(JSON.stringify(negAvg)).ok).toBe(false);

    const negCur = structuredClone(seed);
    negCur.equipments[0].currentHours = -100;
    expect(parseAndValidateImportJson(JSON.stringify(negCur)).ok).toBe(false);

    const nanStringAvg = structuredClone(seed);
    (nanStringAvg.equipments[0] as unknown as Record<string, unknown>).monthlyAvgHours = 'NaN';
    expect(parseAndValidateImportJson(JSON.stringify(nanStringAvg)).ok).toBe(false);

    const rawInfAvg = JSON.stringify(seed).replace(
      '"monthlyAvgHours":750',
      '"monthlyAvgHours":1e309'
    );
    expect(parseAndValidateImportJson(rawInfAvg).ok).toBe(false);

    // 7. baseCountBeforeLastMajor invalide (valeur négative ou non numérique)
    const badBaseCounts = structuredClone(seed);
    (badBaseCounts.equipments[0] as unknown as Record<string, unknown>).baseCountBeforeLastMajor = {
      'entretien 3 000 h (mineur)': -2,
    };
    expect(parseAndValidateImportJson(JSON.stringify(badBaseCounts)).ok).toBe(false);
  });

  it('importStoreJson persiste uniquement si valide et n’écrase pas le store en cas d’erreur', () => {
    const base = loadStoreData();
    saveStoreData({
      ...base,
      profile: { ...base.profile, plantName: 'VALIDE EXISTANT' },
    });

    const bad = importStoreJson('{"broken": true}');
    expect(bad.ok).toBe(false);
    expect(loadStoreData().profile.plantName).toBe('VALIDE EXISTANT');

    const incoming = createSeedData();
    incoming.profile.plantName = 'NOUVEL IMPORT VALIDE';
    const good = importStoreJson(JSON.stringify(incoming));
    expect(good.ok).toBe(true);
    expect(loadStoreData().profile.plantName).toBe('NOUVEL IMPORT VALIDE');
  });

  it('audit createSeedData : 37 équipements complets, Turbos 12k/24k/36k/48k, sommes initiales, zéro 81k', () => {
    const seed = createSeedData();
    expect(seed.equipments).toHaveLength(37);
    expect(seed.equipments.filter((e) => e.category === 'GTG')).toHaveLength(4);
    expect(seed.equipments.filter((e) => e.category === 'SDMO')).toHaveLength(8);
    expect(seed.equipments.filter((e) => e.category === 'TURBO')).toHaveLength(4);
    expect(seed.equipments.filter((e) => e.category === 'AUXILIARY')).toHaveLength(12);
    expect(seed.equipments.filter((e) => e.category === 'COMPRESSOR')).toHaveLength(6);
    expect(seed.equipments.filter((e) => e.category === 'OTHER')).toHaveLength(3);

    expect(seed.hourReadings[0].totalGtgHours).toBe(310924);
    expect(seed.hourReadings[0].totalSdmoHours).toBe(223083);

    for (const turbo of seed.equipments.filter((e) => e.category === 'TURBO')) {
      expect(turbo.maintenanceTiers?.map((t) => [t.intervalHours, t.gammeLabel])).toEqual([
        [12000, 'Entretien 12 000 h'],
        [24000, 'Entretien 12 000 h'],
        [36000, 'Entretien 12 000 h'],
        [48000, 'Remplacement cartouche 48 000 h'],
      ]);
    }

    for (const ov of seed.overrides) {
      expect(ov.label).not.toMatch(/^\d+k$/i);
      expect(ov.label).not.toBe('OK');
      expect(ov.label).not.toBe('Rév.');
    }
  });
});
