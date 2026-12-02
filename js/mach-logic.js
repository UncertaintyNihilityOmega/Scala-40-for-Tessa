'use strict';
/* =========================================================
   Machiavelli — rules engine, table solver and computer players.
   Pure game logic (no DOM). Builds on the card helpers in logic.js:
   CARDS, C, isJ, analyze, rand, shuffle, ids, removeCards, pushEv, addLog.

   The game: two 52-card packs (optionally with jokers). On your turn you either
   play cards from your hand onto the table — rearranging anything already there,
   as long as every group on the table is a valid set or run when you finish —
   or you draw a card. First to empty their hand wins the hand.
   ========================================================= */
const Mach = (() => {
const MAX = 5;
const LIMITS = { single: [0], cards: [25, 50], values: [100, 200] };
const DEF_LIMIT = { single: 0, cards: 50, values: 100 };
// Ready-made rule sets, from the sources in the rules sheet.
const PRESETS = {
  classic: { deal: 13, jokers: 0, opening: 'free', turn: 'either', scoring: 'cards', limit: 50, deckout: 'pass' },
  bga: { deal: 15, jokers: 0, opening: 'free', turn: 'either', scoring: 'single', limit: 0, deckout: 'end' },
  matti: { deal: 13, jokers: 2, opening: 'free', turn: 'either', scoring: 'values', limit: 100, deckout: 'pass' },
  t36: { deal: 13, jokers: 0, opening: '36', turn: 'either', scoring: 'values', limit: 100, deckout: 'pass' }
};
function normRules(o) {
  o = o || {};
  const pick = (v, list, d) => list.indexOf(v) >= 0 ? v : d;
  const r = {
    deal: pick(+o.deal, [12, 13, 15], 13),
    jokers: pick(+o.jokers, [0, 2, 4], 0),
    opening: pick(o.opening, ['free', 'own', '36'], 'free'),
    turn: pick(o.turn, ['either', 'draw'], 'either'),
    scoring: pick(o.scoring, ['single', 'cards', 'values'], 'cards'),
    deckout: pick(o.deckout, ['pass', 'end'], 'pass')
  };
  r.limit = pick(+o.limit, LIMITS[r.scoring], DEF_LIMIT[r.scoring]);
  return r;
}
function presetOf(r) {
  for (const k in PRESETS) { const p = PRESETS[k]; if (Object.keys(p).every(x => p[x] === r[x])) return k; }
  return 'custom';
}

/* ---------- card values ---------- */
const val36 = r => r >= 11 ? 10 : r;                         // opening count: ace 1, faces 10
const penVal = c => isJ(c) ? 25 : c.r >= 11 ? 10 : c.r;      // left in hand: joker 25, faces 10, ace 1
function handPen(G, p) { return G.rules.scoring === 'values' ? p.hand.reduce((s, c) => s + penVal(c), 0) : p.hand.length; }
// A group on the table: a set or run of 3+ cards with at most one joker.
function valid(cards) {
  if (!cards || cards.length < 3) return null;
  let j = 0; for (const c of cards) if (isJ(c)) j++;
  return j > 1 ? null : analyze(cards);
}
function meldPoints(cards) {
  const a = valid(cards); if (!a) return 0;
  return a.order.reduce((s, o) => s + val36(a.type === 'set' ? a.rank : (o.v === 14 ? 1 : o.v)), 0);
}

/* ---------- game state ---------- */
function newGame(o) {
  const G = {
    v: 1, game: 'mach', id: Math.random().toString(36).slice(2, 10), mode: o.mode || 'cpu',
    players: o.players.slice(0, MAX).map(p => ({ name: p.name, kind: p.kind, level: p.level || 'normal', cid: p.cid || null, hand: [], score: 0, opened: false, played: 0 })),
    round: 0, rules: normRules(o.rules), rng: o.seed == null ? null : (o.seed >>> 0), code: o.code || null,
    stock: [], table: [], cur: 0, phase: 'play', drew: false, passes: 0, fresh: [],
    roundOver: false, over: false, result: null, log: [], logN: 0, ev: [], evN: 0, turns: [], best: []
  };
  G.dealer = o.dealer != null ? o.dealer : Math.floor(rand(G) * G.players.length);
  return G;
}
const deckSize = G => 104 + G.rules.jokers;
function dealRound(G) {
  G.stock = shuffle(CARDS.slice(0, deckSize(G)), G); G.table = []; G.result = null; G.fresh = [];
  G.players.forEach(p => { p.hand = []; p.opened = false; });
  G.turns = G.players.map(() => 0); G.passes = 0;
  for (let k = 0; k < G.rules.deal; k++) G.players.forEach(p => p.hand.push(G.stock.pop()));
  G.round++; G.roundOver = false;
  G.cur = (G.dealer + 1) % G.players.length;
  addLog(G, 'log_round', { n: G.round });
  pushEv(G, { t: 'deal' });
  beginTurn(G);
}
function nextRound(G) { G.dealer = (G.dealer + 1) % G.players.length; dealRound(G); }
function beginTurn(G) {
  G.drew = false; G.turns[G.cur] = (G.turns[G.cur] || 0) + 1;
  G.phase = G.rules.turn === 'draw' ? 'draw' : 'play';
  if (G.phase === 'draw' && !G.stock.length) {
    if (G.rules.deckout === 'end') { addLog(G, 'log_deckout', {}); endRound(G, null); return; }
    G.phase = 'play';
  }
}
function endRound(G, w) {
  const n = G.players.length;
  if (w == null) { // nobody went out: fewest cards wins, then fewest points
    w = 0;
    for (let i = 1; i < n; i++) {
      const a = G.players[i], b = G.players[w];
      if (a.hand.length < b.hand.length || (a.hand.length === b.hand.length && handPen(G, a) < handPen(G, b))) w = i;
    }
  }
  const out = G.players[w].hand.length === 0;
  const rows = G.players.map((p, i) => {
    const pen = G.rules.scoring === 'single' ? 0 : handPen(G, p);
    p.score += pen;
    return { i, pen, left: ids(p.hand), total: p.score };
  });
  let over = true, champ = w;
  if (G.rules.scoring !== 'single') {
    over = G.players.some(p => p.score >= G.rules.limit);
    if (over) champ = G.players.reduce((b, p, i) => p.score < G.players[b].score || (p.score === G.players[b].score && i === w) ? i : b, 0);
  }
  G.roundOver = true; G.over = over;
  G.result = { w, out, rows, over, champ };
  addLog(G, out ? 'log_out' : 'log_stuck', { who: w });
  if (over) addLog(G, 'log_gameover', { who: champ });
  pushEv(G, { t: 'end', w });
}

/* ---------- actions ---------- */
const ACTS = ['draw', 'pass', 'play'];
function canPass(G) { return G.phase === 'play' && ((G.rules.turn === 'draw') || (!G.stock.length && G.rules.deckout === 'pass')); }
function act(G, pi, a) {
  const p = G.players[pi], fail = (k, pr) => ({ ok: false, k, p: pr || {} });
  if (!p || !a || ACTS.indexOf(a.type) < 0) return fail('err_bad');
  if (G.roundOver) return fail('err_round');
  if (G.cur !== pi) return fail('err_turn');
  if (a.type === 'draw') {
    if (G.phase === 'draw') {
      const c = G.stock.pop(); if (!c) return fail('err_empty');
      p.hand.push(c); G.drew = true; G.phase = 'play';
      pushEv(G, { t: 'draw', p: pi, c: c.id }); addLog(G, 'log_draw', { who: pi });
      return { ok: true, k: 'msg_drew_first', p: { c: c.id } };
    }
    if (G.rules.turn === 'draw') return fail('err_drew');
    if (G.stock.length) {
      const c = G.stock.pop(); p.hand.push(c); G.passes = 0;
      pushEv(G, { t: 'draw', p: pi, c: c.id }); addLog(G, 'log_draw', { who: pi });
      return endTurn(G, pi, { ok: true, k: 'msg_drew', p: { c: c.id } });
    }
    if (G.rules.deckout === 'end') { addLog(G, 'log_deckout', {}); endRound(G, null); return { ok: true, k: '', p: {}, end: true }; }
    return doPass(G, pi);
  }
  if (a.type === 'pass') {
    if (!canPass(G)) return fail('err_bad');
    if (G.drew) { G.passes = 0; pushEv(G, { t: 'pass', p: pi }); addLog(G, 'log_noplay', { who: pi }); return endTurn(G, pi, { ok: true, k: '', p: {} }); }
    return doPass(G, pi);
  }
  // play: the whole new table, as groups of card ids
  if (G.phase !== 'play') return fail('err_drawfirst');
  const chk = checkPlay(G, pi, a.table);
  if (!chk.ok) return chk;
  G.table = chk.groups; removeCards(p, chk.played);
  G.passes = 0; p.opened = true; p.played += chk.played.length;
  G.best[pi] = Math.max(G.best[pi] || 0, chk.played.length);
  G.fresh = ids(chk.played);
  pushEv(G, { t: 'play', p: pi, cs: ids(chk.played), re: chk.re ? 1 : 0 });
  addLog(G, chk.re ? 'log_play_re' : 'log_play', { who: pi, cs: ids(chk.played) });
  if (!p.hand.length) { endRound(G, pi); return { ok: true, k: 'msg_out', p: {}, end: true }; }
  return endTurn(G, pi, { ok: true, k: 'msg_played', p: { n: chk.played.length } });
}
function doPass(G, pi) {
  G.passes++; pushEv(G, { t: 'pass', p: pi }); addLog(G, 'log_pass', { who: pi });
  if (G.passes >= G.players.length) { addLog(G, 'log_allstuck', {}); endRound(G, null); return { ok: true, k: '', p: {}, end: true }; }
  return endTurn(G, pi, { ok: true, k: 'msg_passed', p: {} });
}
function endTurn(G, pi, res) {
  G.cur = (pi + 1) % G.players.length; beginTurn(G);
  res.next = true; if (G.roundOver) res.end = true;
  return res;
}
const gkey = g => g.map(c => c.id).sort((a, b) => a - b).join(',');
// Is this new table a legal result of player pi's turn?
function checkPlay(G, pi, gids) {
  const p = G.players[pi], fail = (k, pr) => ({ ok: false, k, p: pr || {} });
  if (!Array.isArray(gids) || gids.length > 80) return fail('err_bad');
  const onTable = new Set(); G.table.forEach(g => g.forEach(c => onTable.add(c.id)));
  const hand = new Map(p.hand.map(c => [c.id, c]));
  const seen = new Set(), played = [], groups = [];
  for (const g of gids) {
    if (!Array.isArray(g) || !g.length || g.length > 20) return fail('err_bad');
    const cs = [];
    for (const id of g) {
      if (!Number.isInteger(id) || seen.has(id)) return fail('err_bad');
      seen.add(id);
      if (onTable.has(id)) cs.push(C(id));
      else if (hand.has(id)) { cs.push(hand.get(id)); played.push(hand.get(id)); }
      else return fail('err_bad');
    }
    groups.push(cs);
  }
  for (const id of onTable) if (!seen.has(id)) return fail('err_lost');
  if (!played.length) return fail('err_noplay');
  const bad = groups.find(g => !valid(g));
  if (bad) return fail('err_group', { cs: ids(bad) });
  const newKeys = new Set(groups.map(gkey));
  const re = G.table.some(g => !newKeys.has(gkey(g)));
  if (!p.opened && G.rules.opening !== 'free') {
    if (re) return fail('err_open_touch');
    if (G.rules.opening === '36') {
      const oldKeys = new Set(G.table.map(gkey));
      const pts = groups.filter(g => !oldKeys.has(gkey(g))).reduce((s, g) => s + meldPoints(g), 0);
      if (pts < 36) return fail('err_open36', { pts });
    }
  }
  return { ok: true, groups, played, re };
}

/* =========================================================
   TABLE SOLVER
   Given cards that must all stay on the table and cards from a hand that may
   join them, find the arrangement into valid groups that plays the most hand
   cards. Dynamic programming over positions A,2..K,A(high): the state is the
   open runs in each suit (length 1/2/3+, joker or not), aces kept back for the
   high end, and jokers used. Sets are formed rank by rank from what is left.
   ========================================================= */
const NK = (r, s) => s * 13 + r - 1, JK = 52;               // card "type": rank+suit, or joker
const tkey = c => isJ(c) ? JK : NK(c.r, c.s);
const codeOf = (len, j) => Math.min(len, 3) + 3 * j;        // 1..6
const lenOf = code => ((code - 1) % 3) + 1, jOf = code => code > 3 ? 1 : 0;
function setOk(xs, js) {
  let X = 0, mx = 0; for (const x of xs) { X += x; if (x > mx) mx = x; }
  if (js) return mx <= 1 && (X === 2 || X === 3);
  return X === 0 || (mx <= 1 && (X === 3 || X === 4)) || X >= 6;
}
function solve(tableCards, handCards, mode, budget) {
  budget = budget || 250000;
  const deadline = Date.now() + 700;
  const tm = [], ho = [];
  for (let r = 0; r <= 13; r++) { tm.push([0, 0, 0, 0]); ho.push([0, 0, 0, 0]); }
  let tJ = 0, hJ = 0;
  for (const c of tableCards) { if (isJ(c)) tJ++; else tm[c.r][c.s]++; }
  for (const c of handCards) { if (isJ(c)) hJ++; else ho[c.r][c.s]++; }
  const totJ = tJ + hJ, pts = mode === 'points';
  const natW = r => pts ? val36(r) : 1000 + (r >= 11 ? 10 : r);
  const jokW = p => pts ? val36(p === 14 ? 1 : p) : 0;
  const jokEnd = pts ? 0 : 1005;
  let work = 0;
  const keyOf = st => {
    let k = 0;
    for (let s = 0; s < 4; s++) k = k * 49 + st.runs[s];
    for (let s = 0; s < 4; s++) k = k * 9 + st.ace[s];
    for (let s = 0; s < 4; s++) k = k * 3 + st.xs[s];
    return k * 5 + st.J;
  };
  const put = (map, st) => {
    work++;
    const k = keyOf(st), o = map.get(k);
    if (!o || o.score < st.score) map.set(k, st);
  };
  let layer = new Map();
  put(layer, { runs: [0, 0, 0, 0], ace: [0, 0, 0, 0], xs: [0, 0, 0, 0], J: 0, score: 0, prev: null, dec: null });
  for (let p = 1; p <= 14; p++) {
    const r = p === 14 ? 1 : p;
    for (let s = 0; s < 4; s++) {
      const next = new Map();
      for (const st of layer.values()) {
        const pair = st.runs[s], a = (pair / 7) | 0, b = pair % 7;
        const R = []; if (a) R.push(a); if (b) R.push(b);
        let tOpts, hMax, aceT = 0, aceH = 0;
        if (p === 1) { aceT = tm[1][s]; aceH = ho[1][s]; tOpts = []; for (let t = 0; t <= aceT; t++) tOpts.push(t); hMax = aceH; }
        else if (p === 14) { tOpts = [(st.ace[s] / 3) | 0]; hMax = st.ace[s] % 3; }
        else { tOpts = [tm[p][s]]; hMax = ho[p][s]; }
        for (const t of tOpts) for (let h = 0; h <= hMax; h++) {
          const k = t + h;
          const ace = p === 1 ? (aceT - t) * 3 + (aceH - h) : p === 14 ? 0 : st.ace[s];
          // every way to treat the open runs: continue with a card ('c'), with a joker ('j'), or end ('e')
          const opsList = [[]];
          for (const code of R) {
            const add = [];
            for (const ops of opsList) {
              add.push(ops.concat('c'));
              if (!jOf(code)) add.push(ops.concat('j'));
              if (lenOf(code) === 3) add.push(ops.concat('e'));
            }
            opsList.length = 0; opsList.push(...add);
          }
          for (const ops of opsList) {
            let needN = 0, needJ = 0;
            for (const o of ops) { if (o === 'c') needN++; else if (o === 'j') needJ++; }
            if (needN > k) continue;
            const cont = needN + needJ, rem = k - needN, maxNew = p <= 12 ? 2 - cont : 0;
            for (let nn = 0; nn <= Math.min(rem, maxNew); nn++) {
              const x = rem - nn;
              if (x > 2 || (p === 14 && x > 0)) continue;
              for (let nj = 0; nj <= maxNew - nn; nj++) {
                const jU = needJ + nj;
                if (st.J + jU > totJ) break;
                const codes = [];
                ops.forEach((o, i) => { if (o !== 'e') codes.push(codeOf(lenOf(R[i]) + 1, o === 'j' ? 1 : jOf(R[i]))); });
                for (let i = 0; i < nn; i++) codes.push(1);
                for (let i = 0; i < nj; i++) codes.push(4);
                codes.sort((u, v) => u - v);
                const np = codes.length === 0 ? 0 : codes.length === 1 ? codes[0] : codes[0] * 7 + codes[1];
                const runs = st.runs.slice(); runs[s] = np;
                const acs = st.ace.slice(); acs[s] = ace;
                const xs = st.xs.slice(); xs[s] = x;
                put(next, { runs, ace: acs, xs, J: st.J + jU, score: st.score + h * natW(r) + jU * jokW(p), prev: st, dec: { t, h, ops, nn, nj, x } });
              }
            }
          }
        }
      }
      layer = next;
      if (work > budget || Date.now() > deadline) return null;
    }
    // close the position: the leftover cards of this rank must form sets
    const next = new Map();
    for (const st of layer.values()) {
      for (let js = 0; js <= 1; js++) {
        if (js && st.J >= totJ) break;
        if (p === 14 && (js || st.xs.some(x => x))) continue;
        if (!setOk(st.xs, js)) continue;
        put(next, { runs: st.runs, ace: st.ace, xs: [0, 0, 0, 0], J: st.J + js, score: st.score + js * jokW(p), prev: st, dec: { js, xs: st.xs } });
      }
    }
    layer = next;
  }
  let best = null;
  for (const st of layer.values()) {
    if (st.J < tJ) continue;
    if (st.runs.some(pr => { const a = (pr / 7) | 0, b = pr % 7; return (a && lenOf(a) < 3) || (b && lenOf(b) < 3); })) continue;
    const sc = st.score + (st.J - tJ) * jokEnd;
    if (!best || sc > best.sc) best = { st, sc };
  }
  if (!best) return null;
  // walk back and rebuild the groups
  const decs = [];
  for (let st = best.st; st && st.dec; st = st.prev) decs.push(st.dec);
  decs.reverse();
  const runs = [[], [], [], []], groups = [];
  let i = 0, usedN = best.st.J - tJ;
  for (let p = 1; p <= 14; p++) {
    const r = p === 14 ? 1 : p;
    for (let s = 0; s < 4; s++) {
      const d = decs[i++], nk = NK(r, s);
      usedN += d.h;
      const cur = runs[s].slice().sort((u, v) => u.code - v.code), nxt = [];
      d.ops.forEach((o, k) => {
        const run = cur[k];
        if (o === 'e') { groups.push(run.cards); return; }
        run.cards.push(o === 'c' ? nk : JK); run.len++; if (o === 'j') run.j = 1; run.code = codeOf(run.len, run.j); nxt.push(run);
      });
      for (let k = 0; k < d.nn; k++) nxt.push({ cards: [nk], len: 1, j: 0, code: 1 });
      for (let k = 0; k < d.nj; k++) nxt.push({ cards: [JK], len: 1, j: 1, code: 4 });
      runs[s] = nxt;
    }
    const d = decs[i++], xs = d.xs;
    const X = xs.reduce((a, b) => a + b, 0);
    if (X + d.js > 0) {
      if (Math.max(...xs) <= 1 && X + d.js <= 4) {
        const g = []; xs.forEach((x, s) => { if (x) g.push(NK(r, s)); }); if (d.js) g.push(JK); groups.push(g);
      } else {
        const g1 = [], g2 = [];
        xs.forEach((x, s) => { if (x === 2) { g1.push(NK(r, s)); g2.push(NK(r, s)); } });
        xs.forEach((x, s) => { if (x === 1) (g1.length <= g2.length ? g1 : g2).push(NK(r, s)); });
        groups.push(g1, g2);
      }
    }
  }
  runs.forEach(list => list.forEach(run => groups.push(run.cards)));
  return { types: groups, usedN, score: best.sc };
}
// Turn solver output (card types) into real cards. Groups that come out the same as
// before keep their exact cards, so an unchanged meld stays put on the table.
function assignIds(types, region, hand) {
  const pool = new Map();
  const add = c => { const k = tkey(c); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(c); };
  region.forEach(g => g.forEach(add)); hand.forEach(add);   // table cards first: they must be used
  const sig = a => a.slice().sort((x, y) => x - y).join(',');
  const oldSig = region.map(g => sig(g.map(tkey)));
  const matchOf = region.map(() => null), pending = [];
  for (const tg of types) {
    const s = sig(tg), k = oldSig.findIndex((x, i) => x === s && !matchOf[i]);
    if (k >= 0) { matchOf[k] = region[k]; region[k].forEach(c => { const a = pool.get(tkey(c)); a.splice(a.indexOf(c), 1); }); }
    else pending.push(tg);
  }
  const fresh = [];
  for (const tg of pending) {
    const g = tg.map(k => { const a = pool.get(k); return a && a.length ? a.shift() : null; });
    if (g.some(c => !c)) return null;
    fresh.push(g);
  }
  return { matchOf, fresh };
}

/* ---------- computer players ---------- */
const rv = r => r === 1 ? [1, 14] : [r];
function near(h, c, d) {
  if (isJ(h) || isJ(c)) return false;
  if (h.r === c.r) return true;
  if (h.s !== c.s) return false;
  return rv(h.r).some(x => rv(c.r).some(y => Math.abs(x - y) <= d));
}
function regionPlan(G, pi, idxs) {
  const p = G.players[pi], region = idxs.map(i => G.table[i]);
  const r = solve([].concat(...region), p.hand, 'cards');
  if (!r || !r.usedN) return null;
  const asg = assignIds(r.types, region, p.hand);
  if (!asg) return null;
  const out = [];
  G.table.forEach((g, i) => { const k = idxs.indexOf(i); if (k < 0) out.push(g); else if (asg.matchOf[k]) out.push(asg.matchOf[k]); });
  asg.fresh.forEach(g => out.push(g));
  return { table: out.map(ids), n: r.usedN };
}
function easyPlan(G, pi, skip) {
  const p = G.players[pi];
  let hand = p.hand.slice(), table = G.table.map(g => g.slice()), n = 0;
  const r = solve([], hand, 'cards');
  if (r && r.usedN) {
    const asg = assignIds(r.types, [], hand);
    if (asg) { const u = new Set(); asg.fresh.forEach(g => g.forEach(c => u.add(c.id))); hand = hand.filter(c => !u.has(c.id)); table = table.concat(asg.fresh); n += u.size; }
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of hand) {
      if (skip && Math.random() < skip) continue;
      const gi = table.findIndex(g => valid(g.concat([c])));
      if (gi >= 0) { table[gi] = table[gi].concat([c]); hand = hand.filter(x => x !== c); n++; changed = true; break; }
    }
  }
  return n ? { table: table.map(ids), n } : null;
}
// The best play this level of computer player finds, as a new table (or null: draw instead).
function plan(G, pi, level) {
  const p = G.players[pi];
  let best = null;
  if (!p.opened && G.rules.opening !== 'free') {
    const pts = G.rules.opening === '36';
    const r = solve([], p.hand, pts ? 'points' : 'cards');
    if (r && r.usedN) {
      const asg = assignIds(r.types, [], p.hand);
      if (asg && (!pts || asg.fresh.reduce((s, g) => s + meldPoints(g), 0) >= 36)) best = { table: G.table.map(ids).concat(asg.fresh.map(ids)), n: r.usedN };
    }
  } else if (level === 'easy') best = easyPlan(G, pi, 0.3);
  else {
    const d = level === 'hard' ? 2 : 1;
    const idx = G.table.map((g, i) => g.some(c => p.hand.some(h => near(h, c, d))) ? i : -1).filter(i => i >= 0);
    best = regionPlan(G, pi, idx);
    if (level === 'hard' && idx.length < G.table.length) {
      const all = regionPlan(G, pi, G.table.map((_, i) => i));
      if (all && (!best || all.n > best.n)) best = all;
    }
    if (!best) best = easyPlan(G, pi, 0);   // very crowded table: fall back to simple plays
  }
  if (best && !checkPlay(G, pi, best.table).ok) best = null;   // safety net
  return best;
}
function botAction(G, pi) {
  if (G.phase === 'draw') return { type: 'draw' };
  const pl = plan(G, pi, G.players[pi].level);
  if (pl) return { type: 'play', table: pl.table };
  if (G.rules.turn === 'draw' || (!G.stock.length && G.rules.deckout === 'pass')) return { type: 'pass' };
  return { type: 'draw' };
}

/* ---------- save / load ---------- */
function serialize(G) {
  return JSON.stringify(Object.assign({}, G, {
    players: G.players.map(p => Object.assign({}, p, { hand: ids(p.hand) })),
    stock: ids(G.stock), table: G.table.map(ids), ev: [], log: G.log.slice(-120)
  }));
}
function deserialize(s) {
  try {
    const o = typeof s === 'string' ? JSON.parse(s) : s;
    if (!o || o.v !== 1 || o.game !== 'mach') return null;
    o.rules = normRules(o.rules);
    const L = a => a.map(C);
    o.players.forEach(p => { p.hand = L(p.hand); });
    o.stock = L(o.stock); o.table = o.table.map(L); o.ev = []; o.best = o.best || [];
    const all = [].concat(ids(o.stock), ...o.table.map(ids), ...o.players.map(p => ids(p.hand)));
    if (all.length !== 104 + o.rules.jokers || new Set(all).size !== all.length || all.some(i => !(i >= 0 && i < 104 + o.rules.jokers))) return null;
    return o;
  } catch (e) { return null; }
}

/* ---------- online wire format ---------- */
function encode(G, extra) {
  const s = {
    v: 'm1', gid: G.id, code: G.code, round: G.round, dealer: G.dealer, cur: G.cur, phase: G.phase, drew: G.drew ? 1 : 0, passes: G.passes,
    ro: G.roundOver ? 1 : 0, over: G.over ? 1 : 0, rules: G.rules, turns: G.turns, best: G.best,
    P: G.players.map(p => ({ n: p.name, k: p.kind, l: p.level, h: ids(p.hand), o: p.opened ? 1 : 0, s: p.score, c: p.cid, pl: p.played })),
    S: G.stock.length, T: G.table.map(ids), F: G.fresh, ev: G.ev.slice(-10), lg: G.log.slice(-10), res: G.result
  };
  return Object.assign(s, extra || {});
}
function decode(s, prev) {
  const okId = x => Number.isInteger(x) && x >= 0 && x < 108;
  const L = a => (Array.isArray(a) ? a : []).filter(okId).slice(0, 108).map(C);
  const num = (x, d) => Number.isFinite(+x) ? +x : d;
  if (!s || s.v !== 'm1' || !Array.isArray(s.P) || !s.P.length || s.P.length > MAX) return null;
  const G = {
    v: 1, game: 'mach', id: String(s.gid || ''), mode: 'online', code: s.code, round: num(s.round, 1), dealer: num(s.dealer, 0),
    cur: Math.min(s.P.length - 1, Math.max(0, num(s.cur, 0) | 0)), phase: s.phase === 'draw' ? 'draw' : 'play', drew: !!s.drew, passes: num(s.passes, 0),
    roundOver: !!s.ro, over: !!s.over, rules: normRules(s.rules), turns: Array.isArray(s.turns) ? s.turns.map(x => num(x, 0)) : [],
    best: Array.isArray(s.best) ? s.best.map(x => num(x, 0)) : [],
    players: s.P.map(p => ({ name: String(p.n || '?').slice(0, 16), kind: ['human', 'remote', 'cpu'].indexOf(p.k) >= 0 ? p.k : 'remote', level: ['easy', 'normal', 'hard'].indexOf(p.l) >= 0 ? p.l : 'normal',
      hand: typeof p.h === 'number' ? new Array(Math.max(0, Math.min(60, p.h | 0))).fill(null) : L(p.h), opened: !!p.o, score: num(p.s, 0), played: num(p.pl, 0), cid: typeof p.c === 'string' ? p.c : null })),
    stock: new Array(Math.max(0, Math.min(108, num(s.S, 0) | 0))).fill(null),
    table: (Array.isArray(s.T) ? s.T : []).slice(0, 80).map(L).filter(g => g.length),
    fresh: (Array.isArray(s.F) ? s.F : []).filter(okId), rng: null,
    ev: Array.isArray(s.ev) ? s.ev.filter(e => e && typeof e.t === 'string' && Number.isInteger(e.n)) : [],
    log: prev ? prev.log.slice() : [], logN: 0, evN: 0, result: s.res && typeof s.res === 'object' ? s.res : null
  };
  const seen = new Set(G.log.map(e => e.n));
  (Array.isArray(s.lg) ? s.lg : []).forEach(e => { if (e && Number.isInteger(e.n) && typeof e.k === 'string' && !seen.has(e.n)) G.log.push({ n: e.n, r: num(e.r, 0), k: e.k, p: e.p && typeof e.p === 'object' ? e.p : {} }); });
  G.log.sort((a, b) => a.n - b.n); if (G.log.length > 300) G.log.splice(0, G.log.length - 300);
  G.logN = G.log.length ? G.log[G.log.length - 1].n : 0;
  G.evN = G.ev.length ? G.ev[G.ev.length - 1].n : 0;
  return G;
}

return { MAX, LIMITS, PRESETS, normRules, presetOf, val36, penVal, handPen, valid, meldPoints, newGame, dealRound, nextRound, act, canPass, checkPlay, solve, assignIds, plan, botAction, serialize, deserialize, encode, decode, ACTS, gkey };
})();
if (typeof module !== 'undefined') module.exports = Mach;
