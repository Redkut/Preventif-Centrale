import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startAppServer } from '../helpers/appServer.mjs';
import {
  cleanE2eTmpRoot,
  createIsolatedContext,
  launchHeadlessBrowser,
} from '../helpers/browser.mjs';

describe('E2E — Modale Relevé hebdomadaire (1280×720, focus, baisse compteur)', () => {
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

  it('ouvre la modale, affiche Enregistrer le relevé à 1280×720, ferme par Échap avec retour du focus et confirme une baisse de compteur', async () => {
    const ctx = await createIsolatedContext(browser, {
      viewport: { width: 1280, height: 720 },
    });
    const pageErrors = [];
    try {
      const page = await ctx.newPage();
      page.on('pageerror', (err) => pageErrors.push(String(err)));

      await page.goto(server.baseUrl, { waitUntil: 'domcontentloaded' });

      const opener = page.getByRole('button', { name: /Relevé hebdomadaire/i });
      await opener.waitFor({ state: 'visible' });
      await opener.click();

      const dialog = page.locator('[role="dialog"]');
      await dialog.waitFor({ state: 'visible' });

      // 1. Bouton "Enregistrer le relevé" visible dans le viewport 1280x720
      const submitBtn = dialog.getByRole('button', {
        name: /Enregistrer le relevé/i,
      });
      await submitBtn.waitFor({ state: 'visible' });
      const box = await submitBtn.boundingBox();
      assert.ok(box, 'Le bouton Enregistrer le relevé doit avoir une boundingBox');
      assert.ok(
        box.y >= 0 && box.y + box.height <= 720,
        `Le bouton Enregistrer le relevé doit être visible dans le viewport 720px (y=${box.y}, h=${box.height})`
      );

      // 2. Fermeture par Échap + retour du focus sur le bouton d'ouverture
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });

      const activeBtnText = await page.evaluate(
        () => document.activeElement?.textContent?.trim() ?? ''
      );
      assert.match(
        activeBtnText,
        /Relevé hebdomadaire/i,
        `Le focus doit revenir sur le bouton d'ouverture (reçu: "${activeBtnText}")`
      );

      // 3. Confirmation affichée quand un compteur baisse
      await opener.click();
      await dialog.waitFor({ state: 'visible' });

      const firstCounterInput = dialog.locator('input[type="number"]').first();
      await firstCounterInput.waitFor({ state: 'visible' });
      const currentVal = Number(await firstCounterInput.inputValue());
      assert.ok(currentVal > 10, `Valeur initiale attendue > 10 (reçu ${currentVal})`);

      await firstCounterInput.fill(String(Math.max(0, currentVal - 50)));
      await submitBtn.click();

      const alertBanner = dialog.locator('[role="alert"]');
      await alertBanner.waitFor({ state: 'visible' });
      const alertText = await alertBanner.textContent();
      assert.match(
        alertText ?? '',
        /compteur\(s\) en baisse/i,
        `La confirmation de baisse doit s'afficher (reçu: "${alertText}")`
      );

      const confirmBtn = dialog.getByRole('button', {
        name: /Confirmer la baisse et enregistrer/i,
      });
      await confirmBtn.waitFor({ state: 'visible' });

      assert.equal(pageErrors.length, 0, `Erreurs JS inattendues: ${pageErrors.join('; ')}`);
    } finally {
      await ctx.cleanup();
    }
  });
});
