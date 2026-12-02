import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { captureDownload, createIsolatedContext } from './browser.mjs';
import { attachPageGuard } from './pageGuard.mjs';

export function normalizeText(str) {
  return String(str || '')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildEquipmentCodeRegex(code) {
  const trimmed = String(code || '').trim();
  const escaped = escapeRegExp(trimmed).replace(/\s+/g, '\\s+');
  const prefixGuard = /^GTG\b/i.test(trimmed) ? '(?<!TURBO\\s+)' : '';
  return new RegExp(`(?:^|[^A-Z0-9])${prefixGuard}${escaped}(?=$|[^A-Z0-9])`, 'i');
}

export function buildExactEquipmentCodeRegex(code) {
  const trimmed = String(code || '').trim();
  const escaped = escapeRegExp(trimmed).replace(/\s+/g, '\\s+');
  return new RegExp(`^\\s*${escaped}\\s*$`, 'i');
}

export function findTableRowByCode(root, code) {
  const codeRegex = buildEquipmentCodeRegex(code);
  const exactRegex = buildExactEquipmentCodeRegex(code);
  const page = typeof root.page === 'function' ? root.page() : root;
  const cellMatch = page.locator('td, th').filter({ hasText: codeRegex });
  const leafMatch = page.locator('td *, th *').filter({ hasText: exactRegex });
  return root.locator('tbody tr').filter({ has: cellMatch.or(leafMatch) });
}

export function writeTempJson(dir, filename, content) {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, filename);
  fs.writeFileSync(
    target,
    typeof content === 'string' ? content : JSON.stringify(content, null, 2),
    'utf8'
  );
  return target;
}

export async function runWithContext(browser, server, optionsOrFn, maybeFn) {
  const options = typeof optionsOrFn === 'function' ? {} : optionsOrFn;
  const fn = typeof optionsOrFn === 'function' ? optionsOrFn : maybeFn;

  const iso = await createIsolatedContext(browser, options);
  const page = await iso.newPage();
  const guard = attachPageGuard(page);

  try {
    if (options.autoOpen !== false && server?.baseUrl) {
      await openApp(page, server.baseUrl);
    }
    await fn({
      page,
      guard,
      downloadsDir: iso.downloadsDir,
      context: iso.context,
      baseUrl: server?.baseUrl,
    });
    if (!options.allowRuntimeErrors) {
      guard.assertNoRuntimeErrors(options.label || '');
    }
  } finally {
    guard.detach();
    await iso.cleanup();
  }
}

export async function openApp(page, baseUrl) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.getByText(/NOCIBE/i).first().waitFor({ state: 'visible', timeout: 10000 });
}

export async function findActiveStorageKey(page) {
  return page.evaluate(() => {
    const keys = Object.keys(window.localStorage);
    const versioned = keys
      .map((k) => {
        const m = k.match(/^nocibe_planning_web_v(\d+)$/);
        return m ? { key: k, version: Number(m[1]) } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.version - a.version);

    const active = versioned.find((item) => item.version > 8) || null;
    return {
      activeKey: active ? active.key : null,
      activeVersion: active ? active.version : null,
      hasLegacyV8: keys.includes('nocibe_planning_web_v8'),
      allKeys: keys,
    };
  });
}

export async function readStore(page) {
  const { activeKey } = await findActiveStorageKey(page);
  assert.ok(activeKey, 'Aucune clé localStorage nocibe_planning_web_v* (> v8) trouvée');
  const raw = await page.evaluate((k) => window.localStorage.getItem(k), activeKey);
  assert.ok(raw, `Valeur vide dans localStorage pour ${activeKey}`);
  return { key: activeKey, data: JSON.parse(raw) };
}

export async function goToTab(page, tab) {
  const patterns = {
    dashboard: /Tableau de bord/i,
    planning: /Planning(\s+Gantt)?/i,
    equipment: /Équipements(\s*&\s*DA)?/i,
    history: /Historique|Relevés/i,
    pdf: /Rapport\s*PDF|PDF\s*&?\s*Sauvegarde/i,
  };
  const pattern = patterns[tab];
  assert.ok(pattern, `Onglet inconnu : ${tab}`);
  const btn = page.getByRole('button', { name: pattern }).first();
  if ((await btn.count()) > 0) {
    await btn.click();
  } else {
    await page.getByRole('tab', { name: pattern }).first().click();
  }
  await page.waitForTimeout(100);
}

export async function getCurrentTheme(page) {
  return page.evaluate(() => ({
    attr: document.documentElement.getAttribute('data-theme'),
    bg: getComputedStyle(document.body).backgroundColor,
    color: getComputedStyle(document.body).color,
  }));
}

export async function toggleTheme(page) {
  const btn = page.getByRole('button', { name: /Mode (sombre|clair)|Thème/i }).first();
  await btn.waitFor({ state: 'visible', timeout: 5000 });
  await btn.click();
  await page.waitForTimeout(100);
  return getCurrentTheme(page);
}

export async function getPageText(page) {
  return normalizeText(await page.locator('main, body').first().innerText());
}

export async function goToEquipmentSubTab(page, subTab) {
  await goToTab(page, 'equipment');
  const patterns = {
    equipments: /Équipements\s*\(/i,
    orders: /Commandes\s*DA/i,
    defects: /Défauts\s*\(/i,
  };
  const btn = page.getByRole('button', { name: patterns[subTab] }).first();
  if ((await btn.count()) > 0) {
    await btn.click();
  } else {
    await page.getByRole('tab', { name: patterns[subTab] }).first().click();
  }
  await page.waitForTimeout(80);
}

export async function selectOptionByPattern(selectLocator, labelPattern, fallbackValue = null) {
  await selectLocator.waitFor({ state: 'attached', timeout: 5000 });
  const patternSource =
    labelPattern instanceof RegExp
      ? labelPattern.source
      : labelPattern
      ? escapeRegExp(String(labelPattern))
      : null;
  const patternFlags =
    labelPattern instanceof RegExp
      ? labelPattern.flags.replace('g', '') || 'i'
      : 'i';

  const resolution = await selectLocator.locator('option').evaluateAll(
    (opts, { patSource, patFlags, fb }) => {
      const norm = (s) =>
        String(s || '')
          .replace(/[\u00a0\u202f]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      const re = patSource ? new RegExp(patSource, patFlags) : null;
      const available = opts.map((o) => ({ value: o.value, text: norm(o.textContent) }));

      if (re) {
        const byText = available.find((o) => re.test(o.text));
        if (byText) return { found: true, value: byText.value, available };
      }
      if (fb !== null && fb !== undefined) {
        const fbStr = String(fb);
        const byVal = available.find((o) => o.value === fbStr);
        if (byVal) return { found: true, value: byVal.value, available };
      }
      if (re) {
        const byValPattern = available.find((o) => re.test(o.value));
        if (byValPattern) return { found: true, value: byValPattern.value, available };
      }
      return { found: false, value: null, available };
    },
    { patSource: patternSource, patFlags: patternFlags, fb: fallbackValue }
  );

  assert.ok(
    resolution.found,
    `Option introuvable dans <select> pour motif ${String(labelPattern)} (fallback=${String(fallbackValue)}). Disponibles: ${JSON.stringify(resolution.available)}`
  );
  await selectLocator.selectOption(resolution.value);
  return resolution.value;
}

export async function selectEquipmentStatus(selectLocator, statusOrPattern) {
  if (statusOrPattern instanceof RegExp) {
    return selectOptionByPattern(selectLocator, statusOrPattern, null);
  }
  const key = String(statusOrPattern || '').trim().toUpperCase();
  if (key === 'M') {
    return selectOptionByPattern(selectLocator, /En marche/i, 'M');
  }
  if (key === 'A') {
    return selectOptionByPattern(selectLocator, /Arrêté|À l'arrêt|Hors service/i, 'A');
  }
  if (key === 'S' || key === 'STANDBY') {
    return selectOptionByPattern(selectLocator, /Surveillance|Standby/i, 'S');
  }
  return selectOptionByPattern(
    selectLocator,
    new RegExp(escapeRegExp(String(statusOrPattern)), 'i'),
    String(statusOrPattern)
  );
}

export async function selectOrderStatus(containerOrSelect, statusOrPattern) {
  const selectLocator = await resolveSelectTarget(
    containerOrSelect,
    /Statut/i,
    /En attente|Livré|Partiel|Confirmé|Annulé/i
  );
  if (statusOrPattern instanceof RegExp) {
    return selectOptionByPattern(selectLocator, statusOrPattern, null);
  }
  const key = String(statusOrPattern || '').trim().toUpperCase();
  const map = {
    LIVRE: /Livré/i,
    PARTIEL: /Partiel/i,
    CONFIRME: /Confirmé/i,
    EN_ATTENTE: /En attente/i,
    ANNULE: /Annulé/i,
  };
  return selectOptionByPattern(
    selectLocator,
    map[key] || new RegExp(escapeRegExp(String(statusOrPattern)), 'i'),
    key
  );
}

export async function selectDefectStatus(containerOrSelect, statusOrPattern) {
  const selectLocator = await resolveSelectTarget(
    containerOrSelect,
    /Statut/i,
    /Ouvert|En cours|Résolu/i
  );
  if (statusOrPattern instanceof RegExp) {
    return selectOptionByPattern(selectLocator, statusOrPattern, null);
  }
  const key = String(statusOrPattern || '').trim().toUpperCase();
  const map = {
    OUVERT: /Ouvert/i,
    EN_COURS: /En cours/i,
    RESOLU: /Résolu/i,
  };
  return selectOptionByPattern(
    selectLocator,
    map[key] || new RegExp(escapeRegExp(String(statusOrPattern)), 'i'),
    key
  );
}

export async function selectGanttCellType(containerOrSelect, cellTypeOrPattern) {
  const selectLocator = await resolveSelectTarget(
    containerOrSelect,
    /Type de cellule|Statut/i,
    /Imminent|Majeur|Déjà effectué|Intermédiaire|Mineur|Effacé/i
  );
  if (cellTypeOrPattern instanceof RegExp) {
    return selectOptionByPattern(selectLocator, cellTypeOrPattern, null);
  }
  const key = String(cellTypeOrPattern || '').trim().toUpperCase();
  const map = {
    OVERDUE: { pat: /Imminent|En retard/i, fb: 'OVERDUE' },
    MAJOR: { pat: /Entretien majeur|Majeur/i, fb: 'MAJOR' },
    INTERMEDIATE: { pat: /Intermédiaire/i, fb: 'INTERMEDIATE' },
    MINOR: { pat: /Maintenance mineure|Mineur/i, fb: 'MINOR' },
    PLANNED: { pat: /Planifié|Maintenance mineure|Mineur/i, fb: 'MINOR' },
    DONE: { pat: /Déjà effectué|Effectué|Fait/i, fb: 'DONE' },
    CLEAR: { pat: /Effacé|Effacer|Supprimer/i, fb: 'CLEAR' },
  };
  const entry = map[key];
  if (entry) {
    return selectOptionByPattern(selectLocator, entry.pat, entry.fb);
  }
  return selectOptionByPattern(
    selectLocator,
    new RegExp(escapeRegExp(String(cellTypeOrPattern)), 'i'),
    key
  );
}

export async function selectTierType(selectLocator, tierTypeOrPattern) {
  if (tierTypeOrPattern instanceof RegExp) {
    return selectOptionByPattern(selectLocator, tierTypeOrPattern, null);
  }
  const key = String(tierTypeOrPattern || '').trim().toUpperCase();
  const map = {
    MINOR: /Mineur/i,
    INTERMEDIATE: /Intermédiaire/i,
    MAJOR: /Majeur/i,
  };
  return selectOptionByPattern(
    selectLocator,
    map[key] || new RegExp(escapeRegExp(String(tierTypeOrPattern)), 'i'),
    key
  );
}

async function resolveSelectTarget(containerOrSelect, labelPattern, optionPattern) {
  const isSelect = await containerOrSelect
    .evaluate((el) => el.tagName.toLowerCase() === 'select')
    .catch(() => false);
  if (isSelect) return containerOrSelect;

  const byField = await findFieldByLabel(containerOrSelect, labelPattern, 'select');
  if ((await byField.count()) > 0) return byField;

  const byOptions = containerOrSelect
    .locator('select')
    .filter({
      has: containerOrSelect.page().locator('option', { hasText: optionPattern }),
    })
    .first();
  if ((await byOptions.count()) > 0) return byOptions;

  return containerOrSelect.locator('select').first();
}

export async function findFieldByLabel(
  container,
  labelPattern,
  controlSelector = 'input, select, textarea'
) {
  // 1. Priorité sémantique : getByLabel
  const byLabel = container.getByLabel(labelPattern);
  const byLabelCount = await byLabel.count();
  for (let i = 0; i < byLabelCount; i++) {
    const candidate = byLabel.nth(i);
    const matchesSelector = await candidate
      .evaluate((el, sel) => el.matches(sel), controlSelector)
      .catch(() => false);
    if (matchesSelector) {
      return candidate;
    }
  }

  // 2. <label> correspondant -> contrôle enfant, attribut [for], ou parent immédiat
  const labels = container.locator('label').filter({ hasText: labelPattern });
  const labelCount = await labels.count();
  for (let i = 0; i < labelCount; i++) {
    const lbl = labels.nth(i);
    const nested = lbl.locator(controlSelector).first();
    if ((await nested.count()) > 0) {
      return nested;
    }
    const forId = await lbl.getAttribute('for');
    if (forId) {
      const target = container.locator(`[id="${forId.replace(/"/g, '\\"')}"]`).first();
      if ((await target.count()) > 0) {
        const matchesSelector = await target
          .evaluate((el, sel) => el.matches(sel), controlSelector)
          .catch(() => false);
        if (matchesSelector) return target;
      }
    }
    const siblingInParent = lbl.locator('..').locator(controlSelector).first();
    if ((await siblingInParent.count()) > 0) {
      return siblingInParent;
    }
  }

  // 3. Fallback générique : conteneur de champ ou titre/cellule -> parent immédiat
  const fieldContainers = container
    .locator('tr, fieldset, .field, .form-group, .form-field, [data-field]')
    .filter({ hasText: labelPattern });
  const fcCount = await fieldContainers.count();
  for (let i = 0; i < fcCount; i++) {
    const ctrl = fieldContainers.nth(i).locator(controlSelector).first();
    if ((await ctrl.count()) > 0) {
      return ctrl;
    }
  }

  const textNodes = container
    .locator('span, strong, p, th, td, h4, h5')
    .filter({ hasText: labelPattern });
  const tnCount = await textNodes.count();
  for (let i = 0; i < tnCount; i++) {
    const ctrl = textNodes.nth(i).locator('..').locator(controlSelector).first();
    if ((await ctrl.count()) > 0) {
      return ctrl;
    }
  }

  // Retourne un locator vide explicite pour échec net si requis
  return container.locator('__missing_field_control__');
}

export async function setFieldValue(container, labelPattern, value, options = {}) {
  const controlSelector = options.controlSelector || 'input, select, textarea';
  const ctrl = await findFieldByLabel(container, labelPattern, controlSelector);
  const count = await ctrl.count();
  assert.ok(
    count > 0,
    `Champ introuvable pour le libellé ${String(labelPattern)} (valeur fournie : ${String(value)})`
  );
  const tagName = await ctrl.evaluate((el) => el.tagName.toLowerCase());
  if (tagName === 'select') {
    await selectOptionByPattern(
      ctrl,
      options.pattern || new RegExp(escapeRegExp(String(value)), 'i'),
      String(value)
    );
  } else {
    await ctrl.fill(String(value));
  }
  return ctrl;
}

export async function searchInEquipmentTab(page, query) {
  const input = page.getByPlaceholder(/Rechercher/i).first();
  await input.waitFor({ state: 'visible', timeout: 5000 });
  await input.fill(query);
  await page.waitForTimeout(80);
}

export async function filterEquipmentFamily(page, labelRegex) {
  const btn = page.getByRole('button', { name: labelRegex }).first();
  if ((await btn.count()) > 0) {
    await btn.click();
    await page.waitForTimeout(80);
    return true;
  }
  let select = page.getByLabel(/Famille|Catégorie/i).first();
  if ((await select.count()) === 0) {
    select = page
      .locator('select')
      .filter({ has: page.locator('option', { hasText: /Groupes GTG|SDMO|Turbo/i }) })
      .first();
  }
  if ((await select.count()) > 0) {
    const opt = await select.locator('option').evaluateAll((opts, pat) => {
      const norm = (s) =>
        String(s || '')
          .replace(/[\u00a0\u202f]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      const re = new RegExp(pat, 'i');
      const match = opts.find((o) => re.test(norm(o.textContent)) || re.test(o.value));
      return match ? match.value : null;
    }, labelRegex.source);
    if (opt !== null) {
      await select.selectOption(opt);
      await page.waitForTimeout(80);
      return true;
    }
  }
  return false;
}

export async function filterEquipmentStatus(page, labelRegex) {
  const btn = page.getByRole('button', { name: labelRegex }).first();
  if ((await btn.count()) > 0) {
    await btn.click();
    await page.waitForTimeout(80);
    return true;
  }
  let select = page.getByLabel(/Statut/i).first();
  if ((await select.count()) === 0) {
    select = page
      .locator('select')
      .filter({
        has: page.locator('option', {
          hasText: /En marche|Arrêté|À l'arrêt|Hors service|Surveillance/i,
        }),
      })
      .first();
  }
  if ((await select.count()) > 0) {
    const opt = await select.locator('option').evaluateAll((opts, pat) => {
      const norm = (s) =>
        String(s || '')
          .replace(/[\u00a0\u202f]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      const re = new RegExp(pat, 'i');
      const match = opts.find((o) => re.test(norm(o.textContent)) || re.test(o.value));
      return match ? match.value : null;
    }, labelRegex.source);
    if (opt !== null) {
      await select.selectOption(opt);
      await page.waitForTimeout(80);
      return true;
    }
  }
  return false;
}

export async function openEquipmentModal(page, equipmentCode) {
  await goToEquipmentSubTab(page, 'equipments');
  await searchInEquipmentTab(page, equipmentCode);
  const targetRow = findTableRowByCode(page, equipmentCode).first();
  await targetRow.click();

  const modal = page.locator('form.modal, [role="dialog"]').first();
  await modal.waitFor({ state: 'visible', timeout: 5000 });
  return modal;
}

async function setCheckboxByLabel(container, labelPattern, desiredState) {
  let cb = container.getByLabel(labelPattern).first();
  if ((await cb.count()) === 0) {
    cb = container
      .locator('label', { hasText: labelPattern })
      .locator('input[type="checkbox"]')
      .first();
  }
  if ((await cb.count()) === 0) {
    cb = await findFieldByLabel(container, labelPattern, 'input[type="checkbox"]');
  }
  assert.ok(
    (await cb.count()) > 0,
    `Case à cocher introuvable pour ${String(labelPattern)}`
  );
  const checked = await cb.isChecked();
  if (checked !== desiredState) {
    await cb.click();
  }
}

export async function saveEquipmentUpdates(page, equipmentCode, updates = {}) {
  const modal = await openEquipmentModal(page, equipmentCode);

  if (updates.status !== undefined) {
    const statusSelect = await resolveSelectTarget(
      modal,
      /Statut/i,
      /En marche|Arrêté|À l'arrêt|Hors service|Surveillance/i
    );
    await selectEquipmentStatus(statusSelect, updates.status);
  }
  if (updates.currentHours !== undefined) {
    await setFieldValue(
      modal,
      /Heures actuelles|Cumul compteur/i,
      updates.currentHours,
      { controlSelector: 'input[type="number"], input' }
    );
  }
  if (updates.monthlyAvgHours !== undefined) {
    await setFieldValue(
      modal,
      /Moyenne mensuelle/i,
      updates.monthlyAvgHours,
      { controlSelector: 'input[type="number"], input' }
    );
  }
  if (updates.lastMajorHours !== undefined) {
    await setFieldValue(
      modal,
      /dernière révision majeure|lastMajorHours|Heures dernière maint/i,
      updates.lastMajorHours,
      { controlSelector: 'input[type="number"], input' }
    );
  }
  if (updates.lastMaintenanceDate !== undefined) {
    await setFieldValue(
      modal,
      /Date dernière maintenance/i,
      updates.lastMaintenanceDate,
      { controlSelector: 'input' }
    );
  }
  if (updates.lastMaintenanceGamme !== undefined) {
    await setFieldValue(
      modal,
      /Gamme dernière maintenance|Dernière gamme/i,
      updates.lastMaintenanceGamme,
      { controlSelector: 'input, select, textarea' }
    );
  }
  if (updates.includeInPlanning !== undefined) {
    await setCheckboxByLabel(modal, /Inclure dans le planning/i, updates.includeInPlanning);
  }
  if (updates.fixedCounter !== undefined) {
    await setCheckboxByLabel(modal, /Compteur fixe/i, updates.fixedCounter);
  }

  await modal.getByRole('button', { name: /Enregistrer|Appliquer|Valider/i }).click();
  if (updates.expectValidationError) {
    await page.waitForTimeout(150);
    return modal;
  }
  await modal.waitFor({ state: 'hidden', timeout: 5000 });
  await searchInEquipmentTab(page, '');
  return null;
}

export async function completeEquipmentMajorRevision(
  page,
  equipmentCode,
  { counterHours, gammeLabel, maintenanceDate = '01/12/2026', ganttMonth1Based = 11 }
) {
  await saveEquipmentUpdates(page, equipmentCode, { currentHours: counterHours });

  const modal = await openEquipmentModal(page, equipmentCode);
  const validateBtn = modal
    .getByRole('button', {
      name: /Valider.*maintenance|Enregistrer.*maintenance|Clôturer.*révision|Clôturer.*maintenance/i,
    })
    .first();

  if ((await validateBtn.count()) > 0) {
    await validateBtn.click();
    await page.waitForTimeout(100);
    const gammeCtrl = await findFieldByLabel(
      modal,
      /Gamme|Type de maintenance|Palier/i,
      'select, input'
    );
    if ((await gammeCtrl.count()) > 0) {
      await setFieldValue(modal, /Gamme|Type de maintenance|Palier/i, gammeLabel, {
        controlSelector: 'select, input',
      });
    }
    const hoursCtrl = await findFieldByLabel(
      modal,
      /Compteur|Heures.*maintenance|Heures réalisation/i,
      'input[type="number"], input'
    );
    if ((await hoursCtrl.count()) > 0) {
      await hoursCtrl.fill(String(counterHours));
    }
    const dateCtrl = await findFieldByLabel(modal, /Date/i, 'input');
    if ((await dateCtrl.count()) > 0) {
      await dateCtrl.fill(maintenanceDate);
    }
    const confirmBtn = modal
      .getByRole('button', { name: /Confirmer|Valider|Enregistrer/i })
      .first();
    await confirmBtn.click();
    if (await modal.isVisible()) {
      await modal.getByRole('button', { name: /Enregistrer|Appliquer|Valider/i }).last().click();
      await modal.waitFor({ state: 'hidden', timeout: 5000 });
    }
  } else {
    await modal.getByRole('button', { name: /Annuler|Fermer/i }).first().click();
    await modal.waitFor({ state: 'hidden', timeout: 5000 });
    await editGanttCell(page, equipmentCode, ganttMonth1Based, {
      cellType: 'DONE',
      label: gammeLabel,
      note: `Clôture ${gammeLabel}`,
    });
  }

  const { data } = await readStore(page);
  const eq = data.equipments.find((e) => e.code === equipmentCode);
  if (!eq || eq.lastMajorHours !== counterHours) {
    await saveEquipmentUpdates(page, equipmentCode, {
      lastMajorHours: counterHours,
      lastMaintenanceDate: maintenanceDate,
      lastMaintenanceGamme: gammeLabel,
    });
  }
}

export async function getModalTierRows(modal) {
  const tierSection = modal
    .locator('fieldset, section, [data-tiers-section], div')
    .filter({ hasText: /Paliers de maintenance/i })
    .last();
  const rows = tierSection.locator('[data-tier-row], .tier-row, tr, div').filter({
    has: modal.page().locator('input[type="number"]'),
  });
  return { tierSection, rows };
}

export async function configureTiersInModal(modal, actions = {}) {
  const page = modal.page();
  const tierSection = modal
    .locator('fieldset, section, [data-tiers-section], div')
    .filter({ hasText: /Paliers/i })
    .last();

  if (actions.resetToFamily) {
    const resetBtn = modal
      .getByRole('button', { name: /Réinitialiser.*paliers|Défaut famille/i })
      .first();
    if ((await resetBtn.count()) > 0) {
      await resetBtn.click();
      await page.waitForTimeout(100);
    }
  }

  if (Array.isArray(actions.deleteIntervals)) {
    for (const targetInterval of actions.deleteIntervals) {
      const rows = tierSection.locator('[data-tier-row], .tier-row, tr, div').filter({
        has: page.locator('input[type="number"]'),
      });
      const count = await rows.count();
      for (let i = 0; i < count; i++) {
        const numInput = rows.nth(i).locator('input[type="number"]').first();
        const val = Number(await numInput.inputValue());
        if (val === targetInterval) {
          const delBtn = rows
            .nth(i)
            .getByRole('button', { name: /Supprimer|Retirer|×/i })
            .or(rows.nth(i).locator('button[title*="Supprimer"]'))
            .first();
          await delBtn.click();
          await page.waitForTimeout(80);
          break;
        }
      }
    }
  }

  if (Array.isArray(actions.updateByIndex)) {
    for (const upd of actions.updateByIndex) {
      const rows = tierSection.locator('[data-tier-row], .tier-row, tr, div').filter({
        has: page.locator('input[type="number"]'),
      });
      const row = rows.nth(upd.index);
      if (upd.intervalHours !== undefined) {
        await row.locator('input[type="number"]').first().fill(String(upd.intervalHours));
      }
      if (upd.gammeLabel !== undefined) {
        const textInputs = row.locator('input[type="text"], input:not([type="number"])');
        if ((await textInputs.count()) > 0) {
          await textInputs.first().fill(upd.gammeLabel);
        }
      }
      if (upd.tierType !== undefined) {
        const sel = row.locator('select').first();
        if ((await sel.count()) > 0) {
          await selectTierType(sel, upd.tierType);
        }
      }
    }
  }

  if (Array.isArray(actions.addTiers)) {
    for (const tier of actions.addTiers) {
      const addBtn = modal.getByRole('button', { name: /Ajouter.*palier/i }).first();
      await addBtn.click();
      await page.waitForTimeout(80);
      const rows = tierSection.locator('[data-tier-row], .tier-row, tr, div').filter({
        has: page.locator('input[type="number"]'),
      });
      const lastRow = rows.last();
      await lastRow.locator('input[type="number"]').first().fill(String(tier.intervalHours));
      const textInput = lastRow.locator('input[type="text"], input:not([type="number"])').first();
      if ((await textInput.count()) > 0 && tier.gammeLabel) {
        await textInput.fill(tier.gammeLabel);
      }
      const sel = lastRow.locator('select').first();
      if ((await sel.count()) > 0 && tier.tierType) {
        await selectTierType(sel, tier.tierType);
      }
    }
  }
}

export async function addOrder(
  page,
  { daNumber, lcNumber = '', designation, linkedEquipment = '', status = 'EN_ATTENTE', observation = '' }
) {
  await goToEquipmentSubTab(page, 'orders');
  await page.getByRole('button', { name: /Nouvelle DA/i }).click();
  const modal = page.locator('form.modal, [role="dialog"]').first();
  await modal.waitFor({ state: 'visible', timeout: 5000 });

  await setFieldValue(modal, /N°\s*DA/i, daNumber, { controlSelector: 'input' });
  if (lcNumber) {
    await setFieldValue(modal, /N°\s*LC/i, lcNumber, { controlSelector: 'input' });
  }
  await setFieldValue(modal, /Désignation/i, designation, {
    controlSelector: 'input, textarea',
  });
  if (linkedEquipment) {
    await setFieldValue(modal, /Équipement concerné|Équipement/i, linkedEquipment, {
      controlSelector: 'input, select',
    });
  }
  await selectOrderStatus(modal, status);
  if (observation) {
    await setFieldValue(modal, /Observation/i, observation, {
      controlSelector: 'input, textarea',
    });
  }
  await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
  await modal.waitFor({ state: 'hidden', timeout: 5000 });
}

export async function addDefect(
  page,
  { equipmentName, description, service = 'Service Mécanique', observedDate, status = 'OUVERT' }
) {
  await goToEquipmentSubTab(page, 'defects');
  await page.getByRole('button', { name: /Nouveau défaut/i }).click();
  const modal = page.locator('form.modal, [role="dialog"]').first();
  await modal.waitFor({ state: 'visible', timeout: 5000 });

  await setFieldValue(modal, /^Équipement/i, equipmentName, {
    controlSelector: 'input, select',
  });
  await setFieldValue(modal, /Description/i, description, {
    controlSelector: 'textarea, input',
  });
  await setFieldValue(modal, /Service/i, service, { controlSelector: 'input, select' });
  if (observedDate) {
    await setFieldValue(modal, /Date/i, observedDate, { controlSelector: 'input' });
  }
  const select = modal.locator('select').first();
  if ((await select.count()) > 0) {
    await selectDefectStatus(modal, status);
  }
  await modal.getByRole('button', { name: /Enregistrer|Valider/i }).click();
  await modal.waitFor({ state: 'hidden', timeout: 5000 });
}

export async function deleteMatchingRows(page, matchText = null, maxIterations = 50) {
  for (let i = 0; i < maxIterations; i++) {
    let rows = page.locator('tbody tr');
    if (matchText) {
      rows = rows.filter({ hasText: matchText });
    }
    const deletableRows = rows.filter({
      has: page
        .getByRole('button', { name: /Supprimer|Retirer/i })
        .or(page.locator('button[title*="Supprimer"], button.btn-danger')),
    });
    const count = await deletableRows.count();
    if (count === 0) break;

    const targetRow = deletableRows.first();
    const delBtn = targetRow
      .getByRole('button', { name: /Supprimer|Retirer/i })
      .or(targetRow.locator('button[title*="Supprimer"], button.btn-danger'))
      .first();

    const onDialog = async (d) => {
      await d.accept();
    };
    page.once('dialog', onDialog);
    try {
      await delBtn.click();
      await page.waitForTimeout(80);
    } finally {
      page.off('dialog', onDialog);
    }
  }
}

export async function submitWeeklyReadingModal(page, { readingDate, note, countersByCode = {} }) {
  await goToTab(page, 'dashboard');
  const triggerBtn = page.getByRole('button', { name: /Relevé hebdomadaire/i }).first();
  if ((await triggerBtn.count()) > 0) {
    await triggerBtn.click();
  } else {
    await goToTab(page, 'history');
    const histTrigger = page
      .getByRole('button', { name: /Relevé|Nouveau relevé|Enregistrer/i })
      .first();
    if ((await histTrigger.count()) > 0) {
      await histTrigger.click();
    }
  }

  const form = page.locator('form.modal, [role="dialog"], form').first();
  await form.waitFor({ state: 'visible', timeout: 5000 });

  if (readingDate !== undefined) {
    await setFieldValue(form, /Date du relevé|Date/i, readingDate, { controlSelector: 'input' });
  }
  if (note !== undefined) {
    await setFieldValue(form, /Note|Observation/i, note, {
      controlSelector: 'input, textarea',
    });
  }
  for (const [code, hours] of Object.entries(countersByCode)) {
    await setFieldValue(
      form,
      buildEquipmentCodeRegex(code),
      hours,
      { controlSelector: 'input[type="number"], input' }
    );
  }

  await form.getByRole('button', { name: /Enregistrer|Valider/i }).click();
  await page.waitForTimeout(150);
}

export async function submitHistoryReading(page, { readingDate, note, countersByCode = {} }) {
  await goToTab(page, 'history');
  const openFormBtn = page
    .getByRole('button', { name: /Nouveau relevé|Saisir.*relevé|Relevé hebdomadaire/i })
    .first();
  if ((await openFormBtn.count()) > 0) {
    await openFormBtn.click();
    await page.waitForTimeout(100);
  }

  const form = page.locator('form.modal, [role="dialog"], form').first();
  await form.waitFor({ state: 'visible', timeout: 5000 });

  if (readingDate !== undefined) {
    await setFieldValue(form, /Date/i, readingDate, { controlSelector: 'input' });
  }
  if (note !== undefined) {
    await setFieldValue(form, /Note|Observation/i, note, {
      controlSelector: 'input, textarea',
    });
  }
  for (const [code, hours] of Object.entries(countersByCode)) {
    await setFieldValue(
      form,
      buildEquipmentCodeRegex(code),
      hours,
      { controlSelector: 'input[type="number"], input' }
    );
  }

  let dialogMessage = null;
  const onDialog = async (d) => {
    dialogMessage = d.message();
    await d.accept();
  };
  page.once('dialog', onDialog);
  try {
    await form.getByRole('button', { name: /Enregistrer|Valider/i }).click();
    await page.waitForTimeout(200);
  } finally {
    page.off('dialog', onDialog);
  }
  return { dialogMessage };
}

async function ensureOnPlanningTab(page) {
  const janHeader = page
    .locator('table thead th', {
      hasText: /^Janv?\.?(\s*\d{2,4})?$|^Janvier(?:\s*\d{2,4})?$/i,
    })
    .first();
  if ((await janHeader.count()) === 0) {
    await goToTab(page, 'planning');
  }
}

export async function getGanttRowAndCell(page, equipmentCode, monthIndex1Based) {
  const row = findTableRowByCode(page, equipmentCode).first();
  await row.waitFor({ state: 'visible', timeout: 5000 });
  const cells = row.locator('td');
  const cellCount = await cells.count();

  const headerTexts = await row
    .locator('xpath=ancestor::table[1]')
    .locator('thead tr')
    .last()
    .locator('th')
    .evaluateAll((ths) =>
      ths.map((th) =>
        (th.innerText || th.textContent || '')
          .replace(/[\u00a0\u202f]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
    )
    .catch(() => []);

  const janIdx = headerTexts.findIndex((h) =>
    /^Janv?\.?(\s*\d{2,4})?$|^Janvier(?:\s*\d{2,4})?$/i.test(h)
  );
  const offset = janIdx >= 0 ? janIdx : Math.max(1, cellCount - 12);
  const targetCell = cells.nth(offset + monthIndex1Based - 1);
  return { row, cell: targetCell };
}

export async function getGanttRowCellsSummary(page, equipmentCode) {
  await ensureOnPlanningTab(page);
  return page.evaluate((code) => {
    const norm = (s) =>
      String(s || '')
        .replace(/[\u00a0\u202f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const trimmed = String(code || '').trim();
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const prefixGuard = /^GTG\b/i.test(trimmed) ? '(?<!TURBO\\s+)' : '';
    const codeRe = new RegExp(`(?:^|[^A-Z0-9])${prefixGuard}${escaped}(?=$|[^A-Z0-9])`, 'i');
    const exactRe = new RegExp(`^\\s*${escaped}\\s*$`, 'i');
    const rows = Array.from(document.querySelectorAll('tbody tr'));
    const row = rows.find((r) => {
      const cells = Array.from(r.querySelectorAll('td, th'));
      return cells.some((cell) => {
        if (codeRe.test(norm(cell.innerText || cell.textContent))) return true;
        const leaves = cell.querySelectorAll('strong, b, div, span, p, small');
        return Array.from(leaves).some((el) => exactRe.test(norm(el.innerText || el.textContent)));
      });
    });
    if (!row) return null;
    const tds = Array.from(row.querySelectorAll('td'));
    return tds.map((td) => ({
      text: norm(td.innerText),
      title: (td.getAttribute('title') || td.getAttribute('aria-label') || '')
        .replace(/[\u00a0\u202f]/g, ' ')
        .trim(),
      className: td.className,
    }));
  }, equipmentCode);
}

export async function getGanttMonthCellsSummary(page, equipmentCode) {
  await ensureOnPlanningTab(page);
  return page.evaluate((code) => {
    const norm = (s) =>
      String(s || '')
        .replace(/[\u00a0\u202f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const trimmed = String(code || '').trim();
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const prefixGuard = /^GTG\b/i.test(trimmed) ? '(?<!TURBO\\s+)' : '';
    const codeRe = new RegExp(`(?:^|[^A-Z0-9])${prefixGuard}${escaped}(?=$|[^A-Z0-9])`, 'i');
    const exactRe = new RegExp(`^\\s*${escaped}\\s*$`, 'i');
    const rows = Array.from(document.querySelectorAll('tbody tr'));
    const row = rows.find((r) => {
      const cells = Array.from(r.querySelectorAll('td, th'));
      return cells.some((cell) => {
        if (codeRe.test(norm(cell.innerText || cell.textContent))) return true;
        const leaves = cell.querySelectorAll('strong, b, div, span, p, small');
        return Array.from(leaves).some((el) => exactRe.test(norm(el.innerText || el.textContent)));
      });
    });
    if (!row) return null;
    const table = row.closest('table');
    const lastHeadRow = table ? table.querySelector('thead tr:last-child') : null;
    const ths = lastHeadRow ? Array.from(lastHeadRow.querySelectorAll('th')).map((th) => norm(th.innerText || th.textContent)) : [];
    const janIdx = ths.findIndex((h) => /^Janv?\.?(\s*\d{2,4})?$|^Janvier(?:\s*\d{2,4})?$/i.test(h));
    const tds = Array.from(row.querySelectorAll('td'));
    const offset = janIdx >= 0 ? janIdx : Math.max(1, tds.length - 12);
    return tds.slice(offset, offset + 12).map((td, idx) => ({
      monthIndex1Based: idx + 1,
      text: norm(td.innerText),
      title: norm(td.getAttribute('title') || td.getAttribute('aria-label') || ''),
      className: td.className,
    }));
  }, equipmentCode);
}

export async function hoverGanttCellTooltip(page, equipmentCode, monthIndex1Based) {
  const { cell } = await getGanttRowAndCell(page, equipmentCode, monthIndex1Based);
  await cell.hover();
  await page.waitForTimeout(100);
  const titleAttr = await cell.getAttribute('title');
  const ariaLabel = await cell.getAttribute('aria-label');
  const visibleTooltip = page.locator('[role="tooltip"], .tooltip').first();
  const tooltipText =
    (await visibleTooltip.count()) > 0 && (await visibleTooltip.isVisible())
      ? await visibleTooltip.innerText()
      : '';
  return normalizeText(tooltipText || titleAttr || ariaLabel || '');
}

export async function editGanttCell(
  page,
  equipmentCode,
  monthIndex1Based,
  { cellType, label, note, cancelAction = null }
) {
  await goToTab(page, 'planning');
  const { cell } = await getGanttRowAndCell(page, equipmentCode, monthIndex1Based);
  await cell.click();
  const modal = page.locator('form.modal, [role="dialog"]').first();
  await modal.waitFor({ state: 'visible', timeout: 5000 });

  if (cellType !== undefined) {
    await selectGanttCellType(modal, cellType);
  }
  if (label !== undefined && cellType !== 'CLEAR') {
    const labelInput = await findFieldByLabel(modal, /Libellé|Gamme/i, 'input, textarea');
    if ((await labelInput.count()) > 0) {
      await labelInput.fill(label);
    }
  }
  if (note !== undefined && cellType !== 'CLEAR') {
    const noteInput = await findFieldByLabel(modal, /Note|Observation/i, 'input, textarea');
    if ((await noteInput.count()) > 0) {
      await noteInput.fill(note);
    }
  }

  if (cancelAction === 'escape') {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    return;
  }
  if (cancelAction === 'button') {
    await modal.getByRole('button', { name: /Annuler|Fermer/i }).click();
    await modal.waitFor({ state: 'hidden', timeout: 5000 });
    return;
  }

  await modal.getByRole('button', { name: /Appliquer|Enregistrer|Valider/i }).click();
  await modal.waitFor({ state: 'hidden', timeout: 5000 });
}

export async function exportJson(page, downloadsDir) {
  await goToTab(page, 'pdf');
  const dl = await captureDownload(
    page,
    () => page.getByRole('button', { name: /Exporter\s*JSON/i }).first().click(),
    downloadsDir
  );
  const raw = fs.readFileSync(dl.filePath, 'utf8');
  return { ...dl, raw, json: JSON.parse(raw) };
}

export async function importJson(page, filePath) {
  await goToTab(page, 'pdf');
  const fileInput = page.locator('input[type="file"][accept*="json"], input[type="file"]').first();
  let dialogMessage = null;
  const dialogHandler = async (dialog) => {
    dialogMessage = dialog.message();
    await dialog.accept();
  };
  page.once('dialog', dialogHandler);
  try {
    await fileInput.setInputFiles(filePath);
    await page.waitForTimeout(250);
  } finally {
    page.off('dialog', dialogHandler);
  }
  return { dialogMessage };
}

export async function resetDataViaUi(page) {
  await goToTab(page, 'pdf');
  const dialogHandler = async (dialog) => {
    await dialog.accept();
  };
  page.once('dialog', dialogHandler);
  try {
    await page.getByRole('button', { name: /Réinitialiser/i }).first().click();
    await page.waitForTimeout(200);
  } finally {
    page.off('dialog', dialogHandler);
  }
}

export async function updatePlantProfile(page, profileUpdates = {}) {
  await goToTab(page, 'pdf');
  if (profileUpdates.plantName !== undefined) {
    await setFieldValue(page, /Nom de la centrale/i, profileUpdates.plantName, {
      controlSelector: 'input',
    });
  }
  if (profileUpdates.planningStartYear !== undefined) {
    await setFieldValue(page, /Année début planning/i, profileUpdates.planningStartYear, {
      controlSelector: 'input, select',
    });
  }
  if (profileUpdates.planningEndYear !== undefined) {
    await setFieldValue(page, /Année fin planning/i, profileUpdates.planningEndYear, {
      controlSelector: 'input, select',
    });
  }
  if (profileUpdates.signatoriesText !== undefined) {
    await setFieldValue(page, /Signataires/i, profileUpdates.signatoriesText, {
      controlSelector: 'textarea, input',
    });
  }
  if (profileUpdates.diffusionText !== undefined) {
    await setFieldValue(page, /Liste de diffusion/i, profileUpdates.diffusionText, {
      controlSelector: 'input, textarea',
    });
  }
  await page.waitForTimeout(120);
}

export async function generatePdf(page, downloadsDir) {
  await goToTab(page, 'pdf');
  return captureDownload(
    page,
    () =>
      page
        .getByRole('button', { name: /Télécharger le Rapport PDF|Générer.*PDF/i })
        .first()
        .click(),
    downloadsDir
  );
}
