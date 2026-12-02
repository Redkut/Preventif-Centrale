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

  // 1. Synthèse des heures
  if (options.includeHoursSynthesis) {
    const totalGtg = equipments
      .filter((e) => e.category === 'GTG')
      .reduce((acc, e) => acc + e.currentHours, 0);
    const totalSdmo = equipments
      .filter((e) => e.category === 'SDMO')
      .reduce((acc, e) => acc + e.currentHours, 0);

    doc.setFontSize(12);
    doc.text('1. Synthèse des Heures de Marche', 14, currentY);
    currentY += 4;

    autoTable(doc, {
      startY: currentY,
      head: [['Catégorie', 'Nombre', 'Total Heures Actuelles']],
      body: [
        [
          'Groupes GTG (Hyundai)',
          String(equipments.filter((e) => e.category === 'GTG').length),
          formatHours(totalGtg),
        ],
        [
          'Groupes SDMO',
          String(equipments.filter((e) => e.category === 'SDMO').length),
          formatHours(totalSdmo),
        ],
      ],
      headStyles: { fillColor: [15, 61, 110] },
      margin: { left: 14, right: 14 },
    });
    currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // 2. État des équipements
  if (options.includeEquipmentStatus) {
    doc.setFontSize(12);
    doc.text('2. État Détaillé des Équipements', 14, currentY);
    currentY += 4;

    autoTable(doc, {
      startY: currentY,
      head: [['Code', 'Équipement', 'Statut', 'Heures', 'Défaut / Observation']],
      body: equipments.map((e) => [
        e.code,
        e.name,
        EQUIPMENT_STATUS_LABELS[e.status],
        e.hasHourCounter ? formatHours(e.currentHours) : 'N/A',
        e.defectText !== 'RAS' ? `${e.defectText} — ${e.observationText}` : e.observationText,
      ]),
      headStyles: { fillColor: [15, 61, 110] },
      styles: { fontSize: 8.5 },
      margin: { left: 14, right: 14 },
    });
    currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // 3. Planning prévisionnel Gantt
  if (options.includePredictivePlanning) {
    doc.addPage('a4', 'landscape');
    currentY = 18;
    doc.setFontSize(12);
    doc.text(
      `3. Planning Prévisionnel (${options.startYear} - ${options.endYear})`,
      14,
      currentY
    );
    currentY += 4;

    const rows = buildPlanningMatrix(
      equipments,
      overrides,
      options.startYear,
      options.endYear,
      options.reportDate
    );
    const yearToShow = options.startYear;
    const months = Array.from({ length: 12 }, (_, i) => i + 1);

    autoTable(doc, {
      startY: currentY,
      head: [
        [
          'Équipement',
          'Heures',
          ...months.map((m) => `${monthNameShort(m)} ${String(yearToShow).slice(-2)}`),
        ],
      ],
      body: rows.map((r) => [
        r.displayName,
        r.currentHoursText,
        ...months.map((m) => {
          const c = r.cells[`${yearToShow}_${m}`];
          return c?.subLabel ? `${c.label}\n${c.subLabel}` : (c?.label ?? '—');
        }),
      ]),
      headStyles: { fillColor: [15, 61, 110] },
      styles: { fontSize: 7.5, halign: 'center' },
      columnStyles: { 0: { halign: 'left', cellWidth: 48 } },
      margin: { left: 10, right: 10 },
    });
    currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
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
  profile.signatories.forEach((sig, idx) => {
    const [role, name] = sig.split('|');
    doc.text(`${role || ''} : ${name || ''}`, 14, currentY + idx * 5);
  });

  const safeDate = options.reportDate.replace(/\//g, '-');
  doc.save(`Rapport_NOCIBE_${safeDate}.pdf`);
}
