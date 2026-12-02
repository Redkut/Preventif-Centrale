import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INSPECT_SCRIPT = path.join(__dirname, 'inspect_pdf.py');

export function inspectPdf(pdfPath) {
  try {
    const stdout = execFileSync('python', [INSPECT_SCRIPT, pdfPath], {
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch (err) {
    if (err && typeof err.stdout === 'string' && err.stdout.trim().startsWith('{')) {
      try {
        return JSON.parse(err.stdout);
      } catch {
        // fallback to throwing original error
      }
    }
    throw err;
  }
}

export function assertValidNocibePdf(pdfPath, options = {}) {
  const info = inspectPdf(pdfPath);

  assert.ok(
    info.headerValid,
    `En-tête %PDF- invalide pour ${pdfPath}${info.error ? ` (${info.error})` : ''}`
  );
  assert.ok(
    info.sizeBytes > (options.minSizeBytes ?? 5000),
    `PDF trop petit (${info.sizeBytes} octets) : ${pdfPath}`
  );
  assert.ok(
    info.pageCount >= (options.minPages ?? 1),
    `Nombre de pages insuffisant (${info.pageCount}) : ${pdfPath}`
  );

  if (options.requireGanttColors !== false) {
    assert.ok(
      info.coloredRectCount > 0,
      `Aucun rectangle coloré Gantt détecté dans le PDF (${JSON.stringify(info.colorCounts)})`
    );
    if (options.minDistinctColors) {
      assert.ok(
        info.distinctNonNeutralColors.length >= options.minDistinctColors,
        `Couleurs Gantt distinctes insuffisantes : ${JSON.stringify(info.distinctNonNeutralColors)}`
      );
    }
  }

  if (options.requireNocibeHeader !== false) {
    assert.ok(info.checks.hasNocibeHeader, 'En-tête NOCIBE manquant dans le PDF');
  }
  if (options.requireFamilyAvailability) {
    assert.ok(
      info.checks.hasFamilyAvailability,
      'Tableau/ratios de disponibilité par famille (X / Y) absent du PDF'
    );
  }
  if (options.requireGammeAndCumul) {
    assert.ok(
      info.checks.hasGammeKeywords,
      'Vraie gamme de maintenance (Entretien / Révision / Remplacement cartouche) absente du PDF'
    );
    assert.ok(
      info.checks.hasCumulOrCounterLabel,
      'Libellé explicite Cumul / Compteur absent du PDF'
    );
  }
  if (options.forbidRaw81k !== false) {
    assert.equal(
      info.checks.suspiciousRawGammeLines.length,
      0,
      `Libellé brut interdit ("81k") trouvé dans le PDF : ${info.checks.suspiciousRawGammeLines.join(' | ')}`
    );
  }
  if (options.forbidCrossGroupKpi !== false) {
    assert.equal(
      info.checks.forbiddenCrossGroupKpi,
      false,
      'Cumul inter-groupes interdit trouvé dans le PDF'
    );
  }

  for (const expected of options.expectedPatterns || []) {
    const regex = expected instanceof RegExp ? expected : new RegExp(expected, 'i');
    assert.ok(
      regex.test(info.fullText),
      `Motif attendu absent du PDF : ${regex.toString()}`
    );
  }

  for (const forbidden of options.forbiddenPatterns || []) {
    const regex = forbidden instanceof RegExp ? forbidden : new RegExp(forbidden, 'i');
    assert.equal(
      regex.test(info.fullText),
      false,
      `Motif interdit présent dans le PDF : ${regex.toString()}`
    );
  }

  return info;
}
