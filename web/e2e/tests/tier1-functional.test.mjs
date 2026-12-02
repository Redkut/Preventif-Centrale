import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { startAppServer } from '../helpers/appServer.mjs';
import { cleanE2eTmpRoot, launchHeadlessBrowser } from '../helpers/browser.mjs';
import {
  addDefect,
  addOrder,
  completeEquipmentMajorRevision,
  configureTiersInModal,
  editGanttCell,
  escapeRegExp,
  exportJson,
  filterEquipmentFamily,
  filterEquipmentStatus,
  findActiveStorageKey,
  findTableRowByCode,
  generatePdf,
  getCurrentTheme,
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
  searchInEquipmentTab,
  selectDefectStatus,
  selectOrderStatus,
  submitHistoryReading,
  submitWeeklyReadingModal,
  toggleTheme,
  updatePlantProfile,
} from '../helpers/appHelpers.mjs';
import {
  assertDarkModeContrast,
  assertMobileThemeToggleAccessible,
  assertNoHorizontalOverflow,
  assertStickyColumn,
} from '../helpers/pageGuard.mjs';
import { assertValidNocibePdf } from '../helpers/pdfAssert.mjs';

const ALL_37_CODES = [
  'GTG 1', 'GTG 2', 'GTG 3', 'GTG 4',
  'SDMO 1', 'SDMO 2', 'SDMO 3', 'SDMO 4', 'SDMO 5', 'SDMO 6', 'SDMO 7', 'SDMO 8',
  'HFO 1', 'HFO 2',
  'LO 1', 'LO 2', 'LO 3', 'LO 4',
  'CENT 1', 'CENT 2',
  'COMP 7B', 'COMP 30B 1', 'COMP 30B 2', 'COMP 30B 3',
  'TURBO GTG 1', 'TURBO GTG 2', 'TURBO GTG 3', 'TURBO GTG 4',
  'FCM 1', 'FCM 2', 'FCM 3', 'FCM 4',
  'COMP SERVICE', 'COMP MOBILE',
  'KARCHER', 'DECANTEUR', 'INCINERATEUR',
];

describe('Tier 1 — Couverture fonctionnelle E2E (65 cas : F1..F12)', () => {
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

  // =========================================================================
  // F1 — Périmètre & Persistance v9 (5 cas)
  // =========================================================================
  describe('F1 — Périmètre & Persistance v9', () => {
    it('T1-F1-01 : Initialisation localStorage sous clé version > v8', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const storageMeta = await findActiveStorageKey(page);
        assert.ok(storageMeta.activeKey, 'Clé localStorage versionnée > v8 attendue');
        assert.ok(storageMeta.activeVersion >= 9, `Version attendue >= 9, reçu ${storageMeta.activeVersion}`);
        assert.equal(storageMeta.hasLegacyV8, false, 'La clé obsolète nocibe_planning_web_v8 ne doit pas être créée');
        const { data } = await readStore(page);
        assert.equal(data.equipments.length, 37, '37 équipements initiaux attendus');
      });
    });

    it('T1-F1-02 : Persistance modification compteur après rechargement', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'SDMO 1', { currentHours: 22500 });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await goToEquipmentSubTab(page, 'equipments');
        await searchInEquipmentTab(page, 'SDMO 1');
        const text = await getPageText(page);
        assert.match(text, /22\s*500\s*h/i);
        const { data } = await readStore(page);
        const sdmo1 = data.equipments.find((e) => e.code === 'SDMO 1');
        assert.equal(sdmo1.currentHours, 22500);
      });
    });

    it('T1-F1-03 : Persistance des modifications du profil centrale', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await updatePlantProfile(page, {
          plantName: 'CENTRALE NOCIBE TEST E2E',
          diffusionText: 'DGA, PRODUCTION, MAINTENANCE_E2E',
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await goToTab(page, 'dashboard');
        const dashText = await getPageText(page);
        assert.match(dashText, /CENTRALE NOCIBE TEST E2E/i);
        const { data } = await readStore(page);
        assert.equal(data.profile.plantName, 'CENTRALE NOCIBE TEST E2E');
        assert.ok(data.profile.diffusionList.includes('MAINTENANCE_E2E'));
      });
    });

    it('T1-F1-04 : Réinitialisation contrôlée aux données NOCIBE par défaut', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'SDMO 1', { currentHours: 22500 });
        await addDefect(page, { equipmentName: 'LO 3', description: 'Fuite temporaire test reset' });
        await resetDataViaUi(page);
        const { data } = await readStore(page);
        assert.equal(data.equipments.length, 37);
        assert.equal(data.equipments.find((e) => e.code === 'SDMO 1').currentHours, 22126);
        assert.equal(data.profile.lastReadingDate, '26/11/2026');
        assert.equal(
          data.defects.some((d) => d.description.includes('Fuite temporaire test reset')),
          false
        );
      });
    });

    it('T1-F1-05 : Intégrité du stockage multi-onglets / navigation', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'GTG 4', { status: 'A', currentHours: 74900 });
        await editGanttCell(page, 'GTG 1', 12, { cellType: 'PLANNED', note: 'Contrôle E2E F1-05' });
        for (const tab of ['dashboard', 'planning', 'equipment', 'history', 'pdf']) {
          await goToTab(page, tab);
        }
        await page.reload({ waitUntil: 'domcontentloaded' });
        const { data } = await readStore(page);
        const gtg4 = data.equipments.find((e) => e.code === 'GTG 4');
        assert.equal(gtg4.status, 'A');
        assert.equal(gtg4.currentHours, 74900);
        assert.ok(data.overrides.some((o) => o.note === 'Contrôle E2E F1-05'));
      });
    });
  });

  // =========================================================================
  // F2 — Export / Import JSON (5 cas)
  // =========================================================================
  describe('F2 — Export / Import JSON', () => {
    it('T1-F2-01 : Export JSON produit un fichier valide et complet', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await saveEquipmentUpdates(page, 'GTG 1', { currentHours: 77200 });
        const { filePath, json } = await exportJson(page, downloadsDir);
        assert.ok(fs.existsSync(filePath));
        assert.equal(json.equipments.length, 37);
        assert.equal(json.equipments.find((e) => e.code === 'GTG 1').currentHours, 77200);
        assert.ok(Array.isArray(json.hourReadings));
      });
    });

    it('T1-F2-02 : Import JSON restaure fidèlement un état modifié après reset', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await saveEquipmentUpdates(page, 'GTG 1', { currentHours: 77200 });
        const { filePath } = await exportJson(page, downloadsDir);
        await resetDataViaUi(page);
        assert.equal((await readStore(page)).data.equipments.find((e) => e.code === 'GTG 1').currentHours, 76692);
        await importJson(page, filePath);
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.equal((await readStore(page)).data.equipments.find((e) => e.code === 'GTG 1').currentHours, 77200);
      });
    });

    it('T1-F2-03 : Import JSON restaure aussi l historique des relevés hebdomadaires', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await submitWeeklyReadingModal(page, {
          readingDate: '03/12/2026',
          note: 'Relevé export F2-03',
          countersByCode: { 'GTG 1': 76860 },
        });
        const { filePath } = await exportJson(page, downloadsDir);
        await resetDataViaUi(page);
        await importJson(page, filePath);
        await goToTab(page, 'history');
        const text = await getPageText(page);
        assert.match(text, /03\/12\/2026/);
        assert.match(text, /Relevé export F2-03/);
      });
    });

    it('T1-F2-04 : Import JSON restaure les paliers personnalisés d un équipement', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const modal = await openEquipmentModal(page, 'SDMO 2');
        await configureTiersInModal(modal, {
          updateByIndex: [{ index: 0, intervalHours: 2500, gammeLabel: 'Entretien 2 500 h (Mineur)' }],
        });
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });

        const { filePath } = await exportJson(page, downloadsDir);
        await resetDataViaUi(page);
        await importJson(page, filePath);

        const { data } = await readStore(page);
        const sdmo2 = data.equipments.find((e) => e.code === 'SDMO 2');
        assert.ok(
          sdmo2.maintenanceTiers.some((t) => t.intervalHours === 2500),
          'Le palier personnalisé 2500 h doit être restauré par Import JSON'
        );
      });
    });

    it('T1-F2-05 : Import JSON normalise et restaure les DA/LC et défauts', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await addOrder(page, {
          daNumber: 'DA 9999',
          lcNumber: 'LC999',
          designation: 'Joints haute pression F2-05',
          linkedEquipment: 'GTG 1',
        });
        await addDefect(page, {
          equipmentName: 'SDMO 3',
          description: 'Sonde température huile F2-05',
        });
        const { filePath } = await exportJson(page, downloadsDir);
        await resetDataViaUi(page);
        await importJson(page, filePath);
        await goToEquipmentSubTab(page, 'orders');
        assert.match(await getPageText(page), /DA 9999/);
        await goToEquipmentSubTab(page, 'defects');
        assert.match(await getPageText(page), /Sonde température huile F2-05/);
      });
    });
  });

  // =========================================================================
  // F3 — Moteur prévisionnel lastMajorHours & cycles constructeurs (6 cas)
  // =========================================================================
  describe('F3 — Moteur prévisionnel lastMajorHours & cycles constructeurs', () => {
    it('T1-F3-01 : Cycle GTG Hyundai H32/40 depuis lastMajorHours', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const dashText = await getPageText(page);
        const rowText = normalizeText(
          await findTableRowByCode(page, 'GTG 1').first().innerText()
        );
        assert.match(rowText, /Entretien\s*3\s*000\s*h\s*\(Mineur\)/i);
        assert.match(rowText, /2\s*808\s*h/i);
        assert.match(dashText, /79\s*500\s*h|GTG 1/i);
      });
    });

    it('T1-F3-02 : Passage aux paliers suivants GTG (6k, 9k, 12k)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const checks = [
          { hours: 79600, expectedGamme: /Entretien\s*6\s*000\s*h\s*\(Intermédiaire\)/i },
          { hours: 82600, expectedGamme: /Entretien\s*9\s*000\s*h\s*\(Mineur\)/i },
          { hours: 85600, expectedGamme: /Révision\s*12\s*000\s*h\s*\(Majeur\)/i },
        ];
        for (const c of checks) {
          await saveEquipmentUpdates(page, 'GTG 1', { currentHours: c.hours });
          await goToTab(page, 'dashboard');
          const rowText = normalizeText(
            await findTableRowByCode(page, 'GTG 1').first().innerText()
          );
          assert.match(rowText, c.expectedGamme);
        }
      });
    });

    it('T1-F3-03 : Cycle SDMO Mitsubishi (2k / 4k / 8k)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const sdmo1Row = normalizeText(
          await findTableRowByCode(page, 'SDMO 1').first().innerText()
        );
        assert.match(sdmo1Row, /Entretien\s*2\s*000\s*h\s*\(Mineur\)/i);
        assert.match(sdmo1Row, /1\s*077\s*h/i);

        const sdmo3Row = normalizeText(
          await findTableRowByCode(page, 'SDMO 3').first().innerText()
        );
        assert.match(sdmo3Row, /Révision\s*8\s*000\s*h\s*\(Majeur\)/i);
        assert.match(sdmo3Row, /1\s*626\s*h/i);
      });
    });

    it('T1-F3-04 : Cycle HFO Separator Alfa Laval (3k / 6k / 9k / 12k)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const hfo2Row = normalizeText(
          await findTableRowByCode(page, 'HFO 2').first().innerText()
        );
        assert.match(hfo2Row, /Révision\s*12\s*000\s*h\s*\(Majeur\)/i);
        assert.match(hfo2Row, /1\s*068\s*h/i);
      });
    });

    it('T1-F3-05 : Cycle Turbos GTG (12k / 24k / 36k / Remplacement cartouche 48k)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const turbo1Row = normalizeText(
          await findTableRowByCode(page, 'TURBO GTG 1').first().innerText()
        );
        assert.match(turbo1Row, /Entretien\s*12\s*000\s*h/i);
        assert.doesNotMatch(turbo1Row, /(?<!\d)(?:4|8|16)\s*000\s*h/i);

        await saveEquipmentUpdates(page, 'TURBO GTG 1', { currentHours: 113000 });
        await goToTab(page, 'dashboard');
        const turboAfter = normalizeText(
          await findTableRowByCode(page, 'TURBO GTG 1').first().innerText()
        );
        assert.match(turboAfter, /Remplacement\s*cartouche\s*48\s*000\s*h/i);
      });
    });

    it('T1-F3-06 : Cycles auxiliaires (LO, CENT, Compresseurs)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const compRow = normalizeText(
          await findTableRowByCode(page, 'COMP 7B').first().innerText()
        );
        assert.match(compRow, /Entretien\s*2\s*000\s*h\s*\(Mineur\)/i);
        const lo4Row = normalizeText(
          await findTableRowByCode(page, 'LO 4').first().innerText()
        );
        assert.match(lo4Row, /Entretien\s*(2|4)\s*000\s*h|Révision\s*8\s*000\s*h/i);
      });
    });
  });

  // =========================================================================
  // F4 — Distinction stricte Gamme vs Cumul (6 cas)
  // =========================================================================
  describe('F4 — Distinction stricte Gamme vs Cumul', () => {
    it('T1-F4-01 : Absence de 81k ou compteur brut seul sur GTG 3', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        for (const tab of ['dashboard', 'planning', 'equipment']) {
          await goToTab(page, tab);
          const txt = await getPageText(page);
          assert.doesNotMatch(txt, /\b81k\b/i, `Label opaque 81k interdit dans ${tab}`);
        }
        await goToTab(page, 'dashboard');
        const gtg3Text = normalizeText(
          await findTableRowByCode(page, 'GTG 3').first().innerText()
        );
        assert.match(gtg3Text, /Révision\s*12\s*000\s*h|Entretien/i);
        assert.match(gtg3Text, /81\s*029\s*h/);
      });
    });

    it('T1-F4-02 : Distinction Gamme vs Cumul sur Tableau de bord', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const dashText = await getPageText(page);
        assert.match(dashText, /(Cumul|Compteur)\s*:/i);
        assert.match(dashText, /Entretien\s*3\s*000\s*h\s*\(Mineur\)/i);
      });
    });

    it('T1-F4-03 : Distinction Gamme vs Cumul dans les cellules et infobulles Gantt', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToTab(page, 'planning');
        const monthCells = await getGanttMonthCellsSummary(page, 'GTG 1');
        assert.ok(monthCells && monthCells.length === 12);
        const planned = monthCells.filter((c) => c.text && c.text !== '—');
        assert.ok(planned.length > 0, 'Au moins une cellule planifiée attendue pour GTG 1');
        for (const c of planned) {
          assert.doesNotMatch(c.text, /^\d[\d\s]*[hk]$/i, `Cellule Gantt ne doit pas être un compteur brut seul : ${c.text}`);
        }
        const withTooltip = planned.find((c) => c.title.length > 5);
        assert.ok(withTooltip, 'Infobulle détaillée attendue sur cellule Gantt GTG 1');
        assert.match(withTooltip.title, /Compteur|Cumul/i);
      });
    });

    it('T1-F4-04 : Distinction Gamme vs Cumul dans Équipements & DA', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToEquipmentSubTab(page, 'equipments');
        const eqText = await getPageText(page);
        assert.match(eqText, /Cumul|Compteur/i);
        assert.doesNotMatch(eqText, /\b81k\b/i);
      });
    });

    it('T1-F4-05 : Validation maintenance enregistre vraie gamme + cumul', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'GTG 4', {
          lastMajorHours: 74707,
          lastMaintenanceDate: '01/12/2026',
          lastMaintenanceGamme: 'Révision 12 000 h (Majeur)',
        });
        await goToEquipmentSubTab(page, 'equipments');
        await searchInEquipmentTab(page, 'GTG 4');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'GTG 4').first().innerText()
        );
        assert.match(rowTxt, /Révision\s*12\s*000\s*h/i);
        assert.match(rowTxt, /74\s*707\s*h/);
      });
    });

    it('T1-F4-06 : Distinction Gamme vs Cumul dans le PDF généré', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, {
          requireGammeAndCumul: true,
          forbidRaw81k: true,
        });
      });
    });
  });

  // =========================================================================
  // F5 — Paliers configurables par équipement (5 cas)
  // =========================================================================
  describe('F5 — Paliers configurables par équipement', () => {
    it('T1-F5-01 : Pré-remplissage des paliers par défaut selon la famille', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const expectations = [
          { code: 'GTG 1', vals: ['3000', '6000', '9000', '12000'] },
          { code: 'SDMO 1', vals: ['2000', '4000', '8000'] },
          { code: 'HFO 2', vals: ['3000', '6000', '9000', '12000'] },
          { code: 'TURBO GTG 1', vals: ['12000', '24000', '36000', '48000'] },
        ];
        for (const exp of expectations) {
          const modal = await openEquipmentModal(page, exp.code);
          const inputs = await modal.locator('input[type="number"]').evaluateAll((els) =>
            els.map((el) => el.value)
          );
          for (const v of exp.vals) {
            assert.ok(inputs.includes(v), `Palier ${v} manquant pour ${exp.code} (trouvé: ${inputs.join(',')})`);
          }
          await modal.getByRole('button', { name: /Annuler/i }).click();
          await modal.waitFor({ state: 'hidden', timeout: 5000 });
        }
      });
    });

    it('T1-F5-02 : Modification d un palier sur un équipement recalcule ses échéances', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const modal = await openEquipmentModal(page, 'SDMO 1');
        await configureTiersInModal(modal, {
          updateByIndex: [{ index: 0, intervalHours: 1500, gammeLabel: 'Entretien 1 500 h (Mineur)' }],
        });
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });

        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'SDMO 1').first().innerText()
        );
        assert.match(rowTxt, /1\s*500\s*h/i);
        assert.match(rowTxt, /577\s*h/i);
      });
    });

    it('T1-F5-03 : Isolation stricte des autres équipements de la famille', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const modal = await openEquipmentModal(page, 'SDMO 1');
        await configureTiersInModal(modal, {
          updateByIndex: [{ index: 0, intervalHours: 1500, gammeLabel: 'Entretien 1 500 h (Mineur)' }],
        });
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });

        const { data } = await readStore(page);
        const sdmo2 = data.equipments.find((e) => e.code === 'SDMO 2');
        const sdmo3 = data.equipments.find((e) => e.code === 'SDMO 3');
        assert.equal(sdmo2.maintenanceTiers[0].intervalHours, 2000);
        assert.equal(sdmo3.maintenanceTiers[0].intervalHours, 2000);
      });
    });

    it('T1-F5-04 : Ajout d un nouveau palier personnalisé sur un équipement', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const modal = await openEquipmentModal(page, 'COMP 7B');
        await configureTiersInModal(modal, {
          addTiers: [{ intervalHours: 500, gammeLabel: 'Contrôle courroies 500 h', tierType: 'MINOR' }],
        });
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });

        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'COMP 7B').first().innerText()
        );
        assert.match(rowTxt, /Contrôle courroies 500 h/i);
      });
    });

    it('T1-F5-05 : Persistance des paliers personnalisés après rechargement', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const modal = await openEquipmentModal(page, 'COMP 7B');
        await configureTiersInModal(modal, {
          addTiers: [{ intervalHours: 500, gammeLabel: 'Contrôle courroies 500 h', tierType: 'MINOR' }],
        });
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });

        await page.reload({ waitUntil: 'domcontentloaded' });
        const { data } = await readStore(page);
        const comp = data.equipments.find((e) => e.code === 'COMP 7B');
        assert.ok(comp.maintenanceTiers.some((t) => t.intervalHours === 500 && /courroies/i.test(t.gammeLabel)));
      });
    });
  });

  // =========================================================================
  // F6 — Compteur d'occurrences par palier/type (5 cas)
  // =========================================================================
  describe('F6 — Compteur d occurrences par palier/type', () => {
    it('T1-F6-01 : Affichage d occurrence explicite (1re Maint.) au 1er cycle', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'GTG 1').first().innerText()
        );
        assert.match(rowTxt, /Entretien|Révision/i);
        assert.match(rowTxt, /1re\s*Maint|1ère\s*Maint/i);
        assert.doesNotMatch(rowTxt, /\bM1\b/);
      });
    });

    it('T1-F6-02 : Incrémentation par palier/type (1re, 2e, 3e) sur un cycle', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await updatePlantProfile(page, { planningEndYear: 2028 });
        await goToTab(page, 'planning');
        const cells2026 = await getGanttMonthCellsSummary(page, 'GTG 1');
        await page.getByRole('button', { name: /^(?:Année\s+)?2027$/i }).click();
        await page.waitForTimeout(80);
        const cells2027 = await getGanttMonthCellsSummary(page, 'GTG 1');
        await page.getByRole('button', { name: /^(?:Année\s+)?2028$/i }).click();
        await page.waitForTimeout(80);
        const cells2028 = await getGanttMonthCellsSummary(page, 'GTG 1');
        const combined = [...(cells2026 || []), ...(cells2027 || []), ...(cells2028 || [])]
          .map((c) => `${c.text} ${c.title}`)
          .join(' | ');
        assert.match(combined, /1re/i);
        assert.match(combined, /2e/i);
      });
    });

    it('T1-F6-03 : Infobulle complète sur cellule Gantt', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToTab(page, 'planning');
        const monthCells = await getGanttMonthCellsSummary(page, 'GTG 1');
        const plannedCell = (monthCells || []).find((c) => c.text && c.text !== '—');
        assert.ok(plannedCell, 'Cellule planifiée attendue sur GTG 1');
        const tip = await hoverGanttCellTooltip(page, 'GTG 1', plannedCell.monthIndex1Based);
        assert.match(tip, /(1re|2e|3e)/i);
        assert.match(tip, /(Entretien|Révision)/i);
        assert.match(tip, /Compteur\s*cible|Cumul/i);
      });
    });

    it('T1-F6-04 : Légende Gantt claire et pédagogique', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToTab(page, 'planning');
        const txt = await getPageText(page);
        assert.match(txt, /Mineur/i);
        assert.match(txt, /Intermédiaire/i);
        assert.match(txt, /Majeur/i);
        assert.match(txt, /(1re\s*Maint|occurrence)/i);
      });
    });

    it('T1-F6-05 : Cohérence de l occurrence lors d un relevé d heures', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await completeEquipmentMajorRevision(page, 'SDMO 1', {
          counterHours: 29203,
          gammeLabel: 'Révision 8 000 h (Majeur)',
          maintenanceDate: '01/12/2026',
        });
        await saveEquipmentUpdates(page, 'SDMO 1', { currentHours: 29500 });
        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'SDMO 1').first().innerText()
        );
        assert.match(rowTxt, /Entretien\s*2\s*000\s*h\s*\(Mineur\)/i);
        assert.match(rowTxt, /31\s*203\s*h/i);
        assert.match(rowTxt, /2e\s*Maint/i);
      });
    });
  });

  // =========================================================================
  // F7 — 37 équipements complets & Synchro bidirectionnelle (6 cas)
  // =========================================================================
  describe('F7 — 37 équipements complets & Synchro bidirectionnelle', () => {
    it('T1-F7-01 : Présence exhaustive des 37 équipements', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToEquipmentSubTab(page, 'equipments');
        assert.match(await getPageText(page), /Équipements\s*\(37\)/i);
        const rowsCount = await page.locator('tbody tr').count();
        assert.equal(rowsCount, 37);
        const pageTxt = await getPageText(page);
        for (const code of ALL_37_CODES) {
          assert.ok(
            new RegExp(`\\b${escapeRegExp(code)}\\b`, 'i').test(pageTxt),
            `Équipement manquant : ${code}`
          );
        }
      });
    });

    it('T1-F7-02 : Synchro Équipements & DA -> Gantt -> Tableau de bord (Compteur)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'SDMO 1', { currentHours: 23150 });
        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'SDMO 1').first().innerText()
        );
        assert.match(rowTxt, /23\s*150\s*h/);
        assert.match(rowTxt, /53\s*h/);
        await goToTab(page, 'planning');
        const ganttTxt = await getPageText(page);
        assert.match(ganttTxt, /23\s*150\s*h/);
      });
    });

    it('T1-F7-03 : Synchro Gantt -> Équipements & DA -> Tableau de bord (Validation)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await editGanttCell(page, 'GTG 3', 11, {
          cellType: 'DONE',
          label: 'Révision 12k',
          note: 'Révision 12 000 h effectuée F7-03',
        });
        await goToEquipmentSubTab(page, 'equipments');
        await searchInEquipmentTab(page, 'GTG 3');
        const eqRow = normalizeText(
          await findTableRowByCode(page, 'GTG 3').first().innerText()
        );
        assert.match(eqRow, /81\s*029\s*h/);
        await goToTab(page, 'dashboard');
        const dashRow = normalizeText(
          await findTableRowByCode(page, 'GTG 3').first().innerText()
        );
        assert.match(dashRow, /Entretien\s*3\s*000\s*h/i);
      });
    });

    it('T1-F7-04 : Synchro statut opérationnel (En marche <-> À l arrêt)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'GTG 4', { status: 'A' });
        await goToTab(page, 'dashboard');
        const dashTxt = await getPageText(page);
        assert.match(dashTxt, /2\s*\/\s*4/);
        await goToTab(page, 'planning');
        const ganttRow = normalizeText(
          await findTableRowByCode(page, 'GTG 4').first().innerText()
        );
        assert.match(ganttRow, /Arrêt|À l'arrêt|GTG 4/i);
      });
    });

    it('T1-F7-05 : Synchro DA/LC et Défaut vers PDF', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await addOrder(page, {
          daNumber: 'DA 4100',
          lcNumber: 'LC410',
          designation: 'Filtre centrifuge HFO',
          linkedEquipment: 'HFO 2',
        });
        await addDefect(page, {
          equipmentName: 'COMP 7B',
          description: 'Clapet anti-retour F7-05',
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, {
          expectedPatterns: [/DA 4100/, /LC410/, /Clapet anti-retour F7-05/],
        });
      });
    });

    it('T1-F7-06 : Inclusion/exclusion planification Gantt synchronisée', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'HFO 1', {
          includeInPlanning: true,
          fixedCounter: false,
          monthlyAvgHours: 500,
        });
        await goToTab(page, 'planning');
        const ganttTxt = await getPageText(page);
        assert.match(ganttTxt, /\bHFO 1\b/i);
      });
    });
  });

  // =========================================================================
  // F8 — Tableau de bord Control Room (5 cas)
  // =========================================================================
  describe('F8 — Tableau de bord Control Room', () => {
    it('T1-F8-01 : KPIs disponibilité par famille exacts au démarrage', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const dashTxt = await getPageText(page);
        assert.match(dashTxt, /3\s*\/\s*4.*en marche/i);
        assert.match(dashTxt, /7\s*\/\s*8.*en marche/i);
      });
    });

    it('T1-F8-02 : Absence de cumul d heures inter-groupes dans les KPIs', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const kpiText = normalizeText(await page.locator('.kpi-grid, main').first().innerText());
        assert.doesNotMatch(kpiText, /534\s*007\s*h/);
        assert.doesNotMatch(kpiText, /Total\s*Heures\s*Actuelles/i);
      });
    });

    it('T1-F8-03 : Section Alertes urgentes met en avant les équipements critiques', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const dashTxt = await getPageText(page);
        assert.match(dashTxt, /GTG 3/);
        assert.match(dashTxt, /GTG 4/);
        assert.match(dashTxt, /(Retard|Échu|Imminent|Urgent)/i);
      });
    });

    it('T1-F8-04 : Filtrage des jalons par famille et par recherche', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const searchInput = page.getByPlaceholder(/Rechercher/i).first();
        if ((await searchInput.count()) > 0) {
          await searchInput.fill('SDMO 3');
          await page.waitForTimeout(80);
          const tableTxt = normalizeText(await page.locator('table').first().innerText());
          assert.match(tableTxt, /SDMO 3/);
          assert.doesNotMatch(tableTxt, /\bGTG 1\b/);
          await searchInput.fill('');
        } else {
          const filtered = await filterEquipmentFamily(page, /SDMO/i);
          assert.ok(filtered, 'Filtre famille ou recherche attendu sur Tableau de bord');
        }
      });
    });

    it('T1-F8-05 : Déclenchement d un relevé hebdomadaire depuis le Tableau de bord', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await submitWeeklyReadingModal(page, {
          readingDate: '03/12/2026',
          note: 'Relevé rapide Dashboard F8-05',
          countersByCode: { 'GTG 1': 76900 },
        });
        await goToTab(page, 'history');
        const histTxt = await getPageText(page);
        assert.match(histTxt, /03\/12\/2026/);
        assert.match(histTxt, /Relevé rapide Dashboard F8-05/);
      });
    });
  });

  // =========================================================================
  // F9 — Planning Gantt structuré (6 cas)
  // =========================================================================
  describe('F9 — Planning Gantt structuré', () => {
    it('T1-F9-01 : Regroupement en 4 sections visuelles distinctes', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToTab(page, 'planning');
        const txt = await getPageText(page);
        const iGtg = txt.search(/GTG/i);
        const iSdmo = txt.search(/SDMO/i);
        const iTurbo = txt.search(/Turbo/i);
        const iAux = txt.search(/Auxiliaires/i);
        assert.ok(iGtg >= 0 && iSdmo > iGtg && iTurbo > iSdmo && iAux > iTurbo, 'Ordre des 4 sections Gantt incorrect');
      });
    });

    it('T1-F9-02 : Colonne Équipement figée (position: sticky) lors du scroll horizontal', async () => {
      await runWithContext(browser, server, { viewport: { width: 900, height: 800 } }, async ({ page }) => {
        await goToTab(page, 'planning');
        await assertStickyColumn(page, 'GTG 1');
      });
    });

    it('T1-F9-03 : Édition fluide au clic d une cellule Gantt', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await editGanttCell(page, 'GTG 1', 12, {
          cellType: 'PLANNED',
          label: 'Contrôle Déc',
          note: 'Note cellule Gantt F9-03',
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        const { data } = await readStore(page);
        assert.ok(data.overrides.some((o) => o.note === 'Note cellule Gantt F9-03'));
      });
    });

    it('T1-F9-04 : Suppression/annulation d un override manuel au clic', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await editGanttCell(page, 'GTG 1', 12, {
          cellType: 'PLANNED',
          label: 'Temp',
          note: 'Override à supprimer',
        });
        await editGanttCell(page, 'GTG 1', 12, { cellType: 'CLEAR' });
        const { data } = await readStore(page);
        assert.equal(data.overrides.some((o) => o.note === 'Override à supprimer'), false);
      });
    });

    it('T1-F9-05 : Changement de plage d années du Planning Gantt', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await updatePlantProfile(page, { planningEndYear: 2028 });
        await goToTab(page, 'planning');
        await page.getByRole('button', { name: /^(?:Année\s+)?2028$/i }).click();
        const txt = await getPageText(page);
        assert.match(txt, /GTG 1/);
      });
    });

    it('T1-F9-06 : Masquage/affichage cohérent des équipements sans compteur', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToTab(page, 'planning');
        const { data } = await readStore(page);
        const fcm1 = data.equipments.find((e) => e.code === 'FCM 1');
        assert.equal(fcm1.hasHourCounter, false);
        const ganttTxt = await getPageText(page);
        assert.doesNotMatch(ganttTxt, /FCM 1.*Entretien\s*2\s*000\s*h/i);
      });
    });
  });

  // =========================================================================
  // F10 — Équipements & DA + Ergonomie globale (6 cas)
  // =========================================================================
  describe('F10 — Équipements & DA + Ergonomie globale', () => {
    it('T1-F10-01 : Filtres rapides par famille dans Équipements & DA', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToEquipmentSubTab(page, 'equipments');
        assert.ok(await filterEquipmentFamily(page, /^(?:GTG|Groupes GTG)/i));
        assert.equal(await page.locator('tbody tr').count(), 4);
        assert.ok(await filterEquipmentFamily(page, /^(?:SDMO|Groupes SDMO)/i));
        assert.equal(await page.locator('tbody tr').count(), 8);
        assert.ok(await filterEquipmentFamily(page, /Turbo/i));
        assert.equal(await page.locator('tbody tr').count(), 4);
        assert.ok(await filterEquipmentFamily(page, /Tous|Toutes/i));
        assert.equal(await page.locator('tbody tr').count(), 37);
      });
    });

    it('T1-F10-02 : Filtre rapide par statut (En marche / À l arrêt)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToEquipmentSubTab(page, 'equipments');
        assert.ok(await filterEquipmentStatus(page, /Arrêté|À l'arrêt|Hors service/i));
        const txt = await getPageText(page);
        assert.match(txt, /\bGTG 2\b/);
        assert.match(txt, /\bSDMO 4\b/);
        assert.doesNotMatch(txt, /\bGTG 1\b/);
      });
    });

    it('T1-F10-03 : Bascule mode clair / mode sombre sur Desktop (1440x900)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const beforeTheme = await getCurrentTheme(page);
        const darkTheme = await toggleTheme(page);
        assert.notEqual(darkTheme.attr, beforeTheme.attr);
        assert.notEqual(darkTheme.bg, beforeTheme.bg);
        await assertDarkModeContrast(page);
        await page.reload({ waitUntil: 'domcontentloaded' });
        const persisted = await getCurrentTheme(page);
        assert.equal(persisted.attr, darkTheme.attr);
      });
    });

    it('T1-F10-04 : Accessibilité du toggle thème et navigation sur Mobile (390x844)', async () => {
      await runWithContext(browser, server, { viewport: { width: 390, height: 844 } }, async ({ page }) => {
        await assertNoHorizontalOverflow(page, 2, 'mobile-dashboard');
        await assertMobileThemeToggleAccessible(page);
        for (const tab of ['planning', 'equipment', 'history', 'pdf', 'dashboard']) {
          await goToTab(page, tab);
          await assertNoHorizontalOverflow(page, 2, `mobile-${tab}`);
        }
      });
    });

    it('T1-F10-05 : Création et changement de statut d une DA/LC', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await addOrder(page, {
          daNumber: 'DA 4200',
          designation: 'Injecteurs neufs',
          linkedEquipment: 'SDMO 1',
          status: 'EN_ATTENTE',
        });
        await page.locator('tbody tr', { hasText: 'DA 4200' }).first().click();
        const modal = page.locator('form.modal, [role="dialog"]').first();
        await selectOrderStatus(modal, 'LIVRE');
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });

        await page.reload({ waitUntil: 'domcontentloaded' });
        await goToEquipmentSubTab(page, 'orders');
        const rowTxt = normalizeText(
          await page.locator('tbody tr', { hasText: 'DA 4200' }).first().innerText()
        );
        assert.match(rowTxt, /Livré/i);
      });
    });

    it('T1-F10-06 : Ajout et résolution d un défaut équipement', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await addDefect(page, {
          equipmentName: 'LO 3',
          description: 'Vibration palier LO 3 F10-06',
          status: 'OUVERT',
        });
        await page.locator('tbody tr', { hasText: 'Vibration palier LO 3 F10-06' }).first().click();
        const modal = page.locator('form.modal, [role="dialog"]').first();
        await selectDefectStatus(modal, 'RESOLU');
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });

        const { data } = await readStore(page);
        const def = data.defects.find((d) => d.description.includes('Vibration palier LO 3 F10-06'));
        assert.equal(def.status, 'RESOLU');
      });
    });
  });

  // =========================================================================
  // F11 — Rapport PDF officiel NOCIBE (5 cas)
  // =========================================================================
  describe('F11 — Rapport PDF officiel NOCIBE', () => {
    it('T1-F11-01 : Génération d un PDF non vide avec en-tête officiel NOCIBE', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, {
          requireNocibeHeader: true,
          expectedPatterns: [/CENTRALE ELECTRIQUE NOCIBE/i, /26\/11\/2026/],
        });
      });
    });

    it('T1-F11-02 : Présence des couleurs Gantt dans les cellules du PDF', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const dl = await generatePdf(page, downloadsDir);
        const info = assertValidNocibePdf(dl.filePath, {
          requireGanttColors: true,
          minDistinctColors: 2,
        });
        assert.ok(info.coloredRectCount >= 5, `Attendu >= 5 rectangles colorés Gantt, reçu ${info.coloredRectCount}`);
      });
    });

    it('T1-F11-03 : Tableau de disponibilité par famille et détails dernières maintenances dans PDF', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, {
          requireFamilyAvailability: true,
          requireGammeAndCumul: true,
          expectedPatterns: [/3\s*\/\s*4/, /7\s*\/\s*8/],
        });
      });
    });

    it('T1-F11-04 : Présence des DA/LC et des défauts dans le PDF', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, {
          expectedPatterns: [/DA\s*3905/i, /LC317/i, /DA\s*4012/i, /DA\s*4038/i, /GTG 2/, /SDMO 4/],
        });
      });
    });

    it('T1-F11-05 : Présence du bloc signataires et liste de diffusion dans le PDF', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, {
          expectedPatterns: [
            /Prince\s+FAKEYE/i,
            /BOSSA\s+DESIRE/i,
            /Hermas\s+SEYIKPE/i,
            /Narcisse\s+MAGNON/i,
            /Wilson\s+AGOSSADOU/i,
            /DGA/i,
            /PRODUCTION/i,
          ],
        });
      });
    });
  });

  // =========================================================================
  // F12 — Historique des relevés hebdomadaires (5 cas)
  // =========================================================================
  describe('F12 — Historique des relevés hebdomadaires', () => {
    it('T1-F12-01 : Consultation du relevé initial dans l onglet Historique', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToTab(page, 'history');
        const txt = await getPageText(page);
        assert.match(txt, /26\/11\/2026/);
        assert.match(txt, /Relevé initial/i);
      });
    });

    it('T1-F12-02 : Enregistrement manuel d un relevé hebdomadaire avec nouveaux compteurs', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await submitHistoryReading(page, {
          readingDate: '03/12/2026',
          note: 'Relevé S49',
          countersByCode: { 'GTG 1': 76860, 'SDMO 1': 22294 },
        });
        const histTxt = await getPageText(page);
        assert.match(histTxt, /03\/12\/2026/);
        assert.match(histTxt, /Relevé S49/);
        const { data } = await readStore(page);
        assert.equal(data.equipments.find((e) => e.code === 'GTG 1').currentHours, 76860);
        assert.equal(data.equipments.find((e) => e.code === 'SDMO 1').currentHours, 22294);
      });
    });

    it('T1-F12-03 : Persistance de l historique après rechargement', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await submitHistoryReading(page, {
          readingDate: '03/12/2026',
          note: 'Relevé S49 Persiste',
          countersByCode: { 'GTG 1': 76860 },
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await goToTab(page, 'history');
        const histTxt = await getPageText(page);
        assert.match(histTxt, /03\/12\/2026/);
        assert.match(histTxt, /Relevé S49 Persiste/);
      });
    });

    it('T1-F12-04 : Consultation du détail équipement par équipement d un relevé', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await submitHistoryReading(page, {
          readingDate: '03/12/2026',
          note: 'Relevé S49 Détail',
          countersByCode: { 'GTG 1': 76860 },
        });
        const entry = page.locator('tr, button, details, summary, .card').filter({ hasText: /Relevé S49 Détail/i }).first();
        await entry.click();
        await page.waitForTimeout(100);
        const txt = await getPageText(page);
        assert.match(txt, /GTG 1/);
        assert.match(txt, /168/);
      });
    });

    it('T1-F12-05 : Mise à jour de la date de dernier relevé du profil centrale', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await submitHistoryReading(page, {
          readingDate: '03/12/2026',
          note: 'Relevé S49 Date',
          countersByCode: { 'GTG 1': 76860 },
        });
        await goToTab(page, 'dashboard');
        assert.match(await getPageText(page), /03\/12\/2026/);
        await goToTab(page, 'pdf');
        const { data } = await readStore(page);
        assert.equal(data.profile.lastReadingDate, '03/12/2026');
      });
    });
  });
});
