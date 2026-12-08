import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startAppServer } from '../helpers/appServer.mjs';
import {
  cleanE2eTmpRoot,
  createIsolatedContext,
  launchHeadlessBrowser,
} from '../helpers/browser.mjs';

describe('E2E — Onglet Pièces de rechange > Par équipement', () => {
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

  it('navigue vers Pièces de rechange > Par Équipement et affiche la nomenclature sans erreur', async () => {
    const ctx = await createIsolatedContext(browser, {
      viewport: { width: 1280, height: 720 },
    });
    const pageErrors = [];
    try {
      const page = await ctx.newPage();
      page.on('pageerror', (err) => pageErrors.push(String(err)));

      await page.goto(server.baseUrl, { waitUntil: 'domcontentloaded' });

      // Navigation vers l'onglet Pièces de rechange
      const sparePartsNav = page.locator('button[title="Pièces de rechange"]');
      await sparePartsNav.waitFor({ state: 'visible' });
      await sparePartsNav.click();

      // Bascule vers le sous-onglet "Par Équipement"
      const byEquipmentTab = page.getByRole('button', {
        name: /Par Équipement/i,
      });
      await byEquipmentTab.waitFor({ state: 'visible' });
      await byEquipmentTab.click();

      // Vérifie que la vue Par Équipement est bien rendue (champ de recherche ou bouton d'ajout/import)
      const searchOrAdd = page
        .locator('input[type="text"], input[type="search"], button')
        .filter({ hasText: /Importer|Ajouter|Exporter/i })
        .first();
      await searchOrAdd.waitFor({ state: 'visible' });

      const bodyText = await page.locator('main').textContent();
      assert.match(
        bodyText ?? '',
        /GTG|Pièce|Nomenclature|Équipement/i,
        'La vue Par Équipement doit afficher le contenu nomenclature'
      );

      assert.equal(pageErrors.length, 0, `Erreurs JS inattendues: ${pageErrors.join('; ')}`);
    } finally {
      await ctx.cleanup();
    }
  });
});
