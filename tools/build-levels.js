#!/usr/bin/env node
/* Builds the 30 campaign levels with TideGen and writes them into levels.js.
   Usage: node tools/build-levels.js [--verbose] */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
require(path.join(root, 'levels.js'));
const { TideGen, TideRules, TIDE_LEVELS } = globalThis;

const base = { maxTicks: 40, depthBias: 0.72, wallProb: 0.12 };

// name, hint, config
const C = [
  // --- Chapter 1: sluice gates and channels (straight + elbow) ---
  ['First Trickle', 'Tap a gate to turn it. Join the spring to the basin, then press Go.', { w: 5, h: 5, tiles: 4, maxRot: 4, weights: { s: 3, e: 3 }, maxBasins: 1, basins: 1, minPar: 2, maxPar: 3 }],
  ['Sluice Steps', 'Every turn is one move. Match the par to earn three stars.', { w: 5, h: 5, tiles: 5, maxRot: 5, weights: { s: 2.5, e: 3.5 }, maxBasins: 1, basins: 1, minPar: 3, maxPar: 4 }],
  ['Lock Keeper', 'Plan the whole channel before you start turning.', { w: 6, h: 6, tiles: 6, maxRot: 6, weights: { s: 3, e: 3.5 }, maxBasins: 1, basins: 1, minPar: 3, maxPar: 5 }],
  ['Elbow Room', 'A longer chain of elbows. Work back from the basin.', { w: 6, h: 6, tiles: 7, maxRot: 7, weights: { s: 2, e: 4.5 }, maxBasins: 1, basins: 1, minPar: 4, maxPar: 5 }],
  ['Courtyard Pool', 'Straight runs and corners in a tight yard.', { w: 6, h: 6, tiles: 7, maxRot: 7, weights: { s: 2.5, e: 3.5 }, maxBasins: 1, basins: 1, minPar: 4, maxPar: 5 }],
  ['Long Channel', 'A long spring feed. Follow the flow to find the faults.', { w: 7, h: 6, tiles: 8, maxRot: 8, weights: { s: 3.5, e: 3 }, maxBasins: 1, basins: 1, minPar: 4, maxPar: 6 }],

  // --- Chapter 2: split flows (fork) ---
  ['Twin Basins', 'A fork sends water two ways. Both basins must fill.', { w: 6, h: 6, tiles: 6, maxRot: 6, weights: { s: 2.5, e: 3, f: 2 }, maxForks: 1, minForks: 1, maxBasins: 2, basins: 2, minPar: 3, maxPar: 4 }],
  ['Fork in the Reef', 'Turn the fork so both branches line up.', { w: 7, h: 6, tiles: 7, maxRot: 7, weights: { s: 2.5, e: 3, f: 2 }, maxForks: 1, minForks: 1, maxBasins: 2, basins: 2, minPar: 4, maxPar: 5 }],
  ['Three Ways', 'Two forks feed three basins. One wrong elbow starves one of them.', { w: 7, h: 7, tiles: 8, maxRot: 8, weights: { s: 2, e: 3, f: 3 }, maxForks: 2, minForks: 2, maxBasins: 3, basins: 3, minPar: 4, maxPar: 6 }],
  ['Branching Lock', 'Water splits on its own. You choose where each part goes.', { w: 7, h: 7, tiles: 9, maxRot: 9, weights: { s: 2, e: 3, f: 3 }, maxForks: 2, minForks: 2, maxBasins: 3, basins: 3, minPar: 5, maxPar: 6 }],
  ['Split Tide', 'A wider yard with three basins to satisfy.', { w: 8, h: 7, tiles: 10, maxRot: 10, weights: { s: 2.2, e: 3, f: 2.6 }, maxForks: 2, minForks: 2, maxBasins: 3, basins: 3, minPar: 5, maxPar: 7 }],

  // --- Chapter 3: one-way valves ---
  ['One-Way Passage', 'A valve only lets water through its arrow. Face the arrow downstream.', { w: 6, h: 6, tiles: 6, maxRot: 6, weights: { s: 2.4, e: 3.2, v: 2.2 }, maxValves: 2, minValves: 1, maxBasins: 1, basins: 1, minPar: 3, maxPar: 5 }],
  ['Ebb Gate', 'Two valves, one route. Keep every arrow pointing with the flow.', { w: 7, h: 7, tiles: 8, maxRot: 8, weights: { s: 2.2, e: 3, v: 2.4 }, maxValves: 2, minValves: 2, maxBasins: 1, basins: 1, minPar: 4, maxPar: 6 }],
  ['Backflow', 'A valve sits on each branch of the fork.', { w: 7, h: 7, tiles: 8, maxRot: 8, weights: { s: 2, e: 2.8, f: 1.8, v: 2.2 }, maxForks: 1, minForks: 1, maxValves: 2, minValves: 2, maxBasins: 2, basins: 2, minPar: 5, maxPar: 6 }],
  ['Valve Garden', 'Valves on three branches. Check the arrow at every basin.', { w: 8, h: 7, tiles: 10, maxRot: 10, weights: { s: 2, e: 2.8, f: 2.2, v: 2.2 }, maxForks: 2, minForks: 2, maxValves: 2, minValves: 2, maxBasins: 3, basins: 3, minPar: 5, maxPar: 7 }],
  ['Lock Chain', 'A large yard of linked valves. Trace each branch with one arrow.', { w: 8, h: 8, tiles: 11, maxRot: 11, weights: { s: 2.2, e: 2.8, f: 1.8, v: 2.4 }, maxForks: 2, minForks: 1, maxValves: 3, minValves: 2, maxBasins: 3, basins: 3, minPar: 6, maxPar: 7 }],

  // --- Chapter 4: sandbars and tide timing ---
  ['Low Tide', 'A sandbar blocks water until the tide turns. Bring the flow late enough.', { w: 6, h: 6, tiles: 6, maxRot: 6, weights: { s: 2.4, e: 3, k: 0, sand: 2.6 }, maxSand: 1, minSand: 1, maxBasins: 1, basins: 1, minPar: 3, maxPar: 5, minTide: 6, minSandDepth: 3 }],
  ['Waiting Water', 'Leaky locks slow the flow. Use the delay to cross the sandbar.', { w: 7, h: 7, tiles: 8, maxRot: 8, weights: { s: 2.2, e: 3, k: 2, h: 1, sand: 2.4 }, maxLeaks: 2, minLeaks: 1, maxSand: 1, minSand: 1, maxBasins: 1, basins: 1, minPar: 4, maxPar: 6, minTide: 6, minSandDepth: 3 }],
  ['Tide Clock', 'Two sandbars open at the same moment. Reach both in time.', { w: 8, h: 7, tiles: 9, maxRot: 9, weights: { s: 2, e: 2.8, f: 1.8, sand: 2.4 }, maxForks: 1, minForks: 1, maxSand: 2, minSand: 2, maxBasins: 2, basins: 2, minPar: 5, maxPar: 6, minTide: 4, minSandDepth: 4 }],
  ['Sandbar Maze', 'Valves and sandbars. The quick route can be too early.', { w: 8, h: 7, tiles: 10, maxRot: 10, weights: { s: 2, e: 2.8, v: 1.8, k: 1.6, sand: 2.2 }, maxValves: 2, minValves: 1, maxLeaks: 1, minLeaks: 1, maxSand: 2, minSand: 1, maxBasins: 1, basins: 1, minPar: 5, maxPar: 7, minTide: 6, minSandDepth: 3 }],
  ['High Water', 'A fork with sandbars on both branches.', { w: 8, h: 8, tiles: 10, maxRot: 10, weights: { s: 2, e: 2.8, f: 1.8, k: 1.4, sand: 2.2 }, maxForks: 1, minForks: 1, maxLeaks: 1, maxSand: 2, minSand: 2, maxBasins: 2, basins: 2, minPar: 5, maxPar: 7, minTide: 6, minSandDepth: 3 }],

  // --- Chapter 5: leaky locks ---
  ['Slow Seep', 'Leaky locks pass water slowly. Time is part of the puzzle.', { w: 6, h: 6, tiles: 6, maxRot: 6, weights: { s: 2, e: 2.8, k: 2, h: 2, sand: 1.6 }, maxLeaks: 3, minLeaks: 2, maxSand: 1, minSand: 1, maxBasins: 1, basins: 1, minPar: 3, maxPar: 5, minTide: 6, minSandDepth: 3 }],
  ['Leaky Lock', 'Two slow locks in a row. Count the ticks.', { w: 7, h: 7, tiles: 8, maxRot: 8, weights: { s: 1.8, e: 2.6, k: 1.8, h: 2, sand: 1.8 }, maxLeaks: 3, minLeaks: 2, maxSand: 2, minSand: 1, maxBasins: 1, basins: 1, minPar: 4, maxPar: 6, minTide: 6, minSandDepth: 3 }],
  ['Seep and Sluice', 'Valves, leaks and a sandbar in one yard.', { w: 8, h: 7, tiles: 9, maxRot: 9, weights: { s: 2, e: 2.6, v: 1.8, k: 1.8, h: 1.6, sand: 1.8 }, maxValves: 2, minValves: 1, maxLeaks: 2, minLeaks: 1, maxSand: 1, minSand: 1, maxBasins: 1, basins: 1, minPar: 5, maxPar: 6, minTide: 6, minSandDepth: 3 }],
  ['Patience', 'A fork, a leak and a sandbar. Let the water wait.', { w: 8, h: 8, tiles: 10, maxRot: 10, weights: { s: 2, e: 2.6, f: 1.8, k: 1.6, h: 1.4, sand: 1.8 }, maxForks: 1, minForks: 1, maxLeaks: 2, minLeaks: 1, maxSand: 2, minSand: 1, maxBasins: 2, basins: 2, minPar: 5, maxPar: 7, minTide: 6, minSandDepth: 3 }],
  ['Dripping Gate', 'Three branches, slow tiles and valves.', { w: 8, h: 8, tiles: 11, maxRot: 11, weights: { s: 1.8, e: 2.6, f: 2.2, v: 1.6, k: 1.8, h: 1.4, sand: 1.6 }, maxForks: 2, minForks: 2, maxValves: 2, minValves: 1, maxLeaks: 2, minLeaks: 1, maxSand: 2, minSand: 1, maxBasins: 3, basins: 3, minPar: 5, maxPar: 7, minTide: 6, minSandDepth: 3 }],

  // --- Chapter 6: everything together ---
  ['The Old Locks', 'Every gate type is in play now. Take your time.', { w: 9, h: 8, tiles: 12, maxRot: 12, weights: { s: 1.8, e: 2.4, f: 1.8, v: 1.6, k: 1.4, h: 1.2, sand: 1.6 }, maxForks: 2, minForks: 1, maxValves: 2, minValves: 1, maxLeaks: 2, minLeaks: 1, maxSand: 2, minSand: 1, maxBasins: 3, minPar: 6, maxPar: 7, minTide: 6, minSandDepth: 3 }],
  ['Spring Tide', 'Two forks and two sandbars. Both tides must be met.', { w: 9, h: 8, tiles: 12, maxRot: 12, weights: { s: 1.8, e: 2.4, f: 2, v: 1.6, k: 1.4, h: 1.2, sand: 1.8 }, maxForks: 2, minForks: 2, maxValves: 2, minValves: 1, maxLeaks: 2, minLeaks: 1, maxSand: 2, minSand: 2, maxBasins: 3, basins: 3, minPar: 6, maxPar: 7, minTide: 6, minSandDepth: 3 }],
  ['Undertow', 'Slow locks, one-way arrows and nearly every tile out of place.', { w: 9, h: 8, tiles: 12, maxRot: 12, weights: { s: 1.8, e: 2.4, f: 1.8, v: 1.6, k: 1.4, h: 1.2, sand: 1.6 }, maxForks: 2, minForks: 1, maxValves: 2, minValves: 1, maxLeaks: 2, minLeaks: 1, maxSand: 2, minSand: 1, maxBasins: 3, minPar: 7, maxPar: 7, minTide: 6, minSandDepth: 3 }],
  ['Grand Sluice', 'The last lock. Three basins, one tide, no hurry.', { w: 9, h: 8, tiles: 12, maxRot: 12, weights: { s: 1.8, e: 2.4, f: 1.8, v: 1.6, k: 1.4, h: 1.2, sand: 1.6 }, maxForks: 2, minForks: 1, maxValves: 2, minValves: 1, maxLeaks: 2, minLeaks: 1, maxSand: 2, minSand: 1, maxBasins: 3, basins: 3, minPar: 7, maxPar: 7, minTide: 6, minSandDepth: 3 }]
];

const verbose = process.argv.includes('--verbose');
const levels = [];
const t0 = Date.now();
C.forEach((c, i) => {
  const [name, hint, own] = c;
  const cfg = Object.assign({}, base, own, { name, hint });
  let picked = null, tries = 0, reasons = {};
  for (let s = 1; s <= 4000 && !picked; s++) {
    tries++;
    const r = TideGen.build(cfg, (i + 1) * 100003 + s * 7919);
    if (r.ok) picked = r;
    else reasons[r.why] = (reasons[r.why] || 0) + 1;
  }
  if (!picked) { console.error('FAILED level', i + 1, name, reasons); process.exit(1); }
  const L = picked.level, st = picked.stats;
  levels.push(L);
  console.log(
    String(i + 1).padStart(2) + ' ' + name.padEnd(16) +
    ' seed-tries=' + String(tries).padStart(4) +
    ' ' + st.moves + 'moves/' + st.ticks + 't(tide ' + st.tide + ')' +
    ' basins=' + st.basins + ' rot=' + st.rot +
    ' s/e/f/v/leak/sand=' + [st.rot - st.forks - st.valves - st.leaks, '?', st.forks, st.valves, st.leaks, st.sand].join('/') +
    ' rejects=' + JSON.stringify(reasons)
  );
  if (verbose) { console.log(L.map.join('\n')); console.log(L.rots.join('\n')); }
});
console.log('built', levels.length, 'levels in', ((Date.now() - t0) / 1000).toFixed(1) + 's');

const file = path.join(root, 'levels.js');
let src = fs.readFileSync(file, 'utf8');
const a = src.indexOf('/* LEVELS_START */'), b = src.indexOf('/* LEVELS_END */');
if (a < 0 || b < 0) { console.error('markers missing'); process.exit(1); }
const lines = levels.map(L => '    ' + JSON.stringify(L));
const block = '/* LEVELS_START */\n  global.TIDE_LEVELS = [\n' + lines.join(',\n') + '\n  ];\n  ';
src = src.slice(0, a) + block + src.slice(b);
fs.writeFileSync(file, src);
console.log('wrote levels.js');
