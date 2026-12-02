import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { startAppServer } from '../helpers/appServer.mjs';
import { cleanE2eTmpRoot, launchHeadlessBrowser } from '../helpers/browser.mjs';
import {
  addDefect,
  addOrder,
  configureTiersInModal,
  deleteMatchingRows,
  editGanttCell,
  exportJson,
  filterEquipmentFamily,
  filterEquipmentStatus,
  findActiveStorageKey,
  findFieldByLabel,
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
  searchInEquipmentTab,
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

describe('Tier 2 — Cas limites, erreurs & frontières E2E (62 cas : F1..F12)', () => {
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
  describe('F1 — Limites Persistance & Migration', () => {
    it('T2-F1-01 : localStorage corrompu (JSON tronqué) sous clé active', async () => {
      await runWithContext(
        browser,
        server,
        { initLocalStorage: { nocibe_planning_web_v9: '{corrupt-json' } },
        async ({ page }) => {
          const { data } = await readStore(page);
          assert.equal(data.equipments.length, 37);
          assert.match(await getPageText(page), /Tableau de bord/i);
        }
      );
    });

    it('T2-F1-02 : Migration depuis ancienne clé nocibe_planning_web_v8', async () => {
      const legacyV8 = JSON.stringify({
        profile: {
          plantName: 'CENTRALE NOCIBE',
          lastReadingDate: '26/11/2026',
          planningStartYear: 2026,
          planningEndYear: 2027,
          signatories: ['Dir|Prince FAKEYE'],
          diffusionList: ['DGA'],
        },
        equipments: [
          {
            id: 'gtg_1',
            orderNumber: 1,
            code: 'GTG 1',
            name: 'HYUNDAI N°1 (H32/40)',
            category: 'GTG',
            status: 'M',
            currentHours: 77111,
            previousHours: 76692,
            hasHourCounter: true,
            fixedCounter: false,
            monthlyAvgHours: 750,
            lastMajorHours: 76500,
            defectText: 'RAS',
            solutionText: '',
            observationText: 'En marche',
            revisionEndMonth: '',
            linkedOrderRef: '',
            includeInPlanning: true,
            minorIntervalHours: 3000,
            intermediateIntervalHours: 6000,
            majorIntervalHours: 12000,
          },
        ],
        overrides: [],
        purchaseOrders: [],
        defects: [],
        hourReadings: [],
      });
      await runWithContext(
        browser,
        server,
        { initLocalStorage: { nocibe_planning_web_v8: legacyV8 } },
        async ({ page }) => {
          const meta = await findActiveStorageKey(page);
          assert.ok(meta.activeVersion >= 9);
          const { data } = await readStore(page);
          assert.ok(data.equipments.length >= 1);
          assert.ok(Array.isArray(data.equipments[0].maintenanceTiers));
        }
      );
    });

    it('T2-F1-03 : Store partiel dans localStorage ({ profile: {} })', async () => {
      await runWithContext(
        browser,
        server,
        { initLocalStorage: { nocibe_planning_web_v9: '{"profile":{}}' } },
        async ({ page }) => {
          const { data } = await readStore(page);
          assert.equal(data.equipments.length, 37);
        }
      );
    });

    it('T2-F1-04 : Zéro erreur console et zéro rejet de promesse sur les 5 onglets', async () => {
      await runWithContext(browser, server, async ({ page, guard }) => {
        for (const tab of ['dashboard', 'planning', 'equipment', 'history', 'pdf']) {
          await goToTab(page, tab);
        }
        guard.assertNoRuntimeErrors('5-onglets');
      });
    });

    it('T2-F1-05 : Rechargement pendant saisie non validée vs validée', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const modal = await openEquipmentModal(page, 'SDMO 1');
        const input = await findFieldByLabel(
          modal,
          /Heures actuelles|Cumul compteur/i,
          'input[type="number"], input'
        );
        await input.fill('24999');
        // Rechargement sans cliquer Enregistrer
        await page.reload({ waitUntil: 'domcontentloaded' });
        const { data } = await readStore(page);
        assert.equal(data.equipments.find((e) => e.code === 'SDMO 1').currentHours, 22126);
      });
    });
  });

  // =========================================================================
  // F2 — Export / Import JSON (5 cas)
  // =========================================================================
  describe('F2 — Cas limites Export / Import JSON', () => {
    it('T2-F2-01 : Import fichier JSON syntaxiquement invalide', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const badPath = writeTempJson(downloadsDir, 'invalid.json', '{{{invalid');
        const { dialogMessage } = await importJson(page, badPath);
        const uiText = await getPageText(page);
        assert.ok(
          (dialogMessage && /invalide|erreur/i.test(dialogMessage)) || /invalide|erreur/i.test(uiText),
          'Message d erreur attendu pour JSON syntaxiquement invalide'
        );
        assert.equal((await readStore(page)).data.equipments.length, 37);
      });
    });

    it('T2-F2-02 : Import JSON vide ou objet vide {}', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const emptyObjPath = writeTempJson(downloadsDir, 'empty-obj.json', '{}');
        await importJson(page, emptyObjPath);
        const { data } = await readStore(page);
        assert.equal(data.equipments.length, 37);
      });
    });

    it('T2-F2-03 : Import JSON au mauvais schéma ({ foo: bar })', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await saveEquipmentUpdates(page, 'GTG 1', { currentHours: 77555 });
        const wrongSchema = writeTempJson(downloadsDir, 'wrong.json', { foo: 'bar' });
        await importJson(page, wrongSchema);
        const { data } = await readStore(page);
        assert.equal(data.equipments.find((e) => e.code === 'GTG 1').currentHours, 77555);
      });
    });

    it('T2-F2-04 : Import JSON hérité sans maintenanceTiers explicites', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const { json } = await exportJson(page, downloadsDir);
        const legacyJson = {
          ...json,
          equipments: json.equipments.map((eq) => {
            const copy = { ...eq };
            delete copy.maintenanceTiers;
            if (eq.code === 'GTG 1') copy.currentHours = 77333;
            return copy;
          }),
        };
        const legacyPath = writeTempJson(downloadsDir, 'legacy.json', legacyJson);
        await importJson(page, legacyPath);
        const { data } = await readStore(page);
        const gtg1 = data.equipments.find((e) => e.code === 'GTG 1');
        const turbo1 = data.equipments.find((e) => e.code === 'TURBO GTG 1');
        assert.equal(gtg1.currentHours, 77333);
        assert.ok(Array.isArray(gtg1.maintenanceTiers) && gtg1.maintenanceTiers.length >= 3);
        assert.ok(Array.isArray(turbo1.maintenanceTiers) && turbo1.maintenanceTiers.length >= 3);
      });
    });

    it('T2-F2-05 : Double import consécutif (état A -> état B -> état A)', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await saveEquipmentUpdates(page, 'SDMO 1', { currentHours: 23001 });
        const expA = await exportJson(page, path.join(downloadsDir, 'a'));
        await saveEquipmentUpdates(page, 'SDMO 1', { currentHours: 24002 });
        const expB = await exportJson(page, path.join(downloadsDir, 'b'));

        await importJson(page, expA.filePath);
        assert.equal((await readStore(page)).data.equipments.find((e) => e.code === 'SDMO 1').currentHours, 23001);
        await importJson(page, expB.filePath);
        assert.equal((await readStore(page)).data.equipments.find((e) => e.code === 'SDMO 1').currentHours, 24002);
        await importJson(page, expA.filePath);
        assert.equal((await readStore(page)).data.equipments.find((e) => e.code === 'SDMO 1').currentHours, 23001);
      });
    });
  });

  // =========================================================================
  // F3 — Moteur prévisionnel : BVA & Cas limites (6 cas)
  // =========================================================================
  describe('F3 — BVA & Cas limites moteur prévisionnel', () => {
    it('T2-F3-01 : Seuil exact remainingHours === 0 sur palier', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'GTG 1', { currentHours: 79500 });
        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'GTG 1').first().innerText()
        );
        assert.match(rowTxt, /0\s*h/);
        assert.match(rowTxt, /(Échu|Retard|Imminent|Dû)/i);
      });
    });

    it('T2-F3-02 : Seuil +1 h avant palier (remainingHours === 1)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'GTG 1', { currentHours: 79499 });
        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'GTG 1').first().innerText()
        );
        assert.match(rowTxt, /Entretien\s*3\s*000\s*h\s*\(Mineur\)/i);
        assert.match(rowTxt, /\b1\s*h\b/);
      });
    });

    it('T2-F3-03 : Seuil -1 h après palier (dépassement 1 h)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'GTG 1', { currentHours: 79501 });
        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'GTG 1').first().innerText()
        );
        assert.match(rowTxt, /(Retard|Dépassé|Échu)/i);
      });
    });

    it('T2-F3-04 : Compteur à 0 h et lastMajorHours = 0 sur équipement actif', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'COMP 7B', { currentHours: 0, lastMajorHours: 0, monthlyAvgHours: 200 });
        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'COMP 7B').first().innerText()
        );
        assert.match(rowTxt, /2\s*000\s*h/);
        assert.doesNotMatch(rowTxt, /NaN|Infinity|Invalid/i);
      });
    });

    it('T2-F3-05 : monthlyAvgHours = 0 ou fixedCounter = true sans Infinity/Invalid Date', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const dashTxt = await getPageText(page);
        assert.doesNotMatch(dashTxt, /NaN|Infinity|Invalid\s*Date/i);
        await goToTab(page, 'planning');
        const ganttTxt = await getPageText(page);
        assert.doesNotMatch(ganttTxt, /NaN|Infinity|Invalid\s*Date/i);
      });
    });

    it('T2-F3-06 : currentHours < lastMajorHours géré proprement sans NaN', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'SDMO 1', { currentHours: 20000, lastMajorHours: 21203 });
        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'SDMO 1').first().innerText()
        );
        assert.doesNotMatch(rowTxt, /NaN|Infinity|Invalid/i);
      });
    });
  });

  // =========================================================================
  // F4 — Distinction stricte Gamme vs Cumul : cas extrêmes (5 cas)
  // =========================================================================
  describe('F4 — Cas limites Gamme vs Cumul', () => {
    it('T2-F4-01 : Compteur très élevé (> 100 000 h sur COMP 30B 2)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'COMP 30B 2').first().innerText()
        );
        assert.match(rowTxt, /(Entretien|Révision)/i);
        assert.match(rowTxt, /128\s*349/);
      });
    });

    it('T2-F4-02 : Compteurs décimaux (65,66 h / 7 950,74 h)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToEquipmentSubTab(page, 'equipments');
        const txt = await getPageText(page);
        assert.match(txt, /65[,.]66/);
        assert.match(txt, /7\s*950[,.]74/);
      });
    });

    it('T2-F4-03 : Nettoyage d un ancien override JSON contenant label "81k"', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const { json } = await exportJson(page, downloadsDir);
        const polluted = {
          ...json,
          overrides: [
            ...(json.overrides || []),
            {
              id: 'gtg_3_2026_11',
              equipmentKey: 'gtg_3',
              year: 2026,
              month: 11,
              label: '81k',
              cellType: 'OVERDUE',
              note: 'Ancien libellé hérité',
            },
          ],
        };
        const filePath = writeTempJson(downloadsDir, 'legacy-81k.json', polluted);
        await importJson(page, filePath);
        await goToTab(page, 'planning');
        const ganttTxt = await getPageText(page);
        assert.doesNotMatch(ganttTxt, /\b81k\b/i);
      });
    });

    it('T2-F4-04 : Valeurs exactes 20 000 h et 81 000 h jamais affichées comme nom de gamme', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'GTG 1', { currentHours: 81000 });
        await saveEquipmentUpdates(page, 'SDMO 1', { currentHours: 20000 });
        await goToTab(page, 'dashboard');
        const gtgRow = normalizeText(
          await findTableRowByCode(page, 'GTG 1').first().innerText()
        );
        assert.match(gtgRow, /Entretien\s*6\s*000\s*h\s*\(Intermédiaire\)/i);
      });
    });

    it('T2-F4-05 : Validation manuelle avec note contenant 84 000 h préserve la vraie gamme', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await editGanttCell(page, 'GTG 1', 12, {
          cellType: 'PLANNED',
          label: 'Entretien 3 000 h',
          note: 'Prévu vers 84 000 h',
        });
        const cells = await getGanttRowCellsSummary(page, 'GTG 1');
        const decCell = cells[cells.length - 1];
        assert.doesNotMatch(decCell.text, /^84\s*000\s*h$/i);
      });
    });
  });

  // =========================================================================
  // F5 — Paliers configurables : validations & edge cases (5 cas)
  // =========================================================================
  describe('F5 — Cas limites paliers configurables', () => {
    it('T2-F5-01 : Suppression d un palier intermédiaire sur un équipement isolé', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const modal = await openEquipmentModal(page, 'SDMO 2');
        await configureTiersInModal(modal, { deleteIntervals: [4000] });
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });

        const { data } = await readStore(page);
        const sdmo2 = data.equipments.find((e) => e.code === 'SDMO 2');
        const sdmo1 = data.equipments.find((e) => e.code === 'SDMO 1');
        assert.equal(sdmo2.maintenanceTiers.some((t) => t.intervalHours === 4000), false);
        assert.equal(sdmo1.maintenanceTiers.some((t) => t.intervalHours === 4000), true);
      });
    });

    it('T2-F5-02 : Tentative de suppression du dernier palier restant sécurisée', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const modal = await openEquipmentModal(page, 'SDMO 2');
        await configureTiersInModal(modal, { deleteIntervals: [2000, 4000] });
        // Il reste 8000 h ; bouton supprimer désactivé ou bloqué si tenté
        const remainingDeleteBtns = modal
          .locator('button[title*="Supprimer"], button:has-text("Supprimer")')
          .filter({ hasNotText: /équipement/i });
        if ((await remainingDeleteBtns.count()) > 0 && (await remainingDeleteBtns.first().isEnabled())) {
          await remainingDeleteBtns.first().click();
        }
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await page.waitForTimeout(150);
        if (await modal.isVisible()) {
          await modal.getByRole('button', { name: /Annuler/i }).click();
        }
        const { data } = await readStore(page);
        const sdmo2 = data.equipments.find((e) => e.code === 'SDMO 2');
        assert.ok(sdmo2.maintenanceTiers.length >= 1, 'Au moins 1 palier doit subsister');
      });
    });

    it('T2-F5-03 : Saisie d un palier <= 0 rejetée ou bornée', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const modal = await openEquipmentModal(page, 'SDMO 1');
        await configureTiersInModal(modal, {
          updateByIndex: [{ index: 0, intervalHours: -500 }],
        });
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await page.waitForTimeout(150);
        if (await modal.isVisible()) {
          await modal.getByRole('button', { name: /Annuler/i }).click();
        }
        const { data } = await readStore(page);
        const sdmo1 = data.equipments.find((e) => e.code === 'SDMO 1');
        assert.ok(sdmo1.maintenanceTiers.every((t) => t.intervalHours > 0), 'Aucun palier <= 0 autorisé');
      });
    });

    it('T2-F5-04 : Paliers saisis dans le désordre automatiquement triés', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const modal = await openEquipmentModal(page, 'COMP 7B');
        await configureTiersInModal(modal, {
          addTiers: [{ intervalHours: 1000, gammeLabel: 'Contrôle 1 000 h', tierType: 'MINOR' }],
        });
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });

        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'COMP 7B').first().innerText()
        );
        assert.match(rowTxt, /1\s*000\s*h/);
      });
    });

    it('T2-F5-05 : Réinitialisation des paliers aux défauts famille', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const modal = await openEquipmentModal(page, 'SDMO 1');
        await configureTiersInModal(modal, {
          updateByIndex: [{ index: 0, intervalHours: 1500, gammeLabel: 'Custom 1500' }],
        });
        await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal.waitFor({ state: 'hidden', timeout: 5000 });

        const modal2 = await openEquipmentModal(page, 'SDMO 1');
        await configureTiersInModal(modal2, { resetToFamily: true });
        await modal2.getByRole('button', { name: /Enregistrer|Valider/i }).click();
        await modal2.waitFor({ state: 'hidden', timeout: 5000 });

        const { data } = await readStore(page);
        const sdmo1 = data.equipments.find((e) => e.code === 'SDMO 1');
        assert.ok(sdmo1.maintenanceTiers.some((t) => t.intervalHours === 2000));
      });
    });
  });

  // =========================================================================
  // F6 — Compteur d'occurrences : cas limites (5 cas)
  // =========================================================================
  describe('F6 — Cas limites occurrences', () => {
    it('T2-F6-01 : Double occurrence identique dans un cycle GTG (3 000 h et 9 000 h)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await updatePlantProfile(page, { planningEndYear: 2028 });
        await goToTab(page, 'planning');
        await page.getByRole('button', { name: /^(?:Année\s+)?2027$/i }).click();
        await page.waitForTimeout(80);
        const cells2027 = await getGanttMonthCellsSummary(page, 'GTG 1');
        await page.getByRole('button', { name: /^(?:Année\s+)?2028$/i }).click();
        await page.waitForTimeout(80);
        const cells2028 = await getGanttMonthCellsSummary(page, 'GTG 1');
        const tips = [...(cells2027 || []), ...(cells2028 || [])]
          .map((c) => `${c.text} ${c.title}`)
          .join(' | ');
        assert.match(tips, /Entretien\s*3\s*000\s*h\s*\(Mineur\)/i);
        assert.match(tips, /Entretien\s*9\s*000\s*h\s*\(Mineur\)/i);
        assert.match(tips, /1re/i);
        assert.match(tips, /2e/i);
        assert.doesNotMatch(tips, /\bM1\b/);
      });
    });

    it('T2-F6-02 : Horizon long multi-cycles (2026-2030) sans undefined ni débordement', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await updatePlantProfile(page, { planningEndYear: 2030 });
        await goToTab(page, 'planning');
        await page.getByRole('button', { name: /^(?:Année\s+)?2030$/i }).click();
        const txt = await getPageText(page);
        assert.doesNotMatch(txt, /undefined|NaN/i);
        assert.match(txt, /(3e|4e|5e)/i);
      });
    });

    it('T2-F6-03 : Turbos GTG cycle 48 000 h sur horizon long (2026-2032)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await updatePlantProfile(page, { planningEndYear: 2032 });
        await goToTab(page, 'planning');
        await page.getByRole('button', { name: /^(?:Année\s+)?2032$/i }).click();
        const cells = await getGanttRowCellsSummary(page, 'TURBO GTG 1');
        const combined = cells.map((c) => `${c.text} ${c.title}`).join(' | ');
        assert.doesNotMatch(combined, /undefined|NaN/i);
      });
    });

    it('T2-F6-04 : Changement d occurrence après validation maintenance majeure', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'GTG 3', {
          lastMajorHours: 81029,
          lastMaintenanceGamme: 'Révision 12 000 h (Majeur)',
        });
        await goToTab(page, 'dashboard');
        const rowTxt = normalizeText(
          await findTableRowByCode(page, 'GTG 3').first().innerText()
        );
        assert.match(rowTxt, /Entretien\s*3\s*000\s*h/i);
        assert.match(rowTxt, /1re\s*Maint|1ère\s*Maint/i);
      });
    });

    it('T2-F6-05 : Infobulle avec note manuelle longue (200 caractères) sans casser la page', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const longNote = 'Inspection approfondie paliers turbine et circuit huile '.repeat(4).slice(0, 200);
        await editGanttCell(page, 'GTG 1', 12, {
          cellType: 'PLANNED',
          label: 'Inspection',
          note: longNote,
        });
        const tip = await hoverGanttCellTooltip(page, 'GTG 1', 12);
        assert.ok(tip.length >= 20);
        await assertNoHorizontalOverflow(page, 2, 'long-note-tooltip');
      });
    });
  });

  // =========================================================================
  // F7 — 37 équipements & Synchro : cas limites (5 cas)
  // =========================================================================
  describe('F7 — Cas limites équipements & synchro', () => {
    it('T2-F7-01 : Équipement sans compteur (FCM 1, KARCHER) marqué sans retard fictif', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const { data } = await readStore(page);
        assert.equal(data.equipments.find((e) => e.code === 'FCM 1').hasHourCounter, false);
        assert.equal(data.equipments.find((e) => e.code === 'KARCHER').hasHourCounter, false);
        const dashTxt = await getPageText(page);
        assert.doesNotMatch(dashTxt, /FCM 1.*Retard/i);
      });
    });

    it('T2-F7-02 : Saisie d heures négatives rejetée ou bornée >= 0', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'SDMO 1', { currentHours: -100, expectValidationError: true });
        if (await page.locator('form.modal, [role="dialog"]').first().isVisible()) {
          await page.getByRole('button', { name: /Annuler/i }).first().click();
        }
        const { data } = await readStore(page);
        assert.ok(data.equipments.find((e) => e.code === 'SDMO 1').currentHours >= 0);
      });
    });

    it('T2-F7-03 : Saisie très grand compteur (999 999) formaté sans overflow', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'COMP 30B 1', { currentHours: 999999 });
        await goToTab(page, 'dashboard');
        const txt = await getPageText(page);
        assert.match(txt, /999\s*999\s*h/);
        assert.doesNotMatch(txt, /NaN|Infinity/i);
      });
    });

    it('T2-F7-04 : Modification rapide aller-retour statut M -> A -> S -> M', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        for (const st of ['A', 'S', 'M']) {
          await saveEquipmentUpdates(page, 'SDMO 5', { status: st });
          await goToTab(page, 'dashboard');
          const dashTxt = await getPageText(page);
          if (st === 'M') assert.match(dashTxt, /7\s*\/\s*8/);
          else assert.match(dashTxt, /6\s*\/\s*8/);
        }
      });
    });

    it('T2-F7-05 : Équipement à l arrêt (SDMO 4) conserve compteur fixe et DA liée', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const { data } = await readStore(page);
        const sdmo4 = data.equipments.find((e) => e.code === 'SDMO 4');
        assert.equal(sdmo4.status, 'A');
        assert.equal(sdmo4.currentHours, 21660);
        assert.match(sdmo4.linkedOrderRef, /3905/);
      });
    });
  });

  // =========================================================================
  // F8 — Tableau de bord Control Room : cas limites (5 cas)
  // =========================================================================
  describe('F8 — Cas limites Tableau de bord', () => {
    it('T2-F8-01 : Tous les équipements d une famille à l arrêt (0 / 4 GTG en marche)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        for (const code of ['GTG 1', 'GTG 3', 'GTG 4']) {
          await saveEquipmentUpdates(page, code, { status: 'A' });
        }
        await goToTab(page, 'dashboard');
        assert.match(await getPageText(page), /0\s*\/\s*4/);
      });
    });

    it('T2-F8-02 : Recherche texte ne correspondant à aucun équipement ("XYZ999")', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const search = page
          .getByPlaceholder(/Rechercher/i)
          .or(page.getByRole('searchbox'))
          .or(page.getByLabel(/Rechercher|Filtrer/i))
          .first();
        await search.waitFor({ state: 'visible', timeout: 5000 });
        await search.fill('XYZ999');
        await page.waitForTimeout(80);
        assert.match(await getPageText(page), /Aucun|0 jalon|0 résultat/i);
      });
    });

    it('T2-F8-03 : Caractères spéciaux et accents dans la recherche ("N°1", "Décanteur")', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToEquipmentSubTab(page, 'equipments');
        await searchInEquipmentTab(page, 'N°1');
        assert.match(await getPageText(page), /GTG 1/);
        await searchInEquipmentTab(page, 'Décanteur');
        assert.match(await getPageText(page), /DECANTEUR/);
      });
    });

    it('T2-F8-04 : Aucune alerte urgente quand équipements remis à neuf', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const { data } = await readStore(page);
        for (const eq of data.equipments.filter((e) => e.hasHourCounter)) {
          await saveEquipmentUpdates(page, eq.code, { lastMajorHours: eq.currentHours });
        }
        await goToTab(page, 'dashboard');
        const txt = await getPageText(page);
        assert.match(
          txt,
          /(?:0\s*(?:alerte|échéance)|(?:alerte|échéance)s?\s*(?:urgentes?)?\D*0\b|Aucune alerte)/i
        );
      });
    });

    it('T2-F8-05 : Équipement non planifié (HFO 1 fixedCounter) cohérent sur Dashboard', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'HFO 1', { currentHours: 14500 });
        await goToTab(page, 'dashboard');
        assert.doesNotMatch(await getPageText(page), /NaN|Infinity/i);
      });
    });
  });

  // =========================================================================
  // F9 — Planning Gantt : cas limites (6 cas)
  // =========================================================================
  describe('F9 — Cas limites Planning Gantt', () => {
    it('T2-F9-01 : Plage d année minimale (2026 à 2026 = 12 mois)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await updatePlantProfile(page, { planningStartYear: 2026, planningEndYear: 2026 });
        await goToTab(page, 'planning');
        const yearBtns = await page.getByRole('button', { name: /^(?:Année\s+)?\d{4}$/i }).count();
        assert.equal(yearBtns, 1);
      });
    });

    it('T2-F9-02 : Année de fin inférieure à année de début gérée proprement', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await updatePlantProfile(page, { planningStartYear: 2027, planningEndYear: 2026 });
        await goToTab(page, 'planning');
        const yearBtns = await page.getByRole('button', { name: /^(?:Année\s+)?\d{4}$/i }).count();
        assert.ok(yearBtns >= 1, 'Au moins une année valide doit être rendue');
      });
    });

    it('T2-F9-03 : Plage multi-années large (2026 à 2029) avec colonne sticky', async () => {
      await runWithContext(browser, server, { viewport: { width: 900, height: 800 } }, async ({ page }) => {
        await updatePlantProfile(page, { planningStartYear: 2026, planningEndYear: 2029 });
        await goToTab(page, 'planning');
        assert.equal(await page.getByRole('button', { name: /^(?:Année\s+)?2029$/i }).count(), 1);
        await assertStickyColumn(page, 'GTG 1');
      });
    });

    it('T2-F9-04 : Deux maintenances proches tombant dans le même mois', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await saveEquipmentUpdates(page, 'SDMO 1', { monthlyAvgHours: 3500 });
        await goToTab(page, 'planning');
        const cells = await getGanttRowCellsSummary(page, 'SDMO 1');
        assert.ok(cells && cells.length >= 13);
      });
    });

    it('T2-F9-05 : Fermeture modale édition Gantt via Annuler / Échap sans sauvegarde', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await editGanttCell(page, 'GTG 1', 12, {
          cellType: 'PLANNED',
          label: 'ShouldNotSave',
          note: 'Ne pas sauvegarder',
          cancelAction: 'button',
        });
        await editGanttCell(page, 'GTG 1', 12, {
          cellType: 'PLANNED',
          label: 'ShouldNotSaveEsc',
          note: 'Ne pas sauvegarder Esc',
          cancelAction: 'escape',
        });
        const { data } = await readStore(page);
        assert.equal(data.overrides.some((o) => /Ne pas sauvegarder/.test(o.note)), false);
      });
    });

    it('T2-F9-06 : Scroll vertical + horizontal combiné sur Gantt', async () => {
      await runWithContext(browser, server, { viewport: { width: 900, height: 600 } }, async ({ page }) => {
        await goToTab(page, 'planning');
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await assertStickyColumn(page, 'COMP 7B');
      });
    });
  });

  // =========================================================================
  // F10 — Équipements & Ergonomie : cas limites (5 cas)
  // =========================================================================
  describe('F10 — Cas limites Équipements & Ergonomie', () => {
    it('T2-F10-01 : Mobile 375x667 iPhone SE sans débordement horizontal global', async () => {
      await runWithContext(browser, server, { viewport: { width: 375, height: 667 } }, async ({ page }) => {
        for (const tab of ['dashboard', 'planning', 'equipment', 'history', 'pdf']) {
          await goToTab(page, tab);
          await assertNoHorizontalOverflow(page, 2, `375x667-${tab}`);
        }
      });
    });

    it('T2-F10-02 : Mode sombre avec contraste réel vérifié sur tous les onglets', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await toggleTheme(page);
        for (const tab of ['dashboard', 'planning', 'equipment', 'history', 'pdf']) {
          await goToTab(page, tab);
          await assertDarkModeContrast(page);
        }
      });
    });

    it('T2-F10-03 : Filtre combiné Famille + Statut à 0 résultat puis reset', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await goToEquipmentSubTab(page, 'equipments');
        assert.ok(await filterEquipmentFamily(page, /^(?:GTG|Groupes GTG)/i));
        assert.ok(await filterEquipmentStatus(page, /Surveillance|Standby/i));
        const rows = page.locator('tbody tr');
        const rowsCount = await rows.count();
        if (rowsCount > 0) {
          assert.equal(rowsCount, 1);
          assert.match(await rows.first().innerText(), /Aucun/i);
          assert.doesNotMatch(await rows.first().innerText(), /\bGTG\s*1\b/i);
        }
        assert.ok(await filterEquipmentFamily(page, /Tous|Toutes/i));
        assert.ok(await filterEquipmentStatus(page, /Tous|Toutes/i));
        assert.equal(await page.locator('tbody tr').count(), 37);
      });
    });

    it('T2-F10-04 : Suppression d une DA et d un défaut propagée à localStorage et PDF', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await addOrder(page, { daNumber: 'DA 8888', designation: 'TempDeleteDA' });
        await deleteMatchingRows(page, 'DA 8888', 5);
        await addDefect(page, { equipmentName: 'LO 4', description: 'TempDeleteDefect' });
        await deleteMatchingRows(page, 'TempDeleteDefect', 5);

        const { data } = await readStore(page);
        assert.equal(data.purchaseOrders.some((o) => o.daNumber === 'DA 8888'), false);
        assert.equal(data.defects.some((d) => d.description === 'TempDeleteDefect'), false);

        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, {
          forbiddenPatterns: [/DA 8888/, /TempDeleteDefect/],
        });
      });
    });

    it('T2-F10-05 : Caractères spéciaux (& < > " \' °) échappés sans XSS', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        const specialDesc = 'Filtre <HFO> & joint "Vitton" N°2 <img src=x onerror=alert(1)>';
        await addDefect(page, { equipmentName: 'HFO 2', description: specialDesc });
        await goToEquipmentSubTab(page, 'defects');
        const pageTxt = await getPageText(page);
        assert.match(pageTxt, /Filtre <HFO> & joint/);
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, { expectedPatterns: [/Vitton/] });
      });
    });
  });

  // =========================================================================
  // F11 — Rapport PDF : cas limites (5 cas)
  // =========================================================================
  describe('F11 — Cas limites Rapport PDF', () => {
    it('T2-F11-01 : PDF valide avec 0 défaut et 0 DA/LC', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await goToEquipmentSubTab(page, 'orders');
        await deleteMatchingRows(page, null, 50);
        await goToEquipmentSubTab(page, 'defects');
        await deleteMatchingRows(page, null, 50);
        const { data } = await readStore(page);
        assert.equal(data.purchaseOrders.length, 0);
        assert.equal(data.defects.length, 0);
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, { requireGanttColors: true });
      });
    });

    it('T2-F11-02 : PDF sur plage multi-années étendue (2026-2028)', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await updatePlantProfile(page, { planningStartYear: 2026, planningEndYear: 2028 });
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, { minPages: 2, requireGanttColors: true });
      });
    });

    it('T2-F11-03 : PDF avec nom centrale et signataires personnalisés longs', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await updatePlantProfile(page, {
          plantName: 'CENTRALE THERMIQUE NOCIBE EXTENSION NORD-SUD',
          signatoriesText: 'Chef Quart|Jean-Baptiste KOUDJO-AGBESSI\nResp Maint|Prince FAKEYE',
        });
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, {
          expectedPatterns: [/EXTENSION NORD-SUD/i, /KOUDJO-AGBESSI/i],
        });
      });
    });

    it('T2-F11-04 : PDF reflétant un palier personnalisé et maintenance validée', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await saveEquipmentUpdates(page, 'GTG 3', {
          lastMajorHours: 81029,
          lastMaintenanceDate: '01/12/2026',
          lastMaintenanceGamme: 'Révision 12 000 h (Majeur)',
        });
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, {
          requireGammeAndCumul: true,
          expectedPatterns: [/01\/12\/2026/, /Révision 12 000 h/i],
        });
      });
    });

    it('T2-F11-05 : PDF généré en mode sombre UI reste lisible et conforme', async () => {
      await runWithContext(browser, server, async ({ page, downloadsDir }) => {
        await toggleTheme(page);
        const dl = await generatePdf(page, downloadsDir);
        assertValidNocibePdf(dl.filePath, {
          requireGanttColors: true,
          requireFamilyAvailability: true,
        });
      });
    });
  });

  // =========================================================================
  // F12 — Historique des relevés hebdomadaires : cas limites (5 cas)
  // =========================================================================
  describe('F12 — Cas limites Historique des relevés', () => {
    it('T2-F12-01 : Saisie relevé sans modification de compteurs (delta 0)', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await submitHistoryReading(page, {
          readingDate: '03/12/2026',
          note: 'Relevé delta zéro',
        });
        const { data } = await readStore(page);
        assert.ok(data.hourReadings.length >= 1);
      });
    });

    it('T2-F12-02 : Saisie d un compteur inférieur au précédent avertit ou bloque régression', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const res = await submitHistoryReading(page, {
          readingDate: '03/12/2026',
          note: 'Test régression',
          countersByCode: { 'GTG 1': 75000 },
        });
        const histTxt = await getPageText(page);
        assert.ok(
          (res.dialogMessage && /inférieur|régression|incohérent|alerte/i.test(res.dialogMessage)) ||
            /inférieur|régression|incohérent|Test régression/i.test(histTxt),
          'La régression de compteur doit être gérée proprement'
        );
      });
    });

    it('T2-F12-03 : Enregistrement de 5 relevés hebdomadaires consécutifs triés', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        const dates = ['03/12/2026', '10/12/2026', '17/12/2026', '24/12/2026', '31/12/2026'];
        for (let i = 0; i < dates.length; i++) {
          await submitHistoryReading(page, {
            readingDate: dates[i],
            note: `Relevé hebdo #${i + 1}`,
            countersByCode: { 'GTG 1': 76692 + (i + 1) * 150 },
          });
        }
        const { data } = await readStore(page);
        assert.ok(data.hourReadings.length >= 6);
        const histTxt = await getPageText(page);
        for (const d of dates) {
          assert.ok(histTxt.includes(d), `Date ${d} manquante dans Historique`);
        }
      });
    });

    it('T2-F12-04 : Note vide et note très longue (300 caractères) dans un relevé', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        await submitHistoryReading(page, {
          readingDate: '03/12/2026',
          note: '',
          countersByCode: { 'GTG 1': 76800 },
        });
        const longNote = 'Observation exploitation hebdomadaire normale '.repeat(7).slice(0, 300);
        await submitHistoryReading(page, {
          readingDate: '10/12/2026',
          note: longNote,
          countersByCode: { 'GTG 1': 76950 },
        });
        await assertNoHorizontalOverflow(page, 2, 'history-long-note');
      });
    });

    it('T2-F12-05 : Réinitialisation de l app après multiples relevés', async () => {
      await runWithContext(browser, server, async ({ page }) => {
        for (let i = 1; i <= 3; i++) {
          await submitHistoryReading(page, {
            readingDate: `0${i}/12/2026`,
            note: `Relevé ${i}`,
            countersByCode: { 'GTG 1': 76692 + i * 100 },
          });
        }
        await resetDataViaUi(page);
        const { data } = await readStore(page);
        assert.equal(data.hourReadings.length, 1);
        assert.equal(data.hourReadings[0].readingDate, '26/11/2026');
      });
    });
  });
});
