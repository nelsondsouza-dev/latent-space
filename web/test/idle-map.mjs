// Run against a real-data preview with node test/idle-map.mjs <url> [webkit].
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';

const browser = await (process.argv[3] === 'webkit' ? webkit.launch() : chromium.launch({ args: ['--enable-unsafe-swiftshader'] }));
try {
  const page = await browser.newPage({
    viewport: { width: 393, height: 727 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
    colorScheme: 'dark',
  });
  const reader = await browser.newPage();
  await page.addInitScript(() => {
    window.draws = 0;
    const gl = WebGL2RenderingContext.prototype;
    for (const method of ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced']) {
      const draw = gl[method];
      gl[method] = function (...args) {
        if (this.canvas.id === 'gl') window.draws++;
        return draw.apply(this, args);
      };
    }
  });
  await page.goto(new URL('/explore.html?webgl', process.argv[2]).href);
  await page.waitForSelector('body.ready');
  async function check() {
    await page.waitForFunction(() => window.draws > 0);
    await page.waitForTimeout(500);
    const before = await page.evaluate(() => window.draws);
    // Check the compositor's output. WebGL may discard its drawing buffer after presentation.
    const png = await page.screenshot({ scale: 'css' });
    const dots = await reader.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, Math.floor(image.height / 2) - 80, image.width, 160).data;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b] = pixels.subarray(i, i + 3);
        if (Math.max(r, g, b) - Math.min(r, g, b) > 45) count++;
      }
      return count;
    }, png.toString('base64'));
    assert.ok(dots > 1000, `Only ${dots} colourful pixels in the middle of the map`);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.draws), before, 'The settled cloud kept drawing');
  }
  await check();
  await page.setViewportSize({ width: 375, height: 667 });
  await check();
  const old = await page.locator('#gl').elementHandle();
  await old.evaluate((canvas) => canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await page.waitForFunction((canvas) => !canvas.isConnected, old);
  await check();
} finally {
  await browser.close();
}
