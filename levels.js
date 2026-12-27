/* Tide Locks - level data, water flow rules and the puzzle generator.
   No DOM, no network. Runs in the browser and in Node (for tests and level building). */
(function (global) {
  'use strict';

  var TICK = 0.15;          // seconds per flow tick
  var LEAK_DELAY = 4;       // ticks a leaky lock takes to pass water
  var DR = [-1, 0, 1, 0], DC = [0, 1, 0, -1];   // U, R, D, L
  var DIRS = 'URDL';
  var ROTATABLE = { s: 1, e: 1, f: 1, v: 1, k: 1, h: 1 };
  // Ports at rotation 0. Bit p = open side p (0=up, 1=right, 2=down, 3=left).
  var BASE_MASK = { s: 5, e: 6, f: 14, v: 10, k: 5, h: 6 };
  var SYM = { s: 2, k: 2, e: 4, f: 4, v: 4, h: 4 };

  function rotMask(mask, k) {
    var m = 0;
    for (var p = 0; p < 4; p++) if (mask & (1 << p)) m |= 1 << ((p + k) & 3);
    return m;
  }

  function elbowRot(a, b) {
    var want = (1 << a) | (1 << b);
    for (var k = 0; k < 4; k++) if (rotMask(6, k) === want) return k;
    return 0;
  }

  /* Turn a level {map, rots, dir, tide, maxTicks} into a simulation-ready grid. */
  function parseLevel(L) {
    var w = L.w, h = L.h, n = w * h;
    var cells = new Array(n), baseMask = new Uint8Array(n);
    var rotList = [], initRots = [], basins = [], sandCells = [], spring = null;
    for (var r = 0; r < h; r++) {
      for (var c = 0; c < w; c++) {
        var ch = L.map[r][c], i = r * w + c;
        var rot = 0, rc = L.rots && L.rots[r] ? L.rots[r][c] : '0';
        if (ROTATABLE[ch]) rot = rc >= '0' && rc <= '3' ? rc.charCodeAt(0) - 48 : 0;
        var cell = { ch: ch, kind: 'wall', idx: -1, delay: 1, basin: -1 };
        if (ch === '.') cell.kind = 'empty';
        else if (ch === '#') cell.kind = 'wall';
        else if (ch === 'S') { cell.kind = 'spring'; spring = { r: r, c: c, d: DIRS.indexOf(L.dir || 'R') }; }
        else if (ch === 'B') { cell.kind = 'basin'; cell.basin = basins.length; basins.push(i); }
        else if (ch === '~') { cell.kind = 'sand'; sandCells.push(i); }
        else if (ROTATABLE[ch]) {
          cell.idx = rotList.length;
          cell.kind = ch === 'v' ? 'valve' : 'pipe';
          cell.delay = (ch === 'k' || ch === 'h') ? LEAK_DELAY : 1;
          rotList.push(i); initRots.push(rot);
          baseMask[i] = rotMask(BASE_MASK[ch], rot);
        }
        cells[i] = cell;
      }
    }
    var nRot = rotList.length, rtMasks = [], rtInlet = [];
    for (var k = 0; k < nRot; k++) {
      var cell2 = cells[rotList[k]];
      var m4 = [], in4 = [];
      for (var q = 0; q < 4; q++) { m4.push(rotMask(BASE_MASK[cell2.ch], q)); in4.push((3 + q) & 3); }
      rtMasks.push(m4); rtInlet.push(in4);
    }
    return {
      w: w, h: h, cells: cells, baseMask: baseMask, rotList: rotList, nRot: nRot, initRots: initRots,
      nBasins: basins.length, basins: basins, sandCells: sandCells, spring: spring,
      tide: L.tide || 0, maxTicks: L.maxTicks || 40, rtMasks: rtMasks, rtInlet: rtInlet
    };
  }

  /* Run the water. rots is the final rotation for each rotatable tile (row-major order).
     With trace=true, also returns edges (animated flow), splashes and sandbar pass ticks. */
  function simulate(P, rots, trace) {
    var w = P.w, h = P.h, maxT = P.maxTicks, tide = P.tide;
    var cells = P.cells, rtMasks = P.rtMasks, rtInlet = P.rtInlet;
    var INF = 1e9, nb = P.nBasins, i;
    var arrivals = [];
    for (i = 0; i < nb; i++) arrivals.push(INF);
    var edges = trace ? [] : null, splashes = trace ? [] : null, sandPass = trace ? {} : null;
    var buckets = new Array(maxT + 2), seen = new Set(), totalEv = 0;

    function push(t, r, c, d, t0) {
      if (t > maxT || t < 1) return;
      var key = ((t * 16 + r) * 16 + c) * 4 + d;
      if (seen.has(key)) return;
      seen.add(key);
      var b = buckets[t];
      if (!b) b = buckets[t] = [];
      b.push(r, c, d, t0);
      totalEv++;
    }
    function emit(r, c, p, t2, t0) {
      var nr = r + DR[p], nc = c + DC[p];
      if (nr < 0 || nr >= h || nc < 0 || nc >= w) {
        if (trace && t2 <= maxT) splashes.push({ r: r, c: c, t: Math.max(t0, t2 - 1), why: 'edge' });
        return;
      }
      push(t2, nr, nc, p, t0);
    }

    var sp = P.spring;
    if (sp) {
      var nr0 = sp.r + DR[sp.d], nc0 = sp.c + DC[sp.d];
      if (nr0 >= 0 && nr0 < h && nc0 >= 0 && nc0 < w) push(1, nr0, nc0, sp.d, 0);
    }

    for (var t = 1; t <= maxT; t++) {
      var b = buckets[t];
      if (!b) continue;
      for (var e = 0; e < b.length; e += 4) {
        var r = b[e], c = b[e + 1], d = b[e + 2], t0 = b[e + 3];
        if (trace) edges.push({ fr: r - DR[d], fc: c - DC[d], tr: r, tc: c, t0: t0, t1: t });
        var idx = r * w + c, cell = cells[idx], kind = cell.kind;
        if (kind === 'basin') { if (t < arrivals[cell.basin]) arrivals[cell.basin] = t; continue; }
        if (kind === 'sand') {
          if (t >= tide) { if (trace) sandPass[idx] = t; emit(r, c, d, t + 1, t); }
          else if (trace) splashes.push({ r: r, c: c, t: t, why: 'sand' });
          continue;
        }
        if (kind !== 'pipe' && kind !== 'valve') {
          if (trace) splashes.push({ r: r, c: c, t: t, why: kind === 'wall' ? 'rock' : 'dry' });
          continue;
        }
        var entry = (d + 2) & 3, rr = rots[cell.idx] & 3, m = rtMasks[cell.idx][rr];
        if (!(m & (1 << entry))) { if (trace) splashes.push({ r: r, c: c, t: t, why: 'mismatch' }); continue; }
        if (kind === 'valve' && rtInlet[cell.idx][rr] !== entry) { if (trace) splashes.push({ r: r, c: c, t: t, why: 'valve' }); continue; }
        var t2 = t + cell.delay;
        for (var p = 0; p < 4; p++) if (p !== entry && (m & (1 << p))) emit(r, c, p, t2, t);
      }
      if (totalEv > 30000) break;
    }
    var full = 0, tick = 0;
    for (i = 0; i < nb; i++) if (arrivals[i] < INF) { full++; if (arrivals[i] > tick) tick = arrivals[i]; }
    return { arrivals: arrivals, full: full, tick: tick, edges: edges, splashes: splashes, sandPass: sandPass };
  }

  /* Enumerate every final rotation state whose clockwise click cost is exactly C. */
  function enumerateCost(init, C, visit) {
    var n = init.length, cur = new Uint8Array(n);
    function rec(i, rem) {
      if (rem > (n - i) * 3) return;
      if (i === n) { if (rem === 0) visit(cur); return; }
      var maxD = rem < 3 ? rem : 3, base = init[i];
      for (var d = 0; d <= maxD; d++) { cur[i] = (base + d) & 3; rec(i + 1, rem - d); }
    }
    rec(0, C);
  }

  function countCostStates(n, C) {
    var c = 0;
    enumerateCost(new Array(n).fill(0), C, function () { c++; });
    return c;
  }

  /* Exact solver: minimum clockwise clicks to fill every basin, and the fastest flow at that cost.
     Returns {moves, ticks, rots} or null when no solution exists within maxCost moves. */
  function solve(P, maxCost) {
    var init = P.initRots, best = null;
    for (var C = 0; C <= maxCost && !best; C++) {
      var found = null;
      enumerateCost(init, C, function (cur) {
        var r = simulate(P, cur, false);
        if (r.full === P.nBasins && r.full === P.basins.length && (!found || r.tick < found.ticks)) {
          found = { moves: C, ticks: r.tick, rots: Array.prototype.slice.call(cur) };
        }
      });
      if (found) best = found;
    }
    return best;
  }

  /* ---------- generator ---------- */

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* Grow a random pipe tree from the spring, then scramble the tiles and measure the par.
     cfg: {w,h,tiles,maxRot,weights{s,e,f,v,k,h,sand},maxForks,minForks,maxValves,minValves,
           maxLeaks,minLeaks,maxSand,minSand,basins,maxBasins,minPar,maxPar,maxTicks,minTide,...} */
  function build(cfg, seed) {
    var rng = mulberry32(seed >>> 0);
    var w = cfg.w, h = cfg.h, r0, c0;
    var map = [], rot = [];
    for (r0 = 0; r0 < h; r0++) {
      var rm = [], rr = [];
      for (c0 = 0; c0 < w; c0++) { rm.push('.'); rr.push('0'); }
      map.push(rm); rot.push(rr);
    }
    var scands = [];
    for (r0 = 0; r0 < h; r0++) { scands.push({ r: r0, c: 0, d: 1 }); scands.push({ r: r0, c: w - 1, d: 3 }); }
    for (c0 = 0; c0 < w; c0++) { scands.push({ r: 0, c: c0, d: 2 }); scands.push({ r: h - 1, c: c0, d: 0 }); }
    var sp = scands[Math.floor(rng() * scands.length)];
    map[sp.r][sp.c] = 'S';
    var slots = [{ r: sp.r + DR[sp.d], c: sp.c + DC[sp.d], entry: (sp.d + 2) & 3, depth: 1 }];
    var counts = { s: 0, e: 0, f: 0, v: 0, k: 0, h: 0, sand: 0, basins: 0, tiles: 0 };
    var W = cfg.weights, maxRot = cfg.maxRot, maxBasins = cfg.maxBasins || 99;
    var minF = cfg.minForks || 0, minV = cfg.minValves || 0, minL = cfg.minLeaks || 0, minS = cfg.minSand || 0;
    var maxV = cfg.maxValves || 0, maxL = cfg.maxLeaks || 0, maxS = cfg.maxSand || 0, maxF = cfg.maxForks || 0;
    var maxTicks = cfg.maxTicks || 40;
    var minSandDepth = cfg.minSandDepth === undefined ? 4 : cfg.minSandDepth;

    function free(r, c) { return r >= 0 && r < h && c >= 0 && c < w && map[r][c] === '.'; }
    function rotCount() { return counts.s + counts.e + counts.f + counts.v + counts.k + counts.h; }

    function choose(qr, qc, entry, pending, depth) {
      var opp = (entry + 2) & 3, opts = [];
      if (counts.tiles + 1 <= cfg.tiles && rotCount() < maxRot) {
        if (free(qr + DR[opp], qc + DC[opp])) {
          if (W.s) opts.push({ ch: 's', w: W.s });
          if (W.v && counts.v < maxV) opts.push({ ch: 'v', w: W.v * (counts.v < minV ? 6 : 1) });
          if (W.k && counts.k + counts.h < maxL) opts.push({ ch: 'k', w: W.k * (counts.k + counts.h < minL ? 6 : 1) });
          if (W.sand && counts.sand < maxS && depth >= minSandDepth) opts.push({ ch: 'sand', w: W.sand * (counts.sand < minS ? 8 : 1) });
        }
        if (W.e) for (var t1 = 1; t1 <= 3; t1 += 2) {
          var ex = (entry + t1) & 3;
          if (free(qr + DR[ex], qc + DC[ex])) opts.push({ ch: 'e', w: W.e, ex: ex });
        }
        if (W.h && counts.k + counts.h < maxL) for (var t2 = 1; t2 <= 3; t2 += 2) {
          var ex2 = (entry + t2) & 3;
          if (free(qr + DR[ex2], qc + DC[ex2])) opts.push({ ch: 'h', w: W.h * (counts.k + counts.h < minL ? 6 : 1), ex: ex2 });
        }
        if (W.f && counts.f < maxF && counts.basins + pending + 2 <= maxBasins) {
          var sides = [], q;
          for (q = 0; q < 4; q++) if (q !== entry) sides.push(q);
          for (var a = 0; a < 3; a++) for (var b = a + 1; b < 3; b++) {
            var x = sides[a], y = sides[b];
            if (free(qr + DR[x], qc + DC[x]) && free(qr + DR[y], qc + DC[y])) {
              opts.push({ ch: 'f', w: W.f * (counts.f < minF ? 8 : 1), xs: [x, y] });
            }
          }
        }
      }
      if (!opts.length) return null;
      var tot = 0, i;
      for (i = 0; i < opts.length; i++) tot += opts[i].w;
      var pick = rng() * tot;
      for (i = 0; i < opts.length; i++) { pick -= opts[i].w; if (pick < 0) return opts[i]; }
      return opts[opts.length - 1];
    }

    var guard = 0;
    while (slots.length && guard++ < 800) {
      var si = rng() < cfg.depthBias ? slots.length - 1 : Math.floor(rng() * slots.length);
      var slot = slots[si];
      slots.splice(si, 1);
      var opt = null;
      if (counts.tiles < cfg.tiles && rotCount() < maxRot) {
        opt = choose(slot.r, slot.c, slot.entry, slots.length, slot.depth);
      }
      if (!opt) {
        if (counts.basins + slots.length + 1 > maxBasins) return { ok: false, why: 'basins' };
        map[slot.r][slot.c] = 'B';
        counts.basins++;
        continue;
      }
      var qr = slot.r, qc = slot.c, entry = slot.entry, ch = opt.ch, ports = [], solRot = 0;
      if (ch === 'sand') {
        map[qr][qc] = '~';
        ports = [(entry + 2) & 3];
      } else {
        map[qr][qc] = ch;
        if (ch === 's' || ch === 'k') { var exs = (entry + 2) & 3; solRot = (exs === 1 || exs === 3) ? 1 : 0; ports = [exs]; }
        else if (ch === 'v') { solRot = (entry + 1) & 3; ports = [(entry + 2) & 3]; }
        else if (ch === 'e' || ch === 'h') { solRot = elbowRot(entry, opt.ex); ports = [opt.ex]; }
        else if (ch === 'f') { ports = [opt.xs[0], opt.xs[1]]; solRot = 6 - entry - ports[0] - ports[1]; }
        rot[qr][qc] = String(solRot);
        for (var pi = 0; pi < ports.length; pi++) {
          slots.push({ r: qr + DR[ports[pi]], c: qc + DC[ports[pi]], entry: (ports[pi] + 2) & 3, depth: slot.depth + 1 });
        }
        if (ch === 'sand') counts.sand++; else { counts[ch]++; counts.tiles++; }
        continue;
      }
      counts.sand++;
      slots.push({ r: qr + DR[ports[0]], c: qc + DC[ports[0]], entry: (ports[0] + 2) & 3, depth: slot.depth + 1 });
    }
    if (slots.length) return { ok: false, why: 'overflow' };

    // Minimum tile requirements (so twist levels always contain their twist).
    if (counts.f < minF || counts.v < minV || counts.k + counts.h < minL || counts.sand < minS) return { ok: false, why: 'types' };
    if (cfg.basins && counts.basins !== cfg.basins) return { ok: false, why: 'basin-count' };

    // Scramble: pick a random set of tiles and turn them so the total click cost
    // of undoing the scramble is a chosen value between minPar and maxPar.
    var rIdx = [], k3;
    for (var kk = 0; kk < rotCount(); kk++) rIdx.push(kk);
    for (k3 = rIdx.length - 1; k3 > 0; k3--) { var j3 = Math.floor(rng() * (k3 + 1)); var tmp = rIdx[k3]; rIdx[k3] = rIdx[j3]; rIdx[j3] = tmp; }
    var lo = Math.max(1, cfg.minPar || 1), hi = Math.max(lo, cfg.maxPar === undefined ? 7 : cfg.maxPar);
    var target = lo + Math.floor(rng() * (hi - lo + 1));
    var deltaOf = new Array(rIdx.length).fill(0), rem = target, used = 0;
    while (rem > 0) {
      if (used >= rIdx.length) return { ok: false, why: 'no-tiles' };
      var dv = 1;
      if (rem >= 2 && rng() < 0.4) dv = 2;
      if (rem >= 3 && rng() < 0.2) dv = 3;
      if (dv > rem) dv = rem;
      deltaOf[used++] = dv;
      rem -= dv;
    }
    var deltaByTile = new Array(rotCount()).fill(0);
    for (k3 = 0; k3 < used; k3++) deltaByTile[rIdx[k3]] = deltaOf[k3];
    var initRot = [], ti = 0;
    for (r0 = 0; r0 < h; r0++) {
      var ir = [];
      for (c0 = 0; c0 < w; c0++) {
        var chh = map[r0][c0];
        if (ROTATABLE[chh]) {
          ir.push(String(((+rot[r0][c0]) + deltaByTile[ti]) % 4));
          ti++;
        } else ir.push('0');
      }
      initRot.push(ir);
    }
    var L = {
      name: cfg.name || '', hint: cfg.hint || '', w: w, h: h, dir: DIRS[sp.d], tide: 0, maxTicks: maxTicks,
      parMoves: 0, parTicks: 0,
      map: map.map(function (r) { return r.join(''); }),
      rots: initRot.map(function (r) { return r.join(''); })
    };

    // Tide timing for sandbars: they open exactly when the true flow first reaches them.
    if (counts.sand > 0) {
      var Lsol = { w: w, h: h, dir: L.dir, tide: 0, maxTicks: maxTicks, map: L.map, rots: rot.map(function (r) { return r.join(''); }) };
      var Ps = parseLevel(Lsol), rs = simulate(Ps, Ps.initRots, true), tide = 1e9, k2;
      for (k2 = 0; k2 < Ps.sandCells.length; k2++) {
        var pt = rs.sandPass[Ps.sandCells[k2]];
        if (!pt) { tide = 1e9; break; }
        if (pt < tide) tide = pt;
      }
      if (tide > 1e8) return { ok: false, why: 'sand-unreached' };
      if (tide < (cfg.minTide || 0)) return { ok: false, why: 'tide-early' };
      L.tide = tide;
    }

    var P = parseLevel(L), sol = solve(P, cfg.maxPar === undefined ? 7 : cfg.maxPar);
    if (!sol) return { ok: false, why: 'unsolved' };
    if (sol.moves < (cfg.minPar || 0)) return { ok: false, why: 'too-easy' };
    if (sol.ticks > maxTicks - 2) return { ok: false, why: 'too-slow' };
    L.parMoves = sol.moves;
    L.parTicks = sol.ticks;

    // Rocks, for looks only.
    var wp = cfg.wallProb || 0;
    if (wp > 0) {
      for (r0 = 0; r0 < h; r0++) for (c0 = 0; c0 < w; c0++) {
        if (map[r0][c0] !== '.') continue;
        if (rng() >= wp) continue;
        var near = false;
        for (var q = 0; q < 4; q++) {
          var nr = r0 + DR[q], nc = c0 + DC[q];
          if (nr >= 0 && nr < h && nc >= 0 && nc < w && (map[nr][nc] === 'S' || map[nr][nc] === 'B')) near = true;
        }
        if (!near) map[r0][c0] = '#';
      }
      L.map = map.map(function (r) { return r.join(''); });
    }
    return {
      ok: true, level: L,
      stats: {
        moves: sol.moves, ticks: sol.ticks, tide: L.tide, basins: counts.basins, tiles: counts.tiles,
        forks: counts.f, valves: counts.v, leaks: counts.k + counts.h, sand: counts.sand, rot: rotCount()
      }
    };
  }

  // Endless Tides: the generator walks through six tiers as the streak grows.
  var ENDLESS_TIERS = [
    { w: 6, h: 6, tiles: 5, maxRot: 5, weights: { s: 3, e: 3 }, maxForks: 0, maxBasins: 1, basins: 1, minPar: 2, maxPar: 4, wallProb: 0.1 },
    { w: 6, h: 6, tiles: 6, maxRot: 6, weights: { s: 3, e: 3, f: 1.1 }, maxForks: 1, maxBasins: 2, basins: 2, minForks: 1, minPar: 3, maxPar: 4, wallProb: 0.1 },
    { w: 7, h: 6, tiles: 7, maxRot: 7, weights: { s: 2.6, e: 3, f: 1.6, v: 1.6 }, maxForks: 1, minForks: 1, maxValves: 2, minValves: 1, maxBasins: 2, basins: 2, minPar: 3, maxPar: 5, wallProb: 0.1 },
    { w: 7, h: 7, tiles: 8, maxRot: 8, weights: { s: 2.4, e: 3, f: 1.6, v: 1.5, sand: 1.6 }, maxForks: 2, minForks: 1, maxValves: 2, minValves: 1, maxSand: 1, minSand: 1, maxBasins: 3, minPar: 4, maxPar: 5, minTide: 8, wallProb: 0.1 },
    { w: 8, h: 7, tiles: 9, maxRot: 9, weights: { s: 2.2, e: 2.6, f: 1.6, v: 1.6, k: 1.6, h: 1, sand: 1.6 }, maxForks: 2, minForks: 1, maxValves: 2, minValves: 1, maxLeaks: 2, minLeaks: 1, maxSand: 2, minSand: 1, maxBasins: 3, minPar: 4, maxPar: 5, minTide: 10, wallProb: 0.1 },
    { w: 9, h: 8, tiles: 11, maxRot: 11, weights: { s: 2, e: 2.4, f: 1.6, v: 1.6, k: 1.4, h: 1.1, sand: 1.6 }, maxForks: 2, minForks: 1, maxValves: 2, minValves: 1, maxLeaks: 2, minLeaks: 1, maxSand: 2, minSand: 1, maxBasins: 3, basins: 3, minPar: 4, maxPar: 6, minTide: 12, wallProb: 0.1 }
  ];

  function endlessConfig(tierIndex) {
    var tier = Math.max(0, Math.min(ENDLESS_TIERS.length - 1, tierIndex | 0));
    var base = ENDLESS_TIERS[tier];
    var cfg = {};
    for (var k in base) cfg[k] = base[k];
    cfg.maxTicks = 40;
    cfg.depthBias = 0.72;
    return cfg;
  }

  /* Build one endless puzzle for a round number. Tries several seeds; always returns a solvable level. */
  function endlessLevel(round) {
    var top = Math.min(ENDLESS_TIERS.length - 1, Math.floor((Math.max(1, round) - 1) / 2));
    var names = ['Endless Tide', 'Open Waters', 'Running Tide', 'Blue Channel', 'Deep Current', 'Far Reef'];
    var tries = [top, 0];
    for (var pass = 0; pass < 2; pass++) {
      var cfg = endlessConfig(tries[pass]);
      cfg.weights = cfg.weights;
      cfg.depthBias = 0.72;
      for (var a = 0; a < 60; a++) {
        var seed = (round * 7919 + a * 104729 + pass * 15485863 + 17) >>> 0;
        var r = build(cfg, seed);
        if (r.ok) {
          r.level.name = names[tries[pass]] + ' ' + (round + 1);
          r.level.hint = 'Endless puzzle ' + (round + 1) + '. Fill every basin.';
          r.level.endless = true;
          r.level.tier = tries[pass];
          return r.level;
        }
      }
    }
    return null;
  }

  global.TideRules = {
    TICK: TICK, LEAK_DELAY: LEAK_DELAY, DR: DR, DC: DC, DIRS: DIRS, ROTATABLE: ROTATABLE, BASE_MASK: BASE_MASK,
    rotMask: rotMask, parseLevel: parseLevel, simulate: simulate, solve: solve, countCostStates: countCostStates
  };
  global.TideGen = { mulberry32: mulberry32, build: build, endlessConfig: endlessConfig, endlessLevel: endlessLevel, ENDLESS_TIERS: ENDLESS_TIERS };

  /* LEVELS_START */
  global.TIDE_LEVELS = [
    {"name":"First Trickle","hint":"Tap a gate to turn it. Join the spring to the basin, then press Go.","w":5,"h":5,"dir":"U","tide":0,"maxTicks":40,"parMoves":2,"parTicks":5,"map":[".....",".....",".....","Bee..","eeS.."],"rots":["00000","00000","00000","00100","12000"]},
    {"name":"Sluice Steps","hint":"Every turn is one move. Match the par to earn three stars.","w":5,"h":5,"dir":"U","tide":0,"maxTicks":40,"parMoves":4,"parTicks":6,"map":["...#.","...ee","...Bs","...ee","...S."],"rots":["00000","00011","00003","00002","00000"]},
    {"name":"Lock Keeper","hint":"Plan the whole channel before you start turning.","w":6,"h":6,"dir":"L","tide":0,"maxTicks":40,"parMoves":3,"parTicks":7,"map":["......",".Be...","#.eeeS","...ee.",".#....","#....#"],"rots":["000000","003000","003100","000310","000000","000000"]},
    {"name":"Elbow Room","hint":"A longer chain of elbows. Work back from the basin.","w":6,"h":6,"dir":"L","tide":0,"maxTicks":40,"parMoves":5,"parTicks":8,"map":["#.#...","#.....","..##..","...ee.","..eeB.","..essS"],"rots":["000000","000000","000000","000220","000200","003310"]},
    {"name":"Courtyard Pool","hint":"Straight runs and corners in a tight yard.","w":6,"h":6,"dir":"L","tide":0,"maxTicks":40,"parMoves":4,"parTicks":8,"map":["......","..#..#",".#....","......","Bese..","ee.esS"],"rots":["000000","000000","000000","000000","001200","320300"]},
    {"name":"Long Channel","hint":"A long spring feed. Follow the flow to find the faults.","w":7,"h":6,"dir":"U","tide":0,"maxTicks":40,"parMoves":6,"parTicks":9,"map":["..esB..",".ee#...",".s.....",".s..#..","ee.....","S..#..."],"rots":["0002000","0020000","0000000","0100000","1100000","0000000"]},
    {"name":"Twin Basins","hint":"A fork sends water two ways. Both basins must fill.","w":6,"h":6,"dir":"U","tide":0,"maxTicks":40,"parMoves":3,"parTicks":7,"map":["....#.","eB....","ee....","Bs....","fe....","S.#..."],"rots":["000000","100000","310000","020000","320000","000000"]},
    {"name":"Fork in the Reef","hint":"Turn the fork so both branches line up.","w":7,"h":6,"dir":"D","tide":0,"maxTicks":40,"parMoves":4,"parTicks":4,"map":["SBee...","efsB...",".ee.#..",".......","#..#...","......#"],"rots":["0002000","1100000","0330000","0000000","0000000","0000000"]},
    {"name":"Three Ways","hint":"Two forks feed three basins. One wrong elbow starves one of them.","w":7,"h":7,"dir":"U","tide":0,"maxTicks":40,"parMoves":5,"parTicks":9,"map":[".......",".......",".B.#.#.","ee#....","sB.....","sffB..#","eeS...."],"rots":["0000000","0000000","0000000","3200000","0000000","1300000","0200000"]},
    {"name":"Branching Lock","hint":"Water splits on its own. You choose where each part goes.","w":7,"h":7,"dir":"L","tide":0,"maxTicks":40,"parMoves":6,"parTicks":7,"map":["..#....",".......","...Beee","..#.ssB","....sfS","....ef.",".....B."],"rots":["0000000","0000000","0000101","0000120","0000000","0000110","0000000"]},
    {"name":"Split Tide","hint":"A wider yard with three basins to satisfy.","w":8,"h":7,"dir":"U","tide":0,"maxTicks":40,"parMoves":5,"parTicks":8,"map":["........","....#...",".ese..#.","Bs.B....","ss....#.","ffe.....","SBe#...."],"rots":["00000000","00000000","00120000","00000000","13000000","32100000","00200000"]},
    {"name":"One-Way Passage","hint":"A valve only lets water through its arrow. Face the arrow downstream.","w":6,"h":6,"dir":"D","tide":0,"maxTicks":40,"parMoves":3,"parTicks":7,"map":[".S.#..",".v....","ee....","s.....","ee.#.#",".B...."],"rots":["000000","010000","020000","100000","330000","000000"]},
    {"name":"Ebb Gate","hint":"Two valves, one route. Keep every arrow pointing with the flow.","w":7,"h":7,"dir":"R","tide":0,"maxTicks":40,"parMoves":4,"parTicks":9,"map":["......#","##....#",".......","....Be.",".#...s.","..#ese#","Svve..."],"rots":["0000000","0000000","0000000","0000020","0000000","0000120","0302000"]},
    {"name":"Backflow","hint":"A valve sits on each branch of the fork.","w":7,"h":7,"dir":"D","tide":0,"maxTicks":40,"parMoves":6,"parTicks":8,"map":["BS.#...","sv.#...","fe.....","v#..#..","s......","s....#.","eB.#..."],"rots":["0000000","0300000","3200000","0000000","0000000","0000000","0000000"]},
    {"name":"Valve Garden","hint":"Valves on three branches. Check the arrow at every basin.","w":8,"h":7,"dir":"U","tide":0,"maxTicks":40,"parMoves":5,"parTicks":11,"map":["ee.#....","seB..#.#","fB......","s.......","v.B.#...","evf.....","..S....."],"rots":["31000000","03000000","30000000","00000000","10000000","30100000","00000000"]},
    {"name":"Lock Chain","hint":"A large yard of linked valves. Trace each branch with one arrow.","w":8,"h":8,"dir":"D","tide":0,"maxTicks":40,"parMoves":6,"parTicks":8,"map":["......S.",".Bsfvvfe","...B...s",".......s",".......v",".#..#..s","......Be","..#.##.."],"rots":["00000000","00110220","00000000","00000000","00000001","00000000","00000002","00000000"]},
    {"name":"Low Tide","hint":"A sandbar blocks water until the tide turns. Bring the flow late enough.","w":6,"h":6,"dir":"D","tide":6,"maxTicks":40,"parMoves":5,"parTicks":8,"map":["eseS..","~.ee..","s..#..","B.....",".....#",".....#"],"rots":["021000","000100","000000","000000","000000","000000"]},
    {"name":"Waiting Water","hint":"Leaky locks slow the flow. Use the delay to cross the sandbar.","w":7,"h":7,"dir":"D","tide":6,"maxTicks":40,"parMoves":6,"parTicks":16,"map":["..#.#.S",".....he","..#..~.","##...ee","#...Bek","#....ee","......."],"rots":["0000000","0000033","0000000","0000033","0000010","0000032","0000000"]},
    {"name":"Tide Clock","hint":"Two sandbars open at the same moment. Reach both in time.","w":8,"h":7,"dir":"D","tide":5,"maxTicks":40,"parMoves":5,"parTicks":8,"map":["See.....","feeB..#.","s.B...#.","s.~.....","e~e.....","........","........"],"rots":["00100000","32100000","00000000","10000000","10200000","00000000","00000000"]},
    {"name":"Sandbar Maze","hint":"Valves and sandbars. The quick route can be too early.","w":8,"h":7,"dir":"R","tide":7,"maxTicks":40,"parMoves":7,"parTicks":16,"map":["........","........",".......#","..#.....","Skve.Be.","...~..ee","...e~vse"],"rots":["00000000","00000000","00000000","00000000","01310010","00000001","00030013"]},
    {"name":"High Water","hint":"A fork with sandbars on both branches.","w":8,"h":8,"dir":"D","tide":6,"maxTicks":40,"parMoves":7,"parTicks":15,"map":["S.....#.","s.......","k.#.esB.","~esse#..","ef~B....","........",".....##.","..#....."],"rots":["00000000","00000000","00000300","01122000","02000000","00000000","00000000","00000000"]},
    {"name":"Slow Seep","hint":"Leaky locks pass water slowly. Time is part of the puzzle.","w":6,"h":6,"dir":"U","tide":13,"maxTicks":40,"parMoves":3,"parTicks":17,"map":["..#.#.","......","......","..B..#",".eehh.",".e~hS."],"rots":["000000","000000","000000","000000","000000","030200"]},
    {"name":"Leaky Lock","hint":"Two slow locks in a row. Count the ticks.","w":7,"h":7,"dir":"R","tide":13,"maxTicks":40,"parMoves":4,"parTicks":19,"map":[".#..#..",".......",".......",".....eB","..esse.","Sh~..#.",".hh...."],"rots":["0000000","0000000","0000000","0000000","0010320","0100000","0320000"]},
    {"name":"Seep and Sluice","hint":"Valves, leaks and a sandbar in one yard.","w":8,"h":7,"dir":"R","tide":8,"maxTicks":40,"parMoves":6,"parTicks":17,"map":["he#..#..","ss.#....","sB..#..#","~.#..#..","v....#..","eh....##","Se......"],"rots":["00000000","11000000","00000000","00000000","00000000","31000000","02000000"]},
    {"name":"Patience","hint":"A fork, a leak and a sandbar. Let the water wait.","w":8,"h":8,"dir":"U","tide":8,"maxTicks":40,"parMoves":7,"parTicks":13,"map":[".eB..#..",".s..#.#.",".ee.....","..~...##","..k.....",".ee.....",".fke....",".S.B...."],"rots":["00000000","00000000","03100000","00000000","00100000","01200000","01210000","00000000"]},
    {"name":"Dripping Gate","hint":"Three branches, slow tiles and valves.","w":8,"h":8,"dir":"R","tide":15,"maxTicks":40,"parMoves":7,"parTicks":16,"map":["Sh#...##","hfssB...","v.......","fsB.#...","ee......",".s#.#...",".~#..#..",".B......"],"rots":["02000000","32130000","20000000","31000000","31000000","00000000","00000000","00000000"]},
    {"name":"The Old Locks","hint":"Every gate type is in play now. Take your time.","w":9,"h":8,"dir":"L","tide":8,"maxTicks":40,"parMoves":6,"parTicks":19,"map":["..#......","...#.....",".#....#..",".....#...","...#...B.","....Beef.","B....s~v.","esv~kfehS"],"rots":["000000000","000000000","000000000","000000000","000000000","000001030","000000030","302012330"]},
    {"name":"Spring Tide","hint":"Two forks and two sandbars. Both tides must be met.","w":9,"h":8,"dir":"L","tide":13,"maxTicks":40,"parMoves":6,"parTicks":21,"map":["....#.#..",".......#.",".......#.","...#.....","ee.......","sv.......","Bs.#.hfB.",".e~~vehfS"],"rots":["000000000","000000000","000000000","000000000","020000000","030000000","000000000","030012120"]},
    {"name":"Undertow","hint":"Slow locks, one-way arrows and nearly every tile out of place.","w":9,"h":8,"dir":"R","tide":6,"maxTicks":40,"parMoves":7,"parTicks":13,"map":[".esve#...","Sf..s....","Bk..~....","v~#.fB...","eh..s....","....B...#",".........",".....#..."],"rots":["011030000","010000000","010000000","300030000","220000000","000000000","000000000","000000000"]},
    {"name":"Grand Sluice","hint":"The last lock. Three basins, one tide, no hurry.","w":9,"h":8,"dir":"D","tide":8,"maxTicks":40,"parMoves":7,"parTicks":14,"map":["#eveS....",".~.Bv....",".effh....","..~ee#...","..k.B....","..eB..#..","..#.....#","........."],"rots":["000100000","000010000","030020000","000100000","001000000","000000000","000000000","000000000"]}
  ];
  /* LEVELS_END */
})(typeof window !== 'undefined' ? window : globalThis);
