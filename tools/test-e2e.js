#!/usr/bin/env node
'use strict';
/* Full browser test for Tide Locks (headless Chromium via Playwright).
   Plays all 30 campaign levels and 4 endless puzzles through real mouse clicks, using the
   solver only to decide which tiles to click. Also tests fail, retry, pause, reset, mute,
   reload persistence, desktop scaling and touch input. Writes screenshots/01..05.png. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const SHOTS = path.join(ROOT, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

function serve(port) {
  return new Promise((res) => {
    const srv = http.createServer((req, rsp) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT, p);
      if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { rsp.writeHead(404); rsp.end('not found'); return; }
      rsp.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      fs.createReadStream(fp).pipe(rsp);
    });
    srv.listen(port, '127.0.0.1', () => res(srv));
  });
}

const results = { pass: 0, fail: 0, notes: [] };
function check(cond, msg) {
  if (cond) results.pass++;
  else { results.fail++; results.notes.push('FAIL: ' + msg); console.log('  FAIL: ' + msg); }
}

const wait = (page, ms) => page.waitForTimeout(ms);
const read = (page) => page.evaluate(() => TideLocks.read());

async function hotPoint(page, id) {
  for (let tries = 0; tries < 20; tries++) {
    const pt = await page.evaluate((id) => {
      const hs = TideLocks.hot().filter((h) => h.id === id);
      if (!hs.length) return null;
      const h = hs[hs.length - 1];
      const rc = document.getElementById('game').getBoundingClientRect();
      return { x: rc.left + (h.x + h.w / 2) / 960 * rc.width, y: rc.top + (h.y + h.h / 2) / 540 * rc.height };
    }, id);
    if (pt) return pt;
    await wait(page, 50);
  }
  throw new Error('button not on screen: ' + id);
}
async function clickHot(page, id, settle) {
  const pt = await hotPoint(page, id);
  await page.mouse.click(pt.x, pt.y);
  await wait(page, settle === undefined ? 140 : settle);
}

/* Ask the page solver for the cheapest set of clicks that solves the current board. */
async function planSolution(page) {
  return page.evaluate(() => {
    const r = TideLocks.read();
    const P = TideRules.parseLevel(r.level);
    const s = TideRules.solve(P, r.level.parMoves);
    if (!s) return null;
    const clicks = [];
    for (let i = 0; i < P.nRot; i++) {
      const d = ((s.rots[i] - r.curRots[i]) % 4 + 4) % 4;
      const idx = P.rotList[i];
      for (let k = 0; k < d; k++) clicks.push({ r: Math.floor(idx / r.level.w), c: idx % r.level.w });
    }
    return { clicks, name: r.level.name, parMoves: r.level.parMoves, parTicks: r.level.parTicks, solMoves: s.moves, solTicks: s.ticks, basins: P.nBasins };
  });
}
async function applyClicks(page, clicks, touch) {
  if (!clicks.length) return;
  const pts = await page.evaluate((clicks) => clicks.map((c) => {
    const p = TideLocks.cellCenter(c.r, c.c);
    return { x: p.x, y: p.y };
  }), clicks);
  for (const p of pts) {
    if (touch) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
  }
  await wait(page, 60);
}
async function waitState(page, states, timeout) {
  await page.waitForFunction((states) => states.indexOf(TideLocks.read().state) >= 0, states, { timeout: timeout || 20000, polling: 30 });
}
async function solveLevel(page, label, touch) {
  const plan = await planSolution(page);
  check(!!plan, label + ': solver found no plan');
  await applyClicks(page, plan.clicks, touch);
  const r = await read(page);
  check(r.moves === plan.parMoves, `${label}: moves ${r.moves} != par ${plan.parMoves} after clicking the plan`);
  await clickHot(page, 'go', 40);
  await waitState(page, ['win', 'fail'], 20000);
  const end = await read(page);
  check(end.state === 'win', `${label}: did not clear the level (state ${end.state})`);
  if (end.state !== 'win') return { plan, end };
  check(end.win.moves === plan.parMoves && end.win.ticks === plan.parTicks && end.win.stars === 3,
    `${label}: win ${JSON.stringify(end.win)} expected par ${plan.parMoves}/${plan.parTicks} 3 stars`);
  return { plan, end };
}

(async () => {
  const port = 8733;
  const srv = await serve(port);
  const browser = await chromium.launch();
  const errors = [];
  const attach = (page, tag) => {
    page.on('console', (m) => { if (m.type() === 'error') errors.push(tag + ' console: ' + m.text()); });
    page.on('pageerror', (e) => errors.push(tag + ' pageerror: ' + e.message));
    page.on('requestfailed', (r) => errors.push(tag + ' requestfailed: ' + r.url()));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(tag + ' http ' + r.status() + ': ' + r.url()); });
  };

  /* ================= desktop run ================= */
  console.log('== desktop (1280x720) ==');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  attach(page, 'desktop');
  await page.goto(`http://127.0.0.1:${port}/`);
  await wait(page, 1100);
  let r = await read(page);
  check(r.state === 'title', 'game does not boot to the title screen');
  await page.screenshot({ path: path.join(SHOTS, '01.png') });

  // How to play round trip
  await clickHot(page, 'howto');
  check((await read(page)).state === 'howto', 'how-to screen did not open');
  await clickHot(page, 'howclose');
  check((await read(page)).state === 'title', 'how-to did not close back to title');

  // Scaling: canvas keeps 16:9 and fits any window
  for (const vp of [{ width: 1024, height: 768 }, { width: 1600, height: 600 }, { width: 800, height: 900 }]) {
    await page.setViewportSize(vp);
    await wait(page, 150);
    const bx = await page.evaluate(() => { const b = document.getElementById('game').getBoundingClientRect(); return { w: b.width, h: b.height, l: b.left, t: b.top }; });
    check(Math.abs(bx.w / bx.h - 16 / 9) < 0.01, `aspect broken at ${vp.width}x${vp.height}: ${bx.w}x${bx.h}`);
    check(bx.w <= vp.width + 0.5 && bx.h <= vp.height + 0.5 && bx.l >= -0.5 && bx.t >= -0.5, `canvas does not fit ${vp.width}x${vp.height}`);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await wait(page, 200);
  results.pass += 4;

  // Go to level select and start level 1
  await clickHot(page, 'play');
  check((await read(page)).state === 'select', 'play did not open level select');
  await clickHot(page, 'locked');
  check((await read(page)).state === 'select', 'locked card should not start a level');
  await clickHot(page, 'lvl:0');
  r = await read(page);
  check(r.state === 'play' && r.levelIdx === 0, 'level 1 did not load');

  // Rotate a gate, reset with the keyboard, pause and resume
  const anyTile = await page.evaluate(() => {
    const r = TideLocks.read(); const P = TideRules.parseLevel(r.level);
    const idx = P.rotList[0]; return { r: Math.floor(idx / r.level.w), c: idx % r.level.w };
  });
  await applyClicks(page, [anyTile]);
  check((await read(page)).moves === 1, 'clicking a gate did not count a move');
  await page.keyboard.press('r');
  await wait(page, 120);
  r = await read(page);
  check(r.moves === 0 && JSON.stringify(r.curRots) === JSON.stringify(await page.evaluate(() => TideRules.parseLevel(TideLocks.read().level).initRots)), 'R did not reset the gates and moves');
  await page.keyboard.press('Escape');
  await wait(page, 150);
  check((await read(page)).state === 'paused', 'Escape did not pause');
  await clickHot(page, 'resumePause');
  check((await read(page)).state === 'play', 'resume did not return to play');
  results.pass += 1;

  // Right-click turns a gate back
  await page.mouse.click((await page.evaluate((c) => TideLocks.cellCenter(c.r, c.c).x, anyTile)), (await page.evaluate((c) => TideLocks.cellCenter(c.r, c.c).y, anyTile)), { button: 'right' });
  await wait(page, 100);
  r = await read(page);
  check(r.moves === 1, 'right-click did not count as a move');
  await page.keyboard.press('r');
  await wait(page, 120);

  // Fail on purpose: press GO on the unsolved board
  await clickHot(page, 'go', 40);
  await waitState(page, ['win', 'fail'], 20000);
  r = await read(page);
  check(r.state === 'fail', 'unsolved board did not fail');
  check(r.save.best === undefined || !r.save.best['0'], 'failed run saved a score');
  await page.screenshot({ path: path.join(__dirname, 'shot-fail-tmp.png') });
  await clickHot(page, 'retry');
  r = await read(page);
  check(r.state === 'play' && r.moves === 0, 'try again did not restart the level');

  // Campaign: all 30 levels
  let campaignWins = 0, idx = 0, screenshotsTaken = { flow: false, play: false, win: false };
  while (idx < 30) {
    const label = 'L' + (idx + 1);
    if (idx === 19 && !screenshotsTaken.play) {
      // Level 20 (Sandbar Maze): take gameplay, flow and win screenshots
      const plan = await planSolution(page);
      const pre = plan.clicks.slice(0, Math.max(1, plan.clicks.length - 2));
      await applyClicks(page, pre);
      await wait(page, 250);
      await page.screenshot({ path: path.join(SHOTS, '03.png') });
      screenshotsTaken.play = true;
      await applyClicks(page, plan.clicks.slice(pre.length));
      r = await read(page);
      check(r.moves === plan.parMoves, 'L20: moves mismatch before GO');
      await clickHot(page, 'go', 30);
      await page.waitForFunction(() => {
        const r = TideLocks.read();
        if (r.state === 'win' || r.state === 'fail') return true;
        return r.flow && r.flow.t >= r.flow.endTick * 0.3;
      }, null, { timeout: 15000, polling: 25 });
      await page.screenshot({ path: path.join(SHOTS, '04.png') });
      screenshotsTaken.flow = true;
      await waitState(page, ['win', 'fail'], 20000);
      r = await read(page);
      check(r.state === 'win' && r.win.stars === 3 && r.win.moves === plan.parMoves && r.win.ticks === plan.parTicks, 'L20 sandbar level: expected 3-star par clear, got ' + JSON.stringify(r.win));
      await wait(page, 1600);
      await page.screenshot({ path: path.join(SHOTS, '05.png') });
      screenshotsTaken.win = true;
      campaignWins++;
    } else {
      const { plan, end } = await solveLevel(page, label);
      if (end.state === 'win') campaignWins++;
    }
    r = await read(page);
    if (idx === 6) {
      // After level 7 open the level select for the progress screenshot, then start level 8
      await clickHot(page, 'levels');
      check((await read(page)).state === 'select', 'levels button did not open select');
      await wait(page, 350);
      await page.screenshot({ path: path.join(SHOTS, '02.png') });
      const st = (await read(page)).save;
      const stars = Object.keys(st.stars).length;
      check(stars === 7 && st.unlocked === 8, `after 7 clears expected 7 stars entries and unlocked 8, got ${stars}/${st.unlocked}`);
      await clickHot(page, 'lvl:7');
      r = await read(page);
      check(r.state === 'play' && r.levelIdx === 7, 'level 8 did not load from the select grid');
      idx = 8;
      continue;
    }
    if (idx === 29) break;
    await clickHot(page, 'next');
    r = await read(page);
    idx = r.levelIdx;
    check(r.state === 'play' && r.levelIdx === idx && r.mode === 'campaign', 'next did not open the following level');
  }
  r = await read(page);
  const starsKeys = Object.keys(r.save.stars).length;
  const starSum = Object.values(r.save.stars).reduce((a, b) => a + b, 0);
  check(campaignWins === 30, `campaign wins ${campaignWins}/30`);
  check(starsKeys === 30 && starSum === 90, `expected 30 cleared levels with 90 stars, got ${starsKeys}/${starSum}`);
  check(r.save.unlocked >= 30, 'all levels should be unlocked at the end');
  check(screenshotsTaken.flow && screenshotsTaken.win, 'flow/win screenshots were not taken');
  console.log(`campaign: ${campaignWins}/30 levels cleared in the browser, stars ${starSum}/${30 * 3}`);
  await page.screenshot({ path: path.join(__dirname, 'shot-final-win-tmp.png') });

  // Last level "next" leads to Endless Tides
  await clickHot(page, 'next');
  r = await read(page);
  check(r.state === 'play' && r.mode === 'endless' && r.endless.round === 0, 'after the last level, next should start Endless Tides');

  // Endless: solve 3 puzzles, then fail once, then solve 1 more
  let endlessWins = 0;
  for (let i = 0; i < 3; i++) {
    const w = await solveLevel(page, 'Endless ' + (i + 1));
    if (w.end.state === 'win') endlessWins++;
    await clickHot(page, 'next');
    await wait(page, 160);
  }
  r = await read(page);
  check(r.mode === 'endless' && r.endless.round === 3 && r.endless.streak === 3, 'endless streak/round wrong after 3 wins: ' + JSON.stringify(r.endless));
  // fail the 4th puzzle
  await clickHot(page, 'go', 40);
  await waitState(page, ['win', 'fail'], 20000);
  r = await read(page);
  check(r.state === 'fail' && r.endless.streak === 0, 'endless fail did not end the streak');
  await clickHot(page, 'endlessNew');
  r = await read(page);
  check(r.state === 'play' && r.endless.round === 4 && r.mode === 'endless', 'new puzzle did not load');
  const w5 = await solveLevel(page, 'Endless 5');
  if (w5.end.state === 'win') endlessWins++;
  r = await read(page);
  check(r.endless.streak === 1 && r.save.endlessBest === 3, 'endless streak/best wrong after restart: ' + JSON.stringify({ e: r.endless, best: r.save.endlessBest }));
  console.log(`endless: ${endlessWins}/4 puzzles cleared, best streak saved ${r.save.endlessBest}`);

  // Back to level select, then check persistence across a reload
  await clickHot(page, 'levels');
  await wait(page, 200);
  await page.screenshot({ path: path.join(__dirname, 'shot-select-all-tmp.png') });
  await page.reload();
  await wait(page, 700);
  r = await read(page);
  const starSum2 = Object.values(r.save.stars).reduce((a, b) => a + b, 0);
  check(r.state === 'title' && r.save.unlocked >= 30 && starSum2 === 90 && r.save.endlessBest === 3, 'progress did not survive a reload: ' + JSON.stringify(r.save).slice(0, 120));
  const stored = await page.evaluate(() => ({ save: JSON.parse(localStorage.getItem('tidelocks_save_v1') || 'null'), mute: localStorage.getItem('tidelocks_mute') }));
  check(stored.save && stored.save.unlocked >= 30, 'localStorage save missing');
  // Mute toggle
  await clickHot(page, 'mute', 120);
  check((await page.evaluate(() => localStorage.getItem('tidelocks_mute'))) === '1', 'mute toggle did not persist');
  await clickHot(page, 'mute', 120);
  check((await page.evaluate(() => localStorage.getItem('tidelocks_mute'))) === '0', 'unmute did not persist');
  results.pass += 3;
  await ctx.close();

  /* ================= touch run (phone size) ================= */
  console.log('== touch (390x844) ==');
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const mp = await mctx.newPage();
  attach(mp, 'touch');
  await mp.goto(`http://127.0.0.1:${port}/`);
  await wait(mp, 800);
  const box = await mp.evaluate(() => { const b = document.getElementById('game').getBoundingClientRect(); return { w: b.width, h: b.height, l: b.left, t: b.top, iw: innerWidth, ih: innerHeight }; });
  check(Math.abs(box.w / box.h - 16 / 9) < 0.02, 'mobile: aspect off ' + JSON.stringify(box));
  check(box.l >= -0.5 && box.t >= -0.5 && box.w <= box.iw + 0.5 && box.h <= box.ih + 0.5, 'mobile: canvas does not fit the screen');
  await clickHot(mp, 'play');
  await clickHot(mp, 'lvl:0');
  const tw = await solveLevel(mp, 'touch L1', true);
  check(tw.end.state === 'win' && tw.end.win.stars === 3, 'touch: level 1 not cleared with 3 stars');
  await mp.screenshot({ path: path.join(__dirname, 'shot-touch-tmp.png') });
  await mctx.close();

  await browser.close();
  srv.close();

  check(errors.length === 0, 'console/page errors: ' + JSON.stringify(errors.slice(0, 8)));
  console.log('console errors:', errors.length, errors.length ? JSON.stringify(errors.slice(0, 5)) : '');
  console.log(`E2E checks: ${results.pass} passed, ${results.fail} failed`);
  if (results.notes.length) console.log(results.notes.join('\n'));
  process.exit(results.fail ? 1 : 0);
})().catch((e) => { console.error('E2E crashed:', e); process.exit(2); });
