import React from 'react';
import { formatRemainingHoursLabel, ProgressLevel } from '../domain/scheduleEngine';

interface Props {
  title: string;
  progressRatio: number;
  remainingHours: number;
  targetText?: string;
  dateText?: string;
  level: ProgressLevel;
  valueText?: string;
  valueTitle?: string;
}

/** Barre d'évolution colorée : vert (Nominal), jaune (< 1 000 h), orange (< 500 h), rouge (Dépassé). */
export const MaintenanceProgressBar: React.FC<Props> = ({
  title,
  progressRatio,
  remainingHours,
  targetText,
  dateText,
  level,
  valueText,
  valueTitle,
}) => {
  const pct = Math.round(Math.max(0, Math.min(1, progressRatio)) * 100);
  const displayValue = valueText ?? formatRemainingHoursLabel(remainingHours);

  return (
    <div className="mbar">
      <div className="mbar-head">
        <span className="mbar-title">{title}</span>
        <span className={`mbar-remaining level-${level}`} title={valueTitle}>
          {displayValue}
        </span>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className={`progress-fill level-${level}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="mbar-foot">
        <span>{pct} %</span>
        {targetText && <span>{targetText}</span>}
        {dateText && dateText !== '—' && <span>≈ {dateText}</span>}
      </div>
    </div>
  );
};
