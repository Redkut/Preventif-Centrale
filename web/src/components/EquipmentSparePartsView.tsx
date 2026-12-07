import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Link2,
  Link2Off,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import {
  computeFleetQty,
  EMPTY_EQUIPMENT_SPARE_PART_FILTERS,
  EQUIPMENT_NOMENCLATURE_PROFILES,
  EquipmentSparePartFilters,
  EquipmentSparePartStatusFilter,
  filterEquipmentSpareParts,
  mergeEquipmentSpareParts,
  parseEquipmentNomenclatureWorkbook,
  relinkEquipmentPartsWithStore,
  replaceEquipmentSpareParts,
} from '../domain/equipmentSpareParts';
import {
  BaseQtyType,
  EquipmentNomenclatureFamilyId,
  EquipmentSparePart,
  SparePart,
} from '../types/nocibe';

interface Props {
  equipmentSpareParts: EquipmentSparePart[];
  storeParts: SparePart[];
  onUpdateEquipmentSpareParts: (items: EquipmentSparePart[]) => void;
}

const PAGE_SIZE = 100;

export function EquipmentSparePartsView({
  equipmentSpareParts,
  storeParts,
  onUpdateEquipmentSpareParts,
}: Props) {
  const [familyId, setFamilyId] = useState<EquipmentNomenclatureFamilyId>('gtg');
  const [unitsMode, setUnitsMode] = useState<1 | 4>(1);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [filters, setFilters] = useState<EquipmentSparePartFilters>(
    EMPTY_EQUIPMENT_SPARE_PART_FILTERS
  );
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

  const profile = useMemo(
    () =>
      EQUIPMENT_NOMENCLATURE_PROFILES.find((p) => p.id === familyId) ??
      EQUIPMENT_NOMENCLATURE_PROFILES[0],
    [familyId]
  );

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

    for (const p of familyParts) {
      const s = p.code_article
        ? storeMap.get(p.code_article.trim().toUpperCase())
        : undefined;
      if (s) {
        linked++;
        const needed = computeFleetQty(p, profile.cylinders, unitsMode);
        if (s.qte_dispo < needed) rupture++;
      } else {
        unmatched++;
      }
    }

    return {
      total: familyParts.length,
      linked,
      unmatched,
      rupture,
    };
  }, [familyParts, storeMap, profile.cylinders, unitsMode]);

  const filteredParts = useMemo(
    () =>
      filterEquipmentSpareParts(
        familyParts,
        storeMap,
        deferredQuery,
        filters,
        profile.cylinders,
        unitsMode
      ),
    [familyParts, storeMap, deferredQuery, filters, profile.cylinders, unitsMode]
  );

  const totalPages = Math.max(1, Math.ceil(filteredParts.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedParts = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredParts.slice(start, start + PAGE_SIZE);
  }, [filteredParts, currentPage]);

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

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    try {
      const buffer = await file.arrayBuffer();
      const result = parseEquipmentNomenclatureWorkbook(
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
          return {
            id: String(r.id ?? `${familyId}_${ref || 'item'}_${idx}`),
            familyId,
            sectionNo: String(r.sectionNo ?? r['Section No.'] ?? ''),
            sectionName: String(r.sectionName ?? r['Section Name'] ?? ''),
            itemNo: String(r.itemNo ?? r['Item No.'] ?? ''),
            manufacturerRef: ref || `REF-${idx + 1}`,
            designation: des || ref,
            baseQty: Number(r.baseQty ?? r["Q'ty / Cyl"] ?? r["Q'ty / Engine"] ?? 1) || 1,
            baseQtyType: r.baseQtyType === 'Eng' ? 'Eng' : 'Cyl',
            code_article: codeArticle,
            matchSource: codeArticle ? 'manual' : 'unmatched',
            subsystem: String(r.subsystem ?? ''),
            notes: String(r.notes ?? ''),
          } as EquipmentSparePart;
        })
        .filter((x): x is EquipmentSparePart => x !== null);

      const relinked = relinkEquipmentPartsWithStore(items, storeParts);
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Barre de contexte équipement */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 0,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Wrench size={18} color="#2dd4bf" />
            <select
              value={familyId}
              onChange={(e) =>
                setFamilyId(e.target.value as EquipmentNomenclatureFamilyId)
              }
              style={{
                minHeight: 38,
                padding: '8px 11px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              {EQUIPMENT_NOMENCLATURE_PROFILES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} — {p.subtitle}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleJsonFileChange}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn btn-primary"
          >
            <Upload size={15} />
            Importer Excel (Nomenclature)
          </button>
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="btn btn-ghost"
            style={{ border: '1px solid var(--border)' }}
          >
            <Upload size={15} />
            Importer JSON
          </button>
          <button
            type="button"
            onClick={handleRelinkAll}
            disabled={familyParts.length === 0 || storeParts.length === 0}
            className="btn btn-ghost"
            style={{
              border: '1px solid var(--border)',
              opacity: familyParts.length === 0 || storeParts.length === 0 ? 0.5 : 1,
            }}
          >
            <RefreshCw size={15} />
            Re-lier au magasin
          </button>
          <button
            type="button"
            onClick={openNewPartModal}
            className="btn btn-ghost"
            style={{ border: '1px solid var(--border)' }}
          >
            <Plus size={15} />
            Ajouter une pièce
          </button>
        </div>
      </div>

      {importError && (
        <div
          className="card"
          style={{
            borderColor: 'var(--red)',
            background: 'var(--red-soft)',
            color: 'var(--red)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 0,
            fontSize: 13,
          }}
        >
          <AlertTriangle size={16} />
          <span>{importError}</span>
        </div>
      )}

      {/* Cartes KPI */}
      <div className="kpi-grid" style={{ marginBottom: 0 }}>
        <div className="kpi-card">
          <div className="kpi-label">Références Nomenclature</div>
          <div className="kpi-value">{kpis.total.toLocaleString('fr-FR')}</div>
          <div className="kpi-sub">{profile.label}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Liées au Magasin</div>
          <div className="kpi-value" style={{ color: 'var(--green)' }}>
            {kpis.linked.toLocaleString('fr-FR')}
          </div>
          <div className="kpi-sub">
            {kpis.total > 0
              ? `${Math.round((kpis.linked / kpis.total) * 100)}% du catalogue`
              : 'Stock temps réel'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Sans Code Article</div>
          <div className="kpi-value" style={{ color: 'var(--accent)' }}>
            {kpis.unmatched.toLocaleString('fr-FR')}
          </div>
          <div className="kpi-sub">Code laissé vide (liaison manuelle)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Rupture / Sous-couverture</div>
          <div className="kpi-value" style={{ color: 'var(--red)' }}>
            {kpis.rupture.toLocaleString('fr-FR')}
          </div>
          <div className="kpi-sub warn">Stock dispo &lt; besoin ({unitsMode} GTG)</div>
        </div>
      </div>

      {/* Filtres et Tableau */}
      <div className="card" style={{ marginBottom: 0 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, flex: 1 }}>
            <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 380 }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Rechercher réf. (L51000-106), désignation, code article..."
                style={{
                  width: '100%',
                  minHeight: 38,
                  padding: '8px 11px 8px 32px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg)',
                  color: 'var(--text)',
                  fontSize: 13,
                }}
              />
            </div>

            <select
              value={filters.sectionNo}
              onChange={(e) => {
                setFilters((f) => ({ ...f, sectionNo: e.target.value }));
                setPage(1);
              }}
              style={{
                minHeight: 38,
                padding: '8px 11px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 13,
              }}
            >
              <option value="">Toutes les sections</option>
              {sections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>

            <select
              value={filters.status}
              onChange={(e) => {
                setFilters((f) => ({
                  ...f,
                  status: e.target.value as EquipmentSparePartStatusFilter,
                }));
                setPage(1);
              }}
              style={{
                minHeight: 38,
                padding: '8px 11px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 13,
              }}
            >
              <option value="ALL">Tous les statuts</option>
              <option value="LINKED">Liés au magasin</option>
              <option value="UNMATCHED">Sans code article</option>
              <option value="RUPTURE">Rupture / Sous-couverture</option>
              <option value="EN_COMMANDE">En DA / En commande</option>
            </select>
          </div>

          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            {filteredParts.length} ligne(s) affichée(s)
          </div>
        </div>

        {familyParts.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            Aucune pièce importée pour <strong>{profile.label}</strong>. Clique sur{' '}
            <strong>Importer Excel (Nomenclature)</strong> pour injecter la feuille
            Nomenclature.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 px-2">Réf. Constructeur</th>
                  <th className="py-2.5 px-2">Section / Sous-système</th>
                  <th className="py-2.5 px-2">Désignation</th>
                  <th className="py-2.5 px-2">Base</th>
                  <th className="py-2.5 px-2">Qté installée</th>
                  <th className="py-2.5 px-2">Parc {profile.fleetUnits} GTG</th>
                  <th className="py-2.5 px-2">Code Article Magasin</th>
                  <th className="py-2.5 px-2">Stock Dispo</th>
                  <th className="py-2.5 px-2">En DA / Cmd</th>
                  <th className="py-2.5 px-2">À commander</th>
                  <th className="py-2.5 px-2">Statut</th>
                  <th className="py-2.5 px-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedParts.map((part) => {
                  const storePart = part.code_article
                    ? storeMap.get(part.code_article.trim().toUpperCase())
                    : undefined;
                  const qtyInstalled = computeFleetQty(part, profile.cylinders, 1);
                  const needed = computeFleetQty(
                    part,
                    profile.cylinders,
                    profile.fleetUnits
                  );
                  const toOrder = storePart
                    ? Math.max(0, needed - storePart.qte_dispo - storePart.en_commande)
                    : needed;

                  let statusBadge = (
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                      Non référencé
                    </span>
                  );
                  if (storePart) {
                    if (storePart.qte_dispo >= needed) {
                      statusBadge = (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 font-semibold">
                          Couvert
                        </span>
                      );
                    } else if (storePart.qte_dispo <= 0) {
                      statusBadge = (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 font-semibold">
                          Rupture (0)
                        </span>
                      );
                    } else {
                      statusBadge = (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 font-semibold">
                          Partiel ({storePart.qte_dispo}/{needed})
                        </span>
                      );
                    }
                  }

                  return (
                    <tr
                      key={part.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2 px-2 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {part.manufacturerRef}
                      </td>
                      <td className="py-2 px-2">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {part.sectionNo || '—'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                          {part.subsystem}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-slate-800 dark:text-slate-200">
                        <div>{part.designation}</div>
                        {part.notes && (
                          <div className="text-[11px] text-slate-500">
                            {part.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono">
                          {part.baseQtyType} × {part.baseQty}
                        </span>
                      </td>
                      <td className="py-2 px-2 font-bold text-slate-900 dark:text-slate-100">
                        {qtyInstalled}
                      </td>
                      <td className="py-2 px-2 font-bold text-slate-900 dark:text-slate-100">
                        {needed}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        {part.code_article ? (
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-teal-700 dark:text-teal-300">
                              {part.code_article}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setModalSearch('');
                                setLinkingPart(part);
                              }}
                              className="text-[11px] px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Modifier le lien magasin"
                            >
                              Modifier
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setModalSearch('');
                              setLinkingPart(part);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 hover:bg-amber-100"
                          >
                            <Link2 className="w-3 h-3" />
                            Lier
                          </button>
                        )}
                      </td>
                      <td className="py-2 px-2 font-semibold">
                        {storePart ? storePart.qte_dispo : '—'}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {storePart
                          ? `${storePart.en_da} DA / ${storePart.en_commande} Cmd`
                          : '—'}
                      </td>
                      <td
                        className="py-2 px-2 font-bold whitespace-nowrap"
                        style={{ color: toOrder > 0 ? 'var(--red)' : 'var(--green)' }}
                      >
                        {toOrder}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        {statusBadge}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleDeletePart(part.id)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Supprimer cette ligne"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2 text-xs text-slate-600 dark:text-slate-400">
            <span>
              Page {currentPage} / {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                Précédent
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                Suivant
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modale Aperçu Import Excel */}
      {pendingImport && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-header" style={{ padding: '0 0 12px', marginBottom: 12 }}>
              <h3>Aperçu de l&apos;import Nomenclature ({profile.label})</h3>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '4px 10px', fontSize: 16, lineHeight: 1 }}
                onClick={() => setPendingImport(null)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <p>
                Fichier : <strong>{pendingImport.fileName}</strong>
              </p>
              <p>
                Feuille détectée : <strong>{pendingImport.sheetName}</strong>
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-500">Total lignes</div>
                <div className="text-lg font-bold">{pendingImport.stats.total}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/30">
                <div className="text-emerald-700 dark:text-emerald-300">
                  Liées auto au magasin
                </div>
                <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
                  {pendingImport.stats.matchedByCode +
                    pendingImport.stats.matchedByDesc}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/30 col-span-2">
                <div className="text-amber-700 dark:text-amber-300">
                  Sans référence magasin (code article laissé vide)
                </div>
                <div className="text-lg font-bold text-amber-700 dark:text-amber-300">
                  {pendingImport.stats.unmatched}
                </div>
              </div>
            </div>

            <div className="flex gap-3 text-xs">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                />
                <span>Fusionner (préserver les liens manuels)</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                />
                <span>Remplacer toute la liste {profile.label}</span>
              </label>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="btn btn-ghost"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={confirmImport}
                className="btn btn-primary"
              >
                Confirmer l&apos;import
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Liaison Manuelle Magasin */}
      {linkingPart && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Lier au catalogue magasin
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pièce : <strong>{linkingPart.manufacturerRef}</strong> —{' '}
              {linkingPart.designation}
            </p>
            <input
              type="text"
              value={modalSearch}
              onChange={(e) => setModalSearch(e.target.value)}
              placeholder="Rechercher par code article ou désignation magasin..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
            <div className="max-h-64 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
              {modalStoreCandidates.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  Aucun article magasin trouvé.
                </div>
              ) : (
                modalStoreCandidates.map((s) => (
                  <button
                    key={s.code_article}
                    type="button"
                    onClick={() =>
                      handleAssignStoreCode(linkingPart.id, s.code_article)
                    }
                    className="w-full text-left p-2.5 hover:bg-teal-50 dark:hover:bg-teal-900/20 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {s.code_article}
                      </div>
                      <div className="text-slate-500">{s.description}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold shrink-0">
                      Dispo: {s.qte_dispo}
                    </span>
                  </button>
                ))
              )}
            </div>
            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => handleAssignStoreCode(linkingPart.id, '')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-amber-700 dark:text-amber-300"
              >
                <Link2Off className="w-3.5 h-3.5" />
                Laisser vide (délier)
              </button>
              <button
                type="button"
                onClick={() => setLinkingPart(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Ajout / Édition manuelle */}
      {editingPart && (
        <div className="modal-backdrop">
          <form
            onSubmit={saveEditingPart}
            className="modal modal-wide"
          >
            <div className="modal-header">
              <h3>{isNewPart ? 'Ajouter une pièce' : 'Modifier la pièce'}</h3>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '4px 10px', fontSize: 16, lineHeight: 1 }}
                onClick={() => setEditingPart(null)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="modal-grid-2">
                <div className="field">
                  <label>Section No.</label>
                  <input
                    type="text"
                    value={editingPart.sectionNo}
                    onChange={(e) =>
                      setEditingPart({ ...editingPart, sectionNo: e.target.value })
                    }
                    placeholder="L51000"
                  />
                </div>
                <div className="field">
                  <label>Item No.</label>
                  <input
                    type="text"
                    value={editingPart.itemNo}
                    onChange={(e) =>
                      setEditingPart({ ...editingPart, itemNo: e.target.value })
                    }
                    placeholder="106"
                  />
                </div>
              </div>
              <div className="field">
                <label>Désignation *</label>
                <input
                  type="text"
                  required
                  value={editingPart.designation}
                  onChange={(e) =>
                    setEditingPart({ ...editingPart, designation: e.target.value })
                  }
                />
              </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Base Qté</label>
                <select
                  value={editingPart.baseQtyType}
                  onChange={(e) =>
                    setEditingPart({
                      ...editingPart,
                      baseQtyType: e.target.value as BaseQtyType,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="Eng">Eng (Moteur)</option>
                  <option value="Cyl">Cyl (Par cylindre)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Qté de base</label>
                <input
                  type="number"
                  min={1}
                  value={editingPart.baseQty}
                  onChange={(e) =>
                    setEditingPart({
                      ...editingPart,
                      baseQty: Number(e.target.value) || 1,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                onClick={() => setEditingPart(null)}
                className="btn btn-ghost"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="btn btn-primary"
              >
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
