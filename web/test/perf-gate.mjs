import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { startDistServer } from './agony-fuzz.mjs';

function readExploreBudget(rootDir) {
  const txt = readFileSync(path.join(rootDir, 'scripts/bundle-budget.txt'), 'utf8');
  for (const line of txt.split('\n')) {
    const m = /^explore\t(\d+)$/.exec(line.trim());
    if (m) return Number(m[1]);
  }
  throw new Error('scripts/bundle-budget.txt missing explore budget');
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUDGETS = {
  exploreJsGzipBytes: readExploreBudget(path.resolve(HERE, '../..')),
  firstFrameMs: 3000,
  firstPickMs: 3600,
  orbitP95Ms: 25,
};

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

function p95(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[Math.max(0, idx)];
}

function measureExploreBundleGzip(distDir) {
  const assetsDir = path.join(distDir, 'assets');
  const files = readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
  // the same files scripts/gate.sh counts for the explorer: its entry and every chunk no other page owns
  const exploreFiles = files.filter((f) => !/^(index|shared-_drift|journey|shared-research)-/.test(f));
  let entryBytes = 0;
  let totalBytes = 0;
  for (const file of exploreFiles) {
    const gz = gzipSync(readFileSync(path.join(assetsDir, file)), { level: 9 }).length;
    totalBytes += gz;
    if (file.startsWith('explore-')) entryBytes += gz;
  }
  return { entryBytes, totalBytes };
}

function assertCeilings(metrics) {
  const failures = [];
  if (metrics.exploreJsGzipBytes > BUDGETS.exploreJsGzipBytes) {
    failures.push(`explore JS gzip ${metrics.exploreJsGzipBytes} B > ${BUDGETS.exploreJsGzipBytes} B`);
  }
  if (metrics.firstFrameMs > BUDGETS.firstFrameMs) {
    failures.push(`Slow 4G firstFrameMs ${metrics.firstFrameMs.toFixed(1)} ms > ${BUDGETS.firstFrameMs} ms`);
  }
  if (metrics.firstPickMs > BUDGETS.firstPickMs) {
    failures.push(`Slow 4G firstPickMs ${metrics.firstPickMs.toFixed(1)} ms > ${BUDGETS.firstPickMs} ms`);
  }
  if (metrics.orbitP95Ms > BUDGETS.orbitP95Ms) {
    failures.push(`Desktop orbitP95Ms ${metrics.orbitP95Ms.toFixed(2)} ms > ${BUDGETS.orbitP95Ms} ms`);
  }
  if (failures.length > 0) {
    throw new Error(`Perf ceiling exceeded: ${failures.join('; ')}`);
  }
}

// Negative control: evaluate the ceiling checker against planted failing metrics
// so a broken gate cannot silently pass.
function verifyDetectors() {
  const passing = {
    exploreJsGzipBytes: 20_000,
    firstFrameMs: 1200,
    firstPickMs: 1800,
    orbitP95Ms: 16,
  };
  assertCeilings(passing);
  assert.throws(() => assertCeilings({ ...passing, exploreJsGzipBytes: 35_000 }), /explore JS gzip/);
  assert.throws(() => assertCeilings({ ...passing, firstFrameMs: 4500 }), /firstFrameMs/);
  assert.throws(() => assertCeilings({ ...passing, firstPickMs: 4500 }), /firstPickMs/);
  assert.throws(() => assertCeilings({ ...passing, orbitP95Ms: 40 }), /orbitP95Ms/);
}

async function waitForPaintedMap(page) {
  await page.locator('body.ready').waitFor({ timeout: 15_000 });
  await page.waitForFunction(
    () => {
      const glCanvas = document.querySelector('#gl');
      if (!glCanvas?.width || !glCanvas.height) return false;
      const probe = document.createElement('canvas').getContext('2d');
      if (!probe) return false;
      probe.drawImage(glCanvas, 0, 0, 300, 150);
      const data = probe.getImageData(0, 0, 300, 150).data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0) return true;
      }
      return false;
    },
    null,
    { timeout: 15_000 },
  );
}

async function trackOriginOnly(context, baseURL, violations) {
  await context.route('**/*', (route) => {
    const reqUrl = route.request().url();
    const parsed = new URL(reqUrl);
    if (parsed.origin !== baseURL && parsed.protocol !== 'data:' && parsed.protocol !== 'blob:') {
      violations.push(reqUrl);
      return route.abort();
    }
    return route.continue();
  });
}

async function measureMobileThrottled(browser, baseURL) {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    colorScheme: 'light',
  });
  const page = await context.newPage();
  const pageErrors = [];
  const externalRequests = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await trackOriginOnly(context, baseURL, externalRequests);

  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const t0 = performance.now();
  await page.goto('/explore.html', { waitUntil: 'domcontentloaded' });
  await waitForPaintedMap(page);
  const firstFrameMs = performance.now() - t0;

  await page.locator('#q').fill('bank');
  await page.locator('#q').press('Enter');
  await page.locator('#word.on #neighbours ol li button').first().waitFor({ timeout: 15_000 });
  const firstPickMs = performance.now() - t0;

  assert.deepEqual(pageErrors, [], `Mobile throttled run had pageErrors: ${pageErrors.join(', ')}`);
  assert.deepEqual(externalRequests, [], `Mobile throttled run attempted external requests: ${externalRequests.join(', ')}`);
  await context.close();
  return { firstFrameMs, firstPickMs };
}

async function measureDesktopOrbitP95(browser, baseURL) {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 },
    colorScheme: 'light',
  });
  const page = await context.newPage();
  const pageErrors = [];
  const externalRequests = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await trackOriginOnly(context, baseURL, externalRequests);

  await page.goto('/explore.html', { waitUntil: 'domcontentloaded' });
  await waitForPaintedMap(page);

  await page.evaluate(() => {
    window.__perfProbe = { active: true, deltas: [], last: performance.now() };
    const tick = (now) => {
      const p = window.__perfProbe;
      if (!p?.active) return;
      p.deltas.push(now - p.last);
      p.last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  await page.mouse.move(720, 450);
  await page.mouse.down();
  for (let i = 1; i <= 45; i++) {
    await page.mouse.move(720 + i * 5, 450 + Math.sin(i * 0.2) * 30);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(80);

  const deltas = await page.evaluate(() => {
    window.__perfProbe.active = false;
    return window.__perfProbe.deltas.slice(1);
  });

  assert.ok(deltas.length >= 10, `Expected >= 10 orbit frames, got ${deltas.length}`);
  assert.deepEqual(pageErrors, [], `Desktop orbit run had pageErrors: ${pageErrors.join(', ')}`);
  assert.deepEqual(externalRequests, [], `Desktop orbit run attempted external requests: ${externalRequests.join(', ')}`);
  await context.close();
  return p95(deltas);
}

async function main() {
  verifyDetectors();
  console.log('Negative controls passed: ceiling gate catches planted regressions across all 4 metrics');

  const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
  const bundle = measureExploreBundleGzip(distDir);
  const server = await startDistServer(distDir);
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });

  try {
    const firstFrames = [];
    const firstPicks = [];
    const orbitP95s = [];

    for (let run = 0; run < 3; run++) {
      const mobile = await measureMobileThrottled(browser, server.baseURL);
      const orbitP95 = await measureDesktopOrbitP95(browser, server.baseURL);
      firstFrames.push(mobile.firstFrameMs);
      firstPicks.push(mobile.firstPickMs);
      orbitP95s.push(orbitP95);
      console.log(
        `Run ${run + 1}/3: firstFrame=${mobile.firstFrameMs.toFixed(1)}ms, firstPick=${mobile.firstPickMs.toFixed(1)}ms, orbitP95=${orbitP95.toFixed(2)}ms`,
      );
    }

    const summary = {
      exploreJsGzipBytes: bundle.totalBytes,
      firstFrameMs: median(firstFrames),
      firstPickMs: median(firstPicks),
      orbitP95Ms: median(orbitP95s),
    };

    console.log(
      `Medians: exploreEntryGzip=${bundle.entryBytes}B, exploreTotalGzip=${summary.exploreJsGzipBytes}B (<= ${BUDGETS.exploreJsGzipBytes}B), firstFrame=${summary.firstFrameMs.toFixed(1)}ms (<= ${BUDGETS.firstFrameMs}ms), firstPick=${summary.firstPickMs.toFixed(1)}ms (<= ${BUDGETS.firstPickMs}ms), orbitP95=${summary.orbitP95Ms.toFixed(2)}ms (<= ${BUDGETS.orbitP95Ms}ms)`,
    );

    assertCeilings(summary);
    console.log('Perf gate passed');
  } finally {
    await browser.close();
    await server.close();
  }
}

await main();
