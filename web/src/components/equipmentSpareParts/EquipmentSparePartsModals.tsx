import React from 'react';
import { Link2Off, Search } from 'lucide-react';
import { BaseQtyType } from '../../types/nocibe';
import { EquipmentSparePartsState } from './useEquipmentSparePartsState';
import { EquipmentSparePartsActions } from './useEquipmentSparePartsActions';

interface Props {
  state: EquipmentSparePartsState;
  actions: EquipmentSparePartsActions;
}

export const EquipmentSparePartsModals: React.FC<Props> = ({ state, actions }) => {
  const {
    pendingImport, setPendingImport,
    importMode, setImportMode,
    linkingPart, setLinkingPart,
    modalSearch, setModalSearch,
    editingPart, setEditingPart,
    isNewPart,
    profile,
    modalStoreCandidates,
  } = state;
  const {
    confirmImport,
    handleAssignStoreCode,
    saveEditingPart,
  } = actions;

  return (
    <>
      {/* Modale Aperçu Import Excel */}
      {pendingImport && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-header" style={{ padding: '0 0 12px', marginBottom: 12 }}>
              <h3>Aperçu de l&apos;import Nomenclature ({profile.label})</h3>
              <button
                type="button"
                className="btn btn-ghost modal-close-btn"
                onClick={() => setPendingImport(null)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="gtg-import-meta">
              <p>
                Fichier : <strong>{pendingImport.fileName}</strong>
              </p>
              <p>
                Feuille détectée : <strong>{pendingImport.sheetName}</strong>
              </p>
            </div>
            <div className="gtg-import-stats">
              <div className="gtg-import-stat-card">
                <div className="gtg-subtext">Total lignes</div>
                <div className="gtg-import-stat-val">{pendingImport.stats.total}</div>
              </div>
              <div className="gtg-import-stat-card success">
                <div>Liées auto au magasin</div>
                <div className="gtg-import-stat-val">
                  {pendingImport.stats.matchedByCode +
                    pendingImport.stats.matchedByDesc}
                </div>
              </div>
              <div className="gtg-import-stat-card warning">
                <div>Sans référence magasin (code article laissé vide)</div>
                <div className="gtg-import-stat-val">
                  {pendingImport.stats.unmatched}
                </div>
              </div>
            </div>

            <div className="gtg-import-modes">
              <label>
                <input
                  type="radio"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                />
                <span>Fusionner (préserver les liens manuels)</span>
              </label>
              <label>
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
            <h3 className="mb-6">Lier au catalogue magasin</h3>
            <p className="gtg-subtext" style={{ marginBottom: 10 }}>
              Pièce : <strong>{linkingPart.manufacturerRef}</strong> —{' '}
              {linkingPart.designation}
            </p>
            <div className="field mb-0">
              <input
                type="text"
                value={modalSearch}
                onChange={(e) => setModalSearch(e.target.value)}
                placeholder="Rechercher par code article ou désignation magasin..."
                aria-label="Rechercher dans le catalogue magasin"
              />
            </div>
            <div className="gtg-candidate-list">
              {modalStoreCandidates.length === 0 ? (
                <div className="empty-state-compact">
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
                    className="gtg-candidate-btn"
                  >
                    <div>
                      <div className="gtg-mono">{s.code_article}</div>
                      <div className="gtg-subtext">{s.description}</div>
                    </div>
                    <span className="gtg-badge gtg-badge-neutral">
                      Total: {s.qte_totale}
                    </span>
                  </button>
                ))
              )}
            </div>
            <div className="gtg-modal-footer-split">
              <button
                type="button"
                onClick={() => handleAssignStoreCode(linkingPart.id, '')}
                className="btn btn-ghost btn-sm"
              >
                <Link2Off size={14} />
                Laisser vide (délier)
              </button>
              <button
                type="button"
                onClick={() => setLinkingPart(null)}
                className="btn btn-ghost btn-sm"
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
                className="btn btn-ghost modal-close-btn"
                onClick={() => setEditingPart(null)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="modal-grid-2">
                <div className="field">
                  <label htmlFor="gtg-edit-section">Section No.</label>
                  <input
                    id="gtg-edit-section"
                    type="text"
                    value={editingPart.sectionNo}
                    onChange={(e) =>
                      setEditingPart({ ...editingPart, sectionNo: e.target.value })
                    }
                    placeholder="L51000"
                  />
                </div>
                <div className="field">
                  <label htmlFor="gtg-edit-item">Item No.</label>
                  <input
                    id="gtg-edit-item"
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
                <label htmlFor="gtg-edit-designation">Désignation *</label>
                <input
                  id="gtg-edit-designation"
                  type="text"
                  required
                  value={editingPart.designation}
                  onChange={(e) =>
                    setEditingPart({ ...editingPart, designation: e.target.value })
                  }
                />
              </div>
              <div className="modal-grid-2">
                <div className="field">
                  <label htmlFor="gtg-edit-base-type">Base Qté</label>
                  <select
                    id="gtg-edit-base-type"
                    value={editingPart.baseQtyType}
                    onChange={(e) =>
                      setEditingPart({
                        ...editingPart,
                        baseQtyType: e.target.value as BaseQtyType,
                      })
                    }
                  >
                    <option value="Eng">Eng (Moteur)</option>
                    <option value="Cyl">Cyl (Par cylindre)</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="gtg-edit-base-qty">Qté de base</label>
                  <input
                    id="gtg-edit-base-qty"
                    type="number"
                    min={1}
                    value={editingPart.baseQty}
                    onChange={(e) =>
                      setEditingPart({
                        ...editingPart,
                        baseQty: Number(e.target.value) || 1,
                      })
                    }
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
    </>
  );
};
