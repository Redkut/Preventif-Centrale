import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  CriticalCycleResult,
  EvaluatedCycle,
  formatDaysLabel,
  formatHours,
  formatMarginLabel,
  formatRemainingHoursLabel,
  getCriticalCycleStatusText,
} from '../domain/scheduleEngine';

interface Props {
  result: CriticalCycleResult;
  compact?: boolean;
}

function formatCycleHeading(cycle: EvaluatedCycle): string {
  const gamme = cycle.gammeLabel.trim();
  const labelLower = cycle.label.toLowerCase();
  if (gamme.toLowerCase().includes(labelLower)) {
    return gamme;
  }
  return `${cycle.label} · ${gamme}`;
}

/**
 * Barre unique « prochaine échéance » affichant le cycle critique sélectionné
 * par marge de préavis (jamais par max %), avec repère visuel de préavis
 * et détail tabulaire dépliable des autres cycles.
 */
export const CriticalCycleBar: React.FC<Props> = ({ result, compact = false }) => {
  const [expanded, setExpanded] = useState(false);
  const { critical, allCycles } = result;
  const displayPct = Math.round(Math.max(0, critical.pct));
  const fillRatio = Math.max(0, Math.min(1, critical.pct / 100));
  const otherCount = allCycles.length - 1;
  const statusText = getCriticalCycleStatusText(critical);
  const heading = formatCycleHeading(critical);
  const showTick =
    critical.preavisStartPct !== null &&
    critical.preavisStartPct > 2 &&
    critical.preavisStartPct < 99.5;

  const valueText = `${formatHours(Math.max(0, critical.ecoule))} effectuées`;

  const tooltip = [
    `${heading} — ${statusText}`,
    `Écoulé : ${formatHours(critical.ecoule)} / ${formatHours(critical.intervalle)} (${displayPct} %)`,
    `Restant : ${formatRemainingHoursLabel(critical.restant)}`,
    critical.jours !== null
      ? `Estimation : ${formatDaysLabel(critical.jours)} · Préavis : ${critical.preavisJours} j · Marge : ${formatMarginLabel(critical.marge)}`
      : `Préavis configuré : ${critical.preavisJours} j (consommation journalière nulle)`,
  ].join('\n');

  return (
    <div className={`ccbar${compact ? ' ccbar-compact' : ''}`}>
      <div className="ccbar-head">
        <span className="ccbar-title" title={tooltip}>
          {heading}
        </span>
        <span
          className={`mbar-remaining level-${critical.level}`}
          title={tooltip}
        >
          {valueText}
        </span>
      </div>

      <div
        className="ccbar-track"
        role="progressbar"
        aria-label={`${heading} — ${statusText}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, displayPct)}
        aria-valuetext={`${displayPct} %, ${valueText}, cible ${formatHours(critical.targetCounterHours)}`}
        title={tooltip}
      >
        <div
          className={`ccbar-fill level-${critical.level}`}
          style={{ transform: `scaleX(${fillRatio})` }}
        />
        {showTick && (
          <span
            className="ccbar-preavis-tick"
            style={{ left: `${critical.preavisStartPct}%` }}
            aria-hidden="true"
            title={`Seuil de préavis : ${critical.preavisJours} j avant échéance (${Math.round(critical.preavisStartPct!)} %)`}
          />
        )}
      </div>

      <div className="ccbar-foot">
        <div className="ccbar-meta">
          <span className="ccbar-pct">{displayPct} %</span>
          <span aria-hidden="true">·</span>
          <span>cible {formatHours(critical.targetCounterHours)}</span>
          {critical.jours !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className={critical.marge !== null && critical.marge <= 0 ? 'ccbar-margin-warn' : undefined}>
                marge {formatMarginLabel(critical.marge)}
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>préavis {critical.preavisJours} j</span>
        </div>

        {otherCount > 0 && (
          <button
            type="button"
            className="ccbar-toggle"
            aria-expanded={expanded}
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((prev) => !prev);
            }}
          >
            {expanded ? (
              <>
                Masquer <ChevronUp size={13} aria-hidden="true" />
              </>
            ) : (
              <>
                +{otherCount} cycle{otherCount > 1 ? 's' : ''} <ChevronDown size={13} aria-hidden="true" />
              </>
            )}
          </button>
        )}
      </div>

      {expanded && (
        <div
          className="ccbar-details"
          role="region"
          aria-label="Comparaison des cycles de maintenance par marge de préavis"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="ccbar-detail-row ccbar-detail-head">
            <span>Cycle</span>
            <span className="num">Avanc.</span>
            <span className="num">Restant</span>
            <span className="num">Jours</span>
            <span className="num">Préavis</span>
            <span className="num">Marge</span>
          </div>
          {allCycles.map((c) => {
            const isCrit =
              c.label === critical.label &&
              Math.abs(c.targetCounterHours - critical.targetCounterHours) < 0.01;
            return (
              <div
                key={`${c.label}_${c.targetCounterHours}`}
                className={`ccbar-detail-row${isCrit ? ' is-critical' : ''}`}
              >
                <span className="ccbar-detail-label">
                  {c.label}
                  {isCrit ? ' (retenu)' : ''}
                </span>
                <span className={`num level-${c.level}`}>{Math.round(Math.max(0, c.pct))} %</span>
                <span className="num">
                  {c.restant < 0 ? `-${formatHours(Math.abs(c.restant))}` : formatHours(c.restant)}
                </span>
                <span className="num">{formatDaysLabel(c.jours)}</span>
                <span className="num">{c.preavisJours} j</span>
                <span className={`num${c.marge !== null && c.marge <= 0 ? ' ccbar-margin-warn' : ''}`}>
                  {formatMarginLabel(c.marge)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
