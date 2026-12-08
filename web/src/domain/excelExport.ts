import ExcelJS from 'exceljs';
import { NocibeStoreData } from '../types/nocibe';

function appendJsonSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  rows: Record<string, string | number | boolean | null | undefined>[]
): void {
  const ws = wb.addWorksheet(sheetName);
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  ws.columns = headers.map((header) => ({
    header,
    key: header,
    width: Math.max(14, header.length + 4),
  }));
  rows.forEach((row) => {
    ws.addRow(row);
  });
}

/**
 * Exporte les données principales de la centrale NOCIBE vers un classeur Excel multi-onglets.
 */
export async function exportNocibeToExcel(data: NocibeStoreData): Promise<void> {
  const wb = new ExcelJS.Workbook();

  appendJsonSheet(
    wb,
    'Équipements',
    data.equipments.map((eq) => ({
      Code: eq.code,
      Désignation: eq.name,
      Famille: eq.category,
      Statut: eq.status,
      'Heures actuelles': eq.currentHours,
      'Heures précédentes': eq.previousHours,
      'Moyenne mensuelle (h)': eq.monthlyAvgHours,
      'Dernière révision (h)': eq.lastMajorHours,
      Défaut: eq.defectText,
      Solution: eq.solutionText,
      Observation: eq.observationText,
    }))
  );

  appendJsonSheet(
    wb,
    'Relevés heures',
    data.hourReadings.map((r) => ({
      Date: r.readingDate,
      'Total GTG (h)': r.totalGtgHours,
      'Total SDMO (h)': r.totalSdmoHours,
      'Compteurs mis à jour': r.updatedCount,
      Note: r.note,
    }))
  );

  appendJsonSheet(
    wb,
    'Commandes DA-LC',
    data.purchaseOrders.map((po) => ({
      'N° DA': po.daNumber,
      'N° LC': po.lcNumber,
      Désignation: po.designation,
      Statut: po.status,
      Équipement: po.linkedEquipment,
      Observation: po.observation,
    }))
  );

  appendJsonSheet(
    wb,
    'Défauts',
    data.defects.map((d) => ({
      Équipement: d.equipmentName,
      Description: d.description,
      Service: d.service,
      Statut: d.status,
      'Date observation': d.observedDate,
      Observation: d.observation,
    }))
  );

  const safeDate = data.profile.lastReadingDate.replace(/\//g, '-');
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Rapport_Centrale_${safeDate}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
