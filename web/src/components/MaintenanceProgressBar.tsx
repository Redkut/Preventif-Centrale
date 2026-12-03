import React from 'react';
import { formatHours, ProgressLevel } from '../domain/scheduleEngine';

interface Props {
  title: string;
  progressRatio: number;
  remainingHours: number;
  targetText?: string;
  dateText?: string;
  level: ProgressLevel;
}

/** Barre d'évolution colorée : vert, bleu (proche), orange (alerte), rouge (dépassé). */
export const MaintenanceProgressBar: React.FC<Props> = ({
  title,
  progressRatio,
  remainingHours,
  targetText,
  dateText,
  level,
}) => {
  const pct = Math.round(Math.max(0, Math.min(1, progressRatio)) * 100);
  const remainingText =
    remainingHours <= 0
      ? `dépassé de ${formatHours(Math.abs(remainingHours))}`
      : `reste ${formatHours(remainingHours)}`;

  return (
    <div className="mbar">
      <div className="mbar-head">
        <span className="mbar-title">{title}</span>
        <span className={`mbar-remaining level-${level}`}>{remainingText}</span>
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
