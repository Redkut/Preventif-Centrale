import { describe, expect, it } from 'vitest';
import {
  chunkSpareParts,
  computeImportPreview,
  DEFAULT_SPARE_PARTS_META,
  EMPTY_SPARE_PART_FILTERS,
  filterSpareParts,
  getCurrentMonthKey,
  isMonthlyUpdateDue,
  matchNumericExpression,
  mergeSpareParts,
  parseSparePartsJson,
  replaceSpareParts,
  serializeSparePartsJson,
} from '../spareParts';
import { SparePart } from '../../types/nocibe';

const SAMPLE_ITEMS: SparePart[] = [
  {
    code_article: '00001',
    famille: '93-99',
    emplacement: 'NOCIBE',
    unite_stockage: 'PCS',
    qte_dispo: 34,
    qte_reservee: 13,
    qte_totale: 34,
    en_da: 90,
    en_commande: 20,
    description: 'SUPER GLUE JS-50 POT DE 36G',
  },
  {
    code_article: '00142',
    famille: '41-10',
    emplacement: 'CENTRALE',
    unite_stockage: 'L',
    qte_dispo: 0,
    qte_reservee: 2,
    qte_totale: 2,
    en_da: 10,
    en_commande: 0,
    description: 'HUILE SYNTHÉTIQUE TURBO',
  },
];

describe('spareParts domain', () => {
  it('parseSparePartsJson parses valid array, wrapper object, and flags duplicates', () => {
    const raw = JSON.stringify([
      {
        code_article: '00001',
        famille: '93-99',
        emplacement: 'NOCIBE',
        unite_stockage: 'PCS',
        qte_dispo: '34,5',
        qte_reservee: 13,
        qte_totale: 47.5,
        en_da: 0,
        en_commande: 20,
        description: 'COLLE',
      },
      {
        code_article: '00001',
        famille: '93-99',
        emplacement: 'NOCIBE',
        unite_stockage: 'PCS',
        qte_dispo: 40,
        qte_reservee: 10,
        qte_totale: 50,
        en_da: 0,
        en_commande: 20,
        description: 'COLLE MAJ',
      },
      {
        code_article: '',
        description: 'INVALID',
      },
    ]);

    const res = parseSparePartsJson(raw);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].qte_dispo).toBe(40);
    expect(res.duplicateCodes).toEqual(['00001']);
    expect(res.errors).toHaveLength(1);

    const wrapped = parseSparePartsJson(JSON.stringify({ items: SAMPLE_ITEMS }));
    expect(wrapped.items).toHaveLength(2);
    expect(wrapped.errors).toHaveLength(0);
  });

  it('computes import preview, merges by code_article, and replaces', () => {
    const incoming: SparePart[] = [
      { ...SAMPLE_ITEMS[0], qte_dispo: 50 },
      {
        code_article: '00999',
        famille: '41-20',
        emplacement: 'NOCIBE',
        unite_stockage: 'PCS',
        qte_dispo: 5,
        qte_reservee: 0,
        qte_totale: 5,
        en_da: 0,
        en_commande: 0,
        description: 'JOINT',
      },
    ];

    const preview = computeImportPreview(SAMPLE_ITEMS, incoming);
    expect(preview).toEqual({
      totalIncoming: 2,
      addedCount: 1,
      updatedCount: 1,
      unchangedCount: 0,
      removedIfReplaceCount: 1,
    });

    const merged = mergeSpareParts(SAMPLE_ITEMS, incoming);
    expect(merged).toHaveLength(3);
    expect(merged.find((i) => i.code_article === '00001')?.qte_dispo).toBe(50);

    const replaced = replaceSpareParts(incoming);
    expect(replaced).toHaveLength(2);
  });

  it('matchNumericExpression handles operators, ranges, and exact numbers', () => {
    expect(matchNumericExpression(0, '=0')).toBe(true);
    expect(matchNumericExpression(5, '>0')).toBe(true);
    expect(matchNumericExpression(0, '>0')).toBe(false);
    expect(matchNumericExpression(10, '>=10')).toBe(true);
    expect(matchNumericExpression(4, '<5')).toBe(true);
    expect(matchNumericExpression(25, '10-50')).toBe(true);
    expect(matchNumericExpression(60, '10-50')).toBe(false);
    expect(matchNumericExpression(34, '34')).toBe(true);
  });

  it('filterSpareParts combines accent-insensitive global search and column filters', () => {
    const byGlobal = filterSpareParts(SAMPLE_ITEMS, 'synthetique', EMPTY_SPARE_PART_FILTERS);
    expect(byGlobal).toHaveLength(1);
    expect(byGlobal[0].code_article).toBe('00142');

    const byCol = filterSpareParts(SAMPLE_ITEMS, '', {
      ...EMPTY_SPARE_PART_FILTERS,
      emplacement: 'NOCIBE',
      qte_dispo: '>10',
    });
    expect(byCol).toHaveLength(1);
    expect(byCol[0].code_article).toBe('00001');
  });

  it('isMonthlyUpdateDue detects monthly reminder state', () => {
    const decDate = new Date('2026-12-04T10:00:00Z');
    expect(getCurrentMonthKey(decDate)).toBe('2026-12');
    expect(isMonthlyUpdateDue(DEFAULT_SPARE_PARTS_META, decDate)).toBe(true);
    expect(
      isMonthlyUpdateDue(
        { ...DEFAULT_SPARE_PARTS_META, lastUpdatedMonth: '2026-11' },
        decDate
      )
    ).toBe(true);
    expect(
      isMonthlyUpdateDue(
        { ...DEFAULT_SPARE_PARTS_META, lastUpdatedMonth: '2026-12' },
        decDate
      )
    ).toBe(false);
  });

  it('serializeSparePartsJson outputs clean JSON with exact 10 fields', () => {
    const json = serializeSparePartsJson([SAMPLE_ITEMS[0]]);
    const parsed = JSON.parse(json);
    expect(parsed).toHaveLength(1);
    expect(Object.keys(parsed[0])).toEqual([
      'code_article',
      'famille',
      'emplacement',
      'unite_stockage',
      'qte_dispo',
      'qte_reservee',
      'qte_totale',
      'en_da',
      'en_commande',
      'description',
    ]);
  });

  it('chunkSpareParts splits large lists under maxBytesPerChunk', () => {
    const many: SparePart[] = Array.from({ length: 12 }, (_, idx) => ({
      ...SAMPLE_ITEMS[0],
      code_article: String(idx).padStart(5, '0'),
    }));
    const chunks = chunkSpareParts(many, 600);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flat()).toHaveLength(12);
  });
});
