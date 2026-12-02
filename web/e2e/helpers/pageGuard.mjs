import assert from 'node:assert/strict';

export function attachPageGuard(page) {
  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];
  const failedRequests = [];

  const onConsole = (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  };
  const onPageError = (err) => {
    pageErrors.push(String(err));
  };
  const onResponse = (res) => {
    if (res.status() >= 400) {
      httpErrors.push(`${res.status()} ${res.url()}`);
    }
  };
  const onRequestFailed = (req) => {
    failedRequests.push(`${req.failure()?.errorText || 'failed'} ${req.url()}`);
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);
  page.on('requestfailed', onRequestFailed);

  return {
    getErrors() {
      return { consoleErrors, pageErrors, httpErrors, failedRequests };
    },
    reset() {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      httpErrors.length = 0;
      failedRequests.length = 0;
    },
    assertNoRuntimeErrors(contextLabel = '') {
      const prefix = contextLabel ? `[${contextLabel}] ` : '';
      assert.equal(
        consoleErrors.length,
        0,
        `${prefix}console.error détecté : ${consoleErrors.join(' | ')}`
      );
      assert.equal(
        pageErrors.length,
        0,
        `${prefix}pageerror détecté : ${pageErrors.join(' | ')}`
      );
      assert.equal(
        httpErrors.length,
        0,
        `${prefix}Réponse HTTP >= 400 détectée : ${httpErrors.join(' | ')}`
      );
      assert.equal(
        failedRequests.length,
        0,
        `${prefix}Requête réseau échouée : ${failedRequests.join(' | ')}`
      );
    },
    detach() {
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
      page.off('response', onResponse);
      page.off('requestfailed', onRequestFailed);
    },
  };
}

export async function assertNoHorizontalOverflow(page, tolerance = 2, label = '') {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + tolerance,
    `${label ? `[${label}] ` : ''}Débordement horizontal détecté : scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  );
}

export async function assertDarkModeContrast(page) {
  const report = await page.evaluate(() => {
    function parseRgb(str) {
      const m = str && str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
      if (!m) return null;
      return {
        r: Number(m[1]),
        g: Number(m[2]),
        b: Number(m[3]),
        a: m[4] === undefined ? 1 : Number(m[4]),
      };
    }

    function luminance({ r, g, b }) {
      const srgb = [r, g, b].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
    }

    function contrastRatio(c1, c2) {
      const l1 = luminance(c1);
      const l2 = luminance(c2);
      const hi = Math.max(l1, l2);
      const lo = Math.min(l1, l2);
      return (hi + 0.05) / (lo + 0.05);
    }

    function effectiveBg(el) {
      let cur = el;
      while (cur) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0.1) return bg;
        cur = cur.parentElement;
      }
      return { r: 15, g: 23, b: 42, a: 1 };
    }

    const theme = document.documentElement.getAttribute('data-theme');
    const bodyBg = parseRgb(getComputedStyle(document.body).backgroundColor);
    const bodyFg = parseRgb(getComputedStyle(document.body).color);

    const lowContrast = [];
    const targets = document.querySelectorAll(
      'body, h1, h2, h3, button, input, select, textarea, td, th, .pill, .kpi-value, .kpi-label'
    );
    for (const el of targets) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const text = (el.textContent || '').trim();
      if (!text && !['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) continue;
      const style = getComputedStyle(el);
      const fg = parseRgb(style.color);
      const bg = effectiveBg(el);
      if (!fg || !bg) continue;
      const ratio = contrastRatio(fg, bg);
      if (ratio < 2.8) {
        lowContrast.push({
          tag: el.tagName,
          text: text.slice(0, 40),
          ratio: Number(ratio.toFixed(2)),
          fg: style.color,
          bg: `rgb(${bg.r}, ${bg.g}, ${bg.b})`,
        });
      }
    }

    return {
      theme,
      bodyBg,
      bodyFg,
      bodyContrast: bodyBg && bodyFg ? contrastRatio(bodyFg, bodyBg) : 0,
      lowContrastCount: lowContrast.length,
      lowContrast: lowContrast.slice(0, 8),
    };
  });

  assert.ok(
    report.bodyContrast >= 3.0,
    `Contraste corps insuffisant en mode ${report.theme} : ${report.bodyContrast.toFixed(2)}`
  );
  assert.equal(
    report.lowContrastCount,
    0,
    `Éléments illisibles détectés en mode ${report.theme} : ${JSON.stringify(report.lowContrast)}`
  );
  return report;
}

export async function assertStickyColumn(page, equipmentCode = 'GTG 1') {
  const result = await page.evaluate((code) => {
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
    const rowMatches = (tr) =>
      Array.from(tr.querySelectorAll('td, th')).some((cell) => {
        if (codeRe.test(norm(cell.innerText || cell.textContent))) return true;
        const leaves = cell.querySelectorAll('strong, b, div, span, p, small');
        return Array.from(leaves).some((el) => exactRe.test(norm(el.innerText || el.textContent)));
      });

    const tables = Array.from(document.querySelectorAll('table'));
    const ganttTable = tables.find((t) =>
      Array.from(t.querySelectorAll('tbody tr')).some(rowMatches)
    );
    if (!ganttTable) return { found: false, reason: `Table contenant ${code} introuvable` };

    let scrollWrap = ganttTable.parentElement;
    while (scrollWrap && scrollWrap !== document.body) {
      if (scrollWrap.scrollWidth > scrollWrap.clientWidth + 10) break;
      scrollWrap = scrollWrap.parentElement;
    }
    if (!scrollWrap || scrollWrap === document.body) {
      return { found: false, reason: 'Conteneur scrollable horizontal Gantt introuvable' };
    }

    const row = Array.from(ganttTable.querySelectorAll('tbody tr')).find(rowMatches);
    if (!row) return { found: false, reason: `Ligne ${code} introuvable` };

    const stickyCell = row.querySelector('td, th');
    if (!stickyCell) return { found: false, reason: 'Cellule équipement introuvable' };

    const position = getComputedStyle(stickyCell).position;
    const headers = Array.from(ganttTable.querySelectorAll('thead th'));
    const monthHeader = headers.find((h) => /déc|nov|oct|sep|aoû|juil/i.test(h.textContent || ''));
    const headerBefore = monthHeader ? monthHeader.getBoundingClientRect().left : null;
    const cellBefore = stickyCell.getBoundingClientRect().left;

    const maxScroll = Math.max(0, scrollWrap.scrollWidth - scrollWrap.clientWidth);
    scrollWrap.scrollLeft = Math.min(400, maxScroll);
    const actualScroll = scrollWrap.scrollLeft;
    const cellAfter = stickyCell.getBoundingClientRect().left;
    const headerAfter = monthHeader ? monthHeader.getBoundingClientRect().left : null;

    scrollWrap.scrollLeft = 0;

    return {
      found: true,
      position,
      maxScroll,
      actualScroll,
      cellBefore,
      cellAfter,
      headerBefore,
      headerAfter,
    };
  }, equipmentCode);

  assert.ok(result.found, result.reason || 'Table Gantt introuvable');
  assert.equal(
    result.position,
    'sticky',
    `La colonne Équipement doit avoir position: sticky (obtenu: ${result.position})`
  );
  assert.ok(
    result.actualScroll >= Math.min(50, result.maxScroll) && result.actualScroll >= 50,
    `Le conteneur Gantt n'a pas assez défilé horizontalement (scrollLeft=${result.actualScroll}, maxScroll=${result.maxScroll})`
  );
  assert.ok(
    Math.abs(result.cellAfter - result.cellBefore) <= 2,
    `La colonne Équipement a glissé au scroll : avant=${result.cellBefore}, après=${result.cellAfter}`
  );
  if (result.headerBefore !== null && result.headerAfter !== null) {
    assert.ok(
      result.headerAfter < result.headerBefore - 20,
      `Les colonnes mensuelles auraient dû défiler vers la gauche (avant=${result.headerBefore}, après=${result.headerAfter})`
    );
  }
  return result;
}

export async function assertMobileThemeToggleAccessible(page) {
  const toggleBtn = page.getByRole('button', { name: /Mode (sombre|clair)|Thème/i }).first();
  await toggleBtn.waitFor({ state: 'visible', timeout: 5000 });
  const box = await toggleBtn.boundingBox();
  const vp = page.viewportSize();
  assert.ok(box && box.width > 0 && box.height > 0, 'Bouton thème sans dimensions visibles sur mobile');
  assert.ok(
    box.x >= -1 && box.y >= -1 && box.x + box.width <= (vp?.width || 390) + 2,
    `Bouton thème hors viewport mobile : ${JSON.stringify(box)}`
  );

  const beforeTheme = await page.evaluate(() => ({
    attr: document.documentElement.getAttribute('data-theme'),
    bg: getComputedStyle(document.body).backgroundColor,
  }));
  await toggleBtn.click();
  await page.waitForTimeout(100);
  const afterTheme = await page.evaluate(() => ({
    attr: document.documentElement.getAttribute('data-theme'),
    bg: getComputedStyle(document.body).backgroundColor,
  }));

  assert.notEqual(
    afterTheme.attr,
    beforeTheme.attr,
    'Cliquer sur le toggle thème doit changer data-theme sur mobile'
  );
  assert.notEqual(
    afterTheme.bg,
    beforeTheme.bg,
    'Cliquer sur le toggle thème doit changer la couleur de fond réelle'
  );
}
