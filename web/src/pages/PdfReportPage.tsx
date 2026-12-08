import React, { useEffect, useRef, useState } from 'react';
import { Download, FileText, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import {
  exportStoreJson,
  importStoreJson,
  parseAndValidateImportJson,
} from '../data/storage';
import { NocibeStoreData, PdfExportOptions, PlantProfile } from '../types/nocibe';

interface Props {
  data: NocibeStoreData;
  onUpdateProfile: (profile: PlantProfile) => void;
  onImportData: (imported: NocibeStoreData) => void;
  onResetData: () => void;
}

interface SignatoryRow {
  role: string;
  name: string;
}

function parseSignatories(signatories: string[]): SignatoryRow[] {
  return signatories.map((entry) => {
    const idx = entry.indexOf('|');
    if (idx === -1) return { role: entry.trim(), name: '' };
    return {
      role: entry.slice(0, idx).trim(),
      name: entry.slice(idx + 1).trim(),
    };
  });
}

function serializeSignatories(rows: SignatoryRow[]): string[] {
  return rows
    .map((r) => `${r.role.trim()}|${r.name.trim()}`)
    .filter((s) => s !== '|');
}

export const PdfReportPage: React.FC<Props> = ({
  data,
  onUpdateProfile,
  onImportData,
  onResetData,
}) => {
  const currentYear = new Date().getFullYear();
  const fileRef = useRef<HTMLInputElement>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    rawText: string;
    fileName: string;
    parsed: NocibeStoreData;
  } | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [options, setOptions] = useState<PdfExportOptions>({
    includeHoursSynthesis: true,
    includeEquipmentStatus: true,
    includePredictivePlanning: true,
    includePurchaseOrders: true,
    includeDefectsList: true,
    reportDate: data.profile.lastReadingDate,
    startYear: data.profile.planningStartYear || currentYear,
    endYear: data.profile.planningEndYear || currentYear + 1,
  });

  useEffect(() => {
    if (!pendingImport && !confirmResetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingImport(null);
        setConfirmResetOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingImport, confirmResetOpen]);

  const [signatoryRows, setSignatoryRows] = useState<SignatoryRow[]>(() =>
    parseSignatories(data.profile.signatories)
  );
  const [signatoryPipeError, setSignatoryPipeError] = useState<string | null>(null);
  const lastSerializedRef = useRef<string>(
    JSON.stringify(data.profile.signatories)
  );

  useEffect(() => {
    const incoming = JSON.stringify(data.profile.signatories);
    if (incoming !== lastSerializedRef.current) {
      lastSerializedRef.current = incoming;
      setSignatoryRows(parseSignatories(data.profile.signatories));
    }
  }, [data.profile.signatories]);

  const commitSignatories = (nextRows: SignatoryRow[]) => {
    const serialized = serializeSignatories(nextRows);
    lastSerializedRef.current = JSON.stringify(serialized);
    setSignatoryRows(nextRows);
    onUpdateProfile({
      ...data.profile,
      signatories: serialized,
    });
  };

  const updateSignatory = (index: number, patch: Partial<SignatoryRow>) => {
    const hasPipe =
      (patch.role !== undefined && patch.role.includes('|')) ||
      (patch.name !== undefined && patch.name.includes('|'));
    if (hasPipe) {
      setSignatoryPipeError(
        'Le caractère « | » n’est pas autorisé dans les champs Rôle ou Nom.'
      );
      return;
    }
    setSignatoryPipeError(null);
    const next = signatoryRows.map((row, i) =>
      i === index ? { ...row, ...patch } : row
    );
    commitSignatories(next);
  };

  const addSignatory = () => {
    setSignatoryPipeError(null);
    setSignatoryRows((prev) => [...prev, { role: '', name: '' }]);
  };

  const removeSignatory = (index: number) => {
    setSignatoryPipeError(null);
    const next = signatoryRows.filter((_, i) => i !== index);
    commitSignatories(next);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    const reader = new FileReader();
    reader.onload = () => {
      const rawText = String(reader.result ?? '');
      const result = parseAndValidateImportJson(rawText);
      if (!result.ok) {
        setFeedback({
          type: 'error',
          message: `Import refusé : ${result.error}`,
        });
        return;
      }
      setPendingImport({
        rawText,
        fileName: file.name,
        parsed: result.data,
      });
    };
    reader.onerror = () => {
      setFeedback({
        type: 'error',
        message: 'Impossible de lire le fichier sélectionné.',
      });
    };
    reader.readAsText(file);
  };

  const confirmImportJson = () => {
    if (!pendingImport) return;
    const saved = importStoreJson(pendingImport.rawText);
    if (!saved.ok) {
      setFeedback({
        type: 'error',
        message: `Import refusé : ${saved.error}`,
      });
      setPendingImport(null);
      return;
    }
    onImportData(saved.data);
    setPendingImport(null);
    setFeedback({
      type: 'success',
      message: `Sauvegarde « ${pendingImport.fileName} » importée avec succès (${saved.data.equipments.length} équipements).`,
    });
  };

  const handleGeneratePdf = async () => {
    setIsExportingPdf(true);
    setFeedback(null);
    try {
      const { generateNocibePdf } = await import('../domain/pdfGenerator');
      generateNocibePdf(data, {
        ...options,
        startYear: data.profile.planningStartYear || currentYear,
        endYear: data.profile.planningEndYear || currentYear + 1,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: `Erreur lors de la génération PDF : ${(err as Error).message}`,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Rapport PDF & Sauvegarde</h2>
          <p>Export officiel NOCIBE côté navigateur et gestion des sauvegardes JSON</p>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="info-banner"
          style={{
            marginBottom: 14,
            borderLeft: `4px solid ${
              feedback.type === 'error' ? 'var(--red)' : 'var(--green)'
            }`,
            background:
              feedback.type === 'error' ? 'var(--red-soft)' : 'var(--green-soft)',
          }}
        >
          {feedback.message}
        </div>
      )}

      <div className="card">
        <h3>Configuration du Rapport PDF</h3>
        <div className="field">
          <label htmlFor="pdf-plant-name">Nom de la centrale</label>
          <input
            id="pdf-plant-name"
            type="text"
            value={data.profile.plantName}
            onChange={(e) =>
              onUpdateProfile({ ...data.profile, plantName: e.target.value })
            }
          />
        </div>
        <div className="field">
          <label htmlFor="pdf-report-date">Date du rapport</label>
          <input
            id="pdf-report-date"
            type="text"
            value={options.reportDate}
            onChange={(e) =>
              setOptions({ ...options, reportDate: e.target.value })
            }
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="field">
            <label htmlFor="pdf-start-year">Année début planning</label>
            <input
              id="pdf-start-year"
              type="number"
              value={data.profile.planningStartYear}
              onChange={(e) =>
                onUpdateProfile({
                  ...data.profile,
                  planningStartYear: Number(e.target.value) || currentYear,
                })
              }
            />
          </div>
          <div className="field">
            <label htmlFor="pdf-end-year">Année fin planning</label>
            <input
              id="pdf-end-year"
              type="number"
              value={data.profile.planningEndYear}
              onChange={(e) =>
                onUpdateProfile({
                  ...data.profile,
                  planningEndYear: Number(e.target.value) || currentYear + 1,
                })
              }
            />
          </div>
        </div>

        <div className="field">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6,
            }}
          >
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)' }}>
              Signataires
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={addSignatory}
            >
              <Plus size={13} /> Ajouter un signataire
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {signatoryRows.map((row, idx) => (
              <div
                key={`sig_${idx}`}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr auto',
                  gap: 8,
                  alignItems: 'center',
                }}
              >
                <input
                  type="text"
                  aria-label={`Rôle signataire ${idx + 1}`}
                  placeholder="Rôle (ex: Chef Centrale)"
                  value={row.role}
                  onChange={(e) => updateSignatory(idx, { role: e.target.value })}
                />
                <input
                  type="text"
                  aria-label={`Nom signataire ${idx + 1}`}
                  placeholder="Nom"
                  value={row.name}
                  onChange={(e) => updateSignatory(idx, { name: e.target.value })}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => removeSignatory(idx)}
                  aria-label={`Supprimer signataire ${idx + 1}`}
                  title="Supprimer ce signataire"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {signatoryPipeError && (
              <div className="tier-validation-warn" role="alert">
                {signatoryPipeError}
              </div>
            )}
          </div>
        </div>

        <div className="field">
          <label htmlFor="pdf-diffusion-list">
            Liste de diffusion (séparée par des virgules)
          </label>
          <input
            id="pdf-diffusion-list"
            type="text"
            value={data.profile.diffusionList.join(', ')}
            onChange={(e) =>
              onUpdateProfile({
                ...data.profile,
                diffusionList: e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </div>

        <div style={{ display: 'grid', gap: 10, margin: '14px 0 18px', fontSize: 13.5 }}>
          <label>
            <input
              type="checkbox"
              checked={options.includeHoursSynthesis}
              onChange={(e) =>
                setOptions({ ...options, includeHoursSynthesis: e.target.checked })
              }
            />{' '}
            1. Synthèse des heures de marche
          </label>
          <label>
            <input
              type="checkbox"
              checked={options.includeEquipmentStatus}
              onChange={(e) =>
                setOptions({ ...options, includeEquipmentStatus: e.target.checked })
              }
            />{' '}
            2. État détaillé des équipements
          </label>
          <label>
            <input
              type="checkbox"
              checked={options.includePredictivePlanning}
              onChange={(e) =>
                setOptions({
                  ...options,
                  includePredictivePlanning: e.target.checked,
                })
              }
            />{' '}
            3. Planning prévisionnel Gantt
          </label>
          <label>
            <input
              type="checkbox"
              checked={options.includePurchaseOrders}
              onChange={(e) =>
                setOptions({ ...options, includePurchaseOrders: e.target.checked })
              }
            />{' '}
            4. Suivi des Demandes d&apos;Achat (DA / LC)
          </label>
          <label>
            <input
              type="checkbox"
              checked={options.includeDefectsList}
              onChange={(e) =>
                setOptions({ ...options, includeDefectsList: e.target.checked })
              }
            />{' '}
            5. Liste des défauts & anomalies
          </label>
        </div>

        <button
          className="btn btn-primary"
          disabled={isExportingPdf}
          onClick={handleGeneratePdf}
        >
          <FileText size={16} />{' '}
          {isExportingPdf ? 'Génération du PDF...' : 'Télécharger le Rapport PDF'}
        </button>
      </div>

      <div className="card">
        <h3>Sauvegarde & Transfert des données</h3>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>
          Les données sont enregistrées automatiquement dans votre navigateur. Exportez un fichier JSON pour les transférer vers un autre appareil.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button className="btn btn-ghost" onClick={() => exportStoreJson(data)}>
            <Download size={16} /> Exporter JSON
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={16} /> Importer JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={handleImport}
          />
          <button
            className="btn btn-danger"
            onClick={() => setConfirmResetOpen(true)}
          >
            <RotateCcw size={16} /> Réinitialiser
          </button>
        </div>
      </div>

      {pendingImport && (
        <div
          className="modal-backdrop"
          onClick={() => setPendingImport(null)}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Confirmer l'import JSON"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginBottom: 8 }}>Confirmer l&apos;import de sauvegarde</h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
              Cette opération va remplacer les données actuelles par le contenu validé de{' '}
              <strong>{pendingImport.fileName}</strong> :
            </p>
            <div className="gtg-import-meta">
              <p>
                Centrale : <strong>{pendingImport.parsed.profile.plantName}</strong>
              </p>
              <p>
                Dernier relevé :{' '}
                <strong>{pendingImport.parsed.profile.lastReadingDate}</strong>
              </p>
              <p>
                Équipements : <strong>{pendingImport.parsed.equipments.length}</strong> •
                Relevés : <strong>{pendingImport.parsed.hourReadings.length}</strong>
              </p>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setPendingImport(null)}
              >
                Annuler
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={confirmImportJson}
              >
                Remplacer les données
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmResetOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setConfirmResetOpen(false)}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Confirmer la réinitialisation"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginBottom: 8 }}>Réinitialiser les données</h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
              Voulez-vous vraiment réinitialiser l&apos;application aux données initiales NOCIBE ? Cette action remplacera l&apos;état local actuel.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setConfirmResetOpen(false)}
              >
                Annuler
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setConfirmResetOpen(false);
                  onResetData();
                  setFeedback({
                    type: 'success',
                    message: 'Données réinitialisées aux valeurs initiales NOCIBE.',
                  });
                }}
              >
                Confirmer la réinitialisation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
