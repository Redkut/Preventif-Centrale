import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeFleetQty,
  computeSurplusQty,
  EMPTY_EQUIPMENT_SPARE_PART_FILTERS,
  EquipmentSparePartFilters,
  filterEquipmentSpareParts,
  normalizeEquipmentSparePartsBaseQty,
  relinkEquipmentPartsWithStore,
  resolveNomenclatureProfiles,
} from '../../domain/equipmentSpareParts';
import {
  Equipment,
  EquipmentNomenclatureFamilyId,
  EquipmentSparePart,
  SparePart,
} from '../../types/nocibe';
import { EquipmentSortKey, PAGE_SIZE } from './types';

export function useEquipmentSparePartsState(
  equipmentSpareParts: EquipmentSparePart[],
  storeParts: SparePart[],
  onUpdateEquipmentSpareParts: (items: EquipmentSparePart[]) => void,
  equipments: Equipment[] = []
) {
  const [familyId, setFamilyId] = useState<EquipmentNomenclatureFamilyId>('gtg');
  const [unitsMode, setUnitsMode] = useState<1 | 4>(1);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [filters, setFilters] = useState<EquipmentSparePartFilters>(
    EMPTY_EQUIPMENT_SPARE_PART_FILTERS
  );
  const deferredFilters = useDeferredValue(filters);
  const [sortKey, setSortKey] = useState<EquipmentSortKey>('manufacturerRef');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    sheetName: string;
    items: EquipmentSparePart[];
    stats: {
      total: number;
      matchedByCode: number;
      matchedByDesc: number;
      unmatched: number;
    };
  } | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');

  const [linkingPart, setLinkingPart] = useState<EquipmentSparePart | null>(null);
  const [modalSearch, setModalSearch] = useState('');

  const [editingPart, setEditingPart] = useState<EquipmentSparePart | null>(null);
  const [isNewPart, setIsNewPart] = useState(false);

  const profiles = useMemo(
    () => resolveNomenclatureProfiles(equipments),
    [equipments]
  );

  const profile = useMemo(
    () => profiles.find((p) => p.id === familyId) ?? profiles[0],
    [profiles, familyId]
  );

  useEffect(() => {
    const { items, changed } = normalizeEquipmentSparePartsBaseQty(
      equipmentSpareParts,
      profile.cylinders
    );
    if (changed) {
      onUpdateEquipmentSpareParts(items);
    }
  }, [equipmentSpareParts, profile.cylinders, onUpdateEquipmentSpareParts]);

  const lastRelinkKeyRef = useRef<string>('');

  useEffect(() => {
    if (storeParts.length === 0 || equipmentSpareParts.length === 0) return;
    const relinkKey = `${equipmentSpareParts.length}:${storeParts.length}`;
    if (lastRelinkKeyRef.current === relinkKey) return;
    const hasUnmatched = equipmentSpareParts.some((p) => !p.code_article);
    if (!hasUnmatched) {
      lastRelinkKeyRef.current = relinkKey;
      return;
    }

    lastRelinkKeyRef.current = relinkKey;
    const timer = window.setTimeout(() => {
      const updated = relinkEquipmentPartsWithStore(equipmentSpareParts, storeParts);
      const hasNewLinks = updated.some(
        (p, idx) => p.code_article !== equipmentSpareParts[idx].code_article
      );
      if (hasNewLinks) {
        onUpdateEquipmentSpareParts(updated);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [equipmentSpareParts, storeParts, onUpdateEquipmentSpareParts]);

  const familyParts = useMemo(
    () => equipmentSpareParts.filter((p) => p.familyId === familyId),
    [equipmentSpareParts, familyId]
  );

  const storeMap = useMemo(() => {
    const map = new Map<string, SparePart>();
    for (const s of storeParts) {
      map.set(s.code_article.trim().toUpperCase(), s);
    }
    return map;
  }, [storeParts]);

  const sections = useMemo(
    () =>
      Array.from(
        new Set(familyParts.map((p) => p.sectionNo).filter(Boolean))
      ).sort(),
    [familyParts]
  );

  const kpis = useMemo(() => {
    let linked = 0;
    let unmatched = 0;
    let rupture = 0;
    let criticalCount = 0;
    let criticalShortOneGroup = 0;

    for (const p of familyParts) {
      const s = p.code_article
        ? storeMap.get(p.code_article.trim().toUpperCase())
        : undefined;
      if (p.isCritical) {
        criticalCount++;
        const neededOne = computeFleetQty(p, profile.cylinders, 1);
        if (!s || s.qte_totale < neededOne) {
          criticalShortOneGroup++;
        }
      }
      if (s) {
        linked++;
        const needed = computeFleetQty(p, profile.cylinders, profile.fleetUnits);
        if (s.qte_totale < needed) rupture++;
      } else {
        unmatched++;
      }
    }

    return {
      total: familyParts.length,
      linked,
      unmatched,
      rupture,
      criticalCount,
      criticalShortOneGroup,
    };
  }, [familyParts, storeMap, profile.cylinders, profile.fleetUnits]);

  const filteredParts = useMemo(
    () =>
      filterEquipmentSpareParts(
        familyParts,
        storeMap,
        deferredQuery,
        deferredFilters,
        profile.cylinders,
        profile.fleetUnits
      ),
    [familyParts, storeMap, deferredQuery, deferredFilters, profile.cylinders, profile.fleetUnits]
  );

  const sortedParts = useMemo(() => {
    const getSortValue = (part: EquipmentSparePart): string | number => {
      const storePart = part.code_article
        ? storeMap.get(part.code_article.trim().toUpperCase())
        : undefined;
      const needed = computeFleetQty(part, profile.cylinders, profile.fleetUnits);
      switch (sortKey) {
        case 'manufacturerRef':
          return part.manufacturerRef;
        case 'sectionNo':
          return part.sectionNo;
        case 'designation':
          return part.designation;
        case 'baseQtyType':
          return `${part.baseQtyType}-${part.baseQty}`;
        case 'qtyInstalled':
          return computeFleetQty(part, profile.cylinders, 1);
        case 'fleetQty':
          return needed;
        case 'code_article':
          return part.code_article || '';
        case 'qte_totale':
          return storePart ? storePart.qte_totale : -1;
        case 'en_da_cmd':
          return storePart ? storePart.en_da + storePart.en_commande : -1;
        case 'toOrder':
          return storePart
            ? Math.max(0, needed - storePart.qte_totale - storePart.en_commande)
            : needed;
        case 'surplus':
          return computeSurplusQty(part, storePart, profile.cylinders, profile.fleetUnits);
      }
    };

    const copy = [...filteredParts];
    copy.sort((a, b) => {
      const av = getSortValue(a);
      const bv = getSortValue(b);
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), 'fr', { numeric: true });
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [filteredParts, storeMap, profile.cylinders, profile.fleetUnits, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(sortedParts.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedParts = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return sortedParts.slice(start, start + PAGE_SIZE);
  }, [sortedParts, currentPage]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    filters.status !== 'ALL' ||
    Object.entries(filters).some(
      ([k, v]) => k !== 'status' && typeof v === 'string' && v.trim().length > 0
    );

  const handleSort = (key: EquipmentSortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const updateFilter = <K extends keyof EquipmentSparePartFilters>(
    key: K,
    value: EquipmentSparePartFilters[K]
  ) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const resetAllFilters = () => {
    setQuery('');
    setFilters(EMPTY_EQUIPMENT_SPARE_PART_FILTERS);
    setPage(1);
  };

  const modalStoreCandidates = useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    const list = q
      ? storeParts.filter((s) =>
          `${s.code_article} ${s.description} ${s.famille}`
            .toLowerCase()
            .includes(q)
        )
      : storeParts;
    return list.slice(0, 60);
  }, [storeParts, modalSearch]);

  return {
    familyId, setFamilyId,
    unitsMode, setUnitsMode,
    query, setQuery,
    filters, setFilters,
    sortKey, setSortKey,
    sortAsc, setSortAsc,
    page, setPage,
    fileInputRef, jsonInputRef,
    importError, setImportError,
    pendingImport, setPendingImport,
    importMode, setImportMode,
    linkingPart, setLinkingPart,
    modalSearch, setModalSearch,
    editingPart, setEditingPart,
    isNewPart, setIsNewPart,
    profiles,
    profile,
    familyParts,
    storeMap,
    sections,
    kpis,
    filteredParts,
    sortedParts,
    totalPages,
    currentPage,
    pagedParts,
    hasActiveFilters,
    storeParts,
    handleSort,
    updateFilter,
    resetAllFilters,
    modalStoreCandidates,
  };
}

export type EquipmentSparePartsState = ReturnType<typeof useEquipmentSparePartsState>;
