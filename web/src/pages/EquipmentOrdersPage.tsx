import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatHours } from '../domain/scheduleEngine';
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
} from '../types/nocibe';

interface Props {
  data: NocibeStoreData;
  onSaveEquipment: (eq: Equipment) => void;
  onSaveOrder: (po: PurchaseOrder) => void;
  onDeleteOrder: (id: string) => void;
  onSaveDefect: (def: DefectRecord) => void;
  onDeleteDefect: (id: string) => void;
}

export const EquipmentOrdersPage: React.FC<Props> = ({
  data,
  onSaveEquipment,
  onSaveOrder,
  onDeleteOrder,
  onSaveDefect,
  onDeleteDefect,
}) => {
  const [subTab, setSubTab] = useState<'equipments' | 'orders' | 'defects'>('equipments');
  const [search, setSearch] = useState('');
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null);
  const [editingDefect, setEditingDefect] = useState<DefectRecord | null>(null);
  const [editingEquipment, setEditingEquipment] = useState<Equipment | null>(null);

  const q = search.trim().toLowerCase();

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Équipements, Commandes DA & Défauts</h2>
          <p>Gestion du parc machines, des approvisionnements et des anomalies</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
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

      <div className="field" style={{ maxWidth: 360 }}>
        <input
          type="text"
          placeholder="Rechercher par code, nom, DA, défaut..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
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
                  <th>Observation</th>
                </tr>
              </thead>
              <tbody>
                {data.equipments
                  .filter(
                    (e) =>
                      !q ||
                      e.code.toLowerCase().includes(q) ||
                      e.name.toLowerCase().includes(q)
                  )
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
                      <td>{eq.observationText}</td>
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
                    <tr key={po.id}>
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
                      <td>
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
                    <tr key={d.id}>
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
                      <td>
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
            className="modal"
            onSubmit={(e) => {
              e.preventDefault();
              onSaveEquipment(editingEquipment);
              setEditingEquipment(null);
            }}
          >
            <h3>Modifier {editingEquipment.code}</h3>
            <div className="field">
              <label>Statut</label>
              <select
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
              <label>Catégorie</label>
              <select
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
              <label>Heures actuelles</label>
              <input
                type="number"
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
              <label>Observation</label>
              <input
                type="text"
                value={editingEquipment.observationText}
                onChange={(e) =>
                  setEditingEquipment({
                    ...editingEquipment,
                    observationText: e.target.value,
                  })
                }
              />
            </div>
            <div className="modal-actions">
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
            <h3>Nouvelle Demande d'Achat (DA)</h3>
            <div className="field">
              <label>N° DA</label>
              <input
                type="text"
                value={editingOrder.daNumber}
                onChange={(e) =>
                  setEditingOrder({ ...editingOrder, daNumber: e.target.value })
                }
                required
              />
            </div>
            <div className="field">
              <label>N° LC (optionnel)</label>
              <input
                type="text"
                value={editingOrder.lcNumber}
                onChange={(e) =>
                  setEditingOrder({ ...editingOrder, lcNumber: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label>Désignation</label>
              <input
                type="text"
                value={editingOrder.designation}
                onChange={(e) =>
                  setEditingOrder({ ...editingOrder, designation: e.target.value })
                }
                required
              />
            </div>
            <div className="field">
              <label>Équipement concerné</label>
              <input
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
              <label>Statut</label>
              <select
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
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditingOrder(null)}
              >
                Annuler
              </button>
              <button type="submit" className="btn btn-primary">
                Ajouter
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
            <h3>Signaler un défaut</h3>
            <div className="field">
              <label>Équipement</label>
              <input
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
              <label>Description</label>
              <textarea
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
              <label>Statut</label>
              <select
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
    </div>
  );
};
