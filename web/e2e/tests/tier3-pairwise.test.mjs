import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startAppServer } from '../helpers/appServer.mjs';
import { cleanE2eTmpRoot, launchHeadlessBrowser } from '../helpers/browser.mjs';
import {
  addDefect,
  addOrder,
  configureTiersInModal,
  editGanttCell,
  exportJson,
  filterEquipmentFamily,
  filterEquipmentStatus,
  findTableRowByCode,
  generatePdf,
  getGanttMonthCellsSummary,
  getGanttRowCellsSummary,
  getPageText,
  goToEquipmentSubTab,
  goToTab,
  hoverGanttCellTooltip,
  importJson,
  normalizeText,
  openEquipmentModal,
  readStore,
  resetDataViaUi,
  runWithContext,
  saveEquipmentUpdates,
  submitHistoryReading,
  toggleTheme,
  updatePlantProfile,
  writeTempJson,
} from '../helpers/appHelpers.mjs';
import {
  assertDarkModeContrast,
  assertNoHorizontalOverflow,
  assertStickyColumn,
} from '../helpers/pageGuard.mjs';
import { assertValidNocibePdf } from '../helpers/pdfAssert.mjs';

describe('Tier 3 — Combinaisons par paires cross-features (16 cas : T3-01..T3-16)', () => {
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

  it('T3-01 : F3 + F5 + F9 (Moteur + Paliers personnalisés + Gantt)', async () => {
    await runWithContext(browser, server, async ({ page }) => {
      const modal = await openEquipmentModal(page, 'GTG 1');
      await configureTiersInModal(modal, {
        updateByIndex: [
          { index: 0, intervalHours: 2500, gammeLabel: 'Entretien 2 500 h (Mineur)' },
          { index: 1, intervalHours: 5000, gammeLabel: 'Entretien 5 000 h (Intermédiaire)' },
        ],
      });
      await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
      await modal.waitFor({ state: 'hidden', timeout: 5000 });

      await goToTab(page, 'planning');
      const gtg1Cells = await getGanttRowCellsSummary(page, 'GTG 1');
      const gtg2Cells = await getGanttRowCellsSummary(page, 'GTG 2');
      assert.match(gtg1Cells.map((c) => `${c.text} ${c.title}`).join(' '), /2\s*500|5\s*000/i);
      assert.doesNotMatch(gtg2Cells.map((c) => `${c.text} ${c.title}`).join(' '), /2\s*500/i);
    });
  });

  it('T3-02 : F3 + F6 + F9 (Moteur + Occurrences + Gantt)', async () => {
    await runWithContext(browser, server, async ({ page }) => {
      await saveEquipmentUpdates(page, 'SDMO 1', { currentHours: 27500 });
      await updatePlantProfile(page, { planningEndYear: 2028 });
      await goToTab(page, 'planning');
      const cells = await getGanttRowCellsSummary(page, 'SDMO 1');
      const combined = cells.map((c) => `${c.text} ${c.title}`).join(' | ');
      assert.match(combined, /Révision\s*8\s*000\s*h/i);
      assert.match(combined, /1re|2e/i);
    });
  });

  it('T3-03 : F4 + F8 + F10 (Gamme/Cumul + Dashboard + Équipements sur GTG 3)', async () => {
    await runWithContext(browser, server, async ({ page }) => {
      const dashRow = normalizeText(
        await findTableRowByCode(page, 'GTG 3').first().innerText()
      );
      await goToEquipmentSubTab(page, 'equipments');
      const eqRow = normalizeText(
        await findTableRowByCode(page, 'GTG 3').first().innerText()
      );
      assert.doesNotMatch(dashRow, /\b81k\b/i);
      assert.doesNotMatch(eqRow, /\b81k\b/i);
      assert.match(dashRow, /81\s*029\s*h/);
      assert.match(eqRow, /81\s*029\s*h/);
    });
  });

  it('T3-04 : F7 + F8 + F9 (Synchro Gantt Fait -> Dashboard)', async () => {
    await runWithContext(browser, server, async ({ page }) => {
      await editGanttCell(page, 'GTG 4', 11, {
        cellType: 'DONE',
        label: 'Révision 12k',
        note: 'Révision majeure clôturée T3-04',
      });
      await goToTab(page, 'dashboard');
      const rowTxt = normalizeText(
        await findTableRowByCode(page, 'GTG 4').first().innerText()
      );
      assert.match(rowTxt, /Entretien\s*3\s*000\s*h/i);
    });
  });

  it('T3-05 : F7 + F10 + F8 (Équipements SDMO 4 remis en marche -> Dashboard)', async () => {
    await runWithContext(browser, server, async ({ page }) => {
      await saveEquipmentUpdates(page, 'SDMO 4', {
        status: 'M',
        fixedCounter: false,
        monthlyAvgHours: 667,
      });
      await goToTab(page, 'dashboard');
      const dashTxt = await getPageText(page);
      assert.match(dashTxt, /8\s*\/\s*8.*en marche/i);
    });
  });

  it('T3-06 : F12 + F3 + F8 (Historique -> Moteur -> Dashboard)', async () => {
    await runWithContext(browser, server, async ({ page }) => {
      await submitHistoryReading(page, {
        readingDate: '03/12/2026',
        note: 'Relevé seuil exact SDMO 6',
        countersByCode: { 'SDMO 6': 25969 },
      });
      await goToTab(page, 'dashboard');
      const rowTxt = normalizeText(
        await findTableRowByCode(page, 'SDMO 6').first().innerText()
      );
      assert.match(rowTxt, /Révision\s*8\s*000\s*h/i);
      assert.match(rowTxt, /0\s*h/);
    });
  });

  it('T3-07 : F12 + F9 + F11 (Historique -> Gantt -> PDF)', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      await submitHistoryReading(page, {
        readingDate: '10/12/2026',
        note: 'Relevé T3-07',
        countersByCode: { 'GTG 1': 77500 },
      });
      await goToTab(page, 'planning');
      assert.match(await getPageText(page), /77\s*500\s*h/);
      const dl = await generatePdf(page, downloadsDir);
      assertValidNocibePdf(dl.filePath, {
        requireGanttColors: true,
        expectedPatterns: [/10\/12\/2026/],
      });
    });
  });

  it('T3-08 : F5 + F7 + F11 (Paliers perso HFO 2 -> Synchro -> PDF)', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      const modal = await openEquipmentModal(page, 'HFO 2');
      await configureTiersInModal(modal, {
        addTiers: [{ intervalHours: 1000, gammeLabel: 'Remplacement joints 1 000 h', tierType: 'MINOR' }],
      });
      await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
      await modal.waitFor({ state: 'hidden', timeout: 5000 });

      const dl = await generatePdf(page, downloadsDir);
      assertValidNocibePdf(dl.filePath, {
        requireGanttColors: true,
        expectedPatterns: [/HFO 2/i],
      });
    });
  });

  it('T3-09 : F10 + F11 (DA/LC + Défauts -> PDF)', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      await addOrder(page, {
        daNumber: 'DA 4555',
        lcNumber: 'LC900',
        designation: 'Kit roulements turbo',
        linkedEquipment: 'TURBO GTG 1',
      });
      await addDefect(page, {
        equipmentName: 'TURBO GTG 1',
        description: 'Fuite étanchéité échappement T3-09',
      });
      const dl = await generatePdf(page, downloadsDir);
      assertValidNocibePdf(dl.filePath, {
        expectedPatterns: [/DA\s*4555/i, /LC900/i, /Fuite étanchéité échappement T3-09/i],
      });
    });
  });

  it('T3-10 : F2 + F1 + F12 (Export/Import JSON + Persistance + Historique)', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      await submitHistoryReading(page, {
        readingDate: '03/12/2026',
        note: 'Relevé T3-10',
        countersByCode: { 'GTG 1': 76999 },
      });
      const modal = await openEquipmentModal(page, 'SDMO 2');
      await configureTiersInModal(modal, {
        updateByIndex: [{ index: 0, intervalHours: 1800, gammeLabel: 'Entretien 1 800 h (Mineur)' }],
      });
      await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
      await modal.waitFor({ state: 'hidden', timeout: 5000 });

      const { filePath } = await exportJson(page, downloadsDir);
      await resetDataViaUi(page);
      await importJson(page, filePath);
      await page.reload({ waitUntil: 'domcontentloaded' });

      const { data } = await readStore(page);
      assert.equal(data.equipments.find((e) => e.code === 'GTG 1').currentHours, 76999);
      assert.ok(data.hourReadings.some((r) => r.note === 'Relevé T3-10'));
      assert.ok(data.equipments.find((e) => e.code === 'SDMO 2').maintenanceTiers.some((t) => t.intervalHours === 1800));
    });
  });

  it('T3-11 : F2 + F11 (Import JSON -> PdfReportPage sync immédiate -> PDF)', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      const { json } = await exportJson(page, downloadsDir);
      const modified = {
        ...json,
        profile: { ...json.profile, plantName: 'NOCIBE IMPORT SYNC T3-11' },
        defects: [
          ...json.defects,
          {
            id: 'def_t3_11',
            orderNumber: 99,
            equipmentName: 'SDMO 8',
            description: 'Défaut importé T3-11',
            service: 'Service Mécanique',
            observation: '',
            status: 'OUVERT',
            observedDate: '02/12/2026',
          },
        ],
      };
      const filePath = writeTempJson(downloadsDir, 'sync-t3-11.json', modified);
      await importJson(page, filePath);
      const dl = await generatePdf(page, downloadsDir);
      assertValidNocibePdf(dl.filePath, {
        expectedPatterns: [/NOCIBE IMPORT SYNC T3-11/i, /Défaut importé T3-11/i],
      });
    });
  });

  it('T3-12 : F10 (Thème sombre) + F9 (Gantt sticky + infobulle)', async () => {
    await runWithContext(browser, server, { viewport: { width: 900, height: 800 } }, async ({ page }) => {
      await toggleTheme(page);
      await goToTab(page, 'planning');
      await assertDarkModeContrast(page);
      await assertStickyColumn(page, 'GTG 1');
      const monthCells = await getGanttMonthCellsSummary(page, 'GTG 1');
      const plannedCell = (monthCells || []).find((c) => c.text && c.text !== '—');
      if (plannedCell) {
        const tip = await hoverGanttCellTooltip(page, 'GTG 1', plannedCell.monthIndex1Based);
        assert.ok(tip.length > 0);
      }
    });
  });

  it('T3-13 : F10 (Mobile 390x844) + F8 + F12 (Dashboard KPIs + Relevé hebdo)', async () => {
    await runWithContext(browser, server, { viewport: { width: 390, height: 844 } }, async ({ page }) => {
      await assertNoHorizontalOverflow(page, 2, 't3-13-dash');
      assert.match(await getPageText(page), /3\s*\/\s*4/);
      await submitHistoryReading(page, {
        readingDate: '03/12/2026',
        note: 'Relevé mobile T3-13',
        countersByCode: { 'GTG 1': 76888 },
      });
      await assertNoHorizontalOverflow(page, 2, 't3-13-history');
      assert.match(await getPageText(page), /Relevé mobile T3-13/);
    });
  });

  it('T3-14 : F10 (Mobile 390x844) + F9 (Gantt sticky dans conteneur scrollable)', async () => {
    await runWithContext(browser, server, { viewport: { width: 390, height: 844 } }, async ({ page }) => {
      await goToTab(page, 'planning');
      await assertNoHorizontalOverflow(page, 2, 't3-14-gantt-mobile');
      await assertStickyColumn(page, 'GTG 1');
    });
  });

  it('T3-15 : F6 + F4 + F11 (Occurrences + Gamme/Cumul cohérents UI et PDF)', async () => {
    await runWithContext(browser, server, async ({ page, downloadsDir }) => {
      const dashRow = normalizeText(
        await findTableRowByCode(page, 'GTG 1').first().innerText()
      );
      assert.match(dashRow, /Entretien\s*3\s*000\s*h\s*\(Mineur\)/i);
      const dl = await generatePdf(page, downloadsDir);
      assertValidNocibePdf(dl.filePath, {
        requireGammeAndCumul: true,
        forbidRaw81k: true,
        expectedPatterns: [/Entretien\s*3\s*000\s*h/i],
      });
    });
  });

  it('T3-16 : F1 + F7 + F10 (37 équipements + Filtres + Persistance)', async () => {
    await runWithContext(browser, server, async ({ page }) => {
      await goToEquipmentSubTab(page, 'equipments');
      assert.ok(await filterEquipmentFamily(page, /Auxiliaire/i));
      await saveEquipmentUpdates(page, 'LO 3', { currentHours: 31111 });
      assert.ok(await filterEquipmentStatus(page, /Arrêté|À l'arrêt|Hors service/i));
      await page.reload({ waitUntil: 'domcontentloaded' });
      const { data } = await readStore(page);
      assert.equal(data.equipments.length, 37);
      assert.equal(data.equipments.find((e) => e.code === 'LO 3').currentHours, 31111);
    });
  });
});
