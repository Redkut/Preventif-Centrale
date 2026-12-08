import {
  AvailabilityFamilyKey,
  Equipment,
  FamilyAvailability,
} from '../../types/nocibe';

function getAvailabilityFamilyKey(eq: Equipment): AvailabilityFamilyKey {
  switch (eq.category) {
    case 'GTG':
      return 'GTG';
    case 'SDMO':
      return 'SDMO';
    case 'TURBO':
      return 'TURBO';
    case 'AUXILIARY':
      return 'HFO_LO_FCM_CENT';
    case 'COMPRESSOR':
      return 'COMPRESSOR';
    default:
      return 'OTHER';
  }
}

const AVAILABILITY_FAMILY_DEFS: Array<{
  categoryKey: AvailabilityFamilyKey;
  label: string;
  unitLabel: string;
}> = [
  { categoryKey: 'GTG', label: 'Groupes GTG', unitLabel: 'GTG' },
  { categoryKey: 'SDMO', label: 'Groupes SDMO', unitLabel: 'SDMO' },
  { categoryKey: 'TURBO', label: 'Turbos GTG', unitLabel: 'Turbos GTG' },
  {
    categoryKey: 'HFO_LO_FCM_CENT',
    label: 'HFO / LO / FCM / Centrifugeuses',
    unitLabel: 'Auxiliaires',
  },
  { categoryKey: 'COMPRESSOR', label: 'Compresseurs', unitLabel: 'Compresseurs' },
  { categoryKey: 'OTHER', label: 'Autres', unitLabel: 'Autres' },
];

export function computeFamilyAvailability(equipments: Equipment[]): FamilyAvailability[] {
  const buckets = new Map<AvailabilityFamilyKey, Equipment[]>();
  for (const def of AVAILABILITY_FAMILY_DEFS) {
    buckets.set(def.categoryKey, []);
  }
  for (const eq of equipments) {
    const fam = getAvailabilityFamilyKey(eq);
    buckets.get(fam)?.push(eq);
  }

  return AVAILABILITY_FAMILY_DEFS.map((def) => {
    const items = buckets.get(def.categoryKey) ?? [];
    const runningCount = items.filter((e) => e.status === 'M').length;
    const stoppedCount = items.filter((e) => e.status === 'A').length;
    const standbyCount = items.filter((e) => e.status === 'S').length;
    const totalCount = items.length;
    return {
      categoryKey: def.categoryKey,
      label: def.label,
      runningCount,
      stoppedCount,
      standbyCount,
      totalCount,
      summaryText: `${runningCount} / ${totalCount} ${def.unitLabel} en marche`,
    };
  });
}
