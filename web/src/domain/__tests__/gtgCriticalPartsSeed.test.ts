import { describe, expect, it } from 'vitest';
import {
  applyGtgCriticalPartsSeed,
  countSeededGtgCriticalParts,
  GTG_CRITICAL_PARTS_SEED,
} from '../../data/gtgCriticalPartsSeed';
import { SparePart } from '../../types/nocibe';

describe('GTG critical parts seed (Goltens Req. 331040)', () => {
  it('contient exactement les 96 pièces critiques et les 9 manques pour 1 groupe', () => {
    expect(GTG_CRITICAL_PARTS_SEED).toHaveLength(96);
    const shortages = GTG_CRITICAL_PARTS_SEED.filter((r) => r.stock < r.required);
    expect(shortages.map((r) => `${r.sectionNo}-${r.itemNo}`)).toEqual([
      'L15000-120',
      'L21200-202',
      'L21200-207',
      'L21200-208',
      'L32000-113',
      'L51000-107',
      'L51000-106',
      'L51000-111',
      'L52300-107',
    ]);
  });

  it('importe les pièces critiques, crée les articles manquants et ajuste les stocks existants', () => {
    const existingStore: SparePart[] = [
      {
        code_article: 'MAG-FLAME',
        famille: 'MOTEUR',
        emplacement: 'A1',
        unite_stockage: 'PCE',
        qte_dispo: 1,
        qte_reservee: 0,
        qte_totale: 1,
        en_da: 0,
        en_commande: 0,
        description: 'Flame ring L15000-120',
      },
    ];

    const res = applyGtgCriticalPartsSeed([], existingStore);
    expect(res.equipmentParts).toHaveLength(96);
    expect(res.equipmentParts.every((p) => p.isCritical && p.familyId === 'gtg')).toBe(true);
    expect(countSeededGtgCriticalParts(res.equipmentParts)).toBe(96);
    expect(res.adjustedStocks).toBe(1);
    expect(res.createdStoreItems).toBe(95);

    const flame = res.storeParts.find((s) => s.code_article === 'MAG-FLAME');
    expect(flame?.qte_totale).toBe(4);
    expect(flame?.qte_dispo).toBe(4);

    const plunger = res.storeParts.find((s) => s.code_article === 'L51000-106');
    expect(plunger?.qte_totale).toBe(0);

    // Idempotence si ré-appliqué avec les mêmes données
    const res2 = applyGtgCriticalPartsSeed(res.equipmentParts, res.storeParts);
    expect(res2.addedParts).toBe(0);
    expect(res2.adjustedStocks).toBe(0);
    expect(res2.createdStoreItems).toBe(0);
  });

  it('préserve les stocks existants lorsque adjustExistingStocks vaut false', () => {
    const existingStore: SparePart[] = [
      {
        code_article: 'MAG-FLAME',
        famille: 'MOTEUR',
        emplacement: 'A1',
        unite_stockage: 'PCE',
        qte_dispo: 12,
        qte_reservee: 2,
        qte_totale: 14,
        en_da: 0,
        en_commande: 0,
        description: 'Flame ring L15000-120',
      },
    ];

    expect(countSeededGtgCriticalParts([])).toBe(0);
    const res = applyGtgCriticalPartsSeed([], existingStore, {
      adjustExistingStocks: false,
    });
    expect(res.equipmentParts).toHaveLength(96);
    expect(res.adjustedStocks).toBe(0);
    expect(res.createdStoreItems).toBe(95);
    const flame = res.storeParts.find((s) => s.code_article === 'MAG-FLAME');
    expect(flame?.qte_totale).toBe(14);
    expect(flame?.qte_dispo).toBe(12);
  });
});
