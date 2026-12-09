import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { E2E_ROOT, startAppServer } from '../helpers/appServer.mjs';
import {
  captureDownload,
  cleanE2eTmpRoot,
  createIsolatedContext,
  launchHeadlessBrowser,
} from '../helpers/browser.mjs';
import {
  attachPageGuard,
  assertDarkModeContrast,
  assertMobileThemeToggleAccessible,
  assertNoHorizontalOverflow,
  assertStickyColumn,
} from '../helpers/pageGuard.mjs';
import { assertValidNocibePdf } from '../helpers/pdfAssert.mjs';

function buildFixtureSite(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const html = `<!doctype html>
<html lang="fr" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Harness NOCIBE Verify</title>
  <style>
    :root { --bg: #f8fafc; --fg: #0f172a; --card: #ffffff; }
    html[data-theme="dark"] { --bg: #0f172a; --fg: #f8fafc; --card: #1e293b; }
    body { margin: 0; font-family: sans-serif; background: var(--bg); color: var(--fg); }
    .wrap { max-width: 100%; padding: 12px; box-sizing: border-box; }
    .table-wrap { width: 100%; overflow-x: auto; border: 1px solid #475569; }
    table { border-collapse: collapse; width: 1800px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 10px; min-width: 85px; background: var(--card); color: var(--fg); }
    th:first-child, td:first-child { position: sticky; left: 0; z-index: 2; min-width: 140px; background: var(--card); }
    .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; background: #1d4ed8; color: #ffffff; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>CENTRALE ELECTRIQUE NOCIBE — Harness</h1>
    <button id="theme-btn" type="button" onclick="toggleTheme()">Mode sombre</button>
    <button id="dl-btn" type="button" onclick="exportBlob()">Exporter JSON</button>
    <input id="file-in" type="file" accept="application/json" style="display:none" onchange="onFile(this)" />
    <span id="upload-status">none</span>
    <span class="pill">3 / 4 GTG en marche</span>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Équipement</th><th>Jan</th><th>Fév</th><th>Mar</th><th>Avr</th><th>Mai</th><th>Juin</th><th>Juil</th><th>Août</th><th>Sep</th><th>Oct</th><th>Nov</th><th>Déc</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>GTG 1</strong></td>
            <td title="1re Entretien 3 000 h (Mineur) — Compteur cible : 79 500 h">Mineur</td>
            <td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
  <script>
    function toggleTheme() {
      const cur = document.documentElement.getAttribute('data-theme');
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      document.getElementById('theme-btn').textContent = next === 'dark' ? 'Mode clair' : 'Mode sombre';
    }
    function exportBlob() {
      const blob = new Blob([JSON.stringify({ ok: true, equipments: 37 })], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'harness-backup.json';
      a.click();
      URL.revokeObjectURL(url);
    }
    function onFile(input) {
      const file = input.files && input.files[0];
      if (!file) return;
      const r = new FileReader();
      r.onload = () => { document.getElementById('upload-status').textContent = String(r.result); };
      r.readAsText(file);
    }
  </script>
</body>
</html>`;
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
}

function generateSamplePdfWithPython(targetPdfPath) {
  const pyCode = `
import sys
out_path = sys.argv[1]

# Minimal valid PDF with colored Gantt rects (red, yellow, blue, green) and NOCIBE text
lines = [
    "q",
    "0.86 0.15 0.15 rg 50 700 40 14 re f",
    "0.92 0.70 0.03 rg 95 700 40 14 re f",
    "0.14 0.39 0.92 rg 140 700 40 14 re f",
    "0.09 0.64 0.29 rg 185 700 40 14 re f",
    "Q",
    "BT /F1 11 Tf 0 0 0 rg",
    "50 760 Td (CENTRALE ELECTRIQUE NOCIBE - Rapport 26/11/2026) Tj",
    "0 -18 Td (Disponibilite: 3 / 4 GTG en marche | 7 / 8 SDMO en marche) Tj",
    "0 -18 Td (GTG 1: Entretien 3 000 h (Mineur) - Cumul : 76 692 h - 18/11/2026) Tj",
    "0 -18 Td (DA 3905 / LC317 - Defaut GTG 2 - Signataire: Prince FAKEYE - Diffusion: DGA) Tj",
    "ET"
]
# Pad comment padding so PDF > 5 Ko cleanly
padding = "\\n% " + ("NOCIBE-HARNESS-PADDING-" * 250)
stream_bytes = ("\\n".join(lines) + padding).encode("latin-1")

objs = []
objs.append(b"1 0 obj\\n<< /Type /Catalog /Pages 2 0 R >>\\nendobj\\n")
objs.append(b"2 0 obj\\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\\nendobj\\n")
objs.append(b"3 0 obj\\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\\nendobj\\n")
objs.append(b"4 0 obj\\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\\nendobj\\n")
objs.append(f"5 0 obj\\n<< /Length {len(stream_bytes)} >>\\nstream\\n".encode("latin-1") + stream_bytes + b"\\nendstream\\nendobj\\n")

pdf = bytearray(b"%PDF-1.4\\n")
offsets = [0]
for o in objs:
    offsets.append(len(pdf))
    pdf.extend(o)
xref_pos = len(pdf)
pdf.extend(f"xref\\n0 {len(objs)+1}\\n0000000000 65535 f \\n".encode("latin-1"))
for off in offsets[1:]:
    pdf.extend(f"{off:010d} 00000 n \\n".encode("latin-1"))
pdf.extend(f"trailer\\n<< /Size {len(objs)+1} /Root 1 0 R >>\\nstartxref\\n{xref_pos}\\n%%EOF\\n".encode("latin-1"))
with open(out_path, "wb") as f:
    f.write(pdf)
`;
  execFileSync('python', ['-c', pyCode, targetPdfPath], { stdio: 'inherit' });
}

async function main() {
  const runId = `${Date.now()}`;
  const tmpDir = path.join(E2E_ROOT, '.tmp', `harness-${runId}`);
  const fixtureDist = path.join(tmpDir, 'dist');
  const downloadsDir = path.join(tmpDir, 'downloads');
  const missingDist = path.join(tmpDir, 'nonexistent-dist');

  let server;
  let browser;
  try {
    // 1. Vérifier échec explicite si dist absent et E2E_BASE_URL absent
    const savedBase = process.env.E2E_BASE_URL;
    delete process.env.E2E_BASE_URL;
    let missingErrorCaught = false;
    try {
      await startAppServer({ distDir: missingDist });
    } catch (err) {
      missingErrorCaught = /Build introuvable/i.test(String(err.message));
    } finally {
      if (savedBase !== undefined) process.env.E2E_BASE_URL = savedBase;
    }
    assert.ok(missingErrorCaught, 'appServer doit échouer explicitement si dist/index.html est absent');

    // 2. Démarrer micro-serveur HTTP sur fixture /Preventif-Centrale/
    buildFixtureSite(fixtureDist);
    server = await startAppServer({ distDir: fixtureDist, mode: 'static' });
    assert.ok(server.baseUrl.includes('/Preventif-Centrale/'), `URL invalide : ${server.baseUrl}`);

    // 3. Lancer Chrome headless local
    browser = await launchHeadlessBrowser();
    const iso = await createIsolatedContext(browser, { downloadsDir });
    const page = await iso.newPage();
    const guard = attachPageGuard(page);

    await page.goto(server.baseUrl, { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page, 2, 'harness-desktop');

    // 4. Vérifier capture téléchargement Blob + réinjection input[type=file]
    const dl = await captureDownload(
      page,
      () => page.getByRole('button', { name: /Exporter JSON/i }).click(),
      downloadsDir
    );
    assert.ok(fs.existsSync(dl.filePath), 'Fichier Blob non capturé');
    const exported = JSON.parse(fs.readFileSync(dl.filePath, 'utf8'));
    assert.equal(exported.equipments, 37);

    await page.locator('#file-in').setInputFiles(dl.filePath);
    await page.waitForFunction(() =>
      document.getElementById('upload-status')?.textContent?.includes('"equipments":37')
    );

    // 5. Vérifier colonne sticky sur scroll horizontal
    await assertStickyColumn(page, 'GTG 1');

    // 6. Vérifier mobile 390x844 + toggle thème + contraste mode sombre
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, 2, 'harness-mobile');
    await assertMobileThemeToggleAccessible(page);
    await assertDarkModeContrast(page);

    guard.assertNoRuntimeErrors('harness');
    guard.detach();
    await iso.cleanup();

    // 7. Vérifier inspect_pdf.py + pdfAssert.mjs sur PDF généré à la volée
    const samplePdf = path.join(downloadsDir, 'sample-nocibe.pdf');
    fs.mkdirSync(downloadsDir, { recursive: true });
    generateSamplePdfWithPython(samplePdf);
    const pdfReport = assertValidNocibePdf(samplePdf, {
      requireGanttColors: true,
      minDistinctColors: 3,
      requireFamilyAvailability: true,
      requireGammeAndCumul: true,
      expectedPatterns: [/NOCIBE/, /3 \/ 4/, /7 \/ 8/, /DA 3905/, /Prince FAKEYE/, /DGA/],
    });

    console.log(
      JSON.stringify(
        {
          harness: 'PASS',
          serverUrl: server.baseUrl,
          coloredRectCount: pdfReport.coloredRectCount,
          distinctColors: pdfReport.distinctNonNeutralColors,
        },
        null,
        2
      )
    );
  } finally {
    if (browser) await browser.close();
    if (server) await server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    cleanE2eTmpRoot();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
