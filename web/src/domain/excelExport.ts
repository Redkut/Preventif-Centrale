import * as XLSX from 'xlsx';
import { NocibeStoreData } from '../types/nocibe';

/**
 * Exporte les données principales de la centrale NOCIBE vers un classeur Excel multi-onglets.
 */
export function exportNocibeToExcel(data: NocibeStoreData): void {
  const wb = XLSX.utils.book_new();

  const equipmentsSheet = XLSX.utils.json_to_sheet(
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
  XLSX.utils.book_append_sheet(wb, equipmentsSheet, 'Équipements');

  const readingsSheet = XLSX.utils.json_to_sheet(
    data.hourReadings.map((r) => ({
      Date: r.readingDate,
      'Total GTG (h)': r.totalGtgHours,
      'Total SDMO (h)': r.totalSdmoHours,
      'Compteurs mis à jour': r.updatedCount,
      Note: r.note,
    }))
  );
  XLSX.utils.book_append_sheet(wb, readingsSheet, 'Relevés heures');

  const ordersSheet = XLSX.utils.json_to_sheet(
    data.purchaseOrders.map((po) => ({
      'N° DA': po.daNumber,
      'N° LC': po.lcNumber,
      Désignation: po.designation,
      Statut: po.status,
      Équipement: po.linkedEquipment,
      Observation: po.observation,
    }))
  );
  XLSX.utils.book_append_sheet(wb, ordersSheet, 'Commandes DA-LC');

  const defectsSheet = XLSX.utils.json_to_sheet(
    data.defects.map((d) => ({
      Équipement: d.equipmentName,
      Description: d.description,
      Service: d.service,
      Statut: d.status,
      'Date observation': d.observedDate,
      Observation: d.observation,
    }))
  );
  XLSX.utils.book_append_sheet(wb, defectsSheet, 'Défauts');

  const safeDate = data.profile.lastReadingDate.replace(/\//g, '-');
  XLSX.writeFile(wb, `Rapport_Centrale_${safeDate}.xlsx`);
}
