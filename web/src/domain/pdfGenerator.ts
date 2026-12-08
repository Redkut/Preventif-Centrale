import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DEFECT_STATUS_LABELS,
  EQUIPMENT_STATUS_LABELS,
  NocibeStoreData,
  ORDER_STATUS_LABELS,
  PdfExportOptions,
} from '../types/nocibe';
import {
  buildPlanningMatrix,
  computeFamilyAvailability,
  formatHours,
  monthNameShort,
} from './scheduleEngine';

export function generateNocibePdf(
  data: NocibeStoreData,
  options: PdfExportOptions
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const { profile, equipments, purchaseOrders, defects, overrides } = data;

  // En-tête officiel NOCIBE
  doc.setFillColor(15, 61, 110);
  doc.rect(0, 0, 297, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(profile.plantName || 'CENTRALE ELECTRIQUE NOCIBE', 14, 10);
  doc.setFontSize(10);
  doc.text(
    `Rapport de Maintenance & Planning Prévisionnel — Relevé du ${options.reportDate}`,
    14,
    17
  );

  let currentY = 30;
  doc.setTextColor(15, 23, 42);

  // 1. Disponibilité par famille (sans cumul d'heures entre groupes)
  if (options.includeHoursSynthesis) {
    const availability = computeFamilyAvailability(equipments);

    doc.setFontSize(12);
    doc.text('1. Disponibilité Opérationnelle par Famille', 14, currentY);
    currentY += 4;

    autoTable(doc, {
      startY: currentY,
      head: [['Famille', 'En marche / Total', 'Synthèse']],
      body: availability.map((fam) => [
        fam.label,
        `${fam.runningCount} / ${fam.totalCount}`,
        fam.summaryText,
      ]),
      headStyles: { fillColor: [15, 61, 110] },
      margin: { left: 14, right: 14 },
    });
    currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // 2. État des équipements
  if (options.includeEquipmentStatus) {
    doc.setFontSize(12);
    doc.text('2. État Détaillé des Équipements & Dernières Maintenances', 14, currentY);
    currentY += 4;

    autoTable(doc, {
      startY: currentY,
      head: [['Code', 'Équipement', 'Statut', 'Cumul compteur', 'Dernière maint.', 'Observation']],
      body: equipments.map((e) => [
        e.code,
        e.name,
        EQUIPMENT_STATUS_LABELS[e.status],
        e.hasHourCounter ? `Cumul : ${formatHours(e.currentHours)}` : 'N/A',
        e.lastMajorHours > 0 || e.lastMaintenanceDate
          ? `${e.lastMajorHours > 0 ? formatHours(e.lastMajorHours) : '—'}${
              e.lastMaintenanceDate ? ` (${e.lastMaintenanceDate})` : ''
            }`
          : '—',
        e.defectText !== 'RAS' ? `${e.defectText} — ${e.observationText}` : e.observationText,
      ]),
      headStyles: { fillColor: [15, 61, 110] },
      styles: { fontSize: 8 },
      margin: { left: 14, right: 14 },
    });
    currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // 3. Planning prévisionnel Gantt (une page par année sélectionnée)
  if (options.includePredictivePlanning) {
    const startYear = Math.min(options.startYear, options.endYear);
    const endYear = Math.max(options.startYear, options.endYear);
    const years = Array.from(
      { length: endYear - startYear + 1 },
      (_, idx) => startYear + idx
    );
    const rows = buildPlanningMatrix(
      equipments,
      overrides,
      startYear,
      endYear,
      options.reportDate
    );
    const months = Array.from({ length: 12 }, (_, i) => i + 1);

    for (const yearToShow of years) {
      doc.addPage('a4', 'landscape');
      currentY = 18;
      doc.setFontSize(12);
      doc.text(
        `3. Planning Prévisionnel — Année ${yearToShow} (${startYear} - ${endYear})`,
        14,
        currentY
      );
      currentY += 4;

      autoTable(doc, {
        startY: currentY,
        head: [
          [
            'Équipement',
            'Cumul',
            ...months.map((m) => `${monthNameShort(m)} ${String(yearToShow).slice(-2)}`),
          ],
        ],
        body: rows.map((r) => [
          r.displayName,
          r.currentHoursText,
          ...months.map((m) => {
            const c = r.cells[`${yearToShow}_${m}`];
            if (!c || c.label === '—') return '—';
            const parts = [c.gammeLabel || c.label];
            if (c.occurrenceLabel) parts.push(c.occurrenceLabel);
            if (c.subLabel) parts.push(c.subLabel);
            return parts.join('\n');
          }),
        ]),
        headStyles: { fillColor: [15, 61, 110] },
        styles: { fontSize: 6.8, halign: 'center', valign: 'middle' },
        columnStyles: { 0: { halign: 'left', cellWidth: 44 } },
        didParseCell: (hookData) => {
          if (hookData.section === 'body' && hookData.column.index >= 2) {
            const row = rows[hookData.row.index];
            const month = hookData.column.index - 1;
            const cell = row?.cells[`${yearToShow}_${month}`];
            if (!cell || cell.label === '—') return;
            if (cell.cellType === 'DONE') {
              hookData.cell.styles.fillColor = [21, 128, 61];
              hookData.cell.styles.textColor = [255, 255, 255];
            } else if (cell.cellType === 'OVERDUE') {
              hookData.cell.styles.fillColor = [224, 36, 36];
              hookData.cell.styles.textColor = [255, 255, 255];
            } else if (cell.cellType === 'MAJOR') {
              hookData.cell.styles.fillColor = [250, 204, 21];
              hookData.cell.styles.textColor = [15, 23, 42];
            } else if (cell.cellType === 'INTERMEDIATE') {
              hookData.cell.styles.fillColor = [3, 105, 161];
              hookData.cell.styles.textColor = [255, 255, 255];
            } else if (cell.cellType === 'MINOR') {
              hookData.cell.styles.fillColor = [124, 58, 237];
              hookData.cell.styles.textColor = [255, 255, 255];
            }
          }
        },
        margin: { left: 10, right: 10 },
      });
      currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    }
  }

  // 4. Demandes d'achat
  if (options.includePurchaseOrders) {
    if (currentY > 155) {
      doc.addPage('a4', 'landscape');
      currentY = 18;
    }
    doc.setFontSize(12);
    doc.text('4. Suivi des Demandes d’Achat (DA / LC)', 14, currentY);
    currentY += 4;

    autoTable(doc, {
      startY: currentY,
      head: [['N° DA', 'N° LC', 'Désignation', 'Équipement', 'Statut', 'Observation']],
      body: purchaseOrders.map((po) => [
        po.daNumber || '—',
        po.lcNumber || '—',
        po.designation,
        po.linkedEquipment || '—',
        ORDER_STATUS_LABELS[po.status],
        po.observation,
      ]),
      headStyles: { fillColor: [15, 61, 110] },
      styles: { fontSize: 8.5 },
      margin: { left: 14, right: 14 },
    });
    currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // 5. Défauts ouverts
  if (options.includeDefectsList) {
    if (currentY > 155) {
      doc.addPage('a4', 'landscape');
      currentY = 18;
    }
    doc.setFontSize(12);
    doc.text('5. Liste des Défauts & Anomalies', 14, currentY);
    currentY += 4;

    autoTable(doc, {
      startY: currentY,
      head: [['Équipement', 'Description', 'Service', 'Date', 'Statut', 'Observation']],
      body: defects.map((d) => [
        d.equipmentName,
        d.description,
        d.service,
        d.observedDate,
        DEFECT_STATUS_LABELS[d.status],
        d.observation,
      ]),
      headStyles: { fillColor: [15, 61, 110] },
      styles: { fontSize: 8.5 },
      margin: { left: 14, right: 14 },
    });
    currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // Signataires & Diffusion
  if (currentY > 165) {
    doc.addPage('a4', 'landscape');
    currentY = 18;
  }
  doc.setFontSize(10);
  doc.text(`Diffusion : ${profile.diffusionList.join(' • ')}`, 14, currentY);
  currentY += 6;
  doc.setFontSize(9);
  profile.signatories
    .filter((sig) => sig.trim() !== '' && sig.trim() !== '|')
    .forEach((sig, idx) => {
      const sepIdx = sig.indexOf('|');
      const role = sepIdx === -1 ? sig.trim() : sig.slice(0, sepIdx).trim();
      const name = sepIdx === -1 ? '' : sig.slice(sepIdx + 1).replace(/\|/g, ' ').trim();
      doc.text(`${role} : ${name}`, 14, currentY + idx * 5);
    });

  const safeDate = options.reportDate.replace(/\//g, '-');
  doc.save(`Rapport_NOCIBE_${safeDate}.pdf`);
}
