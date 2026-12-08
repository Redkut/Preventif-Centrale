import React from 'react';
import {
  mergeEquipmentSpareParts,
  normalizeEquipmentSparePartsBaseQty,
  parseEquipmentNomenclatureWorkbook,
  relinkEquipmentPartsWithStore,
  replaceEquipmentSpareParts,
} from '../../domain/equipmentSpareParts';
import { BaseQtyType, EquipmentSparePart, SparePart } from '../../types/nocibe';
import { EquipmentSparePartsState } from './useEquipmentSparePartsState';

export function useEquipmentSparePartsActions(
  equipmentSpareParts: EquipmentSparePart[],
  storeParts: SparePart[],
  onUpdateEquipmentSpareParts: (items: EquipmentSparePart[]) => void,
  state: EquipmentSparePartsState
) {
  const {
    familyId,
    profile,
    pendingImport,
    importMode,
    editingPart,
    isNewPart,
    setImportError,
    setPendingImport,
    setLinkingPart,
    setEditingPart,
    setIsNewPart,
    setPage,
  } = state;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    try {
      const buffer = await file.arrayBuffer();
      const result = await parseEquipmentNomenclatureWorkbook(
        buffer,
        familyId,
        storeParts
      );
      if (result.errors.length > 0) {
        setImportError(result.errors.join(' '));
        return;
      }
      if (result.items.length === 0) {
        setImportError(
          `Aucune ligne valide trouvée dans la feuille "${result.sheetName}".`
        );
        return;
      }
      setPendingImport({
        fileName: file.name,
        sheetName: result.sheetName,
        items: result.items,
        stats: result.stats,
      });
    } catch (err) {
      setImportError(
        `Erreur lors de la lecture du fichier : ${(err as Error).message}`
      );
    }
  };

  const handleJsonFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawList: unknown[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.items)
          ? parsed.items
          : [];
      if (rawList.length === 0) {
        setImportError('Aucune pièce valide trouvée dans le fichier JSON.');
        return;
      }
      const items: EquipmentSparePart[] = rawList
        .map((row: unknown, idx: number) => {
          const r = (row ?? {}) as Record<string, unknown>;
          const ref = String(r.manufacturerRef ?? r['Part No.'] ?? r.partNo ?? '').trim();
          const des = String(r.designation ?? r.Description ?? '').trim();
          if (!ref && !des) return null;
          const codeArticle = String(r.code_article ?? r['Code Article Magasin'] ?? '').trim();
          const qtyCyl = Number(r["Q'ty / Cyl"] ?? 0) || 0;
          const qtyEng = Number(r["Q'ty / Engine"] ?? 0) || 0;
          const rawType = String(r.baseQtyType ?? '').trim().toLowerCase();
          const resolvedType: BaseQtyType =
            rawType.includes('eng') || rawType.includes('moteur')
              ? 'Eng'
              : rawType.includes('cyl')
                ? 'Cyl'
                : qtyEng > 0 && !(qtyCyl > 0)
                  ? 'Eng'
                  : 'Cyl';
          const resolvedQty = Number(r.baseQty ?? (resolvedType === 'Eng' ? qtyEng : qtyCyl)) || 1;
          return {
            id: String(r.id ?? `${familyId}_${ref || 'item'}_${idx}`),
            familyId,
            sectionNo: String(r.sectionNo ?? r['Section No.'] ?? ''),
            sectionName: String(r.sectionName ?? r['Section Name'] ?? ''),
            itemNo: String(r.itemNo ?? r['Item No.'] ?? ''),
            manufacturerRef: ref || `REF-${idx + 1}`,
            designation: des || ref,
            baseQty: resolvedQty,
            baseQtyType: resolvedType,
            code_article: codeArticle,
            matchSource: codeArticle ? 'manual' : 'unmatched',
            subsystem: String(r.subsystem ?? ''),
            notes: String(r.notes ?? ''),
          } as EquipmentSparePart;
        })
        .filter((x): x is EquipmentSparePart => x !== null);

      const relinked = normalizeEquipmentSparePartsBaseQty(
        relinkEquipmentPartsWithStore(items, storeParts),
        profile.cylinders
      ).items;
      const matched = relinked.filter((p) => Boolean(p.code_article)).length;
      setPendingImport({
        fileName: file.name,
        sheetName: 'JSON',
        items: relinked,
        stats: {
          total: relinked.length,
          matchedByCode: matched,
          matchedByDesc: 0,
          unmatched: relinked.length - matched,
        },
      });
    } catch (err) {
      setImportError(`Erreur lors de la lecture du JSON : ${(err as Error).message}`);
    }
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    const next =
      importMode === 'replace'
        ? replaceEquipmentSpareParts(
            equipmentSpareParts,
            pendingImport.items,
            familyId
          )
        : mergeEquipmentSpareParts(equipmentSpareParts, pendingImport.items);
    onUpdateEquipmentSpareParts(next);
    setPendingImport(null);
    setPage(1);
  };

  const handleRelinkAll = () => {
    const updated = relinkEquipmentPartsWithStore(equipmentSpareParts, storeParts);
    onUpdateEquipmentSpareParts(updated);
  };

  const handleAssignStoreCode = (partId: string, codeArticle: string) => {
    const next = equipmentSpareParts.map((p) =>
      p.id === partId
        ? {
            ...p,
            code_article: codeArticle,
            matchSource: codeArticle ? ('manual' as const) : ('unmatched' as const),
          }
        : p
    );
    onUpdateEquipmentSpareParts(next);
    setLinkingPart(null);
  };

  const handleDeletePart = (partId: string) => {
    onUpdateEquipmentSpareParts(
      equipmentSpareParts.filter((p) => p.id !== partId)
    );
  };

  const openNewPartModal = () => {
    setIsNewPart(true);
    setEditingPart({
      id: `${familyId}::NEW-${Date.now()}`,
      familyId,
      manufacturerRef: '',
      sectionNo: '',
      subsystem: '',
      itemNo: '',
      designation: '',
      baseQtyType: 'Eng',
      baseQty: 1,
      notes: '',
      code_article: '',
      matchSource: 'unmatched',
    });
  };

  const saveEditingPart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPart || !editingPart.designation.trim()) return;

    const ref =
      editingPart.manufacturerRef.trim() ||
      (editingPart.sectionNo && editingPart.itemNo
        ? `${editingPart.sectionNo.trim()}-${editingPart.itemNo.trim()}`
        : `ITEM-${Date.now()}`);

    const cleanPart: EquipmentSparePart = {
      ...editingPart,
      manufacturerRef: ref,
      id: isNewPart ? `${familyId}::${ref}` : editingPart.id,
      matchSource: editingPart.code_article.trim() ? 'manual' : 'unmatched',
    };

    if (isNewPart) {
      onUpdateEquipmentSpareParts([cleanPart, ...equipmentSpareParts]);
    } else {
      onUpdateEquipmentSpareParts(
        equipmentSpareParts.map((p) => (p.id === cleanPart.id ? cleanPart : p))
      );
    }
    setEditingPart(null);
  };

  return {
    handleFileChange,
    handleJsonFileChange,
    confirmImport,
    handleRelinkAll,
    handleAssignStoreCode,
    handleDeletePart,
    openNewPartModal,
    saveEditingPart,
  };
}

export type EquipmentSparePartsActions = ReturnType<typeof useEquipmentSparePartsActions>;
