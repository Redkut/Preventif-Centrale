import React, { useMemo, useState } from 'react';
import { Activity, CalendarClock, Eye, Gauge, Plus, Search } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { WeeklyReadingModal } from '../components/WeeklyReadingModal';
import {
  buildEquipmentHistorySeries,
  computeSuggestedMonthlyAvgHours,
} from '../domain/equipmentRelations';
import { formatHours } from '../domain/scheduleEngine';
import { Equipment, HourReading, NocibeStoreData } from '../types/nocibe';

interface Props {
  data: NocibeStoreData;
  onSubmitWeeklyReading: (
    readingDate: string,
    note: string,
    updatedEquipments: Equipment[]
  ) => void;
  onBatchUpdateEquipments?: (updatedEquipments: Equipment[]) => void;
}

export const HistoryPage: React.FC<Props> = ({
  data,
  onSubmitWeeklyReading,
  onBatchUpdateEquipments,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [detailReading, setDetailReading] = useState<HourReading | null>(null);
  const [detailSearch, setDetailSearch] = useState('');
  const [recalcOpen, setRecalcOpen] = useState(false);
  const [selectedForRecalc, setSelectedForRecalc] = useState<Record<string, boolean>>({});

  const meteredEquipments = useMemo(
    () => data.equipments.filter((e) => e.hasHourCounter),
    [data.equipments]
  );

  const [chartEqId, setChartEqId] = useState<string>(
    () => meteredEquipments.find((e) => e.category === 'GTG')?.id ?? meteredEquipments[0]?.id ?? ''
  );

  const selectedChartEq = useMemo(
    () => meteredEquipments.find((e) => e.id === chartEqId) ?? meteredEquipments[0],
    [meteredEquipments, chartEqId]
  );

  const historySeries = useMemo(() => {
    if (!selectedChartEq) return [];
    return buildEquipmentHistorySeries(selectedChartEq, data.hourReadings).map((pt) => ({
      date: pt.readingDate,
      Compteur: Math.round(pt.currentHours * 100) / 100,
      Delta: Math.round(pt.deltaHours * 100) / 100,
    }));
  }, [selectedChartEq, data.hourReadings]);

  const suggestions = useMemo(
    () => computeSuggestedMonthlyAvgHours(data.equipments, data.hourReadings),
    [data.equipments, data.hourReadings]
  );

  const openRecalcModal = () => {
    const initial: Record<string, boolean> = {};
    for (const s of suggestions) {
      if (s.sampleCount >= 2 && s.daysSpan >= 1 && s.suggestedMonthlyAvg !== s.currentMonthlyAvg) {
        initial[s.equipmentId] = true;
      }
    }
    setSelectedForRecalc(initial);
    setRecalcOpen(true);
  };

  const applyRecalculatedAverages = () => {
    if (!onBatchUpdateEquipments) return;
    const byId = new Map(suggestions.map((s) => [s.equipmentId, s.suggestedMonthlyAvg]));
    const updated = data.equipments.map((eq) => {
      if (!selectedForRecalc[eq.id]) return eq;
      const nextAvg = byId.get(eq.id);
      if (nextAvg === undefined) return eq;
      return { ...eq, monthlyAvgHours: nextAvg };
    });
    onBatchUpdateEquipments(updated);
    setRecalcOpen(false);
  };

  const filteredDetailEntries = useMemo(() => {
    if (!detailReading?.entries) return [];
    const q = detailSearch.trim().toLowerCase();
    if (!q) return detailReading.entries;
    return detailReading.entries.filter(
      (en) =>
        en.code.toLowerCase().includes(q) ||
        en.name.toLowerCase().includes(q)
    );
  }, [detailReading, detailSearch]);

  const anySelectedForRecalc = Object.values(selectedForRecalc).some(Boolean);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Historique des relevés hebdomadaires</h2>
          <p>
            Journal des relevés horaires, courbes par équipement et calcul de cadence ({data.hourReadings.length} entrée{data.hourReadings.length > 1 ? 's' : ''})
          </p>
        </div>
        <div className="row-center-wrap-8">
          {onBatchUpdateEquipments && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={openRecalcModal}
            >
              <Gauge size={16} /> Recalculer cadences (h/mois)
            </button>
          )}
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => setShowModal(true)}
          >
            <Plus size={16} /> Nouveau relevé hebdomadaire
          </button>
        </div>
      </div>

      {/* Courbe d'évolution horaire par équipement */}
      <div className="card">
        <div className="row-between-mb-14">
          <div className="row-center-wrap-8">
            <Activity size={18} color="var(--primary)" />
            <h3 style={{ margin: 0 }}>
              Courbe d&apos;évolution horaire {selectedChartEq ? `— ${selectedChartEq.code}` : ''}
            </h3>
          </div>
          {meteredEquipments.length > 0 && (
            <select
              aria-label="Choisir un équipement pour la courbe d'évolution"
              className="input-compact"
              value={selectedChartEq?.id ?? ''}
              onChange={(e) => setChartEqId(e.target.value)}
            >
              {meteredEquipments.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.code} — {eq.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {historySeries.length === 0 ? (
          <p className="text-muted-13-mb" style={{ marginBottom: 0 }}>
            Aucun relevé détaillé enregistré pour cet équipement. Effectuez un relevé hebdomadaire pour alimenter la courbe.
          </p>
        ) : (
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <LineChart data={historySeries} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  domain={['auto', 'auto']}
                  tickFormatter={(v: number) => `${v.toLocaleString('fr-FR')} h`}
                />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="Compteur"
                  name="Cumul compteur (h)"
                  stroke="#0284c7"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date du relevé</th>
                <th>Compteurs</th>
                <th>Total GTG</th>
                <th>Total SDMO</th>
                <th>Note / Observation</th>
                <th>Enregistré le</th>
                <th style={{ textAlign: 'right' }}>Détail</th>
              </tr>
            </thead>
            <tbody>
              {data.hourReadings.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    Aucun relevé enregistré pour le moment.
                  </td>
                </tr>
              ) : (
                data.hourReadings.map((r) => {
                  const hasEntries = Boolean(r.entries && r.entries.length > 0);
                  const openDetail = () => {
                    if (!hasEntries) return;
                    setDetailSearch('');
                    setDetailReading(r);
                  };
                  return (
                    <tr
                      key={r.id}
                      className={hasEntries ? 'cursor-pointer' : undefined}
                      onClick={openDetail}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <CalendarClock size={15} />
                          <strong>{r.readingDate}</strong>
                        </div>
                      </td>
                      <td>{r.updatedCount} équipement{r.updatedCount > 1 ? 's' : ''}</td>
                      <td>{r.totalGtgHours !== undefined ? formatHours(r.totalGtgHours) : '—'}</td>
                      <td>{r.totalSdmoHours !== undefined ? formatHours(r.totalSdmoHours) : '—'}</td>
                      <td>{r.note || '—'}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                        {new Date(r.createdAtMillis).toLocaleString('fr-FR')}
                      </td>
                      <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        {hasEntries ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={openDetail}
                          >
                            <Eye size={14} /> Voir ({r.entries!.length})
                          </button>
                        ) : (
                          <span className="text-muted-12">Non détaillé</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modale détail d'un relevé */}
      {detailReading && (
        <div className="modal-backdrop" onClick={() => setDetailReading(null)}>
          <div
            className="modal modal-wide"
            role="dialog"
            aria-modal="true"
            aria-label={`Détail du relevé ${detailReading.readingDate}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3>Détail du relevé — {detailReading.readingDate}</h3>
                <p className="modal-subtitle">
                  {detailReading.note || 'Relevé hebdomadaire'} •{' '}
                  {detailReading.entries?.length ?? 0} compteur(s)
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost modal-close-btn"
                onClick={() => setDetailReading(null)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="field search-input-wrap" style={{ marginBottom: 12 }}>
                <Search size={15} className="search-icon" aria-hidden="true" />
                <input
                  type="text"
                  value={detailSearch}
                  onChange={(e) => setDetailSearch(e.target.value)}
                  placeholder="Filtrer par code ou nom d'équipement..."
                  aria-label="Filtrer les équipements du relevé"
                />
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Équipement</th>
                      <th style={{ textAlign: 'right' }}>Ancien compteur</th>
                      <th style={{ textAlign: 'right' }}>Nouveau compteur</th>
                      <th style={{ textAlign: 'right' }}>Delta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDetailEntries.map((en) => (
                      <tr key={en.equipmentId}>
                        <td>
                          <strong>{en.code}</strong>
                        </td>
                        <td>{en.name}</td>
                        <td style={{ textAlign: 'right' }}>{formatHours(en.previousHours)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <strong>{formatHours(en.currentHours)}</strong>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <span
                            className={`pill ${
                              en.deltaHours > 0
                                ? 'green'
                                : en.deltaHours < 0
                                ? 'red'
                                : 'neutral'
                            }`}
                          >
                            {en.deltaHours > 0 ? `+${formatHours(en.deltaHours)}` : formatHours(en.deltaHours)}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {filteredDetailEntries.length === 0 && (
                      <tr>
                        <td colSpan={5} className="text-center-muted">
                          Aucun équipement ne correspond à « {detailSearch} ».
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setDetailReading(null)}
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale recalcul cadences mensuelles */}
      {recalcOpen && (
        <div className="modal-backdrop" onClick={() => setRecalcOpen(false)}>
          <div
            className="modal modal-wide"
            role="dialog"
            aria-modal="true"
            aria-label="Recalculer les cadences mensuelles"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3>Recalcul des cadences mensuelles (h/mois)</h3>
                <p className="modal-subtitle">
                  Calcul basé sur l&apos;écart réel entre le premier et le dernier relevé détaillé disponible.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost modal-close-btn"
                onClick={() => setRecalcOpen(false)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Appliquer</th>
                      <th>Équipement</th>
                      <th>Relevés</th>
                      <th style={{ textAlign: 'right' }}>Actuelle</th>
                      <th style={{ textAlign: 'right' }}>Calculée</th>
                      <th style={{ textAlign: 'right' }}>Écart</th>
                    </tr>
                  </thead>
                  <tbody>
                    {suggestions.map((s) => {
                      const canCompute = s.sampleCount >= 2 && s.daysSpan >= 1;
                      const diff = s.suggestedMonthlyAvg - s.currentMonthlyAvg;
                      return (
                        <tr key={s.equipmentId}>
                          <td>
                            <input
                              type="checkbox"
                              disabled={!canCompute}
                              checked={Boolean(selectedForRecalc[s.equipmentId])}
                              onChange={(e) =>
                                setSelectedForRecalc((prev) => ({
                                  ...prev,
                                  [s.equipmentId]: e.target.checked,
                                }))
                              }
                              aria-label={`Appliquer pour ${s.code}`}
                            />
                          </td>
                          <td>
                            <strong>{s.code}</strong>
                            <div className="text-muted-xs">{s.name}</div>
                          </td>
                          <td>
                            {canCompute ? (
                              <span className="text-muted-12">
                                {s.sampleCount} pts · {s.daysSpan} j (+{formatHours(s.totalDeltaHours)})
                              </span>
                            ) : (
                              <span className="text-muted-12">
                                Historique insuffisant ({s.sampleCount} pt)
                              </span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>{s.currentMonthlyAvg} h/mois</td>
                          <td style={{ textAlign: 'right' }}>
                            <strong>{canCompute ? `${s.suggestedMonthlyAvg} h/mois` : '—'}</strong>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {canCompute ? (
                              <span
                                className={`pill ${
                                  diff === 0 ? 'neutral' : diff > 0 ? 'amber' : 'blue'
                                }`}
                              >
                                {diff > 0 ? `+${diff}` : diff} h
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setRecalcOpen(false)}
              >
                Annuler
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!anySelectedForRecalc}
                onClick={applyRecalculatedAverages}
              >
                Appliquer la sélection
              </button>
            </div>
          </div>
        </div>
      )}

      <WeeklyReadingModal
        isOpen={showModal}
        equipments={data.equipments}
        defaultReadingDate={data.profile.lastReadingDate}
        onClose={() => setShowModal(false)}
        onSubmit={(readingDate, note, updatedEquipments) => {
          onSubmitWeeklyReading(readingDate, note, updatedEquipments);
          setShowModal(false);
        }}
      />
    </div>
  );
};
