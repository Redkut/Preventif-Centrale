import React, { useId, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { TierConfigurator } from '../components/TierConfigurator';
import { TurboUnitsPanel } from '../components/TurboUnitsPanel';
import {
  formatHours,
  getEffectiveMaintenanceTiers,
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
  onDeleteOrder: (id: string) => void;
  onSaveDefect: (def: DefectRecord) => void;
  onDeleteDefect: (id: string) => void;
  onSaveTurboUnits?: (units: TurboUnit[]) => void;
}

export const EquipmentOrdersPage: React.FC<Props> = ({
  data,
  onSaveEquipment,
  onDeleteEquipment,
  onSaveOrder,
  onDeleteOrder,
  onSaveDefect,
  onDeleteDefect,
  onSaveTurboUnits,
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

  const q = search.trim().toLowerCase();

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Équipements, Commandes DA & Défauts</h2>
          <p>Cliquez sur n'importe quelle ligne pour la modifier ou en ajouter une nouvelle</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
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
          onSaveTurboUnits={(units) => onSaveTurboUnits?.(units)}
        />
      )}

      {subTab !== 'turbos' && (
      <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <input
          type="text"
          placeholder="Rechercher par code, nom, DA, défaut..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            flex: '1 1 240px',
            maxWidth: 360,
            padding: '9px 11px',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'var(--card)',
            color: 'var(--text)',
            fontSize: 13.5,
          }}
        />
        {subTab === 'equipments' && (
          <>
            <select
              value={familyFilter}
              onChange={(e) =>
                setFamilyFilter(e.target.value as 'ALL' | EquipmentCategory)
              }
              style={{
                padding: '9px 11px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--card)',
                color: 'var(--text)',
                fontSize: 13,
              }}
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
              style={{
                padding: '9px 11px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--card)',
                color: 'var(--text)',
                fontSize: 13,
              }}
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

      {subTab === 'equipments' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Nom</th>
                  <th>Catégorie</th>
                  <th>Statut</th>
                  <th>Heures</th>
                  <th>Dernière maint.</th>
                  <th>Observation</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.equipments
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
                  .map((eq) => (
                    <tr
                      key={eq.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setEditingEquipment({ ...eq })}
                    >
                      <td>
                        <strong>{eq.code}</strong>
                      </td>
                      <td>{eq.name}</td>
                      <td>{EQUIPMENT_CATEGORY_LABELS[eq.category]}</td>
                      <td>
                        <span
                          className={`pill ${
                            eq.status === 'M'
                              ? 'green'
                              : eq.status === 'A'
                              ? 'red'
                              : 'amber'
                          }`}
                        >
                          {EQUIPMENT_STATUS_LABELS[eq.status]}
                        </span>
                      </td>
                      <td>{eq.hasHourCounter ? formatHours(eq.currentHours) : '—'}</td>
                      <td>
                        <div>
                          {eq.lastMajorHours > 0 ? formatHours(eq.lastMajorHours) : '—'}
                        </div>
                        {eq.lastMaintenanceDate && (
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {eq.lastMaintenanceDate}
                          </div>
                        )}
                      </td>
                      <td>{eq.observationText}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <button
                          className="btn btn-danger"
                          style={{ padding: '5px 8px' }}
                          onClick={() => setPendingDeleteEquipment(eq)}
                          title="Supprimer"
                          aria-label={`Supprimer l'équipement ${eq.code}`}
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
                      style={{ cursor: 'pointer' }}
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
                          className="btn btn-danger"
                          style={{ padding: '5px 8px' }}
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
                      style={{ cursor: 'pointer' }}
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
                          className="btn btn-danger"
                          style={{ padding: '5px 8px' }}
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
        <div className="modal-backdrop">
          <form
            className="modal modal-wide"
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
                className="btn btn-ghost"
                style={{ padding: '4px 10px', fontSize: 16, lineHeight: 1 }}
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
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        lastMajorHours: Number(e.target.value) || 0,
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-eq-last-date`}>Date dernière maintenance</label>
                  <input
                    id={`${idPrefix}-eq-last-date`}
                    type="text"
                    value={editingEquipment.lastMaintenanceDate ?? ''}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        lastMaintenanceDate: e.target.value,
                      })
                    }
                    placeholder="Ex: 15/05/2022 ou Mi-nov. 2026"
                  />
                </div>
              </div>
              <div className="field">
                <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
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
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, margin: '6px 0', fontSize: 13 }}>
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
        <div className="modal-backdrop">
          <form
            className="modal"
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
              <input
                id={`${idPrefix}-po-equipment`}
                type="text"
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
        <div className="modal-backdrop">
          <form
            className="modal"
            onSubmit={(e) => {
              e.preventDefault();
              onSaveDefect(editingDefect);
              setEditingDefect(null);
            }}
          >
            <h3>{editingDefect.equipmentName ? `Défaut — ${editingDefect.equipmentName}` : 'Signaler un défaut'}</h3>
            <div className="field">
              <label htmlFor={`${idPrefix}-def-equipment`}>Équipement</label>
              <input
                id={`${idPrefix}-def-equipment`}
                type="text"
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
              <input
                id={`${idPrefix}-def-date`}
                type="text"
                value={editingDefect.observedDate}
                onChange={(e) =>
                  setEditingDefect({
                    ...editingDefect,
                    observedDate: e.target.value,
                  })
                }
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
      </>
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
            <h3 style={{ marginBottom: 8 }}>Supprimer l&apos;équipement</h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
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
