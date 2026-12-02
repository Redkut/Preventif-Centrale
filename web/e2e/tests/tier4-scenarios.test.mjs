import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startAppServer } from '../helpers/appServer.mjs';
import { cleanE2eTmpRoot, launchHeadlessBrowser } from '../helpers/browser.mjs';
import {
  addDefect,
  addOrder,
  configureTiersInModal,
  editGanttCell,
  escapeRegExp,
  exportJson,
  filterEquipmentFamily,
  filterEquipmentStatus,
  findTableRowByCode,
  generatePdf,
  getGanttRowCellsSummary,
  getPageText,
  goToEquipmentSubTab,
  goToTab,
  hoverGanttCellTooltip,
  importJson,
  normalizeText,
  openEquipmentModal,
  readStore,
  runWithContext,
  saveEquipmentUpdates,
  selectDefectStatus,
  submitHistoryReading,
  toggleTheme,
  updatePlantProfile,
} from '../helpers/appHelpers.mjs';
import {
  assertDarkModeContrast,
  assertNoHorizontalOverflow,
  assertStickyColumn,
} from '../helpers/pageGuard.mjs';
import { assertValidNocibePdf } from '../helpers/pdfAssert.mjs';

describe('Tier 4 — Scénarios métier complets NOCIBE (6 scénarios : T4-01..T4-06)', () => {
  let server;
  let browser;

  before(async () => {
    server = await startAppServer();
    browser = await launchHeadlessBrowser();
  });

  after(async () => {
    try {
      if (browser) await browser.close();
    } finally {
      if (server) await server.close();
      cleanE2eTmpRoot();
    }
  });

  it('T4-01 : Routine hebdomadaire complète d exploitation (Relevé -> Recalcul -> Historique -> PDF)', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      const initialDash = await getPageText(page);
      assert.match(initialDash, /3\s*\/\s*4/);
      assert.match(initialDash, /7\s*\/\s*8/);

      await submitHistoryReading(page, {
        readingDate: '03/12/2026',
        note: 'Relevé hebdomadaire S49 exploitation normale',
        countersByCode: {
          'GTG 1': 76860,
          'GTG 3': 81197,
          'GTG 4': 74875,
          'SDMO 1': 22294,
          'TURBO GTG 1': 76860,
        },
      });

      await goToTab(page, 'dashboard');
      assert.match(await getPageText(page), /03\/12\/2026/);
      await page.reload({ waitUntil: 'domcontentloaded' });

      await goToTab(page, 'history');
      assert.match(await getPageText(page), /Relevé hebdomadaire S49 exploitation normale/);

      const { data } = await readStore(page);
      assert.equal(data.equipments.find((e) => e.code === 'GTG 1').currentHours, 76860);
      assert.equal(data.profile.lastReadingDate, '03/12/2026');

      const dl = await generatePdf(page, downloadsDir);
      assertValidNocibePdf(dl.filePath, {
        requireGanttColors: true,
        requireFamilyAvailability: true,
        requireGammeAndCumul: true,
        expectedPatterns: [/03\/12\/2026/, /3\s*\/\s*4/, /7\s*\/\s*8/, /Prince\s+FAKEYE/i],
      });
    });
  });

  it('T4-02 : Clôture d une révision majeure (GTG 2 & TURBO GTG 2) et remise en service', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      await saveEquipmentUpdates(page, 'GTG 2', {
        status: 'M',
        lastMajorHours: 78496,
        lastMaintenanceDate: '02/12/2026',
        lastMaintenanceGamme: 'Révision 12 000 h (Majeur)',
      });
      await saveEquipmentUpdates(page, 'TURBO GTG 2', {
        status: 'M',
        lastMajorHours: 78496,
        lastMaintenanceDate: '02/12/2026',
        lastMaintenanceGamme: 'Remplacement cartouche 48 000 h',
      });

      await goToEquipmentSubTab(page, 'defects');
      const gtg2Def = findTableRowByCode(page, 'GTG 2').first();
      if ((await gtg2Def.count()) > 0) {
        await gtg2Def.click();
        const modal = page.locator('form.modal, [role="dialog"]').first();
        await selectDefectStatus(modal, 'RESOLU');
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });
      }

      await goToTab(page, 'dashboard');
      const dashTxt = await getPageText(page);
      assert.match(dashTxt, /4\s*\/\s*4/);

      const dl = await generatePdf(page, downloadsDir);
      assertValidNocibePdf(dl.filePath, {
        requireGanttColors: true,
        expectedPatterns: [/4\s*\/\s*4/, /02\/12\/2026/],
      });
    });
  });

  it('T4-03 : Adaptation constructeur sur équipement isolé (SDMO 5) + DA + Gantt + PDF', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      const modal = await openEquipmentModal(page, 'SDMO 5');
      await configureTiersInModal(modal, {
        addTiers: [
          { intervalHours: 6000, gammeLabel: 'Contrôle injecteurs 6 000 h', tierType: 'INTERMEDIATE' },
        ],
      });
      await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
      await modal.waitFor({ state: 'hidden', timeout: 5000 });

      await addOrder(page, {
        daNumber: 'DA 4901',
        designation: 'Jeu injecteurs SDMO 5',
        linkedEquipment: 'SDMO 5',
      });

      await goToTab(page, 'planning');
      const sdmo5Cells = await getGanttRowCellsSummary(page, 'SDMO 5');
      const sdmo1Cells = await getGanttRowCellsSummary(page, 'SDMO 1');
      assert.match(sdmo5Cells.map((c) => `${c.text} ${c.title}`).join(' '), /6\s*000|injecteurs/i);
      assert.doesNotMatch(sdmo1Cells.map((c) => `${c.text} ${c.title}`).join(' '), /injecteurs/i);

      await page.reload({ waitUntil: 'domcontentloaded' });
      const dl = await generatePdf(page, downloadsDir);
      assertValidNocibePdf(dl.filePath, {
        requireGanttColors: true,
        expectedPatterns: [/DA\s*4901/i],
      });
    });
  });

  it('T4-04 : Sauvegarde, sinistre poste navigateur et restauration JSON sur nouveau poste', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      await saveEquipmentUpdates(page, 'GTG 3', {
        lastMajorHours: 81029,
        lastMaintenanceDate: '02/12/2026',
        lastMaintenanceGamme: 'Révision 12 000 h (Majeur)',
      });
      await submitHistoryReading(page, {
        readingDate: '03/12/2026',
        note: 'Relevé avant sinistre',
        countersByCode: { 'GTG 1': 77000 },
      });
      const modal = await openEquipmentModal(page, 'COMP 7B');
      await configureTiersInModal(modal, {
        addTiers: [{ intervalHours: 1000, gammeLabel: 'Entretien 1 000 h (Mineur)', tierType: 'MINOR' }],
      });
      await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
      await modal.waitFor({ state: 'hidden', timeout: 5000 });
      await addDefect(page, { equipmentName: 'LO 4', description: 'Suintement joint LO 4 T4-04' });

      const { filePath } = await exportJson(page, downloadsDir);

      // Simulation sinistre poste navigateur
      await page.evaluate(() => window.localStorage.clear());
      await page.reload({ waitUntil: 'domcontentloaded' });
      assert.equal((await readStore(page)).data.equipments.find((e) => e.code === 'GTG 1').currentHours, 76692);

      // Restauration sur nouveau poste
      await importJson(page, filePath);
      await page.reload({ waitUntil: 'domcontentloaded' });

      const { data } = await readStore(page);
      assert.equal(data.equipments.find((e) => e.code === 'GTG 1').currentHours, 77000);
      assert.ok(data.hourReadings.some((r) => r.note === 'Relevé avant sinistre'));
      assert.ok(data.defects.some((d) => d.description.includes('Suintement joint LO 4 T4-04')));
      assert.ok(data.equipments.find((e) => e.code === 'COMP 7B').maintenanceTiers.some((t) => t.intervalHours === 1000));

      const dl = await generatePdf(page, downloadsDir);
      assertValidNocibePdf(dl.filePath, {
        expectedPatterns: [/Suintement joint LO 4 T4-04/i],
      });
    });
  });

  it('T4-05 : Usage terrain mobile (390x844) en mode sombre par le chef de quart', async () => {
    await runWithContext(browser, server, { viewport: { width: 390, height: 844 } }, async ({ page }) => {
      await toggleTheme(page);
      await assertDarkModeContrast(page);
      await assertNoHorizontalOverflow(page, 2, 't4-05-dash');

      await goToEquipmentSubTab(page, 'equipments');
      assert.ok(await filterEquipmentFamily(page, /Auxiliaire/i));
      assert.ok(await filterEquipmentStatus(page, /Arrêté|À l'arrêt|Hors service/i));
      await addDefect(page, {
        equipmentName: 'CENT 2',
        description: 'Température palier élevée T4-05',
      });

      await goToTab(page, 'planning');
      await assertNoHorizontalOverflow(page, 2, 't4-05-planning');
      await assertStickyColumn(page, 'GTG 1');
      await editGanttCell(page, 'GTG 1', 12, {
        cellType: 'PLANNED',
        label: 'Quart nuit',
        note: 'Observation chef de quart mobile',
      });

      await submitHistoryReading(page, {
        readingDate: '03/12/2026',
        note: 'Relevé terrain mobile T4-05',
        countersByCode: { 'GTG 1': 76810 },
      });

      const { data } = await readStore(page);
      assert.ok(data.defects.some((d) => d.description.includes('Température palier élevée T4-05')));
      assert.ok(data.overrides.some((o) => o.note === 'Observation chef de quart mobile'));
      assert.equal(data.equipments.find((e) => e.code === 'GTG 1').currentHours, 76810);
    });
  });

  it('T4-06 : Audit complet de non-régression métier sur les 37 équipements et cycle multi-années', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      await updatePlantProfile(page, { planningStartYear: 2026, planningEndYear: 2028 });
      await goToTab(page, 'planning');
      const ganttTxt = await getPageText(page);
      assert.doesNotMatch(ganttTxt, /\b81k\b/i);
      assert.doesNotMatch(ganttTxt, /NaN|Infinity|undefined/i);

      // Vérifier sections et cycles clés
      const turboCells = await getGanttRowCellsSummary(page, 'TURBO GTG 1');
      const turboStr = turboCells.map((c) => `${c.text} ${c.title}`).join(' ');
      assert.doesNotMatch(turboStr, /(?<!\d)(?:4|8|16)\s*000\s*h/i);

      await goToEquipmentSubTab(page, 'equipments');
      assert.equal(await page.locator('tbody tr').count(), 37);

      const dl = await generatePdf(page, downloadsDir);
      assertValidNocibePdf(dl.filePath, {
        minPages: 2,
        requireGanttColors: true,
        requireFamilyAvailability: true,
        requireGammeAndCumul: true,
        forbidRaw81k: true,
        forbidCrossGroupKpi: true,
      });
    });
  });
});
