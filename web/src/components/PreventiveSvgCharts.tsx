import React, { useState } from 'react';

export type SpecEquipmentState = 'depasse' | 'imminent' | 'proche' | 'nominal' | 'hs';

export interface PreventiveChartRow {
  id: string;
  code: string;
  name: string;
  typeKey: string;
  state: SpecEquipmentState;
  isOutOfService: boolean;
  isComplete: boolean;
  criticalLabel: string | null;
  criticalShort: string | null;
  restantHours: number | null;
  jours: number | null;
  marge: number | null;
  pct: number | null;
}

interface StateMeta {
  key: SpecEquipmentState;
  label: string;
  donutLabel: string;
  color: string;
}

const STATE_ORDER_DONUT: readonly StateMeta[] = [
  { key: 'nominal', label: 'Nominal', donutLabel: 'Nominal', color: '#16a34a' },
  { key: 'proche', label: 'Proche', donutLabel: 'Proche', color: '#eab308' },
  { key: 'imminent', label: 'Imminent', donutLabel: 'Imminent', color: '#f97316' },
  { key: 'depasse', label: 'Critique', donutLabel: 'Dépassé', color: '#dc2626' },
  { key: 'hs', label: 'HS', donutLabel: 'HS', color: '#64748b' },
];

const STATE_COLOR_MAP: Record<SpecEquipmentState, string> = {
  nominal: '#16a34a',
  proche: '#eab308',
  imminent: '#f97316',
  depasse: '#dc2626',
  hs: '#64748b',
};

function truncate(text: string, max: number): string {
  const s = text.trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trimEnd()}…`;
}

function formatHoursShort(hours: number): string {
  const rounded = Math.round(hours);
  return `${rounded < 0 ? '-' : ''}${Math.abs(rounded).toLocaleString('fr-FR')} h`;
}

function formatRelativeDays(jours: number): string {
  const j = Math.round(jours);
  if (j < -1) return `en retard de ${Math.abs(j)} j`;
  if (j === -1) return 'en retard de 1 j';
  if (j === 0) return "aujourd'hui";
  if (j === 1) return 'demain';
  return `dans ${j} j`;
}

function formatMarginShort(marge: number | null): string {
  if (marge === null || !Number.isFinite(marge)) return '—';
  const val = Math.round(marge * 10) / 10;
  const txt = val.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  return `${val > 0 ? '+' : ''}${txt} j`;
}

interface Props {
  rows: PreventiveChartRow[];
}

/**
 * Trois graphiques SVG natifs sans dépendance externe, alimentés par les
 * équipements filtrés : histogramme des heures restantes (top 10), donut de
 * répartition par état et timeline des échéances à 90 jours (marqueurs seuls).
 */
export const PreventiveSvgCharts: React.FC<Props> = ({ rows }) => {
  const [hoveredDonut, setHoveredDonut] = useState<{
    key: SpecEquipmentState;
    text: string;
  } | null>(null);

  // Graphique A : Histogramme des heures restantes (top 10, hors HS et incomplets)
  const histoEligible = rows
    .filter((r) => !r.isOutOfService && r.isComplete && r.restantHours !== null)
    .sort((a, b) => (a.restantHours ?? 0) - (b.restantHours ?? 0));
  const histoTop = histoEligible.slice(0, 10);

  const histoW = 560;
  const histoRowH = 26;
  const histoPadTop = 10;
  const histoPadBottom = 16;
  const histoLabelW = 94;
  const histoValueW = 78;
  const histoBarAreaW = histoW - histoLabelW - histoValueW - 14;
  const histoH = histoPadTop + Math.max(1, histoTop.length) * histoRowH + histoPadBottom;
  const histoMin = histoTop.length > 0 ? Math.min(0, histoTop[0].restantHours ?? 0) : 0;
  const histoMax = histoTop.length > 0 ? Math.max(1, histoTop[histoTop.length - 1].restantHours ?? 1) : 1;
  const histoSpan = Math.max(1, histoMax - histoMin);
  const histoZeroX = histoLabelW + (Math.abs(histoMin) / histoSpan) * histoBarAreaW;
  const histoTop3 = histoTop
    .slice(0, 3)
    .map((r) => `${r.code} : ${formatHoursShort(r.restantHours ?? 0)}`)
    .join(', ');

  // Graphique B : Timeline 90 jours (marqueurs uniquement, hors HS et jours null)
  const horizon = 90;
  const timelineAll = rows
    .filter((r) => !r.isOutOfService && r.jours !== null)
    .sort((a, b) => (a.jours ?? 0) - (b.jours ?? 0));
  const timelineInHorizon = timelineAll.filter((r) => (r.jours ?? 0) <= horizon);
  const timelineBeyondCount = timelineAll.length - timelineInHorizon.length;
  const timelineVisible = timelineInHorizon.slice(0, 15);

  const tlW = 980;
  const tlPadTop = 26;
  const tlPadBottom = 28;
  const tlLabelW = 148;
  const tlOverflowW = 64;
  const tlPadRight = 24;
  const tlPlotX = tlLabelW + tlOverflowW;
  const tlPlotW = tlW - tlPlotX - tlPadRight;
  const tlRowH =
    timelineVisible.length > 0
      ? Math.max(22, Math.min(32, Math.floor(270 / timelineVisible.length)))
      : 26;
  const tlPlotH = Math.max(1, timelineVisible.length) * tlRowH;
  const tlH = tlPadTop + tlPlotH + tlPadBottom;
  const xForDay = (day: number) => tlPlotX + (day / horizon) * tlPlotW;

  // Graphique C : Donut de répartition par état (parts à 0 masquées)
  const totalCount = rows.length;
  const counts: Record<SpecEquipmentState, number> = {
    nominal: 0,
    proche: 0,
    imminent: 0,
    depasse: 0,
    hs: 0,
  };
  for (const r of rows) {
    counts[r.state] += 1;
  }
  const donutSlices = STATE_ORDER_DONUT.map((meta) => ({
    ...meta,
    count: counts[meta.key],
    pct: totalCount > 0 ? (counts[meta.key] / totalCount) * 100 : 0,
  })).filter((s) => s.count > 0);

  const donutRadius = 72;
  const donutCirc = 2 * Math.PI * donutRadius;
  const donutAriaSummary = donutSlices
    .map((s) => `${s.donutLabel} : ${s.count} (${Math.round(s.pct)} %)`)
    .join(', ');

  let cumulativeOffset = 0;

  return (
    <section className="spec-charts-grid" aria-label="Visualisations de maintenance préventive">
      {/* Graphique A : Histogramme */}
      <article className="card spec-chart-card">
        <div className="spec-chart-header">
          <h3 className="spec-chart-title">Heures restantes — cycle critique (top 10)</h3>
          <span className="spec-chart-note">
            {histoEligible.length > 10
              ? `${histoTop.length} / ${histoEligible.length} affichés`
              : `${histoTop.length} équipement${histoTop.length > 1 ? 's' : ''}`}
          </span>
        </div>
        <div className="spec-chart-body">
          {histoTop.length === 0 ? (
            <p className="spec-chart-empty">
              Aucun équipement exploitable pour cet histogramme.
            </p>
          ) : (
            <svg
              viewBox={`0 0 ${histoW} ${histoH}`}
              className="spec-chart-svg"
              role="img"
              aria-label={`Histogramme des heures restantes sur le cycle critique. Top 3 : ${histoTop3}`}
            >
              <line
                x1={histoZeroX}
                y1={histoPadTop - 2}
                x2={histoZeroX}
                y2={histoH - histoPadBottom}
                stroke="var(--border)"
                strokeWidth={1}
                strokeDasharray={histoMin < 0 ? '3,3' : undefined}
              />
              {histoTop.map((r, i) => {
                const y = histoPadTop + i * histoRowH;
                const restant = r.restantHours ?? 0;
                const isNeg = restant < 0;
                const barW = Math.max(3, (Math.abs(restant) / histoSpan) * histoBarAreaW);
                const barX = isNeg ? histoZeroX - barW : histoZeroX;
                const color = STATE_COLOR_MAP[r.state];
                return (
                  <g key={r.id}>
                    <title>
                      {`${r.code} (${r.criticalLabel ?? '—'}) : ${formatHoursShort(restant)} restantes · marge ${formatMarginShort(r.marge)}`}
                    </title>
                    <rect
                      x={histoLabelW}
                      y={y + 4}
                      width={histoBarAreaW}
                      height={15}
                      rx={4}
                      fill="var(--surface-var)"
                      opacity={0.7}
                    />
                    <rect
                      x={barX}
                      y={y + 4}
                      width={barW}
                      height={15}
                      rx={4}
                      fill={color}
                    />
                    <text
                      x={histoLabelW - 10}
                      y={y + 15.5}
                      textAnchor="end"
                      fontSize={12}
                      fontWeight={600}
                      fill="var(--text)"
                    >
                      {truncate(r.code, 10)}
                    </text>
                    <text
                      x={histoW - 6}
                      y={y + 15.5}
                      textAnchor="end"
                      fontSize={12}
                      fontWeight={600}
                      fill={isNeg ? 'var(--red)' : 'var(--text)'}
                    >
                      {formatHoursShort(restant)}
                    </text>
                  </g>
                );
              })}
              {histoMin < 0 && (
                <text
                  x={histoZeroX}
                  y={histoH - 2}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--text-muted)"
                >
                  0 h
                </text>
              )}
            </svg>
          )}
        </div>
      </article>

      {/* Graphique C : Donut */}
      <article className="card spec-chart-card">
        <div className="spec-chart-header">
          <h3 className="spec-chart-title">Répartition par état</h3>
          <span className="spec-chart-note">
            {totalCount} équipement{totalCount > 1 ? 's' : ''}
          </span>
        </div>
        <div className="spec-chart-body">
          {totalCount === 0 ? (
            <p className="spec-chart-empty">Aucune donnée à répartir.</p>
          ) : (
            <div className="spec-donut-layout">
              <div className="spec-donut-wrap">
                <svg
                  viewBox="0 0 200 200"
                  width={184}
                  height={184}
                  role="img"
                  aria-label={`Répartition par état sur ${totalCount} équipements. ${donutAriaSummary}`}
                >
                  <circle
                    cx={100}
                    cy={100}
                    r={donutRadius}
                    fill="none"
                    stroke="var(--surface-var)"
                    strokeWidth={24}
                  />
                  {donutSlices.map((s) => {
                    const segLen = (s.count / totalCount) * donutCirc;
                    const offset = cumulativeOffset;
                    cumulativeOffset += segLen;
                    const msg = `${s.donutLabel} : ${s.count} (${Math.round(s.pct)} %)`;
                    const isHovered = hoveredDonut?.key === s.key;
                    return (
                      <circle
                        key={s.key}
                        cx={100}
                        cy={100}
                        r={donutRadius}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={isHovered ? 30 : 24}
                        strokeDasharray={`${segLen} ${donutCirc}`}
                        strokeDashoffset={-offset}
                        transform="rotate(-90 100 100)"
                        className="spec-donut-segment"
                        tabIndex={0}
                        aria-label={msg}
                        onMouseEnter={() => setHoveredDonut({ key: s.key, text: msg })}
                        onMouseLeave={() => setHoveredDonut(null)}
                        onFocus={() => setHoveredDonut({ key: s.key, text: msg })}
                        onBlur={() => setHoveredDonut(null)}
                      >
                        <title>{msg}</title>
                      </circle>
                    );
                  })}
                  <text
                    x={100}
                    y={98}
                    textAnchor="middle"
                    fontSize={30}
                    fontWeight={700}
                    fill="var(--text)"
                  >
                    {totalCount}
                  </text>
                  <text
                    x={100}
                    y={118}
                    textAnchor="middle"
                    fontSize={12}
                    fill="var(--text-muted)"
                  >
                    {totalCount > 1 ? 'équipements' : 'équipement'}
                  </text>
                </svg>
                {hoveredDonut && (
                  <div className="spec-donut-tooltip" role="status">
                    {hoveredDonut.text}
                  </div>
                )}
              </div>

              <ul className="spec-donut-legend">
                {donutSlices.map((s) => (
                  <li key={s.key} className="spec-donut-legend-item">
                    <span className="spec-donut-legend-label">
                      <span
                        className="spec-swatch"
                        style={{ background: s.color }}
                        aria-hidden="true"
                      />
                      {s.donutLabel}
                    </span>
                    <span className="spec-donut-legend-val">
                      {s.count} ({Math.round(s.pct)} %)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </article>

      {/* Graphique B : Timeline 90 jours (marqueurs uniquement) */}
      <article className="card spec-chart-card spec-chart-timeline">
        <div className="spec-chart-header">
          <h3 className="spec-chart-title">Timeline des prochaines échéances (90 jours)</h3>
          <span className="spec-chart-note">
            Points = échéances · zone rouge : 0–7 j · zone orange : 7–30 j
          </span>
        </div>
        <div className="spec-chart-body">
          {timelineVisible.length === 0 ? (
            <p className="spec-chart-empty">
              {timelineAll.length === 0
                ? 'Aucune échéance datée pour la sélection actuelle.'
                : 'Aucune échéance dans les 90 prochains jours.'}
            </p>
          ) : (
            <svg
              viewBox={`0 0 ${tlW} ${tlH}`}
              className="spec-chart-svg"
              role="img"
              aria-label={`Timeline des prochaines échéances sur 90 jours pour ${timelineVisible.length} équipements. Les dépassements sont affichés à gauche avec un chevron.`}
            >
              <rect
                x={xForDay(0)}
                y={tlPadTop}
                width={xForDay(7) - xForDay(0)}
                height={tlPlotH}
                fill="rgba(220, 38, 38, 0.12)"
              />
              <rect
                x={xForDay(7)}
                y={tlPadTop}
                width={xForDay(30) - xForDay(7)}
                height={tlPlotH}
                fill="rgba(249, 115, 22, 0.10)"
              />
              {[0, 15, 30, 45, 60, 75, 90].map((d) => {
                const x = xForDay(d);
                return (
                  <g key={d}>
                    <line
                      x1={x}
                      y1={tlPadTop}
                      x2={x}
                      y2={tlPadTop + tlPlotH}
                      stroke={d === 0 ? 'var(--text)' : 'var(--border)'}
                      strokeWidth={d === 0 ? 1.8 : 1}
                      strokeDasharray={d === 0 ? undefined : '3,3'}
                      opacity={d === 0 ? 0.9 : 0.65}
                    />
                    <text
                      x={x}
                      y={tlPadTop + tlPlotH + 17}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={d === 0 ? 700 : 500}
                      fill={d === 0 ? 'var(--text)' : 'var(--text-muted)'}
                    >
                      {d} j
                    </text>
                  </g>
                );
              })}
              <text
                x={xForDay(0)}
                y={tlPadTop - 9}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="var(--text)"
              >
                Aujourd&apos;hui
              </text>

              {timelineVisible.map((r, i) => {
                const cy = tlPadTop + i * tlRowH + tlRowH / 2;
                const j = r.jours ?? 0;
                const color = STATE_COLOR_MAP[r.state];
                const title = `${r.code} · ${r.criticalLabel ?? '—'} — ${formatRelativeDays(j)} (marge : ${formatMarginShort(r.marge)})`;
                return (
                  <g key={r.id}>
                    <line
                      x1={tlLabelW}
                      y1={cy}
                      x2={tlPlotX + tlPlotW}
                      y2={cy}
                      stroke="var(--border)"
                      strokeWidth={0.7}
                      opacity={0.45}
                    />
                    <text
                      x={tlLabelW - 10}
                      y={cy + 4}
                      textAnchor="end"
                      fontSize={12}
                      fontWeight={600}
                      fill="var(--text)"
                    >
                      {`${truncate(r.code, 10)} · ${r.criticalShort ?? '—'}`}
                    </text>
                    <g>
                      <title>{title}</title>
                      {j < 0 ? (
                        <>
                          <polygon
                            points={`${tlPlotX - 16},${cy} ${tlPlotX - 8},${cy - 5} ${tlPlotX - 8},${cy + 5}`}
                            fill="#dc2626"
                          />
                          <text
                            x={tlPlotX - 20}
                            y={cy + 4}
                            textAnchor="end"
                            fontSize={11}
                            fontWeight={700}
                            fill="var(--red)"
                          >
                            {Math.round(j) === 0 ? '-1 j' : `${Math.round(j)} j`}
                          </text>
                        </>
                      ) : (
                        <circle
                          cx={xForDay(j)}
                          cy={cy}
                          r={5.5}
                          fill={color}
                          stroke="var(--card)"
                          strokeWidth={1.5}
                        />
                      )}
                    </g>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
        {timelineBeyondCount > 0 && (
          <div className="spec-timeline-footer">
            + {timelineBeyondCount} autre{timelineBeyondCount > 1 ? 's' : ''} au-delà de 90 j
          </div>
        )}
      </article>
    </section>
  );
};
