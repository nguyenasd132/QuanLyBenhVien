import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const e2eRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(e2eRoot, '..');
const testReportDir = path.join(repoRoot, 'TestReport');
const rawResultsDir = path.join(testReportDir, '_raw');
const htmlReportDir = path.join(testReportDir, 'html-report');
const screenshotsDir = path.join(testReportDir, 'screenshots');

function loadDotEnvIfNeeded() {
  const envFile = path.join(repoRoot, '.env');
  if (!fs.existsSync(envFile)) return {};
  const parsed = {};
  for (const rawLine of fs.readFileSync(envFile, 'utf-8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    parsed[key] = val;
  }
  return parsed;
}

function detectBrowserChannel() {
  if (process.env.PW_BROWSER_CHANNEL !== undefined) {
    return process.env.PW_BROWSER_CHANNEL;
  }
  if (process.platform === 'win32') {
    const chromePaths = [
      path.join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(process.env['LOCALAPPDATA'] || '', 'Google\\Chrome\\Application\\chrome.exe')
    ];
    if (chromePaths.some((p) => p && fs.existsSync(p))) return 'chrome';

    const edgePaths = [
      path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
      path.join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe')
    ];
    if (edgePaths.some((p) => p && fs.existsSync(p))) return 'msedge';

    return '';
  }
  return 'chrome';
}

const playwrightCli = path.join(e2eRoot, 'node_modules', '@playwright', 'test', 'cli.js');
if (!fs.existsSync(playwrightCli)) {
  console.error('\n[TestReport] LOI: Chua tim thay @playwright/test. Hay chay `npm install` trong thu muc e2e/ truoc.\n');
  process.exit(1);
}

fs.mkdirSync(testReportDir, { recursive: true });
fs.rmSync(rawResultsDir, { recursive: true, force: true });
fs.rmSync(htmlReportDir, { recursive: true, force: true });
fs.rmSync(screenshotsDir, { recursive: true, force: true });
fs.mkdirSync(rawResultsDir, { recursive: true });
fs.mkdirSync(screenshotsDir, { recursive: true });

const rawArgs = process.argv.slice(2);
const runAll = rawArgs.includes('--all');
const passthroughArgs = rawArgs.filter((a) => a !== '--all');
const testArgs =
  passthroughArgs.length > 0
    ? passthroughArgs
    : runAll
      ? []
      : ['tests/12-full-4stage-clinical-journey.spec.ts'];

const dotEnv = loadDotEnvIfNeeded();
const fePort = process.env.FRONTEND_PORT || dotEnv.FRONTEND_PORT || '5173';
const bePort = process.env.BACKEND_PORT || dotEnv.BACKEND_PORT || '4000';
const e2eBaseUrl = process.env.E2E_BASE_URL || `http://localhost:${fePort}`;
const e2eApiUrl = process.env.E2E_API_URL || `http://localhost:${bePort}/api`;

try {
  const [apiRes, feRes] = await Promise.all([
    fetch(`${e2eApiUrl}/health`, { signal: AbortSignal.timeout(3000) }),
    fetch(e2eBaseUrl, { signal: AbortSignal.timeout(3000) })
  ]);
  if (!apiRes.ok || !feRes.ok) {
    console.warn(`[TestReport] Canh bao: Backend (${apiRes.status}) hoac Frontend (${feRes.status}) chua san sang.`);
  }
} catch {
  console.error(`\n[TestReport] LOI: Khong ket noi duoc toi Frontend (${e2eBaseUrl}) hoac Backend (${e2eApiUrl}/health).`);
  console.error('[TestReport] Hay dam bao da chay `docker compose up -d` (hoac backend + frontend) truoc khi chay test!\n');
  process.exit(1);
}

const slowMoMs = process.env.PW_SLOWMO || '160';
const viewWidth = process.env.PW_WIDTH || '1920';
const viewHeight = process.env.PW_HEIGHT || '1080';
const detectedChannel = detectBrowserChannel();
const env = {
  ...dotEnv,
  ...process.env,
  PW_VIDEO: '1',
  PW_SLOWMO: slowMoMs,
  PW_WIDTH: viewWidth,
  PW_HEIGHT: viewHeight,
  PW_BROWSER_CHANNEL: detectedChannel,
  PW_REPORT_DIR: htmlReportDir,
  PW_SCREENSHOT_DIR: screenshotsDir,
  E2E_BASE_URL: e2eBaseUrl,
  E2E_API_URL: e2eApiUrl,
  DATABASE_URL:
    process.env.DATABASE_URL ||
    dotEnv.DATABASE_URL ||
    'postgresql://antam_user:antam_password@localhost:5432/antam_hospital?schema=public'
};

console.log(`\n[TestReport] Chay trinh dien Full HD ${viewWidth}x${viewHeight} (${detectedChannel || 'chromium'}, slowMo=${slowMoMs}ms + Con tro muot & Phu de)...`);
console.log(`[TestReport] Thu muc xuat: ${testReportDir}\n`);

const startedAt = Date.now();
const result = spawnSync(
  process.execPath,
  [playwrightCli, 'test', ...testArgs, '--output', rawResultsDir],
  {
    cwd: e2eRoot,
    env,
    stdio: 'inherit'
  }
);
if (result.error) {
  console.error('[TestReport] Loi khoi chay Playwright:', result.error);
}
const durationSec = ((Date.now() - startedAt) / 1000).toFixed(1);
const passed = result.status === 0;

for (const entry of fs.readdirSync(testReportDir)) {
  if (entry.endsWith('.webm')) {
    fs.rmSync(path.join(testReportDir, entry), { force: true });
  }
}

function collectFiles(dir, filename) {
  const found = [];
  if (!fs.existsSync(dir)) return found;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...collectFiles(full, filename));
    } else if (entry.name === filename) {
      found.push(full);
    }
  }
  return found;
}

const rawVideos = collectFiles(rawResultsDir, 'video.webm');
const exportedVideos = [];
rawVideos.forEach((srcPath, index) => {
  const parentName = path.basename(path.dirname(srcPath));
  const cleanName =
    rawVideos.length === 1
      ? 'quy-trinh-4-giai-doan-slowmo.webm'
      : `${String(index + 1).padStart(2, '0')}-${parentName.slice(0, 60).replace(/[^a-zA-Z0-9_-]/g, '-')}.webm`;
  const destPath = path.join(testReportDir, cleanName);
  fs.copyFileSync(srcPath, destPath);
  const sizeMb = (fs.statSync(destPath).size / (1024 * 1024)).toFixed(2);
  exportedVideos.push({ name: cleanName, sizeMb });
});

if (passed) {
  fs.rmSync(rawResultsDir, { recursive: true, force: true });
}

const screenshots = fs
  .readdirSync(screenshotsDir)
  .filter((f) => f.endsWith('.png'))
  .sort();

const escapeHtml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>TestReport — Quy trình Khám chữa bệnh 4 Giai đoạn (SlowMo Video)</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; padding: 32px; background: #f8fafc; color: #0f172a; }
    .container { max-width: 1120px; margin: 0 auto; }
    .header { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px; }
    .badge { display: inline-block; padding: 6px 14px; border-radius: 999px; font-weight: 700; font-size: 13px; }
    .pass { background: #dcfce7; color: #166534; }
    .fail { background: #fee2e2; color: #991b1b; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; margin-bottom: 24px; }
    video { width: 100%; border-radius: 12px; background: #0f172a; border: 1px solid #cbd5e1; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
    .shot { border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #fff; }
    .shot img { width: 100%; display: block; border-bottom: 1px solid #e2e8f0; }
    .shot figcaption { padding: 10px 14px; font-size: 13px; font-weight: 600; color: #334155; }
    .btn { display: inline-block; padding: 10px 16px; border-radius: 10px; background: #0284c7; color: #fff; text-decoration: none; font-weight: 600; font-size: 14px; }
    .meta { font-size: 14px; color: #475569; margin-top: 6px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1 style="margin:0;font-size:22px;">Báo Cáo Kiểm Thử Video SlowMo — An Tâm Hospital</h1>
        <p class="meta">Thời điểm chạy: ${escapeHtml(new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }))} • Tốc độ SlowMo: <strong>${escapeHtml(slowMoMs)}ms/thao tác</strong> • Thời lượng: <strong>${escapeHtml(durationSec)}s</strong></p>
      </div>
      <div style="display:flex;gap:12px;align-items:center;">
        <span class="badge ${passed ? 'pass' : 'fail'}">${passed ? 'PASS (Đạt 100%)' : 'FAIL (Có lỗi)'}</span>
        <a class="btn" href="./html-report/index.html">Mở Playwright HTML Report</a>
      </div>
    </div>

    <div class="card">
      <h2 style="margin-top:0;font-size:18px;">Video quay toàn trình trình duyệt (${escapeHtml(viewWidth)}×${escapeHtml(viewHeight)})</h2>
      ${exportedVideos.length === 0
        ? '<p>Không có file video nào được ghi nhận.</p>'
        : exportedVideos
            .map(
              (v) => `
          <div style="margin-bottom:20px;">
            <p style="font-size:14px;margin:0 0 8px;"><strong>${escapeHtml(v.name)}</strong> (${escapeHtml(v.sizeMb)} MB) — <a href="./${encodeURIComponent(v.name)}" download>Tải video (.webm)</a></p>
            <video controls preload="metadata" src="./${encodeURIComponent(v.name)}"></video>
          </div>`
            )
            .join('')}
    </div>

    <div class="card">
      <h2 style="margin-top:0;font-size:18px;">Ảnh chụp từng giai đoạn (${screenshots.length} ảnh)</h2>
      <div class="grid">
        ${screenshots
          .map(
            (img) => `
          <figure class="shot" style="margin:0;">
            <a href="./screenshots/${encodeURIComponent(img)}" target="_blank"><img src="./screenshots/${encodeURIComponent(img)}" alt="${escapeHtml(img)}" /></a>
            <figcaption>${escapeHtml(img)}</figcaption>
          </figure>`
          )
          .join('')}
      </div>
    </div>
  </div>
</body>
</html>`;

fs.writeFileSync(path.join(testReportDir, 'index.html'), html, 'utf-8');

console.log(`\n[TestReport] Hoan tat (${durationSec}s) -> ${passed ? 'PASS' : 'FAIL'}`);
console.log(`[TestReport] Video: ${exportedVideos.map((v) => `${v.name} (${v.sizeMb} MB)`).join(', ')}`);
console.log(`[TestReport] Bao cao HTML: ${path.join(testReportDir, 'index.html')}\n`);

process.exit(result.status ?? 1);
