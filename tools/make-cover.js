'use strict';
const path = require('path');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 630, height: 500 }, deviceScaleFactor: 1 });
  await page.goto('file://' + path.join(__dirname, 'cover.html'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, '..', 'cover.png'), clip: { x: 0, y: 0, width: 630, height: 500 } });
  await browser.close();
})();
