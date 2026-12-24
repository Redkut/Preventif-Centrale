import React from 'react';
import {
  mergeEquipmentSpareParts,
  normalizeEquipmentSparePartsBaseQty,
  parseEquipmentNomenclatureWorkbook,
  relinkEquipmentPartsWithStore,
  replaceEquipmentSpareParts,
} from '../../domain/equipmentSpareParts';
import {
  buildMissingPartsReport,
  exportMissingPartsToExcel,
  exportMissingPartsToPdf,
} from '../../domain/missingPartsExport';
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
    familyParts,
    storeMap,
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

  const handleExportJson = () => {
    if (familyParts.length === 0) return;
    const json = JSON.stringify(familyParts, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeFamily = familyId.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
    a.download = `nomenclature_${safeFamily}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadImportTemplate = () => {
    const safeFamily = familyId.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
    const template = [
      {
        manufacturerRef: 'EX-REF-001',
        sectionNo: 'L51000',
        sectionName: 'Exemple section moteur',
        subsystem: 'Injection / Filtration',
        itemNo: '10',
        designation: 'Filtre à huile (exemple par moteur)',
        baseQtyType: 'Eng',
        baseQty: 2,
        code_article: '',
        notes: 'Remplacer par vos données réelles',
      },
      {
        manufacturerRef: 'EX-REF-002',
        sectionNo: 'L52000',
        sectionName: 'Exemple section cylindre',
        subsystem: 'Culasse',
        itemNo: '20',
        designation: 'Joint de culasse (exemple par cylindre)',
        baseQtyType: 'Cyl',
        baseQty: 1,
        code_article: '00001',
        notes: 'Laisser code_article vide pour lier manuellement',
      },
    ];
    const json = JSON.stringify(template, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `modele_import_${safeFamily}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportMissingExcel = async () => {
    setImportError(null);
    const report = buildMissingPartsReport(familyParts, storeMap, profile);
    if (report.rows.length === 0) return;
    try {
      await exportMissingPartsToExcel(report);
    } catch (err) {
      setImportError(
        `Erreur lors de l'export Excel des pièces manquantes : ${(err as Error).message}`
      );
    }
  };

  const handleExportMissingPdf = async () => {
    setImportError(null);
    const report = buildMissingPartsReport(familyParts, storeMap, profile);
    if (report.rows.length === 0) return;
    try {
      await exportMissingPartsToPdf(report);
    } catch (err) {
      setImportError(
        `Erreur lors de l'export PDF des pièces manquantes : ${(err as Error).message}`
      );
    }
  };

  return {
    handleFileChange,
    handleJsonFileChange,
    handleExportJson,
    handleExportMissingExcel,
    handleExportMissingPdf,
    handleDownloadImportTemplate,
    confirmImport,
    handleRelinkAll,
    handleAssignStoreCode,
    handleDeletePart,
    openNewPartModal,
    saveEditingPart,
  };
}

export type EquipmentSparePartsActions = ReturnType<typeof useEquipmentSparePartsActions>;
