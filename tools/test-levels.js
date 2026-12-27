#!/usr/bin/env node
'use strict';
/* Proves every campaign level is solvable and that its par (moves + flow time) is exact.
   Also generates Endless Tides puzzles and proves each one is solvable. */
const path = require('path');
require(path.join(__dirname, '..', 'levels.js'));
const { TideRules: R, TideGen: G, TIDE_LEVELS: LEVELS } = globalThis;

let pass = 0, fail = 0;
const fails = [];
function check(cond, msg) { if (cond) pass++; else { fail++; fails.push(msg); } }

// --- campaign ---
let threeStarPar = 0, totalTiles = 0, twist = { fork: 0, valve: 0, leak: 0, sand: 0 };
const seenNames = new Set();
LEVELS.forEach((L, i) => {
  const tag = `L${i + 1} ${L.name}`;
  seenNames.add(L.name);
  const P = R.parseLevel(L);
  // 1. the starting layout must NOT already solve the level
  const start = R.simulate(P, P.initRots, false);
  check(start.full < P.nBasins, `${tag}: starting layout already solved`);
  // 2. the solver finds a solution within parMoves, with exactly parMoves
  const sol = R.solve(P, L.parMoves);
  check(!!sol, `${tag}: no solution within par`);
  if (sol) {
    check(sol.moves === L.parMoves, `${tag}: par moves ${L.parMoves} but solver found ${sol.moves}`);
    check(sol.ticks === L.parTicks, `${tag}: par ticks ${L.parTicks} but solver found ${sol.ticks}`);
    // 3. replay the found rotations: every basin fills by parTicks
    const fin = R.simulate(P, sol.rots, false);
    check(fin.full === P.nBasins, `${tag}: solution does not fill all basins`);
    check(fin.tick === L.parTicks, `${tag}: replay tick ${fin.tick} != parTicks ${L.parTicks}`);
    check(L.parTicks <= L.maxTicks - 2, `${tag}: par time too close to the flow limit`);
    threeStarPar++;
  }
  // 4. par is truly minimal: no cheaper move count works
  if (L.parMoves > 0) {
    const cheaper = R.solve(P, L.parMoves - 1);
    check(!cheaper, `${tag}: a cheaper solution exists (${cheaper && cheaper.moves} moves)`);
  }
  // 5. structure checks
  check(P.nBasins >= 1 && P.nBasins <= 3, `${tag}: bad basin count ${P.nBasins}`);
  check(P.nRot >= 3, `${tag}: fewer than 3 gates`);
  check(L.dir === 'U' || L.dir === 'R' || L.dir === 'D' || L.dir === 'L', `${tag}: bad spring dir`);
  check(L.map.length === L.h && L.map.every((r) => r.length === L.w), `${tag}: map size mismatch`);
  check(L.rots.length === L.h && L.rots.every((r) => r.length === L.w), `${tag}: rots size mismatch`);
  // 6. every level has a board element count that fits the grid
  let sand = 0, forks = 0, valves = 0, leaks = 0;
  for (let r = 0; r < L.h; r++) for (let c = 0; c < L.w; c++) {
    const ch = L.map[r][c];
    if ('S B . # ~ s e f v k h'.split(' ').indexOf(ch) < 0) check(false, `${tag}: unknown map char ${ch}`);
    if (ch === '~') sand++; if (ch === 'f') forks++; if (ch === 'v') valves++; if (ch === 'k' || ch === 'h') leaks++;
  }
  totalTiles += P.nRot + sand;
  if (L.tide > 0) {
    check(sand > 0, `${tag}: tide set but no sandbar`);
    check(L.tide <= L.parTicks, `${tag}: tide ${L.tide} opens after par fill ${L.parTicks}`);
    // the solved flow must pass every sandbar at or after the tide
    const tr = R.simulate(P, sol.rots, true);
    let okSand = true;
    for (const sc of P.sandCells) if (!(tr.sandPass[sc] >= L.tide)) okSand = false;
    check(okSand, `${tag}: solved flow does not pass a sandbar after the tide`);
    // water arriving before the tide must be absorbed: solve with tide pushed later must break
    if (sand > 0) {
      const Pt = R.parseLevel(Object.assign({}, L, { tide: L.maxTicks + 5 }));
      const late = R.simulate(Pt, sol.rots, false);
      check(late.full < P.nBasins, `${tag}: sandbar timing does not matter (closing it changes nothing)`);
    }
  } else check(sand === 0, `${tag}: sandbar present but tide is 0`);
  if (forks >= 1) twist.fork++;
  if (valves >= 1) twist.valve++;
  if (leaks >= 1) twist.leak++;
  if (sand >= 1) twist.sand++;
});
check(LEVELS.length === 30, `expected 30 levels, found ${LEVELS.length}`);
check(seenNames.size === LEVELS.length, 'duplicate level names');

// --- twist ramp check: the mechanics should appear in a sensible order ---
const firstWith = (pred) => { for (let i = 0; i < LEVELS.length; i++) if (pred(LEVELS[i])) return i + 1; return -1; };
const has = (L, chars) => L.map.some((row) => chars.split('').some((ch) => row.indexOf(ch) >= 0));
const firstFork = firstWith((L) => has(L, 'f'));
const firstValve = firstWith((L) => has(L, 'v'));
const firstSand = firstWith((L) => has(L, '~'));
const firstLeak = firstWith((L) => has(L, 'kh'));
check(firstFork > 1 && firstValve > firstFork && firstLeak > 1 && firstSand > 1, 'twists do not ramp');
console.log(`campaign: ${LEVELS.length} levels, ${totalTiles} board tiles, first fork L${firstFork}, valve L${firstValve}, leak L${firstLeak}, sandbar L${firstSand}`);
console.log(`twist coverage: fork in ${twist.fork} levels, valve in ${twist.valve}, leak in ${twist.leak}, sandbar in ${twist.sand}`);
const sizes = LEVELS.map((L) => `${L.w}x${L.h}`);
console.log('sizes:', [...new Set(sizes)].join(' '));

// --- endless ---
let endlessOk = 0;
const t0 = Date.now();
for (let round = 0; round < 14; round++) {
  const L = G.endlessLevel(round);
  check(!!L, `endless round ${round + 1}: generator returned null`);
  if (!L) continue;
  const P = R.parseLevel(L);
  const start = R.simulate(P, P.initRots, false);
  check(start.full < P.nBasins, `endless round ${round + 1}: starts solved`);
  const sol = R.solve(P, L.parMoves);
  check(!!sol && sol.moves === L.parMoves && sol.ticks === L.parTicks, `endless round ${round + 1}: par mismatch`);
  const fin = R.simulate(P, sol.rots, false);
  check(fin.full === P.nBasins && fin.tick === L.parTicks, `endless round ${round + 1}: bad solution`);
  if (L.tide > 0) {
    const tr = R.simulate(P, sol.rots, true);
    for (const sc of P.sandCells) check(tr.sandPass[sc] >= L.tide, `endless round ${round + 1}: sandbar timing broken`);
  }
  endlessOk++;
  if (round < 14) console.log(`  endless ${String(round + 1).padStart(2)}: ${L.name.padEnd(18)} ${L.w}x${L.h} par ${L.parMoves} moves / ${(L.parTicks * R.TICK).toFixed(2)}s tide ${(L.tide * R.TICK).toFixed(2)}s basins ${P.nBasins} gates ${P.nRot}`);
}
console.log(`endless: ${endlessOk}/14 puzzles generated and proven solvable in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(`solver/layout checks: ${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILURES:\n' + fails.join('\n')); process.exit(1); }
