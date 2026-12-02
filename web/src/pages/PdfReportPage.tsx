import React, { useRef, useState } from 'react';
import { Download, FileText, RotateCcw, Upload } from 'lucide-react';
import { generateNocibePdf } from '../domain/pdfGenerator';
import { exportStoreJson } from '../data/storage';
import { NocibeStoreData, PdfExportOptions, PlantProfile } from '../types/nocibe';

interface Props {
  data: NocibeStoreData;
  onUpdateProfile: (profile: PlantProfile) => void;
  onImportData: (imported: NocibeStoreData) => void;
  onResetData: () => void;
}

export const PdfReportPage: React.FC<Props> = ({
  data,
  onUpdateProfile,
  onImportData,
  onResetData,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [options, setOptions] = useState<PdfExportOptions>({
    includeHoursSynthesis: true,
    includeEquipmentStatus: true,
    includePredictivePlanning: true,
    includePurchaseOrders: true,
    includeDefectsList: true,
    reportDate: data.profile.lastReadingDate,
    startYear: data.profile.planningStartYear,
    endYear: data.profile.planningEndYear,
  });

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as NocibeStoreData;
        if (parsed && parsed.profile && Array.isArray(parsed.equipments)) {
          onImportData(parsed);
        }
      } catch {
        alert('Fichier JSON invalide.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Rapport PDF & Sauvegarde</h2>
          <p>Export officiel NOCIBE côté navigateur et gestion des sauvegardes JSON</p>
        </div>
      </div>

      <div className="card">
        <h3>Configuration du Rapport PDF</h3>
        <div className="field">
          <label>Nom de la centrale</label>
          <input
            type="text"
            value={data.profile.plantName}
            onChange={(e) =>
              onUpdateProfile({ ...data.profile, plantName: e.target.value })
            }
          />
        </div>
        <div className="field">
          <label>Date du rapport</label>
          <input
            type="text"
            value={options.reportDate}
            onChange={(e) =>
              setOptions({ ...options, reportDate: e.target.value })
            }
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="field">
            <label>Année début planning</label>
            <input
              type="number"
              value={data.profile.planningStartYear}
              onChange={(e) =>
                onUpdateProfile({
                  ...data.profile,
                  planningStartYear: Number(e.target.value) || 2026,
                })
              }
            />
          </div>
          <div className="field">
            <label>Année fin planning</label>
            <input
              type="number"
              value={data.profile.planningEndYear}
              onChange={(e) =>
                onUpdateProfile({
                  ...data.profile,
                  planningEndYear: Number(e.target.value) || 2027,
                })
              }
            />
          </div>
        </div>
        <div className="field">
          <label>Signataires (un par ligne : Rôle|Nom)</label>
          <textarea
            rows={4}
            value={data.profile.signatories.join('\n')}
            onChange={(e) =>
              onUpdateProfile({
                ...data.profile,
                signatories: e.target.value
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </div>
        <div className="field">
          <label>Liste de diffusion (séparée par des virgules)</label>
          <input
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
            4. Suivi des Demandes d'Achat (DA / LC)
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
          onClick={() => generateNocibePdf(data, options)}
        >
          <FileText size={16} /> Télécharger le Rapport PDF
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
            onClick={() => {
              if (window.confirm('Réinitialiser aux données initiales NOCIBE ?')) {
                onResetData();
              }
            }}
          >
            <RotateCcw size={16} /> Réinitialiser
          </button>
        </div>
      </div>
    </div>
  );
};
