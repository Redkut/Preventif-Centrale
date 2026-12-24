import {
  EquipmentNomenclatureProfile,
  EquipmentSparePart,
  SparePart,
} from '../types/nocibe';
import { computeFleetQty, computeQtyPerUnit } from './equipmentSpareParts';

export interface MissingPartRow {
  manufacturerRef: string;
  sectionLabel: string;
  sectionNo: string;
  subsystem: string;
  designation: string;
  codeArticle: string;
  baseLabel: string;
  qtyInstalled: number;
  neededQty: number;
  availableQty: number;
  missingQty: number;
  enDa: number;
  enCommande: number;
  daCmdLabel: string;
  emplacement: string;
  isStockout: boolean;
}

export interface MissingPartsReportSummary {
  totalMissingRefs: number;
  totalStockouts: number;
  totalToOrder: number;
}

export interface MissingPartsReport {
  familyId: string;
  familyLabel: string;
  familySubtitle: string;
  fleetUnits: number;
  cylinders: number;
  exportDateIso: string;
  exportDateFr: string;
  rows: MissingPartRow[];
  summary: MissingPartsReportSummary;
}

function formatDateFrenchNow(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  return `${dd}/${mm}/${yyyy}`;
}

function formatSafeFileFamily(familyId: string): string {
  return familyId.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
}

/**
 * Source de calcul unique pour les pièces liées au magasin en manque (qte_dispo < besoin parc).
 * Les quantités déjà en DA ou en commande NE sont PAS déduites du manque : elles sont conservées
 * uniquement à titre informatif.
 */
export function buildMissingPartsReport(
  familyParts: EquipmentSparePart[],
  storeMap: Map<string, SparePart>,
  profile: EquipmentNomenclatureProfile,
  now: Date = new Date()
): MissingPartsReport {
  const rows: MissingPartRow[] = [];

  for (const part of familyParts) {
    const codeKey = part.code_article?.trim().toUpperCase();
    if (!codeKey) continue;

    const storePart = storeMap.get(codeKey);
    if (!storePart) continue;

    const qtyInstalled = computeQtyPerUnit(part, profile.cylinders);
    const neededQty = computeFleetQty(part, profile.cylinders, profile.fleetUnits);
    const availableQty = storePart.qte_dispo;

    if (availableQty >= neededQty) continue;

    const missingQty = neededQty - availableQty;
    const sectionNo = part.sectionNo?.trim() ?? '';
    const subsystem = part.subsystem?.trim() ?? '';
    const sectionLabel =
      sectionNo && subsystem
        ? `${sectionNo} — ${subsystem}`
        : sectionNo || subsystem || '—';

    rows.push({
      manufacturerRef: part.manufacturerRef || '—',
      sectionLabel,
      sectionNo,
      subsystem,
      designation: part.designation || '—',
      codeArticle: part.code_article.trim(),
      baseLabel: `${part.baseQtyType} × ${part.baseQty} (${qtyInstalled}/u.)`,
      qtyInstalled,
      neededQty,
      availableQty,
      missingQty,
      enDa: storePart.en_da,
      enCommande: storePart.en_commande,
      daCmdLabel: `${storePart.en_da} DA / ${storePart.en_commande} Cmd`,
      emplacement: storePart.emplacement?.trim() || '—',
      isStockout: availableQty <= 0,
    });
  }

  // Tri par urgence : ruptures totales (stock <= 0) en premier, puis manque décroissant
  rows.sort((a, b) => {
    if (a.isStockout !== b.isStockout) return a.isStockout ? -1 : 1;
    if (b.missingQty !== a.missingQty) return b.missingQty - a.missingQty;
    const secCmp = a.sectionNo.localeCompare(b.sectionNo, 'fr');
    if (secCmp !== 0) return secCmp;
    return a.manufacturerRef.localeCompare(b.manufacturerRef, 'fr');
  });

  const totalStockouts = rows.filter((r) => r.isStockout).length;
  const totalToOrder = rows.reduce((sum, r) => sum + r.missingQty, 0);

  return {
    familyId: profile.id,
    familyLabel: profile.label,
    familySubtitle: profile.subtitle,
    fleetUnits: profile.fleetUnits,
    cylinders: profile.cylinders,
    exportDateIso: now.toISOString().slice(0, 10),
    exportDateFr: formatDateFrenchNow(now),
    rows,
    summary: {
      totalMissingRefs: rows.length,
      totalStockouts,
      totalToOrder,
    },
  };
}

export async function exportMissingPartsToExcel(
  report: MissingPartsReport
): Promise<void> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'NOCIBE Maintenance';
  wb.created = new Date();

  const sheetTitle = `Manquants ${report.familyLabel}`.slice(0, 31);
  const ws = wb.addWorksheet(sheetTitle, {
    views: [{ state: 'frozen', ySplit: 5 }],
  });

  const headers = [
    'Réf. Constructeur',
    'Section / Sous-système',
    'Désignation',
    'Code Article Magasin',
    'Base / Qté installée',
    'Besoin parc',
    'Stock dispo',
    'À commander (Manque)',
    'En DA / Cmd (info)',
    'Emplacement',
  ];

  // Ligne 1 : bandeau titre
  ws.mergeCells('A1:J1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `PIÈCES EN MANQUE MAGASIN — ${report.familyLabel} (${report.familySubtitle})`;
  titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F3D6E' },
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  // Ligne 2 : métadonnées & règle métier
  ws.mergeCells('A2:J2');
  const metaCell = ws.getCell('A2');
  metaCell.value = `Date : ${report.exportDateFr}  |  Parc : ${report.fleetUnits} unité(s)  |  Calcul du manque : Besoin parc − Stock dispo (DA et commandes en cours non déduits)`;
  metaCell.font = { italic: true, size: 10, color: { argb: 'FF334155' } };
  metaCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0ECFA' },
  };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;

  // Ligne 3 : résumé chiffré
  ws.mergeCells('A3:J3');
  const summaryCell = ws.getCell('A3');
  summaryCell.value = `Références en manque : ${report.summary.totalMissingRefs}  |  Ruptures totales (stock = 0) : ${report.summary.totalStockouts}  |  Total pièces à commander : ${report.summary.totalToOrder}`;
  summaryCell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
  summaryCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1F5F9' },
  };
  summaryCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(3).height = 20;

  // Ligne 4 : espace
  ws.getRow(4).height = 8;

  // Ligne 5 : en-têtes du tableau
  const headerRow = ws.getRow(5);
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F3D6E' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx >= 5 && idx <= 7 ? 'right' : 'left',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0F3D6E' } },
      bottom: { style: 'thin', color: { argb: 'FF0F3D6E' } },
      left: { style: 'thin', color: { argb: 'FF1E5088' } },
      right: { style: 'thin', color: { argb: 'FF1E5088' } },
    };
  });
  headerRow.height = 26;

  // Données
  report.rows.forEach((r, i) => {
    const row = ws.getRow(6 + i);
    row.values = [
      r.manufacturerRef,
      r.sectionLabel,
      r.designation,
      r.codeArticle,
      r.baseLabel,
      r.neededQty,
      r.availableQty,
      r.missingQty,
      r.daCmdLabel,
      r.emplacement,
    ];

    const bgArgb = r.isStockout
      ? 'FFFEE2E2'
      : i % 2 === 1
        ? 'FFF8FAFC'
        : 'FFFFFFFF';

    for (let c = 1; c <= headers.length; c += 1) {
      const cell = row.getCell(c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: bgArgb },
      };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c >= 6 && c <= 8 ? 'right' : 'left',
        wrapText: c === 2 || c === 3,
      };
      if (r.isStockout && (c === 7 || c === 8)) {
        cell.font = { bold: true, color: { argb: 'FFB91C1C' } };
      } else if (c === 8) {
        cell.font = { bold: true, color: { argb: 'FF0F3D6E' } };
      }
      if (c >= 6 && c <= 8) {
        cell.numFmt = '#,##0.##';
      }
    }
  });

  // Ligne de total
  const totalRowIdx = 6 + report.rows.length;
  const totalRow = ws.getRow(totalRowIdx);
  const sumNeeded = report.rows.reduce((s, r) => s + r.neededQty, 0);
  const sumAvail = report.rows.reduce((s, r) => s + r.availableQty, 0);
  totalRow.values = [
    'TOTAL',
    `${report.summary.totalMissingRefs} référence(s)`,
    `${report.summary.totalStockouts} rupture(s) totale(s)`,
    '',
    '',
    sumNeeded,
    sumAvail,
    report.summary.totalToOrder,
    '',
    '',
  ];
  for (let c = 1; c <= headers.length; c += 1) {
    const cell = totalRow.getCell(c);
    cell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE2E8F0' },
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0F3D6E' } },
      bottom: { style: 'medium', color: { argb: 'FF0F3D6E' } },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c >= 6 && c <= 8 ? 'right' : 'left',
    };
    if (c >= 6 && c <= 8) {
      cell.numFmt = '#,##0.##';
    }
  }
  totalRow.height = 22;

  // Largeurs de colonnes confortables
  const widths = [20, 26, 40, 18, 18, 13, 13, 18, 18, 16];
  widths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  // Filtre automatique sur la ligne d'en-tête
  if (report.rows.length > 0) {
    ws.autoFilter = {
      from: { row: 5, column: 1 },
      to: { row: 5 + report.rows.length, column: headers.length },
    };
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `manquants_${formatSafeFileFamily(report.familyId)}_${report.exportDateIso}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function exportMissingPartsToPdf(
  report: MissingPartsReport
): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = 297;
  const pageHeight = 210;

  // Bandeau officiel bleu marine
  doc.setFillColor(15, 61, 110);
  doc.rect(0, 0, pageWidth, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `PIÈCES EN MANQUE MAGASIN — ${report.familyLabel}`,
    12,
    10
  );
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${report.familySubtitle}  •  Parc : ${report.fleetUnits} unité(s)  •  Export du ${report.exportDateFr}`,
    12,
    16.5
  );

  // Cartouche synthèse
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(12, 26, pageWidth - 24, 14, 2, 2, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Références en manque : ${report.summary.totalMissingRefs}`,
    16,
    32
  );
  doc.setTextColor(185, 28, 28);
  doc.text(
    `Ruptures totales (stock = 0) : ${report.summary.totalStockouts}`,
    76,
    32
  );
  doc.setTextColor(15, 61, 110);
  doc.text(
    `Total pièces à commander : ${report.summary.totalToOrder}`,
    150,
    32
  );

  doc.setTextColor(71, 85, 105);
  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'italic');
  doc.text(
    'Calcul du manque : Besoin parc − Stock disponible (les quantités en DA / commande ne sont pas déduites — colonne informative).',
    16,
    37.2
  );

  const sumNeeded = report.rows.reduce((s, r) => s + r.neededQty, 0);
  const sumAvail = report.rows.reduce((s, r) => s + r.availableQty, 0);

  autoTable(doc, {
    startY: 44,
    margin: { left: 12, right: 12, bottom: 14 },
    head: [
      [
        'Réf. Constr.',
        'Section',
        'Désignation',
        'Code Art.',
        'Base',
        'Besoin',
        'Dispo',
        'À cmd',
        'En DA / Cmd',
        'Emplac.',
      ],
    ],
    body: report.rows.map((r) => [
      r.manufacturerRef,
      r.sectionLabel,
      r.designation,
      r.codeArticle,
      r.baseLabel,
      String(r.neededQty),
      String(r.availableQty),
      String(r.missingQty),
      r.daCmdLabel,
      r.emplacement,
    ]),
    foot: [
      [
        'TOTAL',
        `${report.summary.totalMissingRefs} réf.`,
        `${report.summary.totalStockouts} rupture(s) totale(s)`,
        '',
        '',
        String(sumNeeded),
        String(sumAvail),
        String(report.summary.totalToOrder),
        '',
        '',
      ],
    ],
    showFoot: 'lastPage',
    headStyles: {
      fillColor: [15, 61, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      valign: 'middle',
    },
    footStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.8,
    },
    styles: {
      fontSize: 7.2,
      cellPadding: 2,
      overflow: 'linebreak',
      valign: 'middle',
      textColor: [15, 23, 42],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 34 },
      2: { cellWidth: 66 },
      3: { cellWidth: 22 },
      4: { cellWidth: 25 },
      5: { cellWidth: 15, halign: 'right' },
      6: { cellWidth: 15, halign: 'right' },
      7: { cellWidth: 17, halign: 'right', fontStyle: 'bold', textColor: [15, 61, 110] },
      8: { cellWidth: 28 },
      9: { cellWidth: 23 },
    },
    didParseCell(data) {
      if (data.section === 'body') {
        const row = report.rows[data.row.index];
        if (row?.isStockout) {
          data.cell.styles.fillColor = [254, 226, 226];
          if (data.column.index === 6 || data.column.index === 7) {
            data.cell.styles.textColor = [185, 28, 28];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      } else if (data.section === 'foot' && data.column.index >= 5 && data.column.index <= 7) {
        data.cell.styles.halign = 'right';
      } else if (data.section === 'head' && data.column.index >= 5 && data.column.index <= 7) {
        data.cell.styles.halign = 'right';
      }
    },
  });

  // Pagination sur toutes les pages
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Manquants ${report.familyLabel} — ${report.exportDateFr}`,
      12,
      pageHeight - 6
    );
    doc.text(
      `Page ${p} / ${pageCount}`,
      pageWidth - 12,
      pageHeight - 6,
      { align: 'right' }
    );
  }

  doc.save(
    `manquants_${formatSafeFileFamily(report.familyId)}_${report.exportDateIso}.pdf`
  );
}
