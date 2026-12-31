import React from 'react';
import {
  ArrowDownUp,
  Link2,
  Link2Off,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  computeFleetQty,
  computeSurplusQty,
  EquipmentSparePartStatusFilter,
} from '../../domain/equipmentSpareParts';
import { BaseQtyType } from '../../types/nocibe';
import { EquipmentSortKey, filterInputStyle } from './types';
import { EquipmentSparePartsState } from './useEquipmentSparePartsState';
import { EquipmentSparePartsActions } from './useEquipmentSparePartsActions';
import { EquipmentSparePartsPagination } from './EquipmentSparePartsPagination';

interface Props {
  state: EquipmentSparePartsState;
  actions: EquipmentSparePartsActions;
}

export const EquipmentSparePartsTable: React.FC<Props> = ({ state, actions }) => {
  const {
    unitsMode,
    filters, setFilters,
    sortKey, sortAsc,
    setPage,
    setLinkingPart,
    setModalSearch,
    profile,
    familyParts,
    storeMap,
    sections,
    sortedParts,
    totalPages,
    currentPage,
    pagedParts,
    handleSort,
    updateFilter,
  } = state;
  const { handleDeletePart } = actions;

  return (
    <div className="card mb-0">
        {familyParts.length === 0 ? (
          <div className="gtg-empty">
            Aucune pièce importée pour <strong>{profile.label}</strong>. Clique sur{' '}
            <strong>Modèle import</strong> pour télécharger le modèle puis{' '}
            <strong>Importer JSON</strong> pour charger la nomenclature.
          </div>
        ) : (
          <div className="gtg-table-wrap">
            <table className="gtg-table">
              <thead>
                <tr className="gtg-head-row">
                  {(
                    [
                      ['manufacturerRef', 'Réf. Constructeur'],
                      ['sectionNo', 'Section'],
                      ['designation', 'Désignation'],
                      ['baseQtyType', 'Base'],
                      ['qtyInstalled', 'Qté installée'],
                      ['fleetQty', `Parc (${profile.fleetUnits} u.)`],
                      ['code_article', 'Code Article Magasin'],
                      ['qte_totale', 'Stock Total'],
                      ['en_da_cmd', 'En DA / Cmd'],
                      ['toOrder', 'À commander'],
                      ['surplus', 'Surplus'],
                    ] as [EquipmentSortKey, string][]
                  ).map(([key, label]) => (
                    <th
                      key={key}
                      onClick={() => handleSort(key)}
                      className="gtg-th-sort"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {label}
                        <ArrowDownUp size={12} style={{ opacity: sortKey === key ? 1 : 0.35 }} />
                      </span>
                    </th>
                  ))}
                  <th className="gtg-th">Statut</th>
                  <th className="gtg-th gtg-th-right">Actions</th>
                </tr>
                <tr className="gtg-filter-row">
                  <th className="gtg-th-filter">
                    <input
                      type="text"
                      value={filters.manufacturerRef}
                      onChange={(e) => updateFilter('manufacturerRef', e.target.value)}
                      placeholder="Ex: L51000"
                      style={filterInputStyle}
                    />
                  </th>
                  <th className="gtg-th-filter">
                    <select
                      value={filters.sectionNo}
                      onChange={(e) => updateFilter('sectionNo', e.target.value)}
                      style={filterInputStyle}
                    >
                      <option value="">Toutes ({sections.length})</option>
                      {sections.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}
                        </option>
                      ))}
                    </select>
                  </th>
                  <th className="gtg-th-filter">
                    <input
                      type="text"
                      value={filters.designation}
                      onChange={(e) => updateFilter('designation', e.target.value)}
                      placeholder="Filtrer texte..."
                      style={{ ...filterInputStyle, minWidth: 150 }}
                    />
                  </th>
                  <th className="gtg-th-filter">
                    <select
                      value={filters.baseQtyType}
                      onChange={(e) =>
                        updateFilter('baseQtyType', e.target.value as '' | BaseQtyType)
                      }
                      style={filterInputStyle}
                    >
                      <option value="">Toutes</option>
                      <option value="Cyl">Cyl</option>
                      <option value="Eng">Eng</option>
                    </select>
                  </th>
                  <th className="gtg-th-filter">
                    <input
                      type="text"
                      value={filters.qtyInstalled}
                      onChange={(e) => updateFilter('qtyInstalled', e.target.value)}
                      placeholder=">0, =0, 5-50"
                      title="Filtre numérique intelligent : =0, >0, >=10, <5, ou intervalle 10-50"
                      style={{ ...filterInputStyle, textAlign: 'right', minWidth: 70 }}
                    />
                  </th>
                  <th className="gtg-th-filter">
                    <input
                      type="text"
                      value={filters.fleetQty}
                      onChange={(e) => updateFilter('fleetQty', e.target.value)}
                      placeholder=">0, =0, 5-50"
                      title="Filtre numérique intelligent : =0, >0, >=10, <5, ou intervalle 10-50"
                      style={{ ...filterInputStyle, textAlign: 'right', minWidth: 70 }}
                    />
                  </th>
                  <th className="gtg-th-filter">
                    <input
                      type="text"
                      value={filters.code_article}
                      onChange={(e) => updateFilter('code_article', e.target.value)}
                      placeholder="Ex: 00001"
                      style={filterInputStyle}
                    />
                  </th>
                  <th className="gtg-th-filter">
                    <input
                      type="text"
                      value={filters.qte_totale}
                      onChange={(e) => updateFilter('qte_totale', e.target.value)}
                      placeholder=">0, =0, 5-50"
                      title="Filtre numérique intelligent : =0, >0, >=10, <5, ou intervalle 10-50"
                      style={{ ...filterInputStyle, textAlign: 'right', minWidth: 70 }}
                    />
                  </th>
                  <th className="gtg-th-filter">
                    <input
                      type="text"
                      value={filters.en_da_cmd}
                      onChange={(e) => updateFilter('en_da_cmd', e.target.value)}
                      placeholder=">0, =0, 5-50"
                      title="Filtre numérique intelligent : =0, >0, >=10, <5, ou intervalle 10-50"
                      style={{ ...filterInputStyle, textAlign: 'right', minWidth: 70 }}
                    />
                  </th>
                  <th className="gtg-th-filter">
                    <input
                      type="text"
                      value={filters.toOrder}
                      onChange={(e) => updateFilter('toOrder', e.target.value)}
                      placeholder=">0, =0, 5-50"
                      title="Filtre numérique intelligent : =0, >0, >=10, <5, ou intervalle 10-50"
                      style={{ ...filterInputStyle, textAlign: 'right', minWidth: 70 }}
                    />
                  </th>
                  <th className="gtg-th-filter">
                    <input
                      type="text"
                      value={filters.surplus}
                      onChange={(e) => updateFilter('surplus', e.target.value)}
                      placeholder=">0, =0, 5-50"
                      title="Filtre numérique intelligent : =0, >0, >=10, <5, ou intervalle 10-50"
                      style={{ ...filterInputStyle, textAlign: 'right', minWidth: 70 }}
                    />
                  </th>
                  <th className="gtg-th-filter">
                    <select
                      value={filters.status}
                      onChange={(e) =>
                        updateFilter(
                          'status',
                          e.target.value as EquipmentSparePartStatusFilter
                        )
                      }
                      style={filterInputStyle}
                    >
                      <option value="ALL">Tous</option>
                      <option value="CRITICAL">Pièces critiques</option>
                      <option value="LINKED">Liés au magasin</option>
                      <option value="UNMATCHED">Sans code article</option>
                      <option value="RUPTURE">Rupture / Sous-couverture</option>
                      <option value="EN_COMMANDE">En DA / En commande</option>
                    </select>
                  </th>
                  <th className="gtg-th-filter" />
                </tr>
              </thead>
              <tbody>
                {pagedParts.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="gtg-empty">
                      Aucune pièce ne correspond aux filtres actifs.
                    </td>
                  </tr>
                ) : (
                  pagedParts.map((part) => {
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
                    ? Math.max(0, needed - storePart.qte_totale - storePart.en_commande)
                    : needed;
                  const surplus = computeSurplusQty(
                    part,
                    storePart,
                    profile.cylinders,
                    profile.fleetUnits
                  );

                  let statusBadge = (
                    <span className="gtg-badge gtg-badge-neutral">
                      Non référencé
                    </span>
                  );
                  if (storePart) {
                    if (storePart.qte_totale >= needed) {
                      statusBadge = (
                        <span className="gtg-badge gtg-badge-success">
                          Couvert
                        </span>
                      );
                    } else if (storePart.qte_totale <= 0) {
                      statusBadge = (
                        <span className="gtg-badge gtg-badge-danger">
                          Rupture (0)
                        </span>
                      );
                    } else {
                      statusBadge = (
                        <span className="gtg-badge gtg-badge-warning">
                          Partiel ({storePart.qte_totale}/{needed})
                        </span>
                      );
                    }
                  }

                  return (
                    <tr key={part.id}>
                      <td className="gtg-mono gtg-nowrap">
                        {part.manufacturerRef}
                      </td>
                      <td>
                        <div className="gtg-bold">
                          {part.sectionNo || '—'}
                        </div>
                        <div className="gtg-subtext gtg-truncate">
                          {part.subsystem}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span>{part.designation}</span>
                          {part.isCritical && (
                            <span
                              className={`gtg-badge ${
                                storePart && storePart.qte_totale < qtyInstalled
                                  ? 'gtg-badge-danger'
                                  : 'gtg-badge-warning'
                              }`}
                            >
                              Critique
                            </span>
                          )}
                        </div>
                        {part.notes && (
                          <div className="gtg-subtext">
                            {part.notes}
                          </div>
                        )}
                      </td>
                      <td className="gtg-nowrap">
                        <span className="gtg-base-chip">
                          {part.baseQtyType} × {part.baseQty}
                        </span>
                      </td>
                      <td className="gtg-bold">
                        {qtyInstalled}
                      </td>
                      <td className="gtg-bold">
                        {needed}
                      </td>
                      <td className="gtg-nowrap">
                        {part.code_article ? (
                          <div className="gtg-link-wrap">
                            <span className="gtg-link-code">
                              {part.code_article}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setModalSearch('');
                                setLinkingPart(part);
                              }}
                              className="gtg-btn-mini"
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
                            className="gtg-btn-link"
                          >
                            <Link2 size={12} />
                            Lier
                          </button>
                        )}
                      </td>
                      <td className="gtg-bold">
                        {storePart ? storePart.qte_totale : '—'}
                      </td>
                      <td className="gtg-nowrap gtg-subtext">
                        {storePart
                          ? `${storePart.en_da} DA / ${storePart.en_commande} Cmd`
                          : '—'}
                      </td>
                      <td
                        className="gtg-bold gtg-nowrap"
                        style={{ color: toOrder > 0 ? 'var(--red)' : 'var(--green)' }}
                      >
                        {toOrder}
                      </td>
                      <td className="gtg-nowrap">
                        {surplus > 0 ? (
                          <span className="gtg-badge gtg-badge-cyan">
                            +{surplus}
                          </span>
                        ) : (
                          <span className="gtg-subtext">—</span>
                        )}
                      </td>
                      <td className="gtg-nowrap">
                        {statusBadge}
                      </td>
                      <td className="gtg-th-right gtg-nowrap">
                        <button
                          type="button"
                          onClick={() => handleDeletePart(part.id)}
                          className="gtg-btn-icon-danger"
                          title="Supprimer cette ligne"
                          aria-label={`Supprimer ${part.manufacturerRef}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        <EquipmentSparePartsPagination
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setPage}
        />
    </div>
  );
};
