import React, { useId, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileJson, Plus, Trash2, Upload } from 'lucide-react';
import {
  DatePickerInput,
  formatDateFrench,
  parseFrenchOrIsoDate,
} from '../components/DatePickerInput';
import { CriticalCycleBar } from '../components/CriticalCycleBar';
import { TierConfigurator } from '../components/TierConfigurator';
import { TurboUnitsPanel } from '../components/TurboUnitsPanel';
import {
  parsePurchaseOrdersExcelOrCsv,
  parsePurchaseOrdersJson,
} from '../domain/purchaseOrderImport';
import { TurboSyncAction } from '../domain/turboManager';
import {
  getLinkedDefectsForEquipment,
  getLinkedOrdersForEquipment,
} from '../domain/equipmentRelations';
import {
  compareMilestonesByCriticality,
  computeCriticalEquipmentCycle,
  computeCriticalitySummary,
  computeEquipmentMilestone,
  formatHours,
  getEffectiveMaintenanceTiers,
  getUrgencyBadgeClass,
  getUrgencyDotClass,
  loadStoredPreavisDefaults,
  normalizeGammeKey,
  URGENCY_LABELS,
} from '../domain/scheduleEngine';
import {
  DEFECT_STATUS_LABELS,
  DefectRecord,
  DefectStatus,
  EQUIPMENT_CATEGORY_LABELS,
  EQUIPMENT_STATUS_LABELS,
  Equipment,
  EquipmentCategory,
  EquipmentStatus,
  MaintenanceOverride,
  NocibeStoreData,
  ORDER_STATUS_LABELS,
  OrderStatus,
  PurchaseOrder,
  TurboUnit,
} from '../types/nocibe';

interface Props {
  data: NocibeStoreData;
  onSaveEquipment: (eq: Equipment) => void;
  onDeleteEquipment: (id: string) => void;
  onSaveOrder: (po: PurchaseOrder) => void;
  onBatchSaveOrders?: (orders: PurchaseOrder[]) => void;
  onDeleteOrder: (id: string) => void;
  onSaveDefect: (def: DefectRecord) => void;
  onDeleteDefect: (id: string) => void;
  onSaveTurboUnits?: (units: TurboUnit[], syncAction?: TurboSyncAction) => void;
  onSaveOverride?: (ov: MaintenanceOverride) => void;
}

export const EquipmentOrdersPage: React.FC<Props> = ({
  data,
  onSaveEquipment,
  onDeleteEquipment,
  onSaveOrder,
  onBatchSaveOrders,
  onDeleteOrder,
  onSaveDefect,
  onDeleteDefect,
  onSaveTurboUnits,
  onSaveOverride,
}) => {
  const idPrefix = useId();
  const [subTab, setSubTab] = useState<'equipments' | 'turbos' | 'orders' | 'defects'>('equipments');
  const [search, setSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState<'ALL' | EquipmentCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EquipmentStatus>('ALL');
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null);
  const [editingDefect, setEditingDefect] = useState<DefectRecord | null>(null);
  const [editingEquipment, setEditingEquipment] = useState<Equipment | null>(null);
  const [pendingDeleteEquipment, setPendingDeleteEquipment] = useState<Equipment | null>(null);

  const daExcelInputRef = useRef<HTMLInputElement | null>(null);
  const daJsonInputRef = useRef<HTMLInputElement | null>(null);
  const [daImportFeedback, setDaImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const applyImportedOrders = (
    result: Awaited<ReturnType<typeof parsePurchaseOrdersExcelOrCsv>>
  ) => {
    if (result.errors.length > 0) {
      setDaImportFeedback({ type: 'error', message: result.errors.join(' ') });
      return;
    }
    if (onBatchSaveOrders) {
      onBatchSaveOrders(result.orders);
    } else {
      result.orders.forEach((po) => onSaveOrder(po));
    }
    const skippedPart =
      result.skippedCount > 0 ? `, ${result.skippedCount} ligne(s) ignorée(s)` : '';
    setDaImportFeedback({
      type: 'success',
      message: `Import DA réussi : ${result.addedCount} ajoutée(s), ${result.updatedCount} mise(s) à jour${skippedPart}.`,
    });
  };

  const handleImportDaExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDaImportFeedback(null);
    const result = await parsePurchaseOrdersExcelOrCsv(file, data.purchaseOrders);
    applyImportedOrders(result);
  };

  const handleImportDaJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDaImportFeedback(null);
    try {
      const text = await file.text();
      const result = parsePurchaseOrdersJson(text, data.purchaseOrders);
      applyImportedOrders(result);
    } catch (err) {
      setDaImportFeedback({
        type: 'error',
        message: `Erreur de lecture JSON : ${(err as Error).message}`,
      });
    }
  };

  const defaultValidationDate = useMemo(() => {
    const parsed = parseFrenchOrIsoDate(data.profile.lastReadingDate);
    return formatDateFrench(parsed ?? new Date());
  }, [data.profile.lastReadingDate]);
  const [validatingEq, setValidatingEq] = useState<Equipment | null>(null);
  const [valTierId, setValTierId] = useState('');
  const [valDate, setValDate] = useState(defaultValidationDate);
  const [valDateError, setValDateError] = useState<string | null>(null);
  const [valCounter, setValCounter] = useState('');
  const [valNote, setValNote] = useState('');

  const openValidateMaintModal = (eq: Equipment) => {
    const tiers = getEffectiveMaintenanceTiers(eq);
    const milestone = computeEquipmentMilestone(eq, data.profile.lastReadingDate);
    const matchedTier = tiers.find(
      (t) =>
        normalizeGammeKey(t.gammeLabel) === normalizeGammeKey(milestone.gammeLabel) &&
        t.tierType === milestone.tierType
    );
    setValidatingEq(eq);
    setValTierId(matchedTier?.id ?? tiers[0]?.id ?? '');
    setValDate(defaultValidationDate);
    setValDateError(null);
    setValCounter(String(eq.currentHours));
    setValNote('');
  };

  const handleConfirmValidateMaint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validatingEq || !onSaveOverride) return;
    const parsedDate = parseFrenchOrIsoDate(valDate);
    if (!parsedDate) {
      setValDateError('Veuillez saisir ou choisir une date valide (jj/mm/aaaa).');
      return;
    }
    const tiers = getEffectiveMaintenanceTiers(validatingEq);
    const tier = tiers.find((t) => t.id === valTierId) ?? tiers[0];
    if (!tier) return;
    const valYear = parsedDate.getFullYear();
    const valMonth = parsedDate.getMonth() + 1;
    const formattedDate = formatDateFrench(parsedDate);
    const milestone = computeEquipmentMilestone(validatingEq, data.profile.lastReadingDate);
    const sameTier =
      normalizeGammeKey(tier.gammeLabel) === normalizeGammeKey(milestone.gammeLabel);

    onSaveOverride({
      id: `${validatingEq.id}_${valYear}_${valMonth}`,
      equipmentKey: validatingEq.id,
      year: valYear,
      month: valMonth,
      label: tier.gammeLabel,
      gammeLabel: tier.gammeLabel,
      tierType: tier.tierType,
      completionCounterHours: validatingEq.hasHourCounter ? Number(valCounter) : undefined,
      occurrenceNumber: sameTier ? milestone.occurrenceNumber : undefined,
      targetCounterHours: sameTier ? milestone.targetCounterHours : undefined,
      cellType: 'DONE',
      note: valNote.trim() || `Entretien validé depuis Équipements (${formattedDate})`,
    });
    setValidatingEq(null);
  };

  const q = search.trim().toLowerCase();

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Équipements, Commandes DA & Défauts</h2>
          <p>Cliquez sur n'importe quelle ligne pour la modifier ou en ajouter une nouvelle</p>
        </div>
        <div className="row-gap-8" style={{ flexWrap: 'wrap' }}>
          {subTab === 'equipments' && (
            <button
              className="btn btn-primary"
              onClick={() =>
                setEditingEquipment({
                  id: `eq_${Date.now()}`,
                  orderNumber: data.equipments.length + 1,
                  code: '',
                  name: '',
                  category: 'AUXILIARY',
                  status: 'M',
                  currentHours: 0,
                  previousHours: 0,
                  hasHourCounter: true,
                  fixedCounter: false,
                  monthlyAvgHours: 500,
                  lastMajorHours: 0,
                  defectText: 'RAS',
                  solutionText: '',
                  observationText: 'En marche',
                  revisionEndMonth: '',
                  linkedOrderRef: '',
                  includeInPlanning: true,
                  minorIntervalHours: 2000,
                  intermediateIntervalHours: 4000,
                  majorIntervalHours: 8000,
                })
              }
            >
              <Plus size={16} /> Nouvel équipement
            </button>
          )}
          {subTab === 'orders' && (
            <>
              <input
                ref={daExcelInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden-input"
                onChange={handleImportDaExcel}
              />
              <input
                ref={daJsonInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden-input"
                onChange={handleImportDaJson}
              />
              <button
                type="button"
                className="btn btn-ghost"
                style={{ border: '1px solid var(--border)' }}
                onClick={() => daExcelInputRef.current?.click()}
              >
                <Upload size={15} /> Importer DA (Excel)
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ border: '1px solid var(--border)' }}
                onClick={() => daJsonInputRef.current?.click()}
              >
                <FileJson size={15} /> Importer DA (JSON)
              </button>
              <button
                className="btn btn-primary"
                onClick={() =>
                  setEditingOrder({
                    id: `po_${Date.now()}`,
                    orderNumber: data.purchaseOrders.length + 1,
                    daNumber: '',
                    lcNumber: '',
                    designation: '',
                    status: 'EN_ATTENTE',
                    observation: '',
                    linkedEquipment: '',
                  })
                }
              >
                <Plus size={16} /> Nouvelle DA
              </button>
            </>
          )}
          {subTab === 'defects' && (
            <button
              className="btn btn-primary"
              onClick={() =>
                setEditingDefect({
                  id: `def_${Date.now()}`,
                  orderNumber: data.defects.length + 1,
                  equipmentName: '',
                  description: '',
                  service: 'Service Mécanique',
                  observation: '',
                  status: 'OUVERT',
                  observedDate: data.profile.lastReadingDate,
                })
              }
            >
              <Plus size={16} /> Nouveau défaut
            </button>
          )}
        </div>
      </div>

      {daImportFeedback && (
        <div
          className="card"
          role={daImportFeedback.type === 'error' ? 'alert' : 'status'}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 14,
            borderLeft: `4px solid ${
              daImportFeedback.type === 'error' ? 'var(--red)' : 'var(--green)'
            }`,
            background:
              daImportFeedback.type === 'error' ? 'var(--red-soft)' : 'var(--green-soft)',
            fontSize: 13,
          }}
        >
          <span>{daImportFeedback.message}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setDaImportFeedback(null)}
            aria-label="Fermer le message"
          >
            ×
          </button>
        </div>
      )}

      <div className="tabs-bar">
        <button
          className={`tab-chip ${subTab === 'equipments' ? 'active' : ''}`}
          onClick={() => setSubTab('equipments')}
        >
          Équipements ({data.equipments.length})
        </button>
        <button
          className={`tab-chip ${subTab === 'turbos' ? 'active' : ''}`}
          onClick={() => setSubTab('turbos')}
        >
          Turbos & Cartouches
        </button>
        <button
          className={`tab-chip ${subTab === 'orders' ? 'active' : ''}`}
          onClick={() => setSubTab('orders')}
        >
          Commandes DA / LC ({data.purchaseOrders.length})
        </button>
        <button
          className={`tab-chip ${subTab === 'defects' ? 'active' : ''}`}
          onClick={() => setSubTab('defects')}
        >
          Défauts ({data.defects.length})
        </button>
      </div>

      {subTab === 'turbos' && (
        <TurboUnitsPanel
          equipments={data.equipments}
          turboUnits={data.turboUnits}
          onSaveTurboUnits={(units, syncAction) => onSaveTurboUnits?.(units, syncAction)}
        />
      )}

      {subTab !== 'turbos' && (
      <>
      <div className="row-wrap-10-mb">
        <input
          type="text"
          placeholder="Rechercher par code, nom, DA, défaut..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="search-input-flex"
        />
        {subTab === 'equipments' && (
          <>
            <select
              value={familyFilter}
              onChange={(e) =>
                setFamilyFilter(e.target.value as 'ALL' | EquipmentCategory)
              }
              className="input-card-sm"
            >
              <option value="ALL">Toutes familles</option>
              {(Object.keys(EQUIPMENT_CATEGORY_LABELS) as EquipmentCategory[]).map(
                (c) => (
                  <option key={c} value={c}>
                    {EQUIPMENT_CATEGORY_LABELS[c]}
                  </option>
                )
              )}
            </select>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | EquipmentStatus)
              }
              className="input-card-sm"
            >
              <option value="ALL">Tous statuts</option>
              {(Object.keys(EQUIPMENT_STATUS_LABELS) as EquipmentStatus[]).map(
                (s) => (
                  <option key={s} value={s}>
                    {EQUIPMENT_STATUS_LABELS[s]}
                  </option>
                )
              )}
            </select>
          </>
        )}
      </div>

      {subTab === 'equipments' && (() => {
        const enrichedRows = data.equipments
          .filter((e) => {
            if (familyFilter !== 'ALL' && e.category !== familyFilter) {
              return false;
            }
            if (statusFilter !== 'ALL' && e.status !== statusFilter) {
              return false;
            }
            return (
              !q ||
              e.code.toLowerCase().includes(q) ||
              e.name.toLowerCase().includes(q)
            );
          })
          .map((eq) => ({
            eq,
            milestone: eq.hasHourCounter
              ? computeEquipmentMilestone(eq, data.profile.lastReadingDate)
              : null,
          }))
          .sort((a, b) => {
            if (!a.milestone && !b.milestone) {
              return a.eq.code.localeCompare(b.eq.code, 'fr', { numeric: true });
            }
            if (!a.milestone) return 1;
            if (!b.milestone) return -1;
            return compareMilestonesByCriticality(a.milestone, b.milestone);
          });

        const eqSummary = computeCriticalitySummary(
          enrichedRows
            .map((r) => r.milestone)
            .filter((m): m is NonNullable<typeof m> => m !== null)
        );

        return (
        <div className="card">
          <div className="row-between-wrap" style={{ marginBottom: 12 }}>
            <div className="criticality-summary-bar" style={{ marginBottom: 0 }}>
              <span className="criticality-chip" style={{ cursor: 'default' }}>
                <span className="status-dot dot-red" aria-hidden="true" />
                {eqSummary.criticalCount} critique{eqSummary.criticalCount > 1 ? 's' : ''}
              </span>
              <span className="criticality-sep" aria-hidden="true">·</span>
              <span className="criticality-chip" style={{ cursor: 'default' }}>
                <span className="status-dot dot-orange" aria-hidden="true" />
                {eqSummary.imminentCount} imminent{eqSummary.imminentCount > 1 ? 's' : ''}
              </span>
              <span className="criticality-sep" aria-hidden="true">·</span>
              <span className="criticality-chip" style={{ cursor: 'default' }}>
                <span className="status-dot dot-yellow" aria-hidden="true" />
                {eqSummary.soonCount} proche{eqSummary.soonCount > 1 ? 's' : ''}
              </span>
              <span className="criticality-sep" aria-hidden="true">·</span>
              <span className="criticality-chip" style={{ cursor: 'default' }}>
                <span className="status-dot dot-dark" aria-hidden="true" />
                {eqSummary.outOfServiceCount} hors service
              </span>
              <span className="criticality-sep" aria-hidden="true">·</span>
              <span className="criticality-chip" style={{ cursor: 'default' }}>
                <span className="status-dot dot-green" aria-hidden="true" />
                {eqSummary.nominalCount} nomina{eqSummary.nominalCount > 1 ? 'ux' : 'l'}
              </span>
            </div>
            <span className="text-muted-xs">Tri : criticité décroissante</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Nom</th>
                  <th>Statut</th>
                  <th>Heures</th>
                  <th>Prochaine échéance</th>
                  <th>DA &amp; Défauts</th>
                  <th>Observation</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const preavisDefaults = loadStoredPreavisDefaults();
                  return enrichedRows.map(({ eq, milestone }) => {
                    const criticalInfo =
                      milestone && eq.hasHourCounter && milestone.urgency !== 'OUT_OF_SERVICE'
                        ? computeCriticalEquipmentCycle(eq, data.profile.lastReadingDate, {
                            milestone,
                            preavisDefaults,
                          })
                        : null;
                    const linkedOrders = getLinkedOrdersForEquipment(
                      eq,
                      data.purchaseOrders
                    );
                    const activeDefects = getLinkedDefectsForEquipment(
                      eq,
                      data.defects
                    ).filter((d) => d.status !== 'RESOLU');

                    return (
                      <tr
                        key={eq.id}
                        className="cursor-pointer"
                        onClick={() => setEditingEquipment({ ...eq })}
                      >
                        <td>
                          <strong>{eq.code}</strong>
                          <div className="text-muted-xs">
                            {EQUIPMENT_CATEGORY_LABELS[eq.category]}
                          </div>
                        </td>
                        <td>{eq.name}</td>
                        <td>
                          <span
                            className={`pill ${
                              eq.status === 'M'
                                ? 'green'
                                : eq.status === 'A'
                                ? 'dark'
                                : 'yellow'
                            }`}
                          >
                            <span
                              className={`status-dot ${
                                eq.status === 'M'
                                  ? 'dot-green'
                                  : eq.status === 'A'
                                  ? 'dot-dark'
                                  : 'dot-yellow'
                              }`}
                              aria-hidden="true"
                            />
                            {EQUIPMENT_STATUS_LABELS[eq.status]}
                          </span>
                        </td>
                        <td>
                          <div>{eq.hasHourCounter ? formatHours(eq.currentHours) : '—'}</div>
                          {eq.hasHourCounter && (
                            <div className="text-muted-xs">
                              Maj : {eq.lastMajorHours > 0 ? formatHours(eq.lastMajorHours) : '—'}
                              {eq.lastMaintenanceDate ? ` (${eq.lastMaintenanceDate})` : ''}
                            </div>
                          )}
                        </td>
                        <td style={{ minWidth: 255 }}>
                          {!milestone ? (
                            <span className="text-muted-12">Sans compteur horaire</span>
                          ) : milestone.urgency === 'OUT_OF_SERVICE' ? (
                            <span className={getUrgencyBadgeClass(milestone.urgency)}>
                              <span
                                className={getUrgencyDotClass(milestone.urgency)}
                                aria-hidden="true"
                              />
                              {URGENCY_LABELS[milestone.urgency]}
                            </span>
                          ) : criticalInfo ? (
                            <CriticalCycleBar result={criticalInfo} compact />
                          ) : (
                            <span className="text-muted-12">—</span>
                          )}
                        </td>
                        <td>
                          {linkedOrders.length === 0 && activeDefects.length === 0 ? (
                            <span className="text-muted-12">—</span>
                          ) : (
                            <div className="linked-badges-wrap">
                              {linkedOrders.map((po) => (
                                <span
                                  key={po.id}
                                  className={`pill ${
                                    po.status === 'LIVRE'
                                      ? 'green'
                                      : po.status === 'ANNULE'
                                      ? 'neutral'
                                      : 'blue'
                                  }`}
                                  title={`${po.designation} (${ORDER_STATUS_LABELS[po.status]})`}
                                >
                                  {po.daNumber || po.lcNumber}
                                  {po.daNumber && po.lcNumber ? ` / ${po.lcNumber}` : ''}
                                </span>
                              ))}
                              {activeDefects.map((def) => (
                                <span
                                  key={def.id}
                                  className={`pill ${def.status === 'EN_COURS' ? 'amber' : 'red'}`}
                                  title={def.description}
                                >
                                  ⚠ {DEFECT_STATUS_LABELS[def.status]}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td>{eq.observationText}</td>
                        <td onClick={(e) => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                          <div className="row-center-wrap-8" style={{ gap: 6, flexWrap: 'nowrap' }}>
                            {eq.hasHourCounter && onSaveOverride && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => openValidateMaintModal(eq)}
                                title="Valider un entretien effectué (synchronisé avec le Planning Gantt)"
                              >
                                <CheckCircle2 size={14} /> Valider
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-danger cell-pad-xs"
                              onClick={() => setPendingDeleteEquipment(eq)}
                              title="Supprimer"
                              aria-label={`Supprimer l'équipement ${eq.code}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
        </div>
        );
      })()}

      {subTab === 'orders' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>N° DA</th>
                  <th>N° LC</th>
                  <th>Désignation</th>
                  <th>Équipement</th>
                  <th>Statut</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.purchaseOrders
                  .filter(
                    (o) =>
                      !q ||
                      o.daNumber.toLowerCase().includes(q) ||
                      o.designation.toLowerCase().includes(q)
                  )
                  .map((po) => (
                    <tr
                      key={po.id}
                      className="cursor-pointer"
                      onClick={() => setEditingOrder({ ...po })}
                    >
                      <td>
                        <strong>{po.daNumber || '—'}</strong>
                      </td>
                      <td>{po.lcNumber || '—'}</td>
                      <td>{po.designation}</td>
                      <td>{po.linkedEquipment}</td>
                      <td>
                        <span className="pill blue">
                          {ORDER_STATUS_LABELS[po.status]}
                        </span>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <button
                          className="btn btn-danger cell-pad-xs"
                          onClick={() => onDeleteOrder(po.id)}
                          title="Supprimer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'defects' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Équipement</th>
                  <th>Description</th>
                  <th>Service</th>
                  <th>Date</th>
                  <th>Statut</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.defects
                  .filter(
                    (d) =>
                      !q ||
                      d.equipmentName.toLowerCase().includes(q) ||
                      d.description.toLowerCase().includes(q)
                  )
                  .map((d) => (
                    <tr
                      key={d.id}
                      className="cursor-pointer"
                      onClick={() => setEditingDefect({ ...d })}
                    >
                      <td>
                        <strong>{d.equipmentName}</strong>
                      </td>
                      <td>{d.description}</td>
                      <td>{d.service}</td>
                      <td>{d.observedDate}</td>
                      <td>
                        <span
                          className={`pill ${
                            d.status === 'RESOLU'
                              ? 'green'
                              : d.status === 'EN_COURS'
                              ? 'amber'
                              : 'red'
                          }`}
                        >
                          {DEFECT_STATUS_LABELS[d.status]}
                        </span>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <button
                          className="btn btn-danger cell-pad-xs"
                          onClick={() => onDeleteDefect(d.id)}
                          title="Supprimer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editingEquipment && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingEquipment(null);
          }}
        >
          <form
            className="modal modal-wide"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              onSaveEquipment(editingEquipment);
              setEditingEquipment(null);
            }}
          >
            <div className="modal-header">
              <h3>{editingEquipment.code ? `Modifier ${editingEquipment.code}` : 'Nouvel équipement'}</h3>
              <button
                type="button"
                className="btn btn-ghost modal-close-btn"
                onClick={() => setEditingEquipment(null)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="modal-grid-2">
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-code`}>Code</label>
                  <input
                    id={`${idPrefix}-eq-code`}
                    type="text"
                    value={editingEquipment.code}
                    onChange={(e) =>
                      setEditingEquipment({ ...editingEquipment, code: e.target.value })
                    }
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-name`}>Nom</label>
                  <input
                    id={`${idPrefix}-eq-name`}
                    type="text"
                    value={editingEquipment.name}
                    onChange={(e) =>
                      setEditingEquipment({ ...editingEquipment, name: e.target.value })
                    }
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-status`}>Statut</label>
                  <select
                    id={`${idPrefix}-eq-status`}
                    value={editingEquipment.status}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        status: e.target.value as EquipmentStatus,
                      })
                    }
                  >
                    {(Object.keys(EQUIPMENT_STATUS_LABELS) as EquipmentStatus[]).map(
                      (s) => (
                        <option key={s} value={s}>
                          {EQUIPMENT_STATUS_LABELS[s]}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-category`}>Catégorie</label>
                  <select
                    id={`${idPrefix}-eq-category`}
                    value={editingEquipment.category}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        category: e.target.value as EquipmentCategory,
                      })
                    }
                  >
                    {(Object.keys(EQUIPMENT_CATEGORY_LABELS) as EquipmentCategory[]).map(
                      (c) => (
                        <option key={c} value={c}>
                          {EQUIPMENT_CATEGORY_LABELS[c]}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-hours`}>Heures actuelles</label>
                  <input
                    id={`${idPrefix}-eq-hours`}
                    type="number"
                    step="0.01"
                    value={editingEquipment.currentHours}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        currentHours: Number(e.target.value) || 0,
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-monthly`}>Moyenne mensuelle (h/mois)</label>
                  <input
                    id={`${idPrefix}-eq-monthly`}
                    type="number"
                    step="1"
                    value={editingEquipment.monthlyAvgHours}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        monthlyAvgHours: Number(e.target.value) || 0,
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-last-major`}>Heures dernière révision majeure</label>
                  <input
                    id={`${idPrefix}-eq-last-major`}
                    type="number"
                    step="1"
                    value={editingEquipment.lastMajorHours}
                    onChange={(e) => {
                      const nextMajor = Number(e.target.value) || 0;
                      setEditingEquipment((prev) => {
                        if (!prev) return prev;
                        const prevCounter = prev.lastMaintenanceCounterHours ?? 0;
                        const syncCounter =
                          nextMajor > prevCounter || prevCounter === prev.lastMajorHours;
                        return {
                          ...prev,
                          lastMajorHours: nextMajor,
                          ...(syncCounter ? { lastMaintenanceCounterHours: nextMajor } : {}),
                        };
                      });
                    }}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-last-date`}>Date dernière maintenance</label>
                  <DatePickerInput
                    id={`${idPrefix}-eq-last-date`}
                    value={editingEquipment.lastMaintenanceDate ?? ''}
                    onChange={(nextValue) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        lastMaintenanceDate: nextValue,
                      })
                    }
                    placeholder="Ex: 15/05/2022 ou Mi-nov. 2026"
                  />
                </div>
              </div>
              <div className="field">
                <span className="field-group-label">
                  Paliers de maintenance configurables (Cycle)
                </span>
                <TierConfigurator
                  equipment={editingEquipment}
                  tiers={getEffectiveMaintenanceTiers(editingEquipment)}
                  onChange={(sortedTiers) =>
                    setEditingEquipment({
                      ...editingEquipment,
                      maintenanceTiers: sortedTiers,
                      minorIntervalHours:
                        sortedTiers.find((t) => t.tierType === 'MINOR')?.intervalHours ??
                        editingEquipment.minorIntervalHours,
                      intermediateIntervalHours:
                        sortedTiers.find((t) => t.tierType === 'INTERMEDIATE')
                          ?.intervalHours ?? editingEquipment.intermediateIntervalHours,
                      majorIntervalHours:
                        sortedTiers.find((t) => t.tierType === 'MAJOR')?.intervalHours ??
                        editingEquipment.majorIntervalHours,
                    })
                  }
                />
              </div>
              <div className="modal-grid-2">
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-defect`}>Défaut</label>
                  <input
                    id={`${idPrefix}-eq-defect`}
                    type="text"
                    value={editingEquipment.defectText}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        defectText: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-order-ref`}>Référence commande liée (DA / LC)</label>
                  <input
                    id={`${idPrefix}-eq-order-ref`}
                    type="text"
                    value={editingEquipment.linkedOrderRef}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        linkedOrderRef: e.target.value,
                      })
                    }
                  />
                </div>
              </div>
              <div className="modal-grid-2">
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-solution`}>Solution / Action</label>
                  <textarea
                    id={`${idPrefix}-eq-solution`}
                    rows={2}
                    value={editingEquipment.solutionText}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        solutionText: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-observation`}>Observation</label>
                  <textarea
                    id={`${idPrefix}-eq-observation`}
                    rows={2}
                    value={editingEquipment.observationText}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        observationText: e.target.value,
                      })
                    }
                  />
                </div>
              </div>
              <div className="modal-checkbox-row">
                <label>
                  <input
                    type="checkbox"
                    checked={editingEquipment.hasHourCounter}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        hasHourCounter: e.target.checked,
                      })
                    }
                  />{' '}
                  Compteur horaire
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={editingEquipment.fixedCounter}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        fixedCounter: e.target.checked,
                      })
                    }
                  />{' '}
                  Compteur fixe
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={editingEquipment.includeInPlanning}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        includeInPlanning: e.target.checked,
                      })
                    }
                  />{' '}
                  Inclure dans le planning Gantt
                </label>
              </div>
            </div>
            <div className="modal-footer">
              {editingEquipment.hasHourCounter && onSaveOverride && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ marginRight: 'auto' }}
                  onClick={() => {
                    const target = editingEquipment;
                    setEditingEquipment(null);
                    openValidateMaintModal(target);
                  }}
                >
                  <CheckCircle2 size={14} /> Saisir entretien (DONE)
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditingEquipment(null)}
              >
                Annuler
              </button>
              <button type="submit" className="btn btn-primary">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {editingOrder && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingOrder(null);
          }}
        >
          <form
            className="modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              onSaveOrder(editingOrder);
              setEditingOrder(null);
            }}
          >
            <h3>{editingOrder.daNumber ? `Modifier ${editingOrder.daNumber}` : "Nouvelle Demande d'Achat (DA)"}</h3>
            <div className="field">
              <label htmlFor={`${idPrefix}-po-da`}>N° DA</label>
              <input
                id={`${idPrefix}-po-da`}
                type="text"
                value={editingOrder.daNumber}
                onChange={(e) =>
                  setEditingOrder({ ...editingOrder, daNumber: e.target.value })
                }
                required
              />
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-po-lc`}>N° LC (optionnel)</label>
              <input
                id={`${idPrefix}-po-lc`}
                type="text"
                value={editingOrder.lcNumber}
                onChange={(e) =>
                  setEditingOrder({ ...editingOrder, lcNumber: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-po-designation`}>Désignation</label>
              <input
                id={`${idPrefix}-po-designation`}
                type="text"
                value={editingOrder.designation}
                onChange={(e) =>
                  setEditingOrder({ ...editingOrder, designation: e.target.value })
                }
                required
              />
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-po-equipment`}>Équipement concerné</label>
              <select
                id={`${idPrefix}-po-equipment-select`}
                aria-label="Sélection rapide dans le parc (DA)"
                value={
                  data.equipments.some((eq) => eq.code === editingOrder.linkedEquipment) ||
                  editingOrder.linkedEquipment === 'SDMO 1..8' ||
                  editingOrder.linkedEquipment === 'GTG 1..4'
                    ? editingOrder.linkedEquipment
                    : '__CUSTOM__'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== '__CUSTOM__') {
                    setEditingOrder({ ...editingOrder, linkedEquipment: val });
                  }
                }}
                style={{ marginBottom: 6 }}
              >
                <option value="__CUSTOM__">Multi-équipements / Saisie libre</option>
                <option value="GTG 1..4">GTG 1..4 (Tous les GTG)</option>
                <option value="SDMO 1..8">SDMO 1..8 (Tous les SDMO)</option>
                {data.equipments.map((eq) => (
                  <option key={eq.id} value={eq.code}>
                    {eq.code} — {eq.name}
                  </option>
                ))}
              </select>
              <input
                id={`${idPrefix}-po-equipment`}
                type="text"
                list={`${idPrefix}-equipments-datalist`}
                placeholder="Ex: GTG 2 ou GTG 2 / SDMO 4"
                value={editingOrder.linkedEquipment}
                onChange={(e) =>
                  setEditingOrder({
                    ...editingOrder,
                    linkedEquipment: e.target.value,
                  })
                }
              />
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-po-status`}>Statut</label>
              <select
                id={`${idPrefix}-po-status`}
                value={editingOrder.status}
                onChange={(e) =>
                  setEditingOrder({
                    ...editingOrder,
                    status: e.target.value as OrderStatus,
                  })
                }
              >
                {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {ORDER_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-po-observation`}>Observation</label>
              <input
                id={`${idPrefix}-po-observation`}
                type="text"
                value={editingOrder.observation}
                onChange={(e) =>
                  setEditingOrder({
                    ...editingOrder,
                    observation: e.target.value,
                  })
                }
              />
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditingOrder(null)}
              >
                Annuler
              </button>
              <button type="submit" className="btn btn-primary">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {editingDefect && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingDefect(null);
          }}
        >
          <form
            className="modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              onSaveDefect(editingDefect);
              setEditingDefect(null);
            }}
          >
            <h3>{editingDefect.equipmentName ? `Défaut — ${editingDefect.equipmentName}` : 'Signaler un défaut'}</h3>
            <div className="field">
              <label htmlFor={`${idPrefix}-def-equipment`}>Équipement</label>
              <select
                id={`${idPrefix}-def-equipment-select`}
                aria-label="Sélection rapide dans le parc (Défaut)"
                value={
                  data.equipments.some((eq) => eq.code === editingDefect.equipmentName)
                    ? editingDefect.equipmentName
                    : '__CUSTOM__'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== '__CUSTOM__') {
                    setEditingDefect({ ...editingDefect, equipmentName: val });
                  }
                }}
                style={{ marginBottom: 6 }}
              >
                <option value="__CUSTOM__">Saisie libre / autre équipement</option>
                {data.equipments.map((eq) => (
                  <option key={eq.id} value={eq.code}>
                    {eq.code} — {eq.name}
                  </option>
                ))}
              </select>
              <input
                id={`${idPrefix}-def-equipment`}
                type="text"
                list={`${idPrefix}-equipments-datalist`}
                placeholder="Ex: GTG 2"
                value={editingDefect.equipmentName}
                onChange={(e) =>
                  setEditingDefect({
                    ...editingDefect,
                    equipmentName: e.target.value,
                  })
                }
                required
              />
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-def-description`}>Description</label>
              <textarea
                id={`${idPrefix}-def-description`}
                rows={3}
                value={editingDefect.description}
                onChange={(e) =>
                  setEditingDefect({
                    ...editingDefect,
                    description: e.target.value,
                  })
                }
                required
              />
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-def-service`}>Service responsable</label>
              <input
                id={`${idPrefix}-def-service`}
                type="text"
                value={editingDefect.service}
                onChange={(e) =>
                  setEditingDefect({
                    ...editingDefect,
                    service: e.target.value,
                  })
                }
              />
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-def-date`}>Date observée</label>
              <DatePickerInput
                id={`${idPrefix}-def-date`}
                value={editingDefect.observedDate}
                onChange={(nextValue) =>
                  setEditingDefect({
                    ...editingDefect,
                    observedDate: nextValue,
                  })
                }
                placeholder="jj/mm/aaaa"
              />
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-def-status`}>Statut</label>
              <select
                id={`${idPrefix}-def-status`}
                value={editingDefect.status}
                onChange={(e) =>
                  setEditingDefect({
                    ...editingDefect,
                    status: e.target.value as DefectStatus,
                  })
                }
              >
                {(Object.keys(DEFECT_STATUS_LABELS) as DefectStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {DEFECT_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-def-observation`}>Observation</label>
              <input
                id={`${idPrefix}-def-observation`}
                type="text"
                value={editingDefect.observation}
                onChange={(e) =>
                  setEditingDefect({
                    ...editingDefect,
                    observation: e.target.value,
                  })
                }
              />
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditingDefect(null)}
              >
                Annuler
              </button>
              <button type="submit" className="btn btn-primary">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      <datalist id={`${idPrefix}-equipments-datalist`}>
        {data.equipments.map((eq) => (
          <option key={eq.id} value={eq.code}>
            {eq.name}
          </option>
        ))}
      </datalist>
      </>
      )}

      {validatingEq && (
        <div className="modal-backdrop" onClick={() => setValidatingEq(null)}>
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Valider entretien ${validatingEq.code}`}
            onSubmit={handleConfirmValidateMaint}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>Valider un entretien — {validatingEq.code}</h3>
            <p className="text-muted-12" style={{ marginBottom: 12 }}>
              Synchronisé automatiquement avec le Planning Gantt (cellule marquée « Déjà effectué »).
            </p>
            <div className="field">
              <label htmlFor={`${idPrefix}-val-tier`}>Palier réalisé</label>
              <select
                id={`${idPrefix}-val-tier`}
                value={valTierId}
                onChange={(e) => setValTierId(e.target.value)}
                required
              >
                {getEffectiveMaintenanceTiers(validatingEq).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.gammeLabel} ({t.intervalHours.toLocaleString('fr-FR')} h)
                  </option>
                ))}
              </select>
            </div>
            <div
              className={validatingEq.hasHourCounter ? 'modal-grid-2' : undefined}
              style={validatingEq.hasHourCounter ? { alignItems: 'end' } : undefined}
            >
              <div className="field">
                <label htmlFor={`${idPrefix}-val-date`}>Date</label>
                <DatePickerInput
                  id={`${idPrefix}-val-date`}
                  value={valDate}
                  onChange={(nextValue) => {
                    setValDate(nextValue);
                    setValDateError(null);
                  }}
                  placeholder="jj/mm/aaaa"
                  required
                  allowClear={false}
                />
              </div>
              {validatingEq.hasHourCounter && (
                <div className="field">
                  <label htmlFor={`${idPrefix}-val-counter`}>
                    Compteur au moment de l&apos;entretien (h)
                  </label>
                  <input
                    id={`${idPrefix}-val-counter`}
                    type="number"
                    step="any"
                    min={
                      getEffectiveMaintenanceTiers(validatingEq).find((t) => t.id === valTierId)
                        ?.tierType === 'MAJOR'
                        ? validatingEq.lastMajorHours
                        : 0
                    }
                    value={valCounter}
                    onChange={(e) => setValCounter(e.target.value)}
                    required
                  />
                </div>
              )}
            </div>
            {valDateError && (
              <div
                role="alert"
                style={{
                  color: 'var(--red)',
                  fontSize: 12,
                  marginTop: -6,
                  marginBottom: 10,
                }}
              >
                {valDateError}
              </div>
            )}
            <div className="field">
              <label htmlFor={`${idPrefix}-val-note`}>Note / Observation</label>
              <input
                id={`${idPrefix}-val-note`}
                type="text"
                value={valNote}
                onChange={(e) => setValNote(e.target.value)}
                placeholder="Ex: Vidange + filtres réalisés"
              />
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setValidatingEq(null)}
              >
                Annuler
              </button>
              <button type="submit" className="btn btn-primary">
                Valider &amp; Synchroniser Gantt
              </button>
            </div>
          </form>
        </div>
      )}

      {pendingDeleteEquipment && (
        <div
          className="modal-backdrop"
          onClick={() => setPendingDeleteEquipment(null)}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Confirmer la suppression de l'équipement"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="mb-8">Supprimer l&apos;équipement</h3>
            <p className="text-muted-sm">
              Voulez-vous vraiment supprimer l&apos;équipement{' '}
              <strong>{pendingDeleteEquipment.code}</strong> ({pendingDeleteEquipment.name}) ?
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setPendingDeleteEquipment(null)}
              >
                Annuler
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  onDeleteEquipment(pendingDeleteEquipment.id);
                  setPendingDeleteEquipment(null);
                }}
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
